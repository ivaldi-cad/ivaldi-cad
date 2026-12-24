// The test furniture sweep (Dave, 10 Dec 2026): make many designs on purpose, build each in memory, run every house check
// (collisions, 4.3, and door and drawer travel, R68, among them) and a few checks of its own, and print only what is wrong,
// grouped, with the simplest design that shows each problem. No browser, no Blender, no files written: one process, seconds.
// Then the same for modelled solids (step 2.19): extruded, revolved, joined, cut and intersected, each volume worked out a
// second way. Thousands run on GitHub, started by hand: .github/workflows/sweep.yml.
//
//   node tools/sweep.ts [cases per template and per kind of solid, default 300] [seed]
//
// Three outcomes per design. Passes: built, every check passing. Refused: the template said no, in plain words (fine: it
// guards a house rule). Problem: the template took it and then a check failed or skipped, the build crashed, a number came
// out not-a-number, or two builds of the same design differ. Only problems are bugs.
import { bar, bedPicket, bedPlatform, cabinet, checkDesign, consoleCase, intentOf, Refusal, SCHEMA, tableConference, tableLeg, walk, type Build, type SketchPlane } from "@gerarden-cad/core";
import { initKernel, measure, replayDrawn } from "@gerarden-cad/brep";
import { runChecks, type Check } from "../packages/geom/src/index.ts";
import { makers } from "../packages/geom/test/furniture-maker.ts";

const [N = 300, SEED = 20261210] = process.argv.slice(2).filter((a) => !a.startsWith("--")).map(Number);
if (!Number.isInteger(N) || N < 1 || !Number.isInteger(SEED) || SEED < 0) throw new Error("Give the count (1 or more) and the seed as whole numbers.");
const { aCase, aPicket, aPlatform, allTables, aLegTable } = makers(SEED);

// ---- the sweep

/** Checks the template cannot pass yet, by decision: none since the shelf ledgers came (Dave, 2026-12-10). */
const KNOWN: RegExp[] = [];
interface Problem { template: string; key: string; what: string; params: Record<string, unknown>; parts: number }
const problems = new Map<string, Problem>();
/** Not faults, but worth a person's eye: counted and shown with the simplest design, and the run still passes. */
const looks = new Map<string, Problem & { n: number }>();
const counts: Record<string, { pass: number; refused: number; problem: number; known: number; ms: number }> = {};
const refusals = new Map<string, number>();

function note(template: string, key: string, what: string, params: Record<string, unknown>, parts: number) {
  const k = `${template} | ${key}`, had = problems.get(k);
  // Keep the simplest design that shows it: the fewest parts.
  if (!had || parts < had.parts) problems.set(k, { template, key, what, params, parts });
  counts[template]!.problem++;
}

function sweep(template: string, build: (p: Record<string, unknown>) => Build, make: () => Record<string, unknown>[]) {
  counts[template] = { pass: 0, refused: 0, problem: 0, known: 0, ms: 0 };
  for (const params of make()) {
    const t0 = performance.now();
    let b: Build;
    try { b = build(params); } catch (e) {
      if (e instanceof Refusal) { counts[template]!.refused++; const w = e.message.replace(/[\d\-\/."]+/g, "#").slice(0, 90); refusals.set(`${template} | ${w}`, (refusals.get(`${template} | ${w}`) ?? 0) + 1); }
      else note(template, `CRASH ${(e as Error).message.slice(0, 80)}`, (e as Error).stack?.split("\n").slice(0, 3).join(" / ") ?? "", params, 0);
      continue;
    }
    let checks: Check[];
    try { checks = runChecks(b.parts, intentOf({ template, params })); } catch (e) { note(template, `CHECKS CRASH ${(e as Error).message.slice(0, 80)}`, "", params, b.parts.length); continue; }
    counts[template]!.ms += performance.now() - t0;
    const bad = checks.filter((c) => c.state === "FAIL" || c.state === "SKIP").map((c) => ({ c, line: `${c.state} ${c.rule} ${c.name}` }));
    const real = bad.filter((x) => !KNOWN.some((k) => k.test(x.line)));
    const json = JSON.stringify(b.parts);
    if (json.includes("null")) note(template, "NOT-A-NUMBER in a part", "a part's numbers came out NaN or missing", params, b.parts.length);
    if (JSON.stringify(build(params).parts) !== json) note(template, "TWO BUILDS DIFFER", "the same design built twice gave different parts", params, b.parts.length);
    for (const x of real) note(template, x.line, `${x.c.measured}${x.c.parts?.length ? ` [${x.c.parts.slice(0, 3).join("; ")}]` : ""}`, params, b.parts.length);
    if (!real.length && bad.length) counts[template]!.known++;
    else if (!real.length) counts[template]!.pass++;
  }
}

// ---- modelled solids (step 2.19)

let state = SEED;
const rnd = () => ((state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff) / 2 ** 31); // imul: a plain multiply drops digits and soon repeats
const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)]!;
const chance = (p: number) => rnd() < p;
const snap = (x: number) => Math.round(x * 16) / 16;

type P2 = [number, number];
type Range = [number, number];
/** One closed curve of a plan, added or (a hole) taken away. */
type Curve = { sign: 1 | -1 } & ({ poly: P2[] } | { c: P2; r: number });
/** A solid with one plan all the way along a world axis (0 X, 1 Y, 2 Z); the plan is in the other two axes, in order. */
interface Bar { axis: 0 | 1 | 2; along: Range; plan: Curve[]; steps: (name: string, more: object) => unknown[] }

const area = (c: Curve) => c.sign * ("r" in c ? Math.PI * c.r ** 2 : Math.abs(c.poly.reduce((n, [x, y], i) => { const [p, q] = c.poly[(i + 1) % c.poly.length]!; return n + x * q - p * y; }, 0)) / 2);
const barVolume = (b: Bar) => b.plan.reduce((n, c) => n + area(c), 0) * (b.along[1] - b.along[0]);
const edges = (poly: P2[]): [P2, P2][] => poly.map((p, i) => [p, poly[(i + 1) % poly.length]!]);
const lap = (a: Range, b: Range) => Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0]));

/** Where a line at t (the plan's first axis) is inside a curve, as ranges of the second. */
function chords(c: Curve, t: number): Range[] {
  if ("r" in c) { const h = c.r ** 2 - (t - c.c[0]) ** 2; return h > 0 ? [[c.c[1] - Math.sqrt(h), c.c[1] + Math.sqrt(h)]] : []; }
  const hits = edges(c.poly).filter(([a, b]) => (a[0] > t) !== (b[0] > t)).map(([a, b]) => a[1] + ((t - a[0]) / (b[0] - a[0])) * (b[1] - a[1])).sort((a, b) => a - b);
  return hits.flatMap((y, i) => (i % 2 ? [] : [[y, hits[i + 1]!] as Range]));
}
/** The t of each place two curves cross, and of each curve's own corners and ends. */
function bends(a: Curve, b: Curve): number[] {
  const own = (c: Curve) => ("r" in c ? [c.c[0] - c.r, c.c[0] + c.r] : c.poly.map((p) => p[0]));
  const at: number[] = [...own(a), ...own(b)];
  if ("r" in a && "r" in b) {
    const dx = b.c[0] - a.c[0], dy = b.c[1] - a.c[1], d2 = dx * dx + dy * dy, k = (d2 + a.r ** 2 - b.r ** 2) / 2, h = a.r ** 2 * d2 - k * k;
    if (d2 > 0 && h > 0) at.push(a.c[0] + (k * dx - Math.sqrt(h) * dy) / d2, a.c[0] + (k * dx + Math.sqrt(h) * dy) / d2);
  } else if ("poly" in a && "poly" in b) {
    for (const [p, q] of edges(a.poly)) for (const [r, s] of edges(b.poly)) {
      const ux = q[0] - p[0], uy = q[1] - p[1], vx = s[0] - r[0], vy = s[1] - r[1], det = ux * vy - uy * vx;
      const k = ((r[0] - p[0]) * vy - (r[1] - p[1]) * vx) / det;
      if (det !== 0 && k > 0 && k < 1) at.push(p[0] + k * ux);
    }
  } else {
    const [round, flat] = "r" in a ? [a, b as { poly: P2[] }] : [b as { c: P2; r: number }, a as { poly: P2[] }];
    for (const [p, q] of edges(flat.poly)) {
      const ux = q[0] - p[0], uy = q[1] - p[1], fx = p[0] - round.c[0], fy = p[1] - round.c[1], A = ux * ux + uy * uy, B = fx * ux + fy * uy, h = B * B - A * (fx * fx + fy * fy - round.r ** 2);
      if (h > 0) for (const k of [(-B - Math.sqrt(h)) / A, (-B + Math.sqrt(h)) / A]) if (k > 0 && k < 1) at.push(p[0] + k * ux);
    }
  }
  return at;
}
/** Adds up f from end to end: Simpson's rule between the bends, eased in at each so a round edge's steep start costs nothing. */
function addUp(f: (t: number) => number, at: number[]): number {
  const stops = [...new Set(at)].sort((a, b) => a - b), n = 200; // CAD: strips between two bends, for about 1 part in 1e9
  let total = 0;
  for (let i = 1; i < stops.length; i++) {
    const mid = (stops[i]! + stops[i - 1]!) / 2, half = (stops[i]! - stops[i - 1]!) / 2;
    if (half < 1e-12) continue;
    for (let k = 1; k < n; k++) { const w = (k / n - 0.5) * Math.PI; total += (k % 2 ? 4 : 2) * f(mid + half * Math.sin(w)) * half * Math.cos(w) * (Math.PI / n / 3); }
  }
  return total;
}
/** The volume two bars share, from their plans alone: nothing here asks the modeller. */
function shared(a: Bar, b: Bar): number {
  const swap = (c: Curve): Curve => ("r" in c ? { ...c, c: [c.c[1], c.c[0]] } : { ...c, poly: c.poly.map(([x, y]) => [y, x] as P2) });
  const pairs = (p: Curve[], q: Curve[]) => p.flatMap((x) => q.flatMap((y) => bends(x, y)));
  if (a.axis === b.axis) {
    const long = lap(a.along, b.along);
    const both = (t: number) => a.plan.reduce((n, p) => n + b.plan.reduce((m, q) => m + p.sign * q.sign * chords(p, t).reduce((s, x) => s + chords(q, t).reduce((u, y) => u + lap(x, y), 0), 0), 0), 0);
    return long && long * addUp(both, pairs(a.plan, b.plan));
  }
  // Crossed: step along the axis neither runs along. There each bar is a rectangle, one plan's chord by the other's length.
  const t = 3 - a.axis - b.axis;
  const facing = (one: Bar) => ([0, 1, 2].filter((k) => k !== one.axis)[0] === t ? one.plan : one.plan.map(swap));
  const far = 1e4, wall = ([lo, hi]: Range): Curve => ({ sign: 1, poly: [[-far, lo], [far, lo], [far, hi], [-far, hi]] });
  const pa = facing(a), pb = facing(b);
  const wide = (plan: Curve[], within: Range, at: number) => plan.reduce((n, c) => n + c.sign * chords(c, at).reduce((s, x) => s + lap(x, within), 0), 0);
  return addUp((at) => wide(pa, b.along, at) * wide(pb, a.along, at), [...pairs(pa, [wall(b.along)]), ...pairs(pb, [wall(a.along)])].filter((x) => Math.abs(x) < far));
}

/** A sketch of closed line loops and circles. */
function sketchOf(name: string, plane: SketchPlane, at: number[], curves: ({ poly: P2[] } | { c: P2; r: number })[]) {
  const points: Record<string, P2> = {}, items: Record<string, unknown> = {};
  let p = 0, l = 0, o = 0;
  for (const c of curves) {
    if ("r" in c) { points[`p${++p}`] = c.c; items[`o${++o}`] = { circle: `p${p}`, d: 2 * c.r }; continue; }
    const ids = c.poly.map((xy) => { points[`p${++p}`] = xy; return `p${p}`; });
    ids.forEach((id, i) => { items[`l${++l}`] = { line: [id, ids[(i + 1) % ids.length]] }; });
  }
  return { kind: "sketch", name, plane, at, points, items };
}

/** Mostly 1/16 to 48 in; one in five a very thin or a very long one. */
const aSize = () => (chance(0.2) ? pick([0.0625, 0.125, 96, 120]) : Math.max(0.0625, snap(48 * rnd() ** 2)));
/** Sizes on X, Y and Z; next to another box, it overlaps, or (one time in five on each axis) sits flush with a side. */
function aBox(by?: Range[]): Range[] {
  return [0, 1, 2].map((k) => {
    const s = aSize();
    if (!by) return [0, s];
    const [lo, hi] = by[k]!, over = Math.min(s, hi - lo) / 4, from = chance(0.2) ? pick([lo, hi - s, hi]) : snap(lo - s + over + (hi - lo + s - 2 * over) * rnd());
    return [from, from + s];
  });
}
/** A closed loop in a box: a rectangle, a triangle, a sloped side or an L. */
function aLoop([x0, x1]: Range, [y0, y1]: Range): P2[] {
  const xm = (x0 + x1) / 2, ym = (y0 + y1) / 2;
  return pick<P2[]>([[[x0, y0], [x1, y0], [x1, y1], [x0, y1]], [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], [[x0, y0], [x1, y0], [xm, y1]],
    [[x0, y0], [x1, y0], [xm, y1], [x0, y1]], [[x0, y0], [x1, y0], [x1, ym], [xm, ym], [xm, y1], [x0, y1]]]);
}
function anExtrusion(by?: Range[]): Bar {
  const box = aBox(by), axis = pick([0, 1, 2] as const), [u, w] = [0, 1, 2].filter((k) => k !== axis).map((k) => box[k]!) as [Range, Range];
  const along = box[axis]!, d = along[1] - along[0], poly = aLoop(u, w), small = Math.min(u[1] - u[0], w[1] - w[0]);
  const plan: Curve[] = [{ sign: 1, poly }];
  // A round hole a quarter of the way in, inside every one of the loops.
  if (small >= 0.5 && chance(0.3)) plan.push({ sign: -1, c: [u[0] + (u[1] - u[0]) * 0.4, w[0] + (w[1] - w[0]) * 0.25], r: small / 8 });
  const way = pick(["away", "toward", "both"] as const), front = axis === 1; // away from the viewer is +Y on the front, down and left on the others
  const at = [0, 0, 0]; at[axis] = way === "both" ? (along[0] + along[1]) / 2 : (way === "away") === front ? along[0] : along[1];
  return { axis, along, plan, steps: (name, more) => [sketchOf(`${name} sketch`, (["side", "front", "top"] as const)[axis], at, plan), { kind: "extrude", name, sketch: `${name} sketch`, distance: d, way, ...more }] };
}
/** A plain or hollow round, turned about a line along X, Y or Z. */
function aRound(by?: Range[]): Bar {
  const box = aBox(by), axis = pick([0, 1, 2] as const), [u, w] = [0, 1, 2].filter((k) => k !== axis).map((k) => box[k]!) as [Range, Range];
  const along = box[axis]!, r = Math.min(u[1] - u[0], w[1] - w[0]) / 2, r0 = chance(0.4) ? r / pick([2, 4]) : 0, mid = chance(0.5);
  const c: P2 = mid ? [(u[0] + u[1]) / 2, (w[0] + w[1]) / 2] : [u[0] + r, w[0] + r];
  const plan: Curve[] = [{ sign: 1, c, r }, ...(r0 ? [{ sign: -1, c, r: r0 } as const] : [])];
  const at = axis === 0 ? [0, ...c] : axis === 1 ? [c[0], 0, c[1]] : [...c, 0];
  const across: P2[] = [[r0, along[0]], [r, along[0]], [r, along[1]], [r0, along[1]]], x = axis === 0;
  return { axis, along, plan, steps: (name, more) => [sketchOf(`${name} sketch`, axis === 1 ? "top" : "front", at, [{ poly: x ? across.map(([a, b]) => [b, a]) : across }]), { kind: "revolve", name, sketch: `${name} sketch`, axis: x ? "x" : "y", ...more }] };
}
const boxOf = (b: Bar): Range[] => {
  const ends = (k: number): Range => { const v = b.plan.flatMap((c) => ("r" in c ? [c.c[k]! - c.r, c.c[k]! + c.r] : c.poly.map((p) => p[k]!))); return [Math.min(...v), Math.max(...v)]; };
  const out = [ends(0), ends(1)]; out.splice(b.axis, 0, b.along); return out;
};

/** change: what the last step adds, takes out or keeps. big: the biggest solid in it. common: what the two share. left: what a cut leaves. rounds: two round solids overlap. */
interface Case { drawn: unknown[]; want: number; change: number; big: number; common?: number; left?: number; rounds?: boolean }
type Op = "join" | "cut" | "intersect";
/** Two bars made one: by a Combine step, or by an extrude or a revolve that joins or cuts. */
function two(op: Op, a: Bar, b: Bar, combine: boolean): Case {
  const [va, vb, common] = [barVolume(a), barVolume(b), shared(a, b)];
  const drawn = combine ? [...a.steps("A", {}), ...b.steps("B", {}), { kind: "combine", name: "Made one", into: "A", tool: "B", op }] : [...a.steps("A", {}), ...b.steps("B", { op, into: "A" })];
  return { drawn, want: op === "join" ? va + vb - common : op === "cut" ? va - common : common, change: op === "join" ? vb - common : common, big: Math.max(va, vb), common, left: va - common, rounds: common > 0 && a.plan.some((c) => "r" in c) && b.plan.some((c) => "r" in c) };
}
const aBar = (by?: Range[]) => (chance(0.6) ? anExtrusion(by) : aRound(by));
const combined = (op: Op) => (): Case => { const a = aBar(); return two(op, a, aBar(boxOf(a)), true); };
const extruded = (): Case => {
  const a = anExtrusion(), v = barVolume(a);
  return chance(0.4) ? { drawn: a.steps("A", {}), want: v, change: v, big: v } : two(pick(["join", "cut"]), a, anExtrusion(boxOf(a)), false);
};
const revolved = (): Case => {
  if (chance(0.5)) { const a = aRound(); return two(pick(["join", "cut"]), a, aRound(boxOf(a)), false); }
  // Part of a turn of any loop: Pappus, its area times how far its middle travels, summed over the loop's edges.
  const x0 = chance(0.3) ? 0 : aSize(), poly = aLoop([x0, x0 + aSize()], [0, aSize()]), angle = pick([360, 270, 180, 90, 45, Math.ceil(rnd() * 360)]);
  const moment = Math.abs(edges(poly).reduce((n, [p, q]) => n + (p[0] + q[0]) * (p[0] * q[1] - q[0] * p[1]), 0)) / 6, v = (moment * angle * Math.PI) / 180;
  return { drawn: [sketchOf("A sketch", pick(["front", "top", "side"] as const), [0, 0, 0], [{ poly }]), { kind: "revolve", name: "A", sketch: "A sketch", axis: "y", angle }], want: v, change: v, big: v };
};

/** Builds one drawn list as the 3D view does: a refusal in words, or the one part's numbers and picture. */
function model(drawn: unknown[]): { no: string } | { volume: number; flat: boolean; pieces: number; text: string } {
  const { infos, drawn: list } = walk(checkDesign({ schema: SCHEMA, customer: "Shop Stock", job: "Sweep", item: "Solid", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn }));
  const stuck = infos.find((i) => i.state !== "built");
  if (stuck) return { no: stuck.why ?? stuck.state };
  const part = replayDrawn(list).get("A")!, bad = part.steps.find((s) => s.status !== "ok");
  if (bad) return { no: bad.message ?? bad.status };
  const m = measure(part.body!), mesh = part.body!.mesh({ tolerance: 0.005, angularTolerance: 0.2 }); // CAD: the 3D view's fineness
  return { volume: m.volume, flat: part.body!.faces.every((f) => f.geomType === "PLANE"), pieces: part.body!.solids.length, text: JSON.stringify([m, mesh.vertices, mesh.triangles]) };
}

// How far the two ways may differ. Held against the change, not the whole part, so a small wrong cut in a big part shows.
const LIMIT = 1e-6; // CAD: share of the change
const ROUNDS = 1e-4; // CAD: share of the change where two rounds cross and the result has a curved face
const NOISE = 5e-11; // CAD: share of the biggest solid, for rounding in a measured volume (2e-11 is the most seen in 15,000)
let worst = 0;
/** N cases of one kind. The same few over and over prove little, so it stops the run when more than 1 in 100 are repeats. */
function varied(kind: string, make: () => Case): [string, Case[]] {
  const cases = Array.from({ length: N }, make), different = new Set(cases.map((c) => JSON.stringify(c.drawn))).size;
  if (different < 0.99 * N) throw new Error(`Only ${different} of the ${N} ${kind} solids are different, so this sweep would prove little. Fix the random numbers.`);
  return [kind, cases];
}
async function sweepSolids(kind: string, cases: Case[]) {
  counts[kind] = { pass: 0, refused: 0, problem: 0, known: 0, ms: 0 };
  for (const c of cases) {
    const size = JSON.stringify(c.drawn).length, t0 = performance.now();
    const wrong = (key: string, what: string) => note(kind, key, what, { drawn: c.drawn }, size);
    const look = (key: string, what: string) => {
      const k = `${kind} | ${key}`, had = looks.get(k), n = (had?.n ?? 0) + 1;
      looks.set(k, had && had.parts <= size ? { ...had, n } : { template: kind, key, what, params: { drawn: c.drawn }, parts: size, n });
    };
    await new Promise(setImmediate); // the modeller gives a solid's memory back only between turns
    let r: ReturnType<typeof model>;
    try { r = model(c.drawn); } catch (e) {
      if (!(e instanceof Refusal)) { wrong(`CRASH ${String((e as Error)?.message ?? e).slice(0, 80)}`, ""); continue; }
      r = { no: e.message };
    }
    counts[kind]!.ms += performance.now() - t0;
    if ("no" in r) {
      const w = r.no.replace(/[\d\-\/."]+/g, "#").slice(0, 110);
      if (/does not (overlap|touch)/.test(r.no) && c.common! > 1e-6) wrong("REFUSED AS APART, but they share steel", `${r.no} They share ${c.common}.`);
      else if (/cut leaves nothing/.test(r.no) && c.left! > 1e-6) wrong("REFUSED AS NOTHING LEFT, but some is", `${r.no} ${c.left} is left.`);
      else {
        // Refused in words, and nothing wrong is kept, but the size was a good one.
        if (/the modeller|did not produce/.test(r.no)) look("THE MODELLER GAVE UP ON A GOOD SIZE", r.no);
        counts[kind]!.refused++; refusals.set(`${kind} | ${w}`, (refusals.get(`${kind} | ${w}`) ?? 0) + 1);
      }
      continue;
    }
    const off = Math.abs(r.volume - c.want), limit = (c.rounds && !r.flat ? ROUNDS : LIMIT) * c.change + NOISE * c.big, before = counts[kind]!.problem;
    if (r.text.includes("null")) wrong("NOT-A-NUMBER in a solid", "its volume, area, box or picture came out NaN or missing");
    if (!(off <= limit)) wrong("WRONG VOLUME", `the modeller says ${r.volume}, worked out ${c.want}, may be off by ${limit}`);
    else worst = Math.max(worst, off / limit);
    const again = model(c.drawn);
    if (!("text" in again) || again.text !== r.text) wrong("TWO BUILDS DIFFER", "the same solid built twice gave different numbers or a different picture");
    if (r.pieces !== 1) look("ONE PART IN SEVERAL PIECES", `${r.pieces} pieces under one name`);
    if (counts[kind]!.problem === before) counts[kind]!.pass++;
  }
}

/** A bar (case.bar@1): a case with an appliance the client gave in its first bay, now and then standing on the room floor. */
function aBarCase(): Record<string, unknown> {
  const p = aCase(), [first, ...rest] = p.bays as { w: number }[], onFloor = chance(0.3);
  const { shelves: _shelves, dividers: _dividers, ...others } = p;
  return { ...others, ...(rest.length ? { dividers: true } : {}), bays: [{ w: first!.w, appliance: { kind: pick(["fridge", "freezer"]), w: first!.w, h: Math.min(34, (p.H as number) - pick([8, 12])), ...(onFloor ? { on_floor: true } : {}) } }, ...rest] };
}

const many = (f: () => Record<string, unknown>) => () => Array.from({ length: N }, f);
const t0 = performance.now();
const solids = [varied("extruded", extruded), varied("revolved", revolved), ...(["join", "cut", "intersect"] as const).map((op) => varied(`combine ${op}`, combined(op)))];
sweep(consoleCase.ID, consoleCase.build, many(aCase));
sweep(bedPicket.ID, bedPicket.build, many(aPicket));
sweep(bedPlatform.ID, bedPlatform.build, many(aPlatform));
sweep(tableConference.ID, tableConference.build, allTables);
sweep(tableLeg.ID, tableLeg.build, many(aLegTable));
sweep(cabinet.ID, cabinet.build, many(aCase));
sweep(bar.ID, bar.build, many(aBarCase));
await initKernel();
for (const [kind, cases] of solids) await sweepSolids(kind, cases);

console.log(`SWEEP seed ${SEED}, ${N} per template and kind of solid, ${((performance.now() - t0) / 1000).toFixed(1)} s`);
for (const [t, c] of Object.entries(counts)) {
  const built = c.pass + c.known + c.problem;
  console.log(`  ${t}: ${c.pass} pass, ${c.refused} refused, ${c.problem} problem lines; ${built ? (c.ms / Math.max(1, c.pass + c.known)).toFixed(0) : "-"} ms a design`);
}
console.log(`  solids: the closest volume that passed used ${(100 * worst).toFixed(0)}% of its limit; ${Math.round(process.memoryUsage().rss / 2 ** 20)} MB used`);
console.log(`PROBLEMS ${problems.size} kinds`);
const show = (p: Problem) => console.log(`\n## ${p.template} | ${p.key}\n   ${p.what.slice(0, 400)}\n   simplest (size ${p.parts}): ${JSON.stringify(p.params)}`);
[...problems.values()].sort((a, b) => a.key.localeCompare(b.key)).forEach(show);
if (looks.size) console.log(`\nWORTH A LOOK ${looks.size} kinds (these do not fail the run)`);
for (const p of looks.values()) show({ ...p, key: `${p.key}, ${p.n} times` });
if (process.argv.includes("--refusals")) {
  console.log("\nREFUSALS (most common first)");
  for (const [k, n] of [...refusals].sort((a, b) => b[1] - a[1]).slice(0, 15)) console.log(`  ${n}  ${k}`);
}
process.exitCode = problems.size ? 1 : 0;
