// For the tests of faces.ts: what they all look up, and the block most of them start from.
import assert from "node:assert/strict";
import type { DrawnSketch, DrawnStep, Vec3 } from "@gerarden-cad/core";
import { replayDrawn } from "../src/index.ts";
import { facesOf, type PartEdge, type PartFace, type Skin } from "../src/faces.ts";

export type P2 = [number, number];
export const near = (got: readonly number[], want: readonly number[], what = "") =>
  assert.ok(got.length === want.length && got.every((x, i) => Math.abs(x - want[i]!) < 1e-6), `${what} is at ${got.join(", ")}, not ${want.join(", ")}`);
export const names = (list: readonly { name: string }[]) => list.map((x) => x.name).sort();
export const pick = <T extends { name: string }>(list: readonly T[], name: string): T => {
  const hit = list.filter((x) => x.name === name);
  assert.equal(hit.length, 1, `${hit.length} called "${name}" among: ${names(list).join("; ")}`);
  return hit[0]!;
};
/** A flat face by name, checked to look the way given and to lie that far out along it. */
export function flat(s: Skin, name: string, normal: Vec3, out: number): void {
  const f = pick(s.faces, name);
  assert.ok(f.kind === "flat", `${name} is ${f.kind}`);
  near(f.normal, normal, `the way ${name} looks`);
  near([f.at[0] * normal[0] + f.at[1] * normal[1] + f.at[2] * normal[2]], [out], name);
}
export function round(s: Skin, name: string): Exclude<PartFace, { kind: "flat" | "other" }> {
  const f = pick(s.faces, name);
  assert.ok(f.kind !== "flat" && f.kind !== "other", `${name} is ${f.kind}`);
  return f;
}
/** The middle of a round edge: from a, half way round to b, anticlockwise seen from where the axis points. */
export function middle({ a, b, round: r }: PartEdge): Vec3 {
  assert.ok(r, "the edge is round");
  const sub = (p: Vec3, q: Vec3): Vec3 => [p[0] - q[0], p[1] - q[1], p[2] - q[2]], dot = (p: Vec3, q: Vec3) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  const cross = (p: Vec3, q: Vec3): Vec3 => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const u = sub(a, r.centre), v = cross(r.axis, u), w = sub(b, r.centre);
  const turn = Math.atan2(dot(w, v), dot(w, u)), half = (turn <= 1e-9 ? turn + 2 * Math.PI : turn) / 2;
  return [0, 1, 2].map((k) => r.centre[k]! + u[k]! * Math.cos(half) + v[k]! * Math.sin(half)) as unknown as Vec3;
}

/** Corners in order, each joined to the next by a line: l1 from the first to the second, and on. */
export const outline = (name: string, corners: P2[], at: [number, number, number] = [0, 0, 0]): DrawnSketch => ({
  kind: "sketch", name, plane: "top", at,
  points: Object.fromEntries(corners.map((p, i) => [`p${i + 1}`, p])),
  items: Object.fromEntries(corners.map((_, i) => [`l${i + 1}`, { line: [`p${i + 1}`, `p${(i + 1) % corners.length + 1}`] }])),
});
export const circles = (name: string, at: [number, number, number], ...list: [number, number, number][]): DrawnSketch => ({
  kind: "sketch", name, plane: "top", at,
  points: Object.fromEntries(list.map(([x, y], i) => [`p${i + 1}`, [x, y]])),
  items: Object.fromEntries(list.map(([, , d], i) => [`o${i + 1}`, { circle: `p${i + 1}`, d }])),
});
/** w x 4 x 1 in, base at Z 0: l1 is the front (Y 0), l2 the right (X w), l3 the back (Y 4), l4 the left (X 0). */
export const block = (w = 6): DrawnStep[] => [outline("Plan", [[0, 0], [w, 0], [w, 4], [0, 4]]), { kind: "extrude", name: "Block", sketch: "Plan", distance: 1, way: "toward" }];
/** A 1/2 in hole through it, 1 in from the left and the front. */
export const drill: DrawnStep[] = [circles("Dot", [0, 0, 1], [1, 1, 0.5]), { kind: "hole", name: "Drill", sketch: "Dot", into: "Block", depth: "through" }];

export function skin(drawn: readonly DrawnStep[], name = "Block"): Skin {
  const part = replayDrawn(drawn).get(name)!;
  assert.deepEqual(part.steps.filter((s) => s.status !== "ok").map((s) => s.message), []);
  return facesOf(part, drawn);
}
