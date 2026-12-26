// What the tests of the sent faces (step 2.9g) share: a design from its steps, a question to the real route, and a look over
// every triangle that comes back.
import assert from "node:assert/strict";
import type { Vec3 } from "@gerarden-cad/core";
import { SCHEMA } from "@gerarden-cad/core";
import type { SolidOut, SolidsAnswer } from "../src/solids.ts";

export const design = (drawn: unknown[], more: object = {}) => ({ schema: SCHEMA, customer: "Shop Stock", job: "Faces", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn, ...more });
export type Reply = SolidsAnswer & { ok: boolean; refusal?: string };
export const post = async (base: string, o: unknown): Promise<{ status: number; text: string; json: Reply }> => {
  const r = await fetch(`${base}/api/solids`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(o) }), text = await r.text();
  return { status: r.status, text, json: JSON.parse(text) as Reply };
};

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const close = (got: number, want: number, what: string, by = 1e-5) => assert.ok(Math.abs(got - want) <= by, `${what} is ${got}, not ${want}`);
export const at = (got: readonly number[], want: readonly number[], what: string) => want.forEach((x, i) => close(got[i]!, x, `${what} [${i}]`, 1e-6));

/**
 * The area of each face from its triangles, by name. On the way: every triangle of the mesh is in exactly one face, each has the
 * size of a triangle, those of a flat face lie on it and look the way it does, and those of a round one have their corners on it.
 */
export function look(s: SolidOut): Record<string, number> {
  assert.ok(s.faces, s.noFaces ?? "no faces and no word why");
  const { positions: p, indices } = s.mesh, times = new Array<number>(indices.length / 3).fill(0), out: Record<string, number> = {};
  for (const f of s.faces) {
    let area = 0;
    for (const [first, count] of f.triangles) for (let t = first; t < first + count; t++) {
      times[t]!++;
      const [a, b, c] = [0, 1, 2].map((k): Vec3 => { const i = indices[3 * t + k]! * 3; return [p[i]!, p[i + 1]!, p[i + 2]!]; }) as [Vec3, Vec3, Vec3];
      const n = cross(sub(b, a), sub(c, a)), twice = Math.hypot(...n);
      area += twice / 2;
      if (f.kind === "flat") {
        for (const q of [a, b, c]) close(dot(f.normal, sub(q, f.at)), 0, `${f.name}, triangle ${t}, off its face`);
        assert.ok(dot(n, f.normal) / twice > 1 - 1e-6, `${f.name}, triangle ${t}, looks another way`);
      } else if (f.kind === "cylinder") for (const q of [a, b, c]) close(Math.hypot(...cross(f.axis, sub(q, f.centre))), f.r, `${f.name}, triangle ${t}, from the axis`);
    }
    assert.ok(!Object.hasOwn(out, f.name), `two faces are called ${f.name}`);
    out[f.name] = area;
  }
  assert.deepEqual(times.filter((n) => n !== 1), [], "every triangle is in exactly one face");
  return out;
}
/** Every face there is, by name, with its area in square inches, or [the area, how near]: a circle comes as short lines, up to
 * 0.2 radians each, so a disc of them is up to 0.7 percent small (1 - sin 0.2 / 0.2) and a wall 0.2 percent. */
export function areas(s: SolidOut, want: Record<string, number | [number, number]>): void {
  const got = look(s);
  assert.deepEqual(Object.keys(got).sort(), Object.keys(want).sort());
  for (const [name, a] of Object.entries(want)) { const [area, by] = typeof a === "number" ? [a, 1e-5 * a] : a; close(got[name]!, area, `${name}, in square inches,`, by); }
}
/** The disc of a circle and the wall of a hole or a round, t of the way round it, with how near their triangles come. */
export const disc = (d: number): number => Math.PI * d * d / 4;
export const wall = (d: number, long: number, t = 1): [number, number] => [Math.PI * d * long * t, 0.002 * Math.PI * d * long * t];
/** A flat face with discs taken out of it, or added. */
export const less = (area: number, ...ds: number[]): [number, number] => { const out = ds.reduce((sum, d) => sum + disc(d), 0); return [area - out, 0.007 * out]; };
export const named = <T extends { name: string }>(list: readonly T[] | undefined, name: string): T => {
  const hit = (list ?? []).filter((x) => x.name === name);
  assert.equal(hit.length, 1, `${hit.length} called "${name}" among: ${(list ?? []).map((x) => x.name).join("; ")}`);
  return hit[0]!;
};
