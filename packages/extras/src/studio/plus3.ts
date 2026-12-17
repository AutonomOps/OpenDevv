/**
 * extras/studio/plus3.ts
 *
 * studioPlus3(ctl, prev): the round-16g "Workshop" panel of Blueprint AI and DocForge AI, as template values merged
 * last in ExtrasStudio.dc.html (it may adjust values of earlier helpers passed in `prev`, e.g. the suite list).
 *   Plan      choose suite documents, parallel writing, estimate, resume after reload, clarifying questions with an
 *             interview by voice, outline first, context-aware facts, company profile, template previews
 *   Sections  rewrite one section, comments per section and apply them, refine one suite document, compare versions
 *   Share     Flow IQ (Mermaid, SQL schema, OpenAPI), TestPilot (test plan), diagrams as SVG / PNG, GitHub PR,
 *             the Workspaces project link, the Document Library
 *   Health    (DocForge) language filter, documented symbols, threshold, file preview, endpoint drift, examples that
 *             do not parse, API reference from routes, changelog from git, FAQ from issues, apply comments, per-file run
 * Logic lives in workshop.ts and docTools.ts.
 */
import type { StudioController } from './controller';
import * as W from './workshop';
import * as D from './docTools';
import { docHealth } from './docHealth';
import { resolveSettings, ask } from '../ai';
import { loadModule } from '../studio3d/compress';
import { writeToFolder } from '../testpilot/save';
import { downloadText, sendToAICoding } from '../state';
import { downloadBlob } from '../exporters';
import { zipBytes } from '../zip';
import { VoiceInput } from '../voice';

type Ev = { target: { value: string } };
type AnyObj = any;

interface P3 {
  tab: 'plan' | 'sections' | 'share' | 'health';
  profile: W.Profile; profileOpen: boolean;
  questions: W.Qa[]; qBusy: boolean; interview: number;
  outline: string; useOutline: boolean; outlineBusy: boolean;
  facts: boolean;
  snapshot: W.SuiteSnapshot | null; snapChecked: boolean;
  secInstr: Record<number, string>; secBusy: number; comment: Record<number, string>;
  repo: string; token: string; prUrl: string; pendingPr?: string; issuesRepo: string;
  lang: string; showDocumented: boolean; threshold: number; collapsed: boolean; preview: string;
  patches: D.Patch[]; batch: { path: string; status: string }[];
  drift: ReturnType<typeof D.endpointDrift> | null; examples: { checked: number; issues: D.ExampleIssue[] } | null;
  lastScore: number; celebrate: string; tplPreview: string; busy: string;
  wizard: number;
}

const stateOf = (c: StudioController): P3 => {
  const x = c as unknown as { __p3?: P3 };
  if (!x.__p3) {
    x.__p3 = { tab: 'plan', profile: W.loadProfile(), profileOpen: false, questions: [], qBusy: false, interview: -1, outline: '', useOutline: false, outlineBusy: false, facts: false, snapshot: null, snapChecked: false, secInstr: {}, secBusy: -1, comment: {}, repo: '', token: '', prUrl: '', issuesRepo: '', lang: '', showDocumented: false, threshold: 80, collapsed: false, preview: '', patches: [], batch: [], drift: null, examples: null, lastScore: -1, celebrate: '', tplPreview: '', busy: '', wizard: 0 };
    // Hooks into the controller: profile, facts and the outline join every prompt; suites persist for resume.
    c.systemExtras = () => W.profileBlock(stateOf(c).profile);
    c.promptExtras = (files) => (stateOf(c).facts ? W.repoFacts(files) : '') + (stateOf(c).useOutline ? W.outlineBlock(stateOf(c).outline) : '');
    c.onSuiteSave = (input, docs) => W.saveSnapshot(c.featureId, input, docs);
  }
  return x.__p3;
};

const chip = (on: boolean) => ({ bg: on ? 'var(--e-accent)' : 'var(--e-card)', fg: on ? 'var(--e-on-accent)' : 'var(--e-text-2)', border: on ? 'var(--e-accent)' : 'var(--e-line)', on });

export function studioPlus3(c: StudioController, prev: Record<string, AnyObj> = {}) {
  const id = c.featureId;
  const isBlue = id === 'blueprint', isDoc = id === 'docforge';
  if (!isBlue && !isDoc) return { p3Show: false };
  const s = stateOf(c);
  const ch = () => c.changedNow();
  const cfg = c.studioCfg;
  const files = c.proj.files.map((f) => ({ path: f.path, text: f.text }));
  const project = c.proj.project as unknown as { name?: string; handle?: FileSystemDirectoryHandle } | null;
  // Older and project-free answers open the whole library, even after another project is selected.
  const libraryProject = c.output ? c.output.project || '' : project?.name || '';
  const suite = c.suite;
  const cur = suite.docs.length ? suite.current : undefined;
  const text = cur ? cur.text : c.currentText();
  const docLabel = cur ? cur.label : cfg.outputTitle;
  const run = async (label: string, fn: () => Promise<string | void>) => {
    if (s.busy) return;
    s.busy = label; ch();
    try { const m = await fn(); if (m) c.flash(m); } catch (e) { c.flash(label + ' failed: ' + String((e as Error).message || e)); } finally { s.busy = ''; ch(); }
  };
  if (!s.snapChecked) { s.snapChecked = true; s.snapshot = isBlue ? W.loadSnapshot(id) : null; }
  // suite choice, estimate, parallel
  const so = cfg.suite;
  const suiteOn = !!so && c.opts[so.option] === so.value;
  const opt = so ? cfg.options.find((o) => o.id === so.option) : undefined;
  const steps = so ? so.steps.map((sid) => ({ id: sid, label: ((opt && opt.choices.find((x) => x.id === sid)) || { label: sid }).label })) : [];
  const pick = c.suitePick && c.suitePick.length ? c.suitePick : steps.map((x) => x.id);
  const settings = (() => { try { return resolveSettings() as AnyObj; } catch { return null; } })();
  const testMode = !settings || /test|builtin|helper/i.test(String((settings && (settings.route || settings.provider || settings.kind)) || ''));
  const est = W.estimateSuite(pick.length, c.input.length + files.reduce((n, f) => n + f.text.length, 0), c.suiteParallel, null);
  const mins = (sec: number) => (sec >= 90 ? `${Math.round(sec / 60)} min` : `${sec} s`);
  // suite list: progress ring per document (prev.suiteDocs from the earlier helpers)
  const ringOf = (d: AnyObj) => { const k = d.status === 'done' ? 1 : d.status === 'writing' ? Math.min(0.95, d.text.length / 9000) : 0; const C = 2 * Math.PI * 8; return { ringDash: `${(k * C).toFixed(1)} ${C.toFixed(1)}`, ringColor: d.status === 'failed' ? 'var(--e-red-ink)' : d.status === 'done' ? 'var(--e-green, #18A957)' : 'var(--e-accent)', ringLabel: `${d.label}: ${d.status === 'done' ? 'written' : d.status === 'writing' ? Math.round(k * 100) + '% written' : d.status}` }; };
  const suiteDocs = Array.isArray(prev.suiteDocs) ? prev.suiteDocs.map((v: AnyObj, i: number) => ({ ...v, ...ringOf(suite.docs[i] || { status: 'queued', text: '' }) })) : prev.suiteDocs;
  const allDone = suite.docs.length > 1 && suite.docs.every((d) => d.status === 'done') && !suite.running;
  const doneMsg = allDone && suite.finishedAt && Date.now() - suite.finishedAt < 20000 ? `All ${suite.docs.length} documents written in ${mins(Math.round((suite.finishedAt - suite.startedAt) / 1000))}.` : '';
  if (allDone && suite.finishedAt && Date.now() - suite.finishedAt < 1500) W.dropSnapshot(id);
  // sections of the current document
  const secs = text ? W.sectionsOf(text) : [];
  const docKey = (cur ? cur.id : 'answer') + ':' + (text.length > 0 ? text.slice(0, 40) : '');
  const comments = W.loadComments(id, docKey);
  const setText = (t: string, label: string) => { if (cur) suite.setText(cur.id, t); else c.addVersion(t, label); };
  // doc health (DocForge)
  const health = isDoc && files.length ? docHealth(files) : null;
  const langs = health ? [...new Set(health.files.map((f) => f.lang))] : [];
  const hFiles = health ? health.files.filter((f) => !s.lang || f.lang === s.lang) : [];
  const score = health ? health.score : -1;
  if (health && s.lastScore >= 0 && s.lastScore < s.threshold && score >= s.threshold) s.celebrate = `Doc coverage crossed ${s.threshold}%: ${score}% of public symbols are documented.`;
  if (health) s.lastScore = score;
  // Doc coverage per project for the Workspaces cards (DOC-020).
  if (health && project && project.name) { try { const k = 'opendevv.extras.docCoverage'; const m = JSON.parse(localStorage.getItem(k) || '{}') || {}; if (m[project.name] !== score) { m[project.name] = score; localStorage.setItem(k, JSON.stringify(m)); } } catch { /* blocked */ } }
  // The health panel folds itself after the first answer, so the answer gets the room (DOC-056).
  if (isDoc && c.output && !(s as AnyObj).autoCollapsed) { (s as AnyObj).autoCollapsed = true; s.collapsed = true; }
  const prevFile = s.preview ? files.find((f) => f.path === s.preview) : null;
  const prevDoc = prevFile && health ? health.files.find((f) => f.path === prevFile.path) : null;
  const heroState = suite.running ? 'running' : doneMsg || s.celebrate ? 'done' : isDoc && health && score < 50 ? 'waiting' : (prev.p2Hero as string) || 'idle';
  const mmd = W.mermaidBlocks(text), sql = W.sqlBlocks(text), eps = W.endpointsOf(text);
  const reader = () => document.querySelector('[data-doc-reader]') || document.querySelector('[data-answer]');
  const base = (cur ? cur.id : id) + '-' + new Date().toISOString().slice(0, 10);
  const vi = (c as unknown as { voice?: VoiceInput | null }).voice;
  return {
    p3Show: true, p3IsBlue: isBlue, p3IsDoc: isDoc, p3Busy: !!s.busy, p3BusyText: s.busy ? s.busy + '…' : '',
    p2Hero: heroState, suiteDocs,
    p3NavDir: window.innerWidth < 600 ? 'row' : 'column', p3NavFlex: window.innerWidth < 600 ? '1 1 100%' : '0 1 230px', p3NavBorder: window.innerWidth < 600 ? '0' : '1px solid var(--e-line)', p3NavWrap: window.innerWidth < 600 ? 'nowrap' : 'wrap',
    p3Done: !!doneMsg, p3DoneText: doneMsg,
    p3Tabs: (isDoc ? [['plan', 'Plan'], ['sections', 'Sections'], ['share', 'Share'], ['health', 'Health tools']] : [['plan', 'Plan'], ['sections', 'Sections'], ['share', 'Share']]).map(([k, l]) => ({ key: k, label: l, ...chip(s.tab === k), onClick: () => { s.tab = k as P3['tab']; ch(); } })),
    p3IsPlan: s.tab === 'plan', p3IsSections: s.tab === 'sections', p3IsShare: s.tab === 'share', p3IsHealth: s.tab === 'health' && isDoc,
    // plan: suite
    p3HasSuite: isBlue && !!so, p3SuiteOn: suiteOn,
    p3Docs: steps.map((x) => ({ key: x.id, label: x.label, ...chip(pick.includes(x.id)), onClick: () => { const p = pick.includes(x.id) ? pick.filter((y) => y !== x.id) : steps.map((y) => y.id).filter((y) => y === x.id || pick.includes(y)); c.suitePick = p.length ? p : null; ch(); } })),
    p3Parallel: c.suiteParallel, ...pre('p3Par', chip(c.suiteParallel)), p3ParLabel: c.suiteParallel ? 'Two at a time' : 'One at a time',
    p3ParNote: testMode ? 'Documents are written one at a time. Connect your own provider to write two at a time.' : 'The first document is always written alone; the others follow two at a time.',
    onP3Parallel: () => { c.suiteParallel = !c.suiteParallel && !testMode; ch(); },
    p3Estimate: `${pick.length} documents · about ${Math.round(est.tokensIn / 1000)}k tokens in and ${Math.round(est.tokensOut / 1000)}k out · about ${mins(est.seconds)}`,
    p3HasResume: !!s.snapshot && !suite.running, p3ResumeText: s.snapshot ? `An unfinished suite from ${new Date(s.snapshot.at).toLocaleString()}: ${s.snapshot.docs.filter((d) => d.status === 'done').length} of ${s.snapshot.docs.length} written.` : '',
    onP3Resume: () => { const sn = s.snapshot; if (!sn) return; suite.restoreSnapshot(sn.docs as AnyObj); c.suitePick = sn.docs.map((d) => d.id); c.input = sn.input; if (so) c.setOpt(so.option, so.value); c.suiteResume = true; s.snapshot = null; c.run('generate'); },
    onP3Discard: () => { W.dropSnapshot(id); s.snapshot = null; ch(); },
    // plan: clarify + interview
    p3Questions: s.questions.map((q, i) => ({ key: String(i), q: q.q, a: q.a, onInput: (e: Ev) => { q.a = e.target.value; ch(); }, ring: s.interview === i ? '0 0 0 2px var(--e-accent)' : 'none' })),
    p3HasQuestions: s.questions.length > 0,
    onP3Clarify: () => run('Questions', async () => { if (!c.input.trim()) return 'Describe the idea first'; s.questions = await W.clarify(c.input, docLabel); return s.questions.length ? 'Answer what you can, then add the answers' : 'No questions came back'; }),
    onP3ApplyAnswers: () => { const b = W.answersBlock(s.questions); if (!b) return c.flash('Answer at least one question'); c.input = c.input.replace(/\n\nClarifications:[\s\S]*$/, '') + b; c.saveDraft(); s.questions = []; c.flash('Answers added to the request'); ch(); },
    p3CanInterview: !!(vi && vi.supported) && typeof window.speechSynthesis !== 'undefined',
    p3InterviewLabel: s.interview >= 0 ? `Question ${s.interview + 1} of ${s.questions.length}: answer aloud` : 'Interview me by voice',
    onP3Interview: async () => {
      if (!vi || !s.questions.length) return c.flash('Get the questions first');
      for (let i = 0; i < s.questions.length; i++) {
        s.interview = i; ch();
        await W.speak(s.questions[i].q);
        const before = c.input;
        if (!vi.listening) c.toggleVoice();
        await new Promise((r) => setTimeout(r, 7000));
        if (vi.listening) c.toggleVoice();
        const said = c.input.slice(before.length).trim();
        c.input = before;
        if (said) s.questions[i].a = said;
      }
      s.interview = -1; ch();
    },
    // plan: outline, facts, profile, templates
    p3Outline: s.outline, p3HasOutline: !!s.outline.trim(), onP3OutlineInput: (e: Ev) => { s.outline = e.target.value; ch(); },
    onP3MakeOutline: () => run('Outline', async () => { if (!c.input.trim() && !files.length) return 'Describe the document first'; s.outline = await W.outlineFor(c.input, docLabel, files); s.useOutline = true; return 'Outline ready: edit it, then write'; }),
    p3UseOutline: s.useOutline, ...pre('p3Out', chip(s.useOutline)), onP3UseOutline: () => { s.useOutline = !s.useOutline; ch(); },
    p3Facts: s.facts, ...pre('p3Facts', chip(s.facts)), onP3Facts: () => { s.facts = !s.facts; ch(); },
    p3FactsNote: files.length ? `${files.length} attached files are read for stack, scripts, routes and env vars.` : 'Attach project files to ground the document in the code.',
    p3FactsPreview: s.facts && files.length ? W.repoFacts(files).trim().split('\n').slice(1, 6).join('\n') : '',
    p3Profile: s.profile, p3ProfileOpen: s.profileOpen, onP3ProfileToggle: () => { s.profileOpen = !s.profileOpen; ch(); },
    ...pre('p3Prof', chip(s.profile.on)), p3ProfileLabel: s.profile.on ? 'Profile on: applied to every document' : 'Profile off',
    onP3ProfileOn: () => { s.profile = { ...s.profile, on: !s.profile.on }; W.saveProfile(s.profile); ch(); },
    p3ProfileFields: (['company', 'product', 'audience', 'stack', 'standards', 'tone', 'terms'] as const).map((k) => ({ key: k, label: { company: 'Company', product: 'Product', audience: 'Audience', stack: 'Stack', standards: 'Standards', tone: 'Voice and style', terms: 'Terms to use' }[k], value: s.profile[k], onInput: (e: Ev) => { s.profile = { ...s.profile, [k]: e.target.value }; W.saveProfile(s.profile); ch(); } })),
    p3Templates: (cfg.templates || []).map((t: AnyObj) => ({ key: t.id, label: t.label, onPreview: () => { s.tplPreview = t.id; ch(); } })),
    p3TplOpen: !!s.tplPreview,
    p3Tpl: (() => { const t = (cfg.templates || []).find((x: AnyObj) => x.id === s.tplPreview) as AnyObj; return t ? { label: t.label, text: String(t.text || t.body || t.prompt || ''), hint: String(t.hint || t.blurb || '') } : { label: '', text: '', hint: '' }; })(),
    onP3TplClose: () => { s.tplPreview = ''; ch(); },
    onP3TplUse: () => { c.pickTemplate(s.tplPreview); c.applyTemplate(); s.tplPreview = ''; ch(); },
    // sections
    p3HasText: !!text.trim(), p3DocLabel: docLabel,
    p3Sections: secs.map((x) => ({ key: String(x.i), title: x.title, instr: s.secInstr[x.i] || '', onInstr: (e: Ev) => { s.secInstr[x.i] = e.target.value; ch(); }, busy: s.secBusy === x.i, rewriteLabel: s.secBusy === x.i ? 'Rewriting…' : 'Rewrite',
      onRewrite: () => run('Section rewrite', async () => { s.secBusy = x.i; ch(); try { setText(await W.rewriteSection(text, x, s.secInstr[x.i] || '', cfg.system(c.opts, 'generate')), 'Section rewritten'); return `"${x.title}" rewritten`; } finally { s.secBusy = -1; } }),
      comment: s.comment[x.i] || '', onComment: (e: Ev) => { s.comment[x.i] = e.target.value; ch(); }, nComments: String(comments.filter((k) => k.section === x.title).length || ''),
      onAddComment: () => { const t = (s.comment[x.i] || '').trim(); if (!t) return; W.saveComments(id, docKey, [...comments, { section: x.title, text: t, at: Date.now() }]); s.comment[x.i] = ''; ch(); } })),
    p3Comments: comments.map((k, i) => ({ key: String(i), section: k.section, text: k.text, onRemove: () => { W.saveComments(id, docKey, comments.filter((_, j) => j !== i)); ch(); } })),
    p3HasComments: comments.length > 0,
    onP3ApplyComments: () => run('Comments', async () => { const instr = W.commentsInstruction(comments); if (cur) await suite.refineDoc(cur.id, instr, cfg, c.opts, so ? so.option : 'doc'); else await c.refine(instr, 'Comments applied'); W.saveComments(id, docKey, []); return 'Comments applied'; }),
    p3IsSuiteDoc: !!cur,
    p3Refines: ['Shorter', 'More detail', 'Add examples', 'Simpler words', 'Add a risks section', 'More measurable'].map((r) => ({ key: r, label: r, onClick: () => run('Refine', async () => { if (!cur) return; await suite.refineDoc(cur.id, r.toLowerCase(), cfg, c.opts, so ? so.option : 'doc'); return `${cur.label}: ${r.toLowerCase()} done`; }) })),
    p3CanCompare: !!(cur && cur.prev) || c.versions.length > 1,
    onP3Compare: () => { if (cur && cur.prev) W.toCompare(cur.prev, cur.text, cur.label + ' (before)', cur.label + ' (now)'); else if (c.versions.length > 1) { const a = c.versions[c.versions.length - 2], b = c.versions[c.versions.length - 1]; W.toCompare(a.text, b.text, a.label || 'Before', b.label || 'Now'); } },
    // share
    p3HasMermaid: mmd.length > 0, p3MermaidCount: String(mmd.length),
    onP3MermaidFlow: () => W.toFlowIq('mermaid', mmd[0], docLabel),
    p3HasSql: sql.length > 0, onP3SqlFlow: () => W.toFlowIq('sql', sql.join('\n\n'), docLabel),
    p3HasApi: eps.length > 0, p3ApiCount: String(eps.length),
    onP3OpenApi: () => { downloadText(`${base}-openapi.yaml`, W.openApiYaml(docLabel, eps), 'application/yaml'); c.flash(`OpenAPI 3.1 with ${eps.length} endpoints downloaded`); },
    onP3ApiFlow: () => W.toFlowIq('openapi', W.openApiYaml(docLabel, eps), docLabel),
    p3HasTestPlan: /test/i.test(docLabel) || /##\s*(test|qa)/i.test(text), onP3TestPilot: () => W.toTestPilot(text, docLabel),
    onP3Svg: () => run('Diagrams', async () => { const f = await W.diagramFiles(reader(), false, base); if (!f.length) return 'No rendered diagram in this document'; W.downloadFiles(f, base + '-diagrams.zip'); return `${f.length} SVG diagram${f.length === 1 ? '' : 's'} saved`; }),
    onP3Png: () => run('Diagrams', async () => { const f = await W.diagramFiles(reader(), true, base); if (!f.length) return 'No rendered diagram in this document'; W.downloadFiles(f, base + '-diagrams.zip'); return `${f.length} PNG diagram${f.length === 1 ? '' : 's'} saved`; }),
    p3Repo: s.repo, onP3Repo: (e: Ev) => { s.repo = e.target.value.trim(); s.prUrl = ''; s.pendingPr = undefined; ch(); }, p3Token: s.token, onP3Token: (e: Ev) => { s.token = e.target.value.trim(); ch(); },
    p3PrUrl: s.prUrl, p3HasPr: !!s.prUrl,
    onP3Pr: () => run('Pull request', async () => {
      if (!/^[\w.-]+\/[\w.-]+$/.test(s.repo) || !s.token) return 'Enter owner/repo and a token with contents and pull-request write access';
      const docs = suite.docs.filter((d) => d.text.trim());
      const out = docs.length ? docs.map((d, i) => ({ path: `docs/${isBlue ? 'blueprint' : 'docforge'}/${String(i + 1).padStart(2, '0')}-${d.id}.md`, text: `# ${d.label}\n\n${d.text.trim()}\n` })) : [{ path: `docs/${base}.md`, text: text.trim() + '\n' }];
      const request = JSON.stringify([s.repo, out]);
      if (s.pendingPr === request) return 'The branch is already published. Follow the pull request link to finish on GitHub.';
      s.prUrl = '';
      s.pendingPr = undefined;
      try {
        s.prUrl = await W.openDocsPr({ repo: s.repo, token: s.token, title: `docs: ${docLabel}`, body: `Written with OpenDevv ${isBlue ? 'Blueprint' : 'DocForge'} AI.\n\n${out.map((f) => '- ' + f.path).join('\n')}`, files: out });
      } catch (error) {
        if (!(error instanceof W.DocsPrPending)) throw error;
        s.prUrl = error.compareUrl;
        s.pendingPr = request;
        return error.message;
      }
      return 'Pull request opened';
    }),
    p3Project: libraryProject, p3HasProject: !!libraryProject,
    p3LibraryHref: 'Extras - Document Library.dc.html' + (libraryProject ? '?project=' + encodeURIComponent(libraryProject) : ''),
    onP3Plan: () => { if (text.trim()) { sendToAICoding(`Plan the implementation of this ${docLabel}:\n\n${text.slice(0, 20000)}`); c.flash('Sent to AI Coding'); } },
    // health (DocForge)
    p3HasHealth: !!health,
    p3Score: score, p3ScoreText: health ? `${score}%` : '', p3Threshold: s.threshold,
    p3ScoreLabel: health ? `Doc coverage ${score} percent; target ${s.threshold} percent; ${health.documented} of ${health.total} public symbols documented` : '',
    p3Thresholds: [60, 80, 100].map((t) => ({ key: String(t), label: t + '%', ...chip(s.threshold === t), onClick: () => { s.threshold = t; ch(); } })),
    p3Langs: [{ id: '', label: 'All' }, ...langs.map((l) => ({ id: l, label: ({ js: 'JS / TS', py: 'Python', go: 'Go', java: 'Java', kotlin: 'Kotlin', csharp: 'C#', rust: 'Rust', ruby: 'Ruby', php: 'PHP' } as Record<string, string>)[l] || l }))].map((l) => ({ key: l.id || 'all', label: l.label, ...chip(s.lang === l.id), onClick: () => { s.lang = l.id; ch(); } })),
    ...pre('p3ShowDoc', chip(s.showDocumented)), onP3ShowDoc: () => { s.showDocumented = !s.showDocumented; ch(); },
    p3Collapsed: s.collapsed, p3Expanded: !s.collapsed, onP3Collapse: () => { s.collapsed = !s.collapsed; ch(); }, p3CollapseLabel: s.collapsed ? 'Show the files' : 'Collapse',
    p3HealthFiles: hFiles.slice(0, 40).map((f) => ({ key: f.path, path: f.path, pct: f.pct + '%', w: f.pct + '%', color: f.pct >= s.threshold ? 'var(--e-green, #18A957)' : f.pct >= s.threshold / 2 ? 'var(--e-amber)' : 'var(--e-red-ink)', label: `${f.path}: ${f.pct} percent documented, ${f.documented} of ${f.total}` + (f.reexports ? `, ${f.reexports} re-exports` : ''),
      syms: f.symbols.filter((y) => s.showDocumented || !y.documented).slice(0, 8).map((y) => ({ key: y.name + y.line, text: `${y.name} · ${y.kind} · line ${y.line}`, fg: y.documented ? 'var(--e-green-ink, #0F7B3F)' : 'var(--e-text-2)' })), onOpen: () => { s.preview = f.path; ch(); } })),
    p3PreviewOpen: !!prevFile, p3PreviewPath: prevFile ? prevFile.path : '', onP3PreviewClose: () => { s.preview = ''; ch(); },
    p3PreviewLines: prevFile ? prevFile.text.split('\n').slice(0, 400).map((l, i) => { const sym = prevDoc && prevDoc.symbols.find((y) => y.line === i + 1); return { key: String(i), n: String(i + 1), text: l || ' ', bg: sym ? (sym.documented ? 'rgba(24,169,87,.12)' : 'rgba(229,72,77,.12)') : 'transparent', mark: sym ? (sym.documented ? 'documented' : 'needs a doc comment') : '' }; }) : [],
    p3Celebrate: !!s.celebrate, p3CelebrateText: s.celebrate, onP3CelebrateClose: () => { s.celebrate = ''; ch(); },
    onP3Drift: () => { s.drift = D.endpointDrift(files); ch(); },
    p3HasDrift: !!s.drift, p3DriftText: s.drift ? `${s.drift.stale.length} documented endpoints have no route in code; ${s.drift.undocumented.length} routes are not in any doc.` : '',
    p3DriftRows: s.drift ? [...s.drift.stale.map((x) => ({ key: 's' + x.method + x.path, text: `Stale: ${x.method} ${x.path} (in ${x.doc})` })), ...s.drift.undocumented.slice(0, 20).map((x) => ({ key: 'u' + x.method + x.path, text: `Undocumented: ${x.method} ${x.path} (${x.file}:${x.line})` }))] : [],
    onP3Examples: () => run('Examples', async () => { let ts = null; try { const m = await loadModule('/vendor/typescript.js'); ts = m.default || m; } catch { ts = null; } s.examples = await D.brokenExamples(files, ts); return `${s.examples.checked} examples checked, ${s.examples.issues.length} do not parse`; }),
    p3HasExamples: !!s.examples, p3ExampleRows: s.examples ? s.examples.issues.map((x, i) => ({ key: String(i), text: `${x.doc}:${x.line} (${x.lang}): ${x.error}` })) : [],
    onP3ApiRef: () => { const md = D.apiReference(files, (project && project.name ? project.name + ' ' : '') + 'API reference'); if (!md) return c.flash('No HTTP routes found in the attached files'); c.addVersion(md, 'API reference from routes'); c.flash('API reference written from the routes in the code'); },
    onP3Changelog: () => run('Changelog', async () => { const log = await D.readReflog(project && project.handle ? project.handle : null, c.proj.files.map((f) => ({ path: f.path, text: f.text }))); if (!log) return 'Open a local folder that contains .git (or attach .git/logs/HEAD)'; const e = D.parseReflog(log); if (!e.length) return 'No commits in the reflog'; c.addVersion(D.changelogFrom(e), 'Changelog from git'); return `Changelog from ${e.length} commits`; }),
    p3IssuesRepo: s.issuesRepo, onP3IssuesRepo: (e: Ev) => { s.issuesRepo = e.target.value.trim(); ch(); },
    onP3Faq: () => run('Issues', async () => { if (!/^[\w.-]+\/[\w.-]+$/.test(s.issuesRepo)) return 'Enter owner/repo'; const r = await D.issuesContext(s.issuesRepo, s.token); c.input = c.input.replace(/\n\nQuestions people asked in [\s\S]*$/, '') + r.text; c.saveDraft(); return `${r.count} issues added as context; pick the FAQ type and write`; }),
    onP3FindPatches: () => { s.patches = D.patchesFrom(c.currentText(), c.proj.files.map((f) => ({ path: f.path, text: f.text }))); c.flash(s.patches.length ? `${s.patches.length} files would change` : 'No file blocks in the answer match the attached files'); ch(); },
    p3Patches: s.patches.map((p) => ({ key: p.path, text: `${p.path} · +${p.added} −${p.removed}`, onDiff: () => W.toCompare(p.before, p.after, p.path + ' (now)', p.path + ' (with doc comments)') })),
    p3HasPatches: s.patches.length > 0,
    onP3WritePatches: () => run('Write files', async () => {
      if (project && project.handle) { const done = await D.writePatches(project.handle, s.patches); return `${done.length} files written to ${project.handle.name}`; }
      try { const r = await writeToFolder(s.patches.map((p) => ({ path: p.path, text: p.after })) as AnyObj, true); return `${r.statuses.length} files written to ${r.folder}`; }
      catch { downloadBlob(base + '-doc-comments.zip', new Blob([zipBytes(s.patches.map((p) => ({ path: p.path, data: new TextEncoder().encode(p.after) }))) as BlobPart], { type: 'application/zip' })); return 'This browser cannot write folders: downloaded as a .zip'; }
    }),
    p3Batch: s.batch.map((b) => ({ key: b.path, text: b.path, status: b.status, fg: b.status === 'done' ? 'var(--e-green-ink, #0F7B3F)' : b.status === 'failed' ? 'var(--e-red-ink)' : 'var(--e-text-3)' })),
    p3HasBatch: s.batch.length > 0,
    onP3Batch: () => run('Per-file comments', async () => {
      const targets = (health ? health.files.filter((f) => f.pct < 100) : []).slice(0, 12).map((f) => files.find((x) => x.path === f.path)).filter(Boolean) as { path: string; text: string }[];
      if (!targets.length) return 'Every attached file is fully documented';
      s.batch = targets.map((t) => ({ path: t.path, status: 'queued' }));
      const out: string[] = [];
      for (const [i, t] of targets.entries()) {
        s.batch[i].status = 'writing'; ch();
        try {
          const r = await ask({ system: cfg.system({ ...c.opts, doc: 'comments' }, 'generate'), prompt: `Add doc comments to every exported or public declaration of this file. Return the whole file in one fenced block whose first line above the fence is its path.\n\n${t.path}\n\`\`\`\n${t.text.slice(0, 30000)}\n\`\`\``, maxTokens: 6000 });
          out.push(r.text); s.batch[i].status = 'done';
        } catch { s.batch[i].status = 'failed'; }
        ch();
      }
      const all = out.join('\n\n');
      c.addVersion(all, 'Doc comments, file by file');
      s.patches = D.patchesFrom(all, files);
      return `${s.batch.filter((b) => b.status === 'done').length} of ${targets.length} files commented; review the changes, then write them`;
    }),
    // wizard (DocForge): type → files → options → outline → write
    p3WizardOn: s.wizard > 0, onP3Wizard: () => { s.wizard = s.wizard ? 0 : 1; ch(); },
    p3WizardSteps: ['Type', 'Files', 'Options', 'Outline', 'Write'].map((l, i) => ({ key: l, label: `${i + 1}. ${l}`, ...chip(s.wizard === i + 1), onClick: () => { s.wizard = i + 1; ch(); } })),
    p3WizardText: ['', 'Pick the document type in the blue band above.', 'Attach or tick the files the document is about (the project picker).', 'Set the options under the input: audience, style, length.', 'Make an outline below, edit it, and keep "Follow the outline" on.', 'Press Write. Sections, comments and hand-offs are in the other tabs.'][s.wizard] || '',
    onP3WizardNext: () => { s.wizard = s.wizard >= 5 ? 0 : s.wizard + 1; if (s.wizard === 4) s.tab = 'plan'; ch(); },
  };
}

function pre(p: string, o: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  Object.entries(o).forEach(([k, v]) => (out[p + k[0].toUpperCase() + k.slice(1)] = v));
  return out;
}
