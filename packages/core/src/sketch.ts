// WORKLIST D2 (docs/superpowers/specs/2026-12-13-sketcher-design.md, section 3): a sketch is a step of the design file's
// "drawn" list, beside the plates and members. Its points are kept by id on one of the three sketch planes, and its lines,
// arcs and circles name the points they run between, so two lines that meet share a point. Locks (D3) hold what the
// person meant: a line kept level, a size kept. A sketch makes no part of its own; a plate made from it will (section 4).
// No solver here: a sketch in a file is taken as drawn.
import { Refusal } from "./refusal.ts";
import { EPS, FARTHEST, either, isObject, knownKeys, nearOrigin, num, planeFrame, type Said, type SketchPlane } from "./drawn-common.ts";
import { checkFromFile, type FromFile } from "./from-file.ts";
import { toWorld, type Vec3 } from "./part.ts";
import type { StandsOn } from "./sketch-face.ts";

/** A line between two points, an arc (its centre, start and end, counter-clockwise) or a circle (its centre and diameter), by point id. */
export type SketchItem = ({ line: [string, string] } | { arc: [string, string, string] } | { circle: string; d: number }) & { construction?: boolean };
export type LockKind = "horizontal" | "vertical" | "fixed" | "coincident" | "on" | "parallel" | "square" | "equal" | "tangent" | "symmetric" | "midpoint" | "size" | "distance" | "across" | "up" | "angle";
/** A lock on the points and items it names by id; a size lock's value is inches (degrees for an angle). */
export type SketchLock = { [K in LockKind]?: string | string[] } & { value?: number };
/** A sketch on a plane (spec section 3): its (0, 0) is at, across and up as planeFrame says. */
export interface DrawnSketch {
  kind: "sketch"; name: string; plane: SketchPlane; at: [number, number, number]; toward?: boolean;
  /** The face of a solid it stands on and goes with (step 2.9g); it decides the place, "at" only says where it was drawn last. */
  on?: StandsOn;
  points: Record<string, [number, number]>; items: Record<string, SketchItem>; locks?: Record<string, SketchLock>;
  /** Turned off (WORKLIST D6): the step stays in the file but makes nothing, and a plate made from it waits. */
  off?: boolean;
  /** The file it came from (step 2.4a). The sketch is drawn from its own points: this only names the kept copy. */
  file?: FromFile;
}

/** The keys a sketch may have (QA BUG-09): anything else is refused by name. */
export const SKETCH_KEYS = ["kind", "name", "plane", "at", "toward", "on", "points", "items", "locks", "off", "file"] as const;
/** Words other CAD programs use for a sketch's keys (QA F6). */
const SKETCH_SAID: Said = { constraints: ["locks"], dimensions: ["locks", "a size is a lock"], origin: ["at"], entities: ["items"], curves: ["items"] };

/** Checks a sketch step's own keys and insides; what is "Sketch 1" quoted. Throws a Refusal. */
export function checkSketch(what: string, d: Record<string, unknown>): void {
  knownKeys(what, "a sketch", d, SKETCH_KEYS, SKETCH_SAID);
  if (d.file !== undefined) checkFromFile(what, d.file);
  // Where it sits, in a plate's words.
  if (d.plane !== "front" && d.plane !== "top" && d.plane !== "side") throw new Refusal(`${what}: draw it on the front, top or side, not "${String(d.plane)}".`);
  if (!Array.isArray(d.at) || d.at.length !== 3 || !d.at.every(num)) throw new Refusal(`${what}: "at" must be the sketch's origin as [x, y, z] inches.`);
  nearOrigin(what, "its origin", d.at as number[]);
  if (d.toward !== undefined && typeof d.toward !== "boolean") throw new Refusal(`${what}: "toward" is yes or no (true or false).`);
  if (!isObject(d.points)) throw new Refusal(`${what}: "points" must be an object of points by id, such as { "p1": [0, 0] }.`);
  if (!isObject(d.items)) throw new Refusal(`${what}: "items" must be an object of lines, arcs and circles by id, such as { "l1": { "line": ["p1", "p2"] } }.`);
  if (d.locks !== undefined && !isObject(d.locks)) throw new Refusal(`${what}: "locks" must be an object of locks by id, such as { "k1": { "horizontal": "l1" } }.`);
  const points = d.points as Record<string, unknown>, items = d.items as Record<string, unknown>, locks = (d.locks ?? {}) as Record<string, unknown>;
  for (const [id, p] of Object.entries(points)) {
    if (!/^p[1-9]\d*$/.test(id)) throw new Refusal(`${what}: "${id}" is not a point id; points are p1, p2 and on.`);
    if (!Array.isArray(p) || p.length !== 2 || !p.every(num)) throw new Refusal(`${what}: point ${id} must be [across, up] in inches.`);
  }
  for (const [id, o] of Object.entries(items)) checkItem(what, id, o, points as Record<string, [number, number]>);
  for (const [id, k] of Object.entries(locks)) checkLock(what, id, k, points, items);
  // Where each point lands in the world: the sketch's origin plus across and up.
  const frame = planeFrame(d.plane, d.at as unknown as Vec3, 0);
  for (const [id, p] of Object.entries(points)) nearOrigin(what, `point ${id}`, toWorld(frame, [(p as number[])[0]!, (p as number[])[1]!, 0]));
}

const ITEM_WORD = { line: "l", arc: "a", circle: "o" } as const;
const ITEM_KEYS = ["line", "arc", "circle", "d", "construction"] as const;
const ITEM_SAID: Said = { diameter: ["d", "the circle's diameter"], dia: ["d", "the circle's diameter"], guide: ["construction"], reference: ["construction"] };
const dist = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!);

/** One line, arc or circle: its id, its keys, and the points it names. */
function checkItem(what: string, id: string, o: unknown, points: Record<string, [number, number]>): void {
  if (!/^[lao][1-9]\d*$/.test(id)) throw new Refusal(`${what}: "${id}" is not an item id; lines are l1, l2 and on, arcs a1, a2 and on, circles o1, o2 and on.`);
  if (!isObject(o)) throw new Refusal(`${what}: item ${id} must be an object, such as { "line": ["p1", "p2"] }.`);
  knownKeys(what, `item ${id}`, o, ITEM_KEYS, ITEM_SAID);
  const kinds = (["line", "arc", "circle"] as const).filter((k) => o[k] !== undefined);
  if (kinds.length !== 1) throw new Refusal(`${what}: item ${id} is a line, an arc or a circle: give it one of "line", "arc" or "circle".`);
  const kind = kinds[0]!, letter = ITEM_WORD[kind];
  if (id[0] !== letter) throw new Refusal(`${what}: item ${id} is ${kind === "arc" ? "an" : "a"} ${kind}, so its id starts with "${letter}" (${letter}1, ${letter}2 and on), not "${id[0]}".`);
  if (o.construction !== undefined && typeof o.construction !== "boolean") throw new Refusal(`${what}: item ${id}'s "construction" is yes or no (true or false).`);
  if (kind !== "circle" && o.d !== undefined) throw new Refusal(`${what}: ${kind} ${id} takes no "d"; only a circle has a diameter.`);
  const named = (ids: string[]) => {
    for (const p of ids) if (!Object.hasOwn(points, p)) throw new Refusal(`${what}: ${kind} ${id} names ${p}, and there is no point ${p}.`);
  };
  const strings = (x: unknown, n: number): x is string[] => Array.isArray(x) && x.length === n && x.every((s) => typeof s === "string");
  if (kind === "line") {
    const l = o.line;
    if (!strings(l, 2)) throw new Refusal(`${what}: line ${id} must name its two end points, such as ["p1", "p2"].`);
    named(l);
    if (l[0] === l[1]) throw new Refusal(`${what}: line ${id} runs from ${l[0]} to ${l[1]}; give it two different points.`);
    if (dist(points[l[0]!]!, points[l[1]!]!) <= EPS) throw new Refusal(`${what}: line ${id} has no length: ${l[0]!} and ${l[1]!} are in the same place.`);
  } else if (kind === "arc") {
    const a = o.arc;
    if (!strings(a, 3)) throw new Refusal(`${what}: arc ${id} must name its centre, start and end points, such as ["p8", "p9", "p10"].`);
    named(a);
    const twice = a.find((p, i) => a.indexOf(p) !== i);
    if (twice) throw new Refusal(`${what}: arc ${id} names ${twice} twice; its centre, start and end are three points.`);
    const [c, s, e] = a as [string, string, string], rs = dist(points[c]!, points[s]!), re = dist(points[c]!, points[e]!);
    if (rs <= EPS) throw new Refusal(`${what}: arc ${id} has no radius: its start ${s} is at its centre ${c}.`);
    if (Math.abs(rs - re) > 1e-6) throw new Refusal(`${what}: arc ${id}'s start ${s} and end ${e} are not the same distance from its centre ${c}; move one onto the arc's circle.`);
    if (dist(points[s]!, points[e]!) <= EPS) throw new Refusal(`${what}: arc ${id} starts and ends in the same place; draw a circle instead.`);
  } else {
    if (typeof o.circle !== "string") throw new Refusal(`${what}: circle ${id} must name its centre point, such as "p5".`);
    named([o.circle]);
    if (!num(o.d) || (o.d as number) <= 0) throw new Refusal(`${what}: circle ${id} needs a diameter d above 0.`);
    if ((o.d as number) > FARTHEST) throw new Refusal(`${what}: circle ${id} is more than ${FARTHEST} across, the largest a circle may be.`);
  }
}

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

/**
 * Why a lock can never hold, whatever the others say: it points at one thing twice, so nothing would be left of a line, an arc or a circle. Nothing when it
 * can. checkSketch lets it by, but for one that names the same id twice: a drawing saved with one must still open.
 */
export function neverHolds(k: SketchLock, items: Record<string, SketchItem>): string | undefined {
  const [kind, named] = Object.entries(k).find(([x]) => x !== "value") as [LockKind, string | string[]];
  if (typeof named === "string") return undefined;
  const [a, b, c] = named as [string, string, string], twice = named.find((x, i) => named.indexOf(x) !== i);
  if (twice) return ` names ${twice} twice`;
  const on = (id: string): string[] => { const it = items[id]; return !it ? [] : "line" in it ? it.line : "arc" in it ? it.arc : [it.circle]; };
  const isLine = (id: string) => "line" in (items[id] ?? {}), both = (x: string, y: string) => Object.keys(items).find((id) => on(id).includes(x) && on(id).includes(y));
  let gone: string | undefined;
  const own = kind === "symmetric" ? [a, b].find((p) => on(c).includes(p)) : undefined;
  if (kind === "coincident" || own) gone = both(a, b);
  if ((kind === "square" || kind === "angle") && on(a).every((p) => on(b).includes(p))) gone = a;
  if ((kind === "midpoint" && on(b).includes(a)) || (kind === "on" && !isLine(b) && on(b)[0] === a)) gone = b;
  if (kind === "tangent" && isLine(a) !== isLine(b)) { const [line, arc] = isLine(a) ? [a, b] : [b, a]; if (on(line).every((p) => on(arc).includes(p))) gone = line; }
  if (kind === "distance" && isLine(b) && on(b).includes(a)) return ` cannot hold: ${a} is an end of ${b}`;
  if (gone) return ` cannot hold: nothing would be left of ${gone}`;
  return own && ` cannot hold: ${own} is an end of ${c}, so its mirror image is ${own} itself`;
}

/**
 * Before 24 Dec 2026 a solve took an arc's size for its diameter, so a version saved then can hold an arc at half the
 * radius typed. The arcs of a sketch whose points are not at their typed size, each with the words that say so.
 */
export function arcsNotAsTyped(sk: DrawnSketch): { arc: string; typed: number; words: string }[] {
  return Object.values(sk.locks ?? {}).flatMap(({ size, value }) => {
    const it = typeof size === "string" ? sk.items[size] : undefined;
    if (!it || !("arc" in it)) return [];
    const r = dist(sk.points[it.arc[0]]!, sk.points[it.arc[1]]!);
    if (Math.abs(r - value!) <= 0.001) return []; // CAD: a thousandth of an inch, finer than the laser cuts
    return [{ arc: size as string, typed: value!, words: `"${sk.name}" was saved with arc ${size} at a radius of ${Number(r.toFixed(4))}, but the size typed for it is ${value}.` }]; // CAD: four decimals said
  });
}

/**
 * Is a sketch drawn at every size typed for it, each measured as the solver holds it (lockPrims)? Its locks can fight all the
 * same: one says again what others say, or an angle is counted the other way round.
 */
export function drawnAsTyped({ points, items, locks }: DrawnSketch): boolean {
  const way = (a: string, b: string): [number, number] => [points[b]![0] - points[a]![0], points[b]![1] - points[a]![1]], long = (a: string, b: string) => Math.hypot(...way(a, b));
  const line = (id: string) => (items[id] as { line: [string, string] }).line;
  /** How far off a lock is, in inches. */
  const off = ({ value: v = 0, ...k }: SketchLock): number => {
    const [a, b] = (k.distance ?? k.across ?? k.up ?? k.angle ?? []) as [string, string];
    if (k.across) return way(a, b)[0] - v;
    if (k.up) return way(a, b)[1] - v;
    if (k.distance && b in points) return long(a, b) - v;
    if (k.distance) { const [s, e] = line(b), [x, y] = way(s, e), [p, q] = way(s, a); return Math.abs(x * q - y * p) / Math.hypot(x, y) - v; }
    if (k.angle) {
      // Two lines cross at the same angle whichever way each was drawn, so half a turn and the sign do not count. Off by this much at the far end of the longer one.
      const [m, n] = [way(...line(a)), way(...line(b))], turn = (Math.atan2(n[1], n[0]) - Math.atan2(m[1], m[0])) * 180 / Math.PI; // CAD: degrees
      return Math.min(...[v, -v].map((x) => Math.abs(turn - x - 180 * Math.round((turn - x) / 180)))) * Math.PI / 180 * Math.max(Math.hypot(...m), Math.hypot(...n)); // CAD: degrees
    }
    const it = items[k.size as string]!;
    return ("circle" in it ? it.d : "arc" in it ? long(it.arc[0], it.arc[1]) : long(...it.line)) - v;
  };
  return Object.values(locks ?? {}).every((k) => k.value === undefined || Math.abs(off(k)) <= 0.001); // CAD: a thousandth of an inch, finer than the laser cuts
}

/** Did a solve move any point, or change any circle, by more than a millionth of an inch? */
export const sketchMoved = (a: DrawnSketch, b: DrawnSketch): boolean => Object.entries(a.points).some(([id, p]) => Math.abs(p[0] - b.points[id]![0]) > 1e-6 || Math.abs(p[1] - b.points[id]![1]) > 1e-6) || Object.entries(a.items).some(([id, i]) => "circle" in i && Math.abs(i.d - (b.items[id] as { d: number }).d) > 1e-6); // CAD: a millionth of an inch, below any drawn size

/** Every kind of lock, in the order a person meets them. */
export const LOCK_KINDS: readonly LockKind[] = ["horizontal", "vertical", "fixed", "coincident", "on", "parallel", "square", "equal", "tangent", "symmetric", "midpoint", "size", "distance", "across", "up", "angle"];
const LOCK_SAID: Said = { level: ["horizontal"], plumb: ["vertical"], perpendicular: ["square"], length: ["size"], diameter: ["size"], radius: ["size"], dimension: ["size"] };
/** What each lock takes: how many things (0 is one bare id), which letters they may start with, and the refusal's words. */
const LOCK_TAKES: Record<LockKind, { n: number; shapes: RegExp; says: string }> = {
  horizontal: { n: 0, shapes: /^l$/, says: "a line" }, vertical: { n: 0, shapes: /^l$/, says: "a line" },
  fixed: { n: 0, shapes: /^p$/, says: "a point" }, coincident: { n: 2, shapes: /^pp$/, says: "two points" },
  on: { n: 2, shapes: /^p[lao]$/, says: "a point, then a line, an arc or a circle" },
  parallel: { n: 2, shapes: /^ll$/, says: "two lines" }, square: { n: 2, shapes: /^ll$/, says: "two lines" },
  equal: { n: 2, shapes: /^(ll|[ao][ao])$/, says: "two lines, or two arcs or circles" },
  tangent: { n: 2, shapes: /^(la|al|aa)$/, says: "a line and an arc, or two arcs, that share an end point" },
  symmetric: { n: 3, shapes: /^ppl$/, says: "two points, then a line" }, midpoint: { n: 2, shapes: /^pl$/, says: "a point, then a line" },
  size: { n: 0, shapes: /^[lao]$/, says: "a line, an arc or a circle" }, distance: { n: 2, shapes: /^(pp|pl)$/, says: "two points, or a point then a line" },
  across: { n: 2, shapes: /^pp$/, says: "two points" }, up: { n: 2, shapes: /^pp$/, says: "two points" }, angle: { n: 2, shapes: /^ll$/, says: "two lines" },
};

/** The end points a line or an arc touches, for tangent: a line's two, an arc's start and end. */
function endsOf(o: unknown): string[] {
  if (!isObject(o)) return [];
  if (Array.isArray(o.line)) return o.line as string[];
  return Array.isArray(o.arc) ? (o.arc as string[]).slice(1) : [];
}

/** One lock: its id, its one kind, the things it names (there, once each, of the right sort) and its value. */
function checkLock(what: string, id: string, k: unknown, points: Record<string, unknown>, items: Record<string, unknown>): void {
  if (!/^k[1-9]\d*$/.test(id)) throw new Refusal(`${what}: "${id}" is not a lock id; locks are k1, k2 and on.`);
  if (!isObject(k)) throw new Refusal(`${what}: lock ${id} must be an object, such as { "horizontal": "l1" }.`);
  knownKeys(what, `lock ${id}`, k, [...LOCK_KINDS, "value"], LOCK_SAID);
  const kinds = LOCK_KINDS.filter((x) => k[x] !== undefined);
  if (kinds.length !== 1) throw new Refusal(`${what}: lock ${id} holds one thing: give it one of ${either(LOCK_KINDS)}.`);
  const kind = kinds[0]!, take = LOCK_TAKES[kind], takes = new Refusal(`${what}: lock ${id} (${kind}) takes ${take.says}.`);
  const v = k[kind];
  const ids = take.n === 0 ? (typeof v === "string" ? [v] : null) : Array.isArray(v) && v.length === take.n && v.every((s) => typeof s === "string") ? (v as string[]) : null;
  if (!ids) throw takes;
  for (const x of ids) {
    if (!(x[0] === "p" ? Object.hasOwn(points, x) : Object.hasOwn(items, x))) throw new Refusal(`${what}: lock ${id} names ${x}, and there is no ${x}.`);
  }
  const twice = ids.find((x, i) => ids.indexOf(x) !== i);
  if (twice) throw new Refusal(`${what}: lock ${id} names ${twice} twice.`);
  if (!take.shapes.test(ids.map((x) => x[0]).join(""))) throw takes;
  if (kind === "tangent" && !endsOf(items[ids[0]!]).some((p) => endsOf(items[ids[1]!]).includes(p))) throw takes;
  const value = k.value;
  if (kind === "size" || kind === "distance") {
    if (!num(value) || (value as number) <= 0) throw new Refusal(`${what}: lock ${id} (${kind}) needs a value above 0.`);
    if (kind === "size" && ids[0]![0] === "o" && (value as number) > FARTHEST) throw new Refusal(`${what}: lock ${id} makes circle ${ids[0]} more than ${FARTHEST} across, the largest a circle may be.`);
  } else if (kind === "across" || kind === "up") {
    if (!num(value)) throw new Refusal(`${what}: lock ${id} (${kind}) needs a value, a number of inches.`);
  } else if (kind === "angle") {
    if (!num(value) || (value as number) <= 0 || (value as number) >= 180) throw new Refusal(`${what}: lock ${id} (angle) needs a value in degrees, above 0 and under 180.`);
  } else if (value !== undefined) throw new Refusal(`${what}: lock ${id} (${kind}) takes no value.`);
}

export type IdLetter = "p" | "l" | "a" | "o" | "k";
/** The next free id of a letter: one above the highest in use, so a deleted id never returns below the highest. */
export function nextId(s: Pick<DrawnSketch, "points" | "items" | "locks">, letter: IdLetter): string {
  const ids = Object.keys(letter === "p" ? s.points : letter === "k" ? (s.locks ?? {}) : s.items);
  const top = ids.filter((id) => id[0] === letter).reduce((m, id) => Math.max(m, Number(id.slice(1)) || 0), 0);
  return `${letter}${top + 1}`;
}
