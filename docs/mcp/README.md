# MCP servers

Model Context Protocol (MCP) servers give agents tools beyond the built-in ones. This guide covers the MCP page and its catalog, the connect drawer, remote and local transports, credentials, OAuth sign-in in each host, the per-workspace switch, trust and approvals, and the limits. It is for developers who connect servers or change this code.

What a server can do depends on the host. [Install OpenDevv](../install/README.md#choose-a-host) compares the browser, the browser with the companion and the desktop app. [How the harness runs a request](../harness/README.md#approvals) covers approvals for every tool.

## Where the code lives

| Path | What it holds |
| --- | --- |
| `packages/harness/src/mcp/catalog.ts`, `catalog-dev.ts`, `catalog-ops.ts` | The catalog entries: transport, sign-in, parameters, secrets and trust label. |
| `packages/harness/src/mcp/client.ts`, `protocol.ts`, `http.ts`, `stdio.ts` | The client: protocol versions, the HTTP and stdio transports, tool lists and calls. |
| `packages/harness/src/mcp/records.ts` | Server records, the per-workspace switch, tool names, the per-run tool limit and the result wrapper. |
| `packages/harness/src/mcp/oauth.ts` | OAuth discovery, registration, PKCE, token exchange and refresh. |
| `packages/renderer/src/app/views/mcpCatalog.ts`, `mcpCatalogModel.ts`, `mcpDrawer.ts` | The MCP page, the cards and the connect drawer. |
| `packages/renderer/src/store/mcp.ts`, `mcpAuth.ts` | Connecting, health checks, credentials and sign-in in the app. |
| `packages/runtime/host/mcp.mjs`, `oauth.mjs`, `gateway.mjs` | The host side: local server processes, the sign-in callback and the network gateway. |

## The MCP page

Open it from **Library → MCP** in the sidebar, or type `/mcp` in the composer. The header shows how many MCP tools agents can use and a search box. A note under it says what this host can do:

- In a browser tab: "This tab connects to remote servers that allow browser requests. Local servers and OAuth sign-in need the desktop app or the paired companion."
- In the desktop app or with the companion: "Local servers run through the desktop app or the paired companion. Secrets are saved in its vault."

The page lists the servers connected in this workspace under **Connected**, then category chips, the catalog cards and **Advanced: Add custom server**.

### The catalog

The catalog holds 51 servers: 34 remote servers over HTTP and 17 local servers over stdio. 17 need no sign-in, 11 take an access token and 23 use OAuth sign-in. Each card shows the server's name, publisher, what it is for, its category, its transport (**Remote (HTTP)** or **Local (stdio)**), its sign-in (**No sign-in**, **Access token** or **OAuth sign-in**) and a trust label:

| Label | Meaning | Entries |
| --- | --- | --- |
| Built in | Ships with OpenDevv | 1 |
| Reference | A reference server from the MCP project | 5 |
| Publisher | Published by the product it connects to | 43 |
| Community | Maintained by its community | 2 |

The chips filter by category: Built-in and reference, Source control, Databases, Cloud, Deploy, Containers and IaC, CI/CD, Observability, Security, Work and docs, Browsers, Docs and search, APIs, and Health. Search matches every word you type against the name, publisher, category, transport, sign-in and tags, and lists name matches first. A card that needs a local process or OAuth sign-in shows **Needs the desktop app or companion** when the host cannot provide it.

### The connect drawer

Select a card to open its drawer. It asks for the entry's parameters, such as an endpoint or a project, and for each secret by name, with a **Get one** link to where the service issues it. Three switches follow:

- **Read-only**: "Starts the server in its read-only mode." It appears only for servers that have one, and is on by default.
- **On in** the current workspace: on by default.
- **On in other workspaces**: off by default.

**Connect** adds the server and connects to it. An OAuth server shows **Sign in with** its publisher instead, and **Connect with token** when it also takes an access token. Escape closes the drawer unless an approval is open, and focus returns to the card that opened it.

Connecting sends `server/discover` with protocol version `2026-07-28`. A server that does not answer it gets `initialize` with an earlier version (`2025-11-25`, `2025-06-18`, `2025-03-26` or `2024-11-05`, in `protocol.ts`). The client then pages through `tools/list`.

The drawer refuses a missing value (`<Label> is required.`), an endpoint that is not HTTPS (`<Label> must be an HTTPS address.`; loopback addresses may use HTTP) and characters a parameter does not allow. When a server cannot be added, the drawer says `This server was not added. Check the message at the bottom of the window.` and the notice names the cause, such as a browser request the server does not allow (CORS) or `The server refused these credentials (HTTP 401). Check the auth header.`

A connected server's drawer shows its status, its endpoint and its tools, each marked **Read-only** where the server says so. Each tool has **Ask every time** or **Trust in this workspace**. The buttons are **Reconnect**, **Remove server** and, for OAuth servers, **Sign in again** or **Sign in for more access**.

### Custom servers

**Advanced: Add custom server** connects any Streamable HTTP endpoint: a name, the URL (`https://example.com/mcp`) and an optional auth line, `Bearer …` or `Header-Name: value`. **Quick add** adds one of three common servers in one step. A custom server is on in every workspace until you switch it off in one.

## Transports

| | Remote (HTTP) | Local (stdio) |
| --- | --- | --- |
| Browser only | Direct requests, only to servers that allow requests from this page's origin | Not available: `Local MCP servers need the desktop app or the paired local companion.` |
| Desktop app or companion | Through the host's network gateway. A new address asks `Allow this service for the current session?` | The host starts the server process after you approve it |

A local server runs only after the host asks `Start this local MCP server?` and shows the executable, its arguments, its folder and the names of its environment variables and secrets. The approval lasts for the host session and covers that exact launch; any change asks again. The server runs in the project folder when its entry needs one, otherwise in your home folder. Reserved environment names are refused, and up to 8 local servers run at once (`Up to 8 local MCP servers can run at once. Stop one first.`). Its secrets come from the host's vault as environment variables; a missing one stops the start with `Save a value for <NAME> before starting this server.`

## Credentials

An auth line is either `Name: value`, where the name is a valid HTTP header name, or a bare value, which becomes the `Authorization` header. The app and the host gateway refuse the same header names, kept equal by a test: `Host`, `Cookie`, `Cookie2`, `Connection`, `Content-Length`, `Transfer-Encoding`, `Upgrade`, `Origin`, `Referer`, `Forwarded`, `TE`, `Trailer`, `Via`, `Expect`, and any name starting with `Sec-`, `Proxy-` or `X-Forwarded-`. A value with a line break or a NUL character is refused too.

| Host | Where credentials are kept |
| --- | --- |
| Browser only | This tab's session storage, tied to the server URL. Never in local storage. |
| Browser with companion | The companion's memory. It forgets them when the session ends. |
| Desktop app | `~/.opendevv/secrets.json`, encrypted with the operating system keychain. If no supported keychain is unlocked, saving fails with `Unlock a supported OS keychain before saving or loading keys.` |

Secrets of local servers live only in the host's vault. Server records, without credentials, are saved in browser storage.

## OAuth sign-in

Signing in needs the desktop app or the paired companion. A plain browser tab shows `Signing in needs the desktop app or the paired companion.` and, when the server also takes one, offers an access token instead.

| Host | Sign-in | How long it lasts |
| --- | --- | --- |
| Browser only | Not available | |
| Browser with companion | Approved in the companion's terminal | Only for the session: "it ends when the companion stops, is paired again or sits idle for 30 minutes." |
| Desktop app | Approved in native dialogs | Saved in the encrypted vault until you remove the server |

A sign-in starts only from the drawer. During a run, an expired token is refreshed once. If that fails, the tool call returns `Sign in to use this server.` and no browser window opens.

### How a sign-in runs

1. **Discovery.** The client reads the server's protected resource metadata: the address in the `WWW-Authenticate` challenge, else `/.well-known/oauth-protected-resource` for the path, else for the root. The resource must have the server's origin. It then reads the first authorization server's metadata, which must name the same issuer and support PKCE with S256.
2. **Client.** A client ID set for the entry is used first. Otherwise the client registers itself as a native public client named OpenDevv. A few services do not allow that, and their entries ask for a client ID and secret.
3. **First approval.** The host asks `Sign in to an MCP server in your browser?` and shows the server, its address and the callback: "One request to http://127.0.0.1 on a free port, for at most five minutes".
4. **Second approval.** The host asks `Open this sign-in page in your browser?` and shows the server, its address and the sign-in page's origin. Then it opens your default browser.
5. **Callback.** The host waits up to 5 minutes for one reply at `http://127.0.0.1:<port>/callback`. The client checks the state, the issuer and any error, then exchanges the code with the PKCE verifier and the resource.

In the desktop app each approval is a native dialog with **Cancel** and **Allow**, and Cancel is the default. The companion prints the request in its terminal, and only typing `yes` approves it; the prompt times out after 120 seconds.

### Tokens

Tokens are stored under the server's id, tied to its resource and issuer. A token is refreshed before it expires: 60 seconds early, or halfway through its lifetime if that comes first. Only one refresh runs at a time for each server, across windows, so two windows never spend the same refresh token. When the authorization server rejects the refresh, the stored sign-in is deleted and the drawer offers **Sign in again**. A tool that asks for more access than the sign-in grants shows **Sign in for more access**. **Remove server** deletes the server's tokens and client secrets.

### Safeguards

- Every address must use HTTPS, except loopback addresses. Addresses with credentials or fragments are refused.
- The issuer in the metadata must match exactly, and the callback must carry it when the server says it will or the sign-in page is on another origin. A client secret is never sent to a different issuer.
- The callback listener answers only one GET request from this computer, with `Host` set to `127.0.0.1:<port>`.
- Registration and token requests do not follow redirects.
- On Windows, the companion refuses sign-in addresses that contain commas, backslashes, quotes, `^` or whitespace, because the program that opens the browser there would split or misread them.
- At most 4 sign-ins run at once (`Too many sign-ins are in progress.`).

## On or off in each workspace

Each server has a switch for each workspace. `isEnabledIn` in `records.ts` applies one rule everywhere: the workspace's own switch wins, and without one the server is on unless it is switched off everywhere. Agents in a workspace get tools only from servers that are on there, and the **Connected** section counts the servers on in this workspace. A server you connect from the drawer is on in the current workspace only, unless you switch on **On in other workspaces**.

## Trust and approvals

Agents see each tool as `mcp__<server>__<tool>`, at most 64 characters. `<server>` is a slug stored with the server when it is added, so renaming a server, or removing another, keeps its tool names and their trust. A tool counts as read-only when the server marks it `readOnlyHint: true` and not `destructiveHint: true`.

- Read-only tools and tools you trust run without an approval card.
- Every other MCP call asks each time, in Ask mode and in Auto mode. **Approve all** covers file changes only, never MCP calls.
- Plan mode, planners and subagents get only the read-only tools.
- **Trust in this workspace** applies to one tool in one workspace.

Results come back inside `<mcp_result server="…" tool="…" trust="untrusted">`, which marks them as data from the server. A closing tag inside a result is escaped, so a server cannot end the block early and pose as the user. Images in a result (PNG, JPEG, GIF or WebP, up to 4 per result and 3.5 MiB each) go to the model beside the text where the model client can send images; elsewhere, and for any other image, the text keeps a label in its place. One request carries the newest 20 images and at most 20 MiB of image data, or 15 MiB for the one provider whose API refuses a request over 20 MB in all (`requestImageChars` in `providers/src/clients/stubs.ts`); older images are left out with a note.

## Limits

| Limit | Value | Set in |
| --- | --- | --- |
| MCP tools offered per run | 96; 24 when the small-model profile is on (Settings → Verify and small models). Trusted tools come first, then read-only ones. | `MCP_TOOL_LIMIT`, `SMALL_MODEL_TOOL_LIMIT`, `settings.mcpToolLimit` |
| Tools read from one server | 2,000, over at most 50 pages | `client.ts` |
| Connecting and listing tools | 60 s; 45 s for a local server to start | `client.ts` |
| Health check | Every 5 minutes, 15 s to answer | `store/mcp.ts`, `client.ts` |
| One message | 8 MiB | `protocol.ts` |
| One response through the host gateway | 16 MiB | `gateway.mjs` |
| Local servers running at once | 8 | `host/mcp.mjs` |
| Sign-ins at once, and the wait for each | 4, 5 minutes | `host/oauth.mjs` |

When a run offers fewer tools than the connected servers have, the trace says `N of M MCP tools offered (per-run limit)`.

## Tests

`pnpm test` runs the MCP suites, among them `tests/mcp-http.test.ts`, `tests/mcp-stdio.test.ts`, `tests/mcp-oauth.test.ts`, `tests/mcp-oauth-refresh.test.ts`, `tests/mcp-records.test.ts` and `tests/mcp-catalog-data.test.ts`. They use local fixtures and call no real service.
