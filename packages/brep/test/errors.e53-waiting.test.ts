// Step 2.18, row E53: a step that used the joined part says it is waiting while the join is turned off.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { SCHEMA, sketchTools as T, walk, type Design } from "@gerarden-cad/core";
import { initKernel, replayDrawn } from "../src/index.ts";

before(() => initKernel());

test("E53: with the join turned off, a hole drilled in the steel the join brought in says it is waiting on the join", () => {
  const box = (name: string, x: number) => [T.rectangle(T.newSketch(`${name} sketch`, "top", [0, 0, 0]), [x, 0], [x + 3, 3]).sketch, { kind: "extrude", name, sketch: `${name} sketch`, distance: 1 }];
  const drawn = [...box("Left", 0), ...box("Right", 1.5), { kind: "combine", name: "Join", op: "join", into: "Left", tool: "Right", off: true },
    T.circle(T.newSketch("Centre", "top", [0, 0, 0]), [4, 1.5], [4.25, 1.5]).sketch, { kind: "hole", name: "Drill", sketch: "Centre", into: "Left", depth: "through" }];
  const { infos, drawn: list } = walk({ schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn } as unknown as Design);
  const drill = infos.find((i) => i.name === "Drill")!;
  const built = replayDrawn(list).get("Left")!.steps.at(-1)!;
  assert.deepEqual([drill.state, drill.waitsOn], ["waits", "Join"], `the timeline says "${drill.state}", and the modeller says "${built.status}": ${built.message}`);
});
