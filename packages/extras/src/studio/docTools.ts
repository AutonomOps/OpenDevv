/**
 * extras/studio/docTools.ts
 *
 * DocForge AI additions (round 16g):
 *   apply        doc comments from an answer back into the files, with a per-file diff summary; written to the open
 *                folder (File System Access), a folder you pick, or a .zip
 *   batch        the "Code comments" type run file by file with a progress list
 *   endpoints    documented endpoints that no longer exist in code (and routes nobody documented)
 *   examples     README / docs code examples that do not parse (JavaScript and TypeScript, checked locally)
 *   api ref      an API reference written from the routes found in code (no model needed)
 *   changelog    from the git reflog of a local folder (.git/logs/HEAD), grouped by conventional-commit type
 *   faq          questions from a public GitHub repository's issues, as context for a FAQ
 *   worker       doc health for big projects (over 2,000 files) in a Web Worker
 */
import { parse as parseJavaScript } from 'acorn';
import type { StudioFile } from './types';
import { docHealth, docHealthSource, type DocHealth } from './docHealth';
import { lineOps } from '../compare/hunks';

/* ───────────── apply doc comments ───────────── */

export interface Patch { path: string; before: string; after: string; added: number; removed: number }

/**
 * Code blocks of an answer matched to files: a block counts when a path from the project appears in its fence info,
 * in a heading or line right above it, or in its first comment line. Blocks that leave the file unchanged are dropped.
 */
export function patchesFrom(answer: string, files: StudioFile[]): Patch[] {
  const out: Patch[] = [];
  const re = /(^|\n)([^\n]*)\n```([^\n]*)\n([\s\S]*?)\n```/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(answer))) {
    const hint = (m[2] + ' ' + m[3] + ' ' + (m[4].split('\n')[0] || '')).replace(/[`*#]/g, ' ');
    const f = files.filter((x) => hint.includes(x.path) || hint.includes(x.path.split('/').slice(-2).join('/'))).sort((a, b) => b.path.length - a.path.length)[0];
    if (!f || out.some((p) => p.path === f.path)) continue;
    let after = m[4];
    if (/^\s*(\/\/|#)\s*\S+\.\w+\s*$/.test(after.split('\n')[0]) && !f.text.startsWith(after.split('\n')[0])) after = after.split('\n').slice(1).join('\n');
    if (after.trim() === f.text.trim()) continue;
    const ops = lineOps(f.text.split('\n'), after.split('\n'));
    out.push({ path: f.path, before: f.text, after: after.endsWith('\n') || !f.text.endsWith('\n') ? after : after + '\n', added: ops.filter((o) => o.t === '+').length, removed: ops.filter((o) => o.t === '-').length });
  }
  return out;
}

/** Writes patches into a directory handle (the folder the project was opened from). */
export async function writePatches(dir: FileSystemDirectoryHandle, patches: Patch[]): Promise<string[]> {
  const done: string[] = [];
  for (const p of patches) {
    const parts = p.path.split('/').filter(Boolean);
    let d: FileSystemDirectoryHandle = dir;
    if (parts[0] === dir.name && parts.length > 1) parts.shift();
    for (const seg of parts.slice(0, -1)) d = await d.getDirectoryHandle(seg);
    const h = await d.getFileHandle(parts[parts.length - 1]);
    const w = await (h as any).createWritable();
    await w.write(p.after);
    await w.close();
    done.push(p.path);
  }
  return done;
}

/* ───────────── endpoints in docs vs code ───────────── */

const ROUTE_RES = [
  /\b(?:app|router|server|api)\.(get|post|put|patch|delete)\(\s*['"`]([^'"`]+)['"`]/g,
  /@(Get|Post|Put|Patch|Delete)Mapping\(\s*(?:value\s*=\s*)?"([^"]+)"/g,
  /@(?:app|router|bp|blueprint)\.(get|post|put|patch|delete)\(\s*['"]([^'"]+)['"]/g,
  /\b(GET|POST|PUT|PATCH|DELETE)\s*\(\s*['"]([^'"]+)['"]/g,
];
const norm = (p: string) => p.replace(/\/+$/, '').replace(/:(\w+)/g, '{$1}').replace(/<(?:\w+:)?(\w+)>/g, '{$1}').toLowerCase() || '/';

export interface Route { method: string; path: string; file: string; line: number }

/** HTTP routes declared in code (Express / Fastify / Koa style, Spring, Flask / FastAPI, Next route handlers). */
export function routesIn(files: StudioFile[]): Route[] {
  const out: Route[] = [];
  files.filter((f) => !/\.(md|mdx|txt|json|lock)$/i.test(f.path)).forEach((f) => {
    for (const re of ROUTE_RES) {
      re.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = re.exec(f.text))) out.push({ method: m[1].toUpperCase(), path: m[2], file: f.path, line: f.text.slice(0, m.index).split('\n').length });
    }
  });
  return out;
}

/** Endpoints mentioned in Markdown docs that no route in code matches, and routes no doc mentions. */
export function endpointDrift(files: StudioFile[]): { stale: { method: string; path: string; doc: string }[]; undocumented: Route[] } {
  const routes = routesIn(files);
  const docs = files.filter((f) => /\.(md|mdx)$/i.test(f.path));
  const known = new Set(routes.map((r) => r.method + ' ' + norm(r.path)));
  const mentioned = new Set<string>();
  const stale: { method: string; path: string; doc: string }[] = [];
  docs.forEach((d) => {
    for (const m of d.text.matchAll(/\b(GET|POST|PUT|PATCH|DELETE)\s+`?((?:\/[\w{}:.<>-]*)+)/g)) {
      const key = m[1] + ' ' + norm(m[2]);
      mentioned.add(key);
      if (routes.length && !known.has(key) && !stale.some((s) => s.method + ' ' + norm(s.path) === key)) stale.push({ method: m[1], path: m[2], doc: d.path });
    }
  });
  return { stale, undocumented: docs.length ? routes.filter((r) => !mentioned.has(r.method + ' ' + norm(r.path))) : [] };
}

/** A Markdown API reference from routes alone: grouped by first path segment, with handler locations and path params. */
export function apiReference(files: StudioFile[], title = 'API reference'): string {
  const routes = routesIn(files);
  if (!routes.length) return '';
  const groups: Record<string, Route[]> = {};
  routes.forEach((r) => (groups['/' + (r.path.split('/').filter(Boolean)[0] || '')] ||= []).push(r));
  const lines = [`# ${title}`, '', `${routes.length} endpoints found in ${new Set(routes.map((r) => r.file)).size} files. Generated by DocForge from the code; add descriptions where the table says "—".`, ''];
  Object.keys(groups).sort().forEach((g) => {
    lines.push(`## ${g}`, '', '| Method | Path | Path parameters | Handler |', '| --- | --- | --- | --- |');
    groups[g].sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method)).forEach((r) => {
      const params = [...norm(r.path).matchAll(/\{(\w+)\}/g)].map((x) => '`' + x[1] + '`').join(', ') || '—';
      lines.push(`| ${r.method} | \`${r.path}\` | ${params} | ${r.file}:${r.line} |`);
    });
    lines.push('');
  });
  return lines.join('\n');
}

/* ───────────── examples that do not parse ───────────── */

export interface ExampleIssue { doc: string; line: number; lang: string; error: string }

/** JavaScript / TypeScript code blocks in Markdown that do not parse. TypeScript is transpiled first (types erased). */
export async function brokenExamples(files: StudioFile[], ts?: { transpileModule: (src: string, o: unknown) => { diagnostics?: { messageText: unknown }[] } } | null): Promise<{ checked: number; issues: ExampleIssue[] }> {
  const issues: ExampleIssue[] = [];
  let checked = 0;
  for (const d of files.filter((f) => /\.(md|mdx)$/i.test(f.path))) {
    for (const m of d.text.matchAll(/```(js|javascript|mjs|ts|typescript|tsx|jsx)\s*\n([\s\S]*?)```/g)) {
      const lang = m[1];
      const code = m[2];
      if (/\.\.\.\s*$|^\s*\/\/ \.\.\./m.test(code)) continue; // abbreviated on purpose
      checked++;
      const line = d.text.slice(0, m.index).split('\n').length + 1;
      const isTs = /ts|typescript|tsx/.test(lang);
      try {
        if (isTs || /jsx/.test(lang)) {
          if (!ts) continue;
          const r = ts.transpileModule(code, { reportDiagnostics: true, compilerOptions: { jsx: 2, target: 99, module: 99 }, fileName: 'x.' + (lang === 'tsx' || lang === 'jsx' ? 'tsx' : 'ts') });
          const diag = (r.diagnostics || [])[0];
          if (diag) issues.push({ doc: d.path, line, lang, error: typeof diag.messageText === 'string' ? diag.messageText : JSON.stringify(diag.messageText).slice(0, 120) });
        } else {
          parseJavaScript(code, { ecmaVersion: 'latest', sourceType: 'module', allowReturnOutsideFunction: true });
        }
      } catch (e) {
        issues.push({ doc: d.path, line, lang, error: String((e as Error).message || e) });
      }
    }
  }
  return { checked, issues };
}

/* ───────────── changelog from git ───────────── */

/** Entries of .git/logs/HEAD (the reflog): commits, merges and amends with their dates. */
export function parseReflog(text: string): { at: number; kind: string; message: string; author: string }[] {
  return text.split('\n').map((l) => {
    const m = l.match(/^[0-9a-f]{40} [0-9a-f]{40} (.+?) <[^>]*> (\d+) [+-]\d{4}\t([^:]+): (.*)$/);
    return m ? { at: +m[2] * 1000, author: m[1], kind: m[3], message: m[4] } : null;
  }).filter((x): x is { at: number; kind: string; message: string; author: string } => !!x && /^(commit|merge|commit \(merge\)|commit \(amend\)|commit \(initial\))/.test(x.kind));
}

const TYPES: [RegExp, string][] = [[/^feat/i, 'Added'], [/^fix/i, 'Fixed'], [/^(perf|refactor)/i, 'Changed'], [/^docs/i, 'Documentation'], [/^(chore|build|ci|test|style)/i, 'Maintenance']];

/** A Keep a Changelog-style Markdown changelog grouped by day and conventional-commit type. */
export function changelogFrom(entries: { at: number; message: string }[]): string {
  const days: Record<string, Record<string, string[]>> = {};
  entries.slice().sort((a, b) => b.at - a.at).forEach((e) => {
    const day = new Date(e.at).toISOString().slice(0, 10);
    const t = (TYPES.find(([re]) => re.test(e.message)) || [null, 'Other'])[1];
    const msg = e.message.replace(/^\w+(\([^)]*\))?!?:\s*/, '');
    ((days[day] ||= {})[t] ||= []).push(msg);
  });
  const out = ['# Changelog', '', 'From the git history of this folder (reflog). Newest first.', ''];
  Object.keys(days).forEach((d) => {
    out.push(`## ${d}`, '');
    Object.entries(days[d]).forEach(([t, ms]) => { out.push(`### ${t}`, ...[...new Set(ms)].map((m) => `- ${m}`), ''); });
  });
  return out.join('\n');
}

/** Reads .git/logs/HEAD from a folder handle (or from the attached files when .git was included). */
export async function readReflog(dir: FileSystemDirectoryHandle | null, files: StudioFile[]): Promise<string> {
  const inFiles = files.find((f) => /(^|\/)\.git\/logs\/HEAD$/.test(f.path));
  if (inFiles) return inFiles.text;
  if (!dir) return '';
  try {
    const git = await dir.getDirectoryHandle('.git');
    const logs = await git.getDirectoryHandle('logs');
    const h = await logs.getFileHandle('HEAD');
    return await (await h.getFile()).text();
  } catch {
    return '';
  }
}

/* ───────────── FAQ from issues ───────────── */

/** Recent issues of a public repository (title, labels, comments) as a context block for a FAQ. */
export async function issuesContext(repo: string, token = ''): Promise<{ count: number; text: string }> {
  const r = await fetch(`https://api.github.com/repos/${repo}/issues?state=all&per_page=40&sort=comments`, { redirect: token ? 'error' : 'follow', headers: { Accept: 'application/vnd.github+json', ...(token ? { Authorization: 'Bearer ' + token } : {}) } });
  if (!r.ok) throw new Error(`GitHub ${r.status}: ${r.status === 404 ? 'repository not found or private' : r.statusText}`);
  const list = ((await r.json()) as any[]).filter((i) => !i.pull_request);
  const text = list.map((i) => `- #${i.number} ${i.title} [${(i.labels || []).map((l: any) => l.name).join(', ')}] (${i.comments} comments, ${i.state})${i.body ? ': ' + String(i.body).replace(/\s+/g, ' ').slice(0, 280) : ''}`).join('\n');
  return { count: list.length, text: `\n\nQuestions people asked in ${repo}'s issues (most discussed first). Turn the recurring ones into FAQ entries with answers from the docs and code; cite the issue numbers:\n${text}` };
}

/* ───────────── doc health in a worker ───────────── */

/** Doc health off the main thread for big projects; small ones are scanned directly. */
export function docHealthAsync(files: StudioFile[], threshold = 2000): Promise<DocHealth> {
  if (files.length <= threshold || typeof Worker !== 'function') return Promise.resolve(docHealth(files));
  return new Promise((resolve) => {
    // The worker is built from this bundle's own docHealth module source, so it scans with exactly the same rules.
    const src = `${docHealthSource()}\nonmessage = (e) => postMessage(docHealth(e.data));`;
    const w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    const done = (h: DocHealth) => { w.terminate(); resolve(h); };
    w.onmessage = (e) => done(e.data as DocHealth);
    w.onerror = () => done(docHealth(files));
    w.postMessage(files.map((f) => ({ path: f.path, text: f.text })));
  });
}
