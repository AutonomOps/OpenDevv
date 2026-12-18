# Install OpenDevv

Run OpenDevv with `npx`, from a checkout, or as an unpacked desktop build. Each option uses **Node.js 22.13** or newer. [Choose a host](#choose-a-host) compares what agents can do in the browser, with the local companion and in the desktop app.

## Run with npx

```sh
npx @autonomops/opendevv          # open the desktop app
npx @autonomops/opendevv --web    # serve the browser app and open it
```

The package holds the built app and a small launcher. Nothing is compiled on your machine. The first desktop launch downloads the Electron 45.7.0 runtime once: an archive of 121 to 125 MB on macOS, 124 to 125 MB on Linux and 156 to 159 MB on Windows, depending on the processor. Run `npx @autonomops/opendevv@latest` to pick up a newer release.

| Option | What it does |
| --- | --- |
| `--web` | Serve the browser app on 127.0.0.1 and open it in your default browser |
| `--browser-only` | Serve the browser app without the local companion |
| `--port <port>` | Serve the browser app on this port |
| `--no-open` | Print the address instead of opening a browser |
| `-v`, `--version` | Print the version |
| `-h`, `--help` | Show the options |

`--browser-only`, `--port` and `--no-open` imply `--web`. Press Ctrl+C in the terminal to stop the server or close the desktop app. Outside Windows, the browser server also stops when the package manager that started it ends. The launcher exits with the desktop app's exit code. If a signal other than `SIGINT`, `SIGTERM` or `SIGHUP` ends the app, such as `SIGTRAP` when the Linux sandbox fails, the launcher reports it and exits with 128 plus the signal number.

### Desktop app

The launcher starts Electron with the same main process, preload and native host as `pnpm electron`. It hides the developer tools menu, as an installed build does. A second launch focuses the window that is already open and prints the profile folder in use. The profile lives in your operating system's application data folder under `OpenDevv`, for example `~/Library/Application Support/OpenDevv` on macOS, and installed builds share it. Desktop builds from a checkout use `OpenDevv Dev` instead, so they never hand over to an installed copy. Pass `--user-data-dir=<folder>` to a checkout build for a profile of its own.

An editor terminal can export `ELECTRON_RUN_AS_NODE` or `NODE_OPTIONS`, which change how Electron starts its main process. The launcher removes both before starting Electron.

### Browser app

The server listens on 127.0.0.1 only. The launcher reuses an OpenDevv that already runs with the same version and mode. Without `--port`, it looks for one on port 3001, such as `pnpm web` in a checkout, then on the port it used last and on 3002 to 3099, where it starts on the first free port. It skips ports that the system reserves, such as Windows excluded port ranges. Port 3000 is never used, even when you pass it.

A running server proves that it is your OpenDevv. Once it owns its port, it saves a random key that only your user account can read, and it answers the launcher's challenge with an HMAC of a fresh nonce, its port, its mode and its version. The key itself is never sent. The keys and the last port live in `~/Library/Application Support/OpenDevv Launcher` on macOS, `%LOCALAPPDATA%\OpenDevv Launcher` on Windows and `$XDG_STATE_HOME/opendevv-launcher`, by default `~/.local/state/opendevv-launcher`, on Linux. Set `OPENDEVV_STATE_DIR` to use another folder.

Your browser keeps settings and sessions per address. The launcher returns to the port it used last when that port is free. Pass the same `--port` each time to be certain.

The terminal prints a one-time pairing code for the local companion. To use native tools, choose **Pair local companion** in the workspace picker and enter it. Keep the code private. Commands you approve run with your operating system permissions. Read the [security guide](../../SECURITY.md) before granting access, or use `--browser-only` to turn the companion off. Each pairing prints a new code for the next one. A paired session ends after 30 minutes without a request, and pairing again replaces it. Provider keys connected in the browser tab stay there: when no model is connected on this computer after pairing, OpenDevv names the providers to connect again so runs on this computer can use them.

The package leaves out the tour films and the trial service, which an operator must [configure and fund](../../apps/trial/README.md). Watch the tour from the [README](../../README.md).

## Choose a host

The same app runs in three hosts. They differ in what agents can do outside the browser tab.

| | Browser only | Browser with companion | Desktop app |
| --- | --- | --- | --- |
| Start | `npx @autonomops/opendevv --browser-only`, or `OPENDEVV_BROWSER_ONLY=1 pnpm start` after `pnpm build` in a checkout | `npx @autonomops/opendevv --web`, or `pnpm web` in a checkout | `npx @autonomops/opendevv`, or `pnpm electron` in a checkout |
| Local folders | Chrome and Edge edit a folder in place. Other browsers import a copy and download a patch. | After pairing, the companion opens a folder: a folder dialog on macOS, a typed path elsewhere. | A native folder dialog |
| Shell commands and background jobs | Not available | Approved in the companion's terminal | Approved in a native dialog |
| Verify command | Not available. Runs rely on the built-in checks. | Runs after your approval | Runs after your approval |
| `git_log` and `view_image` | Not available | Available | Available |
| `web_fetch` | Sites that allow cross-origin reads, approved per site in the app | Through the companion, approved once per site in the terminal | Through the app, approved once per site in a dialog |
| Provider keys | Kept for this tab | Kept in the companion's memory until the session ends | Encrypted with the operating system keychain |
| Project memory | Browser storage | Browser storage and `~/.opendevv/projects` | App storage and `~/.opendevv/projects` |
| MCP servers | Remote servers that allow browser requests, with no sign-in or an access token | Remote and local servers, and OAuth sign-in that lasts for the session | Remote and local servers, and OAuth sign-in saved in the encrypted vault |

Commands need two approvals: a card in the app, then the host's own prompt, which shows the same request reference. Each command, background job and verify run asks the host again. [How the harness runs a request](../harness/README.md) describes the tools, approvals, background jobs and the verify stage in detail, and [MCP servers](../mcp/README.md) covers connecting servers and signing in to them.

## Linux

The desktop app needs a graphical session. If neither `DISPLAY` nor `WAYLAND_DISPLAY` is set, the launcher says so and stops. Use `--web` on a headless machine.

Electron's sandbox needs unprivileged user namespaces or a setuid helper. Some distributions, such as Ubuntu 24.04, restrict those namespaces, and npm cannot install a setuid file. In that case the launcher prints the exact path to the `chrome-sandbox` helper in npm's cache and the commands that fix it:

```sh
sudo chown root:root /path/printed/by/the/launcher/chrome-sandbox
sudo chmod 4755 /path/printed/by/the/launcher/chrome-sandbox
```

The launcher never disables the sandbox. A new release installs a new helper, which needs the same two commands. Alternatively, use `--web`.

## Run from a checkout

Clone [AutonomOps/OpenDevv](https://github.com/AutonomOps/OpenDevv) and use **pnpm 12.29.0**.

```sh
pnpm install --frozen-lockfile
pnpm web         # build and serve on 127.0.0.1:3001
pnpm electron    # build and open the desktop app
```

## Pack and publish the launcher

`apps/cli` is the `@autonomops/opendevv` package. Its `prepack` script runs the root build, then stages `payload/` with the same layout as the repository, so `apps/desktop/main.mjs` resolves the renderer, native host and preload unchanged:

- `payload/apps/web/dist`: the built renderer
- `payload/apps/desktop`: the main process, protocol handler and preload
- `payload/apps/companion/build/bridge.js`: the companion bridge
- `payload/packages/runtime/host`: the native host
- `payload/server/server.mjs`: the web server, bundled without the trial and its PostgreSQL driver

The launcher version must match the root `package.json`. The build stops when they differ. `verify-pack.mjs` checks the packed file list and size. npm refuses to run in the repository root, because the root manifest requires pnpm, so try the tarball from another directory:

```sh
pnpm install --frozen-lockfile
cd apps/cli
mkdir -p ../../test-results
npm pack --json --pack-destination "${TMPDIR:-/tmp}" > ../../test-results/pack.json
node verify-pack.mjs ../../test-results/pack.json
version=$(node -p 'require("./package.json").version')
cd "${TMPDIR:-/tmp}" && npx --yes "./autonomops-opendevv-$version.tgz" --version
```

The `npx launcher` job in the [Verify workflow](../../.github/workflows/verify.yml) runs the same steps in a clean npm cache, then serves the packed app and runs the route suite against it. Its macOS run opens the desktop app from the same tarball instead, waits for the window's page to start, sends TERM and checks that the window closed normally and that no process from the npx install remains. Run the checks in [Verify a change](../verification.md) before a release. Publish from `apps/cli` with `npm publish --access public`. Publishing runs `prepack`, so the build and payload are always fresh.
