// R68 (chunk 5e): every door through its swing and every drawer through its
// travel, sampled against the interference engine. A door turns about its
// hinge pins, out from the front, to 90 degrees; a drawer (its face, box and the
// strap under it) runs straight out the length of its slide. Proof that the
// check fails when something stands in the way, or a box is too tall for its
// opening.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { caseGoods, type ItemPart, type Part, type SheetPart } from "@gerarden-cad/core";
import { failed, runChecks, type Check } from "../src/index.ts";

const T = "case.console@1";
const CLIENT_D = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../../goldens/consoles/client-d-v3r7.case.json"), "utf8")).params;
const CLIENT_E = { W: 45, D: 17, H: 36, finish: "black-matte", panel_wood: "walnut 3/4", bays: [{ w: 35, drawers: { faces: [6.5, 9.5, 13] } }], side_panels: "wood", back: "open" };
const MIXED = { W: 57, D: 20, H: 30, bays: [{ w: 14.5, door: { hinge: "L" } }, { w: 14, drawers: { faces: [6.5, 7, 9.5] } }, { w: 14.5, door: { hinge: "R" } }], side_panels: "wood", back: "closed", dividers: true };
const r68 = (cs: Check[]) => { const c = cs.find((x) => x.rule === "R68"); assert.ok(c); return c; };
const run = (p: Record<string, unknown>, mut?: (ps: Part[]) => void) => { const ps = caseGoods.build(p).parts; mut?.(ps); return runChecks(ps, { template: T }); };
/** A 1 in steel block standing where nothing should be. */
const block = (ps: Part[], x: number, y: number, z: number) => {
  const any = ps.find((q): q is SheetPart => q.shape === "sheet")!;
  ps.push({ ...any, id: "stray", role: "stray.block", name: "Stray block 1x1", w: 1, h: 1, holes: [], r: 0, place: { o: [x - 0.5, y - 0.5, z], x: [1, 0, 0], y: [0, 1, 0] } });
};

test("Client D's two doors swing to 90 degrees clear of everything", () => {
  const c = r68(run(CLIENT_D));
  assert.equal(c.state, "PASS");
  assert.equal(c.measured, "2 doors to 90 degrees, 0 drawers out the length of their slides; nothing in the way");
});

test("Client E's three drawers run out 12 in clear; the mixed console's doors and drawers too; every check then passes", () => {
  assert.equal(r68(run(CLIENT_E)).measured, "0 doors to 90 degrees, 3 drawers out the length of their slides; nothing in the way");
  const cs = run(MIXED);
  assert.equal(r68(cs).state, "PASS");
  assert.deepEqual(failed(cs), []);
  assert.equal(r68(run({ ...MIXED, bays: MIXED.bays.map((b) => ("door" in b ? { w: b.w } : b)) })).measured, "0 doors to 90 degrees, 3 drawers out the length of their slides; nothing in the way");
});

test("no doors or drawers: N/A", () => {
  assert.equal(r68(run({ ...CLIENT_D, bays: CLIENT_D.bays.map((b: Record<string, unknown>) => ({ w: b.w, cord_hole: b.cord_hole })) })).state, "N/A");
});

test("caught R68: a block in the left door's swing; a block in front of a drawer; a box too tall for its opening", () => {
  // Client D's left door hinges on the left at about x 4.4: at 90 degrees it stands out in front of the case along x 4 to 5.
  const door = r68(run(CLIENT_D, (ps) => block(ps, 4.5, -6, 9)));
  assert.equal(door.state, "FAIL");
  assert.match(door.parts![0]!, /^Door L at \d+ degrees: into Stray block 1x1/);
  // In front of the left of its two handles (a 35-1/2 face, over 30: two at the quarter points, Dave 2026-12-11), at x 13-3/4.
  const drawer = r68(run(CLIENT_E, (ps) => block(ps, 13.75, -6, 30.5)));
  assert.equal(drawer.state, "FAIL");
  // The drawer's handle runs out with it (QA 2026-12-09, M17) and, standing 1-1/2 proud of the face, meets the block first.
  assert.match(drawer.parts![0]!, /^Drawer Top \d+(\.\d+)? in out: handle into Stray block 1x1/);
  const tall = r68(run(CLIENT_E, (ps) => { const b = ps.find((q): q is ItemPart => q.role === "drawer.1-2.box")!; b.bodies = b.bodies!.map((x) => ({ ...x, box: [x.box[0], x.box[1], x.box[2], x.box[3], x.box[4], x.box[5] + 0.75] })); }));
  assert.equal(tall.state, "FAIL");
  assert.match(tall.parts!.join("\n"), /^Drawer Mid 0 in out: box into 1x1 Drawer Rail Back z26\.5 35/m);
});
