# OpenDevv — Your personal AI software engineer

Find the code behind a bug, approve a patch and check the result in **Chrome or Electron**. OpenDevv brings the coding agent, repository graph, live preview and pull request review into one workspace. You choose the model and decide which edits reach your files.

[Quick start](#quick-start) · [Connect a model](#connect-a-model) · [CLI & MCP](#cli--mcp) · [Contributing](#contributing) · [License](#license)

[![Play the 40-second OpenDevv tour. Approve a sign-in fix and watch the request count drop to one.](docs/tour/watch.gif)](https://raw.githubusercontent.com/AutonomOps/OpenDevv/main/docs/tour/opendevv.mp4)

**[Download the 4K film](https://raw.githubusercontent.com/AutonomOps/OpenDevv/main/docs/tour/opendevv.mp4)** · [Interactive player on your local server](http://127.0.0.1:3001/tour/) · [Reproduce the demo](tools/tour/README.md)

`00:00` Coding harness & model setup　 `00:20` Graph & Ask Code　 `00:30` CodeHawk AI

For offline playback, open `docs/tour/index.html` in Chrome. Pause on any of 15 steps or select a line of the English transcript to jump there.

## One sign-in. Two profile requests.

The header shows your name. The dashboard welcomes you back. Each calls `GET /api/me` for the same profile. **Can we load it once per sign-in and still recover if the first request fails?**

| **01 · Approve the edit** | **02 · Verify the result** |
| --- | --- |
| [![An approval prompt shows the proposed edit to login.js](docs/tour/frames/diff.png)](docs/tour/frames/diff.png) | [![Preview reports one successful profile request and the same name in both views](docs/tour/frames/verified.png)](docs/tour/frames/verified.png) |
| Read the diff. The sign-in handler now loads the profile once and passes it to both views. | Sign in again. The counter drops from **two requests to one**. Check that the header and dashboard still agree. |
| **03 · Trace the callers** | **04 · Catch a missing test** |
| [![Ask Code links signIn to loadProfile, renderHeader and renderDashboard in the repository graph](docs/tour/frames/ask.png)](docs/tour/frames/ask.png) | [![CodeHawk AI asks for a retry test after a 503 response from the profile endpoint](docs/tour/frames/findings.png)](docs/tour/frames/findings.png) |
| Ask Code who uses the result. Follow the citation to `login.js` and inspect the connections. | CodeHawk AI flags a gap. Make the first request fail, sign in again and verify that a fresh request succeeds. |

The [sample project](tools/tour/sign-in) runs in Preview and counts calls to an in-memory API. The edit, checks and repository graph run in OpenDevv. Model and GitHub responses are simulated so you can reproduce the example without credentials.

## What happens before your model starts coding?

**Give a smaller model better context. Give a larger model less preparation work.** Choose which steps run, then open a step in the execution graph to inspect the result.

| **05 · Enhance the prompt** | **06 · Attach skills** |
| --- | --- |
| [![A short task becomes an objective and two acceptance checks](docs/tour/frames/enhance.png)](docs/tour/frames/enhance.png) | [![The skills inspector shows selected local playbooks and matching terms](docs/tour/frames/skills.png)](docs/tour/frames/skills.png) |
| Turn “fix slow sign-in” into two checks. Count the requests and confirm both views show the right account. | See why OpenDevv picked debugging guidance. Automatic selection uses bundled instructions and skips remote downloads. |
| **07 · Look up graph context** | **08 · Match a workflow** |
| [![Graph lookup locates signIn, loadProfile and the two render functions](docs/tour/frames/graph.png)](docs/tour/frames/graph.png) | [![The workflow inspector shows a performance guide and why it matched](docs/tour/frames/workflow.png)](docs/tour/frames/workflow.png) |
| Give the agent relevant files and symbols. Inspect the exact text included and see where the context budget shortened it. | Enable **Automatic workflow lookup** in Settings to include one relevant guide. A match supplies instructions only. It cannot run actions or grant permissions. |

Workflow lookup starts off. Built-in guides are eligible when enabled. To add a saved workflow, review its instructions and choose **Trust in this workspace**. Trust lasts while that workspace stays open. Changed definitions need a new review.

Compare models using the same task and acceptance checks. Enhancement can make an additional model request, and extra context consumes input tokens. Use reported usage and estimated prices to evaluate a run. An unpriced run has no reliable cost comparison.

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

Choose **Connect a model** in the workspace. Pick a connection method, select your provider and enter a model ID.

[![Connect a model shows the provider map, API key, subscription and hosted routes](docs/tour/frames/model.png)](docs/tour/frames/model.png)

| Route | What to bring |
| --- | --- |
| API key | A key from a supported provider and the model ID you want to use |
| Subscription | A supported coding plan or a signed-in CLI through Electron or the paired companion |
| Hosted | Your own inference server, such as Ollama or an OpenAI-compatible endpoint |
| Trial | An operator must [configure and fund the service](apps/trial/README.md) first |

Model capabilities vary. Choose a model with tool calling for edits. Prompts, code and tool output can reach the selected provider. Check access and pricing before running a task.

## Work on your own repository

- **AI Coding** — Choose Plan to investigate, Ask to review proposed edits or Auto for work you are comfortable delegating. Solo handles direct tasks. Harness separates planning, generation and evaluation.
- **Graph & Ask Code** — Index the project and ask “What calls this function?” Open a citation and verify the relationship in source. The graph distinguishes extracted and inferred connections.
- **CodeHawk AI** — Paste a diff or load a pull request. Inspect changed files, test reach and model findings. Confirm the proposed fix with a real test before merging.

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
| `pnpm test:scenario` | Rehearse the sign-in investigation in Chrome with simulated services |
| `pnpm verify:tour` | Check the distributed movie, preview and gallery with FFprobe |
| `pnpm test:desktop` | Test the built app using an isolated profile |
| `pnpm package:desktop` | Produce an unpacked development app for the current platform |
| `pnpm verify:release` | Inventory installed packages and hash the renderer under `test-results/` |

See [verification on CI and locally](docs/verification.md) for the clean-install and packaged-app checks.

With the server running, explore the [guides](http://127.0.0.1:3001/docs), [feature catalog](http://127.0.0.1:3001/features), [graph guide](http://127.0.0.1:3001/graph) and [classic workspace](http://127.0.0.1:3001/classic). To update the walkthrough, see [rendering the tour](tools/tour/README.md).

### Where the code lives

| Area | Start here |
| --- | --- |
| Browser, desktop and local access | [Web server](apps/web) · [Electron](apps/desktop) · [Companion](apps/companion) |
| Execution and approvals | [Harness](packages/harness) · [Workspaces](packages/workspaces) · [Native host](packages/runtime/host) |
| Models and guidance | [Providers](packages/providers) · [Skills](packages/skills) · [Workflows](packages/extras/src/workspace) |
| Repository intelligence | [Graph](packages/graph) · [Ask Code](packages/ask-code) · [Review](packages/extras/src/review) |
| Interface | [Renderer](packages/renderer) · [Design system](packages/design-system) |

## Community and commercial offerings

OpenDevv is our public community project. The [downstream guide](docs/downstream.md) explains how to keep a managed edition in sync.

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
