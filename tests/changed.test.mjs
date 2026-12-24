// Which tests a GitHub run needs (tools/changed.mjs, step GP3a): a wrong "documents only" would let code land untested.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { changedFiles, decide, gate, isDocument, mergeRunOf, testFiles } from "../tools/changed.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8").replaceAll("\r\n", "\n");
const pr = (files, draft = false) => decide({ event: "pull_request", draft, files });

test("documents only is docs, draft or not; one other file makes it code", () => {
  const docs = ["PLAN.md", "docs/steps/2.1.md", "docs/roadmap.html", "docs/Ivaldi CAD Roadmap.pdf"];
  assert.equal(pr(docs), "docs");
  assert.equal(pr(docs, true), "docs");
  for (const f of ["packages/core/src/bed.ts", "package.json", ".github/workflows/test.yml", "tools/test.mjs", "tests/fixtures/d2/README.md", "docs/history/ui-options/a.mjs", "docs/phase0/fusion-import.json",
    "docs/roadmap-assets/gerarden-logo.png", ".claude/agents/a.md", "README.md", "THIRD_PARTY.md", "packages/PLAN.md", "docs", "xdocs/a.md", "docs/a.md\n.ts", "new-thing"]) {
    assert.equal(pr([...docs, f]), "all", f);
    assert.equal(decide({ event: "merge_group", draft: true, files: [...docs, f] }), "all", `the queue always runs every test: ${f}`);
    assert.equal(pr([f], true), "quick", f);
  }
});

test("the merge queue, a push, an unknown event, or files that could not be worked out run everything, on a draft too", () => {
  for (const event of ["merge_group", "push", "workflow_dispatch", undefined]) assert.equal(decide({ event, files: ["PLAN.md"] }), "all");
  for (const files of [undefined, []]) for (const draft of [true, false]) assert.equal(pr(files, draft), "all");
});

test("git's list: a rename counts under both names, a deletion counts, and what is not a merge is refused", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-changed-")), up = path.join(dir, "up"), clone = path.join(dir, "clone");
  try {
    const git = (cwd, ...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...a], { cwd, encoding: "utf8", stdio: "pipe" });
    const put = (f, s) => { fs.mkdirSync(path.dirname(path.join(up, f)), { recursive: true }); fs.writeFileSync(path.join(up, f), s); };
    const commit = (m) => { git(up, "add", "-A"); git(up, "commit", "-qm", m); };
    fs.mkdirSync(up);
    git(up, "init", "-qb", "main");
    put("src/a.ts", "one\ntwo\nthree\n"); put("docs/old.md", "old\n"); commit("base");
    git(up, "checkout", "-qb", "change");
    fs.renameSync(path.join(up, "src/a.ts"), path.join(up, "docs/a.md")); fs.rmSync(path.join(up, "docs/old.md")); commit("move code into docs, delete a document");
    git(up, "checkout", "-q", "main"); put("lib/landed.ts", "x\n"); commit("main moves on");
    assert.throws(() => changedFiles("pull_request", up), "one parent: not a pull request's merge");
    git(up, "checkout", "-qb", "merged"); git(up, "merge", "-q", "--no-edit", "change");
    const want = ["docs/a.md", "docs/old.md", "src/a.ts"];
    assert.deepEqual(changedFiles("pull_request", up).sort(), want);
    assert.equal(pr(want), "all", "code renamed to a document is still code");
    // By hand, on a branch behind main: only its own files, and the local history stays whole, main's too.
    git(dir, "clone", "-q", "-b", "change", `file://${up}`, clone);
    const history = git(clone, "rev-list", "--all", "--count");
    git(up, "checkout", "-q", "main"); put("lib/later.ts", "y\n"); commit("main moves on again");
    assert.deepEqual(changedFiles(undefined, clone).sort(), want);
    assert.equal(git(clone, "rev-parse", "--is-shallow-repository").trim(), "false");
    assert.equal(git(clone, "rev-list", "--all", "--count"), history);
    git(clone, "remote", "remove", "origin");
    assert.throws(() => changedFiles(undefined, clone), "no main here");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("a push to main is skipped only when a merge run passed every test on that exact commit", () => {
  const api = (over = {}, job = {}) => (at) => at.startsWith("actions/workflows/test.yml/runs?")
    ? { workflow_runs: [{ id: 7, event: "merge_group", head_sha: "abc", ...over }] }
    : (assert.match(at, /^actions\/runs\/7\/jobs/), { jobs: [{ name: "test (1)", conclusion: "success" }, { name: "every test", conclusion: "success", ...job }] });
  const push = (merged) => decide({ event: "push", files: undefined, merged });
  assert.equal(push(mergeRunOf("abc", api())), "passed");
  for (const conclusion of ["failure", "cancelled", "skipped", "timed_out", null]) assert.equal(push(mergeRunOf("abc", api({}, { conclusion }))), "all", `the merge run: ${conclusion}`);
  assert.equal(push(mergeRunOf("abc", api({}, { name: "light tests of a draft" }))), "all");
  assert.equal(push(mergeRunOf("abc", api({ head_sha: "def" }))), "all", "another commit");
  assert.equal(push(mergeRunOf("abc", api({ event: "pull_request" }))), "all", "not a merge run");
  assert.equal(push(mergeRunOf("abc", () => ({ workflow_runs: [] }))), "all", "a direct push");
  for (const event of ["merge_group", "workflow_dispatch"]) assert.equal(decide({ event, merged: 7 }), "all", event);
});

test("every file in the repo that is not words runs everything", () => {
  const files = execFileSync("git", ["ls-files", "-z"], { cwd: ROOT, encoding: "utf8" }).split("\0").filter(Boolean);
  const skips = files.filter((f) => pr([f]) !== "all");
  assert.ok(skips.includes("PLAN.md") && skips.length < files.length);
  assert.deepEqual(skips.filter((f) => !/^([A-Z]+\.md|docs\/.+\.(md|html|pdf|png|jpg|svg))$/.test(f)), []);
});

test("no heavy test, and no program or tool it uses, reads a document on the safe list; every test that reads one is light", () => {
  const { light, heavy } = testFiles();
  // A path written whole ("docs/x.md", "PLAN.md") or in pieces (path.join(ROOT, "docs", ...)), comments left out.
  const reads = (f) => [...read(f).replace(/^\s*(\/\/|\*).*$/gm, "").matchAll(/(["'`])((?:(?!\1).)+)\1/g)].map((m) => m[2]).filter((s) => s === "docs" || isDocument(s));
  const tools = heavy.flatMap((f) => [...read(f).matchAll(/tools\/[\w-]+\.(?:mjs|ts)/g)].map((m) => m[0])).filter((f) => fs.existsSync(path.join(ROOT, f)));
  const programs = execFileSync("git", ["ls-files", "packages/*.ts", "packages/*.tsx", "packages/*.mjs"], { cwd: ROOT, encoding: "utf8" }).split("\n").filter((f) => f && !/\/test\//.test(f));
  assert.deepEqual([...new Set([...heavy, ...tools, ...programs])].flatMap((f) => reads(f).map((d) => `${f} reads ${d}`)), []);
  // The tests that read documents today, found by reading every test (24 Dec 2026): the detector sees them and they are light.
  for (const f of ["tests/brand-files.test.ts", "tests/preflight.test.mjs", "tests/product-name.test.mjs", "tests/roadmap.test.mjs", "packages/cli/test/phase6.test.ts", "packages/mcp/test/mcp.test.ts"]) {
    assert.ok(light.includes(f), `${f} is light`);
    assert.ok(reads(f).length, `the detector sees ${f}`);
  }
});

const needs = (run, pick, full, quick) => ({ pick: { result: pick, outputs: run ? { run } : {} }, test: { result: full, outputs: {} }, quick: { result: quick, outputs: {} } });

test("the one check is green only when every job that had to run ran and passed", () => {
  assert.equal(gate(needs("all", "success", "success", "skipped")), "");
  assert.equal(gate(needs("docs", "success", "skipped", "success")), "");
  assert.equal(gate(needs("quick", "success", "skipped", "success")), "");
  assert.equal(gate(needs("passed", "success", "skipped", "skipped")), "");
  assert.notEqual(gate(needs("passed", "failure", "skipped", "skipped")), "");
  // GitHub calls a job that ran out of time failure or cancelled; neither passes, nor does a word it may add later.
  for (const bad of ["failure", "cancelled", "skipped", "timed_out", undefined]) {
    assert.match(gate(needs("all", "success", bad, "skipped")), /^test ended in/, `a test job: ${bad}`);
    assert.match(gate(needs("docs", "success", "skipped", bad)), /^quick ended in/, `the light tests: ${bad}`);
    assert.notEqual(gate(needs("all", bad, "success", "skipped")), "", `the job that decides: ${bad}`);
  }
  for (const run of [undefined, "", "none", "toString"]) assert.match(gate(needs(run, "success", "success", "success")), /did not say/, String(run));
  assert.notEqual(gate({}), "");
  // A job added to the needs line and not to the gate: red, however it ended, until somebody says what is expected of it.
  for (const result of ["failure", "success", "skipped"]) assert.match(gate({ ...needs("all", "success", "success", "skipped"), extra: { result, outputs: {} } }), /^extra /, result);
});

test("the check itself ends red, not only the function", () => {
  const run = (n) => spawnSync(process.execPath, ["tools/changed.mjs", "gate"], { cwd: ROOT, env: { ...process.env, NEEDS: n }, encoding: "utf8" }).status;
  assert.equal(run(JSON.stringify(needs("all", "success", "success", "skipped"))), 0);
  assert.equal(run(JSON.stringify(needs("all", "success", "cancelled", "skipped"))), 1);
  assert.notEqual(run(""), 0);
});

test("the workflow: the one check always runs and waits for every test job; the twelve old names follow it", () => {
  const yml = read(".github/workflows/test.yml");
  const job = (name) => yml.split(new RegExp(`^  ${name}:\\n`, "m"))[1].split(/^  [\w-]+:\n/m)[0];
  assert.match(yml, /types: \[opened, synchronize, reopened, ready_for_review\]/);
  // Every test unless told docs or quick, so an empty answer runs everything.
  assert.ok(job("test").includes("if: ${{ !cancelled() && needs.pick.outputs.run != 'docs' && needs.pick.outputs.run != 'quick' && needs.pick.outputs.run != 'passed' }}"));
  const every = job("every");
  assert.ok(every.includes("name: ${{ needs.pick.outputs.run == 'quick' && 'light tests of a draft' || 'every test' }}"), "a draft never reports the name main requires");
  assert.ok(every.includes("if: ${{ always() }}"), "a skipped check would count as passed");
  // A job nobody waits for could fail unseen, so the check needs every other job in the file.
  const jobs = [...yml.split(/^jobs:\n/m)[1].matchAll(/^  ([\w-]+):/gm)].map((m) => m[1]);
  assert.deepEqual(every.match(/needs: \[(.*)\]/)[1].split(", ").sort(), jobs.filter((j) => j !== "every" && j !== "old-names").sort());
  assert.match(every, /NEEDS: \$\{\{ toJSON\(needs\) \}\}\n\s+run: node tools\/changed\.mjs gate\n/);
  assert.doesNotMatch(yml, /continue-on-error/, "it would turn a failed job green");
  assert.match(job("quick"), /run: \|\n\s+set -o pipefail\n/, "a failed light test is not lost behind tee");
  assert.ok(job("quick").includes("if grep -E '^﹣' run.log | grep -v 'design agent folder'; then echo \"A skip that is not the design agent folder\"; exit 1; fi\n"), "any other skip is red");
  assert.match(yml.split(/^jobs:/m)[0], /permissions:\n  contents: read\nconcurrency/, "only the pick job may read other runs");
  assert.match(job("pick"), /permissions:\n      contents: read\n      actions: read\n/);
  const shards = JSON.parse(job("test").match(/shard: (\[.*\])/)[1]);
  assert.ok(job("test").includes(`IVALDI_SHARD: \${{ matrix.shard }}/${shards.length}\n`), "the jobs and the number they divide by agree");
  const old = job("old-names"), [docs, rest] = [...old.matchAll(/'(\[[\d,]+\])'/g)].map((m) => JSON.parse(m[1]));
  const twelve = Array.from({ length: 12 }, (_, i) => i + 1);
  assert.deepEqual(docs, twelve);
  assert.deepEqual([...shards, ...rest], twelve);
  assert.ok(old.includes("if: ${{ !cancelled() && needs.pick.outputs.run != 'quick' && needs.pick.outputs.run != 'passed' }}"));
  assert.match(old, /EVERY: \$\{\{ needs\.every\.result \}\}\n\s+run: .*\[ "\$EVERY" = success \]/);
});

test("a test job is green only when its run ended well and at least one test passed", () => {
  const step = read(".github/workflows/test.yml").split("- name: Test suite\n")[1].split(/^  quick:/m)[0], script = step.split("run: |\n")[1].replace(/^ {10}/gm, "");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-step-"));
  try {
    /** The workflow's own script, as GitHub runs it, with an npm that says this and ends so. */
    const ends = (said, code) => {
      fs.writeFileSync(path.join(dir, "npm"), `#!/bin/bash\ncat <<'END'\n${said}\nEND\nexit ${code}\n`, { mode: 0o755 });
      return spawnSync("bash", ["-e", "-c", script], { cwd: dir, env: { ...process.env, PATH: `${dir}:${process.env.PATH}` }, encoding: "utf8" }).status;
    };
    const skip = "﹣ precedents (0.4ms) # The design agent folder is not at /x";
    assert.equal(ends("RESULT passed 12, failed 0, skipped 0", 0), 0);
    assert.equal(ends(`${skip}\nRESULT passed 12, failed 0, skipped 1`, 2), 0, "the one skip a runner may have");
    assert.equal(ends("﹣ other (0.4ms) # no reason\nRESULT passed 12, failed 0, skipped 1", 2), 1, "any other skip");
    assert.equal(ends("RESULT passed 0, failed 0, skipped 0", 1), 1, "no test ran");
    assert.equal(ends("RESULT passed 0, failed 0, skipped 0", 0), 1, "no test ran, whatever the run said");
    assert.equal(ends("RESULT passed 12, failed 1, skipped 0", 1), 1);
    assert.equal(ends("RESULT passed 12, failed 0, skipped 0", 1), 1, "a run that ended badly with nothing counted");
    assert.equal(ends("cut off", 0), 1);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("Windows: every job on a Windows machine is skipped for documents and drafts only", () => {
  const yml = read(".github/workflows/windows-desktop.yml");
  assert.match(yml, /types: \[opened, synchronize, reopened, ready_for_review\]/, "marking a draft ready starts it");
  assert.match(yml, /DRAFT: \$\{\{ github\.event\.pull_request\.draft \}\}\n\s+run: node tools\/changed\.mjs\n/);
  const jobs = yml.split(/^jobs:\n/m)[1].split(/^(?=  [\w-]+:\n)/m).filter((j) => j.includes("runs-on: windows"));
  assert.ok(jobs.length >= 3);
  // It tests what this very run built: by name, with no other run named.
  const update = jobs.find((j) => j.startsWith("  update:")), taken = update.match(/uses: actions\/download-artifact@\S+.*\n        with:\n((?: {10}.*\n)+)/)[1];
  assert.equal(taken, "          name: update-test-installers\n          path: out\n");
  assert.match(jobs.find((j) => j.startsWith("  update-build:")), /upload-artifact@.*\n        with:\n          name: update-test-installers\n/);
  // The update test needs its build, so it is skipped with it.
  assert.match(jobs.find((j) => j.startsWith("  update:")), /^  update:\n    needs: update-build\n    runs-on/);
  for (const j of jobs.filter((j) => !j.startsWith("  update:"))) assert.ok(j.includes("needs: pick\n    if: ${{ !cancelled() && needs.pick.outputs.run != 'docs' && needs.pick.outputs.run != 'quick' }}\n"), j.split("\n")[0]);
});

for (const [file, name] of [["test.yml", "tests"], ["windows-desktop.yml", "windows-desktop"]]) test(`${file}: a newer push cancels an older run of the same kind only: never a draft run a ready one or the other way round, and nothing on main or in the queue`, () => {
  const yml = read(`.github/workflows/${file}`);
  // The workflow's own expressions: ==, && and || mean the same in JavaScript for these values.
  const [group, cancel] = [`group: ${name}-`, "cancel-in-progress: "].map((k) => new Function("github", "format", `return ${yml.split(`  ${k}\${{ `)[1].split(" }}\n")[0]}`));
  const format = (s, ...a) => s.replace(/\{(\d)\}/g, (_, i) => String(a[i]));
  let id = 0;
  const run = (event_name, ref, draft) => ({ event_name, ref, run_id: ++id, event: draft === undefined ? {} : { pull_request: { draft } } });
  /** Whether the second run stops the first, running or waiting. */
  const stops = (first, second) => group(first, format) === group(second, format);
  const pull = (draft, n = 1) => run("pull_request", `refs/pull/${n}/merge`, draft);
  assert.equal(stops(pull(false), pull(true)), false, "a late draft run leaves the full run alone");
  assert.equal(stops(pull(true), pull(false)), false, "a ready run leaves the draft run alone");
  for (const draft of [true, false]) {
    assert.equal(stops(pull(draft), pull(draft)) && cancel(pull(draft), format), true, "a newer push, same kind");
    assert.equal(stops(pull(draft, 1), pull(draft, 2)), false, "another pull request");
  }
  for (const [event, ref] of [["push", "refs/heads/main"], ["merge_group", "refs/heads/gh-readonly-queue/main/pr-1-a"], ["workflow_dispatch", "refs/heads/a"]]) {
    assert.equal(stops(run(event, ref), run(event, ref)) || cancel(run(event, ref), format), false, event);
  }
});
