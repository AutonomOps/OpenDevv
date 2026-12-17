# OpenDevv

OpenDevv is a personal AI software engineer: AI coding, a searchable code graph and pull request review in one workspace. This package opens it as a desktop app or serves it to your browser, with no clone or build.

```sh
npx @autonomops/opendevv          # open the desktop app
npx @autonomops/opendevv --web    # serve the browser app and open it
```

You need **Node.js 22.13** or newer. The first desktop launch downloads the Electron 45.7.0 runtime once: 121 to 125 MB on macOS, 124 to 125 MB on Linux and 156 to 159 MB on Windows, depending on the processor. The browser app needs no download beyond this package.

## Options

| Option | What it does |
| --- | --- |
| `--web` | Serve the browser app on 127.0.0.1 and open it in your default browser |
| `--browser-only` | Serve the browser app without the local companion |
| `--port <port>` | Serve the browser app on this port |
| `--no-open` | Print the address instead of opening a browser |
| `-v`, `--version` | Print the version |
| `-h`, `--help` | Show the options |

`--browser-only`, `--port` and `--no-open` imply `--web`. Press Ctrl+C in the terminal to stop the server or close the desktop app.

## Ports

The launcher reuses an OpenDevv that already runs with the same version and mode, so `--browser-only` never opens a server with the companion and a new release never opens an old one. Without `--port`, it looks for one on port 3001, such as `pnpm web` in a checkout, then on the port it used last and on 3002 to 3099, where it starts on the first free port. It never uses port 3000 and listens on 127.0.0.1 only.

A running server proves that it is your OpenDevv with a random key that only your user account can read. The keys and the last port live in `~/Library/Application Support/OpenDevv Launcher` on macOS, `%LOCALAPPDATA%\OpenDevv Launcher` on Windows and `~/.local/state/opendevv-launcher` on Linux. Set `OPENDEVV_STATE_DIR` to use another folder.

Your browser keeps settings and sessions per address. The launcher returns to the port it used last when that port is free. Pass the same `--port` each time to be certain.

## Local access

The browser app can open folders with your permission. For native tools, the terminal prints a one-time pairing code. Choose **Pair local companion** in the workspace picker and enter it. Keep the code private. Commands you approve run with your operating system permissions. Use `--browser-only` to turn the companion off.

The desktop app has native access built in. Read each proposed change and command before you allow it. A second launch focuses the window that is already open and says so in the terminal.

## Linux

The desktop app needs a graphical session. Without `DISPLAY` or `WAYLAND_DISPLAY`, the launcher explains this and stops. Use `--web` instead.

Some distributions restrict unprivileged user namespaces, which Electron's sandbox uses. The launcher then prints the two commands that give Electron's `chrome-sandbox` helper root ownership and the setuid bit. It never turns the sandbox off.

## More

- [Install guide](https://github.com/AutonomOps/OpenDevv/blob/main/docs/install/README.md)
- [Security guide](https://github.com/AutonomOps/OpenDevv/blob/main/SECURITY.md)
- [Source](https://github.com/AutonomOps/OpenDevv)

## License

OpenDevv is source-available under the [PolyForm Noncommercial License 1.0.0](https://github.com/AutonomOps/OpenDevv/blob/main/LICENSE). It is not an OSI-approved open-source license. Third-party components keep their notices in `THIRD_PARTY_NOTICES.md`.
