// The roadmap page is made from PLAN.md, and the tree in PLAN.md holds together (Dave, 24 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { countJobs, now, pageOf, problems, readPlan, stepsOf } from "../tools/roadmap.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const text = fs.readFileSync(path.join(ROOT, "PLAN.md"), "utf8");
const parity = fs.readFileSync(path.join(ROOT, "docs", "fusion-parity.md"), "utf8");
const change = (from, to) => { assert.ok(text.includes(from), from); return problems(readPlan(text.replace(from, to))); };

test("docs/roadmap.html is what PLAN.md makes", () => {
  assert.ok(fs.readFileSync(path.join(ROOT, "docs", "roadmap.html"), "utf8") === pageOf(readPlan(text), countJobs(parity, readPlan(text))), "run: node tools/roadmap.mjs");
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

test("every Fusion job lands on a real step, or says why it is not needed", () => {
  const plan = readPlan(text), rows = (tail) => `| Job | Tools | Where |\n| --- | --- | --- |\n| Drill | Hole | ${tail} |\n`;
  assert.equal(Object.values(countJobs(parity, plan)).reduce((a, b) => a + b, 0), parity.split("\n").filter((l) => /^\| (?!Job |---)/.test(l)).length);
  assert.equal(countJobs(rows("today"), plan).today, 1);
  assert.equal(countJobs(rows("9.9"), plan).Final, 1);
  for (const bad of ["99.9", "5.5", "not needed", "soon"]) assert.throws(() => countJobs(rows(bad), plan), /which is not a step/);
});
