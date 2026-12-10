// Update check: compares this build with the newest GitHub release and collects the release
// notes (from CHANGELOG.md) of every version since. Pure helpers are exported for tests; `check` does the fetching.
(function (root) {
  const REPO = "illgitthat/oddsboom-extension";
  const API = `https://api.github.com/repos/${REPO}`;
  const DOWNLOAD = `https://github.com/${REPO}/releases/download/latest/oddsboom.zip`;
  const RELEASES = `https://github.com/${REPO}/releases`;

  // "v2.3.0" or "2.3.0" -> [2, 3, 0]; anything else -> null.
  function parseVersion(tag) {
    const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(tag).trim());
    return m ? m.slice(1).map(Number) : null;
  }

  function compareVersions(a, b) {
    const x = parseVersion(a);
    const y = parseVersion(b);
    if (!x || !y) return 0;
    for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
    return 0;
  }

  // The highest vX.Y.Z tag among published releases (ignores "latest", drafts and prereleases).
  function newestRelease(releases) {
    let best = null;
    for (const r of releases || []) {
      if (r.draft || r.prerelease || !parseVersion(r.tag_name)) continue;
      if (!best || compareVersions(r.tag_name, best.tag_name) > 0) best = r;
    }
    return best && { version: best.tag_name.replace(/^v/, ""), tag: best.tag_name, url: best.html_url };
  }

  // Release notes are Markdown bullets from CHANGELOG.md; the popup shows them as plain text.
  const plain = (md) =>
    String(md || "")
      .replace(/\r/g, "")
      .replace(/^\s*[-*]\s+/gm, "• ")
      .replace(/\*\*(.+?)\*\*/g, "$1")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .trim();

  // Releases newer than `current` -> [{ title, body }], newest first.
  function releaseNotes(releases, current) {
    return (releases || [])
      .filter((r) => !r.draft && !r.prerelease && parseVersion(r.tag_name) && compareVersions(r.tag_name, current) > 0)
      .sort((a, b) => compareVersions(b.tag_name, a.tag_name))
      .map((r) => ({ title: `v${r.tag_name.replace(/^v/, "")}`, body: plain(r.body) }));
  }

  // Commit messages -> [{ title, body }], newest first, without merges or trailers.
  // Used when releases have no notes (those made before CHANGELOG.md).
  function changelog(commits) {
    return (commits || [])
      .map((c) => String(c?.commit?.message || ""))
      .filter((msg) => msg && !/^Merge (pull request|branch)/.test(msg))
      .map((msg) => {
        const [title, ...rest] = msg.split("\n");
        const body = rest
          .filter((line) => !/^(Co-authored-by|Signed-off-by):/i.test(line))
          .join("\n")
          .trim();
        return { title: title.trim(), body };
      })
      .reverse();
  }

  // Fetches the newest release and, if it is newer than `current`, what changed since.
  async function check(current, fetchImpl = fetch) {
    const get = async (path) => {
      const res = await fetchImpl(API + path, { headers: { Accept: "application/vnd.github+json" } });
      if (!res.ok) throw new Error(`GitHub ${res.status}`);
      return res.json();
    };
    const releases = await get("/releases?per_page=30");
    const latest = newestRelease(releases);
    const result = { checkedAt: Date.now(), current, latest: latest && latest.version, notes: [], url: RELEASES, download: DOWNLOAD };
    if (!latest || compareVersions(latest.version, current) <= 0) return result;
    result.notes = releaseNotes(releases, current);
    if (result.notes.some((n) => n.body)) return result;
    try {
      const diff = await get(`/compare/v${current}...${latest.tag}`);
      result.notes = changelog(diff.commits);
    } catch {
      // No tag for this build (e.g. a local version): keep the bare version list.
    }
    return result;
  }

  const api = { REPO, DOWNLOAD, RELEASES, parseVersion, compareVersions, newestRelease, plain, releaseNotes, changelog, check };
  if (typeof module !== "undefined") module.exports = api;
  root.OddsboomUpdate = api;
})(globalThis);
