// WORKLIST D2 (spec sections 4 and 10): a plate made from a sketch builds, weighs and lists like the form plate of the
// same shape, sits where the sketch is drawn, and takes nothing its sketch decides.
import { test } from "node:test";
import assert from "node:assert/strict";
import gerarden from "../src/rules/gerarden.json" with { type: "json" };
import { buildDesign, checkDrawn, cutList, drawnParts, loadRuleSet, platesOf, Refusal, SCHEMA, sketchTools as T, STOCK, weight, worldBox, type Design, type RuleSet, type SheetPart } from "../src/index.ts";

const S0 = T.newSketch("Sketch 1", "front", [0, 0, 0]);
const SK1 = T.circle(T.rectangle(S0, [0, 0], [6, 4]).sketch, [3, 2], [3.25, 2]).sketch;
const BASE = { kind: "plate", name: "Base", stock: "sheet 11ga", sketch: "Sketch 1" };
const FORM = { kind: "plate", name: "Base", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: 6, h: 4, holes: [{ x: 3, y: 2, d: 0.5 }] };
const RAIL = { kind: "member", name: "Rail", stock: "tube 1x1 16ga", from: [0, 30, 10], to: [24, 30, 10] };
const blank = (...drawn: unknown[]): Design => ({ schema: SCHEMA, customer: "Shop Stock", job: "Sketch", item: "Sketch", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: drawn as Design["drawn"] });
const sheetOf = (d: Design) => buildDesign(d).parts.find((p) => p.where === "Base") as SheetPart;
const refused = (list: unknown[], why: RegExp, rules?: RuleSet) => assert.throws(() => checkDrawn(list, rules), (e: unknown) => e instanceof Refusal && why.test((e as Error).message), String(why));

test("a plate made from a sketch weighs and lists as the same plate drawn by the form (spec test 6)", () => {
  const a = buildDesign(blank(SK1, BASE)), b = buildDesign(blank(SK1, FORM));
  assert.deepEqual(cutList(a.parts), cutList(b.parts));
  assert.ok(Math.abs(weight(a.parts[0]!) - weight(b.parts[0]!)) <= 1e-12);
  const p = a.parts[0] as SheetPart;
  assert.deepEqual([p.id, p.role, p.name, p.w, p.h, p.r, p.holes, p.slots, p.notches], ["d2", "drawn.2", "Base 6 x 4", 6, 4, 0, [{ x: 3, y: 2, d: 0.5 }], [], []]);
  assert.equal(p.outline!.id, "sketch Sketch 1");
  assert.deepEqual(platesOf([SK1, BASE, FORM] as never), [FORM]);
});

test("the plate sits exactly where its sketch is drawn, on every plane and with toward (Review Focus 3)", () => {
  const t = (STOCK.get("sheet 11ga") as { t: number }).t;
  const box = (plane: "front" | "top" | "side", toward = false) => worldBox(sheetOf(blank(T.rectangle(T.newSketch("Sketch 1", plane, [10, 2, 6], toward), [2, 1], [8, 5]).sketch, BASE)));
  const near = (a: readonly number[], b: readonly number[]) => a.forEach((x, i) => assert.ok(Math.abs(x - b[i]!) <= 1e-9, `${a} vs ${b}`));
  near(box("front"), [12, 18, 2, 2 + t, 7, 11]);
  near(box("top"), [12, 18, 3, 7, 6 - t, 6]);
  near(box("side"), [10 - t, 10, 4, 10, 7, 11]);
  near(box("front", true), [12, 18, 2 - t, 2, 7, 11]);
  const holed = T.circle(T.rectangle(T.newSketch("Sketch 1", "front", [10, 2, 6]), [2, 1], [8, 5]).sketch, [5, 3], [5.25, 3]).sketch;
  assert.deepEqual(sheetOf(blank(holed, BASE)).holes, [{ x: 3, y: 2, d: 0.5 }]);
});

test("a plate made from a sketch takes nothing its sketch decides, each refused in plain words", () => {
  refused([SK1, { ...BASE, w: 6, h: 4 }], /^"Base" is made from "Sketch 1", so it takes no width or height of its own; change the sketch\.$/);
  refused([SK1, { ...BASE, r: 0.25, shape: [] }], /^"Base" is made from "Sketch 1", so it takes no corner radius of its own; change the sketch\.$/);
  refused([SK1, { ...BASE, chamfer: 1, notches: [{ edge: "top", at: 3, w: 1, depth: 0.5 }], shape: [{ x: 0, y: 0 }] }], /so it takes no chamfer, notches or corners of its own; change the sketch\.$/);
  refused([SK1, { ...BASE, plane: "front", at: [0, 0, 0] }], /^"Base" sits where "Sketch 1" is drawn, so it takes no plane or at of its own; take them out\.$/);
  refused([SK1, { ...BASE, toward: true }], /^"Base" sits where "Sketch 1" is drawn, so it takes no toward of its own; take it out\.$/);
  refused([SK1, { ...BASE, holes: [{ x: 1, y: 1, d: 0.5 }] }], /^"Base" is made from "Sketch 1": draw its holes there as circles, and take out "holes"\.$/);
  refused([SK1, { ...BASE, slots: [{ x: 3, y: 2, w: 2, h: 0.5, r: 0.25 }] }], /^"Base" is made from "Sketch 1": draw its slots there with the slot tool, and take out "slots"\.$/);
  assert.doesNotThrow(() => checkDrawn([SK1, { ...BASE, holes: [], slots: [] }]));
  refused([SK1, { ...BASE, stock: "walnut 3/4", grain: "lengthwise" }], /^"Base": a plate made from a sketch is cut from a sheet or plate for now, and Black walnut 3\/4 is wood; draw a wood panel with the plate form\.$/);
  refused([SK1, { ...BASE, stock: "tube 1x1 16ga" }], /^"Base": 1x1 tube is not a sheet or plate; a plate made from a sketch is cut from one of those\.$/);
  refused([SK1, { ...BASE, grain: "lengthwise" }], /^"Base": grain is for wood; 11 ga has none\.$/);
  refused([SK1, { ...BASE, sketch: 3 }], /^"Base": "sketch" must be the name of a sketch in the drawn list\.$/);
  refused([SK1, { ...BASE, finish: "stain per job" }], /^"Base": .* is a finish for wood/);
  const coated = sheetOf(blank(SK1, { ...BASE, finish: "powder-coat", color: "red", assembly: "Brackets" }));
  assert.deepEqual([coated.finish, coated.color, coated.assembly], ["powder-coat", "red", "Brackets"]);
});

test("a plate names a sketch that comes before it in the drawn list, by its exact name; two plates may share one", () => {
  refused([BASE, SK1], /^"Base" is made from "Sketch 1", which comes after it in the drawn list; put the sketch first\.$/);
  refused([{ ...RAIL, name: "Leg" }, { ...BASE, sketch: "Leg" }], /^"Base" is made from "Leg", which is a member, not a sketch\.$/);
  refused([SK1, { ...SK1, name: "Sketch 2" }, { ...BASE, sketch: "Sketch 9" }], /^"Base" is made from "Sketch 9", but there is no sketch called that; the sketches are "Sketch 1" and "Sketch 2"\.$/);
  refused([SK1, { ...BASE, sketch: "sketch 1" }], /^"Base" is made from "sketch 1", but there is no sketch called that; the only sketch is "Sketch 1"\.$/);
  refused([{ ...BASE, sketch: "Sketch 9" }, SK1], /^"Base" is made from "Sketch 9", but no sketch comes before it in the drawn list\.$/);
  assert.deepEqual(buildDesign(blank(SK1, BASE, { ...BASE, name: "Base 2" })).parts.map((p) => [p.role, (p as SheetPart).w, (p as SheetPart).h]), [["drawn.2", 6, 4], ["drawn.3", 6, 4]]);
  assert.throws(() => drawnParts([BASE] as never, 1), (e: unknown) => e instanceof Refusal && /^"Base" is made from "Sketch 1", which is not in the drawn list\.$/.test((e as Error).message));
});

test("the sketch must close for a plate; a sketch no plate is made from may be saved half drawn", () => {
  const open = T.line(T.line(S0, [0, 0], [4, 0]).sketch, "p2", [4, 3]).sketch;
  assert.doesNotThrow(() => checkDrawn([open]));
  refused([open, BASE], /^"Sketch 1": line l1 ends at p1 and goes nowhere; join it to another line or make it construction\.$/);
});

test("the 1/16 smallest, the laser sheet and the 1000 in limit take the profile's box, arc bulge included (Review Focus 4)", () => {
  const rect = (w: number, h: number) => T.rectangle(S0, [0, 0], [w, h]).sketch;
  refused([rect(0.05, 4), BASE], /^"Base": at 0\.05 x 4 it is too small to cut; each side must be at least 1\/16\.$/);
  refused([rect(70, 65), BASE], /^"Base": at 70 x 65 it will not fit the largest sheet the laser takes, 60 x 120 either way round; draw it in pieces that fit\.$/);
  assert.doesNotThrow(() => checkDrawn([rect(70, 65), { ...BASE, stock: "mesh #9 1/8" }]));
  assert.doesNotThrow(() => checkDrawn([rect(120, 60), BASE]));
  const big = T.circle(T.newSketch("Sketch 1", "front", [998, 0, 0]), [0, 0], [3, 0]).sketch;
  assert.doesNotThrow(() => checkDrawn([big]));
  refused([big, BASE], /^"Base": its far corner is at X 1001, more than 1000 in from the origin; keep every drawn part within 1000 in of it on X, Y and Z\.$/);
  refused([T.circle(SK1, [1, 1], [1.015, 1]).sketch, BASE], /^"Base": circle o2 in "Sketch 1" is 0\.03 across, too small to cut; a hole must be at least 1\/16\.$/);
});

test("checkDrawn reads the laser sheet from the rule set it is given, Gerarden's by default", () => {
  const set = structuredClone(gerarden) as { machines: { laser: Record<string, { value: number }> } };
  set.machines.laser.LASER_SHEET_W!.value = 24;
  set.machines.laser.LASER_SHEET_L!.value = 48;
  const small = loadRuleSet(set);
  const r30 = T.rectangle(S0, [0, 0], [30, 30]).sketch;
  assert.doesNotThrow(() => checkDrawn([r30, BASE]));
  refused([r30, BASE], /^"Base": at 30 x 30 it will not fit the largest sheet the laser takes, 24 x 48 either way round;/, small);
  refused([{ ...FORM, w: 30, h: 30, holes: [] }], /^"Base": at 30 x 30 it will not fit the largest sheet the laser takes, 24 x 48 either way round;/, small);
});

// Final review, Important 1: a cut-out that is not a circle (a slot, a square, any closed loop) is held to the 1/16 smallest
// cut as the form plate's slot is, by its narrowest width, so a slot drawn at an angle is measured as one drawn square.
const plate10 = (w: number, h: number) => T.rectangle(S0, [0, 0], [w, h]).sketch;
/** A loop of lines added to a sketch, through new points p5, p6 and on, its lines l5, l6 and on. */
const loopOf = (s: ReturnType<typeof plate10>, pts: [number, number][]) => {
  const points = { ...s.points }, items = { ...s.items };
  pts.forEach((p, k) => { points[`p${k + 5}`] = p; });
  pts.forEach((_, k) => { items[`l${k + 5}`] = { line: [`p${k + 5}`, `p${((k + 1) % pts.length) + 5}`] }; });
  return { ...s, points, items };
};
/** A circle drawn as two half arcs about p5, of diameter d: a cut-out, not a round hole. */
const twoArcs = (s: ReturnType<typeof plate10>, c: [number, number], d: number) => ({
  ...s,
  points: { ...s.points, p5: c, p6: [c[0] + d / 2, c[1]] as [number, number], p7: [c[0] - d / 2, c[1]] as [number, number] },
  items: { ...s.items, a1: { arc: ["p5", "p6", "p7"] as [string, string, string] }, a2: { arc: ["p5", "p7", "p6"] as [string, string, string] } },
});
/**
 * A funnel: a round end a1 about p5 of radius r, open 60 degrees at the bottom, its lines l5 and l7 opening out 45 degrees to
 * a base l6 4 wide. Only its round end is narrow: its sides face away from each other, and it is 2 high and 4 wide.
 */
const funnel = (s: ReturnType<typeof plate10>, r: number) => {
  const at = (deg: number): [number, number] => [5 + r * Math.cos(deg * Math.PI / 180), 3 + r * Math.sin(deg * Math.PI / 180)];
  return {
    ...s,
    points: { ...s.points, p5: [5, 3] as [number, number], p6: at(-60), p7: at(240), p8: [7, 1] as [number, number], p9: [3, 1] as [number, number] },
    items: { ...s.items, a1: { arc: ["p5", "p6", "p7"] as [string, string, string] }, l5: { line: ["p6", "p8"] as [string, string] }, l6: { line: ["p8", "p9"] as [string, string] }, l7: { line: ["p9", "p7"] as [string, string] } },
  };
};
/** A crescent: the top half of a circle of radius 1 about p5 (a1), less the arc a2 about p8 through its ends, thick at its middle. */
const crescent = (s: ReturnType<typeof plate10>, thick: number) => {
  const k = (thick * (2 - thick)) / (2 * (1 - thick)); // p8 this far below p5 leaves the crescent this thick at its middle
  return {
    ...s,
    points: { ...s.points, p5: [5, 1] as [number, number], p6: [6, 1] as [number, number], p7: [4, 1] as [number, number], p8: [5, 1 - k] as [number, number] },
    items: { ...s.items, a1: { arc: ["p5", "p6", "p7"] as [string, string, string] }, a2: { arc: ["p8", "p6", "p7"] as [string, string, string] } },
  };
};
const tooNarrow = (id: string, across: string) => new RegExp(`^"Base": the cut-out through ${id} in "Sketch 1" is ${across.replace(".", "\\.")} across at its narrowest, too small to cut; a cut-out must be at least 1/16 across\\.$`);

test("a slot narrower than 1/16 is refused as the form plate's slot is, naming its first item and the sketch (final review, Important 1)", () => {
  const thin = T.slot(plate10(10, 4), [3, 2], [7, 2], 0.02).sketch;
  refused([thin, BASE], tooNarrow("l5", "0.02"));
  assert.throws(() => buildDesign(blank(thin, BASE)), (e: unknown) => e instanceof Refusal && tooNarrow("l5", "0.02").test((e as Error).message));
  refused([{ ...FORM, w: 10, h: 4, holes: [], slots: [{ x: 5, y: 2, w: 4, h: 0.02, r: 0.01 }] }], /^"Base": slot 1 is 4 x 0\.02, too small to cut; a slot must be at least 1\/16 each way\.$/);
  refused([T.rectangle(plate10(10, 4), [5, 2], [5.01, 2.01]).sketch, BASE], tooNarrow("l5", "0.01"));
  refused([T.rectangle(plate10(10, 4), [2, 1], [8, 1.05]).sketch, BASE], tooNarrow("l5", "0.05"));
});

test("a thin slot drawn at 45 degrees is refused too: its box is wide, its width is not (final review, Important 1)", () => {
  refused([T.slot(plate10(10, 10), [3, 3], [7, 7], 0.02).sketch, BASE], tooNarrow("l5", "0.02"));
  const c = Math.SQRT1_2 * 0.01;
  refused([loopOf(plate10(10, 10), [[5, 5], [8, 8], [8 - c, 8 + c], [5 - c, 5 + c]]), BASE], tooNarrow("l5", "0.01"));
});

test("any cut-out narrower than 1/16 is refused: a thin triangle, a circle drawn as arcs, a thin leg of an L (final review, Important 1)", () => {
  refused([loopOf(plate10(10, 4), [[2, 1], [8, 1], [2, 1.03]]), BASE], tooNarrow("l5", "0.03"));
  refused([twoArcs(plate10(10, 4), [5, 2], 0.05), BASE], tooNarrow("a1", "0.05"));
  // The L is 1 wide across its upright, so only its leg, 0.02 high, is too narrow.
  refused([loopOf(plate10(10, 4), [[2, 1], [6, 1], [6, 1.02], [3, 1.02], [3, 3], [2, 3]]), BASE], tooNarrow("l5", "0.02"));
  // A round end 0.04 across, though the funnel it closes is wide.
  refused([funnel(plate10(10, 4), 0.02), BASE], tooNarrow("a1", "0.04"));
  // A crescent 0.02 thick, though it is 1 high and 2 wide: its two arcs face each other across it, end to end.
  refused([crescent(plate10(10, 4), 0.02), BASE], tooNarrow("a1", "0.02"));
});

test("a cut-out 1/16 across or more is cut, at any angle, whatever its corners (final review, Important 1)", () => {
  for (const sk of [
    T.slot(plate10(10, 4), [3, 2], [7, 2], 1 / 16).sketch,
    T.slot(plate10(10, 10), [3, 3], [7, 7], 1 / 16).sketch,
    T.slot(plate10(10, 4), [3, 2], [3.05, 2], 0.5).sketch, // nearly round: its two ends face away from each other
    T.rectangle(plate10(10, 4), [2, 1], [8, 1 + 1 / 16]).sketch,
    twoArcs(plate10(10, 4), [5, 2], 1 / 16),
    loopOf(plate10(10, 4), [[2, 1], [6, 1], [6, 1 + 1 / 16], [3, 1 + 1 / 16], [3, 3], [2, 3]]),
    loopOf(plate10(10, 4), [[2, 1], [4, 1], [2, 3]]), // sharp corners, 45 degrees, but wide
    funnel(plate10(10, 4), 1 / 32),
    crescent(plate10(10, 4), 1 / 16),
  ]) assert.doesNotThrow(() => checkDrawn([sk, BASE]));
  // A square cut-out with corners rounded far under 1/16 is cut: the form plate's slot takes any corner radius.
  let sq = T.rectangle(plate10(10, 4), [4, 1], [5, 2]).sketch;
  for (const p of ["p5", "p6", "p7", "p8"]) sq = T.fillet(sq, p, 0.01).sketch;
  assert.doesNotThrow(() => checkDrawn([sq, BASE]));
  assert.doesNotThrow(() => checkDrawn([{ ...FORM, w: 10, h: 4, holes: [], slots: [{ x: 4.5, y: 1.5, w: 1, h: 1, r: 0.01 }] }]));
});
