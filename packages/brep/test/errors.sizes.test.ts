// Step 2.18, rows E08, E09 and E12: what a STEP file carries, the overall size of leaned and round parts, and the weight of a
// solid. A row with a part that fails has no leading number here; its failing test is on its own.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { getOC, importSTEP, type Shape3D } from "replicad";
import { buildDesign, SCHEMA, sketchTools as T, v, worldBox, type Design, type DrawnSketch, type SheetPart, type Vec3 } from "@gerarden-cad/core";
import { boxOf, initKernel, measure, replay, solids, step, stepOfBodies, volumeOf, type Feature, type PlaneSpec } from "../src/index.ts";
import { readStep } from "./step-file.ts";

before(() => initKernel());

const plane = (origin: Vec3 = [0, 0, 0], x: Vec3 = [1, 0, 0], normal: Vec3 = [0, 0, 1]): PlaneSpec => ({ origin, x, normal });
const near = (got: number, want: number, within: number, what: string) => assert.ok(Math.abs(got - want) <= within, `${what}: ${got}, should be ${want}`);
function built(...list: Feature[]): Shape3D {
  const r = replay(list);
  assert.deepEqual(r.steps.filter((s) => s.status !== "ok").map((s) => s.message), []);
  return r.body!;
}
function valid(s: Shape3D, what: string) {
  const check = new (getOC().BRepCheck_Analyzer)(s.wrapped);
  try { assert.ok(check.IsValid(), `${what}: not a valid solid`); } finally { check.delete(); }
}
const design = (...drawn: unknown[]) => ({ schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn }) as unknown as Design;

/** A 6 x 4 outline whose top edge is three outward half rounds of 1 in, so it stands 5 in tall. */
function scalloped(): DrawnSketch {
  let s = T.newSketch("S", "front", [0, 0, 0]);
  s = T.line(s, [0, 0], [6, 0]).sketch; // p1 p2
  s = T.line(s, "p2", [6, 4]).sketch; // p3
  s = T.arc(s, [5, 4], "p3", [4, 4]).sketch; // p4 centre, p5
  s = T.arc(s, [3, 4], "p5", [2, 4]).sketch; // p6, p7
  s = T.arc(s, [1, 4], "p7", [0, 4]).sketch; // p8, p9
  return T.line(s, "p9", "p1").sketch;
}

test("E08: a rounded and drilled block, a plate with a scalloped edge and a full ring come back from STEP with every face, name, size and volume", async () => {
  const block = built({ op: "extrude", plane: plane(), region: { outer: { rect: [0, 0, 4, 3] } }, depth: 2, mode: "new" }, { op: "fillet", r: 0.5, edges: "all" },
    { op: "hole", plane: plane([2, 1.5, 2]), x: 0, y: 0, d: 1, depth: "through" },
    { op: "hole", plane: plane([4, 1.5, 1], [0, 1, 0], [1, 0, 0]), x: 0, y: 0, d: 0.5, depth: 1.75 });
  const ring = built({ op: "revolve", plane: plane([0, 0, 0], [1, 0, 0], [0, -1, 0]), region: { outer: { circle: { x: 3, y: 0, r: 0.5 } } }, axis: { origin: [0, 0], dir: [0, 1] }, angle: 360, mode: "new" });
  near(volumeOf(ring), 2 * Math.PI * 3 * Math.PI * 0.25, 1e-4, "ring by hand");
  const sheet = solids(buildDesign(design(scalloped(), { kind: "plate", name: "Edge", stock: "plate 1/4", sketch: "S" })).parts)[0]!;
  near(volumeOf(sheet.shape), (24 + 1.5 * Math.PI) / 4, 1e-6, "plate by hand");
  const bodies = [{ name: "Block", shape: block }, { name: "Drawn / Edge", shape: sheet.shape }, { name: "Ring", shape: ring }];
  const file = stepOfBodies(bodies);
  assert.deepEqual(readStep(await file.text()).products.map((p) => p.name), bodies.map((b) => b.name));
  assert.deepEqual(readStep(await step([sheet]).text()).products.map((p) => p.name), [`${sheet.part.assembly} / ${sheet.part.name}`]);
  getOC().Interface_Static.SetCVal("xstep.cascade.unit", "MM"); // read as another program would, in its own millimetres
  const back = (await importSTEP(file)).solids;
  assert.equal(back.length, 3);
  back.forEach((s, i) => {
    const { name, shape } = bodies[i]!;
    valid(shape, name); valid(s, `${name}, read back`);
    assert.equal(s.faces.length, shape.faces.length, `${name}: faces`);
    near(volumeOf(s) / 25.4 ** 3 / volumeOf(shape), 1, 1e-6, `${name}: volume`);
    const was = boxOf(shape);
    boxOf(s).forEach((x, k) => near(x / 25.4, was[k]!, 1e-3, `${name}: side ${k}`));
  });
});

test("A leaned round bar, half of it, a ball and a scalloped plate have their true overall size (part of E09)", () => {
  const d = Math.SQRT1_2, lean = plane([0, 0, 0], [0, 1, 0], [d, 0, d]); // the bar's own axis runs up at 45 degrees; the sketch's y is [-d, 0, d]
  const bar = built({ op: "extrude", plane: lean, region: { outer: { circle: { x: 0, y: 0, r: 1 } } }, depth: 4, mode: "new" });
  const half = built({ op: "extrude", plane: lean, region: { outer: { circle: { x: 0, y: 0, r: 1 } } }, depth: 4, mode: "new" },
    { op: "extrude", plane: lean, region: { outer: { rect: [-2, -2, 2, 0] } }, depth: 4, mode: "cut" });
  const ball = built({ op: "revolve", plane: plane([0, 0, 0], [1, 0, 0], [0, -1, 0]), region: { outer: { loop: [{ kind: "arc", c: [0, 0], a: [0, -2], b: [0, 2], ccw: true }, { kind: "line", a: [0, 2], b: [0, -2] }] } }, axis: { origin: [0, 0], dir: [0, 1] }, angle: 360, mode: "new" });
  const size = (s: Shape3D) => { const b = boxOf(s); return [b[1] - b[0], b[3] - b[2], b[5] - b[4]]; };
  const is = (s: Shape3D, want: number[], what: string) => size(s).forEach((x, k) => near(x, want[k]!, 1e-3, `${what}, ${"XYZ"[k]}`));
  is(bar, [6 * d, 2, 6 * d], "bar"); // 4.2426
  is(half, [5 * d, 2, 5 * d], "half bar");
  is(ball, [4, 4, 4], "ball");
  const plate = buildDesign(design(scalloped(), { kind: "plate", name: "Edge", stock: "plate 1/4", sketch: "S" })).parts[0] as SheetPart;
  assert.deepEqual([plate.w, plate.h], [6, 5]);
  const box = worldBox(plate), exact = boxOf(solids([plate])[0]!.shape);
  box.forEach((x, k) => near(x, exact[k]!, 1e-3, `plate, side ${k}`));
});

test("A 4 x 3 x 2 in steel block is 24 cu in and 6.81 lb, and the same turned 30 degrees (part of E12)", () => {
  const c = Math.cos(Math.PI / 6), s = 0.5;
  for (const p of [plane(), plane([5, 5, 5], [c, s, 0], [0, 0, 1]), plane([0, 0, 0], [c, 0, -s], [s, 0, c])]) {
    const m = measure(built({ op: "extrude", plane: p, region: { outer: { rect: [0, 0, 4, 3] } }, depth: 2, mode: "new" }));
    near(m.volume, 24, 1e-6, "volume");
    near(m.volume * v("STEEL_DENSITY"), 6.81, 0.005, "weight");
  }
});
