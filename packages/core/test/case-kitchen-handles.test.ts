// Kitchen handles (R38; Dave, 2026-12-10, Client B kitchen question 5, "His way for kitchens"): on a kitchen base a door's
// handle sits near the door's top, on an upper near its bottom, the bar's end 1-3/4 from the door's end, as Client B
// Client B's base (bar 26 to 32 on a door 3-3/4 to 33-3/4) and upper (bar 57-1/2 to 63-1/2 on a door 55-3/4 to 89-1/4).
// Still vertical on the latch tube. Shop numbers are literals here (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { consoleCase, type Part } from "../src/index.ts";
import { Refusal } from "../src/design.ts";

const CASE = { W: 34, D: 24, H: 36, side_panels: "hrpo", back: "closed", dividers: false, bays: [{ w: 24, door: { hinge: "L", boxes: [{ fill: "hrpo", h: 28 }] } }] };
const bar = (ps: Part[]) => {
  const h = ps.find((p) => p.role === "door.1.handle")!;
  const b = (h.shape === "item" ? h.bodies ?? [] : []).find((x) => x.what === "bar")!;
  return [+b.box[4].toFixed(4), +b.box[5].toFixed(4)];
};

test("a console's door handle stays at mid-height; a kitchen base's sits 1-3/4 below the door's top; an upper's 1-3/4 above its bottom", () => {
  // The door runs 3-3/4 to 33-3/4 (the opening 4 to 33-1/2, 1/4 over).
  assert.deepEqual(bar(consoleCase.build(CASE).parts), [15.75, 21.75]);
  const base = consoleCase.build({ ...CASE, kitchen: "base" });
  assert.deepEqual(bar(base.parts), [26, 32]);
  assert.match(base.notes.join("\n"), /stainless handle, vertical on the latch tube near the door's top \(a kitchen base, R38\)/);
  // An upper has no toe (Dave 2026-12-10), so its door runs 1-3/4 to 33-3/4 and its boxes fill 30.
  assert.deepEqual(bar(consoleCase.build({ ...CASE, kitchen: "upper", bays: [{ w: 24, door: { hinge: "L", boxes: [{ fill: "hrpo", h: 30 }] } }] }).parts), [3.5, 9.5]);
});

test("a kitchen is a base or an upper", () => {
  assert.throws(() => consoleCase.build({ ...CASE, kitchen: "island" }),
    (e: unknown) => e instanceof Refusal && /"kitchen" is "base" \(a door's handle near its top\) or "upper" \(near its bottom\), R38; left out, the case is not a kitchen's/.test((e as Error).message));
});
