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

test("npm test's last lines arrive through a slow pipe after more than 64 KB of output", { timeout: 60_000 }, async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-output-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  for (const dir of ["tools", "tests", "tmp"]) fs.mkdirSync(path.join(root, dir));
  for (const file of ["test.mjs", "test-run.mjs", "ts-cache.mjs"]) {
    fs.copyFileSync(path.join(import.meta.dirname, "..", "tools", file), path.join(root, "tools", file));
  }
  fs.writeFileSync(path.join(root, "tools/preflight.mjs"), 'export const missing = () => [], agentMissing = () => "", browserMissing = () => "";\n');
  fs.writeFileSync(path.join(root, "tools/test-weights.json"), "{}");
  fs.writeFileSync(path.join(root, "tests/loud.test.mjs"), 'import { test } from "node:test";\ntest("loud", () => console.log("x".repeat(99).concat("\\n").repeat(10_000)));\n');
  // Job 1 of 2 leaves the type check out; the run's lock and temporary files stay in this project's own folder.
  const env = { ...process.env, IVALDI_SHARD: "1/2", IVALDI_TEST_BRIEF: "", TEMP: path.join(root, "tmp"), TMP: path.join(root, "tmp"), TMPDIR: path.join(root, "tmp") };
  delete env.NODE_TEST_CONTEXT; // a plain run of its own, not a part of this one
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
