/**
 * extras/review/dashboard.ts
 *
 * CodeHawk's pull request dashboard: every open pull request of a repository at once (knowledge graph `knowledge graph prs`
 * triage, CodeRabbit's PR overview). For each pull request: size, files, areas, CI state, reviews and a risk score;
 * across them: which pull requests touch the same files (merge-conflict risk) and a suggested merge order.
 *
 * Risk (0-100) adds up what makes a change hard to land: lines changed (log scale), files, sensitive paths (auth,
 * payments, security, migrations, config, CI), no test files touched, failing CI, requested changes, and overlap
 * with other open pull requests. Uses the GitHub REST API; a token (Settings → GitHub, or the field on the page)
 * raises the rate limit from 60 to 5,000 requests an hour and opens private repositories.
 */
import { savedToken } from './github';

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
  risk: number;
  riskLabel: 'low' | 'medium' | 'high';
  reasons: string[];
  collidesWith: number[];
}

export interface Dashboard {
  repo: string;
  rows: PrRow[];
  order: number[];
  collisions: { a: number; b: number; files: string[] }[];
  total: number;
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
  const m = /github\.com\/([\w.-]+)\/([\w.-]+)/i.exec(t) || /^([\w.-]+)\/([\w.-]+)$/.exec(t);
  return m ? { owner: m[1], repo: m[2] } : null;
}

let rateLeft = '';
async function api(path: string, token: string): Promise<any> {
  const res = await fetch('https://api.github.com' + path, { redirect: token ? 'error' : 'follow', headers: { accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', ...(token ? { authorization: 'Bearer ' + token } : {}) } });
  rateLeft = res.headers.get('x-ratelimit-remaining') || rateLeft;
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    if (res.status === 403 && rateLeft === '0') throw new Error('GitHub rate limit reached. Add a token (Settings → GitHub) or wait an hour.');
    if (res.status === 404) throw new Error('Repository not found, or it is private: add a token with read access.');
    throw new Error(`GitHub ${res.status}: ${(body && body.message) || res.statusText}`);
  }
  return res.json();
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

/** Loads and scores every open pull request (newest first, up to `max`). */
export async function loadDashboard(repoText: string, token = savedToken(), max = token ? 30 : 12): Promise<Dashboard> {
  const ref = parseRepo(repoText);
  if (!ref) throw new Error('Enter a repository as owner/name or a GitHub link.');
  const base = `/repos/${ref.owner}/${ref.repo}`;
  const pulls: any[] = await api(`${base}/pulls?state=open&sort=updated&direction=desc&per_page=${max}`, token);
  const rows = await pool(pulls, 4, async (p: any): Promise<PrRow> => {
    const [files, status, reviews] = await Promise.all([
      api(`${base}/pulls/${p.number}/files?per_page=100`, token).catch(() => []),
      api(`${base}/commits/${p.head.sha}/status`, token).catch(() => null),
      api(`${base}/pulls/${p.number}/reviews?per_page=100`, token).catch(() => []),
    ]);
    const paths: string[] = (files as any[]).map((f) => f.filename);
    const additions = (files as any[]).reduce((s, f) => s + (f.additions || 0), 0);
    const deletions = (files as any[]).reduce((s, f) => s + (f.deletions || 0), 0);
    // the latest review per reviewer counts
    const last = new Map<string, string>();
    for (const r of reviews as any[]) if (r.user && r.state !== 'COMMENTED') last.set(r.user.login, r.state);
    const states = [...last.values()];
    const ci: PrRow['ci'] = !status || !status.total_count ? 'none' : status.state === 'success' ? 'success' : status.state === 'failure' || status.state === 'error' ? 'failure' : 'pending';
    const sensitive = [...new Set(SENSITIVE.filter(([re]) => paths.some((x) => re.test(x))).map(([, l]) => l))];
    return {
      number: p.number,
      title: p.title,
      author: p.user ? p.user.login : '',
      url: p.html_url,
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
    if (r.approved && r.ci === 'success') s -= 10;
    r.risk = Math.max(0, Math.min(100, s));
    r.riskLabel = r.risk >= 60 ? 'high' : r.risk >= 35 ? 'medium' : 'low';
    r.reasons = reasons;
  }
  // merge order: ready and green first, then by risk and size; drafts last; overlapping pairs land smaller first
  const ready = (r: PrRow) => (r.draft ? 3 : r.ci === 'failure' || r.changesRequested ? 2 : r.approved && r.ci !== 'pending' ? 0 : 1);
  const order = [...rows].sort((a, b) => ready(a) - ready(b) || a.risk - b.risk || a.additions + a.deletions - (b.additions + b.deletions)).map((r) => r.number);
  return { repo: `${ref.owner}/${ref.repo}`, rows, order, collisions, total: pulls.length, fetchedAt: Date.now(), rateLeft };
}
