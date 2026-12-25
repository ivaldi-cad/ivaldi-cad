// What every step of the drawn list is checked and placed with (drawn.ts, sketch.ts): its numbers, its keys, its
// sanity limits and the three sketch planes. Moved out of drawn.ts unchanged (WORKLIST D2) so a sketch checks its
// keys, its origin and its plane in the same words a plate does; drawn.ts re-exports planeFrame and SketchPlane.
import { Refusal } from "./refusal.ts";
import { placement, type Placement, type Vec3 } from "./part.ts";
import { decimal } from "./units.ts";

export type SketchPlane = "front" | "top" | "side";

export const num = (x: unknown) => typeof x === "number" && Number.isFinite(x);
export const EPS = 1e-9;

/**
 * Words a person may write for a key, where spelling alone would not find it, for each kind of entry (QA F6): the same word
 * means different keys on a plate, a hole and a slot. Each is the key meant and, where the key's letter says little, what it is,
 * in the app's own words (a slot is "long" along w and "wide" across h; a hole's size is its diameter).
 */
export type Said = Readonly<Record<string, readonly [string, string?]>>;
/** How many letters must change to turn a into b, two letters swapped counting as one (optimal string alignment). */
export function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1);
    }
  }
  return d[a.length]![b.length]!;
}
/** "a, b and c". */
export const listed = (xs: readonly string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}` : xs.join(""));
/** '"a", "b" or "c"'. */
export const either = (xs: readonly string[]) => (xs.length > 1 ? `${xs.slice(0, -1).map((x) => `"${x}"`).join(", ")} or "${xs[xs.length - 1]}"` : `"${xs[0]}"`);
/**
 * Refuses any key of o not in known, naming it and the key it most likely means: a word of the kind's own (said), or a key
 * spelt close to it (2 letters or fewer, and under half the key's length). With none near, it lists the keys the entry takes.
 */
export function knownKeys(what: string, whose: string, o: object, known: readonly string[], said: Said = {}): void {
  for (const k of Object.keys(o)) {
    if (known.includes(k)) continue;
    const low = k.toLowerCase(), word = Object.hasOwn(said, low) ? said[low] : undefined;
    if (word && known.includes(word[0])) throw new Refusal(`${what}: ${whose} has no "${k}"; did you mean "${word[0]}"${word[1] ? `, ${word[1]}` : ""}?`);
    const near = known.map((key) => ({ key, n: editDistance(low, key) })).filter(({ key, n }) => n <= 2 && n < key.length / 2).sort((p, q) => p.n - q.n)[0];
    if (near) throw new Refusal(`${what}: ${whose} has no "${k}"; did you mean "${near.key}"?`);
    throw new Refusal(`${what}: ${whose} has no "${k}"; it takes ${listed(known)}.`);
  }
}
export const isObject = (o: unknown): o is Record<string, unknown> => typeof o === "object" && o !== null && !Array.isArray(o);

// QA BUG-03, sanity limits (the lead's call, 2026-12-12; no shop minimum is set yet, WORKLIST B8): nothing drawn smaller
// than 1/16, the smallest size a drawing or cut list shows and the shortest member allowed; no point further than 1000 in
// from the origin on any axis, where a plate's few inches would be lost to rounding.
export const SMALLEST = 1 / 16;
export const FARTHEST = 1000;
/** The limit in words, for a size or a place of a solid step (brep read.ts) and the size of a plate. */
export const FAR = `at most ${FARTHEST} in, the farthest anything here may be`;
/**
 * Is a figure plain enough to print in a refusal (QA F7)? Past a million inches it would print as an exponent or a string of
 * digits that tells a shop nothing, so the refusal says what is wrong without it.
 */
export const readable = (x: number) => Math.abs(x) < 1e6;
/** A figure past the limit, never said as the limit itself: 1000.000001 to its last digit, where four places would say 1000. */
export const pastFarthest = (x: number): string => (Math.abs(Number(decimal(x))) > FARTHEST ? decimal(x) : String(x));
/** Refuses a point further than FARTHEST from the origin on any axis. */
export function nearOrigin(what: string, word: string, p: readonly number[]): void {
  p.forEach((c, k) => {
    const axis = "XYZ"[k]!;
    if (Math.abs(c) > FARTHEST) throw new Refusal(`${what}: ${word} is ${readable(c) ? `at ${axis} ${pastFarthest(c)}` : `far out on ${axis}`}, more than ${FARTHEST} in from the origin; keep every drawn part within ${FARTHEST} in of it on X, Y and Z.`);
  });
}

/** Where a plate on a plane sits: its local frame, so local z [0, t] runs away from the viewer. */
export function planeFrame(plane: SketchPlane, at: Vec3, t: number, toward = false): Placement {
  const [x, y, z] = at;
  const k = toward ? 0 : t;
  if (plane === "front") return placement([x, y + k, z], [1, 0, 0], [0, 0, 1]); // local z = -Y
  if (plane === "top") return placement([x, y, z - t + (toward ? t : 0)], [1, 0, 0], [0, 1, 0]); // local z = +Z
  return placement([x - t + (toward ? t : 0), y, z], [0, 1, 0], [0, 0, 1]); // side, from the right: local z = +X
}
