// A test may not be skipped, parked or narrowed in source, and no run may be narrowed by a flag (research, 15 Dec 2026:
// agents are seen to disable or delete tests, and node does not fail a run on a todo). The only skip allowed is
// the design agent folder one (`t.skip(agent)`), which the run counts and the CI job names.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const tracked = execFileSync("git", ["ls-files"], { cwd: ROOT, encoding: "utf8" }).split("\n").filter(Boolean);
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

/** Lines of a test file that skip, park or narrow a test. */
export function gaming(source) {
  const bad = [];
  source.split("\n").forEach((line, i) => {
    const code = line.replace(/\/\/.*$/, "");
    if (/\b(test|it|describe|suite)\.(skip|todo|only)\b/.test(code) || /\bt\.todo\b/.test(code) || /\b(skip|todo|only)\s*:\s*(true|["'`])/.test(code)) bad.push(i + 1);
    else if (/\bt\.skip\(/.test(code) && !/\bt\.skip\((noAgent|agent)\b/.test(code)) bad.push(i + 1);
  });
  return bad;
}

test("no test file skips, parks or narrows a test (but the design agent skip)", () => {
  const found = tracked.filter((f) => /\.test\.(mjs|ts)$/.test(f) && f !== "tests/no-test-gaming.test.mjs")
    .flatMap((f) => gaming(read(f)).map((n) => `${f}:${n}`));
  assert.deepEqual(found, []);
});

test("no workflow, script or runner narrows a run with a node test flag", () => {
  const files = tracked.filter((f) => /^(\.github\/workflows\/.*\.yml|package\.json|tools\/test(-run)?\.mjs)$/.test(f));
  const found = files.filter((f) => /--test-(skip-pattern|only|name-pattern)/.test(read(f).replace(/^\s*\/\/.*$/gm, "")));
  assert.deepEqual(found, []);
});

test("the detector sees each way of skipping", () => {
  for (const src of ['test.skip("a", () => {})', 'test("a", { skip: true }, () => {})', 'test("a", { todo: "later" }, () => {})', 'describe.only("a", () => {})', "t.todo()", "t.skip('slow')"]) {
    assert.equal(gaming(src).length, 1, src);
  }
  assert.deepEqual(gaming("if (noAgent) return t.skip(noAgent);\n// test.skip is banned"), []);
});
