# Security and local access

Run the web app on the loopback address only. Keep its pairing code private.
Use `OPENDEVV_BROWSER_ONLY=1 pnpm web` to start without the native companion.
Pairing associates one browser origin with a short-lived session. Another
successful pairing revokes the previous session. Stop the server to end it.

## Before opening a project

Use a disposable copy for unfamiliar code. A folder grant lets the app modify
that project. Read the proposed changes and commands before allowing them.
Commands and local coding tools run with your operating system permissions.
A command can affect resources outside the open folder. The preview iframe's
restrictions do not apply to a process you authorize.

Prompts, source snippets, tool outputs and related context can reach the
selected provider. Configured MCP servers and remote skill sources are separate
trust decisions. Check the origin of each service, use restricted credentials
and avoid putting secrets in prompts or repository files. Undo can restore
project files only. It cannot reverse network requests or external effects.

## Reporting a concern

Use the repository's private vulnerability reporting option when available.
Otherwise ask the AutonomOps maintainers for a private channel without disclosing
details publicly. Include the affected revision, OS, client mode, expected and
observed behavior, and a minimal reproduction using synthetic data. Redact
tokens, cookies, device paths, prompts and company source. Revoke credentials
that may have been exposed.

## Release checks

Verify a fresh install and the packaged application on each target OS before
distribution. Confirm the app loads the packaged renderer offline, blocks
ungranted operations, isolates previews, and discards grants on navigation.
Use a supported OS keychain. Treat unsigned local artifacts as development
builds. Verify the origin, signatures and integrity of release artifacts
independently before trusting them with a project.
