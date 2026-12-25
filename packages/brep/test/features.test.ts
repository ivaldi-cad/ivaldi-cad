// E1 to E3 and STEP in (docs/V1.md, swap 2): solid features are replicad's own (extrude, revolve, fillet, chamfer,
// shell, loft, sweep, booleans); packages/brep only wires them as data a timeline can store. Each feature is checked
// against a volume worked out by hand, so a wrong wiring shows as a wrong number, not a plausible shape.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { getOC } from "replicad";
import { tableLeg, worldBox } from "@gerarden-cad/core";
import { boxOf, initKernel, runFeatures, solids, step, stepIn, volumeOf, type Feature, type Region } from "../src/index.ts";

before(() => initKernel());

const XY = { origin: [0, 0, 0], x: [1, 0, 0], normal: [0, 0, 1] } as const;
const close = (a: number, b: number, tol = 1e-6, what = "") => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what} ${a} against ${b}`);
const slab = (w = 2, d = 3, h = 4): Feature => ({ op: "extrude", plane: XY, region: { outer: { rect: [0, 0, w, d] } }, depth: h, mode: "new" });

test("extrude a rectangle as a new part: volume and box", () => {
  const s = runFeatures([slab()]);
  close(volumeOf(s), 24);
  assert.deepEqual(boxOf(s).map((v) => Math.round(v * 1e6) / 1e6), [0, 2, 0, 3, 0, 4]);
});

test("extrude a ring (hole in the region) and a polygon", () => {
  const ring = runFeatures([{ op: "extrude", plane: XY, region: { outer: { circle: { x: 0, y: 0, r: 2 } }, holes: [{ circle: { x: 0, y: 0, r: 1 } }] }, depth: 5, mode: "new" }]);
  close(volumeOf(ring), Math.PI * 3 * 5);
  const tri = runFeatures([{ op: "extrude", plane: XY, region: { outer: { polygon: [[0, 0], [4, 0], [0, 3]] } }, depth: 2, mode: "new" }]);
  close(volumeOf(tri), 12);
});

test("extrude join adds, cut removes, intersect keeps the overlap", () => {
  const base = slab();
  const box = (x0: number, mode: "join" | "cut" | "intersect"): Feature => ({ op: "extrude", plane: XY, region: { outer: { rect: [x0, 0, x0 + 2, 3] } }, depth: 4, mode });
  close(volumeOf(runFeatures([base, box(1, "join")])), 36);
  close(volumeOf(runFeatures([base, box(1, "cut")])), 12);
  close(volumeOf(runFeatures([base, box(1, "intersect")])), 12);
});

test("a first feature that is not new, or a second new, says so in plain words", () => {
  assert.throws(() => runFeatures([{ ...(slab() as Extract<Feature, { op: "extrude" }>), mode: "cut" }]), /nothing to cut|start with a new part/i);
  assert.throws(() => runFeatures([slab(), slab()]), /one new part|already/i);
});

test("revolve a rectangle a full turn and a quarter turn", () => {
  const rev = (angle?: number): Feature => ({ op: "revolve", plane: { origin: [0, 0, 0], x: [1, 0, 0], normal: [0, -1, 0] }, region: { outer: { rect: [1, 0, 2, 3] } }, axis: { origin: [0, 0], dir: [0, 1] }, ...(angle !== undefined && { angle }), mode: "new" });
  close(volumeOf(runFeatures([rev()])), Math.PI * 3 * 3);
  close(volumeOf(runFeatures([rev(90)])), Math.PI * 3 * 3 / 4);
});

test("fillet and chamfer the upright edges, or all edges", () => {
  const up = { dir: "Z" } as const;
  close(volumeOf(runFeatures([slab(), { op: "fillet", r: 0.5, edges: up }])), 24 - 4 * (1 - Math.PI / 4) * 0.25 * 4);
  close(volumeOf(runFeatures([slab(), { op: "chamfer", d: 0.5, edges: up }])), 24 - 4 * 0.5 * 0.25 * 4);
  assert.ok(volumeOf(runFeatures([slab(), { op: "fillet", r: 0.25, edges: "all" }])) < 24);
  assert.throws(() => runFeatures([slab(), { op: "fillet", r: 5, edges: up }]), /fillet/i);
});

test("shell a box open at the top", () => {
  const box: Feature = { op: "extrude", plane: XY, region: { outer: { rect: [0, 0, 4, 4] } }, depth: 4, mode: "new" };
  close(volumeOf(runFeatures([box, { op: "shell", thickness: 0.25, open: { plane: "XY", at: 4 } }])), 64 - 3.5 * 3.5 * 3.75);
});

test("a through hole and a blind hole; a hole pattern in a row and in a circle, and a mirrored one", () => {
  const top = { origin: [0, 0, 4], x: [1, 0, 0], normal: [0, 0, 1] } as const;
  const plate: Feature = { op: "extrude", plane: XY, region: { outer: { rect: [-5, -5, 5, 5] } }, depth: 4, mode: "new" };
  const hole = (extra: object = {}): Feature => ({ op: "hole", plane: top, x: 0, y: 0, d: 1, depth: 2, ...extra });
  const area = Math.PI * 0.25;
  close(volumeOf(runFeatures([plate, hole()])), 400 - area * 2);
  close(volumeOf(runFeatures([plate, hole({ depth: "through" })])), 400 - area * 4);
  close(volumeOf(runFeatures([plate, hole({ x: -3, copies: { row: { n: 3, step: [2, 0, 0] } } })])), 400 - 3 * area * 2);
  close(volumeOf(runFeatures([plate, hole({ x: 3, copies: { circle: { n: 4, origin: [0, 0, 0], axis: [0, 0, 1] } } })])), 400 - 4 * area * 2);
  close(volumeOf(runFeatures([plate, hole({ x: 3, mirror: { origin: [0, 0, 0], normal: [1, 0, 0] } })])), 400 - 2 * area * 2);
});

test("loft a square to a bigger square (ruled), and a circle to a circle", () => {
  const at = (z: number) => ({ origin: [0, 0, z], x: [1, 0, 0], normal: [0, 0, 1] }) as const;
  const sq = (h: number): Region => ({ outer: { rect: [-h, -h, h, h] } });
  close(volumeOf(runFeatures([{ op: "loft", sections: [{ plane: at(0), region: sq(1) }, { plane: at(3), region: sq(2) }], ruled: true, mode: "new" }])), 28);
  const cyl = runFeatures([{ op: "loft", sections: [{ plane: at(0), region: { outer: { circle: { x: 0, y: 0, r: 1 } } } }, { plane: at(3), region: { outer: { circle: { x: 0, y: 0, r: 1 } } } }], mode: "new" }]);
  close(volumeOf(cyl), Math.PI * 3, 1e-4);
});

test("sweep a circle along a straight path and along a quarter arc", () => {
  const prof = { outer: { circle: { x: 0, y: 0, r: 0.5 } } } as const;
  const plane = { origin: [0, 0, 0], x: [1, 0, 0], normal: [0, 0, 1] } as const;
  close(volumeOf(runFeatures([{ op: "sweep", plane, from: [0, 0], path: [{ line: [0, 5] }], profile: prof, mode: "new" }])), Math.PI * 0.25 * 5, 1e-4);
  const r = 4;
  const arc = runFeatures([{ op: "sweep", plane: { origin: [0, 0, 0], x: [1, 0, 0], normal: [0, 1, 0] }, from: [0, 0], path: [{ arc: { via: [r * Math.sin(Math.PI / 4), r - r * Math.cos(Math.PI / 4)], to: [r, r] } }], profile: prof, mode: "new" }]);
  close(volumeOf(arc), Math.PI * 0.25 * (Math.PI * r / 2), 1e-3, "Pappus: area x path length");
});

test("a STEP made by step() reads back in as solids in inches, same volume and box (STEP in, I3)", async () => {
  const built = solids(tableLeg.build({}).parts).slice(0, 3);
  const text = await step(built).text();
  const got = await stepIn(new Blob([text]));
  assert.equal(got.length, built.length);
  const left = built.map((b) => ({ v: volumeOf(b.shape), w: worldBox(b.part) }));
  for (const g of got) {
    const k = left.findIndex((l) => Math.abs(g.volume - l.v) <= 1e-6 * l.v && g.box.every((v, j) => Math.abs(v - l.w[j]!) <= 0.001));
    assert.ok(k >= 0, `no source part matches volume ${g.volume} box ${g.box}`);
    left.splice(k, 1);
  }
  assert.equal(getOC().Interface_Static.CVal("xstep.cascade.unit"), "MM", "reading left the kernel's unit as it was");
});

test("STEP in refuses a file that has no solids, in plain words", async () => {
  await assert.rejects(stepIn(new Blob(["not a step file"])), /STEP|solid/i);
});

test("features made from a stored list build the same twice (data, not closures)", () => {
  const list: Feature[] = JSON.parse(JSON.stringify([slab(), { op: "fillet", r: 0.25, edges: { dir: "Z" } }]));
  close(volumeOf(runFeatures(list)), volumeOf(runFeatures(list)));
});

test("a hole's y is the plane's own y, like every other feature (it was mirrored)", () => {
  const top = { origin: [0, 0, 2], x: [1, 0, 0], normal: [0, 0, 1] } as const;
  const plate = runFeatures([{ op: "extrude", plane: XY, region: { outer: { rect: [0, 0, 4, 4] } }, depth: 2, mode: "new" }, { op: "hole", plane: top, x: 3, y: 1, d: 1, depth: "through" }]);
  close(volumeOf(plate), 32 - Math.PI * 0.25 * 2, 1e-6, "the hole lies inside the plate");
  const [x0, x1, y0, y1] = boxOf(plate);
  assert.ok(x0 === 0 && x1 === 4 && y0 === 0 && y1 === 4);
});
