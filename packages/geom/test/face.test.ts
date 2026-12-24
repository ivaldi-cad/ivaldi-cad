// WORKLIST D1: the flat face of a part under the pointer, found from the part's own mesh: every triangle in the plane of
// the one the 3D view met, facing its way and joined to it, less what lies against another piece of the same part. Its
// box is where a plate sketched on it starts (core sketchOnFace). Checked on a plate, a tube, an angle's and a channel's
// inside faces and a mitred end, which is refused.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDesign, drawnParts, Refusal, SCHEMA, sketchOnFace, tableLeg, worldBox, type DrawnMember, type DrawnPlate, type Part, type Vec3 } from "@gerarden-cad/core";
import { flatFace, flatFaces, meet, mesh, plateAt, plateOnFace, runsInto, type Mesh, type Solid } from "../src/index.ts";

const COFFEE = { schema: SCHEMA, customer: "House template", job: "Sample", item: "Coffee table", version: "v1", qty: 1, template: tableLeg.ID, params: { kind: "coffee" }, overrides: [] };
const solid = (parts: Part[], role: string) => parts.find((p) => p.role === role) as Solid;
const memberSolid = (m: Omit<DrawnMember, "kind" | "name">) => drawnParts([{ kind: "member", name: "M", ...m }], 1)[0]! as Solid;
const member = (m: Omit<DrawnMember, "kind" | "name">) => mesh(memberSolid(m));

/** The first triangle whose outward normal is n (to a millionth) and whose middle passes where. */
function triangle(m: Mesh, n: Vec3, where: (c: number[]) => boolean = () => true): number {
  const P = m.positions, I = m.indices;
  for (let t = 0; t < I.length / 3; t++) {
    const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((j) => P[3 * I[3 * t + k]! + j]!));
    const u = [0, 1, 2].map((j) => b![j]! - a![j]!), w = [0, 1, 2].map((j) => c![j]! - a![j]!);
    const x = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!];
    const l = Math.hypot(...x);
    if (l < 1e-12 || x.some((q, j) => Math.abs(q / l - n[j]!) > 1e-6)) continue;
    if (where([0, 1, 2].map((j) => (a![j]! + b![j]! + c![j]!) / 3))) return t;
  }
  throw new Error(`no triangle facing ${n.join(", ")} there`);
}
const near = (b: readonly number[], want: number[], what: string) => b.forEach((x, i) => assert.ok(Math.abs(x - want[i]!) < 1e-9, `${what}: ${b.join(", ")} is not ${want.join(", ")}`));

test("a drawn plate with holes: its front face is the whole plate, holes and all, facing -Y", () => {
  const plate: DrawnPlate = { kind: "plate", name: "P", stock: "sheet 11ga", plane: "front", at: [10, 2, 6], w: 4, h: 4, r: 0.25, holes: [{ x: 0.5, y: 0.5, d: 0.375 }, { x: 3.5, y: 3.5, d: 0.375 }] };
  const m = mesh(drawnParts([plate], 1)[0]! as Solid);
  const f = flatFace(m, triangle(m, [0, -1, 0]));
  near([...f.normal], [0, -1, 0], "normal");
  near(f.box, [10, 14, 2, 2, 6, 10], "the front face");
});

test("a 2x2 tube leg, four walls in its mesh: its right side is the whole side, the three walls' faces there joined", () => {
  const leg = solid(buildDesign(COFFEE).parts, "frame.leg.FL"), m = mesh(leg);
  const [x0, x1, y0, y1, z0, z1] = worldBox(leg);
  // Each triangle on that side gives the same face, whichever wall's it is.
  const P = m.positions, I = m.indices;
  const onSide: number[] = [];
  for (let t = 0; t < I.length / 3; t++) if ([0, 1, 2].every((k) => Math.abs(P[3 * I[3 * t + k]!]! - x1) < 1e-9)) onSide.push(t);
  assert.ok(onSide.length >= 2);
  for (const t of onSide) {
    const f = flatFace(m, t);
    near([...f.normal], [1, 0, 0], "normal");
    near(f.box, [x1, x1, y0, y1, z0, z1], `triangle ${t}`);
  }
  // Its top: the whole 2 x 2 (its end).
  near(flatFace(m, triangle(m, [0, 0, 1], (c) => c[2]! > z1 - 1e-9)).box, [x0, x1, y0, y1, z1, z1], "the top end");
  assert.ok(x0 < x1);
});

test("an angle's inside faces: the flat leg's top starts where the upright leg stands, not under it", () => {
  // 1 x 1 x 1/8 along X from the origin: the flat leg across Y 0 to 1, Z 0 to 1/8; the upright leg Y 0 to 1/8, up to Z 1.
  const m = member({ stock: "angle 1x1x1/8", from: [0, 0, 0], to: [12, 0, 0] });
  near(flatFace(m, triangle(m, [0, 0, 1], (c) => Math.abs(c[2]! - 0.125) < 1e-9)).box, [0, 12, 0.125, 1, 0.125, 0.125], "the flat leg's top");
  near(flatFace(m, triangle(m, [0, 1, 0], (c) => Math.abs(c[1]! - 0.125) < 1e-9)).box, [0, 12, 0.125, 0.125, 0.125, 1], "the upright leg's inside");
  near(flatFace(m, triangle(m, [0, 0, -1])).box, [0, 12, 0, 1, 0, 0], "the underside");
});

test("a channel: the web's inside runs between the flanges; each flange's top is its own face", () => {
  // 2 x 1 x 1/8 along X: the web across Y 0 to 2, Z 0 to 1/8; the flanges Y 0 to 1/8 and 1-7/8 to 2, up to Z 1.
  const m = member({ stock: "channel 2x1x1/8", from: [0, 1, 0.5], to: [12, 1, 0.5] });
  const z = (c: number[], v: number) => Math.abs(c[2]! - v) < 1e-9;
  const web = flatFace(m, triangle(m, [0, 0, 1], (c) => z(c, 0.125)));
  near(web.box, [0, 12, 0.125, 1.875, 0.125, 0.125], "the web's inside");
  near(flatFace(m, triangle(m, [0, 0, 1], (c) => z(c, 1) && c[1]! > 1)).box, [0, 12, 1.875, 2, 1, 1], "the right flange's top");
  near(flatFace(m, triangle(m, [0, 0, 1], (c) => z(c, 1) && c[1]! < 1)).box, [0, 12, 0, 0.125, 1, 1], "the left flange's top");
});

test("a mitred end: its face leans 45 degrees, so a sketch on it is refused in plain words", () => {
  const m = member({ stock: "tube 1x1 16ga", from: [0, 0, 0], to: [10, 0, 0], ends: ["45 long bottom", "45 long bottom"] });
  const P = m.positions, I = m.indices;
  let t = -1;
  // A triangle whose normal is neither along X nor square to it: the cut.
  for (let i = 0; i < I.length / 3 && t < 0; i++) {
    const f = flatFace(m, i);
    if (Math.abs(f.normal[0]) > 0.5 && Math.abs(f.normal[0]) < 0.9) t = i;
  }
  assert.ok(t >= 0, "a mitre face");
  const f = flatFace(m, t);
  assert.ok(Math.abs(Math.abs(f.normal[0]) - Math.SQRT1_2) < 1e-9 && Math.abs(Math.abs(f.normal[2]) - Math.SQRT1_2) < 1e-9, `${f.normal.join(", ")} leans 45`);
  const p = [0, 1, 2].map((j) => P[3 * I[3 * t]! + j]!) as unknown as Vec3;
  assert.throws(() => sketchOnFace({ point: p, normal: f.normal, box: f.box }, "1x1 Rail"), (e: Error) => e instanceof Refusal && /That face of 1x1 Rail leans 45 degrees off square/.test(e.message));
});

test("a triangle that is not in the mesh is a fault in the caller", () => {
  const m = member({ stock: "tube 1x1 16ga", from: [0, 0, 0], to: [10, 0, 0] });
  assert.throws(() => flatFace(m, m.indices.length / 3), /no triangle/);
  assert.throws(() => flatFace(m, -1), /no triangle/);
});

/** A 4 x 4 plate of 11 ga with a 1/4 corner, as the sketch starts one, beside everything. */
const PLATE: DrawnPlate = { kind: "plate", name: "Face Plate", stock: "sheet 11ga", plane: "front", at: [40, 0, 0], w: 4, h: 4, r: 0.25 };

test("D1 review R2: a diagonal brace's top does not reach its box's corner, so the plate goes where the face was clicked, and touches the brace", () => {
  // A 2x2 tube corner to corner of a 20 x 20 square: its top is level (square to the room), its box's corner off it.
  const brace = memberSolid({ stock: "tube 2x2 11ga", from: [0, 20, 0], to: [20, 0, 0] }), m = mesh(brace);
  const f = flatFace(m, triangle(m, [0, 0, 1], (c) => c[2]! > 0.5));
  near(f.box, [-Math.SQRT1_2, 20 + Math.SQRT1_2, -Math.SQRT1_2, 20 + Math.SQRT1_2, 1, 1], "the top's box");
  const face = { point: [10.1, 9.7, 1] as Vec3, normal: f.normal, box: f.box };
  // Put on the box's corner, as before, it touches nothing: what the review found.
  assert.equal(meet(plateAt(PLATE, sketchOnFace(face)), brace).touch, false, "on the box's corner it floats");
  const on = plateOnFace(face, PLATE, brace, "Brace");
  assert.deepEqual(on, { plane: "top", at: [10.1, 9.7, 1], toward: true, side: "top", corner: "point" });
  assert.deepEqual(meet(plateAt(PLATE, on), brace), { touch: true, clash: false }, "at the point picked it sits on the brace");
});

test("D1 review R2: a face that reaches its box's corner keeps the plate on that corner: a tube's side, a plate's rounded face, the walnut top", () => {
  const leg = solid(buildDesign(COFFEE).parts, "frame.leg.FL"), lm = mesh(leg), [, x1, y0, , z0] = worldBox(leg);
  const side = flatFace(lm, triangle(lm, [1, 0, 0]));
  const onSide = plateOnFace({ point: [x1, y0 + 1, z0 + 5], normal: side.normal, box: side.box }, PLATE, leg, "Leg");
  assert.equal(onSide.corner, "face");
  assert.deepEqual(meet(plateAt(PLATE, onSide), leg), { touch: true, clash: false });
  // A drawn plate's corner is rounded, so its box's corner is just off its face; a plate put there still sits on it.
  const drawn: DrawnPlate = { ...PLATE, name: "P", at: [10, 2, 6], holes: [{ x: 2, y: 2, d: 1 }] }, ds = drawnParts([drawn], 1)[0]! as Solid, dm = mesh(ds);
  const front = flatFace(dm, triangle(dm, [0, -1, 0]));
  const onFront = plateOnFace({ point: [11, 2, 7], normal: front.normal, box: front.box }, PLATE, ds, "P");
  assert.deepEqual([onFront.corner, onFront.at], ["face", [10, 2, 6]]);
  assert.equal(meet(plateAt(PLATE, onFront), ds).touch, true);
  const top = solid(buildDesign(COFFEE).parts, "top.slab"), tm = mesh(top), tb = worldBox(top);
  const onTop = plateOnFace({ point: [24, 12, tb[5]], normal: [0, 0, 1], box: flatFace(tm, triangle(tm, [0, 0, 1], (c) => c[2]! > tb[5] - 1e-9)).box }, PLATE, top, "Top");
  assert.deepEqual([onTop.corner, onTop.at], ["face", [tb[0], tb[2], tb[5]]]);
  // Without the part (a caller that has none), the face's corner as before.
  assert.equal(plateOnFace({ point: [10.1, 9.7, 1], normal: [0, 0, 1], box: [-1, 21, -1, 21, 1, 1] }, PLATE).corner, "face");
});

test("D1 review R5: a 4 x 4 plate on a channel's inside runs into the far flange, as check 4.3 counts it; one that fits between the flanges does not", () => {
  // 2 x 1 x 1/8 along X: the web's inside runs Y 1/8 to 1-7/8 at Z 1/8, between the flanges.
  const ch = memberSolid({ stock: "channel 2x1x1/8", from: [0, 1, 0.5], to: [12, 1, 0.5] }), m = mesh(ch);
  const web = flatFace(m, triangle(m, [0, 0, 1], (c) => Math.abs(c[2]! - 0.125) < 1e-9));
  const on = plateOnFace({ point: [6, 1, 0.125], normal: web.normal, box: web.box }, PLATE, ch, "Channel");
  assert.deepEqual([on.plane, on.at, on.toward, on.corner], ["top", [0, 0.125, 0.125], true, "face"]);
  const placed: DrawnPlate = { ...PLATE, plane: on.plane, at: on.at, toward: true };
  assert.equal(runsInto(placed, ch), true, "4 across a 1-3/4 inside runs into the flange");
  assert.equal(meet(plateAt(PLATE, on), ch).clash, true);
  assert.equal(runsInto({ ...placed, h: 1.5 }, ch), false, "1-1/2 across fits");
  assert.equal(runsInto({ ...placed, h: 1.75 }, ch), false, "1-3/4 across fits, touching both flanges");
  // On the outside of the web (its underside), nothing is in the way.
  const under = flatFace(m, triangle(m, [0, 0, -1]));
  const below = plateOnFace({ point: [6, 1, 0], normal: under.normal, box: under.box }, PLATE, ch, "Channel");
  assert.equal(runsInto({ ...PLATE, plane: below.plane, at: below.at }, ch), false);
  // A plate that cannot be made yet (its editor says why) is not said to run in.
  assert.equal(runsInto({ ...placed, w: 0 }, ch), false);
});

test("every flat face square to the room, once each and in the room's order, a hole's wall none of them", () => {
  const plate: DrawnPlate = { kind: "plate", name: "P", stock: "sheet 11ga", plane: "top", at: [0, 0, 0], w: 4, h: 4, holes: [{ x: 1, y: 1, d: 0.375 }, { x: 2.5, y: 2.5, d: 1 }] };
  const sides = (m: Mesh) => flatFaces(m).map((f) => [0, 1, 2].map((i) => Math.round(f.normal[i]!)).join());
  assert.deepEqual(sides(mesh(drawnParts([plate], 1)[0]! as Solid)), ["0,0,1", "0,-1,0", "1,0,0", "-1,0,0", "0,1,0", "0,0,-1"]);
  // A channel's two flange tops are two faces, the one further along first; its web's inside is a third looking up.
  const up = flatFaces(member({ stock: "channel 2x1x1/8", from: [0, 1, 0.5], to: [12, 1, 0.5] })).filter((f) => f.normal[2] > 0.5);
  assert.deepEqual(up.map((f) => [f.box[2], f.box[5]]), [[0, 1], [1.875, 1], [0.125, 0.125]]);
});
