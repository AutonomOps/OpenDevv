/**
 * packages/harness/src/context/compaction.ts
 *
 * Conversation compaction. The summariser reads the newest text when a session is longer than it can take, and
 * automatic compaction starts once the estimated tokens pass COMPACT_AT of the model's window: the oldest turns become
 * one summary message and the newest turns stay as they were. All functions here are pure; the store and the engine
 * supply the model call.
 */
import { est } from '../models';
import type { ModelProfile } from './profile';

/** Share of the window at which a session is compacted automatically. */
export const COMPACT_AT = 0.7;
/** Share of the window the newest turns may keep after compaction; also the most history one run sends. */
export const KEEP_SHARE = 0.35;
/** Most messages kept after compaction. A run sends eight, and the summary pair takes two of them. */
export const KEEP_MESSAGES = 6;
/** First line of the summary message, shared with /compact (store/history.ts). */
export const SUMMARY_PREFIX = 'Summary of the session so far:\n';

interface Message {
  role: string;
  content: unknown;
}

const textOf = (content: unknown) => (typeof content === 'string' ? content : JSON.stringify(content ?? ''));
const tokensOf = (m: Message) => est(textOf(m.content));
const isSummary = (m?: Message) =>
  !!m && m.role === 'user' && typeof m.content === 'string' && m.content.startsWith(SUMMARY_PREFIX);

/** Estimated tokens of a message list (four characters per token, as everywhere in the harness). */
export const historyTokens = (messages: Message[]) => messages.reduce((n, m) => n + tokensOf(m), 0);

/** The two messages that stand in for everything a summary covers. */
export const summaryPair = (summary: string) => [
  { role: 'user', content: SUMMARY_PREFIX + summary },
  { role: 'assistant', content: 'Understood. I have the context.' },
];

/**
 * The session as one transcript for the summariser. When it is longer than `limit` characters the newest text is kept
 * and the cut is marked, so the summary always covers the latest decisions.
 */
export function transcript(messages: Message[], limit: number) {
  const all = messages.map((m) => `${String(m.role).toUpperCase()}: ${textOf(m.content)}`).join('\n\n');
  if (all.length <= limit) return all;
  const marker = '[Earlier turns omitted]\n\n';
  // A cut between the two halves of a surrogate pair would leave half a character at the start.
  return marker + all.slice(all.length - Math.max(0, limit - marker.length)).replace(/^[\uDC00-\uDFFF]/, '');
}

/**
 * Splits history into the oldest messages to summarise and the newest to keep. The kept part starts at a user turn,
 * fits `keepTokens` and KEEP_MESSAGES, and always holds the last turn, even when that turn alone is larger.
 */
export function splitHistory(history: Message[], keepTokens: number) {
  let start = history.length;
  let used = 0;
  for (let i = history.length - 1; i >= 0; i--) {
    const kept = history.length - i;
    const cost = tokensOf(history[i]);
    if (kept > KEEP_MESSAGES || (kept > 2 && used + cost > keepTokens)) break;
    used += cost;
    start = i;
  }
  // The model should never see a reply without the request it answers.
  while (start < history.length && history[start].role !== 'user') start++;
  return { older: history.slice(0, start), newer: history.slice(start) };
}

/**
 * Automatic compaction. Returns null while the estimate (the history plus `overhead` tokens for the system prompt and
 * tool schemas) stays at or under COMPACT_AT of the window, when nothing is old enough to summarise, or when the
 * summary comes back empty. Otherwise the new history is the summary pair followed by the newest turns.
 */
export async function compactHistory(
  history: Message[],
  profile: ModelProfile,
  summarise: (older: Message[]) => Promise<string>,
  overhead = 0,
) {
  const before = historyTokens(history);
  if (overhead + before <= profile.window * COMPACT_AT) return null;
  const { older, newer } = splitHistory(history, Math.max(0, Math.floor(profile.window * KEEP_SHARE) - overhead));
  // A lone earlier summary has nothing new to fold in.
  if (!older.length || (older.length <= 2 && isSummary(older[0]))) return null;
  const summary = String((await summarise(older)) || '').trim();
  if (!summary) return null;
  const next = [...summaryPair(summary), ...newer];
  return { history: next, before, after: historyTokens(next), summarised: older.length };
}

/**
 * The newest `count` messages for a run, starting at a user turn. A leading summary pair stays in front, so a
 * compacted session keeps its summary while later turns arrive. Without a summary this is the last `count` messages.
 */
export function recentHistory(history: Message[], count = 8) {
  const pinned = isSummary(history[0]) ? history.slice(0, 2) : [];
  const room = Math.max(0, count - pinned.length);
  // slice(-0) would return every message, so an exhausted count takes none.
  const recent = room ? history.slice(pinned.length).slice(-room) : [];
  while (recent.length && recent[0].role !== 'user') recent.shift();
  return [...pinned, ...recent];
}

/**
 * Drops the oldest messages until the rest fits `maxTokens`. The last turn always stays and the result starts at a
 * user turn. A guard for small windows: at the default window a run's eight messages are far below the limit.
 */
export function fitHistory<T extends Message>(history: T[], maxTokens: number): T[] {
  let start = 0;
  let total = historyTokens(history);
  while (start < history.length - 2 && total > maxTokens) total -= tokensOf(history[start++]);
  while (start < history.length - 1 && history[start].role !== 'user') start++;
  return start ? history.slice(start) : history;
}
