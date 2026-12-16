# Contributing to OpenDevv

OpenDevv is the public, source-available community edition maintained by AutonomOps.
Read [the license](LICENSE) before working on a change. Submit only material you
have the right to contribute, including test data, images and fonts. Identify
the source and terms of new third-party dependencies. The project has no
published contributor agreement in this checkout. Ask the maintainers about
commercial reuse terms before submitting work if they affect your decision.

## Run the project

Use Node 22.13 or later and the pnpm version pinned in package.json. In a clean
checkout, run `pnpm install --frozen-lockfile` and `pnpm check`. The latter
type-checks the Node and browser code, builds the app and runs the unit,
integration and CLI tests. Generated files under dist are disposable.

Use one terminal for `pnpm start` after building. Keep it running on
`127.0.0.1:3001`. The server serves the last successful build. Use
`pnpm build` in a second terminal after changing templates or client code.
Restart the same server for server-side changes.

## Choose the right boundary

| Change | Editable source | Check |
| --- | --- | --- |
| Shell and state | packages/renderer, apps/web/src | pnpm test:web |
| Templates and assets | packages/template-compiler, packages/design-system, packages/visuals | pnpm test:routes and pnpm test:gallery |
| Model requests and approvals | packages/providers, packages/harness, packages/protocol | pnpm test and pnpm test:agent |
| Indexing and review | packages/graph, packages/ask-code, tools | pnpm test:tools |
| Local projects | packages/workspaces, packages/runtime/host, apps/companion | pnpm test and pnpm test:desktop |
| Desktop process and preload | apps/desktop | pnpm test:desktop |
| Optional trial | apps/trial | [Database test instructions](apps/trial/README.md#validation) |
| Extra tools and games | packages/extras, packages/games | pnpm test:diagnostics and pnpm test:games |

The page files ending in `.dc.html` are editable templates. The build resolves
imports, compiles their bindings and shares React between components. Add an
observable assertion in `tests/route-expectations.mjs` for each new page. Keep
privileged operations behind the host bridge and include refusal and recovery
cases for changes that touch files, commands or credentials.

Browser checks expect Google Chrome. To use Playwright Chromium instead, run
`pnpm exec playwright install chromium` once and set `OPENDEVV_CHROMIUM=1`.
Use `OPENDEVV_CAPTURE=1 pnpm test:web` to keep route and game captures under
`test-results/`. Use generated projects and test keys. Tests must work without
a paid account. Never submit a real pairing code, profile, prompt history,
private source, access token or local review artifact.

## Submit a change

- Start from a recent main branch. Keep each commit focused and give it an
  imperative subject such as `fix(preview): reload the sandbox for repeated checks`.
  Explain the failure, the affected behavior and how you verified the change.
- Pin reproducible dependencies in the workspace lockfile. Keep runtime
  dependencies in the package that imports them and build-only packages in
  development dependencies. Review install scripts and license changes.
- In the pull request describe the reproduction, user impact, checks run and
  any skipped platforms. For a UI change include the viewport, theme, data state
  and sanitized before and after screenshots. For a performance claim include
  hardware, sample size and the distribution of measurements.
- Run `git diff --check` and inspect all staged changes. Keep unrelated edits
  separate. See [security reporting](SECURITY.md) for sensitive findings.
