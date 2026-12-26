// Step 2.9j: a lip stopped at the least distance beside another folds into one sound piece.
// A bend starts tan(angle / 2) x (radius + thickness) in from the edge, and the shop bends round a radius of one thickness.
// The slot that frees a stopped lip is one thickness wide and reaches one thickness past the bend's start.
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { getOC, importSTEP, makeBox, makeCylinder, type Shape3D } from "replicad";
import { Refusal, checkDrawn, drawnParts, flatPattern, sheetGeom, type SheetPart } from "@gerarden-cad/core";
import { foldedSolid, initKernel, sheetStep, stepOfBodies, volumeOf } from "../src/index.ts";
import { facesOf } from "../src/faces.ts";
import { readStep } from "./step-file.ts";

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

test("20 x 12, 11 ga, a lip at 53.13 degrees and one beside it at the least stop, 0.2392 in, and at 0.23921: one valid solid, the volume worked out by hand", async () => {
  const t = 0.1196, rad = Math.PI / 180, back = 2 * t * Math.tan(26.565 * rad), side = 2 * t * Math.tan(21.715 * rad);
  // Flat: the plate in to both bends, and the 2 in beside the back lip less its slot, which starts at the edge and goes one t past the bend; less
  // what the left lip's slot takes past its bend, t x t.
  const flat = (20 - side) * (12 - back) + (2 - t) * back - t * t - t * t;
  // Each lip: the leg past its bend, and the arc at half the thickness, 1.5 t round. The back one is 18 long, the left one 12 less its stop.
  const lips = (stop: number) => 18 * (2 - back + 53.13 * rad * 1.5 * t) + (12 - stop) * (2 - side + 43.43 * rad * 1.5 * t);
  for (const stop of [0.2392, 0.23921]) for (const list of [[BACK, left(stop)], [left(stop), BACK]]) {
    const s = foldedSolid(bent([plate(20, 12, "sheet 11ga"), ...list]).geom, true);
    await sound(s, `${list[0]!.edge} first, ${stop}`, 22);
    near(volumeOf(s), (flat + lips(stop)) * t, 1e-6); // the strip by the slot's wall is at most 0.00001 x 0.2 x 0.1196, under this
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

/** The names of a bent part's faces, a loose one marked. */
function named(list: More[]) {
  const drawn = checkDrawn(list), [part] = drawnParts(drawn, 1) as SheetPart[];
  return facesOf({ steps: [], body: foldedSolid(part!.sheetMetal!.geom, true), bent: part! }, drawn).faces.map((f) => f.name + (f.loose ? " (loose)" : "")).sort();
}
test("a lip that ends a hair from the line of a bend that stops elsewhere keeps its end where the design puts it: 22 faces, all named", () => {
  // The front bend starts at Y 0.2392, but only from X 2 on. The left lip ends at Y 0.2392007 and nothing of that bend is there.
  const lips = [lip("bottom", "up", 90, { from: 2 }), lip("left", "down", 90, { to: 0.2392007 })], five = (l: string) => ["bend far", "bend near", "far", "near", "tip"].map((x) => `${l} > ${x}`);
  const faces = [...five("bottom"), ...five("left"), "bottom > start", "bottom > start relief floor", "bottom > start relief side", "bottom beside bottom > start relief side",
    "left > finish", "left > finish relief floor", "left > finish relief side", "left beside left > finish relief side", "far", "near", "right", "top"].sort();
  assert.equal(faces.length, 22);
  for (const more of [{}, { holes: [{ x: 6, y: 6, d: 1 }] }]) for (const list of [lips, [...lips].reverse()])
    assert.deepEqual(named([plate(20, 12, "sheet 11ga", more), ...list]), "holes" in more ? [...faces, "hole"].sort() : faces);
});

test("a slot's wall a hair from the line of a bend moves onto it only where that bend runs to the corner", () => {
  // The left lip stops 0.3588007 in short, so its slot's wall is at Y 0.3588007 - 0.1196 = 0.2392007. The front bend starts at Y 0.2392.
  const wall = (from: number) => {
    const s = foldedSolid(bent([plate(20, 12, "sheet 11ga"), lip("bottom", "up", 90, { from }), lip("left", "down", 90, { to: 0.3588007 })]).geom, true);
    assert.deepEqual(look(s).slice(0, 2), [1, true]);
    const ys = s.edges.flatMap((e) => [e.startPoint.y, e.endPoint.y]);
    return [0.2392, 0.2392007].map((y) => ys.some((v) => Math.abs(v - y) < 1e-8));
  };
  assert.deepEqual(wall(0), [true, false], "the front lip runs to the corner");
  assert.deepEqual(wall(2), [true, true], "it stops 2 in short, so the wall stays");
});

test("a lip no higher than where its own bend ends has no straight leg, and folds into one valid solid", () => {
  // At 90 degrees the bend ends 0.2392 up. The two lips are the arcs at half the thickness, 1.5 t round, and the left one's leg.
  const t = 0.1196, s = 2 * t, arc = Math.PI / 2 * 1.5 * t;
  for (const stop of [0.3588, 0.3588011, 0.3598]) {
    const list = [lip("bottom", "up", 90, { height: 0.2392 }), lip("left", "down", 90, { to: stop })];
    for (const l of [list, [...list].reverse()]) {
      const shape = foldedSolid(bent([plate(20, 12, "sheet 11ga"), ...l]).geom, true);
      assert.deepEqual(look(shape).slice(0, 2), [1, true], `${stop}, ${l[0]!.edge} first`);
      // Flat: the plate in to both bends, what is left of it between the slot and the front bend, and less the slot's t x t past the left bend.
      near(volumeOf(shape), ((20 - s) * (12 - s) + (stop - t - s) * s - t * t + 20 * arc + (12 - stop) * (2 - s + arc)) * t, 1e-6);
    }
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
  assert.throws(() => sheetStep(geom, flat, name), (e: Error) => e instanceof Refusal && e.message.includes(`"${name}"`) && /folded into a shape that could not be proven right, so no STEP file was written/.test(e.message));
});

test("E08: a folded part the modeller says is not sound is never written to a STEP file either", () => {
  const { geom, flat } = bent([plate(12, 6, "sheet 11ga"), lip("bottom", "up", 90)]);
  const real = getOC().BRepCheck_Analyzer.prototype, was = real.IsValid;
  real.IsValid = () => false;
  try { assert.throws(() => sheetStep(geom, flat, "Tray"), /"Tray".*no STEP file was written/); } finally { real.IsValid = was; }
});

test("E08: a folded part the modeller has lost steel from is never written, though what is left is one valid solid", () => {
  // Seen before step 2.9j: four lips at 53.13 degrees came back as one valid solid of 10 faces, with no plate in it.
  const { geom, flat } = bent([plate(12, 6, "sheet 11ga"), lip("bottom", "up", 90)]);
  const real = getOC().BRepAlgoAPI_Fuse.prototype, was = real.Shape, block = makeBox([0, 0, 0], [12, 6, 0.1196]).wrapped;
  real.Shape = () => block;
  try {
    assert.deepEqual(look(foldedSolid(geom)), [1, true, 6]);
    assert.throws(() => sheetStep(geom, flat, "Tray"), /"Tray".*no STEP file was written/);
  } finally { real.Shape = was; }
});

test("E08: a hole the modeller never cut in a lip is steel the flat does not have, so the fold is not written", () => {
  const { geom, flat } = bent([plate(20, 12, "sheet 11ga"), lip("bottom", "up", 90, { holes: [{ x: 6, y: 1, d: 0.5 }] })]);
  let kind = Object.getPrototypeOf(foldedSolid(geom));
  while (!Object.hasOwn(kind, "cut")) kind = Object.getPrototypeOf(kind);
  const was = kind.cut;
  kind.cut = function (this: Shape3D) { return this; };
  try { assert.throws(() => sheetStep(geom, flat, "Tray"), /"Tray".*no STEP file was written/); } finally { kind.cut = was; }
});

test("E08: round corner reliefs are allowed what they add and no more: four lips of every kind of angle are written, and refused with a 1/4 in hole too few", () => {
  const cuts = { holes: [{ x: 10, y: 6, d: 0.25 }] };
  for (const [stock, angles] of [["sheet 7ga", [90, 90, 90, 90]], ["sheet 11ga", [45, 120, 30, 100]], ["sheet 16ga", [135, 30, 90, 60]]] as const) {
    const lips = EDGE.map((e, i) => lip(e, i % 2 ? "down" : "up", angles[i]!)), { geom, flat } = bent([plate(20, 12, stock, cuts), ...lips]);
    assert.equal(geom.corners.length, 4);
    assert.ok(sheetStep(geom, flat, "Tray").size > 1000, stock);
    // The same fold beside the flat of a plate that has a second hole.
    const two = bent([plate(20, 12, stock, { holes: [...cuts.holes, { x: 12, y: 6, d: 0.25 }] }), ...lips]);
    assert.throws(() => sheetStep(geom, two.flat, "Tray"), /no STEP file was written/, stock);
  }
});

/** The flat's steel, and what the fold adds: its arcs run at half the thickness, and the blank is cut for 0.4 of it (the shop's bend row). */
const steel = ({ geom, flat }: ReturnType<typeof bent>, t: number) =>
  (flat.area + geom.flanges.reduce((sum, f) => sum + (f.b - f.a) * f.flange.angle * Math.PI / 180 * 0.1 * t, 0)) * t;

/** Angles, plain ones among them, whose bend starts under 0.0000004 in short of the slot at the least stop our own message asks for. */
const HAIRS = [["sheet 7ga", 0.1793, [25, 86]], ["sheet 11ga", 0.1196, [53.13, 78.49]], ["sheet 14ga", 0.0747, [48.5, 85]], ["sheet 16ga", 0.0598, [70.42, 78.49]]] as const;
const EDGE = ["bottom", "right", "top", "left"] as const;
const WAYS = [["up", "down"], ["down", "up"], ["up", "up"], ["down", "down"]] as const;

test("the quick part of the sweep: every gauge that bends, each corner, both ends, both orders, at the least stop and a little past it", () => {
  let pair = 0;
  for (const c of [0, 1, 2, 3]) for (const end of ["from", "to"] as const) for (const [k, past] of [0, 0.00001, 0.0001, 0.001].entries()) {
    const [stock, t, hairs] = HAIRS[(c + k) % 4]!, angle = hairs[(pair + c) % 2]!, [runs, stops] = WAYS[pair % 4]!;
    const least = Math.ceil((2 * t * Math.tan(angle * Math.PI / 360) + t) * 1e4) / 1e4, stop = +(least + past).toFixed(5);
    // A lip starts at the corner before it: the one that stops at its start stands after the one that runs to that corner.
    const [run, short] = end === "from" ? [EDGE[c]!, EDGE[(c + 1) % 4]!] : [EDGE[(c + 1) % 4]!, EDGE[c]!];
    const lips = [lip(run, runs, angle), lip(short, stops, pair % 3 ? 90 : 43.43, { [end]: stop })];
    for (const list of [lips, [...lips].reverse()]) {
      const sheet = bent([plate(20, 12, stock), ...list]), what = `${stock}, ${run} at ${angle}, ${short} ${end} ${stop}, ${list[0]!.edge} first`;
      const s = foldedSolid(sheet.geom, true);
      assert.deepEqual(look(s).slice(0, 2), [1, true], what);
      near(volumeOf(s), steel(sheet, t), 1e-6, what);
    }
    pair++;
  }
  assert.equal(pair, 32);
});

test("E08: with holes, a slot and a notch in the plate and holes in both lips, the forming shop's file holds one sound piece, by its name, however long", async () => {
  const name = `Left "outer" leg wrap ${"x".repeat(300)}`;
  const cuts = { holes: [{ x: 5, y: 1, d: 0.5 }], slots: [{ x: 7, y: 1, w: 1, h: 0.5, r: 0.25 }] };
  const base = plate(20, 12, "sheet 11ga", { holes: [{ x: 6, y: 6, d: 1 }], slots: [{ x: 12, y: 6, w: 2, h: 0.5, r: 0 }], notches: [{ edge: "bottom", at: 8, w: 1, depth: 0.5 }] });
  const lips = [{ ...BACK, ...cuts }, { ...left(), ...cuts }];
  for (const list of [lips, [...lips].reverse()]) {
    const { geom, flat } = bent([base, ...list]), plain = bent([plate(20, 12, "sheet 11ga"), BACK, left()]);
    // Each lip loses a 1/2 in hole and a 1 x 1/2 slot with round ends, 1/4 and a 1/2 in circle; the plate a 1 in hole, 2 x 1/2 and 1 x 1/2.
    const lost = 2 * (Math.PI / 16 + 0.25 + Math.PI / 16) + Math.PI / 4 + 1 + 0.5, folded = steel(plain, 0.1196) - lost * 0.1196;
    const text = await sheetStep(geom, flat, name).text();
    assert.deepEqual(readStep(text).products.map((p) => p.name).sort(), [`${name} / flat`, `${name} / folded`]);
    getOC().Interface_Static.SetCVal("xstep.cascade.unit", "MM");
    const both = ((await importSTEP(new Blob([text]))) as unknown as { solids: Shape3D[] }).solids;
    assert.deepEqual(both.map(valid), [true, true]);
    [folded, flat.area * 0.1196].forEach((v, i) => near(volumeOf(both[i]!) / 25.4 ** 3, v, 1e-5, `body ${i}`)); // CAD: read in millimetres
  }
});

test("E10: a hole drilled after the lips are joined, beside the slot, takes its own steel and leaves one sound piece", () => {
  const s = foldedSolid(bent([plate(20, 12, "sheet 11ga"), BACK, left()]).geom, true);
  // 1/4 in through the plate, its middle 0.4 in along and 0.4 in in from the corner: 0.15 in clear of the bends and the slot's floor.
  const drilled = s.cut(makeCylinder(0.125, 1, [0.4, 11.6, -0.5], [0, 0, 1])) as Shape3D;
  assert.deepEqual(look(drilled), [1, true, 23]);
  near(volumeOf(s) - volumeOf(drilled), Math.PI / 64 * 0.1196, 1e-7);
});

test("four lips, each at 53.13 degrees and three of them stopped at the least, 0.2392, beside the next: one valid solid with all its steel", async () => {
  const edges = [...EDGE].reverse();
  for (const list of [EDGE, edges]) for (const ways of [["up", "down"], ["up", "up"]] as const) {
    const sheet = bent([plate(20, 12, "sheet 11ga"), ...list.map((e) => lip(e, ways[EDGE.indexOf(e) % 2]!, 53.13, e === "bottom" ? {} : { from: 0.2392 }))]);
    const s = foldedSolid(sheet.geom, true);
    await sound(s, "four lips", 45);
    near(volumeOf(s), steel(sheet, 0.1196), 1e-3); // the round relief where the front and left lips both run full is a hair over (sheet-step.ts)
  }
});

test("a plate with no lips is its own plain plate, in the file too", () => {
  const none = sheetGeom(bent([plate(12, 6, "sheet 11ga"), lip("bottom", "up", 90)]).geom.row, { w: 12, h: 6 }, []);
  assert.deepEqual(look(foldedSolid(none)), [1, true, 6]);
  assert.ok(sheetStep(none, flatPattern(none), "Plate").size > 1000);
});
