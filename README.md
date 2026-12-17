# OpenDevv - Your personal AI software engineer

**AI coding, a searchable code graph and pull request review in one workspace.** OpenDevv runs in Chrome and Electron.

Ask where search results get sorted. Open the function, review the proposed edit and try a search in Preview. You can follow the same change all the way to the pull request.

**Working offline?** Run a compatible model on your machine. Once you’ve downloaded the model and project dependencies, you can code without an API bill or a daily OpenDevv quota.

[Set up local inference](#work-offline-with-a-local-model) · [Quick start](#quick-start) · [CLI & MCP](#cli--mcp) · [More tools](#beyond-coding-graph-context-and-code-review) · [Contributing](#contributing) · [License](#license)

[![Open the 50-second player to connect a local model, fix a failing test, ask the code graph and review the change](docs/tour/overview.webp)][overview]

**[Watch OpenDevv in 50 seconds][overview]** · [00:05 Local model](https://rawcdn.githack.com/AutonomOps/OpenDevv/f803ff3a9b248a368801f9046a3d7c6fac7b8f61c66339d2a364bc8e3c47c88c/docs/tour/index.html#overview?t=5) · [00:12 Preparation](https://rawcdn.githack.com/AutonomOps/OpenDevv/f803ff3a9b248a368801f9046a3d7c6fac7b8f61c66339d2a364bc8e3c47c88c/docs/tour/index.html#overview?t=12.5) · [00:20 Tool calls](https://rawcdn.githack.com/AutonomOps/OpenDevv/f803ff3a9b248a368801f9046a3d7c6fac7b8f61c66339d2a364bc8e3c47c88c/docs/tour/index.html#overview?t=20) · [00:27 Tests](https://rawcdn.githack.com/AutonomOps/OpenDevv/f803ff3a9b248a368801f9046a3d7c6fac7b8f61c66339d2a364bc8e3c47c88c/docs/tour/index.html#overview?t=27.5) · [00:35 Code graph](https://rawcdn.githack.com/AutonomOps/OpenDevv/f803ff3a9b248a368801f9046a3d7c6fac7b8f61c66339d2a364bc8e3c47c88c/docs/tour/index.html#overview?t=35) · [00:42 Review](https://rawcdn.githack.com/AutonomOps/OpenDevv/f803ff3a9b248a368801f9046a3d7c6fac7b8f61c66339d2a364bc8e3c47c88c/docs/tour/index.html#overview?t=42.5)

**[Detailed walkthrough][walkthrough]** in 60 seconds · [00:06 Local model](https://rawcdn.githack.com/AutonomOps/OpenDevv/f803ff3a9b248a368801f9046a3d7c6fac7b8f61c66339d2a364bc8e3c47c88c/docs/tour/index.html#intro?t=6) · [00:14 Ask Code](https://rawcdn.githack.com/AutonomOps/OpenDevv/f803ff3a9b248a368801f9046a3d7c6fac7b8f61c66339d2a364bc8e3c47c88c/docs/tour/index.html#intro?t=14) · [00:25 Preparation](https://rawcdn.githack.com/AutonomOps/OpenDevv/f803ff3a9b248a368801f9046a3d7c6fac7b8f61c66339d2a364bc8e3c47c88c/docs/tour/index.html#intro?t=25) · [00:37 Approval](https://rawcdn.githack.com/AutonomOps/OpenDevv/f803ff3a9b248a368801f9046a3d7c6fac7b8f61c66339d2a364bc8e3c47c88c/docs/tour/index.html#intro?t=37) · [00:50 Review](https://rawcdn.githack.com/AutonomOps/OpenDevv/f803ff3a9b248a368801f9046a3d7c6fac7b8f61c66339d2a364bc8e3c47c88c/docs/tour/index.html#intro?t=50)

Click the film or a timestamp to open the 4K player. If GitHack asks, choose **Open the page**. Drag the timeline to jump anywhere, or choose **Watch with sound** to hear the narration.

[overview]: https://rawcdn.githack.com/AutonomOps/OpenDevv/f803ff3a9b248a368801f9046a3d7c6fac7b8f61c66339d2a364bc8e3c47c88c/docs/tour/index.html#overview
[walkthrough]: https://rawcdn.githack.com/AutonomOps/OpenDevv/f803ff3a9b248a368801f9046a3d7c6fac7b8f61c66339d2a364bc8e3c47c88c/docs/tour/index.html#intro

## Ask Code

**Which parts of the page use the profile after sign-in?**

[![Ask Code traces signIn to the header and dashboard alongside the source it cites](docs/tour/frames/ask.png)](docs/tour/frames/ask.png)

Here, `signIn` loads the profile once. Follow the two lines to `renderHeader` and `renderDashboard` to see where the result goes. Open a citation to check the code in `login.js` or `dashboard.js`.

## What happens before your model starts coding?

> Show the newest search results first.

That’s the whole request in the first film. Open a step in the execution graph to see what OpenDevv sent to the model and what it left out.

### 1. Turn the request into checks

A newer release should appear first. A search for “export” should still return the same three releases. The prompt enhancer writes both checks down before the agent edits a file.

[![AI Coding shows the original search task, the enhanced prompt and the checks for ordering and filtering](docs/tour/preparation/enhance.png)](docs/tour/preparation/enhance.png)

### 2. Find the code that matters

`search.js` displays the matches, but `results.js` decides their order. The graph lookup shows why each file and function belongs in the prompt.

[![The repository graph highlights the files and functions behind the search results](docs/tour/preparation/graph.png)](docs/tour/preparation/graph.png)

### 3. Browse 1,756 skills

Search for a task like “Test a web app with Playwright” to see the best matches. Open a card to read the guidance. Automatic selection uses the bundled guidance and shows why each skill matches. You can open the upstream instructions separately.

[![The skills library with searchable cards and the number of available skills](docs/tour/preparation/skills.png)](docs/tour/preparation/skills.png)

### 4. Reuse a workflow

If you check filtering and ordering every time you change search, save those steps as a workflow. Turn on **Automatic workflow lookup** in Settings to match built-in guides. For a saved workflow, read the instructions and choose **Trust in this workspace**.

[![Harness settings with automatic workflow lookup enabled and the search results checklist awaiting approval](docs/tour/preparation/workflow.png)](docs/tour/preparation/workflow.png)

Lookup is off by default. A workflow can suggest steps, but it can’t run commands or grant access. Closing the workspace or editing the instructions clears your approval.

**Comparing models?** Try the same change with a smaller model and check the result against the same three releases. Compare reported usage and estimated cost, including the extra tokens for context and any prompt enhancement request.

## One sign-in. Two profile requests.

The header and dashboard both fetch `GET /api/me`. Can they share one response and still recover if the request fails?

[![Watch the sign-in investigation. Approve the edit, sign in and check the request counter.](docs/tour/watch.webp)][sign-in]

**[Watch the 40-second fix][sign-in]** · [00:00 Reproduce the bug][sign-in] · [00:20 Trace the callers](https://rawcdn.githack.com/AutonomOps/OpenDevv/f803ff3a9b248a368801f9046a3d7c6fac7b8f61c66339d2a364bc8e3c47c88c/docs/tour/index.html#sign-in?t=20) · [00:30 Test a failed request](https://rawcdn.githack.com/AutonomOps/OpenDevv/f803ff3a9b248a368801f9046a3d7c6fac7b8f61c66339d2a364bc8e3c47c88c/docs/tour/index.html#sign-in?t=30)

[sign-in]: https://rawcdn.githack.com/AutonomOps/OpenDevv/f803ff3a9b248a368801f9046a3d7c6fac7b8f61c66339d2a364bc8e3c47c88c/docs/tour/index.html#sign-in

| **01 · Reproduce** | **02 · Approve** |
| --- | --- |
| [![Two profile requests from one sign-in](docs/tour/frames/before.png)](docs/tour/frames/before.png) | [![Proposed change to login.js waiting for approval](docs/tour/frames/diff.png)](docs/tour/frames/diff.png) |
| Sign in once. The trace records two successful requests for the same account. | Check that the handler loads the profile once and passes it to both views. |
| **03 · Verify** | **04 · Review** |
| [![One successful request updates both views](docs/tour/frames/verified.png)](docs/tour/frames/verified.png) | [![CodeHawk AI flags missing coverage for retrying a failed request](docs/tour/frames/findings.png)](docs/tour/frames/findings.png) |
| Repeat the same sign-in. Both views agree, and the counter now reads **1 request**. | Force a 503 response. Sign in again and confirm that a fresh request succeeds. |

The films use real OpenDevv screens, sample projects and simulated model responses. The sign-in sample counts calls to an in-memory API and uses a simulated pull request. [Reproduce the walkthroughs](tools/tour/README.md).

To watch offline, open `docs/tour/index.html` in Chrome after cloning, or [use the local player](http://127.0.0.1:3001/tour/#overview) with the server running. Click any line in the transcript to play that scene.

## Quick start

With **Node.js 22.13+**, run OpenDevv without cloning:

```sh
npx @autonomops/opendevv          # open the desktop app
npx @autonomops/opendevv --web    # serve the browser app and open it
```

The [install guide](docs/install/README.md) covers ports, local access and Linux.

To work from source, clone [AutonomOps/OpenDevv](https://github.com/AutonomOps/OpenDevv) and run these commands from its root with **Node.js 22.13+** and **pnpm 12.29.0**.

```sh
pnpm install --frozen-lockfile
pnpm web
```

Open [127.0.0.1:3001](http://127.0.0.1:3001/) in Chrome. Prefer a desktop window? Run `pnpm electron` from the same checkout. It builds and launches the app with a native folder picker and runs independently of the web server.

### Explore without a model

1. Open a project with a few functions that call each other. In **Ask Code**, choose **Index this repository**.
2. Select a function you recognize and follow the arrows to its callers.
3. Open **CodeHawk AI** and choose **Sample PR** to explore the diff and local checks. Generating a model review requires a connection.

### Run your first edit

[Connect a model](#connect-a-model), select **Ask** for approvals and choose **Harness**. Try this in a fresh sandbox.

> Change the main heading to “Ship the next release”. Keep the rest of the page intact. Verify the new heading in the running preview.

Read the proposed patch and approve it. Check the heading in Preview, then use **Undo** to restore the project files. For a small direct edit, choose **Solo**. Harness adds a plan, acceptance checks and an evaluation.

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

### Work offline with a local model

1. Install a local inference server such as Ollama, llama.cpp or LM Studio. Download a model that fits your machine and supports tool calls.
2. Choose **Hosted** in **Connect a model**. Pick your local server, check the loopback address and select the installed model ID.
3. Start the server, connect and try the heading change above in a sandbox. If Chrome blocks the connection, allow the exact OpenDevv origin in your server’s CORS settings.

Keep the app, project, model and required dependencies on the same machine. Local inference uses your hardware. Model context limits and agent budgets still apply. GitHub, cloud providers and external tools can require internet access.

## Work on your own repository

- In **AI Coding**, choose **Plan** to investigate, **Ask** to approve edits individually or **Auto** to let the agent proceed within your permissions.
- In **Ask Code**, index the project and ask “What calls this function?” The graph marks inferred connections so you know which ones to double-check in the source.
- In **CodeHawk AI**, paste a diff or load a pull request. Look for changed functions that tests might miss, then run a test to confirm the fix.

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
| `pnpm test:scenario` | Rehearse every film in Chrome with simulated services |
| `pnpm verify:tour` | Check the published films, audio, full-length previews and screenshot galleries |
| `pnpm test:desktop` | Test the built app using an isolated profile |
| `pnpm test:recovery` | Repeat scenarios in Chrome and Electron with missing inputs or unavailable storage, then check recovery |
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

## Beyond coding, graph context and code review

These ten examples use sample projects. Blueprint, DocForge, CodeInsights and Experts Chat use simulated model responses.

### CodeViz AI

Before changing a shared client, select it in the dependency graph to see which files import it.

[![Fan-in heat view with the client module and four importers](docs/tour/features/codeviz.png)](docs/tour/features/codeviz.png)

### Flow IQ

Inspect the relationships between users, orders and products, then compare the diagram with the PostgreSQL schema.

[![Database schema designer with the orders table selected](docs/tour/features/flow-iq.png)](docs/tour/features/flow-iq.png)

### TestPilot AI

Choose a module or scan the whole project. Start with the uncovered targets that carry the most risk, then import coverage to check the estimates.

[![Project overview with 12 test targets across 11 files](docs/tour/features/testpilot.png)](docs/tour/features/testpilot.png)

### Blueprint AI

Turn an idea for an asynchronous standup bot into a technical design. Check scheduling, delivery and the signals that would reveal a missed digest.

[![Technical design for a standup bot with observability requirements](docs/tour/features/blueprint.png)](docs/tour/features/blueprint.png)

### DocForge AI

Find public symbols that lack documentation and draft an API reference from the files you select.

[![Products API documentation and documentation health](docs/tour/features/docforge.png)](docs/tour/features/docforge.png)

### CodeInsights AI

Find candidates for a smaller initial bundle. Inspect which imports could wait until a user opens a specific view.

[![Bundle analysis with suggested import changes](docs/tour/features/codeinsights.png)](docs/tour/features/codeinsights.png)

### File Compare

Follow a change through five diff hunks, compare lines side by side and inspect the SQL before accepting it.

[![Split view of the orders module with a highlighted SQL change](docs/tour/features/file-compare.png)](docs/tour/features/file-compare.png)

### Amplify Prompt

Carry a file and its neighbors over from CodeViz. Add the test command and keep the prompt inside your model’s context window.

[![A prompt with five selected files and a local model budget](docs/tour/features/amplify.png)](docs/tour/features/amplify.png)

### Prompt Lab

Build a reusable brief for a changelog. Specify the audience, migration steps and example request before sharing it.

[![A complete six-part CO-STAR prompt in Framework Builder](docs/tour/features/prompt-lab.png)](docs/tour/features/prompt-lab.png)

### Experts Chat

Ask a backend architect how to handle duplicate webhooks. Follow the proposed database constraint through to a concurrency test.

[![A webhook deduplication example and a test for simultaneous deliveries](docs/tour/features/experts.png)](docs/tour/features/experts.png)
