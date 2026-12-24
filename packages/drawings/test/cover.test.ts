// Sheet 1, the cover: the king drawn for real (three.js in headless Chromium,
// software WebGL) and placed on the sheet, then read back with pypdf (a
// separate library from the writer) and held against the shop's Fusion cover.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { TEMPLATES } from "@gerarden-cad/core";
import { coverBounds, coverCamera, coverShot, coverImage, coverParts, coverStyle, BED_COVER, COVER_IMAGE, COVER_PX, COVER_VIEW, PAGE_W } from "@gerarden-cad/drawings";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const DESIGN = JSON.parse(fs.readFileSync(path.join(ROOT, "fixtures/beds/king.design.json"), "utf8")) as unknown;

test("the cover camera is the golden's view: 14 corners of the king land within 3 px of where Fusion's picture has them", () => {
  const { box } = coverParts(DESIGN);
  const cam = coverCamera(box);
  // Corners (inches, Z up) and where they are on the golden's 2402 x 1601 picture.
  const seen: [[number, number, number], [number, number]][] = [
    [[80, 0, 44], [140, 417.5]], [[80, 2, 44], [160, 425]], [[0, 2, 44], [1187.5, 207]], [[0, 0, 44], [1167.5, 203]],
    [[80, 83, 24], [1222.5, 1216.5]], [[80, 85, 24], [1254, 1230]], [[0, 85, 24], [2240, 774]], [[0, 83, 24], [2210, 766]],
    [[80, 2, 0], [227.5, 1153.5]], [[80, 0, 0], [208.5, 1145]], [[78, 2, 0], [256, 1146]],
    [[2, 85, 0], [2185, 1172.5]], [[2, 83, 0], [2156, 1161]], [[0, 85, 0], [2205, 1164]],
  ];
  const sub = (a: number[], b: number[]) => a.map((v, i) => v - b[i]!);
  const dot = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i]!, 0);
  const cross = (a: number[], b: number[]) => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
  const unit = (a: number[]) => { const n = Math.hypot(...a); return a.map((v) => v / n); };
  const fwd = unit(sub(cam.target, cam.position)), right = unit(cross(fwd, [0, 0, 1])), up = cross(right, fwd);
  const f = COVER_PX.height / 2 / Math.tan((cam.fov * Math.PI) / 360);
  for (const [p, [u, v]] of seen) {
    const q = sub(p, cam.position), z = dot(q, fwd);
    const pu = COVER_PX.width / 2 + f * dot(q, right) / z, pv = COVER_PX.height / 2 - f * dot(q, up) / z;
    assert.ok(Math.hypot(pu - u, pv - v) <= 3, `${p.join(",")} at ${pu.toFixed(1)},${pv.toFixed(1)}; Fusion ${u},${v}`);
  }
  assert.equal(COVER_VIEW.fov, cam.fov);
});

// ---- consoles: Client D's r7 cover (goldens/drawings/, awaiting Dave's sign-off): a 1649 x 940 picture cropped to the
// piece, on white with no ground shadow, centred on the sheet.
const CLIENT_D = { schema: "gerarden-cad/design@1", customer: "Client D", job: "Mae media console", item: "Mae Media Console", version: "v3", qty: 1, template: "case.console@1",
  params: JSON.parse(fs.readFileSync(path.join(ROOT, "fixtures/consoles/console.case.json"), "utf8")).params, overrides: [] };

// His picture is cropped off the centre of Fusion's view; ours aims off centre to match, which bends the view a little,
// so his corners are held to 4 px here where the king's (a centred picture) are held to 3.
test("the console cover camera is Client D's r7 view, from the front-left: the top's corners and the front-left foot land within 4 px of his picture", () => {
  const style = coverStyle("case.console@1");
  assert.deepEqual(style.px, { width: 1649, height: 940 });
  assert.equal(coverStyle("bed.picket@1"), BED_COVER);
  const { box } = coverParts(CLIENT_D);
  // The view itself, and the view his cover is drawn with, fitted to his console (coverShot): both match his picture.
  for (const cam of [coverCamera(box, style.view, style.px), coverShot(CLIENT_D).camera]) {
  // Read off his picture at 4x: corners in inches (Z up, Y 0 at the front) and their pixels.
  const seen: [[number, number, number], [number, number]][] = [
    [[0, 20, 17.25], [20, 261.5]], [[57, 20, 17.25], [1311.5, 19]], [[57, 0, 17.25], [1630, 152]], [[0, 0, 17.25], [223.5, 465]],
    [[0, 20, 15.75], [24.5, 301]], [[3, 1, 0], [337, 905]],
  ];
  const sub = (a: number[], b: number[]) => a.map((v, i) => v - b[i]!);
  const dot = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i]!, 0);
  const cross = (a: number[], b: number[]) => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
  const unit = (a: number[]) => { const n = Math.hypot(...a); return a.map((v) => v / n); };
  const fwd = unit(sub(cam.target, cam.position)), right = unit(cross(fwd, [0, 0, 1])), up = cross(right, fwd);
  const f = style.px.height / 2 / Math.tan((cam.fov * Math.PI) / 360);
  for (const [p, [u, v]] of seen) {
    const q = sub(p, cam.position), z = dot(q, fwd);
    const pu = style.px.width / 2 + f * dot(q, right) / z, pv = style.px.height / 2 - f * dot(q, up) / z;
    assert.ok(Math.hypot(pu - u, pv - v) <= 4, `${p.join(",")} at ${pu.toFixed(1)},${pv.toFixed(1)}; his ${u},${v}`);
  }
  assert.ok(cam.position[0] < box.min[0] && cam.position[1] < box.min[1] && cam.position[2] > box.max[2], "in front, to the left, above");
  }
});

test("the console cover sits where his does on the sheet: 900 x 513 pt, centred, its bottom where the bed covers' is", () => {
  assert.deepEqual(coverImage("case.console@1"), { x: 161.94, y: 223.14, w: 900.06, h: 513.24 });
  assert.equal(coverImage("bed.picket@1"), COVER_IMAGE);
  const a = coverImage("case.console@1");
  assert.ok(Math.abs(a.x + a.w / 2 - PAGE_W / 2) < 0.1);
});

// Dave, 9 Dec 2026 (a media console made from scratch): the cover picture had no door handles, though the drawing
// sheets show them. The bought parts that show on the piece (handles, hinges, catches, drawer boxes) are drawn as
// the boxes of their bodies with the looks the Blender render gives them; the view stays fitted to the steel and wood.
test("the console cover draws the stainless handles, hinges and catches the render draws; the view is unchanged", async () => {
  const { buildDesign } = await import("@gerarden-cad/core");
  const { isSolid } = await import("@gerarden-cad/geom");
  const parts = buildDesign(CLIENT_D).parts;
  const solidCount = parts.filter(isSolid).length;
  const handles = parts.filter((p) => p.shape === "item" && p.stock === "handle stainless");
  assert.ok(handles.length > 0, "Client D's console has stainless handles");
  const { parts: drawn, box } = coverParts(CLIENT_D);
  const stainless = drawn.filter((p) => p.look === "stainless").length;
  assert.equal(stainless, handles.reduce((n, h) => n + (h.shape === "item" ? h.bodies?.length ?? 0 : 0), 0), "every handle body, in stainless");
  assert.ok(drawn.length > solidCount + stainless, "hinges and catches too");
  const solidsOnly = coverParts({ ...CLIENT_D, params: { ...(CLIENT_D as { params: object }).params } });
  assert.deepEqual(box, solidsOnly.box);
  // The view is the one fitted to Client D's picture: framed on the steel and wood alone.
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const { mesh } = await import("@gerarden-cad/geom");
  for (const p of parts.filter(isSolid)) { const m = mesh(p); for (let i = 0; i < m.positions.length; i++) { const a = i % 3; lo[a] = Math.min(lo[a]!, m.positions[i]!); hi[a] = Math.max(hi[a]!, m.positions[i]!); } }
  assert.deepEqual(box, { min: lo, max: hi });
});

// Dave, 9 Dec 2026 (a dresser made from scratch): the case cover's view was fitted to Client D's console, so a case of
// another shape ran off the picture (the dresser's top and feet cut off). A case cover is now fitted to each piece:
// every point of it inside the picture, with the room his has round it in his picture on the tighter sides.
test("a case cover is fitted to the piece: a dresser and a long low console stay inside the picture with Client D's margin", async () => {
  const { coverShot } = await import("@gerarden-cad/drawings");
  const DRESSER = { schema: "gerarden-cad/design@1", customer: "House", job: "Dresser", item: "Dresser", version: "v1", qty: 1, template: "case.console@1",
    params: { W: 60, D: 18, H: 32, finish: "black-matte", top_wood: "walnut slab 1.5", back: "closed", dividers: true,
      bays: [{ w: 24, drawers: { faces: [7, 8, 10] } }, { w: 24, drawers: { faces: [7, 8, 10] } }] }, overrides: [] };
  const LOW = { ...DRESSER, item: "Low console", params: { W: 96, D: 16, H: 18, finish: "black-matte", top_wood: "walnut slab 1.5", back: "open", bays: [{ w: 86 }] } };
  const sub = (a: number[], b: number[]) => a.map((v, i) => v - b[i]!);
  const dot = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i]!, 0);
  const cross = (a: number[], b: number[]) => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
  const unit = (a: number[]) => { const n = Math.hypot(...a); return a.map((v) => v / n); };
  for (const d of [DRESSER, LOW, CLIENT_D]) {
    const { parts, px, camera: cam } = coverShot(d);
    const fwd = unit(sub(cam.target, cam.position)), right = unit(cross(fwd, [0, 0, 1])), up = cross(right, fwd);
    const f = px.height / 2 / Math.tan((cam.fov * Math.PI) / 360);
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const p of parts) for (let i = 0; i < p.positions.length; i += 3) {
      const q = sub(p.positions.slice(i, i + 3), cam.position), z = dot(q, fwd);
      const u = px.width / 2 + f * dot(q, right) / z, v = px.height / 2 - f * dot(q, up) / z;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const m = [u0, px.width - u1, v0, px.height - v1];
    const what = `${d.item}: left ${m[0]!.toFixed(1)}, right ${m[1]!.toFixed(1)}, top ${m[2]!.toFixed(1)}, bottom ${m[3]!.toFixed(1)} px`;
    // His room: 20.5, 18.8, 18.1 and 19.4 px (CASE_COVER_ROOM). At least that on every side, exactly that on one pair.
    assert.ok(m.every((x) => x >= 18), `${what}: everything inside the picture with Client D's room round it`);
    assert.ok(Math.abs(m[0]! + m[1]! - 39.3) <= 0.5 || Math.abs(m[2]! + m[3]! - 37.5) <= 0.5, `${what}: as large as the picture allows`);
    assert.ok(Math.abs(m[0]! - m[1]! - 1.7) <= 0.5 && Math.abs(m[2]! - m[3]! + 1.3) <= 0.5, `${what}: the spare room shared evenly`);
  }
});

const pointsOf = (parts: ReturnType<typeof coverShot>["parts"]) => parts.flatMap((p) => Array.from({ length: p.positions.length / 3 }, (_, i) => [...p.positions.slice(3 * i, 3 * i + 3)]));

/** Does the camera stand where its kind's cover view puts it, as seen from the middle of the piece's box? */
const usualAngle = (template: string, { box, camera }: ReturnType<typeof coverShot>) => {
  const d = camera.position.map((x, i) => x - (box.min[i]! + box.max[i]!) / 2), v = coverStyle(template).view.toCamera;
  return Math.hypot(...d.map((x, i) => x / Math.hypot(...d) - v[i]! / Math.hypot(...v))) < 1e-9;
};

// Step 2.30: a cover holds the whole piece (the platform bed's ran its near footboard leg off the bottom of the picture).
// Smallest and largest: each template's sizes at the ends of what it takes, and the lop-sided mixes of them.
test("every template's cover holds the whole piece with a margin, at its smallest and largest size", () => {
  const bed = (size: string, head_h: number, foot_h: number, rail_z: number) => ({ finish: "black-matte", size, head_h, foot_h, rail_z });
  const leg = (kind: string, L: number, D: number, H: number) => ({ kind, finish: "raw-permalac", L, D, H });
  const conf = (size: string, top_l: number, top_w: number) => ({ finish: "black-matte", size, top_l, top_w });
  const cased = (W: number, D: number, H: number) => ({ W, D, H, finish: "black-matte", back: "open", bays: [{ w: W - 10 }] });
  const plate = (w: number, h: number) => [{ kind: "plate", name: "P", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w, h }];
  const sizes: Record<string, object[]> = {
    "bed.picket@1": [bed("queen", 16.0625, 16.0625, 12), bed("cal-king", 288, 288, 12), bed("cal-king", 288, 16.0625, 12)],
    "bed.platform@1": [bed("queen", 26.625, 16.625, 6), bed("cal-king", 289, 289, 6), bed("cal-king", 289, 16.625, 6),
      { finish: "black-matte", size: "queen" }, { finish: "black-matte", size: "king" }],
    "table.conference@1": [conf("8ft", 80, 36), conf("12ft", 360, 120), conf("12ft", 360, 36)],
    "table.leg@1": [leg("coffee", 24, 15.4375, 7.5), leg("end", 22, 15.4375, 3.5625), leg("end", 22, 22, 24), leg("coffee", 48, 24, 18),
      leg("sofa", 290, 120, 291.5), leg("sofa", 290, 15.4375, 11.5), leg("end", 22, 15.4375, 291.5)],
    "case.console@1": [cased(20, 12, 14), cased(294, 30, 36), cased(30, 24, 289)],
    "case.cabinet@1": [cased(20, 12, 14), cased(294, 30, 36), cased(30, 24, 289)],
    "case.bar@1": [cased(20, 12, 14), cased(294, 30, 36), cased(30, 24, 289)],
    "blank@1": [plate(1, 1), plate(2, 96), plate(96, 2)],
  };
  assert.deepEqual(Object.keys(sizes).sort(), Object.keys(TEMPLATES).sort());
  const cut: string[] = [];
  for (const [template, list] of Object.entries(sizes)) for (const params of list) {
    const design = { schema: "gerarden-cad/design@1", customer: "House", job: "Cover", item: "Piece", version: "v1", qty: 1, template,
      ...(template === "blank@1" ? { params: {}, drawn: params } : { params }), overrides: [] };
    const shot = coverShot(design), { parts, px, camera } = shot;
    const b = coverBounds(pointsOf(parts), camera, px);
    if (!usualAngle(template, shot)) cut.push(`${template} ${JSON.stringify(params)}: turned from its usual angle`);
    const margins = [b.left, px.width - b.right, b.top, px.height - b.bottom];
    // 18 px on the 1649 px picture, the least room round the piece on the shop's console cover, as large on a larger one.
    if (margins.some((m) => m < (18 * px.width) / 1649)) cut.push(`${template} ${JSON.stringify(params)}: left, right, top, bottom ${margins.map((m) => m.toFixed(0)).join(", ")} px`);
  }
  assert.deepEqual(cut, []);
});

// Step 2.30: a drawn piece lying along the usual line of sight came out as a dot on its own cover.
test("a drawn piece fills at least half the picture whichever way it lies, and no design file in the repo is turned from its usual angle", () => {
  const blank = (drawn: object[]) => ({ schema: "gerarden-cad/design@1", customer: "House", job: "Cover", item: "Piece", version: "v1", qty: 1, template: "blank@1", params: {}, drawn, overrides: [] });
  const tube = (from: number[], to: number[]) => ({ kind: "member", name: "T", stock: "tube 1x1 16ga", from, to });
  const plate = (name: string, at: number[], w: number, h: number) => ({ kind: "plate", name, stock: "sheet 11ga", plane: "front", at, w, h });
  // The Tester's two pieces, then a tube along every axis and every diagonal.
  const pieces: [string, object[]][] = [
    ["a tube along the usual line of sight", [tube([0, 0, 0.469], [120.4938, 118.2438, 62.9182])]],
    ["two small plates on that line", [plate("A", [0, 0, 0], 12, 8), plate("B", [619.2, 607.6, 320.9], 0.25, 0.25)]],
  ];
  for (const x of [0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) {
    if (x === 1 || y === 1 || (y === 0 && z === 1)) pieces.push([`a tube along ${x},${y},${z}`, [tube([60, 60, 60], [60 + 48 * x, 60 + 48 * y, 60 + 48 * z])]]);
  }
  assert.equal(pieces.length, 15, "the two and the 13 directions");
  const bad: string[] = [];
  for (const [what, drawn] of pieces) {
    const { parts, px, camera } = coverShot(blank(drawn));
    const b = coverBounds(pointsOf(parts), camera, px);
    const share = Math.max((b.right - b.left) / px.width, (b.bottom - b.top) / px.height);
    const margin = Math.min(b.left, px.width - b.right, b.top, px.height - b.bottom);
    if (share < 0.5 || margin < (18 * px.width) / 1649) bad.push(`${what}: ${(100 * share).toFixed(1)}% of the picture, ${margin.toFixed(0)} px margin`);
  }
  assert.deepEqual(bad, []);
  let held = 0;
  for (const dir of ["fixtures/beds", "packages/core/test/old-files"]) {
    for (const file of fs.readdirSync(path.join(ROOT, dir)).filter((f) => /^\d+-.*\.json$|\.design\.json$/.test(f))) {
      if (file === "17-steps-off-broken-and-waiting.json") continue; // saved with a broken step on purpose: it cannot be built, so it has no cover
      const design = JSON.parse(fs.readFileSync(path.join(ROOT, dir, file), "utf8")) as { template: string };
      const shot = coverShot(design);
      if (!shot.parts.length) continue; // only extruded solids, which the cover does not draw: no camera to hold
      assert.ok(usualAngle(design.template, shot), `${dir}/${file} is turned from its usual angle`);
      held++;
    }
  }
  assert.equal(held, 21, "design files with a piece on their cover");
});
