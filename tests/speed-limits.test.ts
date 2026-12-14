// WORKLIST A7: speed limits as tests. Each limit fails the run when crossed, so a slow change is caught the day it is
// made, not when the shop is waiting. Measured 12 Dec 2026 in the cloud (Claude's call, DECISIONS): the slowest design
// built in 258 ms (the 10 ft conference table), the vanity wall's STEP in 3.2 s at 0.5 GB, the page's code 0.9 MB.
// The limits leave room for the laptop (slower, Fusion open, three test files at once) and still catch a real slip.
// The STEP limit is PLAN.md's Phase 0 limit for the engine: 30 s and 2 GB on the vanity wall.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import zlib from "node:zlib";
import path from "node:path";
import { fileURLToPath } from "node:url";

process.env.IVALDI_BACKUP = "off";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { designs } = await import("../packages/server/src/server.ts");
const { buildModel } = await import("../packages/app/src/model.ts");

/** The middle of three timings, in ms: one slow moment on a busy computer does not fail the run. */
function median(run: () => unknown): number {
  const t: number[] = [];
  for (let i = 0; i < 3; i++) { const t0 = performance.now(); run(); t.push(performance.now() - t0); }
  return t.sort((a, b) => a - b)[1]!;
}

const ONE_DESIGN_MS = 1000;
const ALL_DESIGNS_MS = 4000;

test(`every design builds in under ${ONE_DESIGN_MS} ms, and all of them together in under ${ALL_DESIGNS_MS} ms`, () => {
  const all = designs();
  assert.ok(all.length >= 14, "every design in the list is timed");
  for (const d of all) buildModel(d.design); // warm: the first build also loads the code
  const slow: string[] = [];
  let total = 0;
  for (const d of all) {
    const ms = median(() => buildModel(d.design));
    total += ms;
    if (ms > ONE_DESIGN_MS) slow.push(`${d.name}: ${ms.toFixed(0)} ms`);
  }
  assert.deepEqual(slow, [], `over ${ONE_DESIGN_MS} ms`);
  assert.ok(total < ALL_DESIGNS_MS, `all designs took ${total.toFixed(0)} ms`);
});

test("building every design ten times over does not keep memory (60 MB more at most after a clean-up, 250 MB when the run cannot ask for one)", () => {
  const gc = (globalThis as { gc?: () => void }).gc;
  const settle = () => { if (gc) { gc(); gc(); } };
  const all = designs();
  for (const d of all) buildModel(d.design);
  settle();
  const before = process.memoryUsage().heapUsed;
  for (let i = 0; i < 10; i++) for (const d of all) buildModel(d.design);
  settle();
  const grew = (process.memoryUsage().heapUsed - before) / 1e6;
  // Without --expose-gc the heap is only cleaned when V8 chooses, so the limit is wider (a leak of one model a build,
  // 140 builds of up to 307 parts, still crosses it).
  const limit = gc ? 60 : 250;
  assert.ok(grew < limit, `the heap grew ${grew.toFixed(0)} MB (limit ${limit} MB)`);
});

test("the vanity wall's STEP file is made in under 30 s and 2 GB (PLAN.md, Phase 0's engine limit)", async () => {
  const { exportsOf } = await import("../packages/shop/src/exports.ts");
  const d = designs().find((x) => /Vanity Wall/.test(x.name));
  assert.ok(d, "the vanity wall is in the list");
  const t0 = performance.now();
  const e = await exportsOf(d.design);
  const s = (performance.now() - t0) / 1000;
  const gb = process.memoryUsage().rss / 1e9;
  assert.ok(e.step.length > 1e6, "a whole STEP file");
  assert.ok(s < 30, `${s.toFixed(1)} s`);
  assert.ok(gb < 2, `${gb.toFixed(2)} GB`);
});

// What the shop waits for, not one file (DECISIONS 13 Dec 2026, "Page size limits measure what the shop waits
// for"): the first open, everything that must arrive before the piece shows, compressed as it is sent; and each
// tool the page loads later, when first used. No cap on the total: the desktop version carries it all locally.
const FIRST_OPEN = ["app.js", "worker.js", "style.css"];
const FIRST_OPEN_LIMIT = 600_000;
const LATER_LIMIT = 1_000_000;
const sent = (file: string) => zlib.gzipSync(fs.readFileSync(file), { level: 9 }).length;

test("the first open (page code, worker, styles) is under 600 KB as sent, and any tool loaded later under 1 MB", async () => {
  const { buildApp } = await import("../packages/app/build.mjs");
  await buildApp();
  const dist = path.join(ROOT, "packages/app/dist");
  const first = FIRST_OPEN.map((f) => sent(path.join(dist, f)));
  const total = first.reduce((a, b) => a + b, 0);
  assert.ok(total < FIRST_OPEN_LIMIT, `first open ${total} bytes as sent (${FIRST_OPEN.map((f, i) => `${f} ${first[i]}`).join(", ")}), limit ${FIRST_OPEN_LIMIT}`);
  const later = fs.readdirSync(dist).filter((f) => /\.(js|css|wasm)$/.test(f) && !FIRST_OPEN.includes(f));
  assert.deepEqual(later.map((f) => [f, sent(path.join(dist, f))]).filter(([, n]) => (n as number) >= LATER_LIMIT), [], "a tool over 1 MB as sent");
});

test("the page bundle carries core once: no build template is in app.js (the worker builds the piece)", async () => {
  const { buildApp } = await import("../packages/app/build.mjs");
  const { appInputs } = await buildApp();
  const templates = appInputs.filter((f: string) => /packages\/core\/src\/templates\//.test(f));
  assert.deepEqual(templates, []);
});
