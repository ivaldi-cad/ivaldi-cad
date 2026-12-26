// STL (binary) of a design, for 3D printing and other CAD. The meshes are the 3D view's own; millimetres (what every
// slicer assumes), Z up as in the model. Each triangle carries its own flat normal.
import { isSolid } from "@gerarden-cad/geom";
import type { Part } from "@gerarden-cad/core";
import { meshOf, type Folds } from "./glb.ts";
import { solidMesh, type ShopSolid } from "./solids.ts";

const MM = 25.4;

export function stl(parts: Part[], name: string, modelled: readonly ShopSolid[] = [], folds: Folds = new Map()): Uint8Array {
  const meshes = [...parts.filter(isSolid).map((p) => meshOf(p, folds)), ...modelled.map(solidMesh)];
  const n = meshes.reduce((a, m) => a + m.indices.length / 3, 0);
  const out = new Uint8Array(84 + 50 * n), v = new DataView(out.buffer);
  out.set(new TextEncoder().encode(`${name} (Ivaldi CAD, mm)`.slice(0, 79)));
  v.setUint32(80, n, true);
  let o = 84;
  for (const m of meshes) {
    for (let t = 0; t < m.indices.length; t += 3) {
      const p = [0, 1, 2].map((c) => [0, 1, 2].map((k) => m.positions[m.indices[t + c]! * 3 + k]! * MM));
      const e1 = p[1]!.map((x, k) => x - p[0]![k]!), e2 = p[2]!.map((x, k) => x - p[0]![k]!);
      const c = [e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!];
      const len = Math.hypot(...c) || 1; // shortcut: a zero-area triangle gets a zero normal, slicers ignore it
      c.forEach((x, k) => v.setFloat32(o + 4 * k, x / len, true));
      p.forEach((q, i) => q.forEach((x, k) => v.setFloat32(o + 12 + 12 * i + 4 * k, x, true)));
      o += 50;
    }
  }
  return out;
}
