// Step 4.9a: trim, extend and break a line, an arc or a circle of a sketch (offset is in sketch-offset.ts). Each is a pure function
// beside the shape tools: it copies the sketch it is given, changes the one item pointed at, and names what it made and took.
//
// The locks are the point of it. A line cut shorter still runs the way it ran, so what says how it runs stays on it. An end that
// is left standing where the line was is held in line with it. What spoke of the whole length is turned into the distance between
// the two ends, or goes. A new end is held on the thing it was cut at, or is that thing's own end.
import { Refusal } from "./refusal.ts";
import type { P2 } from "./outlines.ts";
import { checkSketch, lockWords, type DrawnSketch, type LockKind, type SketchItem, type SketchLock } from "./sketch.ts";
import { Work, type Made } from "./sketch-tools.ts";
import { decimal } from "./units.ts";

/** What a tool made and took. Items and points by id; a lock that went or changed with its words before, and after. */
export interface Edited extends Made {
  gone: string[];
  /** Items that keep their name and end somewhere else. */
  cut: string[];
  off: { id: string; was: string }[];
  turned: { id: string; was: string; now: string }[];
  /** Items that are guide lines now and were not, or are new: a piece trimmed off that still has to hold something, or what holds an offset. */
  guides: string[];
  /** Points nothing is drawn from any more, still there with what is measured to them: letGo takes them out. */
  bare: string[];
}

/** What is different in a sketch since a change, by name. */
export function told(had: DrawnSketch, sketch: DrawnSketch, bare: string[] = []): Edited {
  const were = had.locks ?? {}, now = sketch.locks!, only = (a: object, b: object) => Object.keys(a).filter((id) => !Object.hasOwn(b, id));
  return {
    sketch, bare, points: only(sketch.points, had.points), items: only(sketch.items, had.items), locks: only(now, were),
    cut: Object.keys(sketch.items).filter((id) => had.items[id] && pointsOf(sketch.items[id]!).join() !== pointsOf(had.items[id]).join()),
    gone: [...only(had.items, sketch.items), ...only(had.points, sketch.points)],
    off: only(were, now).map((id) => ({ id, was: lockWords(were[id]!) })),
    turned: Object.keys(were).flatMap((id) => (now[id] && lockWords(now[id]) !== lockWords(were[id]!) ? [{ id, was: lockWords(were[id]!), now: lockWords(now[id]) }] : [])),
    guides: Object.keys(sketch.items).filter((id) => sketch.items[id]!.construction && !had.items[id]?.construction),
  };
}

export const HAIR = 1e-6; // CAD: inches; two places nearer than this are one, as the outline of a part has it (profile.ts)
/** No piece is left, or made, shorter than this: the solver takes a line that short for one on its way to nothing. */
export const NEAR = 1e-4; // CAD: inches
const REACH = 1 / 4; // CAD: inches; how far beside a line a place may be and still point at it
const TURN = 2 * Math.PI;

export const dist = (a: P2, b: P2): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const cross = (a: P2, b: P2): number => a[0] * b[1] - a[1] * b[0];
export const dot = (a: P2, b: P2): number => a[0] * b[0] + a[1] * b[1];
export const sub = (a: P2, b: P2): P2 => [a[0] - b[0], a[1] - b[1]];
export const move = (a: P2, u: P2, t: number): P2 => [a[0] + u[0] * t, a[1] + u[1] * t];

/** A line from a, along u; or a round one about c from the angle t0, counter-clockwise. Places on it are said in inches along it from its start. */
export type Curve = { long: number } & ({ a: P2; u: P2; c?: undefined } | { c: P2; r: number; t0: number; closed: boolean });

/** The points an item names, an arc's and a circle's centre first. */
export const pointsOf = (it: SketchItem): string[] => ("line" in it ? it.line : "arc" in it ? it.arc : [it.circle]);
/** Its two ends; a circle has none. */
export const endsOf = (it: SketchItem): string[] => ("line" in it ? it.line : "arc" in it ? it.arc.slice(1) : []);
export function curveOf(s: DrawnSketch, it: SketchItem): Curve {
  const [p, q, e] = pointsOf(it).map((id): P2 => s.points[id]!) as [P2, P2, P2];
  if ("line" in it) { const long = dist(p, q); return { a: p, u: [(q[0] - p[0]) / long, (q[1] - p[1]) / long], long }; }
  if ("circle" in it) return { c: p, r: it.d / 2, t0: 0, closed: true, long: Math.PI * it.d };
  const r = dist(p, q), t0 = Math.atan2(q[1] - p[1], q[0] - p[0]);
  return { c: p, r, t0, closed: false, long: r * (((Math.atan2(e[1] - p[1], e[0] - p[0]) - t0) % TURN + TURN) % TURN) };
}
/** The place so far along it, also past its ends. */
export const placeAt = (k: Curve, s: number): P2 => (k.c ? move(k.c, [Math.cos(k.t0 + s / k.r), Math.sin(k.t0 + s / k.r)], k.r) : move(k.a, k.u, s));
/** How far along it, or along the whole line or circle it is a piece of, the place nearest p is. Round: from 0, once round. */
export function along(k: Curve, p: P2): number {
  if (!k.c) return dot(sub(p, k.a), k.u);
  const s = k.r * (((Math.atan2(p[1] - k.c[1], p[0] - k.c[0]) - k.t0) % TURN + TURN) % TURN);
  return s > TURN * k.r - HAIR ? s - TURN * k.r : s; // a hair before its start is its start
}
/** Is a place that far along it on the piece itself? */
export const within = (k: Curve, s: number): boolean => s >= -HAIR && s <= k.long + HAIR;
/** How far p is from the whole line or circle it is a piece of. */
const beside = (k: Curve, p: P2): number => (k.c ? Math.abs(dist(p, k.c) - k.r) : Math.abs(cross(k.u, sub(p, k.a))));
/** How far p is from the piece itself. */
const away = (k: Curve, p: P2): number => (within(k, along(k, p)) ? beside(k, p) : Math.min(dist(p, placeAt(k, 0)), dist(p, placeAt(k, k.long))));

/**
 * Where the whole lines or circles two items are pieces of meet: none, one or two places. Less than a hair deep is a touch, which is one place.
 * Two that lie on top of each other, or run the same way, meet nowhere.
 */
export function meets(k: Curve, o: Curve): P2[] {
  if (!k.c && !o.c) {
    const x = cross(k.u, o.u);
    return Math.abs(x) < HAIR ? [] : [move(k.a, k.u, cross(sub(o.a, k.a), o.u) / x)];
  }
  if (k.c && o.c) {
    const d = dist(k.c, o.c);
    if (d < HAIR || d > k.r + o.r + HAIR || d < Math.abs(k.r - o.r) - HAIR) return [];
    const u: P2 = [(o.c[0] - k.c[0]) / d, (o.c[1] - k.c[1]) / d];
    if (d > k.r + o.r - HAIR) return [move(k.c, u, k.r)];
    if (d < Math.abs(k.r - o.r) + HAIR) return [move(k.c, u, k.r > o.r ? k.r : -k.r)];
    const t = (d * d + k.r * k.r - o.r * o.r) / (2 * d), h = Math.sqrt(k.r * k.r - t * t), m = move(k.c, u, t);
    return [move(m, [-u[1], u[0]], h), move(m, [u[1], -u[0]], h)];
  }
  const [l, c] = (k.c ? [o, k] : [k, o]) as [Extract<Curve, { a: P2 }>, Extract<Curve, { r: number }>];
  const f = dot(sub(c.c, l.a), l.u), h = beside(l, c.c);
  if (h > c.r + HAIR) return [];
  const half = h > c.r - HAIR ? [0] : [1, -1].map((x) => x * Math.sqrt(c.r * c.r - h * h));
  return half.map((t) => move(l.a, l.u, f + t));
}

/** A place on an item where another one meets it: how far along, by which, and that one's own end when it ends there. */
interface Place { s: number; p: P2; by?: string; end?: string }
/** Where a piece ends: a point that is there (`end`), a place held on what crosses (`by`), or one held at how far it is from the start. */
type End = Place;
const idNo = (id: string): number => Number(id.slice(1));
const kindOf = (k: SketchLock): LockKind => Object.keys(k).find((x) => x !== "value") as LockKind;
const at = (p: P2): string => `${decimal(p[0])}, ${decimal(p[1])}`;

/** A sketch being edited: the item pointed at, what meets it, and the one change every tool makes, which is other pieces in its place. */
export class Edit extends Work {
  /** The item a place points at (`of` says which, where two meet), and how far along it that is. Refused when it is as near to another one, or near none. */
  pick(p: P2, of?: string): { id: string; s: number } {
    if (!p.every(Number.isFinite)) this.refuse("a place is two numbers, across and up.");
    if (of !== undefined && !Object.hasOwn(this.sketch.items, of)) this.refuse(`there is no line, arc or circle ${of}.`);
    const near = Object.entries(this.sketch.items).filter(([id]) => of === undefined || id === of).map(([id, it]) => ({ id, guide: !!it.construction, d: away(curveOf(this.sketch, it), p) })).sort((a, b) => a.d - b.d);
    const [first] = near;
    if (!first) this.refuse("there is nothing in it yet.");
    if (first.d > REACH) this.refuse(`nothing is within ${decimal(REACH)} of ${at(p)}; ${of ? `${of} is` : `the nearest is ${first.id},`} ${decimal(first.d)} away.`);
    let same = near.filter((x) => x.d < first.d + NEAR);
    if (same.some((x) => !x.guide)) same = same.filter((x) => !x.guide); // a line of the shape before a guide
    if (same.length > 1) this.refuse(`${at(p)} is as near to ${same[0]!.id} as to ${same[1]!.id}; say which, or give a place farther along the one you mean.`);
    const id = same[0]!.id, k = this.curve(id), s = along(k, p);
    return { id, s: within(k, s) ? Math.min(Math.max(s, 0), k.long) : dist(p, placeAt(k, 0)) < dist(p, placeAt(k, k.long)) ? 0 : k.long };
  }
  curve(id: string): Curve { return curveOf(this.sketch, this.sketch.items[id]!); }

  /**
   * Every place where another item meets this one, or the line or circle it is a piece of, in order along it. Another's end that is on it is a place too.
   * A guide counts where it crosses and not where it only ends: it ends there to measure, not to cut.
   */
  places(id: string): Place[] {
    const { items, points } = this.sketch, k = this.curve(id), found: (Place & { guide: boolean })[] = [];
    for (const [by, it] of Object.entries(items)) {
      if (by === id) continue;
      const o = curveOf(this.sketch, it), guide = !!it.construction, on = endsOf(it).filter((e) => beside(k, points[e]!) <= HAIR);
      const add = (p: P2, end?: string) => { const s = along(k, p); found.push({ s, p: placeAt(k, s), by, guide, ...(end ? { end } : {}) }); };
      if (!guide) for (const e of on) add(points[e]!, e);
      for (const p of meets(k, o)) if (within(o, along(o, p)) && !on.some((e) => dist(points[e]!, p) < NEAR)) add(p);
    }
    // Of those in one place: one that ends there, then a line of the shape, then the lowest number.
    found.sort((a, b) => (Math.abs(a.s - b.s) > HAIR ? a.s - b.s : Number(!a.end) - Number(!b.end) || Number(a.guide) - Number(b.guide) || idNo(a.by!) - idNo(b.by!)));
    return found.filter((x, i) => !i || x.s - found[i - 1]!.s > HAIR).map(({ guide: _, ...x }) => x);
  }

  /** Puts pieces in the place of an item. The first keeps its name, unless a circle became an arc; none takes it out. Gives the points nothing is drawn from any more. */
  recut(id: string, parts: [End, End][]): string[] {
    const { items, points } = this.sketch, locks = this.sketch.locks!, was = items[id]!, k = this.curve(id), own = pointsOf(was), line = "line" in was;
    const [centre] = own, ends = endsOf(was), guide = was.construction ? { construction: true } : {};
    const before = { ...locks }, twin = Object.values(locks).flatMap((l): readonly string[] => (Array.isArray(l.equal) && l.equal.includes(id) ? l.equal : [])).find((x) => x !== id);
    const holds: SketchLock[] = [], made = new Map<End, string>();
    const point = (e: End): string => {
      const there = e.end ?? made.get(e);
      if (there) return there;
      const p = this.point(e.p);
      made.set(e, p);
      const from = ends[e.s > k.long / 2 ? 1 : 0]!; // the nearer end: right across a circle a distance only touches
      holds.push(e.by ? { on: [p, e.by] } : { distance: [from, p], value: dist(points[from]!, e.p) });
      return p;
    };
    const ids = parts.map(([a, b], i) => {
      const two = [point(a), point(b)] as [string, string], it: SketchItem = { ...(line ? { line: two } : { arc: [centre!, ...two] }), ...guide };
      if (i || "circle" in was) return this.item(line ? "l" : "a", it);
      items[id] = it;
      return id;
    }), [first, second] = ids;
    if (first !== id) delete items[id];

    const used = new Set(Object.values(items).flatMap(pointsOf));
    const has = (piece: string | undefined, p: string) => piece !== undefined && endsOf(items[piece]!).includes(p);
    /** The piece a place on it is on now; none when it was on a piece that went. A place past the ends was on none. */
    const pieceAt = (p: P2) => { const s = along(k, p); return parts.findIndex(([a, b]) => (a.s <= b.s ? s > a.s - NEAR && s < b.s + NEAR : s > a.s - NEAR || s < b.s + NEAR)); };
    const drawn = (p: string) => Object.values(items).some((it) => !it.construction && pointsOf(it).includes(p));
    let same: string | undefined;
    for (const [n, lock] of Object.entries(locks)) {
      const kind = kindOf(lock), named = [lock[kind]!].flat(), value = lock.value;
      if (!named.includes(id)) continue;
      const other = named.find((x) => x !== id)!, to = (piece: string): SketchLock => ({ ...lock, [kind]: named.length > 1 ? named.map((x) => (x === id ? piece : x)) : piece });
      let now = first === undefined ? undefined : to(first);
      if (kind === "on" && first) {
        const on = pieceAt(points[other]!);
        if (has(first, other) || (!line && has(second, other))) now = undefined; // it is its end now
        else if (on > 0 && !has(second, other)) now = to(second!);
        else if (on < 0 && within(k, along(k, points[other]!)) && drawn(other)) now = undefined;
      } else if (kind === "size") {
        const [a, b] = line ? ends : own;
        if ("circle" in was) now = { size: first!, value: value! / 2 }; // a circle's size is across it, an arc's from its centre
        else if (line || !first) {
          now = { distance: [a!, b!], value: value! };
          if (twin) { holds.push(now); now = { size: twin, value: value! * ("circle" in items[twin]! ? 2 : 1) }; } // it said how long that one is too
        }
      } else if (kind === "equal" && (line || !first)) {
        now = same !== undefined && same !== other ? { equal: [same, other] } : undefined; // those that were as long as it are still as long as each other
        same ??= other;
      } else if (kind === "midpoint") now = second && has(first, other) && has(second, other) ? { equal: ids } : undefined;
      else if (kind === "tangent") { const piece = ids.find((x) => endsOf(items[other]!).some((p) => has(x, p))); now = piece === undefined ? undefined : to(piece); }
      else if ((kind === "horizontal" || kind === "vertical") && !first) now = { [kind === "horizontal" ? "up" : "across"]: ends, value: 0 };
      if (now) locks[n] = now; else delete locks[n];
    }
    // What is still there of the line is in line with it: a second piece, and an end something else has.
    if (first) for (const p of new Set([...ends, ...(line && second ? endsOf(items[second]!) : [])])) {
      if (has(first, p) || (!line && has(second, p))) continue;
      if (!Object.values(locks).some(({ on }) => on?.[0] === p && on[1] === first)) this.lock({ on: [p, first] });
    }
    if (!line && second && ends.length && !endsOf(items[first!]!).some((p) => has(second, p))) this.lock({ equal: ids });
    for (const l of holds) this.lock(l);
    checkSketch(`"${this.sketch.name}"`, this.sketch as unknown as Record<string, unknown>);

    // What was measured only to a point or an item that is gone is not needed either, and so on from there.
    const bare = new Set(own.filter((p) => !used.has(p))), from = new Set([...(first ? [] : [id]), ...bare]);
    for (const x of from) for (const l of Object.values(before)) {
      const named = [l[kindOf(l)]!].flat();
      if (named.includes(x)) for (const p of named) if (Object.hasOwn(points, p) && !used.has(p)) { bare.add(p); from.add(p); }
    }
    return [...bare];
  }
}

/** Takes out points nothing is drawn from, with every lock that names one. `had`: the sketch before the change, for the words of its locks. */
export function letGo<E extends Edited>(e: E, out: readonly string[], had: DrawnSketch): E {
  const sketch = { ...e.sketch, points: { ...e.sketch.points }, locks: { ...e.sketch.locks } };
  for (const p of out) delete sketch.points[p];
  for (const [id, l] of Object.entries(sketch.locks)) if ([l[kindOf(l)]!].flat().some((x) => out.includes(x))) delete sketch.locks[id];
  return { ...e, ...told(had, sketch, e.bare.filter((p) => !out.includes(p))) };
}

/** The sketch with two items trading names, so that what stays drawn is the one that keeps its name. */
function trade(s: DrawnSketch, x: string, y: string): DrawnSketch {
  const to = (id: string) => (id === x ? y : id === y ? x : id);
  return {
    ...s, items: { ...s.items, [x]: s.items[y]!, [y]: s.items[x]! },
    locks: Object.fromEntries(Object.entries(s.locks!).map(([id, l]) => [id, { ...l, [kindOf(l)]: Array.isArray(l[kindOf(l)]) ? (l[kindOf(l)] as string[]).map(to) : to(l[kindOf(l)] as string) }])),
  };
}

/**
 * Takes out the piece of a line, an arc or a circle that a place points at: from what meets it on one side to what meets it on the other, or to its end.
 * `guide`: the piece stays as a guide line, with every lock it had, for a sketch that would come loose without it.
 */
export function trim(s: DrawnSketch, near: P2, of?: string, guide = false): Edited {
  const w: Edit = new Edit(s), { id, s: here } = w.pick(near, of), k = w.curve(id), it = w.sketch.items[id]!, closed = "circle" in it;
  const places = w.places(id).filter((p) => closed || (p.s > NEAR && p.s < k.long - NEAR));
  const on = places.find((p) => Math.abs(p.s - here) < NEAR);
  if (on) w.refuse(`${at(near)} is where ${on.by} meets ${id}; give a place farther along, on the piece to take out.`);
  const before = places.findLast((p) => p.s < here), after = places.find((p) => p.s > here);
  if (closed && places.length < 2) w.refuse(`${places.length ? `only ${places[0]!.by} meets circle ${id}, in one place` : `nothing meets circle ${id}`}; a piece of a circle lies between two places where something meets it.`);
  if (guide && !it.construction) { // a guide that is itself pointed at goes
    // Broken at both its ends nothing is lost, and then the piece is drawn as a guide.
    let now = s, piece = id;
    if (closed) { const b = breakAt(s, near, id); [now, piece] = [trade(b.sketch, b.items[0]!, b.items[1]!), b.items[1]!]; }
    else {
      if (after) { const b = breakAt(now, after.p, id); now = b.sketch; if (!before) { now = trade(now, id, b.items[0]!); piece = b.items[0]!; } }
      if (before) { const b = breakAt(now, before.p, id); now = b.sketch; piece = b.items[0]!; }
    }
    return told(s, { ...now, items: { ...now.items, [piece]: { ...now.items[piece]!, construction: true } } });
  }
  if (closed) return told(s, w.sketch, w.recut(id, [[after ?? places[0]!, before ?? places.at(-1)!]]));
  const [a, b] = endsOf(it) as [string, string];
  return told(s, w.sketch, w.recut(id, [...(before ? [[{ s: 0, p: placeAt(k, 0), end: a }, before] as [End, End]] : []), ...(after ? [[after, { s: k.long, p: placeAt(k, k.long), end: b }] as [End, End]] : [])]));
}

/** Grows the end of a line or an arc that is nearest to a place, to the next thing it meets. */
export function extend(s: DrawnSketch, near: P2, of?: string): Edited {
  const w: Edit = new Edit(s), { id, s: here } = w.pick(near, of), k = w.curve(id), it = w.sketch.items[id]!;
  if ("circle" in it) w.refuse(`${id} is a circle, and has no end to grow.`);
  if (Math.abs(here - k.long / 2) < NEAR) w.refuse(`${at(near)} is the middle of ${id}; give a place nearer to the end that is to grow.`);
  const [a, b] = endsOf(it) as [string, string], last = here > k.long / 2, round = k.c ? TURN * k.r : Infinity;
  const ahead = w.places(id).filter((p) => (k.c ? p.s > k.long + NEAR && p.s < round - NEAR : last ? p.s > k.long + NEAR : p.s < -NEAR));
  const to = last ? ahead[0] : ahead.at(-1);
  if (!to) w.refuse(`nothing lies ahead of ${id} at ${last ? b : a}, so there is nothing to grow it to.`);
  return told(s, w.sketch, w.recut(id, [last ? [{ s: 0, p: placeAt(k, 0), end: a }, to] : [to, { s: k.long, p: placeAt(k, k.long), end: b }]]));
}

/** Makes two of a line or an arc at a place: at what meets it there, at a point of the sketch that is there, or just there. A circle breaks at the two places round the one given. */
export function breakAt(s: DrawnSketch, near: P2, of?: string): Edited {
  const w: Edit = new Edit(s), { id, s: here } = w.pick(near, of), k = w.curve(id), it = w.sketch.items[id]!, places = w.places(id);
  if ("circle" in it) {
    if (places.length < 2) w.refuse(`circle ${id} has no ends, so it breaks only where two things meet it, or one thing twice; ${places.length ? "it is met in one place" : "nothing meets it"}.`);
    const i = places.findIndex((p) => p.s > here), after = places[i < 0 ? 0 : i]!, before = places.at((i < 0 ? 0 : i) - 1)!;
    return told(s, w.sketch, w.recut(id, [[before, after], [after, before]]));
  }
  if (here < NEAR || here > k.long - NEAR) w.refuse(`${at(near)} is the end of ${id}; give a place between its two ends.`);
  const [a, b] = endsOf(it) as [string, string], there = Object.entries(w.sketch.points).find(([, p]) => dist(p, placeAt(k, here)) < HAIR);
  const cut: End = places.find((p) => Math.abs(p.s - here) < NEAR) ?? { s: here, p: placeAt(k, here), ...(there ? { end: there[0] } : {}) };
  return told(s, w.sketch, w.recut(id, [[{ s: 0, p: placeAt(k, 0), end: a }, cut], [cut, { s: k.long, p: placeAt(k, k.long), end: b }]]));
}
