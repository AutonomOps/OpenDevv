/**
 * OpenDevv-v0/engine/rules.ts
 *
 * System-prompt pieces that describe the workspace: the file tree, the workspace header and the house rules.
 */
export const CLOUD_RULES = `This is a buildless cloud sandbox rendered in a live preview: index.html plus optional style.css and app.js (or a few more classic scripts) loaded by relative path. No npm, no bundler, no relative ES-module imports between files. CDN URLs (https://…) are fine. Persist with localStorage when state should survive reloads. Make it look designed: deliberate typography, spacing, colour, hover/focus/empty states and a responsive layout — no generic template look.`;

function tree(ws?: any, max = 220) {
  const files = ws.list();
  const lines = files
    .slice(0, max)
    .map((f: any) => `  ${f.path}${f.size > 20000 ? `  (${Math.round(f.size / 1024)} KB)` : ''}`);
  if (files.length > max) lines.push(`  … ${files.length - max} more`);
  return lines.join('\n') || '  (empty)';
}

/** The "Project instructions" part that ends the workspace header, or '' without instructions. Engine.sys keeps the
 * parts around it, so a later model call can send the prompt with the run's instructions as they are then. */
export const instructionsSection = (instructions?: string) => (instructions ? `\n\nProject instructions:\n${instructions}` : '');

// `instructions` arrives fitted to the model's window, one "### <file>" section per instruction file
// (context/instructions.ts), so the header names no single file and does not cut the text again.
export function wsHeader(ws?: any, instructions?: any) {
  const d = ws.describe();
  const where = d.kind === 'github' ? ` on branch ${ws.meta.branch}` : '';
  return `Workspace: ${d.kindLabel} "${d.name}"${where} · ${d.fileCount} files\n${tree(ws)}${instructionsSection(instructions)}`;
}

/** The small-model profile (context/profile.ts) and whether read_file numbers its lines. */
export interface RuleProfile {
  small?: boolean;
  numbered?: boolean;
}

// The small-model profile drops "write complete files": a small model rewriting a long file tends to cut it short,
// while an exact edit_file copied from numbered read_file output stays small. Its editing phase has no run_in_preview.
export const buildRules = (ws?: any, extra = '', { small = false, numbered = false }: RuleProfile = {}) => `How you work:
- Explore before editing: list and read the files that matter. Never guess file contents.
- Keep a todo list with update_todos for any task with more than two steps; mark items in_progress and completed as you go.
- Use edit_file for targeted changes (old_string must match exactly, whitespace included); write_file for new files or full rewrites.${
  small ? (numbered ? ' Copy old_string from read_file without the line numbers and "│".' : '') : ' Write complete files in one call rather than many tiny edits.'
}
${ws.kind === 'cloud' ? '- ' + CLOUD_RULES + '\n' : '- Follow the existing conventions, structure and style of this codebase. Keep changes minimal and focused.\n'}- After changing a web page, call check_preview and fix every console error.${small ? '' : ' Use run_in_preview to click through the key interaction once.'}
${extra}- Finish with a short summary of what changed (files and behaviour). End your final message with the line "STATUS: DONE", or "STATUS: CONTINUE" if work remains.`;
