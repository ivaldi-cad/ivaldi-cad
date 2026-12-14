// The bought parts that show on a piece, as the pictures draw them: the boxes of
// the bodies the part model places (core ItemBody) in a house look. One table
// for every picture, so the Blender render (packages/render) and the shop
// drawing's cover (packages/drawings) cannot disagree: 8 Dec 2026 the first
// console render had no handles; 9 Dec the cover picture had none either.
import type { Part } from "@gerarden-cad/core/part";
import { look, type HouseLook } from "./look.ts";

/**
 * How each bought part with bodies is shown, by its stock: a house look, or
 * "part" for the part's own finish (look()). A bought part not listed here is
 * left out of the picture and named (leftOut), never drawn as something it is
 * not (door glass is not steel).
 */
export const BOUGHT_LOOKS: Readonly<Record<string, { look: HouseLook | "part"; why: string }>> = {
  "handle stainless": { look: "stainless", why: "R38: brushed stainless handles, the Fusion appearance the house look comes from" },
  "hinge 80mm": { look: "part", why: "the weld-on bullet hinge, in its part's finish" },
  "magnet bolt": { look: "part", why: "the door catch magnet on its bolt, in its part's finish" },
  "caster weibida 3": { look: "black-matte", why: "R56: a caster on black polyurethane wheels, drawn as its envelope under its mount plate" },
  "drawer box": { look: "pine", why: "maple dovetail boxes; no maple house look, so the pale house wood, as fusion.ts maps Fusion's maple boxes" },
};

// A box's 12 triangles, outward, over corners numbered x + 2y + 4z (0 low, 1 high).
export const BOX_TRIS = [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5];

export interface BoughtMesh {
  part: Part; name: string; what: string; look: HouseLook;
  positions: number[]; indices: number[];
}

/** Each shown body of the bought parts (inches, model frame), and the bought parts with bodies that no picture can show, in plain words. */
export function boughtMeshes(parts: readonly Part[]): { meshes: BoughtMesh[]; leftOut: string[] } {
  const meshes: BoughtMesh[] = [], leftOut: string[] = [];
  for (const p of parts) {
    if (p.shape !== "item" || !p.bodies?.length) continue;
    const how = BOUGHT_LOOKS[p.stock];
    if (!how) {
      leftOut.push(`${p.name} (${p.role}, ${p.stock}): the render has no house look for it, so it is left out of the picture`);
      continue;
    }
    const l = how.look === "part" ? look(p) : how.look;
    for (const b of p.bodies) {
      const [x0, x1, y0, y1, z0, z1] = b.box;
      const positions = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0]);
      meshes.push({ part: p, name: b.name, what: b.what, look: l, positions, indices: BOX_TRIS });
    }
  }
  return { meshes, leftOut };
}
