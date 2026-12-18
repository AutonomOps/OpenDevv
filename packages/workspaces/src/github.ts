/**
 * OpenDevv-v0/workspace/github.ts
 *
 * GitHub workspaces. Reads stay on the opened commit. Shipping validates the proposed Git tree before
 * moving a branch and optionally opening a pull request.
 */
import { Workspace } from './Workspace';
import { xfetch } from './net';
import { dirOf, normPath, skipPath, unb64 } from './paths';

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

type Entry = { path: string; type: 'blob' | 'tree' | 'commit'; mode: string; sha: string; size?: number };
type Revision = { owner: string; repo: string; branch: string; head: string; tree: string; entries: Map<string, Entry> };

// Keep the authoritative tree out of persisted workspace metadata. Reopening always resolves a fresh revision.
const revisions = new WeakMap<Workspace, Revision>();
const publishing = new WeakSet<Workspace>();
const validSha = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
const regular = (entry: Entry) => entry.mode === '100644' || entry.mode === '100755';
const validName = (name: string) => typeof name === 'string' && /^[\w.-]+$/.test(name) && !/^\.+$/.test(name);
const validRef = (ref: string) => typeof ref === 'string' && !!ref && !/[\s\x00-\x1f\x7f~^:?*\[\\]|\.\.|@\{|^-$|\.$/.test(ref)
  && ref.split('/').every((part) => part && !part.startsWith('.') && !part.endsWith('.lock'));

async function readTree(gh: GitHub, root: string, sha: string) {
  const result = await gh.api(root + '/git/trees/' + sha + '?recursive=1');
  if (result?.sha !== sha || result.truncated !== false || !Array.isArray(result.tree)) {
    throw new Error('GitHub returned an incomplete or truncated repository tree. Open a local checkout instead.');
  }
  const entries = new Map<string, Entry>();
  for (const item of result.tree) {
    const path = item?.path;
    if (typeof path !== 'string' || !path || path.includes('\0') || path !== normPath(path) || entries.has(path)
      || !validSha(item.sha) || !(item.type === 'tree' && item.mode === '040000'
      || item.type === 'commit' && item.mode === '160000'
      || item.type === 'blob' && (regular(item) || item.mode === '120000') && Number.isSafeInteger(item.size) && item.size >= 0)) {
      throw new Error('GitHub returned an invalid repository tree entry. Reopen the repository.');
    }
    entries.set(path, item);
  }
  for (const path of entries.keys()) {
    const dir = dirOf(path);
    if (dir && entries.get(dir)?.type !== 'tree') throw new Error('GitHub returned an incomplete directory tree.');
  }
  return entries;
}

/** Compare remote tips directly, independent of both the merge base and the
 * local edit overlay. Never accept a tag or silently change the checked-out ref. */
export async function compareBranches(ws: Workspace, base: string, head: string) {
  const revision = revisions.get(ws);
  if (!revision || !ws.gh) throw new Error('Open a GitHub workspace first.');
  if (!validRef(base) || !validRef(head) || base === head) throw new Error('Enter two different branch names.');
  const root = '/repos/' + revision.owner + '/' + revision.repo;
  const gh: GitHub = ws.gh;
  async function resolve(name: string) {
    const ref = await gh.api(root + '/git/ref/heads/' + encodeURIComponent(name));
    if (ref?.ref !== 'refs/heads/' + name || ref.object?.type !== 'commit' || !validSha(ref.object.sha)) {
      throw new Error('GitHub did not return the requested branch.');
    }
    return ref.object.sha as string;
  }
  async function snapshot(name: string) {
    const sha = await resolve(name);
    const commit = await gh.api(root + '/git/commits/' + sha);
    if (commit?.sha !== sha || !validSha(commit.tree?.sha)) throw new Error('Incomplete branch commit.');
    return { sha, entries: await readTree(gh, root, commit.tree.sha) };
  }
  const [left, right] = await Promise.all([snapshot(base), snapshot(head)]);
  const [latestBase, latestHead] = await Promise.all([resolve(base), resolve(head)]);
  if (latestBase !== left.sha || latestHead !== right.sha) throw new Error('A branch moved. Compare again.');
  const rows: { path: string; change: string }[] = [];
  const paths = new Set([...left.entries.keys(), ...right.entries.keys()]);
  for (const path of paths) {
    const a = left.entries.get(path);
    const b = right.entries.get(path);
    // Tree hashes change for every ancestor. List leaf paths only, including
    // executable-bit changes, submodules and replacements of files by folders.
    const before = a?.type === 'tree' ? undefined : a;
    const after = b?.type === 'tree' ? undefined : b;
    if (before?.sha === after?.sha && before?.mode === after?.mode) continue;
    const change = !before ? 'Added' : !after ? 'Deleted' : before.sha === after.sha ? 'Mode' : 'Modified';
    rows.push({ path, change });
  }
  return { base: left.sha, head: right.sha, rows: rows.sort((a, b) => a.path.localeCompare(b.path)) };
}

export async function openGitHub({ token, owner, repo, branch }: any) {
  if (!validName(owner) || !validName(repo)) throw new Error('Use a valid GitHub owner and repository name.');
  const gh = new GitHub(token);
  const root = '/repos/' + owner + '/' + repo;
  const info = await gh.api(root);
  const ref = branch || info.default_branch;
  if (!validRef(ref)) throw new Error('Use a valid GitHub branch, tag or commit.');
  // Resolve once. The branch could move between the tree request and any later lazy read.
  const commit = await gh.api(root + '/commits/' + encodeURIComponent(ref) + '?per_page=1');
  const head = commit?.sha;
  const tree = commit?.commit?.tree?.sha;
  if (!validSha(head) || !validSha(tree)) throw new Error('GitHub did not return a complete commit.');
  const revision: Revision = { owner, repo, branch: ref, head, tree, entries: await readTree(gh, root, tree) };
  const source = {
    // Symlinks and submodules stay in the Git tree but never masquerade as editable text files.
    scan: async () => Array.from(revision.entries.values()).filter(regular).map(({ path, size }) => ({ path, size })),
    // The tree lists every file, binary ones included (Workspace.exists).
    listsBinaries: true,
    load: async (path: string) => {
      const entry = revision.entries.get(path);
      if (!entry || !regular(entry)) throw new Error('Unknown GitHub file: ' + path);
      let text: string | undefined;
      // Avoid spending a REST request per file while indexing a public project.
      if (info.private === false) {
        try {
          const key = path.split('/').map(encodeURIComponent).join('/');
          const r = await fetch('https://raw.githubusercontent.com/' + owner + '/' + repo + '/' + revision.head + '/' + key);
          if (r.ok) {
            const bytes = await r.arrayBuffer();
            if (bytes.byteLength === entry.size) {
              const raw = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
              if (await gitBlobId(raw) === entry.sha) text = raw;
            }
          }
        } catch {
          /* A network or CORS failure can still be recovered from the exact Git blob. */
        }
      }
      if (text === undefined) {
        const blob = await gh.api(root + '/git/blobs/' + entry.sha);
        if (blob?.sha !== entry.sha || blob.encoding !== 'base64' || typeof blob.content !== 'string') {
          throw new Error('GitHub returned an unexpected blob for ' + path);
        }
        text = unb64(blob.content);
        if (new TextEncoder().encode(text).length !== entry.size || await gitBlobId(text) !== entry.sha) {
          throw new Error('GitHub file does not match the opened revision: ' + path);
        }
      }
      if (revision.entries.get(path)?.sha !== entry.sha) throw new Error('File changed while loading. Read it again.');
      return text;
    },
  };
  const ws = new Workspace({
    kind: 'github',
    name: owner + '/' + repo,
    source,
    meta: {
      owner,
      repo,
      branch: ref,
      headSha: head,
      treeSha: tree,
      defaultBranch: info.default_branch,
      private: info.private,
      truncated: false,
      url: info.html_url,
      canPush: !!info.permissions?.push,
    },
  });
  ws.gh = gh;
  revisions.set(ws, revision);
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

type Change = ReturnType<Workspace['changes']>[number];

function stage(change: Change, entries: Revision['entries']) {
  const { path, status, before, after } = change;
  const existing = entries.get(path);
  // An omitted binary, symlink or unreadable original must never become a blind replacement.
  if (!path || path !== normPath(path) || path.includes('\0') || skipPath(path)
    || (existing ? !regular(existing) || before === null : status !== 'added')) {
    throw new Error('Cannot safely publish ' + path + '. Check its original contents and file type first.');
  }
  for (let dir = dirOf(path); dir; dir = dirOf(dir)) {
    if (entries.has(dir) && entries.get(dir)?.type !== 'tree') throw new Error('Invalid parent directory: ' + dir);
  }
  const mode = existing?.mode ?? '100644';
  return { path, mode, type: 'blob', ...(after === null ? { sha: null } : { content: after }) };
}

// Git hashes the byte length and the content. Equal file sizes alone cannot distinguish two revisions.
async function gitBlobId(text: string) {
  const encoder = new TextEncoder();
  const length = encoder.encode(text).length;
  const bytes = encoder.encode('blob ' + length + '\0' + text);
  const sha = await crypto.subtle.digest('SHA-1', bytes);
  return Array.from(new Uint8Array(sha), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function verifyPublishedTree(previous: Revision['entries'], next: Revision['entries'], staged: Map<string, ReturnType<typeof stage>>) {
  // The recursive tree is also the next lazy-read index. Check it before moving any branch.
  for (const [path, edit] of staged) {
    const file = next.get(path);
    if ('content' in edit ? file?.mode !== edit.mode || file.sha !== await gitBlobId(edit.content) : file) {
      throw new Error('GitHub returned an unexpected staged file: ' + path);
    }
  }
  for (const [path, old] of previous) {
    if (old.type === 'tree' || staged.has(path)) continue;
    const file = next.get(path);
    if (file?.sha !== old.sha || file.mode !== old.mode) throw new Error('GitHub changed an unstaged file: ' + path);
  }
  for (const [path, file] of next) {
    if (file.type !== 'tree' && !previous.has(path) && !staged.has(path)) throw new Error('Unexpected GitHub file: ' + path);
  }
}

type ShipOptions = {
  branch: string; message: string; prTitle?: string; prBody?: string; openPr?: boolean; stacked?: boolean;
  onStep?: (step: string) => void; isCurrent?: () => boolean;
};

/** Publish a reviewed snapshot from the opened revision. Only one operation may advance this workspace. */
export async function shipToGitHub(ws: Workspace, options: ShipOptions) {
  const revision = revisions.get(ws);
  if (!revision || ws.kind !== 'github' || !ws.gh) {
    throw new Error('Open a GitHub repository to push changes, or download a .zip or .patch instead.');
  }
  if (publishing.has(ws)) throw new Error('Another push is already in progress.');
  publishing.add(ws);
  try {
    return await publish(ws, revision, options);
  } finally {
    publishing.delete(ws);
  }
}

async function publish(ws: Workspace, revision: Revision, {
  branch, message, prTitle, prBody, openPr = true, stacked = false, onStep = () => {}, isCurrent = () => true,
}: ShipOptions) {
  if (!validRef(branch)) throw new Error('Name a valid branch to push to.');
  if (!message?.trim()) throw new Error('Enter a commit message.');
  const { owner, repo, branch: base, head } = revision;
  const root = '/repos/' + owner + '/' + repo;
  const web = 'https://github.com/' + owner + '/' + repo;
  const gh: GitHub = ws.gh;
  const approved = ws.revision;
  const changes = ws.changes();
  if (!changes.length) throw new Error('No changes to commit');
  const staged = new Map(changes.map((c) => [c.path, stage(c, revision.entries)]));
  const readHead = async (name: string) => {
    const ref = await gh.api(root + '/git/ref/heads/' + encodeURIComponent(name));
    if (ref?.ref !== 'refs/heads/' + name || ref.object?.type !== 'commit') throw new Error('Invalid branch response.');
    return ref.object.sha;
  };
  const checkApproval = () => {
    if (ws.revision !== approved || !isCurrent()) throw new Error('Workspace changed. Review your changes before pushing.');
  };
  const checkBase = async () => {
    if (await readHead(base) !== head) {
      throw new Error(base + ' moved since this workspace opened. Export your patch and reopen the repository.');
    }
    checkApproval();
  };
  onStep('Reading ' + base);
  await checkBase();
  // Enhancement 9 (stacked commits): one commit per area, in dependency order (config, data, server, client, tests,
  // docs), each building on the previous one. Off, or with a single area, it is one commit as before.
  const groups: { area: string; items: Change[] }[] = [];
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
  let parentSha = head;
  let baseTree = revision.tree;
  for (const [i, g] of groups.entries()) {
    onStep(`Building tree${g.area ? ' · ' + g.area : ''} · ${g.items.length} file${g.items.length > 1 ? 's' : ''}`);
    checkApproval();
    const tree = await gh.api(root + '/git/trees', {
      method: 'POST',
      body: { base_tree: baseTree, tree: g.items.map((c) => staged.get(c.path)) },
    });
    if (!validSha(tree?.sha) || tree.truncated === true) throw new Error('GitHub returned an incomplete staged tree.');
    const msg = groups.length > 1 ? `${message.split('\n')[0]} (${i + 1}/${groups.length}: ${g.area})\n\n${g.items.map((c: any) => '- ' + c.path).join('\n')}` : message;
    onStep(groups.length > 1 ? `Creating commit ${i + 1} of ${groups.length}` : 'Creating commit');
    checkApproval();
    const commit = await gh.api(root + '/git/commits', {
      method: 'POST',
      body: { message: msg, tree: tree.sha, parents: [parentSha] },
    });
    if (!validSha(commit?.sha) || commit.tree?.sha !== tree.sha || commit.parents?.length !== 1 || commit.parents[0].sha !== parentSha) {
      throw new Error('GitHub returned an unexpected commit or parent.');
    }
    parentSha = commit.sha;
    baseTree = tree.sha;
  }
  const entries = await readTree(gh, root, baseTree);
  await verifyPublishedTree(revision.entries, entries, staged);
  await checkBase();
  onStep('Pushing ' + branch);
  checkApproval();
  try {
    // Never force through a race with a concurrent commit on the same branch.
    const pushed = branch === base
      ? await gh.api(root + '/git/refs/heads/' + encodeURIComponent(base), { method: 'PATCH', body: { sha: parentSha, force: false } })
      : await gh.api(root + '/git/refs', { method: 'POST', body: { ref: 'refs/heads/' + branch, sha: parentSha } });
    if (pushed?.ref !== 'refs/heads/' + branch || pushed.object?.sha !== parentSha) throw new Error('Push was not confirmed.');
  } catch (error) {
    // A timeout can happen after GitHub has accepted the ref. Never repeat a write to find out.
    if (await readHead(branch).catch(() => null) !== parentSha) throw error;
  }

  // The ref is durable even if opening the PR fails. Keep the original workspace identity and track
  // its newly published branch for follow-up edits, including edits made while the request was pending.
  Object.assign(revision, { branch, head: parentSha, tree: baseTree, entries });
  Object.assign(ws.meta, { headBranch: branch, headSha: parentSha, treeSha: baseTree });
  await ws.commitBaseline(new Map(changes.map((c) => [c.path, c.after])));
  const commitUrl = web + '/commit/' + parentSha;
  const result = { commit: parentSha, url: commitUrl, pr: null as number | null, prError: '', compareUrl: '' };
  if (!openPr || branch === base) return result;

  onStep('Opening pull request');
  const matches = (pr: any) => Number.isSafeInteger(pr?.number) && pr.number > 0 && pr.head?.sha === parentSha
    && pr.head.ref === branch && pr.base?.ref === base && pr.head.repo?.full_name?.toLowerCase() === (owner + '/' + repo).toLowerCase();
  let pr;
  try {
    pr = await gh.api(root + '/pulls', {
      method: 'POST',
      body: { title: prTitle || message.split('\n')[0], head: branch, base, body: prBody || '' },
    });
    if (!matches(pr)) throw new Error('Pull request was not confirmed.');
  } catch (error) {
    // Recover a lost PR response by checking for the exact head, repository and target. Never POST twice.
    const query = new URLSearchParams({ state: 'open', head: owner + ':' + branch, base });
    const found = await gh.api(root + '/pulls?' + query).catch(() => []);
    pr = Array.isArray(found) && found.find(matches);
    if (!pr) {
      result.prError = 'Pushed ' + branch + '. Open GitHub to check or finish the pull request. ' + (error as Error).message;
      result.compareUrl = web + '/compare/' + encodeURIComponent(base) + '...' + encodeURIComponent(branch) + '?expand=1';
      return result;
    }
  }
  result.pr = pr.number;
  result.url = web + '/pull/' + pr.number;
  return result;
}
