# How to publish a release

A release has two parts:
- **The npm package `@autonomops/opendevv`:** what `npx @autonomops/opendevv` downloads and runs.
- **A GitHub release:** a tag and release notes on github.com.

Publish the npm package first, check it works from npm, then create the GitHub release on the same commit. Record each release in [the release list](releases-list-details.md).

## What you need

- **Node.js 22.13 or later, and pnpm 12.29.0.** The repository's root `package.json` declares pnpm in `devEngines`.
- **npm 11 or later.** `npm stage` needs npm 11.15.0 or later, and it is optional (see step 7).
- **An npm account that can publish in the `autonomops` organization.** Check it on npmjs.com under your avatar → **Organizations** → `autonomops`.
- **Write access to `AutonomOps/OpenDevv` on GitHub.**

## Never run npm from the repository root

The root `package.json` declares pnpm as its package manager, so npm stops there:

```text
npm error code EBADDEVENGINES
npm error EBADDEVENGINES Invalid name "pnpm" does not match "npm" for "packageManager"
```

Run npm from your home folder, from the release folder below or from `apps/cli`, which declares no package manager. Use pnpm at the root.

## 1. Sign in to npm

```sh
cd ~
npm login      # prints a login link; press Enter to open it, then sign in on npmjs.com
npm whoami     # prints your npm user name
```

npm shows "npm tokens that bypass 2FA are being restricted" during sign-in. Account changes are restricted from August 2026 and direct publishing from January 2027. Publishing with browser approval (step 6) is not affected. To add a second factor without an authenticator app, open npmjs.com → avatar → **Account** → **Two-Factor Authentication** and choose **Security key**. On a Mac that can be Touch ID or a passkey.

## 2. Choose the version

- Use semantic versioning: `1.0.1` for fixes, `1.1.0` for features, `2.0.0` for breaking changes. A pre-release looks like `1.1.0-beta.1`.
- npm never accepts the same version twice, staged versions included. Set the new version in `apps/cli/package.json` (`"version"`) and commit it on `main`.
- In `CHANGELOG.md`, rename `## Unreleased` to `## X.Y.Z` and commit that too.

## 3. Make sure the release commit is green

Release from `main` with no local changes:

```sh
cd /path/to/OpenDevv
git checkout main
git pull --ff-only
git status --short          # must print nothing
git rev-parse HEAD          # the release commit: write it down
pnpm install --frozen-lockfile
pnpm lint && pnpm typecheck && pnpm test && pnpm build && pnpm test:tools
```

On GitHub, open **Actions → Verify** for that commit. All 8 jobs must pass, including **npx launcher** and **npx launcher on macOS**. They pack the CLI, check the tarball and start it. If a job fails, fix it on `main` and restart from this step with the new commit.

## 4. Build and check the tarball

`npm pack` runs the package's `prepack` step (`node build.mjs`), which builds the app into `payload/`.

```sh
mkdir -p ~/opendevv-release
cd /path/to/OpenDevv/apps/cli
npm pack --json --pack-destination ~/opendevv-release > ~/opendevv-release/pack.json
node verify-pack.mjs ~/opendevv-release/pack.json
tar -tzf ~/opendevv-release/autonomops-opendevv-X.Y.Z.tgz | less
```

`verify-pack.mjs` is the same check CI runs. Read the file list yourself as well. It must contain `package/bin/`, `package/lib/`, `package/payload/` and `package/THIRD_PARTY_NOTICES.md`, and no `.env` files, keys, tests or `node_modules`. For 1.0.0 the tarball was 24.3 MB with 10,231 files.

## 5. Try the tarball before publishing

Use an empty folder outside the repository:

```sh
cd "$(mktemp -d)"
npx -y ~/opendevv-release/autonomops-opendevv-X.Y.Z.tgz --version    # prints X.Y.Z
npx -y ~/opendevv-release/autonomops-opendevv-X.Y.Z.tgz --help       # prints the usage text
```

The first run downloads the Electron runtime, about 259 MB on macOS, even for `--help`.

## 6. Publish to npm

Run this in your own terminal. An automated shell cannot complete the browser approval, and there npm fails with `EOTP`.

```sh
cd ~/opendevv-release
npm publish ./autonomops-opendevv-X.Y.Z.tgz --access public --auth-type=web
```

npm prints the file list and "Authenticate your account at: https://www.npmjs.com/auth/cli/…". Press Enter, approve in the browser, and wait for `+ @autonomops/opendevv@X.Y.Z`. "Your package is being processed and may take a few minutes to become available" is normal.

Do not run `npm publish` again for the same version. If it reached npm, staged or not, the version is taken.

## 7. Approve the staged version

npm may stage the publish instead of releasing it. It did for 1.0.0, the package's first version. Check:

```sh
cd ~
npm view @autonomops/opendevv versions dist-tags
```

If `latest` is not `X.Y.Z`, the version is waiting for approval. For a brand-new package, npm also adds the public placeholder `0.0.0-stage`, which has no command. Until approval, `npx @autonomops/opendevv` fails with `npm error could not determine executable to run`.

To approve:
- **On the website:** open npmjs.com → **Staged Packages**, open `@autonomops/opendevv` X.Y.Z and approve it.
- **From the command line, with npm 11.15.0 or later:**

  ```sh
  cd ~
  npm stage list @autonomops/opendevv
  npm stage approve <STAGE_ID>
  ```

If `latest` still points elsewhere after approval:

```sh
cd ~ && npm dist-tag add @autonomops/opendevv@X.Y.Z latest
```

## 8. Check the package from npm

```sh
cd ~ && npm view @autonomops/opendevv version     # X.Y.Z
cd "$(mktemp -d)" && npx -y @autonomops/opendevv@X.Y.Z --version
npx -y @autonomops/opendevv --help                 # the version `latest` points to
```

## 9. Create the GitHub release

On github.com, open **AutonomOps/OpenDevv → Releases → Draft a new release**:

| Field | What to enter |
| --- | --- |
| **Target** | The release commit from step 3. Open the dropdown, choose **Recent commits** and pick it. Choosing `main` tags whatever `main` is now. For 1.0.0 that put the tag one commit after the npm package's source. |
| **Tag** | Type `vX.Y.Z`, then choose **Create new tag: vX.Y.Z on publish**. |
| **Release title** | `OpenDevv X.Y.Z` |
| **Release notes** | Choose the previous tag and **Generate release notes**, then edit. Or write them by hand, as for 1.0.0. Cover install, what changed and what to know before starting. Name no competitors or other AI products, and make no claims nobody measured. |
| **Attach binaries** | Nothing. npm is how people install OpenDevv. |
| **Release label** | **None** for a release. **Pre-release** for `-beta`/`-rc` versions. |
| **Set as the latest release** | Leave it on for a normal release. |

Then choose **Publish release**. From the command line, the same release is:

```sh
gh release create vX.Y.Z --target <release-commit> --title "OpenDevv X.Y.Z" --notes-file notes.md
```

## 10. After publishing

- Add a row and a section to [the release list](releases-list-details.md): version, date, npm and GitHub links, the source commit, size, shasum and file count (from `pack.json` or the `npm publish` output) and anything unusual.
- Close the issues the release fixes and link the release in each.

## Troubleshooting

| What you see | What it means | What to do |
| --- | --- | --- |
| `EBADDEVENGINES … "pnpm" does not match "npm"` | You ran npm at the repository root. | Run it from `~`, the release folder or `apps/cli`. |
| `EOTP` from `npm publish` | npm wants a second check that the shell cannot give. | Run step 6 in your own terminal with `--auth-type=web`. |
| `npm view` prints `0.0.0-stage` | The version is staged and not approved. | Approve it (step 7). |
| `npm error could not determine executable to run` | `latest` points to the placeholder, which has no command. | Approve the staged version, then check `latest` (step 7). |
| `npm view` gives `E404` | Nothing has been published under that name yet. | Publish (step 6). |
| npm refuses the version | That version was already published or staged. | Raise the version (step 2) and pack again (step 4). |
