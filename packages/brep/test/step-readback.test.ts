// The STEP export checked against the model it came from (WORKLIST: "check the STEP against the source model"), on one
// design of every house template that builds parts. Read two ways: by our own reader (step-file.ts, no OCCT), which sees
// what Fusion is told (each product's name, its length unit, its box), and by OCCT reading the file afresh in
// millimetres, as a program that does not share our kernel's settings would, for each solid's volume and box.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { exportSTEP, getOC, importSTEP } from "replicad";
import { bar, bedPlatform, buildDesign, cabinet, consoleCase, tableConference, tableLeg, worldBox, type Part } from "@gerarden-cad/core";
import { isSolid } from "@gerarden-cad/geom";
import { boxOf, initKernel, solids, step, volumeOf } from "../src/index.ts";
import { readStep } from "./step-file.ts";
import { CLIENT_A } from "../../core/test/client-a-cabinets.ts";
import { CLIENT_C } from "../../core/test/client-c-bar.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const json = (f: string) => JSON.parse(fs.readFileSync(path.join(ROOT, f), "utf8"));
const MM = 25.4; // an inch, by definition

/** One design of each template that builds parts (blank@1 starts empty; wall panels are drawn, not exported). */
const DESIGNS: [string, () => Part[]][] = [
  ["bed.picket@1, Codey's king v1 r2", () => buildDesign(json("goldens/beds/codey-king-v1r2.design.json")).parts],
  ["bed.platform@1, cal-king", () => bedPlatform.build({ size: "cal-king", finish: "black-matte" }).parts],
  ["case.console@1, Client D v3 r7", () => consoleCase.build(json("goldens/consoles/client-d-v3r7.case.json").params).parts],
  ["case.cabinet@1, Client A tower", () => cabinet.build(structuredClone(CLIENT_A.tower) as Record<string, unknown>).parts],
  ["case.bar@1, Client C v8", () => bar.build(CLIENT_C as Record<string, unknown>).parts],
  ["table.conference@1, house defaults", () => tableConference.build({ finish: "black-matte" }).parts],
  ["table.leg@1, house defaults", () => tableLeg.build({}).parts],
];

/** Reads a STEP as a fresh program would: OCCT's own default unit, millimetres, whatever our export set before. */
async function readFresh(text: string) {
  getOC().Interface_Static.SetCVal("xstep.cascade.unit", "MM");
  return (await importSTEP(new Blob([text]))).solids;
}

before(() => initKernel());

// First in the file: it starts from a kernel no STEP has touched, as the app and the command do.
test("a STEP export leaves the kernel reading in millimetres, OCCT's own unit: a later STEP read is not quietly in inches", async () => {
  const oc = getOC();
  const built = solids(tableLeg.build({}).parts).slice(0, 1);
  const text = await step(built).text();
  assert.equal(oc.Interface_Static.CVal("xstep.cascade.unit"), "MM", "the export put the kernel's unit back");
  const [s] = (await importSTEP(new Blob([text]))).solids;
  const w = worldBox(built[0]!.part);
  boxOf(s!).forEach((v, k) => assert.ok(Math.abs(v - w[k]! * MM) <= 0.001, `read ${boxOf(s!)} against ${w} x 25.4`));
});

for (const [name, make] of DESIGNS) {
  test(`${name}: the STEP holds every part, named, in inches, where the model has it, with the model's steel and wood`, async () => {
    const parts = make();
    const built = solids(parts);
    assert.ok(built.length > 0);
    assert.equal(built.length, parts.filter(isSolid).length);
    const text = await step(built).text();

    // What Fusion is told: one product per part, by its name, its geometry in inches, its box where the model puts it.
    const file = readStep(text);
    assert.equal(file.transforms, 0, "no assembly placements: each part's points are its place in the room");
    assert.equal(file.products.length, built.length, "one product per part, and no bought item");
    file.products.forEach((p, i) => {
      const part = built[i]!.part;
      assert.equal(p.name, `${part.assembly} / ${part.name}`);
      assert.deepEqual(p.unit, { name: "INCH", mm: MM }, `${p.name}: unit`);
      const w = worldBox(part);
      p.box.forEach((v, k) => assert.ok(Math.abs(v - w[k]!) <= 0.001, `${p.name}: box ${p.box} against the model's ${w} (limit 0.001)`));
    });

    // Read afresh in millimetres: the same solids, the same volume and box, scaled by exactly 25.4.
    const back = await readFresh(text);
    assert.equal(back.length, built.length);
    back.forEach((s, i) => {
      const { part, shape } = built[i]!;
      const want = volumeOf(shape), got = volumeOf(s) / MM ** 3;
      assert.ok(Math.abs(got - want) <= 1e-6 * want, `${part.name}: read back ${got} in3, wrote ${want} in3`);
      const w = worldBox(part), b = boxOf(s).map((x) => x / MM);
      b.forEach((v, k) => assert.ok(Math.abs(v - w[k]!) <= 0.001, `${part.name}: read back box ${b} against ${w}`));
    });
  });
}

test("the reader is not fooled: a STEP written in millimetres reads as millimetres, 25.4 times the inches", async () => {
  const built = solids(tableLeg.build({}).parts).slice(0, 1);
  const text = await exportSTEP([{ shape: built[0]!.shape, name: "probe" }], { unit: "mm", modelUnit: "inch" }).text();
  const [p] = readStep(text).products;
  assert.deepEqual(p!.unit, { name: "MILLIMETRE", mm: 1 });
  const w = worldBox(built[0]!.part);
  p!.box.forEach((v, k) => assert.ok(Math.abs(v - w[k]! * MM) <= 0.001, `box ${p!.box} against ${w} x 25.4`));
});

