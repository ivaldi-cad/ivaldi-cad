// Step 2.9i: the faces, edges and corners of a bent plate, and names that last. Every number here is worked out from the drawing.
//
// 11 ga is 0.1196 thick and the shop bends it round a radius of 0.1196. At 90 degrees the bend starts 0.1196 + 0.1196 = 0.2392
// in from the plate's edge, and a lip's height is measured from the plate's far face, so a 2 in lip ends at Z 2 over a base at Z 0.
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { checkDrawn, drawnParts, placement, sheetGeom, type CutSheet, type SheetPart, type Vec3 } from "@gerarden-cad/core";
import { foldedSolid, initKernel } from "../src/index.ts";
import { facesOf, type Skin } from "../src/faces.ts";
import { flat, names, near, pick, round } from "./skin.ts";

before(() => initKernel());

const T = 0.1196; // 11 ga
type More = Record<string, unknown>;
/** 12 x 6, its base at Z 0, its front edge along X at Y 0. */
const plate = (more: More = {}) => ({ kind: "plate", name: "Base", plane: "top", at: [0, 0, T], stock: "sheet 11ga", w: 12, h: 6, ...more });
const lip = (more: More = {}) => ({ kind: "flange", name: "Lip", plate: "Base", edge: "bottom", height: 2, angle: 90, way: "up", ...more });
/** The faces each lip has, whatever its ends do. */
const LIP = ["bend far", "bend near", "far", "near", "tip"];
const HOLE = { x: 6, y: 1, d: 0.5 };
/** The design folded, and its skin. change: to try a part the drawing itself cannot give. */
function bent(list: More[], change: (p: SheetPart) => SheetPart = (p) => p): Skin {
  const drawn = checkDrawn(list), [part] = drawnParts(drawn, 1);
  assert.ok(part?.shape === "sheet" && part.sheetMetal);
  const p = change(part);
  return facesOf({ steps: [], body: foldedSolid(p.sheetMetal!.geom, true), bent: p }, drawn);
}
const loose = (s: Skin) => [...s.faces, ...s.edges, ...s.curves, ...s.corners].filter((x) => x.loose).map((x) => x.name);

/** Each flat face of the bracket: the way it looks and how far out that way it lies. Then its bends (middle Y and Z, radius) and its hole's middle. */
interface Places { flats: Record<string, [Vec3, number]>; bend: [number, number]; inside: number; outside: number; hole: Vec3 }
const BRACKET: Places = {
  flats: {
    near: [[0, 0, 1], 0.1196], far: [[0, 0, -1], 0], top: [[0, 1, 0], 6], left: [[-1, 0, 0], 0], right: [[1, 0, 0], 12],
    "Lip > far": [[0, -1, 0], 0], "Lip > near": [[0, 1, 0], 0.1196], "Lip > tip": [[0, 0, 1], 2],
  },
  bend: [0.2392, 0.2392], inside: 0.1196, outside: 0.2392, hole: [6, 0.0598, 1],
};
function lies(s: Skin, want: Places): void {
  assert.deepEqual(names(s.faces), [...Object.keys(want.flats), "Lip > bend far", "Lip > bend near", "Lip > hole"].sort());
  assert.deepEqual(loose(s), []);
  for (const [name, [way, out]] of Object.entries(want.flats)) flat(s, name, way, out);
  for (const [name, r, hollow] of [["Lip > bend near", want.inside, true], ["Lip > bend far", want.outside, false]] as const) {
    const b = round(s, name);
    near([b.centre[1], b.centre[2], b.r], [...want.bend, r], name);
    assert.equal(b.hollow, hollow, name);
  }
  near(round(s, "Lip > hole").centre, want.hole, "the hole's middle");
}

test("a 12 x 6 plate with a 2 in lip and a hole in it: every face, edge and corner has a name that lasts, in its right place", () => {
  const s = bent([plate(), lip({ holes: [HOLE] })]);
  lies(s, BRACKET);
  // Seen from the end the bracket has 8 sides, so 2 ends, 24 edges and 16 corners. The hole adds a wall and 2 circles.
  assert.deepEqual([s.faces.length, s.edges.length, s.curves.length, s.corners.length], [11, 26, 0, 16]);
  near(pick(s.edges, "Lip > near + Lip > hole").round!.centre, [6, 0.1196, 1], "the hole's centre inside");
  near(pick(s.edges, "Lip > far + Lip > hole").round!.centre, [6, 0, 1], "the hole's centre outside");
  near([round(s, "Lip > hole").r], [0.25], "its radius");
  near(pick(s.corners, "right + Lip > near + Lip > tip").at, [12, 0.1196, 2], "the lip's inside top corner");
  near(pick(s.corners, "near + right + Lip > bend near").at, [12, 0.2392, 0.1196], "where the bend starts");
});

/** The bracket with some of its places changed. */
const but = ({ flats, ...more }: Partial<Places>): Places => ({ ...BRACKET, ...more, flats: { ...BRACKET.flats, ...flats } });
const S60 = Math.sqrt(3) / 2;
/** One size changed at a time, and where that puts what it moves. */
const CHANGES: [string, More, More, Places][] = [
  ["the plate's width, 12 to 16", { w: 16 }, {}, but({ flats: { right: [[1, 0, 0], 16] } })],
  ["the plate's depth, 6 to 8", { h: 8 }, {}, but({ flats: { top: [[0, 1, 0], 8] } })],
  // 7 ga is 0.1793, bent round 0.1793. The near face stays at Z 0.1196, so the far one goes to 0.1196 - 0.1793 = -0.0597, and
  // the lip and its hole are measured from there. The bend starts 0.3586 in, and its middle is at Z -0.0597 + 0.3586.
  ["the thickness, 11 ga to 7 ga", { stock: "sheet 7ga" }, {}, { flats: { ...BRACKET.flats, far: [[0, 0, -1], 0.0597], "Lip > near": [[0, 1, 0], 0.1793], "Lip > tip": [[0, 0, 1], 1.9403] }, bend: [0.3586, 0.2989], inside: 0.1793, outside: 0.3586, hole: [6, 0.08965, 0.9403] }],
  ["the lip's length, 2 to 3", {}, { height: 3 }, but({ flats: { "Lip > tip": [[0, 0, 1], 3] } })],
  // At 60 degrees the lip runs out along Y -1/2, Z 0.8660 from where the outside faces cross, Y 0 and Z 0, and its near face
  // looks along Y 0.8660, Z 1/2. The bend starts 0.2392 x tan 30 = 0.138102 in. The hole is 1 along and half the steel in.
  ["the angle, 90 to 60", {}, { angle: 60 }, but({
    flats: { "Lip > far": [[0, -S60, -0.5], 0], "Lip > near": [[0, S60, 0.5], 0.1196], "Lip > tip": [[0, -0.5, S60], 2] },
    bend: [0.2392 / Math.sqrt(3), 0.2392], hole: [6, -0.5 + 0.0598 * S60, S60 + 0.0299],
  })],
  ["the hole's place, 6 and 1 to 4 and 1.25", {}, { holes: [{ ...HOLE, x: 4, y: 1.25 }] }, but({ hole: [4, 0.0598, 1.25] })],
  ["the hole's size, 1/2 to 3/4", {}, { holes: [{ ...HOLE, d: 0.75 }] }, BRACKET],
];
for (const [what, onPlate, onLip, want] of CHANGES) test(`one size changed, ${what}: every name stays on its own face`, () => {
  const was = bent([plate(), lip({ holes: [HOLE] })]), now = bent([plate(onPlate), lip({ holes: [HOLE], ...onLip })]);
  lies(now, want);
  for (const k of ["edges", "corners"] as const) assert.deepEqual(names(now[k]), names(was[k]));
});

/** The drawing takes its bend radius from the shop's table, so another radius goes in on the finished sizes. */
const radius = (r: number) => (p: SheetPart): SheetPart => {
  const { geom } = p.sheetMetal!, { cuts } = geom as CutSheet, row = { ...geom.row, inside_r: r };
  return { ...p, sheetMetal: { ...p.sheetMetal!, geom: { ...sheetGeom(row, geom.plate, geom.flanges.map((f) => f.flange)), ...(cuts ? { cuts } : {}) } as CutSheet } };
};
test("one size changed, the bend's radius, 0.1196 to 1/4: every name stays on its own face", () => {
  const was = bent([plate(), lip({ holes: [HOLE] })]), now = bent([plate(), lip({ holes: [HOLE] })], radius(0.25));
  lies(now, { ...BRACKET, bend: [0.3696, 0.3696], inside: 0.25, outside: 0.3696 }); // it starts 0.25 + 0.1196 in
  for (const k of ["edges", "corners"] as const) assert.deepEqual(names(now[k]), names(was[k]));
});

test("a lip bent down and not up keeps its names: near is still the side that runs on from the plate's near face", () => {
  const was = bent([plate(), lip({ holes: [HOLE] })]), s = bent([plate(), lip({ way: "down", holes: [HOLE] })]);
  for (const k of ["faces", "edges", "corners"] as const) assert.deepEqual(names(s[k]), names(was[k]));
  // Now measured from the near face, Z 0.1196: the tip is 2 under it and the hole 1 under it.
  flat(s, "Lip > near", [0, -1, 0], 0);
  flat(s, "Lip > far", [0, 1, 0], 0.1196);
  flat(s, "Lip > tip", [0, 0, -1], 1.8804);
  near([round(s, "Lip > bend near").r, round(s, "Lip > bend far").r], [0.2392, 0.1196], "outside and inside the bend");
  near(round(s, "Lip > hole").centre, [6, 0.0598, -0.8804], "the hole");
});

test("a turned and moved plate has the same names, each where it really is", () => {
  const list = [plate(), lip({ holes: [HOLE] })], was = bent(list);
  // Drawn on the front at 10, 20, 5: its X is the room's X, its Y the room's Z, and its near face looks at -Y from Y 20.
  const front = bent([plate({ plane: "front", at: [10, 20, 5] }), list[1]!]);
  // Leaning: its X runs 0.6 across and 0.8 up, its Y is the room's Y, so it looks along -0.8, 0, 0.6.
  const leaning = bent(list, (p) => ({ ...p, place: placement([10, 20, 5], [0.6, 0, 0.8], [0, 1, 0]) }));
  for (const s of [front, leaning]) {
    assert.deepEqual(loose(s), []);
    for (const k of ["faces", "edges", "corners"] as const) assert.deepEqual(names(s[k]), names(was[k]));
  }
  flat(front, "near", [0, -1, 0], -20);
  flat(front, "Lip > tip", [0, -1, 0], -18.1196); // 2 out from the far face at Y 20.1196
  near(round(front, "Lip > hole").centre, [16, 19.1196, 5.0598], "the hole on the front");
  flat(leaning, "near", [-0.8, 0, 0.6], -5 + 0.1196); // 10, 20, 5 lies -8 + 3 along it
  near(round(leaning, "Lip > hole").centre, [10 + 6 * 0.6 - 0.8, 20.0598, 5 + 6 * 0.8 + 0.6], "the hole on the leaning one");
  near(round(leaning, "Lip > hole").axis.map(Math.abs), [0, 1, 0], "its axis");
});

test("a slot in the lip and one in the plate: their walls and ends, told by the lip or plate they are in", () => {
  // 1 x 1/2 with round ends, its middle 3 along and 1 up; and a square one in the plate round 4, 4.
  const s = bent([plate({ slots: [{ x: 4, y: 4, w: 1, h: 0.5, r: 0 }] }), lip({ slots: [{ x: 3, y: 1, w: 1, h: 0.5, r: 0.25 }] })]);
  assert.deepEqual(loose(s), []);
  flat(s, "Lip > slot bottom", [0, 0, 1], 0.75);
  flat(s, "Lip > slot top", [0, 0, -1], -1.25);
  near(round(s, "Lip > slot left").centre, [2.75, 0.0598, 1], "its left end");
  near(round(s, "Lip > slot right").centre, [3.25, 0.0598, 1], "its right end");
  flat(s, "slot bottom", [0, 1, 0], 3.75);
  flat(s, "slot top", [0, -1, 0], -4.25);
  flat(s, "slot left", [1, 0, 0], 3.5);
  flat(s, "slot right", [-1, 0, 0], -4.5);
  assert.equal(s.faces.length, 10 + 4 + 4);
});

test("a notch in a free edge: its floor and two walls, told by the edge they are in, and the edge it breaks is two", () => {
  // 1 wide and 1/2 deep, its middle 7 along the back. Along the back the outline runs from right to left, so it starts at X 7.5.
  const list = (n: More = {}) => [plate({ notches: [{ edge: "top", at: 7, w: 1, depth: 0.5, ...n }] }), lip()], s = bent(list());
  assert.deepEqual(loose(s), []);
  flat(s, "top notch floor", [0, 1, 0], 5.5);
  flat(s, "top notch start", [-1, 0, 0], -7.5);
  flat(s, "top notch finish", [1, 0, 0], 6.5);
  for (const side of ["left", "right"]) flat(s, `top beside ${side}`, [0, 1, 0], 6);
  near(pick(s.corners, "near + top beside right + top notch start").at, [7.5, 6, T], "the notch's right corner");
  const moved = bent(list({ at: 4, w: 2, depth: 0.75 }));
  for (const k of ["faces", "edges", "corners"] as const) assert.deepEqual(names(moved[k]), names(s[k]));
  flat(moved, "top notch start", [-1, 0, 0], -5);
  // The left edge runs from the back to the front, so a notch 1 wide with its middle 4 up it starts at Y 4.5.
  const left = bent(list({ edge: "left", at: 4 }));
  assert.deepEqual(loose(left), []);
  flat(left, "left notch start", [0, -1, 0], -4.5);
  flat(left, "left notch finish", [0, 1, 0], 3.5);
});

test("a lip stopped short: its own two sides, the slots that free it, and what is left of the plate's edge on each side", () => {
  // From 3 to 11. Each slot is 0.1196 wide and reaches 0.1196 past the bend's start, to Y 0.3588.
  const s = bent([plate(), lip({ from: 3, to: 1, holes: [HOLE] })]);
  assert.deepEqual(loose(s), []);
  flat(s, "Lip > start", [-1, 0, 0], -3);
  flat(s, "Lip > finish", [1, 0, 0], 11);
  flat(s, "Lip > start relief side", [1, 0, 0], 2.8804);
  flat(s, "Lip > start relief floor", [0, -1, 0], -0.3588);
  flat(s, "Lip > finish relief side", [-1, 0, 0], -11.1196);
  flat(s, "Lip > finish relief floor", [0, -1, 0], -0.3588);
  for (const side of ["left", "right"]) flat(s, `bottom beside ${side}`, [0, -1, 0], 0);
  flat(s, "left", [-1, 0, 0], 0);
  assert.equal(s.faces.length, 5 + 2 + 6 + 5 + 1); // near, far, left, right, top; 2 of the front; the slots and sides; the lip's 5; the hole
  // Stopped a slot's width short, the slot takes the plate's corner with it.
  const close = bent([plate(), lip({ from: T })]);
  assert.deepEqual(loose(close), []);
  assert.ok(!names(close.faces).includes("Lip > start relief side"));
  flat(close, "Lip > start relief floor", [0, -1, 0], -0.3588);
});

test("two holes in one lip are only told by their number in the list, so they are loose, and neither gets the name of one alone", () => {
  const two = bent([plate({ holes: [HOLE] }), lip({ holes: [HOLE, { ...HOLE, x: 9 }], slots: [{ x: 3, y: 1, w: 1, h: 0.5, r: 0.25 }] })]);
  assert.deepEqual(two.faces.filter((f) => f.loose).map((f) => f.name).sort(), ["Lip > hole 1", "Lip > hole 2"]);
  assert.equal(pick(two.faces, "hole").loose, undefined, "the only hole of the plate is not one of the lip's");
  assert.equal(pick(two.faces, "Lip > slot left").loose, undefined, "nor is the lip's only slot");
  const cut = { edge: "top", w: 1, depth: 0.5 };
  const notched = bent([plate({ notches: [{ ...cut, at: 3 }, { ...cut, at: 9 }, { ...cut, edge: "right", at: 3 }] }), lip()]);
  const known = notched.faces.filter((f) => f.name.includes("notch") && !f.loose && !f.name.startsWith("top beside") && !f.name.startsWith("right beside"));
  assert.deepEqual(names(known), ["right notch finish", "right notch floor", "right notch start"]);
});

test("a lip the design's list does not have is loose: nothing says which step made it", () => {
  const drawn = checkDrawn([plate(), lip(), lip({ name: "Other", edge: "top", from: 3, to: 1 })]), [part] = drawnParts(drawn, 1) as SheetPart[];
  const s = facesOf({ steps: [], body: foldedSolid(part!.sheetMetal!.geom, true), bent: part! }, drawn.slice(0, 2));
  assert.deepEqual(s.faces.filter((f) => f.loose).map((f) => f.name).sort(), [...LIP, ...["start", "finish"].flatMap((x) => [x, `${x} relief floor`, `${x} relief side`])].map((x) => `top lip > ${x}`).sort());
});

/** Every sure name the two share is on the same surface in both, and a corner in the same place. */
function agree(a: Skin, b: Skin, what: string): number {
  const other = new Map(b.faces.map((f) => [f.name, f])), at = new Map(b.corners.map((c) => [c.name, c]));
  let n = 0;
  for (const f of a.faces) {
    const g = other.get(f.name);
    if (!g || f.loose || g.loose) continue;
    n++;
    if (f.kind === "flat") { assert.ok(g.kind === "flat"); near(g.normal, f.normal, `${what}: ${f.name}`); near([0, 1, 2].map((k) => (g.at[k]! - f.at[k]!) * f.normal[k]!).reduce((x, y) => [x[0]! + y], [0]), [0], `${what}: ${f.name}`); }
    else { assert.ok(f.kind === "cylinder" && g.kind === "cylinder"); near([g.r, ...g.centre.filter((_, k) => Math.abs(f.axis[k]!) < 0.5)], [f.r, ...f.centre.filter((_, k) => Math.abs(f.axis[k]!) < 0.5)], `${what}: ${f.name}`); }
  }
  for (const c of a.corners) { const d = at.get(c.name); if (d && !c.loose && !d.loose) near(d.at, c.at, `${what}: ${c.name}`); }
  return n;
}
const sure = (s: Skin) => names(s.faces.filter((f) => !f.loose));

test("two equal lips opposite each other, and one of them down at 60 degrees: each has its own names", () => {
  const front = lip({ name: "Front" }), s = bent([plate(), front, lip({ name: "Back", edge: "top" })]);
  assert.deepEqual(loose(s), []);
  assert.deepEqual(names(s.faces), [...["Front", "Back"].flatMap((w) => LIP.map((x) => `${w} > ${x}`)), "far", "left", "near", "right"].sort());
  flat(s, "Front > near", [0, 1, 0], T);
  flat(s, "Back > near", [0, -1, 0], -(6 - T));
  // The two tips are level, so only their places tell them apart.
  for (const [who, y] of [["Front", 0], ["Back", 6]] as const) { const f = pick(s.faces, `${who} > tip`); assert.ok(f.kind === "flat" && Math.abs(f.at[1] - y) < 0.12 && Math.abs(f.at[2] - 2) < 1e-6, `${who}'s tip`); }
  const down = bent([plate(), front, lip({ name: "Back", edge: "top", way: "down", angle: 60 })]);
  assert.deepEqual(loose(down), []);
  for (const k of ["faces", "edges", "corners"] as const) assert.deepEqual(names(down[k]), names(s[k]));
  // Down from the near face at Z 0.1196: it runs along Y 1/2, Z -0.8660 from Y 6 there, and 2 of that reaches its tip.
  flat(down, "Back > near", [0, S60, 0.5], 6 * S60 + 0.5 * T);
  flat(down, "Back > tip", [0, 0.5, -S60], 3 - S60 * T + 2);
  flat(down, "Front > near", [0, 1, 0], T);
});

const FOUR = [lip({ name: "Front", holes: [HOLE] }), lip({ name: "Right", edge: "right", way: "down" }), lip({ name: "Back", edge: "top" }), lip({ name: "Left", edge: "left", way: "down", angle: 60 })];
test("four lips, up and down: every face of the plate and the lips is named, and only what the corner reliefs leave is loose", () => {
  const s = bent([plate(), ...FOUR]);
  // The plate has no side of its own left, and each lip now has two.
  assert.deepEqual(sure(s), ["near", "far", "Front > hole", ...["Front", "Right", "Back", "Left"].flatMap((w) => [...LIP, "start", "finish"].map((x) => `${w} > ${x}`))].sort());
  assert.ok(s.faces.filter((f) => f.loose).every((f) => f.name.startsWith("face #")));
  flat(s, "Front > tip", [0, 0, 1], 2);
  flat(s, "Right > tip", [0, 0, -1], 2 - T);
  flat(s, "Right > near", [1, 0, 0], 12);
  flat(s, "Back > far", [0, 1, 0], 6);
  flat(s, "Left > near", [-S60, 0, 0.5], 0.5 * T);
  near(round(s, "Front > hole").centre, [6, T / 2, 1], "the hole");
});

test("a lip added or taken out, before or after another, takes no name of the other's", () => {
  const whole = bent([plate(), ...FOUR]);
  for (let k = 0; k < 4; k++) {
    const without = FOUR.filter((_, i) => i !== k), less = bent([plate(), ...without]), gone = String(FOUR[k]!.name);
    assert.ok(!names(less.faces).some((n) => n.startsWith(`${gone} >`)), `${gone} took its names with it`);
    assert.ok(agree(whole, less, `without ${gone}`) >= 2 + 3 * LIP.length, `without ${gone}`);
    // The same lips drawn in another order have the same names.
    const other = bent([plate(), ...[...without].reverse()]);
    assert.deepEqual(sure(other), sure(less));
    agree(less, other, `without ${gone}, in another order`);
  }
  // A lip put on the edge another was on: its names are its own, and in quotes when they hold a mark that names are made of.
  assert.ok(names(bent([plate(), lip({ name: "Lip + tip" })]).faces).includes('"Lip + tip" > near'));
  const moved = bent([plate(), lip({ name: "New" })]);
  assert.ok(!names(moved.faces).some((n) => n.startsWith("Lip")));
});

test("E21: an early change to the plate, 12 x 6 to 16 x 8 and moved 2 in: the lip's hole, its faces and the plate's keep their names and go to the right place", () => {
  const list = (w: number, h: number, x: number) => [plate({ w, h, at: [x, 0, T], holes: [{ x: 2, y: 3, d: 0.5 }] }), lip({ holes: [HOLE] })];
  const was = bent(list(12, 6, 0)), now = bent(list(16, 8, 2));
  assert.deepEqual(loose(now), []);
  for (const k of ["faces", "edges", "corners"] as const) assert.deepEqual(names(now[k]), names(was[k]));
  flat(now, "right", [1, 0, 0], 18);
  flat(now, "top", [0, 1, 0], 8);
  near(round(now, "hole").centre, [4, 3, T / 2], "the plate's hole");
  near(round(now, "Lip > hole").centre, [8, T / 2, 1], "the lip's hole");
});

test("E21: a lip taken out takes its names with it, and the plate's own edge has its name back", () => {
  const s = bent([plate(), lip({ name: "Front", holes: [HOLE] }), lip({ name: "Back", edge: "top" })]), less = bent([plate(), lip({ name: "Back", edge: "top" })]);
  assert.deepEqual(names(less.faces).filter((n) => !names(s.faces).includes(n)), ["bottom"]);
  assert.ok(!names(less.faces).some((n) => n.startsWith("Front")));
  flat(less, "bottom", [0, -1, 0], 0);
  agree(s, less, "without Front");
});

test("E36: every face, edge and corner of a bent plate has a name of its own, and all the lip's upright edges but the left ones are 2 of 4", () => {
  for (const list of [[plate(), lip({ holes: [HOLE] })], [plate(), ...FOUR]]) {
    const s = bent(list);
    for (const k of ["faces", "edges", "corners"] as const) assert.equal(new Set(names(s[k])).size, s[k].length, k);
  }
  const s = bent([plate(), lip()]);
  const upright = s.edges.filter((e) => !e.round && Math.abs(e.a[2] - e.b[2]) > 1 && Math.abs(e.a[0] - e.b[0]) + Math.abs(e.a[1] - e.b[1]) < 1e-6);
  assert.deepEqual(names(upright), ["left + Lip > far", "left + Lip > near", "right + Lip > far", "right + Lip > near"]);
  assert.equal(upright.filter((e) => !e.faces.includes("left")).length, 2);
});

test("a lip on the same edge of another plate, or one switched off, does not lend its name", () => {
  const drawn = checkDrawn([plate({ name: "First" }), lip({ name: "Its lip", plate: "First" }), plate({ at: [0, 20, T] }), lip({ name: "Off", off: true }), lip()]);
  const part = drawnParts(drawn, 1).find((p) => p.where === "Base") as SheetPart;
  const s = facesOf({ steps: [], body: foldedSolid(part.sheetMetal!.geom), bent: part }, drawn);
  assert.deepEqual(sure(s), [...LIP.map((x) => `Lip > ${x}`), "far", "left", "near", "right", "top"].sort());
});
