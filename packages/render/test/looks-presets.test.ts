// Render looks and presets (HANDOFF 4.5e): wood that reads as wood at render
// distance (R48, R48a, R49, R49a), oak as a wood, a brushed stainless for pulls,
// a render-time look swap for render tests (Client G in oak), and the
// Lit (R77) and Staged (R27 to R29) presets. Pure TS first, then real Blender
// renders read back pixel by pixel. No Blender is a failure, not a skip (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Design } from "@gerarden-cad/core";
import { LOOKS } from "@gerarden-cad/geom";
import {
  ASPECT, LIT, PRESETS, STAGED, framingBox, glbBounds, meshGlb, parseLookSwap, project, readPng, renderDesign, renderGlb, viewCamera,
  type Image, type LookMesh, type Vec3,
} from "@gerarden-cad/render";

import { ROOT, codey, platformKing, hueSat } from "./looks-helpers.ts";
const rgb = (c: number) => [(c >> 16) & 255, (c >> 8) & 255, c & 255] as const;

function boxMesh(name: string, look: string, [x0, y0, z0]: Vec3, [x1, y1, z1]: Vec3): LookMesh {
  const positions = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0]);
  const indices = [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5];
  return { name, look, positions, indices };
}

/**
 * The pixels of a rectangle of the model's front face (Y = y, X x0..x1, Z z0..z1),
 * inset by `inset` of its size, as the camera sees it: mean colour and the
 * fine luminance variation (each pixel against a 17 px box blur round it, so
 * light falling off across the face does not count, grain does).
 */
function faceStats(img: Image, cam: ReturnType<typeof viewCamera>, [x0, x1]: [number, number], [z0, z1]: [number, number], y: number, inset = 0.12) {
  const dx = (x1 - x0) * inset, dz = (z1 - z0) * inset;
  const toPx = (p: Vec3) => { const [u, v] = project(cam, p, ASPECT); return [Math.round((u + 1) / 2 * img.width), Math.round((1 - v) / 2 * img.height)] as const; };
  const a = toPx([x0 + dx, y, z1 - dz]), b = toPx([x1 - dx, y, z0 + dz]);
  const [px0, px1] = [Math.min(a[0], b[0]), Math.max(a[0], b[0])], [py0, py1] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])];
  const w = img.width, c = img.channels;
  const L = (x: number, y: number) => { const i = (y * w + x) * c; return 0.2126 * img.data[i]! + 0.7152 * img.data[i + 1]! + 0.0722 * img.data[i + 2]!; };
  let R = 0, G = 0, B = 0, n = 0, d2 = 0, opaque = 0;
  const k = 8, lums: number[] = [];
  for (let y = py0; y <= py1; y++) for (let x = px0; x <= px1; x++) {
    const i = (y * w + x) * c;
    R += img.data[i]!; G += img.data[i + 1]!; B += img.data[i + 2]!; n++;
    lums.push(L(x, y));
    if (c === 4 && img.data[i + 3]! >= 250) opaque++;
    if ((x - px0) % 3 || (y - py0) % 3) continue;
    let s = 0, m = 0;
    for (let yy = Math.max(py0, y - k); yy <= Math.min(py1, y + k); yy += 2) for (let xx = Math.max(px0, x - k); xx <= Math.min(px1, x + k); xx += 2) { s += L(xx, yy); m++; }
    d2 += (L(x, y) - s / m) ** 2;
  }
  const mean = [R / n, G / n, B / n] as [number, number, number];
  const samples = Math.ceil((px1 - px0 + 1) / 3) * Math.ceil((py1 - py0 + 1) / 3);
  // How far apart the darkest and lightest wood is (5th to 95th percentile of
  // luminance): the figure's contrast. Grain that is too strong reads as drawn on.
  lums.sort((a, b) => a - b);
  const spread = lums[Math.floor(0.95 * (lums.length - 1))]! - lums[Math.floor(0.05 * (lums.length - 1))]!;
  return { mean, hs: hueSat(...mean), detail: Math.sqrt(d2 / samples), spread, pixels: n, opaque: c === 4 ? opaque / n : 1, box: [px0, py0, px1, py1] };
}

test("render presets: approval, lit (R77: solid 38/43/50, about 600 lx) and staged (R29: Iron Ore walls, Tricorn Black ceiling)", () => {
  assert.deepEqual([...PRESETS], ["approval", "lit", "staged"]);
  assert.deepEqual(LIT.background, [38, 43, 50]);
  assert.equal(LIT.lux, 600);
  // Sherwin-Williams' own published values: Iron Ore SW 7069 #434341, Tricorn Black SW 6258 #2F2F30.
  assert.deepEqual(rgb(STAGED.wall), [67, 67, 65]);
  assert.deepEqual(rgb(STAGED.ceiling), [47, 47, 48]);
});

test("a look swap for render tests is written look=look, between house looks only", () => {
  assert.deepEqual(parseLookSwap("walnut=oak"), { walnut: "oak" });
  assert.deepEqual(parseLookSwap(" walnut = oak , pine=walnut "), { walnut: "oak", pine: "walnut" });
  assert.throws(() => parseLookSwap("walnut=teak"), /"teak" is not a house look/);
  assert.throws(() => parseLookSwap("mahogany=oak"), /"mahogany" is not a house look/);
  assert.throws(() => parseLookSwap("walnut"), /look=look/);
  assert.throws(() => parseLookSwap("walnut=oak,walnut=pine"), /twice/);
  assert.throws(() => parseLookSwap(""), /look=look/);
});

test("refusals come before Blender starts: an unknown preset, a swap to a look that is not a house look", async () => {
  const out = path.join(os.tmpdir(), "ivaldi-never-written.png");
  await assert.rejects(renderDesign(codey("king"), { view: "front", out, preset: "moody" as never }), /no render preset "moody"/);
  await assert.rejects(renderDesign(codey("king"), { view: "front", out, looks: { walnut: "teak" } }), /"teak" is not a house look/);
  assert.ok(!fs.existsSync(out));
});

test("wood reads as wood at render distance, 2400 px: walnut stays the house brown with grain you can see but not drawn on; oak and pine are woods, stainless brushed", { timeout: 540000 }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-wood-test-"));
  const out = path.join(dir, "wood.png");
  try {
    // A slab, a panel and a board on raw posts, with a pull, in a box about as far
    // away as a king bed in the iso renders (about 13 px per inch at 2400 px).
    const frame: Vec3 = [160, 91, 80];
    const slab = { x: [4, 46] as [number, number], z: [30, 52] as [number, number], y: 40 };
    const oak = { x: [50, 92] as [number, number], z: [30, 52] as [number, number], y: 40 };
    const meshes = [
      boxMesh("Live-Edge Black Walnut Slab 1-3/4", "walnut", [slab.x[0], 40, slab.z[0]], [slab.x[1], 41.75, slab.z[1]]),
      boxMesh("Oak Panel 3/4", "oak", [oak.x[0], 40, oak.z[0]], [oak.x[1], 40.75, oak.z[1]]),
      boxMesh("Pine Board 3/4", "pine", [4, 40, 14], [92, 40.75, 26]),
      boxMesh("Stainless Handle", "stainless", [60, 38.5, 8], [72, 39.5, 9]),
      boxMesh("Post L", "raw", [0, 39, 0], [4, 43, 56]), boxMesh("Post R", "raw", [92, 39, 0], [96, 43, 56]),
    ];
    const bytes = meshGlb(meshes, "wood test", LOOKS, { customer: "Test", item: "Wood", version: "v1", side: "front", frame });
    const r = await renderGlb(bytes, { signal: t.signal, view: "front", out, width: 2400, samples: 48 });
    // Every look got its own kind of material: oak is a wood, never the metal.
    // Every look got its own kind of material: oak is a wood, never the metal.
    assert.equal(r.materials.walnut?.shader, "wood");
    assert.equal(r.materials.oak?.shader, "wood");
    assert.equal(r.materials.pine?.shader, "wood");
    assert.equal(r.materials.stainless?.shader, "stainless");
    assert.equal(r.materials.raw?.shader, "metal");
    const img = readPng(fs.readFileSync(out));
    assert.deepEqual([img.width, img.height], [2400, 1600]);
    const cam = viewCamera(framingBox(glbBounds(bytes), frame), "front", "front", ASPECT);
    const w = faceStats(img, cam, slab.x, slab.z, slab.y);
    const [lh, ls] = hueSat(...rgb(LOOKS.walnut.color));
    assert.ok(w.opaque > 0.99, `the slab region is the slab (${w.opaque})`);
    // Chocolate brown (R49a): the hue of the house value, never drifting orange
    // (warmer hue or more saturation than the house value), never grey.
    assert.ok(Math.abs(w.hs[0] - lh) <= 5, `walnut hue ${w.hs[0].toFixed(1)} vs house ${lh.toFixed(1)} (mean ${w.mean.map(Math.round)})`);
    assert.ok(w.hs[1] <= ls + 0.03 && w.hs[1] >= ls - 0.25, `walnut saturation ${w.hs[1].toFixed(2)} vs house ${ls.toFixed(2)}`);
    // Grain that survives the denoiser at this distance (plain brown is under
    // 3), but soft: Dave's render check (8 Dec 2026) found the walnut slab's
    // cathedral bolder than real walnut and the oak and pine figure drawn on,
    // at a contrast (5th to 95th percentile) of 22 to 27; real figure fades in
    // and out and its rings have soft edges.
    assert.ok(w.detail >= 3.6, `walnut grain: fine luminance variation ${w.detail.toFixed(2)} (plain brown is under 3)`);
    assert.ok(w.spread <= 19, `walnut figure contrast ${w.spread.toFixed(1)}: drawn on above 19`);
    const o = faceStats(img, cam, oak.x, oak.z, oak.y);
    const [oh] = hueSat(...rgb(LOOKS.oak.color));
    assert.ok(Math.abs(o.hs[0] - oh) <= 8, `oak hue ${o.hs[0].toFixed(1)} vs house ${oh.toFixed(1)}`);
    assert.ok(o.detail >= 3.4, `oak grain: fine luminance variation ${o.detail.toFixed(2)}`);
    assert.ok(o.spread <= 19, `oak figure contrast ${o.spread.toFixed(1)}: drawn on above 19`);
    const p = faceStats(img, cam, [4, 92], [14, 26], 40);
    assert.ok(p.detail >= 3.4, `pine grain: fine luminance variation ${p.detail.toFixed(2)}`);
    assert.ok(p.spread <= 20, `pine figure contrast ${p.spread.toFixed(1)}: drawn on above 20`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a look swap renders the platform king's walnut panels as oak, without touching the template", { timeout: 540000 }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-swap-test-"));
  try {
    const d = platformKing();
    const before = JSON.stringify(d);
    const r = await renderDesign(d, { signal: t.signal, view: "back", out: path.join(dir, "swap.png"), width: 320, samples: 6, looks: { walnut: "oak" } });
    assert.equal(JSON.stringify(d), before, "the design is not changed");
    assert.equal(r.materials.walnut, undefined, "no walnut left");

    assert.ok(r.materials.oak!.parts >= 4, `the four panels are oak (${r.materials.oak?.parts})`);

  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
