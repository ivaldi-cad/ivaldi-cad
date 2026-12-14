// A row of drawers across the top of a case, over its bays (Client A's china base; DECISIONS 2026-12-10, Client A 3: "Add a
// 'drawer row' job setting: 2x1 rail under the row, 2x1 stile between drawers, bay stiles stop under the rail"). Placed as his
// file draws it: the row's opening the face - 1/2, its 2x1 rail under it front and back between the end stiles, the drawers equal
// between 2x1 stiles, every bay below it (stiles, doors, drawers, dividers, shelves) stopping under the rail. Shop numbers are
// literals (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { consoleCase, worldBox, type Part } from "../src/index.ts";
import { Refusal } from "../src/design.ts";

const T16 = 0.0598;
const BASE = { W: 96, D: 25, H: 37.5, top_wood: "ebony oak butcher block 1.5", panel_wood: "ebony oak 3/4", side_panels: "wood", back: "closed",
  dividers: [3, 4], drawer_row: { face: 6.5, drawers: 2 },
  bays: [
    { w: 14, door: { hinge: "L" }, shelves: [15.5 + T16] }, { w: 14, door: { hinge: "R" }, shelves: [15.5 + T16] },
    { w: 22, drawers: { faces: [10.5, 12.5] } },
    { w: 14, door: { hinge: "L" }, shelves: [15.5 + T16] }, { w: 14, door: { hinge: "R" }, shelves: [15.5 + T16] },
  ] };
const r4 = (b: readonly number[]) => b.map((x) => +x.toFixed(4));
const byName = (ps: Part[], name: string) => {
  const p = ps.find((q) => q.name === name);
  assert.ok(p && p.shape !== "item", `no ${name}: ${ps.filter((q) => /Drawer|Rail|Stile/.test(q.name)).map((q) => q.name).join(" | ")}`);
  return r4(worldBox(p as Exclude<Part, { shape: "item" }>));
};
const top = (ps: Part[], pre: string) => Math.max(...ps.filter((p) => p.role.startsWith(pre) && p.shape !== "item").map((p) => worldBox(p as Exclude<Part, { shape: "item" }>)[5]));

test("the row's frame: a 2x1 rail under it front and back between the end stiles, a 2x1 centre stile between its two drawers", () => {
  const ps = consoleCase.build(BASE).parts;
  assert.deepEqual(byName(ps, "2x1 Front Drawer Rail (under the drawer row) 86"), [5, 91, 2, 3, 27, 29]);
  assert.deepEqual(byName(ps, "2x1 Back Drawer Rail (under the drawer row) 86"), [5, 91, 22, 23, 27, 29]);
  assert.deepEqual(byName(ps, "2x1 Front Drawer Center Stile 6"), [47, 49, 2, 3, 29, 35]);
  assert.deepEqual(byName(ps, "2x1 Back Drawer Center Stile 6"), [47, 49, 22, 23, 29, 35]);
});

test("the row's two drawers: faces the opening + 1/4 all round, slide plates on the rail, as his long drawers", () => {
  const ps = consoleCase.build(BASE).parts;
  assert.deepEqual(byName(ps, "1x1x1/8 Angle - Drawer Long L Bottom 42.5 LP"), [4.75, 47.25, 1, 2, 28.75, 29.75]);
  assert.deepEqual(byName(ps, "1x1x1/8 Angle - Drawer Long R Top 42.5 LP"), [48.75, 91.25, 1, 2, 34.25, 35.25]);
  assert.deepEqual(byName(ps, "1/8 Slide Plate Drawer Long L L 20.5x1.625"), [5, 5.125, 2.25, 22.75, 29, 30.625]);
  assert.deepEqual(byName(ps, "1/8 Slide Plate Drawer Long R R 20.5x1.625"), [90.875, 91, 2.25, 22.75, 29, 30.625]);
  assert.ok(ps.some((p) => p.role === "drawer.row-L.box") && ps.some((p) => p.role === "drawer.row-R.handle.R")); // two handles on a 42-1/2 face (Dave 2026-12-11, "Two handles over 30")
});

test("every bay stops under the row's rail: stiles front and back, doors, the drawer stack, the dividers", () => {
  const ps = consoleCase.build(BASE).parts;
  assert.deepEqual(byName(ps, "2x1 Stile 2 23"), [19, 21, 2, 3, 4, 27]);
  assert.deepEqual(byName(ps, "2x1 Back Stile 5 23"), [75, 77, 22, 23, 4, 27]);
  for (const d of ["door.1", "door.2", "door.3", "door.4"]) assert.equal(+top(ps, d).toFixed(4), 27.25, d);
  assert.equal(+top(ps, "drawer.3-1.face").toFixed(4), 27.25);
  assert.equal(+top(ps, "divider.").toFixed(4), 27);
  // Between the end stiles (which run to the top rail, his "Stile L 31") no bay stile rises above the rail.
  assert.deepEqual(byName(ps, "2x1 Stile L 31"), [3, 5, 2, 3, 4, 35]);
  assert.equal(ps.filter((p) => /^(face|back)\.stile\.\d/.test(p.role) && p.shape !== "item" && worldBox(p as Exclude<Part, { shape: "item" }>)[5] > 27.0001).length, 0);
  const b = consoleCase.build(BASE);
  assert.ok(b.notes.some((n) => n.startsWith("A drawer row across the top: 2 drawers, faces 6-1/2 tall over a 6\" opening, on a 2x1 rail")), b.notes.join("\n"));
});

test("refused in plain words: a bay that no longer fits under the row, a face too short, drawers too wide, a hutch on top", () => {
  const bad = (over: Record<string, unknown>, re: RegExp) => assert.throws(() => consoleCase.build({ ...BASE, ...over }), (e: unknown) => e instanceof Refusal && re.test(e.message), String(re));
  bad({ bays: BASE.bays.map((b, i) => i === 2 ? { w: 22, drawers: { faces: [18.5, 12.5] } } : b) }, /this bay takes 23"/);
  bad({ drawer_row: { face: 3, drawers: 2 } }, /drawer row's face.*too short/);
  bad({ drawer_row: { face: 6.5, drawers: 1 } }, /drawer row.*at most 57-7\/8" wide/);
  bad({ drawer_row: { face: 6.5, drawers: 0 } }, /"drawers" is how many drawers/);
  bad({ drawer_row: { face: 6.5, drawers: 2, size: 3 } }, /no setting called "size"/);
  bad({ bays: BASE.bays.map((b, i) => i === 0 ? { ...b, shelves: [28] } : b) }, /outside the opening/);
  bad({ hutch: { d: 12, h: 72, shelves: [] } }, /drawer row.*hutch.*not decided/);
});

test("a drawer row needs the depth any drawer does, even with no drawer bays below it", () => {
  const shallow = { ...BASE, D: 12, dividers: false, bays: [{ w: 42, door: { pair: true } }, { w: 42, door: { pair: true } }] };
  assert.throws(() => consoleCase.build(shallow), (e: unknown) => e instanceof Refusal && /Drawers need a case at least/.test(e.message));
  assert.ok(consoleCase.build({ ...shallow, D: 25 }).parts.some((p) => p.role === "drawer.row-L.box"));
});
