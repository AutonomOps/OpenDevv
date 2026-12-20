# Testing OpenDevv

This guide describes every test suite in the repository: what it checks, the command that runs it, what it needs, how long it takes and which CI job runs it. [Verify a change](../verification.md) covers the CI workflow, the visual baseline, the graph build-up benchmark, the packaged desktop checks and the recovery suite in more depth. This guide links to it rather than repeating it.

Times come from one passing run of each command at commit 42c7b4a on an Apple M3 Max with macOS 27.0, Node.js 22.13.1, pnpm 12.29.0 and Google Chrome 159. Expect other times on other machines and on CI. Counts, such as the number of tests, are from the same commit and grow as tests are added.

## Contents

1. [Before you start](#before-you-start)
2. [Recommended order](#recommended-order)
3. [The fast gate](#the-fast-gate)
4. [Unit and integration tests](#unit-and-integration-tests)
5. [Browser suites](#browser-suites)
6. [Desktop suites](#desktop-suites)
7. [Recovery suite](#recovery-suite)
8. [Snapshots, visual baselines and screenshots](#snapshots-visual-baselines-and-screenshots)
9. [Benchmarks](#benchmarks)
10. [Release checks](#release-checks)
11. [What CI runs](#what-ci-runs)
12. [Flaky tests: lessons from CI](#flaky-tests-lessons-from-ci)
13. [Write a new test](#write-a-new-test)
14. [Troubleshooting](#troubleshooting)

## Before you start

| Requirement | Version | Needed by | Notes |
| --- | --- | --- | --- |
| Node.js | 22.13 or later | Everything | Set by `engines` in package.json. CI uses Node 22, and Node 24 in the Electron job. |
| pnpm | 12.29.0 | Everything | Set by `packageManager`. Through `devEngines`, pnpm downloads this version when another one starts. |
| Dependencies | `pnpm install --frozen-lockfile` | Everything | Installs Playwright, tsx, TypeScript, esbuild, the Electron package and the workspace packages. |
| Google Chrome | Stable channel | Browser suites, the web half of the recovery suite, visual captures | Playwright starts the installed Chrome. See [Chromium instead of Chrome](#chromium-instead-of-chrome). |
| Electron runtime | 45.7.0 | Desktop suites, the desktop half of the recovery suite | `pnpm --filter @opendevv/desktop exec install-electron` downloads it if it is missing. `pnpm test:desktop` runs that step first. |
| PostgreSQL server tools | `initdb`, `postgres` and `pg_ctl` in one folder | The trial database test in `pnpm test` | Found on PATH or in the folder that `OPENDEVV_TEST_PG_BIN` names. Without them, or as root, that test is skipped. |
| FFmpeg and FFprobe | | `pnpm verify:tour` | Read the published films, previews and gallery stills. |
| python3 | Optional | The Python tasks in tests/bench-validate.test.mjs | Those tasks are skipped without it. |

### Chromium instead of Chrome

Every browser suite starts Playwright with `channel: process.env.OPENDEVV_CHROMIUM ? undefined : 'chrome'`. To use Playwright's own Chromium, install it once and set the variable:

```sh
pnpm exec playwright install chromium
OPENDEVV_CHROMIUM=1 pnpm test:web
```

Use Google Chrome for the tour, whose H.264 playback checks need Chrome's codecs ([Browser and release checks](../verification.md#browser-and-release-checks)).

## Recommended order

Run the cheap checks first. Each later step needs the build or the server of an earlier one.

1. **Fast gate.** These five commands need no server or browser. `pnpm check` runs the same five with the build before the tests, as CI does.

   ```sh
   pnpm lint && pnpm typecheck && pnpm test && pnpm build && pnpm test:tools
   ```

2. **One server.** In a second terminal, serve the build on 127.0.0.1:3001 and keep it running. `OPENDEVV_BROWSER_ONLY=1` turns off the local companion, as on CI. Plain `pnpm start` also works for the suites.

   ```sh
   OPENDEVV_BROWSER_ONLY=1 pnpm start
   ```

   The server serves the last successful build. Run `pnpm build` again after changing client code or templates, and restart the server after changing server code.

3. **The suites for your change.** The [boundary table](../../CONTRIBUTING.md#choose-the-right-boundary) names the check for each area. While you iterate, run one suite directly, for example `node tests/mcp-catalog.mjs`.
4. **The browser groups.** `pnpm test:web`, `pnpm test:panels` and `pnpm test:scenario`, against the same server.
5. **Desktop.** `pnpm test:desktop`, then `pnpm test:recovery`. The web half of the recovery suite uses the server from step 2.
6. **Before a release.** `pnpm verify:release`, `pnpm verify:tour`, the [package check](#the-npx-package) and the [packaged app checks](../verification.md#desktop-checks).

## The fast gate

| Command | What it checks | Needs | Time |
| --- | --- | --- | --- |
| `pnpm lint` | tools/lint.mjs parses every JS and TS file under apps, packages, tools, tests and docs (1,047 files) without running it. It reports syntax errors, `debugger` statements and duplicate keys in object literals. It skips node_modules, dist, build, coverage, test-results and playwright-report. | | 2 s |
| `pnpm typecheck` | `tsc` for the root project and for apps/web, then the `typecheck` scripts of the trial and desktop packages. | | 6 s |
| `pnpm test` | node:test over tests/\*.test.\* (146 files, 1,202 tests), then `pnpm -r --if-present test` in the five workspace packages (133 tests). | Optional PostgreSQL tools and python3 | 32 s |
| `pnpm build` | tools/build.mjs compiles the 69 page templates and bundles the renderer, workers, fonts and vendor files into apps/web/dist. It also builds the desktop preload and the companion bridge. It stops if apps/cli/package.json has a different version from package.json. | | 4 s |
| `pnpm test:tools` | `node --test tests/tools.mjs`: 9 tests of the graph command line and its MCP server, the Git hooks, rename safety and the local CodeHawk review. Each test uses a fresh Git repository and a clean environment, with no live HTTP. | `pnpm build`: the graph command line loads apps/web/dist/dist/present.js | 4 s |

`pnpm check` runs all five, with the build before the tests, and stops at the first command that fails. It took 48 s. The CI job "Agent flows and release checks" runs it.

## Unit and integration tests

`pnpm test` first runs `node --import tsx --test tests/*.test.*`. tsx loads the TypeScript files, and the test runner runs each file in its own process.

### What the files in tests/ cover

| Area | Files | Examples of what they check |
| --- | --- | --- |
| Agent engine and tools | 29: `tool-*` (except `tool-graph-*` and `tool-hover`), `tools-*`, `loop-*`, `compaction`, `context-*`, `nested-instructions`, `small-model-profile`, `marker-copies`, `plan-permissions` | The tool belt of each kind of run, edits after one approval, output limits, parallel reads, retries, step budgets, compaction |
| Harness and verify | 13: `harness-*`, `lite-strategy`, `strategies`, `verify-*`, `contract-checks`, `placeholders`, `enhancer-usage`, `preparation` | Contract approvals, rubric verdicts, verify commands per project type, fix rounds, placeholder detection |
| Providers and connections | 12: `providers`, `provider-*`, `*rate-limit`, `responses`, `connect-*`, `doctor-evidence`, `protocol-errors`, `receipt-usage`, `trial-client` | Wire destinations, deadlines, key storage per tab, waits after a refused request, streaming tool calls |
| MCP | 11: `mcp-*`, `redirects` | The catalog, HTTP and stdio servers, OAuth discovery, sign-in and refresh, images in tool results |
| Graph, Ask Code and widgets | 16: `graph-*`, `ask-code-*`, `widgets`, `codeviz-index` | Indexing per language, cache and recovery, rename, sharing consent, Ask Code streams, one gallery case per widget |
| Workspaces, GitHub and terminal | 9: `workspace-*`, `github-*`, `terminal-jobs` | Grants, identity, patches and exports, sandboxes and approvals, pinned GitHub reads, background jobs |
| Preview | 6: `preview-*` | Console and dialog records, missing files, reloads, viewport sizes |
| Renderer views | 12: `agent-lanes`, `approval-cards`, `transcript-rows`, `wait-rows`, `tool-graph-*`, `tool-hover`, `shell-layout`, `composer-focus`, `memory-*`, `mascot-scheduler` | Lanes per agent, approval cards, transcript and wait rows, the execution graph, memory filters and recall |
| Extra tools | 24: `extras-*`, `amplify-*`, `classic-*`, `compare-cache`, `dashboard`, `flowiq-*`, `insights-*`, `million-models`, `prompt-export`, `review-*`, `studio-*`, `testpilot-*`, `workflow-import` | Project binding, credential scrubbing, storage failures, budgets, stale results |
| 3D and visuals | 4: `x3g-engine`, `stage-transforms`, `studio3d-checks`, `brand-mark` | The 3D engine on real three.js, object transforms, asset checks, the brand mark |
| Benchmark runner | 7: `bench-*` | Tasks, the sandbox, scoring, resuming, the summary, and a full cell on a scripted model |
| Build, lint and launcher | 3: `lint`, `stage-layout`, `launcher-server` | The lint tool, how the build merges pages from several packages, the launcher's server on ephemeral ports |

### Workspace packages

`pnpm -r --if-present test` then runs the `test` script of every workspace package that has one.

| Package | Its test script | Tests | What they cover |
| --- | --- | --- | --- |
| `@autonomops/opendevv` (apps/cli) | `node --test test/*.test.mjs` | 29 | Flags, version and help, signals and the Electron child process, the state folder, key proofs, port choice |
| `@opendevv/companion` | `node --test *.test.mjs` | 7 | Pairing codes, origin and host checks, throttled attempts |
| `@opendevv/desktop` | `node --test *.test.mjs ../../packages/runtime/host/*.test.mjs` | 78 | Profiles, the app protocol, window sizes, and the native host: project grants, file access, secrets, command approvals, jobs, Git, images, MCP launches, the OAuth callback, scratch files and search |
| `@opendevv/trial` | `tsx --test test/*.test.ts` | 13 | Policy checks, and one integration test on a disposable PostgreSQL cluster |
| `@opendevv/template-compiler` | `node --test` | 6 | Bindings, CSS and HTML parsing, nested pages and loader paths |

### Run one file or one test

```sh
node --import tsx --test tests/ask-code-quick-look.test.ts
node --import tsx --test --test-name-pattern="stays hidden while a request runs" tests/ask-code-quick-look.test.ts
node --test apps/cli/test/ports.test.mjs
pnpm --filter @opendevv/desktop test
```

`--test-name-pattern` takes a regular expression and runs only the tests whose names match it. Name the file as well: with the whole glob, every file still loads, and the summary counts the files rather than the matching tests.

### Tests with extra requirements

- **Trial database.** apps/trial/test/integration.test.ts starts a PostgreSQL cluster on a private Unix socket and removes it afterwards. It looks for `postgres`, `initdb` and `pg_ctl` together on PATH, or in `OPENDEVV_TEST_PG_BIN`. CI checks the three tools first, so the test cannot skip there. To run it the same way locally, use `OPENDEVV_TEST_PG_BIN="$(pg_config --bindir)" pnpm check`.
- **Benchmark tasks.** tests/bench-validate.test.mjs proves each of the 30 tasks in tools/bench/tasks: the hidden check fails on the starting repository and passes with the reference solution. It allows twice the declared timeouts. The Python tasks need python3.
- **Git history.** tests/stage-transforms.test.ts compares the 3D objects with a file from history. In a shallow clone it skips that comparison.

## Browser suites

The browser suites drive Google Chrome with Playwright against the server on http://127.0.0.1:3001/. Start it first, as in [Recommended order](#recommended-order). Playwright starts each browser with a new temporary profile, so no suite reads your own Chrome profile.

To test another server of the same build, set `OPENDEVV_BASE`, for example `OPENDEVV_BASE=http://127.0.0.1:3181/`. The suites built on tests/host.mjs, tests/memory-page.mjs, tests/tour.mjs and the tools/tour scripts read it. tests/web.mjs, agent-flow.mjs, browser-diagnostics.mjs, routes.mjs, gallery.mjs, games.mjs and the recovery runner always use 127.0.0.1:3001.

### pnpm test:web

`pnpm test:web` runs the suites below in this order and stops at the first failure. Together they took 4 min 24 s.

| Suite | Command | What it checks | Time | CI job |
| --- | --- | --- | --- | --- |
| Workspace | `node tests/web.mjs` | Direct requests for the preview page and malformed paths are refused. Navigation, isolated previews and workers, graph indexing, the Ask Code Quick Look views, settings, and 9 viewport sizes. | 20 s | Workspace and tour |
| Scroll shadows | `node tests/scroll-shadows.mjs web` | The edge shadows of the connection dialog at the top, middle and bottom, in both themes, with and without reduced motion | 5 s | Workspace and tour |
| Graph workers | `node tests/graph-workers.mjs web` | The layout and input workers cancel, restart and replace work, and the layout matches a serial run | 1 s | Workspace and tour |
| Typing | `node tests/workbench-typing.mjs web` | Rapid typing is kept in Skills, Ask Code, repository search and model settings | 2 s | Workspace and tour |
| Protocol choice | `node tests/responses-connect.mjs web` | The protocol selector of one provider card: default, opt-in, reload and reset. In Chrome, also a connection test on intercepted traffic that does not save the draft key. | 2 s | Workspace and tour |
| Editor | `node tests/workbench-editor.mjs web` | An aborted save and its retry, equal-length diffs, CRLF files, a refused stale save and draft recovery | 3 s | Workspace and tour |
| Branches | `node tests/workbench-branches.mjs web` | Branch comparison through the real GitHub client, with GitHub's API answered at the network boundary: four changes, a missing branch, a restored comparison | 1 s | Workspace and tour |
| Data | `node tests/workbench-data.mjs web` | An unreadable export is refused and verified files are recovered. A removal leaves neighboring files, sessions and memory alone. | 2 s | Workspace and tour |
| CodeHawk webhook | `node tests/codehawk-webhook.mjs web` | Signed webhook requests over an in-process bridge. The review artifacts match an independent graph review of the same Git range. | 2 s | Workspace and tour |
| Tour | `pnpm test:tour` | The film player at /tour and offline from docs/tour/index.html, with and without JavaScript: chapter links, step navigation, playback recovery, 5 viewport sizes | 93 s | Workspace and tour |
| Agent flow | `pnpm test:agent` | Solo and Harness runs on a simulated model, the verify loop for Solo and Lite, and Solo's tools on a simulated desktop host: parallel reads, a failing check, a fix and a dev server job | 40 s | Agent flows and release checks |
| Diagnostics | `pnpm test:diagnostics` | The built-in self-tests of the app, the games and every extra tool, including the 3D Studio render checks. Writes test-results/diagnostics.json. | 7 s | Agent flows and release checks |
| Routes | `pnpm test:routes` | Each of the 69 built pages against its entry in tests/route-expectations.mjs. Writes test-results/routes/report.json. | 15 s | Standalone routes, npx launcher |
| Gallery | `pnpm test:gallery` | tests/gallery.mjs (graph guide, design library tabs, a GLB export from 3D Assets checked by the glTF validator, 3D Studio, diagram presentation), then the `--check` runs of tools/tour/features.mjs and tools/tour/preparation.mjs | 44 s | Gallery and games |
| Games | `pnpm test:games` | The 17 games in tests/game-cases.mjs, played with real mouse and keyboard input. Pass ids to play some, for example `node tests/games.mjs brick-breaker`. | 26 s | Gallery and games |

### pnpm test:panels and pnpm test:scenario

| Suite | Command | What it checks | Time | CI job |
| --- | --- | --- | --- | --- |
| Shell panels | `node tests/shell-panels.mjs` | The sidebar that folds into a rail, the explorer, the workbench and their keyboard contract (52 checks) | 10 s | Agent flows and release checks |
| Tool graph | `node tests/tool-graph.mjs` | Tool calls as nodes of the AI Coding execution graph, from a recorded session and the real event reducer | 5 s | Agent flows and release checks |
| Graph build-up | `node tests/graph-buildup.mjs` | The first index drawn live, the graph behind the header icon and its Ask drawer | 25 s | Agent flows and release checks |
| MCP catalog | `node tests/mcp-catalog.mjs` | Search, category chips, the connect drawer against a local fixture server, tool trust, workspace switches, the custom server form and focus (65 checks) | 8 s | Agent flows and release checks |
| Memory page | `node tests/memory-page.mjs` | Editing, filter chips, recalled marks, contrast in both themes, no sideways scroll on a phone (38 checks) | 4 s | Agent flows and release checks |
| Rehearsal | `pnpm test:scenario` | `tools/tour/rehearse.mjs --draft` rehearses every film in the tour catalog, drafts included, with simulated services | 93 s | Workspace and tour |

`pnpm test:panels` runs the first five, in Chrome, in this order. Together they took 52 s. Pass `desktop` to one of the first four to run it in Electron.

### Captures and reports

`OPENDEVV_CAPTURE=1` keeps screenshots: routes in test-results/routes, games in test-results/games and tour pages in test-results/tour. With captures on, routes.mjs checks one page at a time, as on CI. Otherwise it checks three at once. The suites also write JSON reports under test-results/, which Git ignores.

## Desktop suites

`pnpm test:desktop` needs `pnpm build`, but no server. It runs these commands in order and stops at the first failure. Together they took 1 min 22 s.

| Step | Command | What it checks | Time |
| --- | --- | --- | --- |
| Runtime | `pnpm --filter @opendevv/desktop exec install-electron` | Downloads the Electron runtime if it is missing | 0 s |
| Smoke | `node apps/desktop/smoke.mjs` | Renderer isolation, folder access, conflicting file changes, grant invalidation on reload, previews and workers. It logs the time to the home screen. | 7 s |
| Lifecycle | `node tests/desktop-lifecycle.mjs` | Same-named projects in two windows, a cancelled request, damaged preferences, streamed answers through the native transport, and TERM while a window loads | 3 s |
| Host suites | `node tests/<suite>.mjs desktop` for scroll-shadows, graph-workers, workbench-typing, responses-connect, workbench-editor, workbench-branches, workbench-data and codehawk-webhook | The same checks as in Chrome | 16 s |
| Panel suites | `node tests/<suite>.mjs desktop` for shell-panels, tool-graph, graph-buildup and mcp-catalog | The same checks as in Chrome. The MCP run replaces the keychain in the main process and stops at the OAuth sign-in choice. | 55 s |

CI runs `pnpm test:desktop` in "Electron smoke and packaging" on macOS 15 (Apple silicon), then repeats the smoke and lifecycle tests on the packaged app ([Desktop checks](../verification.md#desktop-checks)).

### Windows and temporary profiles

Each desktop check starts its own Electron app and opens a real window on your screen. Leave the windows alone while a suite runs.

- Every launch gets a new profile in the system's temporary folder (`node -p "require('os').tmpdir()"`), passed as `--user-data-dir`. `HOME` and `USERPROFILE` point at the same folder, so no run reads or changes your own OpenDevv profile.
- The folder names show the owner: `opendevv-host-` for suites built on tests/host.mjs, `opendevv-recovery-` for the recovery runner, `opendevv-smoke-` for the smoke test, `opendevv-windows-` for the lifecycle test and `opendevv-install-` for tests/macos-install.mjs.
- The native host refuses a data directory behind a symbolic link, and macOS's temporary folder is one. tests/host.mjs and tests/desktop-lifecycle.mjs therefore pass the profile's real path. Do the same in a new launcher.
- A suite closes its app and deletes its profile when it ends, also when it fails.
- `pnpm desktop` from a checkout uses its own profile, `OpenDevv Dev` in the system's application data folder, so it never hands over to an installed OpenDevv. An explicit `--user-data-dir`, as the tests pass, always wins.

An interrupted run, for example after Ctrl+C, can leave Electron processes and profile folders behind. When no suite is running, list and stop the processes, then list the folders before you delete them:

```sh
pgrep -fl 'opendevv-(host|recovery|smoke|windows|install)-'
pkill -f 'opendevv-(host|recovery|smoke|windows|install)-'
tmp="$(node -p "require('os').tmpdir()")"
find "$tmp" -maxdepth 1 -type d \( -name 'opendevv-host-*' -o -name 'opendevv-recovery-*' -o -name 'opendevv-smoke-*' -o -name 'opendevv-windows-*' -o -name 'opendevv-install-*' \)
```

The pattern matches the profile path in the command lines of the test apps and their helper processes, not an OpenDevv you started yourself.

### macOS disk image

tests/macos-install.mjs checks a trusted local DMG, such as one built by the desktop package's `dist:mac` script: it verifies and mounts the image, copies the app into a temporary folder, launches the copy twice and removes it. Run it with `node tests/macos-install.mjs path/to/OpenDevv.dmg`. CI does not run this test.

## Recovery suite

`pnpm test:recovery` runs `node tests/recovery/runner.mjs web`, then the same with `desktop`. The web half needs the server on 127.0.0.1:3001. The desktop half needs the Electron runtime. [Recovery checks](../verification.md#recovery-checks) describes the method.

- The runner bundles each tests/recovery/\*.cases.mjs file with esbuild, with the real modules it imports, and runs it inside the page.
- Each case reads a serializable result with its input, with the input removed or changed, and with the input restored. A row also fails when the inputs or browser storage changed.
- Then come the layout checks of the shell, the games and the workbench, and the standalone pages with storage available, blocked and restored.
- Each host ran 790 scenarios: web in 2 min 28 s, desktop in 2 min 26 s.
- A case file gets 300 s, or 600 s with `CI` set. The runner writes test-results/recovery-web.json and test-results/recovery-desktop.json with the expected and observed values of every row.

CI runs the web half in "Recovery in Chrome" and the desktop half in "Electron smoke and packaging".

## Snapshots, visual baselines and screenshots

| Check | Command | What it compares |
| --- | --- | --- |
| Tool belt snapshot | `node --import tsx --test tests/tool-belt.test.ts` | The name, description, input schema and read-only flag of every tool, per kind of run, against tests/fixtures/tool-belt.json. After a deliberate change, regenerate it with `UPDATE_SNAPSHOTS=1 node --import tsx --test tests/tool-belt.test.ts` and review the diff. |
| 3D stage hashes | `node --import tsx --test tests/stage-transforms.test.ts` | One SHA-256 per 3D utility object against tests/fixtures/stage-transforms.json. Record again with `OPENDEVV_RECORD_STAGE=1 node --import tsx --test tests/stage-transforms.test.ts`. |
| Visual baseline | `node tests/visual-baseline.mjs capture <dir>`, then `node tests/visual-baseline.mjs compare <dir>` | 30 images: AI Coding, Ask Code, MCP, Settings and Memory at 1440, 1024 and 390 px, in light and dark. Capture took 12 s and compare 14 s. See [Visual baseline](../verification.md#visual-baseline) for the thresholds. |
| Visual pairs | `node tests/visual-pairs.mjs web <dir> --record`, then `node tests/visual-pairs.mjs web <dir>` | Three screens: MCP at 1200×800 in light and 924×760 in dark, Skills at 390×760 in light. On MCP, a search must change the image and clearing it must restore it. Any changed pixel fails, except that Electron may differ in up to 4 pixels by one channel level. A failing capture is written to test-results/visual-pairs. Record took 2 s and compare 3 s. |

Both tools run the web capture against the server on 127.0.0.1:3001, or at `OPENDEVV_BASE`. For Electron, pass `--host desktop` to visual-baseline, or `desktop` instead of `web` to visual-pairs. Chrome and Electron draw differently, so compare on the host, machine and browser version that recorded the baseline.

The gallery images in docs/tour come from tools/tour. `pnpm test:gallery` runs its feature and preparation scripts with `--check`, which repeats the interactions without replacing the published PNGs. [Reproduce the OpenDevv tour](../../tools/tour/README.md) describes the full captures.

## Benchmarks

| Benchmark | Command | What it measures | Time |
| --- | --- | --- | --- |
| Graph build-up frames | `pnpm bench:buildup` | Frame intervals while the first index of 10,000 generated modules is drawn. It fails when the 95th percentile is over 33.3 ms. This run: p95 16.7 ms. Writes test-results/graph-buildup-frames.json. Pass `desktop` for Electron. | 6 s |
| Local coding benchmark | `pnpm bench --models <names>` | How often the OpenDevv agent, running on a local model, completes the 30 small coding tasks. `pnpm bench validate` proves the tasks, and `pnpm bench --help` lists the options. | Depends on the models |

[Graph build-up frame times](../verification.md#graph-build-up-frame-times) and the [benchmark guide](../benchmarks/README.md) give the details. `pnpm test` already runs the benchmark runner's own tests, with a scripted model.

## Release checks

| Check | Command | What it checks | Time | CI job |
| --- | --- | --- | --- | --- |
| Release inventory | `pnpm verify:release` | Lists the installed packages and their licenses, checks every route and renderer file, and compares the bundled license and notices with the repository copies. Writes test-results/sbom.cdx.json and test-results/renderer.json. This run: 69 routes, 10,204 renderer files, 503 components. | 2 s | Agent flows and release checks |
| Tour media | `pnpm verify:tour` | The 3 published 4K films (streams, loudness, chapter keyframes), their full-length previews and the 24 gallery stills. Needs FFmpeg and FFprobe, but no Chrome or server. | 7 s | Workspace and tour |
| npx package | see [below](#the-npx-package) | The packed `@autonomops/opendevv` tarball | 13 s | npx launcher, npx launcher on macOS |
| Packaged app | [Desktop checks](../verification.md#desktop-checks) | The unpacked macOS app passes the smoke and lifecycle tests | | Electron smoke and packaging |

[What still requires a release check](../verification.md#what-still-requires-a-release-check) lists what these checks leave out.

### The npx package

`npm pack` runs the package's `prepack` step (`node build.mjs`), which builds the app and stages it in apps/cli/payload. apps/cli/verify-pack.mjs then reads npm's JSON report. Run npm inside apps/cli: at the repository root npm stops, because the root package.json requires pnpm.

```sh
cd apps/cli
pack="$(mktemp -d)"
npm pack --json --pack-destination "$pack" > "$pack/pack.json"
node verify-pack.mjs "$pack/pack.json"
```

The check requires the package name `@autonomops/opendevv` and the repository version, no bundled dependencies, and the launcher and payload files. It refuses node_modules, tests, sources other than the renderer's, films and build scripts. The tarball must stay under 32 MiB packed and 64 MiB unpacked. `npm pack --dry-run --json` produces the same report without writing a tarball. [How to publish a release](../releases/how-to-publish-a-release.md) continues from here.

## What CI runs

The [Verify workflow](../../.github/workflows/verify.yml) runs on pull requests, pushes to `main` and manual dispatch. Every job checks out the commit and runs `pnpm install --frozen-lockfile`. [Verify a change](../verification.md) lists what each job verifies.

| Job | Runner | Commands after the install |
| --- | --- | --- |
| Agent flows and release checks | Ubuntu 24.04, Node 22 | `pnpm check` with `OPENDEVV_TEST_PG_BIN` set, after checking that the user is not root and that the PostgreSQL tools exist, then `pnpm verify:release`, then with the server: `pnpm test:agent && pnpm test:panels && pnpm test:diagnostics` |
| Workspace and tour | Ubuntu 24.04, Node 22 | `pnpm build`, `pnpm verify:tour` (with FFmpeg), then with the server: tests/web.mjs, the eight host suites with `web`, `pnpm test:tour` and `pnpm test:scenario` |
| Standalone routes | Ubuntu 24.04, Node 22 | `pnpm build`, then with the server: `pnpm test:routes` |
| Recovery in Chrome | Ubuntu 24.04, Node 22 | `pnpm build`, then with the server: `node tests/recovery/runner.mjs web` |
| Gallery and games | Ubuntu 24.04, Node 22 | `pnpm build`, then with the server: `pnpm test:gallery && pnpm test:games` |
| Electron smoke and packaging | macOS 15, Apple silicon, Node 24 | `CSC_IDENTITY_AUTO_DISCOVERY=false pnpm package:desktop`, `pnpm test:desktop && node tests/recovery/runner.mjs desktop`, then the smoke and lifecycle tests on apps/desktop/dist/mac-arm64/OpenDevv.app |
| npx launcher | Ubuntu 24.04, Node 22 | The pack check, then the tarball through `npx` without downloading Electron: version, help, a refused port, a browser-only server on 3001 that a second launch finds, `pnpm test:routes` against it, and TERM, after which port 3001 must close |
| npx launcher on macOS | macOS 15, Apple silicon, Node 22 | The pack check, then `npx` opens the desktop app on a fresh profile. After TERM, the launcher and Electron quit within 30 s and leave no processes behind. |

The browser jobs start the server with `OPENDEVV_BROWSER_ONLY=1 node --import tsx apps/web/server.ts`. Each job runs one group, so a failure in one group does not stop the others. Every job has a 30-minute limit. To repeat one job locally, run its commands from the workflow against your server.

## Flaky tests: lessons from CI

The Linux runners have no GPU, so Chrome draws WebGL in software. This keeps the main thread busy, timers fire late, and a throttled window can stop producing animation frames altogether. The fixes on main follow from this:

- **Poll on a timer, not on animation frames.** Playwright's `page.waitForFunction` polls on animation frames unless told otherwise. 1c7920f made tests/scroll-shadows.mjs poll every 50 ms after a wait timed out while the state was already correct. 912c72a did the same, with 100 ms, for the two waits in the tool flow of tests/agent-flow.mjs:

  ```js
  await page.waitForFunction(() => !window.__opendevv.running, null, { timeout: 45_000, polling: 100 })
  ```

- **Do not tie app behavior to animation frames.** 912c72a also changed hold-to-approve: it approves after the time held, and frames only move the progress bar. Its unit test stubs `requestAnimationFrame` to never call back (tests/workspace-lifecycle.test.ts).
- **Expect late timers.** tests/game-cases.mjs holds the main thread for 2.5 s so that two game deadlines come due together, and every card must still turn back.
- **Keep WebGL available.** tests/gallery.mjs starts Chrome with `--use-angle=swiftshader --enable-unsafe-swiftshader` for runners without a GPU. tests/routes.mjs checks one page at a time on CI, because animated WebGL pages share a compositor.
- **Longer limits on CI, the same assertions.** With `CI` set, the suites raise their Playwright timeouts, for example from 6 s to 30 s in routes.mjs, and the recovery deadlines double. The assertions stay the same. To reproduce CI's limits locally, set `CI=1`.
- **Read the state after a timeout.** If the state read after a failed wait is already the expected one, the wait was the problem, not the app.

## Write a new test

### Choose the place

| What you test | Where it goes |
| --- | --- |
| Logic in packages/ or apps/web | A new tests/\<area\>-\<topic\>.test.ts, or an existing file of that area |
| A workspace package | A file that the package's `test` script already matches |
| A screen or an interaction in the running app | A browser suite, or a new tests/\<name\>.mjs built on `exerciseHost` or `hostPages` from tests/host.mjs, so it runs in Chrome and Electron |
| Behavior with a missing or restored input | A row in a tests/recovery/\*.cases.mjs file |
| A new page | An entry in tests/route-expectations.mjs. routes.mjs fails unless every built page has exactly one entry. |
| A new Ask Code widget | One case in tests/widget-cases.ts. tests/widgets.test.ts requires exactly one per widget. |
| A new game | A case in tests/game-cases.mjs |
| A new benchmark task | A folder in tools/bench/tasks, checked with `pnpm bench validate --tasks <id>` |

### A unit test

```ts
import assert from 'node:assert/strict'
import test from 'node:test'
import { parseAnswer } from '../packages/ask-code/src/parse'

test('a citation counts once per indexed file and line', () => {
  const indexed = (file: string) => file === 'header.ts'
  assert.deepEqual(parseAnswer('header.ts:2-4 and header.ts:2', indexed).cites, [{ file: 'header.ts', line: 2 }])
  assert.deepEqual(parseAnswer('../header.ts:2', indexed).cites, [])
})
```

A helper that builds an object with timers enables mocked timers itself, as in tests/compare-cache.test.ts:

```ts
function controller(t: TestContext) {
  // Prevent the Recent timer from running after the test.
  t.mock.timers.enable({ apis: ['setTimeout'] })
  return new CompareController(() => {}, { createRef: () => ({ current: null }) })
}
```

- Use `node:test` and `node:assert/strict`. Name each test with a sentence that states the behavior.
- Import the real modules and replace only an edge: fetch, storage, timers, the host bridge or the model.
- Assert observable results: returned values, rendered text, stored records, requests sent. Avoid internals.
- **Prove the test fails without the fix.** Undo the fix locally, run the test and see it fail for the expected reason. Restore the fix and see it pass. Record both results in the commit message.
- **Mock timers in shared setups.** When a helper builds an object that starts timers, enable `t.mock.timers` inside the helper, as tests/compare-cache.test.ts and the `setup` of tests/workspace-lifecycle.test.ts do. Then move time with `t.mock.timers.tick(ms)` or `runAll()`. Do not sleep.
- **Restore what you replace.** Use `t.mock.method` for functions such as `globalThis.fetch` and `Date.now`. Restore replaced globals and storage in `t.after`.
- **Use fixtures, not real services.** Shared fixtures live in tests/fixtures: recorded model answers, local MCP servers over HTTP and stdio, a local OAuth server, a preview page, a fake DOM and a verify host. Put a new fixture there with a header comment that says what it stands in for.
- **No real provider calls or credentials.** Answer fetch from the test or replay a recorded response, and use placeholder keys. A new test must pass without a paid account or network access.
- **Ports and files.** Bind servers to ephemeral loopback ports, as tests/launcher-server.test.ts does, and leave 127.0.0.1:3001 to the development server. Create folders with `mkdtemp` and remove them in `t.after`.

### A browser or desktop suite

- Build on tests/host.mjs. `exerciseHost(host, check)` runs `check(page, host, driver)` on one fresh page and closes it. `hostPages(host)` opens fresh pages with `open(width, height)` and closes them with `closeAll()`.
- Refuse requests outside the app's origin and fail on page errors, as tests/web.mjs does with `page.route('**/*', …)` and `page.on('pageerror', …)`.
- Wait for conditions with timer polling (`{ polling: 100 }`) rather than fixed sleeps.
- Keep the default timeouts short and raise them only under `CI`, as the existing suites do.
- Print one summary line on success, and add the suite to the pnpm script and the workflow group where it belongs.

### A recovery case

Each row passed to `exercise` from tests/recovery/assertions.mjs has six fields:

```js
['Name of the behavior', read, input, absentInput, expected, expectedWithoutInput]
```

`exercise` calls `read(input)`, `read(absentInput)` and `read(input)` again. They must return serializable values equal to `expected`, `expectedWithoutInput` and `expected`. The row also fails when the inputs or browser storage changed. A cases file exports `run()`, which returns the rows from `exercise`. The runner loads every file in tests/recovery whose name ends in `.cases.mjs`.

### Shared helpers

The files in tests/ without `.test.` in their name are suites or shared helpers. The helpers are host.mjs, route-expectations.mjs, game-cases.mjs, widget-cases.ts, diagram-presentation.mjs, desktop-services.mjs and desktop-streaming.mjs. Reuse them before you write another launcher or case list.

## Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| A browser suite cannot start Chrome | Google Chrome is not installed | Install Chrome, or use [Chromium instead of Chrome](#chromium-instead-of-chrome) |
| `net::ERR_CONNECTION_REFUSED` or `fetch failed` for 127.0.0.1:3001 | No server is running | Start one with `OPENDEVV_BROWSER_ONLY=1 pnpm start` |
| A suite fails on a change you made a moment ago | The server still serves the earlier build | Run `pnpm build`, and restart the server after server-side changes |
| `missing …/apps/web/dist/dist/present.js: run pnpm build first.` | There is no build | Run `pnpm build` before `pnpm test:tools`, `pnpm graph` or `pnpm review` |
| The trial integration test is skipped | No folder holds `postgres`, `initdb` and `pg_ctl` together, or the user is root | Install the PostgreSQL server tools and set `OPENDEVV_TEST_PG_BIN` |
| Electron windows stay open after Ctrl+C | The interrupted suite did not close its app | Run the `pgrep` and `pkill` commands in [Windows and temporary profiles](#windows-and-temporary-profiles) |
| `OpenDevv is already running with the profile in …` | Another copy holds the profile | Quit that copy, or start this build with `--user-data-dir=<folder>`. The test suites always pass one. |
| `Set the version in apps/cli/package.json to …` | The launcher's version differs from the repository's | Give both package.json files the same version |
| npm stops with EBADDEVENGINES | npm ran at the repository root | Run npm inside apps/cli, or use pnpm |
| A test passes alone but fails in the full run | Shared state between tests: storage, globals or timers | Restore globals in `t.after`, mock timers in the setup and give each test its own fixtures |
