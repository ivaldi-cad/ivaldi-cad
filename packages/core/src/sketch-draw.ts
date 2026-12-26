// Step 2.9, engine part 1 (docs/superpowers/specs/2026-12-24-sketch-in-3d-design.md): from the pointer to a place in a sketch,
// and from the places clicked to a shape in it. Any screen and any command draw through these two, so a shape comes out the
// same whichever way it was asked for. What a place is caught on is geom's (snaps.ts); the solver is handed in, because the
// solver is built on core and may be a server away.
import { cross, type Vec3 } from "./part.ts";
import type { P2 } from "./outlines.ts";
import { planeFrame } from "./drawn-common.ts";
import { Refusal } from "./refusal.ts";
import { decimal } from "./units.ts";
import { checkSketch, nextId, type DrawnSketch, type SketchLock } from "./sketch.ts";
import { arcThrough, circle, line, rectangle, removeLock, slot, type At, type Made } from "./sketch-tools.ts";
import { letGo, told, type Edited } from "./sketch-edit.ts";

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const apart = (a: P2, b: P2) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** A place in the world as the sketch measures it: across and up from its zero point, and how far off its plane. */
export function onSketch(s: Pick<DrawnSketch, "plane" | "at">, p: Vec3): { at: P2; off: number } {
  const f = planeFrame(s.plane, s.at, 0);
  const d: Vec3 = [p[0] - f.o[0], p[1] - f.o[1], p[2] - f.o[2]];
  return { at: [dot(d, f.x), dot(d, f.y)], off: dot(d, cross(f.x, f.y)) };
}

/** Where a ray from the camera through the pointer (way: its direction, any length) meets the sketch's plane; null along the plane or behind the camera. */
export function sketchPoint(s: Pick<DrawnSketch, "plane" | "at">, ray: { from: Vec3; way: Vec3 }): P2 | null {
  const { from, way } = ray, f = planeFrame(s.plane, s.at, 0), fall = dot(way, cross(f.x, f.y));
  if (Math.abs(fall) < 1e-9 * Math.hypot(...way)) return null; // CAD: along the plane, but for rounding
  const t = -onSketch(s, from).off / fall;
  return t < 0 ? null : onSketch(s, [from[0] + way[0] * t, from[1] + way[1] * t, from[2] + way[2] * t]).at;
}

/** A place in a sketch and what it was caught on (geom catchPlace). */
export interface Caught {
  at: P2;
  /** point: one of this sketch's. corner, centre: the model's. middle, edge: of a sketch item (on) or of a model edge. free: exactly where asked. */
  kind: "point" | "corner" | "centre" | "middle" | "edge" | "level" | "plumb" | "grid" | "free";
  /** The sketch's own point or item it was caught on; not there for one of the model's. */
  on?: string;
  /** It is level or plumb from the place before it, whatever it was caught on: what a typed length keeps of it. */
  way?: "level" | "plumb";
}

/** A shape by the places clicked, in order, and the sizes typed, if any. */
export type SketchShape =
  | { shape: "line"; at: readonly [Caught, Caught]; length?: number }
  | { shape: "rectangle"; at: readonly [Caught, Caught]; width?: number; height?: number }
  /** Its centre, then a place on its edge. */
  | { shape: "circle"; at: readonly [Caught, Caught]; diameter?: number }
  /** Its start, a place along it, its end. */
  | { shape: "arc"; at: readonly [Caught, Caught, Caught]; radius?: number }
  /** Its two end centres, then a place as far from the line between them as half its width. */
  | { shape: "slot"; at: readonly [Caught, Caught, Caught]; length?: number; width?: number };

/** The solver's answer (the solver package's solveSketch, or the server's /api/solve). */
export type SolveSketch = (s: DrawnSketch) => Promise<{ sketch: DrawnSketch; status: "solved" | "fight" | "failed"; dof: number | null; redundant: string[]; message: string }>;

/** A place as a sketch tool takes it: a point of the sketch is shared. */
const spot = (c: Caught): At => (c.kind === "point" ? c.on! : c.at);

/** The place a typed length from a toward b: b's own catch is let go, but level or plumb is kept. */
function along(a: Caught, b: Caught, length: number): Caught {
  const dx = b.way === "plumb" ? 0 : b.at[0] - a.at[0], dy = b.way === "level" ? 0 : b.at[1] - a.at[1], n = Math.hypot(dx, dy);
  const [ux, uy] = n > 0 ? [dx / n, dy / n] : [1, 0];
  return { at: [a.at[0] + ux * length, a.at[1] + uy * length], kind: b.way ?? "free" };
}

/** A place along the arc of radius r from a to b, on the side of the place clicked and as long a way round as it showed. */
function bulge(what: string, a: P2, mid: P2, b: P2, r: number): P2 {
  const chord = apart(a, b), h = chord / 2;
  if (chord === 0) return mid; // the arc tool says why
  // The least radius is said rounded up, so what is said is taken when typed.
  if (r < h) throw new Refusal(`${what}: an arc with a radius of ${decimal(r)} cannot join two ends ${decimal(chord)} apart; type ${decimal(Math.ceil(h * 1000) / 1000)} or more.`); // CAD: up to the next thousandth
  const u: P2 = [(b[0] - a[0]) / chord, (b[1] - a[1]) / chord];
  const side = Math.sign(u[0] * (mid[1] - a[1]) - u[1] * (mid[0] - a[0]));
  // Seen from a place on the long way round, the ends are less than a right angle apart.
  const long = (a[0] - mid[0]) * (b[0] - mid[0]) + (a[1] - mid[1]) * (b[1] - mid[1]) > 0;
  const rise = side * (r + (long ? 1 : -1) * Math.sqrt(r * r - h * h));
  return [(a[0] + b[0]) / 2 - u[1] * rise, (a[1] + b[1]) / 2 + u[0] * rise];
}

/**
 * Puts a shape in a sketch as one change: its lines, the locks its catches mean, a lock for each typed size, and the solver's
 * answer. A typed size wins over what the place it moves was caught on. The first point of an empty sketch is pinned. The
 * sketch given is never changed; a refusal (the solver's too, in its words) places nothing.
 */
export async function placeShape(s: DrawnSketch, d: SketchShape, solve: SolveSketch): Promise<Made & { message: string }> {
  const what = `"${s.name}"`;
  for (const [word, n] of Object.entries(d)) if (typeof n === "number" && !(n > 0 && Number.isFinite(n))) throw new Refusal(`${what}: the ${word} of a ${d.shape} must be a number of inches above 0.`);
  const [a] = d.at, held: [Caught, string][] = [], sizes: SketchLock[] = [], keeps: SketchLock[] = [];
  let b: Caught = d.at[1], made: Made;
  /** The point a place became: the one there among these. */
  const idAt = (c: Caught, ids: readonly string[]) => (c.kind === "point" && ids.includes(c.on!) ? c.on! : ids.find((id) => apart(made.sketch.points[id]!, c.at) === 0)!);
  const straight = (item: string) => { if (b.kind === "level") keeps.push({ horizontal: item }); if (b.kind === "plumb") keeps.push({ vertical: item }); };

  if (d.shape === "line") {
    if (d.length !== undefined) b = along(a, b, d.length);
    made = line(s, spot(a), spot(b));
    const l = made.items[0]!, [p, q] = (made.sketch.items[l] as { line: [string, string] }).line;
    held.push([a, p], [b, q]);
    straight(l);
    if (d.length !== undefined) sizes.push({ size: l, value: d.length });
  } else if (d.shape === "rectangle") {
    const { width, height } = d, dx = b.at[0] - a.at[0], dy = b.at[1] - a.at[1];
    if (width !== undefined || height !== undefined) b = { at: [a.at[0] + (dx < 0 ? -1 : 1) * (width ?? Math.abs(dx)), a.at[1] + (dy < 0 ? -1 : 1) * (height ?? Math.abs(dy))], kind: "free" };
    made = rectangle(s, spot(a), spot(b));
    const corners = made.items.map((l) => (made.sketch.items[l] as { line: [string, string] }).line[0]);
    held.push([a, idAt(a, corners)], [b, idAt(b, corners)]);
    if (width !== undefined) sizes.push({ size: made.items[0]!, value: width });
    if (height !== undefined) sizes.push({ size: made.items[1]!, value: height });
  } else if (d.shape === "circle") {
    if (d.diameter !== undefined) b = { at: [a.at[0] + d.diameter / 2, a.at[1]], kind: "free" };
    made = circle(s, spot(a), b.at);
    const o = made.items[0]!;
    held.push([a, (made.sketch.items[o] as { circle: string }).circle]);
    if (b.kind === "point") keeps.push({ on: [b.on!, o] });
    if (d.diameter !== undefined) sizes.push({ size: o, value: d.diameter });
  } else if (d.shape === "arc") {
    const end = d.at[2];
    if (d.radius !== undefined) b = { at: bulge(what, a.at, b.at, end.at, d.radius), kind: "free" };
    made = arcThrough(s, spot(a), b.at, spot(end));
    const id = made.items[0]!, [c, ...ends] = (made.sketch.items[id] as { arc: [string, string, string] }).arc, start = idAt(a, ends);
    held.push([a, start], [end, idAt(end, ends)]);
    if (b.kind === "point") keeps.push({ on: [b.on!, id] });
    // Its radius as a distance, not a size: "size" on an arc has been read both as a radius and as a diameter (spec section 4).
    if (d.radius !== undefined) sizes.push({ distance: [c, start], value: d.radius });
  } else {
    if (d.length !== undefined) b = along(a, b, d.length);
    const dx = b.at[0] - a.at[0], dy = b.at[1] - a.at[1], third = d.at[2].at;
    const width = d.width ?? 2 * Math.abs(dx * (third[1] - a.at[1]) - dy * (third[0] - a.at[0])) / (Math.hypot(dx, dy) || 1);
    made = slot(s, a.at, b.at, width);
    const [side, , , cap] = made.items as [string, string, string, string], [c, edge] = (made.sketch.items[cap] as { arc: [string, string, string] }).arc;
    held.push([a, made.points[0]!], [b, made.points[1]!]);
    straight(side); // a slot has no centre line; its side runs the same way
    if (d.length !== undefined) sizes.push({ size: side, value: d.length });
    if (d.width !== undefined) sizes.push({ distance: [c, edge], value: d.width / 2 });
  }

  let sketch = made.sketch;
  const lock = (k: SketchLock) => { const id = nextId(sketch, "k"); sketch.locks![id] = k; made.locks.push(id); };
  const empty = Object.keys(s.points).length === 0;
  held.forEach(([c, id], i) => {
    if ((empty && i === 0) || c.kind === "corner" || c.kind === "centre" || (c.kind === "middle" && !c.on)) lock({ fixed: id });
    else if (c.kind === "point" && c.on !== id) lock({ coincident: [c.on!, id] }); // the slot tool makes its own centres
    else if (c.kind === "middle") lock({ midpoint: [id, c.on!] });
    else if (c.kind === "edge" && c.on) lock({ on: [id, c.on] });
  });
  for (const k of [...keeps, ...sizes]) lock(k);
  checkSketch(what, sketch as unknown as Record<string, unknown>);

  let said = await solve(sketch);
  if (said.status !== "solved") throw new Refusal(said.message);
  // Repeats come off one at a time, since taking one off can leave another needed, and only where nothing gets looser.
  for (const id of [...made.locks].reverse()) {
    if (!said.redundant.includes(id)) continue;
    const without = removeLock(sketch, id), again = await solve(without);
    if (again.status !== "solved" || again.dof !== said.dof) continue;
    sketch = without; said = again;
    made.locks.splice(made.locks.indexOf(id), 1);
  }
  return { ...made, sketch: said.sketch, message: said.message };
}

type SolveLoose = (s: DrawnSketch) => Promise<Awaited<ReturnType<SolveSketch>> & { loose: string[] }>;
/** The change without the points nothing is drawn from any more, but for the fewest that hold what is drawn. */
async function fewest<E extends Edited>(made: E, had: DrawnSketch, solve: SolveLoose) {
  let said = await solve(made.sketch);
  const full = said;
  for (const p of made.bare) {
    // One goes with the others that only hung on it, and none does when something still drawn would be looser.
    for (let out = [p]; out.every((x) => made.bare.includes(x));) {
      const less = letGo(made, out, had), now = await solve(less.sketch), looser = now.loose.filter((id) => !full.loose.includes(id));
      if (now.status === "solved" && (full.status !== "solved" || (now.dof! <= full.dof! && !looser.length))) { made = less; said = now; }
      if (now.status !== "solved" || !looser.length) break;
      out = [...out, ...looser];
    }
  }
  return { made, said };
}

/**
 * Trims, extends, breaks or offsets as one change (sketch-edit.ts, sketch-offset.ts), through the solver: what comes back solves where it was drawn, with
 * no lock too many. A point no line ends at any more goes, unless the sketch would get looser without it: then it stays, for what is
 * measured to it. Where that is not enough and the piece itself held something, `edit` is asked again to leave it as a guide.
 * The sketch given is never changed; a refusal changes nothing.
 */
export async function editShape<E extends Edited>(s: DrawnSketch, edit: (s: DrawnSketch, guide: boolean) => E, solve: SolveLoose): Promise<E & { message: string; dof: number }> {
  const was = await solve(s), what = `"${s.name}"`;
  if (was.status !== "solved") throw new Refusal(`${what} is not right yet, so nothing in it can be cut: ${was.message}`);
  let { made, said } = await fewest(edit(was.sketch, false), was.sketch, solve);
  /** How much came loose that was held: what can move now and could not, and the sizes to go. */
  const looser = (x: typeof said) => (x.status !== "solved" ? Infinity : x.loose.filter((id) => (Object.hasOwn(s.points, id) || Object.hasOwn(s.items, id)) && !was.loose.includes(id)).length + Math.max(0, x.dof! - was.dof!));
  if (looser(said)) {
    const held = await fewest(edit(was.sketch, true), was.sketch, solve);
    if (looser(held.said) < looser(said)) ({ made, said } = held);
  }
  if (said.status !== "solved") throw new Refusal(`${what}: the locks do not hold with that change. ${said.message}`);
  // What the locks say twice since the change: the new locks first, then the old ones. Each goes only where nothing gets looser.
  for (const id of [...made.locks.toReversed(), ...Object.keys(made.sketch.locks!).filter((k) => !made.locks.includes(k))]) {
    if (!said.redundant.includes(id) || was.redundant.includes(id)) continue;
    const without = removeLock(made.sketch, id), again = await solve(without);
    if (again.status !== "solved" || again.dof !== said.dof) continue;
    made = { ...made, ...told(was.sketch, without, made.bare) };
    said = again;
  }
  // The change was worked out where the sketch stands, so nothing may move. Where it does, the locks mean something else than what was drawn.
  const far = Object.entries(said.sketch.points).find(([id, p]) => apart(p, made.sketch.points[id]!) > 1e-4); // CAD: inches, the last place a size is typed to
  if (far) throw new Refusal(`${what}: that change would pull ${far[0]} out of place, so it is not made.`);
  return { ...made, sketch: said.sketch, message: said.message, dof: said.dof! };
}
