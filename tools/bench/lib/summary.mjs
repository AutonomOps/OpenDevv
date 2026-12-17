/**
 * tools/bench/lib/summary.mjs
 *
 * Aggregates a results directory and writes its Markdown summary. Every number comes from cells.jsonl:
 *
 *   pass rate      hidden-test passes over measured cells, per seed; the table shows the mean over seeds, the lowest
 *                  and highest seed and the sample standard deviation when there are two or more seeds
 *   tokens         input + output per cell, as the provider reported them (flagged when any count was estimated)
 *   wall time      per cell, from sandbox setup to the end of scoring
 *   tool calls     per cell, as the engine counted them, with the share that failed or was refused
 *   failures       agent timeouts and errors count as not passing, even when the hidden tests pass on what the agent
 *                  left behind (counted apart as "passed after stop"); benchmark step errors (setup, preparation,
 *                  scoring) are left out of the pass rate and listed on their own
 * Cells recorded for an older version of a task are ignored and counted as stale.
 */

const INFRA = new Set(['setup-error', 'prepare-error', 'score-error']);
const CATEGORIES = ['bugfix', 'feature', 'refactor', 'tests'];

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const sd = (xs) => {
  if (xs.length < 2) return null;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1));
};

/** Pass rate statistics over seeds: per-seed rates, their mean, min, max and sample SD. */
function seedStats(cells) {
  const bySeed = new Map();
  for (const c of cells) {
    if (!bySeed.has(c.seed)) bySeed.set(c.seed, []);
    bySeed.get(c.seed).push(c);
  }
  const seeds = [...bySeed.entries()]
    .sort(([a], [b]) => a - b)
    .map(([seed, list]) => ({ seed, cells: list.length, passed: list.filter((c) => c.pass).length, rate: list.filter((c) => c.pass).length / list.length }));
  const rates = seeds.map((s) => s.rate);
  return { seeds, mean: mean(rates), min: rates.length ? Math.min(...rates) : null, max: rates.length ? Math.max(...rates) : null, sd: sd(rates) };
}

/** Aggregates for every model and rung, per category and per task. */
export function aggregate(manifest, allCells) {
  const hashes = new Map((manifest.tasks || []).map((t) => [t.id, t.hash]));
  const cells = allCells.filter((c) => hashes.get(c.task) === c.taskHash && c.status !== 'interrupted');
  const stale = allCells.length - cells.length;
  const order = (manifest.ablations || []).map((a) => a.id);
  const groups = [];
  for (const model of manifest.models || []) {
    for (const ablation of manifest.ablations || []) {
      const all = cells.filter((c) => c.model === model && c.ablation === ablation.id);
      if (!all.length) continue;
      const measured = all.filter((c) => !INFRA.has(c.status));
      const stats = seedStats(measured);
      const byCategory = {};
      for (const category of CATEGORIES) {
        const list = measured.filter((c) => c.category === category);
        if (list.length) byCategory[category] = seedStats(list).mean;
      }
      groups.push({
        model,
        ablation: ablation.id,
        label: ablation.label,
        cells: all.length,
        measured: measured.length,
        passed: measured.filter((c) => c.pass).length,
        passRate: stats,
        byCategory,
        timeouts: measured.filter((c) => c.status === 'timeout').length,
        errors: measured.filter((c) => c.status === 'error').length,
        passedAfterStop: measured.filter((c) => c.status !== 'completed' && c.hidden?.pass).length,
        stepErrors: all.length - measured.length,
        budgetHits: measured.filter((c) => c.budgetHit).length,
        tokens: { mean: mean(measured.map((c) => c.tokens?.total ?? 0)), estimated: measured.some((c) => c.tokens?.estimated) },
        wallMs: { median: median(measured.map((c) => c.wallMs || 0)), mean: mean(measured.map((c) => c.wallMs || 0)) },
        toolCalls: {
          mean: mean(measured.map((c) => c.toolCalls?.total ?? 0)),
          failedShare: (() => {
            const total = measured.reduce((a, c) => a + (c.toolCalls?.total ?? 0), 0);
            const bad = measured.reduce((a, c) => a + (c.toolCalls?.failed ?? 0) + (c.toolCalls?.rejected ?? 0), 0);
            return total ? bad / total : null;
          })(),
        },
      });
    }
  }
  for (const g of groups) {
    const base = groups.find((x) => x.model === g.model && x.ablation === order[0]);
    g.deltaVsFirst = base && base !== g && base.passRate.mean !== null && g.passRate.mean !== null ? g.passRate.mean - base.passRate.mean : null;
  }
  const tasks = (manifest.tasks || []).map((t) => {
    const results = {};
    for (const c of cells.filter((x) => x.task === t.id && !INFRA.has(x.status))) {
      const slot = ((results[c.model] ||= {})[c.ablation] ||= { passes: 0, runs: 0 });
      slot.runs++;
      if (c.pass) slot.passes++;
    }
    return { id: t.id, category: t.category, language: t.language, results };
  });
  const commits = [...new Set(cells.map((c) => c.commit).filter(Boolean))];
  const skipped = (manifest.ablations || []).filter((a) => a.skip).map((a) => ({ ablation: a.id, reason: a.skip }));
  const stepFailures = cells.filter((c) => INFRA.has(c.status)).map((c) => ({ model: c.model, ablation: c.ablation, seed: c.seed, task: c.task, status: c.status, error: c.error }));
  return { id: manifest.id, cells: cells.length, stale, commits, groups, tasks, skipped, stepFailures };
}

const pct = (x) => (x === null || x === undefined ? 'n/a' : `${(x * 100).toFixed(1)}%`);
const pp = (x) => (x === null || x === undefined ? '' : `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(1)} pp`);
const num = (x) => (x === null || x === undefined ? 'n/a' : x >= 1000 ? `${(x / 1000).toFixed(1)}k` : x.toFixed(x < 10 ? 1 : 0));
const time = (ms) => {
  if (ms === null || ms === undefined) return 'n/a';
  const s = Math.round(ms / 1000);
  return s >= 60 ? `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s` : `${s}s`;
};
const cell = (text) => String(text).replace(/\|/g, '\\|');

/** The Markdown summary of a results directory. */
export function renderSummary(manifest, data) {
  const lines = [];
  const counts = {};
  for (const t of manifest.tasks || []) counts[t.category] = (counts[t.category] || 0) + 1;
  lines.push(`# Benchmark run ${manifest.id}`, '');
  lines.push(
    `Generated by \`pnpm bench summary\` from \`cells.jsonl\`. Engine ${data.commits.length ? data.commits.map((c) => `\`${c.slice(0, 12)}\``).join(', ') : 'commit unknown'}` +
      `${data.commits.length > 1 ? ' (cells from more than one commit)' : ''}${manifest.engine?.dirty ? ' with uncommitted engine changes' : ''} · Node ${manifest.machine?.node || '?'} · ${manifest.machine?.platform || '?'} · ` +
      `Ollama ${manifest.server?.version || 'version unknown'} at \`${manifest.server?.endpoint || '?'}\`.`,
    '',
    `Tasks: ${(manifest.tasks || []).length} (${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(', ')}) · seeds: ${(manifest.seeds || []).join(', ')} · ` +
      `cells measured: ${data.cells}${data.stale ? ` · stale cells ignored: ${data.stale}` : ''}.`,
    '',
  );
  if (!data.groups.length) {
    lines.push('No cells have been measured yet.', '');
    return lines.join('\n');
  }
  lines.push('## Pass rate by model and configuration', '', 'Each configuration adds one feature to the one above it.', '');
  lines.push('| Model | Configuration | Pass rate | Seeds (low to high) | SD | Δ vs first rung | Passed | Timeouts | Errors | Passed after stop | Tokens per cell | Median wall time | Tool calls per cell | Failed tool calls |');
  lines.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const g of data.groups) {
    const range = g.passRate.seeds.length > 1 ? `${pct(g.passRate.min)} to ${pct(g.passRate.max)}` : pct(g.passRate.mean);
    lines.push(
      `| ${cell(g.model)} | ${cell(g.label)} | ${pct(g.passRate.mean)} | ${range} (${g.passRate.seeds.length}) | ${g.passRate.sd === null ? 'n/a' : pct(g.passRate.sd)} | ${pp(g.deltaVsFirst)} | ` +
        `${g.passed}/${g.measured} | ${g.timeouts} | ${g.errors} | ${g.passedAfterStop} | ${num(g.tokens.mean)}${g.tokens.estimated ? ' (est.)' : ''} | ${time(g.wallMs.median)} | ${num(g.toolCalls.mean)} | ${pct(g.toolCalls.failedShare)} |`,
    );
  }
  lines.push('', '## Pass rate by category', '');
  lines.push(`| Model | Configuration | ${CATEGORIES.join(' | ')} |`, `|---|---|${CATEGORIES.map(() => '---').join('|')}|`);
  for (const g of data.groups) lines.push(`| ${cell(g.model)} | ${cell(g.label)} | ${CATEGORIES.map((c) => pct(g.byCategory[c])).join(' | ')} |`);
  const rungs = (manifest.ablations || []).filter((a) => data.groups.some((g) => g.ablation === a.id));
  for (const model of manifest.models || []) {
    if (!data.groups.some((g) => g.model === model)) continue;
    lines.push('', `## Per task: ${model}`, '', 'Passes over runs (seeds) for each configuration.', '');
    lines.push(`| Task | Category | Language | ${rungs.map((r) => cell(r.id)).join(' | ')} |`, `|---|---|---|${rungs.map(() => '---').join('|')}|`);
    for (const t of data.tasks) {
      const slots = rungs.map((r) => {
        const s = t.results[model]?.[r.id];
        return s ? `${s.passes}/${s.runs}` : '–';
      });
      lines.push(`| ${t.id} | ${t.category} | ${t.language} | ${slots.join(' | ')} |`);
    }
  }
  if (data.skipped.length) {
    lines.push('', '## Configurations not run', '');
    for (const s of data.skipped) lines.push(`- \`${s.ablation}\`: ${s.reason}.`);
  }
  if (data.stepFailures.length) {
    lines.push('', '## Benchmark step failures (left out of the pass rate)', '');
    for (const f of data.stepFailures.slice(0, 50)) lines.push(`- ${f.model} · ${f.ablation} · seed ${f.seed} · ${f.task}: ${f.status} (${cell(String(f.error || '').slice(0, 160))})`);
  }
  lines.push(
    '',
    '## Reading these numbers',
    '',
    '- A cell passes only when every hidden test passes (or, for test-writing tasks, when the new tests pass on the original module and fail on every mutant).',
    '- Agent timeouts and engine errors count as not passing. "Passed after stop" counts those whose leftover repo passed the hidden tests anyway.',
    '- Benchmark step failures (setup, preparation, scoring) are listed separately and left out of the pass rate.',
    `- With ${(manifest.seeds || []).length} seed${(manifest.seeds || []).length === 1 ? '' : 's'}, the spread between seeds is part of the result: a difference smaller than that spread is not evidence of an effect.`,
    '- Method and limits: [docs/benchmarks/README.md](../../README.md).',
    '',
  );
  return lines.join('\n');
}
