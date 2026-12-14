// Customer data never goes in this repo (14 Dec 2026, Dave: "Customer data should have
// never been baked into this project"). This repo is public; Gerarden's shop data lives in
// the private repo (tools/private-data.mjs). This test fails when any tracked file names a
// customer or supplier from the private name map, holds a rate from the private rates
// file, or carries a dollar amount in code. It needs the private data to know the names,
// so without it the test runner counts it as skipped (and skips fail the run).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const NAMES = path.join(ROOT, "private-data/scrub/names.json");
const RATES = path.join(ROOT, "packages", "pricing", "rates.json");
// Third-party files we did not write, and the private paths (gitignored, never tracked).
const SKIP = /^(\.claude\/skills\/|tools\/fonts\/|package-lock\.json$)/;

const tracked = () => execFileSync("git", ["ls-files", "-z"], { cwd: ROOT }).toString().split("\0")
  .filter((f) => f && !SKIP.test(f) && fs.existsSync(path.join(ROOT, f)));
const textOf = (f) => {
  const buf = fs.readFileSync(path.join(ROOT, f));
  return buf.subarray(0, 8000).includes(0) ? null : buf.toString("utf8");
};

test("no customer or supplier name from the private map in any tracked file or path", async () => {
  const { scrub } = await import(path.join(ROOT, "private-data/scrub/scrub.mjs"));
  assert.ok(fs.existsSync(NAMES), "the private name map is missing: run npm run private:pull");
  const found = [];
  for (const f of tracked()) {
    const hits = [];
    scrub(f, hits);
    const t = textOf(f);
    if (t !== null) scrub(t, hits);
    if (hits.length) found.push(`${f}: ${[...new Set(hits)].join(", ")}`);
  }
  assert.deepEqual(found, [], "customer or supplier names: use the neutral label (Client A ...) from the private name map");
});

test("no rate from the private rates file in any tracked file", () => {
  const rates = JSON.parse(fs.readFileSync(RATES, "utf8")).rates;
  // Distinctive values only (three or more decimals): round numbers like 16 or 120 are everywhere.
  const values = [...new Set(Object.values(rates).map((r) => String(r.value)).filter((v) => /\.\d{3,}$/.test(v)))];
  const re = new RegExp(`(^|[^0-9.])(${values.map((v) => v.replace(".", "\\.")).join("|")})([^0-9]|$)`);
  const found = values.length ? tracked().filter((f) => { const t = textOf(f); return t !== null && re.test(t); }) : [];
  assert.deepEqual(found, [], "a private rate is in a tracked file");
});

test("no dollar amounts in code", () => {
  const code = /^(packages|tools|tests)\/.*\.(ts|tsx|mjs|js|py|json|html|css)$/;
  const money = /\$\d[\d,]*\.\d\d\b|\$\d{2,}/;
  const found = tracked().filter((f) => code.test(f) && f !== "tests/no-shop-data.test.mjs")
    .filter((f) => { const t = textOf(f); return t !== null && money.test(t); });
  assert.deepEqual(found, [], "prices belong in the private rates file, never in code");
});
