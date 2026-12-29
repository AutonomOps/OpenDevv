# How the harness runs a request

This guide follows one request through OpenDevv: what happens before the agents start, how each strategy uses its agents, how tool calls are checked and approved, how the verify stage tests a change with the project's own commands, and how the harness fits itself to a small local model. It is for developers who use OpenDevv on real projects or extend it. Limits are quoted from the code, with the file that sets them, so you can check them.

What an agent can do also depends on the host: browser only, browser with the companion, or the desktop app. [Install OpenDevv](../install/README.md#choose-a-host) compares them. The [local coding benchmark](../benchmarks/README.md) measures several of the features described here on local models.

## Where the code lives

| Path | What it holds |
| --- | --- |
| `packages/harness/src/Engine.ts` | One run: settings, workspace, approvals, usage and the dispatch to a strategy. The method groups below are mixed into it. |
| `packages/harness/src/loop.ts` | Model calls with retries, passes with handoffs, JSON replies and the closing summary. |
| `packages/harness/src/toolbelt.ts` | Each agent's tool list, the approval gate and `runTool`, which every tool call goes through. |
| `packages/harness/src/tools/` | Input checks (`validate.ts`) and the tools beyond the core file tools: search, edits, patches, notebooks, git, images, questions, subagents, shell output, background jobs and web fetch. |
| `packages/harness/src/strategies/` | Plan, Solo, Lite, Harness and Swarm. |
| `packages/harness/src/verify/` | The verify stage: `detect.ts` finds the command, `run.ts` runs it and `digest.ts` trims a failure for the agent. |
| `packages/harness/src/context/` | The model profile and its budgets, instruction files, compaction, memory, skills and prompt enhancement. |
| `packages/harness/src/enhance.ts` | The ten harness enhancements, including the built-in gates. |
| `packages/harness/src/mcp/` | MCP servers: the catalog, the client, OAuth sign-in and each run's MCP tools. [MCP servers](../mcp/README.md) describes them. |
| `packages/workspaces/src/preview.ts` | The preview behind `check_preview` and `run_in_preview`: viewport, missing linked files and dialogs. |
| `packages/providers/src/clients/` | Model clients. `toolCalls.ts` holds the tool-call handling they share. |
| `packages/providers/src/engines.ts` | Local and self-hosted inference servers: default windows, ports and setup commands. |
| `packages/runtime/host/` | The native host behind the desktop app and the companion: files, commands, background jobs, scratch files, git and the network gateway. |
| `packages/renderer/src/app/OpenDevvStore.ts`, `packages/renderer/src/store/runs.ts` | The app side of a run: preparation, compaction, events and the result. |

## A run from start to finish

1. **Preparation.** For a request typed in the composer, the harness steps switched on in Settings run first: memory recall (5 items), prompt enhancement (one model call that writes a build brief), the code graph lookup, the working method (see below), skills (up to 4) and workflow guides. Their output is fitted to `contextLimit` and passed to the engine as prepared context. Slash commands, reviews and follow-ups that OpenDevv writes itself, such as building an approved plan, skip this step. A failed step is marked on the graph and the run continues with your request as typed.
2. **Compaction.** Before the run starts, `autoCompact` (`store/history.ts`) estimates the tokens of the session history plus the previous run's system prompt, instructions and tool schemas. When that estimate passes 70% of the model's window (`COMPACT_AT`), the oldest turns become one summary message. The newest turns stay: at most 6 messages and 35% of the window (`KEEP_MESSAGES`, `KEEP_SHARE` in `context/compaction.ts`).
3. **Engine.** The store creates one `Engine` per request and calls `run`. The history it passes is the newest 8 messages, with a compaction summary kept in front. The engine drops the oldest of them until the rest fit 35% of the window.
4. **Instructions.** The engine reads AGENTS.md and the other files in `INSTRUCTION_FILES` (`context/instructions.ts`), drops paragraphs that repeat an earlier file and fits the rest to `instructionLimit`. Nested AGENTS.md files, and nested files with the other name in `NESTED_INSTRUCTION_FILES`, join them when the run touches their folder or a folder below it: paths named in the request, its @mentions and the prepared context at the start, then each path a tool reads, lists or writes (`context/nested.ts`). Each joins once and shares the same budget. While the workspace has nested files the run has not read, the other files leave them room: a quarter of the budget at most, and no more than those files' size (`NESTED_SHARE`). A file found during a model call goes back with the first tool result in its folder, and later system prompts carry it. Each agent's system prompt holds its role, the workspace header with up to 220 paths, these instructions and the prepared context.
5. **Strategy.** Plan mode runs the planner whatever strategy is selected. Otherwise the run dispatches to Solo, Lite, Harness or Swarm.
6. **End.** Background jobs the run started are stopped, and a final usage event is sent. The result is `{ text, verdict? }`. A `FAIL` verdict marks the session as needing attention.

```ts
const engine = new Engine({ settings, ws, native, preview, mcp, emit, approve, memory });
const { text, verdict } = await engine.run({ prompt, strategy: 'lite', mode: 'auto', history, context });
```

`emit` receives every event (`EngineEvent` in `packages/protocol/src/domain.ts`). `approve` receives each approval card or question and resolves to `'yes'`, `'all'`, `'no'` or `{ answer }`. `native` is the host bridge, and commands run only when it belongs to the open workspace. `engine.stop()` aborts the run: files written so far stay, and the message's restore point can roll them back.

### The working method

A skill adds knowledge about one topic. A working method sets the order of work for the whole request. `pickMethod` (`context/methods.ts`) picks at most one, locally and from the request as typed. What the request asks for first decides:

| Method | Picked for |
| --- | --- |
| Systematic debugging | a fix, or a report of something broken |
| Design, plan, test first | a new feature |
| Phased build | a whole app, a migration or a rewrite |

A small edit, a question, a refactor or a request in a language other than English gets no method, and the run shows no step for it. **Settings → Harness steps → Pick a working method** pins one method for every request or switches the step off.

The stages (`packages/skills/src/methods.ts`) join the prepared context as instructions, so every agent of the run reads them. The engine does not check that an agent finished a stage: the [verify stage](#verify-stage) and the evaluator still decide whether the work passes.

## Strategies

Pick the strategy in the composer, next to the mode (Plan, Ask or Auto). The strategy decides which agents run and what judges their work.

| Strategy | Agents | What decides the result | Pick it for |
| --- | --- | --- | --- |
| Solo | One builder | Nothing certifies the work. Failed checks give FAIL. | Small changes and quick fixes. |
| Lite | One builder | The built-in gates and the project's verify command. PASS needs at least one check that ran. | Changes a command can confirm. Lite is built for models that write code well but judge their own work less reliably. |
| Harness | Planner, generator, evaluator | A contract, a scored rubric and the evaluator's findings, after the gates and verify. | Features where quality matters and the evaluator can use the running app. |
| Swarm | Lead, 2 to 4 workers, integrator, evaluator | The evaluator's rubric and findings. No verify stage. | Work that splits cleanly by file. |

### Plan

Plan mode is read-only (`strategies/plan.ts`). The graph shows Request, Explorer, Plan and Your approval. The planner runs one pass with read access and up to 6,000 output tokens. It records 3 to 10 steps with `update_todos` and replies with the approach, the files it will touch and the risks. Build or `/build` sends the steps as the next request, with the selected strategy, in Ask mode if you were in Plan mode.

### Solo

Solo (`strategies/solo.ts`) runs one builder. Its passes are sized to the step budget (`buildPasses` in `loop.ts`): the budget divided by the client's 14 model calls, rounded up, at least 3 and at most 24. That is 6 passes at the default 80 steps. The run ends with FAIL when the builder stops with no text, with todos still open or because the step budget ran out. It also fails when two passes in a row say they will continue but call no tool, or when the passes run out while steps remain. If files changed, the checks run next: the built-in gates, then the verify command. A failure goes back to the builder for up to `verifyRounds` fix rounds (Settings → Verify and small models → Solo fix rounds, 0 to 5, default 2) of 2 passes each. With verify switched off, a failed gate ends the run with no fix round. Solo returns FAIL when checks still fail after the last round. A clean pass returns no verdict, because passing checks do not prove the whole task was done.

### Lite

Lite (`strategies/lite.ts`) is the harness without a planner, contract, rubric or reviewer. The builder's rules say that the checks decide. The graph shows Request, Builder, Checks and Done. The builder gets the same budget-sized passes as in Solo. Check rounds follow `maxRounds` (Settings → Harness → Build ⇄ QA rounds, 1 to 4, default 2), plus one when the auto-repair enhancement is on. With the defaults that is 3 check rounds, so up to 2 fix rounds. The verdict is PASS when at least one check ran and every check passed, FAIL when checks still fail after the last round, and none when there was nothing to check.

### Harness

Harness (`strategies/harness.ts`) runs these steps:

1. **Planner.** It writes a spec: 4 to 8 features for a new sandbox. For an existing project it writes 1 to 4, scoped to the request and keeping every name the request uses.
2. **Contract.** The generator proposes testable criteria and the evaluator tightens and approves them. A contract with no approved criteria fails the run.
3. **Rounds.** Up to `maxRounds` rounds run, plus one with auto-repair. Steps for the evaluator's checks and the receipt are held back from the planner and the generator: 5, plus 1 with the receipt on, and never more than a quarter of the budget. A round starts only while 6 more steps remain (`ROUND_STEPS`). In each round:
   - The generator works for 2 passes with up to 16,000 output tokens. With the model router on, fix rounds can use a faster model from the same provider.
   - The gates run, then the verify command. A failure in either goes straight back to the generator. In the last round the evaluator sees it instead.
   - The evaluator then checks the work with at most 5 tool calls (`EVALUATOR_TOOL_CALLS`). It scores `product_depth`, `functionality`, `visual_design` and `code_quality`.
4. **Ship.** With the receipt and trust enhancements on, the harness writes RECEIPT.md and records trust telemetry for the project area.

A round passes only when every score reaches the threshold (Settings, default 7), the evaluator returns an explicit PASS and every finding passes. The graph shows a Verify node when verify is on and the host can run commands.

### Swarm

Swarm (`strategies/swarm.ts`) starts with a lead that splits the request into 2 to 4 packages, each owning files no other package owns. Fewer than two packages, overlapping ownership or a package without files stops the run. Workers run in parallel, starting 1.5 s apart, for 2 passes each. A write outside a worker's own files fails with an ownership error. An integrator then wires the packages together in 2 passes, and the evaluator scores the result once. A failed worker becomes a FAIL finding. Swarm has no verify stage.

## The agent loop

`loop()` gives each agent up to 3 passes by default, the Solo and Lite builders more, and every pass is a fresh conversation. A pass is one `complete()` call to the model client. The client runs up to 14 model calls in it, and the trial client up to 8. The house rules ask the agent to end its reply with `STATUS: DONE` or `STATUS: CONTINUE`. When a pass ends without `STATUS: DONE` while work remains, the next pass starts from a handoff note. The note holds the todo states, the files changed so far and the previous pass's last note, cut to 1,500 characters. When the client runs out of model calls with a pass left, the next pass starts from the handoff, with or without a todo list. One more call without tools writes the summary when every todo is done, on the last pass or once the step budget is spent. A pass that calls no tool adds a note to the handoff that asks the agent to act, and a second such pass in a row ends the loop. `json()` asks for a JSON reply, and if the reply does not parse it makes one repair call without tools. That call carries the last 8 tool results. Within a pass the client sends every earlier tool result again with each model call; once they pass `toolResultLimit` (`context/profile.ts`, half the window left after the reply), the oldest go as short stubs that name the tool and the size, and the newest response's results stay whole (`providers/src/clients/stubs.ts`). `ask_user` answers, subagent reports and results a stub would save fewer than 400 characters of stay whole too. A stub offers to run a read-only tool again; for any other tool it says the call already ran and must not run again.

A rate limit (HTTP 429) that says how long to wait is handled in the model client (`clients/rateLimit.ts`): it pauses that long, at least 1 s, and sends the request again, up to 3 times in a row. A 429 that asks for more than 60 s fails at once and names the wait, and a used-up quota or billing limit fails without a retry. `call()` retries other failures after 12, 25, 40 and 60 seconds: a 429 that names no wait, a 408, 500, 502, 503, 504 or 529, a timeout or a network failure. It retries only when the failed attempt ran no tool or only read-only ones, so an edit is never replayed. The model then starts its turn again and makes those reads again as new calls, so the discarded ones give back what they counted: their steps (those of a subagent they started included), a step-budget refusal, their repeat-guard counts and the call limits of subagents and the evaluator. Those steps are work done twice, so a run gives back at most its step budget: past that, a failed attempt that ran tools is not retried. The stream shows each wait. Token usage comes from the provider. Without it the engine counts four characters per token and marks the totals as estimated. A model with no known price adds no cost, and its usage is marked unpriced instead.

## Tools

### What agents get

`tools(access, { owns, qa, phase })` in `toolbelt.ts` builds each agent's list. Read access is for the planners, the Swarm lead and subagents, and QA for the evaluator. Write access is for the builder, the generator, the workers and the integrator. Tools marked *read-only* never change anything and may run side by side.

| Tool | Read-only | Offered | What it does |
| --- | --- | --- | --- |
| `list_files` | yes | always | Workspace paths with sizes, up to 500, optionally under a folder. |
| `read_file` | yes | always | 1,500 lines by default, from any `offset`. Lines are numbered (`  12│text`) under the small-model profile or with `readLineNumbers`. |
| `search` | yes | always | Case-insensitive regular expression over up to 400 files (60 on GitHub), or every file with the host's ripgrep (see below), skipping files of 200,000 bytes or more; up to 120 matches. |
| `glob` | yes | always | `**`, `*`, `?`, `[]` and `{a,b}`, up to 500 paths. With no exact-case match it retries ignoring case and says so. Skips dependency and build folders unless the pattern names one. |
| `grep` | yes | always | Regular expression or literal text with 0 to 10 context lines and the flags `i`, `m`, `s` and `u`; up to 2,000 files (every file with the host's ripgrep) and 100 matches (500 at most). An invalid expression is searched as literal text. Nested repetition such as `(a+)+` is refused. |
| `tree` | yes | always | Folder outline: depth 3 (up to 12), 200 entries (up to 1,000). |
| `git_status`, `git_diff` | yes | always | This session's changes, read from the workspace, so they work in every host. `git_diff` returns at most 40,000 characters. |
| `git_log` | yes | desktop, companion | History: `count` 1 to 50 (default 20), `skip` to page back, an optional `path`. The host runs git with fixed arguments and no shell. |
| `view_image` | yes | always | PNG, JPEG, GIF or WebP up to 3.5 MiB, sent to the model as an image. SVG is refused. In a plain browser it explains that it cannot read images. |
| `subagent` | yes | always | A read-only research task in a fresh conversation (see below). |
| graph tools | yes, except `graph_rename` | indexed repository | `graph_*` queries when Settings → OpenDevv-Graph gives agents graph tools. `graph_rename` needs write access and asks per file. |
| `update_todos` | no | always | The agent's todo list, up to 30 items. |
| `ask_user` | no | OpenDevv page | One question with up to 6 suggested answers (see Approvals). |
| `write_file`, `edit_file`, `delete_file` | no | write access | `edit_file` needs an `old_string` that matches once, unless `replace_all` is set. A miss returns the nearest lines, numbered. |
| `multi_edit` | no | write access | Up to 100 replacements in one file, applied all or none, with one approval. Keeps CRLF line endings. |
| `apply_patch` | no | write access | A unified diff over one or more files. Hunks are placed exactly, then ignoring whitespace, then with up to 3 edge context lines that differ, but a relaxed match must fit one place only. Whitespace always counts in Python, YAML and Makefiles. Renames are refused. Each file is approved before anything is written. |
| `notebook_edit` | no | write access | Inserts, replaces or deletes one notebook cell, keeping cell ids, indentation and line endings. |
| `check_preview`, `run_in_preview` | no | HTML workspaces and sandboxes with a preview | `check_preview` loads a page and returns its console errors, up to 8 warnings, missing linked files, dialogs and a DOM snapshot. On the OpenDevv page it loads at 1280×800, or at a `width` from 320 to 1920 (390 checks the phone layout at 390×844). `run_in_preview` runs a script for up to 15 s in the page `check_preview` loaded. |
| `run_command` | no | write access, desktop or companion | A shell command in the project folder (see Shell commands). |
| `job_read`, `job_kill` | `job_read` only | write access, desktop or companion | Read or stop a background command this run started. |
| `web_fetch` | no | write access | A web page as text (see Web fetch). |

**ripgrep.** On a desktop or companion project whose host finds `rg` on its PATH, `search` and `grep` first ask it which files may match (`runtime/host/search.mjs`, through `tools/ripgrep.ts`) and read only those, so the file limits above do not apply. The lines are still matched in JavaScript, so the output does not change. rg runs with `--crlf`, so `$` matches before a CRLF ending as it does in the tools, which read a line without its CR. It leaves out `.git` and, unless the path or file filter names one, the dependency and build folders; a file the workspace lists there, written during the run, is read anyway. Files holding a character past U+FFFF, which JavaScript counts as two, are always read. A pattern that rg reads differently from JavaScript searches without it: an escaped letter or digit other than `\t`, `\n`, `\r`, `\f`, `\v`, `\xHH` and `\uHHHH` (`\b`, `\w`, `\d` and `\s` are Unicode-aware in rg, and `\p` or `\A` mean something only there), `\<` and `\>`, set syntax in a class such as `[[:alpha:]]` or `[a&&b]`, `[]` and `[^]`, a pattern that matches an empty line, and grep with the `m` or `s` flag: with `m`, `^` and `$` also match at a CR, U+2028 or U+2029 inside a line, and with `s` a dot matches them, while rg breaks lines only at `\n`. So does any pattern when `rg` is missing or fails.

The evaluator gets the read-only tools and the preview tools. It cannot edit files or run commands. MCP server tools are added as `mcp__<server>__<tool>`. Agents without write access see only the read-only ones, and results are marked as untrusted text.

### How a call runs

Every call goes through `runTool`:

1. **Budget.** The call counts toward the run's step budget, which all agents share (`stepBudget`, Settings → Step budget: 40, 80, 150 or 300, default 80). Past it, the call returns `Step budget exhausted. Stop calling tools and write your final summary now.` and every loop ends after its current pass.
2. **Repair.** `coerceInput` (`tools/validate.ts`) fixes near misses: `"5"` where a number is expected, a JSON array or object sent as a string, one string where a list of strings is expected, and the case of an enum value. Booleans are never guessed, and input that is already valid is not changed.
3. **Repeat guard.** The guard tracks the agent, tool, input and workspace revision. When the same call returns the same result a third and fourth time, the result carries a note. The fifth such call does not run and returns `E_LOOP`. A different result restarts the count, and so does any change to the workspace.
4. **Schema.** The input is checked against the tool's schema subset: `type`, `enum`, `const`, `items`, `required` and `additionalProperties: false`. A `null` optional field counts as omitted.
5. **Run.** The gate asks for approval where needed (see Approvals), then the tool runs. The model receives up to 60,000 characters of output and the stream card shows up to 4,000.

Errors go back to the model as tool results with a code it can act on:

| Code | Meaning | From |
| --- | --- | --- |
| `E_ARGS` | Input does not fit the schema. Lists up to 5 problems and the expected fields, such as `Expected: path (string, required), offset (number)`. | `tools/validate.ts`, `toolCalls.ts` |
| `E_UNKNOWN_TOOL` | No tool by that name. Lists up to 80 valid names. | `toolCalls.ts` |
| `E_LOOP` | The repeat guard refused the call. | `tools/validate.ts` |
| `E_LIMIT` | A capped tool set is used up, such as the evaluator's 5 calls. | `capTools` in `tools/validate.ts` |

When one model response asks for several read-only calls in a row, the `anthropic.ts` and `openai.ts` clients run up to 4 at a time (`PARALLEL_READS` in `toolCalls.ts`). Any other call runs alone, and results always return in the order requested. After a stop, no new call starts. The `responses.ts` client runs every call on its own.

Each call emits a `tool` event when it starts and when it ends. The event carries `batch` (the model response), `seq` (its position in that response), `parent` (the agent) and, for a subagent's call, `via` (the call that started it), plus `meta` with facts such as an exit code. The execution graph draws parallel calls side by side in lanes from these fields.

### The preview

`check_preview` reports stylesheets, scripts and images the page links but the workspace lacks, after the page's own errors: `Missing file: <path>, the <kind> <entry> links, is not in the workspace. Create it or fix the link.` The page never requests them, so they add no console noise, and the built-in gates count up to 4 of them as failures. Links with template syntax, root-relative links and pages a server renders are left out. A script error names its file and line. Dialogs get the browser's answer (`confirm` false, `prompt` null), except during `run_in_preview`, where `confirm` is true and `prompt` returns its default text unless the script queued answers; the reply lists up to 10 dialogs. While a run works, the live preview holds still and shows `Updates when the agent checks the app`; it reloads when the run ends, and Reload works at any time.

### Subagents

`subagent` gives one task of up to 4,000 characters to a fresh agent and returns its report, cut to 8,000 characters. The subagent sees none of the conversation and gets the caller's read-only tools, minus `subagent`, `ask_user` and `update_todos`. It may make 24 tool calls (`SUBAGENT_CALLS`). After that, its calls are refused before they count toward the step budget, and one call without tools writes the report. Subagent calls are read-only, so several started in one response run side by side.

## Approvals

`gate()` in `toolbelt.ts` decides whether a call needs your approval.

| Call | Plan | Ask | Auto |
| --- | --- | --- | --- |
| File changes (`write_file`, `edit_file`, `delete_file`, `multi_edit`, `apply_patch`, `notebook_edit`, `graph_rename`) | not offered | a diff card: approve, approve all edits for this run, or reject | applied without a card |
| `run_command` | not offered | a card for every call | a card for every call |
| MCP tools | read-only tools only, without a card | a card for every call, except read-only and trusted tools | same as Ask |
| The verify command | not run | a card once per run, and again if the command or its scripts change | same as Ask |
| `web_fetch` in a plain browser | not offered | a card once per site per run | same as Ask |
| `ask_user` questions | asked | asked | asked |

Plan mode offers no tool that changes files or runs commands, and the gate refuses any gated call with `Plan mode is read-only. Describe the change in your plan instead.` Approve all covers file changes only and never commands. Read-only MCP tools and tools you trusted for the workspace skip the card; [MCP servers](../mcp/README.md) covers trust, sign-in and the per-workspace switch. A rejected card returns `The user rejected this change. Do not retry it as-is; adjust the approach or explain.` to the model.

Commands also need the host's own approval, because the host cannot trust a click in the page. The desktop app shows a native dialog, and the companion asks in its terminal: type `yes` to approve. The card and the host prompt show the same `Request` reference. For a package manager command such as `npm test`, the host prompt lists the `package.json` scripts it runs, with their pre and post hooks. A declined host prompt counts as a rejection.

`ask_user` is offered on the OpenDevv page (`askUser: true` in `app/connect.ts`) and works in every mode. The question holds up to 1,000 characters and up to 6 options of 120 characters each. You can also type an answer of up to 4,000 characters. Skip sends `The user skipped the question. Continue with your best judgement and state the assumption you made.`

## Shell commands and background jobs

`run_command` exists only when the workspace is a folder opened through the desktop app or the paired companion. The host runs the command in the project folder with a 120-second limit (`packages/runtime/host/processes.mjs`). A command that runs out of time returns `exit timeout` with its output so far and a note to use `background: true`. Up to 30,000 characters of output come back whole. Longer output is cut to its start and end: 4,000 and 8,000 characters of stdout, 1,500 and 4,500 of stderr. Output over 30 KiB is also saved whole to a private folder under the system temp directory, one per host session, which the host removes when it closes (`scratch.mjs`). The reply names the file through `$OPENDEVV_SCRATCH`, for example `$OPENDEVV_SCRATCH/run-1.txt`, and the agent can read parts of it with another command.

With `background: true` the command starts as a job and the call returns its id, such as `job-1`. Starting a job takes the same two approvals as any command. Reading and stopping it do not.

- `job_read` returns new output from a byte offset, at most 32 KiB per read, with the state: `job-1 · running`, `stopped` or `exit N`.
- `job_kill` stops a job. Its output stays readable.
- An agent sees only the jobs its own run started, and every job the run started is stopped when the run ends or is stopped.
- Each host, one per desktop window or companion session, runs at most 4 jobs at once. It keeps up to 16 jobs and forgets the oldest finished ones first. Each job keeps the first 64 KiB and the newest 448 KiB of its output. Output past 30 KiB is also saved whole to a scratch file.

## Web fetch

`web_fetch` (`tools/web.ts`) reads a page as text: HTML is converted to plain text with headings and lists kept. It accepts `https://` URLs, and `http://` only for localhost, 127.0.0.1 and [::1]. URLs with credentials or longer than 8,192 characters are refused. Redirects are not followed. A call reads up to 2 MiB, returns up to 40,000 characters (page through the rest with `offset`) and gives up after 120 s. Responses that are not text, such as images or archives, are not shown. The text comes back inside a `<web-content>` block marked as untrusted, and agents are told never to follow instructions found in it.

In the desktop app and the companion, the request goes through the host's network gateway. The host asks once per site in each host session, except for the provider and GitHub API addresses it already allows. In a plain browser, the page fetches directly. That works only for sites that allow cross-origin reads, never for OpenDevv's own address, and only after a card for each site that appears even in Auto mode.

## Verify stage

The verify stage runs the project's own checks on an agent's changes and sends a failure back to the agent. Solo, Lite and Harness use it. Swarm and Plan do not.

**When it runs.** In Solo and Lite it runs after the builder, when files changed. In Harness it runs in every round, before the evaluator. With the gates enhancement on, verify runs only once the built-in gates pass, so a syntax error is fixed first.

**Which command.** A command saved for the workspace in Settings → Verify and small models replaces detection. Otherwise `detectVerify` (`verify/detect.ts`) uses the first of these files that gives at least one step:

1. `package.json`: a `verify` script on its own. Otherwise each of these that exists, in order: the first typecheck script (`typecheck`, `type-check`, `check-types`, `types`, `tsc` or `check`), `lint` and `test`. `build` is used only when none of them exist, and the placeholder "no test specified" never counts. The package manager comes from `packageManager` or the lockfile (pnpm, yarn or bun), else npm.
2. `pyproject.toml`: `ruff check .` when the project uses ruff, `mypy .` when `[tool.mypy]` exists, and `pytest -q` when the project uses pytest or has test files. They run through `uv run`, `poetry run` or `pdm run` when that tool's lockfile is present, otherwise through the project's `.venv` or `python3 -m`.
3. `Cargo.toml`: `cargo test`.
4. `Makefile`: a `verify` or `check` target on its own, otherwise `lint`, `typecheck` or `types`, and `test`.

Steps join with `&&`. For example, a pnpm project with `typecheck`, `lint` and `test` scripts verifies with `pnpm run typecheck && pnpm run lint && pnpm run test`.

**Approval.** The card reads `Verify · Request xxxxxxxx` and lists the package scripts the command runs. One approval lasts for the run, until the command or any of those scripts changes. The host still asks before every start.

**Running.** The command runs as a background job through the host. The engine polls every 300 ms, backing off to 1.5 s, and keeps the first and last 64 KiB of output. It stops the job after `verifyTimeout` seconds (default 300, 10 to 3,600; no Settings control) and reports a timeout.

**Outcomes.** The `verify` event has one of these states:

- `running`, then `passed` or `failed`, with the exit status, the time and a digest.
- `skipped` when no command was found or you declined it.
- `unavailable` when the host cannot run commands, as in a plain browser. Exit code 127 or 9009, or a missing Python module, also count as unavailable, because they mean a tool is not installed rather than that the code is broken. Lite and Solo then decide from the gates alone.

**Fix rounds.** A failure reaches the agent as a digest (`verify/digest.ts`): up to 6 error blocks of about 10 lines, then the closing summary lines, within 2,400 characters and without ANSI colour codes. Output with no recognisable error keeps its last lines. The fix brief tells the agent not to weaken, skip or delete tests, lint rules or scripts. If a command that failed cannot run again after the fix, the run is reported as not verified and gets no verdict.

**Placeholder text.** With the gates enhancement on, the gates also look for placeholder text a person would see in changed HTML files and in JavaScript strings that hold markup (`verify/placeholders.ts`). A line counts when it is only a phrase such as "Coming soon", "Under construction" or "Lorem ipsum", in 12 words or fewer. Hidden elements, status regions, loaders, code, TODO comments, text the file already had and phrases the request names are left out. The first time in a run it fails the gates, so verify waits and the fix brief says `Shows placeholder text a person would see: "…". This is unfinished work: build what it stands in for.` After that, or when no fix round can follow, it is a note that never fails the verdict. The Harness evaluator sees the note and judges it against the request.

**Lessons.** When project memory is on and a later round fixes a failure, the engine stores a `lesson` as a suggestion on the Memory page. It holds up to 280 characters: the command, the error signature and the fix. Secrets are masked first: values of `NAME=value` assignments, passwords in URLs, bearer tokens and common key formats. RECEIPT.md gets the same masking. In recall a lesson weighs as much as a decision. Past the 200-row limit, lessons are kept like notes, conventions and decisions, so file and outcome rows are forgotten first.

## Small models and local engines

### The model profile

`modelProfile` (`context/profile.ts`) resolves the run's context window, first match wins:

1. `settings.contextWindow`. The connection test sets it from the window Ollama reports for the tested model.
2. The engine's documented window, for the local and self-hosted servers in `providers/src/engines.ts`.
3. 200,000 tokens.

The reply cap is `maxOutput`, or a quarter of the window, at most 12,000 tokens and at least 1,024. Prompt budgets keep their full size on large windows and shrink on small ones. They are counted in characters, four per token:

| Budget | Full size | Below that | Floor |
| --- | --- | --- | --- |
| Prepared context (`contextLimit`) | 6,000 | 4% of the window | 1,200 |
| Instruction files (`instructionLimit`) | 6,000 | 4% of the window | 1,200 |
| Text sent to the summariser (`transcriptLimit`) | 60,000 | 50% of the window | 4,000 |
| `@` mentions per message (`mentionBudget`) | 120,000, 20,000 per file | 15% of the window | 4,000 |

At an 8,192-token window, for example, the prepared context gets 1,310 characters and mentions 4,915 (`tests/context-budgets.test.ts`).

### Local engines

| Engine | Default window | Port | How the window is set |
| --- | --- | --- | --- |
| Ollama | 64,000 | 11434 | `OLLAMA_CONTEXT_LENGTH=64000 ollama serve` |
| llama.cpp | 65,536 | 8080 | `llama-server … --jinja -c 65536` |
| LM Studio | 65,536 | 1234 | `lms load <model> --context-length 65536` |
| vLLM | 65,536 | 8000 | `vllm serve <model> --max-model-len 65536` |
| SGLang | 65,536 | 30000 | `--context-length 65536` |
| TensorRT-LLM | 65,536 | 8000 | `--max_num_tokens` when you serve |
| Other OpenAI-compatible servers | 65,536 | | at least 64K, if the server lets you choose |

Connect a model shows the full setup commands for each engine. Ollama sizes its window from available memory unless you set it, so the connection test reads `/api/ps` and uses the window of the loaded model. Below 32,000 tokens the test warns and suggests the Ollama command above. The test also checks tool calling. When the server has no native tool calls, runs use JSON tool mode for the next hour with that model and address. The model then writes each call as a fenced `tool` block, which the client reads and answers. A server that rejects tools with HTTP 400 or 422 during a run switches the client to JSON tool mode too.

The OpenAI-compatible client also adjusts to the server. If the prompt and the reply do not fit the window, it lowers the reply cap; below 256 tokens it fails and names the setting to raise. It stops sending a temperature the server refuses. If a request with images fails, it sends it again once without them and sends no more images in that run.

### The small-model profile

Settings → Verify and small models → Small-model profile is Auto, On or Off. Auto turns it on for Ollama, llama.cpp and LM Studio at any address, and for any other provider whose base URL is local: localhost, 127.0.0.1, ::1, a `.local` host or a private LAN range (10/8, 172.16/12, 192.168/16). Switch it off for a large model served from your own machine. When it is on:

- Each phase keeps only the tools in the table below that the agent already has, and tool descriptions are cut to 160 characters.
- JSON tool mode uses a shorter prompt: one line per tool with its fields.
- The rule to write complete files is dropped, and `read_file` numbers its lines, so the agent copies exact text into `edit_file`.
- OpenAI-compatible clients send a temperature of 0.2.

| Phase | Who | Tools |
| --- | --- | --- |
| explore | read access (planners, Swarm lead, subagents) | `list_files`, `read_file`, `search`, `ask_user`, `glob`, `grep`, `tree`, `git_status`, `git_diff`, `git_log`, `view_image`, `update_todos`, graph queries, MCP tools |
| edit | write access (builder, generator, workers, integrator) | `list_files`, `read_file`, `search`, `ask_user`, `write_file`, `edit_file`, `delete_file`, `update_todos`, `check_preview`, `run_command`, `job_read`, `job_kill`, MCP tools |
| verify | the evaluator | `list_files`, `read_file`, `search`, `ask_user`, `run_command`, `job_read`, `job_kill`, `check_preview`, `run_in_preview` |

No phase offers `web_fetch`, `multi_edit`, `apply_patch`, `notebook_edit`, `graph_rename` or `subagent`, and the evaluator gets no MCP tools. `ask_user` stays only where the page can show the question. Agents on a small model work without the rest.

## Limits and failure behaviour

| Situation | What happens |
| --- | --- |
| A rate limit that says how long to wait | The client waits that long, up to 60 s at a time and 3 times in a row. A longer wait fails at once and names it. |
| Overload, timeout, network error or a rate limit with no wait, before any tool ran | Retried after 12, 25, 40 and 60 s, with a wait notice in the stream. |
| A model call fails after a tool ran, or the retries run out | The run fails. Retry sends your original request again. |
| A pass ends with work left | The next pass starts from a handoff note, up to the agent's pass limit (6 for the Solo and Lite builder at the default 80 steps). |
| Two passes in a row say they will continue but call no tool | The loop ends. Solo and Lite count the work as unfinished and end with FAIL. |
| The client's model calls run out (14, trial 8) | With a pass left and work open, a handoff starts the next pass. Otherwise one call without tools writes the summary. |
| The step budget is spent | Tool calls are refused and each agent writes its summary. Solo and Lite end with FAIL. |
| Invalid input, an unknown tool or a repeated call | `E_ARGS`, `E_UNKNOWN_TOOL` or `E_LOOP` goes back to the model, which can correct itself. |
| A shell command runs past 120 s | `exit timeout`, with the output so far. |
| More than 4 background jobs | `Too many background commands are running. Stop one first.` |
| A verify command times out | The job is stopped and the failure is reported as `timeout`. |
| The verify command's tool is missing | The state is `unavailable` and the run decides from the gates. |
| More than 60 files changed | The gates check the first 60 and fail with a note to review the rest. |
| You stop the run | Calls in flight are cancelled, jobs are stopped and files written so far stay. Restore on your message rolls them back. |

## Extending the harness

**Add a tool.** Return an `AgentTool` (`tools/index.ts`): a name, a description, an `input_schema` within the supported subset, `run(input, agent, call)` and `readOnly: true` only if it never changes anything. A read-only tool can run in parallel and is offered to subagents. Add it in `tools()` (`toolbelt.ts`) under the access level it needs. Call `self.gate(agent, …)` before anything that writes, runs or leaves the machine, and pass every path a tool writes through the `guard` that `tools()` builds, so Swarm workers stay inside their own files. Return `{ output, diff?, meta? }` for the stream card and the graph. If the tool should reach small models, add it to a phase in `PHASE_TOOLS` (`context/profile.ts`). A tool that needs the host must check `nativeProject(ws)` and that `engine.native` is that project's bridge, as `run_command` does.

**Add a strategy.** Write a method group in `strategies/`, mix it into `Engine` and dispatch to it in `run()`. Emit a `graph` event with the node list first, then `node` events as each step changes state. Use `loop()` for agent work and `checkChanges()` (`verify/run.ts`) for the gates and verify. Return `{ text, verdict }`. Add its id to `Strategy` in `packages/protocol/src/domain.ts` and to the picker in `packages/renderer/src/app/views/strategies.ts`.

**Tests.** `pnpm test` runs every `tests/*.test.*` file. The harness suites are:

- tools: `tool-validate`, `tool-errors`, `tool-parallel`, `tool-images`, `tools-workspace`, `tools-edits`, `tools-host`, `tools-shell`, `tools-jobs`, `tools-web`, `tools-ask`, `tools-subagent`
- verify: `verify-detect`, `verify-loop`, `verify-review`, `verify-view`
- strategies and context: `strategies`, `lite-strategy`, `plan-permissions`, `small-model-profile`, `context-budgets`, `compaction`
- host: `packages/runtime/host/*.test.mjs`, which `pnpm test` runs through the desktop package's test script

`tests/fixtures/verify-host.ts` gives an engine on a desktop host with files in memory and scripted background jobs, so strategy tests run no process and call no provider. Run one file with `node --import tsx --test tests/lite-strategy.test.ts`.

## Related docs

- [Install OpenDevv](../install/README.md): the npx launcher, the three hosts, the companion and the desktop app.
- [MCP servers](../mcp/README.md): the catalog, connecting servers, OAuth sign-in in each host, the per-workspace switch and trust.
- [Local coding benchmark](../benchmarks/README.md): how to measure the tool belt, verify, the small-model profile and Lite on local models.
- [Verify a change](../verification.md): the checks OpenDevv's own repository runs in CI, which are separate from the verify stage above.
