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
export interface Corner { readonly after: Edge; readonly cs: number; readonly cn: number }
export interface SheetGeom { readonly row: BendRow; readonly plate: Plate; readonly flanges: readonly FlangeGeom[]; readonly corners: readonly Corner[] }

const fin = (x: unknown, what: string): number => { if (typeof x !== "number" || !Number.isFinite(x)) throw new Refusal(`${what} must be a number.`); return x; };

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
    if (!(height > setback)) throw new Refusal(`${who} is ${height} in high, which does not clear its own bend: it must be over ${+setback.toFixed(4)} in.`); // CAD: geometry index and bound arithmetic, no shop numbers
    const from = fin(f.from ?? 0, `${who}'s "from"`), to = fin(f.to ?? 0, `${who}'s "to"`);
    const len = edgeLength(plate, f.edge);
    if (from < 0 || to < 0 || from + to >= len) throw new Refusal(`${who} would be shorter than 0: it stops ${from} and ${to} in short of an edge ${len} in long.`);
    for (const [end, v] of [["from", from], ["to", to]] as const) if (v > 0 && v < rel) throw new Refusal(`${who} stops ${v} in short at its "${end}" end, which is less than the ${+rel.toFixed(4)} in bend relief that needs: stop 0 or at least ${+rel.toFixed(4)} in short.`); // CAD: geometry index and bound arithmetic, no shop numbers
    const grow = height - deduction;
    if (!(grow > 0)) throw new Refusal(`${who} is ${height} in high but its bend uses ${+deduction.toFixed(4)} in of it, so the flat would not reach past the plate's edge: make it taller.`); // CAD: geometry index and bound arithmetic, no shop numbers
    const across = f.edge === "bottom" || f.edge === "top" ? plate.h : plate.w;
    if ((from > 0 || to > 0) && setback + rel >= across) throw new Refusal(`${who} stops short, and its bend relief reaches ${+(setback + rel).toFixed(4)} in into a plate only ${across} in across: make the flange full length or the plate wider.`); // CAD: geometry index and bound arithmetic, no shop numbers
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
    if (need >= across) throw new Refusal(`The ${e} flange${o ? ` and the ${o.flange.edge} flange` : ""} need a plate over ${+need.toFixed(4)} in across for their bends and reliefs, and this one is ${across} in.`); // CAD: geometry index and bound arithmetic, no shop numbers
  }
  EDGES.forEach((e, i) => {
    const p = raw.find((g) => g.flange.edge === e), q = raw.find((g) => g.flange.edge === EDGES[(i + 1) % 4]); // CAD: geometry index and bound arithmetic, no shop numbers
    if (!p || !q) return;
    const pShort = L(e) - p.b, qShort = q.a;
    // Both stop short of the same corner: their relief slots must not cross (each slot is one relief wide, a setback and a relief deep).
    if (pShort > 0 && qShort > 0 && pShort - rel < q.setback + rel && qShort - rel < p.setback + rel) throw new Refusal(`The ${e} and ${q.flange.edge} flanges both stop short of their shared corner (${+pShort.toFixed(4)} and ${+qShort.toFixed(4)} in) and their bend reliefs would cross: stop one of them further back, or run one to the corner.`); // CAD: geometry index and bound arithmetic, no shop numbers
    for (const [stop, run, short, name] of [[p, q, pShort, "end"], [q, p, qShort, "start"]] as const) {
      if (short > 0 && (name === "end" ? q.a === 0 : p.b === L(e)) && short < run.setback + rel) {
        throw new Refusal(`The ${stop.flange.edge} flange stops ${+short.toFixed(4)} in short of a corner where the ${run.flange.edge} flange runs full, but that bend starts ${+run.setback.toFixed(4)} in in and needs ${+rel.toFixed(4)} in relief: stop at least ${+(run.setback + rel).toFixed(4)} in short.`); // CAD: geometry index and bound arithmetic, no shop numbers
      }
    }
  });
  const rr = row.inside_r + row.t, out = raw.map((g) => ({ ...g }));
  const corners: Corner[] = [];
  const by = new Map(out.map((g) => [g.flange.edge, g]));
  EDGES.forEach((e, i) => {
    const p = by.get(e), q = by.get(EDGES[(i + 1) % 4]!); // CAD: geometry index and bound arithmetic, no shop numbers
    if (!p || !q || p.b !== edgeLength(plate, e) || q.a !== 0) return;
    // Along edge x's line, back from the corner to where the relief circle meets it: the other flange's d plus the chord.
    const reach = (x: FlangeGeom, y: FlangeGeom) => { const c = rr * rr - x.d * x.d; if (c <= 0) throw new Refusal("A corner relief does not fit this bend; add a row with a smaller radius."); return y.d + Math.sqrt(c); };
    (p as { b: number }).b = edgeLength(plate, e) - reach(p, q); // the circle meets each edge line at the other flange's d plus a chord
    (q as { a: number }).a = reach(q, p);
    corners.push({ after: e, cs: p.d, cn: -q.d }); // centre in the next edge's frame
  });
  // Each corner relief takes a radius off the flange's bend line at that end; the line must have length left.
  for (const g of out) {
    const i = EDGES.indexOf(g.flange.edge);
    const cs = corners.find((c) => c.after === EDGES[(i + 3) % 4]), ce = corners.find((c) => c.after === g.flange.edge); // CAD: geometry index and bound arithmetic, no shop numbers
    const lo = cs ? cs.cs + rr : g.a, hi = ce ? edgeLength(plate, g.flange.edge) + ce.cn - rr : g.b;
    if (!(g.b - g.a > 0) || !(hi - lo > 0)) throw new Refusal(`The ${g.flange.edge} flange has nothing left between its corner reliefs: the edge is too short for them.`);
  }
  return { row, plate, flanges: out, corners };
}

const rad = (d: number) => (d * Math.PI) / 180;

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
    const e = f.flange.edge, i = EDGES.indexOf(e), A = rad(f.flange.angle), L = edgeLength(g.plate, e);
    const start = g.corners.find((c) => c.after === EDGES[(i + 3) % 4]), end = g.corners.find((c) => c.after === e); // CAD: geometry index and bound arithmetic, no shop numbers
    // In the (n, z) plane: a point `th` round the arc of radius r, then `leg` along the straight. Down is up mirrored about the plate's mid-plane.
    const section = (s: number, th: number, r: number, leg = 0) => {
      const z = t + R - r * Math.cos(th) + leg * Math.sin(th);
      add(e, s, -f.setback + r * Math.sin(th) + leg * Math.cos(th), f.flange.way === "up" ? z : t - z);
    };
    const steps = Math.ceil(f.flange.angle); // a point a degree: the arc strays under 0.0001 in between two of them
    for (let k = 0; k <= steps; k++) {
      // A corner relief is a circle cut in the flat, so how far the bend runs toward its corner changes round the bend.
      const n = -f.setback + (f.allowance * k) / steps; // this angle's place in the flat
      const chord = Math.sqrt(Math.max(0, (R + t) ** 2 - (n + f.d) ** 2));
      for (const s of [start && n < 0 ? start.cs + chord : f.a, end && n < 0 ? L + end.cn - chord : f.b]) for (const r of [R, R + t]) section(s, (A * k) / steps, r);
    }
    // The leg's end, and the place where the flat passes the edge, from which the flange has its full run.
    for (const leg of [Math.max(0, f.setback - f.allowance), f.flange.height - f.setback]) for (const s of [f.a, f.b]) for (const r of [R, R + t]) section(s, A, r, leg);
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
