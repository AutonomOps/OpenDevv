# Releases

Every published version of OpenDevv, newest first. To publish the next one, follow [How to publish a release](how-to-publish-a-release.md).

| Version | Date | npm package | GitHub release | Source commit |
| --- | --- | --- | --- | --- |
| 1.0.0 | 2026-12-18 | [`@autonomops/opendevv@1.0.0`](https://www.npmjs.com/package/@autonomops/opendevv) (`latest`) | [OpenDevv 1.0.0](https://github.com/AutonomOps/OpenDevv/releases/tag/v1.0.0) (tag `v1.0.0`) | npm: `d3783fe`, tag: `912c72a` |

## 1.0.0: the first release

Published on 2026-12-18. The npm package and the GitHub release come from two adjacent commits. See [Source](#source) for the difference.

### Install

With Node.js 22.13 or later:

```sh
npx @autonomops/opendevv          # open the desktop app
npx @autonomops/opendevv --web    # serve the browser app and open it
```

The first run downloads the Electron runtime, about 259 MB on macOS, even for `--help`.

### Package

| Field | Value |
| --- | --- |
| Name | `@autonomops/opendevv` (npm organization `autonomops`) |
| Version | `1.0.0` |
| Command | `opendevv`, from `bin/opendevv.mjs` |
| Files | `bin`, `lib/*.mjs`, `payload`, `THIRD_PARTY_NOTICES.md` |
| Dependencies | none |
| Node.js | `>=22.13.0` |
| License | `PolyForm-Noncommercial-1.0.0` |
| Packed size | 24.3 MB |
| Unpacked size | 49.6 MB |
| Files in the tarball | 10,231 |
| Tarball | `autonomops-opendevv-1.0.0.tgz` |
| shasum | `83040753e7d715b25b3eda9eed4ee37f457ae1de` |

The registry also lists `0.0.0-stage`. npm creates that placeholder when the first version of a new package is staged. Its description is "Temporary package placeholder for staged publishing", and it has no command. The `latest` tag points to `1.0.0`.

### Source

- **npm package:** built from `d3783fe6a68bc89b9e22f4cd7d1d98a50471534f11f918ec3e407f2b700d6d9d`, "fix(preview): fail a preview script whose frame went away instead of waiting for the run".
- **Tag `v1.0.0`:** points to `912c72a923827e2b4780493cfb2cbe317aaa02b20badc355b6c8923719e68c33`, one commit later on `main`. That commit, "fix(approvals): approve a held command by time held, not by animation frames", is not in the npm 1.0.0 package. It ships with the next npm version.

### Checks before publishing

- `apps/cli/verify-pack.mjs` passed on the tarball's file list.
- The file list had no secrets, `.env` files, tests or `node_modules`.
- From the tarball, in an empty folder outside the repository, `npx` printed `1.0.0` for `--version` and printed the usage text for `--help`.
- CI on `d3783fe`: 7 of the 8 Verify jobs passed. "Agent flows and release checks" timed out waiting for a held approval. `912c72a` fixed that, and all 8 jobs passed on it.

### How it was published

1. `npm login` from the home folder, through the browser.
2. The tarball was built with the package's `prepack` step and checked with `verify-pack.mjs`.
3. `npm publish ./autonomops-opendevv-1.0.0.tgz --access public --auth-type=web`, run in a terminal and approved in the browser.
4. npm staged the version. Until it was approved under **Staged Packages** on npmjs.com, `npm view @autonomops/opendevv version` printed `0.0.0-stage`, and `npx @autonomops/opendevv` failed with `npm error could not determine executable to run`.
5. After approval, `latest` pointed to `1.0.0`.
6. The GitHub release was created on github.com with tag `v1.0.0`, title "OpenDevv 1.0.0", hand-written notes and no attached files.

### Release notes

The notes are on the [GitHub release page](https://github.com/AutonomOps/OpenDevv/releases/tag/v1.0.0). They cover install, what the release contains and what to know before starting: data sent to the selected model provider, approved commands running with your permissions, and the license.
