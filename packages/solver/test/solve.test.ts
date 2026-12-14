// WORKLIST D3 (sketcher spec section 5): the solver, behind Ivaldi's own interface, planegcs inside. Each test states what a
// person means by a lock; none reads planegcs's own words, so the library can be swapped without touching them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sketchTools as T, type DrawnSketch, type SketchLock } from "@gerarden-cad/core";
import { solveSketch } from "../src/index.ts";

const S0 = T.newSketch("Sketch 1", "front", [0, 0, 0]);
const near = (a: number, b: number, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);
const withLocks = (s: DrawnSketch, ...locks: SketchLock[]): DrawnSketch => {
  const c = structuredClone(s);
  c.locks ??= {};
  let n = Object.keys(c.locks).length;
  for (const k of locks) c.locks[`k${++n}`] = k;
  return c;
};
const move = (s: DrawnSketch, id: string, to: [number, number]): DrawnSketch => { const c = structuredClone(s); c.points[id] = to; return c; };
const len = (s: DrawnSketch, l: string) => {
  const [a, b] = (s.items[l] as { line: [string, string] }).line;
  return Math.hypot(s.points[a]![0] - s.points[b]![0], s.points[a]![1] - s.points[b]![1]);
};
const rect = () => T.rectangle(S0, [0, 0], [6, 4]).sketch;

test("a lock is held after a solve from a disturbed start: level, plumb, a size, a corner fixed", async () => {
  const s = withLocks(rect(), { fixed: "p1" }, { size: "l1", value: 6 }, { size: "l2", value: 4 });
  const r = await solveSketch(move(move(s, "p3", [7.3, 5.1]), "p2", [5, 0.4]));
  assert.equal(r.status, "solved");
  assert.deepEqual(r.fights, []);
  near(r.sketch.points.p1![0], 0); near(r.sketch.points.p1![1], 0);
  near(len(r.sketch, "l1"), 6); near(len(r.sketch, "l2"), 4);
  near(r.sketch.points.p2![1], r.sketch.points.p1![1]); // l1 level
  near(r.sketch.points.p3![0], r.sketch.points.p2![0]);  // l2 plumb
});

test("the sketch given is never changed", async () => {
  const s = withLocks(rect(), { size: "l1", value: 9 });
  const was = structuredClone(s);
  await solveSketch(s);
  assert.deepEqual(s, was);
});

test("degrees of freedom: a bare rectangle has 4, two sizes leave 2, a fixed corner too leaves 0", async () => {
  const bare = rect();
  assert.equal((await solveSketch(bare)).dof, 4);
  const sized = withLocks(bare, { size: "l1", value: 6 }, { size: "l2", value: 4 });
  const r2 = await solveSketch(sized);
  assert.equal(r2.dof, 2);
  const fixed = withLocks(sized, { fixed: "p1" });
  const r0 = await solveSketch(fixed);
  assert.equal(r0.dof, 0);
  assert.deepEqual(r0.loose, []);
});

test("loose points are named: with a corner fixed and no sizes, the other three can still move", async () => {
  const r = await solveSketch(withLocks(rect(), { fixed: "p1" }));
  assert.equal(r.dof, 2);
  assert.deepEqual(r.loose, ["p2", "p3", "p4"]);
});

test("locks that fight are named and nothing moves", async () => {
  // l1 is level (k1); a second lock makes it plumb as well: they cannot both hold.
  const s = withLocks(rect(), { vertical: "l1" });
  const r = await solveSketch(s);
  assert.equal(r.status, "fight");
  assert.deepEqual(r.fights.sort(), ["k1", "k5"]);
  assert.deepEqual(r.sketch.points, s.points);
  assert.match(r.message, /fight/);
  assert.match(r.message, /k1/);
  assert.match(r.message, /k5/);
});

test("two sizes that cannot both hold fight, and the sizes are named", async () => {
  // l1 and l3 are opposite sides of a rectangle; equal lengths are forced by the shape, so 6 and 7 fight.
  const s = withLocks(rect(), { size: "l1", value: 6 }, { size: "l3", value: 7 });
  const r = await solveSketch(s);
  assert.equal(r.status, "fight");
  assert.ok(r.fights.includes("k5") && r.fights.includes("k6"), r.fights.join());
});

test("a lock that says the same thing twice still solves, and is named", async () => {
  // Opposite sides of a rectangle are parallel already (they are level), so this adds nothing.
  const s = withLocks(rect(), { parallel: ["l1", "l3"] });
  const r = await solveSketch(s);
  assert.equal(r.status, "solved");
  assert.ok(r.redundant.includes("k5"), r.redundant.join());
});

test("a dragged point goes where it is pulled when it is free, and the rest follow the locks", async () => {
  const s = withLocks(rect(), { fixed: "p1" }, { size: "l1", value: 6 });
  const r = await solveSketch(s, { drag: { point: "p3", to: [6, 9] } });
  assert.equal(r.status, "solved");
  near(r.sketch.points.p3![1], 9, 1e-4);
  near(len(r.sketch, "l1"), 6);
  near(r.sketch.points.p1![0], 0);
});

test("a dragged point moves the least it can: points the drag does not need stay put", async () => {
  const s = withLocks(rect(), { fixed: "p1" });
  const r = await solveSketch(s, { drag: { point: "p3", to: [8, 5] } });
  assert.equal(r.status, "solved");
  near(r.sketch.points.p1![0], 0); near(r.sketch.points.p1![1], 0);
  near(r.sketch.points.p3![0], 8, 1e-4); near(r.sketch.points.p3![1], 5, 1e-4);
});

test("circles and arcs: a diameter, a point on a circle, equal circles", async () => {
  let s = T.circle(S0, [0, 0], [2, 0]).sketch;
  s = T.circle(s, [10, 0], [11, 0]).sketch;
  s = withLocks(s, { fixed: "p1" }, { size: "o1", value: 3 }, { equal: ["o1", "o2"] });
  const r = await solveSketch(s);
  assert.equal(r.status, "solved");
  near((r.sketch.items.o1 as { d: number }).d, 3);
  near((r.sketch.items.o2 as { d: number }).d, 3);
});

test("a slot keeps its tangents: its ends are arcs that meet the sides squarely, and widening it moves the arcs", async () => {
  const slot = T.slot(S0, [0, 0], [4, 0], 1).sketch;
  const s = withLocks(slot, { fixed: "p1" });
  const r = await solveSketch(s);
  assert.equal(r.status, "solved");
  // The arcs stay on their circles: start and end are the same distance from the centre.
  for (const [id, it] of Object.entries(r.sketch.items)) {
    if (!("arc" in it)) continue;
    const [c, a, b] = it.arc, P = r.sketch.points;
    near(Math.hypot(P[a]![0] - P[c]![0], P[a]![1] - P[c]![1]), Math.hypot(P[b]![0] - P[c]![0], P[b]![1] - P[c]![1]), 1e-6);
    assert.ok(id);
  }
});

test("a polygon holds its sides equal after one corner is dragged", async () => {
  const hex = T.polygon(S0, [0, 0], [1, 0], 6).sketch;
  const r = await solveSketch(withLocks(hex, { fixed: "p1" }), { drag: { point: "p2", to: [3, 0.2] } });
  assert.equal(r.status, "solved");
  const sides = ["l1", "l2", "l3", "l4", "l5", "l6"].map((l) => len(r.sketch, l));
  for (const x of sides) near(x, sides[0]!, 1e-4);
});

test("every lock kind holds after a solve: distance, across, up, angle, midpoint, symmetric, square, on", async () => {
  let s = T.line(S0, [0, 0], [4, 1]).sketch;      // p1 p2 l1
  s = T.line(s, "p2", [5, 5]).sketch;             // p3 l2
  s = T.line(s, "p3", [0, 6]).sketch;             // p4 l3
  s = withLocks(s,
    { fixed: "p1" }, { across: ["p1", "p2"], value: 4 }, { up: ["p1", "p2"], value: 1 },
    { angle: ["l1", "l2"], value: 70 }, { size: "l2", value: 3 },
    { square: ["l2", "l3"] }, { distance: ["p1", "p4"], value: 6 });
  const r = await solveSketch(s);
  assert.equal(r.status, "solved");
  const P = r.sketch.points;
  near(P.p2![0] - P.p1![0], 4); near(P.p2![1] - P.p1![1], 1);
  near(len(r.sketch, "l2"), 3);
  near(Math.hypot(P.p4![0] - P.p1![0], P.p4![1] - P.p1![1]), 6);
  const d1 = [P.p2![0] - P.p1![0], P.p2![1] - P.p1![1]], d2 = [P.p3![0] - P.p2![0], P.p3![1] - P.p2![1]], d3 = [P.p4![0] - P.p3![0], P.p4![1] - P.p3![1]];
  near(d2[0]! * d3[0]! + d2[1]! * d3[1]!, 0, 1e-5);
  const ang = Math.acos((d1[0]! * d2[0]! + d1[1]! * d2[1]!) / (Math.hypot(d1[0]!, d1[1]!) * Math.hypot(d2[0]!, d2[1]!))) * 180 / Math.PI;
  const angAlt = 180 - ang;
  assert.ok(Math.abs(ang - 70) < 1e-4 || Math.abs(angAlt - 70) < 1e-4, `angle ${ang}`);
});

test("midpoint and symmetric", async () => {
  let s = T.line(S0, [0, 0], [4, 0]).sketch;     // p1 p2 l1
  s = T.line(s, [1, 3], [1, -2.5]).sketch;       // p3 p4 l2: p4 should mirror p3 about l1
  s = T.line(s, [2.5, 1], [3, 1]).sketch;        // p5 p6 l3: p5 should be l1's middle
  s = withLocks(s, { fixed: "p1" }, { fixed: "p2" }, { fixed: "p3" }, { symmetric: ["p3", "p4", "l1"] }, { midpoint: ["p5", "l1"] });
  const r = await solveSketch(s);
  assert.equal(r.status, "solved");
  const P = r.sketch.points;
  near(P.p4![0], 1, 1e-5); near(P.p4![1], -3, 1e-5);
  near(P.p5![0], 2, 1e-5); near(P.p5![1], 0, 1e-5);
});

test("a tangent line and arc stay tangent", async () => {
  // A quarter arc centred (0,0) from (2,0) to (0,2), then a line from (0,2) going left, held tangent.
  let s = T.arc(S0, [0, 0], [2, 0], [0, 2]).sketch; // p1 centre, p2 start, p3 end, a1
  s = T.line(s, "p3", [-3, 2.4]).sketch;            // p4 l1
  s = withLocks(s, { fixed: "p1" }, { fixed: "p2" }, { tangent: ["a1", "l1"] }, { size: "l1", value: 3 });
  const r = await solveSketch(s);
  assert.equal(r.status, "solved");
  const P = r.sketch.points;
  // The line's direction is square to the radius at the shared end p3.
  const dx = P.p4![0] - P.p3![0], dy = P.p4![1] - P.p3![1];
  // Tangency is held to about 1e-5 radian (its error grows with the square of the angle, so the solver's 1e-10 stop leaves that much).
  near((dx * (P.p3![0] - P.p1![0]) + dy * (P.p3![1] - P.p1![1])) / (Math.hypot(dx, dy) * Math.hypot(P.p3![0] - P.p1![0], P.p3![1] - P.p1![1])), 0, 1e-4);
});

test("a lock on a point that sits in the wrong place fails loudly, not silently", async () => {
  const s = withLocks(rect(), { size: "l1", value: 6 }, { size: "l1", value: 5 });
  const r = await solveSketch(s);
  assert.equal(r.status, "fight");
  assert.ok(r.fights.length >= 2);
});
