// The job journal stays on this computer and out of the browser (Dave
// 2026-12-08, "capture data now"): customer designs are never committed, and
// the app never imports the journal (it is Node-only file storage).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = path.resolve(import.meta.dirname, "..");

test("the app package never imports the journal", () => {
  const hits = [];
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
    const f = path.join(d, e.name);
    if (e.isDirectory()) { if (e.name !== "node_modules" && e.name !== "dist") walk(f); return; }
    if (/\.(ts|tsx|mjs|js)$/.test(e.name) && /journal(\.ts)?["']|@gerarden-cad\/server/.test(fs.readFileSync(f, "utf8"))) hits.push(path.relative(ROOT, f));
  });
  for (const pkg of ["app", "core", "geom"]) walk(path.join(ROOT, "packages", pkg));
  assert.deepEqual(hits, []);
});

test(".gitignore keeps the data folder (customer designs and the journal) out of the repo", () => {
  const lines = fs.readFileSync(path.join(ROOT, ".gitignore"), "utf8").split(/\r?\n/).map((l) => l.trim());
  assert.ok(lines.includes("data/") || lines.includes("/data/"), "data/ is in .gitignore");
  const ignored = (p) => { try { execFileSync("git", ["-C", ROOT, "check-ignore", "-q", p]); return true; } catch { return false; } };
  assert.ok(ignored("data/journal/Some job.jsonl"), "git ignores a journal file");
  const tracked = execFileSync("git", ["-C", ROOT, "ls-files", "data"], { encoding: "utf8" }).trim();
  assert.equal(tracked, "", "nothing under data/ is committed");
});
