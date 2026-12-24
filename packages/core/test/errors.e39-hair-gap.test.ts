// Row E39: ends that miss by next to nothing are a closed outline (step 2.18's failing test, mended in step 2.38), and a gap
// that is there is refused by the names of its two ends.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loopArea, profileOf, Refusal, sketchTools as T, type DrawnSketch } from "@gerarden-cad/core";

/** A 4 x 2 outline of four lines whose last end is `gap` above its first. */
function open(gap: number): DrawnSketch {
  let s = T.line(T.newSketch("Sketch 1", "front", [0, 0, 0]), [0, 0], [4, 0]).sketch;
  s = T.line(s, "p2", [4, 2]).sketch;
  s = T.line(s, "p3", [0, 2]).sketch;
  return T.line(s, "p4", [0, gap]).sketch;
}
const sketch = (points: DrawnSketch["points"], items: DrawnSketch["items"]): DrawnSketch => ({ ...T.newSketch("Sketch 1", "front", [0, 0, 0]), points, items });
/** The outline's loops with how far each piece's end is from the next one's start, and each arc's two ends from its circle. */
function gaps(s: DrawnSketch): number[] {
  const { outer, holes } = profileOf(s).outline, d = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!);
  return [outer, ...holes].flatMap((loop) => loop.flatMap((g, i) => [d(g.b, loop[(i + 1) % loop.length]!.a), ...(g.kind === "arc" ? [Math.abs(d(g.a, g.c) - d(g.b, g.c))] : [])]));
}
const closed = (s: DrawnSketch, pieces: number, area: number) => {
  assert.ok(Math.max(...gaps(s)) < 1e-12, `no gap: ${gaps(s)}`);
  const { outer } = profileOf(s).outline;
  assert.equal(outer.length, pieces);
  assert.ok(Math.abs(loopArea(outer) - area) < 1e-5, `area ${loopArea(outer)}`);
};
const refused = (s: DrawnSketch, says: string) => assert.throws(() => profileOf(s), (e: unknown) => e instanceof Refusal && (e as Error).message === `"Sketch 1": ${says}`);

test("E39: an outline whose ends miss by 0.0000001 in is still a closed area of 4 x 2 = 8, its last line ending where its first starts", () => {
  closed(open(0.0000001), 4, 8);
  closed(open(0), 4, 8);
});

test("E39: a hair between a line and an arc, or between two arcs, is closed on the arc", () => {
  const h = 4e-7;
  // A half round: a line along the flat, 2 in across, that misses the arc at both ends.
  closed(sketch({ p1: [0, 0], p2: [1, 0], p3: [-1, 0], p4: [-1, h], p5: [1 + h, 0] }, { l1: { line: ["p4", "p5"] }, a1: { arc: ["p1", "p2", "p3"] } }), 2, Math.PI / 2);
  // A round of two half arcs that miss each other at both ends, one of them past the other's circle.
  closed(sketch({ p1: [0, 0], p2: [1, 0], p3: [-1, 0], p4: [0, h], p5: [-1 - h, h], p6: [1 + h, h] }, { a1: { arc: ["p1", "p2", "p3"] }, a2: { arc: ["p4", "p5", "p6"] } }), 2, Math.PI);
  // One arc all but the whole way round is a round plate, or a round hole.
  const ring = { p1: [0, 0], p2: [1, 0], p3: [1, -h] } as DrawnSketch["points"];
  closed(sketch(ring, { a1: { arc: ["p1", "p2", "p3"] } }), 2, Math.PI);
  const plate = T.rectangle(sketch(ring, { a1: { arc: ["p1", "p2", "p3"] } }), [-3, -3], [3, 3]).sketch;
  assert.deepEqual(profileOf(plate).holes, [{ id: "a1", x: 3, y: 3, d: 2 }]);
});

test("E39: a line shorter than a hair is no edge", () => {
  const s = open(0.0000005);
  closed({ ...s, items: { ...s.items, l5: { line: ["p5", "p1"] } } }, 4, 8);
});

test("E39: a real gap of 0.01 in, or of a hair and a bit, is refused by the names of its two ends", () => {
  refused(open(0.01), "line l1 ends at p1 and goes nowhere; p5 is 0.01 in away: make them one point.");
  refused(open(0.000002), "line l1 ends at p1 and goes nowhere; p5 is under 0.0001 in away: make them one point.");
  refused(open(0.5), "line l1 ends at p1 and goes nowhere; join it to another line or make it construction.");
});
