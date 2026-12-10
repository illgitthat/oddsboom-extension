#!/usr/bin/env node
// Reads CHANGELOG.md for CI.
//   node scripts/changelog.js notes 2.4.0   prints that version's notes (exit 1 if missing or empty)
//   node scripts/changelog.js versions      prints every version with notes, one per line
const fs = require("node:fs");
const path = require("node:path");

// "## 2.4.0 — 2026-12-10" -> "2.4.0". Headings without a version ("1.8 and earlier") are skipped.
const HEADING = /^##\s+\[?v?(\d+(?:\.\d+){1,2})\]?(?:\s+[—–-]\s+.*)?\s*$/;

// CHANGELOG text -> Map of version -> notes (trimmed Markdown under its heading).
function sections(text) {
  const out = new Map();
  let current = null;
  let lines = [];
  const flush = () => current && out.set(current, lines.join("\n").trim());
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith("## ")) {
      flush();
      const m = HEADING.exec(line);
      current = m ? m[1] : null;
      lines = [];
    } else if (current) {
      lines.push(line);
    }
  }
  flush();
  return out;
}

function main([cmd, version], file = path.join(__dirname, "..", "CHANGELOG.md")) {
  const all = sections(fs.readFileSync(file, "utf8"));
  if (cmd === "notes") {
    const notes = all.get(String(version).replace(/^v/, ""));
    if (!notes) {
      console.error(`CHANGELOG.md has no notes for ${version}. Add a "## ${version} — YYYY-MM-DD" section.`);
      return 1;
    }
    console.log(notes);
    return 0;
  }
  if (cmd === "versions") {
    for (const [v, notes] of all) if (notes) console.log(v);
    return 0;
  }
  console.error("Usage: changelog.js notes <version> | versions");
  return 2;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));
module.exports = { sections };
