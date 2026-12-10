const test = require("node:test");
const assert = require("node:assert/strict");
const U = require("../update/check.js");

test("versions compare numerically", () => {
  assert.ok(U.compareVersions("2.10.0", "2.9.9") > 0);
  assert.ok(U.compareVersions("v2.3.0", "2.3.1") < 0);
  assert.equal(U.compareVersions("2.3.0", "v2.3.0"), 0);
  assert.equal(U.parseVersion("latest"), null);
});

test("newest release skips 'latest', drafts and prereleases", () => {
  const releases = [
    { tag_name: "latest", html_url: "l" },
    { tag_name: "v2.3.0", html_url: "a" },
    { tag_name: "v2.10.0", html_url: "b", prerelease: true },
    { tag_name: "v2.4.0", html_url: "c" },
    { tag_name: "v9.0.0", html_url: "d", draft: true },
  ];
  assert.deepEqual(U.newestRelease(releases), { version: "2.4.0", tag: "v2.4.0", url: "c" });
  assert.equal(U.newestRelease([{ tag_name: "latest" }]), null);
});

test("changelog lists commits newest first without trailers or merges", () => {
  const commits = [
    { commit: { message: "v2.3.0: First (#6)\n\nDetails here.\n\nCo-authored-by: Someone <x@example.com>" } },
    { commit: { message: "Merge branch 'main' into feature" } },
    { commit: { message: "v2.4.0: Second (#7)" } },
  ];
  assert.deepEqual(U.changelog(commits), [
    { title: "v2.4.0: Second (#7)", body: "" },
    { title: "v2.3.0: First (#6)", body: "Details here." },
  ]);
});

const fakeFetch = (routes) => async (url) => {
  const path = url.replace(/^https:\/\/api\.github\.com\/repos\/[^/]+\/[^/]+/, "");
  if (!(path in routes)) return { ok: false, status: 404 };
  return { ok: true, json: async () => routes[path] };
};

test("release notes list every newer version as plain text", () => {
  const releases = [
    { tag_name: "latest", body: "- dup" },
    { tag_name: "v2.3.0", body: "- old" },
    { tag_name: "v2.4.0", body: "- **New** thing, see `popup`\n- [Docs](https://x)" },
    { tag_name: "v2.5.0", body: "" },
  ];
  assert.deepEqual(U.releaseNotes(releases, "2.3.0"), [
    { title: "v2.5.0", body: "" },
    { title: "v2.4.0", body: "• New thing, see popup\n• Docs" },
  ]);
});

test("check uses release notes when they exist", async () => {
  const result = await U.check(
    "2.3.0",
    fakeFetch({ "/releases?per_page=30": [{ tag_name: "v2.4.0", body: "- Update notices" }, { tag_name: "v2.3.0" }] }),
  );
  assert.deepEqual(result.notes, [{ title: "v2.4.0", body: "• Update notices" }]);
});

test("check falls back to commits when releases have no notes", async () => {
  const result = await U.check(
    "2.3.0",
    fakeFetch({
      "/releases?per_page=30": [{ tag_name: "v2.4.0" }, { tag_name: "v2.3.0" }],
      "/compare/v2.3.0...v2.4.0": { commits: [{ commit: { message: "v2.4.0: Update notices" } }] },
    }),
  );
  assert.equal(result.latest, "2.4.0");
  assert.deepEqual(result.notes, [{ title: "v2.4.0: Update notices", body: "" }]);
  assert.equal(result.download, U.DOWNLOAD);
});

test("check has no notes when up to date; bare versions when nothing else is known", async () => {
  const releases = { "/releases?per_page=30": [{ tag_name: "v2.4.0" }] };
  assert.deepEqual((await U.check("2.4.0", fakeFetch(releases))).notes, []);
  const local = await U.check("2.3.5", fakeFetch(releases));
  assert.equal(local.latest, "2.4.0");
  assert.deepEqual(local.notes, [{ title: "v2.4.0", body: "" }]);
});

test("check fails when GitHub does", async () => {
  await assert.rejects(U.check("2.3.0", fakeFetch({})), /GitHub 404/);
});

const { sections } = require("../scripts/changelog.js");
const fs = require("node:fs");
const manifest = require("../manifest.json");

test("CHANGELOG.md sections parse by version", () => {
  const all = sections("# Changelog\n\n## 2.4.0 — 2026-12-10\n\n- A\n- B\n\n## 1.9\n- C\n\n## 1.8 and earlier\n- D\n");
  assert.deepEqual([...all], [["2.4.0", "- A\n- B"], ["1.9", "- C"]]);
});

test("CHANGELOG.md has notes for the manifest version", () => {
  const all = sections(fs.readFileSync(require.resolve("../CHANGELOG.md"), "utf8"));
  assert.ok(all.get(manifest.version), `Add a "## ${manifest.version}" section to CHANGELOG.md`);
});
