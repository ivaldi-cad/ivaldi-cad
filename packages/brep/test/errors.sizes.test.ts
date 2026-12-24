// Step 2.18, rows E08, E09 and E12: what a STEP file carries, the overall size of leaned and round parts, and the weight of a
// solid. A row with a part that fails has no leading number here; its failing test is on its own.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { getOC, type Shape3D } from "replicad";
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

interface Look { valid: boolean; faces: number; volume: number; box: number[]; round: number[][] }
/** Reads a STEP file's solids in a program of its own, with a modeller that has never seen them, and answers in inches. */
function readBack(step: string): Look[] {
  const look = `import { getOC, importSTEP, measureVolume } from "replicad";
    import { boxOf, initKernel } from "../src/index.ts";
    import { text } from "node:stream/consumers";
    await initKernel();
    const inch = (b) => boxOf(b).map((x) => x / 25.4);
    const { solids } = await importSTEP(new Blob([await text(process.stdin)]));
    console.log(JSON.stringify(solids.map((s) => ({ valid: new (getOC().BRepCheck_Analyzer)(s.wrapped).IsValid(), faces: s.faces.length,
      volume: measureVolume(s) / 25.4 ** 3, box: inch(s), round: s.faces.filter((f) => f.geomType === "CYLINDRE").map(inch) }))));`;
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", look], { cwd: import.meta.dirname, input: step, encoding: "utf8", maxBuffer: 2 ** 26 });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

/** The steel two holes take from the row's block, by hand: a 1 in hole through its 2 in, and a 1/2 in hole from the end at 4 in to the
 * wall of the first, whose middle is at 2 in: 2 in less sqrt(0.5^2 - y^2) long, summed over the hole's circle in 2,000 strips. */
function holes(): number {
  const n = 2000, h = 0.25;
  let blind = 0;
  for (let i = 0; i < n; i++) { const y = -h + (i + 0.5) * 2 * h / n; blind += 2 * Math.sqrt(h * h - y * y) * (2 - Math.sqrt(0.25 - y * y)) * 2 * h / n; }
  return Math.PI * 0.25 * 2 + blind;
}

// Not here: a plate from an offset outline, since there is no offset tool yet (a scalloped edge stands in), and the weight as a
// property in the file, which the program does not write; the weight below is the volume read back times the steel's density.
test("Part of E08: a rounded and drilled block, a plate with a scalloped edge and a full ring come back from STEP in a fresh modeller with every face, name, size, hole, volume and weight", async () => {
  const block = built({ op: "extrude", plane: plane(), region: { outer: { rect: [0, 0, 4, 3] } }, depth: 2, mode: "new" }, { op: "fillet", r: 0.5, edges: "all" },
    { op: "hole", plane: plane([2, 1.5, 2]), x: 0, y: 0, d: 1, depth: "through" },
    { op: "hole", plane: plane([4, 1.5, 1], [0, 1, 0], [1, 0, 0]), x: 0, y: 0, d: 0.5, depth: 1.75 });
  const ring = built({ op: "revolve", plane: plane([0, 0, 0], [1, 0, 0], [0, -1, 0]), region: { outer: { circle: { x: 3, y: 0, r: 0.5 } } }, axis: { origin: [0, 0], dir: [0, 1] }, angle: 360, mode: "new" });
  const sheet = solids(buildDesign(design(scalloped(), { kind: "plate", name: "Edge", stock: "plate 1/4", sketch: "S" })).parts)[0]!;
  // By hand. The rounded block is a 3 x 2 x 1 core, 1/2 in slabs on its six sides (11), quarter rounds along 24 in of edge, and a ball
  // in eighths at the corners.
  const volumes = [6 + 11 + 24 * Math.PI * 0.25 / 4 + Math.PI / 6 - holes(), (24 + 1.5 * Math.PI) / 4, 2 * Math.PI * 3 * Math.PI * 0.25];
  const faces = [6 + 12 + 8 + 2, 3 + 3 + 2, 2]; // flats, edges, corners and holes; edges, scallops and two sides; the ring's circle is drawn in two halves
  const boxes = [[0, 4, 0, 3, 0, 2], boxOf(sheet.shape), [-3.5, 3.5, -3.5, 3.5, -0.5, 0.5]];
  const bodies = [{ name: "Block", shape: block }, { name: "Drawn / Edge", shape: sheet.shape }, { name: "Ring", shape: ring }];
  const inch = (x: { boundingBox: Shape3D["boundingBox"] }) => boxOf(x as Shape3D);
  const before = bodies.map(({ name, shape }): Look => { valid(shape, name); return { valid: true, faces: shape.faces.length, volume: volumeOf(shape), box: inch(shape), round: shape.faces.filter((f) => f.geomType === "CYLINDRE").map(inch) }; });

  const text = await stepOfBodies(bodies).text();
  assert.deepEqual(readStep(text).products.map((p) => p.name), bodies.map((b) => b.name));
  assert.deepEqual(readStep(await step([sheet]).text()).products.map((p) => p.name), [`${sheet.part.assembly} / ${sheet.part.name}`]);
  for (const [when, seen] of [["before it goes out", before], ["read back", readBack(text)]] as const) {
    assert.equal(seen.length, 3, when);
    seen.forEach((s, i) => {
      const what = `${bodies[i]!.name}, ${when}`;
      assert.ok(s.valid, `${what}: valid`);
      assert.equal(s.faces, faces[i], `${what}: ${s.faces} faces`);
      near(s.volume / volumes[i]!, 1, 1e-6, `${what}: volume against the one by hand`);
      near(s.volume * v("STEEL_DENSITY"), volumes[i]! * 0.2836, 1e-5, `${what}: weight`);
      s.box.forEach((x, k) => near(x, boxes[i]![k]!, 1e-3, `${what}: side ${k}`));
    });
    // The blind hole: open 1/2 in wide on the end at x = 4, and deep enough to break into the 1 in hole, whose wall is
    // sqrt(0.5^2 - 0.25^2) = 0.4330 past its middle at 2 in where the two walls meet.
    const want = [2.433, 4, 1.25, 1.75, 0.75, 1.25];
    assert.equal(seen[0]!.round.filter((f) => f.every((x, k) => Math.abs(x - want[k]!) < 1e-3)).length, 1, `${when}: the blind hole's wall, among ${JSON.stringify(seen[0]!.round)}`);
  }
});

test("A STEP the modeller cannot write is refused and hands back no file, and the next one goes out whole (part of E08)", async () => {
  const bodies = [{ name: "Block", shape: built({ op: "extrude", plane: plane(), region: { outer: { rect: [0, 0, 4, 3] } }, depth: 2, mode: "new" }) }];
  const writer = (getOC() as unknown as { STEPCAFControl_Writer: { prototype: { Perform(...a: unknown[]): boolean } } }).STEPCAFControl_Writer.prototype, real = writer.Perform;
  writer.Perform = () => false;
  try { assert.throws(() => stepOfBodies(bodies), /./); } finally { writer.Perform = real; }
  near(readBack(await stepOfBodies(bodies).text())[0]!.volume, 24, 1e-6, "the next file");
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
