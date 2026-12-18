/**
 * packages/harness/src/context/instructions.ts
 *
 * Project instruction files. AGENTS.md and CLAUDE.md are read together, then .cursorrules and
 * .github/copilot-instructions.md. Text an earlier file already gave is dropped, the rest shares the profile's
 * character budget, and every file keeps its name and sizes for the context inspector.
 * nestedInstructionFiles() lists the same files in the directories a task touches; nested.ts adds them to a run.
 */
import { allocate } from './context';

/** Root files in reading order. agents.md is the lowercase spelling some projects use. */
export const INSTRUCTION_FILES = ['AGENTS.md', 'agents.md', 'CLAUDE.md', '.cursorrules', '.github/copilot-instructions.md'];

export interface InstructionFile {
  path: string;
  /** Characters in the file. */
  size: number;
  /** Characters of it in the prompt (0 when everything in it repeated an earlier file). */
  used: number;
  /** Why some or all of it is missing from the prompt. */
  note?: 'duplicate' | 'truncated';
}

interface Readable {
  has(path: string): boolean;
  read(path: string): Promise<string>;
}

// Paragraphs compare by their words, so a copy that differs only in spacing or line wrapping still matches. Short
// paragraphs (headings, fences, a closing brace) stay: dropping them would detach the text around them.
const key = (paragraph: string) => paragraph.toLowerCase().replace(/\s+/g, ' ').trim();
const MIN_REPEAT = 40;
// A paragraph that only points at another instruction file ("@AGENTS.md", "See AGENTS.md.") adds nothing once that
// file is in the prompt.
const POINTER = /^(?:@|see |read |follow )?\.?\/?([\w./-]+\.md)\.?$/;

const cut = (text: string, length: number) => text.slice(0, length).replace(/[\uD800-\uDBFF]$/, '');

/**
 * One file's "### <path>" section with at most `cap` characters of `body`, and the characters of it shown. A shorter
 * cap than the body leaves a note that names the file and says to read the rest.
 */
export function instructionSection(path: string, body: string, cap: number) {
  const shown = cut(body, Math.max(0, cap));
  let text = shown;
  if (shown.length < body.length)
    text += `\n[${path} is cut here to fit the model's window: ${shown.length} of ${body.length} characters shown. Read the file for the rest.]`;
  return { text: `### ${path}\n${text}`, used: shown.length };
}

/**
 * Pure part of loadInstructions: deduplicates the files found, fits them to `limit` and labels each one. `bodies` has
 * each file's text after deduplication ('' when it repeats earlier files), for callers that fit it again.
 */
export function combineInstructions(found: { path: string; text: string }[], limit: number) {
  const names = new Set(found.map((f) => f.path.toLowerCase()));
  const seen = new Set<string>();
  const wholes = new Set<string>();
  const bodies = found.map(({ path, text }) => {
    const whole = key(text);
    if (!whole || wholes.has(whole)) return { path, size: text.length, body: '' };
    wholes.add(whole);
    const paragraphs = text.split(/\r?\n[ \t]*\r?\n/);
    const fresh = paragraphs.filter((p) => {
      const k = key(p);
      const pointer = k.match(POINTER);
      if (pointer && names.has(pointer[1])) return false;
      if (k.length < MIN_REPEAT) return true;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    // Files without repeats keep their exact text; only a file that lost paragraphs is rejoined.
    const body = fresh.length === paragraphs.length ? text : fresh.join('\n\n');
    return { path, size: text.length, body: key(body) ? body : '' };
  });

  const budgets = allocate(bodies.map((b) => b.body.length), limit);
  const files: InstructionFile[] = [];
  const parts: string[] = [];
  bodies.forEach(({ path, size, body }, i) => {
    if (!body) {
      files.push({ path, size, used: 0, note: 'duplicate' });
      return;
    }
    const { text, used } = instructionSection(path, body, budgets[i]);
    files.push(used < body.length ? { path, size, used, note: 'truncated' } : { path, size, used });
    parts.push(text);
  });
  return { text: parts.join('\n\n'), files, bodies: bodies.map((b) => b.body) };
}

/** The instruction files of `paths` (root files by default) that exist in `ws`, with their text. A file that cannot
 * be read is left out. */
export async function readInstructionFiles(ws: Readable, paths: string[] = INSTRUCTION_FILES) {
  const found: { path: string; text: string }[] = [];
  for (const path of paths) {
    if (!ws.has(path)) continue;
    try {
      found.push({ path, text: String(await ws.read(path)) });
    } catch {}
  }
  return found;
}

/** Reads the instruction files that exist in `ws` (root files by default) and combines them within `limit`. */
export async function loadInstructions(ws: Readable, limit: number, paths: string[] = INSTRUCTION_FILES) {
  return combineInstructions(await readInstructionFiles(ws, paths), limit);
}

/**
 * AGENTS.md and CLAUDE.md files in the directories of `touched` paths and in their parents, shallowest first, without
 * the root files loadInstructions already reads. For src/app/page.tsx this finds src/AGENTS.md and src/app/CLAUDE.md
 * when they exist. Pass the result after INSTRUCTION_FILES to loadInstructions.
 */
/** Instruction files read in subfolders (nestedInstructionFiles, context/nested.ts). */
export const NESTED_INSTRUCTION_FILES = ['AGENTS.md', 'CLAUDE.md'];

export function nestedInstructionFiles(ws: { has(path: string): boolean }, touched: string[], names = NESTED_INSTRUCTION_FILES) {
  const dirs = new Set<string>();
  for (const file of touched) {
    const parts = String(file).replace(/^\.?\/+/, '').split('/').slice(0, -1);
    for (let i = 1; i <= parts.length; i++) dirs.add(parts.slice(0, i).join('/'));
  }
  const ordered = [...dirs].sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));
  return ordered.flatMap((dir) => names.map((name) => `${dir}/${name}`).filter((path) => ws.has(path)));
}
