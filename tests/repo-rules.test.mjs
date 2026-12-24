// Project rules that hold from day one (HANDOFF sections 3 and 5.5, CLAUDE.md).
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { NO_LIGATURES } from "../tools/fonts.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
// Only these are exempt: installed packages, git's own store, and spike
// scratch output (regenerated, never shipped). Any other folder is checked.
// .claude/worktrees: helpers' worktrees, each a copy of the repo, checked in their own runs.
// private-data and design-agent-data: the private repo's clone and the design agent's own
// text, copied in as written (tools/private-data.mjs), never edited or shipped from here.
const SKIP = new Set(["node_modules", ".git", path.join("spike", "out"), path.join(".claude", "worktrees"), "private-data", "design-agent-data"]);
// Files that cannot hold text.
const BINARY = /\.(png|jpe?g|gif|webp|wasm|pdf|zip|exe|ico|woff2?|ttf|blend|glb)$/i;

function allFiles(dir = ROOT) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (SKIP.has(e.name) || SKIP.has(path.relative(ROOT, p))) return [];
    return e.isDirectory() ? allFiles(p) : [p];
  });
}
const rel = (f) => path.relative(ROOT, f);

// The character, and the ways HTML, XML and escaped text spell it. Each
// spelling is split in two so this file does not match itself.
const EM_DASH = new RegExp([String.fromCharCode(0x2014), "&" + "mdash;", "&#" + "8212;", "&#x" + "2014;", "\\\\" + "u2014"].join("|"), "i");

test("no em dash in any project file, in any spelling", () => {
  const hits = allFiles().filter((f) => !BINARY.test(f) && EM_DASH.test(fs.readFileSync(f, "utf8")));
  assert.deepEqual(hits.map(rel), []);
});

// Commits already on main, whose history is never rewritten: 5e5ae88 (11 Dec 2026, the em dash hook, merged to main as
// PR 1) wrote the dash's escape spelling in its message while telling Claude how to test for one. No other is excused.
const ON_MAIN = new Set(["5e5ae88d0e0d"]);

test("no em dash in any commit message", () => {
  const log = execFileSync("git", ["-C", ROOT, "log", "--format=%H %B%x00"], { encoding: "utf8" });
  const hits = log.split("\0").filter((m) => EM_DASH.test(m)).map((m) => m.trim().slice(0, 12)).filter((h) => !ON_MAIN.has(h));
  assert.deepEqual(hits, []);
});

test("no secrets files anywhere in the project", () => {
  // .env.example holds names and comments only, never a value (SETUP.md).
  const bad = allFiles().filter((f) => path.basename(f) !== ".env.example" && /^\.env(\..*)?$|credentials\.json$|\.(pem|key|p12|pfx)$/i.test(path.basename(f)));
  assert.deepEqual(bad.map(rel), []);
});

// Licences allowed in the product (HANDOFF 5.5). LGPL only as a separate
// library, and only for packages named here after a look.
const ALLOWED = new Set(["MIT", "ISC", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "0BSD"]);
const LGPL_SEPARATE = new Set(["replicad-opencascadejs", "@salusoft89/planegcs"]);

function thirdPartyRows() {
  const table = fs.readFileSync(path.join(ROOT, "THIRD_PARTY.md"), "utf8");
  return new Map([...table.matchAll(/^\| ([^|]+?) \| ([^|]+?) \| ([^|]+?) \|/gm)]
    .filter((m) => m[1] !== "Name" && !m[1].startsWith("---"))
    .map((m) => [m[1].trim(), { version: m[2].trim(), licence: m[3].trim() }]));
}

test("every installed npm package, direct or not, is listed with its licence", () => {
  const rows = thirdPartyRows();
  const problems = [];
  const locks = allFiles().filter((f) => path.basename(f) === "package-lock.json");
  assert.ok(locks.length > 0, "no package-lock.json found: installs must be locked");
  for (const lockFile of locks) {
    const lock = JSON.parse(fs.readFileSync(lockFile, "utf8"));
    for (const [key, pkg] of Object.entries(lock.packages)) {
      if (!key) continue;
      // Our own workspace packages (packages/*): proprietary, checked below.
      if (key.startsWith("packages/") || (pkg.link && pkg.resolved?.startsWith("packages/"))) continue;
      const name = key.replace(/^.*node_modules\//, "");
      const row = rows.get(name);
      if (!row) { problems.push(`${name}: not in THIRD_PARTY.md`); continue; }
      // A package installed at more than one version lists each, as "1.0.5, 2.1.0".
      if (!row.version.split(/,\s*/).includes(pkg.version)) problems.push(`${name}: THIRD_PARTY says ${row.version}, installed ${pkg.version}`);
      if (!row.licence.startsWith(pkg.license)) problems.push(`${name}: THIRD_PARTY says ${row.licence}, package says ${pkg.license}`);
      const ok = ALLOWED.has(pkg.license) || (pkg.license?.startsWith("LGPL") && LGPL_SEPARATE.has(name));
      if (!ok) problems.push(`${name}: licence ${pkg.license} is not allowed`);
    }
  }
  assert.deepEqual(problems, []);
});

test("every package.json is proprietary and private", () => {
  const bad = allFiles().filter((f) => path.basename(f) === "package.json").filter((f) => {
    const p = JSON.parse(fs.readFileSync(f, "utf8"));
    return p.license !== "UNLICENSED" || p.private !== true;
  });
  assert.deepEqual(bad.map(rel), []);
});

test("every font in tools/fonts is listed in THIRD_PARTY.md under the SIL Open Font License, style by style, with its licence beside it", () => {
  const dir = path.join(ROOT, "tools", "fonts");
  const table = fs.readFileSync(path.join(ROOT, "THIRD_PARTY.md"), "utf8");
  const fonts = fs.readdirSync(dir).filter((f) => /\.(ttf|otf|woff2?)$/i.test(f));
  assert.ok(fonts.length > 0, "no fonts in tools/fonts");
  for (const f of fonts) {
    const family = f.replace(/-[^-]+\.\w+$/, "").replace(/([a-z])([A-Z])/g, "$1 $2");
    const style = /-([^-]+)\.\w+$/.exec(f)?.[1];
    const row = table.split("\n").find((l) => l.startsWith(`| ${family} (`));
    assert.ok(row, `${f}: no "${family}" row in THIRD_PARTY.md`);
    assert.ok((/^\| [^(]+\(([^)]*)\)/.exec(row)?.[1] ?? "").split(/,\s*/).includes(style), `${f}: the "${family}" row does not list ${style}`);
    assert.match(row, /\| SIL OFL 1\.1 /, `${f}: the row does not give the SIL Open Font License`);
    const licence = path.join(dir, `${f.replace(/-[^-]+\.\w+$/, "")}-OFL.txt`);
    assert.ok(fs.existsSync(licence) && /SIL Open Font License, Version 1\.1/.test(fs.readFileSync(licence, "utf8")), `${f}: no OFL licence text beside it`);
  }
});

test("the fonts in tools/fonts are the files as Google Fonts publishes them, unchanged (SHA256SUMS)", () => {
  // Unchanged is a licence condition for Saira: its reserved font name may not
  // stay on a changed (a subsetted, say) file.
  const dir = path.join(ROOT, "tools", "fonts");
  const sums = new Map(fs.readFileSync(path.join(dir, "SHA256SUMS"), "utf8").trim().split("\n").map((l) => { const [h, f] = l.split(/\s+\*?/); return [f, h]; }));
  const files = fs.readdirSync(dir).filter((f) => f !== "SHA256SUMS");
  assert.deepEqual(files.filter((f) => !sums.has(f)), [], "files in tools/fonts with no checksum");
  assert.deepEqual([...sums.keys()].filter((f) => !files.includes(f)), [], "checksums for files that are not there");
  for (const f of files) assert.equal(crypto.createHash("sha256").update(fs.readFileSync(path.join(dir, f))).digest("hex"), sums.get(f), `${f} has changed`);
});

test("the roadmap takes its fonts only from the repo, and prints fi and fl as letters", () => {
  // A font fetched from the web on one computer and missing on another prints
  // a different roadmap; joined fi and fl glyphs read back from the PDF as
  // other characters, so a search for "file" misses them.
  const html = fs.readFileSync(path.join(ROOT, "tools", "roadmap-page.html"), "utf8");
  assert.deepEqual(html.match(/https?:\/\/[^"')\s]*fonts\.(googleapis|gstatic)\.com[^"')\s]*/g) ?? [], [], "fonts from the web");
  assert.ok(html.includes("/*NO_LIGATURES*/"), "the roadmap's text keeps fi and fl ligatures");
});
