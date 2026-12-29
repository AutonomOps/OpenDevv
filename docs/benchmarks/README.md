# Local coding benchmark

`pnpm bench` measures how often the OpenDevv agent, running on a local model
served by Ollama, completes small coding tasks. Hidden tests decide each task.
The benchmark runs a ladder of configurations, so you can see what each harness
feature adds to the pass rate, tokens and time.

This page describes the method and its limits. It holds no results. Each run
writes its own summary next to its data (see [Results](#results-and-resuming)).

## Quick start

```sh
ollama list                       # models installed on this machine
pnpm bench models                 # the same list, from the endpoint the runner uses
pnpm bench validate               # prove every task (see "Tasks")
pnpm bench --models <name> --seeds 1 --tasks fix-js-paginate,feat-py-bank --ablations tools
pnpm bench --models <name>[,<name>...] --seeds 3
pnpm bench summary docs/benchmarks/runs/<run-id>
```

The third command is a short trial. The fourth runs the full matrix: every
task, every configuration the engine supports and three seeds. Add
`--dry-run` to any run to print the plan and the cells left to run without
starting anything. `pnpm bench --help` lists every option.

The runner never downloads models. It stops if a model you name is not
installed.

## Tasks

There are 30 tasks in [tools/bench/tasks](../../tools/bench/tasks), written for
this benchmark:

| Category | JavaScript | TypeScript | Python | Total | Agent timeout |
| --- | --- | --- | --- | --- | --- |
| Bug fix (`fix-`) | 3 | 4 | 3 | 10 | 10 min |
| Feature (`feat-`) | 4 | 3 | 3 | 10 | 15 min |
| Refactor (`ref-`) | 1 | 2 | 2 | 5 | 15 min |
| Test writing (`test-`) | 2 | 1 | 2 | 5 | 15 min |

Each task is a folder:

```
tools/bench/tasks/<id>/
  task.json   id, title, category, language, timeout, prompt, hidden check, visible tests
  repo/       the starting repository, and the only thing the agent sees
  hidden/     the hidden tests, plus mutants for test-writing tasks
  solution/   the reference solution: files laid over repo/ to solve the task
```

The repositories are small and self-contained. They use only the standard
library and the built-in test runners: `node --test` for JavaScript and
TypeScript, and `unittest` for Python. Nothing needs installing.
TypeScript runs directly through Node's type stripping, so it uses erasable
syntax only. Each repository ships visible tests that pass before and after the
task. The prompt states every behaviour the hidden tests check.

Test-writing tasks use a mutation check instead of hidden tests. The agent's
tests must pass on the module as shipped. They must also fail on each of seven
mutants, and each mutant breaks one documented rule of that module. Before
scoring, the runner restores the shipped module, so an agent cannot rewrite it
to fit its tests.

`pnpm bench validate` checks every task. The same check also runs in
`pnpm test` as `tests/bench-validate.test.mjs`:

- The hidden check fails on the starting repository.
- The hidden check passes with the reference solution.
- The visible tests pass both times.
- Hidden files cannot leak into `repo/`. For test-writing tasks, the test file the agent must write does not exist yet.
- Every file carries the repository's licence: an `SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0` header, or a `"license"` field in JSON files.

To add a task:

1. Copy a task of the same category.
2. Keep the id scheme: `fix|feat|ref|test`, then `js|ts|py`, then a name.
3. Run `pnpm bench validate --tasks <id>` until it reports `ok`.

## How one cell runs

A cell is one model, one seed, one configuration and one task. The runner
drives the same engine the desktop app uses, headless in Node:

1. **Sandbox.** The runner copies `repo/` into a new temporary folder. The hidden
   tests and the solution never enter it.
2. **Host.** `createHost` from `packages/runtime/host` starts with a temporary
   store and this cell's operator (see below). The sandbox opens as a native
   project through the bridge the app's renderer uses. File tools, shell
   commands and model requests then take the same paths as in the desktop
   app.
3. **Preparation.** On the rungs that need it, the runner prepares the prompt and
   context as the app does before a run (see the ladder below).
4. **Agent.** The Engine runs the Solo strategy in auto mode, or Lite on the
   `+lite` rung. Edits apply directly and shell commands still go through the
   operator. The step budget is 80
   tool calls (`--step-budget`).
5. **Scoring.** The runner copies the sandbox into a scoring folder and installs the
   hidden tests as `__hidden__/`, replacing anything the agent put there. It
   then runs the task's command with a minimal environment. A cell passes when
   the agent's run ended on its own and the check passed. For hidden tests, the
   check passes when the command exits with 0 after at least one test and no
   failures.
6. **Record.** The runner appends one JSON line to `cells.jsonl` and flushes it to
   disk before the next cell starts.

## Configurations

The ladder adds one feature per rung, on top of the rung before it:

| Rung | Adds | What changes |
| --- | --- | --- |
| `tools` | nothing | The agent loop and its tool belt: files, search, git status and diff, shell commands and web fetch. No prepared context. |
| `+enhance` | prompt enhancement | One model call turns the request into a brief with acceptance checks, and the agent gets the request together with the brief. |
| `+graph` | code graph | OpenDevv-Graph indexes the sandbox within the app's 25 s cap. Its lookup joins the context and the agent gets the graph tools. |
| `+skills` | skills | Up to four playbooks from the bundled catalog join the context. |
| `+method` | working method | The method picked for the request, if any, joins the context: debugging for the fix tasks, design and test first for the feature tasks. |
| `+verify` | verify stage | After the agent's changes, the engine runs the project's own check command (found in `package.json`, `pyproject.toml`, `Cargo.toml` or a `Makefile`) as a background job through the host. A failure goes back to the agent as a trimmed digest, for up to two fix rounds. Passes `settings.verify = true` and `settings.verifyRounds = 2`. |
| `+profile` | small-model profile | Each phase of the run offers only the tools it needs, with short descriptions, and `read_file` numbers its lines. Passes `settings.smallModel = 'on'` and `settings.readLineNumbers = true`. |
| `+lite` | Lite strategy | One builder works on the request, then the checks decide instead of a reviewer. With the harness enhancements off, the verify command is the only check. A failure goes back to the builder, for up to three check rounds (`settings.maxRounds`). Runs `strategy: 'lite'` instead of Solo. |

Every harness enhancement (`settings.enh`) is off on every rung, so a rung
changes only what its row says. Project memory and workflow guidance are off as
well, because each task starts from a fresh project. A lesson the verify stage
stores (a failure that a later round fixed) goes to the cell's record instead.

[How the harness runs a request](../harness/README.md) describes these features
as they work in the app, including the
[verify stage](../harness/README.md#verify-stage), the
[small-model profile](../harness/README.md#the-small-model-profile) and
[Lite](../harness/README.md#lite).

Before it plans the rungs, the runner checks that the engine has the last three
features. It loads the module behind each one and looks for the helpers the
engine itself uses:

- `+verify` needs `resolveVerify` and `detectVerify` in `packages/harness/src/verify/detect.ts`.
- `+profile` needs `smallModel` and `fitTools` in `packages/harness/src/context/profile.ts`.
- `+lite` needs `liteMethods` in `packages/harness/src/strategies/lite.ts`.

When a module or a helper is missing, its rung is skipped. The reason is
recorded in `run.json` and in the summary, and later rungs build on the last
rung that ran. Every rung sets each feature's settings explicitly. Before the
rung that adds verify, `settings.verify` is `false`. Before the rung that adds
the profile, `settings.smallModel` is `'off'` and `settings.readLineNumbers` is
`false`. The engine runs verify unless it is switched off and turns the profile
on by itself for Ollama, so a setting left out would leak these features into
earlier rungs. A unit test checks every rung's settings against the engine's own
helpers.

`--ablations tools,+skills` runs a subset of rungs. Each one still includes the
features of the rungs above it.

## Seeds

The runner sends each seed as the `seed` field of every chat completion
request, and Ollama passes it to its sampler. Nothing else in the request
changes: the engine's tools, limits and the model's default temperature stay as
they are. `--seeds 3` runs seeds 1, 2 and 3, and `--seeds 4,7` runs exactly
those.

The same seed, model, machine and Ollama version should give the same sampling,
but it is not guaranteed. GPU arithmetic, batching and the engine's timing
(timeouts, parallel tool calls) can still change a run. Three seeds show the
spread of results. They do not give a confidence interval.

## What is recorded

Each line of `cells.jsonl` holds one cell:

| Field | Meaning |
| --- | --- |
| `pass` | The run ended on its own and the hidden check passed. |
| `status` | `completed`, `timeout` or `error` for the agent. `setup-error`, `prepare-error` or `score-error` for the benchmark's own steps. |
| `hidden` | Test counts, the raw result (`hidden.pass`) and, for test-writing tasks, the mutants killed and survived. |
| `tokens` | Input and output tokens, including the enhancement call. `estimated` is set when the server reported none. |
| `wallMs`, `steps` | Wall time for the cell, and the milliseconds spent on setup, preparation, the agent and scoring. |
| `requests` | Model requests, the failed ones, and the time spent waiting for the model. |
| `agentTurns`, `toolCalls` | Agent turns, and tool calls by name and by result: done, failed or refused. |
| `operator` | How many requests the operator allowed and refused, with samples of the refusals. |
| `budgetHit`, `changed`, `summary` | Whether the step budget ran out, the files changed, and the agent's closing message. |
| `strategy`, `settings`, `engine` | The strategy (`solo`, or `lite` on its rung), the engine settings without the API key, and what the engine's helpers make of them: whether the small-model profile is on and, on rungs with verify, the command the verify stage finds in the starting repo. The engine looks again after the agent's first edits. |
| `verdict`, `verifyEvents`, `lessons` | The engine's verdict (`PASS`, `FAIL` or none), the number of verify events, and the lessons the verify stage stored. |

A timeout or engine error counts as not passing. The summary still counts the
runs whose repository passed the hidden check anyway, as "passed after stop".
Failures in the benchmark's own steps are listed separately and kept out of
the pass rate.

## Results and resuming

Results go to `docs/benchmarks/runs/<run-id>/`, or to `--out`:

| File | Contents |
| --- | --- |
| `run.json` | What was asked for: models, seeds, rungs (with skip reasons), tasks with their hashes, the engine commit, Node, platform and Ollama version, and one entry per session. |
| `cells.jsonl` | One line per finished cell. |
| `summary.md`, `summary.json` | The summary, rebuilt at the end of every session or with `pnpm bench summary <dir>`. |

Per-cell event logs go to `.opendevv/bench/<run-id>/logs/`, which git ignores.

To resume, run the same command with the same `--out`. The runner skips a
recorded cell unless its task has changed since (the task hash differs). Add
`--retry-failed` to rerun cells that ended in a timeout or an error. To extend a
run, use the same `--out` with more models or seeds. Ctrl-C stops the current
cell without recording it, writes the summary and prints the command that
resumes the run. A second Ctrl-C quits at once.

The summary reports the following for each model and configuration:

- the pass rate as the mean over seeds, with the lowest seed, the highest seed and the standard deviation
- the change from the first rung
- timeouts, errors and "passed after stop"
- tokens and tool calls per cell
- the median wall time
- the share of tool calls that failed or were refused

Pass rates are also broken down by category and by task.

## Step timeouts

| Step | Limit |
| --- | --- |
| Setup (sandbox and host) | 60 s |
| Preparation | 300 s. The graph index alone is capped at 25 s, as in the app. |
| Agent run | The task's `timeout`: 600 s for bug fixes, 900 s for the rest. |
| One shell command inside a run | 120 s |
| Settling after a stop | 30 s |
| Scoring | The check's timeout × (mutants + 1) + 60 s |

`--timeout-scale` multiplies every limit except the settling time. Use it on
a slow machine.

## The operator

The operator answers every approval request in a run:

- Network access is allowed for the model endpoint's origin only.
- Shell commands are allowed when they run in the sandbox and do not:
  - name a path outside it, climb out with `..`, `~` or `$HOME`
  - reach the network
  - install packages
  - push or fetch with git
  - raise privileges
  - control other processes
- The `package.json` scripts a command runs, with their pre and post hooks, are
  screened the same way. The host lists them with the command.
- Handing the task to an external CLI, starting MCP servers and anything else
  are refused.
- File tools are confined to the sandbox by the host itself.

The operator guards against accidents. It is not an operating-system sandbox.
Commands run as your user. It screens the text of a command and of the
`package.json` scripts it runs, not what a program the agent wrote does when it
runs. Once the model's origin is allowed, the
agent's web fetch can also read that local server. Run the benchmark under an
account, container or virtual machine that you are willing to let an agent
use.

## Model server setup

The default endpoint is Ollama's OpenAI-compatible API at
`http://127.0.0.1:11434/v1`. Use `--base-url` to point at another local
OpenAI-compatible server. Model listing falls back to its `/models` route, and
the `seed` field only matters if that server honours it.

Ollama serves each model with its configured context length, which can be
smaller than the engine plans for. Set `OLLAMA_CONTEXT_LENGTH` when you start
`ollama serve`. Then pass the same number as `--context-window`, so the engine
sizes its context to fit. Without that flag the engine uses its own estimate
for Ollama models.

## Cost of a run

The number of cells is models × seeds × runnable rungs × tasks. When the engine
has every feature, seven rungs run. One model with three seeds is then
3 × 7 × 30 = 630 cells.

Agent timeouts set the upper bound. One pass over the 30 tasks may take up to
24,000 s, or 6 h 40 min, of agent time, before setup and scoring. The full
example above is 21 such passes. Most runs finish well before their timeout,
but how far before depends on the model and the machine. Start with the trial
command and use its wall times to plan the full run.

## Limits

- **Small tasks.** Each task fits in one small repository and a precise prompt.
  The set does not cover large codebases, vague issues, changes across many
  services or dependency installs.
- **Thirty tasks.** One task is 3.3 % of a pass rate. A difference of one or two
  tasks between configurations is within the noise.
- **Written for this benchmark.** The tasks are new, but their subjects are
  common: pagination, caches, version strings, money formatting. A model may
  have seen similar code.
- **Prompt precision.** The prompts state every tested behaviour. A correct
  solution that reads an under-specified detail differently can still fail.
  When a task fails across every model and seed, review that task before
  drawing conclusions.
- **Cumulative ladder.** Each rung measures its feature with the rungs above
  it already on, in a fixed order. It does not measure the feature alone or
  its interactions in another order.
- **Two strategies.** Solo runs on every rung but the last and Lite on the last,
  both in auto mode. The Harness and Swarm strategies are not measured.
- **One machine.** Wall times depend on the hardware and on anything else
  running. Compare times only within one run on an idle machine.
- **Token counts** come from the model server. When it reports none, the engine
  estimates them and the record says so.
- **Seeds** reduce variation between runs but do not remove it (see "Seeds").

## Checking the runner

`pnpm test` runs the benchmark's own tests in `tests/bench-*.test.mjs`. They
cover:

- task loading and the task set
- the sandbox and the operator
- scoring, including mutation checks and attempts to replace hidden tests
- resuming
- the summary
- a full cell run through the host and engine, against a scripted model with no network or model server

The runner lives in [tools/bench](../../tools/bench). `cli.mjs` parses
options, and `lib/` holds one module per piece:

| Module | Contents |
| --- | --- |
| `tasks.mjs`, `validate.mjs` | Tasks and their checks |
| `sandbox.mjs` | The sandbox and the operator |
| `agent.mjs`, `prepare.mjs` | One cell |
| `score.mjs` | Scoring |
| `journal.mjs` | Results and resuming |
| `summary.mjs` | The summary |
| `ablations.mjs` | The ladder |
| `ollama.mjs` | The model server |
