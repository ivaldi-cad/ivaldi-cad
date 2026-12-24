// PLAN.md step 2.8a: which modelled solids a design has that its parts, cut list and checks do not cover yet.
import { test } from "node:test";
import assert from "node:assert/strict";
import { activeSolids, buildAround, nothingToMake, rollBack, SCHEMA, sketchTools as T, solidsNotCheckedText, solidsNotInText, type Design } from "../src/index.ts";

const box = (name: string, x: number) => T.rectangle(T.newSketch(name, "top", [x, 0, 0]), [0, 0], [2, 3]).sketch;
const push = (name: string, sketch: string, more = {}) => ({ kind: "extrude", name, sketch, distance: 1, ...more });
const design = (drawn: unknown[]) => ({ schema: SCHEMA, customer: "Test", job: "Solids", item: "Foot", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn }) as unknown as Design;
const names = (d: Design) => activeSolids(buildAround(d).design.drawn);
const two = [box("S1", 0), box("S2", 1), push("A", "S1"), push("B", "S2")];

test("every new extrude and revolve is a solid; a join, a plate and a sketch are not", () => {
  const plate = { kind: "plate", name: "Plate", stock: "sheet 11ga", plane: "top", at: [0, 0, 0], w: 4, h: 4 };
  const ring = { kind: "revolve", name: "Ring", sketch: "S1", axis: "y" };
  assert.deepEqual(names(design([plate, ...two, push("More", "S2", { op: "join", into: "A" }), ring])), ["A", "B", "Ring"]);
  assert.deepEqual(names(design([plate])), []);
  assert.deepEqual(activeSolids(undefined), []);
});

test("a solid that is turned off or rolled back is not counted; one a Combine names is, for only the modeller knows if it is used up", () => {
  const combine = { kind: "combine", name: "One", into: "A", tool: "B", op: "join" };
  assert.deepEqual(names(design([...two.slice(0, 3), push("B", "S2", { off: true })])), ["A"]);
  assert.deepEqual(names(rollBack(design(two), 3)), ["A"]);
  assert.deepEqual(names(rollBack(design(two), 2)), []);
  assert.deepEqual(names(design([...two, combine])), ["A", "B"]);
  // B is used up by One, so Two is refused and A stays: the list may name too many, never too few.
  assert.deepEqual(names(design([...two, combine, { ...combine, name: "Two", into: "B", tool: "A" }])), ["A", "B"]);
  assert.deepEqual(names(design([...two, { ...combine, off: true }])), ["A", "B"]);
});

test("the words name the solids, one or many, and an empty design still has nothing drawn yet", () => {
  assert.equal(solidsNotCheckedText(["A"]), "1 solid not checked yet");
  assert.equal(solidsNotCheckedText(["A", "B"]), "2 solids not checked yet");
  assert.equal(solidsNotInText(["A"], "the cut list"), "1 solid is not in the cut list yet: A.");
  assert.equal(solidsNotInText(["A", "B"], "the cut list"), "2 solids are not in the cut list yet: A, B.");
  assert.equal(nothingToMake("Foot", [], "shop files").message, "Foot has nothing drawn yet: draw its parts, then make its shop files.");
  assert.equal(nothingToMake("Foot", ["A"], "shop files").message, "Foot has only solids (A), and its shop files cannot be made from solids yet.");
});
