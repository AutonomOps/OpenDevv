/**
 * extras/review/dashboard.ts
 *
 * CodeHawk reads one page of open pull requests at a time. The page shows
 * size, files, areas, CI state and reviews for each change, shared files
 * across the current page and a suggested merge order for scored rows.
 *
 * Risk (0-100) adds up what makes a change hard to land: lines changed (log scale), files, sensitive paths (auth,
 * payments, security, migrations, config, CI), no test files touched, failing CI, requested changes, and overlap
 * with other open pull requests. Private repositories require a GitHub token.
 */
import { savedToken } from './github';
import { loadProjects } from '../workspace/registry';

export interface PrRow {
  number: number;
  title: string;
  author: string;
  url: string;
  draft: boolean;
  updated: string;
  base: string;
  head: string;
  sha: string;
  additions: number;
  deletions: number;
  files: string[];
  areas: string[];
  size: 'XS' | 'S' | 'M' | 'L' | 'XL';
  ci: 'success' | 'failure' | 'pending' | 'none';
  approved: number;
  changesRequested: number;
  testsTouched: boolean;
  sensitive: string[];
  unavailable: string[];
  risk: number | null;
  riskLabel: 'low' | 'medium' | 'high' | 'unknown';
  reasons: string[];
  collidesWith: number[];
}

export interface Dashboard {
  repo: string;
  rows: PrRow[];
  order: number[];
  collisions: { a: number; b: number; files: string[] }[];
  /** Counts, collisions and order are scoped to the loaded page. */
  total: number;
  page: number;
  hasNext: boolean;
  fetchedAt: number;
  rateLeft: string;
}

const SENSITIVE: [RegExp, string][] = [
  [/(^|\/)(auth|login|session|oauth|jwt|password|crypto)/i, 'auth'],
  [/(^|\/)(pay|billing|stripe|invoice|checkout|refund)/i, 'payments'],
  [/(^|\/)(security|permission|acl|rbac|secret)/i, 'security'],
  [/(^|\/)(migrations?|schema|\.sql$|prisma)/i, 'database'],
  [/(^|\/)(\.github\/workflows|dockerfile|docker-compose|\.env|config)/i, 'config / CI'],
];
const TEST = /(^|\/)(__tests__|tests?|spec)(\/|$)|\.(test|spec)\.[a-z]+$|_test\.(go|py)$/i;

/** "owner/name" from "owner/name", "github.com/owner/name" or a pull request URL. */
export function parseRepo(s: string): { owner: string; repo: string } | null {
  const t = String(s || '').trim().replace(/\.git$/, '');
  const m = /^(?:(?:https?:\/\/)?(?:www\.)?github\.com\/)([\w.-]+)\/([\w.-]+)(?:[/?#]|$)/i.exec(t) || /^([\w.-]+)\/([\w.-]+)$/.exec(t);
  if (m && [m[1], m[2]].some(part => part === '.' || part === '..')) return null;
  return m ? { owner: m[1], repo: m[2] } : null;
}

/** Offer linked workspaces without reading a folder or contacting GitHub. */
export function dashboardWorkspaces() {
  return loadProjects().flatMap(project => {
    if (project.archived || typeof project.github !== 'string') return [];
    const ref = parseRepo(project.github);
    if (!ref) return [];
    const repo = `${ref.owner}/${ref.repo}`;
    const label = typeof project.display === 'string' && project.display.trim() || project.name;
    return [{ repo, label: `${label} · ${project.kind} · ${repo}` }];
  });
}

async function api(path: string, token: string, onRate: (remaining: string) => void) {
  // Files and reviews are keyed by number and can change under the same URL.
  const res = await fetch('https://api.github.com' + path, { cache: 'no-store', redirect: token ? 'error' : 'follow', headers: { accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', ...(token ? { authorization: 'Bearer ' + token } : {}) } });
  const rateLeft = res.headers.get('x-ratelimit-remaining') || '';
  onRate(rateLeft);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    if (res.status === 403 && rateLeft === '0') throw new Error('GitHub rate limit reached. Add a token (Settings → GitHub) or wait an hour.');
    if (res.status === 404) throw new Error('Repository not found, or it is private: add a token with read access.');
    throw new Error(`GitHub ${res.status}: ${(body && body.message) || res.statusText}`);
  }
  // Read the relation, never follow an external URL carrying the user's token.
  const hasNext = /;\s*rel="next"/i.test(res.headers.get('link') || '');
  return { data: await res.json(), hasNext };
}

/** Runs fn over items with at most `n` in flight. */
async function pool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k]);
      }
    }),
  );
  return out;
}

const sizeOf = (lines: number): PrRow['size'] => (lines < 10 ? 'XS' : lines < 50 ? 'S' : lines < 250 ? 'M' : lines < 1000 ? 'L' : 'XL');
const areaOf = (p: string): string => {
  const s = p.split('/');
  return s.length > 2 ? s.slice(0, 2).join('/') : s.length === 2 ? s[0] : '(root)';
};

/** Read one page of pull requests. Expand paged file and review details before scoring. */
export async function loadDashboard(repoText: string, token = savedToken(), max = token ? 30 : 12, page = 1): Promise<Dashboard> {
  const ref = parseRepo(repoText);
  if (!ref) throw new Error('Enter a repository as owner/name or a GitHub link.');
  const base = `/repos/${ref.owner}/${ref.repo}`;
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(max) || max < 1 || max > 100) {
    throw new Error('Invalid pull request page or page size.');
  }
  let rateLeft = '';
  async function read(path: string) {
    if (rateLeft === '0') throw new Error('GitHub rate limit reached.');
    return api(base + path, token, remaining => {
      if (remaining && (!rateLeft || Number(remaining) < Number(rateLeft))) rateLeft = remaining;
    });
  }
  // Bound work per PR. A failed page, an invalid body or a possible GitHub
  // file cap leaves the entire signal unavailable rather than scoring a prefix.
  async function details(path: string, kind: 'files' | 'reviews') {
    const all: any[] = [];
    for (let i = 1; i <= 30; i++) {
      const { data, hasNext } = await read(path + '?per_page=100' + (i === 1 ? '' : '&page=' + i));
      if (!Array.isArray(data) || data.some(item => kind === 'files'
        ? !item || typeof item.filename !== 'string' || !item.filename ||
          !Number.isSafeInteger(item.additions) || item.additions < 0 ||
          !Number.isSafeInteger(item.deletions) || item.deletions < 0
        : !item || !['APPROVED', 'CHANGES_REQUESTED', 'COMMENTED', 'DISMISSED', 'PENDING'].includes(item.state) ||
          typeof item.user?.login !== 'string' || !item.user.login)) return null;
      all.push(...data);
      if (!hasNext) {
        // A changing diff can shift a filename onto two consecutive pages.
        if (kind === 'files' && (all.length > 3000 || new Set(all.map(f => f.filename)).size !== all.length)) return null;
        return all;
      }
    }
    return null;
  }
  const isRevision = (value: unknown) => typeof value === 'string' && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(value);
  const listing = await read(`/pulls?state=open&sort=updated&direction=desc&per_page=${max}` + (page === 1 ? '' : '&page=' + page));
  const pulls: any[] = listing.data;
  if (!Array.isArray(pulls) || new Set(pulls.map(p => p?.number)).size !== pulls.length ||
      pulls.some(p => !Number.isSafeInteger(p?.number) || p.number <= 0 || typeof p.title !== 'string' ||
        !isRevision(p.head?.sha) || !isRevision(p.base?.sha) || (p.user && typeof p.user.login !== 'string'))) {
    throw new Error('GitHub returned an incomplete pull request list. Reload to try again.');
  }
  const rows = await pool(pulls, 4, async (p: any): Promise<PrRow> => {
    const [fileData, check, reviewData] = await Promise.all([
      details(`/pulls/${p.number}/files`, 'files').catch(() => null),
      read(`/commits/${p.head.sha}/status`).catch(() => null),
      details(`/pulls/${p.number}/reviews`, 'reviews').catch(() => null),
    ]);
    // The status URL is pinned to a commit, but files and reviews are read
    // by PR number. Confirm that all three still describe the listed change.
    const current = await read(`/pulls/${p.number}`).then(response => response.data).catch(() => null);
    const changed = current?.head?.sha !== p.head.sha || current?.base?.sha !== p.base.sha ||
      current.number !== p.number || current.state !== 'open' || !!current.draft !== !!p.draft;
    const status = changed ? null : check?.data;
    const unavailable: string[] = [];
    if (changed) unavailable.push('revision');
    if (changed || !fileData || current.changed_files !== fileData.length) unavailable.push('files');
    if (changed || !reviewData) unavailable.push('reviews');
    if (!Number.isSafeInteger(status?.total_count) || status.total_count < 0 ||
        (status.total_count > 0 && !['success', 'failure', 'error', 'pending'].includes(status.state))) unavailable.push('CI');
    const files = unavailable.includes('files') ? [] : fileData || [];
    const reviews = changed ? [] : reviewData || [];
    const paths: string[] = (files as any[]).map((f) => f.filename);
    const additions = (files as any[]).reduce((s, f) => s + (f.additions || 0), 0);
    const deletions = (files as any[]).reduce((s, f) => s + (f.deletions || 0), 0);
    // the latest review per reviewer counts
    const last = new Map<string, string>();
    for (const r of reviews as any[]) if (r.user && r.state !== 'COMMENTED' && r.state !== 'PENDING') last.set(r.user.login, r.state);
    const states = [...last.values()];
    const ci: PrRow['ci'] = unavailable.includes('CI') || !status.total_count ? 'none' : status.state === 'success' ? 'success' : status.state === 'failure' || status.state === 'error' ? 'failure' : 'pending';
    const sensitive = [...new Set(SENSITIVE.filter(([re]) => paths.some((x) => re.test(x))).map(([, l]) => l))];
    return {
      number: p.number,
      title: p.title,
      author: p.user ? p.user.login : '',
      url: `https://github.com/${ref.owner}/${ref.repo}/pull/${p.number}`,
      draft: !!p.draft,
      updated: p.updated_at,
      base: p.base ? p.base.ref : '',
      head: p.head ? p.head.ref : '',
      sha: p.head ? p.head.sha : '',
      additions,
      deletions,
      files: paths,
      areas: [...new Set(paths.map(areaOf))].slice(0, 6),
      size: sizeOf(additions + deletions),
      ci,
      approved: states.filter((s) => s === 'APPROVED').length,
      changesRequested: states.filter((s) => s === 'CHANGES_REQUESTED').length,
      testsTouched: paths.some((x) => TEST.test(x)),
      sensitive,
      unavailable,
      risk: 0,
      riskLabel: 'low',
      reasons: [],
      collidesWith: [],
    };
  });
  // overlaps: pull requests that change the same files
  const collisions: Dashboard['collisions'] = [];
  for (let i = 0; i < rows.length; i++)
    for (let j = i + 1; j < rows.length; j++) {
      const a = new Set(rows[i].files);
      const shared = rows[j].files.filter((f) => a.has(f));
      if (!shared.length) continue;
      collisions.push({ a: rows[i].number, b: rows[j].number, files: shared.slice(0, 8) });
      rows[i].collidesWith.push(rows[j].number);
      rows[j].collidesWith.push(rows[i].number);
    }
  for (const r of rows) {
    const reasons: string[] = [];
    let s = Math.min(35, Math.round(Math.log2(1 + r.additions + r.deletions) * 3.2));
    if (r.additions + r.deletions > 400) reasons.push(`${r.additions + r.deletions} lines`);
    s += Math.min(12, r.files.length);
    if (r.files.length > 15) reasons.push(`${r.files.length} files`);
    if (r.sensitive.length) (s += 8 * r.sensitive.length), reasons.push(`touches ${r.sensitive.join(', ')}`);
    if (!r.testsTouched && r.files.length) (s += 10), reasons.push('no test changes');
    if (r.ci === 'failure') (s += 20), reasons.push('CI failing');
    if (r.changesRequested) (s += 10), reasons.push('changes requested');
    if (r.collidesWith.length) (s += 6 * Math.min(3, r.collidesWith.length)), reasons.push(`overlaps #${r.collidesWith.slice(0, 3).join(', #')}`);
    if (r.approved && !r.changesRequested && r.ci === 'success') s -= 10;
    r.risk = Math.max(0, Math.min(100, s));
    if (r.unavailable.length) r.risk = null;
    r.riskLabel = r.risk === null ? 'unknown' : r.risk >= 60 ? 'high' : r.risk >= 35 ? 'medium' : 'low';
    r.reasons = reasons;
  }
  // merge order: ready and green first, then by risk and size; drafts last; overlapping pairs land smaller first
  const ready = (r: PrRow) => (r.draft ? 3 : r.ci === 'failure' || r.changesRequested ? 2 : r.approved && r.ci === 'success' ? 0 : 1);
  const order = rows.filter((r): r is PrRow & { risk: number } => r.risk !== null).sort((a, b) => ready(a) - ready(b) || a.risk - b.risk || a.additions + a.deletions - (b.additions + b.deletions)).map((r) => r.number);
  return { repo: `${ref.owner}/${ref.repo}`, rows, order, collisions, total: pulls.length, page, hasNext: listing.hasNext, fetchedAt: Date.now(), rateLeft };
}
