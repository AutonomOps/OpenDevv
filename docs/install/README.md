# Install OpenDevv

Run OpenDevv with `npx`, from a checkout, or as an unpacked desktop build. Each option uses **Node.js 22.13** or newer.

## Run with npx

```sh
npx @autonomops/opendevv          # open the desktop app
npx @autonomops/opendevv --web    # serve the browser app and open it
```

The package holds the built app and a small launcher. Nothing is compiled on your machine. The first desktop launch downloads the Electron 45.7.0 runtime once, about 120 MB on macOS. Run `npx @autonomops/opendevv@latest` to pick up a newer release.

| Option | What it does |
| --- | --- |
| `--web` | Serve the browser app on 127.0.0.1 and open it in your default browser |
| `--browser-only` | Serve the browser app without the local companion |
| `--port <port>` | Serve the browser app on this port |
| `--no-open` | Print the address instead of opening a browser |
| `-v`, `--version` | Print the version |
| `-h`, `--help` | Show the options |

`--browser-only`, `--port` and `--no-open` imply `--web`. Press Ctrl+C in the terminal to stop the server or close the desktop app. The launcher exits with the desktop app's exit code. If a signal other than `SIGINT`, `SIGTERM` or `SIGHUP` ends the app, such as `SIGTRAP` when the Linux sandbox fails, the launcher reports it and exits with 128 plus the signal number.

### Desktop app

The launcher starts Electron with the same main process, preload and native host as `pnpm electron`. It hides the developer tools menu, as an installed build does. A second launch focuses the window that is already open and prints the profile folder in use. The profile lives in your operating system's application data folder under `OpenDevv`, for example `~/Library/Application Support/OpenDevv` on macOS, and installed builds share it. Desktop builds from a checkout use `OpenDevv Dev` instead, so they never hand over to an installed copy. Pass `--user-data-dir=<folder>` to a checkout build for a profile of its own.

An editor terminal can export `ELECTRON_RUN_AS_NODE` or `NODE_OPTIONS`, which change how Electron starts its main process. The launcher removes both before starting Electron.

### Browser app

The server listens on 127.0.0.1 only. The launcher reuses an OpenDevv that already runs with the same version and mode. Without `--port`, it looks for one on port 3001, such as `pnpm web` in a checkout, then on the port it used last and on 3002 to 3099, where it starts on the first free port. It skips ports that the system reserves, such as Windows excluded port ranges. Port 3000 is never used, even when you pass it.

A running server proves that it is your OpenDevv. Once it owns its port, it saves a random key that only your user account can read, and it answers the launcher's challenge with an HMAC of a fresh nonce, its port, its mode and its version. The key itself is never sent. The keys and the last port live in `~/Library/Application Support/OpenDevv Launcher` on macOS, `%LOCALAPPDATA%\OpenDevv Launcher` on Windows and `$XDG_STATE_HOME/opendevv-launcher`, by default `~/.local/state/opendevv-launcher`, on Linux. Set `OPENDEVV_STATE_DIR` to use another folder.

Your browser keeps settings and sessions per address. The launcher returns to the port it used last when that port is free. Pass the same `--port` each time to be certain.

The terminal prints a one-time pairing code for the local companion. To use native tools, choose **Pair local companion** in the workspace picker and enter it. Keep the code private. Commands you approve run with your operating system permissions. Read the [security guide](../../SECURITY.md) before granting access, or use `--browser-only` to turn the companion off.

The package leaves out the tour films and the trial service, which an operator must [configure and fund](../../apps/trial/README.md). Watch the tour from the [README](../../README.md).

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

The `npx launcher` job in the [Verify workflow](../../.github/workflows/verify.yml) runs the same steps in a clean npm cache, then serves the packed app and runs the route suite against it. Run the checks in [Verify a change](../verification.md) before a release. Publish from `apps/cli` with `npm publish --access public`. Publishing runs `prepack`, so the build and payload are always fresh.
