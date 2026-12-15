// WORKLIST D2: the shape tools write lines, arcs, circles and locks and nothing else (spec section 3), as pure functions.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkDrawn, lockWords, nextId, Refusal, sketchTools as T, type DrawnSketch } from "../src/index.ts";

const S0 = T.newSketch("Sketch 1", "front", [0, 0, 0]);
const refused = (fn: () => unknown, why: RegExp) => assert.throws(fn, (e: unknown) => e instanceof Refusal && why.test((e as Error).message), String(why));
const near = (a: readonly number[], b: readonly number[], tol = 1e-12) => assert.ok(a.length === b.length && a.every((x, i) => Math.abs(x - b[i]!) <= tol), `${a} vs ${b}`);
const nearPoints = (got: Record<string, readonly number[]>, want: Record<string, readonly number[]>, tol = 1e-12) => {
  assert.deepEqual(Object.keys(got), Object.keys(want));
  for (const k of Object.keys(want)) near(got[k]!, want[k]!, tol);
};
/** Runs a tool and proves the sketch it was given is as it was (Review Focus 5). */
const kept = <R>(s: DrawnSketch, f: (s: DrawnSketch) => R): R => { const was = structuredClone(s); const out = f(s); assert.deepEqual(s, was); return out; };

test("a new sketch is empty, on its plane, toward only when asked", () => {
  assert.deepEqual(S0, { kind: "sketch", name: "Sketch 1", plane: "front", at: [0, 0, 0], points: {}, items: {}, locks: {} });
  assert.equal(T.newSketch("Sketch 2", "top", [1, 2, 3], true).toward, true);
  assert.equal("toward" in T.newSketch("Sketch 2", "top", [1, 2, 3], false), false);
});

test("rectangle: four lines on four shared points, two horizontal and two vertical locks; from the centre the same", () => {
  const r = kept(S0, (s) => T.rectangle(s, [6, 4], [0, 0]));
  assert.deepEqual(r.sketch.points, { p1: [0, 0], p2: [6, 0], p3: [6, 4], p4: [0, 4] });
  assert.deepEqual(r.sketch.items, { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p3"] }, l3: { line: ["p3", "p4"] }, l4: { line: ["p4", "p1"] } });
  assert.deepEqual(r.sketch.locks, { k1: { horizontal: "l1" }, k2: { vertical: "l2" }, k3: { horizontal: "l3" }, k4: { vertical: "l4" } });
  assert.deepEqual([r.points, r.items, r.locks], [["p1", "p2", "p3", "p4"], ["l1", "l2", "l3", "l4"], ["k1", "k2", "k3", "k4"]]);
  assert.deepEqual(T.rectangleFromCentre(S0, [3, 2], [0, 4]), r);
  const two = T.rectangle(r.sketch, [10, 0], [12, 2]);
  assert.deepEqual([two.points, two.items, two.locks], [["p5", "p6", "p7", "p8"], ["l5", "l6", "l7", "l8"], ["k5", "k6", "k7", "k8"]]);
  assert.doesNotThrow(() => checkDrawn([two.sketch]));
  refused(() => T.rectangle(S0, [0, 0], [6, 0]), /^"Sketch 1": a rectangle needs two corners apart both ways\.$/);
});

test("rectangle: a corner given as a point id stays that point, so the two stay together", () => {
  const one = T.line(S0, [0, 0], [3, 0]).sketch; // p1 at 0,0 and p2 at 3,0
  const r = T.rectangle(one, "p1", [6, 4]);
  assert.deepEqual(r.sketch.points["p1"], [0, 0]);
  assert.equal(Object.keys(r.sketch.points).length, 5, "p1 and p2 from the line plus three new corners, not four");
  const sides = r.items.map((k): readonly string[] => { const i = r.sketch.items[k]!; return "line" in i ? i.line : []; });
  assert.equal(sides.filter((l) => l.includes("p1")).length, 2, "two sides of the rectangle meet at p1");
});

test("polygon: a construction circle, its sides on it, all equal; 3 to 12 sides", () => {
  const h = kept(S0, (s) => T.polygon(s, [0, 0], [2, 0], 6));
  assert.deepEqual(h.points, ["p1", "p2", "p3", "p4", "p5", "p6", "p7"]);
  assert.deepEqual(h.sketch.points.p1, [0, 0]);
  near(h.sketch.points.p3!, [1, Math.sqrt(3)]);
  for (const k of h.points.slice(1)) near([Math.hypot(...h.sketch.points[k]!)], [2]);
  assert.deepEqual(h.items, ["o1", "l1", "l2", "l3", "l4", "l5", "l6"]);
  assert.deepEqual(h.sketch.items.o1, { circle: "p1", d: 4, construction: true });
  assert.deepEqual(h.sketch.items.l6, { line: ["p7", "p2"] });
  assert.equal(h.locks.length, 11);
  assert.deepEqual([h.sketch.locks!.k1, h.sketch.locks!.k6, h.sketch.locks!.k7, h.sketch.locks!.k11], [{ on: ["p2", "o1"] }, { on: ["p7", "o1"] }, { equal: ["l1", "l2"] }, { equal: ["l1", "l6"] }]);
  assert.doesNotThrow(() => checkDrawn([h.sketch]));
  for (const n of [2, 13, 4.5]) refused(() => T.polygon(S0, [0, 0], [2, 0], n), new RegExp(`^"Sketch 1": a polygon has 3 to 12 sides, not ${n}\\.$`));
  refused(() => T.polygon(S0, [0, 0], [0, 0], 6), /^"Sketch 1": a polygon needs a size: its corner is at its centre\.$/);
});

test("slot: two arcs and two lines, tangent at the four joins, the arcs equal", () => {
  const sl = kept(S0, (s) => T.slot(s, [0, 0], [4, 0], 1));
  nearPoints(sl.sketch.points, { p1: [0, 0], p2: [4, 0], p3: [0, -0.5], p4: [4, -0.5], p5: [4, 0.5], p6: [0, 0.5] });
  assert.deepEqual(sl.sketch.items, { l1: { line: ["p3", "p4"] }, a1: { arc: ["p2", "p4", "p5"] }, l2: { line: ["p5", "p6"] }, a2: { arc: ["p1", "p6", "p3"] } });
  assert.deepEqual(sl.sketch.locks, { k1: { tangent: ["l1", "a1"] }, k2: { tangent: ["l2", "a1"] }, k3: { tangent: ["l2", "a2"] }, k4: { tangent: ["l1", "a2"] }, k5: { equal: ["a1", "a2"] } });
  const slant = T.slot(S0, [0, 0], [3, 4], 2);
  near(slant.sketch.points.p3!, [0.8, -0.6]);
  near(slant.sketch.points.p6!, [-0.8, 0.6]);
  assert.doesNotThrow(() => checkDrawn([sl.sketch, { ...slant.sketch, name: "Sketch 2" }]));
  refused(() => T.slot(S0, [0, 0], [4, 0], 0), /^"Sketch 1": a slot needs a width above 0\.$/);
  refused(() => T.slot(S0, [1, 1], [1, 1], 1), /^"Sketch 1": a slot needs its two centres in different places\.$/);
});

test("line, circle and arc: a pair of numbers makes a point, an id shares one", () => {
  const l = kept(S0, (s) => T.line(s, [0, 0], [4, 0]));
  assert.deepEqual(l.sketch.items, { l1: { line: ["p1", "p2"] } });
  const l2 = T.line(l.sketch, "p2", [4, 3]);
  assert.deepEqual([l2.points, l2.sketch.items.l2], [["p3"], { line: ["p2", "p3"] }]);
  assert.deepEqual(T.line(l.sketch, [4, 0], [4, 3]).points, ["p3", "p4"]);
  refused(() => T.line(S0, [1, 1], [1, 1]), /^"Sketch 1": a line needs two different places\.$/);
  refused(() => T.line(l.sketch, "p9", [1, 1]), /^"Sketch 1": there is no point p9\.$/);
  const c = kept(S0, (s) => T.circle(s, [3, 2], [3.25, 2]));
  assert.deepEqual(c.sketch, { ...S0, points: { p1: [3, 2] }, items: { o1: { circle: "p1", d: 0.5 } } });
  const shared = T.circle(c.sketch, "p1", [4, 2]);
  assert.deepEqual([shared.points, shared.sketch.items.o2], [[], { circle: "p1", d: 2 }]);
  refused(() => T.circle(S0, [3, 2], [3, 2]), /^"Sketch 1": a circle needs a size: its point is at its centre\.$/);
  const a = kept(S0, (s) => T.arc(s, [0, 0], [2, 0], [0, 3]));
  nearPoints(a.sketch.points, { p1: [0, 0], p2: [2, 0], p3: [0, 2] });
  assert.deepEqual(a.sketch.items, { a1: { arc: ["p1", "p2", "p3"] } });
  const off = { ...a.sketch, points: { ...a.sketch.points, p4: [0, 3] } } as DrawnSketch;
  refused(() => T.arc(off, "p1", "p2", "p4"), /^"Sketch 1": p2 and p4 are not the same distance from p1, so no arc about p1 runs between them\.$/);
  refused(() => T.arc(S0, [0, 0], [0, 0], [1, 0]), /^"Sketch 1": an arc needs a radius: its start is at its centre\.$/);
  refused(() => T.arc(S0, [0, 0], [2, 0], [3, 0]), /^"Sketch 1": an arc needs its start and end in different places; draw a circle instead\.$/);
});

test("arcThrough: start, end, then the centre; the arc kept counter-clockwise whichever way it was drawn", () => {
  const ccw = kept(S0, (s) => T.arcThrough(s, [2, 0], [0, 2], [-2, 0]));
  assert.deepEqual(ccw.points, ["p1", "p2", "p3"]);
  near(ccw.sketch.points.p3!, [0, 0]);
  assert.deepEqual(ccw.sketch.items, { a1: { arc: ["p3", "p1", "p2"] } });
  assert.deepEqual(T.arcThrough(S0, [-2, 0], [0, 2], [2, 0]).sketch.items, { a1: { arc: ["p3", "p2", "p1"] } });
  refused(() => T.arcThrough(S0, [0, 0], [1, 1], [2, 2]), /^"Sketch 1": the three points are in a line, so no arc runs through them\.$/);
});

test("fillet rounds a corner: both lines shortened, an arc tangent to each, its size lock the radius", () => {
  const r = T.rectangle(S0, [0, 0], [6, 4]).sketch;
  const f = kept(r, (s) => T.fillet(s, "p3", 1));
  nearPoints(f.sketch.points, { p1: [0, 0], p2: [6, 0], p4: [0, 4], p5: [6, 3], p6: [5, 4], p7: [5, 3] });
  assert.deepEqual(f.sketch.items, { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p5"] }, l3: { line: ["p6", "p4"] }, l4: { line: ["p4", "p1"] }, a1: { arc: ["p7", "p5", "p6"] } });
  assert.deepEqual([f.sketch.locks!.k5, f.sketch.locks!.k6, f.sketch.locks!.k7], [{ tangent: ["l2", "a1"] }, { tangent: ["l3", "a1"] }, { size: "a1", value: 1 }]);
  assert.deepEqual([f.points, f.items, f.locks], [["p5", "p6", "p7"], ["a1"], ["k5", "k6", "k7"]]);
  assert.doesNotThrow(() => checkDrawn([f.sketch]));
  const at4 = T.fillet(r, "p4", 1);
  assert.deepEqual(at4.points, ["p5", "p6", "p7"]);
  assert.equal("p4" in at4.sketch.points, false);
  assert.equal(nextId(at4.sketch, "p"), "p8");
});

test("a fillet's arc meets both lines tangentially to 1e-9 at a 60 degree corner", () => {
  const a = T.line(S0, [0, 0], [4, 0]);
  const f = T.fillet(T.line(a.sketch, "p1", [2, 2 * Math.sqrt(3)]).sketch, "p1", 0.5);
  const P = f.sketch.points;
  assert.deepEqual(f.sketch.items, { l1: { line: ["p4", "p2"] }, l2: { line: ["p5", "p3"] }, a1: { arc: ["p6", "p5", "p4"] } });
  near(P.p4!, [0.5 * Math.sqrt(3), 0], 1e-9);
  near(P.p6!, [0.5 * Math.sqrt(3), 0.5], 1e-9);
  for (const [t, end] of [["p4", "p2"], ["p5", "p3"]] as const) {
    const [c, q, e] = [P.p6!, P[t]!, P[end]!];
    const u = [e[0] - q[0], e[1] - q[1]], len = Math.hypot(u[0]!, u[1]!);
    assert.ok(Math.abs(Math.hypot(q[0] - c[0], q[1] - c[1]) - 0.5) <= 1e-9, `${t} at the radius`);
    assert.ok(Math.abs(((q[0] - c[0]) * u[0]! + (q[1] - c[1]) * u[1]!) / len) <= 1e-9, `the radius to ${t} is square to its line`);
  }
});

test("a fillet is refused where it cannot round a corner of the outline", () => {
  const r = T.rectangle(S0, [0, 0], [6, 4]).sketch;
  refused(() => T.fillet(r, "p9", 1), /^"Sketch 1": there is no point p9\.$/);
  refused(() => T.fillet({ ...r, locks: { ...r.locks, k5: { fixed: "p3" } } }, "p3", 1), /^"Sketch 1": p3 is held by lock k5; take the lock off before rounding the corner\.$/);
  for (const bad of [0, -1, Number.NaN]) refused(() => T.fillet(r, "p3", bad), /^"Sketch 1": a fillet needs a radius above 0\.$/);
  refused(() => T.fillet(r, "p3", 5), /^"Sketch 1": a fillet of radius 5 at p3 needs 5 of each line, and line l2 is only 4 long\.$/);
  refused(() => T.fillet(T.line(r, "p1", "p3").sketch, "p1", 1), /^"Sketch 1": p1 is not a corner of two lines; a fillet rounds the corner where exactly two lines meet\.$/);
  const guide = { ...r, items: { ...r.items, l4: { line: ["p4", "p1"], construction: true } } } as DrawnSketch;
  refused(() => T.fillet(guide, "p1", 1), /^"Sketch 1": line l4 is construction; a fillet rounds a corner of the outline\.$/);
  const straight = T.line(T.line(S0, [0, 0], [2, 0]).sketch, "p2", [5, 0]).sketch;
  refused(() => T.fillet(straight, "p2", 1), /^"Sketch 1": lines l1 and l2 run straight on at p2, so there is no corner to round\.$/);
});

test("addLock puts one lock on a sketch and checks it; removeLock takes one off; neither changes the sketch given", () => {
  const r = T.rectangle(S0, [0, 0], [6, 4]).sketch;
  const a = kept(r, (s) => T.addLock(s, { size: "l1", value: 6 }));
  assert.deepEqual(a.sketch.locks!.k5, { size: "l1", value: 6 });
  refused(() => T.addLock(r, { size: "l9", value: 6 }), /no l9/);
  refused(() => T.addLock(r, { size: "l1", value: -1 }), /above 0/);
  const b = kept(a.sketch, (s) => T.removeLock(s, "k1"));
  assert.equal("k1" in b.locks!, false);
  assert.equal(Object.keys(b.locks!).length, 4);
  refused(() => T.removeLock(r, "k9"), /no lock k9/);
});

test("lockWords says a lock in plain words", () => {
  assert.equal(lockWords({ horizontal: "l1" }), "l1 is level");
  assert.equal(lockWords({ size: "l2", value: 4 }), "l2 is 4");
  assert.equal(lockWords({ across: ["p1", "p2"], value: 3 }), "p2 is 3 across from p1");
});
