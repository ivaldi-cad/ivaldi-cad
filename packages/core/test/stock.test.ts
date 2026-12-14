// Shop numbers pinned as literals here, never read from constants.ts (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { C } from "../src/constants.ts";
import { PROVENANCE } from "../src/rules/provenance.ts";
import { stock, lbPerFt, sectionArea, sectionCentroid, stickLength, GAUGE_T } from "../src/stock.ts";

const near = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);

test("the shop's constants hold their pinned values", () => {
  assert.equal(C.STEEL_DENSITY.value, 0.2836);
  assert.equal(C.WALL_16GA.value, 0.0598);
  assert.equal(C.WALL_7GA.value, 0.1793);
  assert.equal(C.WALL_11GA.value, 0.1196);
  assert.equal(C.WALL_14GA.value, 0.0747);
  assert.equal(C.ANGLE_T.value, 0.125);
  assert.equal(C.SAW_KERF.value, 0.125);
  assert.equal(C.STICK_LENGTH.value, 288);
  assert.equal(C.STRAP_BLANK.value, 58);
  assert.equal(C.BED_PLATE_SIDE_W.value, 2);
  assert.equal(C.BED_PLATE_SIDE_H.value, 4.5);
  assert.equal(C.BED_PLATE_SPINE_W.value, 4.5);
  assert.equal(C.BED_PLATE_SPINE_H.value, 1);
  assert.equal(C.BED_PLATE_HOLE_D.value, 0.3125);
});

test("every constant says where it came from and when", () => {
  for (const [k, c] of Object.entries(PROVENANCE)) {
    assert.ok(c.source.length > 5, `${k} has no source`);
    assert.match(c.date, /^\d{4}-\d{2}-\d{2}$/, `${k} has no date`);
  }
});

test("weights per foot match the shop's stock table (design-standards section 13)", () => {
  near(lbPerFt(stock("tube 2x2 16ga")), 1.58, 0.005, "2x2");
  near(lbPerFt(stock("tube 2x1 16ga")), 1.17, 0.005, "2x1");
  near(lbPerFt(stock("tube 1x1 16ga")), 0.77, 0.005, "1x1");
  near(lbPerFt(stock("angle 1x1x1/8")), 0.80, 0.005, "angle");
  // The design-check reference gives 2x2 the 2x1 area (0.3445); the true area is 0.4641 (PLAN, for Dave to fix).
  near(sectionArea(stock("tube 2x2 16ga")), 0.4641, 0.0001, "2x2 area");
  near(sectionArea(stock("tube 2x1 16ga")), 0.3445, 0.0001, "2x1 area");
});

test("16 ga sheet weighs 2.44 lb per square foot from true geometry (DECISIONS Q9)", () => {
  near(GAUGE_T["16ga"] * 144 * 0.2836, 2.44, 0.005, "16 ga sheet");
});

test("an unknown stock is refused, not guessed", () => {
  assert.throws(() => stock("tube 2x2 18ga"), /no such stock/);
});

// The conference table's subframe (Codey's standard print; DECISIONS 2026-12-09): 2x1x1/8 channel, A36,
// bought on 20 ft sticks at 1.590 lb/ft (pricing-model-notes.md, Supplier A invoice 7086478).
test("2x1x1/8 channel: section, weight per foot and 20 ft stick", () => {
  const c = stock("channel 2x1x1/8");
  // Web 2 x 1/8 plus two flanges 7/8 x 1/8: 0.25 + 0.21875.
  near(sectionArea(c), 0.46875, 1e-9, "area");
  near(lbPerFt(c), 1.59, 0.01, "lb/ft");
  // Centroid: halfway across; up from the web's back by (0.25 x 1/16 + 0.21875 x 9/16) / 0.46875.
  const [y, z] = sectionCentroid(c);
  near(y, 1, 1e-9, "centroid y");
  near(z, (0.25 * 0.0625 + 0.21875 * 0.5625) / 0.46875, 1e-9, "centroid z");
  assert.equal(stickLength(c), 240);
  assert.equal(stickLength(stock("tube 2x1 16ga")), 288);
  assert.equal(stickLength(stock("strap 1/8x1.5")), 58);
});

test("3/16 plate for the conference table's archway support bracket (the NMFR model's 0.1875 plates)", () => {
  const p = stock("plate 3/16");
  assert.equal(p.kind === "sheet" ? p.t : 0, 0.1875);
});

test("1/4 plate for the conference table's archways, pedestals and feet", () => {
  const p = stock("plate 1/4");
  assert.equal(p.kind, "sheet");
  assert.equal(p.kind === "sheet" ? p.t : 0, 0.25);
});
