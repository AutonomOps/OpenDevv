/**
 * packages/harness/src/tools/jobs.ts
 *
 * Background shell jobs for agents in the desktop app and the paired companion. run_command starts one with
 * `background: true`; job_read polls its output by byte offset and job_kill stops it. An agent sees only the jobs it
 * started. Starting a job goes through the same approvals as any command; reading and stopping one do not, because
 * neither runs anything new.
 */
import type { Engine } from '../Engine';
import type { NativeProject } from '../../../workspaces/src/sources';
import type { JobInfo, JobOutput } from '../../../runtime/host/bridge';
import { savedNote } from './shell';
import type { ToolSpec } from '../registry';

/** Job methods of the native bridge (runtime/host/bridge.ts). Hosts released before background jobs lack them. */
export type JobBridge = NativeProject['bridge'] & {
  jobStart?(root: string, command: string, requestId?: string): Promise<JobInfo>;
  jobRead?(id: string, offset?: number, limit?: number): Promise<JobOutput>;
  jobKill?(id: string): Promise<boolean>;
};

/** Job ids each engine started, and the bridge they run on. The host's table belongs to the whole window or companion
 * session. */
const owned = new WeakMap<Engine, Set<string>>();
const bridges = new WeakMap<Engine, JobBridge>();

/**
 * Stops the jobs an engine started that are still running; Engine.run calls it when a run ends or is stopped. No later
 * run can read or stop them, and a forgotten dev server would keep its port and one of the host's job slots.
 */
export function stopJobs(engine: Engine) {
  const ids = owned.get(engine);
  const bridge = bridges.get(engine);
  if (!ids?.size || !bridge?.jobKill) return;
  for (const id of ids) void bridge.jobKill(id).catch(() => {});
}

/** The host's error when the operator answers no (runtime/host/index.mjs). */
const DECLINED = /The operator declined this request/;

/** Report a "no" from a host prompt like one from the in-app card, so the agent does not retry the same call. */
export function hostRejection(error: any) {
  if (!DECLINED.test(String(error?.message ?? error))) return error;
  return Object.assign(
    new Error('The user rejected this change. Do not retry it as-is; adjust the approach or explain.'),
    { rejected: true },
  );
}

const status = (job: JobInfo) =>
  job.running
    ? 'running'
    : job.killed
      ? 'stopped'
      : job.code == null
        ? `ended by ${job.signal || 'the host'}`
        : `exit ${job.code}`;

/** Start an approved command as a background job the engine owns: stopJobs stops it when the run ends. */
export async function launchJob(engine: Engine, project: NativeProject, command: string, requestId: string): Promise<JobInfo> {
  const bridge = project.bridge as JobBridge;
  if (!bridge.jobStart)
    throw new Error('This desktop app or companion cannot run background commands. Run the command without background.');
  const job = await bridge.jobStart(project.root, command, requestId);
  // A stop that arrives while the job starts would otherwise leave it running where no agent can see it.
  if (engine.signal.aborted) void bridge.jobKill?.(job.id).catch(() => {});
  engine.checkAbort();
  let ids = owned.get(engine);
  if (!ids) owned.set(engine, (ids = new Set()));
  ids.add(job.id);
  bridges.set(engine, bridge);
  return job;
}

/** Start an approved command as a background job and describe it for the agent. */
export async function startJob(engine: Engine, project: NativeProject, command: string, requestId: string) {
  const job = await launchJob(engine, project, command, requestId);
  return (
    `Started ${job.id} in the background: ${command}\n` +
    `Read its output with job_read {"id":"${job.id}"} and stop it with job_kill when it is no longer needed. ` +
    'It is stopped when this run ends.'
  );
}

/** job_read and job_kill, for an engine that drives a native project. Empty anywhere else. */
export function jobTools(engine: Engine, project?: NativeProject): ToolSpec[] {
  const bridge = project?.bridge as JobBridge | undefined;
  if (!project || engine.native !== project.bridge || !bridge?.jobRead || !bridge.jobKill) return [];
  const own = (id: unknown) => {
    const ids = owned.get(engine);
    if (typeof id === 'string' && ids?.has(id)) return id;
    throw new Error(
      ids?.size
        ? `Unknown job ${JSON.stringify(id)}. Jobs you started: ${[...ids].join(', ')}.`
        : 'You have not started any background jobs. Start one with run_command and background: true.',
    );
  };
  return [
    {
      name: 'job_read',
      kind: 'shell',
      readOnly: true,
      description:
        'Read the output of a background command started with run_command and background: true. Pass the next offset from the previous read to get only new output. Shows whether the job is still running, and its exit code once it ends.',
      input_schema: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Job id returned by run_command.' },
          offset: { type: 'number', description: 'Byte offset to read from: 0 for the start, or next from the previous read.' },
        },
        required: ['id'],
      },
      run: async ({ id, offset }: any) => {
        const n = Number(offset);
        const job = await bridge.jobRead!(own(id), Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);
        const note = job.omitted ? ` · ${job.omitted} bytes not shown` : '';
        // The host saves long output whole; the file matters once a read leaves bytes out.
        const saved = job.omitted && job.spill ? '\n' + savedNote(job.spill) : '';
        return `${job.id} · ${status(job)} · ${job.bytes} bytes of output\n${job.output || '(no new output)'}\n[next offset ${job.next}${note}]${saved}`;
      },
    },
    {
      name: 'job_kill',
      kind: 'shell',
      description: 'Stop a background command you started. Its output stays readable with job_read.',
      input_schema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
      run: async ({ id }: any) =>
        (await bridge.jobKill!(own(id)))
          ? `Stopping ${id}. Call job_read for its final output and status.`
          : `${id} had already ended. Call job_read for its output and status.`,
    },
  ];
}
