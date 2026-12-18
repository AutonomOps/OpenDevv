/**
 * OpenDevv-v0/engine/tools/meta.ts
 *
 * The facts a tool event carries beside its text (EngineEvent `meta`): what the call names and how large its output
 * is. Tools add their own facts (exit code, line range, match count); runTool merges them, the tool's winning.
 */
import { normPath } from '../../../workspaces/src/paths';

/** Input fields that name what a call works on. */
const FACT_KEYS = ['path', 'command', 'url', 'pattern', 'entry'] as const;

/** Size of a text in UTF-8 bytes. */
export const byteLength = (text: string): number => new TextEncoder().encode(text).length;

/** The input fields a call names (path, command, url, pattern, entry), each cut to 400 characters; a path as the
 * workspace writes it (./a//b.ts is a/b.ts). */
export const inputFacts = (input: unknown): Record<string, string> => {
  const facts: Record<string, string> = {};
  if (!input || typeof input !== 'object') return facts;
  for (const key of FACT_KEYS) {
    const value = (input as Record<string, unknown>)[key];
    if (typeof value !== 'string' || !value) continue;
    let text = value;
    if (key === 'path') {
      try {
        text = normPath(value) || value;
      } catch {}
    }
    facts[key] = text.slice(0, 400);
  }
  return facts;
};
