// Small geometry helpers shared by the templates (world coordinates,
// axis-aligned members).
import { cross, placement, worldBox, type Box, type Part, type Placement, type Vec3 } from "../part.ts";
import { dimensionSize, EPS, fraction } from "../units.ts";

export const AX: Record<"x" | "y" | "z", Vec3> = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
export const neg = (a: Vec3): Vec3 => [-a[0], -a[1], -a[2]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** A frame whose local box lands exactly on a world box, local x along `xDir`, local y along `yDir`. */
export function boxFrame(b: Box, xDir: Vec3, yDir: Vec3): Placement {
  const z = cross(xDir, yDir);
  const lo: Vec3 = [b[0], b[2], b[4]], hi: Vec3 = [b[1], b[3], b[5]];
  const o: number[] = [0, 0, 0];
  for (const d of [xDir, yDir, z]) {
    for (let i = 0; i < 3; i++) if (d[i] !== 0) o[i] = d[i]! > 0 ? lo[i]! : hi[i]!;
  }
  return placement(o as unknown as Vec3, xDir, yDir);
}

export function toLocal(p: Placement, w: Vec3): Vec3 {
  const d = sub(w, p.o);
  return [dot(d, p.x), dot(d, p.y), dot(d, cross(p.x, p.y))];
}

// ---- how the customer's lines and the shop's notes measure the finished piece, moved and drawn parts with it (steps 2.44e, 2.44g and 2.44h)

let measured: Map<Part, Box> | undefined;

/** One reading of a finished piece, for its lines or its notes: each part is measured once in it, however many sizes it gives. Kept no longer, because a template changes its parts as it builds. */
export function oneReading<T>(read: () => T): T {
  const outer = measured;
  measured = new Map();
  try { return read(); } finally { measured = outer; }
}

/** The boxes of the parts with these roles; a bought part has none. */
export const boxesOf = (parts: readonly Part[], role: RegExp): Box[] => parts.flatMap((p) => {
  if (p.shape === "item" || !role.test(p.role)) return [];
  const box = measured?.get(p) ?? worldBox(p);
  measured?.set(p, box);
  return [box];
});

/** The box of the one part with this role, if there is one. */
export const boxOf = (parts: readonly Part[], role: string): Box | undefined => boxesOf(parts.filter((p) => p.role === role), /./)[0];

/** The floor the piece stands on: 0, or under it the foot of a part let down there. */
export const floorOf = (parts: readonly Part[]): number => Math.min(0, ...boxesOf(parts, /./).map((b) => b[4])); // CAD: a box's ends, by index

type Way = 0 | 1 | 2;
const ends = (bs: readonly Box[], way: Way): [number, number] => [Math.min(...bs.map((b) => b[2 * way]!)), Math.max(...bs.map((b) => b[2 * way + 1]!))];

/** A part an inch off the one beside it is still in its place. */
const NEAR = 1;

/**
 * The one rule for every size between parts: it is given only while they stand where its sentence has them. Each of these reaches
 * the place of the others, or of the `frame` they stand in, on the two axes the size does not run along (`way`; every axis
 * without it). Where one does not, there is no size (0), and the line says "as drawn".
 */
export const inPlace = (boxes: readonly Box[], way?: Way, frame: readonly Box[] = boxes): boolean => boxes.every((b) => {
  const round = frame.filter((o) => o !== b);
  return !round.length || ([0, 1, 2] as const).every((k) => { const [lo, hi] = ends(round, k); return k === way || (b[2 * k]! <= hi + NEAR + EPS && b[2 * k + 1]! >= lo - NEAR - EPS); });
});

/** What is clear between two groups beside each other in a row, at its narrowest: from x0 to x1, x0 past x1 where they have passed each other, and its size under the rule above. */
export interface Room { x0: number; x1: number; size: number }

/**
 * The rooms between the groups of a row, from its low end, across (0), front to back (1) or up (2). None where another group of
 * the row stands in it, whole (those beside it are out of their order), nor beside a part that has left the frame along the row:
 * so a room is never larger than the piece.
 */
export const rooms = (row: readonly (readonly Box[])[], way: Way, frame: readonly Box[] = row.flat()): Room[] => row.slice(1).map((high, i) => {
  const low = row[i]!, x0 = ends(low, way)[1], x1 = ends(high, way)[0], sides = [low.filter((b) => b[2 * way + 1] === x0), high.filter((b) => b[2 * way] === x1)];
  const passed = row.some((g, k) => k !== i && k !== i + 1 && g.length && g.every((b) => b[2 * way + 1]! > x0 + EPS && b[2 * way]! < x1 - EPS));
  return { x0, x1, size: !passed && inPlace([...low, ...high], way, frame) && sides.every((bs) => bs.some((b) => inPlace([b], undefined, frame))) ? x1 - x0 : 0 };
});

/** The room between two groups. */
export const roomBetween = (low: readonly Box[], high: readonly Box[], way: Way, frame?: readonly Box[]): number => rooms([low, high], way, frame)[0]!.size;

/** How far the parts with these roles, one thing made of them, reach from end to end: never further than the frame it is in. */
export const extent = (parts: readonly Part[], role: RegExp, way: Way, frame: RegExp): number => {
  const bs = boxesOf(parts, role), [size, most] = [bs, boxesOf(parts, frame)].map((all) => { const [lo, hi] = ends(all, way); return hi - lo; }) as [number, number];
  return inPlace(bs, way) && size <= most + EPS ? size : 0;
};

/** Where the template put each part (withNotes): the moves by hand come after it. */
const builtAt = new WeakMap<Part, Vec3>();

/**
 * The rule for a line about a group (step 2.44i): the parts with these roles, and what they sit on among them, still stand to each
 * other as the template built them, but for a move along the `free` axes. Moved all as one they do; one of them moved alone, by
 * however little, and the line says "as drawn".
 */
export const together = (parts: readonly Part[], role: RegExp, ...free: Way[]): boolean => {
  const moves = parts.flatMap((p) => { const o = role.test(p.role) && p.shape !== "item" && builtAt.get(p); return o ? [sub(p.place.o, o)] : []; });
  return moves.every((m) => m.every((x, k) => free.includes(k as Way) || Math.abs(x - moves[0]![k]!) < EPS));
};

/** Whether each of these stands whole on one of these rails along it, and none lies over another. */
export const inRow = (row: readonly Box[], rails: readonly Box[], way: Way): boolean => {
  const lo = 2 * way, hi = lo + 1;
  return row.every((b) => rails.some((r) => b[lo]! > r[lo]! - EPS && b[hi]! < r[hi]! + EPS) && row.every((o) => o === b || b[hi]! < o[lo]! + EPS || o[hi]! < b[lo]! + EPS));
};

/** The box round all the parts with these roles, for a note and the drawing beside it. */
export const spanOf = (parts: readonly Part[], role: RegExp): Box => { const bs = boxesOf(parts, role); return ([0, 1, 2] as const).flatMap((way) => ends(bs, way)) as unknown as Box; };

/** How high the parts with these roles reach off the floor, while they stand in this frame. */
export const highOf = (parts: readonly Part[], role: RegExp, frame: RegExp): number => { const bs = boxesOf(parts, role); return inPlace(bs, 2, boxesOf(parts, frame)) ? ends(bs, 2)[1] - floorOf(parts) : 0; };

/** Outside to outside of all the parts with these roles, wherever they stand: width, depth, and the height off the floor. */
export const outside = (parts: readonly Part[], role: RegExp): [number, number, number] => {
  const [x0, x1, y0, y1, , z1] = spanOf(parts, role);
  return [x1 - x0, y1 - y0, z1 - floorOf(parts)];
};

/** What a line says where a moved part leaves no size a tape would give. */
export const DRAWN = "as drawn";

/**
 * A size as the customer reads it, in its `words`: 18", or 18" to 20" where the parts give more than one, never the middle of
 * them. Where a moved part has left its place and no size is true (zero or less), the line says "as drawn" (`drawn`) instead.
 */
export function said(sizes: readonly number[], words = (size: string) => size, drawn = DRAWN, size = (x: number) => `${fraction(x)}"`): string {
  const least = Math.min(...sizes), [low, high] = [least, Math.max(...sizes)].map((x) => size(x));
  return !(least > 0 && least < Infinity) || low === size(0) ? drawn : words(low === high ? low! : `${low} to ${high}`);
}

/** A size as the shop reads it (`said`), exact where it is no sixteenth. */
export const told = (sizes: readonly number[], words?: (size: string) => string, drawn?: string): string => said(sizes, words, drawn, dimensionSize);

/** Sizes in a row, 24 x 36: "as drawn" once one of them is. */
export const by = (sizes: readonly string[]): string => (sizes.includes(DRAWN) ? DRAWN : sizes.join(" x "));

/** The one size all of these have, as the shop reads it: "as drawn" where they differ. */
export const alike = (sizes: readonly number[]): string => (new Set(sizes.map(dimensionSize)).size === 1 ? told(sizes) : DRAWN);

/** A shop's note, or what writes it from the parts as they stand: the moves come after the template (build.ts). */
export type Note = string | (() => string);

const written = (notes: readonly Note[]): string[] => oneReading(() => notes.map((n) => {
  if (typeof n === "string") return n;
  const s = n();
  return /\bas drawn\b/.test(s) ? `${s.replace(/\.$/, "")}. As drawn: see the elevations.` : s;
}));

/** What a template gives back: its shop notes are written at their first read, when the moves are in (build.ts), and kept. One with a size no tape gives says where to look. */
export function withNotes<T extends { parts: readonly Part[] }>(out: T, notes: readonly Note[]): T & { readonly notes: string[] } {
  for (const p of out.parts) if (p.shape !== "item") builtAt.set(p, p.place.o);
  let kept: string[] | undefined;
  return Object.defineProperty(out, "notes", { get: () => (kept ??= written(notes)), enumerable: true, configurable: true }) as T & { readonly notes: string[] };
}

/** What a question to the customer shows: `(18" shown)`, or `(as drawn)`. */
export const shown = (what: string, after = " shown"): string => `(${what}${what.endsWith("as drawn") ? "" : after})`;

/** Words with a or an before them, as they are spoken: an 18" opening, a 16" one, an open bay. */
export const an = (words: string): string => `${/^(8\d?|11|18)(?!\d)|^[aeiou]/i.test(words) ? "an" : "a"} ${words}`; // CAD: eight, eleven, eighteen, eighty
