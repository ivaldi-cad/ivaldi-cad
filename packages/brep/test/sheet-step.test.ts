// D9: the folded and flat solids a forming shop gets as STEP, against the hand-worked 16 ga part (Fusion stand-in, K 0.44).
import { test, before } from "node:test";
import assert from "node:assert/strict";
import fusion from "../../core/src/bends-fusion.json" with { type: "json" };
import { bendRow, checkDrawn, drawnParts, holeRow, flatPattern, foldedBox, loadBendTable, sheetGeom, type Flange } from "@gerarden-cad/core";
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

test("the STEP holds the folded part and the flat pattern, and a lip stopped 1 in short at both ends is in it too", () => {
  const g = geom([F("bottom")]);
  assert.ok(sheetStep(g, flatPattern(g), "Test tray").size > 1000);
  const short = geom([{ ...F("bottom"), from: 1, to: 1 }]);
  assert.ok(sheetStep(short, flatPattern(short), "Test tray").size > 1000);
  boxOf(foldedSolid(short)).forEach((v, i) => near(v, foldedBox(short)[i]!));
});

test("E25 E52: five plate holes, notch and slots through the plate and across a lip remove their exact steel", () => {
  for (const [stock, t, angle, way] of [["sheet 11ga", 0.1196, 90, "up"], ["sheet 7ga", 0.1793, 60, "down"]] as const) {
    const base = { kind: "plate", name: "Base", plane: "top", at: [0, 0, t], stock, w: 12, h: 6,
      holes: holeRow({ x: 2, y: 2, d: 0.5 }, 5, 2), slots: [{ x: 4, y: 4, w: 1, h: 0.5, r: 0 }],
      notches: [{ edge: "top", at: 7, w: 1, depth: 0.5 }] };
    const lip = { kind: "flange", name: "Lip", plate: "Base", edge: "bottom", height: 2, angle, way,
      holes: [{ x: 6, y: 1, d: 0.5 }], slots: [{ x: 3, y: 1, w: 0.5, h: 1, r: 0.25 }] };
    const [part] = drawnParts(checkDrawn([base, lip]), 1);
    assert.ok(part?.shape === "sheet" && part.sheetMetal);
    const { geom, flat } = part.sheetMetal;
    const a = angle * Math.PI / 180, lost = 4 * t * Math.tan(a / 2) - a * 1.4 * t;
    const area = 12 * (8 - lost) - 7 * Math.PI / 16 - 0.25 - 0.5 - 0.5;
    near(flat.area, area, 1e-8);
    near(volumeOf(flatSolid(flat, t)), area * t);
    const solid = foldedSolid(geom);
    // The solid's arc uses mid-thickness (K 0.5), the blank K 0.4.
    near(volumeOf(solid), (area + 12 * a * 0.1 * t) * t);
    // Outer rim on the rising square face, then on the falling 60 degree face.
    const setback = 2 * t * Math.tan(a / 2);
    const y = setback - 2 * t * Math.sin(a) - (1 - setback) * Math.cos(a);
    const z = 2 * t * (1 - Math.cos(a)) + (1 - setback) * Math.sin(a);
    const rim = solid.edges.filter(e => e.geomType === "CIRCLE" && Math.abs(e.length - Math.PI / 2) < 1e-5);
    assert.ok(rim.some(e => {
      const [cx, cy, cz] = e.boundingBox.center;
      return Math.hypot(cx - 6, cy - y, cz - (way === "up" ? z : t - z)) < 1e-6;
    }));
  }
});

test("E52: four lips, cuts on all four sides and mixed directions, relative to the same relieved tray", () => {
  const base = { kind: "plate", name: "Base", plane: "top", at: [0, 0, 1], stock: "sheet 7ga", w: 12, h: 6 };
  const lips = ["bottom", "right", "top", "left"].map((edge, i) => ({ kind: "flange", edge, name: edge, plate: "Base", height: 2, angle: 90, way: i % 2 ? "down" : "up" }));
  const tray = (cut: boolean) => {
    const [part] = drawnParts(checkDrawn([base, ...lips.map(l => cut ? { ...l, holes: [{ x: 2, y: 1, d: 0.5 }] } : l)]), 1);
    assert.ok(part?.shape === "sheet" && part.sheetMetal);
    return part.sheetMetal;
  };
  const plain = tray(false), pierced = tray(true);
  const growth = 2 - (4 - 0.7 * Math.PI) * 0.1793;
  const centres = [[2 + growth, 1], [11 + 2 * growth, 2 + growth], [10 + growth, 5 + 2 * growth], [1, 4 + growth]];
  assert.equal(pierced.flat.outline.holes.length, 4);
  pierced.flat.outline.holes.forEach((loop, i) => {
    const a = loop[0]!;
    assert.ok(a.kind === "arc");
    near(a.c[0], centres[i]![0]!); near(a.c[1], centres[i]![1]!);
  });
  near(plain.flat.area - pierced.flat.area, Math.PI / 4);
  const volume = volumeOf(foldedSolid(pierced.geom));
  near(volumeOf(foldedSolid(plain.geom, true)) - volume, Math.PI / 4 * 0.1793);
  // Each corner circle has radius 2t and centre d in from both edges. Integrate the
  // quarter circle beyond both setback lines. The existing folded check carries
  // the wider arc run from the tangent until it meets the leg run (two ends per lip).
  const t = 0.1793, R = 2 * t, allowance = Math.PI / 2 * 1.4 * t, p = allowance / 2, d = R - p;
  const chord = Math.sqrt(R ** 2 - p ** 2), c = d + Math.sqrt(R ** 2 - d ** 2);
  const corner = R ** 2 * (Math.PI / 4 - Math.asin(p / R)) - p * chord + p ** 2;
  const run = 2 * (12 + 6) - 8 * c, extra = 8 * (c - d - chord) * (allowance - R) / allowance;
  const body = (12 - 2 * R) * (6 - 2 * R) - 4 * corner;
  const legs = run * (2 - R), arcs = (run + extra) * Math.PI / 2 * 1.5 * t;
  near(volume, (body + legs + arcs - Math.PI / 4) * t, 2e-2);
});

test("a stopped lip keeps both side tabs and loses both relief slots in the folded plate", () => {
  const t = 0.1196, [part] = drawnParts(checkDrawn([
    { kind: "plate", name: "Base", stock: "sheet 11ga", plane: "top", at: [0, 0, t], w: 12, h: 6, holes: [{ x: 1, y: 1, d: 0.5 }] },
    { kind: "flange", name: "Lip", plate: "Base", edge: "bottom", height: 2, angle: 90, way: "up", from: 3, to: 1 },
  ]), 1);
  assert.ok(part?.shape === "sheet" && part.sheetMetal);
  const plate = 72 - 8 * 2 * t - 2 * t * (3 * t) - Math.PI / 16;
  const lip = 8 * (2 - 2 * t + Math.PI / 2 * 1.5 * t);
  near(volumeOf(foldedSolid(part.sheetMetal.geom)), (plate + lip) * t, 1e-5);
});

test("200 holes in a four-lip tray cost less than ten plain folds", t => {
  const base = { kind: "plate", name: "Base", plane: "top", at: [0, 0, 1], stock: "sheet 11ga", w: 24, h: 12 };
  const lips = ["bottom", "right", "top", "left"].map(edge => ({ kind: "flange", edge, name: edge, plate: "Base", height: 2, angle: 90, way: "up" }));
  const make = (holes: { x: number; y: number; d: number }[]) => {
    const [part] = drawnParts(checkDrawn([{ ...base, holes }, ...lips]), 1);
    assert.ok(part?.shape === "sheet" && part.sheetMetal);
    const start = performance.now(), shape = foldedSolid(part.sheetMetal.geom, true);
    return { ms: performance.now() - start, volume: volumeOf(shape) };
  };
  const plain = make([]), drilled = make(Array.from({ length: 200 }, (_, i) => ({ x: 2 + i % 20, y: 1 + Math.floor(i / 20), d: 0.25 })));
  t.diagnostic(`plain ${plain.ms.toFixed()} ms, drilled ${drilled.ms.toFixed()} ms`);
  near(plain.volume - drilled.volume, 200 * Math.PI / 64 * 0.1196, 1e-5);
  assert.ok(drilled.ms < 10 * plain.ms);
});
