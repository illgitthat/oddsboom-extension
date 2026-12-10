# Agent notes

- **Bump `version` in `manifest.json` in every PR that changes the extension.** Use SemVer: patch for fixes, minor for features, major for breaking changes. Each push to `main` releases `v<version>`, and CI fails PRs that don't raise it.
- **Add a `## <version> — YYYY-MM-DD` section to the top of `CHANGELOG.md` in the same PR.** Write short bullets for users: what changed on which site, not how the code changed. CI fails PRs without one; on merge the section becomes the GitHub release notes and the extension's update notice. Fix an old entry by editing its section; the next push to `main` syncs every release.
- **Never publish the user's real data** (balances, trades, IDs, account details) in screenshots, docs, PRs, fixtures or commits. Use sanitised or synthetic data.
- Tests: `node --test`.
