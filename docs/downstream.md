# Bringing community changes into a managed edition

Keep the public workspace usable on its own. Isolate subscription, tenancy,
funded infrastructure and commercial deployment settings in the private
repository. Shared behavior belongs in the common packages and their tests.
Do not make the public build depend on a private registry or environment.

## Establish the base once

Start the managed code line from a reviewed OpenDevv commit so both
repositories share history. Keep any existing independent repository and its
release tags intact. Port its private additions as ordinary commits on
the new line. Renaming a repository alone does not create shared ancestry.

Run the following from the **private checkout**. Keep its own remote as
`origin`. Check existing remotes before adding a new one.

```sh
git remote -v
git remote add upstream https://github.com/AutonomOps/OpenDevv.git
git fetch upstream main
git merge-base HEAD upstream/main
```

An empty merge base means the histories still differ. Stop and identify the
reviewed base before proceeding. Avoid joining unrelated histories or
copying the public tree over private code.

## Bring in a release

1. Start with a clean, up-to-date private checkout. Fetch the public branch.
2. Record the exact upstream commit in the private release record. Review the
   incoming log, license, dependency changes and migration notes.
3. On an integration branch, merge the reviewed commit. Retain the parent
   history so the next update can distinguish shared and private changes.

```sh
git status --short
git fetch upstream main
revision=$(git rev-parse upstream/main)
git log --oneline HEAD.."$revision"
git diff --stat HEAD..."$revision"
git switch -c "sync/opendevv-$(git rev-parse --short "$revision")"
git merge --no-ff --no-commit "$revision"
git diff --cached --check
```

Inspect the staged changes and resolve conflicts according to the package
contracts. If abandoning an active merge, use `git merge --abort`. After
review and validation, commit the merge in the private repository and open
a private pull request. Verify the base and target before publishing it.

For one urgent fix, inspect its dependencies and use `git cherry-pick -x`
with the exact commit id on a private topic branch. Record any prerequisites.
A future full merge may require resolving the equivalent patch.

## Verify both boundaries

- Follow [the common checks](verification.md), including the unpacked app.
  Compare public and managed behavior using the same provider fixtures.
  [How the harness runs a request](harness/README.md) lists the approvals,
  limits and failure behavior to compare.
- Recheck project grants, saved workflow trust, cancellation, retry, preview
  isolation and GitHub recovery. Never share project ids, provider keys,
  session data or caches between tenants.
- Run managed tests for entitlements, billing and migrations separately.
  Test recovery with a disposable copy of the previous database schema.
- Keep the license, third-party notices and contributor terms with the code.
  Confirm the commercial rights to each added dependency and asset.
- Carry generally useful fixes back in a clean public checkout. Inspect the
  whole diff for private data, configuration and internal links before a
  public pull request. Never merge a private branch into the public tree.
