// The two geometry paths agree (HANDOFF 5.2): on every part of every bed the
// exact solid's volume is within 0.1% of the screen mesh and its box within
// 0.001". The exact solid is also checked against the part model itself, and
// a STEP of a bed is read back with every part named and the same steel.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { importSTEP } from "replicad";
import { bedPlatform, buildDesign, caseGoods, placement, stock, v, weight, worldBox, type Part } from "@gerarden-cad/core";
import { isSolid, mesh, meshVolume } from "@gerarden-cad/geom";
import { boxOf, initKernel, solids, step, volumeOf } from "../src/index.ts";

const GOLDENS = path.resolve(import.meta.dirname, "../../../goldens/beds");
const picket = (f: string) => buildDesign(JSON.parse(fs.readFileSync(path.join(GOLDENS, f), "utf8"))).parts;
const BEDS: [string, () => Part[]][] = [
  ["picket king (Codey v1 r2)", () => picket("codey-king-v1r2.design.json")],
  ["picket queen (Codey v1 r2)", () => picket("codey-queen-v1r2.design.json")],
  ["platform king", () => bedPlatform.build({ size: "king", finish: "black-matte" }).parts],
  ["platform queen", () => bedPlatform.build({ size: "queen", finish: "gold-satin" }).parts],
  // Chunk 5a: the gussets are drawn from the shop's outline, true arcs and a slot.
  // 2x1x1/8 channel (the conference table subframe), square and mitred across its web.
  ["2x1x1/8 channel", () => [90, 45].map((a, i): Part => ({
    shape: "linear", id: `c${i}`, name: `Channel ${i}`, role: `c${i}`, assembly: "subframe", stock: "channel 2x1x1/8", finish: "raw", process: "saw",
    orderedBy: "Kyle or Tone", where: "Subframe", length: 96, place: placement([0, 10 * i, 0], [1, 0, 0], [0, 1, 0]),
    ends: a === 90 ? [{ angle: 90 }, { angle: 90 }] : [{ angle: 45, long: "-y" }, { angle: 45, long: "-y" }], features: [],
  }))],
  // A conference stringer standing tall, notched 4 x 1/4 from its bottom face over each mounting plate (Client W, 11 Dec).
  ["2x1 tube notched over two plates", () => [{
    shape: "linear", id: "s1", name: "Stringer", role: "subframe.stringer.front", assembly: "Subframe", stock: "tube 2x1 16ga", finish: "raw", process: "saw",
    orderedBy: "Kyle or Tone", where: "Subframe", length: 90, place: placement([1, 8, 27.5], [1, 0, 0], [0, 0, 1]), ends: [{ angle: 90 }, { angle: 90 }],
    features: [{ kind: "notch", face: "-y", at: 7, length: 4, depth: 0.25 }, { kind: "notch", face: "-y", at: 79, length: 4, depth: 0.25 }],
  }]],
  // Client A 15: a backer with his 15 x 5 cable slot (R0.5 corners) beside a 2 in cord hole and a 3/16 screw hole.
  ["16 ga backer with a cable slot", () => [{
    shape: "sheet", id: "b1", name: "Backer", role: "back.backer", assembly: "Back", laser: "Backer", stock: "sheet 16ga", finish: "raw", process: "laser",
    orderedBy: "Kyle or Tone", where: "Backer", w: 33.5, h: 91, r: 0.25, place: placement([4.25, 22, 3.25], [1, 0, 0], [0, 0, 1]),
    holes: [{ x: 1.75, y: 3.75, d: 2 }, { x: 0.25, y: 0.25, d: 0.1875 }], notches: [], slots: [{ x: 16.75, y: 3.75, w: 15, h: 5, r: 0.5 }],
  }]],
  ["case carcass (Client D v3 r7)",() => caseGoods.carcass(JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../../goldens/consoles/client-d-v3r7.carcass.json"), "utf8")).params).parts],
];

before(() => initKernel());

for (const [name, make] of BEDS) {
  test(`${name}: exact solids agree with the meshes and the part model`, () => {
    const parts = make();
    const built = solids(parts);
    assert.equal(built.length, parts.filter(isSolid).length);
    for (const { part, shape } of built) {
      const vol = volumeOf(shape);
      const mv = meshVolume(mesh(part));
      assert.ok(Math.abs(vol - mv) <= 0.001 * mv, `${part.name}: solid ${vol} in3, mesh ${mv} in3 (limit 0.1%)`);
      const s = stock(part.stock);
      const model = weight(part) / (s.kind === "wood" ? s.density : v("STEEL_DENSITY"));
      assert.ok(Math.abs(vol - model) <= 1e-6 * model, `${part.name}: solid ${vol} in3, part model ${model} in3`);
      const b = boxOf(shape), w = worldBox(part);
      for (let i = 0; i < 6; i++) assert.ok(Math.abs(b[i]! - w[i]!) <= 0.001, `${part.name}: box ${b} against ${w} (limit 0.001)`);
    }
  });
}

test("a STEP of Codey's king reads back with every part named and the same steel", async () => {
  const built = solids(BEDS[0]![1]());
  const blob = step(built);
  const text = (await blob.text()).split(String.fromCharCode(13)).join("").split(String.fromCharCode(10)).join(""); // STEP wraps long strings across lines
  for (const { part } of built) assert.ok(text.includes(`${part.assembly} / ${part.name}`), `${part.name} named in the STEP`);
  const back = await importSTEP(blob); // read as OCCT reads any STEP, in millimetres (step-readback.test.ts)
  const total = built.reduce((n, b) => n + volumeOf(b.shape), 0);
  const read = volumeOf(back as never) / 25.4 ** 3;
  assert.ok(Math.abs(read - total) <= 1e-6 * total, `read back ${read} in3, wrote ${total} in3`);
});
