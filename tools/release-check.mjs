// The release gate (HANDOFF D4 and 8.2; QA 2026-12-09, H7): nothing deploys
// until every golden passes and Dave signs off. This refuses unless the tree
// is committed, every golden file is as the manifest pins it, every golden is
// rebuilt from a template, and npm test ends with failed 0 and skipped 0. It
// deploys nothing itself; Dave's sign-off is still his to give.
// Usage: node tools/release-check.mjs
import { spawnSync } from "node:child_process";
import { differences, pendingGoldens, ROOT } from "./goldens-manifest.mjs";

const no = [];
const dirty = spawnSync("git", ["status", "--porcelain"], { cwd: ROOT, encoding: "utf8" }).stdout.trim();
if (dirty) no.push("the tree has changes that are not committed");
const d = differences();
if (d.changed.length + d.missing.length + d.added.length) no.push(`golden files differ from the manifest (${[...d.changed, ...d.missing, ...d.added].join(", ")})`);
const pending = pendingGoldens();
if (pending.length) no.push(`${pending.length} goldens are not rebuilt from a template yet: ${pending.map((g) => `${g.name} (${g.state})`).join("; ")}`);
if (!no.length) {
  const t = spawnSync("npm", ["test"], { cwd: ROOT, encoding: "utf8", shell: process.platform === "win32", maxBuffer: 2 ** 27 });
  const m = (t.stdout ?? "").match(/RESULT passed (\d+), failed (\d+), skipped (\d+)/);
  if (!m) no.push("npm test gave no RESULT line");
  else if (m[2] !== "0" || m[3] !== "0") no.push(`npm test: ${m[0]}`);
}
if (no.length) {
  console.log(`NOT READY TO RELEASE:\n${no.map((x) => `  - ${x}`).join("\n")}`);
  process.exit(1);
}
console.log("Every golden passes and every test is green. Ready for Dave's sign-off (HANDOFF D4); nothing has been deployed.");
