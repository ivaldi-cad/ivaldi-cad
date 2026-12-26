// Step 4.9a: a copy of a line, an arc, a circle, a chain or a closed loop of a sketch, so far to one side of it. A pure function beside
// the shape tools. The copy is the shape a person would draw: every side as far from its own as asked and never nearer to
// another, its corners sharp, or round where that was asked. What does not fit is refused, with the most that does.
//
// One size holds it. Where sides meet in a tangent the one carries the distance on to the other. Round a sharp corner nothing does, so there
// each has a short guide across to the side it was made from, all of them as long as the first: change that one and the whole copy moves.
import { checkSketch, type SketchLock } from "./sketch.ts";
import type { DrawnSketch, SketchItem } from "./sketch.ts";
import type { P2, Seg } from "./outlines.ts";
import { nearestPair } from "./profile.ts";
import { along, cross, curveOf, dist, dot, Edit, endsOf, HAIR, meets, move, NEAR, placeAt, pointsOf, sub, within, type Curve, type Edited } from "./sketch-edit.ts";
import { decimal } from "./units.ts";

/** An offset: the lock that holds its distance, and the arcs that had no room left in it. */
export interface Offset extends Edited { size: string; lost: string[] }

const LEAST = 1e-3; // CAD: inches; the least distance there is room to hold
const TURN = 2 * Math.PI;

/** A line or an arc as the chain runs through it, from a to b. An arc runs counter-clockwise, or turned the other way. */
interface Way { id: string; a: P2; b: P2; from: string; to: string; c?: P2; r: number; ccw: boolean }
/** How two sides of the copy meet: `on` is the source's own point there. tangent: one runs into the other. straight: they are pieces of one line or circle. */
interface Joint { kind: "tangent" | "straight" | "sharp" | "round"; p: P2; end: P2; on?: string }
interface Copy { sides: Way[]; joints: Joint[]; lost: string[] }

/** Which way it runs at a place on it. */
function wayAt(w: Way, p: P2): P2 {
  if (!w.c) { const n = dist(w.a, w.b); return [(w.b[0] - w.a[0]) / n, (w.b[1] - w.a[1]) / n]; }
  const n = dist(p, w.c), t = w.ccw ? 1 : -1;
  return [-(p[1] - w.c[1]) / n * t, (p[0] - w.c[0]) / n * t];
}
/** The place h to the left of it there. */
const beside = (w: Way, p: P2, h: number): P2 => { const u = wayAt(w, p); return move(p, [-u[1], u[0]], h); };
const seg = (w: Way): Seg => (w.c ? { kind: "arc", a: w.a, b: w.b, c: w.c, ccw: w.ccw } : { kind: "line", a: w.a, b: w.b });
/** The line or the whole circle it is a piece of, and how far it goes. */
function curve(w: Way): Curve {
  if (!w.c) return { a: w.a, u: wayAt(w, w.a), long: dist(w.a, w.b) };
  const [a, b] = w.ccw ? [w.a, w.b] : [w.b, w.a], turn = (p: P2) => Math.atan2(p[1] - w.c![1], p[0] - w.c![0]);
  return { c: w.c, r: w.r, t0: turn(a), closed: false, long: w.r * (((turn(b) - turn(a)) % TURN + TURN) % TURN) };
}
/** A box round it, so that most pairs need no measuring. */
const box = (w: Way) => (w.c ? [w.c[0] - w.r, w.c[0] + w.r, w.c[1] - w.r, w.c[1] + w.r] : [Math.min(w.a[0], w.b[0]), Math.max(w.a[0], w.b[0]), Math.min(w.a[1], w.b[1]), Math.max(w.a[1], w.b[1])]) as [number, number, number, number];
const clear = ([l, r, u, o]: ReturnType<typeof box>, [l2, r2, u2, o2]: ReturnType<typeof box>, by: number) => l > r2 + by || l2 > r + by || u > o2 + by || u2 > o + by;
/** Where two of them cross or touch. */
const crossings = (v: Way, w: Way): P2[] => { const k = curve(v), o = curve(w); return meets(k, o).filter((p) => within(k, along(k, p)) && within(o, along(o, p))); };

/** The copy of a chain h to its left, or why there is none. */
function copyOf(ways: Way[], loop: boolean, h: number, round: boolean): Copy | string {
  const d = Math.abs(h), radius = (w: Way) => (w.c ? w.r - (w.ccw ? h : -h) : 0);
  /** An arc with no room left goes when it has a side at both ends of it: those then meet in a corner. */
  const gone = (w: Way, i: number) => !!w.c && radius(w) * curve(w).long / w.r <= NEAR && (loop || (i > 0 && i < ways.length - 1));
  const kept = ways.flatMap((w, i) => (gone(w, i) ? [] : [{ w, i }])), n = kept.length, lost = ways.filter(gone).map((w) => w.id);
  if (n < (loop ? 2 : 1)) return `${lost.join(", ")} would have nothing left`;
  const tight = kept.find(({ w }) => w.c && radius(w) <= NEAR);
  if (tight) return `${tight.w.id} would have nothing left`;
  const line = (w: Way): Curve => (w.c ? { c: w.c, r: radius(w), t0: 0, closed: true, long: TURN * radius(w) } : { a: beside(w, w.a, h), u: wayAt(w, w.a), long: dist(w.a, w.b) });
  const joints: Joint[] = [];
  for (let j = 0; j < (loop ? n : n - 1); j++) {
    const x = kept[j]!, y = kept[(j + 1) % n]!, next = (x.i + 1) % ways.length === y.i, p = next ? x.w.b : ways[(x.i + 1) % ways.length]!.c!, on = x.w.to;
    const t = next ? cross(wayAt(x.w, p), wayAt(y.w, y.w.a)) : 0, ahead = next && dot(wayAt(x.w, p), wayAt(y.w, y.w.a)) > 0;
    if (ahead && Math.abs(t) < HAIR) {
      const q = beside(x.w, p, h), one = !x.w.c && !y.w.c ? true : !!x.w.c && !!y.w.c && dist(x.w.c, y.w.c) < HAIR;
      joints.push({ kind: one ? "straight" : "tangent", p: q, end: q, on });
      continue;
    }
    if (round && next && (Math.abs(t) < HAIR || t * h < 0)) { joints.push({ kind: "round", p: beside(x.w, p, h), end: beside(y.w, y.w.a, h), on }); continue; }
    const at = meets(line(x.w), line(y.w)).sort((a, b) => dist(a, p) - dist(b, p))[0];
    if (!at) return `${x.w.id} and ${y.w.id} would not meet in a corner`;
    joints.push({ kind: "sharp", p: at, end: at, on });
  }
  const sides = kept.map(({ w }, j): Way => ({ ...w, r: radius(w), a: joints[loop ? (j + n - 1) % n : j - 1]?.end ?? beside(w, w.a, h), b: joints[j]?.p ?? beside(w, w.b, h) }));
  for (const [j, s] of sides.entries()) {
    const was = kept[j]!.w;
    if (!s.c) { if (dot(sub(s.b, s.a), wayAt(was, was.a)) <= NEAR) return `${s.id} would have nothing left`; continue; }
    // How far each end went round: the ends may not pass each other, either way.
    const turn = (p: P2, q: P2) => { const [u, v] = [sub(p, s.c!), sub(q, s.c!)]; return Math.atan2(cross(u, v), dot(u, v)) * (s.ccw ? 1 : -1); };
    const long = s.r * (curve(was).long / was.r - turn(was.a, s.a) + turn(was.b, s.b));
    if (long <= NEAR || long >= TURN * s.r - NEAR) return `${s.id} would have nothing left`;
  }

  const all = sides.flatMap((s, j): Way[] => { const e = joints[j]; return e?.kind === "round" ? [s, { ...s, a: e.p, b: e.end, c: kept[j]!.w.b, r: d, ccw: h < 0 }] : [s]; });
  const boxes = all.map(box), from = ways.map(box), itself = "it would run into itself";
  for (const [i, v] of all.entries()) {
    for (let j = i + 1; j < all.length; j++) {
      if (clear(boxes[i]!, boxes[j]!, NEAR)) continue;
      const w = all[j]!, shared = [...(j === i + 1 ? [v.b] : []), ...(loop && !i && j === all.length - 1 ? [v.a] : [])];
      if (crossings(v, w).some((p) => shared.every((q) => dist(p, q) > NEAR))) return itself;
      if (!shared.length && nearestPair(seg(v), seg(w)).d < NEAR) return itself;
    }
    // Every side of the copy is as far as that from its own source, and from any other at least so far.
    for (const [j, w] of ways.entries()) if (!clear(boxes[i]!, from[j]!, d) && (crossings(v, w).length || nearestPair(seg(v), seg(w)).d < d - NEAR / 10)) return `it would come nearer than that to ${w.id}`; // CAD: a tenth of the shortest piece
  }
  return { sides, joints, lost };
}

/** The most that fits, in ten-thousandths, found by halving; none when not even the least does. */
function most(fits: (d: number) => boolean, over: number): number | undefined {
  let [low, high] = [0, over];
  while (high - low > NEAR / 4) { const mid = (low + high) / 2; if (fits(mid)) low = mid; else high = mid; } // CAD: a share of the last place said
  const said = Math.floor(low / NEAR) * NEAR;
  return said >= LEAST && fits(said) ? said : undefined;
}

/**
 * Copies the item a place points at, and all that is joined to it end to end unless `alone`, so far to the side that `toward` is on, seen from that item.
 * `round`: the corners on the outside are round, about the corner they go round.
 */
export function offset(s: DrawnSketch, near: P2, toward: P2, d: number, how: { round?: boolean; alone?: boolean; of?: string } = {}): Offset {
  const w: Edit = new Edit(s), { id } = w.pick(near, how.of), { items, points } = w.sketch, it = items[id]!, k = curveOf(s, it);
  if (!(d >= LEAST) || !Number.isFinite(d)) w.refuse(`an offset is a number of inches, at least ${decimal(LEAST)}.`);
  // The side is seen from the nearest place on the arc itself: right across a slot from its round end is still inside.
  const by = along(k, toward), foot = placeAt(k, within(k, by) ? by : dist(toward, placeAt(k, 0)) < dist(toward, placeAt(k, k.long)) ? 0 : k.long);
  const left = k.c ? dot(sub(k.c, foot), sub(toward, foot)) / k.r : cross(k.u, sub(toward, k.a));
  if (!(Math.abs(left) > HAIR)) w.refuse(`the side is not clear: ${toward.map(decimal).join(", ")} is in line with ${id}. Give a place on the side the copy goes to.`);
  const h = Math.sign(left) * d, guide = it.construction ? { construction: true } : {};
  const noRoom = (why: string, best: number | undefined): never => w.refuse(`an offset of ${decimal(d)} does not fit on that side: ${why}. ${best === undefined ? "None does." : `The most that fits is ${decimal(best)}.`}`);
  const done = (size: string, lost: string[]): Offset => {
    checkSketch(`"${s.name}"`, w.sketch as unknown as Record<string, unknown>);
    return { ...w.done(), size, lost, gone: [], off: [], turned: [], bare: [] };
  };
  const tick = (a: string, b: string) => w.item("l", { line: [a, b], construction: true });

  if ("circle" in it) {
    const fits = (n: number) => it.d / 2 - Math.sign(left) * n > NEAR, r = it.d / 2 - h, c = it.circle, p = points[c]!;
    if (!fits(d)) noRoom(`${id} would have nothing left`, most(fits, d));
    const o = w.item("o", { circle: c, d: 2 * r, ...guide }), t = tick(w.point([p[0] + it.d / 2, p[1]]), w.point([p[0] + r, p[1]])), [a, b] = w.points as [string, string];
    for (const lock of [{ on: [a, id] }, { on: [b, o] }, { on: [c, t] }, { horizontal: t }] as SketchLock[]) w.lock(lock);
    return done(w.lock({ size: t, value: d }), []);
  }

  // The chain, from end to end, through each place where just two sides meet.
  const like = Object.entries(items).filter(([, x]) => !("circle" in x) && !!x.construction === !!it.construction), ends = [...new Set(like.flatMap(([, x]) => endsOf(x)))];
  const one = new Map(ends.map((p) => [p, ends.find((q) => dist(points[p]!, points[q]!) < HAIR)!])), at = new Map<string, string[]>();
  for (const [n, x] of like) for (const p of endsOf(x)) at.set(one.get(p)!, [...(at.get(one.get(p)!) ?? []), n]);
  const wayOf = (n: string, turned: boolean): Way => {
    const x = items[n]!, [a, b] = turned ? endsOf(x).toReversed() as [string, string] : endsOf(x) as [string, string], c = "arc" in x ? points[x.arc[0]]! : undefined;
    return { id: n, from: a, to: b, a: points[a]!, b: points[b]!, ...(c ? { c } : {}), r: c ? dist(c, points[a]!) : 0, ccw: !turned };
  };
  const ways = [wayOf(id, false)];
  /** What the chain goes on with at a point, entered there. */
  const on = (p: string, from: string) => { const all = at.get(one.get(p)!)!, n = all.length === 2 ? all.find((x) => x !== from) : undefined; return n && !how.alone ? wayOf(n, one.get(endsOf(items[n]!)[0]!) !== one.get(p)) : undefined; };
  let loop = false;
  for (let n = on(ways[0]!.to, id); n; n = on(n.to, n.id)) { if (n.id === id) { loop = true; break; } ways.push(n); }
  if (!loop) for (let n = on(ways[0]!.from, id); n; n = on(ways[0]!.from, n.id)) ways.unshift(wayOf(n.id, one.get(endsOf(items[n.id]!)[1]!) !== one.get(ways[0]!.from)));

  const made = copyOf(ways, loop, h, !!how.round);
  if (typeof made === "string") return noRoom(made, most((n) => typeof copyOf(ways, loop, Math.sign(left) * n, !!how.round) !== "string", d));
  const { sides, joints, lost } = made, n = sides.length, last = joints.length - 1;

  // Its points and sides, each side drawn the way its source is.
  const first = loop ? "" : w.point(sides[0]!.a), stop = joints.map((j) => w.point(j.p)), start = joints.map((j, i) => (j.kind === "round" ? w.point(j.end) : stop[i]!));
  const begins = sides.map((_, i) => (loop ? start[(i + n - 1) % n]! : i ? start[i - 1]! : first)), finish = loop ? "" : w.point(sides[n - 1]!.b), stops = sides.map((_, i) => stop[i] ?? finish);
  const centre = (x: string) => pointsOf(items[x]!)[0]!;
  const copies = sides.map((x, i) => {
    const two = (x.ccw ? [begins[i]!, stops[i]!] : [stops[i]!, begins[i]!]) as [string, string];
    return w.item(x.c ? "a" : "l", { ...(x.c ? { arc: [centre(x.id), ...two] } : { line: two }), ...guide } as SketchItem);
  });
  sides.forEach((x, i) => { if (!x.c) w.lock({ parallel: [copies[i]!, x.id] }); });
  /** A guide goes straight across from a side: square to a line, in line with an arc's centre. */
  const straightTo = (t: string, x: Way): void => { w.lock(x.c ? { on: [centre(x.id), t] } : { square: [t, x.id] }); };

  // What carries the distance on from side to side. All the way round a loop one of them may say it twice: editShape takes that out, since only the solver knows.
  const group = sides.map(() => 0);
  const whole = loop && joints.every((j) => j.kind !== "sharp");
  joints.forEach((j, i) => {
    const x = copies[i]!, y = copies[(i + 1) % n]!;
    if (i + 1 < n) group[i + 1] = group[i]! + Number(j.kind === "sharp");
    if (j.kind === "round") {
      const c = j.on!, a = w.item("a", { arc: h < 0 ? [c, stop[i]!, start[i]!] : [c, start[i]!, stop[i]!], ...guide });
      w.lock({ tangent: [x, a] });
      w.lock({ tangent: [a, y] });
    } else if (j.kind === "tangent") w.lock({ tangent: [x, y] });
    else if (j.kind === "straight") straightTo(tick(j.on!, stop[i]!), sides[i]!);
  });
  if (loop && joints[last]!.kind !== "sharp") { const end = group[n - 1]; group.forEach((g, i) => { if (g === end) group[i] = 0; }); }

  // One size, and every group that nothing carries it on to gets a guide as long as the first.
  let size = "", held = "";
  const hold = (t: string): void => { if (held) w.lock({ equal: [held, t] }); else { held = t; size = w.lock({ size: t, value: d }); } };
  if (!loop) {
    const [a, b] = [tick(ways[0]!.from, first), tick(ways.at(-1)!.to, finish)];
    straightTo(a, sides[0]!);
    straightTo(b, sides[n - 1]!);
    hold(a);
    if (group[n - 1]) hold(b);
  }
  for (const g of new Set(group)) {
    if (!loop && (g === 0 || g === group[n - 1])) continue;
    const of = sides.flatMap((x, i) => (group[i] === g ? [i] : [])), i = of.find((i) => !sides[i]!.c) ?? of[0]!, x = sides[i]!;
    if (whole && !x.c) { size = w.lock({ distance: [begins[i]!, x.id], value: d }); break; }
    const source = curveOf(s, items[x.id]!), foot = w.point(placeAt(source, along(source, x.a))), t = tick(begins[i]!, foot);
    w.lock({ on: [foot, x.id] });
    straightTo(t, x);
    hold(t);
  }
  return done(size, lost);
}
