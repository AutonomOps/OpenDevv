#!/usr/bin/env node
/**
 * tools/codehawk-ci.mjs
 *
 * Local or CI graph review. No network request is made by default, including when CI supplies tokens.
 * Check out the head under review first. Run --help for publication options.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { git } from './opendevv-git.mjs';
import { checkFile, loadRuntime, log, writeAtomic } from './opendevv-runtime.mjs';
import { ReadOnlyError, artifactOf, gh, postReview, reviewPullRequest, writeLocal } from './codehawk-core.mjs';

const { values: options } = parseArgs({ options: {
  help: { type: 'boolean', short: 'h' },
  repo: { type: 'string' }, base: { type: 'string' }, head: { type: 'string' }, out: { type: 'string' },
  post: { type: 'string' }, 'post-from': { type: 'string' }, publish: { type: 'boolean' },
  'no-post': { type: 'boolean' }, 'ai-overview': { type: 'boolean' }, 'fail-on-critical': { type: 'boolean' },
} });
if (options.help) {
  console.log(`Usage: node tools/codehawk-ci.mjs [--repo DIR] --base REV --head REV [options]

Offline by default. Run pnpm build and check out the head before reviewing.
Reads a pull_request event from GITHUB_EVENT_PATH if supplied. Writes
codehawk-review.md in the current directory and appends to GITHUB_STEP_SUMMARY
when present. A pull request event also writes codehawk-review.json.

--out FILE                Write a JSON artifact at FILE, including on local runs.
--fail-on-critical        Exit 1 on critical findings.
--ai-overview             Send title and up to 12,000 review characters to Anthropic.
                          Requires ANTHROPIC_API_KEY. CODEHAWK_MODEL overrides the model.
--publish                 Publish a same-repository pull_request review with GITHUB_TOKEN.
--post OWNER/REPO#NUMBER  Publish to a specific pull request with GITHUB_TOKEN.
--post-from FILE          Verify and publish an artifact with GITHUB_REPOSITORY and GITHUB_TOKEN.
--no-post                 Disable all GitHub posting modes, including --post-from.

The overview is independent of publishing. Omit --ai-overview to skip model access.`);
  process.exit(0);
}
const from = options['post-from'] && path.resolve(options['post-from']);
const noPost = options['no-post'];
if (from && noPost) {
  log('Artifact posting skipped (--no-post).');
  process.exit(0);
}
const token = process.env.GITHUB_TOKEN || '';
const event = process.env.GITHUB_EVENT_PATH && fs.existsSync(process.env.GITHUB_EVENT_PATH) ? JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')) : null;

/* ═════════════ post mode: an artifact from the review job (pull requests from forks) ═════════════ */

if (from) {
  if (!token) {
    log('GITHUB_TOKEN is required to post');
    process.exit(2);
  }
  let a;
  try {
    const stat = checkFile(from);
    if (!stat || stat.size > 1024 * 1024) throw new Error('Expected a regular artifact up to 1 MiB.');
    a = JSON.parse(fs.readFileSync(from, 'utf8'));
  } catch (e) {
    log(`cannot read ${from}: ${e.message}`);
    process.exit(2);
  }
  // the artifact was produced by a job that ran the pull request's code: treat every field as untrusted
  const here = (process.env.GITHUB_REPOSITORY || '').split('/');
  const run = event && event.workflow_run;
  const bad = (why) => {
    log(`refusing to post: ${why}`);
    process.exit(1);
  };
  if (!a || a.version !== 1 || a.posted) process.exit(0); // nothing to do (already posted by the review job)
  if (!Number.isSafeInteger(a.number) || a.number < 1 || typeof a.head !== 'string' || !/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/.test(a.head)) bad('malformed artifact');
  if (here.length !== 2 || !here.every(part => /^[\w.-]+$/.test(part) && part !== '.' && part !== '..')) bad('GITHUB_REPOSITORY must identify the trusted repository');
  if (here[0] && (a.owner !== here[0] || a.repo !== here[1])) bad(`artifact names ${a.owner}/${a.repo}, this is ${here.join('/')}`);
  if (run && run.head_sha && run.head_sha !== a.head) bad('the artifact does not belong to the run that triggered this workflow');
  const pr = await gh(token, 'GET', `/repos/${a.owner}/${a.repo}/pulls/${a.number}`);
  if (pr.head.sha !== a.head) bad(`pull request #${a.number} has moved to ${pr.head.sha.slice(0, 7)}; the next run will post`);
  const clean = (s, n) => String(s || '').replace(/<(?!!--|\/?(details|summary|sub|br|code|b|i|em|strong|p|ul|ol|li|table|thead|tbody|tr|th|td)\b)/gi, '&lt;').slice(0, n);
  const lines = typeof a.lines === 'object' && a.lines ? a.lines : {};
  const comments = (Array.isArray(a.comments) ? a.comments : [])
    .filter((c) => c && typeof c.path === 'string' && Number.isInteger(c.line) && typeof c.key === 'string' && /^[a-z0-9]+$/.test(c.key))
    .slice(0, 30)
    .map((c) => ({ path: c.path, line: c.line, key: c.key, body: clean(c.body, 8000) }));
  await postReview({ token, owner: a.owner, repo: a.repo, number: Number(a.number), head: a.head, state: a.state === 'failure' ? 'failure' : 'success', summary: clean(a.summary, 200), body: clean(a.body, 60000), comments, lines });
  process.exit(0);
}

/* ═════════════ review mode ═════════════ */

const root = fs.realpathSync(options.repo || process.cwd());
let base = options.base;
let head = options.head;
let owner = '';
let repo = '';
let number = 0;
let title = '';
let post = false;
let fork = false;
const pr = event && event.pull_request;
if (pr) {
  base = base || pr.base.sha;
  head = head || pr.head.sha;
  number = pr.number;
  title = pr.title || '';
  [owner, repo] = (event.repository && event.repository.full_name ? event.repository.full_name : process.env.GITHUB_REPOSITORY || '/').split('/');
  fork = !pr.head.repo?.full_name || pr.head.repo.full_name !== pr.base.repo?.full_name;
  post = !!options.publish;
}
const target = options.post;
if (target) {
  const m = target.match(/^([\w.-]+)\/([\w.-]+)#(\d+)$/);
  if (!m || [m[1], m[2]].some(part => part === '.' || part === '..') || !Number.isSafeInteger(Number(m[3])) || Number(m[3]) < 1) {
    log('--post takes owner/repo#number');
    process.exit(2);
  }
  [, owner, repo] = m;
  number = Number(m[3]);
  post = true;
}
post = post && !noPost && !fork;
if (post && (!token || !owner || !repo || !number)) {
  log('Posting requires GITHUB_TOKEN and a pull request target.');
  process.exit(2);
}
const includeOverview = options['ai-overview'] === true;
if (includeOverview && !process.env.ANTHROPIC_API_KEY?.trim()) {
  log('--ai-overview requires ANTHROPIC_API_KEY.');
  process.exit(2);
}
if (!base || !head) {
  log('give --base and --head (or run on a pull_request event)');
  process.exit(2);
}
try {
  base = git(['rev-parse', '--verify', '--end-of-options', base + '^{commit}'], root).trim();
  head = git(['rev-parse', '--verify', '--end-of-options', head + '^{commit}'], root).trim();
} catch (e) {
  log(`cannot resolve the commits (fetch the base branch, or use actions/checkout with fetch-depth: 0): ${e.message}`);
  process.exit(2);
}

const out = options.out || (pr ? 'codehawk-review.json' : '');
const outputs = ['codehawk-review.md', out, process.env.GITHUB_STEP_SUMMARY].filter(Boolean).map(file => path.resolve(file));
for (const file of outputs) checkFile(file);
if (new Set(outputs).size < outputs.length) {
  log('Use distinct paths for --out, codehawk-review.md and GITHUB_STEP_SUMMARY.');
  process.exit(2);
}
const { G } = loadRuntime();
const r = await reviewPullRequest({ G, root, base, head, title, includeOverview });
const where = writeLocal(r.body);
let posted = false;
if (post) {
  try {
    await postReview({ token, owner, repo, number, head, state: r.review.state, summary: r.review.summary, body: r.body, comments: r.review.comments, lines: r.lines });
    posted = true;
  } catch (e) {
    if (e instanceof ReadOnlyError) log('The token is read-only. The review remains available locally.');
    else log(`posting failed: ${e.message}`);
  }
} else if (fork) log('Pull request from a fork or an unavailable head repository. Keeping the artifact local.');
if (out) writeAtomic(out, JSON.stringify(artifactOf({ owner, repo, number, base, head, title, review: r.review, body: r.body, lines: r.lines, posted })));
log(`${r.review.summary} (written to ${where})`);
if (!pr) process.stdout.write(r.body + '\n');
process.exitCode = post && !posted ? 2 : options['fail-on-critical'] && r.review.state === 'failure' ? 1 : 0;
