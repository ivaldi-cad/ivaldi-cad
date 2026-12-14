// A wood floor and wood shelves, the client's choice (Client A's wall display and tower; docs/phase5/client-a-survey.md step 4).
// R42 and R57: the floor is 16 ga unless the client asks for a 3/4 plank; shelves are steel by default, wood a per-job choice
// (DECISIONS 2026-12-10, Client A 9 and 12): the panel wood, a bottom plank 1/16 and a middle shelf 5/16 under the depth ID,
// 1/4 off the sides as a steel panel. Each stands on four welded 1x1x1/8 angle ledgers like a steel shelf, the floor's tops at
// the top of the bottom rails (Dave 2026-12-11, in a popup: "As Client A's, on ledgers"). Shop numbers are literals (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { consoleCase, worldBox, type Part } from "../src/index.ts";
import { Refusal } from "../src/design.ts";

const DISPLAY = { W: 84, D: 12, H: 36, hang: true, side_panels: "wood", panel_wood: "ebony oak 3/4", back: "closed", dividers: false,
  floor: "plank", shelf: "wood", shelves: [13.25, 23.75],
  bays: [17, 17, 17, 17].map((w, i) => ({ w, door: { hinge: i % 2 ? "R" : "L", boxes: [{ fill: "glass", h: 30 }] } })) };
const box = (ps: Part[], role: string) => {
  const p = ps.find((q) => q.role === role);
  assert.ok(p && p.shape !== "item", `no ${role}`);
  return worldBox(p as Exclude<Part, { shape: "item" }>).map((x) => +x.toFixed(4));
};

test("a 3/4 plank floor: the panel wood, 1/16 under the depth ID, 1/4 off the sides, on four ledgers topped at the bottom rails", () => {
  const ps = consoleCase.build(DISPLAY).parts;
  const fl = ps.find((p) => p.role === "floor.1")!;
  assert.equal(fl.shape, "panel");
  assert.equal(fl.name, "Ebony Oak Shelf 3/4 Floor 77.5x6.9375");
  assert.equal((fl as { stock: string }).stock, "ebony oak 3/4");
  assert.deepEqual(box(ps, "floor.1"), [3.25, 80.75, 3, 9.9375, 2, 2.75]);
  assert.deepEqual(box(ps, "ledger.1.floor.L"), [3, 4, 4, 9, 1, 2]);
  assert.deepEqual(box(ps, "ledger.1.floor.R"), [80, 81, 4, 9, 1, 2]);
  assert.deepEqual(box(ps, "ledger.1.floor.F"), [4, 80, 3, 4, 1, 2]);
  assert.deepEqual(box(ps, "ledger.1.floor.B"), [4, 80, 9, 10, 1, 2]);
  assert.equal(ps.find((p) => p.role === "ledger.1.floor.F")!.name, "1x1x1/8 Angle Shelf Ledger Floor Front 76");
});

test("wood shelves: the panel wood, 5/16 under the depth ID, the top at the height given, each on four ledgers", () => {
  const ps = consoleCase.build(DISPLAY).parts;
  const s1 = ps.find((p) => p.role === "shelf.1.1")!;
  assert.equal(s1.shape, "panel");
  assert.equal(s1.name, "Ebony Oak Shelf 3/4 Shelf 1 77.5x6.6875");
  assert.deepEqual(box(ps, "shelf.1.1"), [3.25, 80.75, 3, 9.6875, 12.5, 13.25]);
  assert.deepEqual(box(ps, "shelf.1.2"), [3.25, 80.75, 3, 9.6875, 23, 23.75]);
  assert.deepEqual(box(ps, "ledger.1.1.F"), [4, 80, 3, 4, 11.5, 12.5]);
  assert.deepEqual(box(ps, "ledger.1.2.L"), [3, 4, 4, 9, 22, 23]);
});

test("steel stays the default; other floors and shelves refused in plain words", () => {
  const { floor: _f, shelf: _s, ...steel } = DISPLAY;
  const ps = consoleCase.build({ ...steel, shelves: [12.5598, 23.0598] }).parts;
  assert.equal(ps.find((p) => p.role === "floor.1")!.shape, "sheet");
  assert.equal(ps.find((p) => p.role === "shelf.1.1")!.shape, "sheet");
  assert.equal(ps.filter((p) => p.role.startsWith("ledger.1.floor")).length, 0);
  assert.throws(() => consoleCase.build({ ...DISPLAY, floor: "glass" }), (e: unknown) => e instanceof Refusal && /^"floor" is "steel" \(16 ga, R57\) or "plank"/.test(e.message));
  assert.throws(() => consoleCase.build({ ...DISPLAY, shelf: "glass" }), (e: unknown) => e instanceof Refusal && /^"shelf" is "steel" \(16 ga, R42\) or "wood"/.test(e.message));
});
