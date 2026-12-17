/**
 * opendevv/app/terminal.ts
 *
 * The workbench's Terminal tab: line-mode commands in the project folder, run as background jobs of the desktop app
 * or the companion (runtime/host/processes.mjs shellJobs, reached through the native bridge). The host asks the
 * operator before every command starts and shows the folder and the command on its prompt, as it does for a command
 * an agent runs. While a command runs, its output is read in order by byte offset every POLL_MS, and only while the
 * tab is on screen in a visible window; the next visit catches up from the last offset. Stop ends the command
 * (jobKill), or withdraws it while the prompt is still open (cancel). Up and Down recall earlier commands and Clear
 * empties the screen. Switching or closing the workspace (OpenDevvStore calls close), reloading or leaving the page,
 * and output that can no longer be read all stop the command, so no job runs on out of sight.
 */
import type { JobBridge } from '../../../harness/src/tools/jobs';
import type { JobOutput } from '../../../runtime/host/bridge';
import type { NativeProject } from '../../../workspaces/src/sources';

/** Delay between two reads of a running command's output, in ms. */
export const POLL_MS = 500;
/** Bytes one read asks for (runtime/host/processes.mjs read limit). The host keeps up to 512 KiB of a job's output. */
export const READ_LIMIT = 256 * 1024;
/** Reads in a row, without waiting POLL_MS, while more output is waiting than one read returns. */
const READ_ROUNDS = 8;
/** Characters of output one command keeps on screen, as much as the host keeps; older output scrolls away. */
export const MAX_OUT = 512 * 1024;
/** Commands kept on screen. */
export const MAX_LINES = 40;
/** Earlier commands that Up and Down can recall. */
export const MAX_HISTORY = 50;
/** Failed reads in a row before the tab gives up on a command (a companion can miss a request or two). */
const READ_TRIES = 3;
/** Stop asks the host to withdraw a prompt this many times, WITHDRAW_MS apart, while the start is still on its way. */
const WITHDRAW_TRIES = 5;
const WITHDRAW_MS = 100;

/** approving: the host's prompt is open. running: the job runs. done: it ended by itself. stopped: Stop, or the
 * workspace closed. failed: it never started, or its output can no longer be read. */
export type TermLineState = 'approving' | 'running' | 'done' | 'stopped' | 'failed';

export interface TermLine {
  /** Request id: the host's prompt names it, and Stop withdraws the prompt by it. */
  id: string;
  cmd: string;
  out: string;
  state: TermLineState;
  /** Exit code once the command ended; null while it runs or when a signal ended it. */
  code: number | null;
  signal: string | null;
  /** The host's job id once the command started. */
  job: string | null;
  /** Byte offset of the next read. */
  next: number;
  /** Stop was pressed or the workspace closed: a job that starts after that is stopped at once. */
  stopping: boolean;
}

export interface TermState {
  lines: TermLine[];
  draft: string;
  /** Commands run here, oldest first, without repeats in a row. */
  history: string[];
  /** Position in history while Up and Down browse it; -1 while the user edits the draft. */
  recall: number;
  /** The draft typed before browsing; Down past the newest command brings it back. */
  typed: string;
  /** The newest output stays in view until the user scrolls up. */
  follow: boolean;
}

/** What the Terminal needs from the store. */
export interface TermHost {
  /** The open workspace's native project, if it has one. */
  project(): NativeProject | undefined;
  /** True while the Terminal tab is on screen in a visible window. */
  visible(): boolean;
  changed(): void;
  notify(text: string): void;
  /** A command ended: the store rescans the folder for files it changed. */
  ended?(): void;
}

/** Timers, replaced in tests. */
export interface TermClock {
  set(run: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

const realClock: TermClock = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

const TRACE = ' The trace below records what the agents ran.';

/** A bridge that can start, read and stop background jobs. */
type Jobs = JobBridge & Required<Pick<JobBridge, 'jobStart' | 'jobRead' | 'jobKill'>>;

/** The project's bridge when its host runs background jobs; hosts released before them lack the methods. */
function jobsOf(project: NativeProject | null | undefined): Jobs | null {
  const bridge = project?.bridge as JobBridge | undefined;
  return bridge && bridge.jobStart && bridge.jobRead && bridge.jobKill ? (bridge as Jobs) : null;
}

/** Why commands cannot run here, for the note in the tab; '' when they can. `native` is the page's bridge, if any. */
export function terminalBlock(native: unknown, project: NativeProject | undefined): string {
  if (!native && !project) return 'The terminal needs the desktop app or the companion.' + TRACE;
  if (!project) return 'Open a project folder in the desktop app or through the companion to run commands in it.' + TRACE;
  if (!jobsOf(project)) return 'Update the desktop app or the companion to run commands here.' + TRACE;
  return '';
}

/** The status under a command: approval, running, its exit code, or how it ended. */
export function lineStatus(line: TermLine): string {
  if (line.state === 'approving') return line.stopping ? 'Withdrawing…' : 'Waiting for approval…';
  if (line.state === 'running') return line.stopping ? 'Stopping…' : 'Running…';
  if (line.state === 'failed') return !line.job ? 'Not run' : line.stopping ? 'Stopped · output unavailable' : 'Output unavailable';
  if (line.state === 'stopped') return line.code == null ? 'Stopped' : 'Stopped · exit ' + line.code;
  return line.code == null ? 'Ended by ' + (line.signal || 'the host') : 'Exit ' + line.code;
}

const message = (error: unknown) => String((error as any)?.message ?? error ?? 'The command could not run.');

/** The host's words for a "no" from the operator (runtime/host/index.mjs). */
const DECLINED = /The operator declined this request/;

/** Output with its newest MAX_OUT characters. */
const clip = (text: string) => (text.length > MAX_OUT ? text.slice(-MAX_OUT) : text);

export class Terminal {
  readonly state: TermState = { lines: [], draft: '', history: [], recall: -1, typed: '', follow: true };
  /** The project the current command runs in: reads, Stop and close go to its host. */
  private owner: NativeProject | null = null;
  private timer: unknown = null;
  /** The read in flight. close() drops it, so a read that returns after that changes nothing. */
  private reading: object | null = null;
  private misses = 0;
  private unwatch: (() => void) | null = null;
  /** Request ids of starts the host has not answered yet: a prompt Stop may still have to withdraw. */
  private readonly starting = new Set<string>();
  private leaving = false;

  constructor(
    private readonly host: TermHost,
    private readonly clock: TermClock = realClock,
    private readonly newId: () => string = () => crypto.randomUUID(),
    /** Where 'pagehide' arrives: the window, or nothing outside a page. */
    private readonly page: EventTarget | null = typeof window !== 'undefined' ? window : null,
  ) {}

  /** Reloading or leaving the page stops the command: a companion outlives the page and a job has no time limit. */
  private readonly leave = () => {
    const line = this.active;
    const bridge = jobsOf(this.owner);
    if (!line || !bridge) return;
    line.stopping = true;
    if (line.job) void bridge.jobKill(line.job).catch(() => {});
    else void bridge.cancel?.(line.id)?.catch(() => {});
  };

  /** The command waiting for approval or running, if any. One runs at a time. */
  get active(): TermLine | undefined {
    return this.state.lines.find((l) => l.state === 'approving' || l.state === 'running');
  }

  /** Runs a command in the open project folder once the operator approves it on the host's prompt. */
  async run(command?: unknown): Promise<void> {
    const text = String(command ?? '').trim();
    const project = this.host.project();
    if (!text || !project) return;
    const bridge = jobsOf(project);
    if (!bridge) return this.host.notify('Update the desktop app or the companion to run commands here.');
    if (this.active) return this.host.notify('A command is still running. Stop it first.');
    const line: TermLine = { id: this.newId(), cmd: text, out: '', state: 'approving', code: null, signal: null, job: null, next: 0, stopping: false };
    const s = this.state;
    if (s.history[s.history.length - 1] !== text) s.history = [...s.history, text].slice(-MAX_HISTORY);
    s.recall = -1;
    s.typed = '';
    s.draft = '';
    s.follow = true;
    s.lines = [...s.lines, line].slice(-MAX_LINES);
    this.owner = project;
    this.misses = 0;
    if (!this.leaving && this.page) {
      this.page.addEventListener('pagehide', this.leave);
      this.leaving = true;
    }
    this.host.changed();
    let id: string;
    this.starting.add(line.id);
    try {
      id = (await bridge.jobStart(project.root, text, line.id)).id;
    } catch (error) {
      // A line close() already ended is left alone: a newer command may own the terminal by now.
      if (line.state !== 'approving') return;
      // a "no" on the prompt, a prompt withdrawn by Stop, or a host that refused the command
      line.state = line.stopping ? 'stopped' : 'failed';
      line.out = line.stopping ? '' : DECLINED.test(message(error)) ? 'The command was not approved.' : message(error);
      this.owner = null;
      this.host.changed();
      return;
    } finally {
      this.starting.delete(line.id);
    }
    line.job = id;
    // The workspace closed while the prompt was open (close marked the line): the job must not outlive it.
    if (line.state !== 'approving') {
      void bridge.jobKill(id).catch(() => {});
      return;
    }
    line.state = 'running';
    if (line.stopping) void bridge.jobKill(id).catch(() => {});
    this.host.changed();
    this.schedule(0);
  }

  /** Stop: ends the running command, or withdraws the open prompt. Its last output is still read. */
  stop(): void {
    const line = this.active;
    const bridge = jobsOf(this.owner);
    if (!line || !bridge || line.stopping) return;
    line.stopping = true;
    if (line.job) void bridge.jobKill(line.job).catch(() => {});
    else this.withdraw(line, bridge);
    this.host.changed();
    this.schedule(0);
  }

  /** The workspace closes: its command stops and reads end. The output stays on screen. */
  close(): void {
    this.clock.clear(this.timer);
    this.timer = null;
    this.reading = null;
    this.unwatch?.();
    this.unwatch = null;
    if (this.leaving) this.page?.removeEventListener('pagehide', this.leave);
    this.leaving = false;
    const line = this.active;
    const bridge = jobsOf(this.owner);
    this.owner = null;
    if (!line) return;
    line.stopping = true;
    if (bridge && line.job) void bridge.jobKill(line.job).catch(() => {});
    else if (bridge) this.withdraw(line, bridge);
    line.state = 'stopped';
    this.host.changed();
  }

  /** Withdraws an open prompt. The host finds the request only once the start has reached it, so a miss is tried
   * again a few times while the start is still unanswered. A start approved anyway is stopped by run. */
  private withdraw(line: TermLine, bridge: Jobs, tries = WITHDRAW_TRIES): void {
    if (!bridge.cancel) return;
    void bridge.cancel(line.id).then((found) => {
      if (found || tries <= 1 || !this.starting.has(line.id)) return;
      this.clock.set(() => {
        if (this.starting.has(line.id)) this.withdraw(line, bridge, tries - 1);
      }, WITHDRAW_MS);
    }, () => {});
  }

  /** Clear: empties the screen. A command that is still running keeps its place and output. */
  clear(): void {
    const line = this.active;
    this.state.lines = line ? [line] : [];
    this.state.follow = true;
    this.host.changed();
  }

  /** The user edits the command line; browsing the history ends. */
  edit(text: string): void {
    this.state.draft = text;
    this.state.recall = -1;
    this.host.changed();
  }

  /** Up (-1) or Down (+1) through earlier commands. False when there is nowhere to go, so the key keeps its default. */
  recall(step: -1 | 1): boolean {
    const s = this.state;
    const n = s.history.length;
    if (!n) return false;
    if (step < 0) {
      if (s.recall === -1) {
        s.typed = s.draft;
        s.recall = n - 1;
      } else if (s.recall > 0) s.recall--;
      else return false;
      s.draft = s.history[s.recall];
    } else {
      if (s.recall === -1) return false;
      s.recall++;
      if (s.recall >= n) {
        s.recall = -1;
        s.draft = s.typed;
      } else s.draft = s.history[s.recall];
    }
    this.host.changed();
    return true;
  }

  /** The tab is on screen: reads of a running command start again, from the last offset. Safe on every render. */
  resume(): void {
    this.schedule(0);
  }

  /** Plans the next read of the running command; none while the tab is hidden. */
  private schedule(ms = POLL_MS): void {
    const line = this.active;
    if (this.timer != null || this.reading || !line || line.state !== 'running' || !this.owner) return;
    if (!this.host.visible()) return this.watch();
    this.unwatch?.();
    this.unwatch = null;
    this.timer = this.clock.set(() => {
      this.timer = null;
      void this.read();
    }, ms);
  }

  /** While the window is hidden no read runs; it showing again restarts them. A hidden tab restarts them from the
   * view (resume) when it renders again. */
  private watch(): void {
    if (this.unwatch || typeof document === 'undefined') return;
    const shown = () => {
      if (document.visibilityState === 'hidden') return;
      this.unwatch?.();
      this.unwatch = null;
      this.schedule(0);
    };
    document.addEventListener('visibilitychange', shown);
    this.unwatch = () => document.removeEventListener('visibilitychange', shown);
  }

  /** Reads the output past the last offset in order, then plans the next read until the command ends. Output that
   * came faster than one read returns is read again at once, READ_ROUNDS reads in a row at most. */
  private async read(): Promise<void> {
    const line = this.active;
    const project = this.owner;
    const bridge = jobsOf(project);
    if (!line || !line.job || line.state !== 'running' || !project || !bridge) return;
    // a workspace that changed without close (a paused tab) still stops the command
    if (this.host.project() !== project) return this.close();
    if (!this.host.visible()) return this.watch();
    const token = {};
    this.reading = token;
    let error: unknown = null;
    for (let round = 0; round < READ_ROUNDS; round++) {
      const from = line.next;
      let r: JobOutput | null = null;
      try {
        r = await bridge.jobRead(line.job, from, READ_LIMIT);
      } catch (e) {
        error = e;
      }
      // close() dropped this read: a newer command reads on its own
      if (this.reading !== token) return;
      // the line ended (Stop and a finished read, or close) while the read was out
      if (!r || this.owner !== project || line.state !== 'running') break;
      this.misses = 0;
      if (r.output) line.out = clip(line.out + r.output);
      line.next = r.next;
      if (!r.running && r.next >= r.bytes) {
        this.finish(line, r);
        break;
      }
      // all read, or a character still being written
      if (r.next >= r.bytes || r.next <= from) break;
      this.host.changed();
    }
    this.reading = null;
    if (error && line.state === 'running' && this.owner === project) this.missed(line, bridge, error);
    this.host.changed();
    this.schedule();
  }

  /** A read failed. After READ_TRIES in a row the reads end and the command is stopped, unless the host no longer
   * knows it: a job nobody can see or stop would keep one of the host's few job slots. */
  private missed(line: TermLine, bridge: Jobs, error: unknown): void {
    const gone = /Unknown background job/.test(message(error));
    if (!gone && ++this.misses < READ_TRIES) return;
    line.out = clip(line.out + (line.out && !line.out.endsWith('\n') ? '\n' : '') + '[' + message(error) + ']');
    line.state = 'failed';
    if (!gone && line.job) {
      line.stopping = true;
      void bridge.jobKill(line.job).catch(() => {});
    }
    this.owner = null;
  }

  /** The job ended: its exit code or signal, and whether Stop ended it. */
  private finish(line: TermLine, r: JobOutput): void {
    line.state = r.killed || line.stopping ? 'stopped' : 'done';
    line.code = r.code;
    line.signal = r.signal;
    this.owner = null;
    this.host.ended?.();
  }
}
