/**
 * extras/studio/plus2.ts
 *
 * studioPlus2(ctl): round-16f additions to the Studio tools, as template values merged in ExtrasStudio.dc.html.
 *   every tool   model per tool, cost before running, own templates (search, edit, import / export), a second model
 *                side by side, dictation language / punctuation / run on pause, robot state
 *   CodeWhisper  code blocks with copy, local lint, syntax check, run JS in a worker, inline diff with accept / keep and
 *                save to a file or the folder, snippets with tags, follow-up thread, explain the diff of two snippets,
 *                OpenDevv-Graph context, Ask Code links (?symbol=&file=), how files connect, tests to the sandbox
 *   DocForge     stale README commands, broken links, @param / @returns issues, OpenAPI from Express routes,
 *                CODEOWNERS, a CI snippet, a docs-site .zip, README save, doc-health trend and change
 *   Blueprint    stats, contents, assumptions with accept / change, cross-document consistency, milestones and risk
 *                charts, DOCX export, user stories as GitHub issues, technical design to AI Coding
 */
import { ask } from '../ai';
import { estimateTokens } from '../tokens';
import { costOf } from '../../../providers/src/pricing';
import { resolveSettings } from '../ai';
import { copyText, downloadText, sendToAICoding } from '../state';
import { downloadBlob } from '../exporters';
import { zipFiles } from '../zip';
import { VoiceInput } from '../voice';
import { diffModel, merge } from '../compare/hunks';
import { graphFiles } from '../workspace/workflowTools';
import { kv } from '../../../workspaces/src/kv';
import { loadCloud } from '../../../workspaces/src/sources';
import { docHealth } from './docHealth';
import * as T from './plus2Tools';
import type { StudioController } from './controller';

type Ev = { target: { value: string } };
const B = (on: boolean) => ({ bg: on ? 'var(--e-text)' : 'var(--e-card)', fg: on ? 'var(--e-card)' : 'var(--e-text-2)' });

/** Per-controller state (kept outside the controller so it stays small). */
class Plus {
  tplName = '';
  tplQuery = '';
  tplEdit: string | null = null;
  abModel = '';
  abOut = '';
  abBusy = false;
  tone = 50;
  accepted = new Set<number>();
  diffOpen = false;
  runOut: { logs: string[]; error: string; ms: number } | null = null;
  snipName = '';
  snipTags = '';
  snipQuery = '';
  thread: { q: string; a: string }[] = [];
  threadQ = '';
  diffA = '';
  diffB = '';
  graphOn = false;
  threshold = 80;
  doneAt = 0;
  lastBusy = false;
  constructor(readonly c: StudioController) {
    // Ask Code links: ?symbol=name&file=path prefill CodeWhisper.
    try {
      const q = new URLSearchParams(location.search);
      const sym = q.get('symbol');
      if (sym && (c.featureId === 'whisper' || c.featureId === 'codewhisper')) {
        const file = q.get('file') || '';
        c.input = `Explain ${sym}${file ? ` in ${file}` : ''}: what it does, who calls it and what could break if it changes.`;
        if (file) setTimeout(() => { if (c.proj.project && c.proj.project.files.some((f) => f.path === file)) { c.proj.selected.add(file); c.changedNow(); } }, 800);
      }
    } catch { /* no URL */ }
  }
}
const STATE = new WeakMap<StudioController, Plus>();
const plus = (c: StudioController) => { let p = STATE.get(c); if (!p) { p = new Plus(c); STATE.set(c, p); } return p; };
const modelKey = (id: string) => `opendevv.extras.${id}.model`;
const trendKey = 'opendevv.extras.docforge.trend';

/** Minimal .docx (WordprocessingML) from Markdown: headings, bullets and paragraphs. */
function docx(md: string): Blob {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const paras = md.split('\n').filter((l) => !/^```/.test(l)).map((l) => {
    const h = /^(#{1,3})\s+(.+)$/.exec(l);
    if (h) return `<w:p><w:pPr><w:pStyle w:val="Heading${h[1].length}"/></w:pPr><w:r><w:rPr><w:b/><w:sz w:val="${36 - h[1].length * 4}"/></w:rPr><w:t xml:space="preserve">${esc(h[2])}</w:t></w:r></w:p>`;
    const b = /^\s*[-*]\s+(.+)$/.exec(l);
    return `<w:p><w:r><w:t xml:space="preserve">${esc(b ? '• ' + b[1] : l).replace(/\*\*/g, '')}</w:t></w:r></w:p>`;
  }).join('');
  return zipFiles([
    { path: '[Content_Types].xml', text: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>' },
    { path: '_rels/.rels', text: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>' },
    { path: 'word/document.xml', text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paras}</w:body></w:document>` },
  ]);
}

async function saveAs(name: string, text: string): Promise<string> {
  const w = window as unknown as { showSaveFilePicker?: (o: unknown) => Promise<{ createWritable: () => Promise<{ write: (d: string) => Promise<void>; close: () => Promise<void> }> }> };
  if (!w.showSaveFilePicker) { downloadText(name, text); return 'Downloaded (this browser cannot write files directly)'; }
  try { const h = await w.showSaveFilePicker({ suggestedName: name }); const s = await h.createWritable(); await s.write(text); await s.close(); return `Saved ${name}`; } catch (e) { return (e as Error).name === 'AbortError' ? '' : 'Could not save: ' + String((e as Error).message || e); }
}

export function studioPlus2(c: StudioController) {
  const x = plus(c);
  const id = c.featureId;
  const changed = () => c.changedNow();
  const out = c.currentText ? c.currentText() : '';
  const files = c.proj.files || [];
  const project = c.proj.project;
  // robot state: running while busy, done for 2.5 s after a run
  if (x.lastBusy && !c.busy) x.doneAt = Date.now();
  x.lastBusy = c.busy;
  const hero = c.busy ? 'running' : Date.now() - x.doneAt < 2500 ? 'done' : 'idle';
  const settings = resolveSettings();
  const model = localStorage.getItem(modelKey(id)) || '';
  const inTok = estimateTokens(c.input) + files.reduce((n, f) => n + f.tokens, 0);
  const cost = costOf(model || (settings ? settings.model : ''), inTok, 1500);
  const tpls = T.loadTemplates(id).filter((t) => !x.tplQuery.trim() || `${t.name} ${t.text}`.toLowerCase().includes(x.tplQuery.trim().toLowerCase()));
  const blocks = T.codeBlocks(out);
  const first = blocks[0];
  const base = files[0] ? files[0].text : c.input;
  const dm = first && base && first.code.trim() !== base.trim() ? diffModel(base, first.code) : null;
  const snippets = T.loadSnippets().filter((s) => !x.snipQuery.trim() || `${s.name} ${s.tags.join(' ')} ${s.code}`.toLowerCase().includes(x.snipQuery.trim().toLowerCase()));
  const projFiles = project ? project.files.map((f) => ({ path: f.path, text: f.text })) : [];
  const checks = id === 'docforge' && projFiles.length ? [...T.staleCommands(projFiles), ...T.brokenLinks(projFiles), ...T.jsdocIssues(projFiles)] : [];
  const health = id === 'docforge' && projFiles.length ? docHealth(projFiles) : null;
  let trend: { at: number; pct: number }[] = [];
  if (health && project) {
    try {
      const all = JSON.parse(localStorage.getItem(trendKey) || '{}');
      const k = project.name;
      trend = all[k] || [];
      const pct = Math.round((health as unknown as { pct?: number; percent?: number }).pct ?? (health as unknown as { percent?: number }).percent ?? 0);
      if (!trend.length || trend[trend.length - 1].pct !== pct) { trend = [...trend, { at: Date.now(), pct }].slice(-20); all[k] = trend; localStorage.setItem(trendKey, JSON.stringify(all)); }
    } catch { /* storage */ }
  }
  const docs = id === 'blueprint' || id === 'docforge' ? (c as unknown as { suite?: { docs: { label: string; text: string }[] } }).suite?.docs?.filter((d) => d.text) || [] : [];
  const stats = out ? T.docStats(out) : null;
  const ms = id === 'blueprint' ? T.milestones(out) : [];
  const rk = id === 'blueprint' ? T.risks(out) : [];
  const stories = id === 'blueprint' ? [...out.matchAll(/^\s*[-*\d.]+\s*(As an? [^,]+, I want [^\n]+)$/gim)].map((m) => m[1]).slice(0, 12) : [];
  return {
    p2Hero: hero,
    p2Model: model,
    onP2Model: (e: Ev) => { try { localStorage.setItem(modelKey(id), e.target.value); } catch { /* quota */ } changed(); },
    p2ModelHint: model ? `Runs on ${model}` : settings ? `Runs on the connected model (${settings.model})` : 'No model connected',
    p2Cost: `~${inTok.toLocaleString('en-US')} input tokens${cost != null ? ` · about $${cost.toFixed(4)} per run` : ''}`,
    /* templates */
    p2Tpls: tpls.map((t) => ({ key: t.id, name: t.name, first: t.text.split('\n')[0].slice(0, 90), editing: x.tplEdit === t.id, onUse: () => { c.input = t.text; changed(); }, onEdit: () => { x.tplEdit = t.id; x.tplName = t.name; changed(); }, onDelete: () => { T.saveTemplates(id, T.loadTemplates(id).filter((y) => y.id !== t.id)); changed(); } })),
    p2HasTpls: tpls.length > 0,
    p2TplName: x.tplName, onP2TplName: (e: Ev) => { x.tplName = e.target.value; changed(); },
    p2TplQuery: x.tplQuery, onP2TplQuery: (e: Ev) => { x.tplQuery = e.target.value; changed(); },
    onP2TplSave: () => { const name = x.tplName.trim() || c.input.trim().split('\n')[0].slice(0, 40); if (!c.input.trim()) return c.flash('Write the input first; it becomes the template.'); const list = T.loadTemplates(id); T.saveTemplates(id, x.tplEdit ? list.map((t) => (t.id === x.tplEdit ? { ...t, name, text: c.input } : t)) : [{ id: T.uid(), name, text: c.input, at: Date.now() }, ...list]); x.tplEdit = null; x.tplName = ''; c.flash('Template saved'); },
    onP2TplExport: () => downloadText(`${id}-templates.json`, JSON.stringify({ kind: 'opendevv.templates', tool: id, templates: T.loadTemplates(id) }, null, 2), 'application/json'),
    onP2TplImport: async (e: { target: { files: FileList | null; value: string } }) => { const f = e.target.files && e.target.files[0]; if (!f) return; try { const items = T.parseTemplates(await f.text()); T.saveTemplates(id, [...items, ...T.loadTemplates(id)]); c.flash(`Imported ${items.length} templates`); } catch (err) { c.flash(String((err as Error).message || err)); } e.target.value = ''; },
    /* tone (What's on Your Mind) */
    p2IsMind: id === 'mind',
    p2Tone: String(x.tone), p2ToneLabel: x.tone < 34 ? 'Formal' : x.tone > 66 ? 'Casual' : 'Neutral',
    onP2Tone: (e: Ev) => { x.tone = +e.target.value; const want = x.tone < 34 ? /formal|professional/i : x.tone > 66 ? /casual|friendly/i : /neutral|clear/i; const opt = c.cfg.options?.find((o) => /tone/i.test(o.id)); const ch = opt?.choices.find((ch2) => want.test(ch2.label) || want.test(ch2.id)); if (opt && ch) c.setOpt(opt.id, ch.id); changed(); },
    /* second model */
    p2AbModel: x.abModel, onP2AbModel: (e: Ev) => { x.abModel = e.target.value; changed(); },
    onP2Ab: async () => { if (!c.lastSent || x.abBusy) return c.flash('Run the tool once; the same request then goes to the second model.'); x.abBusy = true; x.abOut = ''; changed(); try { const r = await ask({ system: c.lastSent.system, prompt: c.lastSent.prompt, maxTokens: 2000, model: x.abModel }); x.abOut = `**${r.model}** · ${(r.ms / 1000).toFixed(1)}s${r.cost != null ? ` · $${r.cost.toFixed(4)}` : ''}\n\n${r.text}`; } catch (err) { x.abOut = 'Error: ' + String((err as Error).message || err); } x.abBusy = false; changed(); },
    p2AbOut: x.abOut, p2HasAb: !!x.abOut || x.abBusy,
    /* dictation */
    p2VoiceLang: VoiceInput.lang, onP2VoiceLang: (e: Ev) => { VoiceInput.lang = e.target.value; changed(); },
    p2VoiceLangs: [['', 'Browser language'], ['en-US', 'English (US)'], ['en-GB', 'English (UK)'], ['es-ES', 'Spanish'], ['de-DE', 'German'], ['fr-FR', 'French'], ['pt-BR', 'Portuguese'], ['it-IT', 'Italian'], ['nl-NL', 'Dutch'], ['ja-JP', 'Japanese'], ['hi-IN', 'Hindi']].map(([k, l]) => ({ key: k || 'auto', value: k, label: l })),
    p2Punct: VoiceInput.punctuate, onP2Punct: () => { VoiceInput.punctuate = !VoiceInput.punctuate; changed(); },
    p2PauseRun: !!VoiceInput.onPause, onP2PauseRun: () => { VoiceInput.onPause = VoiceInput.onPause ? null : () => { if (c.input.trim() && !c.busy) c.run(c.action); }; changed(); },
    /* CodeWhisper */
    p2IsCode: (id === 'whisper' || id === 'codewhisper'),
    p2Blocks: blocks.map((b, i) => { const lint = T.lintCode(b.code, b.lang); const syn = /js|ts|javascript|typescript/i.test(b.lang) ? T.syntaxCheck(b.code, b.lang) : ''; return { key: String(i), lang: b.lang, lines: `${b.code.split('\n').length} lines`, lint: [...lint, ...(syn ? [`Syntax: ${syn}`] : [])].join(' · ') || 'No local issues found', lintFg: lint.length || syn ? 'var(--e-amber-ink)' : 'var(--e-green-ink)', canRun: /^(js|javascript|mjs)$/i.test(b.lang), onCopy: async () => c.flash((await copyText(b.code)) ? `Copied block ${i + 1}` : 'Clipboard blocked'), onRun: async () => { x.runOut = await T.runInWorker(b.code); changed(); } }; }),
    p2HasBlocks: blocks.length > 0,
    p2RunOut: x.runOut ? (x.runOut.error ? `Error: ${x.runOut.error}\n` : '') + x.runOut.logs.join('\n') + `\n(${x.runOut.ms} ms)` : '', p2HasRun: !!x.runOut,
    p2HasDiff: !!dm && dm.hunks.length > 0,
    p2DiffOpen: x.diffOpen, onP2Diff: () => { x.diffOpen = !x.diffOpen; changed(); },
    p2DiffTitle: dm ? `${files[0] ? files[0].path : 'Your input'} → the answer's code: ${dm.hunks.length} change${dm.hunks.length === 1 ? '' : 's'} (+${dm.add} −${dm.del})` : '',
    p2Hunks: dm ? dm.hunks.map((h) => { const e = dm.entries.find((en) => en.kind === 'chg' && en.id === h.id) as { dels: number[]; adds: number[] } | undefined; const on = x.accepted.has(h.id); return { key: String(h.id), label: `Lines ${h.bStart}–${h.bStart + Math.max(0, h.add - 1)}`, del: e ? e.dels.map((i) => '- ' + dm.A[i]).join('\n') : '', add: e ? e.adds.map((i) => '+ ' + dm.B[i]).join('\n') : '', accepted: on, label2: on ? 'Accepted ✓' : 'Accept', ...B(on), onToggle: () => { if (on) x.accepted.delete(h.id); else x.accepted.add(h.id); changed(); } }; }) : [],
    onP2AcceptAll: () => { if (dm) dm.hunks.forEach((h) => x.accepted.add(h.id)); changed(); },
    onP2CopyMerged: async () => { if (dm) c.flash((await copyText(merge(dm, x.accepted))) ? 'Merged code copied' : 'Clipboard blocked'); },
    onP2SaveMerged: async () => { if (!dm) return; const name = files[0] ? files[0].path.split('/').pop() || 'file.txt' : 'code.txt'; const r = await saveAs(name, merge(dm, x.accepted)); if (r) c.flash(r); },
    onP2WriteFolder: async () => { const h = project && (project as unknown as { handle?: FileSystemDirectoryHandle }).handle; if (!dm || !files[0] || !h) return c.flash('Open a local folder in the file picker to write the file in place.'); try { let dir = h; const parts = files[0].path.split('/'); for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p); const fh = await dir.getFileHandle(parts[parts.length - 1]); const w = await (fh as unknown as { createWritable: () => Promise<{ write: (d: string) => Promise<void>; close: () => Promise<void> }> }).createWritable(); await w.write(merge(dm, x.accepted)); await w.close(); c.flash(`Wrote ${files[0].path}`); } catch (err) { c.flash('Could not write: ' + String((err as Error).message || err)); } },
    p2SnipName: x.snipName, onP2SnipName: (e: Ev) => { x.snipName = e.target.value; changed(); },
    p2SnipTags: x.snipTags, onP2SnipTags: (e: Ev) => { x.snipTags = e.target.value; changed(); },
    p2SnipQuery: x.snipQuery, onP2SnipQuery: (e: Ev) => { x.snipQuery = e.target.value; changed(); },
    onP2SnipSave: () => { if (!c.input.trim()) return c.flash('Paste code first.'); T.saveSnippets([{ id: T.uid(), name: x.snipName.trim() || c.input.trim().split('\n')[0].slice(0, 40), code: c.input, tags: x.snipTags.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean), at: Date.now() }, ...T.loadSnippets()].slice(0, 200)); x.snipName = ''; x.snipTags = ''; c.flash('Snippet saved'); },
    p2Snippets: snippets.slice(0, 30).map((s) => ({ key: s.id, name: s.name, tags: s.tags.map((t) => '#' + t).join(' '), onInsert: () => { c.input = s.code; changed(); }, onDelete: () => { T.saveSnippets(T.loadSnippets().filter((y) => y.id !== s.id)); changed(); } })),
    p2HasSnippets: snippets.length > 0,
    p2Thread: x.thread.map((t, i) => ({ key: String(i), q: t.q, a: t.a || '…' })), p2HasThread: x.thread.length > 0,
    p2ThreadQ: x.threadQ, onP2ThreadQ: (e: Ev) => { x.threadQ = e.target.value; changed(); },
    onP2Ask: async () => { const q = x.threadQ.trim(); if (!q) return; x.thread.push({ q, a: '' }); x.threadQ = ''; changed(); try { const r = await ask({ system: 'You are pairing on this code. Answer the follow-up briefly and concretely, with code when it helps.', prompt: `CODE:\n${c.input.slice(0, 20000)}\n\nEARLIER ANSWER:\n${out.slice(0, 6000)}\n\n${x.thread.slice(0, -1).map((t) => `Q: ${t.q}\nA: ${t.a}`).join('\n\n')}\n\nQ: ${q}`, maxTokens: 1200, model: model || undefined }); x.thread[x.thread.length - 1].a = r.text; } catch (err) { x.thread[x.thread.length - 1].a = 'Error: ' + String((err as Error).message || err); } changed(); },
    p2DiffA: x.diffA, onP2DiffA: (e: Ev) => { x.diffA = e.target.value; changed(); },
    p2DiffB: x.diffB, onP2DiffB: (e: Ev) => { x.diffB = e.target.value; changed(); },
    onP2ExplainDiff: () => { if (!x.diffA.trim() || !x.diffB.trim()) return c.flash('Paste both snippets.'); const m = diffModel(x.diffA, x.diffB); c.input = `Explain what changed between these two versions and why it matters (${m.hunks.length} changes):\n\nBEFORE:\n\`\`\`\n${x.diffA}\n\`\`\`\n\nAFTER:\n\`\`\`\n${x.diffB}\n\`\`\``; c.run(c.cfg.actions[0].id); },
    p2GraphOn: x.graphOn,
    onP2Graph: () => { x.graphOn = !x.graphOn; c.contextHook = x.graphOn ? async () => { const p = c.proj.project; if (!p || !files.length) return null; const parts: string[] = []; for (const f of files.slice(0, 3)) { try { const g = await graphFiles(p, 'related to ' + f.path); if (g.files.length) parts.push(`${f.path} is connected to: ${g.files.filter((y) => y !== f.path).join(', ')}`); } catch { /* not indexable */ } } return parts.length ? { text: 'OpenDevv-Graph context (imports, callers, tests):\n' + parts.join('\n') } : null; } : null; changed(); },
    onP2Connect: () => { if (files.length < 2) return c.flash('Attach two or more files.'); c.input = `Explain how these ${files.length} files connect: who calls whom, which data flows between them, and where a change in one breaks another.`; c.run(c.cfg.actions[0].id); },
    onP2TestsToSandbox: async () => { if (!blocks.length) return c.flash('No code blocks in the answer.'); try { const list = ((await kv.get('workspaces')) || []) as { id: string; kind: string }[]; const rec = list.find((w) => w.kind === 'cloud'); if (!rec) return c.flash('No OpenDevv sandbox yet. Open AI Coding once.'); const ws = (await loadCloud(rec.id)) as { write?: (p: string, t: string) => Promise<void> } | null; if (!ws || !ws.write) return c.flash('The sandbox cannot be written from here.'); let n = 0; for (const [i, b] of blocks.entries()) { await ws.write(`tests/codewhisper-${i + 1}.${/py/.test(b.lang) ? 'py' : /ts/.test(b.lang) ? 'test.ts' : 'test.js'}`, b.code); n++; } c.flash(`Saved ${n} test file${n === 1 ? '' : 's'} in the sandbox (open TestPilot → OpenDevv sandbox)`); } catch (err) { c.flash(String((err as Error).message || err)); } },
    /* DocForge */
    p2IsDoc: id === 'docforge',
    p2Checks: checks.slice(0, 40).map((k, i) => ({ key: String(i), kind: k.kind, file: k.file, text: k.text })), p2HasChecks: checks.length > 0, p2ChecksLine: projFiles.length ? `${checks.length} doc issue${checks.length === 1 ? '' : 's'} found locally` : 'Pick project files to check the docs',
    onP2OpenApi: () => downloadText('openapi.yaml', T.openApiFromExpress(projFiles, project ? project.name : 'API'), 'text/yaml'),
    onP2Owners: () => downloadText('CODEOWNERS', T.codeowners(projFiles)),
    p2Thresholds: [60, 80, 100].map((n) => ({ key: String(n), label: n + '%', ...B(x.threshold === n), onClick: () => { x.threshold = n; changed(); } })),
    onP2Ci: async () => c.flash((await copyText(T.healthCi(x.threshold))) ? 'GitHub Action copied' : 'Clipboard blocked'),
    onP2Site: () => { const list = docs.length ? docs : out ? [{ label: ((c.cfg as unknown as { title?: string; label?: string }).title || (c.cfg as unknown as { label?: string }).label) || 'Document', text: out }] : []; if (!list.length) return c.flash('Write a document first.'); downloadBlob('docs-site.zip', zipFiles(T.docsSite(list, project ? project.name : 'Docs'))); },
    onP2SaveReadme: async () => { if (!out) return; const r = await saveAs('README.md', out); if (r) c.flash(r); },
    p2Trend: trend.map((t, i) => ({ key: String(t.at) + i, h: Math.max(3, Math.round(t.pct * 0.5)) + 'px', title: `${new Date(t.at).toLocaleString()}: ${t.pct}%` })), p2HasTrend: trend.length > 1,
    p2TrendLine: trend.length > 1 ? `Doc coverage ${trend[trend.length - 1].pct}% (${trend[trend.length - 1].pct - trend[trend.length - 2].pct >= 0 ? '+' : ''}${trend[trend.length - 1].pct - trend[trend.length - 2].pct} since the last check)` : '',
    /* Blueprint and documents */
    p2IsBlue: id === 'blueprint',
    p2Stats: stats ? `${stats.words.toLocaleString('en-US')} words · ${stats.minutes} min read · ${stats.headings} headings${stats.grade ? ' · ' + stats.grade : ''}` : '', p2HasStats: !!stats,
    p2Toc: out ? T.toc(out).map((h, i) => ({ key: String(i), text: h.text, pad: (h.level - 1) * 12 + 'px' })) : [], p2HasToc: !!out && T.toc(out).length > 2,
    p2Assumptions: T.assumptions(out).map((a, i) => ({ key: String(i), text: a, onAccept: () => c.flash('Kept'), onChange: () => c.refine(`Change this assumption and update the document accordingly: "${a}". Ask me what to change it to only if it is unclear; otherwise choose the safer option and say so.`, 'Change an assumption') })),
    p2HasAssumptions: T.assumptions(out).length > 0,
    p2Consistency: T.consistency(docs).map((t, i) => ({ key: String(i), text: t })), p2HasConsistency: docs.length > 1 && T.consistency(docs).length > 0, p2ConsistentOk: docs.length > 1 && T.consistency(docs).length === 0,
    p2Milestones: ms.map((m2, i) => ({ key: String(i), name: m2.name, when: m2.when, left: Math.round((i / Math.max(1, ms.length - 1)) * 90) + '%' })), p2HasMilestones: ms.length > 1,
    p2Risks: rk.map((r, i) => ({ key: String(i), risk: r.risk, left: (r.likelihood - 1) * 33 + 8 + '%', bottom: (r.impact - 1) * 33 + 8 + '%', bg: r.likelihood * r.impact >= 6 ? 'var(--e-red)' : r.likelihood * r.impact >= 3 ? 'var(--e-amber)' : 'var(--e-green)' })), p2HasRisks: rk.length > 0,
    onP2Docx: () => { if (out) downloadBlob(`${(((c.cfg as unknown as { title?: string; label?: string }).title || (c.cfg as unknown as { label?: string }).label) || 'document').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.docx`, docx(out)); },
    p2Stories: stories.map((s, i) => ({ key: String(i), text: s, href: `https://github.com/new/issue?title=${encodeURIComponent(s.slice(0, 120))}` })), p2HasStories: stories.length > 0,
    onP2PlanTask: () => { if (out) sendToAICoding(`Plan mode: read this technical design and propose the implementation plan as small, verifiable steps before writing code.\n\n${out.slice(0, 30000)}`); },
  };
}
