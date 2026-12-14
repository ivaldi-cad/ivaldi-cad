// Shelves (Dave, 8 Dec 2026, DECISIONS: "Panel now, ledgers 'to come'" and
// "Shelf top above the floor"): each shelf is a 16 ga panel drawn and listed by
// R42 (behind the face frame, 1/8 under the depth ID, 1/4 off the sides, split
// per bay with 1/16 between panels under each divider, 1/4 off a divider with
// nothing beyond it, never under drawers); on its ledgers since 10 Dec (case-ledgers.test.ts).
// A door bay with a shelf gets its magnet at the shelf, no tab (R59).
import { test } from "node:test";
import assert from "node:assert/strict";
import { caseGoods, stock, worldBox, type ItemPart, type Part, type SheetPart } from "../src/index.ts";
import { Refusal } from "../src/design.ts";

const C = { W: 57, D: 20, H: 30, side_panels: "wood", back: "closed" };
const BAYS = [{ w: 14.5, door: { hinge: "L" }, shelves: [16] }, { w: 14, shelves: [12, 16] }, { w: 14.5, door: { hinge: "R" } }];
const P = { ...C, bays: BAYS, dividers: true };
const build = (p: Record<string, unknown> = P) => caseGoods.build(p);
const refuses = (p: Record<string, unknown>, re: RegExp) => assert.throws(() => build(p), (e: unknown) => e instanceof Refusal && re.test(e.message), String(re));
const t16 = (() => { const s = stock("sheet 16ga"); return s.kind === "sheet" ? s.t : NaN; })();
const box = (p: Part) => worldBox(p as Exclude<Part, ItemPart>);

test("shelves per bay: 16 ga panels with their tops at the heights given, behind the face frame, 1/8 under the depth ID", () => {
  const parts = build().parts;
  const shelves = parts.filter((p): p is SheetPart => p.role.startsWith("shelf."));
  assert.deepEqual(shelves.map((p) => p.role), ["shelf.1.1", "shelf.2.1", "shelf.2.2"]);
  assert.ok(shelves.every((p) => p.stock === "sheet 16ga" && p.process === "laser" && p.laser === "Shelf"));
  assert.deepEqual(shelves.map((p) => box(p)[5]), [16, 12, 16], "tops above the floor");
  // A 20 deep case: the face frame's back at y 3, the back frame's front at y 17, so a 14 depth ID and 13-7/8 panels.
  for (const p of shelves) {
    const b = box(p);
    assert.ok(Math.abs(b[2] - 3) < 1e-9 && Math.abs(b[3] - b[2] - 13.875) < 1e-9 && Math.abs(b[5] - b[4] - t16) < 1e-9, p.name);
  }
  // Across: the left end 1/4 off the side; at the divider (x 20.5) the two shelves at 16 meet 1/16 apart; the shelf at 12 has nothing
  // beside it at its height, so it stops 1/4 off both dividers (Dave, 2026-12-08); a shelf never reaches into the drawer-less door bay R.
  const [s11, s21, s22] = shelves.map(box);
  assert.ok(Math.abs(s11![0] - 3.25) < 1e-9);
  assert.ok(Math.abs(s11![1] - (20.5 - 1 / 32)) < 1e-9 && Math.abs(s22![0] - (20.5 + 1 / 32)) < 1e-9);
  assert.ok(Math.abs(s21![0] - (20.5 + t16 / 2 + 0.25)) < 1e-9 && Math.abs(s21![1] - (36.5 - t16 / 2 - 0.25)) < 1e-9);
  assert.ok(Math.abs(s22![1] - (36.5 - t16 / 2 - 0.25)) < 1e-9);
  assert.match(shelves[0]!.name, /^16ga Shelf L [\d.]+x13\.875$/);
});

test("the notes give each shelf's height and how it is held (its ledgers since 10 Dec, case-ledgers.test.ts)", () => {
  const notes = build().notes.join("\n");
  assert.match(notes, /Shelves: bay 1 at 16; bay 2 at 12, 16 \(tops above the floor\)/);
  assert.match(notes, /Shelf ledgers: 1x1x1\/8 angle under each end of every shelf/);
});

test("a door bay with a shelf: the magnet closes on the shelf's front edge at its height, and no tab (R59)", () => {
  const parts = build().parts;
  assert.equal(parts.filter((p) => p.role === "door.L.tab").length, 0, "no tab behind the left door");
  assert.equal(parts.filter((p) => p.role === "door.R.tab").length, 1, "the right door has no shelf, so it keeps its tab");
  const mag = (parts.find((p) => p.role === "door.L.magnet") as ItemPart).bodies![0]!.box;
  const shelf = box(parts.find((p) => p.role === "shelf.1.1")!);
  assert.ok(Math.abs((mag[4] + mag[5]) / 2 - (16 - t16 / 2)) < 1e-9, "at the shelf's height");
  assert.ok(Math.abs(mag[3] - shelf[2]) < 1e-9, "against the shelf's front edge");
});

test("open through (no dividers): one long shelf on the case, 1/4 off each side", () => {
  const p = { ...C, bays: BAYS.map(({ shelves: _s, ...b }) => b), dividers: false, shelves: [15] };
  const shelves = build(p).parts.filter((q) => q.role.startsWith("shelf."));
  assert.equal(shelves.length, 1);
  const b = box(shelves[0]!);
  assert.ok(Math.abs(b[0] - 3.25) < 1e-9 && Math.abs(b[1] - 53.75) < 1e-9 && b[5] === 15);
  // Every door closes on the long shelf.
  assert.equal(build(p).parts.filter((q) => /^door\.\w\.tab$/.test(q.role)).length, 0);
});

test("shelf refusals in plain words", () => {
  refuses({ ...P, shelves: [15] }, /each bay has its own shelves: give "shelves" on the bays/);
  refuses({ ...C, bays: BAYS, dividers: false }, /open through .* give "shelves" on the case, not on bay 1/);
  refuses({ ...P, bays: [BAYS[0], { w: 14, drawers: { faces: [6.5, 7, 9.5] }, shelves: [12] }, BAYS[2]] }, /Bay 2 has drawers: no shelf goes under drawers/);
  refuses({ ...P, bays: [{ ...BAYS[0], shelves: [3] }, BAYS[1], BAYS[2]] }, /A shelf at 3" is outside the opening/);
  refuses({ ...P, bays: [{ ...BAYS[0], shelves: [28] }, BAYS[1], BAYS[2]] }, /A shelf at 28" is outside the opening/);
  refuses({ ...P, bays: [{ ...BAYS[0], shelves: "12" }, BAYS[1], BAYS[2]] }, /"shelves" lists each shelf's height/);
  refuses({ ...P, bays: [{ ...BAYS[0], shelves: [12, 12] }, BAYS[1], BAYS[2]] }, /two shelves at 12"/);
});
