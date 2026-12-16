/**
 * present/brief.ts
 *
 * The material both generators (deck.ts, summary.ts) read: what the conversation is about, every question with its
 * answer (the newest kept in full, older ones shortened to fit the budget), the visuals already shown and the files
 * the answers cite. Fenced ```visual / ```widget blocks are dropped: the model gets prose, the real visuals travel
 * separately and are added to the deck or the PDF as they were drawn.
 */
import type { PresentSource } from './types';

const clip = (s: string, n: number): string => (s.length > n ? s.slice(0, Math.max(0, n - 1)) + '…' : s);

/** Answer text without fenced visual/widget JSON and without runs of blank lines. */
export const prose = (s: string): string =>
  String(s || '')
    .replace(/```(?:visual|widget)[\s\S]*?(?:```|$)/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/** The brief, at most `budget` characters. */
export function briefOf(src: PresentSource, budget = 16000): string {
  const head =
    src.kind === 'askcode'
      ? `Source: Ask Code, a chat grounded in the code graph of the repository "${src.repo || 'unknown'}". Answers cite files as path:line.`
      : `Source: Experts Chat with the ${src.who || 'expert'}${src.repo ? `, grounded in the code graph of the repository "${src.repo}"` : ''}.`;
  const vis = (src.visuals || []).slice(-12).map((v) => `- ${v.name}${v.spec && v.spec.type ? ` (${v.spec.type})` : ''}`);
  const ev = [...new Set(src.evidence || [])].slice(0, 30);
  const tail = [vis.length ? `Visuals already shown:\n${vis.join('\n')}` : '', ev.length ? `Files cited:\n${ev.map((e) => `- ${e}`).join('\n')}` : ''].filter(Boolean).join('\n\n');
  // newest turns first get the room, then the list is put back in reading order
  let room = Math.max(2000, budget - head.length - tail.length - 200);
  const turns = src.messages.filter((m) => prose(m.text));
  const parts: string[] = [];
  for (let i = turns.length - 1; i >= 0 && room > 240; i--) {
    const m = turns[i];
    const cap = m.role === 'user' ? 900 : i === turns.length - 1 ? 7000 : 3500;
    const t = clip(prose(m.text), Math.min(room, cap));
    parts.unshift(`${m.role === 'user' ? 'QUESTION' : 'ANSWER'}: ${t}`);
    room -= t.length + 14;
  }
  return [head, `Topic: ${src.title}`, parts.join('\n\n'), tail].filter(Boolean).join('\n\n');
}

/** Counts for the wizard's first step ("3 questions · 3 answers · 2 visuals · 9 files cited"). */
export function sourceStats(src: PresentSource): string {
  const q = src.messages.filter((m) => m.role === 'user').length;
  const a = src.messages.filter((m) => m.role === 'assistant').length;
  const v = (src.visuals || []).length;
  const f = new Set(src.evidence || []).size;
  const n = (k: number, one: string, many = one + 's') => `${k} ${k === 1 ? one : many}`;
  return [n(q, 'question'), n(a, 'answer'), v ? n(v, 'visual') : '', f ? n(f, 'file') + ' cited' : ''].filter(Boolean).join(' · ');
}

/** A stable string hash (FNV-1a), for deterministic picks. */
export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Plain text of the whole conversation, for topic detection (design.ts). */
export const allText = (src: PresentSource): string => [src.title, ...src.messages.map((m) => m.text)].join('\n').slice(0, 20000);
