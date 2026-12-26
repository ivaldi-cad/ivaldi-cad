// Step 2.9j: a lip stopped at the least distance beside another folds into one sound piece.
// A bend starts tan(angle / 2) x (radius + thickness) in from the edge, and the shop bends round a radius of one thickness.
// The slot that frees a stopped lip is one thickness wide and reaches one thickness past the bend's start.
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { getOC, importSTEP, type Shape3D } from "replicad";
import { Refusal, checkDrawn, drawnParts, type SheetPart } from "@gerarden-cad/core";
import { foldedSolid, initKernel, sheetStep, stepOfBodies, volumeOf } from "../src/index.ts";

before(() => initKernel());

type More = Record<string, unknown>;
const plate = (w: number, h: number, stock: string, more: More = {}) => ({ kind: "plate", name: "Base", plane: "top", at: [0, 0, 1], stock, w, h, ...more });
const lip = (edge: string, way: string, angle: number, more: More = {}) => ({ kind: "flange", name: edge, plate: "Base", edge, height: 2, angle, way, ...more });
function bent(list: More[]) {
  const [part] = drawnParts(checkDrawn(list), 1) as SheetPart[];
  return part!.sheetMetal!;
}
const near = (a: number, b: number, eps: number, what = "") => assert.ok(Math.abs(a - b) < eps, `${what} ${a} vs ${b}`);
function valid(s: Shape3D): boolean {
  const check = new (getOC().BRepCheck_Analyzer)(s.wrapped);
  try { return check.IsValid(); } finally { check.delete(); }
}
/** How many solids, whether they are valid, how many faces. */
const look = (s: Shape3D) => [(s as unknown as { solids: Shape3D[] }).solids?.length ?? 1, valid(s), s.faces.length];
/** One valid solid as it is folded and as a fresh program reads it back from the STEP file, the same volume both times. */
async function sound(s: Shape3D, what: string, faces?: number) {
  const seen = look(s);
  assert.deepEqual(seen, [1, true, faces ?? seen[2]], what);
  getOC().Interface_Static.SetCVal("xstep.cascade.unit", "MM");
  const back = await importSTEP(stepOfBodies([{ name: what, shape: s }])) as Shape3D;
  assert.deepEqual(look(back), seen, `${what}, read back`);
  near(volumeOf(back) / 25.4 ** 3, volumeOf(s), 1e-6, `${what}, read back`); // CAD: read in millimetres
}

/** Case 1: the back lip's bend starts 0.2392 x tan 26.565 = 0.1195997 in, and the left lip's slot has its wall 0.2392 - 0.1196 = 0.1196 in. */
const BACK = lip("top", "up", 53.13, { from: 2 }), left = (from = 0.2392) => lip("left", "down", 43.43, { from });

test("20 x 12, 11 ga, a lip at 53.13 degrees and one beside it at the least stop, 0.2392 in: one valid solid, the volume worked out by hand", async () => {
  const t = 0.1196, rad = Math.PI / 180, back = 2 * t * Math.tan(26.565 * rad), side = 2 * t * Math.tan(21.715 * rad);
  // Flat: the plate in to both bends, and the 2 in beside the back lip less its slot, which starts at the edge and goes one t past the bend; less
  // what the left lip's slot takes past its bend, t x t.
  const flat = (20 - side) * (12 - back) + (2 - t) * back - t * t - t * t;
  // Each lip: the leg past its bend, and the arc at half the thickness, 1.5 t round. The back one is 18 long, the left one 12 - 0.2392.
  const lips = 18 * (2 - back + 53.13 * rad * 1.5 * t) + 11.7608 * (2 - side + 43.43 * rad * 1.5 * t);
  for (const list of [[BACK, left()], [left(), BACK]]) {
    const s = foldedSolid(bent([plate(20, 12, "sheet 11ga"), ...list]).geom, true);
    await sound(s, `${list[0]!.edge} first`, 22);
    near(volumeOf(s), (flat + lips) * t, 1e-6); // the hair is 0.0000003 x 0.2 x 0.1196, far under this
  }
});

test("12 x 9, 7 ga, a lip down on the right 0.5369 in short of one up on the back, both at 89.84 degrees: the same solid in both orders", async () => {
  // Each bend starts 0.3586 x tan 44.92 = 0.3576000 in, the slot's wall is 0.5369 - 0.1793 = 0.3576 in: 4 thousand-millionths apart.
  const t = 0.1793, a = 89.84 * Math.PI / 180, s = 2 * t * Math.tan(a / 2), more = { height: 0.958 };
  const right = lip("right", "down", 89.84, { from: 2.25, to: 0.5369, ...more }), back = lip("top", "up", 89.84, { to: 2.25, ...more });
  // Flat: the plate in to both bends, and the edge each lip leaves 2.25 in of, less its slot's t. At the shared corner the slot reaches the
  // back bend, so nothing is left there. Each of the three slots also takes t x t past its bend.
  const flat = (12 - s) * (9 - s) + 2 * (2.25 - t) * s - 3 * t * t;
  const lips = (9.75 + 9 - 2.25 - 0.5369) * (0.958 - s + a * 1.5 * t);
  for (const list of [[right, back], [back, right]]) {
    const shape = foldedSolid(bent([plate(12, 9, "sheet 7ga"), ...list]).geom, true);
    await sound(shape, `${list[0]!.edge} first`, 26);
    near(volumeOf(shape), (flat + lips) * t, 1e-6);
  }
});

/** A folded part whose lip was put past the plate's end: the modeller makes two sound pieces of it. No drawing gives this one. */
function apart() {
  const { geom, flat } = bent([plate(12, 6, "sheet 11ga", { holes: [{ x: 2, y: 3, d: 0.5 }] }), lip("bottom", "up", 90)]);
  return { geom: { ...geom, flanges: geom.flanges.map((f) => ({ ...f, a: 14, b: 16 })) }, flat };
}
test("E08: a folded part that is not one piece is never written to a STEP file, and the refusal names it, however long its name", () => {
  const { geom, flat } = apart(), name = `Left "outer" leg wrap ${"x".repeat(300)}`;
  assert.deepEqual(look(foldedSolid(geom, true)), [2, true, 15]); // the plate's 6 and its hole's 1; the lip's 2 bends, 2 sides, tip, start and 2 ends
  assert.throws(() => sheetStep(geom, flat, name), (e: Error) => e instanceof Refusal && e.message.includes(`"${name}"`) && /no STEP file was written/.test(e.message));
});

test("E08: a folded part the modeller says is not sound is never written to a STEP file either", () => {
  const { geom, flat } = bent([plate(12, 6, "sheet 11ga"), lip("bottom", "up", 90)]);
  const real = getOC().BRepCheck_Analyzer.prototype, was = real.IsValid;
  real.IsValid = () => false;
  try { assert.throws(() => sheetStep(geom, flat, "Tray"), /"Tray".*no STEP file was written/); } finally { real.IsValid = was; }
});
