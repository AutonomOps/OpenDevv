/**
 * packages/harness/src/context/profile.ts
 *
 * The model profile (context window, output cap, local or hosted-by-vendor) and the character budgets derived from it.
 * Every budget keeps today's value at the default 200K window and only shrinks for small windows, so a large cloud
 * model sees the same prompt as before while an 8K to 32K local model is not flooded.
 *
 * Window resolution, first match wins:
 *   1. settings.contextWindow, a number recorded by the connection test or set by the user
 *   2. the hosted engine's documented window (providers/src/engines.ts), the size its setup commands configure
 *   3. DEFAULT_PROFILE.window
 */
import type { Settings } from '../../../protocol/src/domain';
import { ENGINES } from '../../../providers/src/engines';
import { providerById } from '../../../providers/src/providers';

export interface ModelProfile {
  /** Context window in tokens. */
  window: number;
  /** Largest reply worth requesting, in tokens. */
  maxOut: number;
  /** True for the user's own inference server (the hosted route), where small windows are common. */
  local: boolean;
  /** 'json' when the connection test found no native tool calls. */
  toolMode?: 'native' | 'json';
}

export const DEFAULT_PROFILE: ModelProfile = { window: 200000, maxOut: 12000, local: false };

/** Characters per token used by every estimate in the harness (see models.ts est). */
const CHARS_PER_TOKEN = 4;

const positive = (value: unknown) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};

/** Resolves the profile of the model a run will use. Missing or partial settings fall back to the default. */
export function modelProfile(settings?: Partial<Settings> | null): ModelProfile {
  if (!settings) return { ...DEFAULT_PROFILE };
  const provider = String(settings.provider || '');
  const local = providerById(provider)?.group === 'hosted';
  const engine = local ? ENGINES[provider] : undefined;
  const window = positive(settings.contextWindow) || (engine && engine.window) || DEFAULT_PROFILE.window;
  // A reply may use at most a quarter of the window, so the prompt keeps three quarters.
  const maxOut = positive(settings.maxOutput) || Math.min(DEFAULT_PROFILE.maxOut, Math.max(1024, Math.floor(window / 4)));
  const profile: ModelProfile = { window, maxOut, local };
  if (settings.toolMode === 'json' || settings.toolMode === 'native') profile.toolMode = settings.toolMode;
  return profile;
}

/** Up to `base` characters, scaled to `share` of the window below that, never under `floor`. */
function scaled(profile: ModelProfile, base: number, share: number, floor: number) {
  return Math.max(floor, Math.min(base, Math.floor(profile.window * CHARS_PER_TOKEN * share)));
}

/** Prepared context (graph, skills, memory and workflow share it): 6000 characters for windows of 40K tokens or more. */
export const contextLimit = (profile: ModelProfile = DEFAULT_PROFILE) => scaled(profile, 6000, 0.04, 1200);

/** Project instruction files, all files together: 6000 characters of file text for windows of 40K tokens or more. */
export const instructionLimit = (profile: ModelProfile = DEFAULT_PROFILE) => scaled(profile, 6000, 0.04, 1200);

/** Text sent to the summariser by /compact and automatic compaction: the newest 60,000 characters at most. */
export const transcriptLimit = (profile: ModelProfile = DEFAULT_PROFILE) => scaled(profile, 60000, 0.5, 4000);

/**
 * @mention budget: the whole message may inline `total` characters and one file `perFile`. At the default window this
 * is six files of 20,000 characters, as before; a small window gets 15% of its size for mentioned files.
 */
export function mentionBudget(profile: ModelProfile = DEFAULT_PROFILE) {
  const total = scaled(profile, 120000, 0.15, 4000);
  return { total, perFile: Math.min(20000, total) };
}

// A slice that ends between the two halves of a surrogate pair would leave half a character in the prompt.
const clip = (text: string, length: number) => text.slice(0, length).replace(/[\uD800-\uDBFF]$/, '');

/**
 * One mentioned file as a <file> block. `cap` is the characters this file may use; a shorter cap than the file
 * leaves a marker that tells the agent how much is missing and how to read it. Returns the block and the characters
 * of file text it contains, so the caller can charge them to the message budget.
 */
export function mentionBlock(path: string, text: string | null, cap: number) {
  const body = text ?? '';
  if (text === null || cap <= 0) {
    const note = `[Not inlined: this message's mention budget is used up. Read ${path} with read_file.]`;
    return { text: `\n\n<file path="${path}">\n${note}\n</file>`, shown: 0 };
  }
  if (body.length <= cap) return { text: `\n\n<file path="${path}">\n${body}\n</file>`, shown: body.length };
  const shown = clip(body, cap);
  const note = `[Truncated: showing ${shown.length.toLocaleString('en-US')} of ${body.length.toLocaleString('en-US')} characters. Read the rest of ${path} with read_file.]`;
  return { text: `\n\n<file path="${path}">\n${shown}\n${note}\n</file>`, shown: shown.length };
}
