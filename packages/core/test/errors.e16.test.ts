// Step 2.18, found beside row E16: renaming a named size must reach every formula that uses it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SCHEMA, type Design } from "../src/design.ts";
import { deleteSize, renameSize, resolveSizes, sizeRows } from "../src/sizes.ts";

const design = (o: object) => ({ schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, overrides: [], sizes: [{ name: "span", value: 60 }], ...o }) as unknown as Design;

test("E16: a renamed size still reaches a template setting that uses it", () => {
  const before = design({ template: "table-conference@1", params: { L: "span + 12", kind: "queen" } });
  assert.equal(resolveSizes(before).design.params.L, 72);
  assert.equal(resolveSizes(renameSize(before, "span", "reach")).design.params.L, 72);
});

test("E16: a renamed size still reaches a flange that is switched off, for when it is switched on again", () => {
  const drawn = (off: boolean) => [{ kind: "plate", name: "Tray", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: 10, h: 6 },
    { kind: "flange", name: "Lip", plate: "Tray", edge: "bottom", height: "span / 30", angle: 90, way: "up", ...(off ? { off } : {}) }];
  const after = renameSize(design({ template: "blank@1", params: {}, drawn: drawn(true) }), "span", "reach");
  const lip = after.drawn![1] as unknown as { height: string };
  assert.equal(lip.height, "reach / 30");
});

test("a size a switched off step holds is in use and is never taken out, and the step is named (step 2.34a)", () => {
  const off = (o: object) => ({ into: "Block", ...o, off: true });
  const steps: [string, object][] = [
    ["Lip height", { kind: "flange", name: "Lip", plate: "Tray", edge: "bottom", height: "lip", angle: 90, way: "up", off: true }],
    ["Lip angle", { kind: "flange", name: "Lip", plate: "Tray", edge: "bottom", height: 1, angle: "lip * 90", way: "up", off: true }],
    ["Lip hole 1 d", { kind: "flange", name: "Lip", plate: "Tray", edge: "bottom", height: 2, angle: 90, way: "up", holes: [{ x: 1, y: 1, d: "LIP / 2" }], off: true }],
    ["Shelf w", { kind: "plate", name: "Shelf", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: "lip", h: 6, off: true }],
    ["Rail to", { kind: "member", name: "Rail", stock: "tube 2x2 11ga", from: [0, 0, 0], to: ["lip", 0, 0], off: true }],
    ["Block distance", { kind: "extrude", name: "Block", sketch: "S", distance: "lip", off: true }],
    ["Turn angle", { kind: "revolve", name: "Turn", sketch: "S", axis: "x", angle: "lip", off: true }],
    ["Drill depth", off({ kind: "hole", name: "Drill", sketch: "S", depth: "lip" })],
    ["Drill counterbore d", off({ kind: "hole", name: "Drill", sketch: "S", depth: "through", counterbore: { d: "lip", depth: 0.25 } })],
    ["Round r", off({ kind: "fillet", name: "Round", edges: { straightAxis: "Z" }, r: "lip" })],
    ["Bevel d", off({ kind: "chamfer", name: "Bevel", edges: { straightAxis: "Z" }, d: "lip" })],
    ["Hollow thickness", off({ kind: "shell", name: "Hollow", open: { axis: "Z", side: "max" }, thickness: "lip" })],
  ];
  for (const [where, step] of steps) {
    const d = design({ template: "blank@1", params: {}, sizes: [{ name: "span", value: 60 }, { name: "lip", value: 1 }], drawn: [step] });
    assert.throws(() => deleteSize(d, "lip"), { message: `lip is used by ${where}; change those first.` });
    assert.deepEqual(sizeRows(d).rows.map((r) => r.usedBy), [[], [where]], "the table counts it as well");
    assert.deepEqual(deleteSize(d, "span").sizes, [{ name: "lip", value: 1 }]);
  }
});

test("a switched off flange that cannot be worked out stops no other size, and still holds the ones it names (step 2.34a)", () => {
  const lip = { kind: "flange", name: "Lip", plate: "Tray", edge: "bottom", height: "gone + lip", angle: 90, way: "up", off: true };
  const d = design({ template: "blank@1", params: {}, sizes: [{ name: "span", value: 60 }, { name: "lip", value: 1 }], drawn: [lip] });
  assert.deepEqual(resolveSizes(d).design.drawn, [lip], "kept as typed");
  assert.deepEqual(resolveSizes(d).off, ['Lip height: "gone" is not a named size or a setting. The named sizes are span, lip.']);
  assert.throws(() => deleteSize(d, "lip"), { message: "lip is used by Lip height; change those first." });
  assert.equal(deleteSize(d, "span").sizes!.length, 1);
});
