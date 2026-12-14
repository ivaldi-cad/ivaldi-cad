// HRPO panels in doors and drawer faces. The house docs decide them: a drawer face is an angle frame "holding the 3/4" wood or HRPO
// panel" (case-goods-common, Dave 2026-11-09); R36 puts a strap at the top and bottom edge of "every framed panel: doors, drawer faces,
// and side and back panels, wood or HRPO"; R43 sizes HRPO like wood and mesh, angle OD - 5/8 (Brandon 2026-12-01); R46: laser-cut HRPO
// door panels are in-house work. Client B's base r3 is the golden that holds them (goldens/kitchens/). Shop numbers are literals.
import { test } from "node:test";
import assert from "node:assert/strict";
import { caseGoods, consoleCase, cutList, worldBox, type Part } from "../src/index.ts";
import { Refusal } from "../src/design.ts";
// A part's box; a bought item has none, so it fails here by its role.
const boxOf = (p: Part) => { assert.ok(p.shape !== "item", `${p.role} is a bought item, with no box`); return worldBox(p); };

const refuses = (p: Record<string, unknown>, re: RegExp) => assert.throws(() => caseGoods.build(p), (e: unknown) => e instanceof Refusal && re.test(e.message), String(re));
// Client B's drawer bank: a 34 opening, faces 6-1/2, 9-1/2, 13 (his r3 sheet 5: 34-1/2 wide faces, HRPO 33-7/8 x 5-7/8, 8-7/8, 12-3/8).
const BANK = { W: 44, D: 24, H: 36, finish: "raw-permalac", panel_wood: "walnut 3/4", side_panels: "hrpo", back: "closed", bays: [{ w: 34, drawers: { faces: [6.5, 9.5, 13], fill: "hrpo" } }] };
const sheets = (ps: Part[], re: RegExp) => ps.filter((p) => p.shape === "sheet" && re.test(p.role));

test("HRPO drawer faces: one 16 ga laser sheet a face at angle OD - 5/8, his r3 sizes, on two straps flush with its edges; no boards", () => {
  const ps = caseGoods.build(BANK).parts;
  const faces = sheets(ps, /\.face\.hrpo$/);
  assert.deepEqual(faces.map((p) => p.shape === "sheet" ? [p.w, p.h, p.stock, p.process] : []), [
    [33.875, 5.875, "sheet 16ga", "laser"], [33.875, 8.875, "sheet 16ga", "laser"], [33.875, 12.375, "sheet 16ga", "laser"]]);
  assert.equal(ps.filter((p) => /\.face\.plank\./.test(p.role)).length, 0);
  for (const f of faces) {
    const pre = f.role.replace(/\.hrpo$/, "");
    const straps = ps.filter((p) => p.role.startsWith(`${pre}.strap.`));
    assert.equal(straps.length, 2, pre);
    const b = boxOf(f), z = straps.map((s) => boxOf(s)).sort((a, c) => a[4]! - c[4]!);
    assert.ok(Math.abs(z[0]![4]! - b[4]!) < 1e-6 && Math.abs(z[1]![5]! - b[5]!) < 1e-6, `${pre}: straps flush with the panel's edges`);
    for (const s of straps) assert.ok(s.shape === "linear" && Math.abs(s.length - 34.125) < 1e-9, s.name);
  }
  const cl = cutList(ps);
  assert.deepEqual(cl.laser.filter((l) => /^33-7\/8 x /.test(l.sizeText)).map((l) => [l.qty, l.sizeText]), [[1, "33-7/8 x 5-7/8"], [1, "33-7/8 x 8-7/8"], [1, "33-7/8 x 12-3/8"]]);
});

test("HRPO door boxes: a door's box takes \"hrpo\"; his base door 3 (24 x 30 face) holds a 21-3/8 x 27-3/8 panel on two straps 21-5/8", () => {
  const p = { W: 33.5, D: 24, H: 36, finish: "raw-permalac", panel_wood: "walnut 3/4", side_panels: "hrpo", back: "closed",
    bays: [{ w: 23.5, door: { hinge: "L", boxes: [{ fill: "hrpo", h: 28 }], handle: "stainless" } }] };
  const ps = caseGoods.build(p).parts;
  const panel = sheets(ps, /^door\.1\.box1\.hrpo$/);
  assert.equal(panel.length, 1);
  assert.ok(panel[0]!.shape === "sheet");
  assert.deepEqual([panel[0]!.w, panel[0]!.h], [21.375, 27.375]);
  const straps = ps.filter((x) => x.role.startsWith("door.1.box1.strap."));
  assert.deepEqual(straps.map((s) => s.shape === "linear" ? s.length : 0), [21.625, 21.625]);
  assert.ok(ps.some((x) => x.role === "door.1.handle"), "an HRPO door keeps its handle (R13 is for all-mesh doors)");
  const b = caseGoods.build(p);
  assert.match(b.notes.join("\n"), /angle boxes bottom to top HRPO 28;/);
  assert.ok(consoleCase.customer(p).spec.some((s) => /^1 door, a steel panel\.$/.test(s)), consoleCase.customer(p).spec.join("\n"));
});

test("HRPO is refused where it does not fit: too short a box or face for its two straps, mesh on a drawer face", () => {
  const door = (h: number) => ({ hinge: "L", boxes: [{ fill: "hrpo", h }, { fill: "mesh", h: 28 - h }] });
  refuses({ W: 33.5, D: 24, H: 36, finish: "raw-permalac", panel_wood: "walnut 3/4", back: "closed", bays: [{ w: 23.5, door: door(3) }] }, /box 1: a 3" box holds a 2-3\/8" panel, too short for its top and bottom straps \(R36\)/);
  refuses({ ...BANK, bays: [{ w: 34, drawers: { faces: [6.5, 9.5, 13], fill: "mesh" } }] }, /no mesh on drawer faces \(R12\)/);
});
