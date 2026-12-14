// 2x1x1/8 channel (the conference table's subframe, Codey's standard print; DECISIONS 2026-12-09):
// its mesh, its place in the cut list and its 20 ft stick in the R16 check. Numbers pinned as literals.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cutList, placement, worldBox, type LinearPart, type Part } from "@gerarden-cad/core";
import { mesh, meshBox, meshVolume, runChecks } from "../src/index.ts";

const AREA = 2 * 0.125 + 2 * 0.875 * 0.125; // 0.46875
const ch = (length: number, ends: LinearPart["ends"] = [{ angle: 90 }, { angle: 90 }], id = "c"): LinearPart => ({
  shape: "linear", id, name: `Subframe channel ${id}`, role: `subframe.${id}`, assembly: "subframe", stock: "channel 2x1x1/8", finish: "raw",
  process: "saw", orderedBy: "Kyle or Tone", where: "Subframe", length, place: placement([0, 0, 0], [1, 0, 0], [0, 1, 0]), ends, features: [],
});

test("a 90/90 channel's mesh is its section times its length, in a 2 x 1 box", () => {
  const p = ch(96);
  assert.ok(Math.abs(meshVolume(mesh(p)) - AREA * 96) < 1e-9);
  const b = meshBox(mesh(p)), w = worldBox(p);
  assert.deepEqual(w.map((x) => Math.round(x * 1e9) / 1e9), [0, 96, 0, 2, 0, 1]);
  for (let i = 0; i < 6; i++) assert.ok(Math.abs(b[i]! - w[i]!) < 1e-9);
});

test("a 45/45 channel mitred across its web loses the section area x 1 (the centroid's depth) at each end", () => {
  const p = ch(96, [{ angle: 45, long: "-y" }, { angle: 45, long: "-y" }]);
  assert.ok(Math.abs(meshVolume(mesh(p)) - AREA * (96 - 2)) < 1e-9);
});

test("channel comes after tube and before angle in the cut list, on its own line", () => {
  const tube: Part = { ...ch(30, undefined, "t"), stock: "tube 2x1 16ga" };
  const angle: Part = { ...ch(20, undefined, "a"), stock: "angle 1x1x1/8" };
  const cl = cutList([angle, ch(96), tube]);
  assert.deepEqual(cl.steel.map((l) => l.member), ["2x1 tube", "2x1x1/8 channel", "1x1x1/8 angle"]);
});

test("R16: channel is bought on 20 ft sticks, so a 241 channel fails and a 240 passes", () => {
  const r16 = (L: number) => runChecks([ch(L)], { template: "test" }).find((c) => c.rule === "R16")!;
  assert.equal(r16(240).state, "PASS");
  assert.equal(r16(241).state, "FAIL");
  assert.match(r16(241).measured, /241/);
});
