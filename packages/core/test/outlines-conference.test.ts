// The conference table's laser outlines against the face areas Fusion reports for the same faces
// (read 2026-12-09: archways v2, Conference Table Base v4). Pinned as literals.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ARCHWAY_10, ARCHWAY_8, BRACKET_ARM, BRACKET_BASE, OUTER_PLATE, PEDESTAL } from "../src/outlines-conference.ts";
import { checkOutline, loopArea } from "../src/outlines.ts";

type Raw = typeof PEDESTAL;
const steel = (o: Raw) => loopArea(o.outer) + o.holes.reduce((n, h) => n + loopArea(h), 0);
const near = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);

const CASES: [string, Raw, number, number, number][] = [
  // name, outline, w, h, Fusion face area (in2)
  ["10/12 ft archway", ARCHWAY_10, 77.32, 18.098, 712.4704],
  ["8 ft archway", ARCHWAY_8, 64.5216, 18.098, 566.1588],
  ["pedestal face", PEDESTAL, 36, 27, 271.661],
  ["bracket arm", BRACKET_ARM, 6, 18.639, 68.7391],
];

for (const [name, o, w, h, area] of CASES) {
  test(`${name}: closes, its loops turn the right way, ${w} x ${h}, and has Fusion's area`, () => {
    checkOutline({ id: name, source: "test", ...o });
    assert.ok(loopArea(o.outer) > 0, "outer counter-clockwise");
    for (const hole of o.holes) assert.ok(loopArea(hole) < 0, "holes clockwise");
    near(o.w, w, 0.001, "w");
    near(o.h, h, 0.001, "h");
    // The model's own faces; the pedestal's window sides are splines read as arcs (within 0.011), so a looser match there.
    near(steel(o), area, name === "pedestal face" ? 0.05 : 0.002, "area");
  });
}

test("the bracket base and outer plates are the window's shape, so each has the bracket's 123.37 in2 face less its holes", () => {
  for (const o of [BRACKET_BASE, OUTER_PLATE]) checkOutline({ id: "plate", source: "test", ...o });
  const win = -loopArea(PEDESTAL.holes[0]!);
  near(loopArea(BRACKET_BASE.outer), win, 1e-5, "base plate is the window");
  near(loopArea(OUTER_PLATE.outer), win, 0.01, "outer plate is the window");
  assert.deepEqual([BRACKET_BASE.w, BRACKET_BASE.h], [OUTER_PLATE.w, OUTER_PLATE.h]);
  for (const s of BRACKET_BASE.outer) for (const p of [s.a, s.b]) assert.ok(p[0] > -1e-6 && p[1] > -1e-6 && p[0] < BRACKET_BASE.w + 1e-6 && p[1] < BRACKET_BASE.h + 1e-6, "in its own box");
  assert.equal(BRACKET_BASE.holes.length, 8);
  near(steel(BRACKET_BASE), 123.3666, 0.05, "base plate steel");
  near(steel(OUTER_PLATE), 123.37, 0.05, "outer plate steel");
});
