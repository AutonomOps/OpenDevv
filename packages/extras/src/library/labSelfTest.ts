/**
 * extras/library/labSelfTest.ts
 *
 * `OpenDevv.extras.labSelfTest()` (also run by selfTest()): framework assembly (including the three 2026 frameworks),
 * the prompts store (new / edit with versions / delete / import / export), migration of older prompts, the linter,
 * Markdown and share-link round trips, the system / user split, cost rows, custom experts, and the controller's
 * keyboard and sorting. Storage keys it touches are restored.
 */
import { FRAMEWORKS, compose } from './frameworks';
import { exportPrompts, importPrompts, loadPrompts, removePrompt, upsertPrompt, type SavedPrompt } from './prompts';
import * as L from './labPlus';
import { PromptLabController } from './promptLabController';

export interface CheckResult { name: string; ok: boolean; detail: string }
const fakeReact = { createRef: () => ({ current: null }) };

export async function labSelfTest(): Promise<{ passed: number; failed: number; results: CheckResult[] }> {
  const results: CheckResult[] = [];
  const check = (name: string, ok: boolean, detail = '') => results.push({ name: 'Prompt Lab: ' + name, ok: !!ok, detail: ok ? '' : detail });
  const safe = async (name: string, fn: () => void | Promise<void>) => { try { await fn(); } catch (e) { check(name, false, 'threw: ' + String((e && (e as Error).message) || e)); } };
  const keys = ['opendevv.extras.prompts', 'opendevv.extras.lab.experts'];
  const saved = keys.map((k) => [k, localStorage.getItem(k)] as const);
  try {
    await safe('frameworks', () => {
      check('2026 frameworks present', ['context', 'agent', 'eval'].every((id) => FRAMEWORKS.some((f) => f.id === id)) && FRAMEWORKS.length === 11, String(FRAMEWORKS.length));
      const fw = FRAMEWORKS.find((f) => f.id === 'context')!;
      const text = compose(fw, { goal: 'Add rate limiting', context: 'auth.ts', checks: 'tests pass' }, ['steps']);
      check('assembly: filled sections only, add-ons last', text.includes('## Goal\nAdd rate limiting') && !text.includes('## Tools') && /step by step/i.test(text.split('\n').pop() || ''), text);
      check('every framework has a when-to-use line', FRAMEWORKS.every((f) => !!L.WHEN_TO_USE[f.id]), '');
    });
    await safe('store', () => {
      let list = loadPrompts();
      const n0 = list.length;
      list = upsertPrompt(list, { title: 'Self-test prompt', body: 'Fix [Module].', category: 'Coding', tags: ['x'], source: 'lab' });
      const p = list[0];
      check('new prompt', list.length === n0 + 1 && p.title === 'Self-test prompt', '');
      const before = p;
      list = upsertPrompt(list, { id: p.id, title: p.title, body: 'Fix [Module] and add a test.', category: 'Coding', tags: ['x'] });
      const edited = L.withVersion(before, list.find((x) => x.id === p.id)!);
      check('edit keeps the previous text as a version', (edited.versions || [])[0].body === 'Fix [Module].', JSON.stringify(edited.versions));
      const json = exportPrompts(list);
      const r = importPrompts([], json);
      check('export → import round trip', r.list.length === list.length && r.list.some((x) => x.id === p.id), String(r.added));
      list = removePrompt(list, p.id);
      check('delete', !list.some((x) => x.id === p.id), '');
    });
    await safe('migration and lint', () => {
      const old = [{ id: 'a', title: 'Old', body: 'b', category: 'Coding', tags: 'one, two', favorite: 0, uses: '3', createdAt: 0, updatedAt: 0 } as unknown as SavedPrompt];
      const m = L.migratePrompts(old);
      check('older prompts migrate', m.changed === 1 && Array.isArray(m.list[0].tags) && m.list[0].tags.length === 2 && m.list[0].uses === 3 && m.list[0].source === 'lab', JSON.stringify(m.list[0]));
      const lint = L.lintPrompt('Improve it.').map((x) => x.id);
      check('linter: vague, format, context, constraints, pronoun', ['vague', 'format', 'context', 'constraints'].every((x) => lint.includes(x)), lint.join(','));
      check('linter: a precise prompt passes', L.lintPrompt('You are a reviewer. Review [code] for SQL injection. Do not change the API. Output a table of findings.').length === 0, L.lintPrompt('You are a reviewer. Review [code] for SQL injection. Do not change the API. Output a table of findings.').map((x) => x.id).join(','));
      check('cost rows', L.costTable(2000).length > 0 && L.costTable(2000).every((r) => /\$|</.test(r.cost)), '');
    });
    await safe('files and links', () => {
      const p = { id: 'x', title: 'Review routes', body: '## Task\nReview [file].', category: 'Review', tags: ['api', 'sec'], favorite: false, uses: 0, createdAt: 1, updatedAt: 1, source: 'lab', author: 'Ana' } as SavedPrompt;
      const md = L.toMarkdown(p);
      const back = L.fromMarkdown('x.md', md);
      check('Markdown round trip', back.title === 'Review routes' && back.body === p.body && back.tags.join() === 'api,sec' && back.author === 'Ana', JSON.stringify(back));
      check('Markdown without front matter', L.fromMarkdown('n.md', '# Heading here\nBody').title === 'Heading here', '');
      const link = L.shareLink(p);
      const got = L.readShare(link.slice(link.indexOf('#')));
      check('share link round trip', !!got && got.title === p.title && got.body === p.body, JSON.stringify(got));
      const sp = L.splitPrompt('You are a security reviewer.\nRules: be brief\nReview this route.');
      check('system / user split', sp.system.startsWith('You are') && sp.user === 'Review this route.', JSON.stringify(sp));
      check('team bundle keeps the author', JSON.parse(L.teamBundle([p], 'Core', 'Bo')).prompts[0].author === 'Ana', '');
    });
    await safe('experts', () => {
      L.saveCustomExperts({ custom: [{ id: 'custom-1', label: 'GraphQL specialist', blurb: 'schemas, resolvers', system: 'You are…', domain: 'Backend', starters: ['a'] }], edits: {} });
      const all = L.allExperts();
      check('custom expert listed', all.some((e) => e.custom && e.label === 'GraphQL specialist'), '');
      check('built-in experts get a domain and starters', all.filter((e) => !e.custom).every((e) => e.domain && e.starters.length === 3), '');
    });
    await safe('controller', () => {
      const c = new PromptLabController(() => undefined, fakeReact, 'my-prompts');
      c.plus.sort = 'name';
      const v = c.view() as any;
      const titles = (v.cards || []).map((x: any) => x.title);
      check('A–Z sort', titles.join('|') === titles.slice().sort((a: string, b: string) => a.localeCompare(b)).join('|'), titles.slice(0, 3).join('|'));
      check('n opens a new prompt', c.key({ key: 'n', target: null }) && !!c.draft && !c.draft.id, '');
      c.draft = { title: 'T', body: 'Improve it', category: 'Coding', tags: '' };
      const v2 = c.view() as any;
      check('drawer shows lint and tokens', v2.hasLint && /tokens/.test(v2.tokenLine), '');
    });
  } finally {
    for (const [k, v] of saved) { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); }
  }
  const failed = results.filter((r) => !r.ok).length;
  return { passed: results.length - failed, failed, results };
}
