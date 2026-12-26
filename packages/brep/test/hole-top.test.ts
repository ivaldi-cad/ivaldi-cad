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
  const inside = circles("top", [0, 0, 0.5], half), air = circles("top", [0, 0, 1], half, [30, 2, 0.5]);
  for (const [top, words, sketch] of [
    [{ counterbore: { d: 0.375, depth: 0.25 } }, /the counterbore is 0\.375 across and the hole 0\.5\. Make the counterbore wider than the hole/],
    [{ counterbore: { d: 0.5, depth: 0.25 } }, /wider than the hole/],
    [{ countersink: { d: 0.5 } }, /the countersink is 0\.5 across and the hole 0\.5\. Make the countersink wider than the hole/],
    [{ counterbore: { d: 1, depth: 1 } }, /the counterbore goes as deep as the part or deeper, so nothing is left of the hole/],
    [{ counterbore: { d: 1, depth: 1.5 } }, /the counterbore goes as deep as the part or deeper/],
    [{ countersink: { d: 3 } }, /the countersink goes as deep as the part or deeper/],
    [{ depth: 0.25, countersink: { d: 1 } }, /the countersink goes 0\.2876 deep and the hole 0\.25, so nothing is left/],
    [{ counterbore: { d: 1, depth: 0.25 } }, /starts at the sketch "Bolt", which does not lie on the face the screw goes in at: it is 0\.5 off it\. Put "Bolt" on the (top|bottom) of Block, at Z (1|0)\./, inside],
    [{ counterbore: { d: 1, depth: 0.25 } }, /circle o2 does not cut the target part/, air],
    [{ counterbore: { d: 1, depth: 0.25 } }, /it is 1 off it\. Put "Bolt" on the top of Block, at Z 1\./, circles("top", [0, 0, 2], half)],
    // Over an edge, and into the seat beside it: which centre, and how far.
    ...[{ counterbore: { d: 1, depth: 0.25 } }, { countersink: { d: 1 } }].flatMap((top) => [
      [top, /of circle o1, at 0\.375, 2 in the sketch, does not lie whole on one flat face: it is 1 across, so it needs 0\.5 of flat face .* Move that centre/, circles("top", [0, 0, 1], [0.375, 2, 0.5])],
      [top, /of circle o1, at 0\.499, 2 in the sketch, does not lie whole/, circles("top", [0, 0, 1], [0.499, 2, 0.5])],
      [top, /circles o1 and o2 run into each other: their centres are 0\.75 apart and each counter\w+ is 1 across\. Put the centres more than 1 apart/, circles("top", [0, 0, 1], [2, 2, 0.5], [2.75, 2, 0.5])],
      [{ ...top, copies: { row: { n: 2, step: [0.75, 0, 0] } } }, /circles o1 copy 1 and o1 copy 2 run into each other/],
      [{ ...top, copies: { row: { n: 2, step: [2.625, 0, 0] } } }, /circle o1 copy 2, at 5\.625, 2 .* Change the spacing or the count of the row/],
      [{ ...top, mirror: { axis: "x", at: 3.375 } }, /circles o1 and o1 mirrored run into each other/],
    ]),
  ] as [Top, RegExp, ReturnType<typeof circles>?][]) {
    const part = drilled(top, sketch), last = part.steps.at(-1)!;
    assert.equal(last.status, "broken", JSON.stringify(top));
    assert.match(last.message!, words);
    near(volumeOf(part.body!), 24, "untouched");
  }
});

test("a part that was made thinner or thicker leaves its sketch off the face: the top is refused, and says where the sketch goes", () => {
  for (const top of [{ counterbore: { d: 1, depth: 0.25 } }, { countersink: { d: 1 } }]) {
    for (const [thick, off] of [[0.875, "0.125"], [1.005, "0.005"], [0.9995, "0.0005"], [1.125, "0.125"]] as const) {
      const part = built([block[0], { ...block[1], distance: thick }, circles("top", [0, 0, 1], half), hole(top)]), last = part.steps.at(-1)!;
      assert.equal(last.status, "broken", `${thick}`);
      assert.ok(last.message!.includes(`it is ${off} off it. Put "Bolt" on the top of Block, at Z ${thick}.`), last.message);
      near(volumeOf(part.body!), 24 * thick, "untouched");
    }
    // A sketch is kept to 4 decimals, so on a third it lies a hair off its face: the seat is still measured from the face.
    const third = built([block[0], { ...block[1], distance: 4 / 3 }, circles("top", [0, 0, 1.3333], half), hole(top)]);
    assert.equal(third.steps.at(-1)!.status, "ok", third.steps.at(-1)!.message);
    near(volumeOf(third.body!), 32 - pin(0.5, 4 / 3) - ("counterbore" in top ? ring(1, 0.5, 0.25) : cone(1, 0.5, 82)), "a third");
  }
});

test("a through hole takes its top from the bottom, the back and the left side too, on the face its sketch lies on", () => {
  for (const [plane, at, way, k, flat] of [["top", [0, 0, 0], "toward", 2, 0], ["front", [0, 1, 0], "toward", 1, 1], ["side", [0, 0, 0], "toward", 0, 0]] as [SketchPlane, [number, number, number], string, number, number][]) {
    const solid = [rect(plane, at, 6, 4), { kind: "extrude", name: "Block", sketch: "Outline", distance: 1, way }];
    for (const [top, takes, type] of [[{ counterbore: { d: 1, depth: 0.25 } }, ring(1, 0.5, 0.25), "CYLINDRE"], [{ countersink: { d: 1 } }, cone(1, 0.5, 82), "CONE"]] as [Top, number, string][]) {
      const part = built([...solid, circles(plane, at, [1, 1.5, 0.5], [4, 3, 0.5]), hole(top)]), last = part.steps.at(-1)!;
      assert.equal(last.status, "ok", `${plane}: ${last.message}`);
      near(volumeOf(part.body!), 24 - 2 * (pin(0.5, 1) + takes), plane);
      const mouths = part.body!.faces.filter((f) => f.geomType === type).map((f) => f.boundingBox.bounds).filter(([lo, hi]) => hi[(k + 1) % 3]! - lo[(k + 1) % 3]! > 0.9); // CAD: the wide ones
      assert.equal(mouths.length, 2);
      for (const [lo, hi] of mouths) assert.ok(Math.min(Math.abs(lo[k]! - flat), Math.abs(hi[k]! - flat)) < 1e-3, `${plane}: from ${lo[k]} to ${hi[k]}`);
    }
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
