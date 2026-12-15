// WORKLIST C1: an extrude step of the drawn list builds the solid its sketch and distance say, worked out by hand.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { buildDesign, checkDrawn, Refusal, SCHEMA, sketchTools as T, walk, type Design } from "@gerarden-cad/core";
import { boxOf, extrudeFeatures, initKernel, runFeatures, volumeOf } from "../src/index.ts";

before(() => initKernel());

const rect = (plane: "front" | "top" | "side", at: [number, number, number] = [0, 0, 0]) => T.rectangle(T.newSketch("S1", plane, at), [0, 0], [2, 3]).sketch;
const ex = (o: object) => ({ kind: "extrude", name: "Foot", sketch: "S1", distance: 1.5, ...o });
const solidOf = (...list: unknown[]) => runFeatures(Object.values(extrudeFeatures(checkDrawn(list)))[0]!);
const r6 = (b: readonly number[]) => b.map((v) => Math.round(v * 1e6) / 1e6);

test("a 2 x 3 sketch pushed 1.5 away is 9 cubic inches, where its plate would sit", () => {
  const s = solidOf(rect("front", [10, 2, 6]), ex({}));
  assert.ok(Math.abs(volumeOf(s) - 9) < 1e-6);
  assert.deepEqual(r6(boxOf(s)), [10, 12, 2, 3.5, 6, 9]); // front: away is +Y
  assert.deepEqual(r6(boxOf(solidOf(rect("top", [0, 0, 5]), ex({})))), [0, 2, 0, 3, 3.5, 5]); // top: away is down
  assert.deepEqual(r6(boxOf(solidOf(rect("side", [4, 0, 0]), ex({})))), [2.5, 4, 0, 2, 0, 3]); // side: away is -X
});

test("toward and both go the other way and half each way", () => {
  assert.deepEqual(r6(boxOf(solidOf(rect("front"), ex({ way: "toward" })))), [0, 2, -1.5, 0, 0, 3]);
  assert.deepEqual(r6(boxOf(solidOf(rect("front"), ex({ way: "both" })))), [0, 2, -0.75, 0.75, 0, 3]);
});

test("a circle inside the outline is a hole through it, a cut takes its volume out, a join adds", () => {
  const holed = T.circle(rect("front"), [1, 1.5], [1.5, 1.5]).sketch; // d 1
  assert.ok(Math.abs(volumeOf(solidOf(holed, ex({}))) - (9 - Math.PI * 0.25 * 1.5)) < 1e-6);
  const cutter = T.rectangle(T.newSketch("S2", "front", [0, 0, 0]), [0, 0], [1, 1]).sketch;
  const s2 = { ...cutter, name: "S2" };
  assert.ok(Math.abs(volumeOf(solidOf(rect("front"), s2, ex({}), ex({ name: "Slot", sketch: "S2", distance: 0.5, op: "cut", into: "Foot" }))) - 8.5) < 1e-6);
  assert.ok(Math.abs(volumeOf(solidOf(rect("front"), s2, ex({}), ex({ name: "Rib", sketch: "S2", distance: 0.5, op: "join", into: "Foot" }))) - 9) < 1e-6); // inside the foot already
});

test("two new extrudes are two parts, and a cut goes to the one it names", () => {
  const cutter = { ...T.rectangle(T.newSketch("S2", "front", [0, 0, 0]), [0, 0], [1, 1]).sketch, name: "S2" };
  const parts = extrudeFeatures(checkDrawn([rect("front"), cutter, ex({}), ex({ name: "Other", sketch: "S2", distance: 2 }), ex({ name: "Slot", sketch: "S2", distance: 0.5, op: "cut", into: "Foot" })]));
  assert.deepEqual(Object.keys(parts), ["Foot", "Other"]);
  assert.ok(Math.abs(volumeOf(runFeatures(parts.Foot!)) - 8.5) < 1e-6);
  assert.ok(Math.abs(volumeOf(runFeatures(parts.Other!)) - 2) < 1e-6);
});

test("a join or cut waits on a turned-off extrude, and a named size sets the distance", () => {
  const off = { ...ex({}), off: true }, cut = ex({ name: "Slot", distance: 0.5, op: "cut", into: "Foot" });
  const d = (drawn: unknown[], sizes: unknown[] = []) => ({ schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], sizes, drawn }) as unknown as Design;
  const w = walk(d([rect("front"), off, cut])).infos[2]!;
  assert.deepEqual([w.state, w.waitsOn], ["waits", "Foot"]);
  assert.equal(walk(d([rect("front"), ex({ distance: "Depth" })], [{ name: "Depth", value: 1.5 }])).infos[1]!.state, "built");
});

test("checkDrawn refuses an extrude with no sketch, no size, a bad way or op, or a join with nothing to join", () => {
  const no = (list: unknown[], why: RegExp) => assert.throws(() => checkDrawn(list), (e: unknown) => e instanceof Refusal && why.test((e as Error).message), String(why));
  no([ex({})], /no sketch/);
  no([rect("front"), ex({ distance: 0 })], /more than 0/);
  no([rect("front"), ex({ way: "up" })], /"away", "toward" or "both"/);
  no([rect("front"), ex({ op: "add" })], /"new", "join" or "cut"/);
  no([rect("front"), ex({ op: "cut" })], /changes a new extrude before it/);
  no([rect("front"), ex({ into: "Foot" })], /no "into"/);
  no([rect("front"), ex({ dist: 2 })], /no "dist"/);
});

test("on the timeline an extrude waits on a sketch that is off, and builds no part of its own", () => {
  const d = { schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [{ ...rect("front"), off: true }, ex({})] } as unknown as Design;
  assert.equal(walk(d).infos[1]!.state, "waits");
  assert.equal(buildDesign({ ...d, drawn: [rect("front"), ex({})] } as Design).parts.length, 0);
});
