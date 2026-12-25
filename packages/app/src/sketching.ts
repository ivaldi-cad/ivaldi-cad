// What a sketch's card works out and says, for both screens (step S4, piece A6): the question to the solver, what a click
// measures, the lock that was asked for, the old arcs and what fights. It draws nothing and keeps nothing.
import { arcsNotAsTyped, LOCK_KINDS, type DrawnSketch, type LockKind, type SketchLock } from "@gerarden-cad/core/sketch";
import { newSketch, rectangle, type At } from "@gerarden-cad/core/sketch-tools";
type P2 = Exclude<At, string>; // a place on the page, in inches

export interface Solved { status: string; dof: number | null; message: string; loose: string[]; fights: string[]; sketch: DrawnSketch }
const NO_SOLVER = "The app could not get an answer from its server. Try again.";
const START_WIDTH = 6, START_HEIGHT = 4; // CAD: inches in the starter rectangle
/** A place as the solver is asked for it. */
export const q = (n: number) => Math.round(n * 1e4) / 1e4; // CAD: a coordinate is read to 1/10000 in

/** A new sketch's name: Sketch 1, Sketch 2 and on, the first not in use. */
export const nextSketchName = (names: readonly string[]) => { let n = 1; while (names.includes(`Sketch ${n}`)) n++; return `Sketch ${n}`; };
/** A new sketch: a 6 by 4 inch rectangle on the front, nothing locked yet. */
export const startSketch = (name: string): DrawnSketch => rectangle(newSketch(name, "front", [0, 0, 0]), [0, 0], [START_WIDTH, START_HEIGHT]).sketch;

const NO_ANSWER_MS = 20_000; // CAD: how long a question may take, in milliseconds; the slowest sketch that could be made takes 400 (step S12a)
/** One question to the solver. stop: drops it. */
export async function solve(sketch: DrawnSketch, drag?: { point: string; to: [number, number] }, stop = new AbortController()): Promise<Solved | string> {
  const late = setTimeout(() => stop.abort(), NO_ANSWER_MS);
  try {
    const r = await fetch("/api/solve", { method: "POST", signal: stop.signal, headers: { "content-type": "application/json" }, body: JSON.stringify({ sketch, ...(drag ? { drag } : {}) }) });
    const a = (await r.json()) as { ok: boolean; refusal?: string } & Solved;
    return a.ok ? a : `The sketch was refused: ${a.refusal}`;
  } catch { return NO_SOLVER; } finally { clearTimeout(late); }
}

/** The likely size of what was clicked: a line, an arc or a circle, or the distance between two points. */
export function measured(s: DrawnSketch, ids: string[]): number | null {
  const [a, b] = ids;
  if (ids.length === 1 && !a!.startsWith("p")) {
    const it = s.items[a!]!;
    if ("circle" in it) return it.d;
    const [c, e] = "line" in it ? it.line : [it.arc[0], it.arc[1]]; // a line's length; an arc's radius
    return Math.hypot(s.points[c]![0] - s.points[e]![0], s.points[c]![1] - s.points[e]![1]);
  }
  return ids.length === 2 && a!.startsWith("p") && b!.startsWith("p") ? Math.hypot(s.points[a!]![0] - s.points[b!]![0], s.points[a!]![1] - s.points[b!]![1]) : null;
}

/** How wide a slot is by its third click: that is as far from the centre line as half the slot is wide (a Fusion centre-to-centre slot). */
export const slotWidth = (c1: P2, c2: P2, p: P2): number =>
  (2 * Math.abs((c2[0] - c1[0]) * (p[1] - c1[1]) - (c2[1] - c1[1]) * (p[0] - c1[0]))) / (Math.hypot(c2[0] - c1[0], c2[1] - c1[1]) || 1); // CAD: twice the click's distance from the centre line

/** A lock of one kind on the things named: four kinds take one thing by itself, the rest a list. */
export const lockOn = (kind: LockKind, ids: string[], value?: number): SketchLock =>
  ({ [kind]: ["horizontal", "vertical", "fixed", "size"].includes(kind) ? ids[0] ?? "" : ids, ...(value !== undefined ? { value } : {}) });

/** The arcs an older version drew at half the size typed, each with what is said of it: from the saved file, until the size is typed anew. */
export const oldArcs = (s: DrawnSketch, saved: DrawnSketch | undefined): { arc: string; says: string }[] =>
  (saved ? arcsNotAsTyped(saved) : []).filter((o) => Object.values(s.locks ?? {}).some((k) => k.size === o.arc && k.value === o.typed))
    .map((o) => ({ arc: o.arc, says: `${o.words} An older version of Ivaldi drew arcs at half the size typed. Saving keeps the typed radius, ${o.typed}. If that was typed double to make up for it, change the size first.` }));

/** The points, lines, arcs and circles that locks which fight are on. */
export const fightingOn = (s: DrawnSketch, fights: string[]): string[] => fights.flatMap((id) => {
  const lock = s.locks && Object.hasOwn(s.locks, id) ? s.locks[id] : undefined;
  if (lock) return LOCK_KINDS.flatMap((kind) => lock[kind] ?? []);
  // The solver returns `aN:rules` as `aN` for an arc's intrinsic constraints.
  const item = Object.hasOwn(s.items, id) ? s.items[id] : undefined;
  return item && "arc" in item ? [id] : [];
});
