// A kitchen upper (Dave, 2026-12-10, in popups): no toe (its bottom rails at the foot of the legs, as Client B's upper);
// its top flush at the back, 1 over at the front and ends; a 2x2 back top rail flush with the backs of the back legs, two
// 11 ga keyhole plates on its back 16 apart and centred (an earlier console and the dart panel v2), two 11 ga pads on the back
// legs' feet keeping it plumb; the backer stops under the rail. Its door handles sit near the bottom (R38, kitchens).
// Shop numbers are literals here (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { consoleCase, worldBox, type Part } from "../src/index.ts";

/** Client B's upper in house terms (his is 36 x 23 x 36 on the case datum): one 26 bay, a mesh door, two shelves. */
export const UPPER = { W: 36, D: 23, H: 36, kitchen: "upper", side_panels: "hrpo", back: "closed", dividers: false,
  bays: [{ w: 26, door: { hinge: "L", boxes: [{ fill: "mesh", h: 30 }] }, shelves: [13.0598, 24.0598] }] };
const box = (ps: Part[], role: string) => {
  const p = ps.find((q) => q.role === role);
  assert.ok(p && p.shape !== "item", `no ${role}`);
  return worldBox(p as Exclude<Part, { shape: "item" }>).map((x) => +x.toFixed(4));
};

test("an upper: no toe, its top flush at the back, its back legs flush with the top's back edge, on 1/8 end caps (R32)", () => {
  const b = consoleCase.build(UPPER);
  assert.deepEqual(box(b.parts, "frame.leg.BL"), [1, 3, 21, 23, 0.125, 34.5]);
  assert.deepEqual(box(b.parts, "frame.leg.FL"), [1, 3, 1, 3, 0.125, 34.5]);
  assert.deepEqual(box(b.parts, "face.rail.bottom"), [3, 33, 2, 3, 0, 2]);
  assert.deepEqual(box(b.parts, "side.rail.L.bottom"), [1, 3, 3, 21, 0, 2]);
  assert.deepEqual(box(b.parts, "top.slab"), [0, 36, 0, 23, 34.5, 36]);
});

test("an upper hangs on two keyhole plates on a 2x2 back top rail flush with the legs' backs, pads on the back legs' feet", () => {
  const b = consoleCase.build(UPPER);
  const rail = b.parts.find((p) => p.role === "back.rail.top")!;
  assert.equal(rail.name, "2x2 Back Top Rail (hanging) 30");
  assert.deepEqual(box(b.parts, "back.rail.top"), [3, 33, 21, 23, 32.5, 34.5]);
  // The back frame's stiles stop under it; the backer stops under it.
  assert.deepEqual(box(b.parts, "back.stile.L"), [3, 5, 21, 22, 2, 32.5]);
  assert.equal(box(b.parts, "back.backer")[5], 32.5);
  // Plates on the rail's back, 16 apart and centred: x 10 and 26; pads on the back legs' backs at their feet.
  assert.deepEqual(box(b.parts, "hang.plate.1"), [9, 11, 23, 23.1196, 32.5, 34.5]);
  assert.deepEqual(box(b.parts, "hang.plate.2"), [25, 27, 23, 23.1196, 32.5, 34.5]);
  assert.equal(b.parts.find((p) => p.role === "hang.plate.1")!.name, "11ga Mounting Plate - keyhole 2x2 (x 10)");
  assert.deepEqual(box(b.parts, "hang.pad.L"), [1, 3, 23, 23.1196, 0, 2]);
  assert.deepEqual(box(b.parts, "hang.pad.R"), [33, 35, 23, 23.1196, 0, 2]);
  assert.match(b.notes.join("\n"), /Hangs on 2 keyhole plates 16" apart on its 2x2 back top rail \(at x 10 and 26\), 3\/8 lags in studs by the installer; 2 pads on the back legs' feet; it stands 1\/8 off the wall \(Dave 2026-12-10\)\./);
});

test("a base keeps the house frame: toe, 1 over at the back, 1x1 back top rail, no plates", () => {
  const b = consoleCase.build({ ...UPPER, kitchen: "base", bays: [{ w: 26, door: { hinge: "L", boxes: [{ fill: "mesh", h: 28 }] } }] });
  assert.deepEqual(box(b.parts, "frame.leg.BL"), [1, 3, 20, 22, 0, 34.5]);
  assert.equal(b.parts.find((p) => p.role === "back.rail.top")!.name, "1x1 Back Top Rail 30");
  assert.equal(b.parts.filter((p) => p.role.startsWith("hang.")).length, 0);
});
