/**
 * tools/codehawk-core.mjs
 *
 * Shared CodeHawk review logic for local and CI runs.
 *
 *   reviewPullRequest  indexes the local checkout and reviews base...head. Check out the head before running.
 *                      Sending review text to a model requires includeOverview and ANTHROPIC_API_KEY.
 *   postReview         posts it the way people expect from a review bot:
 *                        - one summary comment, updated in place on every push (found by a hidden marker);
 *                        - line comments only for findings not commented before (each carries a hidden key), only on
 *                          lines GitHub accepts (inside a diff hunk); when GitHub still refuses the batch, comments go
 *                          one by one and the refused ones are listed in the summary;
 *                        - the `OpenDevv / CodeHawk` commit status: failure on critical findings.
 *                      A read-only token may raise ReadOnlyError. Local review artifacts remain available.
 */
import fs from 'node:fs';
import path from 'node:path';
import { commentableLines, rangeChanges } from './opendevv-git.mjs';
import { indexFolder, log, openAppend, readRegistry, useDiskCache, writeAtomic } from './opendevv-runtime.mjs';

const API = process.env.GITHUB_API_URL || 'https://api.github.com';
export const CONTEXT = 'OpenDevv / CodeHawk';
const SUMMARY_MARK = '<!-- opendevv-codehawk:summary -->';
const KEY_RE = /<!-- opendevv:finding:([a-z0-9]+):/g;

export class ReadOnlyError extends Error {}

/** GitHub REST call. Throws with the status; 403 "not accessible" becomes ReadOnlyError. */
export async function gh(token, method, url, body) {
  if (!url.startsWith('/repos/')) throw new Error('Expected a GitHub repository path.');
  const endpoint = new URL(API);
  if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
    throw new Error('GITHUB_API_URL must be an HTTPS API base URL.');
  }
  const r = await fetch(API + url, {
    method, redirect: 'error', signal: AbortSignal.timeout(30000),
    headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'content-type': 'application/json', 'user-agent': 'opendevv-codehawk' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  if (!r.ok) {
    const msg = `GitHub ${method} ${url.replace(API, '')}: ${r.status} ${text.slice(0, 300)}`;
    if (r.status === 403 && /not accessible by integration|Resource not accessible|must have (push|write) access/i.test(text)) throw new ReadOnlyError(msg);
    throw Object.assign(new Error(msg), { status: r.status });
  }
  return text ? JSON.parse(text) : null;
}

/** Every page of a list endpoint (at most `max` pages of 100). */
async function all(token, url, max = 10) {
  const out = [];
  for (let page = 1; page <= max; page++) {
    const rows = await gh(token, 'GET', `${url}${url.includes('?') ? '&' : '?'}per_page=100&page=${page}`);
    out.push(...rows);
    if (rows.length < 100) break;
  }
  return out;
}

/** Optional summary of the pull request title and up to 12,000 characters of graph review. */
async function aiOverview(markdown, title) {
  const key = process.env.ANTHROPIC_API_KEY?.trim();
  if (!key) return '';
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30000),
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: process.env.CODEHAWK_MODEL || 'claude-haiku-4-5',
        max_tokens: 700,
        messages: [{ role: 'user', content: `You review pull requests. In 3 to 5 plain sentences, say what this change touches, its most important risk and what to check before merging, using only the graph review below (do not repeat its table).\n\nPull request: ${title}\n\n${markdown.slice(0, 12000)}` }],
      }),
    });
    if (!r.ok) throw new Error('Overview service returned HTTP ' + r.status);
    const j = await r.json();
    return (j.content || []).map((c) => c.text || '').join('').trim();
  } catch (e) {
    log('AI overview skipped:', e.message || e);
    return '';
  }
}

/**
 * Reviews base...head of the checkout at `root`. Returns { review, body, lines } where `lines` maps each changed path
 * to the lines GitHub accepts comments on. `feedback`: optional learned category weights.
 * An isolated worker passes a fresh runtime. Keep its cache in memory, ignore
 * host and checkout registries and never send review content to a provider.
 */
export async function reviewPullRequest({ G, root, base, head, title = '', feedback, includeOverview = false, isolated = false }) {
  if (isolated) {
    const cache = new Map();
    G.setKvBackend({
      get: async key => cache.get(key),
      set: async (key, value) => { cache.set(key, value); },
      del: async key => { cache.delete(key); },
    });
  } else useDiskCache(G, root);
  const { g, k } = await indexFolder(G, root);
  const changes = rangeChanges(root, base, head);
  log(`${changes.length} changed files between ${base.slice(0, 8)} and ${head.slice(0, 8)}`);
  const review = G.reviewChange(g, k, { changes, registry: isolated ? undefined : readRegistry([root]), title, feedback });
  const overview = !isolated && includeOverview === true ? await aiOverview(review.markdown, title) : '';
  const body = overview ? review.markdown.replace(SUMMARY_MARK + '\n', () => `${SUMMARY_MARK}\n${overview}\n\n`) : review.markdown;
  const lines = Object.create(null);
  for (const [p, set] of commentableLines(root, base, head)) lines[p] = [...set];
  return { review: JSON.parse(JSON.stringify(review)), body, lines };
}

/** The artifact the review job leaves for the posting workflow (forks) and for the record. */
export function artifactOf({ owner, repo, number, base, head, title, review, body, lines, posted = false }) {
  return { version: 1, owner, repo, number, base, head, title, state: review.state, summary: review.summary, body, comments: review.comments, lines, posted };
}

/** Posts a review: summary upsert, new line comments only, commit status. */
export async function postReview({ token, owner, repo, number, head, state, summary, body, comments, lines }) {
  const R = `/repos/${owner}/${repo}`;
  await gh(token, 'POST', `${R}/statuses/${head}`, { state: 'pending', context: CONTEXT, description: 'Graph review running' });
  // findings already commented on this pull request (any earlier push)
  const old = await all(token, `${R}/pulls/${number}/comments`);
  const seen = new Set();
  for (const c of old) for (const m of String(c.body || '').matchAll(KEY_RE)) seen.add(m[1]);
  const ok = (c) => Array.isArray(lines[c.path]) && lines[c.path].includes(c.line);
  const fresh = comments.filter((c) => !seen.has(c.key) && ok(c)).slice(0, 30);
  const elsewhere = comments.filter((c) => !seen.has(c.key) && !ok(c));
  let posted = 0;
  const refused = [];
  if (fresh.length) {
    try {
      await gh(token, 'POST', `${R}/pulls/${number}/reviews`, { commit_id: head, event: 'COMMENT', body: `OpenDevv / CodeHawk: ${fresh.length} new finding${fresh.length === 1 ? '' : 's'} on this push. The summary comment has the whole review.`, comments: fresh.map((c) => ({ path: c.path, line: c.line, side: 'RIGHT', body: c.body })) });
      posted = fresh.length;
    } catch (e) {
      if (e instanceof ReadOnlyError) throw e;
      log('the batch was refused, posting comments one by one:', e.message);
      for (const c of fresh) {
        try {
          await gh(token, 'POST', `${R}/pulls/${number}/comments`, { body: c.body, commit_id: head, path: c.path, line: c.line, side: 'RIGHT' });
          posted++;
        } catch (e2) {
          if (e2 instanceof ReadOnlyError) throw e2;
          refused.push(c);
        }
      }
    }
  }
  const extra = [...elsewhere, ...refused];
  const full =
    body +
    (extra.length ? `\n\n<details><summary>${extra.length} finding${extra.length === 1 ? '' : 's'} outside the lines GitHub accepts comments on</summary>\n\n${extra.map((c) => `- \`${c.path}:${c.line}\` ${c.body.split('\n')[0]}`).join('\n')}\n</details>` : '') +
    `\n\n<sub>Updated for ${head.slice(0, 7)} · ${posted} new line comment${posted === 1 ? '' : 's'} · ${seen.size} earlier finding${seen.size === 1 ? '' : 's'} not repeated</sub>`;
  // the summary: one comment, edited on every push
  const issueComments = await all(token, `${R}/issues/${number}/comments`);
  const mine = issueComments.find((c) => String(c.body || '').includes(SUMMARY_MARK));
  if (mine) await gh(token, 'PATCH', `${R}/issues/comments/${mine.id}`, { body: full.slice(0, 65000) });
  else await gh(token, 'POST', `${R}/issues/${number}/comments`, { body: full.slice(0, 65000) });
  await gh(token, 'POST', `${R}/statuses/${head}`, { state, context: CONTEXT, description: summary.slice(0, 139) });
  log(`posted on ${owner}/${repo}#${number}: ${posted} new line comments, summary ${mine ? 'updated' : 'created'}, status ${state}`);
  return { posted, refused: refused.length, summary: mine ? 'updated' : 'created' };
}

/** Writes the review where a person can read it without GitHub access (the Actions job summary, a file). */
export function writeLocal(body, out = 'codehawk-review.md') {
  writeAtomic(out, body);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const fd = openAppend(process.env.GITHUB_STEP_SUMMARY);
    try {
      fs.writeFileSync(fd, body + '\n');
    } finally {
      fs.closeSync(fd);
    }
  }
  return path.resolve(out);
}
