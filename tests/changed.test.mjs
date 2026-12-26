// Which tests a GitHub run needs (tools/changed.mjs, step GP3a): a wrong "documents only" would let code land untested.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { READERS, WINDOWS_JOBS, changedFiles, decide, gate as gateOf, importsOf, isDocument, isFeltOnWindows, isHeavy, lightParts, lostJobs, meaning, mergeRunOf, needsWindows, repoName, testFiles, touched } from "../tools/changed.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8").replaceAll("\r\n", "\n");
const pr = (files, draft = false) => decide({ event: "pull_request", draft, files });

test("documents only is docs, draft or not; one other file makes it code", () => {
  const docs = ["PLAN.md", "docs/steps/2.1.md", "docs/roadmap.html", "docs/Ivaldi CAD Roadmap.pdf"];
  assert.equal(pr(docs), "docs");
  assert.equal(pr(docs, true), "docs");
  for (const f of ["packages/core/src/bed.ts", "tests/roadmap.test.mjs", "tools/roadmap.mjs", "tools/test-weights.json", "packages/app/src/next/next.css", "packages/app/src/style.css", "tsconfig.json", "tsconfig.app.json"]) {
    assert.equal(pr([...docs, f]), "part", f);
    assert.equal(pr([f], true), "quick", f);
  }
  // What runs the tests, and what no import tells about.
  for (const f of ["package.json", "package-lock.json", ".github/workflows/windows-desktop.yml", "tools/test-run.mjs", "tools/changed.mjs", "tools/finished.mjs", "tools/preflight.mjs", "tools/ts-cache.mjs", "tools/goldens-manifest.mjs", "packages/app/build.mjs", "tools/setup-cloud.sh", "packages/desktop/a.css", "packages/app/a.css", "packages/app/src/a.css.map", "packages/app/tsconfig.json", "xtsconfig.json", "fixtures/beds/king.design.json", "packages/core/src/a.ts\n.md", ".github/workflows/test.yml", "tools/test.mjs", "tests/fixtures/d2/README.md", "docs/history/ui-options/a.mjs", "docs/phase0/fusion-import.json",
    "docs/roadmap-assets/gerarden-logo.png", ".claude/agents/a.md", "README.md", "THIRD_PARTY.md", "packages/PLAN.md", "docs", "xdocs/a.md", "docs/a.md\n.ts", "new-thing"]) {
    assert.equal(pr([...docs, f]), "all", f);
    assert.equal(pr([...docs, "packages/core/src/bed.ts", f]), "all", f);
    assert.equal(pr([f], true), "quick", f);
  }
});

test("a line run is always the whole suite, whatever the files, a draft or a label; so is a pull request with the label full", () => {
  const every = execFileSync("git", ["ls-files", "-z"], { cwd: ROOT, encoding: "utf8" }).split("\0").filter(Boolean);
  for (const files of [...every.map((f) => [f]), every, ["PLAN.md"], [], undefined]) for (const draft of [true, false]) {
    for (const full of [true, false]) assert.equal(decide({ event: "merge_group", draft, full, files, merged: 7 }), "all", String(files));
    assert.equal(decide({ event: "pull_request", draft, full: true, files }), "all", String(files));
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
  // The check of a ready pull request has the same name and is green after a part of the suite: it never stands for a line run.
  assert.equal(push(mergeRunOf("abc", api({ event: "pull_request" }))), "all", "not a merge run");
  assert.equal(push(mergeRunOf("abc", () => ({ workflow_runs: [] }))), "all", "a direct push");
  for (const event of ["merge_group", "workflow_dispatch"]) assert.equal(decide({ event, merged: 7 }), "all", event);
});

test("of two merge runs on one commit the newest decides, and one still going leaves nothing out", () => {
  // Each run: how its job ended (null: still going, undefined: not there yet), and the run's own state. GitHub's order is not relied on.
  const id = (...runs) => { const list = runs.map(([conclusion, status = "completed"], i) => ({ id: i + 1, event: "merge_group", head_sha: "abc", status, run_started_at: `2026-12-25T2${i}:00:00Z`, conclusion }));
    return [list, [...list].reverse()].map((workflow_runs) => mergeRunOf("abc", (at) => at.includes("/runs?") ? { workflow_runs } : { jobs: [list[Number(at.match(/runs\/(\d+)/)[1]) - 1].conclusion].filter((c) => c !== undefined).map((c) => ({ name: "every test", conclusion: c })) })); };
  assert.deepEqual(id(["success"], ["failure"]), [undefined, undefined], "passed, then failed");
  assert.deepEqual(id(["failure"], ["success"]), [2, 2], "failed, then passed");
  assert.deepEqual(id(["success"], ["cancelled"]), [undefined, undefined]);
  for (const going of [[null, "in_progress"], [undefined, "queued"]]) {
    assert.deepEqual(id(["success"], going), [undefined, undefined], "the newer one is going");
    assert.deepEqual(id(going, ["success"]), [undefined, undefined], "the older one is going");
  }
  // GitHub lands a commit when the check is green, about a second before it calls the run itself finished.
  assert.deepEqual(id(["success", "in_progress"]), [1, 1], "its jobs have all ended");
});

test("every file in the repo that is not words, code with imports, a style sheet of the app or a type settings file runs everything", () => {
  const files = execFileSync("git", ["ls-files", "-z"], { cwd: ROOT, encoding: "utf8" }).split("\0").filter(Boolean);
  const parts = files.filter((f) => pr([f]) === "part"), skips = files.filter((f) => pr([f]) === "docs");
  assert.deepEqual(files.filter((f) => !parts.includes(f) && !skips.includes(f) && pr([f]) !== "all"), []);
  assert.deepEqual(parts.filter((f) => !/\.(ts|tsx|mjs)$/.test(f)), ["packages/app/src/next/make.css", "packages/app/src/next/next.css", "packages/app/src/style.css", "tests/rules-hardcoded.counts.json", "tools/test-weights.json",
    "tsconfig.app.json", "tsconfig.json", "tsconfig.server.json", "tsconfig.tests.json"]);
  assert.deepEqual(parts.filter((f) => /^\.github|tools\/(test|changed)/.test(f)), ["tools/test-weights.json"]);
  // The list of counts: only light tests read it, and they always run.
  assert.deepEqual(testFiles().heavy.filter((f) => read(f).includes("rules-hardcoded.counts")), []);
  assert.ok(skips.includes("PLAN.md") && skips.length < files.length);
  assert.deepEqual(skips.filter((f) => !/^([A-Z]+\.md|docs\/.+\.(md|html|pdf|png|jpg|svg))$/.test(f)), []);
});

test("no heavy test, and no program or tool it uses, reads a document on the safe list; every test that reads one is light", () => {
  const { light, heavy } = testFiles();
  // A path written whole ("docs/x.md", "PLAN.md") or in pieces (path.join(ROOT, "docs", ...)), comments left out.
  const reads = (f) => [...read(f).replace(/^\s*(\/\/|\*).*$/gm, "").matchAll(/(["'`])((?:(?!\1).)+)\1/g)].map((m) => m[2]).filter((s) => s === "docs" || isDocument(s));
  const tools = heavy.flatMap((f) => [...read(f).matchAll(/tools\/[\w-]+\.(?:mjs|ts)/g)].map((m) => m[0])).filter((f) => fs.existsSync(path.join(ROOT, f)));
  const programs = execFileSync("git", ["ls-files", "packages/*.ts", "packages/*.tsx", "packages/*.mjs"], { cwd: ROOT, encoding: "utf8" }).split("\n").filter((f) => f && !/\/test\//.test(f));
  const wrong = (files) => files.flatMap((f) => reads(f).map((d) => `${f} reads ${d}${/\.test\./.test(f) && !isHeavy(f, {}, read(f)) ? ", and is heavy only by its weight: add it to READERS in tools/changed.mjs" : ""}`));
  assert.deepEqual(wrong([...new Set([...heavy, ...tools, ...programs])]), []);
  // A refresh of the weights can lift another one over 10 s (step GP3f): the answer names it and says what to do.
  assert.equal(wrong(["packages/mcp/test/mcp.test.ts"])[0].replace(/reads \S+,/, "reads it,"), "packages/mcp/test/mcp.test.ts reads it, and is heavy only by its weight: add it to READERS in tools/changed.mjs");
  // The tests that read documents today, found by reading every test (24 Dec 2026): the detector sees them and they are light.
  for (const f of ["tests/brand-files.test.ts", "tests/preflight.test.mjs", "tests/product-name.test.mjs", "tests/roadmap.test.mjs", "packages/cli/test/phase6.test.ts", "packages/mcp/test/mcp.test.ts"]) {
    assert.ok(light.includes(f), `${f} is light`);
    assert.ok(reads(f).length, `the detector sees ${f}`);
  }
});

test("the document readers that are light whatever they weigh read a document, and open no browser and build no app", () => {
  for (const f of READERS) {
    assert.equal(isHeavy(f, { [f]: 900 }, read(f)), false, `${f} is light at any weight`);
    assert.match(read(f), /docs\/|\b[A-Z]+\.md\b/, `${f} reads a document, or it has no place on the list`);
    // The file with the test helpers it imports. One that gets there through a program fails in the light job, which has no browser.
    const texts = [f, ...importsOf(f, read(f)).filter((i) => /^(packages\/\w+\/test|tests)\//.test(i))].map(read).join("\n");
    assert.doesNotMatch(texts, /playwright|chromium|renderCover|build\.mjs|npm run build/i, `${f} opens a browser or builds the app: it is heavy`);
  }
  assert.equal(isHeavy("packages/mcp/test/mcp.test.ts", { "packages/mcp/test/mcp.test.ts": 10 }, "// a time limit"), true, "any other file of 10 s is heavy");
});

test("a test file that opens a browser through the program it tests is heavy at any weight: the light job has no browser", () => {
  // Found by running each file that only its weight kept heavy with no browser to be found (26 Dec 2026): a refresh of the weights had made solid-tools light.
  for (const f of ["packages/cli/test/cli.test.ts", "packages/cli/test/drawn-changes.test.ts", "packages/cli/test/hardening.test.ts", "packages/cli/test/rules-held.test.ts", "packages/cli/test/shop-async.test.ts", "packages/cli/test/solid-files.test.ts",
    "packages/cli/test/stuck-doors.test.ts", "packages/drawings/test/long-notes.test.ts", "packages/mcp/test/solid-tools.test.ts", "packages/server/test/shop.test.ts", "tests/compare-renders.test.mjs", "tests/desktop-shop-set.test.mjs"]) assert.equal(isHeavy(f, { [f]: 1 }, read(f)), true, f);
});

test("a quiet file is heavy by what it takes of the clock, as the groups count it: three go at once, so 26 s is under 10", () => {
  const f = "packages/geom/test/a.test.ts", heavy = (seconds, source) => isHeavy(f, { [f]: seconds }, source);
  assert.deepEqual([heavy(26, ""), heavy(27, "")], [false, true]);
  assert.deepEqual([heavy(9, "// browser"), heavy(10, "// browser")], [false, true], "one that runs alone takes all its seconds");
  assert.equal(isHeavy("packages/app/test/a.browser.test.ts", {}, ""), true);
  // A fault behind these shows on a draft, not first in the merge line.
  const { light } = testFiles();
  for (const t of ["packages/brep/test/step-readback.test.ts", "packages/geom/test/case-checks.test.ts", "packages/core/test/flange-part.test.ts", "packages/drawings/test/tables.test.ts"]) assert.ok(light.includes(t), t);
});

// Two test files, a in job 1 and b in job 2.
const gate = (n, from = {}) => gateOf(n, { light: ["a"], heavy: ["b"] }, { event: n.pick?.outputs?.run === "passed" ? "push" : "pull_request", ...from });
const ran = (...files) => Object.fromEntries(["ran1", "ran2"].map((k, i) => [k, files[i] ? JSON.stringify(files[i]) : ""]));
const needs = (run, pick, full, quick, outputs = full === "success" ? ran(["a"], ["b"]) : {}) => ({ pick: { result: pick, outputs: run ? { run } : {} }, test: { result: full, outputs },
  lost: { result: "skipped", outputs: {} }, again: { result: "skipped", outputs: {} }, quick: { result: quick, outputs: {} } });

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

/** Job 2 lost its machine and was done again. */
const twice = (over = {}) => ({ ...needs("all", "success", "failure", "skipped", ran(["a"])), lost: { result: "success", outputs: { shards: "[2]" } }, again: { result: "success", outputs: ran(null, ["b"]) }, ...over });

test("a test job that lost its machine is made good by one second try that passed, and by nothing else", () => {
  assert.equal(gate(twice()), "");
  for (const result of ["failure", "cancelled", "skipped", undefined]) {
    assert.match(gate(twice({ again: { result, outputs: {} } })), /again ended in/, `the second try: ${result}`);
    assert.notEqual(gate(twice({ lost: { result, outputs: {} } })), "", `not shown to be a lost machine: ${result}`);
  }
  assert.notEqual(gate(twice({ test: { result: "cancelled", outputs: ran(["a"]) } })), "", "a time limit");
  assert.notEqual(gate(twice({ quick: { result: "success", outputs: {} } })), "");
});

test("the check counts the files: each ran in full in exactly one job that finished", () => {
  assert.match(gate(needs("all", "success", "success", "skipped", ran(["a"]))), /^no job finished b$/);
  assert.match(gate(needs("all", "success", "success", "skipped", {})), /^no job finished a, b$/);
  assert.match(gate(needs("all", "success", "success", "skipped", ran(["a", "b"], ["b"]))), /^more than one job ran b$/);
  assert.match(gate(twice({ again: { result: "success", outputs: ran(["a"]) } })), /^no job finished b; more than one job ran a$/, "the wrong job was done again");
  assert.equal(gate(needs("docs", "success", "skipped", "success")), "", "no test job had to run");
});

test("only a lost machine is done again, and one other bad end stops every second try", () => {
  const seen = [], job = (n, conclusion) => ({ id: n, name: `test (${n})`, conclusion });
  const look = ({ id }) => (seen.push(id), { log: id === 5 ? "2026-12-24T23:59:59.1Z ##[error]The runner has received a shutdown signal. This can\n" : "2026-12-24T23:59:59.1Z RESULT passed 3, failed 1, skipped 0\n", notes: [] });
  assert.deepEqual(lostJobs([job(1, "success"), job(5, "failure"), { id: 9, name: "every test", conclusion: null }], look), { shards: [5], wrong: [] });
  assert.deepEqual(seen, [5], "a job that passed is not looked at");
  assert.deepEqual(lostJobs([job(5, "failure"), job(6, "failure")], look), { shards: [5], wrong: ["test (6)"] });
  assert.deepEqual(lostJobs([job(5, "cancelled")], look), { shards: [], wrong: ["test (5)"] }, "a time limit");
  assert.deepEqual(lostJobs([{ ...job(5, "failure"), name: "test (5) again" }], look), { shards: [], wrong: [] }, "a second try has no third");
});

/** A command run while this process goes on answering, as the log's address must. */
const command = (args, options) => new Promise((resolve) => {
  const child = spawn(process.execPath, args, options);
  let said = "";
  for (const s of [child.stdout, child.stderr]) s.on("data", (d) => { said += d; });
  child.on("close", (status) => resolve({ status, said }));
});
const listen = async (answer) => { const s = http.createServer(answer); await new Promise((r) => s.listen(0, "127.0.0.1", r)); return s; };

test("the lost command, as the workflow runs it: it names the job done again, and ends red when a test failed or GitHub cannot be read", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-lost-")), out = path.join(dir, "out"), sum = path.join(dir, "summary");
  let log = "", asked = [];
  // GitHub sends the reader of a log on to another host, which must not see the token.
  const store = await listen((q, r) => { asked.push(["store", q.headers.authorization]); r.end(`2026-12-24T23:59:59.0Z \x1b[36;1mnpm test\x1b[0m\n2026-12-24T23:59:59.1Z ${log}\n`); });
  const api = await listen((q, r) => {
    asked.push([q.url, q.headers.authorization]);
    if (log === "gone") r.writeHead(404); else if (log === "down") r.writeHead(500); else r.writeHead(302, { location: `http://127.0.0.1:${store.address().port}/log` });
    r.end();
  });
  try {
    /** GitHub with one failed job, test (5), whose log is this, or "gone" (404), or "down" (500). */
    const run = async (says, note = "Process completed with exit code 143.", other = "") => {
      log = says; asked = [];
      fs.rmSync(out, { force: true }); fs.rmSync(sum, { force: true });
      // gh on GitHub's machines refuses to print a log with colour codes in it, and every log has them.
      fs.writeFileSync(path.join(dir, "gh"), `#!/bin/bash
case "$2" in
  repos/o/r/actions/runs/7/attempts/1/jobs*) echo '{"jobs":[{"id":55,"name":"test (5)","conclusion":"failure"}${other}]}';;
  repos/o/r/check-runs/55/annotations) echo '[{"message":"${note}"}]';;
  *) echo 'the response contains terminal escape sequences' >&2; exit 1;;
esac
`, { mode: 0o755 });
      const r = await command(["tools/changed.mjs", "lost"], { cwd: ROOT,
        env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, GH_TOKEN: "t0ken", GITHUB_API_URL: `http://localhost:${api.address().port}`, GITHUB_REPOSITORY: "o/r", GITHUB_RUN_ID: "7", GITHUB_RUN_ATTEMPT: "1", GITHUB_OUTPUT: out, GITHUB_STEP_SUMMARY: sum } });
      return { ...r, out: fs.existsSync(out) ? fs.readFileSync(out, "utf8") : "", sum: fs.existsSync(sum) ? fs.readFileSync(sum, "utf8") : "" };
    };
    const shut = "##[error]The runner has received a shutdown signal. This can happen.";
    const gone = "The hosted runner lost communication with the server. Anything in your workflow that terminates the runner process can cause this error.";
    const first = await run(shut);
    assert.deepEqual(asked, [["/repos/o/r/actions/jobs/55/logs", "Bearer t0ken"], ["store", undefined]], "the token goes to GitHub and no further");
    for (const r of [first, await run("gone", gone)]) {
      assert.equal(r.status, 0, r.said);
      assert.equal(r.out, "shards=[5]\n");
      assert.match(r.said, /GitHub shut down the machine of test \(5\).*test \(5\) is done once more in this run/);
      assert.equal(r.sum, r.said, "the run's own page says it too");
    }
    // Beside a lost machine, a job that ran out of time.
    const both = await run("gone", gone, ',{"id":55,"name":"test (6)","conclusion":"cancelled"}');
    assert.match(both.said, /Nothing is done again: test \(6\) ended badly on its own/);
    for (const r of [both, await run("RESULT passed 3, failed 1, skipped 0"), await run("cut off"), await run("gone"), await run("down", gone)]) {
      assert.notEqual(r.status, 0);
      assert.equal(r.out, "", "nothing is done again");
    }
  } finally { api.close(); store.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test("a file's name is the same from Windows, whole or from the repo's folder", () => {
  for (const f of ["C:\\repo\\tests\\a.test.mjs", "c:\\repo\\tests\\a.test.mjs", "tests\\a.test.mjs", "tests/a.test.mjs"]) assert.equal(repoName(f, "C:\\repo", path.win32), "tests/a.test.mjs", f);
  for (const f of ["/repo/tests/a.test.mjs", "tests/a.test.mjs", "./tests/a.test.mjs"]) assert.equal(repoName(f, "/repo", path.posix), "tests/a.test.mjs", f);
});

const ok = 'import { test } from "node:test";\ntest("ok", () => {});\n';
/** A small repo with this repo's own runner and check: two jobs run its tests, or one job only those of `part`, then the check judges what they ran. */
function judged(files, breakIt = () => {}, part) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-ran-"))), out = path.join(dir, "out.txt"), finished = path.join(dir, "finished.txt");
  try {
    const put = (f, s) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), s); };
    for (const f of ["test.mjs", "test-run.mjs", "ts-cache.mjs", "finished.mjs", "changed.mjs"]) put(`tools/${f}`, read(`tools/${f}`));
    put("tools/preflight.mjs", "export const missing = () => [], agentMissing = () => null, browserMissing = () => null;\n");
    put("tools/test-weights.json", "{}");
    put("node_modules/typescript/bin/tsc", "");
    for (const [f, s] of Object.entries({ "tests/a.test.mjs": ok, "tests/b.test.mjs": ok, "packages/p/test/c.test.ts": ok, ...files })) put(f, s);
    breakIt(put);
    execFileSync("git", ["init", "-q"], { cwd: dir });
    execFileSync("git", ["add", "tests", "packages"], { cwd: dir });
    const env = { ...process.env, TMPDIR: dir, TEMP: dir, TMP: dir, IVALDI_FINISHED: finished, GITHUB_OUTPUT: out, GITHUB_STEP_SUMMARY: "", GITHUB_EVENT_NAME: "pull_request", FULL: "false", IVALDI_ONLY: part ? JSON.stringify(part) : "", IVALDI_TEST_CONCURRENCY: "1", IVALDI_QUIET_CONCURRENCY: part ? "3" : "1" };
    // This test runs under node's own runner, and a runner started inside one reports to nobody.
    delete env.NODE_TEST_CONTEXT;
    const ends = [];
    for (const IVALDI_SHARD of part ? ["1/1"] : ["1/2", "2/2"]) {
      const r = spawnSync(process.execPath, ["tools/test.mjs"], { cwd: dir, env: { ...env, IVALDI_SHARD }, encoding: "utf8" });
      ends.push(r.status);
      assert.equal(spawnSync(process.execPath, ["tools/changed.mjs", "ran"], { cwd: dir, env: { ...env, IVALDI_SHARD } }).status, 0, r.stdout + r.stderr);
    }
    const outputs = Object.fromEntries(fs.readFileSync(out, "utf8").trim().split("\n").map((l) => l.split(/=(.*)/s).slice(0, 2)));
    const said = needs(part ? "part" : "all", "success", "success", "skipped", outputs);
    if (part) said.pick.outputs.part = JSON.stringify(part);
    const r = spawnSync(process.execPath, ["tools/changed.mjs", "gate"], { cwd: dir, env: { ...env, NEEDS: JSON.stringify(said) }, encoding: "utf8" });
    return { ends, status: r.status, said: r.stdout.trim() };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

test("the check is built on what node ran: green when every test file finished", () => {
  assert.deepEqual(judged({ "tests/x.browser.test.ts": ok, "tests/y.test.mjs": ok.replace('"ok",', '"ok", { timeout: 5000 },') }), { ends: [0, 0], status: 0, said: "every job that had to run ran and passed\nThis was the whole suite: all 5 test files, each run once." });
});

test("the part before the line runs the files chosen for it and no others, and one that never ends is red", () => {
  const all = ["tests/a.test.mjs", "tests/b.test.mjs", "packages/p/test/c.test.ts"];
  const green = judged({ "tests/x.browser.test.ts": 'throw new Error("not chosen");\n', "tests/b.test.mjs": ok + 'if (process.env.IVALDI_ONLY) throw new Error("a runner that a test starts would run this list, not its own");\n' }, undefined, all);
  assert.deepEqual([green.ends, green.status], [[0], 0], green.said);
  assert.match(green.said, /This was the part before the line, not the whole suite/);
  assert.deepEqual(judged({ "tests/red.test.mjs": quiet }, undefined, [...all, "tests/red.test.mjs"]), { ends: [0], status: 1, said: "no job finished tests/red.test.mjs" });
});

// In each of these the runs themselves end green: only the list of what node finished gives the file away.
const quiet = ok + 'test("half", () => new Promise((done) => { setTimeout(() => process.exit(0), 50); setTimeout(done, 5000); }));\n';
for (const [why, file, files, breakIt, fault = "no job finished"] of [
  ["the walk over the folders skips", "tests/.kept/red.test.mjs", { "tests/.kept/red.test.mjs": ok }],
  ["node reads as a pattern", "tests/red[1].test.mjs", { "tests/red[1].test.mjs": ok }],
  ["stops itself half way", "tests/red.test.mjs", { "tests/red.test.mjs": quiet }],
  ["a wrong split deals twice", "packages/p/test/c.test.ts", {}, (put) => put("tools/test-run.mjs", read("tools/test-run.mjs").replace("return bins[index - 1].sort();", 'return [...bins[index - 1].filter((f) => !f.endsWith("c.test.ts")), "packages/p/test/c.test.ts"].sort();')), "more than one job ran"],
  ["a wrong split drops", "packages/p/test/c.test.ts", {}, (put) => put("tools/test-run.mjs", read("tools/test-run.mjs").replace("return bins[index - 1].sort();", 'return bins[index - 1].sort().filter((f) => !f.endsWith("c.test.ts"));'))],
]) test(`a test file that ${why} is red by its name`, () => {
  assert.deepEqual(judged(files, breakIt), { ends: [0, 0], status: 1, said: `${fault} ${file}` });
});

test("the part before the line is green only when each file chosen for it ran once, and only on a pull request without the label full", () => {
  const part = (list, files = ran(list), result = "success") => { const n = needs("part", "success", result, "skipped", files); n.pick.outputs.part = JSON.stringify(list); return n; };
  assert.equal(gate(part(["a"])), "");
  assert.match(gate(part(["a", "b"], ran(["a"]))), /^no job finished b$/);
  assert.match(gate(part(["a"], {}, "failure")), /^test ended in failure/);
  // What was chosen is a list of test files with every light one in it, whatever ran.
  for (const list of [undefined, "", "a", "{}", "null", '"a"', "[]"]) {
    const n = needs("part", "success", "success", "skipped", ran(["a"]));
    n.pick.outputs.part = list;
    assert.match(gate(n), /^the pick job gave no list of the files of the part$/, String(list));
  }
  assert.equal(gate(part(["a", "x"])), "the part names what is no test file: x");
  assert.equal(gate(part(["b"])), "the part leaves out the light tests a");
  const lost = { ...part(["a"], {}, "failure"), lost: { result: "success", outputs: { shards: "[1]" } }, again: { result: "success", outputs: ran(["a"]) } };
  assert.equal(gate(lost), "", "its lost machine is made good too");
  for (const n of [part(["a", "b"]), needs("docs", "success", "skipped", "success"), needs("quick", "success", "skipped", "success")]) {
    for (const event of ["merge_group", "push", "workflow_dispatch", undefined]) assert.match(gate(n, { event }), /takes the whole suite/, `${n.pick.outputs.run} on ${event}`);
    assert.match(gate(n, { full: true }), /^the label full takes the whole suite/);
  }
  for (const event of ["merge_group", "pull_request", undefined]) assert.match(gate(needs("passed", "success", "skipped", "skipped"), { event }), /cannot leave/, String(event));
  for (const event of ["merge_group", "push", "pull_request"]) for (const full of [true, false]) assert.equal(gate(needs("all", "success", "success", "skipped"), { event, full }), "", `${event} ${full}`);
});

test("the run's page says in plain words whether it was the whole suite", () => {
  // Counted from what ran, whatever was chosen.
  const say = (run, ...lists) => meaning({ pick: { outputs: { run, part: '["a","b","c"]' } }, test: { outputs: ran(...lists) } }, { light: ["a"], heavy: ["b", "c"] });
  assert.match(say("all", ["a", "c"], ["b"]), /^This was the whole suite: all 3 test files, each run once\.$/);
  assert.match(say("part", ["a", "c"]), /^This was the part before the line, not the whole suite: .* 1 light test files and 1 of the 2 heavy ones \(c\)\. The merge line runs the whole suite/);
  assert.match(say("part", ["c"]), / 0 light test files and 1 of/);
  for (const run of ["docs", "quick"]) assert.match(say(run), /not the whole suite/);
  assert.match(say("passed"), /the merge line ran the whole suite on this very commit/);
});

test("the heavy tests a change touches: those it changed, then those that import a changed file, then those that name one, as many as fit", () => {
  const heavy = ["packages/p/test/big.test.ts", "packages/p/test/own.test.ts", "packages/q/test/uses.test.ts", "packages/q/test/slow.test.ts", "packages/q/test/far.test.ts"];
  const source = { "packages/q/test/uses.test.ts": 'import { a } from "../../p/src/a.ts";', "packages/q/test/slow.test.ts": 'const a = await import("@gerarden-cad/p/a");', "packages/q/test/far.test.ts": 'import "../src/far.ts";' };
  const weights = { "packages/p/test/big.test.ts": 70, "packages/p/test/own.test.ts": 20, "packages/q/test/uses.test.ts": 5, "packages/q/test/slow.test.ts": 40 };
  const pick = (files, room) => touched(files, [...heavy], weights, (f) => source[f] ?? "", room);
  assert.deepEqual(pick(["packages/p/src/a.ts", heavy[1]], 100), { run: [heavy[1], heavy[2], heavy[3]], left: [] });
  assert.deepEqual(pick(["packages/p/src/a.ts", heavy[1]], 30), { run: [heavy[1], heavy[2]], left: [heavy[3]] });
  assert.deepEqual(pick([heavy[0], heavy[1]], 60), { run: [heavy[1]], left: [heavy[0]] }, "what does not fit is named, never lost");
  assert.deepEqual(pick(["packages/p/src/z.ts"]), { run: [], left: [] });
  assert.deepEqual(touched([heavy[4]], heavy, {}, () => "", 3).run, [heavy[4]], "one without a weight counts as the runner counts it");
  assert.deepEqual(touched([heavy[4]], heavy, {}, () => "", 2).left, [heavy[4]]);
  // The quickest first, whatever order they come in, so the most tests fit.
  const three = heavy.slice(0, 3);
  assert.deepEqual(touched(three, three, Object.fromEntries(three.map((f, i) => [f, [50, 20, 35][i]])), () => "", 60), { run: [three[1], three[2]], left: [three[0]] });
});

test("a heavy test that starts or opens a changed file by its name is touched too, after those that import it", () => {
  const heavy = ["packages/q/test/a.test.ts", "packages/q/test/b.test.ts", "packages/q/test/c.test.ts"];
  const by = (text, file = "packages/p/src/size.ts") => touched([file], heavy, {}, (f) => (f === heavy[0] ? text : "")).run;
  for (const text of ['spawn(process.execPath, ["packages/p/src/size.ts"])', 'new URL("../../p/src/size.ts", import.meta.url)', 'path.join(ROOT, "src", "size.ts")', "// what size.ts says"]) assert.deepEqual(by(text), [heavy[0]], text);
  for (const text of ["typed-size.ts", "old.size.ts", "resize.ts", "size.tsx", "size.ts-old", "sizeXts", "size"]) assert.deepEqual(by(`read("${text}")`), [], text);
  const source = { [heavy[0]]: "size.ts", [heavy[2]]: 'import "../../p/src/size.ts";' };
  assert.deepEqual(touched(["packages/p/src/size.ts"], heavy, {}, (f) => source[f] ?? "", 3), { run: [heavy[2]], left: [heavy[0]] });
});

test("a heavy test that takes a changed file in through a package's index is touched last, the quickest first", () => {
  const { heavy } = testFiles(), of = (file, room) => touched([file], heavy, JSON.parse(read("tools/test-weights.json")), read, room);
  assert.ok(of("packages/brep/src/step-in.ts", Infinity).run.includes("packages/brep/test/step-in.test.ts"));
  // Small ones: the index of p reaches b.ts through a.ts, the index of q reaches p's; a test takes an index in itself or through its helper.
  const source = { "packages/p/src/index.ts": 'export * from "./a.ts";', "packages/p/src/a.ts": 'import "./b.ts"; import "./a.ts";', "packages/q/src/index.ts": 'import "@gerarden-cad/p";', "packages/q/test/helper.ts": 'import "../src/index.ts";',
    t1: 'import "@gerarden-cad/p";', t2: 'import "./packages/q/test/helper.ts";', t3: 'import "@gerarden-cad/p/a";', t4: "b.ts", t5: 'import "@gerarden-cad/q"; import "@gerarden-cad/p/b";' };
  const tests = ["t1", "t2", "t3", "t4", "t5"], small = (file, room) => touched([file], tests, { t1: 50, t2: 20, t3: 1, t4: 90, t5: 90 }, (f) => source[f] ?? "", room);
  assert.deepEqual(small("packages/p/src/b.ts"), { run: ["t5", "t4", "t2", "t1"], left: [] }, "after those that import or name it; t3 takes in no index");
  assert.deepEqual(small("packages/p/src/b.ts", 210), { run: ["t5", "t4", "t2"], left: ["t1"] }, "what does not fit is named");
  assert.deepEqual(small("packages/p/src/loose.ts"), { run: [], left: [] }, "a file no index reaches");
});

test("a style sheet touches the heavy tests that open the screen it is for, told from what loads it", () => {
  const { heavy } = testFiles(), opened = (...files) => touched(files, heavy, {}, read, Infinity).run;
  const next = opened("packages/app/src/next/next.css"), make = opened("packages/app/src/next/make.css"), old = opened("packages/app/src/style.css");
  // Every test of the new screen by its name, and those that open it under another name; make.css is reached through the panels.
  const named = heavy.filter((f) => /\/(next\.[\w-]+|hole-top|solid-sizes)\.browser\.test\.ts$/.test(f)), both = ["errors.e54-screen", "errors.e58-kept", "errors.e62-rollback", "next.frame", "next.late", "next.look", "next.trips"].map((f) => `packages/app/test/${f}.browser.test.ts`);
  assert.ok(named.length > 15);
  assert.deepEqual([...next].sort(), [...new Set([...named, ...both])].sort());
  assert.deepEqual([...make].sort(), [...next].sort());
  for (const f of [...both, "packages/app/test/app.browser.test.ts", "packages/mcp/test/solid-three-ways.browser.test.ts"]) assert.ok(old.includes(f), f);
  assert.deepEqual(old.filter((f) => next.includes(f)).sort(), [...both].sort(), "only what opens both screens is touched by both");
  // Every heavy test that builds the app and starts a browser belongs to a screen.
  assert.deepEqual(heavy.filter((f) => /\.browser\.test\.ts$/.test(f) && /buildApp|next\.\w+\.ts"/.test(read(f)) && !next.includes(f) && !old.includes(f)), []);
  // A sheet nothing loads, as one that was deleted: both screens.
  assert.deepEqual(opened("packages/app/src/gone.css").sort(), [...new Set([...next, ...old])].filter((f) => /\.browser\./.test(f)).sort());
});

test("a style sheet's tests take only the time that the tests of the other changed files leave", () => {
  const heavy = ["own", "using", "naming", "short", "long"].map((n) => `packages/app/test/${n}.test.ts`), opens = 'import { chromium } from "playwright"; import "../build.mjs"; goto("?screen=new");';
  const source = { "packages/app/src/main.tsx": 'import "./panel.tsx";', "packages/app/src/panel.tsx": 'import "./a.css";', "packages/app/src/index.html": '<link href="style.css">',
    [heavy[0]]: opens, [heavy[1]]: 'import "../src/code.ts";', [heavy[2]]: '"code.ts"', [heavy[3]]: 'import "./helper.ts";', [heavy[4]]: opens, "packages/app/test/helper.ts": opens };
  const weights = Object.fromEntries(heavy.map((f, i) => [f, [100, 90, 80, 10, 20][i]]));
  const pick = (room, ...files) => touched([...files, "packages/app/src/a.css"], heavy, weights, (f) => source[f] ?? "", room);
  assert.deepEqual(pick(300, heavy[0], "packages/app/src/code.ts"), { run: heavy, left: [] });
  assert.deepEqual(pick(285, heavy[0], "packages/app/src/code.ts"), { run: heavy.slice(0, 4), left: [heavy[4]] });
  assert.deepEqual(pick(270, heavy[0], "packages/app/src/code.ts"), { run: heavy.slice(0, 3), left: heavy.slice(3) });
  assert.deepEqual(pick(35), { run: [heavy[3], heavy[4]], left: [heavy[0]] });
});

test("a changed tsconfig is settled before the line: the part and the light run check the types by every one of them, and a type error is red", () => {
  const all = execFileSync("git", ["ls-files", "tsconfig*.json"], { cwd: ROOT, encoding: "utf8" }).trim().split("\n").sort();
  const loop = read(".github/workflows/test.yml").match(/for p in (.*); do npx tsc -p \$p; done/)[1];
  assert.deepEqual(loop.split(" ").sort(), all, "a draft, and documents only");
  // The part is one job, 1/1: the runner itself, with a tsc that writes down what it is asked and finds an error in one of them.
  const tests = ["tests/a.test.mjs"], asked = path.join(os.tmpdir(), `ivaldi-tsc-${process.pid}.txt`);
  const tsc = (bad) => (put) => put("node_modules/typescript/bin/tsc", `const p = process.argv.at(-1); require("node:fs").appendFileSync(${JSON.stringify(asked)}, p + "\\n"); process.exit(p === ${JSON.stringify(bad)} ? 2 : 0);`);
  try {
    assert.deepEqual(judged({}, tsc(), tests).ends, [0]);
    assert.deepEqual(fs.readFileSync(asked, "utf8").trim().split("\n").sort(), all);
    for (const bad of all) assert.deepEqual(judged({}, tsc(bad), tests).ends, [1], bad);
  } finally { fs.rmSync(asked, { force: true }); }
});

test("an import means the same file to the choosing as to node, in every heavy test", () => {
  let seen = 0;
  for (const f of testFiles().heavy) for (const i of importsOf(f, read(f))) {
    if (/\.browser\.test\.ts$|\$/.test(i)) continue;
    seen++;
    assert.ok(fs.existsSync(path.join(ROOT, i)), `${f} imports ${i}, which is not there`);
  }
  assert.ok(seen > 200, `${seen} imports`);
  const from = createRequire(path.join(ROOT, "packages/mcp/test/x.ts"));
  for (const name of ["@gerarden-cad/core", "@gerarden-cad/core/rules/active", "@gerarden-cad/server/src/journal.ts"]) assert.deepEqual(importsOf("packages/mcp/test/x.ts", `import "${name}";`), [path.relative(ROOT, fs.realpathSync(from.resolve(name))).replaceAll(path.sep, "/")], name);
});

test("the pick command, as the workflow runs it: the part, the label, the line, and an answer it cannot give", () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-pick-"))), out = path.join(dir, "..", `${path.basename(dir)}.out`);
  try {
    const git = (...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...a], { cwd: dir, encoding: "utf8", stdio: "pipe" });
    const put = (f, s) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), s); };
    /** What pick says about a pull request that changes these files. */
    const pick = (files, env = {}) => {
      git("checkout", "-qB", "change", "main");
      for (const [f, s] of Object.entries(files)) put(f, s);
      git("add", "-A"); git("commit", "-qm", "change");
      git("checkout", "-qB", "merged", "main"); git("merge", "-q", "--no-ff", "--no-edit", "change");
      fs.rmSync(out, { force: true });
      const r = spawnSync(process.execPath, ["tools/changed.mjs"], { cwd: dir, env: { ...process.env, GITHUB_EVENT_NAME: "pull_request", GITHUB_OUTPUT: out, DRAFT: "false", FULL: "false", GH_TOKEN: "", ...env }, encoding: "utf8" });
      assert.equal(r.status, 0, r.stderr);
      return { said: r.stdout, ...Object.fromEntries(fs.readFileSync(out, "utf8").trim().split("\n").map((l) => l.split(/=(.*)/s).slice(0, 2))) };
    };
    git("init", "-qb", "main");
    for (const f of ["changed.mjs", "test-run.mjs"]) put(`tools/${f}`, read(`tools/${f}`));
    put("tools/test-weights.json", '{"packages/p/test/a.test.ts":1,"packages/p/test/b.test.ts":50,"packages/p/test/c.test.ts":900,"packages/p/test/d.test.ts":50,"packages/p/test/e.test.ts":40}');
    put("packages/p/src/a.ts", "1\n");
    put("packages/p/src/index.ts", 'export * from "./a.ts";\n');
    for (const f of "abcde") put(`packages/p/test/${f}.test.ts`, f === "d" ? "" : `import "../src/${f === "e" ? "index" : "a"}.ts";\n`);
    git("add", "-A"); git("commit", "-qm", "base");
    const code = { "packages/p/src/a.ts": "2\n" }, part = pick(code);
    assert.equal(part.run, "part");
    assert.deepEqual(JSON.parse(part.part), ["packages/p/test/a.test.ts", "packages/p/test/b.test.ts", "packages/p/test/e.test.ts"], "the light one, the heavy one that fits and the one behind the index");
    assert.match(part.said, /run now:\n  packages\/p\/test\/b\.test\.ts\n  packages\/p\/test\/e\.test\.ts\nThe same, but past 10 minutes.*line:\n  packages\/p\/test\/c\.test\.ts\nNone of these.*line:\n  packages\/p\/test\/d\.test\.ts\n/);
    assert.equal(part.windows, "yes", "a package it does not know");
    for (const [why, files, env] of [["the label", code, { FULL: "true" }], ["the line", code, { GITHUB_EVENT_NAME: "merge_group" }], ["a push", code, { GITHUB_EVENT_NAME: "push" }],
      ["a file it does not know", { "packages/p/src/a.css": "" }], ["the runner", { "tools/test-run.mjs": `${read("tools/test-run.mjs")}\n` }]]) {
      const r = pick(files, env);
      assert.deepEqual([r.run, r.part, r.windows], ["all", undefined, "yes"], why);
    }
    assert.equal(pick(code, { DRAFT: "true" }).run, "quick");
    const torn = pick({ "tools/test-weights.json": "{" });
    assert.deepEqual([torn.run, torn.part], ["all", undefined], "weights that cannot be read");
    assert.match(torn.said, /could not be worked out/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(out, { force: true }); }
});

test("the check itself ends red, not only the function", () => {
  const run = (n, env) => spawnSync(process.execPath, ["tools/changed.mjs", "gate"], { cwd: ROOT, env: { ...process.env, GITHUB_EVENT_NAME: "merge_group", FULL: "false", GITHUB_STEP_SUMMARY: "", NEEDS: n, ...env }, encoding: "utf8" }).status;
  const { light, heavy } = testFiles(), files = ran(light, heavy), part = needs("part", "success", "success", "skipped", ran(light));
  part.pick.outputs.part = JSON.stringify(light);
  assert.equal(run(JSON.stringify(part)), 1, "a part in the merge line");
  assert.equal(run(JSON.stringify(part), { GITHUB_EVENT_NAME: "pull_request" }), 0);
  assert.equal(run(JSON.stringify(part), { GITHUB_EVENT_NAME: "pull_request", FULL: "true" }), 1, "a part with the label full");
  assert.equal(run(JSON.stringify(needs("all", "success", "success", "skipped", files))), 0);
  assert.equal(run(JSON.stringify(needs("all", "success", "success", "skipped", ran(light)))), 1);
  assert.equal(run(JSON.stringify(needs("all", "success", "cancelled", "skipped"))), 1);
  assert.notEqual(run(""), 0);
});

test("the workflow: the one check always runs and waits for every test job; a lost machine's job is the same job once more", () => {
  const yml = read(".github/workflows/test.yml");
  const job = (name) => yml.split(new RegExp(`^  ${name}:\\n`, "m"))[1].split(/^  [\w-]+:\n/m)[0];
  assert.match(yml, /types: \[opened, synchronize, reopened, ready_for_review, labeled\]/, "the label full starts a run");
  // The label comes from the event itself, the same for the job that decides and the check.
  assert.ok(job("pick").includes("FULL: &full ${{ contains(github.event.pull_request.labels.*.name, 'full') }}\n"));
  assert.ok(job("pick").includes("part: ${{ steps.pick.outputs.part }}\n"));
  // Every test unless told docs or quick, so an empty answer runs everything.
  assert.ok(job("test").includes("if: ${{ !cancelled() && needs.pick.outputs.run != 'docs' && needs.pick.outputs.run != 'quick' && needs.pick.outputs.run != 'passed' }}"));
  const every = job("every");
  assert.ok(every.includes("name: ${{ needs.pick.outputs.run == 'quick' && 'light tests of a draft' || 'every test' }}"), "a draft never reports the name main requires");
  assert.ok(every.includes("if: ${{ always() }}"), "a skipped check would count as passed");
  // A job nobody waits for could fail unseen, so the check needs every other job in the file.
  const jobs = [...yml.split(/^jobs:\n/m)[1].matchAll(/^  ([\w-]+):/gm)].map((m) => m[1]);
  assert.deepEqual(every.match(/needs: \[(.*)\]/)[1].split(", ").sort(), jobs.filter((j) => j !== "every").sort());
  assert.match(every, /NEEDS: \$\{\{ toJSON\(needs\) \}\}\n\s+FULL: \*full\n\s+run: node tools\/changed\.mjs gate\n/);
  assert.doesNotMatch(yml, /continue-on-error/, "it would turn a failed job green");
  assert.match(yml.split(/^jobs:/m)[0], /permissions:\n  contents: read\nconcurrency/, "only the pick and lost jobs may read runs");
  assert.match(job("pick"), /permissions:\n      contents: read\n      actions: read\n/);
  // The workflow's own expressions, as in the test of the groups below: one job for a part, eight for any other answer, none too.
  const says = (text, run) => new Function("needs", "matrix", "fromJSON", `return ${text}`)({ pick: { outputs: { run } } }, { shard: 1 }, JSON.parse);
  const [matrix, by] = [/shard: \$\{\{ (.*) \}\}\n/, /IVALDI_SHARD: \$\{\{ matrix\.shard \}\}\/\$\{\{ (.*) \}\}\n/].map((r) => job("test").match(r)[1]);
  assert.deepEqual([says(matrix, "part"), says(by, "part")], [[1], 1]);
  const shards = says(matrix, "all");
  for (const run of ["all", undefined, ""]) assert.deepEqual([says(matrix, run), says(by, run)], [[1, 2, 3, 4, 5, 6, 7, 8], 8], "the jobs and the number they divide by agree");
  assert.ok(job("test").includes("IVALDI_ONLY: ${{ needs.pick.outputs.part }}\n"));
  assert.ok(job("test").includes('IVALDI_QUIET_CONCURRENCY: "3"\n'), "the quiet files go three at once");
  for (const [i, n] of shards.entries()) assert.ok(job("test").includes(`      ran${n}: \${{ steps.ran.outputs.ran${i + 1} }}\n`), `job ${n} can say what it ran`);
  assert.match(job("lost"), /needs: test\n    if: \$\{\{ !cancelled\(\) && needs\.test\.result == 'failure' \}\}\n/);
  assert.match(job("lost"), /permissions:\n      contents: read\n      actions: read\n      checks: read\n/);
  assert.match(job("test"), /env: &shard\n      IVALDI_SHARD: .*\n      IVALDI_FINISHED: \S+\n/, "the run writes down what it finished");
  // The second try is the same job: same limit, same steps, only for the jobs that were lost.
  const again = job("again");
  assert.match(again, /needs: \[pick, lost\]\n    if: \$\{\{ !cancelled\(\) && needs\.lost\.result == 'success' \}\}\n/);
  assert.ok(again.includes("shard: ${{ fromJSON(needs.lost.outputs.shards) }}\n    env: *shard\n    outputs: *ran\n    steps: *test-steps\n"));
  assert.equal(again.match(/timeout-minutes: \d+/)[0], job("test").match(/timeout-minutes: \d+/)[0]);
});

// The stopwatch in two pieces, so that this file is not taken for one that holds it.
const STOPWATCH = ["performance.now()", "- t0"].join(" ");
test("the light files that hold a stopwatch are picked by what is in them, and only those", () => {
  const { light } = testFiles(), { beside, alone } = lightParts(light, read);
  assert.deepEqual([...beside, ...alone].sort(), [...light].sort(), "every light file in one of the two");
  for (const f of ["packages/server/test/endpoint.test.ts", "packages/server/test/endpoint-door.test.ts", "packages/solver/test/errors.e55.test.ts", "packages/brep/test/quick-sweep.test.ts", "packages/server/test/errors.e38.test.ts"]) assert.ok(alone.includes(f), f);
  for (const f of ["packages/server/test/library-sync.test.ts", "packages/cli/test/rules-commands.test.ts", "packages/cli/test/render-turn.test.ts", "tests/changed.test.mjs", "tests/test-runner.test.mjs"]) assert.ok(beside.includes(f), `${f} reads a clock and times nothing`);
  const timed = (text) => lightParts(["a"], () => text).alone.length === 1;
  for (const text of [STOPWATCH, STOPWATCH.replace("performance", "Date"), ["cpuUsage", "(from)"].join(""), ["process.hrtime", ".bigint()"].join(""), ["fixedWork", "()"].join("")]) assert.ok(timed(text), text);
  for (const text of ["Date.now() / 1000", "{ now: Date.now() }", "Date.now() > end", "Date.now() + 5000", "setTimeout(f, 1)", "{ timeout: 5000 }"]) assert.ok(!timed(text), text);
});

/** The quick job's own script, run in a small repo with these light files: how it ended, what it said and when each file ran. */
function quickly(files, breakIt = () => {}) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-quick-")));
  try {
    const put = (f, s, mode) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), s, { mode }); };
    for (const f of ["test-run.mjs", "finished.mjs", "changed.mjs"]) put(`tools/${f}`, read(`tools/${f}`));
    put("tools/test-weights.json", "{}");
    put("bin/npx", "#!/bin/bash\n", 0o755); // the types
    for (const [f, s] of Object.entries(files)) put(`tests/${f}.test.mjs`, s);
    breakIt(put);
    execFileSync("git", ["init", "-q"], { cwd: dir });
    execFileSync("git", ["add", "tests"], { cwd: dir });
    const env = { ...process.env, PATH: `${path.join(dir, "bin")}:${process.env.PATH}`, TIMES: path.join(dir, "times.txt"), GITHUB_OUTPUT: "", GITHUB_STEP_SUMMARY: "" };
    delete env.NODE_TEST_CONTEXT; delete env.IVALDI_FINISHED;
    const script = read(".github/workflows/test.yml").split("- name: Types and light tests\n")[1].split(/^  (?=\S)/m)[0].split("run: |\n")[1].replace(/^ {10}/gm, "");
    const r = spawnSync("bash", ["-e", "-c", script], { cwd: dir, env, encoding: "utf8" });
    const times = fs.existsSync(env.TIMES) ? fs.readFileSync(env.TIMES, "utf8").trim().split("\n").map((l) => l.split(" ")).map(([name, from, to]) => ({ name, from: +from, to: +to })) : [];
    return { status: r.status, said: r.stdout + r.stderr, times };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
/** A test file that takes 0.4 s and writes down when. */
const slow = (name, more = "") => `import { test } from "node:test";\nimport fs from "node:fs";\nconst from = Date.now();\ntest("${name}", async () => { await new Promise((ok) => setTimeout(ok, 400)); fs.appendFileSync(process.env.TIMES, \`${name} \${from} \${Date.now()}\\n\`); });\n// ${more}\n`;

test("in the quick job a file that holds a stopwatch is never beside another, and every light file runs once", () => {
  const { status, said, times } = quickly({ a: slow("a"), b: slow("b", STOPWATCH), c: slow("c"), d: slow("d", STOPWATCH), e: slow("e") });
  assert.equal(status, 0, said);
  assert.deepEqual(times.map((t) => t.name).sort(), ["a", "b", "c", "d", "e"]);
  for (const t of times.filter((x) => "bd".includes(x.name))) for (const o of times) if (o !== t) assert.ok(o.to <= t.from || o.from >= t.to, `${t.name} ran beside ${o.name}`);
  assert.match(said, /ran these 5 light test files to the end[^]*each light test file ran once/);
});

test("the quick job is red when either part is, for a skip in either, and for a file that nobody ran or that ran twice", () => {
  const red = 'import { test } from "node:test";\ntest("red", () => { throw new Error("no"); });\n', skipped = (why) => red.replace('"red",', `"red", ${JSON.stringify({ skip: why })},`), skip = skipped("no reason"), timed = `// ${STOPWATCH}\n`;
  const half = red.replace('() => { throw new Error("no"); }', "() => new Promise((ok) => { setTimeout(() => process.exit(0), 50); setTimeout(ok, 5000); })");
  const good = { a: ok, b: ok + timed };
  // One after another would take a while: each of these is a whole run of the script.
  for (const [why, files, says, breakIt] of [
    ["a red file beside others", { ...good, c: red }, /✖ red/],
    ["a red file that goes alone", { ...good, c: red + timed }, /✖ red/],
    ["a skip beside others", { ...good, c: skip }, /A skip that is not the design agent folder/],
    ["a skip that goes alone", { ...good, c: skip + timed }, /A skip that is not the design agent folder/],
    ["a skip inside another test", { ...good, c: skip.replace('test("red"', 'test("outer", (t) => t.test("red"').replace("; });", "; }));") }, /A skip that is not the design agent folder/],
    ["a skip after a character that does not print", { ...good, c: 'console.log("\\0");\n' + skip }, /A skip that is not the design agent folder/],
    ["a skip that only has the folder in its name", { ...good, c: skip.replaceAll('"red"', '"design agent folder check"') }, /A skip that is not the design agent folder/],
    ["one that stops half way", { ...good, c: half + timed }, /no job finished tests\/c\.test\.mjs/],
    ["one in neither part", good, /no job finished tests\/b\.test\.mjs/, (put) => put("tools/changed.mjs", read("tools/changed.mjs").replace("alone: light.filter(timed)", 'alone: ["tests/a.test.mjs"]').replace("beside: light.filter((f) => !timed(f))", 'beside: []'))],
    ["one in both", good, /more than one job ran tests\/b\.test\.mjs/, (put) => put("tools/changed.mjs", read("tools/changed.mjs").replace("beside: light.filter((f) => !timed(f))", "beside: light"))],
  ]) {
    const r = quickly(files, breakIt);
    assert.notEqual(r.status, 0, why);
    assert.match(r.said, says, why);
    assert.match(r.said, /✔ ok/, `${why}: the other files still ran`);
  }
  // A design agent skip is the one a runner may have.
  assert.equal(quickly({ ...good, c: skipped("The design agent folder is not at /x") }).status, 0);
});

test("a test job is green only when its run ended well and at least one test passed", () => {
  const step = read(".github/workflows/test.yml").split("- name: Test suite\n")[1].split(/^      - /m)[0], script = step.split("run: |\n")[1].replace(/^ {10}/gm, "");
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
    assert.equal(ends("  ﹣ other (0.4ms) # no reason\n✔ outer\nRESULT passed 12, failed 0, skipped 1", 2), 1, "one inside another test");
    assert.equal(ends("﹣ the design agent folder check (0.4ms) # no reason\nRESULT passed 12, failed 0, skipped 1", 2), 1, "one that only has the folder in its name");
    assert.equal(ends("RESULT passed 0, failed 0, skipped 0", 1), 1, "no test ran");
    assert.equal(ends("RESULT passed 0, failed 0, skipped 0", 0), 1, "no test ran, whatever the run said");
    assert.equal(ends("RESULT passed 12, failed 1, skipped 0", 1), 1);
    assert.equal(ends("RESULT passed 12, failed 0, skipped 0", 1), 1, "a run that ended badly with nothing counted");
    assert.equal(ends("cut off", 0), 1);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("Windows: every job on a Windows machine is skipped for documents, drafts, a change it cannot feel and what the merge run passed only", () => {
  const yml = read(".github/workflows/windows-desktop.yml");
  assert.match(yml, /types: \[opened, synchronize, reopened, ready_for_review, labeled\]/, "marking a draft ready starts it");
  assert.match(yml, /DRAFT: \$\{\{ github\.event\.pull_request\.draft \}\}\n\s+FULL: \$\{\{ contains\(github\.event\.pull_request\.labels\.\*\.name, 'full'\) \}\}\n\s+run: node tools\/changed\.mjs\n/);
  const jobs = yml.split(/^jobs:\n/m)[1].split(/^(?=  [\w-]+:\n)/m).filter((j) => j.includes("runs-on: windows"));
  // Main skips these three by name when the merge run passed them (step GP3f): a job added, renamed or given another name on the page changes WINDOWS_JOBS too.
  assert.deepEqual(jobs.map((j) => j.match(/^  ([\w-]+):/)[1]), WINDOWS_JOBS);
  for (const j of jobs) assert.doesNotMatch(j, /^    (name|strategy):/m, "GitHub shows the job under its own name");
  const pick = yml.split(/^jobs:\n/m)[1].split(/^  package:\n/m)[0];
  assert.match(yml.split(/^jobs:/m)[0], /permissions:\n  contents: read\nconcurrency/, "only the pick job may read runs");
  assert.match(pick, /permissions:\n      contents: read\n      actions: read\n/);
  assert.equal(yml.match(/actions: read/g).length, 1);
  assert.match(pick, /GH_TOKEN: \$\{\{ github\.token \}\}\n\s+INSTALLER: &installer ivaldi-installer-[0-9a-f]{40}\n/);
  // The key it looks for is the key the jobs restore and save under.
  assert.equal(yml.match(/^ +key: (.*)$/gm).filter((k) => k.endsWith("key: *installer")).length, 2);
  assert.ok(pick.includes(`ivaldi-installer-${yml.match(/BEFORE: (\w+)/)[1]}\n`), "the commit people have");
  // Which jobs start, by the workflow's own words: main's copy gone starts the build that saves it, and update after it.
  const starts = (j, windows, run = "all") => new Function("needs", "cancelled", `return ${j.match(/\n    if: \$\{\{ (.*) \}\}\n/)[1]}`)({ pick: { outputs: { run, windows } } }, () => false);
  for (const [windows, want] of [["yes", [true, true]], [undefined, [true, true]], ["", [true, true]], ["save", [false, true]], ["passed", [false, false]], ["no", [false, false]]]) assert.deepEqual(jobs.slice(0, 2).map((j) => starts(j, windows)), want, String(windows));
  for (const run of ["docs", "quick"]) assert.deepEqual(jobs.slice(0, 2).map((j) => starts(j, "yes", run)), [false, false], run);
  // It tests what this very run built: by name, with no other run named.
  const update = jobs.find((j) => j.startsWith("  update:")), taken = update.match(/uses: actions\/download-artifact@\S+.*\n        with:\n((?: {10}.*\n)+)/)[1];
  assert.equal(taken, "          name: update-test-installers\n          path: out\n");
  assert.match(jobs.find((j) => j.startsWith("  update-build:")), /upload-artifact@.*\n        with:\n          name: update-test-installers\n/);
  // The update test needs its build, so it is skipped with it.
  assert.match(jobs.find((j) => j.startsWith("  update:")), /^  update:\n    needs: update-build\n    runs-on/);
  for (const j of jobs.filter((j) => !j.startsWith("  update:"))) assert.ok(j.includes("needs: pick\n    if: ${{ !cancelled() && needs.pick.outputs.run != 'docs' && needs.pick.outputs.run != 'quick' && needs.pick.outputs.windows != 'no' && needs.pick.outputs.windows != 'passed'"), j.split("\n")[0]);
});

test("Windows on main: skipped only when the merge run passed all three jobs on that exact commit, and main still has the installer people have", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-windows-")), out = path.join(dir, "out.txt"), sum = path.join(dir, "sum.txt");
  const three = ["package", "update-build", "update"].map((name) => ({ name, status: "completed", conclusion: "success" }));
  const key = "ivaldi-installer-abc", main = { key, ref: "refs/heads/main" };
  try {
    /** What pick says when GitHub answers so; an answer that is a text goes out as it is, and null is no answer. */
    const pick = ({ runs = [{ id: 7, event: "merge_group", head_sha: "abc" }], jobs = three, caches = [main], env = {} } = {}) => {
      const text = (key, x) => (x === null ? "exit 1" : `cat <<'END'\n${typeof x === "string" ? x : JSON.stringify({ [key]: x })}\nEND`);
      fs.writeFileSync(path.join(dir, "gh"), `#!/bin/bash
case "$2" in
  "repos/o/r/actions/workflows/windows-desktop.yml/runs?event=merge_group&head_sha=abc") ${text("workflow_runs", runs)}
;;
  "repos/o/r/actions/runs/7/jobs?per_page=100") ${text("jobs", jobs)}
;;
  "repos/o/r/actions/caches?ref=refs/heads/main&key=${key}") ${text("actions_caches", caches)}
;;
  *) echo "asked for $2" >&2; exit 1;;
esac
`, { mode: 0o755 });
      for (const f of [out, sum]) fs.rmSync(f, { force: true });
      const r = spawnSync(process.execPath, ["tools/changed.mjs"], { cwd: ROOT, encoding: "utf8", env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, GITHUB_EVENT_NAME: "push", GITHUB_SHA: "abc", GITHUB_REPOSITORY: "o/r",
        GITHUB_SERVER_URL: "https://github.example", GH_TOKEN: "t", INSTALLER: key, DRAFT: "", FULL: "false", GITHUB_OUTPUT: out, GITHUB_STEP_SUMMARY: sum, ...env } });
      assert.equal(r.status, 0, r.stderr);
      return { windows: fs.readFileSync(out, "utf8").match(/^windows=(.*)$/m)[1], sum: fs.existsSync(sum) ? fs.readFileSync(sum, "utf8") : "" };
    };
    const skipped = pick();
    assert.equal(skipped.windows, "passed");
    assert.match(skipped.sum, /ivaldi-cad-windows-x64-setup and ivaldi-cad-test-windows-x64-setup.*https:\/\/github\.example\/o\/r\/actions\/runs\/7\b/, "the page says which run holds the installers");
    for (const [i, { name }] of three.entries()) {
      for (const bad of [{ conclusion: "failure" }, { conclusion: "cancelled" }, { conclusion: "skipped" }, { conclusion: "timed_out" }, { status: "in_progress", conclusion: null }]) assert.equal(pick({ jobs: three.with(i, { name, ...bad }) }).windows, "yes", `${name} ${bad.conclusion}`);
      assert.equal(pick({ jobs: three.toSpliced(i, 1) }).windows, "yes", `no ${name}`);
      assert.equal(pick({ jobs: [...three, { name, conclusion: "failure" }] }).windows, "yes", `a second ${name}, red`);
    }
    for (const runs of [[], [{ id: 7, event: "merge_group", head_sha: "def" }], [{ id: 7, event: "pull_request", head_sha: "abc" }]]) assert.equal(pick({ runs }).windows, "yes", "no merge run of this commit");
    // No answer, one cut off, and one that is something else.
    for (const what of ["runs", "jobs", "caches"]) for (const answer of [null, "", '{"jobs":[{"name":"pack', "{}", "<html>"]) assert.equal(pick({ [what]: answer }).windows, "yes", `${what}: ${answer}`);
    // GitHub finds a cache by the start of its key.
    for (const caches of [[], [{ ...main, ref: "refs/heads/gh-readonly-queue/main/pr-1-a" }], [{ ...main, key: `${key}d` }]]) {
      const r = pick({ caches });
      assert.equal(r.windows, "save", "main's copy is gone");
      assert.match(r.sum, /actions\/runs\/7\b/);
    }
    for (const env of [{ GITHUB_EVENT_NAME: "workflow_dispatch" }, { GITHUB_EVENT_NAME: "merge_group" }, { FULL: "true" }, { GH_TOKEN: "" }]) assert.equal(pick({ env }).windows, "yes", JSON.stringify(env));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("a change Windows can feel starts its jobs on a pull request, and so does anything not known; the line and main always do", () => {
  const pull = (...files) => needsWindows({ event: "pull_request", files });
  for (const f of ["packages/core/src/bed.ts", "packages/app/src/next/next.css", "packages/server/test/journal.test.ts", "tests/roadmap.test.mjs", "tools/test-weights.json", "PLAN.md"]) {
    assert.equal(pull(f), false, f);
    assert.equal(pull(f, "packages/desktop/start.mjs"), true);
    for (const event of ["merge_group", "push", "workflow_dispatch", undefined]) assert.equal(needsWindows({ event, files: [f] }), true, `${f} on ${event}`);
    assert.equal(needsWindows({ event: "pull_request", full: true, files: [f] }), true);
  }
  for (const f of ["packages/server/src/modeller.ts", "package-lock.json", "package.json", "packages/core/package.json", ".github/workflows/windows-desktop.yml", "tools/changed.mjs", "tools/setup-cloud.sh", "tools/fonts/SHA256SUMS", "THIRD_PARTY.md", "packages/app/src/index.html", "packages/new/src/a.ts", "new-thing"]) assert.equal(pull(f), true, f);
  assert.equal(needsWindows({ event: "pull_request", files: undefined }), true);
  assert.equal(needsWindows({ event: "pull_request", files: [] }), true);
  // packages/desktop, what the workflow names, what packages/desktop names outside its comments, and what all of those import.
  const files = execFileSync("git", ["ls-files", "-z"], { cwd: ROOT, encoding: "utf8" }).split("\0").filter(Boolean);
  const named = (text) => files.filter((f) => /[\\/]/.test(f) && text.replaceAll("\\", "/").includes(f));
  const desktop = files.filter((f) => f.startsWith("packages/desktop/")), start = [...desktop, ...named(read(".github/workflows/windows-desktop.yml"))];
  assert.ok(["tests/desktop-update.test.mjs", "tests/desktop-settings.test.mjs"].every((f) => start.includes(f)));
  const code = [...new Set([...start, ...desktop.filter((f) => !f.endsWith(".md")).flatMap((f) => named(read(f).replace(/^\s*(\/\/|\*|#|;).*$/gm, "")))])];
  assert.ok(code.includes("tests/desktop-launch.test.mjs") && code.includes("tools/shop-files.ts"));
  const reached = [...code, ...code.filter((f) => /^(packages\/desktop|tests)\/.*\.mjs$/.test(f)).flatMap((f) => importsOf(f, read(f))).filter((f) => files.includes(f))];
  assert.ok(["packages/server/src/journal.ts", "packages/app/build.mjs", "packages/core/src/index.ts"].every((f) => reached.includes(f)));
  assert.deepEqual([...new Set(reached)].filter((f) => !isFeltOnWindows(f)), []);
  // The Windows jobs build the app: what build.mjs opens by name. And render.ts picks the browser: Edge, in the installed program.
  const opened = [...read("packages/app/build.mjs").matchAll(/"([\w./-]+\.\w+)"/g)].flatMap(([, f]) => [`packages/app/${f}`, `packages/app/src/${f}`, `tools/fonts/${f}`]).filter((f) => files.includes(f));
  assert.ok(["main.tsx", "worker.ts", "index.html", "style.css", "favicon.svg"].every((f) => opened.includes(`packages/app/src/${f}`)), opened.join(", "));
  assert.deepEqual([...opened, "packages/drawings/src/render.ts"].filter((f) => !isFeltOnWindows(f)), []);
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
