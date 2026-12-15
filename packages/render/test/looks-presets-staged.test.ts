// Render looks and presets, second half (split from looks-presets.test.ts, 15 Dec 2026, so CI runs the two halves in
// parallel jobs): the Lit (R77) and Staged (R27 to R29) presets, the render tool's refusals, and plank seams (R48a).
// Real Blender renders read back pixel by pixel. No Blender is a failure, not a skip (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Design } from "@gerarden-cad/core";
import { ASPECT, LIT, STAGED, framingBox, project, readPng, renderDesign, viewCamera, type Image, type Vec3 } from "@gerarden-cad/render";
import { ROOT, codey, platformKing, hueSat } from "./looks-helpers.ts";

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
  const king = path.join(ROOT, "fixtures/beds/king.design.json");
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
