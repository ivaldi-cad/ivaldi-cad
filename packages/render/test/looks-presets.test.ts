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

const ROOT = path.resolve(import.meta.dirname, "../../..");
const codey = (k: string) => JSON.parse(fs.readFileSync(path.join(ROOT, `goldens/beds/codey-${k}-v1r2.design.json`), "utf8")) as Design;
const platformKing = (): Design => ({
  schema: "gerarden-cad/design@1", customer: "Test", job: "Render test", item: "Platform King", version: "v1", qty: 1,
  template: "bed.platform@1", params: { size: "king", finish: "raw-permalac" }, overrides: [],
} as unknown as Design);
const rgb = (c: number) => [(c >> 16) & 255, (c >> 8) & 255, c & 255] as const;

/** Hue (degrees) and saturation (HSV) of an sRGB colour. */
function hueSat(r: number, g: number, b: number): [number, number] {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  if (mx === mn) return [0, 0];
  const h = mx === r ? (60 * (g - b)) / (mx - mn) : mx === g ? 120 + (60 * (b - r)) / (mx - mn) : 240 + (60 * (r - g)) / (mx - mn);
  return [(h + 360) % 360, (mx - mn) / mx];
}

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

/** Opaque everywhere, gold where the bed is: the checks both dark presets share. */
function solidWithBed(img: Image) {
  let transparent = 0, gold = 0;
  for (let i = 0; i < img.width * img.height; i++) {
    const o = i * img.channels;
    if (img.channels === 4 && img.data[o + 3]! < 255) transparent++;
    const [h, s] = hueSat(img.data[o]!, img.data[o + 1]!, img.data[o + 2]!);
    if (h >= 30 && h <= 55 && s >= 0.3 && Math.max(img.data[o]!, img.data[o + 1]!, img.data[o + 2]!) > 60) gold++;
  }
  return { transparent, gold: gold / (img.width * img.height) };
}

test("Lit preset (R77): solid RGB 38/43/50 behind the piece, no transparency, about 600 lx of environment, the piece still lit", { timeout: 540000 }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-lit-test-"));
  const out = path.join(dir, "lit.png");
  try {
    const r = await renderDesign(codey("king"), { signal: t.signal, preset: "lit", view: "iso-right", out, width: 480, samples: 12 });
    const img = readPng(fs.readFileSync(out));
    assert.deepEqual([img.width, img.height], [480, 320]);
    const s = solidWithBed(img);
    assert.equal(s.transparent, 0, "no see-through pixel");
    const at = (x: number, y: number) => [...img.data.subarray((y * img.width + x) * img.channels, (y * img.width + x) * img.channels + 3)];
    for (const [x, y] of [[0, 0], [479, 0], [0, 319], [479, 319], [240, 2]] as const) {
      const p = at(x, y);
      assert.ok(p.every((v, k) => Math.abs(v - LIT.background[k]!) <= 1), `background at ${x}, ${y} is ${p}, not ${LIT.background}`);
    }
    assert.ok(s.gold > 0.04, `the gold bed shows (${(s.gold * 100).toFixed(1)}%)`);
    assert.ok(Math.abs(r.worldLux! - 600) <= 30, `environment ${r.worldLux} lx`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("Staged preset (R27 to R29): a dark room built by script, Iron Ore walls, opaque, nothing but the piece and the room", { timeout: 540000 }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-staged-test-"));
  const out = path.join(dir, "staged.png");
  try {
    const r = await renderDesign(codey("king"), { signal: t.signal, preset: "staged", view: "iso-right", out, width: 480, samples: 16 });
    const img = readPng(fs.readFileSync(out));
    const s = solidWithBed(img);
    assert.equal(s.transparent, 0, "no see-through pixel");
    assert.ok(s.gold > 0.04, `the gold bed shows (${(s.gold * 100).toFixed(1)}%)`);
    // The top corners are the room (wall, dark and neutral), not the Lit backdrop.
    for (const [x, y] of [[4, 4], [475, 4]] as const) {
      const o = (y * img.width + x) * img.channels, p = [img.data[o]!, img.data[o + 1]!, img.data[o + 2]!];
      const [, sat] = hueSat(p[0]!, p[1]!, p[2]!);
      assert.ok(Math.max(...p) < 140 && sat < 0.35, `room at ${x}, ${y} is ${p}: dark and neutral`);
      assert.ok(!p.every((v, k) => Math.abs(v - LIT.background[k]!) <= 2), "not the Lit background");
    }
    assert.deepEqual(r.room?.walls, "#434341");
    assert.deepEqual(r.room?.ceiling, "#2f2f30");
    assert.deepEqual(r.room?.props, []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("tools/render.ts takes --look walnut=oak and the new presets, and refuses a bad swap before Blender starts", async () => {
  const { spawnSync } = await import("node:child_process");
  const run = (...a: string[]) => spawnSync(process.execPath, [path.join(ROOT, "tools/render.ts"), ...a], { cwd: ROOT, encoding: "utf8", timeout: 60000 });
  const king = path.join(ROOT, "goldens/beds/codey-king-v1r2.design.json");
  const bad = run(king, "--look", "walnut=teak");
  assert.equal(bad.status, 2, bad.stderr);
  assert.match(bad.stderr, /"teak" is not a house look/);
  assert.match(bad.stderr, /--look walnut=oak/);
  assert.match(bad.stderr, /--preset approval\|lit\|staged/);
  const preset = run(king, "--preset", "moody");
  assert.equal(preset.status, 2);
  assert.match(preset.stderr, /No preset "moody"; there is: approval, lit, staged/);
});

/** The picture at `width` px, each pixel the mean of the pixels it covers (box filter), as a page shows a 2400 px render. */
function shrink(img: Image, width: number): Image {
  const k = img.width / width, height = Math.round(img.height / k), c = img.channels, out = new Uint8Array(width * height * c);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const sx0 = x * k, sx1 = (x + 1) * k, sy0 = y * k, sy1 = (y + 1) * k;
    const acc = new Array<number>(c).fill(0);
    let wsum = 0;
    for (let sy = Math.floor(sy0); sy < Math.ceil(sy1); sy++) for (let sx = Math.floor(sx0); sx < Math.ceil(sx1); sx++) {
      const w = (Math.min(sx + 1, sx1) - Math.max(sx, sx0)) * (Math.min(sy + 1, sy1) - Math.max(sy, sy0));
      if (w <= 0) continue;
      const i = (sy * img.width + sx) * c;
      for (let q = 0; q < c; q++) acc[q]! += img.data[i + q]! * w;
      wsum += w;
    }
    for (let q = 0; q < c; q++) out[(y * width + x) * c + q] = Math.round(acc[q]! / wsum);
  }
  return { width, height, channels: c, data: out };
}

test("plank panels read as boards: the seam between each pair of 5 in boards (R48a) is a line darker than the wood beside it, at 2400 px and at page size (1100 px)", { timeout: 540000 }, async (t) => {
  const { buildDesign } = await import("@gerarden-cad/core");
  const { designBounds } = await import("@gerarden-cad/render");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-seam-test-"));
  const out = path.join(dir, "seams.png");
  try {
    const d = platformKing();
    await renderDesign(d, { signal: t.signal, view: "back", out, width: 2400, samples: 24, looks: { walnut: "oak" } });
    const full = readPng(fs.readFileSync(out));
    const cam = viewCamera(framingBox(designBounds(d)), "back", "back", ASPECT);
    // At 2400 px (the PNG) and at about 1100 px, the width of a render on a Letter
    // page (Dave's compare sheets, 8 Dec 2026: the seams barely showed there; the
    // seam was 79% of the wood beside it at 1100 px then).
    for (const [img, need] of [[full, 0.8], [shrink(full, 1100), 0.75]] as const) {
      const lum = (p: Vec3) => {
        const [u, v] = project(cam, p, ASPECT);
        // The pixel that holds the point (pixel i spans i to i + 1).
        const x = Math.floor((u + 1) / 2 * img.width), y = Math.floor((1 - v) / 2 * img.height), i = (y * img.width + x) * img.channels;
        return 0.2126 * img.data[i]! + 0.7152 * img.data[i + 1]! + 0.0722 * img.data[i + 2]!;
      };
      const add = (a: Vec3, b: Vec3, s: number): Vec3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
      let seam = 0, beside = 0, n = 0, seams = 0;
      for (const p of buildDesign(d).parts) {
        if (p.shape !== "panel" || !p.role.startsWith("headboard")) continue;
        const X = p.place.x as Vec3, Y = p.place.y as Vec3;
        // Unmirrored boards run up and toward -x, mirrored up and toward +x (a V from the foot).
        const s = p.mirrored ? 1 : -1;
        const along: Vec3 = [(Y[0] + s * X[0]) / Math.SQRT2, (Y[1] + s * X[1]) / Math.SQRT2, (Y[2] + s * X[2]) / Math.SQRT2];
        const across: Vec3 = [(X[0] - s * Y[0]) / Math.SQRT2, (X[1] - s * Y[1]) / Math.SQRT2, (X[2] - s * Y[2]) / Math.SQRT2];
        const c = add(add(p.place.o as Vec3, X, p.w / 2), Y, p.h / 2);
        c[1] = Math.max(p.place.o[1], p.place.o[1] + 0.75); // the face toward the foot
        const span = Math.abs(p.w * (X[0] * across[0] + X[2] * across[2])) + Math.abs(p.h * (Y[0] * across[0] + Y[2] * across[2]));
        const boards = Math.floor(span / 5 + 1e-6);
        for (let i = 0; i <= boards; i++) {
          const o = add(c, across, (i - boards / 2) * 5);
          let hit = 0;
          for (let t = -40; t <= 40; t += 0.25) {
            const q = add(o, along, t);
            const lx = (q[0] - p.place.o[0]) / p.w, lz = (q[2] - p.place.o[2]) / p.h;
            // Inside the panel, clear of its frame, above the footboard as seen from the foot.
            if (lx < 0.04 || lx > 0.96 || lz < 0.06 || lz > 0.94 || q[2] < 25) continue;
            // The seam is about 0.1 in wide, a pixel or two: take the darkest pixel within 0.1 in
            // of the line, and the same window at the middle of each board beside it, so grain
            // gets the same chance to look dark as the seam does.
            const darkest = (r: Vec3) => Math.min(...[-0.1, -0.05, 0, 0.05, 0.1].map((e) => lum(add(r, across, e))));
            seam += darkest(q);
            beside += (darkest(add(q, across, 2.5)) + darkest(add(q, across, -2.5))) / 2;
            n++; hit++;
          }
          if (hit > 8) seams++;
        }
      }
      assert.ok(seams >= 8, `found ${seams} seams to check`);
      assert.ok(seam / n < (beside / n) * need, `${img.width} px: seam ${(seam / n).toFixed(1)} vs beside ${(beside / n).toFixed(1)} (${((seam / beside) * 100).toFixed(0)}%, needs under ${need * 100}%): the boards do not read as boards`);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
