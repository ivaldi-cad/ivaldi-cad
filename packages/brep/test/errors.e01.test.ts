// Step 2.18, row E01: an extrude that joins or cuts must leave one valid solid, or be refused by name with the part as it was.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { SCHEMA, sketchTools as T, walk, type Design } from "@gerarden-cad/core";
import { initKernel, replayDrawn, volumeOf } from "../src/index.ts";

before(() => initKernel());

/** A 4 x 3 x 2 in block (24 cu in), then a second rectangle joined to it or cut from it, as the drawn list keeps them. */
function second(op: "join" | "cut", a: [number, number], b: [number, number]) {
  const drawn = [T.rectangle(T.newSketch("S1", "top", [0, 0, 0]), [0, 0], [4, 3]).sketch, { kind: "extrude", name: "Block", sketch: "S1", distance: 2 },
    T.rectangle(T.newSketch("S2", "top", [0, 0, 0]), a, b).sketch, { kind: "extrude", name: "Second", sketch: "S2", distance: 2, op, into: "Block" }];
  const design = { schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn } as unknown as Design;
  const { infos, drawn: list } = walk(design);
  const part = replayDrawn(list).get("Block")!;
  return { said: infos[3]!.why ?? part.steps[1]?.message, refused: infos[3]!.state === "broken" || part.steps[1]?.status === "broken", volume: volumeOf(part.body!) };
}
function refused(o: ReturnType<typeof second>) {
  assert.ok(o.refused, `the step says it is done, and the part is now ${o.volume} cu in`);
  assert.ok(o.said, "the refusal is in words");
  assert.ok(Math.abs(o.volume - 24) < 1e-6, "the solid before it stays");
}

test("E01: a cut that removes nothing is refused", () => refused(second("cut", [10, 10], [11, 11])));
test("E01: a cut that removes the whole part is refused", () => refused(second("cut", [-1, -1], [5, 4])));
test("E01: a join that does not touch the part is refused", () => refused(second("join", [10, 10], [11, 11])));
