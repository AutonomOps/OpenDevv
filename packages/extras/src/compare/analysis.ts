/**
 * extras/compare/analysis.ts
 *
 * Local analysis on top of a diff model (no model calls):
 *   moves()        blocks deleted in one place and added in another (moved code), as hunk pairs
 *   riskOf()       a 0–100 risk score per hunk from what the changed lines touch (auth, SQL, money, secrets…)
 *   textInfo()     line endings (LF / CRLF / mixed), trailing whitespace, tabs vs spaces
 *   sniffBytes()   encoding (UTF-8, UTF-8 with BOM, UTF-16, Windows-1252 fallback) or binary, from raw bytes
 *   sha256()       hex digest for binary comparisons
 *   reviewRefs()   "file:line" references in an AI review, matched to hunks
 *   intents        prompt and parser for the semantic grouping of hunks ("group by intent")
 */
import type { DiffModel } from './hunks';

/* ───────────── moved blocks ───────────── */

export interface Move {
  from: number;
  to: number;
  lines: number;
}

const key = (s: string) => s.trim();

/**
 * Hunks whose deleted block (3+ non-blank lines) reappears as an added block in another hunk. Lines are compared
 * trimmed, so re-indented moves count. Each hunk is used once.
 */
export function moves(m: DiffModel, minLines = 3): Move[] {
  const blocks = m.entries.filter((e): e is { kind: 'chg'; id: number; dels: number[]; adds: number[] } => e.kind === 'chg');
  const body = (L: string[], idx: number[]) => idx.map((i) => key(L[i])).filter(Boolean);
  const out: Move[] = [];
  const used = new Set<string>();
  for (const d of blocks) {
    const del = body(m.A, d.dels);
    if (del.length < minLines) continue;
    const delText = del.join('\n');
    for (const a of blocks) {
      if (a.id === d.id || used.has('to' + a.id)) continue;
      const add = body(m.B, a.adds);
      if (add.length < minLines) continue;
      const addText = add.join('\n');
      // Same lines in any order at the edges (the diff may cut a moved block one line early or late).
      const bag = new Map<string, number>();
      add.forEach((l) => bag.set(l, (bag.get(l) || 0) + 1));
      let common = 0;
      del.forEach((l) => { const n = bag.get(l) || 0; if (n) { common++; bag.set(l, n - 1); } });
      const overlap = common / Math.max(del.length, add.length);
      if (addText === delText || addText.includes(delText) || delText.includes(addText) || overlap >= 0.75) {
        out.push({ from: d.id, to: a.id, lines: Math.min(del.length, add.length) });
        used.add('to' + a.id);
        break;
      }
    }
  }
  return out;
}

/* ───────────── risk ───────────── */

const RISKS: { id: string; label: string; re: RegExp; weight: number }[] = [
  { id: 'auth', label: 'auth', re: /\b(auth|login|logout|password|passwd|token|jwt|session|cookie|permission|role|admin|acl|oauth|csrf|requireAuth|isAdmin)\b/i, weight: 30 },
  { id: 'sql', label: 'SQL', re: /\b(select\s.+\sfrom|insert\s+into|update\s+\w+\s+set|delete\s+from|drop\s+table|alter\s+table|\.query\(|\.execute\(|raw\(|knex|prisma\.\$queryRaw)/i, weight: 25 },
  { id: 'money', label: 'money', re: /\b(price|amount|total|charge|payment|refund|invoice|currency|balance|discount|tax|stripe|billing)\b/i, weight: 20 },
  { id: 'secrets', label: 'secrets', re: /(api[_-]?key|secret|private[_-]?key|BEGIN [A-Z ]*PRIVATE KEY|sk-[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16})/i, weight: 35 },
  { id: 'exec', label: 'code execution', re: /\b(eval\(|new Function\(|exec\(|execSync|child_process|subprocess|os\.system|dangerouslySetInnerHTML|innerHTML\s*=)/i, weight: 30 },
  { id: 'crypto', label: 'crypto', re: /\b(crypto|bcrypt|hash|hmac|cipher|encrypt|decrypt|md5|sha1)\b/i, weight: 15 },
  { id: 'files', label: 'files', re: /\b(fs\.|readFile|writeFile|unlink|rmSync|path\.join\(.*req\.|open\(.+['"]w)/i, weight: 12 },
  { id: 'deps', label: 'dependencies', re: /"(dependencies|devDependencies)"|^\s*"[@\w/.-]+"\s*:\s*"[\^~]?\d/i, weight: 10 },
  { id: 'errors', label: 'error handling', re: /\b(catch\s*\(|except\b|rescue\b|throw\s|raise\s)/i, weight: 8 },
];

export interface Risk {
  score: number;
  level: 'low' | 'medium' | 'high';
  areas: string[];
}

/** Risk of a hunk from its changed lines: weights per area touched, plus size. */
export function riskOf(lines: string[]): Risk {
  const text = lines.join('\n');
  const hits = RISKS.filter((r) => r.re.test(text));
  const score = Math.min(100, hits.reduce((n, r) => n + r.weight, 0) + Math.min(20, Math.floor(lines.length / 10) * 4));
  return { score, level: score >= 45 ? 'high' : score >= 20 ? 'medium' : 'low', areas: hits.map((h) => h.label) };
}

/* ───────────── text facts ───────────── */

export interface TextInfo {
  eol: 'LF' | 'CRLF' | 'mixed' | 'none';
  trailing: number;
  tabs: number;
  spaces: number;
  indent: 'tabs' | 'spaces' | 'mixed' | 'none';
  finalNewline: boolean;
}

export function textInfo(text: string): TextInfo {
  const lines = text.split('\n');
  const cr = lines.filter((l) => l.endsWith('\r')).length;
  const nl = lines.length - 1;
  const eol: TextInfo['eol'] = nl <= 0 ? 'none' : cr === 0 ? 'LF' : cr >= nl ? 'CRLF' : 'mixed';
  let trailing = 0;
  let tabs = 0;
  let spaces = 0;
  for (const raw of lines) {
    const l = raw.replace(/\r$/, '');
    if (/[ \t]+$/.test(l) && l.trim()) trailing++;
    if (/^\t/.test(l)) tabs++;
    else if (/^ {2,}\S/.test(l)) spaces++;
  }
  const indent: TextInfo['indent'] = !tabs && !spaces ? 'none' : tabs && spaces ? 'mixed' : tabs ? 'tabs' : 'spaces';
  return { eol, trailing, tabs, spaces, indent, finalNewline: text.endsWith('\n') };
}

/** Plain-language differences between two sides' facts ('' when they match). */
export function factsNote(a: TextInfo, b: TextInfo): string[] {
  const out: string[] = [];
  if (a.eol !== b.eol && a.eol !== 'none' && b.eol !== 'none') out.push(`Line endings differ: left ${a.eol}, right ${b.eol}. Lines are compared without them.`);
  if (a.indent !== b.indent && a.indent !== 'none' && b.indent !== 'none') out.push(`Indentation differs: left uses ${a.indent}, right uses ${b.indent}.`);
  if (a.trailing !== b.trailing) out.push(`Trailing whitespace: ${a.trailing} line${a.trailing === 1 ? '' : 's'} on the left, ${b.trailing} on the right.`);
  if (a.finalNewline !== b.finalNewline) out.push(`Only the ${a.finalNewline ? 'left' : 'right'} side ends with a newline.`);
  return out;
}

/* ───────────── bytes: encoding, binary, hash ───────────── */

export interface Sniffed {
  binary: boolean;
  encoding: string;
  text: string;
  bom: boolean;
}

/** Decodes bytes: BOMs (UTF-8 / UTF-16 LE / BE), strict UTF-8, then Windows-1252. NUL bytes mean binary. */
export function sniffBytes(buf: ArrayBuffer): Sniffed {
  const u8 = new Uint8Array(buf);
  if (u8.length >= 2 && u8[0] === 0xff && u8[1] === 0xfe) return { binary: false, encoding: 'UTF-16 LE', text: new TextDecoder('utf-16le').decode(u8.subarray(2)), bom: true };
  if (u8.length >= 2 && u8[0] === 0xfe && u8[1] === 0xff) return { binary: false, encoding: 'UTF-16 BE', text: new TextDecoder('utf-16be').decode(u8.subarray(2)), bom: true };
  const bom = u8.length >= 3 && u8[0] === 0xef && u8[1] === 0xbb && u8[2] === 0xbf;
  const body = bom ? u8.subarray(3) : u8;
  const probe = body.subarray(0, Math.min(body.length, 8192));
  if (probe.includes(0)) return { binary: true, encoding: 'binary', text: '', bom: false };
  try {
    return { binary: false, encoding: bom ? 'UTF-8 with BOM' : 'UTF-8', text: new TextDecoder('utf-8', { fatal: true }).decode(body), bom };
  } catch {
    return { binary: false, encoding: 'Windows-1252 (not valid UTF-8)', text: new TextDecoder('windows-1252').decode(body), bom: false };
  }
}

export async function sha256(buf: ArrayBuffer): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const IMAGE_EXT = /\.(png|jpe?g|gif|webp|bmp|svg|ico|avif)$/i;

/* ───────────── review references ───────────── */

/** "file.ts:42" and "line 42" references in a review, each with the hunk that holds (or is nearest to) that line. */
export function reviewRefs(text: string, m: DiffModel, name: string): { label: string; line: number; hunk: number }[] {
  const base = name.split('/').pop() || name;
  const seen = new Set<string>();
  const out: { label: string; line: number; hunk: number }[] = [];
  const re = /([\w./-]+\.\w+):(\d+)|\bline\s+(\d+)/gi;
  let r: RegExpExecArray | null;
  while ((r = re.exec(text)) && out.length < 24) {
    const file = r[1] || '';
    const line = +(r[2] || r[3]);
    if (file && !file.endsWith(base) && !base.endsWith(file.split('/').pop() || '')) continue;
    const label = (file ? file.split('/').pop() : base) + ':' + line;
    if (seen.has(label) || !line) continue;
    seen.add(label);
    let best = -1;
    let dist = Infinity;
    for (const h of m.hunks) {
      const lo = h.bStart;
      const hi = h.bStart + Math.max(0, h.add - 1);
      const d = line < lo ? lo - line : line > hi ? line - hi : 0;
      if (d < dist) { dist = d; best = h.id; }
    }
    if (best >= 0) out.push({ label, line, hunk: best });
  }
  return out;
}

/* ───────────── intents (semantic grouping) ───────────── */

export interface IntentGroup {
  intent: string;
  summary: string;
  hunks: number[];
}

/** The hunks as compact text for the model, numbered from 1 like the page shows them. */
export function hunksForModel(m: DiffModel, maxChars = 40_000): string {
  const parts: string[] = [];
  for (const e of m.entries) {
    if (e.kind !== 'chg') continue;
    const h = m.hunks[e.id];
    parts.push(`### Hunk ${e.id + 1} (@@ -${h.aStart},${h.del} +${h.bStart},${h.add} @@)\n${e.dels.slice(0, 30).map((i) => '-' + m.A[i]).join('\n')}\n${e.adds.slice(0, 30).map((i) => '+' + m.B[i]).join('\n')}`);
  }
  return parts.join('\n\n').slice(0, maxChars);
}

/** Normalises the model's JSON (hunk numbers are 1-based in the prompt) and drops unknown hunks. */
export function parseIntents(data: unknown, count: number): IntentGroup[] {
  const arr = Array.isArray(data) ? data : data && typeof data === 'object' && Array.isArray((data as { groups?: unknown[] }).groups) ? (data as { groups: unknown[] }).groups : [];
  return arr
    .map((g) => g as { intent?: unknown; summary?: unknown; hunks?: unknown })
    .map((g) => ({ intent: String(g.intent || 'Change').slice(0, 60), summary: String(g.summary || '').slice(0, 240), hunks: (Array.isArray(g.hunks) ? g.hunks : []).map((n) => Number(n) - 1).filter((n) => Number.isInteger(n) && n >= 0 && n < count) }))
    .filter((g) => g.hunks.length);
}
