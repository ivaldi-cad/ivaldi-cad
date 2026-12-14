// Small geometry helpers shared by the bed templates (world coordinates,
// axis-aligned members).
import { cross, placement, type Box, type Placement, type Vec3 } from "../part.ts";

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
