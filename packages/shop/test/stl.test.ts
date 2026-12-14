// STL out (pain points: exports leave in standard forms; V1 audit "STL and 3MF are missing", 14 Dec 2026): binary STL in
// millimetres, Z up as in the model, one triangle per 50 bytes, with the right normals. For 3D printing and any other CAD.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDesign, SCHEMA, type Design } from "@gerarden-cad/core";
import { isSolid, mesh } from "@gerarden-cad/geom";
import { stl } from "../src/stl.ts";

const rail = { kind: "member", name: "Rail", stock: "tube 1x1 16ga", from: [0, 30, 10], to: [24, 30, 10] };
const d = { schema: SCHEMA, customer: "Shop Stock", job: "Stl", item: "Rail", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [rail] } as unknown as Design;
const { parts } = buildDesign(d);

test("a binary STL: 80 byte header, a triangle count that matches the size, mm, Z up", () => {
  const b = stl(parts, "Rail v1");
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const n = v.getUint32(80, true);
  const want = parts.filter(isSolid).reduce((a, p) => a + mesh(p).indices.length / 3, 0);
  assert.ok(n > 0);
  assert.equal(n, want);
  assert.equal(b.length, 84 + 50 * n);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let t = 0; t < n; t++) for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) {
    const x = v.getFloat32(84 + 50 * t + 12 + 12 * c + 4 * k, true);
    lo[k] = Math.min(lo[k]!, x); hi[k] = Math.max(hi[k]!, x);
  }
  assert.ok(Math.abs(hi[0]! - lo[0]! - 24 * 25.4) < 0.01, "24 in long, in mm");
  assert.ok(Math.abs(lo[2]! - 9.5 * 25.4) < 0.5 && hi[2]! < 10.6 * 25.4, "height kept: Z is up");
});

test("every normal is a unit vector", () => {
  const b = stl(parts, "x");
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const n = v.getUint32(80, true);
  for (let t = 0; t < n; t++) {
    const o = 84 + 50 * t, nm = [0, 1, 2].map((k) => v.getFloat32(o + 4 * k, true));
    assert.ok(Math.abs(Math.hypot(...nm) - 1) < 1e-4, "unit length");
  }
});
