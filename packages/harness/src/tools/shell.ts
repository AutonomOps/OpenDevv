/**
 * packages/harness/src/tools/shell.ts
 *
 * How a command's output goes back to the model. Up to 30,000 characters come back whole. Longer output comes back as
 * its start and its end, and the desktop app and the companion also save it whole to a scratch file outside the project
 * (runtime/host/scratch.mjs) and name it, so the agent can read any part with its own commands instead of running the
 * command again. Hosts released before that save nothing; the preview still says how much it left out.
 */

/** A finished command as the host reports it. */
export interface CommandReply {
  code: number;
  stdout: string;
  stderr: string;
  timedOut?: boolean;
  /** The scratch file that holds the whole output, when the host saved one. Current hosts name it through a variable
   * the command's shell expands ($OPENDEVV_SCRATCH/run-1.txt), not by its host path. */
  spill?: string;
}

/** Characters of stdout and stderr together that come back whole. */
export const WHOLE_OUTPUT = 30000;
/** Characters kept from the start and the end of each stream past that. */
const KEEP = { stdout: [4000, 8000], stderr: [1500, 4500] } as const;

/** The start and the end of `text`, marking what is left out between them. */
export function preview(text: string, head: number, tail: number) {
  if (text.length <= head + tail) return text;
  return `${text.slice(0, head)}\n[… ${text.length - head - tail} characters not shown …]\n${text.slice(-tail)}`;
}

/** Where the whole output is, and how to read it. */
export const savedNote = (file: string) =>
  `[The whole output is saved in ${file}. Read parts of it with run_command, for example sed -n '200,400p' or grep -n, instead of running the command again.]`;

/** run_command's reply: the exit code, stdout, stderr, then notes. */
export function commandOutput(r: CommandReply) {
  const out = r.stdout || '';
  const err = r.stderr || '';
  const whole = !r.spill && out.length + err.length <= WHOLE_OUTPUT;
  const body = whole ? out : preview(out, ...KEEP.stdout);
  const errors = err ? '\n[stderr]\n' + (whole ? err : preview(err, ...KEEP.stderr)) : '';
  const late = r.timedOut
    ? '\n[The command ran out of time and was stopped. Start long-running commands with background: true.]'
    : '';
  const saved = r.spill ? '\n' + savedNote(r.spill) : '';
  return `exit ${r.timedOut ? 'timeout' : r.code}\n${body}${errors}${late}${saved}`;
}
