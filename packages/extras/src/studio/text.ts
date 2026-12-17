/**
 * extras/studio/text.ts
 *
 * Small text helpers for Studio answers, all local and synchronous:
 *   - textStats: words, reading time, Flesch Reading Ease and Flesch–Kincaid grade of a Markdown answer
 *   - extractCode: the main fenced code block of an answer (CodeWhisper's Copy code / Compare)
 *   - splitVersions: the "Version 1/2/3" sections of What's on Your Mind's Three versions answer
 *   - placeholdersOf / fillPlaceholders: [Square bracket] fields in templates (same convention as 1 Million Prompts)
 *
 * Formulas (see docs/research-studio-tools.md):
 *   FRE   = 206.835 − 1.015 × (words / sentences) − 84.6 × (syllables / words)
 *   Grade = 0.39 × (words / sentences) + 11.8 × (syllables / words) − 15.59
 */

export interface TextStats {
  words: number;
  sentences: number;
  /** Flesch Reading Ease, rounded; higher is easier. NaN when there is too little prose to score. */
  ease: number;
  /** Flesch–Kincaid grade level, rounded to one decimal. */
  grade: number;
  /** Minutes at 230 words per minute, at least 1 when there is any text. */
  minutes: number;
  /** Rough token estimate (≈4 characters per token), for budget hints. */
  tokens: number;
  /** One-word verdict for the ease score. */
  band: string;
}

/** Markdown → plain prose: drops fenced code, inline code, links' URLs, tables' pipes, headings' hashes and emphasis. */
export function proseOf(md: string): string {
  return String(md || '')
    .replace(/```[\s\S]*?(```|$)/g, ' ')
    .replace(/`[^`\n]*`/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+[.)]\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/\|/g, ' ')
    .replace(/[*_~]{1,3}/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Heuristic English syllable count (vowel groups, silent trailing e, at least one per word). */
export function syllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return 0;
  if (w.length <= 3) return 1;
  const trimmed = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  const groups = trimmed.match(/[aeiouy]{1,2}/g);
  return Math.max(1, groups ? groups.length : 1);
}

const band = (ease: number): string =>
  !isFinite(ease) ? '' : ease >= 80 ? 'Very easy' : ease >= 70 ? 'Easy' : ease >= 60 ? 'Plain English' : ease >= 50 ? 'Fairly hard' : ease >= 30 ? 'Hard' : 'Very hard';

// These writing systems need Unicode word boundaries. Keep the original
// English counting and syllable rules for contractions and hyphenated terms.
const segmentedScript = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Arabic}\p{Script=Devanagari}]/u;
let wordSegmenter: Intl.Segmenter | undefined;

function segmentedWords(prose: string): string[] {
  wordSegmenter ??= new Intl.Segmenter(undefined, { granularity: 'word' });
  const words: string[] = [];
  for (const part of wordSegmenter.segment(prose)) if (part.isWordLike) words.push(part.segment);
  return words;
}

/** Reading statistics for a Markdown answer. Lists and headings count as sentences so bullet answers score fairly. */
export function textStats(md: string): TextStats {
  const raw = String(md || '');
  const prose = proseOf(raw);
  const segmented = segmentedScript.test(prose);
  const words = segmented ? segmentedWords(prose) : prose.split(' ').filter((w) => /[A-Za-z0-9]/.test(w));
  // Sentence ends: terminal punctuation in the prose, plus every Markdown line break that ended a list item or heading.
  const lineUnits = raw.replace(/```[\s\S]*?(```|$)/g, '').split('\n').filter((l) => /^\s*([-*+]|\d+[.)]|#{1,6})\s+/.test(l)).length;
  const punct = (prose.match(/[.!?]+(\s|$)/g) || []).length;
  const sentences = Math.max(1, Math.max(punct, lineUnits));
  const syl = segmented ? 0 : words.reduce((n, w) => n + syllables(w), 0);
  const enough = !segmented && words.length >= 12;
  const ease = enough ? Math.round(206.835 - 1.015 * (words.length / sentences) - 84.6 * (syl / words.length)) : NaN;
  const grade = enough ? Math.round((0.39 * (words.length / sentences) + 11.8 * (syl / words.length) - 15.59) * 10) / 10 : NaN;
  return {
    words: words.length,
    sentences,
    ease,
    grade,
    minutes: words.length ? Math.max(1, Math.round(words.length / 230)) : 0,
    tokens: Math.ceil(raw.length / 4),
    band: band(ease),
  };
}

export interface CodeBlock {
  lang: string;
  code: string;
}

/** Every fenced block of an answer, in order. An unterminated last fence (still streaming) counts too. */
export function codeBlocks(md: string): CodeBlock[] {
  const out: CodeBlock[] = [];
  const re = /```([\w+#.-]*)[^\n]*\n([\s\S]*?)(?:```|$)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(String(md || '')))) {
    const code = m[2].replace(/\n$/, '');
    if (code.trim()) out.push({ lang: (m[1] || '').toLowerCase(), code });
    if (m[0].length === 0) re.lastIndex++;
  }
  return out;
}

/** The main code block of an answer: the longest one that is not a Mermaid diagram. */
export function extractCode(md: string): CodeBlock | null {
  const blocks = codeBlocks(md).filter((b) => b.lang !== 'mermaid');
  if (!blocks.length) return null;
  return blocks.reduce((a, b) => (b.code.length > a.code.length ? b : a));
}

export interface VersionPart {
  title: string;
  text: string;
}

/** A "When to use each" style heading or bold line that closes the last version. */
const NOTE_RE = /^\s{0,3}(?:#{1,6}\s*|\*\*\s*)?(?:when to use|which (?:one|version) to use|how to choose)\b/i;

/** The "When to use each" note that follows the versions, or '' when there is none. */
export function versionsNote(md: string): string {
  const lines = String(md || '').split('\n');
  const i = lines.findIndex((l) => NOTE_RE.test(l));
  return i < 0 ? '' : lines.slice(i).join('\n').trim();
}

/**
 * Splits an answer written as "Version 1 … Version 2 … Version 3" (any heading level or bold line) into its parts.
 * A "When to use each" note after the last version is left out (see versionsNote).
 * Returns [] when the answer has fewer than two versions.
 */
export function splitVersions(md: string): VersionPart[] {
  const lines = String(md || '').split('\n');
  const parts: VersionPart[] = [];
  let cur: VersionPart | null = null;
  for (const line of lines) {
    const m = line.match(/^\s{0,3}(?:#{1,6}\s*|\*\*\s*)?(Version\s+\d+[^*\n]*?)(?:\s*\*\*)?\s*:?\s*$/i);
    if (m) {
      cur = { title: m[1].replace(/[:*]+$/, '').trim(), text: '' };
      parts.push(cur);
    } else if (NOTE_RE.test(line)) cur = null;
    else if (cur) cur.text += line + '\n';
  }
  for (const p of parts) p.text = p.text.trim();
  return parts.length >= 2 ? parts.filter((p) => p.text) : [];
}

/** The distinct [Square bracket] placeholders of a template, in order of first use. */
export function placeholdersOf(text: string): string[] {
  const seen: string[] = [];
  for (const m of String(text || '').matchAll(/\[([^\]\n]{1,60})\]/g)) if (!seen.includes(m[1])) seen.push(m[1]);
  return seen;
}

/** Replaces each [Placeholder] with its value; empty values keep the placeholder so the gap stays visible. */
export function fillPlaceholders(text: string, values: Record<string, string>): string {
  return String(text || '').replace(/\[([^\]\n]{1,60})\]/g, (all, name: string) => (values[name] && values[name].trim() ? values[name].trim() : all));
}
