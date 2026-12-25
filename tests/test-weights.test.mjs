// tools/test-weights.mjs writes how long each test file takes from the logs of merge runs (step GP3f). Small made-up logs, no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { newWeights, timesOf, written } from "../tools/test-weights.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const HEAD = (group, count) => `test job ${group} ran these ${count} test files to the end, each with its seconds (what tools/test-weights.json holds):`;
/** One job as GitHub keeps it: its name, and its log with a time before each line. `printed` is what its tests print. */
const job = (group, count, files, { name = `test (${group})`, printed = [] } = {}) => ({ name, conclusion: "success", log: [
  "##[group]Run npm test", ...printed, "✔ a test that passed (12ms)", "RESULT passed 1, failed 0, skipped 0",
  "##[group]Run node tools/changed.mjs ran", "env:", `  IVALDI_SHARD: ${group}/${count}`, "##[endgroup]",
  HEAD(group, Object.keys(files).length), ...Object.entries(files).map(([f, s]) => `${f} ${s}`), "Post job cleanup.", "Cleaning up orphan processes",
].map((l) => `2026-12-25T22:47:43.1832036Z ${l}\n`).join("") });
const run = (...jobs) => jobs.map((files, i) => job(i + 1, jobs.length, files));
const A = "packages/app/test/a.test.ts", B = "packages/app/test/b.test.ts", C = "packages/core/test/c.test.ts", D = "tests/d.test.mjs", NEW = "tests/new.test.mjs", GONE = "tests/gone.test.mjs";
const three = [run({ [A]: 90, [D]: 0 }, { [B]: 7, [GONE]: 5 }), run({ [A]: 10, [D]: 0 }, { [B]: 9 }), run({ [A]: 30 }, { [D]: 1 })];

test("each file gets the middle one of its real times, at least 1; one no run saw keeps its weight, one that is gone goes out", () => {
  const { weights, unseen } = newWeights(three.map(timesOf), { [GONE]: 4, [C]: 12, [A]: 1 }, [NEW, D, C, B, A]);
  // Of two times the longer: a group planned too short is the one everybody waits for.
  assert.deepEqual(weights, { [A]: 30, [B]: 9, [C]: 12, [D]: 1 });
  assert.deepEqual(unseen, [C, NEW], "it names what no run timed");
});

test("the same logs give the same file, a line for each test file, in the order of their paths", () => {
  const runs = three.map(timesOf), text = written(newWeights(runs, { [C]: 12 }, [D, C, B, A]).weights);
  assert.equal(text, `{\n "${A}": 30,\n "${B}": 9,\n "${C}": 12,\n "${D}": 1\n}\n`);
  assert.equal(written(newWeights([...runs].reverse(), JSON.parse(text), [A, B, C, D]).weights), text);
});

test("a run counts only when each of its groups is there once, whole, with at least one file", () => {
  const one = job(1, 2, { [A]: 3 }), two = job(2, 2, { [B]: 315 }), whole = [[A, 3], [B, 315]];
  assert.deepEqual([...timesOf([one, two])], whole);
  assert.deepEqual([...timesOf([{ name: "pick", conclusion: "success", log: "" }, one, { name: "test (2)", conclusion: "failure", log: "" }, job(2, 2, { [B]: 315 }, { name: "test (2) again" })])], whole, "a lost machine's second try");
  const not = (why, ...jobs) => assert.equal(timesOf(jobs), null, why);
  not("a group is missing", one);
  not("no jobs");
  not("a group twice", one, two, { ...two, name: "test (2) again" });
  not("group 9 of 2 in place of group 2", one, job(9, 2, { [B]: 4 }));
  not("a job under another group's name", one, { ...one, name: "test (2)" });
  not("two sizes of run", one, job(2, 3, { [B]: 4 }));
  not("a group with no files", one, job(2, 2, {}));
  not("a file in two groups", one, job(2, 2, { [A]: 4 }));
  not("the part before the line is one job, and not a whole run", job(1, 1, { [A]: 3 }));
  not("a time that is no whole number", one, job(2, 2, { [B]: 0.4 }));
  const long = `tests/${"long-".repeat(60)}name.test.mjs`;
  assert.deepEqual([...timesOf([job(1, 2, { [long]: 4000 }), two])], [[long, 4000], [B, 315]], "a very long name, and over an hour");
});

test("the list is taken from the step that prints it, never from what a test prints", () => {
  const two = job(2, 2, { [B]: 4 }), at = "##[group]Run node tools/changed.mjs ran";
  for (const printed of [[HEAD(1, 1), `${B} 999`], [HEAD(9, 0), "x"], [at, "  IVALDI_SHARD: 1/2", "##[endgroup]", HEAD(1, 1), `${C} 999`, "Post job cleanup."]]) {
    assert.deepEqual([...timesOf([job(1, 2, { [A]: 3 }, { printed }), two])], [[A, 3], [B, 4]], printed[0]);
  }
  const alone = job(1, 2, { [A]: 3 }, { printed: [HEAD(1, 1), `${A} 3`, "Post job cleanup."] });
  assert.equal(timesOf([{ ...alone, log: alone.log.slice(0, alone.log.indexOf(at)) }, two]), null, "without that step there is no list");
});

test("a log cut off anywhere before the end of its list is not whole, whatever follows the cut", () => {
  const one = job(1, 2, { [A]: 3, [B]: 315 }), two = job(2, 2, { [C]: 4 }), end = one.log.indexOf("Post job cleanup.") + "Post job cleanup.".length;
  assert.ok(timesOf([{ ...one, log: one.log.slice(0, end) }, two]));
  for (let n = 0; n < end; n++) for (const next of ["", "\n", two.log, `\n${two.log}`]) assert.equal(timesOf([{ ...one, log: one.log.slice(0, n) + next }, two]), null, `${n} letters, then ${JSON.stringify(next.slice(0, 20))}`);
});

test("the script itself: each job's own log, from every page, though `gh run view --log` has nothing left; and what cannot be read changes nothing", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-weights-")), old = '{\n "tests/gone.test.mjs": 4\n}\n', file = path.join(dir, "tools/test-weights.json");
  let broken;
  const jobs = Object.fromEntries([...three, three[0].slice(0, 1)].map((jobs, r) => [r + 1, jobs.map((j, i) => ({ ...j, id: (r + 1) * 10 + i }))]));
  const api = http.createServer((q, r) => {
    const url = new URL(q.url, "http://x"), [, id, log] = url.pathname.match(/\/(\d+)\/(jobs|logs)$/), page = Number(url.searchParams.get("page"));
    if (broken === url.pathname || q.headers.authorization !== "Bearer t0ken") return r.writeHead(500).end();
    // One job a page.
    if (log === "jobs") return r.end(JSON.stringify({ total_count: jobs[id].length, jobs: jobs[id].slice(page - 1, page).map(({ log: _, ...j }) => j) }));
    r.end(Object.values(jobs).flat().find((j) => j.id === Number(id)).log);
  });
  await new Promise((done) => { api.listen(0, "127.0.0.1", done); });
  try {
    for (const f of ["tools/test-weights.mjs", "tools/changed.mjs", "tools/test-run.mjs"]) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.copyFileSync(path.join(ROOT, f), path.join(dir, f)); }
    for (const f of [A, B, D]) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), ""); }
    fs.writeFileSync(file, old);
    execFileSync("git", ["init", "-q"], { cwd: dir }); execFileSync("git", ["add", "-A"], { cwd: dir });
    const start = (ids) => {
      fs.writeFileSync(path.join(dir, "gh"), `#!/bin/bash
case "$1 $2" in
  "run list") echo '${JSON.stringify(ids.map((databaseId) => ({ databaseId })))}';;
  "run view") exit 0;;
  "auth token") echo t0ken;;
  "repo view") echo '{"nameWithOwner":"o/r"}';;
  *) exit 1;;
esac
`, { mode: 0o755 });
      return new Promise((done) => { execFile(process.execPath, ["tools/test-weights.mjs"], { cwd: dir, env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, GITHUB_API_URL: `http://127.0.0.1:${api.address().port}` } }, (e, said, err) => done({ red: !!e, said: said + err })); });
    };
    const good = await start([4, 1, 2, 3]);
    assert.equal(good.red, false, good.said);
    assert.match(good.said, /run 4 is not whole/);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), { [A]: 30, [B]: 9, [D]: 1 });
    fs.writeFileSync(file, old);
    for (const [ids, bad] of [[[1, 2, 4]], [[]], [[1, 2, 3], "/repos/o/r/actions/runs/2/jobs"], [[1, 2, 3], "/repos/o/r/actions/jobs/31/logs"]]) {
      broken = bad;
      const r = await start(ids);
      assert.equal(r.red, true, `${ids} ${bad}`);
      assert.equal(fs.readFileSync(file, "utf8"), old);
    }
  } finally { api.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
