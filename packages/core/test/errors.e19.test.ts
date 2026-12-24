// Step 2.18, row E19: alike parts are one line of the cut list with their count.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDesign, cutList, SCHEMA, sketchTools, type Design } from "@gerarden-cad/core";

test("E19: two alike brackets are listed as 2, and the one 1/8 in longer as 1", () => {
  const bracket = (name: string, x: number, w: number) => ({ kind: "plate", name, stock: "sheet 11ga", plane: "front", at: [x, 0, 0], w, h: 3, holes: [{ x: 1, y: 1.5, d: 0.5 }] });
  const drawn = [bracket("Bracket A", 0, 7.5), bracket("Bracket B", 10, 7.5), bracket("Bracket C", 20, 7.625)];
  const { parts } = buildDesign({ schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn } as unknown as Design);
  assert.deepEqual(cutList(parts).laser.map((l) => [l.qty, l.sizeText]), [[2, "7-1/2 x 3"], [1, "7-5/8 x 3"]]);
});

test("E19: alike tubes are one line with both names; a different mitre, plate corner or colour is its own line", () => {
  const tube = (name: string, y: number, ends: [string, string]) => ({ kind: "member", name, stock: "tube 1x1 16ga", from: [0, y, 0], to: [10, y, 0], ends });
  const plate = (name: string, x: number, more = {}) => ({ kind: "plate", name, stock: "sheet 11ga", plane: "front", at: [x, 0, 5], w: 6, h: 3, ...more });
  const drawn = [
    tube("Rail A", 0, ["45 long bottom", "45 long bottom"]), tube("Rail B", 5, ["45 long top", "45 long top"]),
    tube("Brace", 10, ["45 long bottom", "45 long top"]),
    plate("Square", 0), plate("Round", 10, { r: 0.5 }), plate("Red", 20, { finish: "powder-coat", color: "red" }),
  ];
  const cl = cutList(buildDesign({ schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn } as unknown as Design).parts);
  assert.deepEqual(cl.steel.map((l) => [l.qty, l.where]), [[2, "Rail A, Rail B"], [1, "Brace"]]);
  assert.deepEqual(cl.laser.map((l) => [l.qty, l.where]), [[1, "Square"], [1, "Round"], [1, "Red"]]);
});

test("E19: two alike bent plates are one line of 2 with both names", () => {
  const tray = (name: string, x: number) => [{ kind: "plate", name, stock: "sheet 11ga", plane: "top", at: [x, 0, 0], w: 10, h: 6 },
    { kind: "flange", name: `${name} lip`, plate: name, edge: "bottom", height: 2, angle: 90, way: "up" }];
  const drawn = [...tray("Tray A", 0), ...tray("Tray B", 20)];
  const cl = cutList(buildDesign({ schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn } as unknown as Design).parts);
  assert.deepEqual(cl.laser.map((l) => [l.qty, l.where]), [[2, "Tray A, Tray B (bent)"]]);
});

test("E19: mesh plates with a hole or a slot, or with it in another place, are not the plain plate's line", () => {
  const mesh = (name: string, x: number, more = {}) => ({ kind: "plate", name, stock: "mesh #9 1/8", plane: "front", at: [x, 0, 0], w: 8, h: 4, ...more });
  const hole = (x: number) => ({ holes: [{ x, y: 2, d: 0.5 }] }), slot = (x: number) => ({ slots: [{ x, y: 2, w: 2, h: 0.5, r: 0.25 }] });
  const drawn = [
    mesh("Plain", 0), mesh("Holed", 10, hole(2)), mesh("Holed over", 20, hole(6)), mesh("Slotted", 30, slot(2)), mesh("Slotted over", 40, slot(6)), mesh("Holed again", 50, hole(2)),
  ];
  const cl = cutList(buildDesign({ schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn } as unknown as Design).parts);
  assert.deepEqual(cl.mesh.map((l) => [l.qty, l.where]), [[1, "Plain"], [2, "Holed, Holed again"], [1, "Holed over"], [1, "Slotted"], [1, "Slotted over"]]);
});

test("E19: drawn parts 9.97 and 10.03 long are two lines; the same to 1/100,000 is one line", () => {
  const sizes = [9.97, 10.03, 9.970000001];
  const rows = (make: (w: number, at: number) => object) => sizes.map((w, i) => make(w, i * 20));
  const drawn = [
    ...rows((w, y) => ({ kind: "member", name: `Tube ${y}`, stock: "tube 1x1 16ga", from: [0, y, 0], to: [w, y, 0] })),
    ...rows((w, x) => ({ kind: "plate", name: `Plate ${x}`, stock: "sheet 11ga", plane: "front", at: [x, 0, 5], w, h: 3 })),
    ...rows((w, x) => ({ kind: "plate", name: `Mesh ${x}`, stock: "mesh #9 1/8", plane: "front", at: [x, 0, 15], w, h: 3 })),
    ...rows((w, x) => ({ kind: "plate", name: `Panel ${x}`, stock: "walnut 3/4", grain: "lengthwise", plane: "front", at: [x, 0, 25], w, h: 3 })),
  ];
  const cl = cutList(buildDesign({ schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn } as unknown as Design).parts);
  for (const lines of [cl.steel, cl.laser, cl.mesh, cl.wood]) assert.deepEqual(lines.map((l) => l.qty).sort(), [1, 2], lines.map((l) => l.where).join(" / "));
});

test("E19: a plate drawn as a form and the same plate from a sketched rectangle are one line of 2", () => {
  const sketch = sketchTools.rectangle(sketchTools.newSketch("S", "front", [20, 0, 0]), [0, 0], [6, 3]).sketch;
  const drawn = [{ kind: "plate", name: "Form", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: 6, h: 3 }, sketch, { kind: "plate", name: "Sketched", stock: "sheet 11ga", sketch: "S" }];
  const cl = cutList(buildDesign({ schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn } as unknown as Design).parts);
  assert.deepEqual(cl.laser.map((l) => [l.qty, l.where]), [[2, "Form, Sketched"]]);
});
