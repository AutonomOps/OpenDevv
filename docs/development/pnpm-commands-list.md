# pnpm commands

This page lists every script in OpenDevv's package.json files: the 29 scripts of the repository root, the 20 scripts of the five workspace packages and the one script of the tour authoring project. Each row says what the script runs. [Testing OpenDevv](../testing/testing-guidelines-instructions.md) explains which checks to run and in which order, what each one needs and how long it takes.

## Contents

1. [Use the workspace](#use-the-workspace)
2. [Set up](#set-up)
3. [Develop and run](#develop-and-run)
4. [Build](#build)
5. [Static checks](#static-checks)
6. [Unit and integration tests](#unit-and-integration-tests)
7. [Browser suites](#browser-suites)
8. [Desktop and recovery suites](#desktop-and-recovery-suites)
9. [Graph and review tools](#graph-and-review-tools)
10. [Package and release](#package-and-release)
11. [Tour media](#tour-media)
12. [Benchmarks](#benchmarks)
13. [Trial service operations](#trial-service-operations)
14. [Package files that are not listed](#package-files-that-are-not-listed)

## Use the workspace

pnpm-workspace.yaml joins the repository root and the packages under apps/ and packages/ into one workspace of six projects. The root package.json requires Node.js 22.13 or later and pins pnpm 12.29.0 in `packageManager`. Through `devEngines`, another pnpm version downloads 12.29.0 and runs it instead.

| Task | Command |
| --- | --- |
| Install the dependencies that pnpm-lock.yaml records | `pnpm install --frozen-lockfile` |
| Run a root script | `pnpm <script>`, for example `pnpm build` |
| Pass arguments to a script | Write them after the name, for example `pnpm bench validate --tasks feat-js-args` |
| Run a script of one package | `pnpm --filter <package> <script>`, for example `pnpm --filter @opendevv/trial test` |
| Run a script in every package that has it | `pnpm -r run <script>`. The root project is left out. Add `--if-present` so that the run also passes when no package has the script. |
| Run a binary of one package | `pnpm --filter <package> exec <binary>`, for example `pnpm --filter @opendevv/desktop exec install-electron` |
| List the scripts | `pnpm run` for the root, `pnpm --filter <package> run` for a package |

| Package | Folder | Scripts | What it is |
| --- | --- | --- | --- |
| `opendevv` | the repository root | 29 | The workspace root: build, run and test everything |
| `@autonomops/opendevv` | apps/cli | 3 | The npx launcher |
| `@opendevv/companion` | apps/companion | 1 | The local companion that gives the browser app native tools |
| `@opendevv/desktop` | apps/desktop | 9 | The Electron app |
| `@opendevv/trial` | apps/trial | 6 | The optional trial service ([trial guide](../../apps/trial/README.md)) |
| `@opendevv/template-compiler` | packages/template-compiler | 1 | The compiler for the page templates |
| `@opendevv/tour` | tools/tour | 1 | The tour authoring project, outside the workspace |

tools/tour has its own lockfile. Install its dependencies with `(cd tools/tour && pnpm install --ignore-workspace --frozen-lockfile)` and run its script with `pnpm --dir tools/tour <script>`.

## Set up

| Command | What it does |
| --- | --- |
| `pnpm install --frozen-lockfile` | Installs the workspace dependencies exactly as pnpm-lock.yaml records them, and stops if a package.json and the lockfile disagree. |
| `pnpm --filter @opendevv/desktop exec install-electron` | Downloads the Electron runtime of the desktop app if it is missing. `pnpm desktop`, `pnpm test:desktop` and the `dist` scripts run it first. |
| `pnpm exec playwright install chromium` | Installs Playwright's Chromium, for browser suites run with `OPENDEVV_CHROMIUM=1` instead of Google Chrome. |
| `(cd tools/tour && pnpm install --ignore-workspace --frozen-lockfile)` | Installs the tour authoring dependencies. Only `render` needs them. |

## Develop and run

| Command | What it does |
| --- | --- |
| `pnpm dev` | Runs `pnpm web`. |
| `pnpm web` | Builds the app, then serves it on 127.0.0.1:3001 (`pnpm build && pnpm start`). |
| `pnpm start` | Serves the last build from apps/web/dist on 127.0.0.1:3001, with the local companion (`tsx apps/web/server.ts`). With `OPENDEVV_BROWSER_ONLY=1` the companion stays off, as on CI. |
| `pnpm electron` | Builds the app, then opens it in Electron (`pnpm build && pnpm desktop`). |
| `pnpm desktop` | Opens the last build in Electron from source, on its own `OpenDevv Dev` profile (`pnpm --filter @opendevv/desktop start`). |
| `pnpm --filter @opendevv/desktop start` | Downloads the Electron runtime if it is missing, then starts the app in apps/desktop (`install-electron && electron .`). `pnpm desktop` runs this script. |
| `pnpm --filter @opendevv/trial start` | Runs the trial API alone on 127.0.0.1:3001, for a deployment (`tsx src/server.ts`). In local development the web server mounts the same handler instead. |

## Build

| Command | What it does |
| --- | --- |
| `pnpm build` | Compiles the 69 page templates and bundles the renderer, workers, fonts and vendor files into apps/web/dist, together with the desktop preload and the companion bridge (`node tools/build.mjs`). It stops if the version in apps/cli/package.json differs from the one in package.json. |
| `pnpm --filter @opendevv/desktop build` | Bundles apps/desktop/preload.ts into apps/desktop/build/preload.cjs and apps/companion/browser.ts into apps/companion/build/bridge.js with esbuild (`node build.mjs`). `pnpm build` runs the same step. |
| `pnpm --filter @autonomops/opendevv build` | Runs the root build, then stages the npx payload in apps/cli/payload (`node build.mjs`). |
| `pnpm --filter @opendevv/trial build` | Compiles the trial service with `tsc` into apps/trial/dist. |

## Static checks

| Command | What it does |
| --- | --- |
| `pnpm lint` | Parses every JS and TS file under apps, packages, tools, tests and docs, and reports syntax errors, `debugger` statements and duplicate object keys (`node tools/lint.mjs`). |
| `pnpm typecheck` | Runs `tsc` for the root project and for apps/web, then the `typecheck` scripts of the trial and desktop packages. |
| `pnpm --filter @opendevv/desktop typecheck` | Type-checks preload.ts and the companion's browser.ts in strict mode, without writing files. |
| `pnpm --filter @opendevv/trial typecheck` | Type-checks the trial service and its tests (`tsc -p tsconfig.test.json`). |
| `pnpm check` | Runs `lint`, `typecheck`, `build`, `test` and `test:tools` in this order, and stops at the first failure. CI runs it in the job "Agent flows and release checks". |

## Unit and integration tests

| Command | What it does |
| --- | --- |
| `pnpm test` | Runs the node:test files in tests/ with tsx, then the `test` script of every workspace package (`pnpm -r --if-present test`). |
| `pnpm test:tools` | Tests the graph command line, its MCP server, the Git hooks and the CodeHawk review, each on a fresh repository (`node --test tests/tools.mjs`). Needs `pnpm build`. |
| `pnpm --filter @autonomops/opendevv test` | Tests the npx launcher: flags, signals, the state folder, key proofs and port choice. |
| `pnpm --filter @opendevv/companion test` | Tests pairing codes, origin and host checks, and throttled attempts. |
| `pnpm --filter @opendevv/desktop test` | Tests profiles, the app protocol, window sizes and the native host in packages/runtime/host. |
| `pnpm --filter @opendevv/trial test` | Runs the trial policy tests and an integration test on a disposable PostgreSQL cluster (`tsx --test test/*.test.ts`). |
| `pnpm --filter @opendevv/template-compiler test` | Tests bindings, CSS and HTML parsing, nested pages and loader paths (`node --test`). |

## Browser suites

These scripts drive Google Chrome with Playwright against the server on 127.0.0.1:3001. Start it first with `pnpm start`.

| Command | What it does |
| --- | --- |
| `pnpm test:web` | Runs tests/web.mjs and the eight host suites with `web`, then `test:tour`, `test:agent`, `test:diagnostics`, `test:routes`, `test:gallery` and `test:games`. |
| `pnpm test:tour` | Checks the tour film player at /tour and offline from docs/tour (`node tests/tour.mjs`). |
| `pnpm test:scenario` | Rehearses every tour film, drafts included, with simulated services (`node tools/tour/rehearse.mjs --draft`). |
| `pnpm test:agent` | Runs Solo, Harness and Lite agent flows on a simulated model (`node tests/agent-flow.mjs`). |
| `pnpm test:panels` | Runs the shell panels, tool graph, graph build-up, MCP catalog and memory page suites. |
| `pnpm test:diagnostics` | Runs the built-in self-tests of the app, the games and the extra tools, and writes test-results/diagnostics.json (`node tests/browser-diagnostics.mjs`). |
| `pnpm test:routes` | Checks each built page against its entry in tests/route-expectations.mjs, and writes test-results/routes/report.json (`node tests/routes.mjs`). |
| `pnpm test:gallery` | Runs tests/gallery.mjs, then tools/tour/features.mjs and tools/tour/preparation.mjs with `--check`, which leaves the published images alone. |
| `pnpm test:games` | Plays the games in tests/game-cases.mjs with real mouse and keyboard input (`node tests/games.mjs`). |

## Desktop and recovery suites

| Command | What it does |
| --- | --- |
| `pnpm test:desktop` | Downloads the Electron runtime if it is missing, then runs the smoke test, the lifecycle test and twelve suites in Electron, each on a temporary profile. Needs `pnpm build`, but no server. |
| `pnpm test:recovery` | Runs `node tests/recovery/runner.mjs web`, then the same with `desktop`. The web half needs the server on 127.0.0.1:3001. |

## Graph and review tools

| Command | What it does |
| --- | --- |
| `pnpm graph` | Serves the code graph as an MCP server over stdio, or runs one mode such as `--call`, `--index-only` or `--install-hooks` (`node tools/opendevv-graph-mcp.mjs`). `pnpm graph --help` lists the modes. Indexing needs `pnpm build`. |
| `pnpm review` | Reviews a Git range with CodeHawk and writes codehawk-review.md (`node tools/codehawk-ci.mjs`). Pass `--base` and `--head`. It runs offline unless a flag asks for a model overview or a GitHub post. Needs `pnpm build`. |

## Package and release

| Command | What it does |
| --- | --- |
| `pnpm package:desktop` | Builds the app, then packages an unpacked desktop app in apps/desktop/dist (`pnpm build && pnpm --filter @opendevv/desktop dist:dir`). CI sets `CSC_IDENTITY_AUTO_DISCOVERY=false`, so electron-builder does not look for a signing identity. |
| `pnpm --filter @opendevv/desktop dist` | Packages the desktop app with electron-builder for the targets of the current platform. |
| `pnpm --filter @opendevv/desktop dist:dir` | Packages an unpacked app, without an installer, and publishes nothing. |
| `pnpm --filter @opendevv/desktop dist:mac` | Packages the macOS disk image (DMG). |
| `pnpm --filter @opendevv/desktop dist:win` | Packages the Windows installer (NSIS). |
| `pnpm --filter @opendevv/desktop dist:linux` | Packages the Linux AppImage. |
| `prepack` of `@autonomops/opendevv` | npm runs it before it packs or publishes the launcher. It is the same `node build.mjs` as `build`. |
| `pnpm verify:release` | Pipes `pnpm licenses list` for the whole workspace into tools/verify-release.mjs, which checks the routes, the renderer files and the bundled notices of the build. It writes test-results/sbom.cdx.json and test-results/renderer.json. |

The `dist` scripts package the current contents of apps/web/dist, so run `pnpm build` first. [How to publish a release](../releases/how-to-publish-a-release.md) covers the npm package, and [Verify a change](../verification.md#desktop-checks) the packaged app checks.

## Tour media

| Command | What it does |
| --- | --- |
| `pnpm verify:tour` | Checks the published tour films, their full-length previews and the gallery stills with FFmpeg and FFprobe (`node tools/tour/verify.mjs`). |
| `pnpm --dir tools/tour render <film>` | Renders one tour film and its preview from the captures in .opendevv/tour into docs/tour (`node render.mjs`). With `--proof`, it writes one still per shot to .opendevv/tour/\<film\>-proofs instead. Needs the tour dependencies, Google Chrome and FFmpeg. |

[Reproduce the OpenDevv tour](../../tools/tour/README.md) describes the captures, the rehearsals and the narration.

## Benchmarks

| Command | What it does |
| --- | --- |
| `pnpm bench` | Runs the local coding benchmark (`node --import tsx tools/bench/cli.mjs`). The subcommands are `run` (the default), `validate`, `summary`, `models` and `tasks`. `pnpm bench --help` lists the options. |
| `pnpm bench:buildup` | Measures the frame intervals while the graph draws its first index of 10,000 generated modules, and fails when the 95th percentile is over 33.3 ms (`node tests/graph-buildup-frames.mjs`). Pass `desktop` to measure Electron. |

The [benchmark guide](../benchmarks/README.md) describes the method and its limits.

## Trial service operations

Both scripts read the database from `OPENDEVV_TRIAL_DATABASE_URL`.

| Command | What it does |
| --- | --- |
| `pnpm --filter @opendevv/trial migrate` | Applies the trial database migrations (`tsx src/operator.ts migrate`). |
| `pnpm --filter @opendevv/trial operator <command>` | Runs one operator command: `migrate`, `invite [hours]`, `revoke-invite <id>`, `revoke-account <id>`, `pause`, `resume`, `reconcile` or `metrics` (`tsx src/operator.ts`). |

## Package files that are not listed

The package.json files under tools/bench/tasks belong to the starting repositories of the benchmark tasks. `pnpm bench` copies each one into a temporary sandbox for the agent under test. They are not workspace packages, and this page leaves their scripts out.
