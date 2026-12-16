/**
 * extras/workspace/workflowsSelfTest.ts
 *
 * `OpenDevv.extras.workflowsSelfTest()` (also run by selfTest()): the store (migration from v1, IndexedDB fallback on a
 * full localStorage, a damaged store), globs and file resolution, variables, stack branches, share links, playbooks and
 * Claude Code commands, import validation, merge or replace, stale paths and fuzzy fixes, highlighting, tag
 * suggestions, weekly applies, triggers, chip contrast, the wizard (back / next keeps values, validation, versions),
 * search with filters, bulk actions with Undo, export → import, a run recorded once, the Amplify hand-off selecting
 * files, a graph query, and 500 workflows rendering in budget. The real localStorage list is put back as it was.
 */
import { sampleProject } from '../files';
import { ProjectState } from '../project';
import { BROKEN_KEY, KEY, TEMPLATES, WHERE_KEY, WORKFLOW_CATEGORIES, categoryInk, contrastOnWhiteText, exportWorkflows, fromTemplate, globRe, loadWorkflows, matchFiles, normalizeWorkflow, saveWorkflows, storeInfo, type Workflow } from './workflows';
import { applyImport, decodeShare, dueWorkflows, encodeShare, fillWorkflow, fuzzyFix, graphFiles, highlight, onOpenWorkflows, parseGraphQuery, pickBranch, resolveFiles, stalePaths, suggestFromHistory, tagSuggestions, toClaudeCommand, toPlaybook, validateImport, variablesOf, weeklyApplies } from './workflowTools';
import { WorkflowsController, DRAFT_KEY } from './workflowsController';
import { HANDOFF } from './registry';
import { WorkflowRunner } from '../amplify/wfRun';

export interface CheckResult {
  name: string;
  ok: boolean;
  detail: string;
}

const fakeReact = { createRef: () => ({ current: null }) };

/** An in-memory Storage; `full` makes setItem throw like a full localStorage. */
function memStorage(init: Record<string, string> = {}, full = false): Storage {
  const m = new Map(Object.entries(init));
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    key: (i: number) => [...m.keys()][i] ?? null,
    removeItem: (k: string) => { m.delete(k); },
    setItem: (k: string, v: string) => { if (full && k === KEY) throw new DOMException('quota', 'QuotaExceededError'); m.set(k, String(v)); },
  } as Storage;
}

export async function workflowsSelfTest(): Promise<{ passed: number; failed: number; results: CheckResult[] }> {
  const results: CheckResult[] = [];
  const check = (name: string, ok: boolean, detail = '') => results.push({ name: 'Workflows: ' + name, ok: !!ok, detail: ok ? '' : detail });
  const safe = async (name: string, fn: () => void | Promise<void>) => {
    try {
      await fn();
    } catch (e) {
      check(name, false, 'threw: ' + String((e && (e as Error).message) || e));
    }
  };
  // Keys this test writes in the real localStorage, restored at the end.
  const keys = [KEY, WHERE_KEY, BROKEN_KEY, DRAFT_KEY, HANDOFF.workflow, 'opendevv.compare.handoff'];
  const saved = keys.map((k) => [k, localStorage.getItem(k)] as const);
  const info = { ...storeInfo };
  try {
    await safe('store', () => {
      const v1 = JSON.stringify([{ id: 'a1', name: 'Old one', category: 'Bug Fix', instructions: 'Fix it', files: ['src/a.ts'], decorators: [], format: 'xml', uses: 2, createdAt: 1, updatedAt: 2, lastUsed: null }]);
      const st = memStorage({ [KEY]: v1 });
      storeInfo.migratedFrom = 0;
      const list = loadWorkflows(st);
      check('v1 array migrates to v2', list.length === 1 && list[0].category === 'Bug fix' && Array.isArray(list[0].steps) && storeInfo.migratedFrom === 1 && JSON.parse(st.getItem(KEY)!).v === 2, st.getItem(KEY) || '');
      check('migrated record keeps its usage', list[0].uses === 2 && list[0].files[0] === 'src/a.ts', JSON.stringify(list[0]));
      const empty = memStorage();
      check('first visit seeds four templates', loadWorkflows(empty).length === 4, '');
      const full = memStorage({}, true);
      check('full localStorage falls back to IndexedDB', saveWorkflows([fromTemplate(TEMPLATES[0])], full) === 'idb' && full.getItem(WHERE_KEY) === 'idb', String(full.getItem(WHERE_KEY)));
      storeInfo.broken = false;
      const bad = memStorage({ [KEY]: '{"v":2,"workflows":[' });
      const got = loadWorkflows(bad);
      check('a damaged store is moved aside, not overwritten', got.length === 0 && storeInfo.broken && bad.getItem(BROKEN_KEY) === '{"v":2,"workflows":[' && bad.getItem(KEY) === '{"v":2,"workflows":[', '');
      check('OpenDevv record shape normalises', (normalizeWorkflow({ title: 'R', prompt: 'Do x', filePaths: ['a'], automationLevel: 'semi-automatic', category: 'Documentation' }) || ({} as Workflow)).automation === 'semi', '');
      check('a record without instructions is refused', normalizeWorkflow({ name: 'x' }) === null, '');
    });

    await safe('files', () => {
      const paths = ['src/a.ts', 'src/x/b.ts', 'src/x/b.test.ts', 'README.md', 'docs/guide.md', 'server/routes/orders.ts'];
      check('** crosses folders', globRe('src/**/*.ts').test('src/x/b.ts') && globRe('src/**/*.ts').test('src/a.ts'), '');
      check('* stays in one folder', !globRe('*.md').test('docs/guide.md') && globRe('*.md').test('README.md'), '');
      check('{a,b} alternates', globRe('**/*.{md,ts}').test('docs/guide.md') && !globRe('**/*.{md,ts}').test('a.json'), '');
      const m = matchFiles(paths, { files: ['server/', '**/*.test.ts', 'README.md'] });
      check('paths, folders and globs together', m.join(',') === 'src/x/b.test.ts,README.md,server/routes/orders.ts', m.join(','));
      const r = resolveFiles(paths, ['src/a.ts', 'src/gone.ts', 'lib/', '*.py']);
      check('missing entries listed, the rest continues', r.matched.join(',') === 'src/a.ts' && r.missing.join(',') === 'src/gone.ts,lib/,*.py', JSON.stringify(r));
      check('stale paths ignore globs and variables', stalePaths({ files: ['src/gone.ts', '*.py', 'src/[Module].ts', 'src/a.ts'] }, paths).join(',') === 'src/gone.ts', '');
      check('fuzzy fix finds a moved file', fuzzyFix('lib/b.test.ts', paths) === 'src/x/b.test.ts', String(fuzzyFix('lib/b.test.ts', paths)));
      check('fuzzy fix finds a typo', fuzzyFix('src/x/bb.ts', paths) === 'src/x/b.ts', String(fuzzyFix('src/x/bb.ts', paths)));
      check('graph query parses', JSON.stringify(parseGraphQuery('callers of @addToCart')) === '{"kind":"callers","target":"addToCart"}' && parseGraphQuery('find stuff') === null, '');
    });

    await safe('variables and branches', () => {
      const w = fromTemplate(TEMPLATES[4]);
      const vars = variablesOf(w);
      check('variables from every text, in order', vars.join('|') === 'Ticket|What happens|What should happen|Module', vars.join('|'));
      const f = fillWorkflow(w, { Ticket: 'ENG-42', Module: 'cart' });
      check('filled values, unfilled kept', f.instructions.includes('ENG-42') && f.instructions.includes('[What happens]') && f.graph === 'related to cart', f.graph);
      const mig = fromTemplate(TEMPLATES[8]);
      check('branch picked by stack', (pickBranch(mig, ['Python', 'FastAPI']) || { stack: '' }).stack === 'Python' && pickBranch(mig, ['React']) === null, '');
    });

    await safe('sharing and exports', () => {
      const w = { ...fromTemplate(TEMPLATES[5]), name: 'Füße “quoted” ✓', author: 'Ana' };
      const back = decodeShare('https://x.test/Workflows.html#wf=' + encodeShare(w));
      check('share link round trip (unicode)', !!back && back.name === w.name && back.steps.length === 2 && back.id !== w.id && back.uses === 0, back ? back.name : 'null');
      check('bad share payload is null', decodeShare('#wf=!!!') === null, '');
      const md = toPlaybook(w);
      check('playbook has steps, values and settings', md.includes('## Fill in') && md.includes('### 2. Tests') && md.includes('## Settings'), md.slice(0, 120));
      const cmd = toClaudeCommand(w);
      check('Claude Code command: front matter and $1', cmd.text.startsWith('---\ndescription:') && cmd.text.includes('argument-hint: [Feature] [Spec]') && cmd.text.includes('Implement $1') && cmd.name.endsWith('.md'), cmd.text.slice(0, 160));
    });

    await safe('import', () => {
      check('not JSON → readable error', validateImport('{nope').errors[0].startsWith('The file is not JSON'), '');
      const v = validateImport(JSON.stringify({ workflows: [{ name: 'ok', instructions: 'Do it' }, { instructions: 'x' }, { name: 'no text' }, { name: 'bad files', instructions: 'x y z', files: 'a' }] }));
      check('per-item errors, good items kept', v.items.length === 1 && v.errors.length === 3 && v.errors[0] === 'Item 2: no name.' && v.errors[1].includes('no instructions'), v.errors.join(' | '));
      check('Prompt Lab export recognised', validateImport(JSON.stringify({ kind: 'opendevv.prompts', prompts: [] })).errors[0].includes('Prompt Lab'), '');
      const a = fromTemplate(TEMPLATES[0]);
      const b = fromTemplate(TEMPLATES[1]);
      const bundle = validateImport(exportWorkflows([a], { team: 'Core', author: 'Ana' }));
      check('team bundle keeps team and author', bundle.kind === 'bundle' && bundle.team === 'Core' && bundle.items[0].author === 'Ana', JSON.stringify(bundle).slice(0, 120));
      const merged = applyImport([a, b], [{ ...a, name: 'renamed' }], 'merge');
      check('merge updates by id', merged.length === 2 && merged[0].name === 'renamed', '');
      check('replace swaps the list', applyImport([a, b], [b], 'replace').length === 1, '');
    });

    await safe('list helpers', () => {
      const h = highlight('Write tests for the cart', 'CART');
      check('highlight finds case-insensitive matches', h.length === 2 && h[1].hit && h[1].text === 'cart', JSON.stringify(h));
      const list = [{ ...fromTemplate(TEMPLATES[0]), tags: ['api', 'audit'] }, { ...fromTemplate(TEMPLATES[1]), tags: ['api', 'vitest'] }];
      check('tag suggestions: prefix first, most used first', tagSuggestions(list, 'a').join(',') === 'api,audit' && tagSuggestions(list, '', ['api']).join(',') === 'audit,vitest', tagSuggestions(list, 'a').join(','));
      const now = Date.now();
      const runs = list.map((w, i) => ({ ...w, runs: [{ id: 'r' + i, at: now - i * 8 * 86400_000, project: 'p', files: 1, missing: [], tokens: 1, vars: {}, prompt: '', ok: null, note: '' }] }));
      const weeks = weeklyApplies(runs, 8, now);
      check('weekly applies: 8 buckets, newest last', weeks.length === 8 && weeks[7].count === 1 && weeks.reduce((n, x) => n + x.count, 0) === 2, JSON.stringify(weeks.map((x) => x.count)));
      const sched = [{ ...list[0], trigger: { onOpen: false, project: '', schedule: 'daily' as const }, lastUsed: now - 2 * 86400_000 }, { ...list[1], trigger: { onOpen: true, project: 'shop', schedule: '' as const } }];
      check('daily schedule is due', dueWorkflows(sched, now).length === 1, '');
      check('on-open trigger matches the project name', onOpenWorkflows(sched, 'Sample shop').length === 1 && onOpenWorkflows(sched, 'other').length === 0, '');
      const worst = Math.min(...WORKFLOW_CATEGORIES.map((c) => contrastOnWhiteText(categoryInk(c.id))));
      check('category chips reach 4.5:1 with white text', worst >= 4.5, worst.toFixed(2));
      check('history suggestions need two copies', suggestFromHistory([], [{ id: '1', at: 1, title: 't', data: { project: 'p', instructions: 'Same thing', files: ['a.ts'], decorators: [], format: 'xml', tokens: 1 } }, { id: '2', at: 2, title: 't', data: { project: 'p', instructions: 'Same thing', files: ['a.ts'], decorators: [], format: 'xml', tokens: 1 } }]).length === 1, '');
    });

    await safe('controller', async () => {
      localStorage.setItem(KEY, JSON.stringify({ v: 2, workflows: [] }));
      localStorage.removeItem(DRAFT_KEY);
      const opened: string[] = [];
      const c = new WorkflowsController(() => undefined, fakeReact);
      c.open = (id) => opened.push(id);
      c.list = [];
      c.startWizard();
      c.setWizard({ name: 'Wizard test', instructions: 'Review [Module] for missing ownership checks.' });
      c.next();
      check('wizard: step 1 → 2 with a name', c.wizard!.step === 2, String(c.wizard!.step));
      c.addStep();
      c.next();
      check('wizard: an empty step blocks Next with a message', c.wizard!.step === 2 && (c.errors(c.wizard!).steps || '').includes('Step 2'), JSON.stringify(c.errors(c.wizard!)));
      c.setWizard({ steps: c.wizard!.steps.map((s) => ({ ...s, instructions: 'Then write tests for [Module].' })) });
      c.next();
      c.setWizard({ patterns: 'server/\n**/*.test.ts' });
      c.back();
      c.back();
      check('wizard: back keeps values', c.wizard!.step === 1 && c.wizard!.name === 'Wizard test' && c.wizard!.patterns.includes('server/') && c.wizard!.steps.length === 1, JSON.stringify({ s: c.wizard!.step, n: c.wizard!.name }));
      check('wizard: draft kept for a new workflow', JSON.parse(localStorage.getItem(DRAFT_KEY) || '{}').wizard.name === 'Wizard test', '');
      c.closeWizard();
      check('wizard: closing with changes asks first', !!c.wizard && c.wizard.confirmClose, '');
      c.closeWizard(true);
      c.startWizard();
      check('wizard: the draft comes back', !!c.wizard && c.wizard.restored && c.wizard.name === 'Wizard test', '');
      c.setWizard({ step: 4 });
      c.saveWizard();
      const saved = c.list[0];
      check('save: steps, patterns, variables', !!saved && saved.steps.length === 1 && saved.files.includes('server/') && variablesOf(saved).join() === 'Module', JSON.stringify(saved && saved.files));
      check('save: draft cleared', !localStorage.getItem(DRAFT_KEY), '');
      c.startWizard(saved);
      c.setWizard({ instructions: 'Review [Module] again, deeper.' });
      c.saveWizard();
      check('edit keeps the previous version', c.list[0].versions.length === 1 && c.list[0].versions[0].instructions.startsWith('Review [Module] for'), '');
      c.restoreVersion(saved.id, 0);
      check('restore a version', c.list[0].instructions.startsWith('Review [Module] for') && c.list[0].versions.length === 1, c.list[0].instructions);
      c.startWizard();
      c.setWizard({ name: 'wizard TEST', instructions: 'Something else entirely here.' });
      check('duplicate names are flagged', (c.errors(c.wizard!).name || '').includes('Another workflow'), '');
      c.closeWizard(true);
      localStorage.removeItem(DRAFT_KEY);

      // Search + category + tag together.
      c.persist([...c.list, { ...fromTemplate(TEMPLATES[0]), tags: ['api'] }, { ...fromTemplate(TEMPLATES[1]), tags: ['api'] }, fromTemplate(TEMPLATES[2])]);
      c.search = 'server';
      c.cat = 'Security';
      c.tag = 'api';
      let v = c.view() as any;
      check('search, category and tag combine', v.groups[0].cards.length === 1 && v.groups[0].cards[0].name === 'Security pass on the API', String(v.groups[0].cards.length));
      c.search = ''; c.cat = null; c.tag = null;
      c.group = true;
      v = c.view() as any;
      check('group by category', v.groups.length >= 3 && v.groups.every((g: any) => g.hasLabel), String(v.groups.length));
      c.group = false;

      // Bulk tag, bulk delete, undo.
      c.selecting = true;
      c.list.slice(0, 2).forEach((w) => c.picked.add(w.id));
      c.bulkTag = 'q4';
      c.bulkAddTag();
      check('bulk tag', c.list.filter((w) => w.tags.includes('q4')).length === 2, '');
      const n = c.list.length;
      c.bulkDelete();
      check('bulk delete', c.list.length === n - 2 && c.canUndo, String(c.list.length));
      c.undo();
      check('undo restores all', c.list.length === n, String(c.list.length));

      // Export → import (merge) keeps everything.
      const text = exportWorkflows(c.list);
      const imp = validateImport(text);
      check('export file imports cleanly', imp.errors.length === 0 && imp.items.length === n && applyImport(c.list, imp.items, 'merge').length === n, imp.errors.join('|'));

      // Apply: one run, a hand-off with steps, Amplify selects the files.
      const w = c.list.find((x) => x.id === saved.id)!;
      c.go(w, { Module: 'src/hooks/useCart.ts' });
      c.go(w, { Module: 'twice' });
      const after = c.byId(saved.id)!;
      check('apply records one run', after.uses === 1 && after.runs.length === 1 && after.runs[0].vars.Module === 'src/hooks/useCart.ts', `${after.uses}/${after.runs.length}`);
      const hand = JSON.parse(localStorage.getItem(HANDOFF.workflow) || '{}');
      check('hand-off carries filled steps', Array.isArray(hand.steps) && hand.steps[0].text.includes('src/hooks/useCart.ts') && hand.instructions.includes('src/hooks/useCart.ts'), JSON.stringify(hand).slice(0, 160));
      await new Promise((r) => setTimeout(r, 520));
      check('Amplify opened once', opened.filter((x) => x === 'amplify').length === 1, opened.join(','));
      const ps = new ProjectState(() => undefined, fakeReact, 600);
      ps.setProject(sampleProject(), false, false);
      const amp: any = { proj: ps, prefs: { format: 'xml', decorators: [], budget: 'frontier' }, instructions: '', setPrefs(p: any) { this.prefs = { ...this.prefs, ...p }; }, toast() {}, prompt: () => ({ text: 'x', tokens: 1 }), plus: { applyWorkflow() {} } };
      const runner = new WorkflowRunner(amp, () => undefined);
      await runner.start({ ...hand, files: ['src/hooks/useCart.ts', 'server/', 'src/nowhere.ts'] });
      check('Amplify: files selected, missing listed', ps.selected.has('src/hooks/useCart.ts') && [...ps.selected].some((p) => p.startsWith('server/')) && runner.missing.join() === 'src/nowhere.ts', [...ps.selected].join(','));
      check('Amplify: steps queued', !!runner.run && runner.run.steps.length === 2, '');
      runner.go(1);
      check('Amplify: next step swaps the prompt', amp.instructions.includes('Then write tests'), amp.instructions);

      // Compare two runs hands both prompts to File Compare.
      c.persist(c.list.map((x) => (x.id === saved.id ? { ...x, runs: [...x.runs, { ...x.runs[0], id: 'old', at: 1, prompt: 'older prompt' }] } : x)));
      c.runPick = [c.byId(saved.id)!.runs[0].id, 'old'];
      c.compareRuns(saved.id);
      const cmp = JSON.parse(localStorage.getItem('opendevv.compare.handoff') || '{}');
      check('compare runs → File Compare', cmp.left === 'older prompt' && opened.includes('compare'), JSON.stringify(cmp).slice(0, 80));
    });

    await safe('graph query on the sample', async () => {
      const r = await graphFiles(sampleProject(), 'related to src/hooks/useCart.ts');
      check('related files come from OpenDevv-Graph', r.files.includes('src/hooks/useCart.ts') && r.files.length > 1, r.note || r.files.join(','));
      const none = await graphFiles(sampleProject(), 'callers of noSuchFunctionAnywhere');
      check('an unknown name explains itself', none.files.length === 0 && none.note.includes('noSuchFunctionAnywhere'), none.note);
    });

    await safe('500 workflows', () => {
      const c = new WorkflowsController(() => undefined, fakeReact);
      const now = Date.now();
      c.list = Array.from({ length: 500 }, (_, i) => ({ ...fromTemplate(TEMPLATES[i % 10], now - i * 1000), name: `Workflow ${i} ${TEMPLATES[i % 10].name}` }));
      const t0 = performance.now();
      const v = c.view() as any;
      c.search = 'cart';
      c.view();
      const ms = performance.now() - t0;
      check('500 workflows: first page of 60, view under 250 ms', v.groups[0].cards.length === 60 && v.hasMore && ms < 250, `${ms.toFixed(0)} ms, ${v.groups[0].cards.length} cards`);
    });
  } finally {
    for (const [k, val] of saved) {
      if (val == null) localStorage.removeItem(k);
      else localStorage.setItem(k, val);
    }
    Object.assign(storeInfo, info);
  }
  const failed = results.filter((r) => !r.ok).length;
  return { passed: results.length - failed, failed, results };
}
