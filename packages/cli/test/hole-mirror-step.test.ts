import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { getOC, importSTEP } from "replicad";
import { boxOf, initKernel, replayDrawn, stepOfBodies, volumeOf } from "@gerarden-cad/brep";
import { SCHEMA, sketchTools as T, walk, type Design } from "@gerarden-cad/core";
import { readStep } from "../../brep/test/step-file.ts";
import { hashOf, jobName, readJournal } from "../../server/src/journal.ts";
import { readDesign, saveVersion } from "../src/index.ts";

test("STEP replay of saved Hole Mirror revisions preserves an equal-volume bore move", async (t) => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-hole-step-"));
  const env = { IVALDI_DATA: data, IVALDI_BACKUP: "off" };
  const previous = Object.keys(env).map(key => [key, process.env[key]] as const);
  Object.assign(process.env, env);
  t.after(() => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    fs.rmSync(data, { recursive: true, force: true });
  });

  const name = "Mirror coupon";
  const source: Design = {
    schema: SCHEMA, customer: "Synthetic", job: "Saved bore move", item: name,
    version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [],
  };
  const front = (label: string) => T.newSketch(label, "front", [0, 0, 0]);
  const profile = T.rectangle(front("Profile"), [0, 0], [8, 7]).sketch;
  const blank = { kind: "extrude", name, sketch: profile.name, distance: 0.75 };
  const seed = T.circle(front("Seed"), [2.25, 1.5], [2.625, 1.5]).sketch;
  const hole = { kind: "hole", name: "Drill", sketch: seed.name, into: name, depth: "through" };
  const save = async (from: Design, drawn: unknown, why: string, first = false) => {
    const result = await saveVersion(from, {}, { by: "Test", why }, { folder: data, first }, drawn);
    assert.equal(result.exit, 0, result.text);
    assert.equal(typeof result.json.file, "string");
    const file = result.json.file as string;
    return { file, design: readDesign(file), bytes: fs.readFileSync(file) };
  };
  const v1 = await save(source, [profile, blank, seed, { ...hole, mirror: { axis: "y", at: 3 } }], "Make a pair of bores", true);
  assert.ok(v1.design.drawn);
  const v2 = await save(v1.design, [...v1.design.drawn.slice(0, -1), { ...hole, mirror: { axis: "y", at: 3.5 } }], "Move the mirror line");
  assert.deepEqual(v2.design, {
    ...v1.design, version: "v2", drawn: [...v1.design.drawn.slice(0, -1), { ...hole, mirror: { axis: "y", at: 3.5 } }],
  });
  const { entries, bad } = readJournal(jobName(source), data);
  assert.deepEqual(bad, []);
  assert.deepEqual(entries.filter(entry => entry.kind === "design").map(entry => {
    const saved = entry.data as { sha256: string; from?: { version: string; sha256: string } };
    return [entry.version, saved.sha256, saved.from];
  }), [
    ["v1", hashOf(v1.design), undefined],
    ["v2", hashOf(v2.design), { version: "v1", sha256: hashOf(v1.design) }],
  ]);

  const mm = 25.4;
  const box = [0, 8, 0, 0.75, 0, 7];
  const volume = 8 * 7 * 0.75 - 2 * Math.PI * 0.375 ** 2 * 0.75;
  const near = (got: number, want: number, label: string, tolerance = 0.001) =>
    assert.ok(Math.abs(got - want) <= tolerance, `${label}: got ${got}, expected ${want}`);
  await initKernel();

  // Reopen through the CLI reader, then use the exact BREP library export.
  // The browser's solids endpoint covers mesh replay and has its own save/edit test.
  async function readBores(file: string) {
    const design = readDesign(file);
    const parts = replayDrawn(walk(design).drawn);
    assert.deepEqual([...parts.keys()], [name]);
    const built = parts.get(name)!;
    assert.deepEqual(built.steps.map(s => [s.feature.sourceName, s.status, s.message]), [
      [name, "ok", undefined], [hole.name, "ok", undefined],
    ]);
    assert.ok(built.body);
    const bytes = await stepOfBodies([{ name, shape: built.body }]).arrayBuffer();
    const step = readStep(new TextDecoder().decode(bytes));
    assert.equal(step.transforms, 0);
    assert.equal(step.products.length, 1);
    const [product] = step.products;
    assert.equal(product!.name, name);
    assert.deepEqual(product!.unit, { name: "INCH", mm });
    product!.box.forEach((value, i) => near(value, box[i]!, `STEP bound ${i}`));

    getOC().Interface_Static.SetCVal("xstep.cascade.unit", "MM");
    const { solids } = await importSTEP(new Blob([bytes]));
    assert.equal(solids.length, 1);
    const solid = solids[0]!;
    boxOf(solid).forEach((value, i) => near(value / mm, box[i]!, `imported bound ${i}`));
    near(volumeOf(solid) / mm ** 3, volume, "imported volume", 1e-6 * volume);
    const centres: number[][] = [];
    for (const face of solid.faces) {
      if (face.geomType === "CYLINDRE") {
        const surface = face.surface;
        const cylinder = surface.wrapped.Cylinder();
        const origin = cylinder.Location();
        const axis = cylinder.Axis();
        const direction = axis.Direction();
        const bounds = face.boundingBox;
        const [[, start], [, end]] = bounds.bounds;
        centres.push([origin.X() / mm, origin.Z() / mm]);
        near(cylinder.Radius() / mm, 0.375, "bore radius");
        near(direction.X(), 0, "bore axis X");
        near(Math.abs(direction.Y()), 1, "bore axis Y");
        near(direction.Z(), 0, "bore axis Z");
        near(start / mm, 0, "front of bore");
        near(end / mm, 0.75, "back of bore");
        bounds.delete();
        direction.delete();
        axis.delete();
        origin.delete();
        cylinder.delete();
        surface.delete();
      }
      face.delete();
    }
    solid.delete();
    built.body.delete();
    assert.equal(centres.length, 2);
    return centres.sort((a, b) => a[1]! - b[1]!);
  }

  const checkCentres = (centres: number[][], reflectedZ: number) => {
    centres.forEach(([x, z], i) => {
      near(x!, 2.25, `bore ${i + 1} X centre`);
      near(z!, i === 0 ? 1.5 : reflectedZ, `bore ${i + 1} Z centre`);
    });
  };
  // The front sketch's vertical coordinate maps to world Z. Reflecting 1.5
  // about the saved Y offsets gives Z = 2 * 3 - 1.5 and Z = 2 * 3.5 - 1.5.
  const before = await readBores(v1.file);
  const after = await readBores(v2.file);
  checkCentres(before, 4.5);
  checkCentres(after, 5.5);
  assert.throws(() => checkCentres(before, 5.5), /bore 2 Z centre/);
  assert.deepEqual(fs.readFileSync(v1.file), v1.bytes);
  assert.deepEqual(fs.readFileSync(v2.file), v2.bytes);
});
