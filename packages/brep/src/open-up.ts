// "Open up" a template part (V1.md, next-generation part 3): the part as an editable feature list. A part's solid IS
// this list built (solid.ts calls runFeatures on it), so a template and a free model share one history: open a piece,
// change an early step, and the rest rebuilds. Dimensions are the part's own, in inches, placed by its frame.
import { cross, stock, type Vec3 } from "@gerarden-cad/core";
import { endPlanes, notchBoxes, type Solid } from "@gerarden-cad/geom";
import type { Feature, PlaneSpec, Profile, Region } from "./features.ts";

const BIG = 1000;
const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
const rot = (p: Solid, n: Vec3): Vec3 => {
  const z = cross(p.place.x, p.place.y);
  return [0, 1, 2].map((i) => n[0] * p.place.x[i]! + n[1] * p.place.y[i]! + n[2] * z[i]!) as unknown as Vec3;
};
const poly = (...p: [number, number][]): Profile => ({ polygon: p });
const box = (x0: number, y0: number, x1: number, y1: number): Profile => ({ rect: [x0, y0, x1, y1] });

/** One part as a feature list: its shape pushed out first, then each hole, notch and end cut as a step of its own. */
export function openUp(p: Solid): Feature[] {
  const s = stock(p.stock);
  const { o, x: X, y: Y } = p.place;
  const Z = cross(X, Y);
  const cut = (plane: PlaneSpec, region: Region, depth: number): Feature => ({ op: "extrude", plane, region, depth, mode: "cut" });

  if (p.shape === "linear") {
    // Section in local (y, z), drawn on the plane at the part's start, pushed along +x.
    let outer: Profile, holes: Profile[] = [];
    if (s.kind === "tube") { outer = box(0, 0, s.w, s.h); holes = [box(s.wall, s.wall, s.w - s.wall, s.h - s.wall)]; }
    else if (s.kind === "angle") outer = poly([0, 0], [s.a, 0], [s.a, s.t], [s.t, s.t], [s.t, s.b], [0, s.b]);
    else if (s.kind === "channel") outer = poly([0, 0], [s.w, 0], [s.w, s.h], [s.w - s.t, s.h], [s.w - s.t, s.t], [s.t, s.t], [s.t, s.h], [0, s.h]);
    else if (s.kind === "strap") outer = box(0, 0, s.w, s.t);
    else throw new Error(`${p.name}: linear part on ${s.kind} stock`);
    const list: Feature[] = [{ op: "extrude", plane: { origin: o, x: Y, normal: X }, region: { outer, holes }, depth: p.length, mode: "new" }];
    // Each 45: remove the half-space beyond its cut plane.
    for (const pl of endPlanes(p)) {
      const n = rot(p, pl.n);
      const at = add(o, n, pl.d);
      const u = Math.abs(n[2]) < 0.9 ? cross(n, [0, 0, 1]) : cross(n, [1, 0, 0]);
      list.push(cut({ origin: at, x: u, normal: n }, { outer: box(-BIG, -BIG, BIG, BIG) }, BIG));
    }
    // Each notch: remove its local box (the same box the screen pieces leave out, packages/geom).
    for (const [x0, x1, y0, y1, z0, z1] of notchBoxes(p)) {
      list.push(cut({ origin: add(add(add(o, X, x0!), Y, y0!), Z, z0!), x: X, normal: Z }, { outer: box(0, 0, x1! - x0!, y1! - y0!) }, z1! - z0!));
    }
    return list;
  }

  const face: PlaneSpec = { origin: o, x: X, normal: Z };
  if (p.shape === "sheet") {
    if (s.kind !== "sheet") throw new Error(`${p.name}: sheet part on ${s.kind} stock`);
    // A shaped sheet, or a strip formed to a shape (its finished outline, depth deep).
    const shaped = p.formed ? { outline: p.formed.outline, t: p.formed.depth } : p.outline ? { outline: p.outline, t: s.t } : null;
    if (shaped) {
      const holes: Profile[] = shaped.outline.holes.map((h) => ({ loop: h }));
      // A drawn plate's shaped outline (END-RESULT B9) keeps its round holes and slots as holes and slots.
      if (!p.formed) {
        for (const h of p.holes) holes.push({ circle: { x: h.x, y: h.y, r: h.d / 2 } });
        for (const q of p.slots ?? []) holes.push({ slot: q });
      }
      return [{ op: "extrude", plane: face, region: { outer: { loop: shaped.outline.outer }, holes }, depth: shaped.t, mode: "new" }];
    }
    const holes: Profile[] = [];
    for (const h of p.holes) holes.push({ circle: { x: h.x, y: h.y, r: h.d / 2 } });
    for (const n of p.notches) holes.push({ circle: { x: n.x, y: n.y, r: n.r } });
    // A rounded slot (a backer's cable slot, Client A 15), centred where it is cut.
    for (const q of p.slots ?? []) holes.push({ slot: q });
    const outer: Profile = p.r > 0 ? { slot: { x: p.w / 2, y: p.h / 2, w: p.w, h: p.h, r: p.r } } : box(0, 0, p.w, p.h);
    return [{ op: "extrude", plane: face, region: { outer, holes }, depth: s.t, mode: "new" }];
  }
  if (s.kind !== "wood") throw new Error(`${p.name}: wood part on ${s.kind} stock`);
  const [w, h] = p.shape === "board" ? [p.length, s.w] : [p.w, p.h];
  return [{ op: "extrude", plane: face, region: { outer: box(0, 0, w, h) }, depth: s.t, mode: "new" }];
}
