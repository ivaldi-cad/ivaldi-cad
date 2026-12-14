// The floor under a slatted bed on the front and back approval views (render.py, shadow_catcher; Dave, 11 Dec, proof 3:
// "Fix it, then sign"). The small contact light straight over the piece cast a crisp shadow of every slat; seen almost
// edge on from the front (6 degrees up), the stripes stacked into a striped grey band under Codey's king. The shadow
// under a slatted deck now reads as one soft shade. One small real Blender render. No Blender is a failure, not a skip
// (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { LOOKS } from "@gerarden-cad/geom";
import { meshGlb, readPng, renderGlb, type LookMesh, type Vec3 } from "@gerarden-cad/render";

function boxMesh(name: string, look: string, [x0, y0, z0]: Vec3, [x1, y1, z1]: Vec3): LookMesh & { positions: number[]; indices: number[] } {
  const positions = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0]);
  const indices = [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5];
  return { name, look, positions, indices };
}

test("approval front view: the shadow under a slatted bed is one soft shade, not a striped band", { timeout: 540000 }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-slat-band-test-"));
  const out = path.join(dir, "front.png");
  try {
    // A king's deck in its 86 x 91 x 48 box: four 2 in legs, 76 x 80, and 16 pine slats 3.5 wide on 5 in centres at
    // 12 to 13 in, with no rails, so the floor under the deck shows below it from the front.
    const meshes: LookMesh[] = [
      ...([[0, 0], [74, 0], [0, 78], [74, 78]] as const).map(([x, y], i) => boxMesh(`leg ${i}`, "gold-satin", [x, y, 0], [x + 2, y + 2, 14])),
      ...Array.from({ length: 16 }, (_, i) => boxMesh(`slat ${i}`, "pine", [2, 1 + i * 5, 12], [74, 4.5 + i * 5, 13])),
    ];
    const bytes = meshGlb(meshes, "test", LOOKS, { customer: "Test", item: "Deck", version: "v1", side: "back", frame: [86, 91, 48] });
    const W = 960;
    await renderGlb(bytes, { signal: t.signal, view: "front", out, width: W, samples: 32 });
    const img = readPng(fs.readFileSync(out));
    const H = img.height;
    const alpha = (x: number, y: number) => img.data[(y * W + x) * 4 + 3]!;
    // Down the middle column: the deck's front slat is the lowest fully opaque run; below it, the floor to where its
    // shadow ends.
    const x = Math.round(W / 2);
    let deck = -1;
    for (let y = 0; y < H; y++) if (alpha(x, y) === 255) deck = y;
    assert.ok(deck > 0, "the deck shows down the middle");
    const col: number[] = [];
    for (let y = deck + 2; y < H; y++) col.push(alpha(x, y));
    let end = col.length;
    while (end > 0 && col[end - 1]! < 20) end--;
    const band = col.slice(0, end);
    assert.ok(band.length >= 6, `a shadow shows under the deck (${band.length} rows)`);
    // Stripes, in the body of the shadow (rows at least half its darkest, less two at each shoulder, where a soft
    // edge bends).
    const half = Math.max(...band) / 2;
    const first = band.findIndex((a) => a >= half), last = band.length - 1 - [...band].reverse().findIndex((a) => a >= half);
    const body = band.slice(first + 2, last - 1);
    // Each row against the mean of the rows around it, about one slat spacing wide (5 in, some 5 rows here): a slat's
    // shadow is a ripple on that mean; a soft shade, even a curving one, is not.
    const k = 3;
    let stripe = 0;
    for (let i = k; i < body.length - k; i++) {
      const around = body.slice(i - k, i + k + 1);
      stripe = Math.max(stripe, Math.abs(body[i]! - around.reduce((a, b) => a + b, 0) / around.length));
    }
    console.log(`floor under the deck: ${band.length} rows (${body.length} in its body), alpha ${Math.min(...band)} to ${Math.max(...band)}, worst stripe ${stripe.toFixed(1)}`);
    assert.ok(stripe <= 5, `the shadow under the deck is one soft shade, no stripes (worst row ${stripe.toFixed(1)} off the rows around it, at most 5)`);
    assert.ok(Math.max(...band) >= 60, `and still a real shadow (darkest ${Math.max(...band)} of 255, at least 60)`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
