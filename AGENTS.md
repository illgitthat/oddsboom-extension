# Agent notes

- **Bump `version` in `manifest.json` in every PR that changes the extension.** Use SemVer: patch for fixes, minor for features, major for breaking changes. Each push to `main` releases `v<version>`, and CI fails PRs that don't raise it.
- **Never publish the user's real data** (balances, trades, IDs, account details) in screenshots, docs, PRs, fixtures or commits. Use sanitised or synthetic data.
- Tests: `node --test`.
