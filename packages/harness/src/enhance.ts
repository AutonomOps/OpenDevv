/**
 * OpenDevv-v0/engine/enhance.ts
 *
 * The ten harness enhancements from docs/10-kickass-enhancements-to-improve-ai-coding-via-web-harness.md, as small,
 * independent helpers the harness strategy (strategies/harness.ts) calls between its phases. Every one can be switched
 * off in Settings → Harness enhancements; anything not switched off is on (settings.enh[id] === false means off).
 *
 *   1 receipt        RECEIPT.md: criteria with pass/fail, gates, verify runs, checks, scores, risk, rules, model, tokens,
 *                    cost, time
 *   2 gates          syntax / JSON / HTML / CSS checks and placeholder text on changed files + preview console errors,
 *                    before the evaluator
 *   3 contractTests  each criterion carries a runnable preview check, executed after every build round
 *   4 risk           blast-radius score of the change; high risk adds a security lens to the evaluator
 *   5 rules          AGENTS.md / CLAUDE.md / .cursorrules rules checked by the evaluator, violations remembered
 *   6 router         fix rounds on the provider's faster model, escalating back after a failed routed round
 *   7 reask          one automatic repair round when the last round fails, instead of a human re-ask
 *   8 drift          spec fidelity per round; missing or broken features become repair items
 *   9 stacked        one commit per area when shipping (workspace/github.ts)
 *  10 trust          per-project reliability by area, kept in localStorage and shown in Settings
 */

import { parse } from 'acorn';
import { flatRate } from '../../providers/src/providers';
import { exitText, redactSecrets, seconds } from './verify/digest';
import { placeholderIssue } from './verify/placeholders';
import { isMissingLine } from './tools/previewReport';
import type { VerifyResult } from './verify/run';

export type EnhId = 'receipt' | 'gates' | 'contractTests' | 'risk' | 'rules' | 'router' | 'reask' | 'drift' | 'stacked' | 'trust';

export const ENHANCEMENTS: { id: EnhId; n: number; label: string; blurb: string }[] = [
  { id: 'receipt', n: 1, label: 'Evidence receipt', blurb: 'Writes RECEIPT.md (criteria, checks, scores, risk, model, cost, time) and uses it as the PR description' },
  { id: 'gates', n: 2, label: 'Deterministic gates', blurb: 'Syntax, JSON, HTML, CSS, placeholder text and console checks run before the evaluator; failures go straight back to the generator' },
  { id: 'contractTests', n: 3, label: 'Contracts that compile to checks', blurb: 'Every criterion gets a runnable preview check, executed after each build round' },
  { id: 'risk', n: 4, label: 'Risk-tiered review', blurb: 'Scores the blast radius of each change; high risk adds a security pass' },
  { id: 'rules', n: 5, label: 'Rule adherence', blurb: 'Rules from AGENTS.md, CLAUDE.md and .cursorrules are checked on every change; broken ones are remembered' },
  { id: 'router', n: 6, label: 'Model router', blurb: 'Fix rounds run on the faster model of your provider and escalate back when they fail' },
  { id: 'reask', n: 7, label: 'Auto-repair instead of re-asks', blurb: 'One extra repair round when the last round fails, so you do not have to ask again' },
  { id: 'drift', n: 8, label: 'Drift guard', blurb: 'Checks every spec feature after each round; missing or broken ones become repair items' },
  { id: 'stacked', n: 9, label: 'Stacked commits', blurb: 'Ship makes one commit per area (config, data, server, client, tests, docs)' },
  { id: 'trust', n: 10, label: 'Trust telemetry', blurb: 'Tracks pass rate, gate failures and rounds per project area' },
];

/** True unless the user switched the enhancement off. */
export const enhOn = (s: any, id: EnhId): boolean => !(s && s.enh && s.enh[id] === false);

/* ───────────── 2 · gates ───────────── */

export interface GateIssue { file: string; kind: string; message: string }

/** Parse the actual source without executing it or relaxing the application's CSP. */
function parseScript(code: string, sourceType: 'module' | 'script' = 'module'): string | null {
  try {
    parse(code, { ecmaVersion: 'latest', sourceType, allowHashBang: true });
    return null;
  } catch (e: any) {
    return String((e && e.message) || e);
  }
}

/**
 * Static gates on the changed files, plus preview console errors when the workspace has a page. `request` is the
 * person's request: placeholder text it names ("a coming soon page") is wanted, not unfinished work. `since` is the
 * workspace as the run found it (Workspace.snapshot() when the run started): placeholder text is judged against it.
 * `placeholders: 'note'` lists placeholder text under `notices` instead of `issues`: a strategy gives it one fix round
 * in a run, and after that, or when no round can follow, it is reported and never the reason the run fails.
 */
export async function runGates(
  ws: any,
  tools: any[],
  { request = '', since, placeholders = 'fail' }: { request?: string; since?: Map<string, string | null>; placeholders?: 'fail' | 'note' } = {},
): Promise<{ issues: GateIssue[]; checked: number; consoleErrors: string[]; notices: GateIssue[] }> {
  const records: any[] = (typeof ws.changes === 'function' ? ws.changes() : []).filter((c: any) => c.status !== 'deleted');
  const changed: string[] = records.map((c: any) => c.path);
  // A change's `before` is the file as the workspace opened. Placeholder text an earlier run added since, the person
  // asked for in that run, so the text at the start of this run counts as before. A file the snapshot leaves out was
  // not written before this run started, so it was still as `before` has it.
  const before = new Map<string, string | null>(
    records.map((c: any) => [c.path, since?.has(c.path) ? (since.get(c.path) ?? null) : typeof c.before === 'string' ? c.before : null]),
  );
  const issues: GateIssue[] = [];
  const notices: GateIssue[] = [];
  let checked = 0;
  if (changed.length > 60) issues.push({ file: '(workspace)', kind: 'coverage', message: 'More than 60 files changed. Review the remaining files separately.' });
  for (const path of changed.slice(0, 60)) {
    let text = '';
    try { text = String((await ws.read(path)) ?? ''); }
    catch (error) {
      issues.push({ file: path, kind: 'read', message: error.message || 'Cannot inspect the changed file.' });
      continue;
    }
    if (/\.json$/i.test(path)) {
      checked++;
      try { JSON.parse(text); } catch (e: any) { issues.push({ file: path, kind: 'json', message: e.message }); }
    } else if (/\.(m?js|cjs)$/i.test(path)) {
      checked++;
      const err = parseScript(text, /\.cjs$/i.test(path) ? 'script' : 'module');
      if (err) issues.push({ file: path, kind: 'syntax', message: err });
    } else if (/\.html?$/i.test(path)) {
      checked++;
      const scripts = [...text.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
      scripts.forEach(([, attrs, code], i) => {
        const type = attrs.match(/\btype\s*=\s*["']?([^"'\s>]+)/i)?.[1].toLowerCase();
        if (/\bsrc\s*=/i.test(attrs) || (type && !['module', 'application/javascript', 'text/javascript'].includes(type))) return;
        const err = parseScript(code, type === 'module' ? 'module' : 'script');
        if (err) issues.push({ file: path, kind: 'syntax', message: `inline script ${i + 1}: ${err}` });
      });
      const open = (text.match(/<(div|section|main|ul|ol|form|table|button|nav|header|footer)\b/gi) || []).length;
      const close = (text.match(/<\/(div|section|main|ul|ol|form|table|button|nav|header|footer)>/gi) || []).length;
      if (open - close > 2) issues.push({ file: path, kind: 'html', message: `${open - close} container elements are never closed` });
    } else if (/\.css$/i.test(path)) {
      checked++;
      const bal = (text.match(/\{/g) || []).length - (text.match(/\}/g) || []).length;
      if (bal !== 0) issues.push({ file: path, kind: 'css', message: `unbalanced braces (${bal > 0 ? bal + ' unclosed' : -bal + ' extra'})` });
    }
    // Placeholder text a person would see ("Working on it...", "Coming soon") that the change added: unfinished work.
    const placeholder = placeholderIssue(path, text, before.get(path) ?? null, request);
    if (placeholder) (placeholders === 'note' ? notices : issues).push({ file: path, kind: 'placeholder', message: placeholder });
  }
  // Console errors from the running preview (the same check the evaluator would start with), and apart from them the
  // linked files missing from the workspace, which have their own slots: they never crowd out the page's errors.
  const consoleErrors: string[] = [];
  const missingFiles: string[] = [];
  const probe = tools.find((t) => t && t.name === 'check_preview');
  if (probe && changed.some((p) => /\.(html?|m?js|css|jsx?|tsx?)$/i.test(p))) {
    try {
      const raw = await probe.run({}, 'evaluator');
      const result = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (result?.loaded !== true) consoleErrors.push('Preview did not finish loading.');
      if (!result?.snapshot || result.snapshot.error) consoleErrors.push(result?.snapshot?.error || 'Preview snapshot unavailable.');
      if (!Array.isArray(result?.errors)) consoleErrors.push('Preview did not provide console diagnostics.');
      else for (const error of result.errors) (isMissingLine(error) ? missingFiles : consoleErrors).push(String(error).slice(0, 240));
    } catch (error) {
      if (error.aborted) throw error;
      consoleErrors.push(error.message || 'Preview failed.');
    }
  }
  consoleErrors.slice(0, 8).forEach((m) => issues.push({ file: '(preview console)', kind: 'console', message: m }));
  missingFiles.slice(0, 4).forEach((m) => issues.push({ file: '(preview)', kind: 'missing file', message: m }));
  return { issues, checked, consoleErrors, notices };
}

/** The note a gate result adds to its summary line when it reported placeholder text without failing on it. */
export const noticeNote = (gates: { notices?: GateIssue[] } | null | undefined): string =>
  gates?.notices?.length ? ` · placeholder text noted in ${gates.notices.length === 1 ? '1 file' : `${gates.notices.length} files`}` : '';

/* ───────────── 3 · contract checks ───────────── */

export interface CheckResult { id: string; ok: boolean | null; detail: string }

/**
 * Runs every criterion's `check` (an async JS body returning true when the behaviour works) in the preview, in one batch,
 * in a page loaded for them (check_preview). Never in the person's live page, which run_in_preview refuses, or in one an
 * earlier script changed. With the gates off, or after a round that changed no page file, nothing else loaded one.
 */
export async function runChecks(criteria: any[], tools: any[]): Promise<CheckResult[]> {
  const withCheck = criteria.filter((c) => c && typeof c.check === 'string' && c.check.trim());
  const run = tools.find((t) => t && t.name === 'run_in_preview');
  const load = tools.find((t) => t && t.name === 'check_preview');
  if (!withCheck.length || !run) return criteria.map((c) => ({ id: c.id, ok: null, detail: 'no runnable check' }));
  const body = `const out = [];\n${withCheck.map((c) => `try { const r = await (async () => { ${c.check} })(); out.push({ id: ${JSON.stringify(c.id)}, ok: r === true }); } catch (e) { out.push({ id: ${JSON.stringify(c.id)}, ok: false, error: String(e && e.message || e).slice(0, 160) }); }`).join('\n')}\nreturn JSON.stringify(out);`;
  let parsed: any[] = [];
  let failure = '';
  try {
    if (load) {
      // check_preview answers JSON for the page it loaded, and a sentence when the workspace has no page.
      const page = await load.run({}, 'evaluator');
      if (typeof page === 'string' && !page.trimStart().startsWith('{')) throw new Error(page);
    }
    // run_in_preview answers {"result": <the script's return value, JSON-decoded when possible>, "console": [...]}.
    const raw = await run.run({ script: body }, 'evaluator');
    const wrap = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const res = wrap && 'result' in wrap ? wrap.result : wrap;
    const results = typeof res === 'string' ? JSON.parse(res) : res;
    if (Array.isArray(results)) parsed = results;
    if (Array.isArray(wrap.console) && wrap.console.some((line: unknown) => /^error:/i.test(String(line)))) {
      return criteria.map(c => ({ id: c.id, ok: false, detail: 'Console error during preview checks' }));
    }
  } catch (error) {
    if (error.aborted) throw error;
    failure = String(error?.message || error).slice(0, 160);
  }
  const notRun = failure ? `did not run: ${failure}` : 'did not run';
  return criteria.map((c) => {
    const matches = parsed.filter((x) => x && x.id === c.id);
    const r = matches.length === 1 ? matches[0] : null;
    const passed = r?.ok === true && !r.error;
    return r ? { id: c.id, ok: passed, detail: r.error || (passed ? 'passed' : 'returned false') } : { id: c.id, ok: null, detail: withCheck.includes(c) ? notRun : 'no runnable check' };
  });
}

/* ───────────── 4 · risk ───────────── */

const SENSITIVE = /(auth|login|session|token|password|payment|billing|checkout|stripe|crypto|secret|admin|permission|role|security|oauth|jwt|webhook|migration)/i;

export function riskOf(ws: any): { score: number; tier: 'low' | 'medium' | 'high'; reasons: string[]; files: number } {
  const changes: any[] = typeof ws.changes === 'function' ? ws.changes() : [];
  const reasons: string[] = [];
  let score = Math.min(30, changes.length * 3);
  const lines = changes.reduce((n, c) => n + Math.abs(String(c.after || '').split('\n').length - String(c.before || '').split('\n').length) + (c.status === 'modified' ? 4 : 0), 0);
  score += Math.min(25, Math.round(lines / 20));
  const sens = changes.filter((c) => SENSITIVE.test(c.path) || SENSITIVE.test(String(c.after || '').slice(0, 4000)));
  if (sens.length) { score += 25; reasons.push(`touches sensitive code: ${sens.slice(0, 3).map((c) => c.path).join(', ')}`); }
  const cfg = changes.filter((c) => /(package\.json|lock|dockerfile|\.env|\.github\/|tsconfig|vite\.config|webpack)/i.test(c.path));
  if (cfg.length) { score += 10; reasons.push(`changes build or deploy config (${cfg.length})`); }
  if (changes.some((c) => c.status === 'deleted')) { score += 8; reasons.push('deletes files'); }
  if (changes.length > 12) reasons.push(`${changes.length} files changed`);
  score = Math.min(100, score);
  return { score, tier: score >= 60 ? 'high' : score >= 30 ? 'medium' : 'low', reasons, files: changes.length };
}

/* ───────────── 5 · rules ───────────── */

const RULE_FILES = ['AGENTS.md', 'CLAUDE.md', '.cursorrules', '.github/copilot-instructions.md', 'CONTRIBUTING.md'];
const HOT_KEY = 'opendevv.rules.violated';

/** Bullet rules from the project's context files, previously violated ones first (at most 25). */
export async function loadRules(ws: any): Promise<string[]> {
  const found: string[] = [];
  for (const f of RULE_FILES) {
    let text = '';
    try { text = String((await ws.read(f)) ?? ''); } catch { continue; }
    for (const line of text.split('\n')) {
      const m = /^\s*(?:[-*•]|\d+[.)])\s+(.{8,220})$/.exec(line);
      if (m && /\b(must|never|always|don'?t|do not|use|avoid|prefer|should|keep|no )\b/i.test(m[1])) found.push(m[1].replace(/\*\*/g, '').trim());
    }
  }
  let hot: string[] = [];
  try { hot = JSON.parse(localStorage.getItem(HOT_KEY) || '[]'); } catch { hot = []; }
  const uniq = [...new Set(found)];
  return [...uniq.filter((r) => hot.includes(r)), ...uniq.filter((r) => !hot.includes(r))].slice(0, 25);
}

/** Remembers rules the evaluator reported as violated, so they are listed first next time. */
export function rememberViolations(rules: string[]): void {
  if (!rules.length) return;
  try {
    const hot: string[] = JSON.parse(localStorage.getItem(HOT_KEY) || '[]');
    localStorage.setItem(HOT_KEY, JSON.stringify([...new Set([...rules, ...hot])].slice(0, 60)));
  } catch { /* storage unavailable */ }
}

/* ───────────── 6 · router ───────────── */

/**
 * The faster, cheaper sibling of a model on the same provider, or '' when routing would not save anything.
 * A provider prefix (OpenRouter slugs such as anthropic/…) is kept. Hosted engines and flat-fee plans are never
 * routed: there is nothing to save per token, and which other models they serve is not OpenDevv's to guess.
 */
export function fastModelFor(model: string, provider?: string): string {
  if (provider && flatRate(provider)) return '';
  const raw = String(model || '');
  const cut = raw.lastIndexOf('/');
  const prefix = cut >= 0 ? raw.slice(0, cut + 1) : '';
  const m = raw.slice(cut + 1);
  const map: Record<string, string> = {
    'kimi-k3': 'kimi-k3.1-pro', 'glm-5.3': 'glm-5.3-flashx', 'MiniMax-M3': 'MiniMax-M3.1-Flash',
    'claude-fable-5-2': 'claude-sonnet-5-5', 'claude-opus-5-5': 'claude-sonnet-5-5', 'claude-opus-4-5': 'claude-sonnet-4-5',
    'gpt-6.2-astra': 'gpt-6.2-sol', 'gemini-4-neon': 'gemini-3.8-flash', 'gemini-3.1-pro-preview': 'gemini-3.8-flash', 'deepseek-v4-pro': 'deepseek-flash',
  };
  return map[m] ? prefix + map[m] : '';
}

/* ───────────── 1 · receipt ───────────── */

export interface ReceiptInput {
  title: string; prompt: string; verdict: string; model: string; routed: string[]; rounds: number;
  usage: { in: number; out: number; calls: number; tools: number; cost: number; estimated?: boolean; unpriced?: boolean }; ms: number;
  criteria: any[]; findings: any[]; scores: Record<string, number>; threshold: number;
  gates: { issues: GateIssue[]; checked: number; notices?: GateIssue[] } | null; checks: CheckResult[]; risk: ReturnType<typeof riskOf> | null;
  rules: string[]; violated: string[]; fidelity: { present: number; total: number; missing: string[] } | null; changes: string[];
  /** Every run of the project's verify command (verify/run.ts), or why none ran; null when verify is off. */
  verify?: { results: VerifyResult[]; note: string } | null;
}

/** The receipt's Verify lines: one per run of the command, with its round, exit, time and first error, secrets redacted. */
function verifyLines(v: NonNullable<ReceiptInput['verify']>): string[] {
  if (!v.results.length) return [`- not run: ${redactSecrets(v.note) || 'no verify command'}`];
  return v.results.map((r) =>
    `- ${r.passed ? '✅' : '❌'} round ${r.round} · \`${redactSecrets(r.command).replace(/`/g, "'")}\` · ${exitText(r.exit)} · ${seconds(r.ms)}${r.signature ? ` · ${redactSecrets(r.signature).replace(/\|/g, '/')}` : ''}`);
}

// One engine turn can span several provider requests. Count completed
// turns here and never display a partially priced run as a total.
function receiptCost(usage: ReceiptInput['usage']): string {
  if (usage.unpriced || !Number.isFinite(usage.cost) || usage.cost < 0) return 'Unpriced';
  if (usage.cost > 0 && usage.cost < 0.0001) return '< $0.0001';
  return `$${usage.cost.toFixed(4)}`;
}

export function buildReceipt(r: ReceiptInput): string {
  const usage = r.usage;
  const hasUsage = usage.calls > 0 && usage.in + usage.out > 0;
  const tokens = hasUsage ? `${usage.in.toLocaleString()} in / ${usage.out.toLocaleString()} out` : 'Unavailable';
  const cost = hasUsage ? receiptCost(usage) : 'Unavailable';
  const mark = (s: string | boolean | null) => (s === true || s === 'PASS' ? '✅' : s === false || s === 'FAIL' ? '❌' : '—');
  const rows = r.criteria.map((c) => {
    const f = r.findings.find((x: any) => x.criterion === c.id);
    const ch = r.checks.find((x) => x.id === c.id);
    return `| ${c.id} | ${String(c.text).replace(/\|/g, '/')} | ${mark(f ? f.status : null)} | ${mark(ch ? ch.ok : null)} |`;
  });
  const min = Math.floor(r.ms / 60000);
  const sec = Math.round((r.ms % 60000) / 1000);
  return [
    `# Receipt: ${r.title}`,
    '',
    `**Verdict:** ${r.verdict} · **Rounds:** ${r.rounds} · **Model:** ${r.model}${r.routed.length ? ` (fix rounds routed to ${[...new Set(r.routed)].join(', ')})` : ''}`,
    `**${usage.estimated ? 'Estimated tokens' : 'Tokens'}:** ${tokens} · **Agent turns:** ${usage.calls} · **Tool calls:** ${usage.tools} · **Estimated token cost:** ${cost} · **Time:** ${min}m ${sec}s`,
    '',
    `> ${r.prompt.slice(0, 400)}`,
    '',
    '## Contract',
    '',
    '| ID | Criterion | Evaluator | Check |',
    '|---|---|---|---|',
    ...rows,
    '',
    `## Scores (threshold ${r.threshold})`,
    '',
    ...(Object.keys(r.scores).length ? Object.entries(r.scores).map(([k, v]) => `- ${k.replace(/_/g, ' ')}: ${v}`) : ['- not scored']),
    '',
    '## Gates',
    '',
    r.gates ? (r.gates.issues.length ? r.gates.issues.map((i) => `- ❌ ${i.kind} · ${i.file}: ${i.message}`).join('\n') : `- ✅ ${r.gates.checked} file${r.gates.checked === 1 ? '' : 's'} passed applicable checks`) : '- off',
    // Placeholder text left after its fix round: reported, not failed on (runGates).
    ...(r.gates?.notices || []).map((i) => `- ⚠️ ${i.kind} (noted) · ${i.file}: ${i.message}`),
    '',
    ...(r.verify ? ['## Verify', '', ...verifyLines(r.verify), ''] : []),
    ...(r.risk ? ['## Risk', '', `- ${r.risk.tier} (${r.risk.score}/100)${r.risk.reasons.length ? ': ' + r.risk.reasons.join('; ') : ''}`, ''] : []),
    ...(r.fidelity ? ['## Spec fidelity', '', `- ${r.fidelity.present} of ${r.fidelity.total} features present${r.fidelity.missing.length ? '; missing or broken: ' + r.fidelity.missing.join(', ') : ''}`, ''] : []),
    ...(r.rules.length ? ['## Project rules', '', `- ${r.rules.length} checked${r.violated.length ? '; violated: ' + r.violated.join('; ') : ', none violated'}`, ''] : []),
    '## Files changed',
    '',
    ...(r.changes.length ? r.changes.map((p) => `- ${p}`) : ['- none']),
    '',
    `_Generated by OpenDevv's harness on ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC._`,
    '',
  ].join('\n');
}

/* ───────────── 10 · trust telemetry ───────────── */

export interface TrustArea { runs: number; passes: number; gateFails: number; rounds: number }
export interface TrustRecord { project: string; runs: number; passes: number; areas: Record<string, TrustArea>; at: number }
const TRUST_KEY = 'opendevv.trust';

export function loadTrust(): Record<string, TrustRecord> {
  try { return JSON.parse(localStorage.getItem(TRUST_KEY) || '{}'); } catch { return {}; }
}

export function recordTrust(project: string, areas: string[], pass: boolean, gateFails: number, rounds: number): TrustRecord {
  const all = loadTrust();
  const rec: TrustRecord = all[project] || { project, runs: 0, passes: 0, areas: {}, at: 0 };
  rec.runs++;
  if (pass) rec.passes++;
  for (const a of new Set(areas.length ? areas : ['other'])) {
    const x = rec.areas[a] || { runs: 0, passes: 0, gateFails: 0, rounds: 0 };
    x.runs++; if (pass) x.passes++; x.gateFails += gateFails; x.rounds += rounds;
    rec.areas[a] = x;
  }
  rec.at = Date.now();
  all[project] = rec;
  try { localStorage.setItem(TRUST_KEY, JSON.stringify(all)); } catch { /* storage full */ }
  return rec;
}
