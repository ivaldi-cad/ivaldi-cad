// Step 2.18, row E53: a step that used the joined part says it is waiting while the join is turned off.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { SCHEMA, sketchTools as T, walk, type Design } from "@gerarden-cad/core";
import { initKernel, replayDrawn, volumeOf } from "../src/index.ts";

before(() => initKernel());

type P2 = [number, number];
const box = (name: string, x: number) => [T.rectangle(T.newSketch(`${name} sketch`, "top", [0, 0, 0]), [x, 0], [x + 3, 3]).sketch, { kind: "extrude", name, sketch: `${name} sketch`, distance: 1 }];
/** Left is x 0 to 3 and Right 1.5 to 4.5, joined or not; then a 1/2 in hole through Left at `centre`. The last step's result. */
function drilled(centre: P2, off: boolean) {
  const drawn = [...box("Left", 0), ...box("Right", 1.5), { kind: "combine", name: "Join", op: "join", into: "Left", tool: "Right", off },
    T.circle(T.newSketch("Centre", "top", [0, 0, 0]), centre, [centre[0] + 0.25, centre[1]]).sketch, { kind: "hole", name: "Drill", sketch: "Centre", into: "Left", depth: "through" }];
  const { drawn: list } = walk({ schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn } as unknown as Design);
  const left = replayDrawn(list).get("Left")!, { status, message } = left.steps.at(-1)!;
  return { status, message, volume: volumeOf(left.body!) };
}
const near = (got: number, want: number) => assert.ok(Math.abs(got - want) < 1e-6, `${got}, worked by hand ${want}`);
const pin = Math.PI / 16;

// The modeller decides, because only it has the real shape: a skipped step is what the timeline shows as waiting.
test("E53: with the join turned off, a hole drilled in the steel the join brought in says it is waiting on the join", () => {
  const { status, message, volume } = drilled([4, 1.5], true);
  assert.deepEqual([status, message], ["skipped", "waits on Join, which is turned off"]);
  near(volume, 9); // Left as it was
});

test("E53: with the join turned on, the same hole builds", () => {
  const { status, volume } = drilled([4, 1.5], false);
  assert.equal(status, "ok");
  near(volume, 13.5 - pin);
});

test("E53: a hole in the part's own steel builds with the join turned off", () => {
  const { status, volume } = drilled([1, 1.5], true);
  assert.equal(status, "ok");
  near(volume, 9 - pin);
});

test("E53: a hole that misses with the join on and off is broken, not waiting", () => {
  for (const off of [true, false]) {
    const { status, message } = drilled([20, 1.5], off);
    assert.equal(status, "broken");
    assert.match(message!, /circle o1 does not cut the target part/);
  }
});
