// Sheet metal flanges on a rectangular plate (WORKLIST F2: D1 flange, D2 reliefs and corners). Pure arithmetic from a
// bend row (bend.ts), safe in a browser. Sizes are outside sizes: the plate is its outside rectangle and a flange's
// height is its leg from the plate's outside face to the leg's end, measured to the virtual sharp (the same legs
// calibrateFromTestBend uses). Angles are degrees from flat. "up" bends toward the side the thickness grows to (+z).
import { bendAllowance, bendDeduction, outsideSetback, type BendRow } from "./bend.ts";
import { flatPattern } from "./flat.ts";
import { KeptRefusal, Refusal } from "./refusal.ts";
import { decimal } from "./units.ts";
import { deg, MIN_WEB, norm, thinnestWeb, type Entity, type Web } from "./web.ts";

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

/** The last number that builds on the way from `good` to `bad`, in steps of 1/per; nothing when none is found. Only a number that built is given back. */
function lastGood(good: number, bad: number, per: number, ok: (v: number) => boolean): number | undefined {
  const from = Math.round(good * per), to = Math.round(bad * per);
  if (ok(to / per)) return to / per; // `bad` itself does not build, and may lie between two steps
  // A very short lip may not build beside the lip at its end, so the start is the first place on the way that does.
  // shortcut: 16 places, so a stretch under a 16th of the way can be missed and is not offered; look closer when one is met. CAD: a count, not a size
  let a = Array.from({ length: 16 }, (_, i) => from + Math.trunc(((to - from) * i) / 16)).find((k) => ok(k / per)), b = to; // CAD: the same 16
  if (a === undefined) return undefined;
  while (Math.abs(b - a) > 1) { const m = Math.trunc((a + b) / 2); if (ok(m / per)) a = m; else b = m; } // CAD: halving
  return a / per;
}

/** The least height that clears its own bend. */
const lowest = (row: BendRow, angle: number) => up(Math.max(outsideSetback(row, angle), bendDeduction(row, angle)) + 1e-4); // CAD: one place past the bound

/** What lips add to a flat across and up, whatever their stops and corners; a lip refused as too low for its bend counts as high as it must be. */
export function growth(row: BendRow, flanges: readonly Flange[]): readonly [w: number, h: number] {
  const counted = new Set<Edge>();
  let w = 0, h = 0;
  for (const { edge, angle, height } of flanges) {
    // A lip further down a design's list may be wrong in itself: that is said at its own step, and it adds nothing here.
    if (!EDGES.includes(edge) || counted.has(edge) || !(Number.isFinite(angle) && angle >= 1 && angle <= MAX_ANGLE) || !Number.isFinite(height)) continue;
    counted.add(edge);
    const deduction = bendDeduction(row, angle), clears = height > outsideSetback(row, angle) && height > deduction;
    const add = (clears ? height : lowest(row, angle)) - deduction;
    if (edge === "left" || edge === "right") w += add; else h += add;
  }
  return [w, h];
}

/** What the largest sheet says of a flat of w by h that is too big for it. */
type TooBig = (w: number, h: number) => string | undefined;

/** Works out every flange of a plate, or refuses in plain words. A flat that is `tooBig` is refused, and so no message offers a change that makes one. */
export function sheetGeom(row: BendRow, plate: Plate, flanges: readonly Flange[], tooBig: TooBig = () => undefined): SheetGeom {
  return build(row, plate, flanges, tooBig, true);
}

/** The finished flat must be one boundary the laser can cut, by the laser file's own rule: nothing crossed, doubled or too thin. */
function cuttable(g: SheetGeom): Web | undefined {
  const { outline } = flatPattern(g);
  const entities: Entity[] = outline.outer.map((x) => {
    if (x.kind === "line") return { kind: "line", a: x.a, b: x.b };
    const at = (q: readonly [number, number]) => norm(deg(q[0] - x.c[0], q[1] - x.c[1]));
    return { kind: "arc", c: x.c, r: Math.hypot(x.a[0] - x.c[0], x.a[1] - x.c[1]), a0: at(x.ccw ? x.a : x.b), a1: at(x.ccw ? x.b : x.a) };
  });
  const web = thinnestWeb({ entities, long: Math.max(outline.w, outline.h), short: Math.min(outline.w, outline.h), loops: [{ what: "the edge", from: 0, to: entities.length }] });
  return web.web < MIN_WEB - 1e-9 ? web : undefined; // CAD: 1e-9 in, float noise on the limit
}

/** `say` is off for a trial build, whose refusal nobody reads: a message names a number only after the plate built with it. */
function build(row: BendRow, plate: Plate, flanges: readonly Flange[], tooBig: TooBig, say: boolean): SheetGeom {
  const builds = (p: Plate, fl: readonly Flange[]): boolean => {
    if (!say) return false;
    try { build(row, p, fl, tooBig, false); return true; } catch (e) { if (e instanceof Refusal) return false; throw e; }
  };
  const builtWith = (edge: Edge, change: Partial<Flange>) => builds(plate, flanges.map((f) => (f.edge === edge ? { ...f, ...change } : f)));
  if (!(fin(plate.w, "The plate's width") > 0 && fin(plate.h, "The plate's height") > 0)) throw new Refusal("A plate with flanges needs a width and a height above 0.");
  const rel = row.t; // bend relief width: the thickness, the usual practice
  const seen = new Set<Edge>();
  for (const f of flanges) {
    if (!EDGES.includes(f.edge)) throw new Refusal(`A flange goes on the bottom, right, top or left edge, not "${String(f.edge)}".`);
    if (seen.has(f.edge)) throw new Refusal(`The ${f.edge} edge already has a flange; an edge holds one.`);
    seen.add(f.edge);
    const who = `The ${f.edge} flange`;
    const angle = fin(f.angle, `${who}'s angle`); fin(f.height, `${who}'s height`);
    if (!(angle >= 1 && angle <= MAX_ANGLE)) throw new Refusal(`${who}'s angle must be 1 to ${MAX_ANGLE} degrees, not ${angle}.`);
    if (f.way !== "up" && f.way !== "down") throw new Refusal(`${who} bends "up" or "down".`);
  }
  // The flat's size comes before what a bend, a stop or a corner is refused for, as none of the changes offered for those,
  // but a lower lip, makes it smaller.
  const sheet = (p: Plate, fl: readonly Flange[]) => { const [w, h] = growth(row, fl); return tooBig(p.w + w, p.h + h); };
  const big = sheet(plate, flanges);
  if (big) {
    // A design saved with a step that is only kept, as its flat cannot be cut, still opens when that flat is too big as well.
    if (say) try { build(row, plate, flanges, () => undefined, false); } catch (e) { if (e instanceof KeptRefusal) throw new KeptRefusal(big); }
    throw new Refusal(big);
  }
  const raw = flanges.map((f) => {
    const { angle, height } = f, who = `The ${f.edge} flange`;
    const setback = outsideSetback(row, angle), allowance = bendAllowance(row, angle), deduction = bendDeduction(row, angle);
    if (!(height > setback)) {
      const least = lowest(row, angle);
      throw new Refusal(`${who} is ${height} in high, which does not clear its own bend: ${builtWith(f.edge, { height: least }) ? `make it at least ${least} in` : "make it taller"}.`); // CAD: geometry index and bound arithmetic, no shop numbers
    }
    const from = fin(f.from ?? 0, `${who}'s "from"`), to = fin(f.to ?? 0, `${who}'s "to"`);
    const len = edgeLength(plate, f.edge);
    if (from < 0 || to < 0 || from + to >= len) throw new Refusal(`${who} would be shorter than 0: it stops ${from} and ${to} in short of an edge ${len} in long.`);
    for (const [end, v] of [["from", from], ["to", to]] as const) if (v > 0 && v < rel) {
      const ways = [0, up(rel)].filter((x) => builtWith(f.edge, { [end]: x }));
      throw new Refusal(`${who} stops ${v} in short at its "${end}" end, which is less than its bend relief: ${ways.length ? `set "${end}" to ${ways.join(" or ")}` : "no stop there builds as the plate is, so change the plate or the other flanges"}.`);
    }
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
    if (need >= across) {
      const least = up(need + 1e-4), wider = e === "bottom" || e === "top" ? { w: plate.w, h: least } : { w: least, h: plate.h }, past = sheet(wider, flanges); // CAD: one place past the bound
      if (past) throw new Refusal(past);
      throw new Refusal(`The ${e} flange${o ? ` and the ${o.flange.edge} flange` : ""} need a plate over their bends and reliefs: this one is ${across} in across, so ${builds(wider, flanges) ? `make it at least ${least} in` : "make it wider or lose a flange"}.`); // CAD: geometry index and bound arithmetic, no shop numbers
    }
  }
  const rr = row.inside_r + row.t;
  // How far a flange must stop from a corner to clear the one that runs to it: that bend and its relief, or as far as a lip past 90 degrees leans back.
  const clear = (run: Raw) => up(Math.max(run.setback + rel, leans({ row, plate, flanges: [run], corners: [] }, run)));
  // What else to change, said only where the plate builds with it: one flange down to 90 degrees.
  const flatter = (...two: Raw[]) => {
    const one = two.find((g) => g.flange.angle > 90 && builtWith(g.flange.edge, { angle: 90 })); // CAD: a square bend
    return one ? `make the ${one.flange.edge} flange 90 degrees` : "make one of them lower or the plate bigger";
  };
  // The stop to ask of `s` beside `run`, if the plate builds with it.
  const asked = (s: Raw, run: Raw, end: "from" | "to") => (say && builtWith(s.flange.edge, { [end]: clear(run) }) ? `stop the ${s.flange.edge} flange at least ${clear(run)} in short at its "${end}" end` : undefined);
  EDGES.forEach((e, i) => {
    const p = raw.find((g) => g.flange.edge === e), q = raw.find((g) => g.flange.edge === EDGES[(i + 1) % 4]); // CAD: geometry index and bound arithmetic, no shop numbers
    if (!p || !q) return;
    // The typed stop: the run's end worked back from the edge's length can read a hair under it.
    const pShort = Math.max(L(e) - p.b, p.flange.to ?? 0), qShort = q.a;
    // Both stop short of the same corner: their relief slots must not cross (each slot is one relief wide, a setback and a relief deep).
    if (pShort > 0 && qShort > 0 && pShort - rel < q.setback + rel && qShort - rel < p.setback + rel) throw new Refusal(`The ${e} and ${q.flange.edge} flanges both stop short of their shared corner (${+pShort.toFixed(4)} and ${+qShort.toFixed(4)} in) and their bend reliefs would cross: stop one of them further back, or run one to the corner.`); // CAD: geometry index and bound arithmetic, no shop numbers
    for (const [stop, run, short, name] of [[p, q, pShort, "end"], [q, p, qShort, "start"]] as const) {
      if (short > 0 && (name === "end" ? q.a === 0 : p.b === L(e)) && short < run.setback + rel) {
        const end = name === "end" ? "to" : "from", x = clear(run);
        const way = builtWith(stop.flange.edge, { [end]: x }) ? `stop at least ${x} in short at its "${end}" end`
          : builtWith(stop.flange.edge, { [end]: 0 }) ? `run it to the corner (set its "${end}" to 0)` : `no stop distance there builds, so ${flatter(run, stop)}`;
        throw new Refusal(`The ${stop.flange.edge} flange stops ${+short.toFixed(4)} in short of a corner where the ${run.flange.edge} flange runs full, but that bend starts ${+run.setback.toFixed(4)} in in and needs ${+rel.toFixed(4)} in relief: ${way}.`); // CAD: geometry index and bound arithmetic, no shop numbers
      }
    }
    if ((pShort > 0 || qShort > 0) && clash({ row, plate, flanges: [p, q], corners: [] }, p, q)) {
      const [stop, run, end] = pShort > 0 ? [p, q, "to"] as const : [q, p, "from"] as const;
      const ask = asked(stop, run, end);
      throw new Refusal(`The ${e} and ${q.flange.edge} flanges lean back into each other past their shared corner: ${ask ? `${ask}, or ` : "no stop distance here builds, so "}${flatter(p, q)}.`);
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
      const ask = asked(p, q, "to") ?? asked(q, p, "from");
      throw new Refusal(`The ${e} flange at ${decimal(p.flange.angle)} degrees and the ${q.flange.edge} flange at ${decimal(q.flange.angle)} degrees lean back into each other at their corner: ${ask ? `${ask}, or ` : "no stop distance here builds, so "}${flatter(p, q)}.`);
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
  const g = { row, plate, flanges: out, corners };
  for (const [e, o] of [["bottom", "top"], ["left", "right"]] as const) {
    const p = by.get(e), q = by.get(o);
    if (!p || !q || !meet(g, p, q)) continue;
    const pair = [p.flange, q.flange], ways: string[] = [];
    // Both held to one number: a flange already under it stays as it is, and is not named.
    const held = (key: "height" | "angle", most: number) => flanges.map((f) => (pair.includes(f) ? { ...f, [key]: Math.min(f[key], most) } : f));
    if (say) {
      const offer = (key: "height" | "angle", per: number, good: number, unit: string) => {
        const most = lastGood(good, Math.max(p.flange[key], q.flange[key]), per, (v) => builds(plate, held(key, v)));
        const over = pair.filter((f) => most !== undefined && f[key] > most);
        if (over.length) ways.push(`make ${over.length > 1 ? "both flanges" : `the ${over[0]!.edge} flange`} at most ${most} ${unit}`);
      };
      offer("height", 1e4, Math.max(lowest(row, p.flange.angle), lowest(row, q.flange.angle)), "in high"); // CAD: four decimals
      offer("angle", 1, 90, "degrees"); // CAD: whole degrees; square flanges never meet
      const across = e === "bottom" ? plate.h : plate.w, wide = (v: number) => (e === "bottom" ? { w: plate.w, h: v } : { w: v, h: plate.h });
      const least = lastGood(up(leans(g, p) + leans(g, q)), across, 1e4, (v) => builds(wide(v), flanges)); // CAD: four decimals
      if (least !== undefined) ways.push(`make the plate at least ${least} in from its ${e} edge to its ${o} edge`);
    }
    const lip = (x: Raw) => `${x.flange.edge} flange (${x.flange.height} in at ${decimal(x.flange.angle)} degrees)`;
    throw new Refusal(`The ${lip(p)} and the ${lip(q)} run into each other: ${ways.join(", or ") || `no one change builds the whole plate, so ${sheet(plate, held("angle", 90)) ? "make them lower" : "bring them back to 90 degrees"} first`}.`); // CAD: square flanges, which take more of the sheet
  }
  const web = cuttable(g);
  if (web) {
    // The one change to a stop that lets the plate build, if there is one.
    const way = flanges.flatMap((f) => (["from", "to"] as const).filter((end) => (f[end] ?? 0) > 0).map((end) => [f.edge, end] as const))
      .find(([edge, end]) => builtWith(edge, { [end]: 0 }));
    const what = web.web < 1e-9 ? "would cross or touch itself" : `leaves ${+web.web.toFixed(4)} in of steel, under the ${MIN_WEB} in the laser can cut`; // CAD: 1e-9 in, no steel
    throw new KeptRefusal(`The flat ${what}, ${web.at ? `at ${+web.at[0].toFixed(4)}, ${+web.at[1].toFixed(4)} from its lower left corner` : "somewhere on its edge"}: ${way ? `set the ${way[0]} flange's "${way[1]}" to 0` : "move the stops apart, make the flanges run full or the plate bigger"}.`); // CAD: four decimals
  }
  return g;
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

/** The z range of the part of a slice that lies between `from` and `to` in from the edge. */
function within(face: readonly Pt[], from: number, to: number): [number, number] | undefined {
  let lo = Infinity, hi = -Infinity;
  const seen = (z: number) => { lo = Math.min(lo, z); hi = Math.max(hi, z); };
  face.forEach((a, i) => {
    const b = face[(i + 1) % face.length]!;
    if (a[0] >= from && a[0] <= to) seen(a[1]);
    for (const lim of [from, to]) if ((a[0] - lim) * (b[0] - lim) < 0) seen(a[1] + ((b[1] - a[1]) * (lim - a[0])) / (b[0] - a[0]));
  });
  return lo <= hi ? [lo, hi] : undefined;
}

const TOUCH = 1e-7; // CAD: in, faces that only touch share no steel

/** A flange's slices, each with where it runs along the edge, counted the way `of` turns it, and how far in it reaches. */
const spans = (g: SheetGeom, f: FlangeGeom, of: (lo: number, hi: number) => readonly [number, number]) => slices(g, f).map((s) => {
  const a = run(g, f, s.n[0]), b = run(g, f, s.n[1]), [from, to] = of(Math.min(a[0], b[0]), Math.max(a[1], b[1]));
  return { face: s.face, from, to, deep: Math.max(...s.face.map((c) => c[0])) };
});

/** Whether two convex faces share more than an edge or a point: no side of either has all of the other beyond it. */
const share = (a: readonly Pt[], b: readonly Pt[]): boolean => [a, b].every((face) => face.every((p, i) => {
  const q = face[(i + 1) % face.length]!, l = Math.hypot(q[0] - p[0], q[1] - p[1]);
  const off = (s: readonly Pt[]) => s.map((c) => ((c[0] - p[0]) * (q[1] - p[1]) - (c[1] - p[1]) * (q[0] - p[0])) / l);
  const x = off(a), y = off(b);
  return Math.min(Math.max(...x), Math.max(...y)) - Math.max(Math.min(...x), Math.min(...y)) > TOUCH;
}));

/** Whether two flanges on opposite edges claim the same steel: both sections in p's frame, where both run. */
function meet(g: SheetGeom, p: FlangeGeom, q: FlangeGeom): boolean {
  const L = edgeLength(g.plate, p.flange.edge), across = p.flange.edge === "bottom" ? g.plate.h : g.plate.w, pDeep = leans(g, p), qDeep = leans(g, q);
  if (pDeep + qDeep <= across) return false; // always so for two flanges up to 90 degrees: each reaches only its own bend's start
  const a = spans(g, p, (lo, hi) => [lo, hi]).filter((x) => x.deep > across - qDeep);
  const b = spans(g, q, (lo, hi) => [L - hi, L - lo]).filter((y) => y.deep > across - pDeep).map((y) => ({ ...y, face: y.face.map((c): Pt => [across - c[0], c[1]]) }));
  return a.some((x) => b.some((y) => Math.min(x.to, y.to) - Math.max(x.from, y.from) > TOUCH && x.deep + y.deep > across && share(x.face, y.face)));
}

/**
 * Whether two flanges at one corner claim the same steel: p ends at it, q starts at it. A point is in both where, at one
 * height, how far in p reaches lies on q's run, counted from the corner, and how far in q reaches lies on p's.
 */
function clash(g: SheetGeom, p: FlangeGeom, q: FlangeGeom): boolean {
  const L = edgeLength(g.plate, p.flange.edge);
  let a = spans(g, p, (lo, hi) => [L - hi, L - lo]), b = spans(g, q, (lo, hi) => [lo, hi]);
  // Only a slice that reaches in as far as the other's run starts can share anything: the rest are not looked at.
  const near = Math.min(...b.map((y) => y.from)), far = Math.min(...a.map((x) => x.from));
  a = a.filter((x) => x.deep > near); b = b.filter((y) => y.deep > far);
  return a.some((x) => b.some((y) => {
    if (x.deep <= y.from || y.deep <= x.from) return false;
    const u = within(x.face, y.from + TOUCH, y.to - TOUCH), v = u && within(y.face, x.from + TOUCH, x.to - TOUCH);
    return !!v && Math.min(u![1], v[1]) - Math.max(u![0], v[0]) > TOUCH;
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
