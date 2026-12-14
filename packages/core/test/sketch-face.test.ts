// WORKLIST D1: sketch on a flat face of a part. A face picked in the 3D view (a point on it, its outward normal and its
// own extent) says where the plate is drawn: the sketch plane square to it, the plate's lower-left corner at the face's
// lower-left corner and its thickness going out from the part, so it sits on the face with nothing typed. A face that is
// not square to the room is refused in plain words.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDesign } from "../src/build.ts";
import { Refusal, SCHEMA } from "../src/design.ts";
import { worldBox, type Box, type Part, type Vec3 } from "../src/part.ts";
import { faceWords, sketchOnFace, type FaceSide } from "../src/sketch-face.ts";
import * as tableLeg from "../src/templates/table-leg.ts";
import { stock } from "../src/stock.ts";

const COFFEE = { schema: SCHEMA, customer: "House template", job: "Sample", item: "Coffee table", version: "v1", qty: 1, template: tableLeg.ID, params: { kind: "coffee" }, overrides: [] };
const solid = (parts: Part[], role: string) => parts.find((p) => p.role === role) as Exclude<Part, { shape: "item" }>;
const T11 = (stock("sheet 11ga") as { t: number }).t;

/** Each face of a box: its side, outward normal, the face's own extent (the box flattened onto that side) and its middle. */
function faces(b: Box): { side: FaceSide; normal: Vec3; box: Box; point: Vec3 }[] {
  const [x0, x1, y0, y1, z0, z1] = b, mid = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2] as const;
  const on = (k: number, v: number): Box => b.map((c, i) => (Math.floor(i / 2) === k ? v : c)) as unknown as Box;
  const at = (k: number, v: number): Vec3 => mid.map((c, i) => (i === k ? v : c)) as unknown as Vec3;
  return [
    { side: "left", normal: [-1, 0, 0], box: on(0, x0), point: at(0, x0) }, { side: "right", normal: [1, 0, 0], box: on(0, x1), point: at(0, x1) },
    { side: "front", normal: [0, -1, 0], box: on(1, y0), point: at(1, y0) }, { side: "back", normal: [0, 1, 0], box: on(1, y1), point: at(1, y1) },
    { side: "bottom", normal: [0, 0, -1], box: on(2, z0), point: at(2, z0) }, { side: "top", normal: [0, 0, 1], box: on(2, z1), point: at(2, z1) },
  ];
}

const PLANE: Record<FaceSide, [string, boolean]> = {
  left: ["side", false], right: ["side", true], front: ["front", true], back: ["front", false], bottom: ["top", false], top: ["top", true],
};

for (const [role, what] of [["top.slab", "the walnut top (a wood panel)"], ["frame.leg.FL", "a 2x2 leg (a tube, four walls)"], ["top.gusset.front.1", "a gusset (a sheet)"]] as const) {
  test(`every face of ${what}: the plate's plane, its thickness outward, and its corner at the face's lower-left corner`, () => {
    const built = buildDesign(COFFEE).parts;
    const part = solid(built, role);
    const pb = worldBox(part);
    for (const f of faces(pb)) {
      const on = sketchOnFace({ point: f.point, normal: f.normal, box: f.box });
      assert.equal(on.side, f.side, `${f.side}: named`);
      assert.deepEqual([on.plane, on.toward], PLANE[f.side], `${f.side}: plane and thickness`);
      assert.equal(on.corner, "face");
      // Made into a plate, built as the app builds it: 4 x 4 of 11 ga.
      const k = f.side === "left" || f.side === "right" ? 0 : f.side === "front" || f.side === "back" ? 1 : 2;
      const out = f.normal[k]! > 0;
      const plate = { kind: "plate", name: "Face Plate", stock: "sheet 11ga", plane: on.plane, at: on.at, w: 4, h: 4, ...(on.toward ? { toward: true } : {}) };
      const made = buildDesign({ ...COFFEE, drawn: [plate] }).parts;
      const b = worldBox(solid(made, "drawn.1"));
      const near = out ? b[2 * k]! : b[2 * k + 1]!, far = out ? b[2 * k + 1]! : b[2 * k]!;
      const face = out ? pb[2 * k + 1]! : pb[2 * k]!;
      // It touches the face, its thickness going away from the part, and it does not run into the part.
      assert.ok(Math.abs(near - face) < 1e-3, `${f.side}: the plate's near side ${near} is on the face ${face}`);
      assert.ok(Math.abs(Math.abs(far - near) - T11) < 1e-9, `${f.side}: 11 ga thick`);
      assert.ok(out ? b[2 * k]! >= pb[2 * k + 1]! - 1e-3 : b[2 * k + 1]! <= pb[2 * k]! + 1e-3, `${f.side}: outside the part`);
      // Its lower-left corner is the face's: the two axes in the face start where the face starts.
      for (const j of [0, 1, 2].filter((j) => j !== k)) assert.ok(Math.abs(b[2 * j]! - pb[2 * j]!) < 1e-3, `${f.side}: starts at the face's corner on ${"XYZ"[j]}`);
    }
  });
}

test("the top of the walnut top: plane Top, the corner at X 0, Y 0, Z 18, the thickness up; said as the top of the part", () => {
  const top = solid(buildDesign(COFFEE).parts, "top.slab");
  const on = sketchOnFace({ point: [24.3, 11.7, 18], normal: [0, 0, 1], box: [0, 48, 0, 24, 18, 18] });
  assert.deepEqual(on, { plane: "top", at: [0, 0, 18], toward: true, side: "top", corner: "face" });
  assert.equal(faceWords(on.side, top.name), `On the top of ${top.name}`);
  assert.equal(faceWords("left", "Leg Frame"), "On the left side of Leg Frame");
  assert.equal(faceWords("bottom", "Leg Frame"), "On the bottom of Leg Frame");
});

test("the face's corner is kept to 1/10000 in, so float noise from the 3D view does not reach the design file", () => {
  const on = sketchOnFace({ point: [1, 2, 3], normal: [0, -0.9999999, 1e-7], box: [0.99999997, 3.00000002, 1.00000004, 1.00000004, -0.00000001, 14.3750001] });
  assert.deepEqual(on.at, [1, 1, 0]);
  assert.ok(!Object.is(on.at[2], -0), "no minus zero");
});

test("a face within 1 degree of square is square (the rule an upright member keeps); its plate sits on its outermost point", () => {
  const lean = (deg: number): Vec3 => [Math.sin(deg * Math.PI / 180), 0, Math.cos(deg * Math.PI / 180)];
  // A top leaning half a degree: on the top plane, against the highest point of the face, so it runs into nothing.
  const on = sketchOnFace({ point: [5, 5, 10.02], normal: lean(0.5), box: [0, 10, 0, 10, 9.96, 10.04] });
  assert.deepEqual(on, { plane: "top", at: [0, 0, 10.04], toward: true, side: "top", corner: "face" });
  // Its underside: against the lowest point.
  assert.deepEqual(sketchOnFace({ point: [5, 5, 0], normal: [0, Math.sin(0.009), -Math.cos(0.009)], box: [0, 10, 0, 10, -0.04, 0.04] }).at, [0, 0, -0.04]);
});

test("a face not square to the room (a mitre, a lean) is refused in plain words, naming the part and how far it leans", () => {
  const mitre: Vec3 = [Math.SQRT1_2, Math.SQRT1_2, 0];
  assert.throws(() => sketchOnFace({ point: [1, 1, 15], normal: mitre, box: [0, 2, 0, 2, 14.5, 16.5] }, "2x1 Frame Front"), (e: Error) => e instanceof Refusal
    && /^That face of 2x1 Frame Front leans 45 degrees off square; for now a sketch goes only on a face square to the room/.test(e.message)
    && /front, back, top, bottom or a side/.test(e.message));
  // Two degrees is a lean, not a slip: refused.
  const two: Vec3 = [0, Math.sin(2 * Math.PI / 180), Math.cos(2 * Math.PI / 180)];
  assert.throws(() => sketchOnFace({ point: [0, 0, 0], normal: two, box: [0, 1, 0, 1, 0, 0.03] }), (e: Error) => e instanceof Refusal && /^That face leans 2 degrees off square/.test(e.message));
  // A normal of no length is a fault in the caller, not the person's.
  assert.throws(() => sketchOnFace({ point: [0, 0, 0], normal: [0, 0, 0], box: [0, 1, 0, 1, 0, 0] }), (e: Error) => !(e instanceof Refusal));
});

test("without the face's extent the plate's corner is the point picked", () => {
  const on = sketchOnFace({ point: [3.12345, 0.99999, 7.5], normal: [0, -1, 0] });
  assert.deepEqual(on, { plane: "front", at: [3.1235, 1, 7.5], toward: true, side: "front", corner: "point" });
});

test("a face just over the 1 degree limit says its lean rounded up, so a refusal never names the lean the rule allows (D1 review R9)", () => {
  const tilt = (deg: number): Vec3 => [0, Math.sin(deg * Math.PI / 180), Math.cos(deg * Math.PI / 180)];
  const says = (deg: number, re: RegExp) => assert.throws(() => sketchOnFace({ point: [0, 0, 0], normal: tilt(deg), box: [0, 1, 0, 1, 0, 0.02] }, "Top"),
    (e: Error) => e instanceof Refusal && re.test(e.message), `${deg} degrees`);
  says(1.04, /^That face of Top leans 1\.1 degrees off square/);
  says(1.001, /^That face of Top leans 1\.1 degrees off square/);
  // Whole and tenth leans read as they are, not a tenth more for float noise.
  says(2, /^That face of Top leans 2 degrees off square/);
  says(45, /^That face of Top leans 45 degrees off square/);
  says(3.7, /^That face of Top leans 3\.7 degrees off square/);
  // Within 1 degree is square: no refusal.
  assert.equal(sketchOnFace({ point: [0, 0, 0], normal: tilt(1), box: [0, 1, 0, 1, 0, 0.02] }).plane, "top");
});

test("from the point picked (D1 review R2: a face that does not reach its own box's corner): across, the point; along the normal, the face's outermost point; and said so", () => {
  const brace = { point: [10.21234, 9.8, 0.99999] as Vec3, normal: [0, 0, 1] as Vec3, box: [-0.7071, 20.7071, -0.7071, 20.7071, 0.9998, 1] as Box };
  assert.deepEqual(sketchOnFace(brace, "Brace", "point"), { plane: "top", at: [10.2123, 9.8, 1], toward: true, side: "top", corner: "point" });
  // Its underside: against the lowest point.
  assert.deepEqual(sketchOnFace({ ...brace, normal: [0, 0, -1] }, "Brace", "point").at, [10.2123, 9.8, 0.9998]);
  // From the face's corner, as before, unless asked.
  assert.equal(sketchOnFace(brace, "Brace").corner, "face");
  assert.equal(faceWords("top", "Brace", "point"), "On the top of Brace, its corner where you clicked (this face has no lower-left corner to start from)");
  assert.equal(faceWords("top", "Brace", "face"), "On the top of Brace");
});
