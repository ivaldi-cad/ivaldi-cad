// Step 2.8g: a hole with a counterbore or a countersink. Every volume is worked out by hand here, right to 0.000001 cu in, and
// every top that cannot be is refused in words with the part left as it was.
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { checkDrawn, sketchTools as T, type DrawnHoleStep, type SketchPlane } from "@gerarden-cad/core";
import { extrudeFeatures, initKernel, replayDrawn, volumeOf } from "../src/index.ts";

before(() => initKernel());

const rect = (plane: SketchPlane, at: [number, number, number], w: number, h: number) => T.rectangle(T.newSketch("Outline", plane, at), [0, 0], [w, h]).sketch;
const circles = (plane: SketchPlane, at: [number, number, number], ...of: [x: number, y: number, d: number][]) => of.reduce((s, [x, y, d]) => T.circle(s, [x, y], [x + d / 2, y]).sketch, T.newSketch("Bolt", plane, at));
const block = [rect("top", [0, 0, 0], 6, 4), { kind: "extrude", name: "Block", sketch: "Outline", distance: 1, way: "toward" }];
const half: [number, number, number] = [3, 2, 0.5];
type Top = Partial<Omit<DrawnHoleStep, "kind">>;
const hole = (top: Top) => ({ kind: "hole", name: "Bolt hole", sketch: "Bolt", into: "Block", depth: "through", ...top });
const built = (drawn: unknown[]) => replayDrawn(checkDrawn(drawn)).get("Block")!;
const drilled = (top: Top, sketch = circles("top", [0, 0, 1], half)) => built([...block, sketch, hole(top)]);
const near = (got: number, want: number, what = "") => assert.ok(Math.abs(got - want) < 1e-6, `${what}: ${got}, by hand ${want}`);

/** What a counterbore, or a countersink, takes out beside its hole. The cone is cut off where it is as wide as the hole. */
const ring = (D: number, d: number, deep: number) => Math.PI / 4 * (D ** 2 - d ** 2) * deep;
const cone = (D: number, d: number, angle: number) => { const h = (D - d) / 2 / Math.tan(angle * Math.PI / 360); return Math.PI * h / 12 * (D ** 2 + D * d + d ** 2) - Math.PI / 4 * d ** 2 * h; };
const pin = (d: number, long: number) => Math.PI / 4 * d ** 2 * long;

test("a 1/2 in hole through a 6 x 4 x 1 block with a counterbore, a countersink at 82 degrees unless said, and at 90: the volume by hand", () => {
  for (const [what, top, takes] of [
    ["counterbore", { counterbore: { d: 1, depth: 0.25 } }, ring(1, 0.5, 0.25)],
    ["countersink", { countersink: { d: 1 } }, cone(1, 0.5, 82)],
    ["82 as typed", { countersink: { d: 1, angle: 82 } }, cone(1, 0.5, 82)],
    ["90", { countersink: { d: 1, angle: 90 } }, cone(1, 0.5, 90)],
    ["stopped, counterbore", { depth: 0.75, counterbore: { d: 1, depth: 0.25 } }, ring(1, 0.5, 0.25) - pin(0.5, 0.25)],
    ["stopped, countersink", { depth: 0.75, countersink: { d: 1 } }, cone(1, 0.5, 82) - pin(0.5, 0.25)],
  ] as [string, Top, number][]) {
    const part = drilled(top), last = part.steps.at(-1)!;
    assert.equal(last.status, "ok", `${what}: ${last.message}`);
    assert.equal(part.steps.length, 2, "one line on the timeline for the one step");
    near(volumeOf(part.body!), 24 - pin(0.5, 1) - takes, what);
    near(last.volume!, volumeOf(part.body!), "the step's own volume");
    // What a solid is remembered by has its top in it, so another top is never answered with this one.
    assert.deepEqual([last.feature.counterbore, last.feature.countersink], [top.counterbore, top.countersink]);
  }
});

test("on every plane the top is on the side the sketch is seen from, and each circle, copy of a row and mirrored hole has one", () => {
  for (const [plane, at, size] of [["top", [0, 0, 1], [6, 4]], ["front", [0, 0, 0], [6, 4]], ["side", [1, 0, 0], [6, 4]]] as [SketchPlane, [number, number, number], [number, number]][]) {
    const solid = [rect(plane, at, ...size), { kind: "extrude", name: "Block", sketch: "Outline", distance: 1 }];
    const one = built([...solid, circles(plane, at, [1, 1, 0.5]), hole({ countersink: { d: 1 } })]);
    near(volumeOf(one.body!), 24 - pin(0.5, 1) - cone(1, 0.5, 82), plane);
    const face = one.body!.faces.find((f) => f.geomType === "CONE")!, [lo, hi] = face.boundingBox.bounds, k = { top: 2, front: 1, side: 0 }[plane], deep = 0.25 / Math.tan(41 * Math.PI / 180);
    const want = plane === "front" ? [0, deep] : [1 - deep, 1];
    [lo[k]!, hi[k]!].forEach((v, i) => assert.ok(Math.abs(v - want[i]!) < 1e-3, `${plane}: the cone runs ${lo[k]} to ${hi[k]}`));
    const step = plane === "side" ? [0, 2, 0] : [2, 0, 0], sk = circles(plane, at, [1, 1, 0.5]);
    for (const [top, takes] of [[{ counterbore: { d: 1, depth: 0.25 } }, ring(1, 0.5, 0.25)], [{ countersink: { d: 1 } }, cone(1, 0.5, 82)]] as [Top, number][]) {
      const row = built([...solid, sk, hole({ ...top, copies: { row: { n: 3, step: step as [number, number, number] } } })]);
      assert.equal(row.steps.at(-1)!.status, "ok", row.steps.at(-1)!.message);
      near(volumeOf(row.body!), 24 - 3 * (pin(0.5, 1) + takes), `${plane}, a row of three`);
      const pair = built([...solid, sk, hole({ ...top, mirror: { axis: "y", at: 2 } })]);
      near(volumeOf(pair.body!), 24 - 2 * (pin(0.5, 1) + takes), `${plane}, a mirrored pair`);
    }
  }
  const two = drilled({ counterbore: { d: 1, depth: 0.25 } }, circles("top", [0, 0, 1], half, [1, 1, 0.25]));
  near(volumeOf(two.body!), 24 - pin(0.5, 1) - pin(0.25, 1) - ring(1, 0.5, 0.25) - ring(1, 0.25, 0.25), "two sizes of hole, one counterbore");
});

test("a top that cannot be is refused in words, and the part stays as it was", () => {
  const over = circles("top", [0, 0, 0], half), inside = circles("top", [0, 0, 0.5], half), air = circles("top", [0, 0, 1], half, [30, 2, 0.5]);
  for (const [top, words, sketch] of [
    [{ counterbore: { d: 0.375, depth: 0.25 } }, /the counterbore is 0\.375 across and the hole 0\.5\. Make the counterbore wider than the hole/],
    [{ counterbore: { d: 0.5, depth: 0.25 } }, /wider than the hole/],
    [{ countersink: { d: 0.5 } }, /the countersink is 0\.5 across and the hole 0\.5\. Make the countersink wider than the hole/],
    [{ counterbore: { d: 1, depth: 1 } }, /the counterbore goes as deep as the part or deeper, so nothing is left of the hole/],
    [{ counterbore: { d: 1, depth: 1.5 } }, /the counterbore goes as deep as the part or deeper/],
    [{ countersink: { d: 3 } }, /the countersink goes as deep as the part or deeper/],
    [{ depth: 0.25, countersink: { d: 1 } }, /the countersink goes 0\.2876 deep and the hole 0\.25, so nothing is left/],
    [{ counterbore: { d: 1, depth: 0.25 } }, /the counterbore starts at the sketch, which is inside the part/, inside],
    [{ countersink: { d: 1 } }, /the countersink starts at the sketch, which is inside the part/, over],
    [{ counterbore: { d: 1, depth: 0.25 } }, /circle o2 does not cut the target part/, air],
    [{ counterbore: { d: 1, depth: 0.25 } }, /the counterbore takes nothing out: it starts at the sketch/, circles("top", [0, 0, 2], half)],
  ] as [Top, RegExp, ReturnType<typeof circles>?][]) {
    const part = drilled(top, sketch), last = part.steps.at(-1)!;
    assert.equal(last.status, "broken", JSON.stringify(top));
    assert.match(last.message!, words);
    near(volumeOf(part.body!), 24, "untouched");
  }
});

test("what the step alone says is refused before the modeller, by its name", () => {
  for (const [top, words] of [
    [{ counterbore: { d: 1, depth: 0.25 }, countersink: { d: 1 } }, /"Bolt hole": a hole takes a counterbore or a countersink, not both/],
    [{ counterbore: { d: 0, depth: 0.25 } }, /"Bolt hole": the counterbore's size across must be more than 0 and at most 1000 in/],
    [{ counterbore: { d: 1, depth: -1 } }, /"Bolt hole": the counterbore's depth must be more than 0/],
    [{ counterbore: { d: 1 } }, /the counterbore's depth must be/], [{ counterbore: null }, /a counterbore needs "d"/], [{ countersink: 1 }, /a countersink needs "d"/],
    [{ counterbore: { d: NaN, depth: 1 } }, /size across/], [{ countersink: { d: 1001 } }, /the countersink's size across must be more than 0 and at most 1000 in/],
    ...[0, 8.2, 59, 121, 180, 820, NaN, "82"].map((angle) => [{ countersink: { d: 1, angle } }, /"Bolt hole": the countersink's angle must be from 60 to 120 degrees/]),
    [{ countersink: { d: 1, depth: 1 } }, /depth/], [{ depth: 0.25, counterbore: { d: 1, depth: 0.25 } }, /the counterbore is 0\.25 deep and the hole 0\.25, so nothing is left/],
  ] as [Top, RegExp][]) assert.throws(() => checkDrawn([...block, circles("top", [0, 0, 1], half), hole(top)]), words, JSON.stringify(top));
});

test("a hole without a top is the feature it was, to the last key", () => {
  assert.deepEqual(Object.keys(extrudeFeatures(checkDrawn([...block, circles("top", [0, 0, 1], half), hole({})])).Block![1]!), ["sourceName", "op", "plane", "depth", "circles"]);
});
