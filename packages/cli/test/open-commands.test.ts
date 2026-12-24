// Step 2.4a: a STEP or a DXF opened into a design by typing it. The files are ones we write ourselves (brep outside-files.ts), and
// everything happens in this test's own temp data folder, with the backup in it too.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Design, DrawnBought, DrawnSketch } from "@gerarden-cad/core";
import { DXF_MOST, initKernel } from "@gerarden-cad/brep";
import { block, noUnit, open as openSkin, stepText } from "../../brep/test/outside-files.ts";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-open-")), data = path.join(root, "data"), theirs = path.join(root, "from the supplier");
fs.mkdirSync(data); fs.mkdirSync(theirs);
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = path.join(root, "backup");
const { run, solvedDrawing } = await import("../src/index.ts");
before(() => initKernel());
after(() => fs.rmSync(root, { recursive: true, force: true }));

const ARGS = ["--by", "Test", "--why", "Step check"];
const blank = async (item: string) => (await run(["new", "blank@1", "--customer", "Shop Stock", "--job", "Opening", "--item", item, ...ARGS])).json.file as string;
const put = (name: string, text: string) => { const f = path.join(theirs, name); fs.writeFileSync(f, text, "latin1"); return f; };
const files = () => (fs.readdirSync(root, { recursive: true }) as string[]).sort().join("\n");
type Opened = { name: string; size: number[]; unit: string; skipped: string[]; weightLb?: number | null; why?: string; notChecked?: string; kept: string; items?: number };
async function done(argv: string[]) {
  const r = await run([...argv, ...ARGS]);
  assert.equal(r.json.ok, true, r.text);
  return { file: r.json.file as string, design: r.json.design as Design, opened: r.json.opened as Opened, text: r.text };
}
async function refused(argv: string[], what: RegExp) {
  const was = files(), r = await run([...argv, ...ARGS]);
  assert.equal(r.json.ok, false, r.text);
  assert.match(r.text, what);
  assert.match(r.text, /Nothing was (written|brought in)\./);
  assert.equal(files(), was, "a refusal wrote something");
}
const near = (got: number[], want: number[]) => got.forEach((n, i) => assert.ok(Math.abs(n - want[i]!) < 0.001, `${got} should be ${want}`));
const dxf = (units: number, ...ents: (string | number)[][]) => [[0, "SECTION", 2, "HEADER", 9, "$INSUNITS", 70, units, 0, "ENDSEC", 0, "SECTION", 2, "ENTITIES"], ...ents.map((e) => [0, ...e]), [0, "ENDSEC", 0, "EOF"]].flat().join("\n");
const PLATE = ["LWPOLYLINE", 8, 0, 90, 4, 70, 1, 10, 0, 20, 0, 10, 101.6, 20, 0, 10, 101.6, 20, 50.8, 10, 0, 20, 50.8];

test("a STEP comes in as a bought part: its size, its unit, what was left out, and its weight typed, worked out or not known", async () => {
  const shape = block(0, 0, 0, 4, 2, 1), from = put("caster.step", await stepText([{ shape }, { shape: openSkin(block(9, 0, 0, 1, 1, 1), "surface") }], "mm")), f = await blank("Three ways");
  const one = await done(["open", f, from]);
  near(one.opened.size, [4, 2, 1]);
  assert.deepEqual([one.opened.name, one.opened.unit, one.opened.skipped, one.opened.weightLb, one.opened.why], ["caster", "mm", ["1 loose surface"], null, "weight not known"]);
  assert.match(one.text, /^Opened "caster\.step" as the bought part "caster": 4 x 2 x 1 in across, deep and high, one solid, drawn in millimetres\.\n {2}Weight not known\. Give weight= .*\n {2}Left out: 1 loose surface\.\n {2}A copy is kept at /);
  const two = await done(["open", one.file, from, "at=0,10,0", "turn=90,0,0", "weight=2.5"]), three = await done(["open", two.file, from, "name=Block", "material=steel"]);
  assert.match(two.text, /2\.5 lb each, as typed/);
  assert.ok(Math.abs(three.opened.weightLb! - 8 * 0.2836) < 0.01, String(three.opened.weightLb));
  const [a, b, c] = three.design.drawn as DrawnBought[], file = { name: "caster.step", sha256: a!.file.sha256 };
  assert.deepEqual([a, b, c], [{ kind: "bought", name: "caster", file }, { kind: "bought", name: "caster 2", file, at: [0, 10, 0], turn: [90, 0, 0], weight: 2.5 }, { kind: "bought", name: "Block", file, material: "steel" }]);
  // One file, one kept copy, however many times it goes in; and one in the backup.
  for (const dir of [data, path.join(root, "backup")]) assert.deepEqual(fs.readdirSync(path.join(dir, "files")), [`${file.sha256}.step`]);
  assert.equal(one.opened.kept, path.join(data, "files", `${file.sha256}.step`));

  // Later: a weight takes the place of a material, and none takes one off.
  const heavier = await done(["bought", three.file, "change", "block", "weight=3", "at=1-1/2,0,0", "name=Foot"]);
  assert.deepEqual(heavier.design.drawn![2], { kind: "bought", name: "Foot", file, weight: 3, at: [1.5, 0, 0] });
  assert.deepEqual((await done(["bought", heavier.file, "change", "Foot", "weight=none", "at=none"])).design.drawn![2], { kind: "bought", name: "Foot", file });
  await refused(["bought", heavier.file, "change", "Wheel", "weight=3"], /There is no bought part called "Wheel"\. They are: caster, caster 2, Foot\./);
  await refused(["bought", heavier.file, "change", "Foot", "weight=3", "material=steel"], /Give weight= or material=, not both/);
});

test("a DXF comes in as a sketch that can be edited, and a plate is made from it", async () => {
  const from = put("bracket.dxf", dxf(0, PLATE, ["CIRCLE", 8, 0, 10, 50.8, 20, 25.4, 40, 12.7], ["TEXT", 1, "Hello"], ["SPLINE", 8, 0], ["SPLINE", 8, 0])), f = await blank("Bracket");
  await refused(["open", f, from], /names no unit, so its size is not known/);
  const one = await done(["open", f, from, "unit=mm", "plane=top", "at=0,0,30"]);
  near(one.opened.size, [4, 2]);
  assert.deepEqual([one.opened.unit, one.opened.items, one.opened.skipped], ["mm", 5, ["1 piece of text", "2 splines"]]);
  const sketch = one.design.drawn![0] as DrawnSketch;
  assert.deepEqual([sketch.plane, sketch.at, sketch.file!.name, sketch.file!.unit, Object.keys(sketch.items).length], ["top", [0, 0, 30], "bracket.dxf", "mm", 5]);
  fs.rmSync(from);
  // Its own points draw it, so a plate is made from it with the file gone, and the hole is made bigger like any other.
  const weight = async (sk: DrawnSketch) => {
    const made = path.join(data, "made v1.json"), typed = { ...one.design, item: "Made", version: "v1", drawn: [sk, { kind: "plate", name: "Plate", stock: "plate 1/4", sketch: "bracket" }] } as Design;
    fs.writeFileSync(made, JSON.stringify({ ...typed, drawn: await solvedDrawing(typed, typed.drawn) })); // what Save writes
    const r = await run(["parts", made]);
    assert.equal(r.json.ok, true, r.text);
    return r.json.weightLb as number;
  };
  const lb = (area: number) => area * 0.25 * 0.2836, bigger = Object.entries(sketch.locks!).find(([, k]) => k.size === "o1")![0];
  assert.ok(Math.abs(await weight(sketch) - lb(8 - Math.PI / 4)) < 0.01);
  assert.ok(Math.abs(await weight({ ...sketch, locks: { ...sketch.locks, [bigger]: { size: "o1", value: 1.5 } } }) - lb(8 - Math.PI * 0.75 ** 2)) < 0.01);
});

test("E35: the biggest DXF a sketch takes can be made into a plate", async () => {
  const across = 20, holes = Math.floor((DXF_MOST.numbers - 8) / 3), from = put("many holes.dxf", dxf(1, ["LWPOLYLINE", 8, 0, 90, 4, 70, 1, 10, 0, 20, 0, 10, 21, 20, 0, 10, 21, 20, 11, 10, 0, 20, 11], ...Array.from({ length: holes }, (_, i) => ["CIRCLE", 8, 0, 10, 1 + i % across, 20, 1 + Math.floor(i / across), 40, 0.25])));
  const one = await done(["open", await blank("Many holes"), from]), made = path.join(data, "many v1.json");
  assert.equal(one.opened.items, holes + 4);
  fs.writeFileSync(made, JSON.stringify({ ...one.design, item: "Many", version: "v1", drawn: [...one.design.drawn!, { kind: "plate", name: "Plate", stock: "plate 1/4", sketch: "many holes" }] }));
  const r = await run(["parts", made]);
  assert.equal(r.json.ok, true, r.text);
  assert.ok(Math.abs((r.json.weightLb as number) - (21 * 11 - holes * Math.PI / 16) * 0.25 * 0.2836) < 0.05, String(r.json.weightLb));
});

test("E38: a refusal writes nothing, not even the kept copy, and the next good file opens", async () => {
  const good = await stepText([{ shape: block(0, 0, 0, 4, 2, 1) }]), f = await blank("Refused"), from = put("good.step", good), was = fs.readFileSync(f, "utf8");
  await refused(["open", f, put("half.step", good.slice(0, good.length / 2))], /"half\.step" is cut off/);
  await refused(["open", f, put("renamed.step", dxf(1, PLATE))], /"renamed\.step" is not a STEP file, whatever its name says/);
  await refused(["open", f, put("renamed.dxf", good)], /"renamed\.dxf" is not a DXF file, whatever its name says/);
  await refused(["open", f, put("empty.step", "")], /"empty\.step" is not a STEP file/);
  await refused(["open", f, put("none.step", noUnit(good))], /names no unit/);
  await refused(["open", f, put("big.dxf", " ".repeat(10_000_001))], /"big\.dxf" is 10\.0 MB, and the most Ivaldi opens is 10 MB/);
  await refused(["open", f, put("part.txt", good)], /"part\.txt" is not a file Ivaldi opens here/);
  await refused(["open", f, path.join(theirs, "missing.step")], /There is no file called/);
  await refused(["open", f, theirs + ".step"], /There is no file called/);
  await refused(["open", f, from, "at=0,0"], /at= is three numbers, X,Y,Z/);
  await refused(["open", f, from, "at=0,0,9999"], /more than 1000 in from the origin/);
  await refused(["open", f, from, "at=0,0,x"], /at= has "x", which is not a number of inches/);
  await refused(["open", f, from, "turn=1,2,500"], /from -360 to 360/);
  await refused(["open", f, from, "weight=0"], /above 0/);
  await refused(["open", f, from, "weight=heavy"], /not a number of pounds/);
  await refused(["open", f, from, "unit=yd"], /unit= is one of "in", "ft", "mm", "cm", "m", not "yd"/);
  await refused(["open", f, from, "stock=x"], /There is no stock= here\. It takes name=, unit=, at=, turn=, weight=, material=\./);
  await refused(["open", f, from, "name=a/b"], /folder path/);
  // Refused at the last moment, once the copy is on the disk: the copy comes off again.
  fs.writeFileSync(path.join(data, "a file"), "");
  await assert.rejects(async () => { const was = files(); try { const r = await run(["open", f, from, "--out", path.join(data, "a file", "x.json"), ...ARGS]); if (r.json.ok === false) throw new Error(r.text); } finally { assert.equal(files(), was); } });
  assert.equal(fs.readFileSync(f, "utf8"), was);
  assert.equal((await done(["open", f, from])).opened.name, "good");
});
