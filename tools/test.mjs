// Runs every test and ends with passed, failed and skipped counts.
// Skips are failures (HANDOFF 8.3): the run exits non-zero on any skip, todo,
// cancelled or timed-out test, on a test file with no tests in it, on a type
// error, and when the counts cannot be read.
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { NO_PAGE, brief, isQuiet, runsOf, shardFiles, tally } from "./test-run.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
// A .env in the repo (see .env.example) sets this computer's own paths; real environment variables win.
try { process.loadEnvFile(path.join(ROOT, ".env")); } catch (e) { if (e.code !== "ENOENT") throw e; }

// Keep the laptop usable (9 Dec 2026, Dave). It has 16 GB that cannot be upgraded, and
// three full runs at once (the main folder and two helpers' worktrees) used about 7 GB and
// slowed it to a crawl. Left alone, node runs one test file per processor thread (11 here),
// and each can start Python (about 400 MB) or Blender (about 1 GB). So: a few test files at
// a time (IVALDI_TEST_CONCURRENCY changes it), one full run at a time on this computer, and
// each run's temporary files kept in one folder that is removed when the run ends.
const CONCURRENCY = Math.max(1, Number.parseInt(process.env.IVALDI_TEST_CONCURRENCY ?? "", 10) || 3);
// GitHub's jobs run the quiet files (tools/test-run.mjs isQuiet) more at once than the rest, which go one at a time there.
const QUIET = Math.max(1, Number.parseInt(process.env.IVALDI_QUIET_CONCURRENCY ?? "", 10) || CONCURRENCY);
const LOCK = path.join(os.tmpdir(), "ivaldi-cad-test-run.lock");
const LOCK_STALE_MS = 45 * 60 * 1000; // a full run takes minutes; a lock this old was left by a run that died
const WAIT_LIMIT_MS = 30 * 60 * 1000;

const alive = (pid) => {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; }
};
let ownLock = false;
async function waitForTurn() {
  const t0 = Date.now();
  let told = false;
  for (;;) {
    try {
      fs.writeFileSync(LOCK, JSON.stringify({ pid: process.pid, root: ROOT, since: new Date().toISOString() }), { flag: "wx" });
      ownLock = true;
      return;
    } catch (e) { if (e.code !== "EEXIST") throw e; }
    let holder = null;
    let age = 0;
    try { age = Date.now() - fs.statSync(LOCK).mtimeMs; holder = JSON.parse(fs.readFileSync(LOCK, "utf8")); } catch { /* being written, or just removed */ }
    const stale = age > LOCK_STALE_MS || (holder ? !alive(holder.pid) : age > 60000);
    if (stale) { fs.rmSync(LOCK, { force: true }); continue; }
    if (Date.now() - t0 > WAIT_LIMIT_MS) { console.log("Waited 30 minutes for the other test run; running anyway."); return; }
    if (!told) {
      console.log(`Waiting: another full test run is going on this computer (${holder?.root ?? "unknown folder"}, pid ${holder?.pid ?? "?"}). This one starts when it ends.`);
      told = true;
    }
    await new Promise((r) => setTimeout(r, 5000));
  }
}
let runTmp = null;
const tidy = () => {
  if (runTmp) { try { fs.rmSync(runTmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* a file still open: next run removes it */ } runTmp = null; }
  if (ownLock) { try { if (JSON.parse(fs.readFileSync(LOCK, "utf8")).pid === process.pid) fs.rmSync(LOCK, { force: true }); } catch { /* gone already */ } ownLock = false; }
};
process.on("exit", tidy);
// Keep the event loop free to stop the current child, even when only this runner receives the signal.
let active, stopped;
for (const [signal, code] of [["SIGINT", 130], ["SIGTERM", 143]]) {
  process.on(signal, () => {
    if (!active) process.exit(code);
    stopped ??= code;
    active.kill(signal);
  });
}

function runNode(args, env, live = false) {
  return new Promise(resolve => {
    active = execFile(process.execPath, args, { cwd: ROOT, env, maxBuffer: 64 * 2 ** 20 }, (error, stdout) => {
      active = null;
      if (stopped) process.exit(stopped); // The child is closed. Never tally an interrupted run.
      resolve({ status: error ? 1 : 0, stdout });
    });
    if (live) active.stdout.pipe(process.stdout, { end: false });
    active.stderr.pipe(process.stderr, { end: false });
  });
}

// 0. What the tests need beyond npm (Blender, the design agent folder, Python with pypdf,
// ezdxf, Pillow and the test browser): a missing one stops the run here, by name (tools/preflight.mjs). The
// design agent folder alone does not (a cloud session has no copy, 13 Dec 2026): the tests
// that read it skip and say why, and the skips fail the run below.
const { missing, agentMissing, browserMissing } = await import("./preflight.mjs");
const lacking = [...missing().filter((x) => x !== agentMissing()), browserMissing()].filter(Boolean);
if (agentMissing()) console.log(`NOT HERE (its tests skip, and skips fail this run): ${agentMissing()}\n`);
if (lacking.length) {
  console.log(`MISSING before the tests can run:\n${lacking.map((x) => `  - ${x}`).join("\n")}\n\nRESULT passed 0, failed ${lacking.length}, skipped 0`);
  process.exit(1);
}

// One full run at a time on this computer (the type check below is heavy too). Then a
// temporary folder for this run only; folders left by runs that were killed are removed.
await waitForTurn();
for (const e of ownLock ? fs.readdirSync(os.tmpdir(), { withFileTypes: true }) : []) {
  if (e.isDirectory() && e.name.startsWith("ivaldi-test-run-")) {
    try { fs.rmSync(path.join(os.tmpdir(), e.name), { recursive: true, force: true }); } catch { /* in use */ }
  }
}
runTmp = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-test-run-"));

// 1. Type check (TypeScript, strict): shared code (no DOM, no Node), the browser
// app (DOM and JSX), the local server and exact solids (Node), and the tests and tools themselves (QA M23).
// A type error counts as one failed test.
let typeErrors = false;
for (const cfg of /^(\d+)\/\1$/.test(process.env.IVALDI_SHARD ?? "1/1") ? ["tsconfig.json", "tsconfig.app.json", "tsconfig.server.json", "tsconfig.tests.json"] : []) {
  const tsc = await runNode([path.join(ROOT, "node_modules/typescript/bin/tsc"), "-p", cfg]);
  if (tsc.status !== 0) { typeErrors = true; process.stdout.write(`TYPE CHECK FAILED (${cfg})\n${tsc.stdout}\n`); }
  else console.log(`type check: clean (${cfg})`);
}

// 2. Every test file: repo rules (tests/) and each package's tests.
const files = [];
const walk = (d) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name.startsWith(".")) continue;
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.test\.(mjs|ts)$/.test(e.name)) files.push(path.relative(ROOT, p));
  }
};
walk(path.join(ROOT, "tests"));
if (fs.existsSync(path.join(ROOT, "packages"))) walk(path.join(ROOT, "packages"));

// Gerarden's shop data (goldens, job fixtures, rates) lives in a private repo
// (tools/private-data.mjs, 14 Dec 2026). Its tests are *.private.test.* files that npm run
// private:pull places here; without the pull they are simply absent. Every test in the public
// tree reads the neutral fixtures/, so nothing is skipped for want of private data.
const noPrivate = [];

const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
// IVALDI_ONLY: these test files and no others, a JSON list: the part of the suite a pull request runs before the merge line (tools/changed.mjs, step GP3c).
if (process.env.IVALDI_ONLY) files.splice(0, files.length, ...JSON.parse(process.env.IVALDI_ONLY));

// IVALDI_SHARD="2/3": run job 2 of 3, so CI can run the suite as parallel jobs (the type check runs in the last
// job only). Files are weighted by how long each took on a runner (tools/test-weights.json) and dealt out so every
// job takes about as long as the others (tools/test-run.mjs shardFiles).
const shard = (process.env.IVALDI_SHARD ?? "1/1").split("/").map(Number);
if (shard[1] > 1) {
  const weights = JSON.parse(fs.readFileSync(path.join(ROOT, "tools/test-weights.json"), "utf8"));
  files.splice(0, files.length, ...shardFiles(files, shard[0], shard[1], weights, undefined, QUIET > CONCURRENCY ? (f) => isQuiet(f, read(f)) : undefined));
}

// IVALDI_BACKUP=off: no test run ever writes to the company Drive. TEMP, TMP and TMPDIR
// point every test, and the Python and Blender they start, at this run's own folder.
// --test-timeout limits each whole test file (tools/test-run.mjs): a file whose
// tests set no limit of their own gets 10 minutes, so a hang still ends the run; a
// file whose tests do gets them all, one after another (13 Dec 2026). At 120 s a
// loaded run once failed 3 tests that pass (8 Dec 2026, tests/test-runner.test.mjs).
// Speed (13 Dec 2026): every node the run starts keeps the TypeScript it strips
// (tools/ts-cache.mjs) and the code V8 compiles (NODE_COMPILE_CACHE), in folders
// that outlast the run, so the next node and the next run reuse them. Both are
// keyed by the file's contents; entries not used for two weeks are removed.
const TS_CACHE = path.join(os.tmpdir(), "ivaldi-ts-cache");
const JS_CACHE = path.join(os.tmpdir(), "ivaldi-node-cache");
const TWO_WEEKS = 14 * 24 * 3600 * 1000;
for (const dir of [TS_CACHE, JS_CACHE]) {
  try {
    for (const e of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
      const p = path.join(e.parentPath, e.name);
      if (e.isFile() && Date.now() - Math.max(fs.statSync(p).atimeMs, fs.statSync(p).mtimeMs) > TWO_WEEKS) fs.rmSync(p, { force: true });
    }
  } catch { /* none yet */ }
}
const nodeOptions = [process.env.NODE_OPTIONS, `--import=${pathToFileURL(path.join(ROOT, "tools/ts-cache.mjs")).href}`].filter(Boolean).join(" ");
// IVALDI_TEST_BRIEF=1 (lanes): print only counts, failures and skips; the whole output goes to FULL_LOG (15 Dec 2026, less for Claude to read).
const BRIEF = process.env.IVALDI_TEST_BRIEF === "1";
const FULL_LOG = path.join(os.tmpdir(), "ivaldi-test-full.log");
if (BRIEF) { fs.writeFileSync(FULL_LOG, ""); console.log(`Brief output; the full log is ${FULL_LOG}`); }
// IVALDI_FINISHED (GitHub's test jobs): a file that gets the name of every test file node finished (tools/finished.mjs).
// The tests do not get it, nor IVALDI_ONLY: a runner that one of them starts would use them too. Each part of the run starts its own list.
const FINISHED = process.env.IVALDI_FINISHED, partList = path.join(runTmp, "finished.txt");
if (FINISHED) fs.writeFileSync(FINISHED, "");
const reporters = ["--test-reporter=spec", "--test-reporter-destination=stdout",
  ...(FINISHED ? [`--test-reporter=${pathToFileURL(path.join(ROOT, "tools/finished.mjs")).href}`, `--test-reporter-destination=${partList}`] : [])];
const out = [];
let status = 0;
for (const run of runsOf(files, read)) {
  const r = await runNode(["--test", ...reporters, `--test-timeout=${run.limit}`, `--test-concurrency=${run.quiet ? QUIET : CONCURRENCY}`, ...run.files], {
    ...process.env, IVALDI_BACKUP: "off", IVALDI_FINISHED: undefined, IVALDI_ONLY: undefined, TEMP: runTmp, TMP: runTmp, TMPDIR: runTmp, NODE_OPTIONS: nodeOptions, IVALDI_TS_CACHE: TS_CACHE, NODE_COMPILE_CACHE: JS_CACHE,
    ...(run.quiet && { PLAYWRIGHT_BROWSERS_PATH: NO_PAGE }),
  }, !BRIEF);
  if (BRIEF) { process.stdout.write(brief(r.stdout)); fs.appendFileSync(FULL_LOG, r.stdout); }
  out.push(r.stdout);
  if (FINISHED) fs.appendFileSync(FINISHED, fs.readFileSync(partList));
  if (r.status !== 0) status = r.status ?? 1;
}

// Each run ends with its own counts: they add up (a type error counts as one failed test).
const { passed, failed: testsFailed, skipped: testsSkipped, empty } = tally(out, files);
const skipped = testsSkipped + noPrivate.length;
const failed = testsFailed + (typeErrors ? 1 : 0);

if (empty.length) console.log(`\nEMPTY test files (count as failed): ${empty.join(", ")}`);
console.log(`\nRESULT passed ${passed}, failed ${failed}, skipped ${skipped}`);
// Which goldens a template rebuilds (goldens/MANIFEST.json): a release refuses until every one is (tools/release-check.mjs).
try {
  const { goldenCount, pendingGoldens } = await import("./goldens-manifest.mjs");
  const pending = pendingGoldens();
  console.log(`GOLDENS ${goldenCount()}${pending.length ? `; not yet: ${pending.map((x) => `${x.id} (${x.state})`).join(", ")}` : ""}`);
} catch { console.log("GOLDENS: goldens/MANIFEST.json could not be read"); }
// 2: only the skips are wrong. GitHub's job lets that pass when each is for the design agent folder (.github/workflows/test.yml).
const ran = status === 0 && failed === 0 && passed > 0;
process.exitCode = !ran ? 1 : skipped === 0 ? 0 : 2; // Let queued writes, including RESULT, drain before exit.
