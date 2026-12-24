// The tree in PLAN.md and docs/steps/ holds together, and the page is made from it (Dave, 24 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { NO_LIGATURES } from "../tools/fonts.mjs";
import { countJobs, markOpen, now, pageOf, problems, progress, readFiles, readPlan, readStep, stepsOf } from "../tools/roadmap.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const text = fs.readFileSync(path.join(ROOT, "PLAN.md"), "utf8");
const files = readFiles(path.join(ROOT, "docs", "steps"));
const parity = fs.readFileSync(path.join(ROOT, "docs", "fusion-parity.md"), "utf8");

const step = (n, over = {}) => `# ${n} A step\n\n` + Object.entries({
  State: "to do", Parent: "1", Added: "2026-12-24", "When done": "It works.", Proof: "A test.", Size: "small", "Waits for": "nothing",
  Lane: "Solids", Files: "`a.ts`", Builds: "Worker", Checks: "Tester", From: "Dave", ...over,
}).filter(([, v]) => v).map(([k, v]) => `- **${k}:** ${v}\n`).join("");
const small = `# Plan\n\n## Lanes\n\n| Lane | Order | Who |\n| --- | --- | --- |\n| Solids | 1.1, 1.2 | a builder |\n\n` +
  ["Alpha", "Beta"].map((s, i) => `## Stage: ${s}\n\n**Goal:** g\n\n**Exit gate:**\n\n- [ ] yes\n\n### Milestone ${i + 1}: m\n\n${i ? "" : "**Steps:** 1.1, 1.2\n\n"}**Goal:** g\n\n**Exit gate:**\n\n- [ ] yes\n\n`).join("");
const good = { 1.1: step("1.1"), 1.2: step("1.2", { "Waits for": "1.1" }) };
const wrong = (more) => problems(readPlan(small, { ...good, ...more })).join("\n");

test("the real tree holds together", () => {
  assert.deepEqual(problems(readPlan(text, files)), []);
  assert.ok(stepsOf(readPlan(text, files)).length > 150);
});

test("a broken step is named: a missing field, an unknown parent, an unknown waits-for, a loop", () => {
  assert.equal(wrong({}), "");
  for (const f of ["State", "Parent", "Added", "When done", "Proof", "Size", "Waits for", "Lane", "Files", "Builds", "Checks", "From"]) assert.match(wrong({ 1.2: step("1.2", { [f]: "" }) }), new RegExp(`1\\.2: no ${f}`));
  assert.match(wrong({ 1.2: step("1.2", { Parent: "9.9" }) }), /its parent 9\.9 is not a step or a milestone/);
  assert.match(wrong({ 1.2: step("1.2", { "Waits for": "1.1, 9.9" }) }), /1\.2 waits for 9\.9, which is not a step/);
  assert.match(wrong({ 1.1: step("1.1", { "Waits for": "1.2" }) }), /wait for each other: 1\.1, 1\.2, 1\.1/);
  assert.match(wrong({ 1.3: step("1.3", { Parent: "1.4" }), 1.4: step("1.4", { Parent: "1.3" }) }), /leads to no milestone/);
  assert.match(wrong({ 1.2: step("1.2", { State: "nearly" }) }), /"nearly" is not a state/);
  assert.match(wrong({ 1.2: step("1.2", { State: "done" }) }), /Finished is a day when it is done/);
  assert.match(wrong({ 1.2: step("1.2", { Added: "yesterday" }) }), /Added is not a day/);
  assert.match(problems(readPlan(small, { 1.1: good[1.1] })).join(), /lists 1\.2, which has no file/);
  assert.throws(() => readStep("1.2", step("1.1")), /the title says 1\.1, the file says 1\.2/);
  assert.throws(() => readStep("1.1", step("1.1") + "- Size small\n"), /docs\/steps\/1\.1\.md line \d+: cannot read/);
});

test("a step a builder adds needs no change to PLAN.md: it shows under the step it came from, not placed yet", () => {
  const plan = readPlan(small, { ...good, "1.1a": step("1.1a", { Parent: "1.1", From: "found while building 1.1: it leaks" }) });
  assert.deepEqual(problems(plan), []);
  assert.deepEqual(stepsOf(plan).map((s) => [s.n, s.placed]), [["1.1", true], ["1.2", true], ["1.1a", false]]);
});

test("a step to do is in progress, ready, waiting, or needs Dave", () => {
  const by = { a: { state: "done" }, b: { state: "to do" } };
  const is = (...waits) => now({ state: "to do", waits }, by);
  assert.deepEqual([is(), is("a"), is("b"), is("a", "Dave: pick one"), is("b", "Dave: pick one"), is("a", "PC: Fusion")], ["ready", "ready", "waiting", "needs Dave", "waiting", "waiting"]);
  const plan = readPlan(small, good);
  assert.deepEqual(markOpen(plan, [{ title: "Two (steps 1.1, 1.2)", number: 7, url: "u" }, { title: "Other", number: 8 }, { title: "Bad (step 9.9)", number: 9 }]), ["8 Other", "9 Bad (step 9.9)"]);
  assert.deepEqual(stepsOf(plan).map((s) => now(s, {})), ["in progress", "in progress"]);
});

test("progress is done of total, without cut steps, and what was added and finished in the last seven days", () => {
  const s = [{ state: "done", added: "2026-12-01", finished: "2026-12-18" }, { state: "done", added: "2026-12-01", finished: "2026-12-17" }, { state: "to do", added: "2026-12-24" }, { state: "cut", added: "2026-12-01" }];
  assert.deepEqual(progress(s, "2026-12-24"), { done: 2, total: 3, added: 1, finished: 1 });
});

test("the page is made from the tree, its script reads, and it says when GitHub could not be read", () => {
  const plan = readPlan(text, files), html = pageOf(plan, countJobs(parity, plan), { at: "2026-12-24T12:00:00Z", prs: false });
  assert.ok(html.includes(NO_LIGATURES) && !/\/\*[A-Z_]+\*\//.test(html), "a part of the page was not filled in");
  new vm.Script(html.match(/<script>([\s\S]+)<\/script>/)[1]);
  assert.match(html, /"prs":false/);
});

test("every Fusion job lands on a real step, or says why it is not needed", () => {
  const plan = readPlan(text, files), rows = (tail) => `| Job | Tools | Where |\n| --- | --- | --- |\n| Drill | Hole | ${tail} |\n`;
  assert.equal(Object.values(countJobs(parity, plan)).reduce((a, b) => a + b, 0), parity.split("\n").filter((l) => /^\| (?!Job |---)/.test(l)).length);
  assert.equal(countJobs(rows("today"), plan).today, 1);
  assert.equal(countJobs(rows("9.9"), plan).Final, 1);
  for (const bad of ["99.9", "5.5", "not needed", "soon"]) assert.throws(() => countJobs(rows(bad), plan), /which is not a step/);
});
