// The floor under an approval render (render.py, shadow_catcher; Dave, 9 Dec: "The renders are wanting"). A tall piece
// (Client E's coffee bar, 84 in) showed two faults: its long, faint key-light shadow ran off the edge of the shadow floor,
// leaving a hard grey wedge across the clear background; and the shadow where it stands was only about 20 % dark, so the
// piece floated. The floor now fades out before its edge, and the feet read grounded. One small real Blender render.
// No Blender is a failure, not a skip (HANDOFF 8.3).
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

test("approval floor: the shadow fades out before the floor's edge, and the piece stands on a real contact shadow", { timeout: 540000 }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-shadow-floor-test-"));
  const out = path.join(dir, "floor.png");
  try {
    // A coffee bar's shape: a 45 x 17 x 36 case on 2 in legs and an 84 in post frame on it, in the job's 72 x 30 x 90 box.
    const meshes: LookMesh[] = [
      ...([[0, 0], [43, 0], [0, 15], [43, 15]] as const).map(([x, y], i) => boxMesh(`leg ${i}`, "black-matte", [x, y, 0], [x + 2, y + 2, 36])),
      boxMesh("case", "walnut", [2, 2, 4], [43, 15, 34.5]), boxMesh("top", "walnut", [0, 0, 34.5], [45, 17, 36]),
      ...([[0, 10], [44, 10], [0, 16], [44, 16]] as const).map(([x, y], i) => boxMesh(`post ${i}`, "black-matte", [x, y, 36], [x + 1, y + 1, 82.5])),
      boxMesh("hutch top", "walnut", [0, 9, 82.5], [45, 17, 84]),
    ];
    const bytes = meshGlb(meshes, "test", LOOKS, { customer: "Test", item: "Tall", version: "v1", side: "front", frame: [72, 30, 90] });
    const W = 480;
    await renderGlb(bytes, { signal: t.signal, view: "iso-right", out, width: W, samples: 32 });
    const img = readPng(fs.readFileSync(out));
    const H = img.height;
    const alpha = (x: number, y: number) => img.data[(y * W + x) * 4 + 3]!;
    // The piece: every fully opaque pixel; its box on the picture.
    let x0 = W, x1 = 0, y0 = H, y1 = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (alpha(x, y) === 255) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    assert.ok(x1 > x0 && y1 > y0, "the piece shows");
    // Grounded: 3 to 5 pixels under the lowest opaque pixel of each column at the piece's bottom (the feet; the 2 pixels
    // nearest are the foot's own soft edge), the floor is at least 35 % dark somewhere. Before: about 20 % (50 of 255).
    let contact = 0;
    for (let x = x0; x <= x1; x++) {
      let low = -1;
      for (let y = H - 1; y >= 0; y--) if (alpha(x, y) === 255) { low = y; break; }
      if (low < y1 - 3) continue;
      for (let y = low + 3; y <= Math.min(H - 1, low + 5); y++) contact = Math.max(contact, alpha(x, y));
    }
    assert.ok(contact >= 90, `the contact shadow under the feet reaches ${contact} of 255 (at least 90)`);
    // Faded: away from the piece (beyond its box by a fifth of the picture's width, right of it and above its feet, where
    // the long key shadow fell), the floor is clear: no more than 2 of 255 on 99 % of pixels. Before: a 13-of-255 wedge with a hard edge.
    const far: number[] = [];
    for (let y = 0; y < y1; y++) for (let x = Math.min(W - 1, x1 + Math.round(W / 5)); x < W; x++) far.push(alpha(x, y));
    far.sort((a, b) => a - b);
    const p99 = far[Math.floor(far.length * 0.99)] ?? 0;
    assert.ok(far.length > 1000, `enough clear floor to measure (${far.length} pixels)`);
    assert.ok(p99 <= 2, `the floor far from the piece is clear: 99 % of it at or under ${p99} of 255 (at most 2)`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
