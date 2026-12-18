/**
 * packages/harness/src/verify/run.ts
 *
 * The verify loop's runner, mixed into Engine. After an agent changes files, checkChanges runs the built-in gates
 * (enhance.ts) and then the project's own verify command (detect.ts) as a background job on the desktop app or the
 * companion. The command needs the user's approval: the in-app card shows the command with the package.json scripts
 * it runs and asks again whenever one of them changes, and the host asks before every start because it cannot trust
 * an approval given in this page. A failed command comes back as a
 * trimmed digest (digest.ts) that the strategies send to the agent for the next fix round. When a later round passes,
 * the failure and its fix are stored as a memory lesson.
 *
 * Browser-only hosts cannot run commands: the gates still run, and one `unavailable` event says so.
 */
import type { Engine } from '../Engine';
import type { VerifyEvent } from '../../../protocol/src/domain';
import type { JobInfo } from '../../../runtime/host/bridge';
import { nativeProject } from '../../../workspaces/src/sources';
import { countLabel } from '../../../runtime/src/shared/count';
import { noticeNote, runGates, type GateIssue } from '../enhance';
import { hostRejection, launchJob, type JobBridge } from '../tools/jobs';
import { resolveVerify, scriptBodies, verifyEnabled, verifyTimeout, type VerifyPlan } from './detect';
import { errorSignature, exitText, failureDigest, fixSummary, lessonText, missingTool, type VerifyExit } from './digest';

export type { VerifyExit };

/** One run of the verify command. */
export interface VerifyResult {
  command: string;
  round: number;
  passed: boolean;
  exit: VerifyExit;
  ms: number;
  /** Trimmed output of a failure; '' when it passed. */
  digest: string;
  /** The first error line of a failure; '' when it passed. */
  signature: string;
}

/** The verify loop's state for one run (an Engine runs one request). */
export interface VerifyState {
  enabled: boolean;
  /** Why the host cannot run the command; '' when it can. */
  reason: string;
  plan: VerifyPlan | null;
  /** Approval keys (approvalKey below): the command and the script bodies the user saw. */
  approved: Set<string>;
  declined: boolean;
  results: VerifyResult[];
  /** The latest failure a later passing round may fix, with the files as they were at the first failure. */
  failed: { result: VerifyResult; snapshot: Map<string, string | null> } | null;
  /** The lesson stored this run, if any. */
  lesson: string;
}

/** What one check of an agent's changes found. */
export interface ChangeCheck {
  gates: { issues: GateIssue[]; checked: number; consoleErrors: string[]; notices: GateIssue[] } | null;
  verify: VerifyResult | null;
  /** Whether anything was checked at all. */
  ran: boolean;
  passed: boolean;
  /** An earlier verify failed and this round's could not run (declined, or the host could not start it): unproven. */
  unverified: boolean;
}

/** Most output one verify run keeps: the start (where compilers report first) and the newest end (the summary). */
const KEEP_CHARS = 64 * 1024;
const POLL_FIRST_MS = 300;
const POLL_MAX_MS = 1500;

/** The project's command line, shortened for graph labels. */
const shortCommand = (command: string) => (command.length > 36 ? command.slice(0, 35) + '…' : command);

/** The package.json scripts a verify command runs (detect.ts scriptBodies), read fresh: the agent may have changed them. */
async function packageScripts(engine: Engine, command: string): Promise<Record<string, string>> {
  if (!engine.ws.has('package.json')) return {};
  try {
    return scriptBodies(command, JSON.parse(String(await engine.ws.read('package.json', { fresh: true }))));
  } catch {
    return {};
  }
}

/** An approval holds for one command with the script bodies it showed: SHA-256 of both. */
async function approvalKey(command: string, scripts: Record<string, string>): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([command, scripts])));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** The host this engine drives when it can run background jobs, otherwise why it cannot. */
function verifyHost(engine: Engine): { project?: ReturnType<typeof nativeProject>; bridge?: JobBridge; reason: string } {
  const project = nativeProject(engine.ws);
  const bridge = project?.bridge as JobBridge | undefined;
  if (!project || !bridge || engine.native !== project.bridge)
    return { reason: 'Verify commands run in the desktop app or with the companion. This run used the built-in checks instead.' };
  if (!bridge.jobStart || !bridge.jobRead || !bridge.jobKill)
    return { reason: 'This desktop app or companion cannot run background commands. Update it to run verify commands; this run used the built-in checks instead.' };
  return { project, bridge, reason: '' };
}

/**
 * Reads a job's output until it ends, keeping its start and its newest end. A job that runs past `timeoutMs` is
 * stopped. Waiting counts both the clock and the time slept, so a host that answers slowly cannot stretch it.
 */
async function followJob(engine: Engine, bridge: JobBridge, job: JobInfo, timeoutMs: number) {
  let head = '';
  let tail = '';
  let dropped = 0;
  const keep = (text: string) => {
    if (!text) return;
    if (head.length < KEEP_CHARS) {
      const room = KEEP_CHARS - head.length;
      head += text.slice(0, room);
      text = text.slice(room);
    }
    tail += text;
    if (tail.length > KEEP_CHARS) {
      dropped += tail.length - KEEP_CHARS;
      tail = tail.slice(-KEEP_CHARS);
    }
  };
  const t0 = Date.now();
  let offset = 0;
  let wait = POLL_FIRST_MS;
  let waited = 0;
  let timedOut = false;
  for (;;) {
    const read = await bridge.jobRead!(job.id, offset);
    keep(read.output);
    offset = read.next;
    if (!read.running) {
      // Output can still wait after the job ends: one read returns at most a chunk of it.
      if (read.next < read.bytes) continue;
      const exit: VerifyExit = timedOut ? 'timeout' : read.killed ? 'stopped' : read.code ?? null;
      return { exit, output: head + (dropped ? `\n[… ${dropped} characters not kept …]\n` : '') + tail };
    }
    if (!timedOut && Math.max(Date.now() - t0, waited) >= timeoutMs) {
      timedOut = true;
      await bridge.jobKill!(job.id).catch(() => false);
    }
    await engine.sleep(wait);
    waited += wait;
    wait = Math.min(POLL_MAX_MS, Math.round(wait * 1.5));
  }
}

/** Engine methods in this group; mixed into Engine.prototype by Engine.ts. */
export const verifyMethods = {
  /** This run's verify state, created on first use. */
  verifyState(this: Engine): VerifyState {
    if (!this.verifying) {
      this.verifying = {
        enabled: verifyEnabled(this.s),
        reason: verifyHost(this).reason,
        plan: null,
        approved: new Set(),
        declined: false,
        results: [],
        failed: null,
        lesson: '',
      };
    }
    return this.verifying;
  },

  /** Whether this run can run a verify command: on in Settings and a host that runs background jobs. */
  verifyReady(this: Engine): boolean {
    const state = this.verifyState();
    return state.enabled && !state.reason;
  },

  /** Emits a typed verify event (protocol VerifyEvent). */
  verifyEvent(this: Engine, ev: Omit<VerifyEvent, 'type' | 'source'>) {
    this.emit({ type: 'verify', source: 'command', ...ev });
  },

  /**
   * The command this run verifies with, found once: saved in Settings or detected from the project's files. A
   * command the host cannot run is reported once as unavailable.
   */
  async verifyPlan(this: Engine, agent: string): Promise<VerifyPlan> {
    const state = this.verifyState();
    if (state.plan) return state.plan;
    const project = nativeProject(this.ws);
    const platform = String((project?.bridge as any)?.platform || '');
    // Scans skip .venv, so the host says whether the project has one.
    const probe = project ? (path: string) => Promise.resolve(project.bridge.readFile(project.root, path)).then(() => true, () => false) : undefined;
    state.plan = await resolveVerify(this.ws, this.s, platform, probe);
    this.checkAbort();
    const command = state.plan.command;
    if (!command)
      this.verifyEvent({ agent, state: 'skipped', command: '', reason: 'No verify command found in package.json, pyproject.toml, Cargo.toml or a Makefile. Set one in Settings.' });
    else if (state.reason) this.verifyEvent({ agent, state: 'unavailable', command, reason: state.reason });
    return state.plan;
  },

  /**
   * Runs the verify command once, as round `round` of `rounds`. Returns null when it did not run: switched off, no
   * command, a host that cannot run it, or the user declined. `note` is the agent's latest summary; when this run
   * passes after a failure, it becomes the fix in the memory lesson.
   */
  async runVerify(this: Engine, { agent, round, rounds, note = '' }: { agent: string; round: number; rounds: number; note?: string }): Promise<VerifyResult | null> {
    const state = this.verifyState();
    if (!state.enabled || state.declined) return null;
    const { command } = await this.verifyPlan(agent);
    // state.reason also holds a host failure from an earlier round: one notice per run, no retries.
    if (!command || state.reason) return null;
    const host = verifyHost(this);
    if (!host.project || !host.bridge) return null;
    const requestId = crypto.randomUUID();
    const declined = (reason: string) => {
      state.declined = true;
      this.verifyEvent({ agent, state: 'skipped', command, round, rounds, reason });
      return null;
    };
    // The card lists the scripts the command runs with their pre and post hooks; a script changed since the last
    // approval (by the agent or anyone) changes the key, so the card asks again.
    const scripts = await packageScripts(this, command);
    const key = await approvalKey(command, scripts);
    if (!state.approved.has(key)) {
      try {
        await this.gate(agent, { tool: 'run_command', command, label: 'Verify · Request ' + requestId.slice(0, 8), ...(Object.keys(scripts).length ? { scripts } : {}) });
      } catch (error: any) {
        if (!error.rejected) throw error;
        return declined('You declined the verify command, so the built-in checks decide this run.');
      }
      state.approved.add(key);
    }
    this.verifyEvent({ agent, state: 'running', command, round, rounds });
    const t0 = Date.now();
    const cancel = () => void host.bridge!.cancel?.(requestId).catch(() => {});
    this.signal.addEventListener('abort', cancel, { once: true });
    let followed: { exit: VerifyExit; output: string };
    try {
      const job = await launchJob(this, host.project, command, requestId);
      followed = await followJob(this, host.bridge, job, verifyTimeout(this.s) * 1000);
    } catch (e: any) {
      const error = hostRejection(e);
      if (error.aborted || this.signal.aborted) throw error;
      if (error.rejected) return declined('The host declined the verify command, so the built-in checks decide this run.');
      // The host could not start or follow the job (its job slots are full, or the folder grant is gone).
      state.reason = `The verify command could not run: ${String(error.message || error)}`;
      this.verifyEvent({ agent, state: 'unavailable', command, round, rounds, reason: state.reason });
      return null;
    } finally {
      this.signal.removeEventListener('abort', cancel);
      // The command may have written files (snapshots, generated code): show what is on disk now.
      await this.ws.scan().catch(() => {});
    }
    this.checkAbort();
    const ms = Date.now() - t0;
    const missing = missingTool(command, followed.exit, followed.output);
    if (missing) {
      // Not a failure of the code, and no fix round can install the tool: one notice, then the gates decide.
      state.reason = `The verify command did not test the code: ${missing}. Install it, or set a verify command in Settings.`;
      this.verifyEvent({ agent, state: 'unavailable', command, round, rounds, exit: followed.exit, ms, reason: state.reason });
      return null;
    }
    const passed = followed.exit === 0;
    const result: VerifyResult = {
      command, round, passed, exit: followed.exit, ms,
      digest: passed ? '' : failureDigest(followed.output),
      signature: passed ? '' : errorSignature(followed.output),
    };
    state.results.push(result);
    if (!passed) {
      // The lesson names the failure the final fix resolved, and every file changed since the first failure.
      state.failed = { result, snapshot: state.failed?.snapshot ?? this.ws.snapshot() };
      this.verifyEvent({ agent, state: 'failed', command, round, rounds, exit: result.exit, ms, digest: result.digest, reason: result.signature });
      return result;
    }
    const lesson = state.failed ? this.verifyLesson(state.failed, note) : '';
    state.failed = null;
    this.verifyEvent({ agent, state: 'passed', command, round, rounds, exit: 0, ms, ...(lesson ? { lesson } : {}) });
    return result;
  },

  /** Stores what fixed a failure as a suggested memory lesson; returns its text, or '' when nothing was stored. */
  verifyLesson(this: Engine, failed: NonNullable<VerifyState['failed']>, note: string): string {
    const files = this.ws.changes().filter((c: any) => failed.snapshot.get(c.path) !== c.after).map((c: any) => c.path);
    const text = lessonText(failed.result.command, failed.result.signature || exitText(failed.result.exit), fixSummary(note, files));
    try {
      if (!this.memory?.add('lesson', text, 'run')) return '';
    } catch {
      return '';
    }
    this.verifying!.lesson = text;
    return text;
  },

  /**
   * Checks an agent's changes: the built-in gates first (when on), then the verify command when they pass. `changes`
   * limits the gates to this run's files; by default they cover every change in the workspace. `request` is the
   * person's request and `since` the workspace when the run started, for the placeholder gate (verify/placeholders.ts);
   * `placeholders: 'note'` reports placeholder text without failing on it (runGates).
   */
  async checkChanges(
    this: Engine,
    { agent, round, rounds, gates: gatesOn, changes, note = '', request = '', since, placeholders }: {
      agent: string; round: number; rounds: number; gates: boolean; changes?: () => any[]; note?: string; request?: string;
      since?: Map<string, string | null>; placeholders?: 'fail' | 'note';
    },
  ): Promise<ChangeCheck> {
    let gates: ChangeCheck['gates'] = null;
    if (gatesOn) {
      const target = changes ? { changes, read: (path: string) => this.ws.read(path) } : this.ws;
      gates = await runGates(target, this.tools('read', { qa: true }), { request, since, placeholders });
      this.checkAbort();
      const text = (gates.issues.length
        ? `Gates: ${countLabel(gates.issues.length, 'problem')} in ${countLabel(gates.checked, 'file')}`
        : `Gates passed on ${countLabel(gates.checked, 'changed file')}`) + noticeNote(gates);
      this.emit({ type: 'enh', kind: 'gates', data: { ...gates, round }, text });
    }
    const failedGates = !!gates?.issues.length;
    // A syntax error fails the project's own checks as well: fix it before asking to run them.
    const verify = failedGates ? null : await this.runVerify({ agent, round, rounds, note });
    // A verify that failed earlier and did not run after the fix leaves the fix unproven: neither a pass nor a fail.
    const unverified = !failedGates && !verify && !!this.verifying?.failed;
    return { gates, verify, ran: !!(gates?.checked || failedGates || verify), passed: !failedGates && !unverified && (!verify || verify.passed), unverified };
  },

  /** The prompt of a fix round: what failed, how to fix it, and the original request. */
  fixBrief(this: Engine, check: ChangeCheck, prompt: string, round: number, rounds: number): string {
    const parts = [
      `Your changes did not pass the project's checks. This is fix round ${round} of ${rounds}. Find the cause, fix it in the code and stop; do not weaken, skip or delete tests, lint rules or scripts to make the checks pass.`,
    ];
    if (check.gates?.issues.length) parts.push(`Built-in checks:\n${check.gates.issues.slice(0, 12).map((i) => `- ${i.file}: ${i.message}`).join('\n')}`);
    const v = check.verify;
    if (v && !v.passed) parts.push(`\`${v.command}\` failed (${exitText(v.exit)}). Its output, trimmed:\n\`\`\`\n${v.digest}\n\`\`\``);
    parts.push(`Original request: ${prompt}`);
    return parts.join('\n\n');
  },

  /** A short graph label for a check: what ran and how it ended. */
  checkLabel(this: Engine, check: ChangeCheck): string {
    const issue = check.gates?.issues[0];
    if (issue) return issue.message;
    const v = check.verify;
    const files = check.gates?.checked ? `${countLabel(check.gates.checked, 'file')} checked` : '';
    const command = v ? `${shortCommand(v.command)} ${v.passed ? 'passed' : exitText(v.exit)}` : '';
    const noted = check.gates?.notices.length ? 'placeholder text noted' : '';
    return [files, command, noted].filter(Boolean).join(' · ') || 'no applicable checks';
  },

  /** The receipt's view of verify: every run of the command, or why none ran. */
  verifyReceipt(this: Engine): { results: VerifyResult[]; note: string } | null {
    const state = this.verifying;
    if (!state?.enabled) return null;
    const note = state.results.length
      ? ''
      : state.declined
        ? 'declined'
        : !state.plan
          ? 'not reached'
          : !state.plan.command
            ? 'no verify command found'
            : state.reason || 'not run';
    return { results: state.results, note };
  },
};

/** Signatures of these methods, merged into the Engine instance type. */
export type VerifyMethods = typeof verifyMethods;
