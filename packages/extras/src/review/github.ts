/**
 * extras/review/github.ts
 *
 * GitHub access for CodeHawk's PR review, straight from the browser through the REST API:
 *   parsePrUrl   github.com/owner/repo/pull/123 (also "owner/repo#123")
 *   loadPr       pull request, its files with patches, head sha
 *   loadCompare  only what changed between two commits (incremental re-review)
 *   postReview   one review with a summary and inline comments (```suggestion blocks GitHub can apply)
 * Public repositories work without a token (60 requests an hour). The token is the one saved in OpenDevv's settings
 * (Settings → GitHub), or one typed on the page; it is only sent to api.github.com.
 */

import { CLASSIC_GITHUB_TOKEN } from '../../../renderer/src/store/constants';

export interface PrRef { owner: string; repo: string; number: number }

export function parsePrUrl(s: string): PrRef | null {
  const t = String(s || '').trim();
  const m = /github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)/i.exec(t) || /^([\w.-]+)\/([\w.-]+)#(\d+)$/.exec(t);
  return m ? { owner: m[1], repo: m[2].replace(/\.git$/, ''), number: Number(m[3]) } : null;
}

/** Browser sessions share this tab's token. Embedded tools cannot read the host vault. */
export function savedToken(): string {
  try {
    return sessionStorage.getItem(CLASSIC_GITHUB_TOKEN) || '';
  } catch {
    return '';
  }
}

async function api(path: string, token: string, init: { method?: string; body?: unknown } = {}): Promise<any> {
  const res = await fetch('https://api.github.com' + path, {
    method: init.method || 'GET',
    redirect: token || init.body ? 'error' : 'follow',
    headers: { accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', ...(token ? { authorization: 'Bearer ' + token } : {}), ...(init.body ? { 'content-type': 'application/json' } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  if (!res.ok) {
    const text = await res.text();
    let msg = text.slice(0, 200);
    try { msg = JSON.parse(text).message || msg; } catch { /* keep text */ }
    if (res.status === 404) throw new Error(`GitHub: not found. Check the link${token ? '' : ', or add a token for private repositories'}.`);
    if (res.status === 403 || res.status === 429) throw new Error(`GitHub: ${msg}. ${token ? '' : 'Without a token GitHub allows 60 requests an hour; add one in Settings → GitHub.'}`);
    if (res.status === 401) throw new Error('GitHub rejected the token. Create a new one with repo access.');
    if (res.status === 422) throw new Error(`GitHub could not accept the review: ${msg}`);
    throw new Error(`GitHub ${res.status}: ${msg}`);
  }
  return res.status === 204 ? null : res.json();
}

export interface PrData {
  ref: PrRef;
  title: string;
  body: string;
  author: string;
  state: string;
  base: string;
  head: string;
  headSha: string;
  url: string;
  additions: number;
  deletions: number;
  files: any[];
  commits: number;
}

const commitId = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);

/** Shared by comparison and graph readers. Resolve aliases before starting parallel file requests. */
export async function pinRevision(owner: string, repo: string, revision: string, token: string): Promise<string> {
  if (commitId(revision)) return revision;
  if (!revision || /^\.+$/.test(revision)) throw new Error('Choose a GitHub revision.');
  const commit = await api(`/repos/${owner}/${repo}/commits/${encodeURIComponent(revision)}?per_page=1`, token);
  if (!commitId(commit?.sha)) throw new Error('GitHub could not resolve the requested commit.');
  return commit.sha;
}

/** The files endpoint follows a PR number. Detect a force-push or base update during pagination. */
export async function pullSnapshot(ref: PrRef, token: string) {
  const base = `/repos/${ref.owner}/${ref.repo}/pulls/${ref.number}`;
  const pr = await api(base, token);
  const count = pr?.changed_files;
  if (!commitId(pr?.head?.sha) || !commitId(pr?.base?.sha) || !Number.isSafeInteger(count) || count < 0 || count > 3000) {
    throw new Error('GitHub cannot provide a complete pull request. Try a smaller change.');
  }
  const files: any[] = [];
  for (let page = 1; files.length < count; page++) {
    const batch = await api(`${base}/files?per_page=100&page=${page}`, token);
    if (!Array.isArray(batch) || batch.length !== Math.min(count - files.length, 100) || batch.some(f => !f?.filename)) {
      throw new Error('GitHub returned an incomplete pull request. Reload the change.');
    }
    files.push(...batch);
  }
  const current = await api(base, token);
  if (current?.head?.sha !== pr.head.sha || current?.base?.sha !== pr.base.sha
    || current.changed_files !== count || new Set(files.map(f => f.filename)).size !== count) {
    throw new Error('The pull request changed while loading. Reload before reviewing.');
  }
  return { pr, files };
}

export async function loadPr(ref: PrRef, token: string): Promise<PrData> {
  const { pr, files } = await pullSnapshot(ref, token);
  return {
    ref, title: pr.title || '', body: pr.body || '', author: pr.user ? pr.user.login : '', state: pr.merged_at ? 'merged' : pr.state,
    base: pr.base ? pr.base.ref : '', head: pr.head ? pr.head.ref : '', headSha: pr.head ? pr.head.sha : '', url: pr.html_url,
    additions: pr.additions || 0, deletions: pr.deletions || 0, files, commits: pr.commits || 0,
  };
}

/** Files changed between two commits (for re-reviewing only new pushes). */
export async function loadCompare(ref: PrRef, fromSha: string, toSha: string, token: string): Promise<any[]> {
  const j = await api(`/repos/${ref.owner}/${ref.repo}/compare/${fromSha}...${toSha}`, token);
  return Array.isArray(j.files) ? j.files : [];
}

/** Current head sha of the PR (cheap poll for autonomous re-review). */
export async function headSha(ref: PrRef, token: string): Promise<string> {
  const pr = await api(`/repos/${ref.owner}/${ref.repo}/pulls/${ref.number}`, token);
  return pr.head ? pr.head.sha : '';
}

export interface PostComment { path: string; line: number; body: string; startLine?: number }

/** Posts one review (event COMMENT) with inline comments; returns its URL. */
export async function postReview(ref: PrRef, token: string, sha: string, body: string, comments: PostComment[]): Promise<string> {
  if (!token) throw new Error('Posting to GitHub needs a token with pull-request write access (Settings → GitHub, or the token field here).');
  const r = await api(`/repos/${ref.owner}/${ref.repo}/pulls/${ref.number}/reviews`, token, {
    method: 'POST',
    body: {
      commit_id: sha, event: 'COMMENT', body,
      comments: comments.slice(0, 60).map((c) => ({ path: c.path, line: c.line, side: 'RIGHT', ...(c.startLine && c.startLine < c.line ? { start_line: c.startLine, start_side: 'RIGHT' } : {}), body: c.body })),
    },
  });
  return r && r.html_url ? r.html_url : `https://github.com/${ref.owner}/${ref.repo}/pull/${ref.number}`;
}

/**
 * The CodeHawk check on the PR's head commit, as a commit status (context "OpenDevv / CodeHawk"). Check runs need a
 * GitHub App; a fine-grained token with "Commit statuses: write" (or a classic token with repo:status) can post a
 * status. Advisory by default: the state is success unless gate mode is on and the merge confidence is under 3.
 */
export async function postStatus(ref: PrRef, token: string, sha: string, state: 'success' | 'failure' | 'pending', description: string, targetUrl?: string): Promise<void> {
  if (!token) throw new Error('Posting a check needs a token with "Commit statuses: write".');
  if (!sha) throw new Error('The pull request has no head commit to attach the check to.');
  await api(`/repos/${ref.owner}/${ref.repo}/statuses/${sha}`, token, { method: 'POST', body: { state, description: description.slice(0, 139), context: 'OpenDevv / CodeHawk', ...(targetUrl ? { target_url: targetUrl } : {}) } });
}
