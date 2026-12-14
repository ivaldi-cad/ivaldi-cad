// WORKLIST D2 (docs/superpowers/specs/2026-12-13-sketcher-design.md): a sketch is a step of the drawn list,
// checked like plates and members and refused by name, that makes no part of its own.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildDesign, checkDrawn, drawnParts, LOCK_KINDS, nextId, platesOf, Refusal, SCHEMA, SIZE_FIELDS, sketchesOf, type Design, type DrawnSketch } from "../src/index.ts";

/** The spec's section 3 example; l5, a centre line, gets its two points (spec section 10, call 16). */
const SK1: DrawnSketch = {
  kind: "sketch", name: "Sketch 1", plane: "front", at: [0, 0, 0],
  points: { p1: [0, 0], p2: [6, 0], p3: [6, 4], p4: [0, 4], p5: [3, 2], p6: [3, 0], p7: [3, 4] },
  items: { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p3"] }, l3: { line: ["p3", "p4"] }, l4: { line: ["p4", "p1"] }, o1: { circle: "p5", d: 0.5 }, l5: { line: ["p6", "p7"], construction: true } },
  locks: { k1: { horizontal: "l1" }, k2: { vertical: "l2" }, k3: { size: "l1", value: 6 }, k4: { fixed: "p1" } },
};
const FORM = { kind: "plate", name: "Base", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: 6, h: 4, holes: [{ x: 3, y: 2, d: 0.5 }] };
const RAIL = { kind: "member", name: "Rail", stock: "tube 1x1 16ga", from: [0, 30, 10], to: [24, 30, 10] };
const blank = (...drawn: unknown[]): Design => ({ schema: SCHEMA, customer: "Shop Stock", job: "Sketch", item: "Sketch", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: drawn as Design["drawn"] });
const king = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../../goldens/beds/codey-king-v1r2.design.json"), "utf8"));
const refused = (list: unknown, why: RegExp) => assert.throws(() => checkDrawn(list), (e: unknown) => e instanceof Refusal && why.test((e as Error).message), String(why));
const without = (o: object, k: string) => { const c: Record<string, unknown> = { ...o }; delete c[k]; return c; };

test("a sketch is a step of the drawn list: checked, and it makes no part", () => {
  assert.deepEqual(checkDrawn([SK1]), [SK1]);
  assert.deepEqual(drawnParts(checkDrawn([SK1]), 1), []);
  assert.deepEqual(sketchesOf([FORM, SK1, RAIL] as never), [SK1]);
  assert.deepEqual(platesOf([FORM, SK1, RAIL] as never), [FORM]);
});

test("ids and roles follow list place; a sketch's place makes no part (QA NEW-06)", () => {
  assert.deepEqual(buildDesign(blank(FORM, SK1, RAIL)).parts.map((p) => [p.id, p.role]), [["d1", "drawn.1"], ["d3", "drawn.3"]]);
});

test("a design with a sketch builds byte for byte as it does without one", () => {
  assert.equal(JSON.stringify(buildDesign(blank(FORM, SK1)).parts), JSON.stringify(buildDesign(blank(FORM)).parts));
  assert.equal(JSON.stringify(buildDesign({ ...structuredClone(king), drawn: [SK1] }).parts), JSON.stringify(buildDesign(king).parts));
});

test("the drawn list's words take in sketches", () => {
  refused({ a: 1 }, /^"drawn" must be a list of drawn plates, members and sketches\.$/);
  refused([{ ...FORM, kind: "box" }], /^Drawn part 1: plates, members and sketches can be drawn so far, not "box"\.$/);
  refused([without(FORM, "kind")], /^Drawn part 1 has no kind; it is a "plate", a "member" or a "sketch"\.$/);
  refused([FORM, { ...SK1, name: " " }], /^Drawn sketch 1 needs a name \(a plate made from it names it\)\.$/);
});

test("plates, members and sketches share one name space, without regard to case", () => {
  refused([SK1, { ...FORM, name: "Sketch 1" }], /^Two steps of the drawn list are called "Sketch 1"; give each its own name\.$/);
  refused([{ ...RAIL, name: "sketch 1" }, SK1], /^Two steps of the drawn list are called "sketch 1" and "Sketch 1"; a plate names its sketch by its name, and these read alike, so give each its own name\.$/);
  refused([FORM, { ...FORM, name: "base" }], /^Two drawn parts are called "Base" and "base"; the laser and the cut list name them alike/);
});

test("a sketch's own keys: unknown ones refused by name; plane, at and toward as a plate's; points and items required", () => {
  refused([{ ...SK1, colour: "red" }], /^"Sketch 1": a sketch has no "colour"; it takes kind, name, plane, at, toward, points, items, locks and off\.$/);
  refused([{ ...SK1, constraints: {} }], /^"Sketch 1": a sketch has no "constraints"; did you mean "locks"\?$/);
  refused([{ ...SK1, plane: "back" }], /^"Sketch 1": draw it on the front, top or side, not "back"\.$/);
  refused([{ ...SK1, at: [0, 0] }], /^"Sketch 1": "at" must be the sketch's origin as \[x, y, z\] inches\.$/);
  refused([{ ...SK1, at: [0, 0, 2000] }], /^"Sketch 1": its origin is at Z 2000, more than 1000 in from the origin; keep every drawn part within 1000 in of it on X, Y and Z\.$/);
  refused([{ ...SK1, toward: "yes" }], /^"Sketch 1": "toward" is yes or no \(true or false\)\.$/);
  refused([without(SK1, "points")], /^"Sketch 1": "points" must be an object of points by id, such as \{ "p1": \[0, 0\] \}\.$/);
  refused([{ ...SK1, items: [] }], /^"Sketch 1": "items" must be an object of lines, arcs and circles by id, such as \{ "l1": \{ "line": \["p1", "p2"\] \} \}\.$/);
  refused([{ ...SK1, locks: [] }], /^"Sketch 1": "locks" must be an object of locks by id, such as \{ "k1": \{ "horizontal": "l1" \} \}\.$/);
  assert.doesNotThrow(() => checkDrawn([without(SK1, "locks")]));
});

/** SK1 with two arcs that share an end and a line that leaves one: every lock kind has something to hold. */
const SK2: DrawnSketch = { ...SK1,
  points: { ...SK1.points, p8: [10, 0], p9: [11, 0], p10: [10, 1], p11: [11, -2], p12: [10, 2], p13: [10, 3] },
  items: { ...SK1.items, a1: { arc: ["p8", "p9", "p10"] }, l6: { line: ["p9", "p11"] }, a2: { arc: ["p12", "p10", "p13"] } } };
const withLock = (k: unknown) => [{ ...SK2, locks: { k9: k } }];
const withItem = (id: string, o: unknown, pts: object = {}) => [{ ...SK1, points: { ...SK1.points, ...pts }, items: { ...SK1.items, [id]: o } }];

test("every lock kind is taken with what it locks; locks are checked for shape, not solved (plan 2 solves)", () => {
  assert.deepEqual(LOCK_KINDS, ["horizontal", "vertical", "fixed", "coincident", "on", "parallel", "square", "equal", "tangent", "symmetric", "midpoint", "size", "distance", "across", "up", "angle"]);
  for (const k of [
    { horizontal: "l1" }, { vertical: "l2" }, { fixed: "p1" }, { coincident: ["p1", "p6"] }, { on: ["p6", "l1"] }, { on: ["p5", "o1"] },
    { parallel: ["l1", "l3"] }, { square: ["l1", "l2"] }, { equal: ["l1", "l3"] }, { equal: ["a1", "o1"] },
    { tangent: ["l6", "a1"] }, { tangent: ["a1", "l6"] }, { tangent: ["a1", "a2"] }, { symmetric: ["p1", "p2", "l5"] }, { midpoint: ["p6", "l1"] },
    { size: "l1", value: 6 }, { size: "o1", value: 0.5 }, { size: "a1", value: 1 }, { distance: ["p1", "p3"], value: 7.2 }, { distance: ["p5", "l1"], value: 2 },
    { across: ["p1", "p2"], value: 6 }, { up: ["p3", "p2"], value: -4 }, { angle: ["l1", "l2"], value: 90 },
  ]) assert.doesNotThrow(() => checkDrawn(withLock(k)), JSON.stringify(k));
});

test("a lock that names nothing, the wrong things, one thing twice or a wrong value is refused by name", () => {
  refused(withLock("l1"), /^"Sketch 1": lock k9 must be an object, such as \{ "horizontal": "l1" \}\.$/);
  refused(withLock({ vertical: "l9" }), /^"Sketch 1": lock k9 names l9, and there is no l9\.$/);
  refused(withLock({ vertical: "p1" }), /^"Sketch 1": lock k9 \(vertical\) takes a line\.$/);
  refused(withLock({ vertical: ["l2"] }), /^"Sketch 1": lock k9 \(vertical\) takes a line\.$/);
  refused(withLock({ tangent: ["l1", "a1"] }), /^"Sketch 1": lock k9 \(tangent\) takes a line and an arc, or two arcs, that share an end point\.$/);
  refused(withLock({ tangent: ["l6", "o1"] }), /\(tangent\) takes a line and an arc/);
  refused(withLock({ parallel: ["l1", "l1"] }), /^"Sketch 1": lock k9 names l1 twice\.$/);
  refused(withLock({ horizontal: "l1", vertical: "l2" }), /^"Sketch 1": lock k9 holds one thing: give it one of "horizontal", "vertical", /);
  refused(withLock({ level: "l1" }), /^"Sketch 1": lock k9 has no "level"; did you mean "horizontal"\?$/);
  refused(withLock({ horizontal: "l1", value: 3 }), /^"Sketch 1": lock k9 \(horizontal\) takes no value\.$/);
  for (const v of [{}, { value: -2 }, { value: 0 }, { value: "6" }]) refused(withLock({ size: "l1", ...v }), /^"Sketch 1": lock k9 \(size\) needs a value above 0\.$/);
  refused(withLock({ across: ["p1", "p2"] }), /^"Sketch 1": lock k9 \(across\) needs a value, a number of inches\.$/);
  refused(withLock({ angle: ["l1", "l2"], value: 180 }), /^"Sketch 1": lock k9 \(angle\) needs a value in degrees, above 0 and under 180\.$/);
});

test("ids are a letter and a number; an id whose letter does not fit its kind is refused, so no id serves two things", () => {
  refused([{ ...SK1, points: { ...SK1.points, q1: [1, 1] } }], /^"Sketch 1": "q1" is not a point id; points are p1, p2 and on\.$/);
  refused([{ ...SK1, points: { ...SK1.points, p01: [1, 1] } }], /^"Sketch 1": "p01" is not a point id/);
  refused(withItem("p1", { line: ["p1", "p2"] }), /^"Sketch 1": "p1" is not an item id; lines are l1, l2 and on, arcs a1, a2 and on, circles o1, o2 and on\.$/);
  refused(withItem("l9", { circle: "p5", d: 1 }), /^"Sketch 1": item l9 is a circle, so its id starts with "o" \(o1, o2 and on\), not "l"\.$/);
  refused([{ ...SK1, locks: { l1: { horizontal: "l1" } } }], /^"Sketch 1": "l1" is not a lock id; locks are k1, k2 and on\.$/);
});

test("points and items: each names points that are there, a line has length, an arc's ends sit on one circle within a millionth", () => {
  refused([{ ...SK1, points: { ...SK1.points, p8: [1] } }], /^"Sketch 1": point p8 must be \[across, up\] in inches\.$/);
  refused(withItem("l6", { line: ["p1", "p9"] }), /^"Sketch 1": line l6 names p9, and there is no point p9\.$/);
  refused(withItem("l6", { line: ["p1", "p1"] }), /^"Sketch 1": line l6 runs from p1 to p1; give it two different points\.$/);
  refused(withItem("l6", { line: ["p1", "p8"] }, { p8: [0, 0] }), /^"Sketch 1": line l6 has no length: p1 and p8 are in the same place\.$/);
  refused(withItem("l6", { line: "p1" }), /^"Sketch 1": line l6 must name its two end points, such as \["p1", "p2"\]\.$/);
  refused(withItem("l6", { line: ["p1", "p2"], d: 1 }), /^"Sketch 1": line l6 takes no "d"; only a circle has a diameter\.$/);
  refused(withItem("l6", { line: ["p1", "p2"], width: 1 }), /^"Sketch 1": item l6 has no "width"; it takes line, arc, circle, d and construction\.$/);
  refused(withItem("l6", {}), /^"Sketch 1": item l6 is a line, an arc or a circle: give it one of "line", "arc" or "circle"\.$/);
  refused(withItem("l6", { line: ["p1", "p2"], construction: "yes" }), /^"Sketch 1": item l6's "construction" is yes or no \(true or false\)\.$/);
  const ends = { p8: [0, 0], p9: [2, 0], p10: [0, 2.00001] };
  refused(withItem("a1", { arc: ["p8", "p9", "p10"] }, ends), /^"Sketch 1": arc a1's start p9 and end p10 are not the same distance from its centre p8; move one onto the arc's circle\.$/);
  assert.doesNotThrow(() => checkDrawn(withItem("a1", { arc: ["p8", "p9", "p10"] }, { ...ends, p10: [0, 2.0000005] })));
  refused(withItem("a1", { arc: ["p8", "p9"] }, ends), /^"Sketch 1": arc a1 must name its centre, start and end points, such as \["p8", "p9", "p10"\]\.$/);
  refused(withItem("a1", { arc: ["p8", "p9", "p8"] }, ends), /^"Sketch 1": arc a1 names p8 twice; its centre, start and end are three points\.$/);
  refused(withItem("a1", { arc: ["p8", "p11", "p9"] }, { ...ends, p11: [0, 0] }), /^"Sketch 1": arc a1 has no radius: its start p11 is at its centre p8\.$/);
  refused(withItem("a1", { arc: ["p8", "p9", "p11"] }, { ...ends, p11: [2, 0] }), /^"Sketch 1": arc a1 starts and ends in the same place; draw a circle instead\.$/);
  refused(withItem("o2", { circle: "p5" }), /^"Sketch 1": circle o2 needs a diameter d above 0\.$/);
  refused(withItem("o2", { circle: ["p5"], d: 1 }), /^"Sketch 1": circle o2 must name its centre point, such as "p5"\.$/);
});

test("every point's place in the world is within 1000 in of the origin", () => {
  refused([{ ...SK1, at: [990, 0, 0], points: { ...SK1.points, p2: [20, 0] } }], /^"Sketch 1": point p2 is at X 1010, more than 1000 in from the origin; keep every drawn part within 1000 in of it on X, Y and Z\.$/);
  refused([{ ...SK1, plane: "side", points: { ...SK1.points, p3: [6, 1500] } }], /^"Sketch 1": point p3 is at Z 1500, /);
});

test("nextId: one above the highest of its letter in use, so a deleted id never comes back below the highest", () => {
  assert.deepEqual((["p", "l", "a", "o", "k"] as const).map((x) => nextId(SK1, x)), ["p8", "l6", "a1", "o2", "k5"]);
  assert.equal(nextId({ ...SK1, points: without(SK1.points, "p3") as DrawnSketch["points"] }, "p"), "p8");
  assert.equal(nextId({ ...SK1, points: without(SK1.points, "p7") as DrawnSketch["points"] }, "p"), "p7");
  assert.equal(nextId({ ...SK1, locks: undefined }, "k"), "k1");
});

test("SIZE_FIELDS lists every kind's size fields in one place, for named sizes (D5)", () => {
  assert.deepEqual(SIZE_FIELDS, {
    plate: ["at[]", "w", "h", "r", "chamfer", "holes[].x", "holes[].y", "holes[].d", "slots[].x", "slots[].y", "slots[].w", "slots[].h", "slots[].r", "notches[].at", "notches[].w", "notches[].depth", "shape[].x", "shape[].y", "shape[].r"],
    member: ["from[]", "to[]"],
    sketch: ["at[]", "locks{}.value"],
  });
});
