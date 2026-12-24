// E58 A setting is forgotten or comes back changed: what step 4.6 covers, on any computer. The Windows job
// (packages/desktop/smoke-update.mjs) updates a real installed copy, goes back, and reads the settings each time.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const app = path.resolve(import.meta.dirname, "../packages/app/src");

// On before the person ever chose, as they were on 24 Dec 2026. Nothing is added here: a new way of working starts off.
const ON_BY_DEFAULT = ["ivaldi.explodeUsed", "ivaldi.letterKeys"];

test("E58: a new way of working is off until the person turns it on", () => {
  const files = fs.readdirSync(app, { recursive: true }).filter((f) => /\.tsx?$/.test(f));
  const text = files.map((f) => fs.readFileSync(path.join(app, f), "utf8")).join("\n");
  const on = [...text.matchAll(/(?:store|localStorage\.getItem)\(\s*["'`]([^"'`]+)["'`]\s*\)\s*(?:!==?|\?\?\s*["'`][^"'`])/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(on)].sort(), ON_BY_DEFAULT, "a new setting is read as === \"on\" (packages/app/src/store.ts)");
  // The reading above only finds settings asked for by name on the spot, so nothing may ask another way.
  const asked = [...text.matchAll(/\bstore\(\s*([^)\s,]+)/g)].map((m) => m[1]).filter((first) => first !== "key:" && first !== "...");
  assert.ok(asked.length >= 5);
  assert.deepEqual(asked.filter((first) => !/^"ivaldi\.\w+"$/.test(first)), []);
});
