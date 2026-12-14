// A stacked case (Client A's fireplace tower; DECISIONS 2026-12-10, Client A 7: "Add a stacked case: a door bay below a mid rail,
// open bays above"). Placed as his file draws it: a 1x1 mid rail front and back between the legs, its underside the top of the
// door bay; below it the bays as any case's; above it open, no front stiles, the back stiles split at the mid rail; the shelves above
// across the case on four ledgers (DECISIONS 2026-12-10, Client A 9; Dave 2026-12-11 "every shelf"). Shop numbers are literals.
import { test } from "node:test";
import assert from "node:assert/strict";
import { consoleCase, worldBox, type Part } from "../src/index.ts";
import { Refusal } from "../src/design.ts";

const TOWER = { W: 42, D: 24, H: 96, top_wood: "ebony oak butcher block 1.5", panel_wood: "ebony oak 3/4", side_panels: "wood", back: "closed",
  shelf: "wood", shelves: [17.25], stack: { mid: 30, shelves: [31.75, 43.5, 69.5, 82] },
  bays: [{ w: 32, door: { pair: true, boxes: [{ fill: "mesh", h: 24.5 }] } }] };
const r4 = (b: readonly number[]) => b.map((x) => +x.toFixed(4));
const box = (ps: Part[], role: string) => {
  const p = ps.find((q) => q.role === role);
  assert.ok(p && p.shape !== "item", `no ${role}: ${ps.filter((q) => /rail|stile/.test(q.role)).map((q) => q.role).join(" ")}`);
  return r4(worldBox(p as Exclude<Part, { shape: "item" }>));
};

test("the mid rail, front and back between the legs; the front stiles stop under it, the back stiles split at it", () => {
  const ps = consoleCase.build(TOWER).parts;
  assert.deepEqual(box(ps, "face.rail.mid"), [3, 39, 2, 3, 30, 31]);
  assert.equal(ps.find((p) => p.role === "face.rail.mid")!.name, "1x1 Front Mid Rail (top of door bay) 36");
  assert.deepEqual(box(ps, "back.rail.mid"), [3, 39, 21, 22, 30, 31]);
  assert.deepEqual(box(ps, "face.stile.L"), [3, 5, 2, 3, 4, 30]);
  assert.deepEqual(box(ps, "back.stile.R"), [37, 39, 21, 22, 4, 30]);
  assert.deepEqual(box(ps, "back.stile.R.open"), [37, 39, 21, 22, 31, 93.5]);
  assert.equal(ps.find((p) => p.role === "back.stile.L.open")!.name, "2x1 Back Stile L (open bays) 62.5");
  assert.equal(ps.some((p) => p.role === "face.stile.L.open"), false);
});

test("the doors stop under the mid rail; the shelves above run across the case on four ledgers each", () => {
  const ps = consoleCase.build(TOWER).parts;
  const doorTop = Math.max(...ps.filter((p) => p.role.startsWith("door.") && p.shape !== "item").map((p) => worldBox(p as Exclude<Part, { shape: "item" }>)[5]));
  assert.equal(+doorTop.toFixed(4), 30.25);
  const above = ps.filter((p) => p.role.startsWith("shelf.open."));
  assert.deepEqual(above.map((p) => r4(worldBox(p as Exclude<Part, { shape: "item" }>))), [
    [3.25, 38.75, 3, 20.6875, 31, 31.75], [3.25, 38.75, 3, 20.6875, 42.75, 43.5], [3.25, 38.75, 3, 20.6875, 68.75, 69.5], [3.25, 38.75, 3, 20.6875, 81.25, 82]]);
  assert.equal(above[0]!.name, "Ebony Oak Shelf 3/4 Open Shelf 1 35.5x17.6875");
  assert.equal(ps.filter((p) => p.role.startsWith("ledger.open.")).length, 16);
  assert.ok(consoleCase.build(TOWER).notes.some((n) => n.startsWith("Stacked: the door bay below a 1x1 mid rail at 30 to 31; open above, no front stiles, the back stiles split at the rail; 4 shelves above at 31-3/4, 43-1/2, 69-1/2, 82")));
});

test("refused in plain words: the mid rail out of the case, a shelf above out of the open part, doors that no longer fit, dividers or a drawer row with it", () => {
  const bad = (over: Record<string, unknown>, re: RegExp) => assert.throws(() => consoleCase.build({ ...TOWER, ...over }), (e: unknown) => e instanceof Refusal && re.test(e.message), String(re));
  bad({ stack: { mid: 95, shelves: [] } }, /mid rail.*between/);
  bad({ stack: { mid: 30, shelves: [30.5] } }, /outside the opening/);
  bad({ stack: { mid: 30, shelves: [], size: 2 } }, /no setting called "size"/);
  bad({ bays: [{ w: 32, door: { pair: true, boxes: [{ fill: "mesh", h: 88 }] } }] }, /box|door/i);
  bad({ shelves: [40] }, /outside the opening/);
  bad({ drawer_row: { face: 6.5, drawers: 1 } }, /stacked case.*drawer row.*not decided/);
  bad({ W: 78, dividers: true, shelves: [], bays: [{ w: 33, door: { pair: true, boxes: [{ fill: "mesh", h: 24.5 }] } }, { w: 33, door: { pair: true, boxes: [{ fill: "mesh", h: 24.5 }] } }] }, /stacked case.*dividers.*not decided/);
});
