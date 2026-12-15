// D9: the folded and flat solids a forming shop gets as STEP, against the hand-worked 16 ga part (Fusion stand-in, K 0.44).
import { test, before } from "node:test";
import assert from "node:assert/strict";
import fusion from "../../core/src/bends-fusion.json" with { type: "json" };
import { bendRow, flatPattern, foldedBox, loadBendTable, sheetGeom, type Flange } from "@gerarden-cad/core";
import { boxOf, flatSolid, foldedSolid, initKernel, sheetStep, volumeOf } from "../src/index.ts";

before(() => initKernel());
const near = (a: number, b: number, eps = 1e-3) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);
const row = bendRow(loadBendTable(fusion), "steel", 0.0598);
const F = (edge: Flange["edge"], height = 2, way: Flange["way"] = "up", angle = 90): Flange => ({ edge, height, angle, way });
const geom = (f: Flange[]) => sheetGeom(row, { w: 12, h: 6 }, f);

test("flat solid: 12 x 7.896068 x 0.0598, its volume the flat area times the thickness", () => {
  const g = geom([F("bottom")]);
  const s = flatSolid(flatPattern(g), row.t);
  const b = boxOf(s);
  near(b[1] - b[0], 12); near(b[3] - b[2], 7.896068); near(b[5] - b[4], 0.0598, 1e-6);
  near(volumeOf(s), 12 * 7.896068 * 0.0598, 1e-2);
});

test("folded solid: its box is the folded box, the flange 2 in tall, and the bend arc is in it", () => {
  for (const flanges of [[F("bottom")], [F("bottom"), F("top")], [F("left", 2, "down")], [F("right", 1.5, "up", 45)]]) {
    const g = geom(flanges);
    const b = boxOf(foldedSolid(g)), want = foldedBox(g);
    b.forEach((v, i) => near(v, want[i]!));
  }
  // one bend: plate 12 x (6 - 0.1196) x t, plus the arc (area pi/4 x ((R+t)^2 - R^2)) and a 1.8804 in leg, 12 wide
  const t = 0.0598, R = 0.0598, area = (Math.PI / 4) * ((R + t) ** 2 - R ** 2) + (2 - 0.1196) * t;
  near(volumeOf(foldedSolid(geom([F("bottom")]))), 12 * ((6 - 0.1196) * t + area), 2e-2);
});

test("the STEP holds the folded part and the flat pattern, and a partial flange is refused for now", () => {
  const g = geom([F("bottom")]);
  assert.ok(sheetStep(g, flatPattern(g), "Test tray").size > 1000);
  assert.throws(() => foldedSolid(geom([F("bottom", 2, "up", 90) as Flange & { from: number }].map((f) => ({ ...f, from: 1, to: 1 })))), /whole edge/);
});
