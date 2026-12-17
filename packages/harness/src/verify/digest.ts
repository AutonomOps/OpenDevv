/**
 * packages/harness/src/verify/digest.ts
 *
 * What a failed verify command sends back to the agent: the first error blocks of its output (compiler, linter and
 * test-runner errors start them), the last summary lines, and nothing else, so a long log does not crowd the model's
 * window. Also the one-line error signature and the memory lesson stored when a later round fixes the failure.
 */

// Colour and cursor escapes (CSI and OSC sequences) that test runners print to terminals.
const ANSI = /\u001b\[[0-9;?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g;

/** Output without terminal colour codes and with plain line breaks. */
export const stripAnsi = (text: string) => String(text ?? '').replace(ANSI, '').replace(/\r\n?/g, '\n');

/** Lines that open an error block in the output of common compilers, linters and test runners. */
const ERROR_START = [
  /\berror\b[\s:[(]/i, // tsc "error TS2322:", rustc "error[E0308]", mypy "a.py:3: error:", eslint "  3:5  error  …"
  /^\s*(?:--- )?(?:FAIL|FAILED|ERROR)\b/, // jest, vitest, pytest, go
  /^\s*[×✗✕✘]\s/, // vitest and jest failed tests
  /^\s*●\s/, // jest test headers
  /Traceback \(most recent call last\)/,
  /^E {2,}\S/, // pytest assertion lines
  /\b[A-Z][A-Za-z]*(?:Error|Exception)\b/, // TypeError, AssertionError, ModuleNotFoundError, RuntimeException
  /\bpanicked at\b/, // Rust tests
  /^npm ERR!|ERR_PNPM_|^error Command failed/,
  /make: \*\*\*/,
  /^\S+\.\w+:\d+(?::\d+)?:? (?:[EFW]\d{3}|[A-Z]+\d+) /, // ruff and flake8 "a.py:3:5: F401 …"
  /^[A-Z]{1,4}\d{3,4} (?:\[\*\] )?\S/, // ruff's newer layout puts the rule code first: "F401 [*] `os` imported…"
];

/** A passing check, as test runners mark them. */
const PASSING = /^\s*[✓√✔]/;

/** Lines that say nothing failed, even though they match the patterns above ("✓ throws TypeError", "0 errors"). */
const NOT_ERROR = /^\s*[✓√✔]|\b0 (?:errors?|failures?|failed)\b|\bno errors?\b/i;

const isErrorLine = (line: string) => !NOT_ERROR.test(line) && ERROR_START.some((re) => re.test(line));

const indent = (line: string) => line.length - line.trimStart().length;

const clipLine = (line: string, max = 240) => (line.length > max ? line.slice(0, max - 1) + '…' : line);

/** The last lines that fit in budget characters, whole. */
const lastLines = (lines: string[], budget: number) => {
  const kept: string[] = [];
  let size = 0;
  for (let i = lines.length - 1; i >= 0 && size + lines[i].length + 1 <= budget; i--) {
    kept.unshift(lines[i]);
    size += lines[i].length + 1;
  }
  return kept.join('\n');
};

export interface DigestOptions {
  /** Characters the digest may use. */
  maxChars?: number;
  /** Error blocks kept, from the first. */
  maxBlocks?: number;
  /** Lines one block may hold. */
  blockLines?: number;
  /** Closing lines (summaries such as "Tests: 1 failed") added after the blocks. */
  tailLines?: number;
}

/**
 * A trimmed digest of a failed command's output: the first error blocks (an error line and the lines after it up to a
 * blank line, or past it while detail indented deeper than the error line follows, as in jest's Expected and Received
 * lines), each block once, then the closing summary lines, which always keep their room. Output without a
 * recognisable error keeps only its last lines. Never longer than maxChars.
 */
export function failureDigest(output: string, { maxChars = 2400, maxBlocks = 6, blockLines = 10, tailLines = 6 }: DigestOptions = {}): string {
  const lines = stripAnsi(output).split('\n').map((l) => l.replace(/\s+$/, ''));
  const blocks: string[] = [];
  const used = new Set<number>();
  for (let i = 0; i < lines.length && blocks.length < maxBlocks; i++) {
    if (!isErrorLine(lines[i])) continue;
    // eslint prints the file on its own line above its problems; keep it with them.
    const start = i > 0 && !used.has(i - 1) && /^\S.*\.\w+$/.test(lines[i - 1]) ? i - 1 : i;
    let end = i + 1;
    let kept = end - start;
    const depth = indent(lines[i]);
    while (end < lines.length && kept < blockLines) {
      if (!lines[end].trim()) {
        // A blank line ends the block unless detail indented deeper than the error line follows it: jest's
        // expect(...) line, Expected and Received, and the code frame. A passing test or a new error ends it.
        let next = end + 1;
        while (next < lines.length && !lines[next].trim()) next++;
        if (next >= lines.length || indent(lines[next]) <= depth || isErrorLine(lines[next]) || PASSING.test(lines[next])) break;
        end = next;
      }
      end++;
      kept++;
    }
    const block = lines.slice(start, end).filter((l) => l.trim()).map((l) => clipLine(l)).join('\n');
    // Recursive runners and summaries print the same failure again; keep it once, and out of the closing lines.
    if (!blocks.includes(block)) blocks.push(block);
    for (let k = start; k < end; k++) used.add(k);
    i = end - 1;
  }
  const filled = lines.map((l, i) => ({ l, i })).filter(({ l }) => l.trim());
  // Next to error blocks, a passing test ("✓ adds numbers") says nothing about the fix.
  const closing = filled
    .slice(blocks.length ? -tailLines : -25)
    .filter(({ l, i }) => !used.has(i) && !(blocks.length && PASSING.test(l)))
    .map(({ l }) => clipLine(l));
  const tail = lastLines(closing, blocks.length ? Math.floor(maxChars / 2) : maxChars);
  // The blocks share what the tail leaves: two blank lines and an ellipsis line sit between them.
  const room = maxChars - (tail ? tail.length + 4 : 0);
  let text = '';
  for (const block of blocks) {
    const next = text ? `${text}\n\n${block}` : block;
    if (next.length > room) {
      if (!text && room > 1) text = block.slice(0, room - 1) + '…';
      break;
    }
    text = next;
  }
  if (tail) text = text ? `${text}\n\n…\n${tail}` : tail;
  return text || '(no output)';
}

/**
 * The first error line, without its file position and with spaces collapsed: "error TS2322: Type 'string' is not
 * assignable to type 'number'." Output without a recognisable error gives its last line.
 */
export function errorSignature(output: string, max = 140): string {
  const lines = stripAnsi(output).split('\n').map((l) => l.trim()).filter(Boolean);
  const first = lines.find(isErrorLine) || lines.at(-1) || '';
  const bare = first
    .replace(/^\S+?(?:\(\d+,\d+\)|:\d+(?::\d+)?)\s*(?:-\s*)?:?\s*/, '') // "src/a.ts(3,5): " or "a.py:3:5: " or "a.ts:3:5 - "
    .replace(/\s+/g, ' ')
    .trim();
  return bare.length > max ? bare.slice(0, max - 1) + '…' : bare;
}

/** One line on what fixed a failure: the agent's first sentence and the files it changed. */
export function fixSummary(text: string, files: string[]): string {
  const said = String(text || '')
    .replace(/\n?STATUS:\s*(DONE|CONTINUE)\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  const sentence = (said.match(/^.+?[.!?](?=\s|$)/) || [said])[0].slice(0, 120);
  const where = files.length ? `changed ${files.slice(0, 3).join(', ')}${files.length > 3 ? ` and ${files.length - 3} more` : ''}` : '';
  return [sentence, where].filter(Boolean).join('; ') || 'a later round fixed it';
}

/** How a verify command ended: its exit code, or 'timeout' / 'stopped' when it was ended; null for a signal. */
export type VerifyExit = number | 'timeout' | 'stopped' | null;

export const exitText = (exit: VerifyExit) =>
  exit === 'timeout' ? 'ran out of time' : exit === 'stopped' ? 'stopped' : exit === null ? 'ended by a signal' : `exit ${exit}`;

export const seconds = (ms: number) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);

/**
 * Why a verify run did not test the code: a program it starts is missing (exit 127 from sh, 9009 from cmd.exe), or
 * Python has no module that the command runs with -m ("No module named pytest"). '' when the command did run.
 */
export function missingTool(command: string, exit: VerifyExit, output: string): string {
  if (exit === 127 || exit === 9009) return 'a program it runs is not installed or not on PATH';
  if (exit === 0) return '';
  const modules = new Set([...String(command || '').matchAll(/(?:^|\s)-m\s+([\w.]+)/g)].map((m) => m[1]));
  const named = stripAnsi(output).match(/No module named '?([\w.]+)'?/);
  return named && modules.has(named[1]) ? `Python has no ${named[1]} module` : '';
}

// What must not reach memory or a receipt: values of NAME=value assignments, passwords in URLs, bearer tokens and
// the shapes of common API keys.
const URL_PASSWORD = /\b([a-z][a-z0-9+.-]*:\/\/[^\s:@/]+:)[^\s@/]+@/gi;
const ASSIGNMENT = /(^|[\s;&|(])([A-Z_][A-Z0-9_]*)=("[^"]*"|'[^']*'|\S+)/g;
const BEARER = /\b(Bearer\s+)[A-Za-z0-9._~+/-]{12,}=*/gi;
const TOKENS = /\b(?:(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|xox[abprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,}|eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,})/g;

/** Text with secrets replaced by *** (the patterns above), for memory lessons and RECEIPT.md. */
export function redactSecrets(text: string): string {
  return String(text ?? '')
    .replace(URL_PASSWORD, '$1***@')
    .replace(ASSIGNMENT, '$1$2=***')
    .replace(BEARER, '$1***')
    .replace(TOKENS, '***');
}

/**
 * The memory row for a fixed failure: the command, the error signature and the fix, within Memory's 280 characters.
 * Secrets are redacted before anything is cut, so a cut cannot leave half a secret unrecognised.
 */
export function lessonText(command: string, signature: string, fix: string): string {
  [command, signature, fix] = [command, signature, fix].map(redactSecrets);
  const cmd = command.length > 60 ? command.slice(0, 59) + '…' : command;
  const sig = signature.length > 100 ? signature.slice(0, 99) + '…' : signature;
  const text = `\`${cmd}\` failed with "${sig}". Fix: ${fix}`;
  return text.length > 280 ? text.slice(0, 279) + '…' : text;
}
