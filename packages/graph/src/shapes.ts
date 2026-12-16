/**
 * opendevv-graph/shapes.ts
 *
 * Response shape checks: does the code that calls an HTTP route read fields the route's handler never sends?
 * (code graph API-impact "consumer shape mismatch", done here from the graph and the file texts.)
 *
 *   sent   the top-level keys of the object literals the handler responds with: res.json({…}), res.send({…}),
 *          res.status(n).json({…}), Response.json({…}), NextResponse.json({…}), jsonify({…}) and `return {…}` in
 *          Python handlers. A spread (`...x`) makes the shape open: nothing can be called missing.
 *   read   in each consumer file, the variables that hold the response body are followed: `const x = await
 *          apiGet(url…)`, `fetch(url).then(r => r.json()).then(setX)`, React state set from it (`[x, setX]`),
 *          and `x.map((o) => …)` items; their `.field` reads are collected.
 *   missing  read but never sent (likely a bug or a stale client); unused  sent but never read (information).
 * Heuristic and local to one file per consumer; it says which variable it followed so a person can check.
 */
import type { CodeGraph } from './indexer';
import type { Knowledge } from './knowledge';
import { knowledgeOf } from './knowledge';
import { routeMap } from './api';

export interface ShapeReport {
  route: string;
  handler: string;
  handlerAt: string;
  sent: string[];
  open: boolean;
  consumers: { file: string; line: number; via: string; read: string[]; missing: string[] }[];
  unused: string[];
}

const IGNORE = new Set(['length', 'map', 'filter', 'forEach', 'reduce', 'find', 'some', 'every', 'slice', 'concat', 'includes', 'indexOf', 'join', 'then', 'catch', 'finally', 'json', 'text', 'ok', 'headers', 'toString', 'valueOf', 'sort', 'push', 'keys', 'values', 'entries']);

/** Top-level keys of the object literal that starts at `open` ("{"). */
function keysAt(t: string, open: number): { keys: string[]; open: boolean } {
  const keys: string[] = [];
  let depth = 0;
  let i = open;
  let token = '';
  let expectKey = true;
  let spread = false;
  for (; i < t.length; i++) {
    const ch = t[i];
    if (ch === '{' || ch === '[' || ch === '(') {
      depth++;
      if (depth > 1) expectKey = false;
      continue;
    }
    if (ch === '}' || ch === ']' || ch === ')') {
      depth--;
      if (depth === 0) {
        if (expectKey && /^[A-Za-z_$][\w$]*$/.test(token.trim())) keys.push(token.trim()); // shorthand last key
        break;
      }
      continue;
    }
    if (depth !== 1) continue;
    if (ch === "'" || ch === '"' || ch === '`') {
      const end = t.indexOf(ch, i + 1);
      if (expectKey) token = t.slice(i + 1, end);
      i = end < 0 ? t.length : end;
      continue;
    }
    if (ch === ',') {
      if (expectKey && /^[A-Za-z_$][\w$]*$/.test(token.trim())) keys.push(token.trim());
      token = '';
      expectKey = true;
      continue;
    }
    if (ch === ':' && expectKey) {
      const k = token.trim();
      if (k) keys.push(k.replace(/^['"]|['"]$/g, ''));
      expectKey = false;
      token = '';
      continue;
    }
    if (expectKey) {
      token += ch;
      if (/^\s*\.\.\./.test(token)) spread = true;
    }
  }
  return { keys: [...new Set(keys.filter((k) => !k.startsWith('...')))], open: spread };
}

const RESPOND = /\b(?:res(?:\.status\s*\([^)]*\))?\.(?:json|send)|Response\.json|NextResponse\.json|jsonify|reply\.send|ctx\.body\s*=)\s*\(?\s*\{/g;

function sentBy(text: string, py: boolean): { keys: string[]; open: boolean } {
  const keys = new Set<string>();
  let open = false;
  for (const m of text.matchAll(RESPOND)) {
    const r = keysAt(text, (m.index ?? 0) + m[0].length - 1);
    r.keys.forEach((k) => keys.add(k));
    open = open || r.open;
  }
  if (py) for (const m of text.matchAll(/\breturn\s+\{/g)) keysAt(text, (m.index ?? 0) + m[0].length - 1).keys.forEach((k) => keys.add(k));
  // error bodies ({ error }) are not what a consumer reads on success
  keys.delete('error');
  keys.delete('message');
  return { keys: [...keys], open };
}

/** Fields read from the response body in a consumer file, following the variables that hold it. */
function readBy(text: string, url: string): { read: string[]; via: string; line: number } | null {
  const esc = url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/:param|:\w+/g, "[^'\"`]*");
  const at = text.search(new RegExp(`['"\`]${esc.replace(/\/$/, '')}`));
  if (at < 0) return null;
  const line = text.slice(0, at).split('\n').length;
  const holders = new Set<string>();
  const items = new Set<string>();
  // const x = await call(url…)
  const lineStart = text.lastIndexOf('\n', at) + 1;
  const dm = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:await\s+)?/.exec(text.slice(lineStart, at));
  if (dm) holders.add(dm[1]);
  // .then(setX) / .then((x) => …) after the call
  const tail = text.slice(at, at + 400);
  const then = /\.then\(\s*(?:\(?\s*([A-Za-z_$][\w$]*)\s*\)?\s*=>|([A-Za-z_$][\w$]*)\s*\))/g;
  for (const t of tail.matchAll(then)) {
    if (t[2] && /^set[A-Z]/.test(t[2])) {
      const state = new RegExp(`\\[\\s*([A-Za-z_$][\\w$]*)\\s*,\\s*${t[2]}\\s*\\]`).exec(text);
      if (state) holders.add(state[1]);
    } else if (t[1] && t[1] !== 'r' && t[1] !== 'res' && t[1] !== 'response') holders.add(t[1]);
  }
  // setX(v) with v a holder → x holds it too
  for (const h of [...holders])
    for (const s of text.matchAll(new RegExp(`\\b(set[A-Z][\\w$]*)\\(\\s*${h}\\s*\\)`, 'g'))) {
      const state = new RegExp(`\\[\\s*([A-Za-z_$][\\w$]*)\\s*,\\s*${s[1]}\\s*\\]`).exec(text);
      if (state) holders.add(state[1]);
    }
  if (!holders.size) return { read: [], via: '(no variable holds the body)', line };
  // array holders: x.map((o) => …) → o is an item
  for (const h of holders) for (const mm of text.matchAll(new RegExp(`\\b${h}\\.(?:map|forEach|filter|find|some|every)\\(\\s*\\(?\\s*([A-Za-z_$][\\w$]*)`, 'g'))) items.add(mm[1]);
  const read = new Set<string>();
  for (const v of [...holders, ...items]) for (const mm of text.matchAll(new RegExp(`\\b${v}(?:\\?)?\\.([A-Za-z_$][\\w$]*)`, 'g'))) if (!IGNORE.has(mm[1])) read.add(mm[1]);
  return { read: [...read], via: [...holders].join(', ') + (items.size ? ` (items: ${[...items].join(', ')})` : ''), line };
}

/** Shape reports for every route with a handler and at least one consumer. */
export function shapeCheck(g: CodeGraph, k: Knowledge | null = knowledgeOf(g)): { reports: ShapeReport[]; text: string } {
  if (!k) return { reports: [], text: 'The shape check needs the knowledge layer (file texts); it is built after indexing.' };
  const reports: ShapeReport[] = [];
  for (const r of routeMap(g).data.routes) {
    const h = (g.out.get(r.id) || []).find((e) => e.type === 'HANDLES');
    const hn = h ? g.nodes.get(h.to) : null;
    if (!hn || !hn.line || !r.consumers.length) continue;
    const text = (k.texts.get(hn.file) || '').split('\n').slice(hn.line - 1, hn.end || hn.line + 40).join('\n');
    const sent = sentBy(text, /\.py$/.test(hn.file));
    if (!sent.keys.length) continue;
    const path = r.name.slice(r.name.indexOf(' ') + 1);
    const consumers: ShapeReport['consumers'] = [];
    const readAll = new Set<string>();
    for (const file of r.consumers) {
      if (g.facts.get(file)?.isTest) continue;
      const t = k.texts.get(file);
      const urls = (g.facts.get(file)?.urls || []).map((u) => u.path).filter((u) => u.replace(/:\w+/g, ':p').endsWith(path.replace(/:\w+/g, ':p').replace(/\/$/, '')) || u.replace(/:\w+/g, ':p').endsWith(path.replace(/:\w+/g, ':p')));
      if (!t || !urls.length) continue;
      const rd = readBy(t, urls[0].replace(/:param$/, ''));
      if (!rd) continue;
      rd.read.forEach((x) => readAll.add(x));
      consumers.push({ file, line: rd.line, via: rd.via, read: rd.read, missing: sent.open ? [] : rd.read.filter((x) => !sent.keys.includes(x)) });
    }
    if (!consumers.length) continue;
    reports.push({ route: r.name, handler: hn.name, handlerAt: `${hn.file}:${hn.line}`, sent: sent.keys, open: sent.open, consumers, unused: sent.keys.filter((x) => !readAll.has(x)) });
  }
  const bad = reports.filter((r) => r.consumers.some((c) => c.missing.length));
  const text = reports.length
    ? [
        `Response shapes: ${reports.length} route${reports.length === 1 ? '' : 's'} checked, ${bad.length} with fields read but never sent.`,
        ...reports.map((r) => [`${r.route} → ${r.handler} (${r.handlerAt}) sends {${r.sent.join(', ')}}${r.open ? ' + spread' : ''}`, ...r.consumers.map((c) => `  ${c.file}:${c.line} reads {${c.read.join(', ') || '—'}} via ${c.via}${c.missing.length ? ` · MISSING ${c.missing.join(', ')}` : ''}`)].join('\n')),
      ].join('\n')
    : 'Response shapes: no route with a handler and a consumer in this repository.';
  return { reports, text };
}
