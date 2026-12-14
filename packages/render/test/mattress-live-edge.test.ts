// Two render options from Dave's render check (8 Dec 2026): a mattress, off by
// default and never in Staged (R27 to R29: no props), for Dave to judge; and a
// live edge, drawn by the shader only (the geometry is the model's), wherever
// the model marks one. Pure TS first, then small real Blender renders read back
// pixel by pixel. No Blender is a failure, not a skip (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import type { Design } from "@gerarden-cad/core";
import { buildDesign } from "@gerarden-cad/core";
import { LOOKS, isSolid, mesh } from "@gerarden-cad/geom";
import {
  ASPECT, MATTRESS_THICK, convertFusion, designBounds, framingBox, glbBounds, liveEdgeOf, mattressBox, meshGlb, project, readGlbJson, readPng,
  renderDesign, renderGlb, viewCamera, type FusionExport, type Image, type LookMesh, type Vec3,
} from "@gerarden-cad/render";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const codey = (k: string) => JSON.parse(fs.readFileSync(path.join(ROOT, `goldens/beds/codey-${k}-v1r2.design.json`), "utf8")) as Design;
const close = (a: number[], b: number[], eps = 1e-6) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]!) < eps);
const HOUSE = Object.keys(LOOKS);
const rgb = (c: number) => [(c >> 16) & 255, (c >> 8) & 255, c & 255] as const;

function hueSat(r: number, g: number, b: number): [number, number] {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  if (mx === mn) return [0, 0];
  const h = mx === r ? (60 * (g - b)) / (mx - mn) : mx === g ? 120 + (60 * (b - r)) / (mx - mn) : 240 + (60 * (r - g)) / (mx - mn);
  return [(h + 360) % 360, (mx - mn) / mx];
}

function boxMesh(name: string, look: string, [x0, y0, z0]: Vec3, [x1, y1, z1]: Vec3): LookMesh & { positions: number[]; indices: number[] } {
  const positions = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0]);
  const indices = [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5];
  return { name, look, positions, indices };
}

/** The wavy top of the test slabs: height above the slab's base, along X. */
const waveTop = (x: number, z1: number) => z1 + 0.9 * Math.sin(x / 4.1) + 0.35 * Math.sin(x / 1.7 + 1);

/** A slab standing in the XZ plane (Y y0..y1) with a wavy top edge, as Fusion writes a live-edge slab: a closed prism. */
function wavySlab(name: string, [x0, x1]: [number, number], [y0, y1]: [number, number], z0: number, z1: number): LookMesh & { positions: number[]; indices: number[] } {
  const n = 64, positions: number[] = [], indices: number[] = [];
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n, t = waveTop(x, z1);
    // Four points a column: front bottom, front top, back bottom, back top.
    positions.push(x, y0, z0, x, y0, t, x, y1, z0, x, y1, t);
  }
  const P = (i: number, k: number) => i * 4 + k;
  for (let i = 0; i < n; i++) {
    const q = (a: number, b: number, c: number, d: number) => indices.push(a, b, c, a, c, d);
    q(P(i, 0), P(i + 1, 0), P(i + 1, 1), P(i, 1)); // front
    q(P(i, 2), P(i, 3), P(i + 1, 3), P(i + 1, 2)); // back
    q(P(i, 1), P(i + 1, 1), P(i + 1, 3), P(i, 3)); // top, the live edge
    q(P(i, 0), P(i, 2), P(i + 1, 2), P(i + 1, 0)); // bottom
  }
  indices.push(P(0, 0), P(0, 1), P(0, 3), P(0, 0), P(0, 3), P(0, 2));
  indices.push(P(n, 0), P(n, 2), P(n, 3), P(n, 0), P(n, 3), P(n, 1));
  return { name, look: "walnut", positions, indices };
}

test("a live edge is marked from the model's own name, never guessed: Fusion's slabs say it, a plain slab does not", () => {
  assert.equal(liveEdgeOf("Live-Edge Black Walnut Slab 1-3/4 - Headboard (live edge top 46.8-49.3)"), "top");
  assert.equal(liveEdgeOf("Live-Edge Black Walnut Slab 1-3/4 - Footboard (live edge top 32.2-34.3)"), "top");
  assert.equal(liveEdgeOf("Walnut slab, live edge bottom"), "bottom");
  // A live edge that names no side: both long edges (a table top).
  assert.equal(liveEdgeOf("Live Edge Walnut Top 2"), "long");
  assert.equal(liveEdgeOf("Black Walnut Slab 1-3/4"), null);
  assert.equal(liveEdgeOf("Walnut panel, straight edge"), null);

  const src: FusionExport = { document: "t", units: "inches", bodies: [
    { ...wavySlab("", [3, 77], [84, 86], 28, 47), name: "Live-Edge Black Walnut Slab 1-3/4 - Headboard (live edge top 46.8-49.3)", component: "Bed - Headboard:1", appearance: "Gerarden Black Walnut - Clear Satin" },
    { ...boxMesh("", "", [-1, 83, 0], [3, 87, 51]), name: "4x4 Post L", component: "Bed - Headboard:1", appearance: "Gerarden HRPO - Permalac Satin" },
  ] };
  const c = convertFusion(src, "foot", HOUSE);
  assert.deepEqual(c.meshes.map((m) => m.extras ?? null), [{ liveEdge: "top" }, null]);
  // The mark rides in the GLB on the slab's node, where Blender reads it as the object's own property.
  const j = readGlbJson(meshGlb(c.meshes, "t", LOOKS));
  assert.deepEqual(j.nodes!.filter((n) => n.mesh !== undefined).map((n) => (n as { extras?: unknown }).extras ?? null), [{ liveEdge: "top" }, null]);
});

test("the mattress (an option, off by default) is the bed's own mattress size, 10 in thick, centred on the slats and sitting on them", () => {
  assert.equal(MATTRESS_THICK, 10, "Fusion's reference mattress (REF Mattress 76x80x10, Client Z v4)");
  for (const [k, w, l] of [["queen", 60, 80], ["king", 76, 80]] as const) {
    const d = codey(k), m = mattressBox(d);
    assert.ok(close([m.max[0] - m.min[0], m.max[1] - m.min[1], m.max[2] - m.min[2]], [w, l, 10]), `${k}: ${JSON.stringify(m)}`);
    const slats = buildDesign(d).parts.filter(isSolid).filter((p) => p.role.startsWith("slat."));
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, top = -Infinity;
    for (const p of slats) {
      const g = mesh(p);
      for (let i = 0; i < g.positions.length; i += 3) {
        x0 = Math.min(x0, g.positions[i]!); x1 = Math.max(x1, g.positions[i]!);
        y0 = Math.min(y0, g.positions[i + 1]!); y1 = Math.max(y1, g.positions[i + 1]!);
        top = Math.max(top, g.positions[i + 2]!);
      }
    }
    assert.ok(slats.length >= 2, "the bed has slats");
    assert.ok(Math.abs(m.min[2] - top) < 1e-9, `${k}: the mattress sits on the slats (beds: bottom of the mattress flush with the rail top)`);
    assert.ok(Math.abs((m.min[0] + m.max[0]) / 2 - (x0 + x1) / 2) < 1e-9 && Math.abs((m.min[1] + m.max[1]) / 2 - (y0 + y1) / 2) < 1e-9, `${k}: centred on the slats`);
  }
  assert.throws(() => mattressBox({ ...codey("king"), template: "case.console@1" }), /a mattress goes on a bed/);
});

test("the mattress is never in a Staged render (R27 to R29: no props), and a model that states no mattress cannot have one: refused before Blender starts", async () => {
  const out = path.join(os.tmpdir(), "ivaldi-never-written-mattress.png");
  await assert.rejects(renderDesign(codey("king"), { view: "iso-right", out, preset: "staged", mattress: true }), /Staged renders have no props \(R27 to R29\)/);
  const bytes = meshGlb([boxMesh("post", "raw", [0, 0, 0], [4, 4, 40])], "t", LOOKS, { customer: "T", item: "X", version: "v1" });
  await assert.rejects(renderGlb(bytes, { view: "front", out, mattress: true }), /states no mattress/);
  assert.ok(!fs.existsSync(out));
  // Fusion's reference mattress is not rendered as a body, but its box is kept for the option.
  const src: FusionExport = { document: "t", units: "inches", bodies: [
    { ...boxMesh("", "", [-1, -2, 0], [81, 87, 18]), name: "Frame", component: "Bed - Rails:1", appearance: "Gerarden HRPO - Permalac Satin" },
    { ...boxMesh("", "", [2, 2.5, 18], [78, 82.5, 28]), name: "REF Mattress 76x80x10", component: "Bed - Mattress (ref):1", appearance: "Fabric (White)" },
  ] };
  const c = convertFusion(src, "foot", HOUSE);
  assert.equal(c.meshes.length, 1, "the mattress is not a body in the GLB");
  // Turned 180 degrees into our frame with the rest of the bed.
  assert.ok(c.mattress && close(c.mattress.min, [3, 4.5, 18]) && close(c.mattress.max, [79, 84.5, 28]), JSON.stringify(c.mattress));
  // tools/render.ts refuses it too, in plain words.
  const run = spawnSync(process.execPath, [path.join(ROOT, "tools/render.ts"), path.join(ROOT, "goldens/beds/codey-king-v1r2.design.json"), "--preset", "staged", "--mattress"], { cwd: ROOT, encoding: "utf8", timeout: 60000 });
  assert.equal(run.status, 2, run.stderr);
  assert.match(run.stderr, /Staged renders have no props/);
});

/** Mean colour of the pixels round a model point (a square `r` px each way). */
function around(img: Image, cam: ReturnType<typeof viewCamera>, p: Vec3, r = 2) {
  const [u, v] = project(cam, p, ASPECT);
  const cx = Math.floor((u + 1) / 2 * img.width), cy = Math.floor((1 - v) / 2 * img.height);
  let R = 0, G = 0, B = 0, A = 0, n = 0;
  for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
    const i = (y * img.width + x) * img.channels;
    R += img.data[i]!; G += img.data[i + 1]!; B += img.data[i + 2]!; A += img.channels === 4 ? img.data[i + 3]! : 255; n++;
  }
  return { rgb: [R / n, G / n, B / n] as [number, number, number], alpha: A / n };
}

test("a real render with the mattress on: a plain soft white block on the slats, reported as such", { timeout: 540000 }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-mattress-test-"));
  const out = path.join(dir, "mattress.png");
  try {
    const d = codey("king");
    const r = await renderDesign(d, { signal: t.signal, view: "iso-right", out, width: 480, samples: 12, mattress: true });
    assert.deepEqual(r.mattress, [76, 80, 10]);
    const img = readPng(fs.readFileSync(out));
    const m = mattressBox(d);
    const cam = viewCamera(framingBox(designBounds(d)), "iso-right", "back", ASPECT);
    // The middle of its top, and a point a quarter in from each corner: white
    // (light and neutral), opaque, where the slats would show without it.
    const cx = (m.min[0] + m.max[0]) / 2, cy = (m.min[1] + m.max[1]) / 2;
    for (const [x, y] of [[cx, cy], [m.min[0] + 19, m.min[1] + 20], [m.max[0] - 19, m.max[1] - 20]] as const) {
      const p = around(img, cam, [x, y, m.max[2]]);
      const [, sat] = hueSat(...p.rgb);
      assert.ok(p.alpha > 250, `opaque at ${x}, ${y}`);
      assert.ok(Math.min(...p.rgb) > 150 && sat < 0.1, `soft white at ${x}, ${y}: ${p.rgb.map(Math.round)}`);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a marked live edge reads as one: darker toward the edge, irregular, still chocolate walnut; an unmarked slab of the same shape has none", { timeout: 540000 }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-live-edge-test-"));
  const out = path.join(dir, "live-edge.png");
  try {
    const frame: Vec3 = [100, 30, 40];
    const live = { ...wavySlab("Live-Edge Black Walnut Slab 1-3/4", [4, 44], [10, 11.75], 8, 30), extras: { liveEdge: "top" } };
    const plain = wavySlab("Black Walnut Slab 1-3/4", [52, 92], [10, 11.75], 8, 30);
    const bytes = meshGlb([live, plain], "live edge test", LOOKS, { customer: "Test", item: "Live edge", version: "v1", side: "front", frame });
    const r = await renderGlb(bytes, { signal: t.signal, view: "front", out, width: 1600, samples: 24 });
    assert.equal(r.liveEdges, 1, "one part has a live edge");
    const img = readPng(fs.readFileSync(out));
    const cam = viewCamera(framingBox(glbBounds(bytes), frame), "front", "front", ASPECT);
    const lum = (c: [number, number, number]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    // Under the edge (0.2 to 0.5 in down, following the wave) and in the
    // middle of the face, along the same stretch of each slab.
    const band = (x0: number, depth: number) => {
      const out: [number, number, number][] = [];
      for (let x = x0 + 3; x <= x0 + 37; x += 0.5) out.push(around(img, cam, [x, 10, waveTop(x, 30) - depth], 1).rgb);
      return out;
    };
    const mean = (cs: [number, number, number][]) => [0, 1, 2].map((k) => cs.reduce((s, c) => s + c[k]!, 0) / cs.length) as [number, number, number];
    const liveEdge = band(4, 0.3), plainEdge = band(52, 0.3), liveMid = band(4, 10), plainMid = band(52, 10);
    const [le, pe, lm, pm] = [liveEdge, plainEdge, liveMid, plainMid].map((b) => lum(mean(b)));
    assert.ok(le! < pe! * 0.8, `the live edge band ${le!.toFixed(1)} is darker than the plain slab's ${pe!.toFixed(1)}`);
    assert.ok(Math.abs(lm! - pm!) < 0.2 * pm!, `the middle of both faces is the same walnut (${lm!.toFixed(1)} vs ${pm!.toFixed(1)})`);
    // Irregular, not a ruled line: the band's darkness varies along the edge.
    const ls = liveEdge.map(lum), m = ls.reduce((a, b) => a + b, 0) / ls.length;
    const sd = Math.sqrt(ls.reduce((a, b) => a + (b - m) ** 2, 0) / ls.length);
    assert.ok(sd > 0.06 * m, `the edge varies along its length (sd ${sd.toFixed(1)} on ${m.toFixed(1)})`);
    // Still walnut: chocolate, not orange (the house hue, a little more room at the bark).
    const [h, sat] = hueSat(...mean(liveEdge));
    const [lh, ls0] = hueSat(...rgb(LOOKS.walnut.color));
    assert.ok(Math.abs(h - lh) <= 8, `edge hue ${h.toFixed(1)} vs house ${lh.toFixed(1)}`);
    assert.ok(sat <= ls0 + 0.03, `edge saturation ${sat.toFixed(2)} vs house ${ls0.toFixed(2)}: never more orange than the walnut`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
