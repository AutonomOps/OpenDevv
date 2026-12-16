/**
 * opendevv-graph/contracts.ts
 *
 * Contract registry across repositories. Each indexed repository declares what it provides and what it consumes:
 *
 *   route    HTTP routes it serves (Route nodes, with the top-level fields its handler sends) / the calls it makes
 *            (fetch, axios, http, requests, ky, got, $fetch, api.get … with a literal or template path)
 *   tool     MCP or agent tools it defines (server.tool('x'), registerTool, { name, description } objects) / the tools
 *            it calls (callTool({ name }), callTool('x'))
 *   event    topics it emits or publishes / topics it listens or subscribes to (DOM and stream events are ignored)
 *   package  the package it publishes (manifest name and version) / its dependencies
 *
 * The registry lives in localStorage (`opendevv.graph.contracts`), so it spans every repository opened in OpenDevv and
 * survives reloads; the MCP launcher writes the same shape to .opendevv/contracts.json. contractBreaks() compares a
 * repository's new contracts with what the registry holds for it and names the consumers in other repositories that
 * a removed route, tool, event or response field would break. Matching ignores the host and treats :id, {id}, <id>,
 * [id] and template parts as the same path parameter.
 */
import type { CodeGraph } from './indexer';
import type { Knowledge } from './knowledge';

export type ContractKind = 'route' | 'tool' | 'event' | 'package';
export interface Contract {
  kind: ContractKind;
  role: 'provides' | 'consumes';
  key: string;
  file: string;
  line: number;
  fields?: string[];
  version?: string;
}
export interface RepoContracts {
  repo: string;
  name: string;
  at: number;
  contracts: Contract[];
}
export interface Registry {
  version: 1;
  repos: Record<string, RepoContracts>;
}
export interface ContractBreak {
  kind: ContractKind;
  key: string;
  why: string;
  /** Where the provider declared it (the route, the tool, package.json). */
  file: string;
  line: number;
  provider: string;
  consumers: { repo: string; file: string; line: number }[];
}

const STORE = 'opendevv.graph.contracts';

/**
 * The registry key of a repository: its last path segment, lower-cased, without ".git". The same repository opened
 * as a local folder ("zustand"), from GitHub ("pmndrs/zustand") or rebuilt from a pull request's head in CodeHawk
 * gets the same key, so a review compares against what the registry holds for it.
 */
export function repoKey(name: string): string {
  const last = String(name || '').trim().split(/[\\/]/).filter(Boolean).pop() || String(name || '');
  return last.replace(/\.git$/i, '').toLowerCase();
}
const MAX = 2500;

/** Path with the host stripped and every parameter spelled ':p'. */
export function normPath(p: string): string {
  let s = p.trim().replace(/^https?:\/\/[^/]+/i, '').replace(/^\$\{[^}]+\}/, '');
  s = s.split('?')[0].replace(/\$\{[^}]+\}/g, ':p').replace(/\/(:[\w]+|\{[^}]+\}|<[^>]+>|\[[^\]]+\])/g, '/:p');
  if (!s.startsWith('/')) return '';
  return s.length > 1 ? s.replace(/\/+$/, '') : s;
}
/** Package name of a 'name@version' key (scoped names start with @). */
export const pkgName = (key: string): string => (key.lastIndexOf('@') > 0 ? key.slice(0, key.lastIndexOf('@')) : key);
const pkgRange = (key: string): string => (key.lastIndexOf('@') > 0 ? key.slice(key.lastIndexOf('@') + 1) : '*');
const routeKey = (method: string, path: string): string => `${method.toUpperCase()} ${normPath(path)}`;

/** Do a provided and a consumed key name the same contract? */
export function sameContract(kind: ContractKind, provided: string, consumed: string): boolean {
  if (kind !== 'route') return kind === 'package' ? pkgName(provided) === pkgName(consumed) : provided === consumed;
  const [pm, pp] = provided.split(' ');
  const [cm, cp] = consumed.split(' ');
  // '*' on the consumer side: a call whose method could not be read (options built elsewhere)
  if (pm !== cm && pm !== 'ALL' && pm !== 'ANY' && cm !== '*') return false;
  const a = (pp || '').split('/');
  const b = (cp || '').split('/');
  return a.length === b.length && a.every((s, i) => s === b[i] || s === ':p' || b[i] === ':p');
}

/** Top-level keys of the first object literal on a line ({ a, b: 1, ...rest } → a, b). */
function objectKeys(line: string): string[] {
  const i = line.indexOf('{');
  if (i < 0) return [];
  let depth = 0;
  let cur = '';
  const parts: string[] = [];
  for (let j = i; j < line.length; j++) {
    const ch = line[j];
    if (ch === '{' || ch === '[' || ch === '(') {
      if (depth++ === 0) continue;
    } else if (ch === '}' || ch === ']' || ch === ')') {
      if (--depth === 0) {
        parts.push(cur);
        break;
      }
    } else if (ch === ',' && depth === 1) {
      parts.push(cur);
      cur = '';
      continue;
    }
    cur += ch;
  }
  return parts.map((s) => s.trim().replace(/^['"]|['"]?\s*:.*$/g, '').trim()).filter((s) => /^[A-Za-z_$][\w$]*$/.test(s));
}

const CALL = /(?<![\w$.])(?:(?<bare>fetch|\$fetch|useFetch|ofetch|axios|ky|got)|(?<obj>axios|ky|got|api|client|apiClient|httpClient|http|https|requests|httpx|superagent|\$http|this\.http|this\.api)\.(?<m>get|post|put|patch|delete|head|options|request))\s*\(\s*(?<q>[`'"])(?<url>[^`'"]+)\k<q>/g;
const TOOL_DEF = [/\b(?:server|mcp|app)\.(?:tool|registerTool)\s*\(\s*['"]([\w.\-/]+)['"]/g, /\b(?:registerTool|addTool|defineTool)\s*\(\s*(?:\{\s*name:\s*)?['"]([\w.\-/]+)['"]/g, /\bname:\s*['"]([a-z][\w\-]*)['"]\s*,\s*description:/g];
const TOOL_USE = [/\bcallTool\s*\(\s*(?:\{\s*name:\s*)?['"]([\w.\-/]+)['"]/g];
const EMIT = /\b(emit|publish|produce|enqueue|send)\s*\(\s*['"]([\w.:/\-]{3,})['"]/g;
const LISTEN = /\b(on|once|addListener|subscribe|consume|listen|handle)\s*\(\s*['"]([\w.:/\-]{3,})['"]/g;
const NOT_TOPIC = new Set('click change input submit keydown keyup keypress message error close open data end load unload resize scroll focus blur mousedown mouseup mousemove pointerdown pointerup pointermove touchstart touchend connection connect disconnect request response readable writable finish drain exit beforeunload storage visibilitychange popstate hashchange online offline ready line close-all SIGINT SIGTERM uncaughtException unhandledRejection warning abort timeout upgrade listening drop dragstart dragover dragend wheel contextmenu dblclick animationend transitionend'.split(' '));

/** Contracts the repository provides and consumes, read from the graph and the file texts. */
export function contractsOf(g: CodeGraph, k: Knowledge | null): Contract[] {
  const out: Contract[] = [];
  const text = (f: string): string[] => (k && k.texts.get(f) ? k.texts.get(f)!.split('\n') : []);
  // routes served, with the fields their handler sends
  for (const n of g.nodes.values()) {
    if (n.kind !== 'Route') continue;
    const m = n.name.match(/^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS|ALL|ANY)\s+(\S+)/i);
    if (!m || !normPath(m[2])) continue;
    const fields = new Set<string>();
    for (const e of g.out.get(n.id) || []) {
      if (e.type !== 'HANDLES') continue;
      const h = g.nodes.get(e.to);
      if (!h || !h.line || !h.end) continue;
      for (const ln of text(h.file).slice(h.line - 1, h.end)) if (/\b(res\.(json|send)|Response\.json|jsonify|return\s+(c\.)?json|ctx\.body\s*=|return\s*\{)/.test(ln)) objectKeys(ln).forEach((f) => fields.add(f));
    }
    out.push({ kind: 'route', role: 'provides', key: routeKey(m[1], m[2]), file: n.file, line: n.line, fields: [...fields].slice(0, 40) });
  }
  if (k) {
    for (const [file, t] of k.texts) {
      if (g.facts.get(file)?.isTest || /(^|\/)(node_modules|dist|build|vendor)\//.test(file)) continue;
      const lines = t.split('\n');
      if (/(^|\/)package\.json$/.test(file)) {
        try {
          const j = JSON.parse(t);
          if (j.name) out.push({ kind: 'package', role: 'provides', key: `${j.name}@${j.version || '*'}`, file, line: 1, version: j.version });
          for (const [dep, range] of Object.entries({ ...(j.dependencies || {}), ...(j.peerDependencies || {}) })) out.push({ kind: 'package', role: 'consumes', key: `${dep}@${range}`, file, line: Math.max(1, lines.findIndex((l) => l.includes(`"${dep}"`)) + 1) });
        } catch {
          /* not JSON */
        }
        continue;
      }
      if (!g.facts.has(file)) continue; // code files only
      lines.forEach((ln, i) => {
        if (ln.length > 600 || /^\s*(\/\/|#|\*)/.test(ln)) return;
        for (const m of ln.matchAll(CALL)) {
          const gr = m.groups || {};
          let method = (gr.m || '').toUpperCase();
          if (!method || method === 'REQUEST') {
            // fetch(url, { method: 'POST' }): read the options on this line and the next four
            // only this call's own arguments: stop where its parenthesis closes
            const tail = [ln.slice((m.index || 0) + m[0].length), ...lines.slice(i + 1, i + 6)].join('\n');
            let depth = 1;
            let k = 0;
            for (; k < tail.length && depth > 0; k++) {
              const ch = tail[k];
              if (ch === '(' || ch === '{' || ch === '[') depth++;
              else if (ch === ')' || ch === '}' || ch === ']') depth--;
            }
            const own = tail.slice(0, k);
            const mt = own.match(/\bmethod\s*:\s*['"`](\w+)['"`]/i);
            const opts = /^\s*,\s*[^\s)]/.test(own);
            method = mt ? mt[1].toUpperCase() : opts ? '*' : 'GET';
          }
          const p = normPath(gr.url || '');
          if (p) out.push({ kind: 'route', role: 'consumes', key: `${method} ${p}`, file, line: i + 1 });
        }
        for (const re of TOOL_DEF) for (const m of ln.matchAll(re)) out.push({ kind: 'tool', role: 'provides', key: m[1], file, line: i + 1 });
        for (const re of TOOL_USE) for (const m of ln.matchAll(re)) out.push({ kind: 'tool', role: 'consumes', key: m[1], file, line: i + 1 });
        for (const m of ln.matchAll(EMIT)) if (!NOT_TOPIC.has(m[2]) && (m[1] !== 'send' || /[.:/_-]/.test(m[2]))) out.push({ kind: 'event', role: 'provides', key: m[2], file, line: i + 1 });
        for (const m of ln.matchAll(LISTEN)) if (!NOT_TOPIC.has(m[2]) && /[.:/_-]|[a-z][A-Z]/.test(m[2])) out.push({ kind: 'event', role: 'consumes', key: m[2], file, line: i + 1 });
      });
    }
  }
  const seen = new Set<string>();
  return out.filter((c) => (seen.has(c.kind + c.role + c.key + c.file) ? false : (seen.add(c.kind + c.role + c.key + c.file), true))).slice(0, MAX);
}

/** In-memory copy (parsing localStorage on every render would be wasteful); saveRegistry keeps it current. */
let REG_CACHE: Registry | null = null;
export function loadRegistry(): Registry {
  if (REG_CACHE) return REG_CACHE;
  try {
    const r = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (r && r.version === 1 && r.repos) return (REG_CACHE = r);
  } catch {
    /* empty or private mode */
  }
  return (REG_CACHE = { version: 1, repos: {} });
}
export function saveRegistry(r: Registry): void {
  REG_CACHE = r;
  try {
    localStorage.setItem(STORE, JSON.stringify(r));
  } catch {
    /* quota: keep the in-memory registry */
  }
}

/** Consumers in other repositories of a contract that `provider` offers. */
export function consumersOf(reg: Registry, kind: ContractKind, key: string, provider: string): { repo: string; file: string; line: number }[] {
  const out: { repo: string; file: string; line: number }[] = [];
  for (const r of Object.values(reg.repos)) {
    if (r.repo === provider) continue;
    for (const c of r.contracts) if (c.kind === kind && c.role === 'consumes' && sameContract(kind, key, c.key)) out.push({ repo: r.name, file: c.file, line: c.line });
  }
  return out;
}

/** What a repository's new contracts would break for consumers in other repositories. */
export function contractBreaks(reg: Registry, repo: string, next: Contract[]): ContractBreak[] {
  const prev = reg.repos[repo];
  if (!prev) return [];
  const out: ContractBreak[] = [];
  for (const c of prev.contracts) {
    if (c.role !== 'provides') continue;
    if (c.kind === 'package') {
      // a published version that leaves the range other repositories ask for
      const name = pkgName(c.key);
      const now = next.find((x) => x.role === 'provides' && x.kind === 'package' && pkgName(x.key) === name);
      const nv = now && now.version;
      if (!nv || nv === c.version) continue;
      const users = Object.values(reg.repos)
        .filter((r) => r.repo !== repo)
        .flatMap((r) => r.contracts.filter((u) => u.kind === 'package' && u.role === 'consumes' && pkgName(u.key) === name && !satisfies(nv, pkgRange(u.key))).map((u) => ({ repo: r.name, file: u.file, line: u.line, range: pkgRange(u.key) })));
      if (users.length) out.push({ kind: 'package', key: name, file: now ? now.file : c.file, line: 1, why: `version ${nv} is outside the range ${users[0].range} used by ${users[0].repo}`, provider: prev.name, consumers: users.map(({ repo: rr, file, line }) => ({ repo: rr, file, line })) });
      continue;
    }
    const now = next.find((x) => x.role === 'provides' && x.kind === c.kind && sameContract(c.kind, x.key, c.key) && sameContract(c.kind, c.key, x.key));
    const consumers = consumersOf(reg, c.kind, c.key, repo);
    if (!consumers.length) continue;
    if (!now) out.push({ kind: c.kind, key: c.key, why: `${c.kind === 'route' ? 'route' : c.kind} removed`, file: c.file, line: c.line, provider: prev.name, consumers });
    else if (c.fields && now.fields) {
      const gone = c.fields.filter((f) => !now.fields!.includes(f));
      if (gone.length) out.push({ kind: c.kind, key: c.key, why: `response no longer sends ${gone.join(', ')}`, file: now.file, line: now.line, provider: prev.name, consumers });
    }
  }
  return out;
}

/** Stores a repository's contracts (keyed by repoKey); returns what changed and what that breaks elsewhere. */
export function registerRepo(g: CodeGraph, k: Knowledge | null): { contracts: Contract[]; breaks: ContractBreak[]; links: number } {
  const reg = loadRegistry();
  const key = repoKey(g.repoName);
  const contracts = contractsOf(g, k);
  const breaks = contractBreaks(reg, key, contracts);
  reg.repos[key] = { repo: key, name: g.repoName.split('/').pop() || g.repoName, at: Date.now(), contracts };
  saveRegistry(reg);
  return { contracts, breaks, links: registryLinks(reg).filter((l) => l.provider === g.repoName || l.consumer === g.repoName).length };
}

/** Every provider → consumer link between different repositories. */
export function registryLinks(reg: Registry): { kind: ContractKind; key: string; provider: string; consumer: string; file: string; line: number }[] {
  const out: { kind: ContractKind; key: string; provider: string; consumer: string; file: string; line: number }[] = [];
  const repos = Object.values(reg.repos);
  for (const p of repos)
    for (const c of p.contracts) {
      if (c.role !== 'provides') continue;
      for (const q of repos) {
        if (q.repo === p.repo) continue;
        for (const u of q.contracts) if (u.role === 'consumes' && u.kind === c.kind && sameContract(c.kind, c.key, u.key)) out.push({ kind: c.kind, key: c.key, provider: p.name, consumer: q.name, file: u.file, line: u.line });
      }
    }
  return out;
}

export function registryText(reg: Registry = loadRegistry(), focus?: string): string {
  const repos = Object.values(reg.repos);
  if (!repos.length) return 'Contract registry: empty. Index a repository with OpenDevv-Graph on to register what it provides and consumes.';
  const L = [`Contract registry: ${repos.length} repositor${repos.length === 1 ? 'y' : 'ies'}`];
  for (const r of repos) {
    const n = (kind: ContractKind, role: string) => r.contracts.filter((c) => c.kind === kind && c.role === role).length;
    L.push(`- ${r.name}: provides ${n('route', 'provides')} routes, ${n('tool', 'provides')} tools, ${n('event', 'provides')} events; consumes ${n('route', 'consumes')} routes, ${n('tool', 'consumes')} tools, ${n('event', 'consumes')} events, ${n('package', 'consumes')} packages`);
  }
  const links = registryLinks(reg).filter((l) => !focus || l.provider === focus || l.consumer === focus);
  L.push(links.length ? `Cross-repository links (${links.length}):` : 'No cross-repository links yet: open the other repositories with OpenDevv-Graph on.');
  for (const l of links.slice(0, 40)) L.push(`  ${l.consumer} ${l.file}:${l.line} → ${l.provider} ${l.kind} ${l.key}`);
  return L.join('\n');
}

/** Removes a repository from the registry (Settings → Forget, or when the repository is removed from OpenDevv). */
export function forgetRepo(key: string): boolean {
  const reg = loadRegistry();
  const k = repoKey(key);
  if (!reg.repos[k]) return false;
  delete reg.repos[k];
  saveRegistry(reg);
  return true;
}

/** One row per registered repository, for Settings. */
export function registrySummary(reg: Registry = loadRegistry()): { key: string; name: string; at: number; provides: number; consumes: number; links: number }[] {
  const links = registryLinks(reg);
  return Object.values(reg.repos)
    .map((r) => ({
      key: r.repo,
      name: r.name,
      at: r.at,
      provides: r.contracts.filter((x) => x.role === 'provides' && x.kind !== 'package').length,
      consumes: r.contracts.filter((x) => x.role === 'consumes' && x.kind !== 'package').length,
      links: links.filter((l) => l.provider === r.name || l.consumer === r.name).length,
    }))
    .sort((a, b) => b.at - a.at);
}

/* ───────────── package versions ───────────── */

const ver = (v: string): [number, number, number] | null => {
  const m = /^\s*v?(\d+)(?:\.(\d+|x|\*))?(?:\.(\d+|x|\*))?/.exec(v);
  return m ? [Number(m[1]), /^\d+$/.test(m[2] || '') ? Number(m[2]) : -1, /^\d+$/.test(m[3] || '') ? Number(m[3]) : -1] : null;
};
const cmp = (a: [number, number, number], b: [number, number, number]): number => a[0] - b[0] || Math.max(a[1], 0) - Math.max(b[1], 0) || Math.max(a[2], 0) - Math.max(b[2], 0);

/**
 * Does `version` satisfy an npm-style `range`? Supports *, x, exact, ^, ~, >, >=, <, <=, hyphen ranges, spaces
 * (and) and || (or). Protocols that are not versions (workspace:, file:, link:, git, URLs, tags) always match.
 */
export function satisfies(version: string, range: string): boolean {
  const v = ver(version);
  const r = String(range || '').trim();
  if (!v || !r || r === '*' || r === 'latest' || /^(workspace|file|link|git|github|npm|portal|patch):|^(https?:|git\+)|\//.test(r) || !/\d/.test(r)) return true;
  return r.split('||').some((alt) => {
    const hy = alt.match(/^\s*([^\s]+)\s+-\s+([^\s]+)\s*$/);
    const parts = hy ? [`>=${hy[1]}`, `<=${hy[2]}`] : alt.trim().split(/\s+/).filter(Boolean);
    return parts.every((p) => {
      const m = /^(\^|~|>=|<=|>|<|=)?\s*(.+)$/.exec(p);
      if (!m) return true;
      const op = m[1] || '';
      const w = ver(m[2]);
      if (!w) return true;
      const lo: [number, number, number] = [w[0], Math.max(w[1], 0), Math.max(w[2], 0)];
      if (op === '^') {
        const hi: [number, number, number] = w[0] > 0 ? [w[0] + 1, 0, 0] : w[1] > 0 ? [0, w[1] + 1, 0] : [0, 0, Math.max(w[2], 0) + 1];
        return cmp(v, lo) >= 0 && cmp(v, hi) < 0;
      }
      if (op === '~' || (!op && (w[1] < 0 || w[2] < 0))) {
        const hi: [number, number, number] = w[1] < 0 ? [w[0] + 1, 0, 0] : [w[0], w[1] + 1, 0];
        return cmp(v, lo) >= 0 && cmp(v, hi) < 0;
      }
      const d = cmp(v, lo);
      return op === '>' ? d > 0 : op === '>=' ? d >= 0 : op === '<' ? d < 0 : op === '<=' ? d <= 0 : d === 0;
    });
  });
}
