import { test } from "node:test";
import assert from "node:assert/strict";
import { placement, worldBox, weight, cutCode, faceToward, type LinearPart, type SheetPart } from "../src/part.ts";

const base = { id: "t", role: "t", assembly: "A", finish: "raw" as const, process: "saw" as const, orderedBy: "Kyle or Tone" as const, where: "" };

test("placement refuses axes that are not square or not unit length", () => {
  assert.throws(() => placement([0, 0, 0], [1, 0, 0], [1, 0, 0]), /square/);
  assert.throws(() => placement([0, 0, 0], [2, 0, 0], [0, 1, 0]), /unit/);
});

test("a post standing up lands on its world box, Z up from the floor", () => {
  const p: LinearPart = {
    ...base, shape: "linear", name: "post", stock: "tube 2x2 16ga", length: 44,
    place: placement([0, 0, 0], [0, 0, 1], [1, 0, 0]), ends: [{ angle: 90 }, { angle: 45, long: "-y" }], features: [],
  };
  assert.deepEqual(worldBox(p), [0, 2, 0, 2, 0, 44]);
  assert.equal(cutCode(p), "45/90");
  assert.equal(faceToward(p.place, [-1, 0, 0]), "-y");
  assert.equal(faceToward(p.place, [0, 1, 0]), "+z");
});

test("a 45 end takes half the section depth off the length in weight", () => {
  const mk = (ends: LinearPart["ends"]): LinearPart => ({
    ...base, shape: "linear", name: "rail", stock: "tube 2x2 16ga", length: 80, place: placement([0, 0, 0], [1, 0, 0], [0, 1, 0]), ends, features: [],
  });
  const area = 4 - (2 - 2 * 0.0598) ** 2;
  assert.ok(Math.abs(weight(mk([{ angle: 90 }, { angle: 90 }])) - area * 80 * 0.2836) < 1e-9);
  assert.ok(Math.abs(weight(mk([{ angle: 45, long: "+z" }, { angle: 45, long: "+z" }])) - area * 78 * 0.2836) < 1e-9);
});

test("a laser plate's weight takes off its corner radii, holes and edge notches", () => {
  const p: SheetPart = {
    ...base, shape: "sheet", name: "plate", laser: "Plate", stock: "sheet 7ga", process: "laser", w: 2, h: 4.5, r: 0.25,
    place: placement([0, 0, 0], [1, 0, 0], [0, 0, 1]),
    holes: [0, 1, 2, 3].map(() => ({ x: 1, y: 1, d: 0.3125 })), notches: [0, 1, 2, 3].map(() => ({ x: 0, y: 1, r: 0.0625 })),
  };
  const area = 9 - (4 - Math.PI) * 0.0625 - 4 * Math.PI * 0.3125 ** 2 / 4 - 4 * Math.PI * 0.0625 ** 2 / 2;
  assert.ok(Math.abs(weight(p) - area * 0.1793 * 0.2836) < 1e-9);
});

test("a cable slot comes off a sheet's weight as its rounded rectangle: w x h less (4 - pi) r^2 (Client A 15)", () => {
  const p: SheetPart = {
    ...base, shape: "sheet", name: "backer", laser: "Backer", stock: "sheet 16ga", process: "laser", w: 33.5, h: 91, r: 0.25,
    place: placement([0, 0, 0], [1, 0, 0], [0, 0, 1]), holes: [], notches: [], slots: [{ x: 16.75, y: 3.75, w: 15, h: 5, r: 0.5 }],
  };
  const area = 33.5 * 91 - (4 - Math.PI) * 0.0625 - (15 * 5 - (4 - Math.PI) * 0.25);
  assert.ok(Math.abs(weight(p) - area * 0.0598 * 0.2836) < 1e-9);
});

test("a 45 end on an angle takes the centroid distance from the long face off the length in weight", () => {
  // L1x1x1/8: area 0.234 in2, centroid 0.296 in from the heel (AISC Manual, Table 1-7).
  const mk = (ends: LinearPart["ends"]): LinearPart => ({
    ...base, shape: "linear", name: "frame", stock: "angle 1x1x1/8", length: 36, place: placement([0, 0, 0], [1, 0, 0], [0, 1, 0]), ends, features: [],
  });
  const sq = weight(mk([{ angle: 90 }, { angle: 90 }]));
  const heel = weight(mk([{ angle: 45, long: "-z" }, { angle: 45, long: "-z" }]));
  const toe = weight(mk([{ angle: 45, long: "+z" }, { angle: 45, long: "+z" }]));
  const perIn = sq / 36;
  assert.ok(Math.abs((sq - heel) / perIn - 2 * 0.296) < 0.002, `heel loss ${(sq - heel) / perIn}`);
  assert.ok(Math.abs((sq - toe) / perIn - 2 * (1 - 0.296)) < 0.002, `toe loss ${(sq - toe) / perIn}`);
});
