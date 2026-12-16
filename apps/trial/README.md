# Optional operator-funded trial

The default install has no trial account, database or model connection. Users
can connect their own providers independently. Enabling a trial gives an
operator financial responsibility for requests to one approved model.

## Prepare a deployment

1. Provision a dedicated PostgreSQL database. Provide a connection string
   through `OPENDEVV_TRIAL_DATABASE_URL`. For a remote database use verified TLS.
   Run `pnpm --filter @opendevv/trial migrate` with schema privileges. Migrations
   run transactionally and check previously applied migration digests.
2. For the application process use a dedicated database role with only schema
   usage, read access to `trial_migrations` and read/write access to the other
   trial tables. Supply secrets from the operator's secret store at runtime.
   Keep model credentials out of frontend builds and local tool environments.
3. Set the variables below on all replicas. Only enable after confirming model
   limits, pricing, provider retention, a provider-side spending limit and
   eligibility rules. All replicas must share the database and the same limits.
4. Run `pnpm --filter @opendevv/trial start` for the API alone on
   `127.0.0.1:3001`. Serve built web assets separately. Route only
   `/api/trial/*` through an HTTPS reverse proxy on the web origin, preserving
   the public Host and Origin headers. Disable proxy response buffering and
   configure timeouts longer than the model timeout. Exclude query strings,
   credentials, request bodies and responses from access logs. Rate-limit
   sign-in at the edge and deny access to all local companion routes.
5. For local development the web server mounts the same handler on port 3001.
   Set `OPENDEVV_BROWSER_ONLY=1` and use `pnpm web` instead of the standalone
   process. Match the exact local origin in the browser. Keep the development
   server on loopback.

All settings in the table use the prefix `OPENDEVV_TRIAL_`.

| Setting | Meaning |
| --- | --- |
| ENABLED | Set to `1` to activate. Omit or set to `0` to disable. |
| DATABASE_URL | Dedicated PostgreSQL connection string |
| ORIGIN | Exact public HTTPS origin without a trailing slash. Local development also accepts `http://127.0.0.1:3001`. |
| MODE | `invite`, `github`, `either` for independent access methods or `both` for GitHub followed by an invitation |
| GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET | Required for every mode offering GitHub sign-in |
| ENDPOINT | Full HTTPS Chat Completions URL ending in `/chat/completions` |
| MODEL, API_KEY | Exact model identifier and operator provider credential |
| CONTEXT_TOKENS | Provider-enforced maximum input length, including tools and system messages |
| OUTPUT_TOKENS | Enforced per-request output ceiling |
| OUTPUT_FIELD | Defaults to `max_tokens`. Use `max_completion_tokens` where required. |
| INPUT_MICROS_PER_MILLION, OUTPUT_MICROS_PER_MILLION | Positive integers in micro-US dollars per million tokens. Use rates covering the highest applicable tier. |
| ACCOUNT_TOKENS, ACCOUNT_MICROS | Lifetime token and micro-dollar limits per account |
| GLOBAL_MICROS | Aggregate lifetime funding across accounts and replicas |
| ACCOUNT_HOURS | Account lifetime from first sign-in or redemption, 24 by default, maximum 720 |
| REQUESTS_PER_MINUTE | Rolling per-account limit, 12 by default |
| CONCURRENCY, GLOBAL_CONCURRENCY | Active request limits per account and globally, default 1 and 8 |
| TIMEOUT_SECONDS | Provider deadline, 120 by default, maximum 600 |

Register a dedicated [GitHub OAuth application](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps)
with the callback at `/api/trial/github/callback` on the configured origin.
The service requests no additional scopes and uses the token once to read
the numeric user ID. It stores a digest of that ID. This pseudonymous identifier
can still be linked to a person. Repository authorization is separate. A
one-time state and a browser-held PKCE verifier expire after ten minutes.

## Operations

Run commands from the repository root with the database URL in the environment.
Only the invitation command prints a credential. Deliver that code privately
and retain the invitation ID for revocation.

```sh
pnpm --filter @opendevv/trial operator invite 24
pnpm --filter @opendevv/trial operator revoke-invite "$INVITATION_ID"
pnpm --filter @opendevv/trial operator revoke-account "$ACCOUNT_ID"
pnpm --filter @opendevv/trial operator metrics
pnpm --filter @opendevv/trial operator pause
pnpm --filter @opendevv/trial operator reconcile
pnpm --filter @opendevv/trial operator resume
```

The invitation lifetime covers redemption. A successfully redeemed code cannot
be reused. Signing out of an invitation-only account ends access on that
browser. Use `both` for recoverable GitHub-backed sessions. Repeated GitHub
sign-in preserves expiry, spending and revocation. Revoking a redeemed
invitation also revokes the account. Mode changes invalidate existing sessions
for the new mode.

Pausing blocks new reservations. Active streams are checked every two seconds
and cancelled when access is revoked or the service pauses. Stop the service
and rotate the upstream credential if immediate containment is needed.
Reconciliation runs on startup and every five minutes while enabled. It
expires stale leases conservatively and removes expired sessions and sign-in
state. Metrics contain aggregate counts and charges. Set an operator retention
policy for the database and backups. Deleting accounting or identity records
may allow a second trial or invalidate accounting. Never clear counters while
requests are active.

## Client contract and accounting

`GET /api/trial/status` reports availability, supported login methods, consent
text, model and signed-in account limits. Sign in with
`GET /api/trial/github/start` or `POST /api/trial/invite` with a JSON
`code` field. Use `POST /api/trial/logout` to invalidate the session.
Every POST requires matching Origin and `X-OpenDevv-Trial: 1`. The session is
an opaque HttpOnly, SameSite=Lax cookie, marked Secure over HTTPS.

After explicit consent, send text messages and optional local function schemas
to `POST /api/trial/v1/chat/completions` with `X-OpenDevv-Consent: 1` and
a fresh UUIDv4 `Idempotency-Key` for each logical provider request. Repeated
keys return 409 to prevent duplicate spending and tool replay. The server
accepts JSON bodies up to 1 MiB and replies up to 8 MiB. Both JSON and SSE
responses are supported. Selected code and tool results can be transmitted to
the operator and the provider. The trial service stores no prompt or response
content. Tools run in the local application under its own permission controls.

Each request reserves the full input ceiling and its capped output before
dispatch. Monetary charges round up each leg to a whole micro-dollar.
For example, an input rate of 2,000,000 means two US dollars per million
input tokens. Sufficient credit for the reservation is necessary even when
actual usage will likely be lower. Normal completion settles from provider
usage. Explicit upstream validation or authentication rejections release credit.
Missing usage, interruptions, timeouts and crashes retain the original charge.
A provider exceeding configured token limits triggers an automatic pause.
Use a provider with reliable usage reporting, enforced limits, compatible
function calling and token-only pricing. Confirm the funding assumptions
against provider invoices before a broader rollout.

## Validation

Run `pnpm --filter @opendevv/trial typecheck`, `pnpm --filter @opendevv/trial build`
and `pnpm --filter @opendevv/trial test`. To exercise database tests as an
unprivileged Unix user, place `postgres`, `pg_ctl` and `initdb` together on
PATH or set `OPENDEVV_TEST_PG_BIN` to their directory. Tests create and
remove an isolated PostgreSQL cluster with TCP disabled. OAuth and model
requests use injected, deterministic responses. Live provider and identity
checks are still required before accepting real users.
