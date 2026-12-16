/**
 * extras/library/millionSelfTest.ts
 *
 * `OpenDevv.extras.millionSelfTest()` (also run by selfTest()): the catalog is pure and keeps every round-15 number,
 * blocks cover the extended product exactly, narrowing and paging agree with brute force, synonyms and typos, the
 * variants / languages / frameworks, exports, the store (favourites, collections, remix history) and speed.
 * The page's own storage key is put back as it was.
 */
import { ALL_OUTPUTS, ALL_ROLES, ALL_STACKS, ALL_TASKS, BLOCKS, OUTPUTS, ROLES, STACKS, TASKS, TOTAL, TOTAL_V1, asCursorRule, asSlashCommand, indexOf, narrow, page, promptAt, promptText, queryWords, related, roleCounts, splitSystemUser } from './million';
import { fillPlaceholders, placeholders } from './prompts';
import * as S from './millionStore';
import { MillionController } from './millionController';

export interface CheckResult {
  name: string;
  ok: boolean;
  detail: string;
}

const EMPTY = { text: '', role: null, category: null, stack: null, output: null, pack: null };

export async function millionSelfTest(): Promise<{ passed: number; failed: number; results: CheckResult[] }> {
  const results: CheckResult[] = [];
  const check = (name: string, ok: boolean, detail = '') => results.push({ name: '1 Million Prompts: ' + name, ok: !!ok, detail: ok ? '' : detail });
  const safe = async (name: string, fn: () => void | Promise<void>) => {
    try {
      await fn();
    } catch (e) {
      check(name, false, 'threw: ' + String((e && (e as Error).message) || e));
    }
  };
  const saved = localStorage.getItem(S.STORE_KEY);
  try {
    await safe('catalog', () => {
      check('total is the full extended product', TOTAL === ALL_ROLES.length * ALL_TASKS.length * ALL_STACKS.length * ALL_OUTPUTS.length && TOTAL === 4_725_000, String(TOTAL));
      check('blocks add up', BLOCKS.reduce((n, b) => n + b.size, 0) === TOTAL && BLOCKS[0].size === TOTAL_V1, '');
      const a = promptAt(0);
      const z = promptAt(TOTAL_V1 - 1);
      check('round-15 numbers keep their prompt', a.role === ROLES[0] && a.task === TASKS[0] && a.stack === STACKS[0] && a.output === OUTPUTS[0] && z.role === ROLES[ROLES.length - 1] && z.task === TASKS[TASKS.length - 1] && z.stack === STACKS[STACKS.length - 1] && z.output === OUTPUTS[OUTPUTS.length - 1], `${a.role}/${z.role}`);
      check('generation is pure', promptText(promptAt(123456)) === promptText(promptAt(123456)) && JSON.stringify(promptAt(3_000_000)) === JSON.stringify(promptAt(3_000_000)), '');
      let bad = '';
      for (const n of [0, 1, 999_999, TOTAL_V1, TOTAL_V1 + 1, 2_000_000, 3_000_000, 4_000_000, TOTAL - 1]) {
        const p = promptAt(n);
        const back = indexOf(ALL_ROLES.indexOf(p.role), ALL_TASKS.indexOf(p.task), ALL_STACKS.indexOf(p.stack), ALL_OUTPUTS.indexOf(p.output));
        if (back !== n) bad += `${n}→${back} `;
      }
      check('number ↔ combination round trip in every block', !bad, bad);
      const seen = new Set<string>();
      for (let i = 0; i < 3000; i++) { const p = promptAt(Math.floor(Math.random() * TOTAL)); seen.add(`${p.role}|${p.task.title}|${p.stack}|${p.output}`); }
      check('random numbers give distinct prompts', seen.size > 2990, String(seen.size));
    });

    await safe('narrowing and paging', () => {
      const q1 = { ...EMPTY, role: 'Penetration tester', stack: 'Go' };
      check('narrowing math (new role, one stack)', narrow(q1).count === ALL_TASKS.length * ALL_OUTPUTS.length, String(narrow(q1).count));
      const q2 = { ...EMPTY, stack: 'Go', output: 'a unified diff' };
      check('stack + output filters', narrow(q2).count === ALL_ROLES.length * ALL_TASKS.length && page(q2, 0, 200).every((p) => p.stack === 'Go' && p.output === 'a unified diff'), '');
      const keys = new Set<number>();
      let dup = 0;
      for (let i = 0; i < 6; i++) page(q2, i * 48, 48).forEach((p) => { if (keys.has(p.index)) dup++; keys.add(p.index); });
      check('pages never repeat a prompt', dup === 0 && keys.size === 288, `${dup} dups, ${keys.size}`);
      check('paged prompts are what their number says', page(q2, 100, 20).every((p) => JSON.stringify(promptAt(p.index)) === JSON.stringify(p)), '');
      const rc = roleCounts({ ...EMPTY, stack: 'Go' });
      check('role band counts add up', [...rc.values()].reduce((a, b) => a + b, 0) === narrow({ ...EMPTY, stack: 'Go' }).count, '');
      const sec = { ...EMPTY, text: 'security review fastapi' };
      const r = page(sec, 0, 30);
      check('search “security review fastapi”', narrow(sec).count > 0 && r.every((p) => p.stack === 'Python + FastAPI') && r.some((p) => /review/i.test(p.task.title)), `${narrow(sec).count}`);
      check('synonym k8s → Kubernetes', page({ ...EMPTY, text: 'k8s' }, 0, 10).every((p) => p.stack === 'Kubernetes'), '');
      const qw = queryWords('secuirty reviw');
      check('typos are corrected', qw.words.includes('security') && qw.corrected.length === 2, JSON.stringify(qw));
      check('domain pack filter', page({ ...EMPTY, pack: 'ml' }, 0, 50).every((p) => p.task.pack === 'ml'), '');
      check('a word that matches nothing gives no results', narrow({ ...EMPTY, text: 'zzqxv' }).count === 0, '');
      check('prompts like this', related(promptAt(10)).length === 6, '');
    });

    await safe('text', () => {
      const p = promptAt(42);
      const full = promptText(p);
      check('context-engineering sections', ['## Goal', '## Context', '## Constraints', '## Steps', '## Output', '## Done when'].every((h) => full.includes(h)), full.slice(0, 120));
      check('placeholder parser', placeholders(full).join('|') === 'project name|paste code, files or details|current behaviour', placeholders(full).join('|'));
      check('placeholders fill', !fillPlaceholders(full, { 'project name': 'Acme' }).includes('[project name]') && fillPlaceholders(full, { 'project name': 'Acme' }).includes('Acme'), '');
      const short = promptText(p, { variant: 'short' });
      check('variants differ', short.length < full.length / 2 && promptText(p, { variant: 'strict' }).includes('Cite file:line') && promptText(p, { variant: 'agent' }).includes('autonomous coding agent'), '');
      check('language headings', promptText(p, { language: 'Spanish' }).includes('## Objetivo') && promptText(p, { language: 'Japanese' }).includes('Write your answer in Japanese.'), '');
      check('framework layout', promptText(p, { framework: 'risen' }).includes('## Steps') && promptText(p, { framework: 'risen' }).includes('## Narrowing'), promptText(p, { framework: 'risen' }).slice(0, 120));
      const sc = asSlashCommand(p, full);
      check('Claude Code command file', sc.name.endsWith('.md') && sc.text.startsWith('---\ndescription:') && sc.text.includes('$ARGUMENTS'), '');
      check('Cursor rule file', asCursorRule(p, full).name.endsWith('.mdc') && asCursorRule(p, full).text.includes('alwaysApply: false'), '');
      const sp = splitSystemUser(p);
      check('system / user split', sp.system.startsWith('You are') && sp.user.includes('Steps:'), '');
    });

    await safe('store', () => {
      let st = S.loadState();
      st = S.toggleFavourite(st, 7);
      check('favourite toggles', st.favourites.includes(7) && !S.toggleFavourite(st, 7).favourites.includes(7), '');
      st = S.addCollection(st, 'Sprint');
      const id = st.collections[st.collections.length - 1].id;
      st = S.toggleInCollection(S.toggleInCollection(st, id, 12), id, 345678);
      const c = st.collections.find((x) => x.id === id)!;
      const md = S.collectionMarkdown(c, c.items.map((n) => ({ n, title: 't', meta: 'm', text: 'x' })));
      const back = S.parseCollection(md, TOTAL);
      check('collection Markdown round trip', back.name === 'Sprint' && back.items.join() === '12,345678', JSON.stringify(back));
      check('collection JSON import', S.parseCollection('{"name":"A","items":[1,2,99999999]}', TOTAL).items.join() === '1,2', '');
      for (let i = 0; i < 14; i++) st = S.pushRemix(st, 5, 'sharper', 'v' + i);
      check('remix history keeps the last 10', st.remixes[5].length === 10 && st.remixes[5][0].text === 'v13', '');
      st = S.countUse(S.countUse(st, 5, 'copies', 'Tech lead'), 6, 'sends', 'Tech lead');
      check('usage stats by role', S.usageStats(st).roles[0].role === 'Tech lead' && S.usageStats(st).total === 2, '');
    });

    await safe('controller', () => {
      const c = new MillionController(() => undefined);
      c.set({ text: 'flaky test', stack: 'Go' });
      const v = c.view() as any;
      check('view builds, results match', !v.failed && v.results.length > 0 && v.results.every((r: any) => r.stack === 'Go'), String(v.results && v.results.length));
      c.openNumber(1234);
      c.values = { 'project name': 'Billing' };
      check('placeholders fill the open prompt', c.text().includes('Billing'), '');
      c.reset(false);
      check('reset keeps the search words', c.q.text === 'flaky test' && !c.q.stack, JSON.stringify(c.q));
      c.reset(true);
      check('clear all clears the words', c.q.text === '', '');
    });

    await safe('speed', () => {
      const q = { ...EMPTY, text: 'review', stack: 'Go' };
      const t0 = performance.now();
      const nq = narrow(q);
      page(q, 0, 48, nq);
      const first = performance.now() - t0;
      const mem0 = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize || 0;
      const t1 = performance.now();
      for (let i = 0; i < 100; i++) page(q, i * 48, 48, nq);
      const hundred = performance.now() - t1;
      const mem1 = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize || 0;
      check('first results under 30 ms', first < 30, `${first.toFixed(1)} ms`);
      check('100 pages under 300 ms', hundred < 300, `${hundred.toFixed(0)} ms`);
      check('memory stays flat over 100 pages', !mem0 || mem1 - mem0 < 30 * 1048576, `${((mem1 - mem0) / 1048576).toFixed(1)} MB`);
    });
  } finally {
    if (saved == null) localStorage.removeItem(S.STORE_KEY);
    else localStorage.setItem(S.STORE_KEY, saved);
  }
  const failed = results.filter((r) => !r.ok).length;
  return { passed: results.length - failed, failed, results };
}
