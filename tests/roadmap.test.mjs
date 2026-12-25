// The tree in PLAN.md and docs/steps/ holds together, and the page is made from it (Dave, 24 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { NO_LIGATURES } from "../tools/fonts.mjs";
import { countJobs, mainResults, markOpen, now, pageOf, problems, progress, readErrors, readFiles, readPlan, readResults, readStep, stateOf, stepsOf, untested } from "../tools/roadmap.mjs";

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

test("a checkout with Windows line endings reads the same", () => {
  const crlf = (s) => s.replaceAll("\n", "\r\n");
  const plan = readPlan(small, good), jobs = "| Job | How | Step |\n| --- | --- | --- |\n| Cut | saw | 1.1 |\n| Weld | torch | today |\n";
  assert.deepEqual(readPlan(crlf(small), Object.fromEntries(Object.entries(good).map(([n, t]) => [n, crlf(t)]))), plan);
  assert.deepEqual(readErrors({ E01: crlf(kind("E01")) }, plan), readErrors({ E01: kind("E01") }, plan));
  assert.deepEqual(countJobs(crlf(jobs), plan), countJobs(jobs, plan));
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

test("progress is done of total, without cut or aspirational steps, and what was added and finished in the last seven days", () => {
  const s = [{ state: "done", added: "2026-12-01", finished: "2026-12-18" }, { state: "done", added: "2026-12-01", finished: "2026-12-17" }, { state: "to do", added: "2026-12-24" }, { state: "cut", added: "2026-12-01" }, { state: "aspirational", added: "2026-12-24" }];
  assert.deepEqual(progress(s, "2026-12-24"), { done: 2, total: 3, added: 1, finished: 1 });
});

test("the page is made from the tree, its script reads, and it says when GitHub could not be read", () => {
  const plan = readPlan(text, files), html = pageOf(plan, countJobs(parity, plan), { at: "2026-12-24T12:00:00Z", prs: false }, [{ ...readErrors({ E01: kind("E01", { Tools: "all" }) }, plan)[0], now: "no test yet" }]);
  assert.ok(html.includes(NO_LIGATURES) && !/\/\*[A-Z_]+\*\//.test(html), "a part of the page was not filled in");
  new vm.Script(html.match(/<script>([\s\S]+)<\/script>/)[1]);
  assert.match(html, /"prs":false/);
  assert.match(html, /"now":"no test yet"/);
});

test("no step of the Final or For sale can start before the full beta is done", () => {
  const plan = readPlan(text, files), by = Object.fromEntries(stepsOf(plan).map((s) => [s.n, s]));
  const held = (n) => n === "6.6" || by[n]?.waits.some((w) => by[w] && held(w));
  const after = plan.stages.slice(2);
  assert.deepEqual(after.map((s) => s.name), ["Final", "For sale"]);
  assert.deepEqual(after.flatMap((s) => s.milestones).flatMap((m) => m.steps).filter((s) => !["done", "cut", "parked", "aspirational"].includes(s.state) && !held(s.n)).map((s) => s.n), []);
});

test("nothing that is only for selling starts before the yes or no test", () => {
  const plan = readPlan(text, files), by = Object.fromEntries(stepsOf(plan).map((s) => [s.n, s]));
  const held = (n) => n === "21.1" || by[n]?.waits.some((w) => by[w] && held(w));
  assert.deepEqual(plan.stages.at(-1).milestones.flatMap((m) => m.steps).filter((s) => !held(s.n)).map((s) => s.n), []);
});

const kind = (n, over = {}) => `# ${n} It breaks\n\n` + Object.entries({ Weight: "1", Seen: "2 fixes", Links: "https://a.example", Tools: "1.1", Test: "Do it.", From: "release notes", ...over }).filter(([, v]) => v).map(([k, v]) => `- **${k}:** ${v}\n`).join("");

test("a kind of error is read from its file, and one with a gap, a typed state or an unknown tool is refused", () => {
  const plan = readPlan(small, good), read = (over, n = "E01") => readErrors({ [n]: kind("E01", over) }, plan);
  assert.equal(read({ Tools: "today, 1.2" })[0].tools.length, 2);
  assert.throws(() => read({ Test: "" }), /E01\.md: no Test/);
  assert.throws(() => read({ State: "pass" }), /cannot read "- \*\*State:\*\* pass"/);
  assert.throws(() => read({ Tools: "9.9" }), /9\.9 is not a step/);
  assert.throws(() => read({ Accepted: "fine by me" }), /Accepted says Dave/);
  assert.throws(() => read({}, "E02"), /the first line is # E02/);
  assert.deepEqual(readErrors({ E01: kind("E01", { Weight: "3" }), E02: kind("E02") }, plan).map((e) => e.n), ["E02", "E01"], "worst first");
  readErrors(readFiles(path.join(ROOT, "docs", "errors")), readPlan(text, files));
});

test("pass and fail come from a run's log, and no test yet never reads as a pass", () => {
  const log = "test (5)\tTest suite\t2026-12-24T06:37:33.6Z ✔ E01: a join keeps both (6.1ms)\ntest (5)\tTest suite\t2026-12-24T06:37:33.6Z   ✖ E02, E03: undo (1ms)\nx ✔ E02: undo again (1ms)\nx ﹣ E04: skipped (0ms)\nx ✔ about E05: not first (1ms)";
  const main = readResults(log), steps = { 1.1: { state: "done" }, 1.2: { state: "to do" } }, is = (n, over = {}, m = main, pulls) => stateOf({ n, tools: ["1.1"], ...over }, steps, m, pulls);
  assert.deepEqual(main, { E01: "pass", E02: "fail", E03: "fail", E04: "fail" });
  assert.deepEqual([is("E01"), is("E02"), is("E05"), is("E05", { tools: ["1.2"] }), is("E05", { tools: ["today", "1.2"] }), is("E05", { accepted: "Dave" })], ["pass", "fail", "no test yet", "tool not built yet", "no test yet", "gap Dave accepted"]);
  assert.equal(is("E05", {}, main, { E05: "pass" }), "no test yet", "a pass only a pull request has is not a pass");
  assert.equal(is("E01", {}, main, { E01: "fail" }), "fail");
  assert.equal(is("E01", {}, null), "not known");
});

test("the error list reads the run that tested main's commit: the merge run, else the run on main, else not known", () => {
  const tests = (mark) => `test (1)\tTest suite\tZ ${mark} E01: a join (6.1ms)\ntest (1)\tTest suite\tZ RESULT passed 1, failed 0, skipped 0`;
  const left = "pick\tZ every test passed on this commit in merge run 7\npick\tZ push: run passed", logs = (all) => (id) => all[id] ?? "";
  const says = (id, all) => stateOf({ n: "E01", tools: ["today"] }, {}, mainResults(id, logs(all)));
  assert.equal(says(8, { 8: left, 7: tests("✔") }), "pass", "the merge run");
  assert.equal(says(8, { 8: left, 7: tests("✖") }), "fail", "the merge run");
  assert.equal(says(8, { 8: `no merge run passed this commit\n${tests("✔")}` }), "pass", "a direct push: the run on main");
  assert.equal(says(8, { 8: left }), "not known", "the merge run's log is gone");
  assert.equal(says(8, { 8: "pick\tZ push: run all" }), "not known", "no tests in it");
  assert.equal(says(undefined, {}), "not known", "no run at all");
});

test("a tool finished from now on has a test for each kind of error it could have, or Dave accepted the gap", () => {
  const plan = readPlan(small, { ...good, 1.1: step("1.1", { State: "done", Finished: "2026-12-25" }) }), errors = readErrors({ E01: kind("E01"), E02: kind("E02", { Accepted: "Dave, 2026-12-25: rare" }) }, plan);
  assert.match(untested(plan, errors, "").join(), /1\.1 is done, but no test proves it is free of E01/);
  assert.deepEqual(untested(plan, errors, 'test("E09, E01: a join", () => {})'), []);
  const real = readPlan(text, files), titles = fs.globSync(["packages/*/test/**/*.test.ts", "tests/*.test.{mjs,ts}"], { cwd: ROOT }).filter((f) => !f.endsWith("roadmap.test.mjs")).map((f) => fs.readFileSync(path.join(ROOT, f), "utf8")).join("\n");
  assert.deepEqual(untested(real, readErrors(readFiles(path.join(ROOT, "docs", "errors")), real), titles), []);
});

test("every Fusion job lands on a real step, or says why it is not needed", () => {
  const plan = readPlan(text, files), rows = (tail) => `| Job | Tools | Where |\n| --- | --- | --- |\n| Drill | Hole | ${tail} |\n`;
  assert.equal(Object.values(countJobs(parity, plan)).reduce((a, b) => a + b, 0), parity.split("\n").filter((l) => /^\| (?!Job |---)/.test(l)).length);
  assert.equal(countJobs(rows("today"), plan).today, 1);
  assert.equal(countJobs(rows("9.9"), plan).Final, 1);
  for (const bad of ["99.9", "5.5", "not needed", "soon"]) assert.throws(() => countJobs(rows(bad), plan), /which is not a step/);
});
