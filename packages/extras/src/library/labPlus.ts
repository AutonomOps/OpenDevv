/**
 * extras/library/labPlus.ts
 *
 * Prompt Lab's round-16 features, beside the original controller (promptLabController.ts):
 *   prompts    versions with a diff (File Compare), variables form, linter, tokens and cost per model, notes, author,
 *              model route, output format, example output, best version, folders, sort, select and export, share
 *              links, copy as system / user, send to Amplify / AI Coding / a chat product, Markdown and .zip in / out,
 *              storage migration and a quota guard
 *   tests      test cases (input → expected traits), run all on the connected model with an LLM judge, pass / fail
 *              table, run history, two models side by side, quality per version, improvements from failed tests
 *   experts    search, domain filter, zoom, keyboard moves, starter prompts, custom experts, edited system prompts,
 *              export
 *   builder    validation, compare two frameworks, when to use each, and three 2026 frameworks (context engineering,
 *              agent, eval) added to FRAMEWORKS
 */
import { ask, askJSON, NotConnectedError } from '../ai';
import { estimateTokens } from '../tokens';
import { MODEL_LABEL, costOf } from '../../../providers/src/pricing';
import { downloadBlob } from '../exporters';
import { zipFiles } from '../zip';
import { copyText, downloadText, openTool, sendToAICoding } from '../state';
import { COMPARE_HANDOFF_KEY } from '../compare/controller';
import { HANDOFF } from '../workspace/registry';
import { EXPERTS } from '../studio/create';
import { FRAMEWORKS, compose, type Framework } from './frameworks';
import { placeholders, fillPlaceholders, savePrompts, type SavedPrompt } from './prompts';

/* ───────────── three 2026 frameworks ───────────── */

const f = (key: string, label: string, hint: string, placeholder: string, long = false) => ({ key, label, hint, placeholder, long });
/** Added once to the shared list (Framework Builder and 1 Million Prompts both read FRAMEWORKS). */
export const NEW_FRAMEWORKS: Framework[] = [
  { id: 'context', name: 'Context engineering', expansion: 'Goal · Context · Constraints · Tools · Output · Checks', bestFor: 'Coding-agent and long-context work (2026 practice)', fields: [
    f('goal', 'Goal', 'The outcome, in one sentence', 'Add rate limiting to POST /login'), f('context', 'Context', 'Files, facts and current behaviour', 'server/routes/auth.ts handles login; no limits today', true),
    f('constraints', 'Constraints', 'Rules and limits', 'No new dependencies; keep the API'), f('tools', 'Tools', 'What the model may use', 'Read files, run npm test'),
    f('output', 'Output', 'Exact shape of the answer', 'A diff per file, then the test command'), f('checks', 'Checks', 'How the result is verified', 'Tests for 5 failed logins in a minute pass', true),
  ] },
  { id: 'agent', name: 'Agent brief', expansion: 'Mission · Tools · Plan · Stop conditions · Report', bestFor: 'Autonomous agents that act on their own', fields: [
    f('mission', 'Mission', 'What done looks like', 'Upgrade the app to React 19 with green tests', true), f('tools', 'Tools', 'Allowed tools and paths', 'Shell in the repo; edit files under src/ only'),
    f('plan', 'Plan', 'How to proceed', 'Inventory usages, upgrade, fix types, run tests after each step', true), f('stop', 'Stop conditions', 'When to stop and ask', 'A test fails twice, or a change touches auth'),
    f('report', 'Report', 'What to hand back', 'Summary of changes, commands run, open issues'),
  ] },
  { id: 'eval', name: 'Eval prompt', expansion: 'Task · Rubric · Examples · Scale · Verdict', bestFor: 'Grading answers (LLM-as-judge)', fields: [
    f('task', 'Task', 'What the answer had to do', 'Explain the bug and fix it', true), f('rubric', 'Rubric', 'What earns points', 'Finds the root cause; fix is minimal; test included', true),
    f('examples', 'Examples', 'A good and a bad answer', 'Good: … Bad: …', true), f('scale', 'Scale', 'Scores and their meaning', '0–5, 5 = all rubric points met'),
    f('verdict', 'Verdict', 'Output format', 'JSON {"score": n, "reasons": [...]}'),
  ] },
];
for (const fw of NEW_FRAMEWORKS) if (!FRAMEWORKS.some((x) => x.id === fw.id)) FRAMEWORKS.push(fw);

/** When each framework fits, one line each (Framework Builder's "When to use"). */
export const WHEN_TO_USE: Record<string, string> = {
  rtf: 'Quick everyday asks where you only need to fix who answers, what to do and the shape of the answer.',
  costar: 'Writing for people: announcements, docs, emails, where tone and audience decide quality.',
  risen: 'Multi-step technical work with constraints, such as migrations and refactors.',
  craft: 'A good default when you are unsure; it covers context, role, action, format and reader.',
  race: 'Short operational prompts: incident updates, quick fixes, status messages.',
  rice: 'Tasks where one example shows the pattern better than a description.',
  crispe: 'Exploring alternatives: headlines, names, designs, several variants at once.',
  bab: 'Persuasion and proposals: show the pain, the better state and the path.',
  context: 'Coding agents and long contexts: be explicit about files, tools and how the result is checked.',
  agent: 'Autonomous runs: define the mission, allowed tools, stop conditions and the report.',
  eval: 'Grading model answers consistently with a rubric and a fixed scale.',
};

/* ───────────── linter, tokens, cost ───────────── */

export interface LintIssue { id: string; text: string }

/** Common weaknesses of a prompt body. */
export function lintPrompt(body: string): LintIssue[] {
  const t = String(body || '');
  const out: LintIssue[] = [];
  if (!t.trim()) return [{ id: 'empty', text: 'The prompt is empty.' }];
  if (/\b(improve|make (it )?better|clean ?up|optimi[sz]e|fix (it|this)|enhance)\b/i.test(t) && !/\b(so that|until|measured|target|by \d|under \d|faster than)\b/i.test(t)) out.push({ id: 'vague', text: 'Vague verb (improve, optimise, fix it) without a target. Say what better means: a number, a test, a behaviour.' });
  if (!/\b(format|output|deliver|return|respond with|answer with|as a (table|list|diff|json)|markdown|json|diff|checklist|table)\b/i.test(t)) out.push({ id: 'format', text: 'No output format. Say what shape the answer takes (a diff, a table, JSON…).' });
  if (!/\[[^\]]{2,40}\]|```|context|files?:|code:/i.test(t)) out.push({ id: 'context', text: 'No context slot. Add a [placeholder] or a section for the code or facts the model needs.' });
  if (!/\b(must|do not|don't|never|only|keep|avoid|constraint|without)\b/i.test(t)) out.push({ id: 'constraints', text: 'No constraints. Add what must not change or what to avoid.' });
  if (/^\s*(it|this|that)\b/i.test(t)) out.push({ id: 'pronoun', text: 'Starts with "it / this": name the thing explicitly.' });
  if (estimateTokens(t) > 3000) out.push({ id: 'long', text: 'Very long for a reusable prompt; move project facts into placeholders.' });
  return out;
}

/** Input cost of one call per model class (USD at list prices), cheapest first. */
export function costTable(tokens: number, outTokens = 800): { model: string; label: string; cost: string }[] {
  return Object.entries(MODEL_LABEL as Record<string, string>)
    .map(([id, label]) => ({ id, label, c: costOf(id, tokens, outTokens) }))
    .filter((x): x is { id: string; label: string; c: number } => x.c != null)
    .sort((a, b) => a.c - b.c)
    .slice(0, 8)
    .map((x) => ({ model: x.id, label: x.label, cost: x.c < 0.01 ? '<$0.01' : '$' + x.c.toFixed(3) }));
}

/* ───────────── versions, tests, judge ───────────── */

const uid = () => Math.random().toString(36).slice(2, 10);

/** Keeps the previous body when it changes (newest first, 20 kept). */
export function withVersion(prev: SavedPrompt | undefined, next: SavedPrompt, note = ''): SavedPrompt {
  if (!prev || prev.body === next.body) return { ...next, versions: prev ? prev.versions : next.versions };
  return { ...next, versions: [{ at: prev.updatedAt, body: prev.body, note }, ...(prev.versions || [])].slice(0, 20) };
}

export interface JudgeResult { score: number; pass: boolean; reasons: string[] }

/** The judge: scores an answer 0–5 against the expected traits (one per line); passing is 4 or more. */
export async function judge(prompt: string, input: string, answer: string, expect: string, signal?: AbortSignal): Promise<JudgeResult> {
  const r = await askJSON<{ score: number; reasons: string[] }>({
    system: 'You grade answers from another model. Score 0–5: 5 = every expected trait is clearly present and nothing is wrong; 0 = none present or the answer is wrong. Be strict and brief.',
    prompt: `PROMPT:\n${prompt.slice(0, 6000)}\n\nINPUT:\n${input.slice(0, 3000)}\n\nANSWER:\n${answer.slice(0, 8000)}\n\nEXPECTED TRAITS (one per line):\n${expect}`,
    shape: '{"score": 0, "reasons": ["trait: met / missing"]}',
    maxTokens: 500,
    signal,
  });
  const score = Math.max(0, Math.min(5, Number(r.data && r.data.score) || 0));
  return { score, pass: score >= 4, reasons: Array.isArray(r.data && r.data.reasons) ? r.data.reasons.map(String).slice(0, 8) : [] };
}

/** Average judge score per version (the trend chart); `version` is the updatedAt the runs were made with. */
export function qualityTrend(p: SavedPrompt): { version: number; avg: number; n: number }[] {
  const by = new Map<number, number[]>();
  for (const r of p.runs || []) if (r.score != null) by.set(r.version, [...(by.get(r.version) || []), r.score]);
  return [...by.entries()].sort((a, b) => a[0] - b[0]).map(([version, s]) => ({ version, avg: Math.round((s.reduce((x, y) => x + y, 0) / s.length) * 10) / 10, n: s.length }));
}

/* ───────────── sharing and files ───────────── */

const b64url = (s: string) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s: string) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4))));

/** #prompt=… link payload (title, body, category, tags). */
export const shareLink = (p: SavedPrompt): string => location.href.split('#')[0] + '#prompt=' + b64url(JSON.stringify({ title: p.title, body: p.body, category: p.category, tags: p.tags, author: p.author || '' }));

/** The prompt in a share link, or null. */
export function readShare(hash: string): { title: string; body: string; category: string; tags: string[]; author: string } | null {
  const m = /[#&]prompt=([\w-]+)/.exec(hash || '');
  if (!m) return null;
  try {
    const j = JSON.parse(unb64(m[1]));
    return j && typeof j.title === 'string' && typeof j.body === 'string' ? { title: j.title, body: j.body, category: String(j.category || 'Coding'), tags: Array.isArray(j.tags) ? j.tags.map(String) : [], author: String(j.author || '') } : null;
  } catch {
    return null;
  }
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'prompt';

/** One Markdown file per prompt, with front matter (title, category, tags, author). */
export function toMarkdown(p: SavedPrompt): string {
  return ['---', `title: ${p.title.replace(/\n/g, ' ')}`, `category: ${p.category}`, `tags: [${p.tags.join(', ')}]`, ...(p.author ? [`author: ${p.author}`] : []), '---', '', p.body, ''].join('\n');
}

/** Reads Markdown prompt files: front matter when present, else the first heading or the file name as the title. */
export function fromMarkdown(name: string, text: string): { title: string; body: string; category: string; tags: string[]; author: string } {
  const fm = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text.replace(/\r/g, ''));
  const meta: Record<string, string> = {};
  if (fm) fm[1].split('\n').forEach((l) => { const i = l.indexOf(':'); if (i > 0) meta[l.slice(0, i).trim()] = l.slice(i + 1).trim(); });
  const body = (fm ? fm[2] : text).trim();
  const heading = /^#\s+(.+)$/m.exec(body);
  return { title: meta.title || (heading ? heading[1] : name.replace(/\.(md|markdown|txt)$/i, '')), body, category: meta.category || 'Coding', tags: (meta.tags || '').replace(/^\[|\]$/g, '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean), author: meta.author || '' };
}

/** All prompts (or a selection) as a .zip of Markdown files, one folder per category. */
export async function exportZip(list: SavedPrompt[], name = 'prompt-lab'): Promise<void> {
  const files = list.map((p) => ({ path: `${slug(p.folder || p.category)}/${slug(p.title)}.md`, text: toMarkdown(p) }));
  downloadBlob(`${name}.zip`, await zipFiles(files));
}

/** A team bundle: the prompts plus who shared them. */
export function teamBundle(list: SavedPrompt[], team: string, author: string): string {
  return JSON.stringify({ kind: 'opendevv.prompts.bundle', version: 2, team, author, exportedAt: new Date().toISOString(), prompts: list.map((p) => ({ ...p, author: p.author || author, runs: [] })) }, null, 2);
}

/* ───────────── storage: migration and quota ───────────── */

/** Fills the round-16 fields on prompts saved by earlier versions (nothing is lost). */
export function migratePrompts(list: SavedPrompt[]): { list: SavedPrompt[]; changed: number } {
  let changed = 0;
  const out = list.map((p) => {
    const tags = Array.isArray(p.tags) ? p.tags : String((p as unknown as { tags?: string }).tags || '').split(',').map((x) => x.trim()).filter(Boolean);
    // Earlier editor saves could write a new draft with an undefined id.
    // Restore its identity once so subsequent edits update the same entry.
    const fixed = { ...p, id: p.id || uid(), tags, uses: +p.uses || 0, favorite: !!p.favorite, source: p.source || 'lab', updatedAt: +p.updatedAt || Date.now(), createdAt: +p.createdAt || Date.now() } as SavedPrompt;
    if (JSON.stringify(fixed) !== JSON.stringify(p)) changed++;
    return fixed;
  });
  return { list: out, changed };
}

/** Saves, and when storage is full trims run history and old versions first (the prompts themselves are kept). */
export function saveGuarded(list: SavedPrompt[]): 'saved' | 'trimmed' | 'full' {
  const probe = (l: SavedPrompt[]) => { try { localStorage.setItem('opendevv.extras.prompts', JSON.stringify(l)); return true; } catch { return false; } };
  if (probe(list)) return 'saved';
  const lean = list.map((p) => ({ ...p, runs: (p.runs || []).slice(0, 3), versions: (p.versions || []).slice(0, 5) }));
  if (probe(lean)) return 'trimmed';
  savePrompts(lean);
  return 'full';
}

/* ───────────── actions shared by the drawer ───────────── */

export function promptToAmplify(p: SavedPrompt, values: Record<string, string> = {}): void {
  localStorage.setItem(HANDOFF.workflow, JSON.stringify({ name: p.title, instructions: fillPlaceholders(p.body, values), files: [], decorators: [], format: '', at: Date.now() }));
  openTool('amplify');
}

export function compareVersions(p: SavedPrompt, olderBody: string, olderAt: number): void {
  localStorage.setItem(COMPARE_HANDOFF_KEY, JSON.stringify({ left: olderBody, right: p.body, leftName: `${p.title} · ${new Date(olderAt).toLocaleString()}`, rightName: `${p.title} · current`, at: Date.now() }));
  openTool('compare');
}

/** System / user split: the role lines and rules go to the system prompt, the rest to the user prompt. */
export function splitPrompt(body: string): { system: string; user: string } {
  const lines = body.split('\n');
  const sys = lines.filter((l) => /^(you are|act as|role:|##\s*role|rules?:|- (never|always|do not|keep))/i.test(l.trim()));
  const user = lines.filter((l) => !sys.includes(l));
  return { system: sys.join('\n').trim() || 'You are a careful senior engineer.', user: user.join('\n').trim() };
}

/** Runs one prompt (filled) on a model and returns the answer and its cost. */
export async function runOnce(body: string, input: string, model: string, signal?: AbortSignal): Promise<{ text: string; model: string; ms: number; cost: number | null }> {
  const r = await ask({ system: 'Follow the instructions in the user message.', prompt: input.trim() ? `${body}\n\nINPUT:\n${input}` : body, maxTokens: 1400, model, signal });
  return { text: r.text, model: r.model, ms: r.ms, cost: r.cost };
}

/* ───────────── experts ───────────── */

export interface CustomExpert { id: string; label: string; blurb: string; system: string; domain: string; starters: string[] }

const EXPERTS_KEY = 'opendevv.extras.lab.experts';

export function loadCustomExperts(): { custom: CustomExpert[]; edits: Record<string, string> } {
  try {
    const j = JSON.parse(localStorage.getItem(EXPERTS_KEY) || 'null');
    return { custom: Array.isArray(j && j.custom) ? j.custom : [], edits: j && j.edits && typeof j.edits === 'object' ? j.edits : {} };
  } catch {
    return { custom: [], edits: {} };
  }
}

export function saveCustomExperts(v: { custom: CustomExpert[]; edits: Record<string, string> }): void {
  try { localStorage.setItem(EXPERTS_KEY, JSON.stringify(v)); } catch { /* quota */ }
}

/** Domain of a built-in expert, from its blurb and label. */
export function domainOf(e: { label: string; blurb: string }): string {
  const t = (e.label + ' ' + e.blurb).toLowerCase();
  if (/front|react|ui|design|access/.test(t)) return 'Frontend';
  if (/back|api|data model|scal/.test(t)) return 'Backend';
  if (/secur|threat|auth/.test(t)) return 'Security';
  if (/data|sql|analytic|ml|ai|machine/.test(t)) return 'Data and AI';
  if (/devops|cloud|infra|kubern|sre|reliab/.test(t)) return 'Infrastructure';
  if (/test|qa/.test(t)) return 'Testing';
  if (/product|manag|lead|architect/.test(t)) return 'Leadership';
  return 'Other';
}

/** Three starter prompts for an expert. */
export function startersFor(e: { label: string; blurb: string }): string[] {
  const area = e.blurb.split(',')[0] || e.label;
  return [`Review my ${area.toLowerCase()} approach in [paste code] and list the three biggest risks.`, `Plan how to ${/design|architect/i.test(e.label) ? 'design' : 'build'} [feature] with ${area.toLowerCase()} in mind. Give the steps and trade-offs.`, `Explain [concept] to a mid-level developer, with one example from ${area.toLowerCase()}.`];
}

export function allExperts(): { id: string; label: string; blurb: string; system: string; domain: string; starters: string[]; custom: boolean }[] {
  const { custom, edits } = loadCustomExperts();
  return [
    ...EXPERTS.map((e) => ({ id: e.id, label: e.label, blurb: e.blurb, system: edits[e.id] || e.system, domain: domainOf(e), starters: startersFor(e), custom: false })),
    ...custom.map((e) => ({ ...e, custom: true })),
  ];
}

export function exportExperts(): void {
  downloadText('opendevv-experts.json', JSON.stringify({ kind: 'opendevv.experts', version: 1, experts: allExperts() }, null, 2), 'application/json');
}

export { uid, placeholders, copyText, sendToAICoding, NotConnectedError, compose };
