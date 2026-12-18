import { before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildDesign, checkDesign, checkDrawn, rollBack, SCHEMA, sketchTools as T, walk, type DrawnStep } from "@gerarden-cad/core";
import { extrudeFeatures, initKernel, replay, volumeOf } from "../src/index.ts";

before(() => initKernel());

const profile = T.rectangle(T.newSketch("Profile", "top", [0, 0, 0]), [0, 0], [2, 3]).sketch;
const block = { kind: "extrude", name: "Block", sketch: profile.name, distance: 4 } as const;
const other = { ...block, name: "Other", distance: 2 };
const base = [profile, block, other];
const edges = { straightAxis: "Z" } as const;
const fillet = { kind: "fillet", name: "Round", into: block.name, edges, r: 0.5 } as const;
const chamfer = { kind: "chamfer", name: "Bevel", into: block.name, edges, d: 0.5 } as const;
const design = (drawn: DrawnStep[]) => ({
  schema: SCHEMA, customer: "Synthetic", job: "Replay", item: "Box", version: "1", template: "blank@1",
  params: {}, overrides: [], qty: 1, drawn,
});
const close = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 1e-6, `expected ${expected}, got ${actual}`);

for (const [step, expected] of [[fillet, 20 + Math.PI], [chamfer, 22]] as const) {
  test(`saved drawn ${step.kind} replays on its own body and makes no stock part`, () => {
    const input = checkDesign(design([...base, step]));
    const dir = mkdtempSync(join(tmpdir(), "drawn-box-edges-"));
    try {
      const file = join(dir, "design.json");
      writeFileSync(file, JSON.stringify(input));
      const read = checkDesign(JSON.parse(readFileSync(file, "utf8")));
      assert.deepEqual(read, input);
      assert.deepEqual(buildDesign(read).parts, []);
      const features = extrudeFeatures(walk(read).drawn);
      const rounded = replay(features.Block!);
      assert.deepEqual(rounded.steps.map(({ status }) => status), ["ok", "ok"]);
      close(volumeOf(rounded.body!), expected);
      close(volumeOf(replay(features.Other!).body!), 12);
      close(volumeOf(replay(features.Block!, { upTo: 0 }).body!), 24);
      assert.equal(extrudeFeatures(walk(rollBack(read, base.length)).drawn).Block!.length, 1);
      assert.equal(extrudeFeatures(checkDrawn([...base, { ...step, off: true }])).Block!.length, 1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test(`drawn ${step.kind} requires a strict group, size and earlier active new target`, () => {
    const size = step.kind === "fillet" ? "r" : "d";
    for (const value of [undefined, NaN, Infinity, 0, -1, 1001, "1/2"]) {
      assert.throws(() => checkDrawn([...base, { ...step, [size]: value }]), /more than 0 and at most/);
    }
    for (const value of [undefined, "all", { dir: "Z" }, { straightAxis: "z" }, { ...edges, dir: "Z" }]) {
      assert.throws(() => checkDrawn([...base, { ...step, edges: value }]), /straightAxis|dir/);
    }
    for (const into of [undefined, "", "block", ["Block"], profile.name, "Missing"]) {
      assert.throws(() => checkDrawn([...base, { ...step, into }]), /earlier new extrude or revolve/);
    }
    assert.throws(() => checkDrawn([profile, step, block]), /earlier new extrude or revolve/);
    const join = { ...other, op: "join", into: block.name } as const;
    assert.throws(() => checkDrawn([profile, block, join, { ...step, into: join.name }]), /earlier new extrude or revolve/);
    assert.throws(() => checkDrawn([...base, { ...step, name: "block" }]), /give each its own name/);
    const off = { ...block, off: true };
    assert.throws(() => checkDrawn([profile, off, other, step]), /target "Block" is turned off/);
    const suppressed = walk(checkDesign(design([profile, off, other, step]), true));
    assert.equal(suppressed.infos.at(-1)?.state, "waits");
    assert.equal(suppressed.infos.at(-1)?.waitsOn, block.name);
    assert.deepEqual(Object.keys(extrudeFeatures(suppressed.drawn)), [other.name]);
    const missing = walk(checkDesign(design([profile, other, step]), true));
    assert.equal(missing.infos.at(-1)?.state, "broken");
    assert.match(missing.infos.at(-1)?.why ?? "", /earlier new extrude or revolve/);
    assert.deepEqual(Object.keys(extrudeFeatures(missing.drawn)), [other.name]);
  });

  test(`drawn ${step.kind} failures preserve the last good body and skip its later features`, () => {
    const rotated = {
      ...profile,
      points: Object.fromEntries(Object.entries(profile.points).map(([id, [x, y]]) => [id, [x - y, x + y]])),
    };
    const circle = T.circle(T.newSketch(profile.name, "top", [0, 0, 0]), [0, 0], [1, 0]).sketch;
    const big = step.kind === "fillet" ? { ...step, r: 1.01 } : { ...step, d: 1.01 };
    const cases = [
      [profile, big, /smaller size/i, 24],
      [rotated, { ...step, edges: { straightAxis: "X" } }, /no eligible straight edges parallel to X/i, 48],
      [circle, step, /rectangular box/i, 4 * Math.PI],
    ] as const;
    for (const [sketch, failing, message, volume] of cases) {
      const features = extrudeFeatures(checkDrawn([sketch, block, failing, other, { ...step, name: "Later" }]));
      const result = replay(features.Block!);
      assert.deepEqual(result.steps.map(({ status }) => status), ["ok", "broken", "skipped"]);
      assert.match(result.steps[1]!.message!, message);
      close(volumeOf(result.body!), volume);
      const independent = replay(features.Other!);
      assert.deepEqual(independent.steps.map(({ status }) => status), ["ok"]);
      close(volumeOf(independent.body!), volume / 2);
    }
  });
}
