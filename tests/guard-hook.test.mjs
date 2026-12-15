// The guard hook (.claude/hooks/guard.mjs) refuses --no-verify, force push and golden edits; it lets normal work through.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { refuseCommand, refusePath } from "../.claude/hooks/guard.mjs";

test("refuses --no-verify, commit -n and force push, allows the rest", () => {
  for (const c of ["git commit --no-verify -m x", "git push --no-verify", "git commit -n -m x", "git push --force origin main", "git push -f", "git push origin +main", "git -C /r commit -n -m x", "git commit -nm x", "git -C /r push --force origin main", "git push -fu origin main", "printf x > goldens/bed.json", "sed -i s/a/b/ goldens/a.json", "cp /tmp/x goldens/a.json"]) assert.ok(refuseCommand(c), c);
  for (const c of ["git commit -m 'fix no-verify docs'", "git push --force-with-lease origin claude/x", "git push -u origin claude/x", "git status", "npm test", "git commit -m x && git push", "git commit -m \"document --no-verify usage\"", "cat goldens/bed.json", "echo x > goldens/KNOWN-DIFFERENCES.md"]) assert.equal(refuseCommand(c), null, c);
});

test("refuses edits to golden files except KNOWN-DIFFERENCES.md", () => {
  assert.ok(refusePath("/repo/goldens/bed.json"));
  assert.ok(refusePath("goldens\\bed.json"));
  assert.equal(refusePath("/repo/goldens/KNOWN-DIFFERENCES.md"), null);
  assert.equal(refusePath("/repo/packages/core/src/a.ts"), null);
});

test("as a hook: exit 2 and a reason on stderr for a blocked call, exit 0 for a fine one", () => {
  const hook = path.resolve(import.meta.dirname, "../.claude/hooks/guard.mjs");
  const run = (mode, tool_input) => spawnSync(process.execPath, [hook, mode], { input: JSON.stringify({ tool_input }), encoding: "utf8" });
  const bad = run("bash", { command: "git push --force" });
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /force push/);
  assert.equal(run("bash", { command: "git push" }).status, 0);
  assert.equal(run("edit", { file_path: "goldens/x.json" }).status, 2);
});
