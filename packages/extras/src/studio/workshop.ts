/**
 * extras/studio/workshop.ts
 *
 * Round 16g "document workshop" logic for Blueprint AI and DocForge AI (values for the page are in plus3.ts):
 *   profile      company profile and style applied to every document (system prompt)
 *   snapshot     an unfinished suite survives a reload and can be resumed
 *   estimate     tokens, cost and time of a suite before it runs
 *   clarify      five clarifying questions, answered by typing or by voice (interview), added to the request
 *   outline      an editable outline written first; the document then follows it
 *   sections     split a document by headings, rewrite one section, comments per section
 *   facts        context-aware mode: stack, scripts, routes and env vars read from the attached files
 *   hand-offs    Flow IQ (Mermaid, SQL, OpenAPI), TestPilot (test plan), File Compare (two versions)
 *   exports      diagrams as SVG / PNG, docs to a GitHub pull request
 */
import { askJSON, ask } from '../ai';
import { estimateTokens } from '../tokens';
import { openTool } from '../state';
import { downloadBlob } from '../exporters';
import { zipBytes } from '../zip';
import { COMPARE_HANDOFF_KEY } from '../compare/controller';
import type { StudioFile } from './types';

const read = <T>(k: string, d: T): T => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : (v as T); } catch { return d; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked */ } };

/* ───────────── company profile ───────────── */

export interface Profile { on: boolean; company: string; product: string; audience: string; stack: string; standards: string; tone: string; terms: string }
export const PROFILE_KEY = 'opendevv.extras.profile';
export const emptyProfile = (): Profile => ({ on: false, company: '', product: '', audience: '', stack: '', standards: '', tone: '', terms: '' });
export const loadProfile = (): Profile => ({ ...emptyProfile(), ...read<Partial<Profile>>(PROFILE_KEY, {}) });
export const saveProfile = (p: Profile) => write(PROFILE_KEY, p);

/** The profile as a system-prompt block (empty when off or blank). */
export function profileBlock(p: Profile): string {
  if (!p.on) return '';
  const rows = [['Company', p.company], ['Product', p.product], ['Audience', p.audience], ['Stack', p.stack], ['Standards to follow', p.standards], ['Voice and style', p.tone], ['Use these terms', p.terms]].filter(([, v]) => v.trim());
  return rows.length ? `\n\nCompany profile (apply it to everything you write; do not repeat it back):\n${rows.map(([k, v]) => `- ${k}: ${v.trim()}`).join('\n')}` : '';
}

/* ───────────── suite snapshot (resume after reload) ───────────── */

export interface SuiteSnapshot { input: string; at: number; docs: { id: string; label: string; status: string; text: string }[] }
const snapKey = (tool: string) => `opendevv.extras.${tool}.suite`;
export function saveSnapshot(tool: string, input: string, docs: { id: string; label: string; status: string; text: string }[]): void {
  const open = docs.some((d) => d.status !== 'done');
  write(snapKey(tool), open ? { input, at: Date.now(), docs: docs.map((d) => ({ id: d.id, label: d.label, status: d.status, text: d.status === 'done' ? d.text : '' })) } : null);
}
export function loadSnapshot(tool: string): SuiteSnapshot | null {
  const s = read<SuiteSnapshot | null>(snapKey(tool), null);
  return s && Array.isArray(s.docs) && s.docs.some((d) => d.status !== 'done') && Date.now() - s.at < 7 * 86400000 ? s : null;
}
export const dropSnapshot = (tool: string) => write(snapKey(tool), null);

/* ───────────── estimate ───────────── */

/** Average output of one suite document (tokens) and writing speed; measured on test-mode runs (docs/research-studio-tools.md). */
const OUT_PER_DOC = 2400;
const TOKENS_PER_SECOND = 55;

export function estimateSuite(n: number, inputChars: number, parallel: boolean, price?: { in: number; out: number } | null): { tokensIn: number; tokensOut: number; seconds: number; usd: number | null } {
  const ctxPerDoc = estimateTokens('x'.repeat(Math.min(inputChars, 60000))) + 600;
  const tokensIn = n * ctxPerDoc + Math.max(0, n - 1) * 2250;
  const tokensOut = n * OUT_PER_DOC;
  const serial = (OUT_PER_DOC / TOKENS_PER_SECOND) * n;
  const seconds = parallel && n > 1 ? OUT_PER_DOC / TOKENS_PER_SECOND + (serial - OUT_PER_DOC / TOKENS_PER_SECOND) / 2 : serial;
  const usd = price ? (tokensIn / 1e6) * price.in + (tokensOut / 1e6) * price.out : null;
  return { tokensIn, tokensOut, seconds: Math.round(seconds), usd };
}

/* ───────────── clarifying questions ───────────── */

export interface Qa { q: string; a: string }

/** Five short questions whose answers would change the document most. */
export async function clarify(input: string, docLabel: string): Promise<Qa[]> {
  const r = await askJSON<{ questions: string[] }>({
    system: `You prepare to write a ${docLabel}. Ask the five questions whose answers would change the document most (users, scope, constraints, success measures, risks). Short, concrete, one idea each.`,
    prompt: `Request:\n${input.slice(0, 6000)}`,
    shape: '{"questions": ["…", "…", "…", "…", "…"]}',
    maxTokens: 700,
  });
  return (r.data && Array.isArray(r.data.questions) ? r.data.questions : []).slice(0, 5).map((q) => ({ q: String(q), a: '' }));
}

/** The answered questions as a block for the request. */
export const answersBlock = (qs: Qa[]) => { const done = qs.filter((x) => x.a.trim()); return done.length ? `\n\nClarifications:\n${done.map((x) => `- ${x.q}\n  ${x.a.trim()}`).join('\n')}` : ''; };

/** Reads a question aloud (speech synthesis); resolves when done or at once when the browser cannot speak. */
export function speak(text: string): Promise<void> {
  return new Promise((res) => {
    try {
      const S = window.speechSynthesis;
      if (!S) return res();
      const u = new SpeechSynthesisUtterance(text);
      u.onend = () => res();
      u.onerror = () => res();
      S.cancel();
      S.speak(u);
      setTimeout(res, 12000);
    } catch { res(); }
  });
}

/* ───────────── outline ───────────── */

export async function outlineFor(input: string, docLabel: string, files: StudioFile[]): Promise<string> {
  const r = await ask({
    system: `You plan a ${docLabel}. Return only an outline in Markdown: "## " headings in order, each followed by one to three "- " bullets saying what the section will cover. No prose before or after.`,
    prompt: `Request:\n${input.slice(0, 6000)}${files.length ? `\n\nAttached files: ${files.slice(0, 40).map((f) => f.path).join(', ')}` : ''}`,
    maxTokens: 900,
  });
  return r.text.trim();
}
export const outlineBlock = (outline: string) => (outline.trim() ? `\n\nFollow this outline exactly (same headings, same order; the bullets say what each section covers):\n${outline.trim()}` : '');

/* ───────────── sections ───────────── */

export interface Section { i: number; title: string; level: number; start: number; end: number }

/** Sections by "## " headings (or "# " when a document has no level-2 headings); code fences are skipped. */
export function sectionsOf(md: string): Section[] {
  const lines = md.split('\n');
  const want = lines.some((l) => /^##\s/.test(l)) ? 2 : 1;
  const out: Section[] = [];
  let off = 0, fence = false;
  lines.forEach((l) => {
    if (/^```/.test(l)) fence = !fence;
    const m = !fence && l.match(/^(#{1,6})\s+(.+)$/);
    if (m && m[1].length === want) { if (out.length) out[out.length - 1].end = off; out.push({ i: out.length, title: m[2].replace(/[*_`]/g, '').trim(), level: want, start: off, end: md.length }); }
    off += l.length + 1;
  });
  return out;
}

/** Rewrites one section with the rest of the document as context; returns the whole document. */
export async function rewriteSection(md: string, s: Section, instruction: string, system: string): Promise<string> {
  const part = md.slice(s.start, s.end);
  const r = await ask({
    system: system + '\n\nYou rewrite exactly one section of a document. Return only that section in Markdown, starting with its heading.',
    prompt: `The whole document, for context:\n<document>\n${md.slice(0, 24000)}\n</document>\n\nRewrite this section${instruction.trim() ? ': ' + instruction.trim() : ' so it is clearer and more complete'}.\n<section>\n${part}\n</section>`,
    maxTokens: 2500,
  });
  let text = r.text.trim().replace(/^```(?:markdown|md)?\n([\s\S]*?)\n```$/, '$1');
  if (!/^#{1,6}\s/.test(text)) text = md.slice(s.start, md.indexOf('\n', s.start)) + '\n\n' + text;
  return md.slice(0, s.start) + text + (md.slice(s.end).startsWith('\n') ? '' : '\n\n') + md.slice(s.end);
}

export interface Comment { section: string; text: string; at: number }
const commentsKey = (tool: string) => `opendevv.extras.${tool}.comments`;
export const loadComments = (tool: string, docKey: string): Comment[] => (read<Record<string, Comment[]>>(commentsKey(tool), {})[docKey] || []);
export function saveComments(tool: string, docKey: string, list: Comment[]): void {
  const all = read<Record<string, Comment[]>>(commentsKey(tool), {});
  if (list.length) all[docKey] = list; else delete all[docKey];
  write(commentsKey(tool), all);
}
export const commentsInstruction = (cs: Comment[]) => 'apply these review comments, each in its section: ' + cs.map((c) => `[${c.section}] ${c.text}`).join(' · ');

/* ───────────── context-aware facts ───────────── */

/** Facts about the attached code the document should be grounded in. */
export function repoFacts(files: StudioFile[]): string {
  if (!files.length) return '';
  const ext: Record<string, number> = {};
  files.forEach((f) => { const e = (f.path.split('.').pop() || '').toLowerCase(); if (e.length <= 5) ext[e] = (ext[e] || 0) + 1; });
  const langs = Object.entries(ext).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([e, n]) => `${e} (${n})`).join(', ');
  const facts: string[] = [`Files: ${files.length}; by extension: ${langs}`];
  const pkg = files.find((f) => /(^|\/)package\.json$/.test(f.path));
  if (pkg) { try { const j = JSON.parse(pkg.text); const deps = Object.keys({ ...(j.dependencies || {}), ...(j.devDependencies || {}) }); facts.push(`package.json "${j.name || ''}": ${deps.slice(0, 25).join(', ')}`); if (j.scripts) facts.push(`Scripts: ${Object.keys(j.scripts).slice(0, 12).join(', ')}`); } catch { /* not JSON */ } }
  const req = files.find((f) => /(^|\/)(requirements\.txt|pyproject\.toml|go\.mod|pom\.xml|build\.gradle|Cargo\.toml|Gemfile)$/.test(f.path));
  if (req) facts.push(`${req.path.split('/').pop()}: ${req.text.split('\n').filter((l) => l.trim() && !l.startsWith('#')).slice(0, 15).join('; ').slice(0, 400)}`);
  const routes = new Set<string>();
  const env = new Set<string>();
  files.forEach((f) => {
    for (const m of f.text.matchAll(/\b(?:app|router|server)\.(get|post|put|patch|delete)\(\s*['"`]([^'"`]+)/g)) routes.add(m[1].toUpperCase() + ' ' + m[2]);
    for (const m of f.text.matchAll(/@(Get|Post|Put|Patch|Delete)Mapping\(\s*"([^"]+)/g)) routes.add(m[1].toUpperCase() + ' ' + m[2]);
    for (const m of f.text.matchAll(/@(?:app|router|bp)\.(get|post|put|patch|delete|route)\(\s*['"]([^'"]+)/g)) routes.add(m[1].toUpperCase().replace('ROUTE', 'ANY') + ' ' + m[2]);
    for (const m of f.text.matchAll(/process\.env\.([A-Z][A-Z0-9_]+)|os\.environ(?:\.get)?\[?\(?['"]([A-Z][A-Z0-9_]+)/g)) env.add(m[1] || m[2]);
  });
  if (routes.size) facts.push(`HTTP routes: ${[...routes].slice(0, 30).join(', ')}`);
  if (env.size) facts.push(`Environment variables: ${[...env].slice(0, 20).join(', ')}`);
  const top = [...new Set(files.map((f) => f.path.split('/')[0]))].slice(0, 15);
  facts.push(`Top-level folders and files: ${top.join(', ')}`);
  return `\n\nFacts read from the attached repository (ground every decision in them, name real modules and routes, and say when something is missing):\n${facts.map((f) => '- ' + f).join('\n')}`;
}

/* ───────────── hand-offs ───────────── */

export const FLOWIQ_HANDOFF_KEY = 'opendevv.flowiq.handoff';
export const TESTPILOT_HANDOFF_KEY = 'opendevv.testpilot.handoff';

export const mermaidBlocks = (md: string) => [...md.matchAll(/```mermaid\s*\n([\s\S]*?)```/g)].map((m) => m[1].trim());
export const sqlBlocks = (md: string) => [...md.matchAll(/```[\w-]*\s*\n([\s\S]*?)```/g)].map((m) => m[1].trim()).filter((s) => /create\s+table/i.test(s));

/** "GET /users/{id}"-style endpoints found in a document (tables, lists, headings). */
export function endpointsOf(md: string): { method: string; path: string; summary: string }[] {
  const out: { method: string; path: string; summary: string }[] = [];
  const seen = new Set<string>();
  for (const line of md.split('\n')) {
    const m = line.match(/\b(GET|POST|PUT|PATCH|DELETE)\b[`\s|*]*((?:\/[\w{}:.\-]*)+)/);
    if (!m) continue;
    const key = m[1] + ' ' + m[2];
    if (seen.has(key)) continue;
    seen.add(key);
    const rest = line.slice((m.index || 0) + m[0].length).replace(/[|`*]/g, ' ').replace(/\s+/g, ' ').trim();
    out.push({ method: m[1], path: m[2].replace(/:(\w+)/g, '{$1}'), summary: rest.slice(0, 100) || key });
  }
  return out;
}

/** An OpenAPI 3.1 document (YAML) from endpoints. */
export function openApiYaml(title: string, eps: { method: string; path: string; summary: string }[]): string {
  const byPath: Record<string, typeof eps> = {};
  eps.forEach((e) => (byPath[e.path] = byPath[e.path] || []).push(e));
  const q = (s: string) => JSON.stringify(s);
  const lines = ['openapi: 3.1.0', 'info:', `  title: ${q(title)}`, '  version: 0.1.0', 'paths:'];
  Object.entries(byPath).forEach(([p, list]) => {
    lines.push(`  ${q(p)}:`);
    const params = [...p.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
    list.forEach((e) => {
      lines.push(`    ${e.method.toLowerCase()}:`, `      summary: ${q(e.summary)}`, `      operationId: ${q(e.method.toLowerCase() + p.replace(/[{}]/g, '').split('/').filter(Boolean).map((s) => s[0].toUpperCase() + s.slice(1)).join(''))}`);
      if (params.length) { lines.push('      parameters:'); params.forEach((n) => lines.push(`        - name: ${n}`, '          in: path', '          required: true', '          schema:', '            type: string')); }
      if (/POST|PUT|PATCH/.test(e.method)) lines.push('      requestBody:', '        content:', '          application/json:', '            schema:', '              type: object');
      lines.push('      responses:', `        ${q(e.method === 'POST' ? '201' : e.method === 'DELETE' ? '204' : '200')}:`, '          description: OK');
    });
  });
  return lines.join('\n') + '\n';
}

export function toFlowIq(kind: 'mermaid' | 'sql' | 'openapi', text: string, title: string): void {
  write(FLOWIQ_HANDOFF_KEY, { kind, text, title, at: Date.now() });
  openTool('flowiq');
}
export function toTestPilot(plan: string, title: string): void {
  write(TESTPILOT_HANDOFF_KEY, { plan, title, at: Date.now() });
  openTool('testpilot');
}
export function toCompare(left: string, right: string, leftName: string, rightName: string): void {
  write(COMPARE_HANDOFF_KEY, { left, right, leftName, rightName, at: Date.now() });
  openTool('compare');
}

/* ───────────── diagrams ───────────── */

/** SVG diagrams rendered inside `root` as files (.svg), optionally rasterised (.png at 2×). */
export async function diagramFiles(root: Element | null, png: boolean, base: string): Promise<{ path: string; data: Uint8Array }[]> {
  const svgs = root ? [...root.querySelectorAll('svg')].filter((s) => s.getBoundingClientRect().width > 120) : [];
  const out: { path: string; data: Uint8Array }[] = [];
  for (let i = 0; i < svgs.length; i++) {
    const s = svgs[i].cloneNode(true) as SVGSVGElement;
    s.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const r = svgs[i].getBoundingClientRect();
    if (!s.getAttribute('width')) s.setAttribute('width', String(Math.round(r.width)));
    if (!s.getAttribute('height')) s.setAttribute('height', String(Math.round(r.height)));
    const text = new XMLSerializer().serializeToString(s);
    const name = `${base}-diagram-${i + 1}`;
    if (!png) { out.push({ path: name + '.svg', data: new TextEncoder().encode(text) }); continue; }
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(text);
    await new Promise((res) => { img.onload = res; img.onerror = res; });
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(r.width * 2)); c.height = Math.max(1, Math.round(r.height * 2));
    const g = c.getContext('2d');
    if (!g) continue;
    g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    const blob: Blob | null = await new Promise((res) => c.toBlob(res, 'image/png'));
    if (blob) out.push({ path: name + '.png', data: new Uint8Array(await blob.arrayBuffer()) });
  }
  return out;
}
export function downloadFiles(files: { path: string; data: Uint8Array }[], zipName: string): void {
  if (files.length === 1) downloadBlob(files[0].path, new Blob([files[0].data as BlobPart]));
  else if (files.length) downloadBlob(zipName, new Blob([zipBytes(files) as BlobPart], { type: 'application/zip' }));
}

/* ───────────── GitHub pull request ───────────── */

/** Commits `files` to a new branch of `repo` ("owner/name") and opens a pull request. Returns its URL. */
export async function openDocsPr(o: { repo: string; token: string; title: string; body: string; files: { path: string; text: string }[] }): Promise<string> {
  const api = (p: string, init: RequestInit = {}) => fetch('https://api.github.com/repos/' + o.repo + p, { ...init, redirect: 'error', headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + o.token, 'Content-Type': 'application/json', ...(init.headers || {}) } }).then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(`GitHub ${r.status}: ${(j && j.message) || r.statusText}`); return j; });
  const repo = await api('');
  const base = repo.default_branch;
  const ref = await api('/git/ref/heads/' + encodeURIComponent(base));
  const branch = 'opendevv/docs-' + new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
  await api('/git/refs', { method: 'POST', body: JSON.stringify({ ref: 'refs/heads/' + branch, sha: ref.object.sha }) });
  const b64 = (s: string) => { const b = new TextEncoder().encode(s); let bin = ''; for (let i = 0; i < b.length; i += 8192) bin += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(bin); };
  for (const f of o.files) {
    let sha: string | undefined;
    try { sha = (await api('/contents/' + f.path.split('/').map(encodeURIComponent).join('/') + '?ref=' + branch)).sha; } catch { sha = undefined; }
    await api('/contents/' + f.path.split('/').map(encodeURIComponent).join('/'), { method: 'PUT', body: JSON.stringify({ message: `docs: ${f.path}`, content: b64(f.text), branch, ...(sha ? { sha } : {}) }) });
  }
  const pr = await api('/pulls', { method: 'POST', body: JSON.stringify({ title: o.title, head: branch, base, body: o.body }) });
  return pr.html_url;
}
