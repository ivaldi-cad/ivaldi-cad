// E4 (docs/history/WORKLIST.md): measure, section and interference on modelled solids, each checked against a hand-worked number.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { initKernel, interference, measure, runFeatures, sectionAt, type Feature } from "../src/index.ts";

before(() => initKernel());

const XY = { origin: [0, 0, 0], x: [1, 0, 0], normal: [0, 0, 1] } as const;
const box = (x0: number, y0: number, x1: number, y1: number, h: number, z = 0, mode: "new" | "join" = "new"): Feature => ({
  op: "extrude", plane: { ...XY, origin: [0, 0, z] }, region: { outer: { rect: [x0, y0, x1, y1] } }, depth: h, mode,
});
const close = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b)), `${what}: ${a} against ${b}`);

test("measure a 2 x 3 x 4 block: volume, surface, box and centre", () => {
  const m = measure(runFeatures([box(0, 0, 2, 3, 4)]));
  close(m.volume, 24, "volume");
  close(m.area, 2 * (6 + 8 + 12), "area");
  assert.deepEqual(m.box.map((v) => Math.round(v * 1e6) / 1e6), [0, 2, 0, 3, 0, 4]);
  m.centre.forEach((v, i) => close(v, [1, 1.5, 2][i]!, "centre"));
});

test("a section through a ring is the ring's area; a section that misses is nothing", () => {
  const ring = runFeatures([{ op: "extrude", plane: XY, region: { outer: { circle: { x: 0, y: 0, r: 2 } }, holes: [{ circle: { x: 0, y: 0, r: 1 } }] }, depth: 5, mode: "new" }]);
  const s = sectionAt(ring, "XY", 2.5)!;
  close(s.area, Math.PI * 3, "ring area");
  assert.deepEqual(s.box.map((v) => Math.round(v * 1e6) / 1e6), [-2, 2, -2, 2, 2.5, 2.5]);
  for (const at of [9, 9999, -9999]) assert.equal(sectionAt(ring, "XY", at), null, `${at} in up`);
  close(sectionAt(ring, "YZ", 1.5)!.area > 0 ? 1 : 0, 1, "side section exists");
});

test("a section of a stepped part follows the step", () => {
  const part = runFeatures([box(0, 0, 4, 4, 2), box(0, 0, 2, 4, 2, 2, "join")]);
  close(sectionAt(part, "XZ", 2)!.area, 4 * 2 + 2 * 2, "front section");
  close(sectionAt(part, "XY", 3)!.area, 2 * 4, "upper section");
});

test("interference: overlap volume, none when apart, none when only touching", () => {
  const a = runFeatures([box(0, 0, 2, 2, 2)]);
  const hit = interference(a, runFeatures([box(1, 1, 3, 3, 2)]));
  close(hit.volume, 2, "overlap");
  assert.deepEqual(hit.box!.map((v) => Math.round(v * 1e6) / 1e6), [1, 2, 1, 2, 0, 2]);
  assert.equal(interference(a, runFeatures([box(5, 5, 6, 6, 1)])).volume, 0);
  assert.equal(interference(a, runFeatures([box(2, 0, 4, 2, 2)])).volume, 0);
});

test("measuring and sectioning leave the solid untouched", () => {
  const a = runFeatures([box(0, 0, 2, 3, 4)]);
  sectionAt(a, "XY", 1); interference(a, a); measure(a);
  close(measure(a).volume, 24, "volume after");
});
