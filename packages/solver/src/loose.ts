// What a solved sketch still lets move (step 2.38, rows E51 and E55). Asking planegcs again with each point pinned in turn
// took a second at 200 locks, and missed a corner that moves only as another turns round a curve: where it stands, at the
// top of the turn, it is not moving yet. So each lock is written here as an equation, and the sketch is taken one small step
// in a random mix of every way its locks let it go, then put back on its locks. From there all that can move is moving.
import type { DrawnSketch, LockKind } from "@gerarden-cad/core";

type X = Float64Array;
/**
 * One thing the locks keep: f, on the unknowns it names, the farthest of which is `big`. The lock says `goal`; what is held to
 * here is `was`. No term is above a square, so
 * the difference one inch each way is its exact slope.
 */
interface Kept { on: number[]; f: (x: X) => number; goal: number; was: number; big: number }

/** The sketch as unknowns and equations: each point's across and up, each circle's and arc's radius, and what the locks keep. */
function equations(s: DrawnSketch) {
  const x0: number[] = [], kept: Kept[] = [], at = new Map<string, number>();
  /** The shortest line or radius at each unknown: how much room a step there has. */
  const room: number[] = [];
  const unknown = (...v: number[]) => { room.push(...v.map(() => Infinity)); return x0.push(...v) - v.length; };
  const keep = (on: number[], f: Kept["f"], goal = 0) => { kept.push({ on: [...new Set(on)], f, goal, was: goal, big: Math.max(1, ...on.map((u) => Math.abs(x0[u]!))) }); };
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
    keep([...xy(p, a, b), w, ...(r === undefined ? [] : [r])], (x) => cross(x, a, b, a, p) - side * x[w]! * (r === undefined ? v : x[r]!));
  };

  for (const k of Object.values(s.locks ?? {})) {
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

/** A slope flatter than this says nothing the other locks have not said; one this steep is safe to stand on; one this flat is rounding. */
const FLAT = 1e-6, SURE = 1e-3, NONE = 1e-12; // CAD: how much a lock changes for each inch moved
/** Beside a step of 1, less than this is standing still. */
const STILL = 1e-9; // CAD: a share of the step
/** The step off, the most of the shortest line or radius there it may be, and how often it is halved before giving up. */
const STEP = 0.05, SHARE = 0.1, HALVES = 12; // CAD: inches, a share, a count
/** How far off its mark a lock is that a step breaks; how far a solved lock may be from its number; how near a last correction leaves only its square to go. */
const BROKEN = 1e-11, HAIR = 5e-5, THERE = 1e-7; // CAD: inches
/** Settling: the goes it gets, and how many of them may gain next to nothing before it stops; then how near every lock must hold. */
const GOES = 60, STALL = 4, HOLDS = 1e-9; // CAD: two counts, and inches
/** In a tangle: starts that find nothing new before it stops; how far off is moved for sure, and at the least; how steep a slope there is one; how near to where it is held off. */
const STARTS = 6, FAR = 0.01, GONE = 1e-6, STEEP = 1e-5, NEAR = 3e-5; // CAD: a count, inches twice, a slope, a share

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

/** One lock worked down to the unknown c it settles: r is 1 at c and 0 at every c before it, and in its last place how far off it is. */
interface Worked { k: Kept; c: number; r: Float64Array }
/** The most each may go, of some moves each made 1 long. */
const most = (ds: Float64Array[]) => ds[0]!.map((_, j) => Math.max(...ds.map((d) => Math.abs(d[j]!) / longest(d))));
const longest = (d: Float64Array) => d.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const sum = (n: number, f: (i: number) => number) => { let v = 0; for (let i = 0; i < n; i++) v += f(i); return v; };

/** The group being asked about: where its unknowns are in x, and the sums on them. */
class Group {
  readonly us: number[];
  readonly x: X;
  readonly n: number;
  private readonly place: Map<number, number>;
  constructor(us: number[], x: X) { this.us = us; this.x = x; this.n = us.length; this.place = new Map(us.map((u, i) => [u, i])); }

  /** The slope of k where x is, made 1 long, with what the worked locks say taken out; in its last place how far x is from keeping k. */
  slope(k: Kept, worked: Worked[]): Float64Array {
    const { n, x, place } = this, r = new Float64Array(n + 1);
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
    if (long > 0) for (let j = 0; j <= n; j++) r[j]! *= 1 / long;
    for (const w of worked) {
      const by = r[w.c]!;
      if (by === 0) continue;
      for (let j = 0; j <= n; j++) r[j]! -= by * w.r[j]!;
      r[w.c] = 0;
    }
    return r;
  }
  /** The locks worked down one at a time, those that repeat the ones before them left out. */
  work(locks: Kept[], flat = FLAT): Worked[] {
    const out: Worked[] = [];
    for (const k of locks) {
      const r = this.slope(k, out);
      let c = 0;
      for (let j = 1; j < this.n; j++) if (Math.abs(r[j]!) > Math.abs(r[c]!)) c = j;
      const by = r[c]!;
      if (Math.abs(by) <= flat) continue;
      for (let j = 0; j <= this.n; j++) r[j]! *= 1 / by;
      out.push({ k, c, r });
    }
    return out;
  }
  /** A move whose free part is given, with the settled unknowns' part put in: along the locks, or with `back` onto them. */
  fill(d: Float64Array, worked: Worked[], back: boolean): Float64Array {
    for (let i = worked.length - 1; i >= 0; i--) {
      const { c, r } = worked[i]!;
      d[c] = 0;
      d[c] = (back ? r[this.n]! : 0) - sum(this.n, (j) => r[j]! * d[j]!);
    }
    return d;
  }
  move(d: Float64Array, by = 1): void { this.us.forEach((u, i) => { this.x[u]! += by * d[i]!; }); }

  /** From near by onto these locks, the free unknowns left alone. Undefined when it does not get there. */
  onto(own: Kept[], reach: number): Worked[] | undefined {
    for (let i = 0; i < 8; i++) { // CAD: goes; each squares what is left, so a handful is enough or it is not coming
      const worked = this.work(own), by = this.fill(new Float64Array(this.n), worked, true), size = longest(by);
      if (worked.length < own.length || !(size < reach)) return undefined;
      this.move(by);
      if (size < THERE) return this.work(own);
    }
    return undefined;
  }
  /** From near by onto `own`, and by least squares onto `more`, which where it goes may only touch. False when they do not all hold there. */
  settle(own: Kept[], more: Kept[], reach: number): boolean {
    const offs: number[] = [];
    for (let i = 0; i < GOES; i++) {
      const worked = this.work(own), { n } = this, m = more.length;
      // Made 1 long again: near where a lock only touches it has next to no slope, and still says which way to go.
      const rows = more.map((k) => {
        const r = this.slope(k, worked), long = Math.hypot(...r.subarray(0, n));
        return r.map((v, j) => (long > NONE ? v / long : j < n ? 0 : v));
      });
      const off = Math.hypot(...rows.map((r) => r[n]!), ...worked.map((w) => w.r[n]!));
      if (worked.length < own.length || !(off < reach * 100)) return false; // CAD: gone wild
      if (off < NONE) break;
      // The first goes may lead away before they lead in; after them, four goes that gain next to nothing are the end of it.
      if (offs.push(off) > 2 * STALL && off > 0.9 * offs[i - STALL]!) break; // CAD: a tenth is the least worth another go
      const A = rows.map((a, p) => Float64Array.from({ length: m + 1 }, (_, q) => q === m ? a[n]! : sum(n, (j) => a[j]! * rows[q]![j]!) + (p === q ? off * off : 0)));
      const d = new Float64Array(n), y = solve(A);
      rows.forEach((r, p) => { for (let j = 0; j < n; j++) d[j]! += y[p]! * r[j]!; });
      this.fill(d, worked, true);
      const size = longest(d);
      this.move(d, size > reach ? reach / size : 1);
    }
    return [...own, ...more].every((k) => Math.abs(k.was - k.f(this.x)) < HOLDS * k.big);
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
/** A random mix of every way the worked locks leave free. */
const anyWay = (g: Group, worked: Worked[], random: () => number) => g.fill(Float64Array.from({ length: g.n }, random), worked, false);

/**
 * A tangle: locks of `own` that say something where the sketch stands, and `rest`, which say nothing new there and are broken a step away. They only touch,
 * like a chain pulled straight, or the sketch can part two ways. What moves is what is found somewhere else near by with every lock held.
 */
function tangle(g: Group, own: Worked[], rest: Kept[], step: number, random: () => number): { gone: Set<number>; ways: number } {
  const { us, x, n } = g, stood = us.map((u) => x[u]!), hold = own.map((w) => w.k), gone = new Set<number>();
  const at = (place: number[]) => us.forEach((u, i) => { x[u] = place[i]!; });
  /** Held `by` off along d, so that the way back to where it stood is shut. Near enough will do: how far off it is does not matter. */
  const shut = (d: Float64Array, by: number): Kept => {
    const long = Math.hypot(...d), e = d.map((v) => v / long), f = (y: X) => sum(n, (j) => e[j]! * y[us[j]!]!), goal = f(x) + by * long;
    return { on: us, f, goal, was: goal, big: (NEAR * by * long) / HOLDS };
  };
  let ways = 0;
  for (let i = 0; i < STARTS; i++) {
    at(stood);
    const d = anyWay(g, own, random), by = (2 * step) / longest(d), off = shut(d, by);
    g.move(d, by);
    if (!g.settle(hold, [...rest, off], 2 * step)) continue;
    const found = us.map((u) => x[u]!), moved = found.map((v, j) => Math.abs(v - stood[j]!)), furthest = Math.max(...moved);
    // What did not move is still, though a lock that only touches has no slope to say so.
    const still = us.filter((_, j) => moved[j]! < GONE).map((u): Kept => ({ on: [u], f: (y) => y[u]!, goal: x[u]!, was: x[u]!, big: 1 }));
    const now = g.work([...still, ...hold, ...rest], STEEP), free = most(Array.from({ length: 4 }, () => anyWay(g, now, random))); // CAD: four, as one may happen to be flat
    us.forEach((u, j) => {
      // A thing going down one side of a curve is only a little off, and as far as its slope there says. One that locks barely touch
      // is a little off by rounding, and no slope says so.
      const slope = free[j]! * furthest, curve = moved[j]! > SHARE * slope && moved[j]! < slope / SHARE;
      if (gone.has(u) || moved[j]! < GONE || !(moved[j]! > FAR || curve)) return;
      gone.add(u);
      i = -1;
    });
    // How many ways: as many as it can be held off in at once.
    for (let w = n - now.length; w > ways; w--) {
      at(found);
      const shuts = Array.from({ length: w }, () => { const e = anyWay(g, now, random); return shut(e, (SHARE * step) / Math.hypot(...e)); });
      if (g.settle(hold, [...rest, ...shuts], step)) ways = w;
    }
  }
  at(stood);
  return { gone, ways: gone.size ? Math.max(ways, 1) : 0 };
}

/** What can still move, points first and then circles whose size can change, and in how many ways. The sketch given must be solved. */
export function whatMoves(s: DrawnSketch): { dof: number; loose: string[] } {
  const { x0, kept, at, room } = equations(s), x = x0.slice(), moves = new Set<number>(), random = dice();
  let dof = 0;
  for (const { us, locks } of groups([...x0.keys()], kept)) {
    const g = new Group(us, x), back = () => { for (const u of us) x[u] = x0[u]!; };
    // The solver stops where a lock is as good as kept, and one that only touches is as good as kept a good way off. So go right onto them.
    const sure = g.work(locks, SURE).map((w) => w.k);
    if (sure.length === g.n) continue;
    // A number typed to a few places can miss what the other locks say by a hair and still solve: then each keeps what it is now.
    for (const k of locks) { const now = k.f(x); if (Math.abs(k.goal - now) > HAIR * k.big) k.was = now; }
    if (g.settle(sure, locks.filter((k) => !sure.includes(k)), STEP)) for (const u of us) x0[u] = x[u]!;
    else { back(); for (const k of locks) k.was = k.f(x); }
    const here = g.work(locks);
    if (here.length === g.n) continue;

    // A step off in every way at once, and back onto the locks.
    const own = here.map((w) => w.k);
    let step = Math.min(STEP, ...us.map((u) => room[u]! * SHARE)), there: Worked[] | undefined;
    for (let i = 0; i < HALVES && !there; i++, step /= 2) {
      const d = anyWay(g, here, random);
      back(); g.move(d, step / longest(d));
      there = g.onto(own, step / SHARE);
    }
    if (!there) { back(); there = here; }
    const free = anyWay(g, there, random), moving = us.filter((_, i) => Math.abs(free[i]!) > STILL);
    const more = new Set(locks.filter((k) => !own.includes(k) && Math.abs(g.slope(k, there)[g.n]!) > BROKEN));
    back();
    if (!more.size) { for (const u of moving) moves.add(u); dof += g.n - own.length; continue; }
    // What does not move ties nothing together, so the tangle is only the part of the group that has the broken locks in it.
    for (const p of groups(moving, locks)) {
      const t = new Group(p.us, x), stand = t.work(p.locks.filter((k) => own.includes(k))), hold = stand.map((w) => w.k);
      const rest = p.locks.filter((k) => more.has(k) || (own.includes(k) && !hold.includes(k)));
      const { gone, ways } = rest.length ? tangle(t, stand, rest, step, random) : { gone: p.us, ways: t.n - hold.length };
      for (const u of gone) moves.add(u);
      dof += ways;
    }
  }
  const points = Object.keys(s.points).filter((id) => moves.has(at.get(id)!) || moves.has(at.get(id)! + 1));
  const circles = Object.entries(s.items).flatMap(([id, it]) => ("circle" in it && moves.has(at.get(id)!) ? [id] : []));
  return { dof, loose: [...points, ...circles] };
}
