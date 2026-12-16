/**
 * extras/amplify/github.ts
 *
 * Loads a public GitHub repository (or a private one with a token) from a pasted URL into an Extras project:
 *   https://github.com/owner/repo
 *   https://github.com/owner/repo/tree/branch/sub/folder      (only that folder)
 *   owner/repo                                               (short form)
 * Files come from the git tree API and raw.githubusercontent.com (the same loader CodeHawk's graph lane uses), so
 * code, docs and manifests load; binaries, vendored folders and files over 300 KB do not.
 */
import { loadCommitFiles } from '../review/graphLane';
import { sortFiles, toFile, type XProject } from '../files';
import { BINARY } from '../../../workspaces/src/paths';

export interface RepoRef {
  owner: string;
  repo: string;
  /** Branch, tag or commit; '' = the default branch. */
  ref: string;
  /** Sub-folder to keep ('' = whole repository). */
  path: string;
}

/** Parses a GitHub URL or an owner/repo pair; null when it is neither. */
export function parseGitHubUrl(input: string): RepoRef | null {
  const s = String(input || '').trim().replace(/\.git$/, '').replace(/\/+$/, '');
  const m = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+)(?:\/(?:tree|blob)\/([^/]+)(?:\/(.+))?)?$/i.exec(s) || /^([\w.-]+)\/([\w.-]+)$/.exec(s);
  if (!m) return null;
  return { owner: m[1], repo: m[2], ref: m[3] || '', path: (m[4] || '').replace(/\/+$/, '') };
}

/** The repository as a project. `token` is only needed for private repositories (Contents: read). */
export async function loadGitHubProject(input: string, token = ''): Promise<XProject> {
  const r = parseGitHubUrl(input);
  if (!r) throw new Error('Paste a GitHub address such as https://github.com/owner/repo or owner/repo.');
  let ref = r.ref;
  if (!ref) {
    const res = await fetch(`https://api.github.com/repos/${r.owner}/${r.repo}`, { redirect: token ? 'error' : 'follow', headers: { accept: 'application/vnd.github+json', ...(token ? { authorization: 'Bearer ' + token } : {}) } });
    if (res.status === 404) throw new Error(`GitHub has no public repository ${r.owner}/${r.repo}. For a private one, add a token.`);
    if (res.status === 403) throw new Error('GitHub refused the request (rate limit for anonymous requests). Try again later or add a token.');
    if (!res.ok) throw new Error(`GitHub answered ${res.status}.`);
    ref = (await res.json()).default_branch || 'main';
  }
  // Every text file (binaries and lock files stay out), so HTML, CSS, SQL and config load too.
  const { files, truncated } = await loadCommitFiles(r.owner, r.repo, ref, token, 600, (p) => !BINARY.test(p) && !/(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml)$/.test(p));
  const prefix = r.path ? r.path + '/' : '';
  const kept = files.filter((f) => !prefix || f.path.startsWith(prefix)).map((f) => toFile(prefix ? f.path.slice(prefix.length) : f.path, f.text));
  if (!kept.length) throw new Error(prefix ? `No readable files under ${r.path} on ${ref}.` : `No readable files on ${ref}.`);
  return { name: `${r.owner}/${r.repo}${r.path ? '/' + r.path : ''}@${ref}`, kind: 'files', files: sortFiles(kept), skipped: truncated ? 1 : 0 };
}
