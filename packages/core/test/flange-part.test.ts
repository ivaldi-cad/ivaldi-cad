import { test } from "node:test";
import assert from "node:assert/strict";
import fusion from "../src/bends-fusion.json" with { type: "json" };
import gerarden from "../src/rules/gerarden.json" with { type: "json" };
import { checkDrawn, checkOutline, drawnParts, flangePart, loadBendTable, loadRuleSet, Refusal, sketchTools, type DrawnPlate, type Flange, type Part } from "../src/index.ts";

const table = loadBendTable(fusion);
const rectangle: DrawnPlate = { kind: "plate", name: "Control", stock: "sheet 16ga", plane: "front", at: [2, 3, 4], w: 12, h: 6 };
const up: Flange = { edge: "bottom", way: "up", angle: 90, height: 1.5 };
const down: Flange = { ...up, edge: "top", way: "down" };
const built = (...steps: unknown[]) => drawnParts(checkDrawn(steps), 1)[0]!;
const refuses = (f: () => unknown, reason: RegExp) => assert.throws(f, (e: unknown) => e instanceof Refusal && reason.test(e.message));

test("Part of E50: a new bent part shows which bend rule it uses: a 12 x 6 16ga plate develops opposite up and down bends with uncalibrated provenance (not tried: the screen showing it, the table missing, empty or late)", () => {
  const base = Object.freeze(built(rectangle));
  const part = flangePart(base, [up, down], table);
  const { sheetMetal: { flat, geom, bendNote }, ...original } = part;
  assert.deepEqual(original, base);
  assert.equal(Object.hasOwn(base, "sheetMetal"), false);
  assert.deepEqual(geom.plate, { w: 12, h: 6 });
  assert.equal(geom.row, table.rows[0]);
  assert.deepEqual(flat.bends.map(({ edge, angle, way }) => [edge, angle, way]), [["bottom", 90, "up"], ["top", 90, "down"]]);
  assert.equal(flat.outline.id, base.id);
  checkOutline(flat.outline);
  // Two 1.5 in legs less two 0.103932 in bend deductions for this stand-in.
  assert.equal(flat.w, 12);
  assert.ok(Math.abs(flat.h - 8.792136) < 0.0001);
  assert.ok(Math.abs(flat.area - 12 * 8.792136) < 0.001);
  assert.match(bendNote, /Fusion default stand-in.*published numbers, not calibrated/);
});

test("laser fit uses the developed blank and accepts either orientation", () => {
  const limits = (width: number) => {
    const data = structuredClone(gerarden);
    data.machines.laser.LASER_SHEET_W.value = width;
    data.machines.laser.LASER_SHEET_L.value = 12;
    return loadRuleSet(data);
  };
  const base = built(rectangle);
  assert.doesNotThrow(() => flangePart(base, [up, down], table, limits(9)));
  assert.doesNotThrow(() => flangePart(built({ ...rectangle, w: 6, h: 12 }), [
    { ...up, edge: "left" }, { ...down, edge: "right" },
  ], table, limits(9)));
  refuses(() => flangePart(base, [up, down], table, limits(8)), /developed flat.*will not fit.*8 x 12/);
});

test("flanges refuse a plate with cutouts, a shaped or sketch outline, and unsuitable stock", () => {
  const sketch = sketchTools.rectangle(sketchTools.newSketch("Profile", "front", [0, 0, 0]), [0, 0], [12, 6]).sketch;
  const targets: [Part, RegExp][] = [
    [built({ ...rectangle, holes: [{ x: 2, y: 2, d: 1 }] }), /holes, slots or notches/],
    [built({ ...rectangle, slots: [{ x: 2, y: 2, w: 2, h: 1, r: 0.5 }] }), /holes, slots or notches/],
    [built({ ...rectangle, r: 0.5 }), /plain rectangular/],
    [built({ ...rectangle, chamfer: 0.5 }), /plain rectangular/],
    [built({ ...rectangle, notches: [{ edge: "top", at: 3, w: 1, depth: 1 }] }), /plain rectangular/],
    [built(sketch, { kind: "plate", name: "Profile plate", stock: rectangle.stock, sketch: sketch.name }), /plain rectangular/],
    [built({ ...rectangle, stock: "mesh #9 1/8" }), /solid laser-cut steel/],
    [built({ ...rectangle, stock: "walnut 3/4", grain: "lengthwise" }), /solid laser-cut steel/],
  ];
  for (const [target, reason] of targets) refuses(() => flangePart(target, [up], table), reason);
});

test("Part of E50: a part needing a row the table lacks is refused and no flat is made: flanges refuse missing bend rows and invalid flange geometry (not tried: the refusal naming the part and the file, which today names only the material and thickness; the table missing, empty or late)", () => {
  const base = built(rectangle);
  refuses(() => flangePart(built({ ...rectangle, stock: "plate 1/4" }), [up], table), /no row for steel 0\.25/);
  refuses(() => flangePart(base, [], table), /at least one flange/);
  refuses(() => flangePart(base, [up, up], table), /already has a flange/);
  refuses(() => flangePart(base, [{ ...up, height: 0.1 }], table), /does not clear its own bend/);
  refuses(() => flangePart(base, [{ ...up, from: 0.02 }], table), /bend relief/);
  refuses(() => flangePart(flangePart(base, [up], table), [down], table), /unflanged base/);
});
