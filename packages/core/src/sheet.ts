// Sheet metal flanges on a rectangular plate (WORKLIST F2: D1 flange, D2 reliefs and corners). Pure arithmetic from a
// bend row (bend.ts), safe in a browser. Sizes are outside sizes: the plate is its outside rectangle and a flange's
// height is its leg from the plate's outside face to the leg's end, measured to the virtual sharp (the same legs
// calibrateFromTestBend uses). Angles are degrees from flat. "up" bends toward the side the thickness grows to (+z).
import { bendAllowance, bendDeduction, outsideSetback, type BendRow } from "./bend.ts";
import { Refusal } from "./refusal.ts";

export type Edge = "bottom" | "right" | "top" | "left";
export interface Flange { readonly edge: Edge; readonly height: number; readonly angle: number; readonly way: "up" | "down"; readonly from?: number; readonly to?: number }
export interface Plate { readonly w: number; readonly h: number }
export type SheetBox = readonly [number, number, number, number, number, number]; // x0 x1 y0 y1 z0 z1

export const EDGES: readonly Edge[] = ["bottom", "right", "top", "left"]; // counter-clockwise, each starting at a corner
const MAX_ANGLE = 135; // CAD: a hem (180) is a later tool; past 135 a bend is a different job

/** Plate point for a point `s` along an edge (travelling counter-clockwise) and `n` out from it. */
export function edgePoint(p: Plate, e: Edge, s: number, n: number): readonly [number, number] {
  switch (e) {
    case "bottom": return [s, -n];
    case "right": return [p.w + n, s];
    case "top": return [p.w - s, p.h + n];
    case "left": return [-n, p.h - s];
  }
}
export const edgeLength = (p: Plate, e: Edge): number => (e === "bottom" || e === "top" ? p.w : p.h);

/** One flange worked out: where it runs along its edge and the numbers its bend needs. */
export interface FlangeGeom {
  readonly flange: Flange;
  /** Run along the edge, from `a` to `b` (the flange may stop short of an end, or of a corner relief). */
  readonly a: number; readonly b: number;
  readonly setback: number; readonly allowance: number; readonly deduction: number;
  /** How far the flat reaches past the plate's edge: height less the bend deduction. */
  readonly grow: number;
  /** How far inside the edge the bend's neutral line sits (setback less half the allowance). */
  readonly d: number;
  readonly relief: boolean;
}
export interface Corner { readonly after: Edge; readonly cs: number; readonly cn: number; readonly r: number }
export interface SheetGeom { readonly row: BendRow; readonly plate: Plate; readonly flanges: readonly FlangeGeom[]; readonly corners: readonly Corner[] }

const fin = (x: unknown, what: string): number => { if (typeof x !== "number" || !Number.isFinite(x)) throw new Refusal(`${what} must be a number.`); return x; };

/** A least distance as a message says it: four places, rounded up, so the number read is never itself refused. */
function up(v: number): number {
  let k = Math.ceil(v * 1e4); // CAD: four decimals
  if (k / 1e4 < v) k++; // CAD: four decimals
  return k / 1e4; // CAD: four decimals
}

/** Works out every flange of a plate, or refuses in plain words. */
export function sheetGeom(row: BendRow, plate: Plate, flanges: readonly Flange[]): SheetGeom {
  if (!(fin(plate.w, "The plate's width") > 0 && fin(plate.h, "The plate's height") > 0)) throw new Refusal("A plate with flanges needs a width and a height above 0.");
  const rel = row.t; // bend relief width: the thickness, the usual practice
  const seen = new Set<Edge>();
  const raw = flanges.map((f) => {
    if (!EDGES.includes(f.edge)) throw new Refusal(`A flange goes on the bottom, right, top or left edge, not "${String(f.edge)}".`);
    if (seen.has(f.edge)) throw new Refusal(`The ${f.edge} edge already has a flange; an edge holds one.`);
    seen.add(f.edge);
    const who = `The ${f.edge} flange`;
    const angle = fin(f.angle, `${who}'s angle`), height = fin(f.height, `${who}'s height`);
    if (!(angle >= 1 && angle <= MAX_ANGLE)) throw new Refusal(`${who}'s angle must be 1 to ${MAX_ANGLE} degrees, not ${angle}.`);
    if (f.way !== "up" && f.way !== "down") throw new Refusal(`${who} bends "up" or "down".`);
    const setback = outsideSetback(row, angle), allowance = bendAllowance(row, angle), deduction = bendDeduction(row, angle);
    if (!(height > setback)) throw new Refusal(`${who} is ${height} in high, which does not clear its own bend: it must be over ${up(setback)} in.`); // CAD: geometry index and bound arithmetic, no shop numbers
    const from = fin(f.from ?? 0, `${who}'s "from"`), to = fin(f.to ?? 0, `${who}'s "to"`);
    const len = edgeLength(plate, f.edge);
    if (from < 0 || to < 0 || from + to >= len) throw new Refusal(`${who} would be shorter than 0: it stops ${from} and ${to} in short of an edge ${len} in long.`);
    for (const [end, v] of [["from", from], ["to", to]] as const) if (v > 0 && v < rel) throw new Refusal(`${who} stops ${v} in short at its "${end}" end, which is less than the ${up(rel)} in bend relief that needs: stop 0 or at least ${up(rel)} in short.`); // CAD: geometry index and bound arithmetic, no shop numbers
    const grow = height - deduction;
    if (!(grow > 0)) throw new Refusal(`${who} is ${height} in high but its bend uses ${+deduction.toFixed(4)} in of it, so the flat would not reach past the plate's edge: make it taller.`); // CAD: geometry index and bound arithmetic, no shop numbers
    const across = f.edge === "bottom" || f.edge === "top" ? plate.h : plate.w;
    if ((from > 0 || to > 0) && setback + rel >= across) throw new Refusal(`${who} stops short, and its bend relief reaches ${up(setback + rel)} in into a plate only ${across} in across: make the flange full length or the plate wider.`); // CAD: geometry index and bound arithmetic, no shop numbers
    return { flange: f, a: from, b: len - to, setback, allowance, deduction, grow, d: setback - allowance / 2, relief: from > 0 || to > 0 };
  });
  // A corner where two flanges both run to it gets a round relief where their bend lines cross; each flange then starts
  // beyond the relief's far edge. shortcut: round relief only, the other corner kinds (square, tear, closed) come later.
  const L = (e: Edge) => edgeLength(plate, e);
  // Across the plate, each flange's bend needs its setback and a relief's width, and so does the opposite flange's: a plate narrower than both would leave a bend off the stock or a relief through the opposite bend.
  for (const g of raw) {
    const e = g.flange.edge, o = raw.find((x) => x.flange.edge === EDGES[(EDGES.indexOf(e) + 2) % 4]); // CAD: geometry index and bound arithmetic, no shop numbers
    const across = e === "bottom" || e === "top" ? plate.h : plate.w;
    const need = g.setback + (g.relief ? rel : 0) + (o ? o.setback + (o.relief ? rel : 0) : 0); // a relief's width counts only for a flange that has reliefs
    // shortcut: on a plate under about a quarter inch across, a corner relief arc can still meet a partial flange's slot; refuse such plates by eye, check the arcs against the slots if thin parts matter.
    if (need >= across) throw new Refusal(`The ${e} flange${o ? ` and the ${o.flange.edge} flange` : ""} need a plate over ${up(need)} in across for their bends and reliefs, and this one is ${across} in.`); // CAD: geometry index and bound arithmetic, no shop numbers
  }
  const rr = row.inside_r + row.t;
  // How far a flange must stop from a corner to clear the one that runs to it: that bend and its relief, or as far as a lip past 90 degrees leans back.
  const clear = (run: Raw) => up(Math.max(run.setback + rel, leans({ row, plate, flanges: [run], corners: [] }, run)));
  // Whether stopping that far short at that end leaves any flange.
  const fits = (s: Raw, run: Raw, end: "from" | "to") => clear(run) + (s.flange[end === "to" ? "from" : "to"] ?? 0) < edgeLength(plate, s.flange.edge);
  EDGES.forEach((e, i) => {
    const p = raw.find((g) => g.flange.edge === e), q = raw.find((g) => g.flange.edge === EDGES[(i + 1) % 4]); // CAD: geometry index and bound arithmetic, no shop numbers
    if (!p || !q) return;
    // The typed stop: the run's end worked back from the edge's length can read a hair under it.
    const pShort = Math.max(L(e) - p.b, p.flange.to ?? 0), qShort = q.a;
    // Both stop short of the same corner: their relief slots must not cross (each slot is one relief wide, a setback and a relief deep).
    if (pShort > 0 && qShort > 0 && pShort - rel < q.setback + rel && qShort - rel < p.setback + rel) throw new Refusal(`The ${e} and ${q.flange.edge} flanges both stop short of their shared corner (${+pShort.toFixed(4)} and ${+qShort.toFixed(4)} in) and their bend reliefs would cross: stop one of them further back, or run one to the corner.`); // CAD: geometry index and bound arithmetic, no shop numbers
    for (const [stop, run, short, name] of [[p, q, pShort, "end"], [q, p, qShort, "start"]] as const) {
      if (short > 0 && (name === "end" ? q.a === 0 : p.b === L(e)) && short < run.setback + rel) {
        throw new Refusal(`The ${stop.flange.edge} flange stops ${+short.toFixed(4)} in short of a corner where the ${run.flange.edge} flange runs full, but that bend starts ${+run.setback.toFixed(4)} in in and needs ${+rel.toFixed(4)} in relief: ${fits(stop, run, name === "end" ? "to" : "from") ? `stop at least ${clear(run)} in short at its "${name === "end" ? "to" : "from"}" end` : `the edge is too short to stop far enough, so run it to the corner or make the ${run.flange.edge} flange 90 degrees or less, or lower`}.`); // CAD: geometry index and bound arithmetic, no shop numbers
      }
    }
    if ((pShort > 0 || qShort > 0) && clash({ row, plate, flanges: [p, q], corners: [] }, p, q)) {
      const [stop, run, end] = pShort > 0 ? [p, q, "to"] as const : [q, p, "from"] as const;
      const ask = fits(stop, run, end) ? `stop the ${stop.flange.edge} flange at least ${clear(run)} in short at its "${end}" end, or ` : "";
      throw new Refusal(`The ${e} and ${q.flange.edge} flanges lean back into each other past their shared corner: ${ask}make one of them 90 degrees or less, or lower.`);
    }
  });
  const out = raw.map((g) => ({ ...g }));
  const corners: Corner[] = [];
  const by = new Map(out.map((g) => [g.flange.edge, g]));
  EDGES.forEach((e, i) => {
    const p = by.get(e), q = by.get(EDGES[(i + 1) % 4]!); // CAD: geometry index and bound arithmetic, no shop numbers
    if (!p || !q || p.b !== edgeLength(plate, e) || q.a !== 0) return;
    // The two flanges with a relief of radius r: along edge x's line, back from the corner to where the circle meets it is the other flange's d plus a chord.
    const cut = (r: number) => {
      const reach = (x: Raw, y: Raw) => y.d + Math.sqrt(r * r - x.d * x.d);
      const pc = { ...p, b: edgeLength(plate, e) - reach(p, q) }, qc = { ...q, a: reach(q, p) };
      const corner: Corner = { after: e, cs: p.d, cn: -q.d, r }; // centre in the next edge's frame
      return { pc, qc, corner, hit: clash({ row, plate, flanges: [pc, qc], corners: [corner] }, pc, qc) };
    };
    let c = rr > Math.max(p.d, q.d) ? cut(rr) : undefined;
    if (!c || c.hit) {
      // Past 90 degrees that circle can stop short of where the two bends' start lines cross. Grow it to there, then only as
      // far as the two still share steel: never past `most`, where each bend is clear of the other's whole run.
      const need = (x: Raw, y: Raw) => Math.hypot(Math.max(x.d, x.allowance / 2), y.allowance / 2); // CAD: half the bend
      const most = Math.max(rr, need(p, q), need(q, p));
      let low = Math.max(rr, Math.hypot(p.allowance, q.allowance) / 2, Math.max(p.d, q.d) + 1e-6); // CAD: half of each bend; 1e-6 in, so the circle still meets both edges
      c = cut(low);
      if (c.hit) {
        c = cut(most);
        for (let high = most; !c.hit && high - low > 1e-6;) { // CAD: 1e-6 in, finer than the laser cuts
          const mid = (low + high) / 2, m = cut(mid); // CAD: halving
          if (m.hit) low = mid; else { high = mid; c = m; }
        }
      }
    }
    if (c.hit) {
      const can = ([[p, q, "to"], [q, p, "from"]] as const).find(([s, r, end]) => fits(s, r, end));
      const stop = can ? `stop the ${can[0].flange.edge} flange at least ${clear(can[1])} in short at its "${can[2]}" end, or ` : "";
      throw new Refusal(`The ${e} flange at ${p.flange.angle} degrees and the ${q.flange.edge} flange at ${q.flange.angle} degrees lean back into each other at their corner: ${stop}make one of them 90 degrees or less, or lower.`);
    }
    (p as { b: number }).b = c.pc.b;
    (q as { a: number }).a = c.qc.a;
    corners.push(c.corner);
  });
  // Each corner relief takes a radius off the flange's bend line at that end; the line must have length left.
  for (const g of out) {
    const i = EDGES.indexOf(g.flange.edge);
    const cs = corners.find((c) => c.after === EDGES[(i + 3) % 4]), ce = corners.find((c) => c.after === g.flange.edge); // CAD: geometry index and bound arithmetic, no shop numbers
    const lo = cs ? cs.cs + cs.r : g.a, hi = ce ? edgeLength(plate, g.flange.edge) + ce.cn - ce.r : g.b;
    if (!(g.b - g.a > 0) || !(hi - lo > 0)) throw new Refusal(`The ${g.flange.edge} flange has nothing left between its corner reliefs: the edge is too short for them.`);
  }
  return { row, plate, flanges: out, corners };
}

const rad = (d: number) => (d * Math.PI) / 180;

/** The point of a flange's cross-section (n out from its edge, z) `th` round the bend at radius r, then `leg` along the straight. Down is up mirrored about the plate's mid-plane. */
function section(g: SheetGeom, f: FlangeGeom, th: number, r: number, leg = 0): [number, number] {
  const t = g.row.t, z = t + g.row.inside_r - r * Math.cos(th) + leg * Math.sin(th);
  return [-f.setback + r * Math.sin(th) + leg * Math.cos(th), f.flange.way === "up" ? z : t - z];
}

type Raw = FlangeGeom;
type Pt = readonly [number, number]; // how far in from the flange's edge, and z

/** A flange's cross-section in thin slices, along the flat from the bend's start to the leg's end. */
function slices(g: SheetGeom, f: FlangeGeom): { readonly n: readonly [number, number]; readonly face: readonly Pt[] }[] {
  const A = rad(f.flange.angle), al = f.allowance, t = g.row.t, R = g.row.inside_r;
  const us = Array.from({ length: 97 }, (_, k) => (al * k) / 96); // CAD: under a degree and a half a slice
  if (al < f.setback) us.push(f.setback); // where the flat passes the edge
  us.push(al + f.flange.height - f.setback);
  const at = (u: number, r: number): Pt => { const [n, z] = section(g, f, A * Math.min(1, u / al), r, Math.max(0, u - al)); return [-n, z]; };
  return us.slice(1).map((v, k) => { const u = us[k]!; return { n: [u - f.setback, v - f.setback] as const, face: [at(u, R), at(u, R + t), at(v, R + t), at(v, R)] }; });
}

/** How far in from its edge a flange reaches at most. */
const leans = (g: SheetGeom, f: FlangeGeom): number => Math.max(...slices(g, f).flatMap((s) => s.face.map((p) => p[0])));

/** The z range of the part of a slice that lies further in than `lim`. */
function beyond(face: readonly Pt[], lim: number): [number, number] | undefined {
  let lo = Infinity, hi = -Infinity;
  face.forEach((a, i) => {
    const b = face[(i + 1) % face.length]!;
    const seen = a[0] >= lim ? [a[1]] : [];
    if ((a[0] - lim) * (b[0] - lim) < 0) seen.push(a[1] + ((b[1] - a[1]) * (lim - a[0])) / (b[0] - a[0]));
    for (const z of seen) { lo = Math.min(lo, z); hi = Math.max(hi, z); }
  });
  return lo <= hi ? [lo, hi] : undefined;
}

/**
 * Whether two flanges at one corner claim the same steel: p ends at it, q starts at it. A point is in both where, at one
 * height, p reaches further in than q's run stops from the corner and q reaches further in than p's does.
 */
function clash(g: SheetGeom, p: FlangeGeom, q: FlangeGeom): boolean {
  const L = edgeLength(g.plate, p.flange.edge), touch = 1e-7; // CAD: in, faces that only touch share no steel
  const a = slices(g, p).map((s) => ({ face: s.face, stop: L - Math.max(run(g, p, s.n[0])[1], run(g, p, s.n[1])[1]) }));
  const b = slices(g, q).map((s) => ({ face: s.face, stop: Math.min(run(g, q, s.n[0])[0], run(g, q, s.n[1])[0]) }));
  return a.some((x) => b.some((y) => {
    const u = beyond(x.face, y.stop + touch), v = u && beyond(y.face, x.stop + touch);
    return !!v && Math.min(u![1], v[1]) - Math.max(u![0], v[0]) > touch;
  }));
}

/** Where a flange runs along its edge at place n in the flat: a corner relief is a circle cut there, so near a corner it changes round the bend. */
function run(g: SheetGeom, f: FlangeGeom, n: number): [number, number] {
  const e = f.flange.edge, i = EDGES.indexOf(e), L = edgeLength(g.plate, e);
  const start = g.corners.find((c) => c.after === EDGES[(i + 3) % 4]), end = g.corners.find((c) => c.after === e); // CAD: geometry index and bound arithmetic, no shop numbers
  const chord = (c: Corner) => Math.sqrt(Math.max(0, c.r ** 2 - (n + f.d) ** 2));
  return [start && n < 0 ? start.cs + chord(start) : f.a, end && n < 0 ? L + end.cn - chord(end) : f.b];
}

/**
 * The points that bound the folded part, in the plate's frame (base z 0 to t): both faces round each bend, each leg's end and
 * the plain plate's own corners. A box of them, however the part is turned, holds every point of it.
 */
export function foldedPoints(g: SheetGeom): [number, number, number][] {
  const t = g.row.t, R = g.row.inside_r, rel = t; // bend relief width, as in sheetGeom
  const by = new Map(g.flanges.map((f) => [f.flange.edge, f]));
  const out: [number, number, number][] = [];
  const tidy = (v: number) => Math.round(v * 1e9) / 1e9; // CAD: 1e-9 in, a cosine's noise, so a base at 0 does not read "-0.000"
  const add = (e: Edge, s: number, n: number, z: number) => { out.push([...edgePoint(g.plate, e, s, tidy(n)), tidy(z)]); };
  for (const f of g.flanges) {
    const e = f.flange.edge, A = rad(f.flange.angle);
    const at = (s: number, th: number, r: number, leg = 0) => add(e, s, ...section(g, f, th, r, leg));
    const steps = Math.ceil(f.flange.angle); // a point a degree: the arc strays under 0.0001 in between two of them
    for (let k = 0; k <= steps; k++) {
      const n = -f.setback + (f.allowance * k) / steps; // this angle's place in the flat
      for (const s of run(g, f, n)) for (const r of [R, R + t]) at(s, (A * k) / steps, r);
    }
    // The leg's end, and the place where the flat passes the edge, from which the flange has its full run.
    for (const leg of [Math.max(0, f.setback - f.allowance), f.flange.height - f.setback]) for (const s of [f.a, f.b]) for (const r of [R, R + t]) at(s, A, r, leg);
  }
  // The plain plate: a corner no flange runs to (or whose relief slot eats it), and the corners of each relief slot.
  const taken = (x: FlangeGeom | undefined, at: "from" | "to") => x !== undefined && (x.flange[at] ?? 0) <= rel + 1e-9; // CAD: 1e-9 in, float noise on an exact relief width
  EDGES.forEach((e, i) => {
    const p = by.get(e), q = by.get(EDGES[(i + 1) % 4]!); // CAD: geometry index and bound arithmetic, no shop numbers
    for (const z of [0, t]) {
      if (!taken(p, "to") && !taken(q, "from")) add(e, edgeLength(g.plate, e), 0, z);
      if (!p) continue;
      for (const [short, s] of [[p.flange.from ?? 0, p.a - rel], [p.flange.to ?? 0, p.b + rel]] as const) {
        if (short > 0) add(e, s, -(p.setback + rel), z);
        if (short > rel + 1e-9) add(e, s, 0, z); // CAD: 1e-9 in, float noise on an exact relief width
      }
    }
  });
  return out;
}

/** The folded part's outer box (x0 x1 y0 y1 z0 z1, plate frame). */
export function foldedBox(g: SheetGeom): SheetBox {
  const pts = foldedPoints(g);
  return [0, 1, 2].flatMap((i) => [Math.min(...pts.map((p) => p[i]!)), Math.max(...pts.map((p) => p[i]!))]) as unknown as SheetBox;
}

/** The folded part as steel: what stays flat (an outline, counter-clockwise, z 0 to t) and each flange as convex prisms, a face swept along a vector. Plate frame. */
export interface FoldedSteel {
  readonly flat: readonly (readonly [number, number])[];
  readonly prisms: readonly { readonly face: readonly [number, number, number][]; readonly along: [number, number, number] }[];
}

const STRAY = 0.001; // CAD: in, how far a piece's chord may stray from the real round, the outer faces of the bends aside
// A part against the outside of a bend is read by this: a clash that much over the limit can still pass. Only the outer face is
// this fine, not the wedges: the overlap check reads depth a piece at a time, so a very narrow wedge hides it.
const FACE_STRAY = 0.0001; // CAD: in, how far a wedge's outer face may stray from the real round
const SLIVER = 0.01; // CAD: in, how much of a bend's run may be lost between two cuts beside a corner relief
/** The angle of one chord of a circle of radius r that strays that far from it. */
const chordAngle = (r: number, stray = STRAY) => 2 * Math.acos(1 - stray / r); // CAD: the sagitta formula

/** The folded shape of foldedPoints as solid prisms: the bends as wedges round their arcs, the legs as boxes. */
export function foldedSteel(g: SheetGeom): FoldedSteel {
  const t = g.row.t, R = g.row.inside_r, rel = t, r = R + t; // bend relief width, as in sheetGeom
  const by = new Map(g.flanges.map((f) => [f.flange.edge, f]));
  const prisms: FoldedSteel["prisms"][number][] = [];
  for (const f of g.flanges) {
    const e = f.flange.edge, A = rad(f.flange.angle), al = f.allowance;
    // u is the flat length from the bend's start: round the bend, then along the leg. An even count of wedges puts the middle
    // of the bend, where a corner relief bites deepest, on a station. Where the bend ends before the flat passes the edge,
    // the relief still bites the start of the leg.
    const wedges = 2 * Math.ceil(A / chordAngle(r) / 2); // CAD: an even number
    const stations = Array.from({ length: wedges + 1 }, (_, k) => (al * k) / wedges);
    if (al < f.setback) stations.push((al + f.setback) / 2, f.setback); // CAD: midway
    stations.push(al + f.flange.height - f.setback);
    // shortcut: each slab takes the narrower of its two ends, so beside a corner relief up to SLIVER of the bend is left out; lower it if parts ever meet there.
    for (let k = 0; k + 1 < stations.length;) {
      const u = stations[k]!, v = stations[k + 1]!, a = run(g, f, u - f.setback), b = run(g, f, v - f.setback);
      if (Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) > SLIVER) stations.splice(k + 1, 0, (u + v) / 2);
      else k++;
    }
    const cut = (u: number) => {
      const th = A * Math.min(1, u / al), leg = Math.max(0, u - al);
      return { th, run: run(g, f, u - f.setback), in: section(g, f, th, R, leg), out: section(g, f, th, R + t, leg) };
    };
    for (let k = 0; k + 1 < stations.length; k++) {
      const p = cut(stations[k]!), q = cut(stations[k + 1]!);
      const lo = Math.max(p.run[0], q.run[0]), hi = Math.min(p.run[1], q.run[1]);
      if (hi - lo < 1e-9) continue; // CAD: nothing left between the reliefs
      const from = edgePoint(g.plate, e, lo, 0), to = edgePoint(g.plate, e, hi, 0);
      const facets = Math.ceil((q.th - p.th) / chordAngle(r, FACE_STRAY)); // CAD: none along a leg
      const arc = Array.from({ length: Math.max(0, facets - 1) }, (_, i) => section(g, f, p.th + ((q.th - p.th) * (i + 1)) / facets, r)); // CAD: the points between the ends
      prisms.push({ face: [p.in, p.out, ...arc, q.out, q.in].map(([n, z]) => [...edgePoint(g.plate, e, lo, n), z]), along: [to[0] - from[0], to[1] - from[1], 0] });
    }
  }
  // What stays flat: the plate, in to each bend's start, less the relief slots and the round corner reliefs.
  const flat: (readonly [number, number])[] = [];
  EDGES.forEach((e, i) => {
    const before = EDGES[(i + 3) % 4]!, p = by.get(before), q = by.get(e); // CAD: geometry index and bound arithmetic, no shop numbers
    // The corner as it is with no relief: pulled in by a bend that runs to it, or by a relief slot that eats it.
    const pull = (x: FlangeGeom | undefined, at: "from" | "to") => {
      const short = x?.flange[at] ?? 0;
      return !x || short > rel + 1e-9 ? 0 : short > 0 ? x.setback + rel : x.setback; // CAD: 1e-9 in, float noise on an exact relief width
    };
    const plain = edgePoint(g.plate, e, pull(p, "to"), -pull(q, "from"));
    const corner = g.corners.find((c) => c.after === before), c = corner && edgePoint(g.plate, e, corner.cs, corner.cn);
    // Past 90 degrees a relief circle can stop short of the flat's corner; then it cuts only into the two bends.
    if (c && Math.hypot(plain[0] - c[0], plain[1] - c[1]) < corner!.r - 1e-9) { // CAD: 1e-9 in, a circle through that corner cuts nothing off it
      // Clockwise round the relief, from where it meets the last bend's start line to where it meets this one's.
      const a = edgePoint(g.plate, before, run(g, p!, -p!.setback)[1], -p!.setback), b = edgePoint(g.plate, e, run(g, q!, -q!.setback)[0], -q!.setback);
      const from = Math.atan2(a[1] - c[1], a[0] - c[0]), sweep = (from - Math.atan2(b[1] - c[1], b[0] - c[0]) + 2 * Math.PI) % (2 * Math.PI); // CAD: a full turn
      const cr = corner!.r, steps = Math.ceil(sweep / chordAngle(cr));
      for (let k = 0; k <= steps; k++) {
        const th = from - (sweep * k) / steps;
        flat.push([c[0] + cr * Math.cos(th), c[1] + cr * Math.sin(th)]);
      }
    } else flat.push(plain);
    if (!q) return;
    const at = (s: number, n: number) => flat.push(edgePoint(g.plate, e, s, n));
    const short = q.flange.from ?? 0, shortEnd = q.flange.to ?? 0, deep = q.setback + rel;
    if (short > 0) {
      if (short > rel + 1e-9) { at(q.a - rel, 0); at(q.a - rel, -deep); } // CAD: 1e-9 in, float noise on an exact relief width
      at(q.a, -deep); at(q.a, -q.setback);
    }
    if (shortEnd > 0) {
      at(q.b, -q.setback); at(q.b, -deep);
      if (shortEnd > rel + 1e-9) { at(q.b + rel, -deep); at(q.b + rel, 0); } // CAD: 1e-9 in, float noise on an exact relief width
    }
  });
  // A relief slot that ends exactly on the next bend's start line leaves a spike of no width, which would break the triangles.
  for (let i = 0; i < flat.length;) {
    const a = flat[(i + flat.length - 1) % flat.length]!, b = flat[i]!, d = flat[(i + 1) % flat.length]!;
    const ax = a[0] - b[0], ay = a[1] - b[1], dx = d[0] - b[0], dy = d[1] - b[1];
    if (Math.abs(ax * dy - ay * dx) < 1e-12 && ax * dx + ay * dy >= 0) { flat.splice(i, 1); i = Math.max(0, i - 1); } // CAD: in line and doubling back
    else i++;
  }
  return { flat, prisms };
}
