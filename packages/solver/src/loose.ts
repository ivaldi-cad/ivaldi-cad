// What a solved sketch still lets move (step 2.38, rows E51 and E55). Asking planegcs again with each point pinned in turn
// took a second at 200 locks, and it calls a point held when it cannot find the way it moves. So each lock is written here as
// an equation, and a thing is held only when the equations prove it. Whatever is not proved is loose: a held point shown loose
// is a nuisance, a free one shown held is a wrong part. There are two proofs. Slopes: a mix of locks that stays kept a whole
// inch along every way left free holds what it says (Group.still). Bends: at the top of its swing a point can only go down, and
// locks that all bend one way hold it there (Group.ways).
import type { DrawnSketch, LockKind } from "@gerarden-cad/core";

type X = Float64Array;
/**
 * One thing the locks keep: f, on the unknowns it names, the farthest of which is `big`. The lock says `goal`; what is held to
 * here is `was`. No term is above a square, so
 * the difference one inch each way is its exact slope. `of` is the lock or the arc that keeps it; `aid` when it only says how long a line is, for the lock to use.
 */
interface Kept { of: string; on: number[]; f: (x: X) => number; goal: number; was: number; big: number; aid?: boolean }

/** The sketch as unknowns and equations: each point's across and up, each circle's and arc's radius, and what the locks keep. */
function equations(s: DrawnSketch) {
  const x0: number[] = [], kept: Kept[] = [], at = new Map<string, number>();
  let of = "";
  /** The shortest line or radius at each unknown: how much room a step there has. */
  const room: number[] = [];
  const unknown = (...v: number[]) => { room.push(...v.map(() => Infinity)); return x0.push(...v) - v.length; };
  const keep = (on: number[], f: Kept["f"], goal = 0) => { kept.push({ of, on: [...new Set(on)], f, goal, was: goal, big: Math.max(1, ...on.map((u) => Math.abs(x0[u]!))) }); };
  const xy = (...ps: number[]) => ps.flatMap((p) => [p, p + 1]);
  // The way from a to b with the way from c to d.
  const cross = (x: ArrayLike<number>, a: number, b: number, c: number, d: number) => (x[b]! - x[a]!) * (x[d + 1]! - x[c + 1]!) - (x[b + 1]! - x[a + 1]!) * (x[d]! - x[c]!);
  const dot = (x: ArrayLike<number>, a: number, b: number, c: number, d: number) => (x[b]! - x[a]!) * (x[d]! - x[c]!) + (x[b + 1]! - x[a + 1]!) * (x[d + 1]! - x[c + 1]!);
  const far = (a: number, b: number) => Math.sqrt(dot(x0, a, b, a, b));
  const gap = (a: number, b: number, v = 0) => keep([a, b], (x) => x[b]! - x[a]!, v);
  const apart = (a: number, b: number, v: number) => keep(xy(a, b), (x) => dot(x, a, b, a, b), v * v);
  /** a and b are as far apart as the unknown r says. */
  const apartBy = (a: number, b: number, r: number) => keep([...xy(a, b), r], (x) => dot(x, a, b, a, b) - x[r]! * x[r]!);

  for (const [id, p] of Object.entries(s.points)) at.set(id, unknown(...p));
  const P = (id: string) => at.get(id)!;
  const line = (id: string) => (s.items[id] as { line: [string, string] }).line.map(P) as [number, number];
  const arc = (id: string) => (s.items[id] as { arc: [string, string, string] }).arc.map(P) as [number, number, number];
  const isLine = (id: string) => "line" in s.items[id]!;
  for (const [id, it] of Object.entries(s.items)) {
    of = id;
    const [c, a, b] = "line" in it ? line(id) : "arc" in it ? arc(id) : [P(it.circle)];
    const size = "circle" in it ? it.d / 2 : far(c, a!);
    if (!("line" in it)) at.set(id, unknown(size));
    for (const u of [...xy(...[c, a, b].filter((p) => p !== undefined)), ...("line" in it ? [] : [P(id)])]) room[u] = Math.min(room[u]!, size);
    if ("arc" in it) { apartBy(c, a!, P(id)); apartBy(c, b!, P(id)); }
  }
  /** p is off a line by v, or by the unknown r, on the side it is on now. */
  const offLine = (p: number, id: string, v: number, r?: number) => {
    const [a, b] = line(id), w = unknown(far(a, b)), side = cross(x0, a, b, a, p) < 0 ? -1 : 1;
    apartBy(a, b, w);
    kept.at(-1)!.aid = true;
    keep([...xy(p, a, b), w, ...(r === undefined ? [] : [r])], (x) => cross(x, a, b, a, p) - side * x[w]! * (r === undefined ? v : x[r]!));
  };

  for (const [id, k] of Object.entries(s.locks ?? {})) {
    of = id;
    const [kind, named] = Object.entries(k).find(([key]) => key !== "value") as [LockKind, string | string[]], v = k.value ?? 0;
    const [i, j, m] = [named].flat() as [string, string, string];
    switch (kind) {
      case "horizontal": { const [a, b] = line(i); gap(a + 1, b + 1); break; }
      case "vertical": { const [a, b] = line(i); gap(a, b); break; }
      case "fixed": for (const u of xy(P(i))) keep([u], (x) => x[u]!, x0[u]!); break;
      case "coincident": gap(P(i), P(j)); gap(P(i) + 1, P(j) + 1); break;
      case "across": gap(P(i), P(j), v); break;
      case "up": gap(P(i) + 1, P(j) + 1, v); break;
      case "on": {
        const it = s.items[j]!, p = P(i);
        if ("line" in it) { const [a, b] = line(j); keep(xy(p, a, b), (x) => cross(x, a, b, a, p)); }
        else apartBy(P("arc" in it ? it.arc[0] : it.circle), p, P(j));
        break;
      }
      case "parallel": case "square": case "angle": {
        const [a, b] = line(i), [c, d] = line(j), turn = kind === "angle" ? v * Math.PI / 180 : 0;
        const [cos, sin] = kind === "square" ? [0, 1] : [Math.cos(turn), Math.sin(turn)];
        keep(xy(a, b, c, d), (x) => cos * cross(x, a, b, c, d) - sin * dot(x, a, b, c, d));
        break;
      }
      case "equal": {
        if (!isLine(i)) { gap(P(i), P(j)); break; }
        const [a, b] = line(i), [c, d] = line(j);
        keep(xy(a, b, c, d), (x) => dot(x, a, b, a, b) - dot(x, c, d, c, d));
        break;
      }
      case "tangent": {
        // Joined end to end, the way through the join says it cleanly; how far off the centre is would only touch.
        const [one, two] = isLine(j) ? [j, i] : [i, j], [c, ...ends] = arc(two);
        const own = isLine(one) ? line(one) : arc(one).slice(1), join = ends.find((p) => own.includes(p));
        if (isLine(one)) {
          const [a, b] = line(one);
          if (join === undefined) offLine(c, one, 0, P(two)); else keep(xy(a, b, c, join), (x) => dot(x, a, b, c, join));
          break;
        }
        const [d] = arc(one), r = P(one), q = P(two);
        if (join !== undefined) { keep(xy(c, d, join), (x) => cross(x, join, c, join, d)); break; }
        const inside = far(c, d) < Math.max(x0[r]!, x0[q]!) ? -1 : 1;
        keep([...xy(c, d), r, q], (x) => dot(x, c, d, c, d) - (x[r]! + inside * x[q]!) ** 2);
        break;
      }
      case "symmetric": {
        const p = P(i), q = P(j), [a, b] = line(m);
        keep(xy(p, q, a, b), (x) => cross(x, a, b, a, p) + cross(x, a, b, a, q));
        keep(xy(p, q, a, b), (x) => dot(x, a, b, p, q));
        break;
      }
      case "midpoint": { const p = P(i), [a, b] = line(j); for (const u of [0, 1]) keep([p + u, a + u, b + u], (x) => 2 * x[p + u]! - x[a + u]! - x[b + u]!); break; }
      case "size": if (isLine(i)) apart(...line(i), v); else { const r = P(i); keep([r], (x) => x[r]!, "circle" in s.items[i]! ? v / 2 : v); } break;
      case "distance": if (Object.hasOwn(s.points, j)) apart(P(i), P(j), v); else offLine(P(i), j, v);
    }
  }
  return { x0: Float64Array.from(x0), kept, at, room };
}

/**
 * How much a lock changes for each inch moved. Flatter than FLAT it says nothing the other locks have not said. When every way has a lock steeper than SURE,
 * the sketch is held, wherever the engine left it. When not, the engine may stand 0.001 in off, and a slope it finds there may be none at the right place:
 * then only one steeper than CLEAR counts, and a lock between FLAT and CLEAR proves nothing either way.
 */
const FLAT = 1e-6, SURE = 1e-3, CLEAR = 1e-2; // CAD: inches for an inch
/** Beside a move of one inch, less than this is none. */
const STILL = 1e-9; // CAD: inches
/** The engine stops a hair from right, and on a line this short that hair is a good part of its length: then only plain locks prove a thing, those that name fewer unknowns than this (across, up, middle). */
const THIN = 1e-2, PLAIN = 4; // CAD: inches, and a count
/** How far a solved lock may be from its number, and the farthest settling may go. */
const HAIR = 5e-5, NEAR = 1e-3; // CAD: inches
/** Settling: the goes it gets, how many of them may gain next to nothing before it stops, and what is as good as nothing left. */
const GOES = 60, STALL = 4, NONE = 1e-15; // CAD: two counts, and a share of the farthest number
/** A lock that bends away less than this does not hold by bending. */
const BENT = 1e-4; // CAD: inches off for each inch moved, squared

/** The unknowns that hang together through the locks, and those locks: what one group does leaves the others alone. */
function groups(us: number[], locks: Kept[]): { us: number[]; locks: Kept[] }[] {
  const up = new Map(us.map((u) => [u, u]));
  const top = (u: number): number => { while (up.get(u) !== u) { up.set(u, up.get(up.get(u)!)!); u = up.get(u)!; } return u; };
  const joined = locks.map((k) => ({ k, on: k.on.filter((u) => up.has(u)) })).filter(({ on }) => on.length);
  for (const { on } of joined) for (const u of on) up.set(top(u), top(on[0]!));
  const out = new Map<number, { us: number[]; locks: Kept[] }>();
  for (const u of us) { const t = top(u); if (!out.has(t)) out.set(t, { us: [], locks: [] }); out.get(t)!.us.push(u); }
  for (const { k, on } of joined) out.get(top(on[0]!))!.locks.push(k);
  return [...out.values()];
}

/**
 * The sketch in pieces that no lock ties together: the locks and arcs of each, with the lines, circles and points they name. A point's across and up may
 * be in two pieces, but those of `dragged` are kept in one, which is `mine`.
 */
export function pieces(s: DrawnSketch, dragged?: string): { parts: DrawnSketch[]; mine: DrawnSketch | undefined } {
  const { x0, kept, at } = equations(s), ties = new Map<string, Kept>(), p = at.get(dragged ?? "");
  if (p !== undefined) ties.set(dragged!, { of: dragged!, on: [p, p + 1], f: () => 0, goal: 0, was: 0, big: 1 });
  // All a lock says is asked together: the engine writes some locks as other sums than those here.
  for (const k of kept) { const t = ties.get(k.of); if (t) t.on.push(...k.on); else ties.set(k.of, { ...k, on: [...k.on] }); }
  const parts: DrawnSketch[] = [], named = new Map<string, Set<DrawnSketch>>();
  let mine: DrawnSketch | undefined;
  for (const { locks } of groups([...x0.keys()], [...ties.values()])) {
    if (!locks.length) continue;
    const part: DrawnSketch = { ...s, points: Object.create(null), items: Object.create(null), locks: Object.create(null) }; // bare, so that an id like __proto__ is one like any other
    parts.push(part);
    const name = (id: string): void => {
      if (!named.has(id)) named.set(id, new Set());
      named.get(id)!.add(part);
      for (const v of [s.items, s.locks ?? {}].flatMap((all) => (Object.hasOwn(all, id) ? Object.values(all[id]!).flat() : []))) if (typeof v === "string") name(v);
    };
    for (const { of } of locks) { name(of); if (of === dragged) mine = part; }
  }
  // In the order the sketch has them: the engine's answer may hang on it.
  for (const m of ["points", "items", "locks"] as const) for (const [id, v] of Object.entries(s[m] ?? {})) for (const part of named.get(id) ?? []) part[m]![id] = v;
  return { parts, mine };
}

/** Of a line that an arc's typed size moves, less than this left the way it was drawn is turned round or as good as gone. */
const LEFT = 1e-2; // CAD: a share of its length
/**
 * The points, with each arc whose typed size is not the one it has drawn at that size about its own centre, when no end of it is fixed, every lock holds
 * there and no line it moves is turned round or gone; else as they are.
 * The engine moves few numbers: it slid the centre of a free half circle along to let one end nearly stand.
 */
export function resized(s: DrawnSketch): DrawnSketch["points"] {
  const P = s.points, locks = Object.values(s.locks ?? {}), off = locks.flatMap(({ size, value }) => {
    const it = s.items[size as string], [c, ...ends] = it && "arc" in it ? it.arc : [];
    return ends.map((id) => ({ size: size as string, value: value!, id, c: P[c!]!, p: P[id]!, r: Math.hypot(P[id]![0] - P[c!]![0], P[id]![1] - P[c!]![1]) }));
  }).filter(({ value, r }) => Math.abs(value - r) > HAIR);
  if (!off.length || locks.some(({ fixed }) => off.some(({ id }) => id === fixed))) return P;
  const { x0, kept, at } = equations(s), out = { ...P };
  for (const { size, value, id, c, p, r } of off) {
    x0[at.get(size)!] = value;
    x0.set(out[id] = [0, 1].map((u) => c[u]! + (p[u]! - c[u]!) * value / r) as [number, number], at.get(id)!);
  }
  const along = (at: DrawnSketch["points"], [a, b]: [string, string]) => [0, 1].reduce((sum, u) => sum + (at[b]![u]! - at[a]![u]!) * (P[b]![u]! - P[a]![u]!), 0);
  const asDrawn = Object.values(s.items).every((it) => !("line" in it) || it.line.every((id) => out[id] === P[id]) || along(out, it.line) > LEFT * along(P, it.line));
  return asDrawn && kept.every((k) => Math.abs(k.f(x0) - k.goal) <= HAIR * k.big) ? out : P;
}

/** One lock worked down to the unknown c it settles: r is 1 at c and 0 at every c before it, then how far off it is, then how much of each of `all` is in it. */
interface Worked { k: Kept; c: number; r: Float64Array }
const longest = (d: Float64Array) => d.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const sum = (n: number, f: (i: number) => number) => { let v = 0; for (let i = 0; i < n; i++) v += f(i); return v; };

/** The group being asked about: where its unknowns are in x, and the sums on them. */
class Group {
  readonly us: number[];
  readonly x: X;
  readonly n: number;
  private readonly place: Map<number, number>;
  constructor(us: number[], x: X) { this.us = us; this.x = x; this.n = us.length; this.place = new Map(us.map((u, i) => [u, i])); }

  /** The slope of k where x is, made 1 long, with what the worked locks say taken out; then how far x is from keeping k, and how much of each of `all` is in it. */
  slope(k: Kept, worked: Worked[], all: Kept[] = []): Float64Array {
    const { n, x, place } = this, r = new Float64Array(n + 1 + all.length);
    let long = 0;
    for (const u of k.on) {
      const i = place.get(u), at = x[u]!;
      x[u] = at + 1; const more = k.f(x);
      x[u] = at - 1; const less = k.f(x);
      x[u] = at;
      long = Math.hypot(long, (more - less) / 2);
      if (i !== undefined) r[i] = (more - less) / 2;
    }
    r[n] = k.was - k.f(x);
    if (all.length) r[n + 1 + all.indexOf(k)] = 1;
    if (long > FLAT) for (let j = 0; j < r.length; j++) r[j]! *= 1 / long; // on a line of no length it says nothing, and made longer that would be rounding
    for (const w of worked) {
      const by = r[w.c]!;
      if (by === 0) continue;
      for (let j = 0; j < r.length; j++) r[j]! -= by * w.r[j]!;
      r[w.c] = 0;
    }
    return r;
  }
  /** The locks worked down one at a time, those that repeat the ones before them left out. */
  work(locks: Kept[], flat = FLAT, all?: Kept[]): Worked[] {
    const out: Worked[] = [];
    for (const k of locks) {
      const r = this.slope(k, out, all);
      let c = 0;
      for (let j = 1; j < this.n; j++) if (Math.abs(r[j]!) > Math.abs(r[c]!)) c = j;
      const by = r[c]!;
      if (Math.abs(by) <= flat) continue;
      for (let j = 0; j < r.length; j++) r[j]! *= 1 / by;
      out.push({ k, c, r });
    }
    return out;
  }
  /** A move whose free part is given, with the settled unknowns' part put in: along the locks, or with `back` onto them. */
  fill(d: Float64Array, worked: Worked[], back = false): Float64Array {
    for (let i = worked.length - 1; i >= 0; i--) {
      const { c, r } = worked[i]!;
      let v = back ? r[this.n]! : 0;
      for (let j = 0; j < this.n; j++) if (j !== c) v -= r[j]! * d[j]!;
      d[c] = v;
    }
    return d;
  }
  move(d: Float64Array, by = 1): void { this.us.forEach((u, i) => { this.x[u]! += by * d[i]!; }); }
  /** Where its unknowns are, and back to there. */
  stand(): () => void { const at = this.us.map((u) => this.x[u]!); return () => this.us.forEach((u, i) => { this.x[u] = at[i]!; }); }

  /**
   * The engine stops where a lock is as good as kept, and one that only touches is as good as kept a good way off. This goes right onto the locks: `own`
   * one by one, and `more`, which may only touch, by least squares. Says how far off it still is; Infinity when that place is not where the sketch stands.
   */
  settle(own: Kept[], more: Kept[], reach: number): number {
    const { n } = this, from = this.us.map((u) => this.x[u]!), offs: number[] = [], none = NONE * Math.max(...own.map((k) => k.big), ...more.map((k) => k.big));
    for (let i = 0; i < GOES; i++) {
      const worked = this.work(own);
      // Made 1 long again: near where a lock only touches it has next to no slope, and still says which way to go. One kept to the last digit says nothing more.
      const rows = more.flatMap((k) => {
        const r = this.slope(k, worked), long = Math.sqrt(sum(n, (j) => r[j]! * r[j]!));
        return Math.abs(r[n]!) < none || !(long > NONE) ? [] : [r.map((v) => v * (1 / long))];
      }), m = rows.length, left = [...rows, ...worked.map((w) => w.r)].map((r) => Math.abs(r[n]!)), off = Math.hypot(...left);
      if (worked.length < own.length || this.us.some((u, j) => !(Math.abs(this.x[u]! - from[j]!) < reach))) return Infinity;
      // The first goes may lead away before they lead in; after them, four goes that gain next to nothing are the end of it.
      if (left.every((v) => v < none) || (offs.push(off) > 2 * STALL && off > 0.9 * offs[i - STALL]!)) break; // CAD: a tenth is the least worth another go
      const A = rows.map((r) => { const a = new Float64Array(m + 1); a[m] = r[n]!; return a; });
      const has: number[][] = Array.from({ length: n }, () => []);
      rows.forEach((r, p) => { for (let j = 0; j < n; j++) if (r[j]) has[j]!.push(p); });
      has.forEach((ps, j) => { for (const p of ps) for (const q of ps) A[p]![q]! += rows[p]![j]! * rows[q]![j]!; });
      A.forEach((a, p) => { a[p]! += off * off; });
      const d = new Float64Array(n), y = solve(A);
      rows.forEach((r, p) => { for (let j = 0; j < n; j++) d[j]! += y[p]! * r[j]!; });
      this.move(this.fill(d, worked, true));
    }
    const worked = this.work(own);
    return Math.hypot(...[...worked, ...more.map((k) => ({ r: this.slope(k, worked) }))].map(({ r }) => r[n]!));
  }

  /**
   * The locks worked right down: `own`, each with no other's settled unknown in it, and `spare`, those left with no slope once the slopes of `own` are taken
   * out, only bends. From n + 1 on, a row says how much of each lock is in it. A lock left with a slope too small to trust is in neither.
   */
  private split(locks: Kept[], flat: number) {
    const { n } = this, own = this.work(locks, CLEAR, locks), taken = new Set(own.map((w) => w.k));
    own.forEach((w, i) => {
      const some: number[] = []; // where w is not 0, a handful of hundreds
      w.r.forEach((v, j) => { if (v) some.push(j); });
      for (const o of own.slice(0, i)) { const by = o.r[w.c]!; if (by) for (const j of some) o.r[j]! -= by * w.r[j]!; }
    });
    const spare = () => locks.filter((k) => !taken.has(k)).map((k) => this.slope(k, own, locks)).filter((r) => longest(r.subarray(0, n)) <= flat).map((r) => r.fill(0, 0, n + 1));
    return { own, spare };
  }
  /**
   * What the slopes hold, whatever the rest does. Every lock is a square at most, so a whole inch along the ways left free shows all its bend. A mix of locks
   * that does not bend there holds what it says for good. One that does is no proof: it goes, what it held is free, and the rest is asked again.
   */
  still(locks: Kept[], flat: number, random: () => number): number[] {
    locks = [...locks].sort((a, b) => a.on.length - b.on.length); // the plain ones first (across, up, middle): with no bend, what they hold is proved at once
    const { n } = this, { own, spare } = this.split(locks, flat), now = locks.map((k) => k.f(this.x)), back = this.stand();
    let flats: Float64Array[] | undefined;
    for (;;) {
      const way = this.fill(Float64Array.from({ length: n }, random), own), inch = 1 / (longest(way) || 1);
      this.move(way, inch);
      const off = locks.map((k, i) => k.f(this.x) - now[i]!);
      back();
      const bent = (r: Float64Array) => Math.abs(times(r)), times = (r: Float64Array) => sum(off.length, (i) => r[n + 1 + i]! * off[i]!);
      if (own.every((w) => bent(w.r) <= STILL)) return this.us.filter((_, i) => Math.abs(inch * way[i]!) <= STILL);
      flats ??= spare();
      // The mix that bends most goes, out of the others too, so that they do not bend this way. One with no slope goes first: without it nothing comes free.
      const most = (rs: Float64Array[]) => rs.reduce((a, r) => (bent(r) > bent(a) ? r : a), new Float64Array(n + 1 + off.length));
      const slopes = own.map((w) => w.r), none = bent(most(flats)) > BENT, gone = most(none ? flats : slopes), by = 1 / times(gone);
      for (const r of none ? [...slopes, ...flats] : slopes) { const v = r === gone ? 0 : by * times(r); if (v) for (let j = 0; j < r.length; j++) r[j]! -= v * gone[j]!; }
      if (none) flats.splice(flats.indexOf(gone), 1); else own.splice(slopes.indexOf(gone), 1);
    }
  }

  /**
   * In how many ways these locks let the group go from where it stands, right on them all; never fewer than there are. The slopes say so first. A lock with
   * no new slope can still hold by the way it bends: at the top of its swing a point can only go down. Added up, bends that all go down hold every way they reach.
   */
  ways(locks: Kept[], flat: number): number {
    const { own, spare } = this.split(locks, flat), settled = new Set(own.map((w) => w.c));
    const ways = [...this.us.keys()].filter((c) => !settled.has(c)).map((c) => { const d = new Float64Array(this.n); d[c] = 1; for (const w of own) d[w.c] = -w.r[c]!; return d; });
    const all = ways.map(() => new Float64Array(ways.length));
    for (const r of ways.length ? spare() : []) {
      const made = r.subarray(this.n + 1), used = locks.filter((_, i) => Math.abs(made[i]!) > STILL);
      const near = [...ways.keys()].filter((w) => used.some((l) => l.on.some((u) => ways[w]![this.place.get(u)!]))), bends = near.map(() => new Float64Array(near.length));
      for (const l of used) this.bend(l, near.map((w) => ways[w]!), made[locks.indexOf(l)]!, bends);
      const most = bends.reduce((m, b, i) => (Math.abs(b[i]!) > Math.abs(m) ? b[i]! : m), 0);
      if (level(bends, Math.sign(most)) < Infinity) bends.forEach((b, i) => b.forEach((v, j) => { all[near[i]!]![near[j]!]! += Math.sign(most) * v; }));
    }
    return level(all);
  }
  /** Adds to `out`, for each two of these ways, how much k bends along them, so many times. */
  private bend(k: Kept, ways: Float64Array[], times: number, out: Float64Array[]): void {
    const x = Float64Array.from(this.x), at = (...us: number[]) => { for (const u of us) x[u]! += 1; const v = k.f(x); for (const u of us) x[u] = this.x[u]!; return v; }, flat = at(), one = k.on.map((u) => at(u));
    k.on.forEach((u, i) => k.on.forEach((v, j) => {
      const a = this.place.get(u), b = this.place.get(v), bend = a === undefined || b === undefined ? 0 : times * (at(u, v) - one[i]! - one[j]! + flat);
      if (bend) out.forEach((r, p) => r.forEach((_, q) => { r[q]! += bend * ways[p]![a!]! * ways[q]![b!]!; }));
    }));
  }
}
/** In how many ways a shape stays level, its bends given for each two of them; Infinity when there is a way it bends down. */
function level(bends: Float64Array[], up = 1): number {
  const b = bends.map((r) => r.map((v) => up * v));
  for (let flat = b.length; ; flat--) {
    let c = 0;
    for (let i = 1; i < b.length; i++) if (b[i]![i]! > b[c]![c]!) c = i;
    const row = b[c]?.slice(), top = row?.[c] ?? 0;
    if (!row || !(top > BENT)) return b.some((r) => r.some((v) => Math.abs(v) > BENT)) ? Infinity : flat;
    for (const r of b) { const by = r[c]! * (1 / top); if (by) for (let j = 0; j < r.length; j++) r[j]! -= by * row[j]!; }
  }
}
/** Sums of m unknowns, the answers in the last place, largest first. What is nothing beside the rest is left at nothing. */
function solve(A: Float64Array[]): Float64Array {
  const m = A.length, y = new Float64Array(m), rows: { r: Float64Array; c: number }[] = [], left = [...A];
  const most = Math.max(...A.map((r, i) => r[i]!));
  while (left.length) {
    let c = 0, at = 0;
    left.forEach((r, i) => { for (let j = 0; j < m; j++) if (Math.abs(r[j]!) > Math.abs(left[at]![c]!)) { at = i; c = j; } });
    const [r] = left.splice(at, 1) as [Float64Array], by = r[c]!;
    if (!(Math.abs(by) > most * 1e-15)) break; // CAD: a double's rounding
    for (let j = 0; j <= m; j++) r[j]! *= 1 / by;
    for (const o of left) { const b = o[c]!; if (b) for (let j = 0; j <= m; j++) o[j]! -= b * r[j]!; }
    rows.push({ r, c });
  }
  for (const { r, c } of rows.reverse()) y[c] = r[m]! - sum(m, (j) => (j === c ? 0 : r[j]! * y[j]!));
  return y;
}

/** Numbers from -1 to 1, the same ones every time, so the same sketch always gives the same answer (mulberry32). */
function dice(): () => number {
  let seed = 238; // CAD: any whole number
  return () => { let t = seed = (seed + 0x6d2b79f5) | 0; t = Math.imul(t ^ (t >>> 15), 1 | t); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 31 - 1; }; // CAD: mulberry32
}
interface Moves { moves: Set<number>; dof: number; touch: boolean }
/** The last sketch asked about: what it is made of, and the answer for each piece by where that stood. In a drag nearly all of them stand still. */
let last = { made: "", moves: new Map<string, Moves>() };
const whereOf = (us: number[], x0: X, thin: boolean): string => `${thin} ${us.map((u) => `${u} ${x0[u]}`)}`;
/**
 * whatMoves for the unknowns of one piece. Its dice are its own, so the other pieces change nothing in the answer. The first `slides` unknowns are of
 * points that slide with the whole sketch, so no lock can hold them.
 */
function movesOf(us: number[], locks: Kept[], x0: X, thin: boolean, slides: number): Moves {
  const random = dice();
  const g = new Group(us, x0), engine = g.stand(), sure = g.work(locks, SURE).map((w) => w.k);
  const plain = locks.filter((k) => k.on.length < PLAIN);
  if (thin && plain.length < locks.length) {
    const held = g.still(plain, FLAT, random);
    return { moves: new Set(us.filter((u) => !held.includes(u))), dof: Math.max(1, g.n - sure.length), touch: false };
  }
  if (sure.length === g.n) return { moves: new Set(), dof: 0, touch: false };
  // A lock that touches is off its mark by the square of how far the sketch is from touching, so its slope there is no more than this.
  // A number typed to a few places can miss what the other locks say by a hair and still solve: then each keeps what it is now.
  for (const k of locks) { const now = k.f(x0); if (Math.abs(k.goal - now) > HAIR * k.big) k.was = now; }
  let flat = Math.max(FLAT, 10 * Math.sqrt(g.settle(sure, locks.filter((k) => !sure.includes(k)), NEAR))); // CAD: 5 at a line 1/16 long, doubled
  // Not settled: back to where the engine left it, where no lock is known to be without a slope, so none can hold by its bend.
  if (flat > SURE) { engine(); for (const k of locks) k.was = k.f(x0); flat = 0; }

  const moving = new Set(us);
  let touch = false;
  for (let left = Infinity; moving.size < left;) {
    left = moving.size;
    for (const p of groups([...moving], locks)) for (const u of new Group(p.us, x0).still(p.locks, flat, random)) moving.delete(u);
    // What a lock names may be held by the way the locks that name nothing else bend.
    let names = locks.map((k) => k.on.filter((u) => moving.has(u)));
    if (flat) for (let i = 0; i < locks.length; i++) {
      const on = names[i]!;
      if (!on.length || on.some((u) => u < slides) || new Group(on, x0).ways(locks.filter((_, l) => names[l]!.length && names[l]!.every((u) => on.includes(u))), flat)) continue;
      for (const u of on) moving.delete(u);
      names = names.map((us) => us.filter((u) => moving.has(u)));
      touch = true;
      i = -1;
    }
  }
  const moves = new Set<number>();
  let dof = 0;
  // The rest is asked piece by piece, as what does not move ties nothing together.
  for (const p of groups([...moving], locks)) {
    // With no lock left over none holds by its bend, and the slopes have said it all.
    const t = new Group(p.us, x0), slopes = t.n - t.work(p.locks, CLEAR).length, ways = flat && t.n - slopes < p.locks.length ? t.ways(p.locks, flat) : slopes;
    touch ||= ways < slopes;
    if (ways) for (const u of p.us) moves.add(u);
    dof += ways;
  }
  return { moves, dof, touch };
}
/**
 * What can still move, points first and then circles whose size can change, and in how many ways. The sketch given must be solved.
 * A thing is held only when that is shown; what cannot be told is loose. `touch`: some of it is held only by the way locks bend.
 */
export function whatMoves(s: DrawnSketch): { dof: number; loose: string[]; touch: boolean } {
  const { x0, kept, at, room } = equations(s), moves = new Set<number>();
  // With nothing fixed the whole sketch slides, whatever the rest says.
  const points = Object.keys(s.points), adrift = points.length > 0 && !Object.values(s.locks ?? {}).some((k) => "fixed" in k);
  const made = JSON.stringify([points, Object.entries(s.items).map(([id, it]) => [id, { ...it, d: 0 }]), s.locks]), known = last.made === made ? last.moves : undefined;
  last = { made, moves: new Map() };
  let dof = 0, touch = false;
  for (const { us, locks } of groups([...x0.keys()], kept)) {
    const thin = us.some((u) => room[u]! < THIN), where = whereOf(us, x0, thin), piece = known?.get(where) ?? movesOf(us, locks, x0, thin, adrift ? 2 * points.length : 0);
    last.moves.set(where, piece);
    for (const u of piece.moves) moves.add(u);
    dof += piece.dof;
    touch ||= piece.touch;
  }
  const circles = Object.entries(s.items).flatMap(([id, it]) => ("circle" in it && moves.has(at.get(id)!) ? [id] : []));
  return { touch, dof: adrift ? Math.max(dof, 2) : dof, loose: [...points.filter((id) => adrift || moves.has(at.get(id)!) || moves.has(at.get(id)! + 1)), ...circles] };
}

/** The sketch with every lock kept to the last digit, close by where the engine stopped; undefined when there is no such place. */
export function settled(s: DrawnSketch): DrawnSketch | undefined {
  const { x0, kept, at } = equations(s);
  for (const { us, locks } of groups([...x0.keys()], kept)) {
    const g = new Group(us, x0), sure = g.work(locks, SURE).map((w) => w.k);
    if (g.settle(sure, locks.filter((k) => !sure.includes(k)), NEAR) === Infinity) return undefined;
  }
  const xy = (id: string): [number, number] => { const u = at.get(id)!; return [x0[u]!, x0[u + 1]!]; };
  return { ...s, points: Object.fromEntries(Object.keys(s.points).map((id) => [id, xy(id)])), items: Object.fromEntries(Object.entries(s.items).map(([id, it]) => [id, "circle" in it ? { ...it, d: 2 * x0[at.get(id)!]! } : it])) };
}

/** A sketch of up to this many locks is asked lock by lock against all that hangs together; a bigger one lock by lock against its neighbours. */
const FEW = 24; // CAD: a count, of locks
/** The last sketch gone through lock by lock: what it is made of, and for each piece where it stood, the locks named and how many more ways it had left than its locks leave. */
let sought = { made: "", pieces: new Map<string, { stood: string; named: string[]; spare: number }>() };
/**
 * The locks that can be taken off, all of them together, with nothing more free to move, by id: asked from the last one back, so of several that would do
 * the last is named. The sketch given must be solved, and whatMoves asked about it just before. A lock taken off is let go as an unknown of its own: when
 * that one cannot move, the others keep the lock. So it is named only when that is proved, as whatMoves proves a thing held.
 * In a drag a piece is not gone through again in every frame: the locks named last are proved anew, and only when one cannot be, or more repeats than did, is it.
 */
export function repeats(s: DrawnSketch, dragged = false): string[] {
  if (sought.made !== last.made) sought = { made: last.made, pieces: new Map() };
  const { x0, kept, at, room } = equations(s), points = 2 * Object.keys(s.points).length, off = new Set<string>();
  const locks = s.locks ?? {}, isLock = (of: string) => Object.hasOwn(locks, of), ties = new Map<string, Kept>(), by = new Map<string, Kept[]>();
  for (const k of kept) if (ties.has(k.of)) { ties.get(k.of)!.on.push(...k.on); by.get(k.of)!.push(k); } else { ties.set(k.of, { ...k, on: [...k.on] }); by.set(k.of, [k]); }
  const adrift = !Object.values(locks).some((k) => "fixed" in k), round = new Set(Object.entries(s.items).flatMap(([id, it]) => ("circle" in it ? [at.get(id)!] : [])));
  const said = (id: string) => by.get(id)!.filter((k) => !k.aid), thinAt = (us: number[]) => us.some((u) => room[u]! < THIN);
  for (const piece of groups([...x0.keys()], [...ties.values()])) {
    const all = piece.locks.flatMap((t) => by.get(t.of)!), ids = piece.locks.map((t) => t.of).filter(isLock).reverse(), thin = thinAt(piece.us);
    const where = ids.join(), here = whereOf(piece.us, x0, thin), known = dragged ? sought.pieces.get(where) : undefined;
    if (known?.stood === here) { for (const id of known.named) off.add(id); continue; }
    /** Do these of its locks keep `some`, with those and the ones off already let go? */
    const keep = (some: string[], among: Kept[]): boolean => {
      const own = among.filter((k) => k.aid || !(off.has(k.of) || some.includes(k.of))).map((k) => ({ ...k })), x = [...x0], gone: number[] = [];
      for (const k of some.flatMap(said)) { const t = x.push(k.f(x0)) - 1; gone.push(t); own.push({ ...k, on: [...k.on, t], f: (y) => k.f(y) - y[t]!, goal: 0, was: 0 }); }
      const us = [...new Set(own.flatMap((k) => k.on))];
      // With no point fixed all of it slides, which changes no lock: so one point of it is held.
      if (!among.some((k) => isLock(k.of) && "fixed" in locks[k.of]!)) for (const way of [0, 1]) { const u = us.find((v) => v < points && v % 2 === way); if (u !== undefined) own.push({ of: "", on: [u], f: (y) => y[u]!, goal: x0[u]!, was: x0[u]!, big: Math.max(1, Math.abs(x0[u]!)) }); }
      const stood = Float64Array.from(x);
      return groups(us, own).every((g) => { if (!g.us.some((u) => gone.includes(u))) return true; const { moves } = movesOf(g.us, g.locks, stood, thin, 0); return !gone.some((t) => moves.has(t)); });
    };
    const near = (id: string) => { const on = new Set(ties.get(id)!.on.flatMap((u) => (u < points ? [u, u ^ 1] : [u]))); return all.filter((k) => k.on.some((u) => on.has(u))); };
    /** What whatMoves says of this piece without these: the ways to move, and what is loose. */
    const free = (...some: string[]) => {
      const own = all.filter((k) => !(off.has(k.of) || some.includes(k.of))).map((k) => ({ ...k })), x = x0.slice(), loose: number[] = [];
      let dof = 0;
      for (const g of groups(piece.us, own)) {
        const thin = thinAt(g.us), m = (some.length || off.size ? undefined : last.moves.get(whereOf(g.us, x0, thin))) ?? movesOf(g.us, g.locks, x, thin, adrift ? points : 0);
        dof += m.dof;
        for (const u of m.moves) if (round.has(u) || (u < points && !adrift)) loose.push(u);
      }
      return { dof, loose: loose.sort((a, b) => a - b).join() };
    };
    const now = free();
    /** Lets these go for good when the others keep them; `surely` only when whatMoves can tell too, which proves less where locks only touch. */
    const take = (some: string[], among: Kept[], surely = true): boolean => {
      if (!some.length || !keep(some, among)) return false;
      if (surely) { const then = free(...some); if (then.dof !== now.dof || then.loose !== now.loose) return false; }
      for (const id of some) off.add(id);
      return true;
    };
    /** Those that say nothing the ones before them have not said, by their slopes. */
    const later = () => { const own = all.filter((k) => !off.has(k.of)), fresh = new Set(new Group(piece.us, x0).work(own).map((w) => w.k)); return ids.filter((id) => !off.has(id) && said(id).every((k) => !fresh.has(k))); };
    // Each lock takes one way to move away. As many more ways left than that, so many repeat, or a few less.
    let spare = all.length - piece.us.length + now.dof;
    const few = Object.keys(locks).length <= FEW, waysOver = spare;
    if (known && spare <= known.spare && known.named.every((id) => take([id], near(id), false) || take([id], all, few))) { known.stood = here; continue; }
    if (few) for (const id of ids) take([id], all);
    else {
      const takeSpare = (some: string[], among: Kept[]): void => { const n = some.flatMap(said).length; if (n <= spare && take(some, among)) spare -= n; };
      for (const id of ids) if (off.has(id)) spare -= said(id).length;
      if (spare > 0) takeSpare(later(), all);
      for (const id of ids) if (spare > 0 && !off.has(id)) takeSpare([id], near(id));
      // shortcut: of more than FEW locks one that only touches and repeats what farther ones say may go unnamed, ask it of all when a solve has time for that.
      if (spare > 0) takeSpare(later(), all);
    }
    sought.pieces.set(where, { stood: here, named: ids.filter((id) => off.has(id)), spare: waysOver });
  }
  return Object.keys(locks).filter((id) => off.has(id));
}
