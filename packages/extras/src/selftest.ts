/**
 * extras/selftest.ts
 *
 * `OpenDevv.extras.selfTest()`: fast checks of the Extras logic that has no UI of its own (Studio text helpers, Open in
 * links, doc health per language, suite split, option visibility, workflow categories, stop handling, the File
 * Compare hand-off). Run it from the console of any Extras page after a change; it returns
 *   { passed, failed, results: [{ name, ok, detail }] }
 * and never touches the network. Storage it uses (the compare hand-off key) is restored afterwards.
 */
import { textStats, proseOf, syllables, codeBlocks, extractCode, splitVersions, versionsNote, placeholdersOf, fillPlaceholders } from './studio/text';
import { openUrl, PREFILL_LIMIT } from './studio/openIn';
import { docHealth } from './studio/docHealth';
import { splitSuite } from './studio/suite';
import { StudioController } from './studio/controller';
import { ribbonView } from './studio/ribbon';
import { normalCategory, WORKFLOW_CATEGORIES } from './workspace/workflows';
import { untilAborted } from './stream';
import { CompareController, COMPARE_HANDOFF_KEY } from './compare/controller';
import { amplifySelfTest } from './amplify/selftest';
import { workspacesSelfTest } from './workspace/selftest';
import { workflowsSelfTest } from './workspace/workflowsSelfTest';
import { compareSelfTest } from './compare/selftest';
import { millionSelfTest } from './library/millionSelfTest';
import { labSelfTest } from './library/labSelfTest';
import { testPilotSelfTest } from './testpilot/selftest';
import { flowIqSelfTest } from './flowiq/selftest';
import { codeVizSelfTest } from './codeviz/selftest';
import { studio3dSelfTest } from './studio3d/selftest';
import { suiteSelfTest } from './studio/suiteSelfTest';

export interface SelfTestResult {
  name: string;
  ok: boolean;
  detail: string;
}

const fakeReact = { createRef: () => ({ current: null }) };

export async function selfTest(): Promise<{ passed: number; failed: number; results: SelfTestResult[] }> {
  const results: SelfTestResult[] = [];
  const check = (name: string, ok: boolean, detail = '') => results.push({ name, ok: !!ok, detail: ok ? '' : detail });
  const safe = async (name: string, fn: () => void | Promise<void>) => {
    try {
      await fn();
    } catch (e) {
      check(name, false, 'threw: ' + String((e && (e as Error).message) || e));
    }
  };

  await safe('text helpers', () => {
    const st = textStats('The cat sat on the mat. It was a sunny day and the cat was happy to be outside in the warm sun.');
    check('textStats counts words', st.words === 23, `words=${st.words}`);
    check('textStats scores plain prose as easy', isFinite(st.ease) && st.ease > 70, `ease=${st.ease}`);
    check('textStats needs 12+ words to score', !isFinite(textStats('Too short.').ease), 'short text got a score');
    check('proseOf drops fenced code', !proseOf('Hello\n```js\nconst x = 1;\n```\nworld').includes('const'), 'code kept');
    check('syllables: one-syllable words', syllables('the') === 1 && syllables('cat') === 1, `the=${syllables('the')}`);
    check('syllables: longer word', syllables('documentation') >= 4, `documentation=${syllables('documentation')}`);
    const md = 'Intro\n```mermaid\ngraph TD;A-->B;A-->C;C-->D;D-->E\n```\n```ts\nexport const a = 1;\n```\n```py\nprint(1)';
    check('codeBlocks keeps an unterminated last fence', codeBlocks(md).length === 3, `blocks=${codeBlocks(md).length}`);
    const main = extractCode(md);
    check('extractCode skips Mermaid', !!main && main.lang === 'ts', `lang=${main && main.lang}`);
    const v = '## Version 1\nShort one.\n\n**Version 2: Warmer**\nWarm one.\n\n### Version 3\nLong one.\n\n**When to use each**\n- V1 for chat';
    const parts = splitVersions(v);
    check('splitVersions finds three versions', parts.length === 3, `parts=${parts.length}`);
    check('splitVersions keeps the note out of the last version', parts.length === 3 && !/when to use/i.test(parts[2].text), parts[2] ? parts[2].text : '');
    check('versionsNote returns the note', /When to use each/.test(versionsNote(v)), versionsNote(v));
    check('placeholdersOf lists unique fields in order', placeholdersOf('[A] and [B] then [A]').join('|') === 'A|B', placeholdersOf('[A] and [B] then [A]').join('|'));
    check('fillPlaceholders keeps empty fields visible', fillPlaceholders('[A] [B]', { A: 'x', B: ' ' }) === 'x [B]', fillPlaceholders('[A] [B]', { A: 'x', B: ' ' }));
  });

  await safe('open in', () => {
    const short = openUrl('claude', 'hello world');
    check('Claude gets a prefill link', short.prefilled && short.url.startsWith('https://claude.ai/new?q=hello%20world'), short.url);
    check('ChatGPT gets a prefill link', openUrl('chatgpt', 'a&b').url === 'https://chatgpt.com/?q=a%26b', openUrl('chatgpt', 'a&b').url);
    check('Long text is not prefilled', !openUrl('claude', 'x'.repeat(PREFILL_LIMIT + 1)).prefilled, 'prefilled');
    check('Gemini opens without prefill', !openUrl('gemini', 'hi').prefilled, 'prefilled');
  });

  await safe('doc health', () => {
    const h = docHealth([
      { path: 'src/a.ts', text: '/** Adds. */\nexport function add(a, b) { return a + b; }\nexport const sub = (a, b) => a - b;\n// Plain note\nexport class Box {}\n' },
      { path: 'src/a.test.ts', text: 'export function helper() {}\n' },
      { path: 'app/m.py', text: 'def run(x):\n    """Runs."""\n    return x\n\ndef _private():\n    pass\n\nclass Thing:\n    pass\n' },
      { path: 'pkg/g.go', text: '// Serve starts the server.\nfunc Serve() {}\nfunc helper() {}\ntype Config struct{}\n' },
      { path: 'S.java', text: 'public class S {\n  /** Gets. */\n  @Override\n  public String get() { return ""; }\n  public void set(String v) {}\n}\n' },
      { path: 'lib.rs', text: '/// Docs.\npub fn a() {}\npub struct B;\nfn c() {}\n' },
      { path: 'r.rb', text: '# Greets.\ndef hello\nend\ndef _x\nend\n' },
      { path: 'p.php', text: '<?php\n/** Doc. */\nfunction f() {}\nprivate function g() {}\n' },
      { path: 'K.kt', text: '/** Doc. */\nfun a() {}\nprivate fun b() {}\n' },
      { path: 'C.cs', text: '/// <summary>Doc</summary>\npublic class C {}\n' },
      { path: 'README.md', text: '# Hi' },
    ]);
    const f = (p: string) => h.files.find((x) => x.path === p);
    check('JS/TS: exports counted, doc comment and // both count', !!f('src/a.ts') && f('src/a.ts')!.total === 3 && f('src/a.ts')!.documented === 2, JSON.stringify(f('src/a.ts')));
    check('Tests are skipped', !f('src/a.test.ts'), 'test file scanned');
    check('Python: public defs and classes, docstring counts', !!f('app/m.py') && f('app/m.py')!.total === 2 && f('app/m.py')!.documented === 1, JSON.stringify(f('app/m.py')));
    check('Go: capitalised only, // above counts', !!f('pkg/g.go') && f('pkg/g.go')!.total === 2 && f('pkg/g.go')!.documented === 1, JSON.stringify(f('pkg/g.go')));
    check('Java: annotation between doc and method is skipped', !!f('S.java') && f('S.java')!.documented === 1 && f('S.java')!.total === 3, JSON.stringify(f('S.java')));
    check('Rust: pub items, /// counts', !!f('lib.rs') && f('lib.rs')!.total === 2 && f('lib.rs')!.documented === 1, JSON.stringify(f('lib.rs')));
    check('Ruby: # above counts, _private skipped', !!f('r.rb') && f('r.rb')!.total === 1 && f('r.rb')!.documented === 1, JSON.stringify(f('r.rb')));
    check('PHP: private skipped', !!f('p.php') && f('p.php')!.total === 1 && f('p.php')!.documented === 1, JSON.stringify(f('p.php')));
    check('Kotlin: private skipped', !!f('K.kt') && f('K.kt')!.total === 1 && f('K.kt')!.documented === 1, JSON.stringify(f('K.kt')));
    check('C#: /// counts', !!f('C.cs') && f('C.cs')!.documented === 1, JSON.stringify(f('C.cs')));
    check('README found, LICENSE missing', h.docs.find((d) => d.id === 'readme')!.present && !h.docs.find((d) => d.id === 'license')!.present, JSON.stringify(h.docs));
    check('Score is the documented share', h.score === Math.round((h.documented / h.total) * 100), `${h.score} vs ${h.documented}/${h.total}`);
  });

  await safe('suite split', () => {
    const combined = '# PRD\n\nThe PRD.\n\n---\n\n# Technical design\n\nThe design.\n\n---\n\n# API spec\n\nGET /x';
    const docs = splitSuite(combined);
    check('splitSuite returns every document', docs.length === 3 && docs[1].label === 'Technical design' && docs[2].text === 'GET /x', JSON.stringify(docs));
  });

  await safe('option visibility', () => {
    const ctl = new StudioController('whisper', () => undefined, fakeReact);
    const keys = () => ribbonView(ctl).restOptions.map((o: { key: string }) => o.key).join(',');
    // Round 16d gave each action its own options (diagram, Big-O, style guide, public API, tests with a translation).
    ctl.setAction('explain');
    check('Explain shows level, diagram and Big-O', keys() === 'level,diagram,complexity', keys());
    ctl.setAction('translate');
    check('Translate shows the target and tests too', keys() === 'target,testsToo', keys());
    ctl.setAction('improve');
    check('Improve shows Big-O, style guide and public API', keys() === 'complexity,style,api', keys());
  });

  await safe('workflow categories', () => {
    check('OpenDevv names map to ours', normalCategory('Bug Fix') === 'Bug fix' && normalCategory('Documentation') === 'Docs' && normalCategory('Feature Implementation') === 'Feature', `${normalCategory('Bug Fix')} ${normalCategory('Documentation')}`);
    check('Unknown names become Custom', normalCategory('Weird') === 'Custom', normalCategory('Weird'));
    check('All ten OpenDevv categories exist', ['Feature', 'Bug fix', 'Refactor', 'Docs', 'Testing', 'Analysis', 'Deployment', 'Configuration', 'Migration', 'Custom'].every((c) => WORKFLOW_CATEGORIES.some((x) => x.id === c)), WORKFLOW_CATEGORIES.map((c) => c.id).join(','));
  });

  await safe('stop', async () => {
    const ac = new AbortController();
    const never = new Promise<string>(() => undefined);
    const t0 = performance.now();
    // Abort on the next microtask, not a timer: hidden tabs throttle timers to a second or more.
    void Promise.resolve().then(() => ac.abort());
    let name = '';
    try {
      await untilAborted(never, ac.signal);
    } catch (e) {
      name = (e as Error).name;
    }
    check('untilAborted rejects as soon as Stop is pressed', name === 'AbortError' && performance.now() - t0 < 500, `name=${name}`);
  });

  await safe('compare hand-off', () => {
    const prev = localStorage.getItem(COMPARE_HANDOFF_KEY);
    try {
      localStorage.setItem(COMPARE_HANDOFF_KEY, JSON.stringify({ left: 'a\n', right: 'b\n', leftName: 'L', rightName: 'R', at: Date.now() }));
      const c = new CompareController(() => undefined, fakeReact);
      check('File Compare opens on a fresh hand-off', c.left === 'a\n' && c.right === 'b\n' && c.leftName === 'L', `${c.leftName}/${c.rightName}`);
      check('The hand-off is used once', localStorage.getItem(COMPARE_HANDOFF_KEY) === null, 'key still there');
      localStorage.setItem(COMPARE_HANDOFF_KEY, JSON.stringify({ left: 'a', right: 'b', at: Date.now() - 11 * 60 * 1000 }));
      const old = new CompareController(() => undefined, fakeReact);
      check('A stale hand-off is ignored', old.left !== 'a', 'stale hand-off used');
    } finally {
      if (prev === null) localStorage.removeItem(COMPARE_HANDOFF_KEY);
      else localStorage.setItem(COMPARE_HANDOFF_KEY, prev);
    }
  });

  // Amplify Prompt's own checks (formats, ranking, filters, .gitignore, lint, slicing, decoding, index worker, dictation).
  await safe('amplify', async () => {
    results.push(...(await amplifySelfTest()).results);
  });
  await safe('workspaces', async () => {
    results.push(...(await workspacesSelfTest()).results);
  });
  await safe('workflows', async () => {
    results.push(...(await workflowsSelfTest()).results);
  });
  await safe('compare', async () => {
    results.push(...(await compareSelfTest()).results);
  });
  await safe('million', async () => {
    results.push(...(await millionSelfTest()).results);
  });
  await safe('lab', async () => {
    results.push(...(await labSelfTest()).results);
  });
  await safe('testpilot', async () => {
    results.push(...(await testPilotSelfTest()).results);
  });
  await safe('flowiq', async () => {
    results.push(...(await flowIqSelfTest()).results);
  });
  await safe('codeviz', async () => {
    results.push(...(await codeVizSelfTest()).results);
  });
  await safe('suite', async () => {
    results.push(...(await suiteSelfTest()).results);
  });
  // The 3D Studio's checks need the 3D engine, which only pages that load assets/3d have.
  if ((window as any).X3G && (window as any).X3G.view) await safe('studio3d', async () => {
    results.push(...(await studio3dSelfTest()).results);
  });

  const failed = results.filter((r) => !r.ok).length;
  return { passed: results.length - failed, failed, results };
}
