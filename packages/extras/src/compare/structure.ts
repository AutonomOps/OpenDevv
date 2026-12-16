/**
 * extras/compare/structure.ts
 *
 * Inputs that are not two plain texts:
 *   structuralDiff()   JSON / YAML compared by keys and values, not lines ("a.b[2].c changed 3 → 4")
 *   parseYaml()        the YAML subset config files use (maps, lists, scalars, quoted strings, comments,
 *                      flow [a, b] lists and {a: 1} maps); anchors, tags and multi-documents are not supported
 *   parseUnifiedDiff() a pasted unified diff (git diff, .patch) → per-file before / after texts built from its hunks
 */

export type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

export interface StructChange {
  path: string;
  kind: 'added' | 'removed' | 'changed' | 'type';
  before: string;
  after: string;
}

/* ───────────── YAML subset ───────────── */

const scalar = (raw: string): Json => {
  const s = raw.trim();
  if (s === '' || s === '~' || s === 'null' || s === 'Null' || s === 'NULL') return null;
  if (/^(true|True|TRUE|yes|on)$/.test(s)) return true;
  if (/^(false|False|FALSE|no|off)$/.test(s)) return false;
  if (/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s)) return Number(s);
  if (/^0x[0-9a-f]+$/i.test(s)) return parseInt(s, 16);
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) return s.slice(1, -1).replace(/\\n/g, '\n').replace(/''/g, "'");
  if (s.startsWith('[') && s.endsWith(']')) return splitFlow(s.slice(1, -1)).map(scalar);
  if (s.startsWith('{') && s.endsWith('}')) {
    const o: Record<string, Json> = {};
    for (const part of splitFlow(s.slice(1, -1))) { const i = part.indexOf(':'); if (i > 0) o[part.slice(0, i).trim().replace(/^["']|["']$/g, '')] = scalar(part.slice(i + 1)); }
    return o;
  }
  return s;
};

function splitFlow(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let q = '';
  let cur = '';
  for (const ch of s) {
    if (q) { cur += ch; if (ch === q) q = ''; continue; }
    if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; }
    if (ch === '[' || ch === '{') depth++;
    if (ch === ']' || ch === '}') depth--;
    if (ch === ',' && depth === 0) { if (cur.trim()) out.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

const stripComment = (l: string) => { let q = ''; for (let i = 0; i < l.length; i++) { const c = l[i]; if (q) { if (c === q) q = ''; continue; } if (c === '"' || c === "'") q = c; else if (c === '#' && (i === 0 || /\s/.test(l[i - 1]))) return l.slice(0, i); } return l; };

/** Parses the YAML subset; throws with a line number when the indentation does not make sense. */
export function parseYaml(text: string): Json {
  const lines = text.replace(/\r/g, '').split('\n').map((raw, i) => ({ raw: stripComment(raw).replace(/\s+$/, ''), no: i + 1 })).filter((l) => l.raw.trim() && l.raw.trim() !== '---' && l.raw.trim() !== '...');
  let pos = 0;
  const indentOf = (l: string) => l.length - l.trimStart().length;
  const block = (indent: number): Json => {
    if (pos >= lines.length) return null;
    const first = lines[pos].raw.trimStart();
    if (first.startsWith('- ') || first === '-') {
      const arr: Json[] = [];
      while (pos < lines.length && indentOf(lines[pos].raw) === indent && /^-( |$)/.test(lines[pos].raw.trimStart())) {
        const rest = lines[pos].raw.trimStart().slice(1).trim();
        pos++;
        if (!rest) arr.push(pos < lines.length && indentOf(lines[pos].raw) > indent ? block(indentOf(lines[pos].raw)) : null);
        else if (/^[^"'[{][^:]*:( |$)/.test(rest)) {
          // "- key: value" starts a map inside the list item.
          lines.splice(pos, 0, { raw: ' '.repeat(indent + 2) + rest, no: lines[pos - 1].no });
          arr.push(block(indent + 2));
        } else arr.push(scalar(rest));
      }
      return arr;
    }
    const obj: Record<string, Json> = {};
    while (pos < lines.length && indentOf(lines[pos].raw) === indent) {
      const t = lines[pos].raw.trim();
      const m = /^("[^"]*"|'[^']*'|[^:]+?)\s*:(?:\s+(.*)|$)/.exec(t);
      if (!m) throw new Error(`YAML line ${lines[pos].no}: expected "key: value"`);
      const k = m[1].replace(/^["']|["']$/g, '');
      const v = m[2];
      pos++;
      if (v != null && v !== '' && v !== '|' && v !== '>') obj[k] = scalar(v);
      else if (v === '|' || v === '>') {
        const parts: string[] = [];
        while (pos < lines.length && indentOf(lines[pos].raw) > indent) parts.push(lines[pos++].raw.trim());
        obj[k] = parts.join(v === '|' ? '\n' : ' ');
      } else obj[k] = pos < lines.length && indentOf(lines[pos].raw) > indent ? block(indentOf(lines[pos].raw)) : pos < lines.length && indentOf(lines[pos].raw) === indent && /^-( |$)/.test(lines[pos].raw.trimStart()) ? block(indent) : null;
    }
    if (pos < lines.length && indentOf(lines[pos].raw) > indent) throw new Error(`YAML line ${lines[pos].no}: unexpected indentation`);
    return obj;
  };
  if (!lines.length) return null;
  return block(indentOf(lines[0].raw));
}

/** JSON first, then YAML when the name or content suggests it; null when neither parses. */
export function parseStructured(text: string, name = ''): { data: Json; format: 'JSON' | 'YAML' } | null {
  const t = text.trim();
  if (!t) return null;
  if (/^[[{]/.test(t)) {
    try { return { data: JSON.parse(t), format: 'JSON' }; } catch { /* maybe YAML flow */ }
  }
  if (/\.ya?ml$/i.test(name) || /^[\w"'-][^\n]*:\s/m.test(t)) {
    try { const d = parseYaml(t); if (d && typeof d === 'object') return { data: d, format: 'YAML' }; } catch { return null; }
  }
  return null;
}

const show = (v: Json | undefined): string => (v === undefined ? '' : typeof v === 'string' ? JSON.stringify(v) : JSON.stringify(v)?.slice(0, 160) || 'null');
const kindOf = (v: Json) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);

/** Changes between two parsed documents, by path. Arrays compare by index. Capped at `max` changes. */
export function structuralDiff(a: Json, b: Json, max = 500): StructChange[] {
  const out: StructChange[] = [];
  const walk = (x: Json | undefined, y: Json | undefined, path: string) => {
    if (out.length >= max) return;
    if (x === undefined) return void out.push({ path, kind: 'added', before: '', after: show(y) });
    if (y === undefined) return void out.push({ path, kind: 'removed', before: show(x), after: '' });
    if (kindOf(x) !== kindOf(y)) return void out.push({ path, kind: 'type', before: show(x), after: show(y) });
    if (Array.isArray(x) && Array.isArray(y)) {
      for (let i = 0; i < Math.max(x.length, y.length); i++) walk(x[i], y[i], `${path}[${i}]`);
      return;
    }
    if (x && y && typeof x === 'object' && typeof y === 'object') {
      const X = x as Record<string, Json>;
      const Y = y as Record<string, Json>;
      for (const k of new Set([...Object.keys(X), ...Object.keys(Y)])) walk(k in X ? X[k] : undefined, k in Y ? Y[k] : undefined, path ? `${path}.${/^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k)}` : /^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k));
      return;
    }
    if (x !== y) out.push({ path, kind: 'changed', before: show(x), after: show(y) });
  };
  walk(a, b, '');
  return out.map((c) => ({ ...c, path: c.path || '(root)' }));
}

/* ───────────── unified diff ───────────── */

export interface PatchFile {
  path: string;
  oldPath: string;
  before: string;
  after: string;
  add: number;
  del: number;
}

/**
 * Files in a unified diff. Each side is rebuilt from the hunks only (context, removed and added lines); gaps between
 * hunks become a "⋯ lines N–M not in the patch" line so line positions stay readable.
 */
export function parseUnifiedDiff(text: string): PatchFile[] {
  const out: PatchFile[] = [];
  const lines = text.replace(/\r/g, '').split('\n');
  let cur: (PatchFile & { a: string[]; b: string[]; lastA: number; lastB: number }) | null = null;
  const done = () => { if (cur) out.push({ path: cur.path, oldPath: cur.oldPath, before: cur.a.join('\n'), after: cur.b.join('\n'), add: cur.add, del: cur.del }); cur = null; };
  let inHunk = false;
  let remA = 0;
  let remB = 0;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.startsWith('diff --git ')) { done(); const m = /diff --git a\/(.+?) b\/(.+)$/.exec(l); cur = { path: m ? m[2] : '', oldPath: m ? m[1] : '', before: '', after: '', add: 0, del: 0, a: [], b: [], lastA: 0, lastB: 0 }; inHunk = false; continue; }
    if (l.startsWith('--- ') && lines[i + 1] && lines[i + 1].startsWith('+++ ')) {
      const from = l.slice(4).replace(/^a\//, '').replace(/\t.*$/, '');
      const to = lines[i + 1].slice(4).replace(/^b\//, '').replace(/\t.*$/, '');
      if (!cur || cur.a.length || cur.b.length) { done(); cur = { path: '', oldPath: '', before: '', after: '', add: 0, del: 0, a: [], b: [], lastA: 0, lastB: 0 }; }
      cur.oldPath = from === '/dev/null' ? '' : from;
      cur.path = to === '/dev/null' ? from : to;
      i++;
      inHunk = false;
      continue;
    }
    const h = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(l);
    if (h && cur) {
      const aStart = +h[1];
      const bStart = +h[3];
      if (aStart > cur.lastA + 1 && cur.lastA > 0) cur.a.push(`⋯ lines ${cur.lastA + 1}–${aStart - 1} not in the patch`);
      if (bStart > cur.lastB + 1 && cur.lastB > 0) cur.b.push(`⋯ lines ${cur.lastB + 1}–${bStart - 1} not in the patch`);
      cur.lastA = aStart - 1;
      cur.lastB = bStart - 1;
      // The header's counts say where the hunk ends (a missing count means 1).
      remA = h[2] == null ? 1 : +h[2];
      remB = h[4] == null ? 1 : +h[4];
      inHunk = remA > 0 || remB > 0;
      continue;
    }
    if (!cur || !inHunk) continue;
    if (l.startsWith('\\')) continue; // "\ No newline at end of file"
    if (l.startsWith('-')) { cur.a.push(l.slice(1)); cur.lastA++; cur.del++; remA--; }
    else if (l.startsWith('+')) { cur.b.push(l.slice(1)); cur.lastB++; cur.add++; remB--; }
    else if (l.startsWith(' ') || l === '') { cur.a.push(l.slice(1)); cur.b.push(l.slice(1)); cur.lastA++; cur.lastB++; remA--; remB--; }
    inHunk = remA > 0 || remB > 0;
  }
  done();
  return out.filter((f) => f.path);
}

/** True when text looks like a unified diff. */
export const looksLikePatch = (t: string): boolean => /^(diff --git |--- \S)/m.test(t) && /^@@ -\d+/m.test(t);
