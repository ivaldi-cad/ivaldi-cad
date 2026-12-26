// WORKLIST D3 (sketcher spec section 5): Ivaldi's own sketch solver interface. planegcs (FreeCAD's 2D constraint solver,
// LGPL-2.1+, a separate WASM library) is the engine behind it; nothing outside this file knows that, so it can be swapped.
// A sketch goes in, a solved copy comes out with what is loose and which locks fight. The sketch given is never changed.
import { init_planegcs_module, GcsWrapper, SolveStatus, type SketchPrimitive } from "@salusoft89/planegcs";
import { checkSketch, isFromSketch, LOCK_KINDS, lockWords, neverHolds, Refusal, sketchesOf, type DrawnSketch, type DrawnStep, type LockKind, type SketchLock } from "@gerarden-cad/core";
import { isObject } from "@gerarden-cad/core/drawn-common";
import { allHold, pieces, repeats, resized, settled, whatMoves } from "./loose.ts";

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
  /** Points that can still move, then circles whose size can change, by id (empty when fully sized). */
  loose: string[];
  /** Locks that cannot hold together, by id (empty unless status is "fight"). */
  fights: string[];
  /** Locks that say what others already say, by id: with all of them taken off nothing more can move. */
  redundant: string[];
  /** The plain-words line for the status bar. */
  message: string;
}

type Prim = SketchPrimitive;
type ModuleType = Awaited<ReturnType<typeof init_planegcs_module>>;
/** The engine, how to put it back as it was when it had just loaded, and whether it broke off in the middle of a question. */
interface Engine { mod: ModuleType; renew: () => void; broke?: boolean }
let loading: Promise<Engine> | undefined;
let wasmFile: string | undefined;
/** Where the WASM file is, for a page or server that keeps it somewhere the package's own folder is not (a URL or a path). Before the first solve only. */
export function configureSolver(o: { wasmFile: string }): void {
  if (loading) throw new Error("The solver's WASM file must be set before the first solve.");
  wasmFile = o.wasmFile;
}
/** Has anything been solved yet? The WASM loads on the first solve and not before, so a page that never solves never pays for it. */
export const solverLoaded = (): boolean => loading !== undefined;
/** The engine, loaded once per process or page, on the first solve. One that would not load is tried again at the next. */
const engine = (): Promise<Engine> => (loading ??= load().catch((e) => { loading = undefined; throw e; }));

/** What Node and a page give that this package's plain types do not name. */
interface Wasm { compile(b: unknown): Promise<unknown>; Instance: new (m: unknown, imports: unknown) => { exports: Record<string, unknown> }; Memory: new () => { buffer: ArrayBuffer } }
interface Platform { WebAssembly: Wasm; URL: new (u: string) => unknown; fetch(u: string): Promise<{ ok: boolean; status: number; arrayBuffer(): Promise<unknown> }>; process?: { getBuiltinModule?(m: string): { readFileSync(f: unknown): unknown } } }
const PAGE = 16384; // CAD: numbers of four bytes in a page of WASM memory
/** Is there anything in this page? Of the engine's 337 two are not empty. A plain loop: 22 million bytes go by it. */
const holds = (page: Int32Array): boolean => { for (let i = 0; i < page.length; i++) if (page[i] !== 0) return true; return false; };

/**
 * Loads the engine and keeps what its memory holds then. The engine lines the numbers of a sketch up by where they lie in memory, and so picks which end of
 * a line gives way: with what was solved before still in it, the same sketch came out inches elsewhere. All it knows is in that memory, so with that put back it
 * is an engine just loaded, for a thousandth of the time. The package's own loader does not hand the memory out, so the file is read here.
 */
async function load(): Promise<Engine> {
  const { WebAssembly: W, URL, fetch, process } = globalThis as unknown as Platform, fs = process?.getBuiltinModule?.("node:fs");
  const file = wasmFile ?? (import.meta as unknown as { resolve(f: string): string }).resolve("@salusoft89/planegcs/dist/planegcs_dist/planegcs.wasm");
  const got = async () => { const res = await fetch(file); if (!res.ok) throw new Error(`${res.status}: ${file}`); return res.arrayBuffer(); };
  const wasm = await W.compile(fs ? fs.readFileSync(file.startsWith("file:") ? new URL(file) : file) : await got());
  let memory!: { buffer: ArrayBuffer };
  const instantiateWasm = (imports: unknown, done: (i: unknown) => void) => {
    const made = new W.Instance(wasm, imports);
    memory = Object.values(made.exports).find((e) => e instanceof W.Memory) as typeof memory;
    done(made);
    return {};
  };
  const mod = await init_planegcs_module({ print: () => {}, printErr: () => {}, instantiateWasm } as unknown as Parameters<typeof init_planegcs_module>[0]);
  const kept: [number, Int32Array][] = [], all = new Int32Array(memory.buffer);
  for (let at = 0; at < all.length; at += PAGE) { const page = all.subarray(at, at + PAGE); if (holds(page)) kept.push([at, page.slice()]); }
  return { mod, renew: () => { for (const [at, page] of kept) all.set(page, at); } };
}

/** How close every lock must hold, in inches, and how many steps the solver may take to get there. */
const CONVERGED = 1e-10;
const MOST_STEPS = 400;
/** Asked a second time a big sketch gets fewer: locks that truly fight use them all up, in a chain of 100 a fourteenth of a second and in one of 200 nearly half a one. */
const BIG = 100, SECOND_STEPS = 100; // CAD: two counts, of locks and of steps
const ARC_TURN = 2 * Math.PI;

const lockKind = (k: SketchLock): LockKind => (Object.keys(k) as (LockKind | "value")[]).find((x) => x !== "value") as LockKind;

/** In a drag, the work that finding repeats may do in a frame: this much, and a quarter of the numbers the engine fills in, which stays under a tenth of what the frame takes. */
const FRAME = 10_000; // CAD: a count, of numbers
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
    case "tangent": {
      if (isArc(a!) && isArc(b!)) return [{ id, type: "tangent_aa", a1_id: a!, a2_id: b! }];
      const [lineId, arcId] = isLine(a!) ? [a!, b!] : [b!, a!];
      const line = it(lineId), arc = it(arcId);
      if (lineId !== arcId && "line" in line && "arc" in arc) {
        const [u, v] = line.line, [centre, start, end] = arc.arc;
        const joins = [start, end].filter((p) => p === u || p === v);
        const span = (p: string, q: string) => {
          const from = s.points[p], to = s.points[q];
          if (!from || !to) return false;
          const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
          return Number.isFinite(length) && length >= SMALLEST;
        };
        if (joins.length === 1 && centre !== u && centre !== v &&
          span(u, v) && span(centre, start) && span(centre, end) && span(start, end)) {
          // The shared endpoint already lies on the arc. Constrain the tangent
          // directly against its radius so the solver can size the joined edges.
          return [{ id, type: "perpendicular_pppp", l1p1_id: u, l1p2_id: v, l2p1_id: centre, l2p2_id: joins[0]! }];
        }
      }
      return [{ id, type: "tangent_la", l_id: lineId, a_id: arcId }];
    }
    case "symmetric": return [{ id, type: "p2p_symmetric_ppl", p1_id: a!, p2_id: b!, l_id: c! }];
    case "midpoint": return [
      { id: sub(1), type: "point_on_line_pl", p_id: a!, l_id: b! },
      { id: sub(2), type: "point_on_perp_bisector_pl", p_id: a!, l_id: b! },
    ];
    case "size": // a line's length, a circle's diameter, an arc's radius
      if (isLine(a!)) { const [p, q] = ends(a!); return [{ id, type: "p2p_distance", p1_id: p, p2_id: q, distance: value }]; }
      return isCircle(a!) ? [{ id, type: "circle_diameter", c_id: a!, diameter: value }] : [{ id, type: "arc_radius", a_id: a!, radius: value }];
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

/** What one solve said: `sketch` is the solved one (the given one when not solved), `spare` the locks, or parts of one, that it left out as repeats. */
interface Run { status: "solved" | "fight" | "failed"; sketch: DrawnSketch; fights: string[]; redundant: string[]; spare: string[] }
/** The pieces that stood right in this solve and in the one before it, and the lock each has to spare: in a drag nearly every piece is asked what it was asked a frame ago. */
let right = new Map<string, string>(), before = right;
/**
 * No lock of this piece moves more than this for an inch of any point: an angle turns by 2 over the length of its line, a point far out on a line swings
 * by how far out it is over that length, and an arc's end by its radius. Infinite when a line has no length.
 */
function steepest({ points, items, locks }: DrawnSketch): number {
  const all = Object.values(points), wide = Math.max(...[0, 1].map((u) => Math.max(...all.map((p) => p[u]!)) - Math.min(...all.map((p) => p[u]!))));
  const ways = Object.values(items).flatMap((it) => "line" in it ? [it.line] : "arc" in it ? [[it.arc[0], it.arc[1]], [it.arc[0], it.arc[2]]] : []);
  for (const k of Object.values(locks ?? {})) if ("symmetric" in k) ways.push((k.symmetric as string[]).slice(0, 2));
  const short = Math.min(...ways.map(([a, b]) => Math.max(...[0, 1].map((u) => Math.abs(points[a!]![u]! - points[b!]![u]!)))));
  return 4 * (1 + wide) * (1 + 1 / short); // CAD: 4 is a bound worked out over every kind of lock (a swing is 2.83 on each of two ends, so 4), not a setting
}
const SHAPES = ["point", "line", "circle", "arc"];
/** Locks that go straight: a number, or two of them, so far from another. */
const STRAIGHT = ["horizontal_l", "vertical_l", "difference", "coordinate_x", "coordinate_y", "p2p_coincident", "circle_diameter", "equal_radius_cc"];
/** Does this lock of the piece go straight in a pull of `inches`? So does the length of a line that is kept level or plumb, when the pull is too short to turn it round. */
const straight = (p: Prim, { items, locks }: DrawnSketch, inches: number): boolean => STRAIGHT.includes(p.type) || (p.type === "p2p_distance" && inches < Number(p.distance) && Object.values(locks!).some((k) => {
  const it = items[(k.horizontal ?? k.vertical) as string];
  return it && "line" in it && it.line.includes(p.p1_id) && it.line.includes(p.p2_id);
}));
/** What the engine is told that keeps more than one number: of such a lock it can leave out a part. */
const PARTS = ["arc_rules", "p2p_coincident", "p2p_symmetric_ppl"];
/**
 * Does every piece hold its locks where it stands, with none to spare, or just one? Then so does the sketch, and nothing moves: the engine checks all it is
 * given against all of it, so 200 locks at once take it far longer than one by one. Says which locks are to spare; undefined when the whole sketch must be asked:
 * which corner gives way, and which of several locks are too many, the engine picks by all it is given. With `bent` a lock to spare is no use, and it stops there.
 *
 * The engine calls a lock empty when it is flat beside the steepest one it is given, the more so the more it is given. So each piece is asked beside a
 * yardstick at least as steep as any lock of the sketch, times all the sketch is made of: what is clean beside that is clean in the whole.
 */
async function standsRight(parts: DrawnSketch[], made: number, bent: boolean): Promise<string[] | undefined> {
  [before, right] = [right, new Map()];
  const scale = 2 ** Math.ceil(Math.log2(made * Math.max(...parts.map(steepest)))); // in steps of two, or each frame would ask every piece anew
  if (!Number.isFinite(scale)) return undefined;
  const yardstick: Prim[] = [{ id: "yard", type: "point", x: 0, y: 0, fixed: false }, { id: "yard:1", type: "coordinate_x", p_id: "yard", x: 0, scale }], spares: string[] = [];
  for (const part of parts) {
    const prims = [...primitivesOf(part), ...yardstick], question = JSON.stringify(prims);
    let spare = before.get(question);
    if (spare === undefined) {
      const r = await run(part, prims);
      if (r.status !== "solved" || JSON.stringify([r.sketch.points, r.sketch.items]) !== JSON.stringify([part.points, part.items])) return undefined;
      if (r.spare.length && (bent || !await justOne(part, prims, r.spare))) return undefined;
      spare = r.spare[0] ?? "";
    }
    right.set(question, spare);
    if (spare) spares.push(spare);
  }
  return spares;
}
/**
 * Is this the one lock too many of its piece, in the whole sketch too? With nothing beside the piece the engine must say the same, and without that lock none may
 * be left over. Then there is one set of locks that say it together, and of those the engine leaves out the one told last, whatever else it is given.
 */
async function justOne(part: DrawnSketch, prims: Prim[], [id, ...more]: string[]): Promise<boolean> {
  // Of two level lines set equal the engine also reads 1e-10 of what is across, and what repeats beside that hangs on the order it takes the locks in.
  if (more.length || prims.some((p) => p.type === "equal_length" || (p.id === id && PARTS.includes(p.type)))) return false;
  return (await run(part)).spare.join() === id && !(await run(part, prims.filter((p) => p.id !== id))).spare.length;
}

/** planegcs writes progress lines to the console from inside the WASM; they are not ours, so the solver call is made with the console quiet. */
function quietly<T>(f: () => T): T {
  const c = (globalThis as unknown as { console: { log: (...a: unknown[]) => void } }).console, log = c.log;
  c.log = () => {};
  try { return f(); } finally { c.log = log; }
}

/**
 * One solve of a sketch, by the engine as it was just loaded. All is read out before anything else can ask it, and the next solve wipes what is left.
 * An engine that breaks off (out of memory) keeps its place in its own stack, which is not in its memory: it is thrown away, also for those already waiting for it.
 */
async function run(s: DrawnSketch, prims = primitivesOf(s), steps = MOST_STEPS): Promise<Run> {
  let own: Engine;
  do own = await engine(); while (own.broke);
  own.renew();
  try {
    return quietly(() => {
      const wrapper = new GcsWrapper(new own.mod.GcsSystem(), own.mod);
      wrapper.push_primitives_and_params(prims);
      wrapper.set_convergence_threshold(CONVERGED);
      wrapper.set_max_iterations(steps);
      const code = wrapper.solve(), ok = code === SolveStatus.Success || code === SolveStatus.Converged;
      const fights = wrapper.has_gcs_conflicting_constraints() ? wrapper.get_gcs_conflicting_constraints() : [];
      const redundant = wrapper.has_gcs_redundant_constraints() ? wrapper.get_gcs_redundant_constraints() : [];
      if (fights.length) return { status: "fight", sketch: s, fights: uniq(fights.map(lockOf)), redundant: [], spare: [] };
      return { status: ok ? "solved" : "failed", sketch: ok ? applied(s, wrapper) : s, fights: [], redundant: uniq(redundant.map(lockOf)), spare: [...redundant, ...(wrapper.has_gcs_partially_redundant_constraints() ? wrapper.get_gcs_partially_redundant_constraints() : [])] };
    });
  } catch (e) {
    own.broke = true;
    loading = undefined;
    throw e;
  }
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

const SMALLEST = 1e-6;
/** The engine stops a little short of nothing: less than this, and than this share of what it was, may be nothing left too. */
const NEXT_TO_NOTHING = 1e-4; // CAD: inches; of 4,302 made-up sketches it solved, 522 left a line shorter than this and longer than SMALLEST, and 4 one up to 0.002
/** How long a line is, how far an arc starts from its centre and from its end, how wide a circle is. */
function sizes({ points: P, items }: DrawnSketch, id: string): number[] {
  const it = items[id]!, d = (a: string, b: string) => Math.hypot(P[a]![0] - P[b]![0], P[a]![1] - P[b]![1]);
  return "line" in it ? [d(...it.line)] : "arc" in it ? [d(it.arc[0], it.arc[1]), d(it.arc[1], it.arc[2])] : [it.d];
}
/** The items with a length that is nothing, or next to nothing beside what it `was`. */
const small = (s: DrawnSketch, was: DrawnSketch): string[] => Object.keys(s.items).filter((id) => sizes(s, id).some((now, i) => now < SMALLEST || (now < NEXT_TO_NOTHING && now < NEXT_TO_NOTHING * sizes(was, id)[i]!)));
/**
 * The items a solve flattened to nothing: a line with both ends together, an arc whose ends sit on its centre, a circle of no size. `was` is the sketch before.
 * A line next to nothing may be as short as its locks say. Then it stays so when they are asked to hold nearer; one on its way to nothing goes on.
 */
function collapsed(s: DrawnSketch, was: DrawnSketch): string[] {
  const flat = small(s, was);
  if (!flat.some((id) => sizes(s, id).every((now) => now >= SMALLEST))) return flat;
  const nearer = settled(s);
  return !nearer ? flat : flat.filter((id) => sizes(s, id).some((now, i) => now < SMALLEST || sizes(nearer, id)[i]! < now / 2));
}
/** What a lock names. */
const namedBy = (k: SketchLock): string[] => [k[lockKind(k)] as string | string[]].flat();
/** The locks that name any of these items, or points. */
const lockIdsOn = (s: DrawnSketch, items: string[]): string[] => Object.entries(s.locks ?? {}).filter(([, k]) => namedBy(k).some((x) => items.includes(x))).map(([id]) => id);

/**
 * The fewest locks that still flatten these items: each lock is taken off, and kept off if they stay flat without it. Those that name one are asked first;
 * if it is flat without them all, those on its ends and on what is joined to them; and if without those too, every lock. A line drawn flat gets those that name it.
 */
async function culprits(s: DrawnSketch, flat: string[]): Promise<string[]> {
  const on = (id: string) => Object.values(s.items[id]!).flat() as string[], ends = flat.flatMap(on), named = lockIdsOn(s, flat);
  const joined = Object.keys(s.items).filter((id) => on(id).some((p) => ends.includes(p)));
  for (const candidates of [named, lockIdsOn(s, [...ends, ...joined]), Object.keys(s.locks ?? {})]) {
    const off = new Set<string>();
    for (const id of candidates) {
      off.add(id);
      const trial = JSON.parse(JSON.stringify(s)) as DrawnSketch;
      for (const k of off) delete trial.locks![k];
      const r = await run(trial);
      const still = r.status === "solved" && collapsed(r.sketch, s).some((x) => flat.includes(x));
      if (!still) off.delete(id);
    }
    const left = candidates.filter((k) => !off.has(k));
    // It takes two to fight. Told that a level line is plumb the engine flattens it, whatever else holds: then the others that name that line are to choose from too.
    if (left.length === 1) return uniq([...left, ...lockIdsOn(s, namedBy(s.locks![left[0]!]!).filter((x) => flat.includes(x)))]).sort(idOrder);
    if (left.length) return left;
  }
  return named;
}

/** The status line for a fight: "These locks fight: k1 (l1 is level), k5 (l1 is plumb). Take one off." */
function fightWords(s: DrawnSketch, ids: string[]): string {
  return `These locks fight: ${ids.map((k) => `${k} (${s.locks?.[k] ? lockWords(s.locks[k]!) : "a lock"})`).join(", ")}. Take one off.`;
}

const idOrder = (a: string, b: string): number => a.length - b.length || (a < b ? -1 : 1);
/** By id, l2 before l10: the engine picks what gives way, and which lock is one too many, by the order it is told in, so that may not hang on a file's. */
function byName<T>(o: Record<string, T>): Record<string, T> {
  const ids = Object.keys(o);
  return ids.every((id, i) => !i || idOrder(ids[i - 1]!, id) < 0) ? o : Object.fromEntries(ids.sort(idOrder).map((id) => [id, o[id]!]));
}
/** In the order the given one has them. */
const asListed = <T>(o: Record<string, T>, given: Record<string, T>): Record<string, T> => (byName(given) === given ? o : Object.fromEntries(Object.keys(given).map((id) => [id, o[id]!])));
/** The last few questions that got no answer either way round: while a sketch whose locks fight is dragged, it is asked again every frame. */
const refused: string[] = [], FEW = 8; // CAD: a count, of sketches dragged by turns

/** Solves a sketch: holds every lock, moving the points as little as it can; says what is loose, and which locks fight. */
export async function solveSketch(given: DrawnSketch, opts: SolveOptions = {}): Promise<SolveResult> {
  const s = JSON.parse(JSON.stringify({ ...given, points: byName(given.points), items: byName(given.items), locks: given.locks && byName(given.locks) })) as DrawnSketch;
  // A lock that keeps a point fixed keeps it where the sketch given has it: resized() moves no such point.
  s.points = resized(s);
  let base = primitivesOf(s);
  const unmoved = (status: "fight" | "failed", message: string, fights: string[] = []): SolveResult => ({ sketch: given, status, dof: null, loose: [], fights, redundant: [], message });

  for (const [id, k] of Object.entries(s.locks ?? {})) { const why = neverHolds(k, s.items); if (why) return unmoved("fight", `Lock ${id} (${lockWords(k)})${why}. Take it off.`, [id]); }

  // Without a drag: one solve says whether the locks can hold at all.
  let out = JSON.parse(JSON.stringify(s)) as DrawnSketch, redundant: string[] = [], still: ReturnType<typeof whatMoves> | undefined, asked: DrawnSketch | undefined;
  const { parts, mine } = opts.drag ? pieces(s, opts.drag.point) : { parts: [], mine: undefined };
  const made = base.length, pull = (told: Prim[], [x, y]: [number, number]) => run(s, [...told,
    { id: "drag_x", type: "coordinate_x", p_id: opts.drag!.point, x, temporary: true },
    { id: "drag_y", type: "coordinate_y", p_id: opts.drag!.point, y, temporary: true }]);
  /** The pull needs only the locks tied to the point. It still needs every point: which one gives way hangs on how many there are. */
  const tied = () => base.filter((p) => SHAPES.includes(p.type) || lockOf(p.id) in mine!.locks! || lockOf(p.id) in mine!.items);
  /** Those of them that do not go straight. */
  const bends = (few: Prim[]) => {
    const { point, to } = opts.drag!, inches = Math.hypot(to[0] - s.points[point]![0], to[1] - s.points[point]![1]);
    return few.filter((p) => !SHAPES.includes(p.type) && !straight(p, mine!, inches));
  };
  /**
   * The pull where locks repeat, asked without those the engine leaves out, `spares`. It moves nothing by them, but looks after the pull whether the others still keep
   * them, at all it is given at once, which takes it longest. Where the locks go straight and the point comes to the hand it finds what is found here: that they
   * hold. On a bend, or short of the hand, it finds a fight or none by the way it went there: then this says nothing, and the engine is asked with all of them.
   */
  const pullWithout = async (spares: string[]): Promise<Run | undefined> => {
    const { point, to } = opts.drag!, few = tied();
    if (small(s, s).length || bends(few).some((p) => !spares.includes(p.id)) || few.some((p) => spares.includes(p.id) && PARTS.includes(p.type))) return undefined;
    const r = await pull(few.filter((p) => !spares.includes(p.id)), to), [x, y] = r.sketch.points[point]!;
    return r.status !== "solved" || r.spare.length || Math.hypot(x - to[0], y - to[1]) > SMALLEST || small(r.sketch, s).length || !allHold(r.sketch) ? undefined : { ...r, redundant: uniq(spares.map(lockOf)) };
  };
  // One bend may be the lock to spare itself. The piece pulled is asked last: it is the one that changed.
  const spares = mine && parts.length > 1 ? await standsRight([...parts.filter((part) => part !== mine), mine], made, bends(tied()).length > 1) : undefined;
  let pulled = spares?.length ? await pullWithout(spares) : undefined;
  if (pulled) ({ redundant } = pulled);
  else if (spares?.length === 0) base = tied();
  else {
    let first = await run(s, base);
    // Where locks only touch, the engine leaves out the last of those that look alike, and says they fight when the rest do not hold that one too.
    // Told the other way round it leaves out the first: only what holds neither way is refused.
    const question = first.status === "solved" ? "" : JSON.stringify(base);
    if (question && !refused.includes(question)) {
      const back = primitivesOf({ ...s, locks: Object.fromEntries(Object.entries(s.locks ?? {}).reverse()) }), second = await run(s, back, Object.keys(s.locks ?? {}).length > BIG ? SECOND_STEPS : MOST_STEPS);
      if (second.status === "solved" && !collapsed(second.sketch, s).length) [first, base] = [second, back]; else if (refused.push(question) > FEW) refused.shift();
    }
    if (first.status === "fight") return unmoved("fight", fightWords(s, first.fights), first.fights);
    if (first.status === "failed") return unmoved("failed", "The solver found no shape that holds every lock. Take the last lock off.");
    ({ sketch: out, redundant } = first);
    // A line that shrank to a point, or an arc to nothing, "holds" every lock and means nothing: those locks fight.
    const squashed = collapsed(out, s);
    if (squashed.length) { const fights = await culprits(s, squashed); return unmoved("fight", fightWords(s, fights), fights); }
    if (mine && redundant.length && JSON.stringify([out.points, out.items]) === JSON.stringify([s.points, s.items])) pulled = await pullWithout(first.spare);
  }

  if (opts.drag) {
    const { point, to } = opts.drag, unpulled = out;
    const from = s.points[point];
    if (!from) throw new Error(`There is no point ${point} to drag.`);
    // Where locks only touch, planegcs takes a pull for a fight, up to 12 times a frame. So it is not asked what the locks have settled:
    // a held point stays, and a sketch that only has its place free slides along.
    const look = whatMoves(out), slides = look.dof === 2 && !Object.values(s.locks ?? {}).some((k) => "fixed" in k);
    if (look.touch && (slides || !look.loose.includes(point))) {
      still = look; asked = out;
      if (slides) out = { ...out, points: Object.fromEntries(Object.entries(out.points).map(([id, [x, y]]) => [id, [x + to[0] - from[0], y + to[1] - from[1]]])) };
    }
    // Pull the point as far toward the pointer as the locks allow: the whole way if they let it, else the furthest step that holds, else it stays.
    for (let tries = 0, t = 1; !still && tries < 12; tries++, t /= 2) {
      const r = pulled ?? await pull(base, [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t]);
      if (r.status !== "solved" || small(r.sketch, unpulled).length) continue; // the pull can flatten a line too, and no lock is to blame for that
      ({ sketch: out, redundant } = r);
      break;
    }
  }

  const { dof, loose } = still ?? whatMoves(out);
  // The engine says which lock it left out. Where locks only touch that one may be needed all the same, so it is only the word that something may repeat.
  if (redundant.length) redundant = repeats(asked ?? out, opts.drag && FRAME + made * Object.keys(s.locks!).length / 4); // CAD: a share of a count
  const message = dof === 0 ? "Fully sized." : `${dof} ${dof === 1 ? "size" : "sizes"} to go: ${loose.join(", ")} can still move.`;
  return { sketch: { ...out, points: asListed(out.points, given.points), items: asListed(out.items, given.items), ...(given.locks && { locks: asListed(out.locks!, given.locks) }) }, status: "solved", dof, loose, fights: [], redundant, message: redundant.length ? `${message} ${redundant.join(", ")} repeat${redundant.length === 1 ? "s" : ""} what other locks say.` : message };
}

/**
 * A design file's rule (sketcher spec section 5): a plate made from a sketch (or an extrude of one) needs that sketch fully sized, so a loose
 * plate never reaches the laser. Core is plain and synchronous and cannot solve, so the server, the worker and the command
 * line call this before they build. Returns the list with each used sketch replaced by its solved points. Throws a Refusal naming the plate and its sketch; a sketch no plate names may stay half drawn.
 */
export async function checkSketchesSized(drawn: readonly DrawnStep[] | undefined): Promise<DrawnStep[]> {
  return resolveSketches(drawn ?? [], false);
}

/** Use fully sized solid sketches where available, and keep draft geometry for the rest. */
export async function solveSolidPreviewSketches(drawn: readonly DrawnStep[]): Promise<DrawnStep[]> {
  return resolveSketches(drawn, true);
}

/** Let core name malformed data the solver cannot read, without rejecting geometry it can repair. */
function checkSaveSketchInput(sketch: DrawnSketch): void {
  const { points, items, locks } = sketch;
  const explain = () => checkSketch(JSON.stringify(sketch.name), { ...sketch });
  if (!isObject(points) || !isObject(items) || (locks !== undefined && !isObject(locks))) {
    explain();
    return;
  }
  const missingPoint = (id: unknown) => typeof id === "string" && !Object.hasOwn(points, id);
  const brokenEnds = (ids: unknown, count: number) => ids !== undefined &&
    (!Array.isArray(ids) || ids.length !== count || ids.some((id) => typeof id !== "string" || missingPoint(id)));
  const brokenItem = Object.values<unknown>(items).some((item) => !isObject(item) ||
    brokenEnds(item.line, 2) || brokenEnds(item.arc, 3) || missingPoint(item.circle)); // CAD: line endpoint and arc point tuple lengths
  for (const [id, lock] of Object.entries<unknown>(locks ?? {})) if (isObject(lock) && typeof lock.value === "string") {
    throw new Refusal(`"${sketch.name}": lock ${id} holds "${lock.value}". A sketch lock takes a plain number, not a named size or a formula yet: type the number.`);
  }
  const brokenLock = Object.values(locks ?? {}).some((lock) => !isObject(lock) || (lock.value !== undefined && typeof lock.value !== "number") || LOCK_KINDS.some((kind) => {
    const names = lock[kind];
    return (Array.isArray(names) ? names : [names]).some((id) =>
      typeof id === "string" && !Object.hasOwn(id.startsWith("p") ? points : items, id));
  }));
  if (brokenItem || brokenLock) explain();
}

async function resolveSketches(list: readonly DrawnStep[], preview: boolean): Promise<DrawnStep[]> {
  const asked = list.filter((d): d is Extract<DrawnStep, { sketch: string }> =>
    !d.off && ((!preview && isFromSketch(d)) || d.kind === "extrude" || d.kind === "revolve" || d.kind === "hole"));
  if (!asked.length) return [...list];
  const sketches = new Map(sketchesOf(list).map((k) => [k.name, k] as const));
  const said = new Map<string, Awaited<ReturnType<typeof solveSketch>>>();
  for (const plate of asked) {
    const sk = sketches.get(plate.sketch);
    if (!sk) continue; // core's checkDrawn refuses a missing sketch in its own words
    if (!preview && sk.off === true) continue; // core explains why an active step cannot use it
    if (!said.has(sk.name)) {
      if (!preview) checkSaveSketchInput(sk);
      const solved = await solveSketch(sk);
      // A size the solve gave is held to the same limits as one drawn: a circle may grow past them with none typed.
      if (solved.status === "solved" && solved.dof === 0) checkSketch(JSON.stringify(sk.name), { ...solved.sketch });
      said.set(sk.name, solved);
    }
    const r = said.get(sk.name)!;
    if (preview || (r.status === "solved" && r.dof === 0)) continue;
    const advice = r.status === "solved" ? " Size it, then make the plate." : "";
    throw new Refusal(`"${plate.name}" is made from "${sk.name}", which is not fully sized: ${r.message}${advice}`);
  }
  // The points a plate is cut from are the solved ones, so a sketch edited by hand or by a connector cannot drift from its locks.
  return list.map((d) => {
    const r = d.kind === "sketch" ? said.get(d.name) : undefined;
    return r?.status === "solved" && r.dof === 0 ? r.sketch : d;
  });
}
