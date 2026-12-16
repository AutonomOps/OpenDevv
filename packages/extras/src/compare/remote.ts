/**
 * extras/compare/remote.ts
 *
 * GitHub sources for folder mode, fetched in the browser (a token from Settings → GitHub makes private repositories
 * and higher rate limits work):
 *   compareRefs()   two refs of one repository (branch, tag or commit): the changed files at both refs
 *   comparePr()     a pull request link: its changed files at the base and head commits
 * Only changed files are fetched (at most 150), so big repositories stay quick.
 */
import { toFile, type XFile, type XProject } from '../files';
import { parsePrUrl, pinRevision, pullSnapshot, savedToken } from '../review/github';

const API = 'https://api.github.com';

async function api(path: string, token: string): Promise<any> {
  const r = await fetch(API + path, { redirect: token ? 'error' : 'follow', headers: { accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', ...(token ? { authorization: 'Bearer ' + token } : {}) } });
  if (!r.ok) {
    let msg = '';
    try { msg = (await r.json()).message || ''; } catch { /* no body */ }
    if (r.status === 404) throw new Error(`GitHub: not found. Check the names${token ? '' : ', or add a token in Settings → GitHub for private repositories'}.`);
    if (r.status === 403 || r.status === 429) throw new Error(`GitHub: ${msg || 'rate limit reached'}.${token ? '' : ' Without a token GitHub allows 60 requests an hour.'}`);
    throw new Error(`GitHub ${r.status}: ${msg || r.statusText}`);
  }
  return r.json();
}

/** Null is reserved for binary files. Failed reads must never appear as additions or deletions. */
async function fileAt(owner: string, repo: string, ref: string, path: string, token: string): Promise<string | null> {
  const enc = path.split('/').map(encodeURIComponent).join('/');
  const r = token
    ? await fetch(`${API}/repos/${owner}/${repo}/contents/${enc}?ref=${encodeURIComponent(ref)}`, { redirect: 'error', headers: { accept: 'application/vnd.github.raw', authorization: 'Bearer ' + token } })
    : await fetch(`https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(ref)}/${enc}`);
  if (!r.ok) throw new Error(`GitHub could not read ${path} at ${ref.slice(0, 12)} (${r.status}).`);
  const buf = await r.arrayBuffer();
  if (new Uint8Array(buf.slice(0, 4096)).includes(0)) return null;
  return new TextDecoder().decode(buf);
}

/** Parses "owner/repo base...head" or a github.com/owner/repo/compare/base...head link. */
export function parseRefs(s: string): { owner: string; repo: string; base: string; head: string } | null {
  const t = String(s || '').trim();
  const m = /github\.com\/([\w.-]+)\/([\w.-]+)\/compare\/(.+?)\.\.\.?(.+?)(?:[?#].*)?$/i.exec(t) || /^([\w.-]+)\/([\w.-]+)\s+(\S+?)\.\.\.?(\S+)$/.exec(t);
  return m ? { owner: m[1], repo: m[2], base: decodeURIComponent(m[3]), head: decodeURIComponent(m[4]) } : null;
}

interface ChangedFile { filename: string; status: string; previous_filename?: string }

async function sides(owner: string, repo: string, baseRef: string, headRef: string, files: ChangedFile[], token: string, onProgress: (n: number, total: number) => void, headOwner = owner, headRepo = repo): Promise<{ left: XProject; right: XProject }> {
  const list = files.slice(0, 150);
  const L: XFile[] = [];
  const R: XFile[] = [];
  let done = 0;
  const queue = list.slice();
  const worker = async () => {
    for (let f = queue.shift(); f; f = queue.shift()) {
      const oldPath = f.previous_filename || f.filename;
      const [a, b] = await Promise.all([f.status === 'added' ? null : fileAt(owner, repo, baseRef, oldPath, token), f.status === 'removed' ? null : fileAt(headOwner, headRepo, headRef, f.filename, token)]);
      if ((a != null || f.status === 'added') && (b != null || f.status === 'removed')) {
        if (a != null) L.push(toFile(oldPath, a));
        if (b != null) R.push(toFile(f.filename, b));
      }
      onProgress(++done, list.length);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  const sort = (x: XFile[]) => x.sort((p, q) => p.path.localeCompare(q.path));
  return { left: { name: `${repo}@${baseRef.slice(0, 12)}`, kind: 'files', files: sort(L), skipped: Math.max(0, files.length - list.length) }, right: { name: `${headRepo}@${headRef.slice(0, 12)}`, kind: 'files', files: sort(R), skipped: Math.max(0, files.length - list.length) } };
}

export async function compareRefs(input: string, onProgress: (n: number, total: number) => void = () => {}, token = savedToken()): Promise<{ left: XProject; right: XProject; note: string }> {
  const r = parseRefs(input);
  if (!r) throw new Error('Write it as owner/repo base...head (for example facebook/react v18.2.0...v18.3.0) or paste a GitHub compare link.');
  const [base, head] = await Promise.all([r.base, r.head].map(ref => pinRevision(r.owner, r.repo, ref, token)));
  const j = await api(`/repos/${r.owner}/${r.repo}/compare/${base}...${head}`, token);
  if (!Array.isArray(j.files)) throw new Error('GitHub returned an incomplete comparison.');
  const files: ChangedFile[] = j.files;
  const s = await sides(r.owner, r.repo, base, head, files, token, onProgress);
  s.left.name = `${r.repo}@${r.base}`;
  s.right.name = `${r.repo}@${r.head}`;
  return { ...s, note: `${j.ahead_by ?? '?'} commits ahead, ${j.behind_by ?? '?'} behind · ${files.length} files changed${files.length > 150 ? ' (first 150 loaded)' : ''}` };
}

export async function comparePr(input: string, onProgress: (n: number, total: number) => void = () => {}, token = savedToken()): Promise<{ left: XProject; right: XProject; note: string }> {
  const ref = parsePrUrl(input);
  if (!ref) throw new Error('Paste a pull request link such as https://github.com/owner/repo/pull/123.');
  const { pr, files } = await pullSnapshot(ref, token);
  const headFull = String((pr.head && pr.head.repo && pr.head.repo.full_name) || `${ref.owner}/${ref.repo}`).split('/');
  const s = await sides(ref.owner, ref.repo, pr.base.sha, pr.head.sha, files, token, onProgress, headFull[0], headFull[1]);
  s.left.name = `${ref.repo} ${pr.base.ref}`;
  s.right.name = `#${ref.number} ${pr.head.ref}`;
  return { ...s, note: `“${pr.title}” by ${pr.user ? pr.user.login : 'unknown'} · ${files.length} files changed${files.length > 150 ? ' (first 150 loaded)' : ''}` };
}
