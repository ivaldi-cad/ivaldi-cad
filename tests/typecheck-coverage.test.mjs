// QA 2026-12-09 M23 (still open at the 13 Dec QA): the test files and tools/*.ts were never type-checked, and 100 type
// errors had built up in them. The run now checks them like the code; this keeps it that way.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");

test("npm test type-checks every test file and every tool, as well as the code", () => {
  const run = fs.readFileSync(path.join(ROOT, "tools/test.mjs"), "utf8");
  assert.match(run, /"tsconfig\.tests\.json"/, "tools/test.mjs runs tsc on tsconfig.tests.json");
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, "tsconfig.tests.json"), "utf8"));
  for (const want of ["packages/*/test/**/*.ts", "tests/**/*.ts", "tools/**/*.ts"]) assert.ok(cfg.include.includes(want), `tsconfig.tests.json includes ${want}`);
  assert.deepEqual(cfg.exclude, [], "nothing left out (the root config's exclude list would skip most packages)");
});
