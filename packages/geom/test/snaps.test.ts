// Step 2.9, engine part 1 (docs/superpowers/specs/2026-12-24-sketch-in-3d-design.md): what a place in a sketch is caught on. One
// test per rule, in the order the rules win, then what of the model is on the sketch's plane, and the speed on a big model.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sketchTools as T, type Vec3 } from "@gerarden-cad/core";
import { catchPlace, snapTargets, type ModelEdge, type Pointer } from "../src/index.ts";

const S0 = T.newSketch("Sketch 1", "top", [0, 0, 0]);
const MOUSE: Pointer = { by: "mouse", pixel: 0.01 }; // reaches 0.12 in
const edge = (a: Vec3, b: Vec3): ModelEdge => ({ a, b });
const near = (a: readonly number[], b: readonly number[]) => assert.ok(a.length === b.length && a.every((x, i) => Math.abs(x - b[i]!) < 1e-9), `${a} vs ${b}`);
const none = snapTargets(S0, []);

test("1. a point of this sketch is shared, ahead of a model corner that is nearer", () => {
  const s = T.line(S0, [0, 0], [4, 0]).sketch;
  const on = snapTargets(s, [edge([4.05, 0, 0], [9, 3, 0])]);
  assert.deepEqual(catchPlace(s, on, [4.05, 0.01], MOUSE), { at: [4, 0], kind: "point", on: "p2" });
});

test("1. of two points as near, the lowest id; p2 is lower than p10", () => {
  const s = structuredClone(S0);
  s.points = { p10: [1, 0], p2: [1.1, 0] };
  assert.equal(catchPlace(s, none, [1.05, 0], MOUSE).on, "p2");
  assert.equal(catchPlace(s, none, [1.04, 0], MOUSE).on, "p10", "the nearest first");
});

test("2. a corner of the model, and a circle's centre, ahead of an edge's middle and the edge", () => {
  const on = snapTargets(S0, [edge([0, 0, 0], [0.1, 0, 0]), { a: [6, 5, 0], b: [6, 5, 0], round: { centre: [5, 5, 0], axis: [0, 0, 1] } }]);
  assert.deepEqual(catchPlace(S0, on, [0.05, 0], MOUSE), { at: [0, 0], kind: "corner" });
  assert.deepEqual(catchPlace(S0, on, [5.05, 5.05], MOUSE), { at: [5, 5], kind: "centre" });
  assert.equal(catchPlace(S0, on, [6.02, 5], MOUSE).kind, "edge", "where a whole circle starts is no corner");
});

test("3. the middle of a sketch line names the line; of a model edge, straight or round, it is only a place", () => {
  const s = T.line(S0, [0, 0], [4, 0]).sketch;
  assert.deepEqual(catchPlace(s, none, [2.05, 0.05], MOUSE), { at: [2, 0], kind: "middle", on: "l1" });
  // The quarter from (1, 0) to (0, 1) seen from above, and the same edge told from below: the middle is the same.
  for (const quarter of [{ a: [11, 0, 0], b: [10, 1, 0], round: { centre: [10, 0, 0], axis: [0, 0, 1] } }, { a: [10, 1, 0], b: [11, 0, 0], round: { centre: [10, 0, 0], axis: [0, 0, -2] } }] as ModelEdge[]) {
    const c = catchPlace(s, snapTargets(s, [quarter]), [10.7, 0.7], MOUSE);
    assert.equal(c.kind, "middle"); assert.equal(c.on, undefined);
    near(c.at, [10 + Math.SQRT1_2, Math.SQRT1_2]);
  }
  assert.deepEqual(catchPlace(S0, snapTargets(S0, [edge([0, 2, 0], [8, 2, 0])]), [4, 2.1], MOUSE), { at: [4, 2], kind: "middle" });
});

test("4. on a line, an arc or a circle of the sketch names it; on a model edge it is only a place", () => {
  let s = T.line(S0, [0, 0], [4, 0]).sketch;
  s = T.circle(s, [10, 0], [12, 0]).sketch;
  s = T.arc(s, [20, 0], [22, 0], [20, 2]).sketch;
  assert.deepEqual(catchPlace(s, none, [1.03, 0.1], MOUSE), { at: [1.03, 0], kind: "edge", on: "l1" });
  const round = catchPlace(s, none, [10, 2.1], MOUSE);
  assert.equal(round.on, "o1"); near(round.at, [10, 2]);
  const arc = catchPlace(s, none, [20 + 2.1 * Math.cos(0.3), 2.1 * Math.sin(0.3)], MOUSE);
  assert.equal(arc.on, "a1"); near(arc.at, [20 + 2 * Math.cos(0.3), 2 * Math.sin(0.3)]);
  assert.equal(catchPlace(s, none, [18, 0.03], MOUSE).kind, "grid", "the part of the circle the arc does not run along is not caught");
  const c = catchPlace(S0, snapTargets(S0, [edge([0, 2, 0], [8, 2, 0])]), [3.03, 2.1], MOUSE);
  assert.deepEqual(c, { at: [3.03, 2], kind: "edge" });
});

test("5. within 3 degrees of level or plumb from the start, then to a sixteenth along; not past 3 degrees", () => {
  const go = (p: [number, number]) => catchPlace(S0, none, p, MOUSE, [0.01, 0.01]);
  assert.deepEqual(go([10.03, 0.51]), { at: [10, 0.01], kind: "level", way: "level" });
  assert.deepEqual(go([-0.5, -10]), { at: [0.01, -10], kind: "plumb", way: "plumb" });
  assert.deepEqual(go([10, 0.56]), { at: [10, 0.5625], kind: "grid" });
  assert.equal(catchPlace(S0, none, [10, 0.1], MOUSE).kind, "grid", "with no start there is no level");
});

test("5. a place caught on something else still says it is level from the start, for a typed length to use", () => {
  const on = snapTargets(S0, [edge([5, 0, 0], [5, 5, 0])]);
  assert.deepEqual(catchPlace(S0, on, [5.05, 0.02], MOUSE, [0, 0]), { at: [5, 0], kind: "corner", way: "level" });
});

test("6. else the nearest sixteenth of an inch", () => {
  assert.deepEqual(catchPlace(S0, none, [1.03, -2.97], MOUSE), { at: [1, -3], kind: "grid" });
  assert.deepEqual(catchPlace(S0, none, [1.04, 0.09], MOUSE).at, [1.0625, 0.0625]);
});

test("a mouse reaches 12 pixels and a finger 22; zoomed in, both reach less of the part", () => {
  const on = snapTargets(S0, [edge([0, 0, 0], [0, 9, 0])]);
  const kind = (x: number, by: "mouse" | "finger", pixel: number) => catchPlace(S0, on, [-x, 0], { by, pixel }).kind;
  assert.equal(kind(0.119, "mouse", 0.01), "corner"); assert.equal(kind(0.121, "mouse", 0.01), "grid");
  assert.equal(kind(0.219, "finger", 0.01), "corner"); assert.equal(kind(0.221, "finger", 0.01), "grid");
  assert.equal(kind(0.119, "mouse", 0.001), "grid");
});

test("a command's place stays exactly as typed, but one on a corner or level still counts as that", () => {
  const cmd: Pointer = { by: "command" };
  const on = snapTargets(S0, [edge([4, 0, 0], [4, 9, 0])]);
  assert.deepEqual(catchPlace(S0, on, [3.99, 0.2], cmd, [0, 0]), { at: [3.99, 0.2], kind: "free" });
  assert.equal(catchPlace(S0, on, [4, 0], cmd).kind, "corner");
  assert.deepEqual(catchPlace(S0, none, [3.3, 0], cmd, [0, 0]), { at: [3.3, 0], kind: "level", way: "level" });
});

test("only what is on the sketch's plane is gathered, once each, measured from its zero point", () => {
  const s = T.newSketch("Side", "side", [3, 1, 2]);
  const on = snapTargets(s, [
    edge([3, 1, 2], [3, 5, 2]), edge([3, 5, 2], [3, 5, 6]), // two on it, sharing a corner
    edge([3, 1, 2], [0, 1, 2]), // leaves it: its one end is a corner already there
    edge([0, 1, 2], [0, 5, 2]), // off it
    { a: [3, 9, 2], b: [3, 9, 2], round: { centre: [3, 8, 2], axis: [1, 0, 0] } }, // a circle on it
    { a: [3, 9, 9], b: [3, 9, 9], round: { centre: [3, 8, 9], axis: [0, 0, 1] } }, // a circle standing square to it
  ]);
  assert.deepEqual(on.corners.map((c) => [c.kind, ...c.at]), [["corner", 0, 0], ["corner", 4, 0], ["corner", 4, 4], ["centre", 7, 0]]);
  assert.equal(on.edges.length, 3);
});

test("a round edge leaning a hair off the sketch: only its ends that lie on it are caught, not its middle, its edge or its centre", () => {
  const s = T.newSketch("Top", "top", [10, 20, 30]), cmd: Pointer = { by: "command" };
  const lean = (y: number, whole = false): ModelEdge => ({ a: [110, 20, 30], b: whole ? [110, 20, 30] : [-90, 20, 30], round: { centre: [10, 20, 30], axis: [0, y, 1] } });
  const half = snapTargets(s, [lean(0.001)]); // its middle is 0.1 in below the sketch
  assert.deepEqual(catchPlace(s, half, [0, 100], cmd), { at: [0, 100], kind: "free" });
  assert.equal(catchPlace(s, half, [60, 80], cmd).kind, "free", "a place along it");
  assert.deepEqual(half, { corners: [{ at: [100, 0], kind: "corner" }, { at: [-100, 0], kind: "corner" }], edges: [] });
  assert.deepEqual(snapTargets(s, [lean(0.001, true)]), { corners: [], edges: [] }, "a whole circle");
  // 0.00001 in off at its middle is still off; a lean only rounding makes is not.
  assert.equal(catchPlace(s, snapTargets(s, [lean(1e-7)]), [0, 100], cmd).kind, "free");
  assert.equal(catchPlace(s, snapTargets(s, [lean(1e-12)]), [0, 100], cmd).kind, "middle");
});

test("a straight edge leaving the sketch by a hair: only its end on it is caught", () => {
  const on = snapTargets(S0, [edge([0, 0, 0], [100, 0, 0.00001])]), cmd: Pointer = { by: "command" };
  assert.deepEqual(on, { corners: [{ at: [0, 0], kind: "corner" }], edges: [] });
  for (const x of [30, 50, 100]) assert.equal(catchPlace(S0, on, [x, 0], cmd).kind, "free");
});

test("2,000 corners: a move of the mouse is answered in under 5 ms", () => {
  const edges = Array.from({ length: 1000 }, (_, i) => edge([i, 0, 0], [i, 5, 0]));
  const on = snapTargets(S0, edges);
  assert.equal(on.corners.length, 2000);
  const times = Array.from({ length: 21 }, (_, i) => { // the middle one: one slow moment on a busy computer does not fail the run
    const t0 = performance.now();
    assert.equal(catchPlace(S0, on, [i * 40 + 0.5, 2.03], MOUSE, [i * 40, 0]).kind, "grid"); // nothing near: every rule is tried
    return performance.now() - t0;
  }).sort((a, b) => a - b);
  assert.ok(times[10]! < 5, `${times[10]} ms`);
});
