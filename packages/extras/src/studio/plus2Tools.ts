/**
 * extras/studio/plus2Tools.ts
 *
 * Pure helpers for the Studio tools' round-16f features (no UI state):
 *   stores      custom templates and code snippets per tool (search, tags, import / export)
 *   code        code blocks in an answer, a local lint of generated code, running JS in a sandboxed worker
 *   documents   readability and length stats, a table of contents, assumptions, a consistency check across a
 *               suite, milestones and risks pulled from documents (for the charts), a docs-site .zip
 *   doc checks  README commands vs package.json scripts, broken internal links, @param mismatches, missing
 *               @returns, OpenAPI 3.1 from Express routes, CODEOWNERS suggestions, a CI snippet for doc health
 */
import { parse as parseJavaScript } from 'acorn';
import { textStats } from './text';

/* ───────────── stores ───────────── */

export interface UserTemplate { id: string; name: string; text: string; at: number }
export interface Snippet { id: string; name: string; code: string; tags: string[]; at: number }

const read = <T>(k: string, d: T): T => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : (v as T); } catch { return d; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* quota */ } };
export const uid = () => Math.random().toString(36).slice(2, 10);

export const templatesKey = (tool: string) => `opendevv.extras.${tool}.userTemplates`;
export const loadTemplates = (tool: string) => read<UserTemplate[]>(templatesKey(tool), []);
export const saveTemplates = (tool: string, l: UserTemplate[]) => write(templatesKey(tool), l);
export const snippetsKey = 'opendevv.extras.codewhisper.snippets';
export const loadSnippets = () => read<Snippet[]>(snippetsKey, []);
export const saveSnippets = (l: Snippet[]) => write(snippetsKey, l);

/** Templates from an export file; throws a readable error. */
export function parseTemplates(text: string): UserTemplate[] {
  const j = JSON.parse(text);
  const items = Array.isArray(j) ? j : Array.isArray(j.templates) ? j.templates : null;
  if (!items) throw new Error('No "templates" list in that file.');
  return items.filter((x: { name?: unknown; text?: unknown }) => x && typeof x.name === 'string' && typeof x.text === 'string').map((x: { name: string; text: string }) => ({ id: uid(), name: x.name, text: x.text, at: Date.now() }));
}

/* ───────────── code ───────────── */

/** Fenced code blocks in Markdown, with their language. */
export function codeBlocks(md: string): { lang: string; code: string }[] {
  return [...String(md || '').matchAll(/```([\w+#.-]*)\n([\s\S]*?)```/g)].map((m) => ({ lang: m[1] || 'text', code: m[2].replace(/\n$/, '') }));
}

/** Quick local checks of generated code (not a full linter). */
export function lintCode(code: string, lang = ''): string[] {
  const out: string[] = [];
  const l = lang.toLowerCase();
  const js = /js|ts|javascript|typescript|tsx|jsx/.test(l) || (!l && /\b(const|let|function|=>)\b/.test(code));
  const pairs: [string, string][] = [['(', ')'], ['[', ']'], ['{', '}']];
  const stripped = code.replace(/(["'`])(?:\\.|(?!\1).)*\1/g, '""').replace(/\/\/.*$/gm, '').replace(/#.*$/gm, (m) => (js ? m : ''));
  for (const [a, b] of pairs) { const n = stripped.split(a).length - stripped.split(b).length; if (n) out.push(`Unbalanced ${a}${b}: ${n > 0 ? n + ' not closed' : -n + ' extra closing'}.`); }
  if (js && /\bconsole\.log\(/.test(code)) out.push('console.log left in the code.');
  if (/\bdebugger\b/.test(code)) out.push('debugger statement left in the code.');
  if (/\b(TODO|FIXME|XXX)\b/.test(code)) out.push('TODO / FIXME markers remain.');
  if (js && /:\s*any\b/.test(code)) out.push('Uses the any type.');
  if (/\beval\s*\(|new Function\s*\(/.test(code)) out.push('Uses eval or new Function.');
  if (/\bexcept\s*:/.test(code)) out.push('Bare except: catches everything.');
  if (js && /==[^=]/.test(stripped.replace(/[!=]==/g, ''))) out.push('Loose equality (==) used.');
  return out;
}

/** JS syntax check (TypeScript-only syntax is removed naively first). Returns the error text or ''. */
export function syntaxCheck(code: string, lang = ''): string {
  let src = code;
  if (/ts|typescript|tsx/.test(lang.toLowerCase())) src = src.replace(/:\s*[A-Za-z_$][\w$<>[\]|&, ]*(?=[,)=;{])/g, '').replace(/^\s*(export\s+)?(interface|type)\s+[\s\S]*?^\}/gm, '').replace(/\bas\s+[A-Za-z_$][\w$<>[\]]*/g, '').replace(/<[A-Z][\w, ]*>(?=\()/g, '');
  try {
    parseJavaScript(src, { ecmaVersion: 'latest', sourceType: 'module', allowReturnOutsideFunction: true });
    return '';
  } catch (e) { return String((e as Error).message || e); }
}

/** Runs JavaScript in a Web Worker with a 2-second limit; returns console output and the result or error. */
export function runInWorker(code: string, timeoutMs = 2000): Promise<{ logs: string[]; error: string; ms: number }> {
  // Only the sandbox may evaluate code. Its worker inherits the preview's
  // network policy and cannot reach application storage or native methods.
  return new Promise((resolve) => {
    const frame = document.createElement('iframe');
    const ticket = crypto.randomUUID();
    const channel = new MessageChannel();
    let started = performance.now();
    let running = false;
    let finished = false;
    function finish(logs: string[], error: string, ms = Math.round(performance.now() - started)) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      window.removeEventListener('message', ready);
      channel.port1.close();
      channel.port2.close();
      frame.remove();
      resolve({ logs, error, ms });
    }
    function ready(event: MessageEvent) {
      if (event.source !== frame.contentWindow || event.origin !== 'null' ||
          event.data?.kind !== 'preview-host' || event.data.ticket !== ticket) return;
      window.removeEventListener('message', ready);
      const body = code.replace(/^\s*import\s.*$/gm, '').replace(/^\s*export\s+(default\s+)?/gm, '');
      frame.contentWindow?.postMessage({ kind: 'run', ticket, code: body }, '*', [channel.port2]);
    }
    // Loading the frame and starting its worker have a separate deadline.
    // The sample cannot consume or renew the startup allowance.
    let timer = setTimeout(() => finish([], 'Timed out starting the isolated runner.'), 5000);
    channel.port1.onmessage = ({ data }) => {
      if (finished) return;
      if (!running && data?.kind === 'started') {
        running = true;
        started = performance.now();
        clearTimeout(timer);
        timer = setTimeout(() => finish([], 'Stopped after ' + timeoutMs / 1000 + ' s (endless loop?)', timeoutMs), timeoutMs);
        return;
      }
      if (typeof data?.error !== 'string' || (!data.error && !Array.isArray(data.logs))) {
        finish([], 'Invalid worker response.');
        return;
      }
      const logs = Array.isArray(data.logs) ? data.logs.slice(0, 500).filter((line: unknown) => typeof line === 'string') : [];
      finish(logs, data.error, Number.isFinite(data.ms) ? data.ms : undefined);
    };
    frame.hidden = true;
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.src = '/preview.html#' + ticket;
    frame.onerror = () => finish([], 'Could not open the isolated runner.');
    window.addEventListener('message', ready);
    document.body.append(frame);
  });
}

/* ───────────── documents ───────────── */

export function docStats(md: string): { words: number; minutes: number; grade: string; headings: number } {
  const s = textStats(md);
  const words = (md.match(/\b[\w'-]+\b/g) || []).length;
  return { words, minutes: Math.max(1, Math.round(words / 230)), grade: (s as unknown as { readability?: string; flesch?: number }).readability || (typeof (s as unknown as { flesch?: number }).flesch === 'number' ? `Flesch ${Math.round((s as unknown as { flesch: number }).flesch)}` : ''), headings: (md.match(/^#{1,4}\s/gm) || []).length };
}

/** Headings for a table of contents (level, text, anchor). */
export function toc(md: string): { level: number; text: string; anchor: string }[] {
  return [...String(md || '').matchAll(/^(#{1,3})\s+(.+)$/gm)].map((m) => ({ level: m[1].length, text: m[2].replace(/[*_`]/g, ''), anchor: m[2].toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') }));
}

/** Lines that state an assumption ("Assumption: …", "We assume …", items under an Assumptions heading). */
export function assumptions(md: string): string[] {
  const out: string[] = [];
  const lines = String(md || '').split('\n');
  let inSec = false;
  for (const l of lines) {
    if (/^#{1,4}\s+assumptions?\b/i.test(l)) { inSec = true; continue; }
    if (/^#{1,4}\s/.test(l)) inSec = false;
    const item = l.replace(/^\s*[-*\d.]+\s+/, '').trim();
    if ((inSec && /^\s*[-*\d]/.test(l) && item) || /\b(assum(e|es|ption)|we expect that)\b/i.test(l)) out.push(item || l.trim());
  }
  return [...new Set(out)].slice(0, 20);
}

/** Names and numbers that differ across documents of a suite (e.g. "Postgres" vs "MySQL", "99.9%" vs "99.95%"). */
export function consistency(docs: { label: string; text: string }[]): string[] {
  const issues: string[] = [];
  const groups: [string, RegExp][] = [['database', /\b(Postgres|PostgreSQL|MySQL|MongoDB|SQLite|DynamoDB|Redis)\b/g], ['cloud', /\b(AWS|GCP|Azure|Cloudflare|Vercel)\b/g], ['framework', /\b(React|Vue|Angular|Svelte|Next\.js|Django|Rails|Spring|FastAPI|Express)\b/g], ['uptime', /\b99(?:\.\d+)?%/g]];
  for (const [name, re] of groups) {
    const per = docs.map((d) => ({ label: d.label, found: [...new Set((d.text.match(re) || []).map((x) => x === 'PostgreSQL' ? 'Postgres' : x))] })).filter((x) => x.found.length);
    const all = [...new Set(per.flatMap((x) => x.found))];
    if (all.length > 1 && per.length > 1) issues.push(`${name}: ${per.map((x) => `${x.label} says ${x.found.join(' / ')}`).join('; ')}`);
  }
  return issues;
}

/** Milestones (name + week or date) from a launch plan, for the timeline chart. */
export function milestones(md: string): { name: string; when: string }[] {
  const out: { name: string; when: string }[] = [];
  for (const l of String(md || '').split('\n')) {
    const m = /^\s*(?:[-*]|\|)\s*(?:\*\*)?([^|*:]{3,60}?)(?:\*\*)?\s*[|:–-]\s*(week\s*\d+|w\d+|q[1-4](?:\s*\d{4})?|\d{4}-\d{2}-\d{2}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*\s*\d*)/i.exec(l);
    if (m) out.push({ name: m[1].trim(), when: m[2].trim() });
  }
  return out.slice(0, 12);
}

/** Risks with likelihood and impact (low / medium / high), for the risk matrix. */
export function risks(md: string): { risk: string; likelihood: number; impact: number }[] {
  const lv = (s: string) => (/high/i.test(s) ? 3 : /med/i.test(s) ? 2 : /low/i.test(s) ? 1 : 0);
  const out: { risk: string; likelihood: number; impact: number }[] = [];
  for (const l of String(md || '').split('\n')) {
    if (!/^\s*\|/.test(l) || /^\s*\|\s*-/.test(l)) continue;
    const cells = l.split('|').map((x) => x.trim()).filter(Boolean);
    const levels = cells.map(lv).filter((x) => x > 0);
    if (cells.length >= 3 && levels.length >= 2 && !/likelihood|impact|risk\s*\|/i.test(l)) out.push({ risk: cells[0].replace(/\*\*/g, ''), likelihood: levels[0], impact: levels[1] });
  }
  return out.slice(0, 16);
}

/* ───────────── doc checks ───────────── */

export interface DocIssue { kind: string; file: string; text: string }

/** README commands (npm run x, yarn x, pnpm x) that package.json does not define. */
export function staleCommands(files: { path: string; text: string }[]): DocIssue[] {
  const pkg = files.find((f) => /(^|\/)package\.json$/.test(f.path));
  if (!pkg) return [];
  let scripts: Record<string, string> = {};
  try { scripts = JSON.parse(pkg.text).scripts || {}; } catch { return []; }
  const out: DocIssue[] = [];
  for (const f of files.filter((x) => /\.(md|mdx)$/i.test(x.path))) {
    for (const m of f.text.matchAll(/\b(?:npm run|yarn|pnpm(?: run)?|bun run)\s+([\w:.-]+)/g)) {
      const name = m[1];
      if (['install', 'add', 'i', 'dlx', 'create', 'init', 'x'].includes(name)) continue;
      if (!(name in scripts)) out.push({ kind: 'command', file: f.path, text: `"${m[0]}" is documented but package.json has no "${name}" script.` });
    }
  }
  return out;
}

/** Relative Markdown links to files that do not exist, and #anchors that match no heading. */
export function brokenLinks(files: { path: string; text: string }[]): DocIssue[] {
  const paths = new Set(files.map((f) => f.path));
  const dir = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/') + 1) : '');
  const norm = (p: string) => { const out: string[] = []; for (const s of p.split('/')) { if (s === '..') out.pop(); else if (s && s !== '.') out.push(s); } return out.join('/'); };
  const out: DocIssue[] = [];
  for (const f of files.filter((x) => /\.(md|mdx)$/i.test(x.path))) {
    const anchors = new Set(toc(f.text).map((h) => h.anchor));
    for (const m of f.text.matchAll(/\]\(([^)\s]+)\)/g)) {
      const href = m[1];
      if (/^(https?:|mailto:|data:)/.test(href)) continue;
      const [p, hash] = href.split('#');
      if (!p && hash && !anchors.has(hash)) out.push({ kind: 'anchor', file: f.path, text: `#${hash} matches no heading.` });
      else if (p && !paths.has(norm(dir(f.path) + p)) && !paths.has(norm(p))) out.push({ kind: 'link', file: f.path, text: `${p} does not exist.` });
    }
  }
  return out;
}

/** JSDoc @param names that do not match the function's parameters, and functions that return a value without @returns. */
export function jsdocIssues(files: { path: string; text: string }[]): DocIssue[] {
  const out: DocIssue[] = [];
  for (const f of files.filter((x) => /\.(m?[jt]sx?)$/.test(x.path))) {
    const re = /\/\*\*([\s\S]*?)\*\/\s*(?:export\s+)?(?:async\s+)?function\s+(\w+)\s*\(([^)]*)\)[^{]*\{/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(f.text))) {
      const doc = m[1];
      const params = m[3].split(',').map((x) => x.trim().replace(/[?=:].*$/, '').replace(/^\.\.\./, '').replace(/^\{.*$/, '')).filter(Boolean);
      const documented = [...doc.matchAll(/@param\s+(?:\{[^}]*\}\s*)?\[?(\w+)/g)].map((x) => x[1]);
      if (documented.length) {
        const missing = params.filter((p) => !documented.includes(p));
        const extra = documented.filter((p) => !params.includes(p));
        if (missing.length || extra.length) out.push({ kind: 'param', file: f.path, text: `${m[2]}(): ${missing.length ? 'undocumented ' + missing.join(', ') : ''}${missing.length && extra.length ? '; ' : ''}${extra.length ? '@param for missing ' + extra.join(', ') : ''}` });
      }
      const bodyStart = m.index + m[0].length;
      const body = f.text.slice(bodyStart, bodyStart + 1500);
      if (/\breturn\s+[^;\s]/.test(body) && !/@returns?\b/.test(doc)) out.push({ kind: 'returns', file: f.path, text: `${m[2]}() returns a value but has no @returns.` });
    }
  }
  return out;
}

/** OpenAPI 3.1 (YAML) from Express-style routes: app.get('/path', …), router.post(…). */
export function openApiFromExpress(files: { path: string; text: string }[], title = 'API'): string {
  const ops: { method: string; path: string; file: string }[] = [];
  for (const f of files.filter((x) => /\.(m?[jt]sx?)$/.test(x.path))) for (const m of f.text.matchAll(/\b(?:app|router|\w+Router)\.(get|post|put|patch|delete)\(\s*['"`]([^'"`]+)['"`]/g)) ops.push({ method: m[1], path: m[2].replace(/:(\w+)/g, '{$1}'), file: f.path });
  const byPath = new Map<string, typeof ops>();
  ops.forEach((o) => byPath.set(o.path, [...(byPath.get(o.path) || []), o]));
  const lines = ['openapi: 3.1.0', 'info:', `  title: ${title}`, '  version: 1.0.0', 'paths:'];
  for (const [p, list] of byPath) {
    lines.push(`  ${p}:`);
    for (const o of list) {
      const params = [...p.matchAll(/\{(\w+)\}/g)].map((x) => x[1]);
      lines.push(`    ${o.method}:`, `      summary: ${o.method.toUpperCase()} ${p}`, `      description: Defined in ${o.file}`);
      if (params.length) lines.push('      parameters:', ...params.flatMap((n) => [`        - name: ${n}`, '          in: path', '          required: true', '          schema:', '            type: string']));
      if (['post', 'put', 'patch'].includes(o.method)) lines.push('      requestBody:', '        content:', '          application/json:', '            schema:', '              type: object');
      lines.push('      responses:', "        '200':", '          description: OK');
    }
  }
  if (!ops.length) lines.push('  {}');
  return lines.join('\n') + '\n';
}

/** CODEOWNERS lines: one owner placeholder per top-level folder that holds docs or code. */
export function codeowners(files: { path: string }[]): string {
  const tops = [...new Set(files.map((f) => (f.path.includes('/') ? f.path.split('/')[0] + '/' : '')).filter(Boolean))].sort();
  return ['# Suggested CODEOWNERS (replace the @owners)', '*.md @docs-owner', ...tops.map((t) => `/${t} @${t.replace(/\/$/, '')}-owner`), ''].join('\n');
}

/** A GitHub Actions job that fails when doc coverage drops under a threshold. */
export function healthCi(threshold: number): string {
  return ['name: Doc health', 'on: [pull_request]', 'jobs:', '  docs:', '    runs-on: ubuntu-latest', '    steps:', '      - uses: actions/checkout@v4', '      - uses: actions/setup-node@v4', '        with: { node-version: 22 }', `      - run: npx --yes documentation-coverage@latest --threshold ${threshold} src || (echo "Doc coverage under ${threshold}%" && exit 1)`, ''].join('\n');
}

/** A docs site skeleton (MkDocs and Docusaurus-ready Markdown) for the generated documents. */
export function docsSite(docs: { label: string; text: string }[], name: string): { path: string; text: string }[] {
  const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'doc';
  const pages = docs.map((d) => ({ path: `docs/${slug(d.label)}.md`, text: `---\ntitle: ${d.label}\n---\n\n${d.text}\n` }));
  return [...pages, { path: 'mkdocs.yml', text: [`site_name: ${name}`, 'nav:', ...docs.map((d) => `  - ${d.label}: ${slug(d.label)}.md`), ''].join('\n') }, { path: 'docs/index.md', text: `# ${name}\n\n${docs.map((d) => `- [${d.label}](${slug(d.label)}.md)`).join('\n')}\n` }];
}
