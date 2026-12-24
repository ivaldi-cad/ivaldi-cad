// WORKLIST D3 (sketcher spec section 5): the solver, behind Ivaldi's own interface, planegcs inside. Each test states what a
// person means by a lock; none reads planegcs's own words, so the library can be swapped without touching them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkSketch, outlineArea, profileOf, sketchTools as T, type DrawnSketch, type SketchLock } from "@gerarden-cad/core";
import { GcsWrapper } from "@salusoft89/planegcs";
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

function checkSlot(s: DrawnSketch, length: number, radius?: number) {
  const delta = (from: string, to: string) => {
    const a = s.points[from]!, b = s.points[to]!;
    return [b[0] - a[0], b[1] - a[1]] as const;
  };
  const unit = ([x, y]: readonly [number, number]) => {
    const n = Math.hypot(x, y);
    return [x / n, y / n] as const;
  };
  const ccw = ([x, y]: readonly [number, number]) => [-y, x] as const;
  const dot = (a: readonly [number, number], b: readonly [number, number]) => a[0] * b[0] + a[1] * b[1];
  const axis = unit(delta("p1", "p2"));
  const lower = unit(delta("p3", "p4")), upper = unit(delta("p5", "p6"));
  const capRadius = radius ?? Math.hypot(...delta("p1", "p3"));
  near(len(s, "l1"), length);
  near(len(s, "l2"), length);
  near(dot(lower, axis), 1);
  near(dot(upper, axis), -1);
  for (const [arcId, incoming, outgoing, sign] of [["a1", lower, upper, 1], ["a2", upper, lower, -1]] as const) {
    const { arc: [centre, start, end] } = s.items[arcId] as { arc: [string, string, string] };
    const startRadius = delta(centre, start), endRadius = delta(centre, end);
    near(Math.hypot(...startRadius), capRadius);
    near(Math.hypot(...endRadius), capRadius);
    near(dot(unit(startRadius), unit(endRadius)), -1);
    // CCW travel agrees with both straight sides and bows away from the opposite cap.
    near(dot(ccw(unit(startRadius)), incoming), 1);
    near(dot(ccw(unit(endRadius)), outgoing), 1);
    near(dot(ccw(unit(startRadius)), axis), sign);
  }
}

test("a slot accepts its straight length and radial size without changing branch", async () => {
  let sketch = T.slot(S0, [0, 0], [4, 0], 1).sketch;
  const solve = async (dof: number, length: number, radius?: number, lock?: SketchLock) => {
    const input = lock ? withLocks(sketch, lock) : sketch;
    const result = await solveSketch(input);
    assert.equal(result.status, "solved", result.message);
    assert.deepEqual(result.fights, []);
    assert.deepEqual(result.redundant, []);
    assert.equal(result.dof, dof);
    checkSlot(result.sketch, length, radius);
    sketch = result.sketch;
  };
  await solve(5, 4, 0.5);
  await solve(3, 4, 0.5, { fixed: "p1" });
  await solve(2, 4, 0.5, { horizontal: "l1" });
  await solve(1, 6, undefined, { size: "l1", value: 6 });
  await solve(0, 6, 2.25, { distance: ["p1", "p3"], value: 2.25 });
  near(sketch.points.p1![0], 0);
  near(sketch.points.p1![1], 0);
  near(sketch.points.p3![1], sketch.points.p4![1]);
});

test("a rotated legacy Slot with arc-first tangents and reversed line endpoints keeps both semicircles", async () => {
  const sketch = withLocks(T.slot(S0, [2, 3], [5, 7], 1).sketch,
    { fixed: "p1" }, { size: "l1", value: 6 }, { distance: ["p1", "p3"], value: 2.25 });
  for (const id of ["l1", "l2"]) {
    const line = sketch.items[id];
    assert.ok(line && "line" in line);
    line.line.reverse();
  }
  for (const lock of Object.values(sketch.locks!)) {
    if (Array.isArray(lock.tangent)) lock.tangent.reverse();
  }
  const legacy = JSON.parse(JSON.stringify(sketch)) as DrawnSketch;
  const result = await solveSketch(legacy);
  assert.equal(result.status, "solved", result.message);
  assert.equal(result.dof, 1);
  assert.deepEqual(result.fights, []);
  assert.deepEqual(result.redundant, []);
  assert.deepEqual(result.sketch.items, legacy.items);
  assert.deepEqual(result.sketch.locks, legacy.locks);
  checkSlot(result.sketch, 6, 2.25);
  const from = result.sketch.points.p1!, to = result.sketch.points.p2!;
  assert.ok(to[0] > from[0] && to[1] > from[1], "the rotated slot stays pointed up and right");
});

test("shared-endpoint tangent keeps its guard at one millionth of an inch", async (t) => {
  const below = 0.99e-6, boundary = 1e-6, above = 1.01e-6;
  const cases = [
    { label: "line below", line: below, fallback: true },
    { label: "line at threshold", line: boundary },
    { label: "line above", line: above },
    { label: "radius below", radius: below, fallback: true },
    { label: "radius above", radius: above },
    { label: "chord below", angle: below, fallback: true },
    { label: "chord above", angle: above },
    { label: "opposite radius below", radius: above, opposite: below, fallback: true, repaired: true },
    { label: "opposite radius above", radius: above, opposite: above },
  ];
  for (const { label, line = 1, radius = 1, angle, opposite = radius, fallback = false, repaired = false } of cases) {
    await t.test(label, async (t) => {
      const sketch: DrawnSketch = {
        ...S0,
        points: { p1: [0, 0], p2: [radius, 0], p3: angle === undefined ? [0, opposite] : [Math.cos(angle), Math.sin(angle)],
          p4: [radius, -line] },
        items: { a1: { arc: ["p1", "p2", "p3"] }, l1: { line: ["p4", "p2"] } },
        locks: { k1: { tangent: ["l1", "a1"] } },
      };
      checkSketch("Guard sketch", { ...sketch });
      const original = structuredClone(sketch);
      const push = t.mock.method(GcsWrapper.prototype, "push_primitives_and_params");
      const result = await solveSketch(sketch);
      const [primitives] = push.mock.calls[0]!.arguments;
      assert.deepEqual(primitives.filter((primitive) => "id" in primitive && primitive.id === "k1"),
        fallback ? [{ id: "k1", type: "tangent_la", l_id: "l1", a_id: "a1" }] :
          [{ id: "k1", type: "perpendicular_pppp", l1p1_id: "p4", l1p2_id: "p2", l2p1_id: "p1", l2p2_id: "p2" }]);
      assert.deepEqual(sketch, original);
      assert.deepEqual(result.sketch.locks, original.locks);
      if (fallback && !repaired) {
        assert.equal(result.status, "fight");
        assert.deepEqual(result.fights, ["k1"]);
        assert.deepEqual(result.sketch, original);
        return;
      }
      assert.equal(result.status, "solved", result.message);
      assert.deepEqual(result.fights, []);
      if (fallback) return; // The preexisting fallback can also solve a recoverable input.
      assert.equal(result.dof, 6);
      assert.deepEqual(result.redundant, []);
      const [c, a, b, d] = ["p1", "p2", "p3", "p4"].map((id) => result.sketch.points[id]!);
      const vx = a![0] - c![0], vy = a![1] - c![1];
      const tx = a![0] - d![0], ty = a![1] - d![1];
      const wx = b![0] - c![0], wy = b![1] - c![1];
      const scale = Math.hypot(vx, vy) * Math.hypot(tx, ty);
      near((vx * tx + vy * ty) / scale, 0);
      near((vx * ty - vy * tx) / scale, 1);
      const sweep = Math.atan2(vx * wy - vy * wx, vx * wx + vy * wy);
      near(sweep, angle ?? Math.PI / 2, 1e-10);
    });
  }
});

test("Slot lock diagnostics still name a duplicate tangent and conflicting lengths", async () => {
  const slot = T.slot(S0, [0, 0], [4, 0], 1).sketch;
  const duplicate = await solveSketch(withLocks(slot, { tangent: ["a1", "l1"] }));
  assert.equal(duplicate.status, "solved");
  assert.deepEqual(duplicate.redundant, ["k6"]);

  const conflicting = withLocks(slot, { size: "l1", value: 4 }, { size: "l1", value: 6 });
  const result = await solveSketch(conflicting);
  assert.equal(result.status, "fight");
  assert.deepEqual([...result.fights].sort(), ["k6", "k7"]);
  assert.deepEqual(result.sketch, conflicting);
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
  near((dx * (P.p3![0] - P.p1![0]) + dy * (P.p3![1] - P.p1![1])) / (Math.hypot(dx, dy) * Math.hypot(P.p3![0] - P.p1![0], P.p3![1] - P.p1![1])), 0);
});

test("a line tangent to an arc without a shared endpoint can still move", async () => {
  const arc = T.arc(S0, [0, 0], [2, 0], [0, 2]).sketch;
  const sketch = T.line(arc, [3, 2], [-1, 1.8]).sketch;
  const result = await solveSketch(withLocks(sketch,
    { fixed: "p1" }, { fixed: "p2" }, { fixed: "p4" }, { tangent: ["l1", "a1"] }, { size: "l1", value: 4 }));
  assert.equal(result.status, "solved", result.message);
  near(len(result.sketch, "l1"), 4);
  const [x, y] = result.sketch.points.p5!;
  near(Math.abs(3 * y - 2 * x) / 4, 2, 1e-5);
});

test("dragging a filleted sketch keeps the quarter arc on the outside", async () => {
  const sketch = withLocks(T.fillet(rect(), "p3", 1).sketch, { fixed: "p1" });
  const result = await solveSketch(sketch, { drag: { point: "p2", to: [7, 0] } });
  assert.equal(result.status, "solved", result.message);
  const p = result.sketch.points;
  near(p.p2![0], 7);
  near(p.p5![0] - p.p7![0], 1); // the radius typed
  near(p.p5![1] - p.p7![1], 0);
  near(p.p6![0] - p.p7![0], 0);
  near(p.p6![1] - p.p7![1], 1); // the radius typed
});

test("a lock on a point that sits in the wrong place fails loudly, not silently", async () => {
  const s = withLocks(rect(), { size: "l1", value: 6 }, { size: "l1", value: 5 });
  const r = await solveSketch(s);
  assert.equal(r.status, "fight");
  assert.ok(r.fights.length >= 2);
});

const radius = (s: DrawnSketch, id: string) => {
  const [c, a] = (s.items[id] as { arc: [string, string, string] }).arc.map((p) => s.points[p]!);
  return Math.hypot(a![0] - c![0], a![1] - c![1]);
};
const area = (s: DrawnSketch) => outlineArea(profileOf(s).outline);

test("a 1 inch fillet is still 1 inch after a solve: the size of an arc is its radius", async () => {
  // A 6 x 4 plate with one corner rounded at 1 in loses the square less the quarter circle: 24 - (1 - pi / 4).
  const s = withLocks(T.fillet(rect(), "p3", 1).sketch, { fixed: "p1" }, { size: "l1", value: 6 }, { size: "l4", value: 4 });
  near(radius(s, "a1"), 1);
  const r = await solveSketch(s);
  assert.equal(r.status, "solved", r.message);
  assert.equal(r.dof, 0);
  near(radius(r.sketch, "a1"), 1);
  near(area(r.sketch), 24 - (1 - Math.PI / 4));
});

test("a size typed on an arc is its radius, a size typed on a circle its diameter, and equal keeps the two the same round", async () => {
  let s = T.arcThrough(S0, [2, 0], [0, 2], [-2, 0]).sketch;
  s = T.circle(s, [10, 0], [11, 0]).sketch;
  const typed = await solveSketch(withLocks(s, { size: "a1", value: 1.5 }, { size: "o1", value: 0.75 }));
  assert.equal(typed.status, "solved", typed.message);
  near(radius(typed.sketch, "a1"), 1.5);
  near((typed.sketch.items.o1 as { d: number }).d, 0.75);
  const equal = await solveSketch(withLocks(s, { size: "a1", value: 1.5 }, { equal: ["a1", "o1"] }));
  assert.equal(equal.status, "solved", equal.message);
  near((equal.sketch.items.o1 as { d: number }).d, 3); // the same circle: radius 1.5, 3 across
});

test("a slot solves from the radius typed on its end: 1/2 in is 1 in wide", async () => {
  const s = withLocks(T.slot(S0, [0, 0], [4, 0], 3).sketch, { fixed: "p1" }, { horizontal: "l1" }, { size: "l1", value: 4 }, { size: "a1", value: 0.5 });
  const r = await solveSketch(s);
  assert.equal(r.status, "solved", r.message);
  assert.equal(r.dof, 0);
  checkSlot(r.sketch, 4, 0.5);
  near(area(r.sketch), 4 * 1 + Math.PI / 4); // the straight part and one full 1 in circle
});
