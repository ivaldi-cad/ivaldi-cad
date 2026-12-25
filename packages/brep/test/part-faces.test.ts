// Step 2.9g: the faces, edges and corners of plates and members, from the part itself (no modeller is started here).
import { test } from "node:test";
import assert from "node:assert/strict";
import { drawnParts, placement, type DrawnMember, type DrawnPlate, type DrawnStep, type LinearPart, type PanelPart, type SheetPart } from "@gerarden-cad/core";
import { snapTargets, type Solid } from "@gerarden-cad/geom";
import { partFaces } from "../src/faces.ts";
import { flat, middle, names, near, outline, pick, round } from "./skin.ts";

const made = (d: DrawnStep, list: DrawnStep[] = [d]) => drawnParts(list, 1).at(-1) as Solid;
/** 6 wide, 4 tall, 1/4 thick, on the front: its face at Y 0, its lower-left corner at 0, 0, 0, its back at Y 1/4. */
const plate = (more: Partial<DrawnPlate> = {}): DrawnPlate => ({ kind: "plate", name: "Plate", stock: "plate 1/4", plane: "front", at: [0, 0, 0], w: 6, h: 4, ...more });
const tube = (more: Partial<DrawnMember> = {}): DrawnMember => ({ kind: "member", name: "Rail", stock: "tube 1x1 16ga", from: [0, 0, 0], to: [10, 0, 0], ...more });

test("a plate with a hole: 6 flat faces, the hole's wall and its exact centre on both faces", () => {
  const s = partFaces(made(plate({ holes: [{ x: 2, y: 1, d: 0.5 }] })));
  assert.deepEqual(names(s.faces), ["bottom", "far", "hole 1", "left", "near", "right", "top"]);
  flat(s, "near", [0, -1, 0], 0);
  flat(s, "far", [0, 1, 0], 0.25);
  flat(s, "bottom", [0, 0, -1], 0);
  flat(s, "right", [1, 0, 0], 6);
  flat(s, "top", [0, 0, 1], 4);
  flat(s, "left", [-1, 0, 0], 0);
  const wall = round(s, "hole 1");
  near(wall.centre, [2, 0.125, 1], "the middle of the hole");
  assert.deepEqual([wall.kind, wall.r, wall.hollow], ["cylinder", 0.25, true]);
  assert.deepEqual([s.edges.length, s.corners.length], [14, 8]); // a box's 12 and 8, and two circles
  near(pick(s.edges, "near + hole 1").round!.centre, [2, 0, 1], "its centre on the front");
  near(pick(s.edges, "far + hole 1").round!.centre, [2, 0.25, 1], "its centre on the back");
  near(pick(s.corners, "near + right + top").at, [6, 0, 4], "the corner");
  const on = snapTargets({ plane: "front", at: [0, 0, 0] }, s.edges).corners.map((c) => `${c.kind} ${c.at.join(" ")}`).sort();
  assert.deepEqual(on, ["centre 2 1", "corner 0 0", "corner 0 4", "corner 6 0", "corner 6 4"]);
});

test("a plate with round corners: each is a quarter that bulges out, named by the sides it joins", () => {
  const s = partFaces(made(plate({ r: 0.5 })));
  assert.equal(s.faces.length, 10);
  const e = pick(s.edges, "near + round beside right and top");
  near(e.round!.centre, [5.5, 0, 3.5], "its centre");
  near(middle(e), [5.5 + 0.5 * Math.SQRT1_2, 0, 3.5 + 0.5 * Math.SQRT1_2], "its middle");
  assert.equal(round(s, "round beside right and top").hollow, false);
  // One size changed keeps every name.
  assert.deepEqual(names(partFaces(made(plate({ r: 1, w: 9 }))).faces), names(s.faces));
});

test("a plate with a slot and a half-round notch in its edge: the notch goes in, and the edge it breaks is two", () => {
  const p = made(plate({ slots: [{ x: 3, y: 2, w: 2, h: 0.5, r: 0.25 }] })) as SheetPart;
  const s = partFaces({ ...p, notches: [{ x: 3, y: 0, r: 0.5 }] });
  near(middle(pick(s.edges, "near + notch 1")), [3, 0, 0.5], "the top of the notch");
  assert.equal(round(s, "notch 1").hollow, true);
  assert.deepEqual(names(s.faces).filter((n) => n.startsWith("bottom")), ["bottom beside left", "bottom beside right"]);
  // The slot is 2 long and its ends are half circles of 1/4: two walls and two ends.
  assert.deepEqual(names(s.faces).filter((n) => n.startsWith("slot")), ["slot 1 bottom", "slot 1 left", "slot 1 right", "slot 1 top"]);
  near(middle(pick(s.edges, "near + slot 1 left")), [2, 0, 2], "the slot's left end");
  near(pick(s.edges, "near + slot 1 left").round!.centre, [2.25, 0, 2], "its centre");
});

test("a plate made from a sketch takes the names of the sketch's lines, so one corner cut off moves no name", () => {
  const plan = { ...outline("Plan", [[0, 0], [6, 0], [6, 4], [0, 4]]), plane: "front" as const }, from: DrawnStep = { kind: "plate", name: "Plate", stock: "plate 1/4", sketch: "Plan" };
  const cut = structuredClone(plan); // the front left corner: l1 now starts at p5, 1 in along, and l5 joins l4's end to it
  cut.points.p1 = [0, 1]; cut.points.p5 = [1, 0];
  cut.items.l1 = { line: ["p5", "p2"] }; cut.items.l5 = { line: ["p1", "p5"] };
  const was = partFaces(made(from, [plan, from]), plan), now = partFaces(made(from, [cut, from]), cut);
  assert.deepEqual(names(was.faces), ["far", "l1", "l2", "l3", "l4", "near"]);
  for (const s of [was, now]) {
    flat(s, "l1", [0, 0, -1], 0);
    flat(s, "l2", [1, 0, 0], 6);
    flat(s, "l3", [0, 0, 1], 4);
    flat(s, "l4", [-1, 0, 0], 0);
  }
  flat(now, "l5", [-Math.SQRT1_2, 0, -Math.SQRT1_2], -Math.SQRT1_2); // through 1, 0 and 0, 1
});

test("a tube: 4 sides, 4 inside, 2 ends that are rings, and 24 edges", () => {
  // Along X, its line the middle of the 1 x 1: Y and Z from -1/2 to 1/2. y is up cross along, so +y is Y and +z is Z.
  const s = partFaces(made(tube()));
  assert.deepEqual(names(s.faces), ["+y", "+z", "-y", "-z", "end", "inside +y", "inside +z", "inside -y", "inside -z", "start"]);
  flat(s, "start", [-1, 0, 0], 0);
  flat(s, "end", [1, 0, 0], 10);
  flat(s, "+z", [0, 0, 1], 0.5);
  flat(s, "-y", [0, -1, 0], 0.5);
  const wall = 0.0598; // 16 gauge
  flat(s, "inside +z", [0, 0, 1], -0.5 + wall); // the inside face that looks up is the bottom wall's
  assert.deepEqual([s.edges.length, s.corners.length], [24, 16]); // a box's 12 and 8, outside and inside
  near(pick(s.corners, "end + +y + +z").at, [10, 0.5, 0.5], "the end's top corner");
});

test("a tube cut at 45: the end leans, and its long corner is where the member was drawn to", () => {
  const s = partFaces(made(tube({ ends: ["square", "45 long top"] })));
  // The long point is on top at X 10; at the bottom it is 1 in shorter.
  flat(s, "end", [Math.SQRT1_2, 0, -Math.SQRT1_2], (10 - 0.5) * Math.SQRT1_2);
  near(pick(s.corners, "end + +y + +z").at, [10, 0.5, 0.5], "the long point");
  near(pick(s.corners, "end + +y + -z").at, [9, 0.5, -0.5], "the short one");
  assert.deepEqual([s.faces.length, s.edges.length, s.corners.length], [10, 24, 16]);
});

test("a leaning member: its corners where they really are", () => {
  // A strap 1/8 thick, 1 wide, along 3, 0, 4 for 5 in: its up is square to that, -0.8, 0, 0.6, and its line is its middle.
  const s = partFaces(made({ kind: "member", name: "Brace", stock: "strap 1/8x1", from: [0, 0, 0], to: [3, 0, 4] }));
  assert.deepEqual([s.faces.length, s.edges.length, s.corners.length], [6, 12, 8]);
  flat(s, "end", [0.6, 0, 0.8], 5);
  near(pick(s.corners, "end + +y + +z").at, [3 - 0.8 * 0.0625, 0.5, 4 + 0.6 * 0.0625], "its top end corner");
});

test("an angle and a channel: the legs are one face each, inside and out, and no edge is left where two pieces of the drawing meet", () => {
  const angle = partFaces(made(tube({ stock: "angle 1x1x1/8" }))), channel = partFaces(made(tube({ stock: "channel 2x1x1/8" })));
  assert.deepEqual([angle.faces.length, angle.edges.length, angle.corners.length], [8, 18, 12]); // an L has 6 sides
  assert.deepEqual([channel.faces.length, channel.edges.length, channel.corners.length], [10, 24, 16]); // a U has 8
  assert.deepEqual(names(channel.faces).filter((n) => n.startsWith("+z")), ["+z beside +y", "+z beside -y"]);
  flat(angle, "inside +z", [0, 0, 1], 0.125); // an angle's line is its heel, so its flat leg is 1/8 up from it
});

test("a notched member: the notch's floor and its two sides", () => {
  // 1/16 deep into the -y side of a 1/8 x 1 strap, from 2 to 5 along it: Y -1/2 becomes -7/16 there.
  const p = made({ kind: "member", name: "Bar", stock: "strap 1/8x1", from: [0, 0, 0], to: [10, 0, 0] }) as LinearPart;
  const s = partFaces({ ...p, features: [{ kind: "notch", face: "-y", at: 2, length: 3, depth: 0.0625 }] });
  assert.deepEqual(names(s.faces), ["+y", "+z", "-y beside end", "-y beside start", "-z", "end", "notch 1 end", "notch 1 floor", "notch 1 start", "start"]);
  flat(s, "notch 1 floor", [0, -1, 0], 0.4375);
  flat(s, "notch 1 start", [1, 0, 0], 2);
  flat(s, "notch 1 end", [-1, 0, 0], -5);
  assert.deepEqual([s.edges.length, s.corners.length], [24, 16]); // an outline of 8 sides, 3/8 of it the notch's
});

test("a wood panel turned in the room is a box of 6 faces", () => {
  const p = { id: "p", name: "Top", role: "top", assembly: "Top", stock: "pine 3x1", finish: "pine-raw", process: "wood shop", orderedBy: "Kyle or Tone", where: "Top", shape: "panel", w: 10, h: 5, place: placement([1, 2, 3], [0, 1, 0], [-1, 0, 0]), grain: "lengthwise", mirrored: false } as unknown as PanelPart;
  const s = partFaces(p);
  assert.deepEqual([s.faces.length, s.edges.length, s.corners.length], [6, 12, 8]);
  flat(s, "right", [0, 1, 0], 12); // 10 along the room's Y from 2
  flat(s, "top", [-1, 0, 0], 4); // 5 back along X from 1 is -4
  near(pick(s.corners, "far + right + top").at, [-4, 12, 3], "the corner");
});

test("a bent plate is refused in words: its flat would be a lie, and the modeller has its folded shape", () => {
  const list: DrawnStep[] = [plate({ stock: "sheet 11ga" }), { kind: "flange", name: "Lip", plate: "Plate", edge: "top", height: 1, angle: 90, way: "up" }];
  assert.throws(() => partFaces(made(list[1]!, list)), /Folded geometry for Plate/);
});

test("holes, slots, notches and typed corners of a plate go by their number, so they are loose; its sides are not", () => {
  const holes = [{ x: 1, y: 1, d: 0.5 }, { x: 4, y: 3, d: 0.5 }], two = partFaces(made(plate({ holes }))), one = partFaces(made(plate({ holes: holes.slice(1) })));
  assert.deepEqual([two, one].map((s) => round(s, "hole 1").centre[0]), [1, 4]); // the first taken out: hole 1 is another hole
  for (const s of [two, one]) {
    assert.ok(pick(s.faces, "hole 1").loose && pick(s.edges, "near + hole 1").loose);
    assert.ok(["near", "far", "bottom", "right", "top", "left"].every((n) => !pick(s.faces, n).loose));
  }
  const p = made(plate({ slots: [{ x: 3, y: 2, w: 2, h: 0.5, r: 0.25 }] })) as SheetPart, cut = partFaces({ ...p, notches: [{ x: 3, y: 0, r: 0.5 }] });
  assert.ok(cut.faces.filter((f) => /^(slot|notch)/.test(f.name)).length === 5 && cut.faces.filter((f) => /^(slot|notch)/.test(f.name)).every((f) => f.loose));
  const typed = partFaces(made(plate({ shape: [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 4 }, { x: 0, y: 4, r: 1 }] })));
  assert.equal(typed.faces.length, 7);
  assert.ok(typed.faces.filter((f) => !["near", "far"].includes(f.name)).every((f) => f.loose));
  const bar = made({ kind: "member", name: "Bar", stock: "strap 1/8x1", from: [0, 0, 0], to: [10, 0, 0] }) as LinearPart;
  const notched = partFaces({ ...bar, features: [{ kind: "notch", face: "-y", at: 2, length: 3, depth: 0.0625 }] });
  assert.ok(notched.faces.every((f) => !!f.loose === f.name.startsWith("notch")), names(notched.faces).join("; "));
});

test("a side that bends 0.0024 in over 240 in is two faces, and the corner between them is where it was drawn", () => {
  const plan = { ...outline("Plan", [[0, 0], [120, 0], [240, 0.0048], [240, 20], [0, 20]]), plane: "front" as const }, from: DrawnStep = { kind: "plate", name: "Plate", stock: "plate 1/4", sketch: "Plan" };
  const s = partFaces(made(from, [plan, from]), plan);
  assert.deepEqual([s.faces.length, s.edges.length, s.corners.length], [7, 15, 10]);
  near(pick(s.corners, "near + l1 + l2").at, [120, 0, 0]);
});

test("a tube with a grommet hole: its rim and centre on the outside and on the inside of the wall", () => {
  const p = made(tube()) as LinearPart, s = partFaces({ ...p, features: [{ kind: "grommet hole", d: 0.5, face: "+z", at: 3, across: 0.5 }] });
  assert.deepEqual([s.faces.length, s.edges.length, s.corners.length], [11, 26, 16]);
  near(pick(s.edges, "+z + hole 1").round!.centre, [3, 0, 0.5]);
  near(pick(s.edges, "inside -z + hole 1").round!.centre, [3, 0, 0.5 - 0.0598]);
  const wall = round(s, "hole 1");
  near(wall.centre, [3, 0, 0.5 - 0.0299]);
  assert.deepEqual([wall.kind, wall.r, wall.hollow, wall.loose], ["cylinder", 0.25, true, true]);
});

test("a member's edges go to the snapping as they are: the four corners of its top", () => {
  const on = snapTargets({ plane: "top", at: [0, 0, 0.5] }, partFaces(made(tube())).edges);
  assert.deepEqual(on.corners.map((c) => `${c.kind} ${c.at.join(" ")}`).sort(), ["corner 0 -0.5", "corner 0 0.5", "corner 10 -0.5", "corner 10 0.5"]);
  assert.equal(on.edges.length, 4);
});
