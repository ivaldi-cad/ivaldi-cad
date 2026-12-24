// Step 2.9, engine part 1 (docs/superpowers/specs/2026-12-24-sketch-in-3d-design.md): a ray to a place in a sketch, and a shape placed
// with its locks and typed sizes in one change. The real solver answers, so "Fully sized" here is what a save asks for.
import { test } from "node:test";
import assert from "node:assert/strict";
import { onSketch, placeShape, Refusal, sketchPoint, sketchTools as T, type Caught, type DrawnSketch, type P2, type SketchLock, type SketchShape, type SolveSketch } from "../src/index.ts";
import { solveSketch } from "@gerarden-cad/solver";

const S0 = T.newSketch("Sketch 1", "front", [0, 0, 0]);
const at = (x: number, y: number): Caught => ({ at: [x, y], kind: "grid" });
const caught = (kind: Caught["kind"], x: number, y: number, on?: string): Caught => ({ at: [x, y], kind, ...(on ? { on } : {}), ...(kind === "level" || kind === "plumb" ? { way: kind } : {}) });
const place = async (s: DrawnSketch, shape: SketchShape) => {
  const was = structuredClone(s), made = await placeShape(s, shape, solveSketch);
  assert.deepEqual(s, was, "the sketch given is never changed");
  return made;
};
const locks = (m: { sketch: DrawnSketch; locks: string[] }): SketchLock[] => m.locks.map((id) => m.sketch.locks![id]!);
const near = (a: readonly number[], b: readonly number[], tol = 1e-6) => assert.ok(a.length === b.length && a.every((x, i) => Math.abs(x - b[i]!) <= tol), `${a} vs ${b}`);
const refused = (p: Promise<unknown>, why: RegExp) => assert.rejects(p, (e: unknown) => e instanceof Refusal && why.test(e.message), String(why));
const arcOf = (s: DrawnSketch, id: string) => (s.items[id] as { arc: [string, string, string] }).arc.map((p): P2 => s.points[p]!) as unknown as [P2, P2, P2];
const apart = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);

test("a ray meets each plane where the pointer is, from any angle, measured from the sketch's zero point", () => {
  const top = T.newSketch("T", "top", [1, 2, 10]), front = T.newSketch("F", "front", [1, 2, 10], true), side = T.newSketch("S", "side", [1, 2, 10]);
  near(sketchPoint(top, { from: [4, 7, 50], way: [0, 0, -3] })!, [3, 5]);
  near(sketchPoint(front, { from: [0, -8, 0], way: [4, 10, 15] })!, [3, 5]); // slanting: at (4, 2, 15)
  near(sketchPoint(side, { from: [11, 5, 15], way: [-1, 0, 0] })!, [3, 5]);
  near(sketchPoint(side, { from: [-9, 5, 15], way: [1, 0, 0] })!, [3, 5]); // from behind the same place
  assert.equal(sketchPoint(top, { from: [0, 0, 50], way: [1, 0, 0] }), null, "along the plane meets nothing");
  assert.equal(sketchPoint(top, { from: [0, 0, 50], way: [0, 0, 1] }), null, "behind the viewer is not met");
  assert.deepEqual(onSketch(top, [4, 7, 12]), { at: [3, 5], off: 2 });
});

test("line: its first point in an empty sketch is pinned, its typed length is a size, and level is kept", async () => {
  const m = await place(S0, { shape: "line", at: [at(1, 1), caught("level", 4, 1)], length: 3.3 });
  assert.deepEqual(locks(m), [{ fixed: "p1" }, { horizontal: "l1" }, { size: "l1", value: 3.3 }]);
  near(m.sketch.points.p2!, [4.3, 1]);
  assert.equal(m.message, "Fully sized.");
  const free = await place(m.sketch, { shape: "line", at: [at(0, 5), caught("plumb", 0, 8)] });
  assert.deepEqual(locks(free), [{ vertical: "l2" }], "only the first point of an empty sketch is pinned");
});

test("line: each catch becomes its lock", async () => {
  const s = (await place(S0, { shape: "line", at: [at(0, 0), caught("level", 4, 0)], length: 4 })).sketch;
  const end = async (c: Caught) => { const m = await place(s, { shape: "line", at: [at(1, 5), c] }); return { locks: locks(m), line: m.sketch.items[m.items[0]!] }; };
  assert.deepEqual(await end(caught("point", 4, 0, "p2")), { locks: [], line: { line: ["p3", "p2"] } });
  assert.deepEqual((await end(caught("corner", 9, 9))).locks, [{ fixed: "p4" }]);
  assert.deepEqual((await end(caught("centre", 9, 9))).locks, [{ fixed: "p4" }]);
  assert.deepEqual((await end(caught("middle", 2, 0, "l1"))).locks, [{ midpoint: ["p4", "l1"] }]);
  assert.deepEqual((await end(caught("middle", 9, 9))).locks, [{ fixed: "p4" }]);
  assert.deepEqual((await end(caught("edge", 1, 0, "l1"))).locks, [{ on: ["p4", "l1"] }]);
  assert.deepEqual((await end(caught("edge", 9, 9))).locks, []);
  assert.deepEqual((await end(at(9, 9))).locks, []);
});

test("a typed size wins over a snap: the end leaves the corner it caught, and keeps only that it was level", async () => {
  const m = await place(S0, { shape: "line", at: [at(0, 0), { ...caught("corner", 5, 0), way: "level" }], length: 3 });
  assert.deepEqual(locks(m), [{ fixed: "p1" }, { horizontal: "l1" }, { size: "l1", value: 3 }]);
  near(m.sketch.points.p2!, [3, 0]);
  const s = T.line(S0, [0, 0], [5, 5]).sketch;
  const r = await place(s, { shape: "rectangle", at: [at(1, 1), caught("point", 5, 5, "p2")], width: 2, height: 3 });
  near(r.sketch.points.p5!, [3, 4]);
  near(r.sketch.points.p2!, [5, 5]);
});

test("rectangle: typed 6 x 4 in an empty sketch is fully sized, drawn any way from the first corner", async () => {
  for (const [x, y] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
    const m = await place(S0, { shape: "rectangle", at: [at(0, 0), at(x, y)], width: 6, height: 4 });
    assert.equal(m.message, "Fully sized.");
    const xs = Object.values(m.sketch.points).map((p) => p[0]), ys = Object.values(m.sketch.points).map((p) => p[1]);
    near([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], [Math.min(0, 6 * x), Math.max(0, 6 * x), Math.min(0, 4 * y), Math.max(0, 4 * y)]);
  }
});

test("rectangle: one side typed leaves the other where the mouse was; two corners of the model size it with nothing typed", async () => {
  const one = await place(S0, { shape: "rectangle", at: [at(0, 0), at(2, 3)], width: 6 });
  assert.deepEqual(locks(one).filter((k) => k.size), [{ size: "l1", value: 6 }]);
  near(one.sketch.points.p3!, [6, 3]);
  const two = await place(S0, { shape: "rectangle", at: [caught("corner", 5, 1), caught("corner", 2, 3)] });
  assert.equal(two.message, "Fully sized.");
  near(two.sketch.points.p2!, [5, 1]);
});

test("circle: a typed size is its diameter; an edge caught on a sketch point stays on it", async () => {
  const m = await place(S0, { shape: "circle", at: [at(2, 2), at(3, 2)], diameter: 0.75 });
  assert.deepEqual(locks(m), [{ fixed: "p1" }, { size: "o1", value: 0.75 }]);
  assert.equal((m.sketch.items.o1 as { d: number }).d, 0.75);
  assert.equal(m.message, "Fully sized.");
  const s = T.line(S0, [0, 0], [4, 0]).sketch;
  assert.deepEqual(locks(await place(s, { shape: "circle", at: [caught("point", 0, 0, "p1"), caught("point", 4, 0, "p2")] })), [{ on: ["p2", "o1"] }]);
});

test("arc: a typed radius is a distance from its centre to its edge; both ends stay, the short or the long way as drawn", async () => {
  for (const [y, sweepsPast] of [[0.5, false], [-0.5, false], [9, true]] as const) {
    const m = await place(S0, { shape: "arc", at: [caught("corner", 0, 0), at(3, y), caught("corner", 6, 0)], radius: 5 });
    assert.deepEqual(locks(m).slice(0, 2), [{ fixed: "p1" }, { fixed: "p2" }]);
    assert.deepEqual(locks(m)[2], { distance: ["p3", "p1"], value: 5 });
    const [c, a, b] = arcOf(m.sketch, "a1");
    near([apart(c, a), apart(c, b), Math.abs(c[1])], [5, 5, 4]);
    assert.equal(Math.sign(c[1]) === Math.sign(y), sweepsPast, `centre ${c} for a click at ${y}`);
    assert.equal(m.message, "Fully sized.");
  }
  await refused(place(S0, { shape: "arc", at: [at(0, 0), at(3, 1), at(6, 0)], radius: 2 }), /radius of 2 .* 6 apart.* 3 or more/);
  // A chord whose half does not end in thousandths: the radius the refusal says is taken.
  const slanted: SketchShape = { shape: "arc", at: [at(0, 0), at(1.5, 2), at(3, 3)], radius: 2 };
  let least = 0;
  await refused(place(S0, slanted), /or more/);
  await place(S0, slanted).catch((e: Error) => { least = Number(/type ([\d.]+) or more/.exec(e.message)![1]); });
  assert.equal((await place(S0, { ...slanted, radius: least })).sketch.items.a1 !== undefined, true);
});

test("arc: a place along it caught on a sketch point holds it", async () => {
  const s = T.line(S0, [3, 1], [3, 5]).sketch;
  const m = await place(s, { shape: "arc", at: [at(0, 0), caught("point", 3, 1, "p1"), at(6, 0)] });
  assert.deepEqual(locks(m), [{ on: ["p1", "a1"] }]);
});

test("slot: typed length is a size and typed width a distance of half of it; level, it is fully sized", async () => {
  const m = await place(S0, { shape: "slot", at: [at(0, 0), caught("level", 2, 0), at(1, 1)], length: 3, width: 0.5 });
  assert.equal(m.message, "Fully sized.");
  near(m.sketch.points.p2!, [3, 0]);
  const [c, a] = arcOf(m.sketch, "a2");
  near([apart(c, a)], [0.25]);
  assert.ok(locks(m).some((k) => k.size === "l1" && k.value === 3) && locks(m).some((k) => k.distance && k.value === 0.25));
});

test("slot: with nothing typed it is as wide as the third click, and a centre on a sketch point stays with it", async () => {
  const s = T.line(S0, [0, 0], [4, 0]).sketch;
  const m = await place(s, { shape: "slot", at: [caught("point", 4, 0, "p2"), at(8, 0), at(5, -0.5)] });
  const [c, a] = arcOf(m.sketch, "a2");
  near([apart(c, a)], [0.5]);
  assert.ok(locks(m).some((k) => JSON.stringify(k.coincident) === '["p2","p3"]'));
});

test("when the solver refuses, nothing is placed and its words are said", async () => {
  const no: SolveSketch = async (s) => ({ sketch: s, status: "fight", dof: null, redundant: [], message: "These locks fight." });
  await refused(placeShape(S0, { shape: "line", at: [at(0, 0), at(1, 0)] }, no), /^These locks fight\.$/);
});

test("a lock the solver calls a repeat is taken off again; one that still holds something, and one that was there before, stay", async () => {
  const s = T.addLock(T.line(S0, [0, 0], [4, 0]).sketch, { fixed: "p1" }).sketch; // k1
  // Calls every lock a repeat; only the level one is (the freedom is the same without it).
  const says: SolveSketch = async (k) => ({ sketch: k, status: "solved", dof: k.locks!.k3 ? 1 : 2, redundant: Object.keys(k.locks!), message: "" });
  const m = await placeShape(s, { shape: "line", at: [at(0, 5), caught("level", 3, 5)], length: 3 }, says);
  assert.deepEqual(m.sketch.locks, { k1: { fixed: "p1" }, k3: { size: "l2", value: 3 } });
  assert.deepEqual(m.locks, ["k3"]);
});

test("a size that is not above 0, a line with no length and a point that is gone are refused in plain words", async () => {
  await refused(place(S0, { shape: "line", at: [at(0, 0), at(1, 0)], length: 0 }), /length.*above 0/);
  await refused(place(S0, { shape: "rectangle", at: [at(0, 0), at(1, 1)], width: 2, height: NaN }), /height.*above 0/);
  await refused(place(S0, { shape: "line", at: [at(1, 1), at(1, 1)] }), /two different places/);
  await refused(place(S0, { shape: "line", at: [caught("point", 0, 0, "p9"), at(1, 1)] }), /no point p9/);
  await refused(place(S0, { shape: "line", at: [at(0, 0), at(5000, 0)] }), /1000 in/);
});
