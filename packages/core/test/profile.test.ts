// WORKLIST D2 (spec section 4): a closed sketch becomes the outline every outline plate takes, plus its round holes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkOutline, loopArea, outlineArea, profileOf, Refusal, sketchTools as T, type DrawnSketch, type Seg } from "../src/index.ts";

const S0 = T.newSketch("Sketch 1", "front", [0, 0, 0]);
const RECT = T.rectangle(S0, [0, 0], [6, 4]).sketch;
const refused = (s: DrawnSketch, why: RegExp) => assert.throws(() => profileOf(s), (e: unknown) => e instanceof Refusal && why.test((e as Error).message), String(why));
const close = (a: number, b: number, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);
const near = (a: readonly number[], b: readonly number[], tol = 1e-12) => a.forEach((x, i) => close(x, b[i]!, tol));

test("a rectangle with a circle inside: four lines from the lowest left corner and one round hole (spec test 4)", () => {
  const p = profileOf(T.circle(RECT, [3, 2], [3.25, 2]).sketch);
  assert.deepEqual(p.shift, [0, 0]);
  assert.deepEqual([p.outline.id, p.outline.source, p.outline.w, p.outline.h], ["sketch Sketch 1", "drawn in Ivaldi CAD as a sketch (WORKLIST D2)", 6, 4]);
  assert.deepEqual(p.outline.outer, [
    { kind: "line", a: [0, 0], b: [6, 0] }, { kind: "line", a: [6, 0], b: [6, 4] }, { kind: "line", a: [6, 4], b: [0, 4] }, { kind: "line", a: [0, 4], b: [0, 0] }]);
  assert.deepEqual([p.outline.holes, p.holes], [[], [{ id: "o1", x: 3, y: 2, d: 0.5 }]]);
  assert.equal(loopArea(p.outline.outer), 24);
  assert.doesNotThrow(() => checkOutline(p.outline));
  const moved = profileOf(T.rectangle(S0, [2, 1], [8, 5]).sketch);
  assert.deepEqual([moved.shift, moved.outline.outer[0]], [[2, 1], { kind: "line", a: [0, 0], b: [6, 0] }]);
});

test("a slot inside is a clockwise cut-out whose round ends run backwards, its area the formula's", () => {
  const p = profileOf(T.slot(T.rectangle(S0, [0, 0], [10, 4]).sketch, [3, 2], [7, 2], 1).sketch);
  assert.equal(p.outline.holes.length, 1);
  const hole = p.outline.holes[0]!;
  assert.ok(loopArea(hole) < 0);
  close(Math.abs(loopArea(hole)), 4 + Math.PI / 4);
  close(outlineArea(p.outline), 40 - 4 - Math.PI / 4);
  const first = hole[0]!;
  assert.equal(first.kind, "arc");
  near(first.a, [3, 1.5]); near(first.b, [3, 2.5]);
  assert.equal(first.kind === "arc" && first.ccw, false);
});

test("an arc the outline runs backwards, a scallop into the plate, is written clockwise and its area is right (Review Focus 1)", () => {
  const scallop: DrawnSketch = { ...S0, points: { p1: [0, 0], p2: [4, 0], p3: [4, 3], p4: [0, 3], p5: [2, 4.5] },
    items: { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p3"] }, a1: { arc: ["p5", "p4", "p3"] }, l3: { line: ["p4", "p1"] } } };
  const q = profileOf(scallop);
  assert.deepEqual(q.outline.outer[2], { kind: "arc", a: [4, 3], b: [0, 3], c: [2, 4.5], ccw: false });
  const th = 2 * Math.asin(0.8);
  close(loopArea(q.outline.outer), 12 - 3.125 * (th - Math.sin(th)));
  assert.deepEqual([q.outline.w, q.outline.h], [4, 3]);
});

test("arc bulge sets the box; one circle alone is a round plate of two half arcs (Review Focus 4)", () => {
  const D: DrawnSketch = { ...S0, points: { p1: [-2, 0], p2: [2, 0], p3: [0, 0] }, items: { l1: { line: ["p1", "p2"] }, a1: { arc: ["p3", "p2", "p1"] } } };
  const d = profileOf(D);
  near(d.shift, [-2, 0]); near([d.outline.w, d.outline.h], [4, 2]);
  close(loopArea(d.outline.outer), 2 * Math.PI);
  const o = profileOf(T.circle(S0, [5, 5], [7, 5]).sketch);
  assert.deepEqual(o.holes, []);
  near(o.shift, [3, 3]);
  assert.equal(o.outline.outer.length, 2);
  const [h1, h2] = o.outline.outer as readonly Extract<Seg, { kind: "arc" }>[];
  near([...h1!.a, ...h1!.b, ...h1!.c, ...h2!.a, ...h2!.b, ...h2!.c], [2, 0, 2, 4, 2, 2, 2, 4, 2, 0, 2, 2]);
  assert.deepEqual([h1!.ccw, h2!.ccw], [true, true]);
  close(loopArea(o.outline.outer), 4 * Math.PI);
});

test("construction is no edge; a loop starts at its lowest point, leftmost of a tie within 1e-9", () => {
  const hex = profileOf(T.polygon(S0, [0, 0], [2, 0], 6).sketch);
  assert.deepEqual([hex.outline.outer.length, hex.outline.holes, hex.holes], [6, [], []]);
  near(hex.outline.outer[0]!.a, [1, 0], 1e-9);
  near(hex.shift, [-2, -Math.sqrt(3)]);
  close(loopArea(hex.outline.outer), 6 * Math.sqrt(3));
});

test("a fillet's arc reaches the outline as a true arc", () => {
  const f = profileOf(T.fillet(RECT, "p3", 1).sketch);
  const arc = f.outline.outer[2]!;
  assert.equal(arc.kind, "arc");
  if (arc.kind === "arc") { near(arc.a, [6, 3]); near(arc.b, [5, 4]); near(arc.c, [5, 3]); assert.equal(arc.ccw, true); }
  close(loopArea(f.outline.outer), 24 - (1 - Math.PI / 4));
});

test("loose ends, twins, branches, crossings and touches are each refused by name (spec test 4)", () => {
  const open = T.line(T.line(S0, [0, 0], [4, 0]).sketch, "p2", [4, 3]).sketch;
  refused(open, /^"Sketch 1": line l1 ends at p1 and goes nowhere; join it to another line or make it construction\.$/);
  refused({ ...S0, points: { p1: [0, 0], p2: [2, 0], p3: [1, 0] }, items: { a1: { arc: ["p3", "p2", "p1"] } } }, /^"Sketch 1": arc a1 ends at p2 and goes nowhere; join it to another line or make it construction\.$/);
  const twin = { ...RECT, points: { ...RECT.points, p9: [0, 0] }, items: { ...RECT.items, l4: { line: ["p4", "p9"] } } } as DrawnSketch;
  close(loopArea(profileOf(twin).outline.outer), 24); // two loose ends in one place are one point (step 2.38, E39)
  refused({ ...RECT, points: { ...RECT.points, p8: [-2, 0], p9: [0, 0] }, items: { ...RECT.items, l5: { line: ["p8", "p9"] }, l6: { line: ["p8", "p1"], construction: true } } } as DrawnSketch, /^"Sketch 1": line l5 ends at p8 and goes nowhere; join it to another line or make it construction\.$/);
  refused({ ...RECT, points: { ...RECT.points, p8: [-2, 0], p9: [0, 0] }, items: { ...RECT.items, l5: { line: ["p9", "p8"] } } } as DrawnSketch, /^"Sketch 1": line l5 ends at p9 and goes nowhere; p1 is in the same place: make them one point\.$/);
  refused(T.line(RECT, "p1", "p3").sketch, /^"Sketch 1": l1, l4 and l5 all meet at p1; a plate's edge passes each point once, so make one of them construction or take it out\.$/);
  refused(T.rectangle(T.rectangle(S0, [0, 0], [4, 4]).sketch, [2, 2], [6, 6]).sketch, /^"Sketch 1": line l2 and line l5 meet away from their ends; a plate's edges meet only end to end, at a point they share\.$/);
  refused(T.circle(RECT, [3, 1], [3, 0]).sketch, /^"Sketch 1": line l1 and circle o1 meet away from their ends; /);
});

test("no loop, an empty loop, two outlines and an island are each refused by name", () => {
  refused(S0, /^"Sketch 1" has no closed outline to make a plate from\.$/);
  refused({ ...S0, points: { p1: [0, 0] }, items: { o1: { circle: "p1", d: 2, construction: true } } }, /^"Sketch 1" has no closed outline to make a plate from\.$/);
  refused({ ...S0, points: { p1: [0, 0], p2: [1e-4, 0], p3: [0, 1e-6] }, items: { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p3"] }, l3: { line: ["p3", "p1"] } } },
    /^"Sketch 1": the loop through l1, l2 and l3 encloses nothing\.$/);
  refused(T.rectangle(T.rectangle(S0, [0, 0], [2, 2]).sketch, [5, 0], [7, 2]).sketch, /^"Sketch 1" has two outlines side by side, through l1 and through l5; a plate is one outline, so draw them as two sketches\.$/);
  const island = T.circle(T.rectangle(T.rectangle(S0, [0, 0], [10, 10]).sketch, [2, 2], [8, 8]).sketch, [5, 5], [6, 5]).sketch;
  refused(island, /^"Sketch 1": the loop through o1 sits inside the cut-out through l5, so it would fall out; a plate is one piece of steel\.$/);
});
