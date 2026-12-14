// A strip cut flat and rolled or bent to shape (the conference pedestal's side wraps): the laser,
// the cut list and the weight see the flat w x h strip; the mesh, the box and the overlap check see
// the finished shape. Numbers pinned as literals.
import { test } from "node:test";
import assert from "node:assert/strict";
import { band, cutList, placement, weight, worldBox, type SheetPart, type Seg } from "@gerarden-cad/core";
import { mesh, meshBox, meshVolume, pieces, volume } from "../src/index.ts";

const L = (a: [number, number], b: [number, number]): Seg => ({ kind: "line", a, b });
// An L bent from a 1/8 strip 3-1/2 wide: legs 10 and 5 on the outside.
const b = band("wrap", [L([0, 0], [10, 0]), L([10, 0], [10, 5])], 0.125, "left");
const wrap: SheetPart = {
  shape: "sheet", id: "w", name: "Side wrap", role: "pedestal.wrap", assembly: "pedestal", stock: "plate 1/8", finish: "raw",
  process: "laser", orderedBy: "Kyle or Tone", where: "Pedestal", laser: "Side wrap", w: b.length, h: 3.5, r: 0, holes: [], notches: [],
  place: placement([0, 0, 0], [1, 0, 0], [0, 1, 0]), formed: { outline: b.outline, depth: 3.5 },
};

test("the flat strip is the band's mid line long: 10 + 5 - 1/8", () => {
  assert.ok(Math.abs(b.length - 14.875) < 1e-9, String(b.length));
});

test("weight and cut list from the flat strip: one 1/8 plate line, 14-7/8 x 3-1/2", () => {
  assert.ok(Math.abs(weight(wrap) - 14.875 * 3.5 * 0.125 * 0.2836) < 1e-9);
  const cl = cutList([wrap]);
  assert.equal(cl.laser.length, 1);
  assert.equal(cl.laser[0]!.material, "1/8 plate");
  assert.equal(cl.laser[0]!.sizeText, "14-7/8 x 3-1/2");
});

test("mesh, box and overlap pieces from the bent shape", () => {
  const m = mesh(wrap);
  assert.ok(Math.abs(meshVolume(m) - 14.875 * 0.125 * 3.5) < 1e-9, String(meshVolume(m)));
  const box = meshBox(m), w = worldBox(wrap);
  assert.deepEqual(w.map((x) => Math.round(x * 1e9) / 1e9), [0, 10, 0, 5, 0, 3.5]);
  for (let i = 0; i < 6; i++) assert.ok(Math.abs(box[i]! - w[i]!) < 1e-9);
  const pv = pieces(wrap).reduce((n, q) => n + volume(q.poly), 0);
  assert.ok(Math.abs(pv - meshVolume(m)) < 1e-9, `pieces ${pv}`);
  // Nothing of it fills the L's inside corner.
  for (const q of pieces(wrap)) for (const f of q.poly.faces) for (const p of f.pts) assert.ok(!(p[0] < 9.875 - 1e-9 && p[1] > 0.125 + 1e-9), `piece point ${p}`);
});
