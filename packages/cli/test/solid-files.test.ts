// Step 2.8d: the whole set of shop files, by command, for designs with modelled solids and bought parts. The volumes and weights are
// worked by hand: 6 x 4 x 1 is 24 cu in, at 0.2836 lb a cubic inch 6.81 lb; the 4 x 4 plate in 11 ga (0.1196) is 0.54 lb. The files
// are read back from the folder the command wrote.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sketchTools as T, SCHEMA } from "@gerarden-cad/core";
import { initKernel, stepIn } from "@gerarden-cad/brep";
import { block, stepBytes } from "../../brep/test/outside-files.ts";
import { readStep } from "../../brep/test/step-file.ts";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-solid-files-"));
process.env.IVALDI_DATA = path.join(root, "data");
process.env.IVALDI_BACKUP = "off";
const { run } = await import("../src/index.ts");
const { keep, fingerprint, keptAt } = await import("../../server/src/kept.ts");
before(() => initKernel());
after(() => fs.rmSync(root, { recursive: true, force: true }));

const WHO = ["--by", "Test", "--why", "Solid files"];
const rect = (name: string, at: [number, number, number], w: number, h: number) => {
  const s = structuredClone(T.rectangle(T.newSketch(name, "top", at), [0, 0], [w, h]).sketch);
  Object.assign(s.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: w }, k7: { size: "l2", value: h } });
  return s;
};
const box = (name: string, at: [number, number, number], w: number, h: number, distance: number) => [rect(`${name} sketch`, at, w, h), { kind: "extrude", name, sketch: `${name} sketch`, distance, way: "toward" }];
const PLATE = { kind: "plate", name: "Plate", stock: "sheet 11ga", plane: "top", at: [6, 0, 0.1196], w: 4, h: 4 };
const written = (item: string, drawn: unknown[], version = "v1") => {
  const file = path.join(root, `${item} ${version}.json`);
  fs.writeFileSync(file, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Files", item, version, qty: 1, template: "blank@1", params: {}, overrides: [], drawn }));
  return file;
};
/** Runs ivaldi shop and gives what it said and every file it wrote, by its name in the folder. */
async function shop(file: string) {
  const out = fs.mkdtempSync(path.join(root, "out-"));
  const r = await run(["shop", file, "--drawn", "Test", "--date", "12/25/2026", "--out", out, "--why", "Solid files"]);
  const files = new Map((fs.readdirSync(out, { recursive: true, withFileTypes: true }) as fs.Dirent[]).filter((e) => e.isFile()).map((e) => [e.name, path.join(e.parentPath, e.name)]));
  const at = (end: RegExp) => { const f = [...files].find(([n]) => end.test(n)); assert.ok(f, `${end} in ${[...files.keys()].join(", ")}\n${r.text}`); return f[1]; };
  return { exit: r.exit, text: r.text, names: [...files.keys()], at, read: (end: RegExp) => fs.readFileSync(at(end), "utf8") };
}
const words = (pdf: string) => { const r = spawnSync("python3", [path.join(import.meta.dirname, "../../../tools/pdf_runs.py"), pdf], { encoding: "utf8" }); assert.equal(r.status, 0, r.stderr); return r.stdout; };
/** What a binary STL holds: its volume in cu in and its box in inches, from its own triangles. */
function stl(file: string) {
  const b = fs.readFileSync(file), min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
  let v = 0;
  for (let t = 0; t < b.readUInt32LE(80); t++) {
    const [p, q, r] = [0, 1, 2].map((c) => [0, 1, 2].map((k) => { const x = b.readFloatLE(84 + 50 * t + 12 + 12 * c + 4 * k) / 25.4; min[k] = Math.min(min[k]!, x); max[k] = Math.max(max[k]!, x); return x; })) as [number[], number[], number[]];
    v += (p[0]! * (q[1]! * r[2]! - q[2]! * r[1]!) + p[1]! * (q[2]! * r[0]! - q[0]! * r[2]!) + p[2]! * (q[0]! * r[1]! - q[1]! * r[0]!)) / 6;
  }
  return { volume: v, size: max.map((x, k) => x - min[k]!) };
}
const near = (a: number, b: number, by: number, what: string) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, by hand ${b}`);

test("from nothing: a 4 x 4 plate in 11 ga and a 6 x 4 rectangle pushed out 1 in, then the whole file set", { timeout: 240000 }, async () => {
  const made = await run(["new", "blank@1", "--customer", "Shop Stock", "--job", "Files", "--item", "Foot", ...WHO]);
  const plate = await run(["plate", made.json.file as string, "add", "Plate", "stock=sheet 11ga", "plane=top", "at=6,0,0.1196", "w=4", "h=4", ...WHO]);
  assert.equal(plate.json.ok, true, plate.text);
  // No command draws a sketch yet, so the rectangle and its push go into the file the commands made.
  const file = plate.json.file as string, d = JSON.parse(fs.readFileSync(file, "utf8")) as { drawn: unknown[] };
  assert.equal(d.drawn.length, 1);
  const s = await shop(written("Foot", [...d.drawn, ...box("Block", [0, 0, 0], 6, 4, 1)], "v3"));
  assert.equal(s.exit, 0, s.text);

  const back = (await stepIn(new Blob([fs.readFileSync(s.at(/\.step$/))]))).sort((a, b) => a.volume - b.volume);
  assert.equal(back.length, 2);
  near(back[0]!.volume, 16 * 0.1196, 1e-6, "the plate in the STEP"); // CAD: 11 ga
  near(back[1]!.volume, 24, 1e-6, "the block in the STEP");
  assert.deepEqual(readStep(s.read(/\.step$/)).products.map((p) => p.name).sort(), ["Drawn / Plate 4 x 4", "Modelled / Block"]);
  const solid = stl(s.at(/\.stl$/));
  near(solid.volume, 24 + 16 * 0.1196, 1e-3, "the STL's volume");
  solid.size.forEach((x, k) => near(x, [10, 4, 1][k]!, 1e-4, "the STL's box"));
  assert.match(fs.readFileSync(s.at(/\.glb$/)).toString("latin1"), /"Modelled \/ Block"/);

  const list = s.read(/Cut List\.csv$/);
  assert.match(list, /Block.*6\.81/);
  assert.match(list, /7\.35/); // 6.81 and 0.54
  const set = words(s.at(/Shop Drawing.*\.pdf$/i));
  for (const w of [/Modelled parts, per piece/i, /Block/, /6\.81 lb/, /7\.35 lb/]) assert.match(set, w);

  // One inch steel is on no sheet the laser has, so it says so and never guesses; the plate is still cut.
  assert.equal(s.names.filter((n) => /\.dxf$/.test(n)).length, 1);
  const left = s.read(/^Solids left out\.txt$/);
  assert.doesNotMatch(left, /views|saw list|picture|approval/); // step 2.8f
  assert.match(s.read(/Saw Cut List\.csv$/), /"Steel, 1 x 4".*Block/);
  const signed = words(s.at(/Customer Approval\.pdf$/));
  for (const w of [/Made of 1 steel plate and 1 steel part\./, /Overall 10\\" W x 4\\" D x 1\\" H\./]) assert.match(signed, w);
  assert.match(left, /Foot v3: 1 solid is not in the laser files yet: Block\. Block: .*1 in/);
  for (const line of left.trim().split("\r\n").slice(0, -1)) assert.ok(s.text.includes(line), line);
});

test("a design with no solid says nothing of solids, and its files are the same made twice", { timeout: 240000 }, async () => {
  const file = written("Plain", [PLATE]), [a, b] = [await shop(file), await shop(file)];
  assert.equal(a.exit, 0, a.text);
  assert.doesNotMatch(a.text, /solids? (is|are) not|modelled/i);
  assert.ok(!a.names.includes("Solids left out.txt"));
  assert.doesNotMatch(a.read(/Cut List\.csv$/), /modelled/i);
  assert.deepEqual(a.names, b.names);
});

test("a solid whose step was refused holds the whole set back, by name, with nothing written", { timeout: 240000 }, async () => {
  const s = await shop(written("Stuck", [PLATE, ...box("Block", [0, 0, 0], 6, 4, 1), ...box("Pad", [0, 20, 0], 1, 1, 1), { kind: "combine", name: "Join", into: "Block", tool: "Pad", op: "join" }]));
  assert.equal(s.exit, 2);
  assert.match(s.text, /Stuck v1 is not finished: 1 step is not built\. Nothing was written\.\n {4}"Join" does not build/);
  assert.deepEqual(s.names, []);
});

test("a bought part stands in the 3D files and on the list as bought, with no sheet; with its file gone it is named as missing from them", { timeout: 240000 }, async () => {
  const bytes = await stepBytes([{ shape: block(0, 0, 0, 1, 2, 3) }]);
  keep(bytes, "step");
  const caster = { kind: "bought", name: "Caster", file: { name: "caster.step", sha256: fingerprint(bytes) }, at: [6, 0, 0.1196], weight: 2 };
  const file = written("Rolling", [PLATE, caster]), s = await shop(file);
  assert.equal(s.exit, 0, s.text);
  assert.deepEqual(readStep(s.read(/\.step$/)).products.map((p) => p.name).sort(), ["Bought / Caster", "Drawn / Plate 4 x 4"]);
  near(stl(s.at(/\.stl$/)).volume, 6 + 16 * 0.1196, 1e-3, "the STL's volume");
  assert.match(fs.readFileSync(s.at(/\.glb$/)).toString("latin1"), /"Bought \/ Caster"/);
  assert.match(s.read(/Cut List\.csv$/), /Caster/);
  assert.doesNotMatch(words(s.at(/Shop Drawing.*\.pdf$/i)), /modelled parts/i);
  assert.equal(s.names.filter((n) => /\.dxf$/.test(n)).length, 1);

  fs.rmSync(keptAt(caster.file.sha256, "step"));
  const gone = await shop(file);
  assert.equal(gone.exit, 0, gone.text);
  assert.match(gone.read(/^Solids left out\.txt$/), /1 solid is not in the STEP, GLB, STL, drawings and pictures yet: Caster\. Caster: .*is not on this computer/);
  assert.deepEqual(readStep(gone.read(/\.step$/)).products.map((p) => p.name), ["Drawn / Plate 4 x 4"]);
  assert.match(words(gone.at(/Shop Drawing.*\.pdf$/i)), /1 solid is not in this drawing set yet: Caster\./);
  assert.match(words(gone.at(/Customer Approval\.pdf$/)), /1 part of this design is not shown here yet\./);
});

test("a solid added to a template's piece is in its views and on the saw list, and what still leaves it out is named with why, in the run and in the folder", { timeout: 240000 }, async () => {
  const file = path.join(root, "Bed v1.json");
  fs.writeFileSync(file, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Files", item: "Bed", version: "v1", qty: 1, template: "table.leg@1", params: { kind: "coffee" }, overrides: [], drawn: box("Block", [3, 1, 5], 3, 2, 1) }));
  const s = await shop(file);
  for (const said of [s.text, s.read(/^Solids left out\.txt$/)]) {
    assert.match(said, /Bed v1: 1 solid is not in the laser files yet: Block\. Block: it is 1 in thick, and no sheet on the laser list is\./);
    assert.doesNotMatch(said, /not in the (views|saw list)/);
  }
  assert.match(s.read(/Saw Cut List\.csv$/), /"Steel, 1 x 2".*Block/);
});
