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
 *
 * The small-model profile (settings.smallModel: 'auto' | 'on' | 'off', on by itself for the local engines Ollama,
 * llama.cpp and LM Studio whatever their address, and for any provider at a local address) fits the harness to
 * models that lose track of a long prompt or a long tool list: each phase is offered only the tools it
 * needs, tool descriptions are cut to one or two sentences, JSON tool mode uses a shorter prompt, the "write complete
 * files" rule is dropped, the temperature is lowered and read_file numbers its lines.
 */
import type { Settings } from '../../../protocol/src/domain';
import { ENGINES } from '../../../providers/src/engines';
import { isLocalBase, providerById } from '../../../providers/src/providers';

export interface ModelProfile {
  /** Context window in tokens. */
  window: number;
  /** Largest reply worth requesting, in tokens. */
  maxOut: number;
  /** True for the user's own inference server: the hosted route, or any provider pointed at a local address. */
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
  const hosted = providerById(provider)?.group === 'hosted';
  const local = hosted || isLocalBase(typeof settings.baseUrl === 'string' ? settings.baseUrl : '');
  const engine = hosted ? ENGINES[provider] : undefined;
  const window = positive(settings.contextWindow) || (engine && engine.window) || DEFAULT_PROFILE.window;
  // A reply may use at most a quarter of the window, so the prompt keeps three quarters.
  const maxOut = positive(settings.maxOutput) || Math.min(DEFAULT_PROFILE.maxOut, Math.max(1024, Math.floor(window / 4)));
  const profile: ModelProfile = { window, maxOut, local };
  if (settings.toolMode === 'json' || settings.toolMode === 'native') profile.toolMode = settings.toolMode;
  return profile;
}

/* ───────────── small-model profile ───────────── */

export type SmallModelMode = 'auto' | 'on' | 'off';

/** Sampling temperature under the small-model profile: steadier tool calls and edits from small models. */
export const SMALL_TEMPERATURE = 0.2;

/** Longest tool description the small-model profile sends. */
export const COMPACT_DESCRIPTION = 160;

/** Settings → Small-model profile. Anything but an explicit on or off is 'auto'. */
export function smallModelMode(settings?: Partial<Settings> | null): SmallModelMode {
  const value = settings?.smallModel;
  if (value === true || value === 'on') return 'on';
  if (value === false || value === 'off') return 'off';
  return 'auto';
}

/**
 * Why 'auto' counts a connection as local, or null when it does not: 'engine' for a local engine (the personal tier of
 * the hosted route: Ollama, llama.cpp, LM Studio) at any address, 'address' for any other provider whose base URL is
 * on this computer or the local network (localhost, 127.0.0.1, ::1, *.local and the private LAN ranges 10/8,
 * 172.16/12 and 192.168/16; providers.ts isLocalBase). A person who runs a large model on their own server switches
 * the profile off in Settings.
 */
export function localModel(settings?: Partial<Settings> | null): 'engine' | 'address' | null {
  if (providerById(String(settings?.provider || ''))?.tier === 'personal') return 'engine';
  return settings?.baseUrl && isLocalBase(settings.baseUrl) ? 'address' : null;
}

/** True when the small-model profile applies: switched on, or 'auto' on a local engine or at a local address. */
export function smallModel(settings?: Partial<Settings> | null): boolean {
  const mode = smallModelMode(settings);
  return mode === 'on' || (mode === 'auto' && localModel(settings) !== null);
}

/** read_file numbers its lines: an explicit settings.readLineNumbers wins, otherwise the small-model profile decides. */
export function lineNumbers(settings?: Partial<Settings> | null): boolean {
  if (settings?.readLineNumbers === true) return true;
  if (settings?.readLineNumbers === false) return false;
  return smallModel(settings);
}

/** Exploring reads, editing changes files, verifying runs checks. */
export type ToolPhase = 'explore' | 'edit' | 'verify';

/*
 * Tools added after the first profile, decided one by one. Each is kept only where a run offers it: the profile prunes
 * the list it is given and never adds a tool.
 * - ask_user, every phase. One question costs a round; a small model that guesses wrong on an ambiguous request costs
 *   many, and the guess is hard to undo once files change. Only pages that can show the question card offer it
 *   (settings.askUser), so headless runs never see it.
 * - git_log and view_image, exploring only. Both are read-only and help to understand the task: recent commits explain
 *   why code looks the way it does, and an image the user points at is part of the request. The host offers git_log
 *   only where it can run; view_image answers in a browser session that it needs the desktop app, so the model does
 *   not guess at an image it cannot see (tools/index.ts hostTools). Editing and verifying work from what exploring
 *   found, which keeps their lists short.
 * - subagent, never. A subagent is a second agent loop that needs a self-contained brief and returns a summary the
 *   caller must trust; small models write weak briefs and lose track across that hand-off. The child runs on the same
 *   model with the same exploring tools (tools/subagent.ts), so it adds up to 24 calls of tokens and time on the same
 *   local server without reading anything the caller could not read itself. Phase pruning already keeps each prompt
 *   short, which is what delegation would buy.
 */
const NAVIGATE = ['list_files', 'read_file', 'search', 'ask_user'];
const PHASE_TOOLS: Record<ToolPhase, Set<string>> = {
  explore: new Set([...NAVIGATE, 'glob', 'grep', 'tree', 'git_status', 'git_diff', 'git_log', 'view_image', 'update_todos']),
  // Fix rounds install and re-run what failed, so editing keeps the shell and its background jobs.
  edit: new Set([...NAVIGATE, 'write_file', 'edit_file', 'delete_file', 'update_todos', 'check_preview', 'run_command', 'job_read', 'job_kill']),
  verify: new Set([...NAVIGATE, 'run_command', 'job_read', 'job_kill', 'check_preview', 'run_in_preview']),
};

/**
 * The tools one phase keeps under the small-model profile: reading tools while exploring, the basic edit tools with
 * the shell and background jobs while editing, the shell and preview while verifying. Graph lookups stay for exploring; MCP tools the user connected stay
 * for exploring and editing. ask_user stays in every phase. Web fetches, subagent and the advanced edit tools
 * (multi_edit, apply_patch, notebook_edit, graph_rename) are left out.
 */
export function phaseTools<T extends { name: string }>(tools: T[], phase: ToolPhase): T[] {
  return tools.filter(
    (t) =>
      PHASE_TOOLS[phase].has(t.name) ||
      (phase === 'explore' && t.name.startsWith('graph_') && t.name !== 'graph_rename') ||
      (phase !== 'verify' && t.name.startsWith('mcp__')),
  );
}

/**
 * A description cut to whole sentences that fit in `max` characters; a first sentence longer than that is cut at a
 * word and marked with "…". Input schemas keep their own field descriptions.
 */
export function compactDescription(text: unknown, max = COMPACT_DESCRIPTION): string {
  const flat = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  const sentences = flat.split(/(?<=[.!?])\s+(?=[A-Z"'([])/);
  let out = '';
  for (const sentence of sentences) {
    const next = out ? `${out} ${sentence}` : sentence;
    if (next.length > max) break;
    out = next;
  }
  if (out) return out;
  const cut = flat.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return (space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:]+$/, '') + '…';
}

/** The small-model tool set for a phase: pruned, with compact descriptions. Each tool keeps its run function. */
export function fitTools<T extends { name: string; description?: string }>(tools: T[], phase: ToolPhase): T[] {
  return phaseTools(tools, phase).map((t) => ({ ...t, description: compactDescription(t.description) }));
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
 * Tool results one model call sends whole, all together: half the room the prompt has (the window less the reply),
 * never under 2000 characters. Past it the provider clients send the oldest results as short stubs
 * (providers/src/clients/stubs.ts). 376,000 characters at the default window, so short loops on large windows send
 * every result as before, while a long loop on an 8K window keeps the newest 12,288 characters.
 */
export const toolResultLimit = (profile: ModelProfile = DEFAULT_PROFILE) =>
  Math.max(2000, Math.floor((profile.window - profile.maxOut) * CHARS_PER_TOKEN * 0.5));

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
