/**
 * OpenDevv-v0/workspace/github.ts
 *
 * GitHub workspaces. Reads go through the REST API (public repositories need no token). Shipping stages every
 * change as one commit on a new branch with the Git Data API, then optionally opens a pull request.
 */
import { Workspace } from './Workspace';
import { xfetch } from './net';
import { unb64 } from './paths';

export function parseRepo(input?: any) {
  const s = String(input || '')
    .trim()
    .replace(/\.git$/, '');
  const m =
    s.match(/github\.com[/:]([^/\s]+)\/([^/\s#?]+)(?:\/tree\/([^\s#?]+))?/) ||
    s.match(/^([\w.-]+)\/([\w.-]+)(?:@([\w./-]+))?$/);
  return m ? { owner: m[1], repo: m[2], branch: m[3] || '' } : null;
}

export class GitHub {
  declare token: any;

  constructor(token?: any) {
    this.token = token || '';
  }
  async api(path?: any, init: Record<string, any> = {}) {
    const headers = {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.headers || {}),
    };
    if (this.token) headers.Authorization = 'Bearer ' + this.token;
    if (init.body && typeof init.body !== 'string') {
      init = { ...init, body: JSON.stringify(init.body) };
      headers['Content-Type'] = 'application/json';
    }
    const r = await xfetch('https://api.github.com' + path, { ...init, redirect: this.token || init.body ? 'error' : 'follow', headers });
    if (!r.ok) {
      let msg = '';
      try {
        msg = (await r.json()).message;
      } catch {}
      throw new Error(
        `GitHub ${r.status}${msg ? ': ' + msg : ''}${r.status === 404 && !this.token ? ' (private repos need a token)' : ''}`,
      );
    }
    return r.status === 204 ? null : r.json();
  }
  user() {
    return this.api('/user');
  }
  repos() {
    return this.api('/user/repos?per_page=100&sort=pushed');
  }
}

export async function openGitHub({ token, owner, repo, branch }: any) {
  const gh = new GitHub(token);
  const info = await gh.api(`/repos/${owner}/${repo}`);
  const ref = branch || info.default_branch;
  const tree = await gh.api(`/repos/${owner}/${repo}/git/trees/${encodeURIComponent(ref)}?recursive=1`);
  const source = {
    scan: async () => tree.tree.filter((t: any) => t.type === 'blob').map((t: any) => ({ path: t.path, size: t.size || 0 })),
    load: async (p?: any) => {
      // public repositories: raw.githubusercontent.com serves file bytes without spending the REST API's rate limit
      // (60 calls an hour without a token), which matters when OpenDevv-Graph indexes the whole repository
      if (info && info.private === false) {
        try {
          const r = await fetch(`https://raw.githubusercontent.com/${owner}/${repo}/${ref}/${p.split('/').map(encodeURIComponent).join('/')}`);
          if (r.ok) return await r.text();
        } catch {
          /* network or CORS hiccup: fall back to the API */
        }
      }
      const j = await gh.api(
        `/repos/${owner}/${repo}/contents/${p.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(ref)}`,
      );
      if (j.content != null && j.encoding === 'base64') return unb64(j.content);
      const blob = await gh.api(`/repos/${owner}/${repo}/git/blobs/${j.sha}`);
      return unb64(blob.content);
    },
  };
  const ws = new Workspace({
    kind: 'github',
    name: `${owner}/${repo}`,
    source,
    meta: {
      owner,
      repo,
      branch: ref,
      defaultBranch: info.default_branch,
      private: info.private,
      truncated: !!tree.truncated,
      url: info.html_url,
      canPush: !!info.permissions?.push,
    },
  });
  ws.gh = gh;
  await ws.scan();
  return ws;
}

/** Areas for stacked commits, in the order they are committed. */
const AREA_ORDER = ['config', 'data', 'server', 'client', 'tests', 'docs', 'other'];
export function areaOf(p: string): string {
  const s = p.toLowerCase();
  if (/(^|\/)(test|tests|__tests__|spec|e2e)\/|\.(test|spec)\.[a-z]+$/.test(s)) return 'tests';
  if (/\.(md|mdx|txt)$/.test(s) || /(^|\/)docs\//.test(s)) return 'docs';
  if (/(^|\/)(package\.json|tsconfig[^/]*\.json|vite\.config|webpack|dockerfile|\.env|\.github\/|[^/]+\.(ya?ml|toml|ini|lock))/.test(s)) return 'config';
  if (/(^|\/)(db|database|migrations?|prisma|schema|models?)\/|\.sql$/.test(s)) return 'data';
  if (/(^|\/)(server|api|routes?|controllers?|services?|backend)\//.test(s)) return 'server';
  if (/\.(html|css|scss|jsx|tsx|vue|svelte)$/.test(s) || /(^|\/)(src|app|components?|pages?|public|client|web)\//.test(s) || /\.(m?js|ts)$/.test(s)) return 'client';
  return 'other';
}

/** Ship staged changes as ONE commit on a new branch (Git Data API) and optionally open a PR. */
export async function shipToGitHub(ws?: any, { branch, message, prTitle, prBody, openPr = true, stacked = false, onStep = (_step: string) => {} }: any = {}) {
  // Only repositories opened from GitHub can be shipped; sandboxes and local folders export a .zip or .patch instead.
  if (!ws || ws.kind !== 'github' || !ws.gh || !ws.meta || !ws.meta.owner || !ws.meta.repo) {
    throw new Error('Ship pushes to GitHub, and this workspace is not a GitHub repository. Open a repository from the workspace menu (it needs a GitHub token in Settings), or download a .zip or .patch of the changes instead.');
  }
  if (!branch) throw new Error('Name the branch to push to.');
  const { owner, repo } = ws.meta;
  const base = ws.meta.branch;
  const gh = ws.gh;
  const changes = ws.changes();
  if (!changes.length) throw new Error('No changes to commit');
  onStep('Reading ' + base);
  const ref = await gh.api(`/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(base)}`);
  const parent = await gh.api(`/repos/${owner}/${repo}/git/commits/${ref.object.sha}`);
  // Enhancement 9 (stacked commits): one commit per area, in dependency order (config, data, server, client, tests,
  // docs), each building on the previous one. Off, or with a single area, it is one commit as before.
  const entry = (c: any) => (c.status === 'deleted' ? { path: c.path, mode: '100644', type: 'blob', sha: null } : { path: c.path, mode: '100644', type: 'blob', content: c.after });
  const groups: { area: string; items: any[] }[] = [];
  if (stacked) {
    for (const c of changes) {
      const area = areaOf(c.path);
      const g = groups.find((x) => x.area === area);
      if (g) g.items.push(c);
      else groups.push({ area, items: [c] });
    }
    groups.sort((a, b) => AREA_ORDER.indexOf(a.area) - AREA_ORDER.indexOf(b.area));
  }
  if (groups.length < 2) { groups.length = 0; groups.push({ area: '', items: changes }); }
  let parentSha = ref.object.sha;
  let baseTree = parent.tree.sha;
  let commit: any = null;
  for (const [i, g] of groups.entries()) {
    onStep(`Building tree${g.area ? ' · ' + g.area : ''} · ${g.items.length} file${g.items.length > 1 ? 's' : ''}`);
    const tree = await gh.api(`/repos/${owner}/${repo}/git/trees`, { method: 'POST', body: { base_tree: baseTree, tree: g.items.map(entry) } });
    const msg = groups.length > 1 ? `${message.split('\n')[0]} (${i + 1}/${groups.length}: ${g.area})\n\n${g.items.map((c: any) => '- ' + c.path).join('\n')}` : message;
    onStep(groups.length > 1 ? `Creating commit ${i + 1} of ${groups.length}` : 'Creating commit');
    commit = await gh.api(`/repos/${owner}/${repo}/git/commits`, { method: 'POST', body: { message: msg, tree: tree.sha, parents: [parentSha] } });
    parentSha = commit.sha;
    baseTree = tree.sha;
  }
  onStep('Pushing ' + branch);
  if (branch === base)
    await gh.api(`/repos/${owner}/${repo}/git/refs/heads/${encodeURIComponent(base)}`, {
      method: 'PATCH',
      body: { sha: commit.sha },
    });
  else
    await gh.api(`/repos/${owner}/${repo}/git/refs`, {
      method: 'POST',
      body: { ref: 'refs/heads/' + branch, sha: commit.sha },
    });
  let pr = null;
  if (openPr && branch !== base) {
    onStep('Opening pull request');
    pr = await gh.api(`/repos/${owner}/${repo}/pulls`, {
      method: 'POST',
      body: { title: prTitle || message.split('\n')[0], head: branch, base, body: prBody || '' },
    });
  }
  await ws.commitBaseline();
  return {
    commit: commit.sha,
    url: pr ? pr.html_url : `https://github.com/${owner}/${repo}/commit/${commit.sha}`,
    pr: pr ? pr.number : null,
  };
}
