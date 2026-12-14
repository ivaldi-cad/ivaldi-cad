// The render model of a design: the meshes Blender gets for its parts. Solid
// parts as the 3D view draws them (geom mesh() and look()), and the bought
// parts that show on the piece, as the boxes of their bodies the part model
// places (core ItemBody): the stainless handles (R38), the weld-on hinges, the
// door catches and the drawer boxes. packages/shop glb() writes the solids
// only, for the web; a render shows what is built (8 Dec 2026: the first
// console render had no handles, as none of its bought parts reached Blender).
import { STOCK, type Part } from "@gerarden-cad/core";
import { boughtMeshes, isSolid, look, mesh } from "@gerarden-cad/geom";
import type { Box, Vec3 } from "./framing.ts";
import type { LookMesh } from "./meshglb.ts";

/** How bought parts are shown: one table for every picture, in geom (bought.ts). */
export { BOUGHT_LOOKS } from "@gerarden-cad/geom";

/** The meshes of a design's parts (inches, model frame), and the bought parts the render cannot show, in plain words. */
export function renderMeshes(parts: readonly Part[]): { meshes: LookMesh[]; leftOut: string[] } {
  const meshes: LookMesh[] = [], leftOut: string[] = [];
  for (const p of parts) {
    if (isSolid(p)) {
      const m = mesh(p);
      meshes.push({ name: p.name, group: p.assembly, look: look(p), positions: m.positions, indices: m.indices, extras: { id: p.id, role: p.role, stock: p.stock } });
      continue;
    }
    const b = boughtMeshes([p]);
    leftOut.push(...b.leftOut);
    for (const m of b.meshes) meshes.push({ name: m.name, group: p.assembly, look: m.look, positions: m.positions, indices: m.indices, extras: { id: p.id, role: p.role, stock: p.stock, body: m.what } });
  }
  return { meshes, leftOut };
}

/** The bounds of what a render draws of these parts, inches, model frame. */
export function partsBounds(parts: readonly Part[]): Box {
  const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const m of renderMeshes(parts).meshes) {
    const P = m.positions;
    for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) {
      const v = P[i + k]!;
      if (v < min[k]!) min[k] = v;
      if (v > max[k]!) max[k] = v;
    }
  }
  return { min, max };
}

/** How a panel's boards meet: glued edge to edge (butcher block staves, a bought panel, R79a), else eased planks (R48a). */
export function panelJoint(stockId: string): "glued" | "eased" {
  return /butcher block/i.test(stockId) ? "glued" : "eased";
}

/**
 * The width of one board of a wood panel across its grain, inches, from its
 * stock: 5 in planks (R48a), 1-1/2 in butcher block staves (R79a); 0 for one
 * board with no seams, a slab (a slab stock, as wide as the top). A panel no
 * wider than one board is that board (a case piece's planks are a part each):
 * render.py lays it as one board, seams at its edges.
 */
export function panelBoard(stockId: string): number {
  if (/\bslab\b/i.test(stockId)) return 0;
  const s = STOCK.get(stockId);
  return s && s.kind === "wood" ? Math.max(s.w, 0) : 5;
}
