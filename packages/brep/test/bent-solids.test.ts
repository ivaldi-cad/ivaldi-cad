// Step 3.1i: the exact solid of a bent plate is its folded shape where the design puts it, for the STEP, GLB and STL files.
// 11 ga is 0.1196 in, T. The shop bends round a radius of one thickness, so at 90 degrees a bend takes 2 T of the plate and 2 T of the
// lip, and is a quarter ring from T to 2 T.
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { getOC, type Shape3D } from "replicad";
import { checkDrawn, drawnParts, flatPattern, placement, Refusal, sheetGeom, type Part, type SheetPart } from "@gerarden-cad/core";
import { boxOf, foldedSolid, initKernel, sheetStep, solid, solids, volumeOf } from "../src/index.ts";
import { readStep } from "./step-file.ts";

before(() => initKernel());

const T = 0.1196, PI = Math.PI;
type More = Record<string, unknown>;
const plate = (more: More = {}) => ({ kind: "plate", name: "Tray", plane: "top", at: [0, 0, T], stock: "sheet 11ga", w: 12, h: 6, ...more });
const lip = (edge: string, more: More = {}) => ({ kind: "flange", name: `${edge} lip`, plate: "Tray", edge, height: 2, angle: 90, way: "up", ...more });
const build = (...list: More[]) => drawnParts(checkDrawn(list), 1) as SheetPart[];
const fold = (p: Part): Shape3D => solids([p], true)[0]!.shape;
const near = (a: number, b: number, eps: number, what = "") => assert.ok(Math.abs(a - b) <= eps, `${what} ${a}, not ${b}`);
const boxIs = (s: Shape3D, want: number[], what = "") => boxOf(s).forEach((x, i) => near(x, want[i]!, 1e-5, `${what} side ${i}:`));
/** A 12 x 6 plate with one 2 in lip along its 12: the plate in to the bend, the leg past it, and the quarter ring. */
const ONE = 12 * (6 - 2 * T) * T + 12 * (2 - 2 * T) * T + 12 * PI / 4 * ((2 * T) ** 2 - T ** 2);
function valid(s: Shape3D): boolean {
  const check = new (getOC().BRepCheck_Analyzer)(s.wrapped);
  try { return check.IsValid(); } finally { check.delete(); }
}
const count = (s: Shape3D) => (s as unknown as { solids?: Shape3D[] }).solids?.length ?? 1;

test("a bent plate's solid is its fold where the design puts it: flat, stood on the front, and leaning 37 degrees moved by a minus", () => {
  const [p] = build(plate(), lip("bottom")) as [SheetPart], c = Math.cos(37 * PI / 180), s = Math.sin(37 * PI / 180);
  // In its own frame it is 12 x 6 x 2. Leaning, its x runs c along and s up, and what stands up off it goes s back and c up.
  for (const [what, part, box] of [
    ["flat", p, [0, 12, 0, 6, 0, 2]],
    ["on the front", build(plate({ plane: "front", at: [-10.0625, 20, 5] }), lip("bottom"))[0]!, [-10.0625, 1.9375, 20 + T - 2, 20 + T, 5, 11]],
    ["leaning", { ...p, place: placement([-10, -20.12345, 5], [c, 0, s], [0, 1, 0]) }, [-10 - 2 * s, -10 + 12 * c, -20.12345, -14.12345, 5, 5 + 12 * s + 2 * c]],
  ] as const) {
    const shape = fold(part);
    boxIs(shape, [...box], what);
    near(volumeOf(shape), ONE, 1e-6, what);
    assert.deepEqual([count(shape), valid(shape)], [1, true], what);
  }
});

/** The flat's steel, and what the fold adds: its arcs run at half the thickness, and the blank is cut for 0.4 of it (the bend row). */
const steel = (p: SheetPart) => (p.sheetMetal!.flat.area + p.sheetMetal!.geom.flanges.reduce((sum, f) => sum + (f.b - f.a) * f.flange.angle * PI / 180 * 0.1 * T, 0)) * T;

test("E08: a lip stopped short at both ends, four lips, and cuts in the plate and in a lip are each one sound solid with all their steel", () => {
  // Stopped 1 in short at both ends: 10 in of lip, and each of the two slots takes T x 3 T of the plate, 2 T of it beside the bend.
  const ends = 12 * 6 - 10 * 2 * T - 2 * T * 3 * T, leg = 10 * (2 - 2 * T) + 10 * PI / 2 * 1.5 * T;
  const short = lip("bottom", { from: 1, to: 1 }), cuts = { holes: [{ x: 3, y: 1, d: 0.5 }], slots: [{ x: 6, y: 1, w: 1, h: 0.5, r: 0.25 }] };
  // A 1/2 in hole is pi/16, a 1 x 1/2 slot with round ends 1/4 + pi/16 more, a square one 1/2, and a 1 x 1/2 notch 1/2.
  const base = { holes: [{ x: 3, y: 3, d: 0.5 }], slots: [{ x: 8, y: 3, w: 1, h: 0.5, r: 0 }], notches: [{ edge: "top", at: 6, w: 1, depth: 0.5 }] };
  for (const [what, parts, want] of [
    ["stopped short", build(plate(), short), (ends + leg) * T],
    ["with cuts", build(plate(base), { ...short, ...cuts }), (ends + leg - 3 * PI / 16 - 0.25 - 1) * T],
  ] as const) {
    const s = fold(parts[0]!);
    assert.deepEqual([count(s), valid(s)], [1, true], what);
    near(volumeOf(s), want, 1e-6, what);
    boxIs(s, [0, 12, 0, 6, 0, 2], what);
  }
  const [four] = build(plate(), ...["bottom", "right", "top", "left"].map((e) => lip(e))) as [SheetPart], tray = fold(four);
  assert.deepEqual([count(tray), valid(tray)], [1, true]);
  boxIs(tray, [0, 12, 0, 6, 0, 2], "four lips");
  const over = volumeOf(tray) - steel(four);
  assert.ok(over > 0 && over < 5e-3, `four lips: ${over} over, the bend's wider start beside the four round reliefs (sheet-step.ts)`);
});

test("only who asks for folds gets one: for the drawings a bent plate is refused by name still, also when its fold is kept", () => {
  const parts = build(plate(), lip("bottom"));
  fold(parts[0]!);
  assert.throws(() => solids(parts), (e: Error) => e instanceof Refusal && /Tray 12 x 6/.test(e.message));
  assert.throws(() => solid(parts[0]!), Refusal);
});

test("a kept fold is given again for the same plate, and never for a changed lip or a changed bend row", () => {
  const [two] = build(plate(), lip("bottom")) as [SheetPart], [three] = build(plate(), lip("bottom", { height: 3 })) as [SheetPart];
  const first = fold(two);
  boxIs(fold(three), [0, 12, 0, 6, 0, 3], "3 in lip");
  // The same plate by a shop that bends round 1/4 in: the ring runs from 0.25 to 0.25 + T, and the bend takes 0.25 + T.
  const row = { ...two.sheetMetal!.geom.row, inside_r: 0.25 }, geom = sheetGeom(row, { w: 12, h: 6 }, two.sheetMetal!.geom.flanges.map((f) => f.flange)), b = 0.25 + T;
  const theirs = fold({ ...two, sheetMetal: { ...two.sheetMetal!, geom, flat: flatPattern(geom) } });
  near(volumeOf(theirs), 12 * (6 - b + 2 - b) * T + 12 * PI / 4 * (b ** 2 - 0.25 ** 2), 1e-6, "the other row");
  assert.equal(fold(structuredClone(two)), first, "undone: the first one again");
  near(volumeOf(first), ONE, 1e-6);
});

test("E08: a fold the modeller lost steel from is refused by the plate's name and never kept", () => {
  const name = `Left outer leg wrap ${"x".repeat(300)}`, [p] = build({ ...plate(), name }, { ...lip("top"), plate: name }) as [SheetPart];
  const real = getOC().BRepAlgoAPI_Fuse.prototype, was = real.Shape, box = solids(drawnParts(checkDrawn([plate()]), 1))[0]!.shape.wrapped;
  real.Shape = () => box; // one valid solid, the plate with no lip
  try { assert.throws(() => fold(p), (e: Error) => e instanceof Refusal && e.message.includes(`"${p.name}"`) && /could not be proven right, so no STEP, GLB or STL file was written/.test(e.message)); } finally { real.Shape = was; }
  near(volumeOf(fold(p)), ONE, 1e-6, "with the modeller let be");
});

test("the forming shop's file has the flat clear beside the fold, 1 in to the right of it", async () => {
  // Up on the left, the fold runs 0 to 12 in X. Down at 135 on the right, it runs past 12: nothing of the flat is over it either.
  for (const more of [lip("left"), lip("right", { angle: 45, way: "down" })]) {
    const { geom, flat } = build(plate(), more)[0]!.sheetMetal!, { products } = readStep(await sheetStep(geom, flat, "Tray").text());
    const [fold, plan] = ["folded", "flat"].map((k) => products.find((p) => p.name === `Tray / ${k}`)!.box as number[]) as [number[], number[]];
    near(plan[0]!, fold[1]! + 1, 1e-6, "the gap");
    near(plan[1]! - plan[0]!, flat.w, 1e-6); near(plan[3]! - plan[2]!, flat.h, 1e-6);
  }
});
