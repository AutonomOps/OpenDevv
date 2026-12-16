# OpenDevv

**An AI coding harness for Chrome and Electron.** Give the agent a task, review the diff before it writes, and check the result in a live preview. Trace the change through your codebase and review the pull request in the same workspace.

[Quick start](#quick-start) · [Connect a model](#connect-a-model) · [CLI & MCP](#cli--mcp) · [Contributing](CONTRIBUTING.md) · [License](LICENSE)

[![Watch the 40-second OpenDevv walkthrough. A checkout fix passes its first test, then review catches a negative cart total.](docs/tour/watch.gif)](https://raw.githubusercontent.com/AutonomOps/OpenDevv/main/docs/tour/opendevv.mp4)

**[Download the 1080p MP4](https://raw.githubusercontent.com/AutonomOps/OpenDevv/main/docs/tour/opendevv.mp4)** · [Interactive tour on your local server](http://127.0.0.1:3001/tour/) · [Offline player source](docs/tour/index.html)

`00:00` Coding harness & model setup　 `00:20` Graph & Ask Code　 `00:30` CodeHawk AI

The tour uses real OpenDevv screens with sample projects and simulated model and pull request responses. After cloning, open `docs/tour/index.html` in Chrome to jump between chapters or pause on individual steps.

## One bug, four views

A **$5 coupon** works on a **$10 notebook**. **What happens on a $3 order?** The first check passes. Following the code reveals a case worth testing before merge.

| **01 · Approve the edit** | **02 · Check the result** |
| --- | --- |
| [![The harness waits for approval of a change to the cart calculation](docs/tour/frames/diff.png)](docs/tour/frames/diff.png) | [![The running cart shows a ten dollar notebook and five dollar discount](docs/tour/frames/verified.png)](docs/tour/frames/verified.png) |
| Inspect the proposed change to `cartTotal`. Approve it or send the agent back with a correction. | Verify the rendered total and see which acceptance checks passed. |
| **03 · Ask Code about the callers** | **04 · Review the edge case** |
| [![A code graph connects cartTotal to applyDiscount alongside a cited answer](docs/tour/frames/ask.png)](docs/tour/frames/ask.png) | [![CodeHawk AI flags a negative total and suggests a lower bound of zero](docs/tour/frames/findings.png)](docs/tour/frames/findings.png) |
| Follow the answer to the file that calls `applyDiscount`. See which relationships the index found. | CodeHawk AI flags the negative total. Inspect the suggested fix and add a test for a coupon larger than the order. |

## Quick start

Clone [AutonomOps/OpenDevv](https://github.com/AutonomOps/OpenDevv) and run these commands from its root with **Node.js 22.13+** and **pnpm 12.29.0**.

```sh
pnpm install --frozen-lockfile
pnpm web
```

Open [127.0.0.1:3001](http://127.0.0.1:3001/) in Chrome. Prefer a desktop window? Run `pnpm electron` from the same checkout. It builds and launches the app with a native folder picker and runs independently of the web server.

### Try it without a model

1. Start in **My sandbox**, open **Ask Code** and choose **Index this repository**.
2. Select a node to inspect its connections. Try the same steps on a local project you know well.
3. Open **CodeHawk AI** and choose **Sample PR** to explore the diff and local checks. Generating a model review requires a connection.

### Run your first edit

[Connect a model](#connect-a-model), select **Ask** for approvals and choose **Harness**. Try this in a fresh sandbox.

> Change the main heading to “Ship the next release”. Keep the rest of the page intact. Verify the new heading in the running preview.

Read the proposed patch and approve it. Compare the preview with the request, then use **Undo** to restore the project files. For a small direct edit, choose **Solo**. Harness adds a plan, acceptance checks and an evaluation.

## Connect a model

Choose **Connect a model** in the workspace to [see the available routes](docs/tour/frames/model.png).

| Route | What to bring |
| --- | --- |
| API key | A key from a supported provider and the model ID you want to use |
| Subscription | A supported coding plan or a signed-in CLI through Electron or the paired companion |
| Hosted | Your own inference server, such as Ollama or an OpenAI-compatible endpoint |
| Trial | An operator must [configure and fund the service](apps/trial/README.md) first |

Model capabilities vary. Choose a model with tool calling for edits. Prompts, code and tool output can reach the selected provider. Check access and pricing before running a task.

### Local access and approvals

Chrome can open folders with your permission. To use native tools, select **Pair local companion** in the workspace picker and enter the one-time code from the terminal. Keep it private. Start with `OPENDEVV_BROWSER_ONLY=1 pnpm web` to disable the companion.

Commands you approve run with your operating system permissions. Undo restores project files. It cannot reverse a deployment, a network request or a change outside the project. Read the [security guide](SECURITY.md) before granting access.

## CLI & MCP

Build once with `pnpm build`. From a Git checkout, try a local index and a review of the latest commit.

```sh
pnpm graph --repo . --index-only
pnpm review --base HEAD~1 --head HEAD --no-post
```

The graph command writes its index, report and contracts under `.opendevv/`. The review writes `codehawk-review.md`. Model summaries and GitHub posting are separate opt-ins. Run `pnpm graph --help` or `pnpm review --help` for the available settings.

For an editor that supports MCP over standard input and output, configure this command with absolute paths.

```sh
node /path/to/OpenDevv/tools/opendevv-graph-mcp.mjs --repo /path/to/project
```

## Develop and verify

| Command | Purpose |
| --- | --- |
| `pnpm web` or `pnpm dev` | Build and serve the workspace on port 3001 |
| `pnpm electron` | Build and launch the desktop app |
| `pnpm build` | Compile the templates, assets and native bridges |
| `pnpm start` or `pnpm desktop` | Run an existing build in the browser or Electron |
| `pnpm check` | Type-check, build and run unit, integration and CLI tests |
| `pnpm test:web` | Exercise the running web app in Chrome, including the tour |
| `pnpm test:desktop` | Test the built app using an isolated profile |
| `pnpm package:desktop` | Produce an unpacked development app for the current platform |
| `pnpm verify:release` | Inventory installed packages and hash the renderer under `test-results/` |

With the server running, explore the [guides](http://127.0.0.1:3001/docs), [feature catalog](http://127.0.0.1:3001/features), [graph guide](http://127.0.0.1:3001/graph) and [classic workspace](http://127.0.0.1:3001/classic). To update the walkthrough, see [rendering the tour](tools/tour/README.md).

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
