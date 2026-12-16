# OpenDevv

A source-available AI coding harness by AutonomOps.

Open a project in Chrome or Electron, inspect its code graph, and give a
coding agent a task. Review proposed edits, check the running preview and
undo a request from the same workspace.

## Start locally

Use Node.js 22.13 or later and pnpm 12.29.0. Run these commands from the
repository root.

```sh
pnpm install --frozen-lockfile
pnpm web
```

Open [the workspace](http://127.0.0.1:3001/) in Chrome. In the sample project,
choose **Ask Code** and **Index this repository** to explore the graph
without an account. Select **Connect a model** to use an API key, a supported
subscription or a compatible inference server. A trial only appears as
available when an operator has [configured and funded it](apps/trial/README.md).

For desktop, run `pnpm electron`. It builds the renderer and starts Electron
with a native folder picker. It does not need a running web server.

## Work with a project

1. Start with **My sandbox** or choose a folder you can safely modify.
   In **Ask** mode, inspect each proposed file change before approving it.
2. Try a small task such as “Change the homepage heading and check it in
   the preview.” Choose **Solo** for a direct edit or **Harness** for a plan,
   agreed acceptance checks and an evaluation.
3. Inspect the changes and the preview. Use **Undo** to restore files from
   before the request. External actions can have lasting effects.

Browser folder access depends on permissions and browser support. To use
native tools from Chrome, choose **Pair local companion** in the workspace
picker and enter the one-time code shown in the terminal. Keep the code
private. Use `OPENDEVV_BROWSER_ONLY=1 pnpm web` for a browser-only session.
Read [local access and security](SECURITY.md) before running commands.

## Commands

| Command | Purpose |
| --- | --- |
| `pnpm dev` or `pnpm web` | Build and serve the local app on port 3001 |
| `pnpm build` | Compile templates, local assets and native bridges |
| `pnpm start` | Serve an existing build on the same loopback port |
| `pnpm desktop` | Start Electron from an existing build |
| `pnpm package:desktop` | Produce an unpacked development app for this platform |
| `pnpm check` | Run type checks, build, unit tests and CLI integration tests |
| `pnpm test:web` | Exercise the running server in Chrome |
| `pnpm test:desktop` | Exercise the built app with an isolated desktop profile |
| `pnpm verify:release` | Inventory installed packages and hash the built renderer under `test-results/` |

After building, `pnpm graph --repo . --index-only` writes a local graph,
report and contracts under `.opendevv/`. For an editor using MCP over
standard input and output, invoke `node tools/opendevv-graph-mcp.mjs --repo /path/to/project`.
Use `pnpm graph --help` to inspect hook options. Installation is explicit.

Run `pnpm review --base HEAD~1 --head HEAD --no-post` in a checkout at the
revision you want to review. It writes `codehawk-review.md` locally.
Model summaries and GitHub publication have separate opt-ins. See
`pnpm review --help` before enabling either.

The running app includes [guides](http://127.0.0.1:3001/docs),
a [feature tour](http://127.0.0.1:3001/features), a
[graph guide](http://127.0.0.1:3001/graph) and the
[classic interface](http://127.0.0.1:3001/classic).

## Community and commercial offerings

OpenDevv is our public community project.

devv.here is our planned managed commercial offering. Commercial
self-hosting licenses will also be available separately.

## License

OpenDevv is licensed under the
[PolyForm Noncommercial License 1.0.0](LICENSE).

You may use, modify, and distribute OpenDevv for purposes permitted
by that license, including its specified personal and institutional
uses.

Commercial use outside those permissions requires a separate
commercial license from the authorized OpenDevv licensor.

OpenDevv is source-available. Its license is not an
OSI-approved open-source license.

Third-party components retain their [respective notices](THIRD_PARTY_NOTICES.md).

## Contributing

Community contributions are welcome.

Read the [contribution guide](CONTRIBUTING.md) before submitting a pull request.

Accepted contributions may be included in both OpenDevv and
AutonomOps' commercial offerings, including devv.here.

AutonomOps maintains the official repository and decides which
contributions are included in official releases.
