/**
 * extras/studio/suiteSelfTest.ts
 *
 * Checks of Blueprint's suite runner with a mocked stream (no model): order (the first document alone, then the
 * rest), the first document passed to later ones as context, two at a time in parallel mode, Stop, failures,
 * snapshots for resume, resume keeping finished documents, refine keeping the previous text. Also the workshop's
 * pure helpers (sections, outline block, endpoints → OpenAPI, Mermaid / SQL blocks, repo facts, estimate) and the
 * DocForge helpers (re-exports, multi-line export lists, Vue blocks, endpoint drift, API reference, reflog).
 */
import { Suite, type SuiteAsk } from './suite';
import * as W from './workshop';
import * as D from './docTools';
import { docHealth } from './docHealth';
import { guessLang, explanationMarkdown } from './whisper3';
import type { StudioConfig } from './types';

export async function suiteSelfTest(): Promise<{ passed: number; failed: number; results: { name: string; ok: boolean; detail: string }[] }> {
  const results: { name: string; ok: boolean; detail: string }[] = [];
  const check = (name: string, ok: boolean, detail = '') => results.push({ name, ok: !!ok, detail: ok ? '' : detail });
  const cfg = { system: (o: Record<string, string>) => 'SYS ' + o.doc, prompt: (t: string) => 'REQ ' + t, maxTokens: 100 } as unknown as StudioConfig;
  const steps = ['prd', 'tech', 'api', 'tests'].map((id) => ({ id, label: id.toUpperCase() }));
  // MessageChannel turns, not timers: hidden tabs and frames throttle timers to one a minute.
  const tick = () => new Promise((r) => { const ch = new MessageChannel(); ch.port1.onmessage = () => r(undefined); ch.port2.postMessage(0); });
  // order, context, parallelism
  const calls: { doc: string; ctx: boolean; t: number }[] = [];
  let inFlight = 0, maxInFlight = 0;
  const ask: SuiteAsk = async (o) => { const doc = o.system.replace('SYS ', ''); calls.push({ doc, ctx: o.prompt.includes('<first_document'), t: calls.length }); inFlight++; maxInFlight = Math.max(maxInFlight, inFlight); o.onDelta('partial ' + doc); await tick(); await tick(); inFlight--; return { text: '# ' + doc + '\nbody of ' + doc }; };
  const snaps: number[] = [];
  const s = new Suite(() => undefined);
  await s.run(cfg, 'idea', [], { doc: 'prd' }, 'doc', steps, { ask, parallel: true, onSave: (docs) => snaps.push(docs.filter((d) => d.status === 'done').length) });
  check('suite: the first document is written first and alone', calls[0].doc === 'prd' && !calls[0].ctx, JSON.stringify(calls));
  check('suite: later documents get the first one as context', calls.slice(1).every((c) => c.ctx), JSON.stringify(calls));
  check('suite: parallel mode writes two at a time (never more)', maxInFlight === 2, 'max in flight ' + maxInFlight);
  check('suite: every document done, combined has all', s.docs.every((d) => d.status === 'done') && s.combined().split('\n---\n').length === 4, s.docs.map((d) => d.status).join(','));
  check('suite: a snapshot after every document', snaps.length === 4 && snaps[snaps.length - 1] === 4, JSON.stringify(snaps));
  // serial mode + failure
  inFlight = 0; maxInFlight = 0; calls.length = 0;
  const s2 = new Suite(() => undefined);
  await s2.run(cfg, 'idea', [], { doc: 'prd' }, 'doc', steps, { ask: async (o) => { inFlight++; maxInFlight = Math.max(maxInFlight, inFlight); await tick(); inFlight--; if (o.system.endsWith('api')) throw new Error('boom'); return { text: 'ok ' + o.system }; } });
  check('suite: one at a time by default', maxInFlight === 1, 'max ' + maxInFlight);
  check('suite: a failed document does not stop the others', s2.docs.find((d) => d.id === 'api')!.status === 'failed' && s2.docs.find((d) => d.id === 'tests')!.status === 'done', s2.docs.map((d) => d.status).join(','));
  // stop
  const s3 = new Suite(() => undefined);
  const p3 = s3.run(cfg, 'idea', [], { doc: 'prd' }, 'doc', steps, { ask: (o) => new Promise((res, rej) => { o.signal.addEventListener('abort', () => rej(new Error('aborted'))); (async () => { for (let i = 0; i < 20; i++) await tick(); res({ text: 'late' }); })(); }) });
  await tick(); s3.stop(); await p3;
  check('suite: Stop marks the rest stopped', s3.docs.every((d) => d.status === 'stopped'), s3.docs.map((d) => d.status).join(','));
  // resume
  const s4 = new Suite(() => undefined);
  s4.restoreSnapshot([{ id: 'prd', label: 'PRD', status: 'done', text: 'PRD text' }, { id: 'tech', label: 'TECH', status: 'stopped', text: '' }, { id: 'api', label: 'API', status: 'queued', text: '' }, { id: 'tests', label: 'TESTS', status: 'done', text: 'T' }]);
  const asked: string[] = [];
  await s4.run(cfg, 'idea', [], { doc: 'prd' }, 'doc', steps, { resume: true, ask: async (o) => { asked.push(o.system); return { text: 'new' }; } });
  check('suite: resume writes only what is missing', asked.length === 2 && s4.docs[0].text === 'PRD text' && s4.docs.every((d) => d.status === 'done'), JSON.stringify(asked));
  await s4.refineDoc('tech', 'shorter', cfg, { doc: 'prd' }, 'doc');
  check('suite: refine keeps the previous text for Compare', s4.docs[1].prev === 'new' && s4.docs[1].text === 'new', String(s4.docs[1].prev));
  // workshop helpers
  const md = '# Doc\n\nIntro\n\n## Goals\nA\n\n```mermaid\nflowchart TD\nA-->B\n```\n\n## API\n| GET | /users/:id | read one |\n- POST `/users` creates\n\n```sql\nCREATE TABLE users (id int primary key);\n```\n';
  const secs = W.sectionsOf(md);
  check('sections: split by ## headings', secs.length === 2 && secs[0].title === 'Goals' && md.slice(secs[1].start).startsWith('## API'), JSON.stringify(secs.map((x) => x.title)));
  check('blocks: Mermaid and SQL found', W.mermaidBlocks(md).length === 1 && W.sqlBlocks(md).length === 1, 'blocks');
  const eps = W.endpointsOf(md);
  const y = W.openApiYaml('Demo', eps);
  check('OpenAPI 3.1 from endpoints', eps.length === 2 && /openapi: 3\.1\.0/.test(y) && y.includes('"/users/{id}":') && y.includes('in: path') && y.includes('requestBody'), y.slice(0, 200));
  check('outline block and answers block', W.outlineBlock('## A').includes('Follow this outline') && W.answersBlock([{ q: 'Who?', a: 'Devs' }, { q: 'x', a: '' }]).includes('Devs'), 'blocks');
  check('profile block only when on', W.profileBlock({ ...W.emptyProfile(), company: 'Acme' }) === '' && W.profileBlock({ ...W.emptyProfile(), on: true, company: 'Acme' }).includes('Acme'), 'profile');
  const facts = W.repoFacts([{ path: 'package.json', text: '{"name":"shop","dependencies":{"express":"4"},"scripts":{"dev":"x"}}' }, { path: 'src/a.js', text: "app.get('/health', h); const k = process.env.API_KEY;" }]);
  check('repo facts: deps, scripts, routes, env', facts.includes('express') && facts.includes('GET /health') && facts.includes('API_KEY') && facts.includes('dev'), facts);
  const e1 = W.estimateSuite(8, 2000, false), e2 = W.estimateSuite(8, 2000, true);
  check('estimate: parallel is faster, tokens grow with documents', e2.seconds < e1.seconds && W.estimateSuite(4, 2000, false).tokensOut * 2 === e1.tokensOut, JSON.stringify([e1, e2]));
  // DocForge helpers
  const h = docHealth([
    { path: 'src/index.ts', text: "export { a, b as bee } from './x';\nexport * from './y';\n/** Doc */\nfunction local() {}\nexport {\n  local,\n  other,\n};\nconst other = 1;" },
    { path: 'src/Card.vue', text: '<template><div/></template>\n<script>\n/** Card helpers */\nexport function size() {}\nexport const tone = 1;\n</script>' },
  ]);
  const idx = h.files.find((f) => f.path === 'src/index.ts');
  const vue = h.files.find((f) => f.path === 'src/Card.vue');
  check('doc health: multi-line export lists count their declarations', !!idx && idx.total === 2 && idx.documented === 1, JSON.stringify(idx));
  check('doc health: re-exports counted apart', !!idx && idx.reexports === 3, String(idx && idx.reexports));
  check('doc health: Vue script blocks scanned', !!vue && vue.total === 2 && vue.documented === 1, JSON.stringify(vue));
  const files = [{ path: 'server.js', text: "app.get('/users/:id', h);\napp.post('/users', h);" }, { path: 'README.md', text: 'Use `GET /users/{id}` and `DELETE /users/{id}`.' }];
  const drift = D.endpointDrift(files);
  check('endpoint drift: stale and undocumented', drift.stale.length === 1 && drift.stale[0].method === 'DELETE' && drift.undocumented.length === 1 && drift.undocumented[0].method === 'POST', JSON.stringify(drift));
  const ref = D.apiReference(files);
  check('API reference from routes', ref.includes('| GET | `/users/:id` | `id` | server.js:1 |') && ref.includes('POST'), ref);
  const log = D.parseReflog('0000000000000000000000000000000000000000 1111111111111111111111111111111111111111 Ada <a@x> 1765700000 +0100\tcommit (initial): feat: first\n1111111111111111111111111111111111111111 2222222222222222222222222222222222222222 Ada <a@x> 1765800000 +0100\tcommit: fix(api): null id\n2222222222222222222222222222222222222222 2222222222222222222222222222222222222222 Ada <a@x> 1765800100 +0100\tcheckout: moving from a to b');
  const cl = D.changelogFrom(log);
  check('changelog from the reflog: commits only, grouped by type', log.length === 2 && cl.includes('### Added') && cl.includes('- first') && cl.includes('### Fixed') && cl.includes('- null id'), cl);
  const ex = await D.brokenExamples([{ path: 'README.md', text: '```js\nconst a = ;\n```\n```js\nconst ok = 1;\n```' }], null);
  check('examples: JavaScript that does not parse is reported', ex.checked === 2 && ex.issues.length === 1, JSON.stringify(ex));
  const patches = D.patchesFrom('### src/a.ts\n```ts\n/** Adds. */\nexport const add = 1;\n```', [{ path: 'src/a.ts', text: 'export const add = 1;\n' }]);
  check('apply doc comments: answer blocks matched to files', patches.length === 1 && patches[0].added === 1 && patches[0].after.includes('/** Adds. */'), JSON.stringify(patches));
  // CodeWhisper helpers
  check('whisper: language guess for highlighting', guessLang('def f(x):\n  return x') === 'py' && guessLang('func main() {}') === 'go' && guessLang('fn main() { let mut a = 1; }') === 'rs' && guessLang('const a = 1;') === 'ts', [guessLang('def f(x):'), guessLang('func main() {}')].join(','));
  const emd = explanationMarkdown('const a = 1;', '## What it does\nSets a.', 'Explain', 'ts');
  check('whisper: explanation as Markdown keeps code and answer', emd.startsWith('# Explain') && emd.includes('```ts\nconst a = 1;\n```') && emd.includes('## What it does'), emd);
  const passed = results.filter((r) => r.ok).length;
  return { passed, failed: results.length - passed, results };
}
