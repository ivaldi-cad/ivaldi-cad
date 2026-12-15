// D8: flats against three hand-worked parts on the Fusion default stand-in (K 0.44, radius = thickness, 16 ga steel).
// t 0.0598, R 0.0598: allowance(90) = pi/2 x 0.086112 = 0.135268, setback 0.1196, deduction(90) = 0.2392 - 0.135268 = 0.103932.
// 45 degrees: allowance = pi/4 x 0.086112 = 0.067633, setback = 0.1196 x tan(22.5) = 0.049541, deduction = 0.099082 - 0.067633 = 0.031449.
import { test } from "node:test";
import assert from "node:assert/strict";
import fusion from "../src/bends-fusion.json" with { type: "json" };
import { bendRow, flatPattern, loadBendTable, sheetGeom, type Flange } from "../src/index.ts";

const near = (a: number, b: number, eps = 1e-4) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);
const row = bendRow(loadBendTable(fusion), "steel", 0.0598);
const flat = (w: number, h: number, f: Flange[]) => flatPattern(sheetGeom(row, { w, h }, f));
const F = (edge: Flange["edge"], height: number, angle = 90): Flange => ({ edge, height, angle, way: "up" });

test("part 1: a 12 x 6 plate with one 2 in 90 degree flange is 12 x (6 + 2 - 0.103932) flat", () => {
  const f = flat(12, 6, [F("bottom", 2)]);
  near(f.w, 12); near(f.h, 7.896068); near(f.area, 12 * 7.896068, 1e-3);
});

test("part 2: a channel, 12 x 6 with a 1.5 in flange on each long edge, is 12 x (6 + 2 x 1.5 - 2 x 0.103932) flat", () => {
  const f = flat(12, 6, [F("bottom", 1.5), F("top", 1.5)]);
  near(f.w, 12); near(f.h, 8.792136); assert.equal(f.bends.length, 2);
});

test("part 3: a 45 degree 2 in flange is 2 - 0.031449 longer, not 2 - 0.103932", () => {
  const f = flat(12, 6, [F("bottom", 2, 45)]);
  near(f.h, 6 + 2 - 0.031449);
});
