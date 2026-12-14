// The house-rule checks on the conference table (table.conference@1, DECISIONS 2026-12-09): every
// check passes or says why it does not apply; none skips. The table stands on threaded hex feet, bought
// items, so its legs-to-the-floor check reads the feet, and the floor is where the feet are.
import { test } from "node:test";
import assert from "node:assert/strict";
import { intentOf, tableConference, type ItemPart, type Part } from "@gerarden-cad/core";
import { runChecks } from "../src/index.ts";

const design = (size: string) => ({ template: tableConference.ID, params: { finish: "black-matte", size } });

for (const size of ["8ft", "10ft", "12ft"]) {
  test(`${size}: every check passes or does not apply; nothing skips`, () => {
    const d = design(size);
    const checks = runChecks(tableConference.build(d.params).parts, intentOf(d));
    const bad = checks.filter((c) => c.state === "FAIL" || c.state === "SKIP");
    assert.deepEqual(bad.map((c) => `${c.state} ${c.rule} ${c.name}: ${c.measured}`), []);
    const r83 = checks.find((c) => c.rule === "R83")!;
    assert.match(r83.measured, /base at z 0\.000/);
    const r32 = checks.find((c) => c.rule === "R32" && c.name === "Legs to the floor")!;
    assert.equal(r32.state, "PASS");
    assert.match(r32.measured, /4 of 4 feet/);
  });
}

test("Client W's table (the 8 ft base under a custom 108 x 38 top, red, mounting plates, notched stringers): every check passes or does not apply", () => {
  const params = { size: "8ft", finish: "powder-coat", color: "red", top_l: 108, top_w: 38, sub_l: 92, sub_w: 26.578, plate_holes: "round" };
  const d = { template: tableConference.ID, params };
  const checks = runChecks(tableConference.build(params).parts, intentOf(d));
  const bad = checks.filter((c) => c.state === "FAIL" || c.state === "SKIP");
  assert.deepEqual(bad.map((c) => `${c.state} ${c.rule} ${c.name}: ${c.measured}`), []);
});

test("a foot lifted off the floor fails R32, and the base moves with it", () => {
  const d = design("10ft");
  const parts: Part[] = tableConference.build(d.params).parts.map((p) => {
    if (p.shape !== "item" || p.stock !== "foot hex threaded") return p;
    const it = p as ItemPart;
    return { ...it, bodies: it.bodies!.map((b, i) => (i === 0 ? { ...b, box: [b.box[0], b.box[1], b.box[2], b.box[3], b.box[4] + 0.25, b.box[5] + 0.25] as typeof b.box } : b)) };
  });
  const checks = runChecks(parts, intentOf(d));
  assert.equal(checks.find((c) => c.rule === "R32" && c.name === "Legs to the floor")!.state, "FAIL");
});

test("the checks on a table of laser outlines take seconds, not half a minute (the timed run, 9 Dec: 24 s)", () => {
  const d = design("12ft");
  const parts = tableConference.build(d.params).parts;
  const t0 = performance.now();
  runChecks(parts, intentOf(d));
  const ms = performance.now() - t0;
  // About 3.5 s alone; a full run with three files at once took 8.07 s (9 Dec), so 12 s: still half the 24 s it guards against.
  assert.ok(ms < 12000, `${Math.round(ms)} ms`);
});
