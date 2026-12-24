// The roadmap page is made from PLAN.md, and the tree in PLAN.md holds together (Dave, 24 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { now, pageOf, problems, readPlan, stepsOf } from "../tools/roadmap.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const text = fs.readFileSync(path.join(ROOT, "PLAN.md"), "utf8");
const change = (from, to) => { assert.ok(text.includes(from), from); return problems(readPlan(text.replace(from, to))); };

test("docs/roadmap.html is what PLAN.md makes", () => {
  assert.ok(fs.readFileSync(path.join(ROOT, "docs", "roadmap.html"), "utf8") === pageOf(readPlan(text)), "run: node tools/roadmap.mjs");
});

test("the tree has no step that waits for nothing real, sits in two places or shares a live file", () => {
  assert.deepEqual(problems(readPlan(text)), []);
});

test("a broken tree is named", () => {
  assert.match(change("- **Waits for:** 2.8b\n", "- **Waits for:** 2.8zz\n").join(), /2\.8zz, which is not a step/);
  assert.match(change("- **Waits for:** 2.8b\n", "- **Waits for:** 2.8d\n").join(), /wait for each other/);
  assert.match(change("- **State:** to do", "- **State:** nearly").join(), /"nearly" is not a state/);
  assert.throws(() => readPlan(text.replace("- **Size:** small", "- Size small")), /PLAN\.md line \d+/);
});

test("a step to do is ready, waiting, or needs Dave", () => {
  const by = { a: { state: "done" }, b: { state: "to do" } };
  const is = (...waits) => now({ state: "to do", waits }, by);
  assert.deepEqual([is(), is("a"), is("b"), is("a", "Dave: pick one"), is("b", "Dave: pick one"), is("a", "PC: Fusion")], ["ready", "ready", "waiting", "needs Dave", "waiting", "waiting"]);
  assert.ok(stepsOf(readPlan(text)).length > 100);
});
