// The explode, worked out once per design and played by the slider or the Explode button (Dave, 9 Dec 2026:
// "work how it does for ... Gorilla Tables"). The rules are docs/explode-rules.md; step 10.2b takes the order and the way
// out from the joints, until then they go by the names the templates give. The piece comes apart in stages, one after the
// other, every assembly straight out the way it would come off:
//   1. the top (and a hutch, slats, a table's subframe) lifts, stacked so nothing above passes through below;
//   2. doors, drawers and their catches come out the customer's front;
//   3. side panels and side rails out to the sides, layer by layer; a headboard back, a footboard out, a backer back,
//      a pedestal out to its end;
//   4. what sits inside (shelves, floors, the interior) lifts out once the top is clear.
// The frame (and anything else) stays put, and so does an assembly with something in its way. Everything moves at one
// speed: the slider and the button run along the distance. Pure numbers, no three.js: the tests run it without a browser.

export type Vec = [number, number, number];
/** min x, y, z, max x, y, z */
export type Box3 = [number, number, number, number, number, number];
/** walls: a tube's four walls, an angle's two legs, each its own box; a part without them is its box. */
export interface Item { id: string; assembly: string; box: Box3; walls?: Box3[] }
/** A part's move: v, straight and at one speed over the slider's window a..b. */
export interface Move { v: Vec; a: number; b: number }
export interface Plan {
  /** The parts that move; a part with none stays put. */
  moves: Map<string, Move>;
  /** Assemblies in the order they come off (the ones that move). */
  order: string[];
  /** Assemblies that would come off but for something in their way. */
  held: string[];
  /** How long the whole run takes, in milliseconds. */
  ms: number;
}

const SPEED = 8; // CAD: inches a second on screen
const GAP = 3; // CAD: inches between pieces on screen, at least
const LONGEST = 12000; // CAD: milliseconds for the whole run; a longer one goes faster, every part by the same amount
const SHORTEST = 250; // CAD: milliseconds for any one move, at least; it wins over LONGEST
const TOUCH = 0.002; // CAD: two faces this near are level, and in a part by no more than this is touching it (geom's PENETRATION_IN)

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
const shift = (b: Box3, [x, y, z]: Vec): Box3 => [b[0] + x, b[1] + y, b[2] + z, b[3] + x, b[4] + y, b[5] + z];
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

const overlaps = (a: Box3, b: Box3, by: number) => [0, 1, 2].every((k) => a[k]! + by < b[k + 3]! && b[k]! + by < a[k + 3]!);
/**
 * The slider value at which two parts first go into each other, or null when they never do; sliding along each other's
 * face is not going in. Each goes straight between the values where either starts or stops, so nothing is stepped over.
 * Two parts whose boxes overlap together can still be clear (a plank inside a tube): then it is wall against wall.
 * shortcut: boxes, not the real shapes. A slanted part can hold back an assembly that would clear it, and two walls whose
 * boxes overlap together are not looked at. Step 10.2b works from the real shapes.
 */
function meet(p: Item, q: Item, mp: Move | undefined, mq: Move | undefined): number | null {
  const pairs = !overlaps(p.box, q.box, TOUCH) ? [[p.box, q.box] as const]
    : (p.walls ?? [p.box]).flatMap((a) => (q.walls ?? [q.box]).filter((b) => !overlaps(a, b, TOUCH)).map((b) => [a, b] as const));
  const stops = [...new Set([0, ...[mp, mq].flatMap((m) => m ? [m.a, m.b] : [])])].sort((x, y) => x - y);
  for (let n = 1; n < stops.length; n++) {
    const a = stops[n - 1]!, b = stops[n]!, pa = explodeAt(mp, a), pb = explodeAt(mp, b), qa = explodeAt(mq, a), qb = explodeAt(mq, b);
    let first = Infinity;
    for (const [pw, qw] of pairs) {
      let from = 0, to = 1; // the share of a..b in which they overlap along x, y and z at once
      for (let k = 0; k < 3; k++) {
        const at = pa[k]! - qa[k]!, go = pb[k]! - qb[k]! - at;
        const lo = qw[k]! - pw[k + 3]! - at + TOUCH, hi = qw[k + 3]! - pw[k]! - at - TOUCH;
        if (Math.abs(go) < 1e-9) { if (lo >= 0 || hi <= 0) to = -1; } // CAD: rounding
        else { from = Math.max(from, Math.min(lo / go, hi / go)); to = Math.min(to, Math.max(lo / go, hi / go)); }
      }
      if (from < to) first = Math.min(first, from);
    }
    if (first < Infinity) return a + first * (b - a);
  }
  return null;
}

/** The assembly that first goes through something, or null. */
function blocked(items: Item[], moves: Map<string, Move>): string | null {
  let first = Infinity, who: string | null = null;
  // Where each part goes in all: most pairs are never near each other.
  const reach = items.map(({ id, box }) => union([box, shift(box, moves.get(id)?.v ?? [0, 0, 0])]));
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const p = items[i]!, q = items[j]!, mp = moves.get(p.id), mq = moves.get(q.id);
    if (mp === mq || !overlaps(reach[i]!, reach[j]!, TOUCH)) continue;
    const t = meet(p, q, mp, mq);
    if (t !== null && t < first) { first = t; who = (mq && t >= mq.a && t < mq.b ? q : p).assembly; }
  }
  return who;
}

/**
 * side: the customer's side ("front": a case or table, its front at Y = 0, so out the front is -Y; "back": a bed,
 * seen from its foot, Y beyond the bed). An assembly that cannot get out straight without going through something stays
 * where it is, and the rest is worked out again round it.
 */
export function planExplode(items: Item[], side: "front" | "back"): Plan {
  const held = new Set<string>();
  for (;;) {
    const plan = lay(items, side, held), stuck = blocked(items, plan.moves);
    if (stuck === null) return { ...plan, held: [...held] };
    held.add(stuck);
  }
}

/** The stages, with the held assemblies staying put. The gap between pieces grows with the piece, 3 to 9 inches. */
function lay(items: Item[], side: "front" | "back", held: Set<string>): Omit<Plan, "held"> {
  const piece = union(items.map((i) => i.box));
  const g = Math.max(GAP, Math.min(9, 0.08 * Math.max(size(piece, 0), size(piece, 1), size(piece, 2))));
  const asm = new Map<string, Item[]>();
  for (const it of items) asm.set(it.assembly, [...(asm.get(it.assembly) ?? []), it]);
  const boxes = new Map([...asm].map(([a, its]) => [a, union(its.map((i) => i.box))]));
  const kinds = new Map([...asm.keys()].map((a) => [a, held.has(a) ? "stay" as const : kindOf(a)]));
  const out = (side === "front" ? -1 : 1);
  /** What moves together: the parts, and where to. */
  const runs: { parts: Item[]; v: Vec; stage: number }[] = [];
  const go = (a: string, v: Vec, parts = asm.get(a)!) => runs.push({ parts, v, stage: STAGE[kinds.get(a)!] });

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
    const v: Vec = [0, 0, floor + g - b[2]];
    go(a, v);
    placed.set(a, shift(b, v));
  }
  for (const [a, k] of kinds) {
    const b = boxes.get(a)!;
    if (k === "front") {
      // Out past its own depth, and past anything lifted into its way (a vanity's interior, in front of a wall unit's doors).
      let t = out * (size(b, 1) + g);
      for (const lb of placed.values()) {
        const moved = shift(b, [0, t, 0]);
        if (!(moved[0] < lb[3] - 0.01 && lb[0] < moved[3] - 0.01 && moved[2] < lb[5] - 0.01 && lb[2] < moved[5] - 0.01)) continue; // not in line
        t = out < 0 ? Math.min(t, lb[1] - g - b[4]) : Math.max(t, lb[4] + g - b[1]);
      }
      go(a, [0, t, 0]);
    }
    else if (k === "back") go(a, [0, -out * (size(b, 1) + g), 0]);
    else if (k === "head") go(a, [0, -(size(b, 1) + g), 0]);
    else if (k === "foot") go(a, [0, size(b, 1) + g, 0]);
    else if (k === "side") {
      const cx = mid(piece, 0), left = asm.get(a)!.filter((i) => mid(i.box, 0) < cx), right = asm.get(a)!.filter((i) => mid(i.box, 0) >= cx);
      if (!left.length || !right.length) { go(a, [(left.length ? -1 : 1) * (size(b, 0) + g), 0, 0]); continue; }
      // Part by part: the parts whose outer faces are level are one layer. The innermost comes out past its own thickness,
      // each one outside it as far again as leaves the same gap between them, so none overtakes another.
      for (const [s, its] of [[-1, left], [1, right]] as const) {
        const outer = (i: Item) => s < 0 ? -i.box[0] : i.box[3], inner = (i: Item) => s < 0 ? -i.box[3] : i.box[0];
        const faces = its.map(outer).sort((x, y) => x - y).filter((f, n, all) => n === 0 || f - all[n - 1]! > TOUCH);
        let last = faces[0]!; // the outer face of the layer before, where it ends up
        for (const [n, face] of faces.entries()) {
          const layer = its.filter((i) => outer(i) >= face && outer(i) < (faces[n + 1] ?? Infinity));
          const t = last + g - Math.min(...layer.map(inner));
          go(a, [s * t, 0, 0], layer);
          last = face + t;
        }
      }
    }
  }

  // One stage after the other, along the distance: a stage is as long as its longest move.
  const long = [0, 1, 2, 3].map((n) => Math.max(0, ...runs.filter((r) => r.stage === n).map((r) => Math.hypot(...r.v))));
  const upTo = (n: number) => long.slice(0, n).reduce((x, y) => x + y, 0), total = upTo(4);
  const moves = new Map<string, Move>();
  for (const { parts, v, stage } of runs) {
    const m = { v, a: upTo(stage) / total, b: (upTo(stage) + Math.hypot(...v)) / total };
    for (const i of parts) moves.set(i.id, m);
  }
  const least = Math.min(...runs.map((r) => Math.hypot(...r.v)));
  const order = [...asm.keys()].filter((a) => kinds.get(a) !== "stay").sort((x, y) => STAGE[kinds.get(x)!] - STAGE[kinds.get(y)!] || boxes.get(y)![5] - boxes.get(x)![5]);
  return { moves, order, ms: Math.max(Math.min(LONGEST, total / SPEED * 1000), SHORTEST * total / least) }; // CAD: milliseconds in a second
}

/** Where a part is at slider value f. */
export function explodeAt(m: Move | undefined, f: number): Vec {
  if (!m || f <= m.a) return [0, 0, 0];
  const k = Math.min(1, (f - m.a) / (m.b - m.a));
  return [m.v[0] * k, m.v[1] * k, m.v[2] * k];
}
