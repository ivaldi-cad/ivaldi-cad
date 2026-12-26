// The test run itself (tools/test.mjs). One full run on 8 Dec 2026 ended
// "passed 330, failed 3" and the rerun of the same files passed 333 of 333.
// Nothing was edited during that run but a line appended to DECISIONS.md, so
// the run was slow, not wrong: it took about 4 minutes against the usual 3.
// Many tests give themselves no time limit and so get the run's own default.
// On a quiet machine some of them already take up to a minute (the king's
// cover, the app opening every design), and with every core busy the app test
// took 137 s, past the old 120 s default. A test that is only slow must not
// fail; the default is there to stop a hang.
//
// 13 Dec 2026: node (the cloud's) applies --test-timeout to each whole test
// file, never to one test inside it, so the 10 minutes were each file's,
// shared by all its tests. (Node 26 limits each test instead; the limits below
// hold either way.) The first full run in the cloud cut off two render files at 10
// minutes with every test in them passing. Each file now runs under at least
// the sum of its tests' own limits, plus 10 minutes for those that set none.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { BROWSER, HANG, NO_PAGE, QUIET_GAIN, brief, fileLimit, isQuiet, machineLost, ranOnce, runsOf, shardFiles, tally } from "../tools/test-run.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const runner = fs.readFileSync(path.join(ROOT, "tools/test.mjs"), "utf8");

const testFiles = () => {
  const out = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name === "node_modules" || e.name.startsWith(".")) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.test\.(mjs|ts)$/.test(e.name)) out.push(path.relative(ROOT, p));
    }
  };
  walk(path.join(ROOT, "tests"));
  walk(path.join(ROOT, "packages"));
  return out;
};
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

// 13 Dec 2026, Dave's PC: node 26 applies --test-timeout to each test that sets no limit of its own, not to the whole
// file, and the test that held node to the older way failed there. The run's limits are sound either way: a file gets
// at least the sum of its tests' own limits, and 10 minutes for those that set none, so no healthy test is cut off
// whichever way node counts, and a hang still ends.
test("the run's limits hold whichever way node applies --test-timeout: to each whole file (older node) or to each test (node 26)", () => {
  // 13 Dec 2026, the first full run in the cloud: two render files whose
  // renders each take 2 to 4 minutes on the processor were cut off at the
  // 10 minute limit with every test in them still passing.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-limit-"));
  try {
    const nap = "const nap = (ms) => new Promise((r) => setTimeout(r, ms));";
    const two = path.join(dir, "two.test.mjs"), plain = path.join(dir, "plain.test.mjs"), hang = path.join(dir, "hang.test.mjs");
    const twoSource = `import { test } from "node:test"; ${nap}\ntest("a", { timeout: 5000 }, () => nap(1500));\ntest("b", { timeout: 5000 }, () => nap(1500));\n`;
    fs.writeFileSync(two, twoSource);
    fs.writeFileSync(plain, `import { test } from "node:test"; ${nap}\ntest("a", () => nap(1500));\n`);
    fs.writeFileSync(hang, `import { test } from "node:test";\ntest("hang", () => new Promise(() => { setInterval(() => {}, 1000); }));\n`);
    // Started as plain programs, not as children of this test run (which would report to it).
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    const run = (limit, file) => spawnSync(process.execPath, ["--test", `--test-timeout=${limit}`, file], { encoding: "utf8", env, timeout: 60000 });
    // Which way this node counts: two 1.5 s tests that allow themselves 5 s each, in a file run with a 2 s limit.
    const whole = run(2000, two);
    const perFile = /test timed out after 2000ms/.test(whole.stdout);
    if (!perFile) {
      assert.equal(whole.status, 0, `node limits each test: two 1.5 s tests that allow 5 s each must pass\n${whole.stdout}`);
      const each = run(1000, plain);
      assert.match(each.stdout, /test timed out after 1000ms/, `node limits each test: a 1.5 s test that sets no limit is cut off at 1 s\n${each.stdout}`);
    }
    // Either way, the limit the run gives a file never cuts off its healthy tests,
    const ok = run(fileLimit(twoSource), two);
    assert.equal(ok.status, 0, `${perFile ? "per file" : "per test"}: two healthy tests under the run's limit for their file were cut off\n${ok.stdout}`);
    // and a hang still ends.
    // (Read from the spec reporter, as the full run reads its files: node 22 prints TAP, not that, when piped. Its timer keeps the child alive after the cut, so the child is stopped at 8 s and the cut read from its line.)
    const stuck = spawnSync(process.execPath, ["--test", "--test-reporter=spec", "--test-timeout=2000", hang], { encoding: "utf8", env, timeout: 8000 });
    // The line names the test where node limits each test, and the file where it limits each whole file.
    const cut = Number(/\u2716 (?:hang|\S+hang\.test\.mjs) \((\d+)/.exec(stuck.stdout)?.[1]);
    assert.ok(cut >= 2000 && cut < 5000, `${perFile ? "per file" : "per test"}: a hang did not end at the 2 s limit\n${stuck.stdout}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("every test file has time for all its tests: their own limits one after another, and 10 minutes for those that set none", () => {
  const files = testFiles();
  const runs = runsOf(files, read);
  assert.deepEqual(runs.flatMap((r) => r.files).sort(), [...files].sort(), "every test file runs, once");
  for (const r of runs) for (const f of r.files) {
    assert.ok(r.limit >= fileLimit(read(f)), `${f} may take ${fileLimit(read(f)) / 60000} min by its own tests' limits but runs under ${r.limit / 60000} min`);
  }
  const long = files.find((f) => f.endsWith("case-goods-render.test.ts"));
  assert.ok(long && fileLimit(read(long)) > HANG, "the case goods renders, several at 9 minutes each, need more than 10 minutes");
});

test("a hang still ends the run: a file whose tests set no limit of their own runs under 10 minutes, and every run has a limit", () => {
  const runs = runsOf(testFiles(), read);
  for (const r of runs) assert.ok(Number.isFinite(r.limit) && r.limit >= HANG, `a run with no limit, or under 10 minutes: ${r.limit}`);
  const plain = runs.find((r) => r.files.some((f) => !/\{\s*timeout:/.test(read(f))));
  assert.equal(plain?.limit, HANG, "files whose tests set no limit of their own get more than 10 minutes");
  assert.equal(HANG, 600000, "10 minutes: the app test alone took 137 s with every core busy (8 Dec 2026)");
  assert.match(runner, /runsOf\(files/, "tools/test.mjs runs the files by runsOf");
  assert.match(runner, /--test-timeout=\$\{run\.limit\}/, "each run under its own limit");
});

test("the counts add up across runs, and a file cut off on time counts once, as failed, never as an empty file", () => {
  const first = [
    "\u2714 tests/a.test.mjs (5.1ms)",
    "\u2714 a test that passed (1.0ms)",
    "\u2139 tests 3", "\u2139 pass 2", "\u2139 fail 0", "\u2139 cancelled 0", "\u2139 skipped 0", "\u2139 todo 0", "",
  ].join("\n");
  const second = [
    "\u2714 a slow test that passed (300000.0ms)",
    "\u2716 packages/render/test/slow.test.ts (3480006.1ms)",
    "\u2139 tests 2", "\u2139 pass 1", "\u2139 fail 0", "\u2139 cancelled 1", "\u2139 skipped 0", "\u2139 todo 1", "",
    "\u2716 failing tests:", "", "\u2716 packages/render/test/slow.test.ts (3480006.1ms)", "  'test timed out after 3480000ms'", "",
  ].join("\n");
  const t = tally([first, second], ["tests/a.test.mjs", "packages/render/test/slow.test.ts"]);
  // Failed: the file cut off on time, once, and the empty file. (The old count read the
  // cut-off file's line as an empty file too: failed 3, passed 1.)
  assert.deepEqual(t, { passed: 2, failed: 2, skipped: 1, empty: ["tests/a.test.mjs"] });
  assert.ok(Number.isNaN(tally(["no counts here"], []).passed), "counts that cannot be read are not a number, so the run refuses");
  assert.match(runner, /tally\(out, files\)/, "tools/test.mjs counts with tally");
});

test("a run keeps the laptop usable: a few test files at a time, one full run at a time on this computer, its temporary files removed (9 Dec 2026)", () => {
  // Three full runs at once (the main folder and two helpers' worktrees), each with one test
  // file per processor thread, used about 7 GB of the laptop's 16 and slowed it to a crawl.
  assert.match(runner, /--test-concurrency=\$\{run\.quiet \? QUIET : CONCURRENCY\}/, "the run limits how many test files go at once");
  const m = runner.match(/IVALDI_TEST_CONCURRENCY[^\n]*\|\| (\d+)\)/);
  assert.ok(m && Number(m[1]) >= 1 && Number(m[1]) <= 4, "a few test files at a time by default, not one per processor thread");
  assert.match(runner, /await waitForTurn\(\)/, "a second full run waits for the first");
  assert.match(runner, /TEMP: runTmp, TMP: runTmp, TMPDIR: runTmp/, "tests write temporary files to the run's own folder");
  assert.match(runner, /process\.on\("exit", tidy\)/, "the folder and the turn are given back when the run ends");
});

test("the browser app test files get 30 minutes: on a 2 core runner their 60 tests take over 10", () => {
  const files = ["packages/app/test/app.browser.test.ts", "packages/core/test/part.test.ts"];
  const runs = runsOf(files, () => "");
  assert.equal(BROWSER, 1_800_000);
  assert.equal(runs.find((r) => r.files.includes(files[0])).limit, BROWSER);
  assert.equal(runs.find((r) => r.files.includes(files[1])).limit, HANG);
});

test("the 8 CI jobs together run every test file once, and none takes much longer than the heaviest file or the mean (14 Dec 2026)", () => {
  const weights = JSON.parse(fs.readFileSync(path.join(ROOT, "tools/test-weights.json"), "utf8"));
  const files = [...Object.keys(weights), "tests/new-file-not-yet-weighed.test.mjs"];
  const jobs = Array.from({ length: 8 }, (_, i) => shardFiles(files, i + 1, 8, weights));
  assert.deepEqual(jobs.flat().sort(), [...files].sort(), "every file lands in exactly one job");
  const load = jobs.map((j, i) => j.reduce((a, f) => a + (weights[f] ?? 3), 0) + (i === 7 ? 5 : 0));
  // GitHub's jobs count the files that go side by side for what they take there.
  const real = testFiles().map((f) => f.replaceAll("\\", "/")), quiet = (f) => isQuiet(f, read(f)), cost = (f) => weights[f] ?? 3, sum = (l) => l.reduce((a, f) => a + cost(f), 0);
  const dealt = (n) => Array.from({ length: n }, (_, i) => shardFiles(real, i + 1, n, weights, 5, quiet)), beside = dealt(8);
  assert.deepEqual(beside.flat().sort(), [...real].sort(), "every file lands in exactly one job, quiet ones too");
  // Eight in place of six (step GP3f): the same files, each once, and one left out is named.
  assert.deepEqual(beside.flat().sort(), dealt(6).flat().sort(), "over eight jobs the same files as over six");
  assert.equal(ranOnce(real, beside), "");
  assert.equal(ranOnce(real, [beside[0].slice(1), ...beside.slice(1)]), `no job finished ${beside[0][0]}`);
  const took = beside.map((j) => { const q = j.filter(quiet), longest = Math.max(0, ...q.map(cost)); return sum(j.filter((f) => !quiet(f))) + longest + (sum(q) - longest) / QUIET_GAIN; });
  assert.ok(Math.max(...took) - Math.min(...took) < 60, `jobs are balanced: ${took.map(Math.round).join(", ")}`);
  // The heaviest quiet file goes beside little, or it nears the limit of a file; and no job gets two of the heaviest.
  const at = (f) => beside.find((j) => j.includes(f)), heaviest = real.filter(quiet).sort((a, b) => cost(b) - cost(a)).slice(0, 3);
  assert.ok(sum(at(heaviest[0]).filter(quiet)) < 1.2 * cost(heaviest[0]), `${heaviest[0]} has little beside it: ${at(heaviest[0]).filter(quiet).length} quiet files`);
  assert.equal(new Set(heaviest.map(at)).size, 3, `the heaviest quiet files each go to a job of their own: ${heaviest.join(", ")}`);
  const mean = load.reduce((a, b) => a + b, 0) / 8;
  assert.ok(Math.max(...load) <= Math.max(...Object.values(weights) , mean) * 1.15 + 60, `jobs are balanced: ${load.join(", ")}`);
  assert.match(runner, /shardFiles\(files, shard\[0\], shard\[1\], weights, undefined, QUIET > CONCURRENCY \? \(f\) => isQuiet\(f, read\(f\)\) : undefined\)/, "tools/test.mjs deals files out by weight, and knows which go side by side");
});

test("only a file that names no page, clock, timer or time limit goes beside others, and doubt keeps it alone", () => {
  const ok = 'import { test } from "node:test";\ntest("a", () => {});\n';
  assert.equal(isQuiet("tests/a.test.mjs", ok), true);
  for (const word of ['import { chromium } from "playwright"', "Date.now()", "performance.now()", "process.hrtime()", "setTimeout(f, 1)", "setInterval(f, 1)", "{ timeout: 5000 }", "// draws in a browser", "// a time limit of 5 s", 'from "node:timers/promises"', "await delay(5)", "renderCover(d)", "// Blender", "await openStep(bytes, name)", "await readAll(steps)", 'import { stepText } from "../../brep/test/outside-files.ts"', '"ISO-10303-21;"']) assert.equal(isQuiet("tests/a.test.mjs", `${ok}${word}\n`), false, word);
  assert.equal(isQuiet("packages/app/test/a.browser.test.ts", ok), false);
  const runs = runsOf(testFiles(), read), quiet = runs.filter((r) => r.quiet).flatMap((r) => r.files);
  assert.equal(runs.filter((r) => r.quiet).length, 1);
  assert.deepEqual(quiet.filter((f) => /\.browser\.|packages\/render\//.test(f)), []);
  for (const f of ["packages/mcp/test/progress.test.ts", "tests/speed-limits.test.ts", "tests/modelled-part-speed.test.ts", "packages/server/test/modeller.test.ts"]) assert.ok(!quiet.includes(path.normalize(f)), `${f} holds a time limit`);
  // The program gives up on a STEP file after 10 s, and these open one: by the command, through the connector and in a whole design.
  for (const f of ["packages/cli/test/open-commands.test.ts", "packages/mcp/test/open-commands.test.ts", "packages/server/test/bought-parts.test.ts"]) assert.ok(!quiet.includes(path.normalize(f)), `${f} opens a STEP file`);
  // One that draws a page with no word of it finds no browser there, and the path it fails on says what to do.
  assert.match(runner, /run\.quiet && \{ PLAYWRIGHT_BROWSERS_PATH: NO_PAGE \}/);
  const r = spawnSync(process.execPath, ["-e", "require('playwright').chromium.launch().then(() => process.exit(3), (e) => { console.log(e.message); })"], { cwd: ROOT, env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: NO_PAGE }, encoding: "utf8" });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /this-test-file-draws-a-page/);
});

test("brief: keeps counts, failures and skips, drops passes and stack frames", () => {
  const spec = ["✔ fine (1ms)", "✖ bad (2ms)", "﹣ parked (0ms) # why", "ℹ tests 3", "ℹ suites 0", "ℹ pass 1", "ℹ fail 1", "ℹ skipped 1", "", "✖ failing tests:", "", "✖ bad (2ms)", "  AssertionError: 1 !== 2", "      at Test.run (node:x:1:1)"].join("\n");
  const out = brief(spec);
  assert.match(out, /✖ bad/);
  assert.match(out, /﹣ parked/);
  assert.match(out, /ℹ fail 1/);
  assert.match(out, /AssertionError/);
  assert.doesNotMatch(out, /fine|ℹ suites|at Test\.run/);
});

// GitHub's own words, from the two jobs it cut off on 24 Dec 2026 (runs 51677936855 and 51686957169) and one whole machine that went.
const SHUT = "##[error]The runner has received a shutdown signal. This can happen when the runner service is stopped, or a manually started runner is canceled.";
const GONE = "The hosted runner lost communication with the server. Anything in your workflow that terminates the runner process, starves it for CPU/Memory, or blocks its network access can cause this error.";
const logOf = (...lines) => lines.map((l) => `2026-12-24T23:59:59.1234567Z ${l}\n`).join("");

test("a lost machine: GitHub shut it down before the tests ended, or it is gone and only GitHub's note is left", () => {
  const job = (log, over = {}) => machineLost({ conclusion: "failure", log, notes: ["Process completed with exit code 143."], ...over });
  const end = [SHUT, "##[error]Process completed with exit code 143."];
  assert.equal(job(logOf("✔ a (1ms)", ...end)), true);
  assert.equal(job(logOf("npm ci", ...end)), true, "before the first test");
  assert.equal(job(logOf("✔ a (1ms)", SHUT, "✖ b (3ms)")), true, "a test the shutdown itself stopped");
  assert.equal(job("", { notes: [GONE] }), true, "no steps and no log");
  // An answer, or any other reason, is red and is never run again.
  assert.equal(job(logOf("✖ a (1ms)", ...end)), false, "a test had failed");
  assert.equal(job(logOf("  ✖ a (1ms)", ...end)), false, "a test inside a test had failed");
  assert.equal(job(logOf("TYPE CHECK FAILED (tsconfig.json)", ...end)), false);
  assert.equal(job(logOf("RESULT passed 3, failed 0, skipped 0", ...end)), false, "the run had ended");
  assert.equal(job(logOf("RESULT passed 3, failed 1, skipped 0", "##[error]Process completed with exit code 1.")), false);
  assert.equal(job(logOf("no RESULT line: the run did not finish", "##[error]Process completed with exit code 1.")), false, "our own runner crashed");
  assert.equal(job(logOf("##[error]Process completed with exit code 143.")), false, "143 alone: something of ours stopped it");
  assert.equal(job(logOf(`✔ it prints ${SHUT} (1ms)`)), false, "a test that prints the words");
  assert.equal(job(logOf("✔ a (1ms)", "##[error]The operation was canceled."), { conclusion: "cancelled", notes: ["The job has exceeded the maximum execution time of 1h0m0s"] }), false, "a time limit");
  for (const conclusion of ["cancelled", "timed_out", "skipped", "success", null]) assert.equal(job(logOf(...end), { conclusion }), false, String(conclusion));
  assert.equal(job(""), false, "no log and no note");
});

test("the job's own script stopped from outside with SIGTERM leaves no RESULT and is a lost machine; its npm stopped alone is not", async () => {
  const script = fs.readFileSync(path.join(ROOT, ".github/workflows/test.yml"), "utf8").replaceAll("\r\n", "\n").split("- name: Test suite\n")[1].split(/^      - /m)[0].split("run: |\n")[1].replace(/^ {10}/gm, "");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-lost-"));
  try {
    // An npm that passes one test, says who it is and never ends.
    fs.writeFileSync(path.join(dir, "npm"), "#!/bin/bash\necho '✔ a (1ms)'\necho \"pid $$\"\nexec sleep 60\n", { mode: 0o755 });
    const stop = (whole) => new Promise((resolve, reject) => {
      const child = spawn("bash", ["-e", "-c", script], { cwd: dir, env: { ...process.env, PATH: `${dir}:${process.env.PATH}` } });
      let said = "", npm;
      child.on("error", reject);
      child.stdout.on("data", (d) => {
        said += d;
        if (npm || !(npm = Number(said.match(/^pid (\d+)\n/m)?.[1]))) return;
        if (whole) child.kill("SIGTERM");
        process.kill(npm, "SIGTERM");
      });
      child.on("close", (code, signal) => resolve({ code: signal ? 128 + os.constants.signals[signal] : code, said }));
    });
    // GitHub's runner says it was shut down, then how its child ended.
    const log = ({ code, said }, ...first) => logOf(...said.trim().split("\n"), ...first, `##[error]Process completed with exit code ${code}.`);
    const shut = await stop(true);
    assert.equal(shut.code, 143);
    assert.doesNotMatch(shut.said, /RESULT/);
    assert.equal(machineLost({ conclusion: "failure", log: log(shut, SHUT), notes: [] }), true);
    const crash = await stop(false);
    assert.equal(crash.code, 1);
    assert.match(crash.said, /no RESULT line: the run did not finish/);
    assert.equal(machineLost({ conclusion: "failure", log: log(crash), notes: [] }), false);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("each test file ran once: one nobody finished is named, and so is one that ran twice", () => {
  assert.equal(ranOnce(["a", "b"], [["b"], ["a"]]), "");
  assert.equal(ranOnce(["a", "b"], [["a"]]), "no job finished b");
  assert.equal(ranOnce(["a"], [["a"], ["a"]]), "more than one job ran a");
});
