// Renders of geometry that is not one of our designs (HANDOFF 4.5e render
// tests): a GLB written from plain meshes, a Fusion export turned into our
// frame with house looks, and a framing box stated per job for pieces taller
// than FRAME_SIZE (Client Z's 51 in headboard), still fixed, never fitted.
// Pure TS first; then one small real Blender render of a GLB. No Blender is a
// failure, not a skip (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Design } from "@gerarden-cad/core";
import { buildDesign } from "@gerarden-cad/core";
import { LOOKS } from "@gerarden-cad/geom";
import { glb } from "@gerarden-cad/shop";
import {
  FRAME_SIZE, FUSION_APPEARANCES, checkFits, convertFusion, designBounds, framingBox, glbBounds, glbExtras, glbLooks,
  mapAppearance, meshGlb, parseFrameSize, readPng, renderGlb, toModelFrame, viewCamera, type Box, type FusionExport, type LookMesh, type Vec3,
} from "@gerarden-cad/render";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const king = () => JSON.parse(fs.readFileSync(path.join(ROOT, "fixtures/beds/king.design.json"), "utf8")) as Design;
const close = (a: number[], b: number[], eps = 1e-6) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]!) < eps);
const HOUSE = Object.keys(LOOKS);

/** A box as 8 points and 12 triangles, wound outward. */
function boxMesh(name: string, look: string, [x0, y0, z0]: Vec3, [x1, y1, z1]: Vec3): LookMesh & { positions: number[]; indices: number[] } {
  const positions = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0]);
  const indices = [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5];
  return { name, look, positions, indices };
}

/** Signed volume of a closed triangle mesh: positive when wound outward. */
function volume(p: ArrayLike<number>, idx: ArrayLike<number>): number {
  let v = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [idx[t]!, idx[t + 1]!, idx[t + 2]!].map((i) => [p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!]) as [number[], number[], number[]];
    v += (a[0]! * (b[1]! * c[2]! - b[2]! * c[1]!) - a[1]! * (b[0]! * c[2]! - b[2]! * c[0]!) + a[2]! * (b[0]! * c[1]! - b[1]! * c[0]!)) / 6;
  }
  return v;
}

test("a GLB from plain meshes reads back to the same inch bounds, Z up, with one material per house look", async () => {
  const meshes = [boxMesh("slab", "walnut", [3, 80, 28], [77, 82, 49]), boxMesh("post", "raw", [-1, 83, 0], [3, 87, 51])];
  const bytes = meshGlb(meshes, "test", LOOKS, { customer: "Test", frame: [86, 91, 55] });
  const b = glbBounds(bytes);
  assert.ok(close(b.min, [-1, 80, 0], 1e-4) && close(b.max, [77, 87, 51], 1e-4), `bounds ${JSON.stringify(b)}`);
  assert.deepEqual(glbLooks(bytes), ["walnut", "raw"]);
  assert.equal(glbExtras(bytes).customer, "Test");
  assert.deepEqual(glbExtras(bytes).frame, [86, 91, 55]);
  // glTF is Y up: the model's height (Z, 51 in) is the file's Y, in metres.
  const j = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + new DataView(bytes.buffer).getUint32(12, true))));
  const post = j.nodes[1];
  assert.ok(Math.abs(j.accessors[2].max[1] + post.translation[1] - 51 * 0.0254) < 1e-6, "the top of the post is 51 in up the file's Y");
  assert.throws(() => meshGlb([boxMesh("pull", "stainless-sparkle", [0, 0, 0], [1, 1, 1])], "x", LOOKS), /not a house look/);
  assert.throws(() => meshGlb([boxMesh("pull", "constructor", [0, 0, 0], [1, 1, 1])], "x", LOOKS), /has look "constructor", which is not a house look/);
  // Staged with a mattress is refused next, so nothing here starts Blender.
  await assert.rejects(renderGlb(meshGlb([boxMesh("pull", "constructor", [0, 0, 0], [1, 1, 1])], "x", { constructor: LOOKS.raw }), { view: "front", out: path.join(os.tmpdir(), "ivaldi-never-written.png"), preset: "staged", mattress: true }), /the GLB uses "constructor", not house looks/);
  assert.throws(() => meshGlb([{ name: "bad", look: "raw", positions: [0, 0, 0], indices: [0, 0, 5] }], "x", LOOKS), /outside its 1 points/);
});

test("glbBounds reads our design GLB (packages/shop glb) to the design's own bounds: one convention for both writers", () => {
  const d = king();
  const b = glbBounds(glb(buildDesign(d).parts, "king"));
  const want = designBounds(d);
  assert.ok(close(b.min, want.min, 1e-4) && close(b.max, want.max, 1e-4), `${JSON.stringify(b)} vs ${JSON.stringify(want)}`);
});

test("a Fusion bed (Y from the foot) turns 180 degrees into our frame: head at Y = 0, left and right kept, nothing mirrored", () => {
  // Fusion: x across, +x is the right hand facing the headboard from the foot;
  // y = 0 at the foot. A post at the head-right corner and one at the foot-left.
  const headRight = boxMesh("head right post", "raw", [77, 83, 0], [81, 87, 51]);
  const footLeft = boxMesh("foot left post", "raw", [-1, -2, 0], [3, 2, 36]);
  const [hr, fl] = toModelFrame([headRight, footLeft], "foot") as [{ positions: number[] }, { positions: number[] }];
  const bb = (p: number[]) => [0, 1, 2].map((k) => Math.min(...p.filter((_, i) => i % 3 === k))).concat([0, 1, 2].map((k) => Math.max(...p.filter((_, i) => i % 3 === k))));
  // Footprint 82 x 89 now starts at 0, 0; the head post sits at Y = 0.
  assert.deepEqual(bb(hr.positions), [0, 0, 0, 4, 4, 51]);
  assert.deepEqual(bb(fl.positions), [78, 85, 0, 82, 89, 36]);
  // Our beds: standing at the foot facing the head (-Y), the right hand is -X
  // (framing.ts, the iso-right camera stands at -X). Fusion's right post must
  // land at low X: it does (0..4), so left and right are kept.
  // A turn, not a mirror: every body keeps its outward winding (volume > 0).
  assert.ok(volume(headRight.positions, headRight.indices) > 0);
  assert.ok(volume(hr.positions, headRight.indices) > 0, "the turned mesh is still wound outward");
  assert.ok(Math.abs(volume(hr.positions, headRight.indices) - 4 * 4 * 51) < 1e-9);
  // Z untouched: Fusion's floor is ours.
  const [same] = toModelFrame([footLeft], "head") as [{ positions: number[] }];
  assert.deepEqual(bb(same.positions), [0, 0, 0, 4, 4, 36]);
});

test("Fusion appearances map to house looks by a written table; stainless pulls get the house brushed stainless (raw only where a look list has none); the mattress is left out; anything else is refused", () => {
  assert.equal(mapAppearance("Gerarden Black Walnut - Clear Satin", HOUSE).look, "walnut");
  assert.equal(mapAppearance("Gerarden HRPO - Permalac Satin", HOUSE).look, "raw");
  assert.equal(mapAppearance("Pine (slats)", HOUSE).look, "pine");
  const st = mapAppearance("Stainless Steel - Brushed Linear Short", HOUSE);
  assert.deepEqual([st.look, st.fellBack], ["stainless", false], "the house looks have stainless (Client Z v4 pulls)");
  assert.doesNotMatch(st.rule.why, /until/, "the rule no longer says stainless is missing");
  assert.deepEqual([mapAppearance("Stainless Steel - Brushed Linear Short", HOUSE.filter((l) => l !== "stainless")).look], ["raw"]);
  assert.equal(mapAppearance("Fabric (White)", HOUSE).look, null);
  assert.throws(() => mapAppearance("Chrome - Polished", HOUSE), /no house look for the Fusion appearance "Chrome - Polished"/);
  assert.throws(() => mapAppearance(null, HOUSE), /\(none\)/);
  assert.throws(() => mapAppearance("Gerarden Black Walnut - Clear Satin", ["raw"]), /not a house look/);
  for (const r of FUSION_APPEARANCES) assert.ok(r.why.length > 10, "every rule says why");

  const src: FusionExport = { document: "t", units: "inches", bodies: [
    { ...boxMesh("", "", [3, 83, 28], [77, 85, 49]), name: "Slab", component: "Bed - Headboard:1", appearance: "Gerarden Black Walnut - Clear Satin" },
    { ...boxMesh("", "", [2, 2, 18], [78, 82, 28]), name: "REF Mattress", component: "Bed - Mattress (ref):1", appearance: "Fabric (White)" },
    { ...boxMesh("", "", [0, 0, 0], [1, 1, 1]), name: "Hidden", component: "Bed - X:1", appearance: "Gerarden HRPO - Permalac Satin", visible: false },
  ] };
  const c = convertFusion(src, "foot", HOUSE);
  assert.deepEqual(c.meshes.map((m) => [m.group, m.name, m.look]), [["Bed - Headboard", "Slab", "walnut"]]);
  assert.deepEqual(c.leftOut, ["Bed - Mattress (ref) / REF Mattress", "Bed - X / Hidden (hidden in Fusion)"]);
  assert.throws(() => convertFusion({ ...src, units: "cm" }, "foot", HOUSE), /must be in inches/);
});

test("a job can state a bigger framing box: still one fixed size, never fitted, and a piece outside its box is refused", () => {
  const rich: Box = { min: [0, 0, 0], max: [82, 89, 51] };
  // The house box is 48 in tall: a 51 in headboard does not fit it.
  assert.throws(() => checkFits(rich, framingBox(rich)), /does not fit its framing box.*height \(Z\).*state a bigger box/);
  const size = parseFrameSize("86x91x55");
  assert.deepEqual(size, [86, 91, 55]);
  const box = framingBox(rich, size);
  checkFits(rich, box);
  assert.deepEqual([box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]], [86, 91, 55]);
  // Fixed, not fit-to-view: two different pieces in the same stated box get
  // the very same camera relative to the box.
  const small: Box = { min: [10, 10, 0], max: [72, 79, 20] };
  const a = viewCamera(framingBox(rich, size), "iso-right", "back", 1.5), b = viewCamera(framingBox(small, size), "iso-right", "back", 1.5);
  assert.ok(close([a.eye[0] - a.target[0], a.eye[1] - a.target[1], a.eye[2] - a.target[2]], [b.eye[0] - b.target[0], b.eye[1] - b.target[1], b.eye[2] - b.target[2]], 1e-9));
  // The default is unchanged, and a mesh a hair under the floor (a Fusion caster at -0.001 in) still fits.
  assert.deepEqual(framingBox(rich).max[2], FRAME_SIZE[2]);
  checkFits({ min: [0, 0, -0.0012], max: [82, 89, 51] }, box);
  for (const bad of ["86x91", "86x91x0", "86x91xabc", "86x91x500"]) assert.throws(() => parseFrameSize(bad), /three sizes in inches/);
});

test("a real Blender render of a GLB that is not a design: transparent, framed by the box the file states", { timeout: 540000 }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-glb-render-test-"));
  const out = path.join(dir, "glb.png");
  try {
    // A 51 in tall "headboard" of raw posts and a walnut slab, in a stated 86 x 91 x 55 box.
    const meshes = [
      boxMesh("post L", "raw", [0, 0, 0], [4, 4, 51]), boxMesh("post R", "raw", [78, 0, 0], [82, 4, 51]),
      boxMesh("slab", "walnut", [4, 1, 28], [78, 3, 49]), boxMesh("rail", "raw", [0, 4, 16], [82, 89, 18]),
    ];
    const bytes = meshGlb(meshes, "test", LOOKS, { customer: "Test", item: "Tall", version: "v1", side: "back", frame: [86, 91, 55] });
    await assert.rejects(renderGlb(bytes, { view: "iso-right", out, width: 160, samples: 4, frame: FRAME_SIZE }), /does not fit its framing box/);
    // 480 px and 12 samples, as the Codey test: smaller and noisier, the shadow catcher leaves faint alpha at the top edge.
    const r = await renderGlb(bytes, { signal: t.signal, view: "iso-right", out, width: 480, samples: 12 });
    const img = readPng(fs.readFileSync(out));
    assert.deepEqual([img.width, img.height, img.channels], [480, 320, 4]);
    const alpha = (x: number, y: number) => img.data[(y * img.width + x) * 4 + 3]!;
    for (const [x, y] of [[0, 0], [479, 0], [0, 319], [479, 319]] as const) assert.equal(alpha(x, y), 0, `corner ${x}, ${y} is transparent`);
    let solid = 0;
    for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) if (alpha(x, y) >= 250) solid++;
    assert.ok(solid / (img.width * img.height) > 0.03, `the piece shows (${solid} opaque pixels)`);
    assert.ok(r.seconds > 0 && /^(OPTIX|CUDA|CPU)/.test(r.device), `device ${r.device}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
