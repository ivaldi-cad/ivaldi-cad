// tools/test-weights.mjs writes how long each test file takes from the logs of merge runs (step GP3f). A small made-up log, no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { newWeights, timesOf, written } from "../tools/test-weights.mjs";

// A run's log as `gh run view --log` prints it: the job, the step, the time and the words. One list of files a job.
const logOf = (...jobs) => jobs.map((files, i) => [
  `  IVALDI_SHARD: ${i + 1}/${jobs.length}`, "✔ a test that passed (12ms)",
  `test job ${i + 1} ran these ${Object.keys(files).length} test files to the end, each with its seconds (what tools/test-weights.json holds):`,
  ...Object.entries(files).map(([f, s]) => `${f} ${s}`), "##[group]Run a later step 7",
].map((l) => `test (${i + 1})\tThe step\t2026-12-25T22:47:43.1832036Z ${l}\n`).join("")).join("");
const A = "packages/app/test/a.test.ts", B = "packages/app/test/b.test.ts", C = "packages/core/test/c.test.ts", D = "tests/d.test.mjs", NEW = "tests/new.test.mjs", GONE = "tests/gone.test.mjs";
const runs = [logOf({ [A]: 90, [D]: 0 }, { [B]: 7, [GONE]: 5 }), logOf({ [A]: 10, [D]: 0 }, { [B]: 9 }), logOf({ [A]: 30 }, { [D]: 1 })].map(timesOf);

test("each file gets the middle one of its real times, at least 1; one no run saw keeps its weight, one that is gone goes out", () => {
  const { weights, unseen } = newWeights(runs, { [GONE]: 4, [C]: 12, [A]: 1 }, [NEW, D, C, B, A]);
  // Of two times the longer: a group planned too short is the one everybody waits for.
  assert.deepEqual(weights, { [A]: 30, [B]: 9, [C]: 12, [D]: 1 });
  assert.deepEqual(unseen, [C, NEW], "it names what no run timed");
});

test("the same logs give the same file, a line for each test file, in the order of their paths", () => {
  const text = written(newWeights(runs, { [C]: 12 }, [D, C, B, A]).weights);
  assert.equal(text, `{\n "${A}": 30,\n "${B}": 9,\n "${C}": 12,\n "${D}": 1\n}\n`);
  assert.equal(written(newWeights([...runs].reverse(), JSON.parse(text), [A, B, C, D]).weights), text);
});

test("a run that is not whole, or a log with no file times, gives nothing", () => {
  const whole = logOf({ [A]: 3 }, { [B]: 4 });
  assert.deepEqual([...timesOf(whole)], [[A, 3], [B, 4]]);
  assert.equal(timesOf(whole.split("\n").filter((l) => l.startsWith("test (1)")).join("\n")), null, "a job is missing");
  assert.equal(timesOf(whole.replace("these 1 test", "these 2 test")), null, "a list cut short");
  assert.equal(timesOf(logOf({ [A]: 3 })), null, "the part before the line is one job, and not a whole run");
  assert.equal(timesOf(logOf({ [A]: 3 }, { [A]: 4 })), null, "a file in two jobs");
  // Cut off anywhere, even inside the last number, it is not whole.
  const last = whole.slice(0, whole.indexOf("test (2)\tThe step\t2026-12-25T22:47:43.1832036Z ##")), long = last.replace(/ 4\n$/, " 315\n");
  assert.deepEqual([...timesOf(long)], [[A, 3], [B, 315]]);
  for (let n = 1; n < 12; n++) assert.equal(timesOf(long.slice(0, -n)), null, `${n} letters short`);
  assert.equal(timesOf(logOf({ [A]: 3 }, { [B]: 0.4 })), null, "a time that is no whole number is no answer");
  assert.equal(timesOf(logOf({}, {})), null, "no files at all");
  const name = `tests/${"long-".repeat(60)}name.test.mjs`;
  assert.deepEqual([...timesOf(logOf({ [name]: 4000 }, { [B]: 4 }))], [[name, 4000], [B, 4]], "a very long name, and over an hour");
  for (const none of ["", "no times here\n"]) assert.equal(timesOf(none), null);
});
