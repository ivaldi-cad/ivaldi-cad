// Cord holes and cable slots by position (DECISIONS 2026-12-10, "Client A 15: cord holes": "A per-job list of cord holes and
// slots by position"). Client A's tower backer (goldens/laser/client-a-v2/tower, "16ga Backer Tower L 35.875x92.375 (20 screw holes,
// 7 x 2in cord holes, 15x5 cable slot behind the receiver)"): seven 2" holes and one 15 x 5 slot with R0.5 corners, its DXF
// coordinates the world x and z. Each is given in case coordinates (x from the case's left edge, z above the floor) and cut in
// the backer at its own place; one that would leave the backer, cut into the back frame or run into another hole is refused.
// A bay's "cord_hole": true (R62) is unchanged. Shop numbers are literals.
import { test } from "node:test";
import assert from "node:assert/strict";
import { consoleCase, weight, worldBox, type Part, type SheetPart } from "../src/index.ts";
import { Refusal } from "../src/design.ts";

const HOLES = [{ x: 6, z: 7 }, { x: 36, z: 7 }, ...[18.75, 33.25, 45, 71, 83.5].map((z) => ({ x: 21, z }))];
const SLOT = { x: 21, z: 7, w: 15, h: 5, about: "behind the receiver" };
const TOWER = { W: 42, D: 24, H: 96, top_wood: "ebony oak butcher block 1.5", panel_wood: "ebony oak 3/4", side_panels: "wood", back: "closed",
  shelf: "wood", shelves: [17.25], stack: { mid: 30, shelves: [31.75, 43.5, 69.5, 82] },
  bays: [{ w: 32, door: { pair: "flange", boxes: [{ fill: "mesh", h: 24.5 }] } }], cord_holes: HOLES, slots: [SLOT] };
const backerOf = (ps: Part[]) => ps.find((p): p is SheetPart => p.shape === "sheet" && p.role === "back.backer")!;
const build = (over: Record<string, unknown>) => consoleCase.build({ ...structuredClone(TOWER), ...over } as Record<string, unknown>).parts;
const r5 = (x: number) => +x.toFixed(5);

test("Client A's tower backer: his seven 2\" cord holes and his 15 x 5 slot, each where his file has it, named as his", () => {
  const bk = backerOf(build({}));
  assert.equal(bk.name, "16ga Backer 33.5x91 (20 screw holes, 7 x 2in cord holes, 15x5 cable slot behind the receiver)");
  // The backer's lower left corner is world x 4.25, z 3.25: each hole and the slot at its world place less that corner.
  assert.deepEqual(r5Arr(worldBox(bk)), [4.25, 37.75, 22, 22.0598, 3.25, 94.25]);
  const cords = bk.holes.filter((h) => h.d > 1).map((h) => [h.x, h.y, h.d].map(r5)).sort((a, b) => a[1]! - b[1]! || a[0]! - b[0]!);
  assert.deepEqual(cords, [[1.75, 3.75, 2], [31.75, 3.75, 2], [16.75, 15.5, 2], [16.75, 30, 2], [16.75, 41.75, 2], [16.75, 67.75, 2], [16.75, 80.25, 2]]);
  assert.deepEqual(bk.slots, [{ x: 16.75, y: 3.75, w: 15, h: 5, r: 0.5 }]);
  assert.equal(bk.holes.filter((h) => h.d === 0.1875).length, 20);
});

test("the holes and the slot come off the backer's weight: 7 x pi 1^2 and 15 x 5 less (4 - pi) 0.5^2, 16 ga", () => {
  const plain = weight(backerOf(build({ cord_holes: undefined, slots: undefined })));
  const cut = weight(backerOf(build({})));
  const area = 7 * Math.PI + 15 * 5 - (4 - Math.PI) * 0.25;
  assert.ok(Math.abs(plain - cut - area * 0.0598 * 0.2836) < 1e-9, `${plain} - ${cut}`);
});

test("a hole's diameter and a slot's corner radius are the job's to give; the name counts each size", () => {
  const bk = backerOf(build({ cord_holes: [{ x: 21, z: 18.75, d: 2.5 }, { x: 21, z: 45 }], slots: [{ x: 21, z: 7, w: 10, h: 4, r: 0.25 }] }));
  assert.equal(bk.name, "16ga Backer 33.5x91 (20 screw holes, 1 x 2in cord hole, 1 x 2-1/2in cord hole, 10x4 cable slot)");
  assert.deepEqual(bk.slots, [{ x: 16.75, y: 3.75, w: 10, h: 4, r: 0.25 }]);
});

test("a bay's cord_hole (R62) is as it was: on the bay's centre line, 1-1/2 above the floor, and counted with the listed holes", () => {
  const bk = backerOf(build({ bays: [{ w: 32, cord_hole: true, door: { pair: "flange", boxes: [{ fill: "mesh", h: 24.5 }] } }], slots: undefined }));
  assert.equal(bk.name, "16ga Backer 33.5x91 (20 screw holes, 8 x 2in cord holes)");
  assert.ok(bk.holes.some((h) => r5(h.x) === 16.75 && r5(h.y) === 2.25 && h.d === 2));
  assert.equal(bk.slots, undefined);
});

test("a hole or slot touching a back stile is allowed (his at x 6 and 36 touch the stiles); one cutting into it is refused", () => {
  assert.doesNotThrow(() => build({ cord_holes: [{ x: 6, z: 20 }] }));
  assert.throws(() => build({ cord_holes: [{ x: 5.9, z: 20 }] }), (e: unknown) => e instanceof Refusal
    && /^The 2" cord hole at x 5\.9, z 20 cuts into the back frame's 2x1 Back Stile L 26: /.test(e.message), "the stile");
  assert.throws(() => build({ cord_holes: [], slots: [{ ...SLOT, x: 12 }] }), (e: unknown) => e instanceof Refusal
    && /^The 15x5 cable slot at x 12, z 7 cuts into the back frame's 2x1 Back Stile L 26: /.test(e.message), "the slot on the stile");
});

test("a stacked case's mid rail and split stiles are back frame too", () => {
  assert.throws(() => build({ cord_holes: [{ x: 21, z: 31.5 }] }), (e: unknown) => e instanceof Refusal && /cuts into the back frame's 1x1 Back Mid Rail \(top of door bay\) 36/.test(e.message));
  assert.throws(() => build({ cord_holes: [{ x: 36.5, z: 60 }] }), (e: unknown) => e instanceof Refusal && /cuts into the back frame's 2x1 Back Stile R \(open bays\) 62\.5/.test(e.message));
  assert.throws(() => build({ slots: [{ ...SLOT, z: 6.4 }] }), (e: unknown) => e instanceof Refusal && /^The 15x5 cable slot at x 21, z 6\.4 cuts into the back frame's 2x1 Back Bottom Rail 36/.test(e.message));
});

test("a hole or slot not wholly on the backer is refused", () => {
  assert.throws(() => build({ cord_holes: [{ x: 21, z: 94 }] }), (e: unknown) => e instanceof Refusal
    && /^The 2" cord hole at x 21, z 94 is not wholly on the backer, which runs x 4-1\/4 to 37-3\/4 and z 3-1\/4 to 94-1\/4/.test(e.message));
  assert.throws(() => build({ slots: [{ ...SLOT, x: 2 }] }), (e: unknown) => e instanceof Refusal && /cable slot at x 2, z 7 is not wholly on the backer/.test(e.message));
});

test("a hole or slot running into a screw hole, another hole or a slot is refused", () => {
  // The left edge's screw holes run up x 4.5 (1/4 in from the backer's edge); the second is at z 17, between the bottom row and the mid rail's (R57).
  assert.throws(() => build({ cord_holes: [{ x: 5.4, z: 17 }] }), (e: unknown) => e instanceof Refusal && /cord hole at x 5\.4, z 17 runs into a 3\/16 screw hole/.test(e.message));
  assert.throws(() => build({ cord_holes: [{ x: 21, z: 18.75 }, { x: 22.5, z: 19 }] }), (e: unknown) => e instanceof Refusal
    && /^The 2" cord hole at x 22\.5, z 19 runs into the 2" cord hole at x 21, z 18\.75/.test(e.message));
  assert.throws(() => build({ cord_holes: [{ x: 21, z: 9.75 }] }), (e: unknown) => e instanceof Refusal && /^The 15x5 cable slot at x 21, z 7 runs into the 2" cord hole at x 21, z 9\.75/.test(e.message));
  // A bay's own cord hole is on the centre line 1-1/2 above the floor (x 21, z 5.5): under the slot.
  assert.throws(() => build({ cord_holes: [], bays: [{ w: 32, cord_hole: true, door: { pair: "flange", boxes: [{ fill: "mesh", h: 24.5 }] } }] }),
    (e: unknown) => e instanceof Refusal && /runs into bay 1's 2" cord hole/.test(e.message));
});

test("an open back has no backer to cut: holes and slots are refused there", () => {
  assert.throws(() => build({ back: "open", slots: undefined }), (e: unknown) => e instanceof Refusal && /"cord_holes" are cut in the backer, but the back is open/.test(e.message));
  assert.throws(() => build({ back: "open", cord_holes: undefined }), (e: unknown) => e instanceof Refusal && /"slots" are cut in the backer, but the back is open/.test(e.message));
});

test("bad shapes are refused in plain words", () => {
  const no = (over: Record<string, unknown>, re: RegExp) => assert.throws(() => build(over), (e: unknown) => e instanceof Refusal && re.test(e.message), JSON.stringify(over));
  no({ cord_holes: { x: 6, z: 7 } }, /^"cord_holes" is a list of holes, each \{ "x": .*, "z": .* \}/);
  no({ cord_holes: [{ x: 6 }] }, /^Cord hole 1 needs "z"/);
  no({ cord_holes: [{ x: "6", z: 7 }] }, /^Cord hole 1 needs "x"/);
  no({ cord_holes: [{ x: 6, z: 7, y: 2 }] }, /^Cord hole 1 has no setting called "y"/);
  no({ cord_holes: [{ x: 21, z: 20, d: 0.1875 }] }, /^Cord hole 1: "d" is its diameter, bigger than a 3\/16 screw hole/);
  no({ slots: [{ x: 21, z: 7, w: 15 }] }, /^Slot 1 needs "h"/);
  no({ slots: [{ ...SLOT, colour: "red" }] }, /^Slot 1 has no setting called "colour"/);
  no({ slots: [{ ...SLOT, r: 3 }] }, /^Slot 1: its corner radius "r" is at most half its width and height/);
  no({ slots: [{ ...SLOT, about: 7 }] }, /^Slot 1: "about" is a few words for the shop/);
  no({ slots: [{ ...SLOT, about: "behind the a/v receiver" }] }, /^Slot 1: "about" is a few words for the shop/);
  no({ slots: [SLOT, "x"] }, /^"slots" is a list of slots, each/);
});

function r5Arr(b: readonly number[]) { return b.map(r5); }
