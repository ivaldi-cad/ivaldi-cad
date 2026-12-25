// Small geometry helpers shared by the templates (world coordinates,
// axis-aligned members).
import { cross, placement, worldBox, type Box, type Part, type Placement, type Vec3 } from "../part.ts";
import { fraction } from "../units.ts";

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

// ---- how every customer's line measures the finished piece, moved and drawn parts with it (steps 2.44e and 2.44g)

/** The boxes of the parts with these roles; a bought part has none. */
export const boxesOf = (parts: readonly Part[], role: RegExp): Box[] => parts.flatMap((p) => (p.shape !== "item" && role.test(p.role) ? [worldBox(p)] : []));

/** The box of the one part with this role, if there is one. */
export const boxOf = (parts: readonly Part[], role: string): Box | undefined => boxesOf(parts.filter((p) => p.role === role), /./)[0];

/** Outside to outside of these boxes: width, depth, and the height off the floor. */
export function outside(bs: readonly Box[]): [number, number, number] {
  const lo = (k: number) => Math.min(...bs.map((b) => b[k]!)), hi = (k: number) => Math.max(...bs.map((b) => b[k]!));
  return [hi(1) - lo(0), hi(3) - lo(2), hi(5)]; // CAD: a box's ends, by index
}

/**
 * A size as the customer reads it, in its `words`: 18", or 18" to 20" where the parts give more than one, never the middle of
 * them. Where a moved part has left its place and no size is true (zero or less), the line says "as drawn" (`drawn`) instead.
 */
export function said(sizes: readonly number[], words = (size: string) => size, drawn = "as drawn"): string {
  const [least, most] = [Math.min(...sizes), Math.max(...sizes)].map((x) => fraction(x));
  return Math.min(...sizes) <= 0 || least === "0" ? drawn : words(least === most ? `${least}"` : `${least}" to ${most}"`);
}

/** What a question to the customer shows: `(18" shown)`, or `(as drawn)`. */
export const shown = (what: string, after = " shown"): string => `(${what}${what.endsWith("as drawn") ? "" : after})`;

/** Words with a or an before them, as they are spoken: an 18" opening, a 16" one, an open bay. */
export const an = (words: string): string => `${/^(8\d?|11|18)(?!\d)|^[aeiou]/i.test(words) ? "an" : "a"} ${words}`; // CAD: eight, eleven, eighteen, eighty
