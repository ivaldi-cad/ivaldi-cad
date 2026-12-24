// The test runner writes all of a job's output before it stops (step 4.17a). A job's log is read through a pipe
// (npm test | tee run.log), and past 64 KB what had not been read was dropped, the RESULT line with it: a good job read
// as failed. The runner here is a copy, over a project of one test that says more than a pipe holds.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

function fixture(t, source) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-output-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  for (const dir of ["tools", "tests", "tmp"]) fs.mkdirSync(path.join(root, dir));
  for (const file of ["test.mjs", "test-run.mjs", "ts-cache.mjs"]) {
    fs.copyFileSync(path.join(import.meta.dirname, "..", "tools", file), path.join(root, "tools", file));
  }
  fs.writeFileSync(path.join(root, "tools/preflight.mjs"), 'export const missing = () => [], agentMissing = () => "", browserMissing = () => "";\n');
  fs.writeFileSync(path.join(root, "tools/test-weights.json"), "{}");
  fs.writeFileSync(path.join(root, "tests/sample.test.mjs"), source);
  // Job 1 of 2 leaves the type check out; the run's lock and temporary files stay in this project's own folder.
  const env = { ...process.env, IVALDI_SHARD: "1/2", IVALDI_TEST_BRIEF: "", TEMP: path.join(root, "tmp"), TMP: path.join(root, "tmp"), TMPDIR: path.join(root, "tmp") };
  delete env.NODE_TEST_CONTEXT; // a plain run of its own, not a part of this one
  return { root, env };
}

test("npm test's last lines arrive through a slow pipe after more than 64 KB of output", { timeout: 60_000 }, async (t) => {
  const { root, env } = fixture(t, 'import { test } from "node:test";\ntest("loud", () => console.log("x".repeat(99).concat("\\n").repeat(10_000)));\n');
  // Linux queues a write to a pipe and Windows finishes it first, so the runner is told to queue them here too.
  const queued = "data:text/javascript,process.stdout._handle.setBlocking(false)";
  const run = spawn(process.execPath, ["--import", queued, path.join(root, "tools/test.mjs")], { env, stdio: ["ignore", "pipe", "inherit"] });
  t.after(() => { if (run.exitCode === null) run.kill(); });
  let said = "";
  run.stdout.setEncoding("utf8").on("data", (chunk) => { said += chunk; }).pause();
  // A reader that falls behind: nothing is taken until the runner has had time to finish.
  setTimeout(() => run.stdout.resume(), 10_000);
  const [code] = await once(run, "close");
  assert.ok(said.length > 1_000_000, `only ${said.length} characters arrived`);
  assert.match(said, /\nRESULT passed 1, failed 0, skipped 0\nGOLDENS[^\n]*\n$/);
  assert.equal(code, 0);
});

for (const [signal, expected] of [["SIGINT", 130], ["SIGTERM", 143]]) {
  test(`sending ${signal} to the runner stops its child without reporting success`, { timeout: 60_000 }, async t => {
    const { root, env } = fixture(t, `
      import { test } from "node:test";
      import fs from "node:fs";
      test("busy", async () => {
        console.log("ready", process.ppid);
        await new Promise(resolve => setTimeout(resolve, 3000));
        fs.writeFileSync("finished", "");
      });
    `);
    // Windows terminates the process outright on kill(), so deliver the event inside that runner there.
    const windows = process.platform === "win32";
    const args = windows ? ["--import", `data:text/javascript,process.stdin.once("data",()=>process.emit("${signal}"))`] : [];
    const run = spawn(process.execPath, [...args, "tools/test.mjs"], { cwd: root, env });
    t.after(() => { if (run.exitCode === null && !run.signalCode) run.kill(); });
    let said = "";
    let child;
    run.stdout.on("data", chunk => {
      said += chunk;
      const ready = said.match(/ready (\d+)\r?\n/);
      if (child || !ready) return;
      child = Number(ready[1]);
      if (windows) run.stdin.end("stop");
      else process.kill(run.pid, signal);
    });
    const [code] = await once(run, "close");
    assert.ok(child, "the test file reported its parent through live output");
    assert.equal(code, expected, said);
    assert.doesNotMatch(said, /^RESULT passed/m);
    assert.equal(fs.existsSync(path.join(root, "finished")), false);
    assert.throws(() => process.kill(child, 0), { code: "ESRCH" });
    assert.equal(fs.existsSync(path.join(root, "tmp/ivaldi-cad-test-run.lock")), false);
  });
}
