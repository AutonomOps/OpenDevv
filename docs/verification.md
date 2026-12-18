# Verify a change

The [Verify workflow](../.github/workflows/verify.yml) runs on pull requests, pushes to `main` and manual dispatch. Each job starts with a fresh checkout and `pnpm install --frozen-lockfile`. Use the pnpm version in [package.json](../package.json) to reproduce a run.

These checks cover OpenDevv's own repository. The verify stage, which checks an agent's changes with the project's own commands, is described in [How the harness runs a request](harness/README.md#verify-stage).

| Job | Environment | What it verifies |
| --- | --- | --- |
| Agent flows and release checks | Ubuntu 24.04, Node 22 | Type checks, build, unit and integration tests, CLI tools, release inventory, approvals and diagnostics |
| Workspace and tour | Ubuntu 24.04, Node 22 | Responsive workspace, isolated previews, encoded media, both rehearsals and the web and offline players |
| Standalone routes | Ubuntu 24.04, Node 22 | Browser acceptance checks for every template |
| Recovery in Chrome | Ubuntu 24.04, Node 22 | Domain checks, workspace interactions and standalone pages with storage available, blocked and restored |
| Gallery and games | Ubuntu 24.04, Node 22 | Graph guide, design library, 3D export and interactive games |
| Electron smoke and packaging | macOS 15, Apple silicon, Node 24 | The source app and unpacked desktop bundle both launch and pass the same workspace checks |
| npx launcher | Ubuntu 24.04, Node 22 | The packed `@autonomops/opendevv` tarball installs with `npx` in a clean cache and serves every template route |
| npx launcher on macOS | macOS 15, Apple silicon, Node 22 | The same tarball opens the desktop app with `npx` and no options, using a fresh profile, and the app and launcher quit cleanly on TERM |

## Browser and release checks

The Linux jobs run the groups in `pnpm test:web` and the Chrome recovery suite on independent runners.
Each starts a browser-only server on its own loopback interface. To isolate
one group locally, reuse your running server and run the corresponding
commands in the [workflow](../.github/workflows/verify.yml).

Use an unprivileged account with the PostgreSQL server tools installed. The trial tests start a disposable cluster on a private Unix socket. CI checks for `initdb`, `postgres` and `pg_ctl` before running the suite so a missing installation fails the job.

```sh
pnpm install --frozen-lockfile
OPENDEVV_TEST_PG_BIN="$(pg_config --bindir)" pnpm check
pnpm verify:release
```

Inspect `test-results/renderer.json` for the renderer files, hashes and routes. The installed dependency inventory is in `test-results/sbom.cdx.json`. The release check compares the bundled license and third-party notices with their repository copies.

Use Google Chrome for the tour's [H.264 playback checks](https://playwright.dev/docs/browsers#media-codecs). With the built app running at `http://127.0.0.1:3001`, run `pnpm test:web` from another terminal. Reuse an existing server. On a fresh checkout, start one with `OPENDEVV_BROWSER_ONLY=1 pnpm start` after `pnpm check` to match CI. This disables the local companion on the web server. The suite covers the workspace, online and offline tour, agent flow, diagnostics, routes, gallery and games.

Run `pnpm test:scenario` against the same server to rehearse the release search and sign-in changes with simulated services. The gallery suite also exercises ten standalone tools without replacing the published images. Run `pnpm verify:tour` with FFmpeg and FFprobe to audit the delivered media independently of Chrome.

## Visual baseline

`tests/visual-baseline.mjs` captures the main screens: AI Coding, Ask Code, MCP, Settings and Memory. It captures each one at 1440, 1024 and 390 px wide, in light and dark, for 30 images. Record a baseline before a visual change, then compare after it:

```sh
node tests/visual-baseline.mjs capture ../baselines/main
# make the change, rebuild and restart the server
node tests/visual-baseline.mjs compare ../baselines/main
```

`capture` writes `<screen>-<width>-<theme>.png` and `baseline.json` into the directory. It records the browser, display scale and OS there, and it refuses to replace an existing baseline unless you pass `--force`. `compare` captures the same screens from a fresh profile into `<dir>/compare` (or `--out <dir>`) and compares each one with its baseline:

- A pixel differs when one of its channels moves by more than `--threshold` levels of 255 (default 16).
- A screen passes when at most `--tolerance` percent of its pixels differ (default 0.1).
- Each screen with differing pixels gets `diff-<name>.png`, which shows them in red over a faded copy of the baseline.
- `report.json` lists every screen with its share of differing pixels and the largest channel change.

The run fails when any screen is over the tolerance.

The captures are made repeatable before they are taken. Each run uses a fresh profile, sets the app's reduced-motion setting so 3D tiles draw still poses, and visits every screen once before the first capture. Before a capture it waits until notices have closed, the graph has finished indexing, the 3D tiles on screen are drawn and the fonts have loaded. Then it takes screenshots until two in a row match. Content that changes with every fresh profile is painted over: the desktop app names the file that holds the project's memory, under a random project id. Run the web capture against the server on port 3001, or point `OPENDEVV_BASE` at another one. Pass `--host desktop` to capture the Electron app instead. Chrome and Electron rasterize differently, so compare on the same host, machine and browser version that recorded the baseline. The report says when the environment differs.

## Graph build-up frame times

`pnpm bench:buildup` opens a repository of 10,000 generated modules with the graph off, turns the graph on and records every animation frame while the first index is drawn. Over 4,000 files the indexer picks files breadth-first, so it indexes 4,000 and skips the rest. Each read waits 8 ms, as on a real disk, because an index that ends within half a second never shows the build-up. The run fails when the 95th percentile of the frame intervals is over the budget. The budget is two frames at 60 Hz (33.3 ms): a frame may slip once, but 95% of frames must arrive within that time.

The report gives the 50th, 95th and 99th percentiles and the longest interval. It also counts the frames over the budget and the long tasks, and gives the index time. It is printed and written to `test-results/graph-buildup-frames.json`. Pass `desktop` to measure the Electron app instead of Chrome. `--files`, `--budget`, `--delay` and `--json` change the defaults. Keep the web server running on port 3001 for the web run, or point `OPENDEVV_BASE` at another one.

## Desktop checks

On Apple silicon, run these commands from the repository root.

```sh
pnpm install --frozen-lockfile
CSC_IDENTITY_AUTO_DISCOVERY=false pnpm package:desktop
pnpm test:desktop
node apps/desktop/smoke.mjs apps/desktop/dist/mac-arm64/OpenDevv.app/Contents/MacOS/OpenDevv
node tests/desktop-lifecycle.mjs apps/desktop/dist/mac-arm64/OpenDevv.app/Contents/MacOS/OpenDevv
```

Both launches use disposable profiles. The smoke test checks renderer isolation, folder access, conflicting file changes, grant invalidation on reload, preview and worker behavior. It logs the time to display the home screen. The lifecycle test also opens same-named projects in separate windows, cancels a request, restarts with damaged preferences and sends TERM while a window loads, which must quit the app within 5 seconds. It uses a simulated chooser, service and keychain inside the disposable profile.

`pnpm test:desktop` then runs the panel suites in the Electron app: shell panels, tool graph, graph build-up and the MCP catalog. Each launches the app on a fresh profile. The MCP catalog run replaces the keychain in the app's main process and allows only its local fixture server. It stops at the OAuth sign-in choice, because signing in opens the system browser. The web run covers sign-in with a simulated host instead. Pass `desktop` to run one suite alone, for example `node tests/mcp-catalog.mjs desktop`. Without an argument, each suite runs in Chrome against the web server.

## Recovery checks

Run `pnpm test:recovery` after building the app and installing Electron with `pnpm test:desktop`. Keep the browser server running on port 3001. CI runs the web and desktop halves on their respective hosts.

The runner exercises the same domain modules in both renderers. Each case checks a known result, changes or removes its input, and restores the original input. It compares the final inputs and browser storage with their starting state. These cases test calculations and controller behavior. The standalone checks navigate the built pages, interact with the controls, repeat with browser storage disabled and revisit the pages with storage restored.

Inspect `test-results/recovery-web.json` and `test-results/recovery-desktop.json` for the expected and observed values from each stage.

## What still requires a release check

The workflow requests read-only repository contents, keeps checkout credentials out of Git configuration and [pins actions to full commit hashes](https://docs.github.com/en/actions/reference/security/secure-use#using-third-party-actions). It uses no provider keys or signing certificates. Reports and bundles stay on the runner. Test live provider connections, Windows and Linux desktop builds, signed installers and macOS notarization separately before distributing a release.
