#!/usr/bin/env node
/**
 * tools/bench/cli.mjs
 *
 * `pnpm bench` entry point. Subcommands:
 *   run (default)  run the benchmark matrix against local Ollama models
 *   validate       prove every hidden check fails on the starting repo and passes with the reference solution
 *   summary DIR    rebuild summary.md (and summary.json) from a results directory
 *   models         list the models the Ollama server has installed
 *   tasks          list the tasks with their category, language and timeout
 * Run `pnpm bench --help` for the options.
 */
import { parseArgs } from 'node:util';
import { loadTasks, taskCounts } from './lib/tasks.mjs';
import { validateTask, validationLine } from './lib/validate.mjs';

const HELP = `Usage: pnpm bench [run] --models <names> [options]
       pnpm bench validate [--tasks ids] [--json file]
       pnpm bench summary <results dir>
       pnpm bench models [--base-url url]
       pnpm bench tasks

Run options:
  --models a,b         Ollama model names, as \`ollama list\` prints them (required)
  --seeds 3            number of seeds (1..N) or a list such as 1,2,5
  --ablations list     subset of: tools,+enhance,+graph,+skills,+method,+verify,+profile (default: all)
  --tasks ids          comma-separated task ids (default: all)
  --category list      bugfix,feature,refactor,tests
  --language list      js,ts,py
  --out dir            results directory; rerun with the same --out to resume
  --base-url url       OpenAI-compatible endpoint (default http://127.0.0.1:11434/v1)
  --timeout-scale x    multiply every task and check timeout (slow machines), default 1
  --step-budget n      tool calls per run before the engine stops, default 80
  --context-window n   tokens; sets settings.contextWindow for every run
  --keep-sandboxes     keep each task sandbox for inspection
  --retry-failed       rerun cells whose run ended in an error or a timeout
  --dry-run            print the plan and exit without calling a model
`;

const list = (value) => (value ? String(value).split(',').map((s) => s.trim()).filter(Boolean) : undefined);

async function validate(options) {
  const tasks = await loadTasks(undefined, { ids: list(options.tasks), categories: list(options.category), languages: list(options.language) });
  const scale = Number(options['timeout-scale'] || 1);
  const results = [];
  for (const task of tasks) {
    const result = await validateTask(task, { scale });
    results.push(result);
    console.log(validationLine(result));
  }
  const failed = results.filter((r) => !r.ok);
  const counts = taskCounts(tasks);
  console.log(`\n${results.length - failed.length} of ${results.length} tasks valid · ${JSON.stringify(counts.category)} · ${JSON.stringify(counts.language)}`);
  if (options.json) {
    const { writeAtomic } = await import('./lib/files.mjs');
    await writeAtomic(options.json, JSON.stringify({ at: new Date().toISOString(), node: process.version, results }, null, 2) + '\n');
  }
  if (failed.length) process.exitCode = 1;
}

async function showTasks() {
  const tasks = await loadTasks();
  for (const t of tasks) console.log(`${t.id.padEnd(28)} ${t.category.padEnd(9)} ${t.language}  ${String(t.timeout).padStart(4)} s  ${t.title}`);
  console.log(`\n${JSON.stringify(taskCounts(tasks))}`);
}

async function main() {
  const { values: options, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      models: { type: 'string' },
      seeds: { type: 'string' },
      ablations: { type: 'string' },
      tasks: { type: 'string' },
      category: { type: 'string' },
      language: { type: 'string' },
      out: { type: 'string' },
      json: { type: 'string' },
      'base-url': { type: 'string' },
      'timeout-scale': { type: 'string' },
      'step-budget': { type: 'string' },
      'context-window': { type: 'string' },
      'keep-sandboxes': { type: 'boolean' },
      'retry-failed': { type: 'boolean' },
      'dry-run': { type: 'boolean' },
    },
  });
  const [command = 'run', ...rest] = positionals;
  if (options.help) return console.log(HELP);
  if (command === 'validate') return validate(options);
  if (command === 'tasks') return showTasks();
  if (command === 'summary' || command === 'models' || command === 'run') {
    const { runCommandLine } = await import('./lib/commands.mjs');
    return runCommandLine(command, options, rest);
  }
  console.error(`Unknown command "${command}".\n\n${HELP}`);
  process.exitCode = 2;
}

main().catch((error) => {
  if (String(error?.code || '').startsWith('ERR_PARSE_ARGS')) {
    console.error(`${error.message}\nRun \`pnpm bench --help\` for the options.`);
    process.exitCode = 2;
    return;
  }
  console.error(error?.stack || error);
  process.exitCode = 1;
});
