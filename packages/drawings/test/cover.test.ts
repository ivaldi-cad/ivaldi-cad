// Sheet 1, the cover: the king drawn for real (three.js in headless Chromium,
// software WebGL) and placed on the sheet, then read back with pypdf (a
// separate library from the writer) and held against the shop's Fusion cover.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { coverCamera, coverShot, coverImage, coverParts, coverStyle, BED_COVER, COVER_IMAGE, COVER_PX, COVER_VIEW, PAGE_W } from "@gerarden-cad/drawings";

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
