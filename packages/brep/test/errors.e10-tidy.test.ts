// Step 2.18, row E10: when the tidying up after a join spoils a sound solid, the untidied one is kept and work goes on from it.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { cast, getOC, makeSolid, type Shape3D } from "replicad";
import type { Vec3 } from "@gerarden-cad/core";
import { initKernel, replay, replayStep, volumeOf, type Feature, type PlaneSpec } from "../src/index.ts";

type Kernel = { wrapped: never };
type Tidier = { Shape(): never; SimplifyResult?: (...a: unknown[]) => void };
const undo: (() => void)[] = [];
before(async () => {
  await initKernel();
  // The kernel's own two ways to tidy a solid, each made to hand back the solid with one face missing. An untidied join is let be.
  const oc = getOC() as unknown as Record<string, { prototype: Tidier }>;
  const spoilt = new WeakSet<object>();
  const open = (shape: never) => (makeSolid((cast(shape) as unknown as Shape3D).faces.slice(1)) as unknown as Kernel).wrapped;
  const join = oc.BRepAlgoAPI_Fuse!.prototype, unify = oc.ShapeUpgrade_UnifySameDomain!.prototype, raw = join.Shape, tidied = unify.Shape;
  join.SimplifyResult = function (this: object) { spoilt.add(this); };
  join.Shape = function (this: Tidier) { const s = raw.call(this); return spoilt.has(this) ? open(s) : s; };
  unify.Shape = function (this: Tidier) { return open(tidied.call(this)); };
  undo.push(() => { delete join.SimplifyResult; delete (join as Partial<Tidier>).Shape; unify.Shape = tidied; });
});
after(() => undo.forEach((f) => f()));

const at = (origin: Vec3): PlaneSpec => ({ origin, x: [1, 0, 0], normal: [0, 0, 1] });
const block: Feature = { op: "extrude", plane: at([0, 0, 0]), region: { outer: { rect: [0, 0, 4, 3] } }, depth: 2, mode: "new" };
// A second block the same depth and height, 3 in along: 24 + 24 less the 6 they share is 42, and three pairs of faces to tidy into one.
const second = { ...block, plane: at([3, 0, 0]) };
const hole: Feature = { op: "hole", plane: at([6, 1.5, 2]), x: 0, y: 0, d: 0.25, depth: "through" };

function sound(r: ReturnType<typeof replay>) {
  assert.deepEqual(r.steps.map((s) => [s.status, s.message]), r.steps.map(() => ["ok", undefined]));
  const check = new (getOC().BRepCheck_Analyzer)(r.body!.wrapped);
  try { assert.ok(check.IsValid(), "a valid solid"); } finally { check.delete(); }
  assert.ok(Math.abs(volumeOf(r.body!) - (42 - Math.PI * 0.125 ** 2 * 2)) < 1e-6, `the volume after the hole: ${volumeOf(r.body!)}`);
}

test("E10: a push that joins, tidied into a bad solid, keeps the untidied one and still takes a hole", () => {
  sound(replay([block, { ...second, mode: "join" } as Feature, hole]));
});

test("E10: the Combine step, tidied into a bad solid, keeps the untidied one and still takes a hole", () => {
  const r = replay([block as Feature]);
  replayStep(r, { op: "combine", tool: "Second", mode: "join" }, replay([second]).body!);
  if (r.steps[1]!.status === "ok") replayStep(r, hole);
  sound(r);
});
