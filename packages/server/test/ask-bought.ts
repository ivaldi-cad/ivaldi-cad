// What the tests of a bought part's faces (step 2.9k) share: a file kept as a design keeps it, the step that names it, a question to
// the real route, and one face by the way it looks, as a name from a file says nothing of which face it is. A test sets
// IVALDI_DATA before it loads this.
import assert from "node:assert/strict";
import { assembleWire, basicFaceExtrusion, makeCircle, makeFace, makePolygon, Vector } from "replicad";
import { runFeatures } from "@gerarden-cad/brep";
import type { DrawnBought, Vec3 } from "@gerarden-cad/core";
import type { SolidOut } from "../src/solids.ts";
import type { PartFace } from "../../brep/src/faces.ts";
import { stepBytes, UP, type Bodies } from "../../brep/test/outside-files.ts";
import { fingerprint, keep } from "../src/kept.ts";
import { design, look, post, type Reply } from "./ask-faces.ts";

/** w x 4 x 1, its corner at 0, 0, 0, with a 1/2 in hole down through it at 1, 1. */
export const drilled = (w = 6) => runFeatures([{ op: "extrude", plane: UP, region: { outer: { rect: [0, 0, w, 4] }, holes: [{ circle: { x: 1, y: 1, r: 0.25 } }] }, depth: 1, mode: "new" }]);
/** nx + 1 by ny + 1 by 1 with 1/4 in holes down through it, 1 in apart from 1, 1. Straight from its outlines: the features take half a minute for 200. */
export function sieve(nx: number, ny: number) {
  const plan = makePolygon([[0, 0, 0], [nx + 1, 0, 0], [nx + 1, ny + 1, 0], [0, ny + 1, 0]]), holes = Array.from({ length: nx * ny }, (_, i) => assembleWire([makeCircle(0.125, [1 + (i % nx), 1 + Math.floor(i / nx), 0], [0, 0, 1])]));
  return basicFaceExtrusion(makeFace(plan.outerWire(), holes), new Vector([0, 0, 1]));
}
/** The step that names a file with these bodies in it, its copy kept. */
export const bought = async (name: string, bodies: Bodies, more: Partial<DrawnBought> = {}, unit?: "in" | "mm"): Promise<DrawnBought> => written(name, await stepBytes(bodies, unit), more);
export function written(name: string, bytes: Uint8Array, more: Partial<DrawnBought> = {}): DrawnBought {
  keep(bytes, "step");
  return { kind: "bought", name, file: { name: "part.step", sha256: fingerprint(bytes) }, ...more };
}
export async function faced(base: string, drawn: unknown[], more: object = {}): Promise<Reply> {
  const { status, json } = await post(base, { design: design(drawn), faces: true, ...more });
  assert.equal(status, 200, json.refusal);
  return json;
}
const KINDS = ["faces", "edges", "curves", "corners"] as const;
/** The area of each face by name (every triangle in exactly one, on its face, looking out), and that all it has is loose and no two of a kind share a name. */
export function whole(s: SolidOut): Record<string, number> {
  const got = look(s);
  assert.equal(s.noFaces, undefined);
  for (const k of KINDS) {
    assert.ok(s[k]!.every((x) => x.loose), `${k} not marked loose: ${s[k]!.filter((x) => !x.loose).map((x) => x.name).join("; ")}`);
    assert.equal(new Set(s[k]!.map((x) => x.name)).size, s[k]!.length, `two ${k} with one name`);
  }
  const known = new Set(s.faces!.map((f) => f.name));
  for (const k of ["edges", "curves", "corners"] as const) for (const x of s[k]!) assert.ok(x.faces.every((f) => known.has(f)), `${x.name} names a face there is not`);
  return got;
}
type Flat = Extract<PartFace, { kind: "flat" }>;
/** The one flat face that looks this way and lies this far out along it. */
export function facing(s: SolidOut, way: Vec3, out: number): Flat {
  const along = (p: Vec3) => p[0] * way[0] + p[1] * way[1] + p[2] * way[2];
  const hit = s.faces!.filter((f): f is Flat => f.kind === "flat" && along(f.normal) > 1 - 1e-9 && Math.abs(along(f.at) - out) < 1e-6);
  assert.equal(hit.length, 1, `${hit.length} faces look along ${way} at ${out}`);
  return hit[0]!;
}
/** No list at all, and the words why. */
export const none = (s: SolidOut, why: string | RegExp) => { if (typeof why === "string") assert.equal(s.noFaces, why); else assert.match(s.noFaces ?? "its faces were sent", why); for (const k of KINDS) assert.ok(!Object.hasOwn(s, k), k); };
