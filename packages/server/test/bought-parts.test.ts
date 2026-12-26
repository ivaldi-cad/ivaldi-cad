// Step 2.4a: a part from a supplier's STEP file in a whole design: its real shape in the checks, one bought line on the cut list, its
// weight typed, worked out or not known, and a kept copy that is missing or was changed. The files are ones we write ourselves
// (brep outside-files.ts), and the numbers are worked by hand: a 2-1/2 in round bar through a 2 in hole 1 in deep shares
// pi / 4 x (2.5 squared - 2 squared) = 1.76715 cu in with what is round it.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { buildDesign, cutList, SCHEMA, sketchTools as T, stockWeight, v, type Design, type DrawnBought } from "@gerarden-cad/core";
import { initKernel, runFeatures } from "@gerarden-cad/brep";
import type { Check } from "@gerarden-cad/geom";
import { priceDesign } from "@gerarden-cad/pricing";
import { barSeamOff, bothWays, bytesOf, cornerOff, holeSeamOff, plain } from "../../brep/test/moved-corners.ts";
import { block, open, stepBytes, stepText, UP, type Bodies } from "../../brep/test/outside-files.ts";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-bought-")), data = path.join(root, "data");
fs.mkdirSync(data);
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { solidsLeftOut, solidsOf } = await import("../src/solids.ts");
const { keep, fingerprint, keptAt } = await import("../src/kept.ts");
const { boughtShapes, readAll, whileInHand } = await import("../src/bought.ts");
const { run } = await import("@gerarden-cad/cli");
before(() => initKernel());
after(() => fs.rmSync(root, { recursive: true, force: true }));

type Vec = [number, number, number];
const design = (drawn: unknown[], more: object = {}) => ({ schema: SCHEMA, customer: "Shop Stock", job: "Bought parts", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn, ...more }) as unknown as Design;
/** A STEP of these bodies in inches, its copy kept, and the step that names it. */
async function bought(name: string, bodies: Bodies, more: Partial<DrawnBought> = {}, file = "caster.step"): Promise<DrawnBought> {
  return kept(name, await stepBytes(bodies), more, file);
}
function kept(name: string, bytes: Uint8Array, more: Partial<DrawnBought> = {}, file = "caster.step"): DrawnBought {
  keep(bytes, "step");
  return { kind: "bought", name, file: { name: file, sha256: fingerprint(bytes) }, ...more };
}
/** 4 x 4 x 1 with a 2 in hole through its middle: 16 - pi cu in. */
const collar = () => runFeatures([{ op: "extrude", plane: UP, region: { outer: { rect: [0, 0, 4, 4] }, holes: [{ circle: { x: 2, y: 2, r: 1 } }] }, depth: 1, mode: "new" }]);
const COLLAR = 16 - Math.PI;
const bar = (name: string, at: Vec, long: number, d: number) => {
  const { sketch } = T.circle(T.newSketch(`${name} end`, "top", at), [0, 0], [d / 2, 0]);
  sketch.locks = { k1: { fixed: "p1" }, k2: { size: "o1", value: d } };
  return [sketch, { kind: "extrude", name, sketch: sketch.name, distance: long, way: "toward" }];
};
/** A 1/4 in plate, its top face at z. */
const plate = (name: string, x: number, z: number, w = 4) => ({ kind: "plate", name, stock: "plate 1/4", plane: "top", at: [x, 0, z], w, h: 4 });
const OVERLAP = "No two parts overlap", FLOATS = "Nothing floats", SOUND = "Every solid is sound";
async function look(d: Design) {
  const { checks, solids } = await solidsOf({ design: d });
  const row = (name: string): Check => { const c = checks?.find((x) => x.name === name); assert.ok(c, `a row for ${name}`); return c; };
  return { solids, checks, row, says: (name: string) => [row(name).state, ...(row(name).parts ?? [])] };
}
const write = (d: Design) => { const f = path.join(data, `${d.item} v1.json`); fs.writeFileSync(f, JSON.stringify(d)); return f; };
const ask = async (what: string, file: string) => { const r = await run([what, file]); return { ...r, json: r.json as Record<string, any> }; };
const command = (what: string, d: Design) => ask(what, write(d));

test("a bought part is checked on its real shape, not its box: a bar through its hole is clear of it, a thicker one shares 1.76715 cu in", async () => {
  const part = await bought("Collar", [{ shape: collar() }]);
  const clear = await look(design([part, ...bar("Pin", [2, 2, 0], 3, 1)]));
  assert.deepEqual(clear.says(OVERLAP), ["PASS"]);
  assert.equal(clear.says(FLOATS)[0], "FAIL"); // the bar touches nothing
  const into = await look(design([part, ...bar("Pin", [2, 2, 0], 3, 2.5)]));
  assert.equal(into.says(OVERLAP)[0], "FAIL");
  assert.match(into.row(OVERLAP).parts!.join(), /(Pin x Collar|Collar x Pin) \(they share 1\.76715 in3\)/);
  // In the middle of its own box, where there is only air.
  assert.equal((await look(design([part, plate("Shelf", 0, 1.25)]))).says(FLOATS)[0], "PASS");
  assert.match((await look(design([part, plate("Shelf", 0, 1.26)]))).says(FLOATS).join(), /FAIL,.*(Shelf|Collar)/);
  assert.match((await look(design([part, plate("Shelf", 0, 1)]))).row(OVERLAP).parts!.join(), /Collar.*Shelf.*\(they share 3\.2146\d in3\)/); // 1/4 in of it, less the hole
});

test("the bodies of one bought part are never tried against each other, and what stands on either is held by the part", async () => {
  const two = await bought("Caster", [{ shape: block(0, 0, 0, 4, 4, 2) }, { shape: block(3, 0, 0, 4, 4, 2) }]); // they share 1 x 4 x 2
  const { says, solids } = await look(design([two, plate("Left", 0, 2.25, 2), plate("Right", 5, 2.25, 2)]));
  assert.deepEqual([says(OVERLAP), says(FLOATS), says(SOUND)], [["PASS"], ["PASS"], ["PASS"]]);
  assert.deepEqual(solids.map((s) => [s.name, s.notChecked, s.box.map((x) => Math.round(x * 1e6) / 1e6 + 0)]), [["Caster", undefined, [0, 7, 0, 4, 0, 2]]]);
  // Two of them side by side do clash, and are one pair, however many bodies each has.
  const beside = await look(design([two, { ...two, name: "Caster 2", at: [6, 0, 0] }]));
  assert.deepEqual(beside.says(OVERLAP).map((s) => s.replace(/x Caster 2|2 x Caster/, "and the other")), ["FAIL", "Caster and the other (they share 8.00000 in3)"]);
});

test("E04: a bad surface in a supplier's file reads as not checked, with the reason, and never as a pass", async () => {
  const part = await bought("Caster", [{ shape: open(block(0, 0, 0, 4, 4, 2), "solid") }], { material: "steel" });
  const d = design([part, plate("Shelf", 0, 2.25), ...bar("Post", [2, 2, 2.25], 3, 1)]), { solids, row, checks } = await look(d);
  assert.equal(solids.find((s) => s.name === "Caster")!.notChecked, "its surface is open");
  assert.match(row(OVERLAP).measured, /1 solid not checked yet \(Caster\)/);
  assert.match(row(SOUND).measured, /^1 of 1 modelled solids are one closed, sound solid; 1 solid not checked yet \(Caster\)$/); // the bar, and not the caster
  assert.equal(checks!.some((c) => c.state === "FAIL"), false);
  const r = await command("check", d);
  assert.deepEqual([r.exit, r.json.result, r.json.notChecked, r.json.whyNotChecked], [1, "incomplete", ["Caster"], { Caster: "its surface is open" }]);
  assert.match(r.text, /NOT ALL CHECKED: 1 solid not checked yet \(Caster: its surface is open\)/);
  // Its volume cannot be trusted, so no weight is worked out from it.
  assert.match(r.text, /1 bought part not weighed \(Caster: weight not known: its surface is open\)/);
  // A solid beside it cannot be told about either.
  assert.match((await look(design([part, ...bar("Post", [2, 2, 2], 3, 1)]))).solids.find((s) => s.name === "Post")!.notChecked!, /^the modeller cannot tell how it meets Caster$/);
});

const OFF = "its corners and edges do not lie on its faces";
/** 6 x 4 x 1, its corner at 0, 0, 0, with a 1/2 in hole down through it at 1, 1. */
const drilled = () => runFeatures([{ op: "extrude", plane: UP, region: { outer: { rect: [0, 0, 6, 4] }, holes: [{ circle: { x: 1, y: 1, r: 0.25 } }] }, depth: 1, mode: "new" }]);

test("E04: a supplier's file with a corner, the seam of a hole or the seam of a round bar 1/2 in off its faces reads as not checked, with the reason: no weight, and never a pass", async () => {
  // The first is a 4 x 4 x 2 block, 32 cu in: it was taken for 32 x 0.2836 = 9.08 lb of steel.
  for (const [what, text] of [["a corner", cornerOff(await plain())], ["a hole", await holeSeamOff(drilled())], ["a round bar", await barSeamOff()]] as const) {
    const part = kept("Caster", bytesOf(text), { material: "steel" }), d = design([part], { item: `Off ${what}` }), { solids: [s], checks } = await look(d);
    assert.deepEqual([s!.notChecked, s!.weightLb, s!.why, s!.volume, s!.unbuilt], [OFF, null, `weight not known: ${OFF}`, 0, undefined], what);
    assert.ok(s!.mesh.indices.length, `${what}: it still shows`);
    // The rows that are of the solids each say it was not looked at, and the one on sound solids does not come.
    for (const name of [OVERLAP, FLOATS]) assert.match(checks!.find((c) => c.name === name)!.measured, /1 solid not checked yet \(Caster\)/, `${what}: ${name}`);
    assert.equal(checks!.some((c) => c.name === SOUND), false);
    // Written once, and the same bytes after each command.
    const file = write(d), was = fs.readFileSync(file), asked = async (what: string) => { const r = await ask(what, file); assert.ok(fs.readFileSync(file).equals(was), `${what} changed the saved design`); return r; };
    const r = await asked("check");
    assert.deepEqual([r.exit, r.json.result, r.json.notChecked, r.json.whyNotChecked], [1, "incomplete", ["Caster"], { Caster: OFF }], what);
    assert.match(r.text, new RegExp(`NOT ALL CHECKED: 1 solid not checked yet \\(Caster: ${OFF}\\)`));
    const list = await asked("parts"), cut = await asked("cutlist");
    assert.match(list.text, new RegExp(`bought Caster .*not weighed \\(weight not known: ${OFF}\\)`));
    assert.match(cut.text, /caster\.step, steel, weight not known/);
    assert.deepEqual([cut.json.cutList.weightLb, cut.json.cutList.notWeighed], [null, [{ name: "Caster", why: `weight not known: ${OFF}` }]]);
  }
});

test("E04: opened by the command, a file with a corner off its faces says so at once, and one 0.009 in off does not", async () => {
  const who = ["--by", "Test", "--why", "Step check"], opened = async (name: string, text: string) => {
    const from = path.join(root, `${name}.step`);
    fs.writeFileSync(from, text, "latin1");
    const blank = await run(["new", "blank@1", "--customer", "Shop Stock", "--job", "Bought parts", "--item", name, ...who]), r = await run(["open", blank.json.file as string, from, "material=steel", ...who]);
    assert.equal(r.json.ok, true, r.text);
    return { text: r.text, ...(r.json.opened as { notChecked?: string; weightLb: number | null }) };
  };
  const off = await opened("Off", cornerOff(await plain()));
  assert.deepEqual([off.notChecked, off.weightLb], [OFF, null]);
  assert.match(off.text, new RegExp(`Not checked: ${OFF}\\. Ask the supplier for a sound one\\.\n +Weight not known: ${OFF}\\.`));
  assert.doesNotMatch(off.text, /\d lb/);
  const near = await opened("Near", cornerOff(await plain(), 0.009));
  assert.equal(near.notChecked, undefined);
  assert.ok(Math.abs(near.weightLb! - 32 * v("STEEL_DENSITY")) <= 0.072 * v("STEEL_DENSITY"), String(near.weightLb)); // its 4 x 2 side moved 0.009 at most
});

test("corners 0.003 in off, one each way, and a sound part 140000.007 in away: checked, and weighed as the plain block", async () => {
  const far = await stepText([{ shape: block(0, 0, 0, 4, 4, 2).translate(140000.007, 0, 0) }]);
  for (const [what, text, by] of [["one each way", await bothWays(), 0.024], ["far", far, 1e-5]] as const) { // the 4 x 2 side moved 0.003 at most is 0.024 cu in
    const { solids: [s], says } = await look(design([kept("Caster", bytesOf(text), { material: "steel" })]));
    assert.deepEqual([s!.notChecked, s!.why, says(SOUND)], [undefined, undefined, ["PASS"]], what);
    assert.ok(Math.abs(s!.weightLb! / v("STEEL_DENSITY") - 32) <= by, `${what}: ${s!.weightLb} lb`);
  }
});

test("on the cut list it is a bought line with its count: one line for two alike, two for two weights, never cut, never a laser part", async (t) => {
  const part = await bought("Caster 1", [{ shape: collar() }], { weight: 2.5 }), at = (x: number): { at: Vec } => ({ at: [x, 0, 0] });
  const all = [part, { ...part, name: "Caster 2", ...at(5) }, { ...part, name: "Caster 3", ...at(10), weight: 3 }, { ...part, name: "Caster 4", ...at(15), weight: undefined, material: "steel" }, { ...part, name: "Caster 5", ...at(20), weight: undefined }];
  const d = JSON.parse(JSON.stringify(design([...all, plate("Shelf", 0, 1.25, 24)]))) as Design;
  assert.deepEqual(await solidsLeftOut(d), [], "it is bought, so the shop files leave nothing out");
  const parts = buildDesign(d).parts, cut = cutList(parts), steel = COLLAR * v("STEEL_DENSITY"), shelf = 24 * 4 * 0.25 * v("STEEL_DENSITY");
  assert.deepEqual(cut.hardware.map((l) => [l.qty, l.item, l.where]), [
    [2, "caster.step, 2.5 lb each", "Caster 1, Caster 2"], [1, "caster.step, 3 lb each", "Caster 3"],
    [1, `caster.step, steel, ${Math.round(steel * 1e4) / 1e4} lb each`, "Caster 4"], [1, "caster.step, weight not known", "Caster 5"]]);
  assert.deepEqual([cut.laser.length, cut.laser[0]!.where, cut.steel, cut.wood], [1, "Shelf", [], []]);
  assert.ok(Math.abs(cut.weightLb - (2.5 + 2.5 + 3 + steel + shelf)) < 1e-6, String(cut.weightLb));
  assert.ok(Math.abs(stockWeight(cut) - shelf) < 1e-9, "the shop's own weight is what it cuts");
  const r = await command("cutlist", d);
  assert.match(r.text, /Hardware\n.*\n +2 +caster\.step, 2\.5 lb each .* Caster 1, Caster 2\n/);
  assert.doesNotMatch(r.text, /Modelled solids/);
  assert.match(r.text, new RegExp(`Weight: ${cut.weightLb.toFixed(2)} lb for the parts that are weighed, 1 bought part not weighed \\(Caster 5: weight not known\\), steel, wood and parts from a supplier's file only$`));
  assert.deepEqual([r.json.cutList.weightLb, r.json.cutList.notWeighed], [null, [{ name: "Caster 5", why: "weight not known" }]]);
  const list = await command("parts", d);
  assert.equal(list.json.count, 6);
  assert.match(list.text, /bought Caster 1 +4 x 4 x 1 caster\.step, 2\.50 lb\n/);
  assert.match(list.text, /bought Caster 5 +4 x 4 x 1 caster\.step, not weighed \(weight not known\)$/);
  // No price is guessed for it: the price says it is not in it. The rates are private, so this one stands in for them.
  const { existsSync, readFileSync } = fs, rates = (f: unknown) => /pricing.rates\.json$/.test(String(f));
  t.mock.method(fs, "existsSync", (f: fs.PathLike) => rates(f) || existsSync(f));
  t.mock.method(fs, "readFileSync", ((f: fs.PathLike, o: "utf8") => (rates(f) ? '{"rates":{}}' : readFileSync(f, o))) as typeof fs.readFileSync);
  assert.match((await command("price", d)).text, /INCOMPLETE: 5 solids are not in this price yet: Caster 1, .* So there is no total, no price and no margin\./);
});

test("a price asked for without the command names a bought part as not priced too, and gives no total while one is left out", async () => {
  const one = { value: 1, unit: "x", date: "2026-12-24", source: "a stand-in for the test", placeholder: true }; // every rate it needs is there, so only the part is missing
  const p = priceDesign(design([await bought("Caster", [{ shape: collar() }])]), { rates: { "hours blank@1": one, "labour cost": one, "labour sell": one } });
  assert.deepEqual([p.missing, p.notPriced, p.complete, p.price, p.margin, p.total], [[], ["Caster"], false, null, null, null]);
});

test("a save that is refused does not take the file from another save that still has it in hand", async () => {
  const bytes = await stepBytes([{ shape: block(0, 0, 0, 1, 2, 3) }]), part: DrawnBought = { kind: "bought", name: "Foot", file: { name: "foot.step", sha256: fingerprint(bytes) } };
  const seen = async () => { const read = (await readAll([part])).get("Foot")!; return read instanceof Error ? read.message : read.bodies.length; };
  assert.equal(await whileInHand(bytes, async () => {
    await assert.rejects(whileInHand(bytes, async () => { throw new Error("refused"); }), /refused/);
    return seen();
  }), 1);
  assert.match(String(await seen()), /is not on this computer/, "and once both are done nobody has it");
});

test("a design moved to a computer without the kept copy, or with a changed one, says which file is missing and shows the rest; with it back, it is whole again", async () => {
  const part = await bought("Caster", [{ shape: collar() }], { material: "steel" }, "wheel.step"), d = design([{ ...part, at: [0, 0, 0.25] }, plate("Shelf", 0, 0.25)], { item: "Moved" });
  const file = keptAt(part.file.sha256, "step"), copy = fs.readFileSync(file), saved = write(d), was = fs.readFileSync(saved, "utf8"), whole = await ask("check", saved);
  assert.deepEqual([whole.exit, whole.json.result], [0, "pass"], whole.text);
  for (const [why, spoil] of [["is not on this computer", () => fs.rmSync(file)], ["was changed after it was kept, so it is not used", () => fs.writeFileSync(file, "another part")]] as const) {
    spoil();
    const r = await ask("check", saved), words = `the kept copy of "wheel.step" ${why}`;
    assert.deepEqual([r.exit, r.json.result, r.json.notChecked, r.json.parts], [1, "incomplete", ["Caster"], 2], "what was found with the copy there does not stand");
    assert.ok(r.json.whyNotChecked.Caster.startsWith(words), r.json.whyNotChecked.Caster);
    assert.match(r.text, new RegExp(`Caster: weight not known: ${words}`));
    const { solids, row } = await look(d), [caster] = solids;
    assert.deepEqual([caster!.name, caster!.mesh.indices.length, caster!.weightLb, caster!.unbuilt?.startsWith(words)], ["Caster", 0, null, true]);
    assert.match(row(FLOATS).measured, /1 solid not checked yet \(Caster\)/);
    const list = await ask("cutlist", saved);
    assert.equal(list.json.ok, true);
    assert.match(list.text, /wheel\.step, steel, weight not known/);
    assert.match(list.text, /Laser\n/);
    // A weight that was typed is still what one weighs.
    assert.equal((await command("parts", design([{ ...part, material: undefined, weight: 2 }], { item: "Typed" }))).json.weightLb, 2);
  }
  assert.equal(fs.readFileSync(saved, "utf8"), was, "the design is not changed");
  // The copy goes while the files of the design are being read: what was read of it is not used.
  fs.writeFileSync(file, copy);
  const read = (await readAll([part])).get("Caster")!;
  assert.equal(boughtShapes(part, read).shapes.length, 1);
  fs.rmSync(file);
  assert.throws(() => boughtShapes(part, read), /the kept copy of "wheel\.step" is not on this computer/);
  fs.writeFileSync(file, copy);
  assert.equal((await ask("check", saved)).json.result, "pass");
});

test("E35: 1005 faces in one body, or 15 s of checking, and a bought part is left out of the checks by name instead of holding the program up", async (t) => {
  // A comb with 500 teeth, each a flat and a slope, is quick to make and slow to try against anything.
  const teeth = Array.from({ length: 500 }, (_, i): [number, number][] => [[i / 50, 0], [(i + 0.5) / 50, 0.01]]).flat();
  const comb = runFeatures([{ op: "extrude", plane: UP, region: { outer: { polygon: [...teeth, [10, 0], [10, 2], [0, 2]] } }, depth: 1, mode: "new" }]);
  assert.equal(comb.faces.length, 1005);
  const part = await bought("Comb", [{ shape: comb }]), shelf = plate("Shelf", 0, 1.25), post = bar("Post", [2, 1, 1], 3, 1);
  const many = await look(design([part, shelf, ...post]));
  assert.deepEqual(many.solids.map((s) => s.notChecked).sort(), ["trying it against Comb takes too long: Comb has 1005 faces, and the most is 1000", "trying it against Post takes too long: it has 1005 faces, and the most is 1000"]);
  assert.equal((await look(design([{ ...part, at: [0, 20, 0] }, shelf]))).solids[0]!.notChecked, undefined, "far from everything there is nothing to try it against");

  // The clock jumps 16 s on between two looks at it: what was not tried yet is named, and asked again it goes on from there.
  const two = await bought("Caster", [{ shape: block(0, 0, 0, 4, 4, 2) }]), d = design([two, plate("Left", 0, 2.25, 2), plate("Right", 2, 2.25, 2)]);
  const { now } = performance;
  let looks = 0;
  const clock = t.mock.method(performance, "now", () => now.call(performance) + (looks++ > 1 ? 16_000 : 0));
  const slow = await look(d);
  assert.equal(slow.solids[0]!.notChecked, "there was no time to try it against Right 2 x 4: the checks stop at 15 s");
  assert.match(slow.row(FLOATS).measured, /1 solid not checked yet \(Caster\)/);
  looks = 0;
  const again = await look(d);
  assert.deepEqual([again.solids[0]!.notChecked, again.says(FLOATS)], [undefined, ["PASS"]]);
  clock.mock.restore();
});

test("saved, the first file deleted, and opened again by another run of the program: the same part, to 0.001 in and by formula", async () => {
  const theirs = path.join(root, "collar.step"), who = ["--by", "Test", "--why", "Opened again"];
  fs.writeFileSync(theirs, await stepBytes([{ shape: collar() }], "mm"));
  const blank = await run(["new", "blank@1", "--customer", "Shop Stock", "--job", "Bought parts", "--item", "Again", ...who]);
  const saved = await run(["open", blank.json.file as string, theirs, "at=1,2,0", "turn=0,0,90", "material=steel", ...who]);
  assert.equal(saved.exit, 0, saved.text);
  const first = await run(["parts", saved.json.file as string]);
  fs.rmSync(theirs);
  const { stdout } = await promisify(execFile)(process.execPath, [path.resolve(import.meta.dirname, "../../cli/src/ivaldi.ts"), "parts", saved.json.file as string, "--json"], { env: process.env });
  const again = JSON.parse(stdout) as { parts: { name: string; shape: string; box: number[]; volume: number; weightLb: number; bought: object }[] };
  assert.deepEqual(again.parts, JSON.parse(JSON.stringify(first.json.parts)));
  const [part] = again.parts;
  assert.equal(part!.shape, "bought");
  part!.box.forEach((x, i) => assert.ok(Math.abs(x - [1, 5, 2, 6, 0, 1][i]!) < 0.001, `${part!.box}`));
  assert.ok(Math.abs(part!.volume / COLLAR - 1) < 1e-5, `${part!.volume} cu in, by formula ${COLLAR}`);
});
