// Customer data never goes in this repo (14 Dec 2026, Dave: "Customer data should have
// never been baked into this project"). This repo is public; Gerarden's shop data lives in
// the private repo (tools/private-data.mjs). This test fails when any tracked file names a
// customer or supplier from the private name map, holds a rate from the private rates
// file, or carries a dollar amount in code. It needs the private data to know the names,
// so the name and rate checks live in no-shop-data.private.test.mjs; this file holds the
// dollar check, which needs nothing private.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
// Third-party files we did not write, and the private paths (gitignored, never tracked).
const SKIP = /^(\.claude\/skills\/|tools\/fonts\/|package-lock\.json$)/;

const tracked = () => execFileSync("git", ["ls-files", "-z"], { cwd: ROOT }).toString().split("\0")
  .filter((f) => f && !SKIP.test(f) && fs.existsSync(path.join(ROOT, f)));
const textOf = (f) => {
  const buf = fs.readFileSync(path.join(ROOT, f));
  return buf.subarray(0, 8000).includes(0) ? null : buf.toString("utf8");
};

test("no dollar amounts in code", () => {
  const code = /^(packages|tools|tests)\/.*\.(ts|tsx|mjs|js|py|json|html|css)$/;
  const money = /\$\d[\d,]*\.\d\d\b|\$\d{2,}/;
  const found = tracked().filter((f) => code.test(f) && f !== "tests/no-shop-data.test.mjs")
    .filter((f) => { const t = textOf(f); return t !== null && money.test(t); });
  assert.deepEqual(found, [], "prices belong in the private rates file, never in code");
});
