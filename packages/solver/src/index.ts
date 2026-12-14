// WORKLIST D3 (sketcher spec section 5): Ivaldi's own sketch solver interface. planegcs (FreeCAD's 2D constraint solver,
// LGPL-2.1+, a separate WASM library) is the engine behind it; nothing outside this file knows that, so it can be swapped.
// A sketch goes in, a solved copy comes out with what is loose and which locks fight. The sketch given is never changed.
import { init_planegcs_module, GcsWrapper, SolveStatus, type SketchPrimitive } from "@salusoft89/planegcs";
import { isFromSketch, Refusal, sketchesOf, type DrawnSketch, type DrawnStep, type LockKind, type SketchLock } from "@gerarden-cad/core";

export interface SolveOptions {
  /** A point being dragged and where the pointer has it: pulled there as far as the locks allow. */
  drag?: { point: string; to: [number, number] };
}
export interface SolveResult {
  /** The sketch with its points moved to hold every lock (the given one, unchanged, when status is not "solved"). */
  sketch: DrawnSketch;
  /** solved: every lock holds. fight: some locks cannot hold together, nothing moved. failed: no answer found, nothing moved. */
  status: "solved" | "fight" | "failed";
  /** How many ways the sketch can still move (0 is fully sized); null when there is no answer. */
  dof: number | null;
  /** Points that can still move, by id (empty when fully sized). */
  loose: string[];
  /** Locks that cannot hold together, by id (empty unless status is "fight"). */
  fights: string[];
  /** Locks that say what others already say, by id (the sketch still solves). */
  redundant: string[];
  /** The plain-words line for the status bar. */
  message: string;
}

type Prim = SketchPrimitive;
type ModuleType = Awaited<ReturnType<typeof init_planegcs_module>>;
let loading: Promise<ModuleType> | undefined;
let wasmFile: string | undefined;
/** Where the WASM file is, for a page or server that keeps it somewhere the package's own folder is not (a URL or a path). Before the first solve only. */
export function configureSolver(o: { wasmFile: string }): void {
  if (loading) throw new Error("The solver's WASM file must be set before the first solve.");
  wasmFile = o.wasmFile;
}
/** Has anything been solved yet? The WASM loads on the first solve and not before, so a page that never solves never pays for it. */
export const solverLoaded = (): boolean => loading !== undefined;
/** The WASM module, loaded once per process or page, on the first solve. */
const wasm = (): Promise<ModuleType> => (loading ??= init_planegcs_module({ print: () => {}, printErr: () => {}, ...(wasmFile ? { locateFile: () => wasmFile as string } : {}) }));

/** How close every lock must hold, in inches, and how many steps the solver may take to get there. */
const CONVERGED = 1e-10;
const MOST_STEPS = 400;
const ARC_TURN = 2 * Math.PI;

/** The lock's words, for the status line ("l1 is level"). */
export function lockWords(k: SketchLock): string {
  const kind = (Object.keys(k) as (LockKind | "value")[]).find((x) => x !== "value") as LockKind;
  const v = k[kind], list = Array.isArray(v) ? v : [v], v1 = list[0], value = k.value;
  const [a, b, c] = list;
  switch (kind) {
    case "horizontal": return `${v1} is level`;
    case "vertical": return `${v1} is plumb`;
    case "fixed": return `${v1} is fixed`;
    case "coincident": return `${a} and ${b} are together`;
    case "on": return `${a} is on ${b}`;
    case "parallel": return `${a} and ${b} are parallel`;
    case "square": return `${a} is square to ${b}`;
    case "equal": return `${a} and ${b} are equal`;
    case "tangent": return `${a} and ${b} are tangent`;
    case "symmetric": return `${a} and ${b} mirror each other about ${c}`;
    case "midpoint": return `${a} is the middle of ${b}`;
    case "size": return `${v1} is ${value}`;
    case "distance": return `${a} is ${value} from ${b}`;
    case "across": return `${b} is ${value} across from ${a}`;
    case "up": return `${b} is ${value} up from ${a}`;
    case "angle": return `${a} is at ${value} degrees to ${b}`;
  }
}

const lockKind = (k: SketchLock): LockKind => (Object.keys(k) as (LockKind | "value")[]).find((x) => x !== "value") as LockKind;

/** What the solver is told: the sketch's points, items and locks as planegcs primitives, points first (a line names lower ids). */
function primitivesOf(s: DrawnSketch): Prim[] {
  const out: Prim[] = [];
  for (const [id, p] of Object.entries(s.points)) out.push({ id, type: "point", x: p[0], y: p[1], fixed: false });
  const P = s.points;
  const ang = (c: string, p: string) => Math.atan2(P[p]![1] - P[c]![1], P[p]![0] - P[c]![0]);
  const rad = (c: string, p: string) => Math.hypot(P[p]![0] - P[c]![0], P[p]![1] - P[c]![1]);
  for (const [id, it] of Object.entries(s.items)) {
    if ("line" in it) out.push({ id, type: "line", p1_id: it.line[0], p2_id: it.line[1] });
    else if ("circle" in it) out.push({ id, type: "circle", c_id: it.circle, radius: it.d / 2 });
    else {
      const [c, a, b] = it.arc;
      let end = ang(c, b);
      const start = ang(c, a);
      if (end <= start) end += ARC_TURN;
      out.push({ id, type: "arc", c_id: c, radius: rad(c, a), start_angle: start, end_angle: end, start_id: a, end_id: b });
      out.push({ id: `${id}:rules`, type: "arc_rules", a_id: id });
    }
  }
  for (const [id, k] of Object.entries(s.locks ?? {})) out.push(...lockPrims(s, id, k));
  return out;
}

/** One lock as the planegcs constraints that mean it; each is named `kN` or `kN:n` so a fight can be traced back to the lock. */
function lockPrims(s: DrawnSketch, id: string, k: SketchLock): Prim[] {
  const kind = lockKind(k), v = k[kind], list = Array.isArray(v) ? v : [v as string];
  const [a, b, c] = list as string[];
  const value = k.value ?? 0;
  const it = (x: string) => s.items[x]!;
  const isLine = (x: string) => "line" in it(x), isArc = (x: string) => "arc" in it(x), isCircle = (x: string) => "circle" in it(x);
  const ends = (x: string): [string, string] => (it(x) as { line: [string, string] }).line;
  const sub = (n: number) => `${id}:${n}`;
  switch (kind) {
    case "horizontal": return [{ id, type: "horizontal_l", l_id: a! }];
    case "vertical": return [{ id, type: "vertical_l", l_id: a! }];
    case "fixed": return [
      { id: sub(1), type: "coordinate_x", p_id: a!, x: s.points[a!]![0] },
      { id: sub(2), type: "coordinate_y", p_id: a!, y: s.points[a!]![1] },
    ];
    case "coincident": return [{ id, type: "p2p_coincident", p1_id: a!, p2_id: b! }];
    case "on": return [isLine(b!) ? { id, type: "point_on_line_pl", p_id: a!, l_id: b! } : isArc(b!) ? { id, type: "point_on_arc", p_id: a!, a_id: b! } : { id, type: "point_on_circle", p_id: a!, c_id: b! }];
    case "parallel": return [{ id, type: "parallel", l1_id: a!, l2_id: b! }];
    case "square": return [{ id, type: "perpendicular_ll", l1_id: a!, l2_id: b! }];
    case "equal":
      if (isLine(a!)) return [{ id, type: "equal_length", l1_id: a!, l2_id: b! }];
      if (isCircle(a!) && isCircle(b!)) return [{ id, type: "equal_radius_cc", c1_id: a!, c2_id: b! }];
      if (isArc(a!) && isArc(b!)) return [{ id, type: "equal_radius_aa", a1_id: a!, a2_id: b! }];
      return isCircle(a!) ? [{ id, type: "equal_radius_ca", c1_id: a!, a2_id: b! }] : [{ id, type: "equal_radius_ca", c1_id: b!, a2_id: a! }];
    case "tangent":
      if (isArc(a!) && isArc(b!)) return [{ id, type: "tangent_aa", a1_id: a!, a2_id: b! }];
      return isLine(a!) ? [{ id, type: "tangent_la", l_id: a!, a_id: b! }] : [{ id, type: "tangent_la", l_id: b!, a_id: a! }];
    case "symmetric": return [{ id, type: "p2p_symmetric_ppl", p1_id: a!, p2_id: b!, l_id: c! }];
    case "midpoint": return [
      { id: sub(1), type: "point_on_line_pl", p_id: a!, l_id: b! },
      { id: sub(2), type: "point_on_perp_bisector_pl", p_id: a!, l_id: b! },
    ];
    case "size":
      if (isLine(a!)) { const [p, q] = ends(a!); return [{ id, type: "p2p_distance", p1_id: p, p2_id: q, distance: value }]; }
      return isCircle(a!) ? [{ id, type: "circle_diameter", c_id: a!, diameter: value }] : [{ id, type: "arc_diameter", a_id: a!, diameter: value }];
    case "distance":
      return a![0] === "p" && b![0] === "p" ? [{ id, type: "p2p_distance", p1_id: a!, p2_id: b!, distance: value }] : [{ id, type: "p2l_distance", p_id: a!, l_id: b!, distance: value }];
    case "across": return [{ id, type: "difference", param1: { o_id: a!, prop: "x" }, param2: { o_id: b!, prop: "x" }, difference: value }];
    case "up": return [{ id, type: "difference", param1: { o_id: a!, prop: "y" }, param2: { o_id: b!, prop: "y" }, difference: value }];
    case "angle": return [{ id, type: "l2l_angle_ll", l1_id: a!, l2_id: b!, angle: value * Math.PI / 180 }];
  }
}

/** The lock a constraint id belongs to. */
const lockOf = (cid: string): string => cid.split(":")[0]!;
const uniq = (xs: string[]): string[] => [...new Set(xs)];

interface Run { status: "solved" | "fight" | "failed"; dof: number; wrapper: GcsWrapper; fights: string[]; redundant: string[] }

/** planegcs writes progress lines to the console from inside the WASM; they are not ours, so the solver call is made with the console quiet. */
function quietly<T>(f: () => T): T {
  const c = (globalThis as unknown as { console: { log: (...a: unknown[]) => void } }).console, log = c.log;
  c.log = () => {};
  try { return f(); } finally { c.log = log; }
}

/** One solve of a set of primitives in a fresh system; the caller reads what it needs and destroys the wrapper. */
async function run(prims: Prim[]): Promise<Run> {
  const mod = await wasm();
  const wrapper = new GcsWrapper(new mod.GcsSystem(), mod);
  wrapper.push_primitives_and_params(prims);
  wrapper.set_convergence_threshold(CONVERGED);
  wrapper.set_max_iterations(MOST_STEPS);
  const code = quietly(() => wrapper.solve());
  const ok = code === SolveStatus.Success || code === SolveStatus.Converged;
  const { dof, conflicting, redundant } = quietly(() => ({
    dof: wrapper.gcs.dof(),
    conflicting: wrapper.has_gcs_conflicting_constraints() ? wrapper.get_gcs_conflicting_constraints() : [],
    redundant: wrapper.has_gcs_redundant_constraints() ? wrapper.get_gcs_redundant_constraints() : [],
  }));
  if (conflicting.length) return { status: "fight", dof, wrapper, fights: uniq(conflicting.map(lockOf)), redundant: [] };
  return { status: ok ? "solved" : "failed", dof, wrapper, fights: [], redundant: uniq(redundant.map(lockOf)) };
}

/** The sketch with the solved points and circle sizes written back (a copy). */
function applied(s: DrawnSketch, w: GcsWrapper): DrawnSketch {
  w.apply_solution();
  const out = JSON.parse(JSON.stringify(s)) as DrawnSketch;
  const byId = new Map(w.sketch_index.get_primitives().map((p) => [p.id, p] as const));
  for (const id of Object.keys(out.points)) {
    const p = byId.get(id) as { x: number; y: number } | undefined;
    if (p) out.points[id] = [p.x + 0, p.y + 0];
  }
  for (const [id, it] of Object.entries(out.items)) {
    if (!("circle" in it)) continue;
    const c = byId.get(id) as { radius: number } | undefined;
    if (c) it.d = 2 * c.radius;
  }
  return out;
}

/** A point can still move along an axis when pinning it there takes one more freedom away. */
async function looseOf(s: DrawnSketch, solved: DrawnSketch, prims: Prim[], dof: number): Promise<string[]> {
  const loose: string[] = [];
  for (const id of Object.keys(solved.points)) {
    const [x, y] = solved.points[id]!;
    let moves = false;
    for (const pin of [{ id: "pin", type: "coordinate_x", p_id: id, x }, { id: "pin", type: "coordinate_y", p_id: id, y }] as Prim[]) {
      const r = await run([...prims, pin]);
      try { if (r.status === "solved" && r.dof < dof) moves = true; } finally { r.wrapper.destroy_gcs_module(); }
      if (moves) break;
    }
    if (moves) loose.push(id);
  }
  return loose;
}

const SMALLEST = 1e-6;
/** The items a solve flattened to nothing: a line with both ends together, an arc whose ends sit on its centre, a circle of no size. */
function collapsed(s: DrawnSketch): string[] {
  const P = s.points, d = (a: string, b: string) => Math.hypot(P[a]![0] - P[b]![0], P[a]![1] - P[b]![1]);
  return Object.entries(s.items).filter(([, it]) => "line" in it ? d(it.line[0], it.line[1]) < SMALLEST : "arc" in it ? d(it.arc[0], it.arc[1]) < SMALLEST || d(it.arc[1], it.arc[2]) < SMALLEST : it.d < SMALLEST).map(([id]) => id);
}
/** The locks that name any of these items. */
function lockIdsOn(s: DrawnSketch, items: string[]): string[] {
  const named = (k: SketchLock) => { const v = k[lockKind(k)]; return (Array.isArray(v) ? v : [v]) as string[]; };
  const hit = Object.entries(s.locks ?? {}).filter(([, k]) => named(k).some((x) => items.includes(x))).map(([id]) => id);
  return hit;
}

/** The fewest locks that still flatten these items: each lock that names one is taken off, and kept off if they stay flat without it. */
async function culprits(s: DrawnSketch, flat: string[]): Promise<string[]> {
  const candidates = lockIdsOn(s, flat);
  const off = new Set<string>();
  for (const id of candidates) {
    off.add(id);
    const trial = JSON.parse(JSON.stringify(s)) as DrawnSketch;
    for (const k of off) delete trial.locks![k];
    const r = await run(primitivesOf(trial));
    try {
      const still = r.status === "solved" && collapsed(applied(trial, r.wrapper)).some((x) => flat.includes(x));
      if (!still) off.delete(id);
    } finally { r.wrapper.destroy_gcs_module(); }
  }
  const left = candidates.filter((k) => !off.has(k));
  // Name the lock that tipped it and the locks that share its items: those are the ones to choose between.
  const items = (k: string) => { const v = s.locks![k]![lockKind(s.locks![k]!)]; return (Array.isArray(v) ? v : [v]) as string[]; };
  const mine = new Set(left.flatMap(items));
  return left.length ? candidates.filter((k) => left.includes(k) || items(k).some((x) => mine.has(x) && flat.includes(x))) : candidates;
}

/** The status line for a fight: "These locks fight: k1 (l1 is level), k5 (l1 is plumb). Take one off." */
function fightWords(s: DrawnSketch, ids: string[]): string {
  return `These locks fight: ${ids.map((k) => `${k} (${s.locks?.[k] ? lockWords(s.locks[k]!) : "a lock"})`).join(", ")}. Take one off.`;
}

/** Solves a sketch: holds every lock, moving the points as little as it can; says what is loose, and which locks fight. */
export async function solveSketch(given: DrawnSketch, opts: SolveOptions = {}): Promise<SolveResult> {
  const s = JSON.parse(JSON.stringify(given)) as DrawnSketch;
  const base = primitivesOf(s);
  const unmoved = (status: "fight" | "failed", message: string, fights: string[] = []): SolveResult => ({ sketch: given, status, dof: null, loose: [], fights, redundant: [], message });

  // Without a drag: one solve says whether the locks can hold at all.
  const first = await run(base);
  try {
    if (first.status === "fight") return unmoved("fight", fightWords(s, first.fights), first.fights);
    if (first.status === "failed") return unmoved("failed", "The solver found no shape that holds every lock. Take the last lock off.");
  } finally { first.wrapper.destroy_gcs_module(); }

  let out: DrawnSketch, solved: Run;
  if (opts.drag) {
    const { point, to } = opts.drag;
    const from = s.points[point];
    if (!from) throw new Error(`There is no point ${point} to drag.`);
    // Pull the point as far toward the pointer as the locks allow: the whole way if they let it, else the furthest step that holds.
    let t = 1, best: Run | undefined;
    for (let tries = 0; tries < 12; tries++, t /= 2) {
      const goal = [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
      const r = await run([...base,
        { id: "drag_x", type: "coordinate_x", p_id: point, x: goal[0]!, temporary: true },
        { id: "drag_y", type: "coordinate_y", p_id: point, y: goal[1]!, temporary: true }]);
      if (r.status === "solved") { best = r; break; }
      r.wrapper.destroy_gcs_module();
    }
    if (!best) {
      const r = await run(base);
      best = r;
    }
    solved = best;
  } else solved = await run(base);

  try {
    out = applied(s, solved.wrapper);
    // A line that shrank to a point, or an arc to nothing, "holds" every lock and means nothing: those locks fight.
    const squashed = collapsed(out);
    if (squashed.length) {
      const fights = await culprits(s, squashed);
      return unmoved("fight", fightWords(s, fights), fights);
    }
    if (opts.drag) {
      // dof is read without the drag: the drag is a pull, not a lock.
      const d = await run(primitivesOf(out));
      const dof = d.dof; d.wrapper.destroy_gcs_module();
      solved = { ...solved, dof };
    }
    const dof = solved.dof;
    const loose = dof > 0 ? await looseOf(s, out, primitivesOf(out), dof) : [];
    const redundant = solved.redundant;
    const message = dof === 0 ? "Fully sized." : `${dof} ${dof === 1 ? "size" : "sizes"} to go: ${loose.join(", ")} can still move.`;
    return { sketch: out, status: "solved", dof, loose, fights: [], redundant, message: redundant.length ? `${message} ${redundant.join(", ")} repeat${redundant.length === 1 ? "s" : ""} what other locks say.` : message };
  } finally { solved.wrapper.destroy_gcs_module(); }
}

/**
 * A design file's rule (sketcher spec section 5): a plate made from a sketch needs that sketch fully sized, so a loose
 * plate never reaches the laser. Core is plain and synchronous and cannot solve, so the server, the worker and the command
 * line call this before they build. Returns the list with each used sketch replaced by its solved points. Throws a Refusal naming the plate and its sketch; a sketch no plate names may stay half drawn.
 */
export async function checkSketchesSized(drawn: readonly DrawnStep[] | undefined): Promise<DrawnStep[]> {
  const list = drawn ?? [];
  const asked = list.filter(isFromSketch);
  if (!asked.length) return [...list];
  const sketches = new Map(sketchesOf(list).map((k) => [k.name, k] as const));
  const said = new Map<string, Awaited<ReturnType<typeof solveSketch>>>();
  for (const plate of asked) {
    const sk = sketches.get(plate.sketch);
    if (!sk) continue; // core's checkDrawn refuses a missing sketch in its own words
    if (!said.has(sk.name)) said.set(sk.name, await solveSketch(sk));
    const r = said.get(sk.name)!;
    if (r.status === "solved" && r.dof === 0) continue;
    const advice = r.status === "solved" ? " Size it, then make the plate." : "";
    throw new Refusal(`"${plate.name}" is made from "${sk.name}", which is not fully sized: ${r.message}${advice}`);
  }
  // The points a plate is cut from are the solved ones, so a sketch edited by hand or by a connector cannot drift from its locks.
  return list.map((d) => (d.kind === "sketch" && said.get((d as DrawnSketch).name)?.status === "solved" ? said.get((d as DrawnSketch).name)!.sketch : d));
}
