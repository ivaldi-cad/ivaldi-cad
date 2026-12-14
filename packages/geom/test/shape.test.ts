// Meshes and pieces agree with the part model: the volume of every part's
// geometry is its weight over its density, and its bounding box is the
// part's own box. Numbers the test checks against are pinned here.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { bedPlatform, buildDesign, caseGoods, stock, weight, worldBox, placement, v, type Part, type SheetPart } from "@gerarden-cad/core";
import { area, boxPoly, clip, isSolid, mesh, meshBox, meshVolume, pieces, plane, sheetLoops, triangulate, volume, type P2, type Solid } from "../src/index.ts";

const GOLDENS = path.resolve(import.meta.dirname, "../../../goldens/beds");
const design = (f: string) => JSON.parse(fs.readFileSync(path.join(GOLDENS, f), "utf8"));

export const BEDS: [string, Part[]][] = [
  ["picket king (Codey v1 r2)", buildDesign(design("codey-king-v1r2.design.json")).parts],
  ["picket queen (Codey v1 r2)", buildDesign(design("codey-queen-v1r2.design.json")).parts],
  ["platform king", bedPlatform.build({ size: "king", finish: "black-matte" }).parts],
  ["platform queen", bedPlatform.build({ size: "queen", finish: "black-matte" }).parts],
  // Chunk 5a: Client D's carcass, with the shop's gusset outline (true arcs and a slot).
  ["case carcass (Client D v3 r7)", caseGoods.carcass(JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../../goldens/consoles/client-d-v3r7.carcass.json"), "utf8")).params).parts],
  // The whole console (chunks 5b and 5d): doors, mesh, floors, dividers and the backer with its screw and cord holes.
  ["case console (Client D v3 r7)", caseGoods.build(JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../../goldens/consoles/client-d-v3r7.case.json"), "utf8")).params).parts],
];

const density = (p: Solid) => { const s = stock(p.stock); return s.kind === "wood" ? s.density : v("STEEL_DENSITY"); };

test("convex: a 1 in cube is 1 in3, half a cube is half, a 45 cut off a 2x2 end is 2 in3 of 4", () => {
  assert.equal(volume(boxPoly([0, 1, 0, 1, 0, 1])), 1);
  assert.ok(Math.abs(volume(clip(boxPoly([0, 1, 0, 1, 0, 1]), plane([1, 0, 0], 0.5))) - 0.5) < 1e-12);
  // x >= y over a 2 long, 2 wide, 1 tall block: a triangular prism of 2 x 2 / 2 x 1 is cut away.
  assert.ok(Math.abs(volume(clip(boxPoly([0, 2, 0, 2, 0, 1]), plane([-1, 1, 0], 0))) - 2) < 1e-12);
});

test("outline: a 4.5 x 2 plate, 1/8 corners, two 0.3 holes and a 3/16 notch triangulates to its area", () => {
  const s = { w: 4.5, h: 2, r: 0.125, holes: [{ x: 1, y: 1, d: 0.3 }, { x: 3.5, y: 1, d: 0.3 }], notches: [{ x: 2.25, y: 0, r: 0.1875 }] };
  const { outer, holes } = sheetLoops(s);
  assert.ok(area(outer) > 0, "outer loop counter-clockwise");
  for (const h of holes) assert.ok(area(h) < 0, "holes clockwise");
  const pts: P2[] = [...outer, ...holes.flat()];
  const tris = triangulate(outer, holes);
  let a = 0;
  for (let i = 0; i < tris.length; i += 3) {
    const p = pts[tris[i]!]!, q = pts[tris[i + 1]!]!, r = pts[tris[i + 2]!]!;
    const k = ((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])) / 2;
    assert.ok(k > -1e-12, "every triangle counter-clockwise (or flat, where a point lies straight between two)");
    a += k;
  }
  const want = area(outer) + holes.reduce((n, h) => n + area(h), 0);
  assert.ok(Math.abs(a - want) < 1e-9, `triangles ${a} against outline ${want}`);
  // Exact: 9 - (4 - pi) r^2 - 2 pi 0.15^2 - pi 0.1875^2 / 2; the 64-gons hold 99.84% of each arc.
  const exact = 9 - (4 - Math.PI) * 0.125 ** 2 - 2 * Math.PI * 0.15 ** 2 - Math.PI * 0.1875 ** 2 / 2;
  assert.ok(Math.abs(want - exact) / exact < 0.0005, `outline ${want} against exact ${exact}`);
});

/** The triangles' area, each one checked counter-clockwise, against the outline less its holes. */
function triangulatesToArea(s: Parameters<typeof sheetLoops>[0], what: string) {
  const { outer, holes } = sheetLoops(s);
  const pts: P2[] = [...outer, ...holes.flat()];
  const tris = triangulate(outer, holes);
  let a = 0;
  for (let i = 0; i < tris.length; i += 3) {
    const p = pts[tris[i]!]!, q = pts[tris[i + 1]!]!, r = pts[tris[i + 2]!]!;
    const k = ((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])) / 2;
    assert.ok(k > -1e-12, `${what}: every triangle counter-clockwise (or flat, where a point lies straight between two)`);
    a += k;
  }
  const want = area(outer) + holes.reduce((n, h) => n + area(h), 0);
  assert.ok(Math.abs(a - want) < 1e-9, `${what}: triangles ${a} against outline ${want}`);
}

test("outline: a cable slot is a clockwise hole loop, its rounded rectangle, and the backer still meshes to its area (Client A 15)", () => {
  const s = { w: 33.5, h: 91, r: 0.25, notches: [], holes: [{ x: 1.75, y: 3.75, d: 2 }, { x: 0.25, y: 0.25, d: 0.1875 }],
    slots: [{ x: 16.75, y: 3.75, w: 15, h: 5, r: 0.5 }] };
  const { holes } = sheetLoops(s);
  assert.equal(holes.length, 3, "two holes, then the slot");
  const slot = holes[2]!;
  assert.ok(area(slot) < 0, "the slot's loop is clockwise");
  const xs = slot.map((p) => p[0]), ys = slot.map((p) => p[1]);
  assert.deepEqual([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)].map((x) => +x.toFixed(9)), [9.25, 24.25, 1.25, 6.25]);
  // Its straight sides run between the corner arcs, 1/2 in from each corner.
  assert.ok(slot.some((p) => Math.abs(p[0] - 9.75) < 1e-9 && Math.abs(p[1] - 1.25) < 1e-9) && slot.some((p) => Math.abs(p[0] - 23.75) < 1e-9 && Math.abs(p[1] - 1.25) < 1e-9));
  // Exact: 15 x 5 less (4 - pi) 0.5^2; the 64-gon corners hold 99.84% of each arc.
  const exact = 75 - (4 - Math.PI) * 0.25;
  assert.ok(Math.abs(-area(slot) - exact) / exact < 0.0005, `slot ${-area(slot)} against ${exact}`);
  triangulatesToArea(s, "a backer with a cord hole, a screw hole and a slot");
});

test("outline: a hole whose bridge meets an earlier bridge joins on the right side of it (Client D's backer, which once would not mesh)", () => {
  // The fault: the 3/16 screw hole at 36-1/4 is bridged to the top right corner first; the ray from the 2 in cord
  // hole then crosses that bridge, which is in the ring twice (out and back), and joined to the wrong copy.
  const backer = { w: 48.5, h: 12.25, r: 0.25, notches: [] };
  triangulatesToArea({ ...backer, holes: [{ x: 36.25, y: 0.25, d: 0.1875 }, { x: 24.25, y: 2.25, d: 2 }] }, "two holes");
  const screws = [0.25, 12.25, 24.25, 36.25, 48.25].flatMap((x) => [{ x, y: 0.25, d: 0.1875 }, { x, y: 12, d: 0.1875 }]);
  triangulatesToArea({ ...backer, holes: [...screws, ...[7, 24.25, 41.5].map((x) => ({ x, y: 2.25, d: 2 }))] }, "Client D's backer");
});

for (const [name, parts] of BEDS) {
  test(`${name}: every part has a closed mesh whose volume is its weight over density`, () => {
    const solids = parts.filter(isSolid);
    assert.ok(solids.length > 20);
    for (const p of solids) {
      const m = mesh(p);
      // Closed: every edge is used once each way.
      const key = (i: number) => m.positions.slice(3 * i, 3 * i + 3).map((x) => x.toFixed(6)).join(",");
      const edges = new Map<string, number>();
      for (let i = 0; i < m.indices.length; i += 3) for (let k = 0; k < 3; k++) {
        const a = key(m.indices[i + k]!), b = key(m.indices[i + (k + 1) % 3]!);
        edges.set(`${a}|${b}`, (edges.get(`${a}|${b}`) ?? 0) + 1);
      }
      for (const [e, n] of edges) {
        const [a, b] = e.split("|");
        assert.equal(edges.get(`${b}|${a}`), n, `${p.name}: open edge ${e}`);
      }
      // Expanded mesh is weighed by the square foot and drawn as a solid sheet: its mesh is the sheet's area times its thickness.
      const st = stock(p.stock);
      const want = st.kind === "sheet" && st.lbPerSqFt ? weight(p) / st.lbPerSqFt * 144 * st.t : weight(p) / density(p);
      const got = meshVolume(m);
      const tol = p.shape === "sheet" ? 0.001 : 1e-9;
      assert.ok(Math.abs(got - want) <= tol * want, `${p.name}: mesh ${got} in3, part model ${want} in3`);
      const pv = pieces(p).reduce((n, q) => n + volume(q.poly), 0);
      if (p.shape !== "sheet") assert.ok(Math.abs(pv - want) <= 1e-9 * want, `${p.name}: pieces ${pv} in3, part model ${want} in3`);
    }
  });

  test(`${name}: every mesh fills its part's box exactly`, () => {
    for (const p of parts.filter(isSolid)) {
      const got = meshBox(mesh(p)), want = worldBox(p);
      for (let i = 0; i < 6; i++) assert.ok(Math.abs(got[i]! - want[i]!) < 1e-9, `${p.name}: box ${got} against ${want}`);
    }
  });
}

test("a mitred 2x2 x 10 LP, 16 ga, loses the section area x centroid depth at each 45", () => {
  // Section 2 x 2, wall 0.0598: area 4 - 1.8804^2 = 0.46409584; centroid depth 1 from either face.
  const p: Part = {
    shape: "linear", id: "t", name: "t", role: "t", assembly: "a", stock: "tube 2x2 16ga", finish: "raw", process: "saw",
    orderedBy: "Kyle or Tone", where: "", length: 10, place: placement([0, 0, 0], [1, 0, 0], [0, 1, 0]),
    ends: [{ angle: 45, long: "-y" }, { angle: 45, long: "-y" }], features: [],
  };
  const area = 4 - (2 - 2 * 0.0598) ** 2;
  assert.ok(Math.abs(meshVolume(mesh(p)) - area * (10 - 2)) < 1e-9);
});

test("sheet pieces are the whole outline (never smaller than the sheet)", () => {
  const sheet = BEDS[0]![1].find((p): p is SheetPart => p.shape === "sheet")!;
  const pv = pieces(sheet).reduce((n, q) => n + volume(q.poly), 0);
  assert.ok(pv >= meshVolume(mesh(sheet)));
});
