// Shelf ledgers (Dave, 10 Dec 2026, prep question 8: "Copy earlier builds"). As Client B's base (v8r2 r3), Client V's and the walnut
// console built them: a 1x1x1/8 angle under each end of a shelf, running front to back, the depth ID less 2 (R42 "inside - 2": Client B's
// 16 in an 18 depth), centred, its top flush with the shelf's underside, its upright leg against the divider or the side it welds to.
import { test } from "node:test";
import assert from "node:assert/strict";
import { caseGoods, stock, worldBox, type ItemPart, type LinearPart, type Part } from "../src/index.ts";

const P = { W: 57, D: 20, H: 30, side_panels: "wood", back: "closed", dividers: true,
  bays: [{ w: 14.5, door: { hinge: "L" }, shelves: [16] }, { w: 14, shelves: [12, 16] }, { w: 14.5, door: { hinge: "R" } }] };
const t16 = (() => { const s = stock("sheet 16ga"); return s.kind === "sheet" ? s.t : NaN; })();
const box = (p: Part) => worldBox(p as Exclude<Part, ItemPart>).map((x) => Math.round(x * 1e4) / 1e4);
const r = (x: number) => Math.round(x * 1e4) / 1e4;

test("each shelf sits on two 1x1x1/8 angle ledgers front to back (and, since 11 Dec, one along its front and back), the depth ID less 2, centred, under its two ends", () => {
  const parts = caseGoods.build(P).parts;
  // The end ledgers here; since 11 Dec each shelf also has one along its front and back (case-ledgers-front-back.test.ts).
  const ledgers = parts.filter((p): p is LinearPart => /^ledger\.\d+\.\d+\.[LR]$/.test(p.role));
  assert.deepEqual(ledgers.map((p) => p.role), ["ledger.1.1.L", "ledger.1.1.R", "ledger.2.1.L", "ledger.2.1.R", "ledger.2.2.L", "ledger.2.2.R"]);
  assert.deepEqual(parts.filter((p) => /^ledger\.\d+\.\d+\.[FB]$/.test(p.role)).map((p) => p.role), ["ledger.1.1.F", "ledger.1.1.B", "ledger.2.1.F", "ledger.2.1.B", "ledger.2.2.F", "ledger.2.2.B"]);
  for (const p of ledgers) {
    assert.equal(p.stock, "angle 1x1x1/8", p.name);
    assert.equal(p.process, "saw", p.name);
    // A 20 deep case: the depth ID runs y 3 to 17 (14), so each ledger is 12, from y 4 to 16.
    assert.equal(p.length, 12, p.name);
    const b = box(p);
    assert.deepEqual([b[2], b[3]], [4, 16], p.name);
  }
  assert.deepEqual(ledgers.map((p) => p.name), [
    "1x1x1/8 Angle Shelf Ledger L Left 12", "1x1x1/8 Angle Shelf Ledger L Right 12",
    "1x1x1/8 Angle Shelf Ledger C 1 Left 12", "1x1x1/8 Angle Shelf Ledger C 1 Right 12",
    "1x1x1/8 Angle Shelf Ledger C 2 Left 12", "1x1x1/8 Angle Shelf Ledger C 2 Right 12",
  ]);
  // Across: against the left side (x 3) and the dividers at 20.5 and 36.5 (16 ga, t16 thick); tops at each shelf's underside.
  const d1 = 20.5, d2 = 36.5, h = t16 / 2;
  const want = [
    [3, 4, 16 - t16], [d1 - h - 1, d1 - h, 16 - t16],
    [d1 + h, d1 + h + 1, 12 - t16], [d2 - h - 1, d2 - h, 12 - t16],
    [d1 + h, d1 + h + 1, 16 - t16], [d2 - h - 1, d2 - h, 16 - t16],
  ];
  ledgers.forEach((p, k) => {
    const b = box(p), [x0, x1, top] = want[k]!;
    assert.deepEqual([b[0], b[1], b[4], b[5]], [r(x0!), r(x1!), r(top! - 1), r(top!)], p.name);
  });
});

test("each ledger's flat leg is under the shelf and its upright leg against the wall it welds to (the angle's corner at the top, on the wall)", () => {
  const parts = caseGoods.build(P).parts;
  for (const role of ["ledger.1.1.L", "ledger.1.1.R"]) {
    const p = parts.find((x) => x.role === role) as LinearPart;
    // The corner of the angle (its local origin) sits on the wall at the top of the ledger.
    const b = box(p), o = p.place.o.map((x) => Math.round(x * 1e4) / 1e4);
    assert.equal(o[0], role.endsWith(".L") ? b[0] : b[1], role);
    assert.equal(o[2], b[5], role);
  }
});

test("the notes say how a shelf is held, and no longer that the ledgers are to come", () => {
  const notes = caseGoods.build(P).notes.join("\n");
  assert.doesNotMatch(notes, /ledgers?.{0,20}to come/i);
  assert.match(notes, /Shelf ledgers: 1x1x1\/8 angle under each end of every shelf, front to back, the depth ID less 2 \(12\), welded to the divider or side \(R42; the earlier builds, Dave 2026-12-10\)/);
  for (const p of caseGoods.build(P).parts.filter((x) => x.role.startsWith("shelf."))) assert.doesNotMatch(p.where, /to come/, p.name);
});

test("a case open through: one shelf across, its ledgers against the two sides", () => {
  const p = { W: 40, D: 20, H: 30, side_panels: "mesh", back: "open", dividers: false, shelves: [14], bays: [{ w: 14 }, { w: 14 }] };
  const ledgers = caseGoods.build(p).parts.filter((x) => x.role.startsWith("ledger."));
  assert.deepEqual(ledgers.map((x) => x.role), ["ledger.1.1.L", "ledger.1.1.R", "ledger.1.1.F", "ledger.1.1.B"]);
  const [l, rt] = ledgers.map(box);
  assert.equal(l![0], 3);
  assert.equal(rt![1], 37);
});
