// The explode, worked out once per design and played by the slider or the Explode button (Dave, 9 Dec 2026:
// "work how it does for ... Gorilla Tables"). As there, the piece comes apart in stages, each eased over its own
// window of the slider, every assembly straight out the way it would come off:
//   1. the top (and a hutch, slats, a table's subframe) lifts, stacked so nothing above passes through below;
//   2. doors, drawers and their catches come out the customer's front;
//   3. side panels and side rails out to the sides, part by part; a headboard back, a footboard out, a backer back,
//      a pedestal out to its end;
//   4. what sits inside (shelves, floors, the interior) lifts out once the top is clear.
// The frame (and anything else) stays put. Then, in the last fifth, every part spreads a little from the middle of
// its assembly, so at 100% every part is laid out. Pure numbers, no three.js: the tests run it without a browser.

export type Vec = [number, number, number];
/** min x, y, z, max x, y, z */
export type Box3 = [number, number, number, number, number, number];
export interface Item { id: string; assembly: string; box: Box3 }
/** One stage of a part's move: v, eased in over the slider's window a..b (spread: the last fan-out, not along an axis). */
export interface Move { v: Vec; a: number; b: number; spread?: boolean }
export interface Plan {
  moves: Map<string, Move[]>;
  /** Assemblies in the order they come off (the ones that move). */
  order: string[];
  /** The slider value by which every assembly is out (the spread comes after). */
  assemblyDone: number;
  /** Assemblies that come apart part by part (side panels, side rails). */
  split: Set<string>;
}

export function boxOf(positions: ArrayLike<number>): Box3 {
  const b: Box3 = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) for (let k = 0; k < 3; k++) {
    const v = positions[i + k]!;
    if (v < b[k]!) b[k] = v;
    if (v > b[k + 3]!) b[k + 3] = v;
  }
  return b;
}
const union = (bs: Box3[]): Box3 => bs.reduce<Box3>((u, b) => [Math.min(u[0], b[0]), Math.min(u[1], b[1]), Math.min(u[2], b[2]), Math.max(u[3], b[3]), Math.max(u[4], b[4]), Math.max(u[5], b[5])], [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
const mid = (b: Box3, k: number) => (b[k]! + b[k + 3]!) / 2;
const size = (b: Box3, k: number) => b[k + 3]! - b[k]!;
const xyOverlap = (a: Box3, b: Box3) => a[0] < b[3] - 0.01 && b[0] < a[3] - 0.01 && a[1] < b[4] - 0.01 && b[1] < a[4] - 0.01;

type Kind = "up" | "front" | "back" | "head" | "foot" | "side" | "inside" | "stay";
/** How an assembly comes off, by the names the templates give (consistent across beds, cases and tables). */
function kindOf(name: string): Kind {
  if (/^Top$|Hutch|Slats|Spine|Subframe|Crown/i.test(name)) return "up";
  if (/Door|Drawer|Catch/i.test(name)) return "front";
  if (/Headboard/i.test(name)) return "head";
  if (/Footboard/i.test(name)) return "foot";
  if (/Backer|Back Panel/i.test(name)) return "back";
  if (/Side|Pedestal|End Panel/i.test(name)) return "side";
  if (/Interior|Shel|Floor|Divider/i.test(name)) return "inside";
  return "stay";
}
const STAGE: Record<Kind, number> = { up: 0, front: 1, side: 2, head: 2, foot: 2, back: 2, inside: 3, stay: -1 };

/**
 * side: the customer's side ("front": a case or table, its front at Y = 0, so out the front is -Y; "back": a bed,
 * seen from its foot, Y beyond the bed). The gap between pieces grows with the piece, 3 to 9 inches.
 */
export function planExplode(items: Item[], side: "front" | "back"): Plan {
  const piece = union(items.map((i) => i.box));
  const g = Math.max(3, Math.min(9, 0.08 * Math.max(size(piece, 0), size(piece, 1), size(piece, 2))));
  const asm = new Map<string, Item[]>();
  for (const it of items) asm.set(it.assembly, [...(asm.get(it.assembly) ?? []), it]);
  const boxes = new Map([...asm].map(([a, its]) => [a, union(its.map((i) => i.box))]));
  const kinds = new Map([...asm.keys()].map((a) => [a, kindOf(a)]));
  const out = (side === "front" ? -1 : 1);
  const travel = new Map<string, Vec>();      // assembly moves (not split)
  const partTravel = new Map<string, Vec>();  // split assemblies: per part
  const split = new Set<string>();

  // Lifts: inside and up assemblies, lowest first, each set down clear above whatever stays under it (and the ones already lifted).
  // A top lifts before the doors come out, so it also clears the way they come out: a vanity's top stays above the mirror
  // doors of a wall unit behind it as they come out over the vanity.
  const lifts = [...asm.keys()].filter((a) => kinds.get(a) === "up" || kinds.get(a) === "inside").sort((a, b) => boxes.get(a)![2] - boxes.get(b)![2]);
  const swept = (ob: Box3): Box3 => out < 0 ? [ob[0], -Infinity, ob[2], ob[3], ob[4], ob[5]] : [ob[0], ob[1], ob[2], ob[3], Infinity, ob[5]];
  const placed = new Map<string, Box3>();
  for (const a of lifts) {
    const b = boxes.get(a)!;
    let floor = b[2];
    for (const [o, ob] of boxes) {
      if (lifts.includes(o)) continue;
      if (xyOverlap(b, ob)) floor = Math.max(floor, ob[5]);
      else if (kinds.get(a) === "up" && kinds.get(o) === "front" && xyOverlap(b, swept(ob))) floor = Math.max(floor, ob[5]);
    }
    for (const pb of placed.values()) if (xyOverlap(b, pb)) floor = Math.max(floor, pb[5]);
    const dz = floor + g - b[2];
    travel.set(a, [0, 0, dz]);
    placed.set(a, [b[0], b[1], b[2] + dz, b[3], b[4], b[5] + dz]);
  }
  for (const [a, k] of kinds) {
    const b = boxes.get(a)!;
    if (k === "front") {
      // Out past its own depth, and past anything lifted into its way (a vanity's interior, in front of a wall unit's doors).
      let t = out * (size(b, 1) + g);
      for (const lb of placed.values()) {
        const moved: Box3 = [b[0], b[1] + t, b[2], b[3], b[4] + t, b[5]];
        if (!(moved[0] < lb[3] - 0.01 && lb[0] < moved[3] - 0.01 && moved[2] < lb[5] - 0.01 && lb[2] < moved[5] - 0.01)) continue; // not in line
        t = out < 0 ? Math.min(t, lb[1] - g - b[4]) : Math.max(t, lb[4] + g - b[1]);
      }
      travel.set(a, [0, t, 0]);
    }
    else if (k === "back") travel.set(a, [0, -out * (size(b, 1) + g), 0]);
    else if (k === "head") travel.set(a, [0, -(size(b, 1) + g), 0]);
    else if (k === "foot") travel.set(a, [0, size(b, 1) + g, 0]);
    else if (k === "side") {
      const its = asm.get(a)!, cx = mid(piece, 0);
      const both = its.some((i) => mid(i.box, 0) < cx) && its.some((i) => mid(i.box, 0) > cx);
      if (both) {
        split.add(a);
        for (const i of its) { const s = mid(i.box, 0) < cx ? -1 : 1; partTravel.set(i.id, [s * (size(i.box, 0) + g), 0, 0]); }
      } else travel.set(a, [(mid(b, 0) < cx ? -1 : 1) * (size(b, 0) + g), 0, 0]);
    }
  }

  // Stage windows over the first 80% of the slider, each overlapping the next a little.
  const stages = [...new Set([...kinds.values()].map((k) => STAGE[k]).filter((s) => s >= 0))].sort((x, y) => x - y);
  const DONE = 0.8, n = Math.max(1, stages.length), w = DONE / n;
  const win = (k: Kind): [number, number] => { const i = stages.indexOf(STAGE[k]); return [i * w, Math.min(DONE, (i + 1) * w + 0.04)]; };
  const order = [...asm.keys()].filter((a) => kinds.get(a) !== "stay").sort((x, y) => STAGE[kinds.get(x)!] - STAGE[kinds.get(y)!] || boxes.get(y)![5] - boxes.get(x)![5]);

  const moves = new Map<string, Move[]>();
  for (const [a, its] of asm) {
    const k = kinds.get(a)!, ab = boxes.get(a)!;
    for (const i of its) {
      const mv: Move[] = [];
      const v = split.has(a) ? partTravel.get(i.id) : travel.get(a);
      if (v && k !== "stay") { const [s, e] = win(k); mv.push({ v, a: s, b: e }); }
      // The last fan-out: each part a little away from the middle of its assembly.
      const sp: Vec = [0, 1, 2].map((d) => (mid(i.box, d) - mid(ab, d)) * 0.3) as Vec;
      if (sp.some((x) => Math.abs(x) > 1e-9)) mv.push({ v: sp, a: DONE, b: 1, spread: true });
      moves.set(i.id, mv);
    }
  }
  return { moves, order, assemblyDone: DONE, split };
}

/** Where a part is at slider value f: every stage it takes part in, each eased in and out over its own window. */
export function explodeAt(moves: Move[], f: number): Vec {
  const o: Vec = [0, 0, 0];
  for (const m of moves) {
    const k = Math.max(0, Math.min(1, (f - m.a) / (m.b - m.a)));
    if (k > 0) { const e = k * k * (3 - 2 * k); o[0] += m.v[0] * e; o[1] += m.v[1] * e; o[2] += m.v[2] * e; }
  }
  return o;
}
