// Step 2.10: plates and members by command, as the form on screen makes them, and any drawn step moved, turned off and on
// or taken out. Each test works in its own temp data folder with the Drive backup off.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { rectFrame, sketchTools as T, type Design } from "@gerarden-cad/core";
import { readDesign, run, saveVersion } from "../src/index.ts";

const WHO = ["--by", "Test", "--why", "Step check"];

/** Runs f with IVALDI_DATA in a new temp folder and the Drive backup off, then puts both back. */
async function inTemp(f: (dir: string) => Promise<void>): Promise<void> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-steps-"));
  const was = { data: process.env.IVALDI_DATA, backup: process.env.IVALDI_BACKUP };
  process.env.IVALDI_DATA = dir;
  process.env.IVALDI_BACKUP = "off";
  try { await f(dir); } finally {
    for (const [k, v] of [["IVALDI_DATA", was.data], ["IVALDI_BACKUP", was.backup]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** A command that must go through: the file it wrote, the design in it and what it said. */
async function ok(argv: string[]) {
  const r = await run([...argv, ...(argv.includes("--by") ? [] : WHO)]);
  // Written. Exit 1 is the house checks failing on these test shapes (loose parts, a rail through a plate), as after set.
  assert.equal(r.json.ok, true, r.text);
  return { file: r.json.file as string, design: r.json.design as Design, json: r.json, text: r.text };
}
/** Every file in the data folder with what is in it. */
const everything = (dir: string) => Object.fromEntries((fs.readdirSync(dir, { recursive: true, withFileTypes: true }) as fs.Dirent[])
  .filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name)).sort().map((f) => [f, fs.readFileSync(f, "utf8")]));
/** A command that must be refused in these words, with nothing written anywhere. */
async function no(dir: string, argv: string[], words: RegExp) {
  const before = everything(dir);
  const r = await run(argv);
  assert.equal(r.exit, 2, `${argv.join(" ")}\n${r.text}`);
  assert.match(r.text, words, argv.join(" "));
  assert.deepEqual(everything(dir), before, `${argv.join(" ")} was refused and still wrote`);
}
const blank = async (item = "Base") => (await ok(["new", "blank@1", "--customer", "Shop Stock", "--job", "Commands", "--item", item])).file;
const cutlist = async (file: string) => (await run(["cutlist", file])).json.cutList as { laser: { qty: number; sizeText: string }[]; steel: { qty: number; cut: string; lengthText: string }[] };
const names = (d: Design) => (d.drawn ?? []).map((s) => s.name);

const PLATE = { kind: "plate", name: "Base", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: 12, h: 8, r: 0, holes: [], slots: [] };
const RAIL = { kind: "member", name: "Rail", stock: "tube 1x1 16ga", from: [0, 0.5, 0.5], to: [24, 0.5, 0.5] };
/** A design file holding these steps, written by hand: for steps no command makes (a flange) and for named sizes. */
function written(dir: string, drawn: unknown[], more: object = {}): string {
  const file = path.join(dir, "Base v1.json");
  fs.writeFileSync(file, JSON.stringify({ schema: "gerarden-cad/design@1", customer: "Shop Stock", job: "Commands", item: "Base", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn, ...more }));
  return file;
}
const addBase = (file: string, ...more: string[]) => ["plate", file, "add", "Base", "stock=sheet 11ga", "at=0,0,0", "w=12", "h=8", ...more];
const addRail = (file: string, ...more: string[]) => ["member", file, "add", "Rail", "stock=tube 1x1 16ga", "from=0,0.5,0.5", "to=24,0.5,0.5", ...more];

test("a plate by command: added with holes, a slot and a notch, changed, renamed and taken out, each a new version with who and why", () => inTemp(async () => {
  const add = await ok(["plate", await blank(), "add", "Base", "stock=plate 1/4", "at=0,0,0", "w=12", "h=8-1/2", "r=1/4",
    "--hole", "1,1,0.375", "--hole", "11,7 1/2,3/8", "--slot", "6,4,1.5,3/8", "--notch", "top,6,1,1/2"]);
  assert.equal(add.design.version, "v2");
  assert.deepEqual(add.design.drawn, [{
    kind: "plate", name: "Base", stock: "plate 1/4", plane: "front", at: [0, 0, 0], w: 12, h: 8.5, r: 0.25,
    holes: [{ x: 1, y: 1, d: 0.375 }, { x: 11, y: 7.5, d: 0.375 }], slots: [{ x: 6, y: 4, w: 1.5, h: 0.375, r: 0.1875 }],
    notches: [{ edge: "top", at: 6, w: 1, depth: 0.5 }],
  }]);
  const change = await ok(["plate", add.file, "change", "base", "w=14", "holes=none", "toward=yes", "finish=black-matte"]);
  assert.deepEqual(change.design.drawn![0], { ...add.design.drawn![0], w: 14, holes: [], toward: true, finish: "black-matte" });
  const slots = await ok(["plate", change.file, "change", "Base", "--slot", "3,3,2,1/2,0", "notches=none", "toward=no"]);
  const { notches: _n, toward: _t, ...left } = change.design.drawn![0] as unknown as Record<string, unknown>;
  assert.deepEqual(slots.design.drawn![0], { ...left, slots: [{ x: 3, y: 3, w: 2, h: 0.5, r: 0 }] });
  const renamed = await ok(["plate", slots.file, "change", "Base", "name=Foot"]);
  assert.deepEqual(names(renamed.design), ["Foot"]);
  const gone = await ok(["plate", renamed.file, "remove", "Foot"]);
  assert.equal(gone.design.drawn, undefined);
  assert.equal(gone.design.version, "v6");
  const h = await run(["history", "Shop Stock Commands"]);
  assert.match(h.text, /by Test: Step check +\(drawn: Base added/);
  assert.match(h.text, /Foot taken out/);
}));

test("a plate drawn corner by corner: its width and height are how far the corners reach", () => inTemp(async () => {
  const add = await ok(["plate", await blank(), "add", "Gusset", "stock=sheet 11ga", "at=0,0,0", "--corner", "0,0", "--corner", "6,0", "--corner", "0,4,1/4"]);
  assert.deepEqual(add.design.drawn, [{ kind: "plate", name: "Gusset", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: 6, h: 4, r: 0, holes: [], slots: [], shape: [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 0, y: 4, r: 0.25 }] }]);
}));

test("a member by command: added with a mitre, changed and taken out", () => inTemp(async () => {
  const add = await ok(addRail(await blank(), "ends=45 long top,square"));
  assert.deepEqual(add.design.drawn, [{ ...RAIL, ends: ["45 long top", "square"] }]);
  const turned = await ok(["member", add.file, "change", "Rail", "ends=square,square", "turn=90", "to=30-1/2,0.5,0.5"]);
  assert.deepEqual(turned.design.drawn, [{ ...RAIL, to: [30.5, 0.5, 0.5], turn: 90 }]);
  const back = await ok(["member", turned.file, "change", "Rail", "turn=0"]);
  assert.equal("turn" in back.design.drawn![0]!, false);
  assert.equal((await ok(["member", back.file, "remove", "Rail"])).design.drawn, undefined);
}));

test("a frame by command is four tubes mitred at the corners, the same as the form on screen makes", () => inTemp(async () => {
  const f = await ok(["member", await blank("Door"), "frame", "Door", "stock=tube 1x1 16ga", "plane=front", "at=0,0,0", "w=24", "h=30"]);
  assert.deepEqual(f.design.drawn, rectFrame({ name: "Door", stock: "tube 1x1 16ga", plane: "front", at: [0, 0, 0], w: 24, h: 30 }));
  const rows = (await cutlist(f.file)).steel;
  assert.deepEqual(rows.map((r) => [r.qty, r.cut, r.lengthText]).sort(), [[2, "45/45", "24"], [2, "45/45", "30"]]);
}));

test("any drawn step moves earlier or later, is turned off and on, and is taken out", () => inTemp(async () => {
  const a = await ok(addBase(await blank()));
  const b = await ok(addRail(a.file));
  const list = await run(["step", b.file, "list"]);
  assert.equal(list.exit, 0, list.text);
  assert.match(list.text, /1\. Base +plate +built\n +2\. Rail +member +built/);
  assert.deepEqual((list.json.steps as { name: string; state: string }[]).map((s) => [s.name, s.state]), [["Base", "built"], ["Rail", "built"]]);
  const later = await ok(["step", b.file, "later", "base"]);
  assert.deepEqual(names(later.design), ["Rail", "Base"]);
  const earlier = await ok(["step", later.file, "earlier", "Base"]);
  assert.deepEqual(names(earlier.design), ["Base", "Rail"]);
  const off = await ok(["step", earlier.file, "off", "Rail"]);
  assert.equal((off.design.drawn![1] as { off?: boolean }).off, true);
  assert.equal((await cutlist(off.file)).steel.length, 0);
  const on = await ok(["step", off.file, "on", "Rail"]);
  assert.equal("off" in on.design.drawn![1]!, false);
  assert.deepEqual(names((await ok(["step", on.file, "remove", "Base"])).design), ["Rail"]);
}));

test("something typed wrong is refused in words that say what to type, and nothing is written", () => inTemp(async (dir) => {
  const v1 = await blank();
  const { file: f } = await ok(addRail((await ok(addBase(v1))).file));
  const refused = (argv: string[], words: RegExp) => no(dir, [...argv, ...WHO], words);
  // A size with too many decimals, in any box.
  await refused(["plate", f, "change", "Base", "w=12.123456"], /w=12\.123456 has too many decimal places\. Type at most four/);
  await refused(["plate", f, "change", "Base", "--hole", "1.000001,1,3/8"], /too many decimal places/);
  await refused(["member", f, "change", "Rail", "to=24.00001,0.5,0.5"], /too many decimal places/);
  // A name used twice, in any case, plate or member.
  await refused(["plate", f, "add", "base", "stock=sheet 11ga", "at=0,0,0", "w=4", "h=4"], /called "Base" and "base".*Type another name/s);
  await refused(["member", f, "add", "Base", "stock=tube 1x1 16ga", "from=0,0,0", "to=9,0,0"], /called "Base".*Type another name/s);
  await refused(["member", f, "change", "Rail", "name=Base"], /called "Base".*Type another name/s);
  // A hole off the plate.
  await refused(["plate", f, "change", "Base", "--hole", "12,4,3/8"], /hole 1 at 12, 4 runs off the plate\..*--hole x,y,size/s);
  await refused(["plate", f, "change", "Base", "--slot", "0,4,2,1/2"], /slot 1 at 0, 4 runs off the plate\./);
  // A mitre on a round end: there is no round stock, and no round cut.
  await refused(["member", f, "change", "Rail", "stock=round 1 16ga", "ends=45 long top,square"], /there is no stock called "round 1 16ga".*tube 1x1 16ga/s);
  await refused(["member", f, "change", "Rail", "ends=45 round,square"], /its from end is cut "square", "45 long top".*not "45 round"/);
  await refused(["member", f, "change", "Rail", "ends=45 long top"], /ends= is the start and then the end.*ends="45 long top,square"/);
  // Names, keys and words that are not there.
  await refused(["plate", f, "change", "Base", "width=14"], /did you mean "w"/);
  await refused(["plate", f, "change", "Base", "w=twelve"], /"twelve" is not a named size.*12-1\/2/s);
  await refused(["plate", f, "change", "Base", "w="], /w= is empty/);
  await refused(["plate", f, "change", "Base", "w"], /"w" is not a setting\. Type name=value/);
  await refused(["plate", f, "change", "Base", "w=14", "w=15"], /w= is given twice/);
  await refused(["plate", f, "change", "Base", "off=yes"], /ivaldi step .* off "Base"/);
  await refused(["plate", f, "change", "Base", "holes=1,1,3/8"], /--hole x,y,size/);
  await refused(["plate", f, "change", "Base", "w=12"], /Nothing changes/);
  await refused(["plate", f, "change", "Base"], /Say what to change/);
  await refused(["plate", f, "change", "Nope", "w=4"], /There is no drawn step called "Nope".*Base \(plate\), Rail \(member\)/);
  await refused(["plate", f, "change", "Rail", "w=4"], /"Rail" is a member.*ivaldi member/);
  await refused(["plate", f, "delete", "Base"], /add, change or remove.*Usage: ivaldi plate/s);
  await refused(["plate", f, "add", "Top", "w=4", "h=4"], /Give stock=.*at=/s);
  // The name left out: what follows add is a setting, never the plate's name.
  await refused(["plate", f, "add", "stock=sheet 11ga", "at=20,0,0", "w=4", "h=4"], /Name the plate after add/);
  await refused(["plate", f, "add", "Top", "stock=sheet 11ga", "at=0,0", "w=4", "h=4"], /at= is three sizes.*at=0,0,0/);
  await refused(["member", f, "add", "Leg", "stock=tube 1x1 16ga", "from=0,0,0"], /Give .*to=/);
  await refused(["member", f, "frame", "Door", "stock=angle 1x1x1/8", "at=0,0,0", "w=24", "h=30"], /a frame is drawn in tube/);
  await refused(["step", f, "earlier", "Base"], /"Base" is already the first step/);
  await refused(["step", f, "later", "Rail"], /"Rail" is already the last step/);
  await refused(["step", f, "on", "Rail"], /"Rail" is already on/);
  await no(dir, addBase(v1), /Say who and why: --by "Name" --why/);
}));

test("a plate another step uses is not taken out, and a step does not move past one it needs", () => inTemp(async (dir) => {
  const f = written(dir, [PLATE, { kind: "flange", name: "Lip", plate: "Base", edge: "bottom", height: 2, angle: 90, way: "up" }]);
  await no(dir, ["plate", f, "remove", "Base", ...WHO], /"Lip" is made from "Base".*ivaldi step .* remove "Lip"/s);
  await no(dir, ["step", f, "remove", "Base", ...WHO], /"Lip" is made from "Base"/);
  await no(dir, ["step", f, "later", "Base", ...WHO], /Lip is made from Base, so Base stays before Lip/);
  await no(dir, ["step", f, "earlier", "Lip", ...WHO], /Lip is made from Base, so it stays after Base/);
  const off = await ok(["step", f, "off", "Lip"]);
  await no(dir, ["plate", off.file, "remove", "Base", ...WHO], /"Lip" is made from "Base"/); // turned off, it still names it
  // Turning the plate off leaves the flange waiting, which the answer says.
  // The house checks fail a step left waiting (exit 1), so the version is written and the answer names the step.
  const waits = await run(["step", f, "off", "Base", "--version", "v9", ...WHO]);
  assert.equal(waits.exit, 1, waits.text);
  assert.match(waits.text, /"Lip" waits on Base, which is turned off/);
  // Turned back on from the version that holds the waiting step.
  const on = await ok(["step", waits.json.file as string, "on", "Base", "--version", "v11"]);
  assert.match((await run(["step", on.file, "list"])).text, /Lip +flange +built/);
  const lip = await ok(["step", f, "remove", "Lip", "--version", "v10"]);
  assert.deepEqual(names((await ok(["plate", lip.file, "remove", "Base"])).design), []);
}));

test("a turned-off step is changed and stays off, and what is typed for it is still checked", () => inTemp(async (dir) => {
  const sketch = { kind: "sketch", name: "S", plane: "front", at: [0, 0, 0], points: {}, items: {}, off: true };
  const f = written(dir, [sketch, { kind: "plate", name: "Base", stock: "sheet 11ga", sketch: "S", off: true }]);
  const painted = await ok(["plate", f, "change", "Base", "finish=black-matte"]);
  assert.deepEqual(painted.design.drawn![1], { kind: "plate", name: "Base", stock: "sheet 11ga", sketch: "S", off: true, finish: "black-matte" });
  const off = (await ok(["step", (await ok(addBase(await blank("Slab")))).file, "off", "Base"])).file;
  await no(dir, ["plate", off, "change", "Base", "--hole", "30,4,3/8", ...WHO], /runs off the plate/);
  assert.equal((await ok(["plate", off, "change", "Base", "w=14"])).design.drawn![0]!.off, true);
}));

test("E16: a size typed as a named size stays one and follows it, and a renamed plate is followed by what is made from it", () => inTemp(async (dir) => {
  const f = written(dir, [], { sizes: [{ name: "deck", value: 12 }] });
  const add = await ok(["plate", f, "add", "Base", "stock=sheet 11ga", "at=0,0,0", "w=deck", "h=deck/2"]);
  assert.deepEqual([(add.design.drawn![0] as { w: unknown }).w, (add.design.drawn![0] as { h: unknown }).h], ["deck", "deck/2"]);
  assert.equal((await cutlist(add.file)).laser[0]!.sizeText, "12 x 6");
  const bigger = await saveVersion(readDesign(add.file), {}, { by: "Test", why: "A bigger deck" }, { folder: dir }, undefined, [{ name: "deck", value: 16 }]);
  assert.equal((await cutlist(bigger.json.file as string)).laser[0]!.sizeText, "16 x 8");
  const rounded = await ok(["plate", bigger.json.file as string, "change", "Base", "r=1"]);
  assert.equal((rounded.design.drawn![0] as { w: unknown }).w, "deck");

  const g = path.join(dir, "flanged.json");
  fs.writeFileSync(g, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, "utf8")), item: "Tray", drawn: [PLATE, { kind: "flange", name: "Lip", plate: "Base", edge: "bottom", height: 2, angle: 90, way: "up" }] }));
  const renamed = await ok(["plate", g, "change", "Base", "name=Deck Top"]);
  assert.equal((renamed.design.drawn![1] as { plate: string }).plate, "Deck Top");
  assert.match((await run(["step", renamed.file, "list"])).text, /Lip +flange +built/);
}));

test("E19: the cut list counts alike plates together, leaves a turned-off one out and reads the same after a rename", () => inTemp(async () => {
  const one = await ok(addBase(await blank()));
  const two = await ok(["plate", one.file, "add", "Second", "stock=sheet 11ga", "at=20,0,0", "w=12", "h=8"]);
  const counts = async (file: string) => (await cutlist(file)).laser.map((r) => r.qty);
  assert.deepEqual(await counts(two.file), [2]);
  const off = await ok(["step", two.file, "off", "Second"]);
  assert.deepEqual(await counts(off.file), [1]);
  const on = await ok(["step", off.file, "on", "Second"]);
  const renamed = await ok(["plate", on.file, "change", "Second", "name=Other"]);
  assert.deepEqual(await counts(renamed.file), [2]);
}));

test("E22: a save that fails half way says so and leaves no broken file; the same command again makes one version, not two", (t) => inTemp(async () => {
  const v1 = await blank();
  const real = fs.writeFileSync;
  const fault = t.mock.method(fs, "writeFileSync", ((f: fs.PathOrFileDescriptor, text: string, ...rest: unknown[]) => {
    if (!String(f).includes(`${path.sep}designs${path.sep}`)) return (real as (...a: unknown[]) => void)(f, text, ...rest);
    (real as (...a: unknown[]) => void)(f, text.slice(0, text.length / 2), ...rest);
    throw Object.assign(new Error("ENOSPC: put in by the test"), { code: "ENOSPC" });
  }) as never);
  const bad = await run([...addBase(v1), ...WHO]);
  fault.mock.restore();
  assert.equal(bad.json.ok, false, bad.text);
  assert.match(bad.text, /ENOSPC/);
  const folder = path.dirname(v1);
  assert.deepEqual(fs.readdirSync(folder), ["Base v1.json"]);
  assert.equal((await ok(addBase(v1))).design.version, "v2");
  const again = await ok(addBase(v1));
  assert.match(again.text, /Already saved as/);
  assert.deepEqual(fs.readdirSync(folder).sort(), ["Base v1.json", "Base v2.json"]);
}));

/** A 6 x 4 rectangle sketch with no sizes typed, and a plate made from it: core builds it, the screen's Save does not take it. */
const unsized = (name: string, x = 0) => T.rectangle(T.newSketch(name, "front", [x, 0, 0]), [0, 0], [6, 4]).sketch;
const from = (name: string, sketch: string) => ({ kind: "plate", name, stock: "sheet 11ga", sketch });

test("a change is checked as the screen's Save checks it: a plate from an unsized sketch is not saved on, and turning off always works", () => inTemp(async (dir) => {
  const off = written(dir, [{ ...unsized("S"), off: true }, from("P", "S")]);
  await no(dir, ["step", off, "on", "S", ...WHO], /"P" is made from "S", which is not fully sized.*Size the sketch on screen.*Nothing was written/s);
  // A design already saved that way: no command changes it further, except the one that puts it right.
  const bad = written(dir, [unsized("S"), from("P", "S"), unsized("S2", 10), from("P2", "S2")]);
  await no(dir, addRail(bad, ...WHO), /not fully sized/);
  await no(dir, ["step", bad, "later", "P", ...WHO], /not fully sized/);
  await no(dir, ["plate", bad, "change", "P", "finish=black-matte", ...WHO], /not fully sized/);
  // The other plate is still wrong, and turning one off is saved all the same.
  const one = await ok(["step", bad, "off", "S"]);
  assert.equal(one.design.drawn![0]!.off, true);
  const both = await ok(["step", one.file, "off", "P2"]);
  assert.equal(both.design.drawn![3]!.off, true);
}));

test("a radius, chamfer or notch typed beside the corners is refused, never dropped", () => inTemp(async (dir) => {
  const { file } = await ok(addBase(await blank()));
  const corners = ["--corner", "0,0", "--corner", "6,0", "--corner", "0,4"];
  for (const more of [["chamfer=0.5"], ["r=0.5"], ["--notch", "top,3,1,1/2"]]) {
    await no(dir, ["plate", file, "change", "Base", ...corners, ...more, ...WHO], /takes no corner radius, chamfer or notches of its own.*Nothing was written/s);
  }
  // The chamfer the rectangle already had goes with the rectangle.
  const cut = await ok(["plate", file, "change", "Base", "chamfer=0.5"]);
  assert.equal("chamfer" in (await ok(["plate", cut.file, "change", "Base", ...corners])).design.drawn![0]!, false);
}));

test("a name no command could point at is refused, and a step already named so on screen is still reached", () => inTemp(async (dir) => {
  const { file } = await ok(addBase(await blank("Other")));
  await no(dir, ["plate", file, "change", "Base", "name=rev=A", ...WHO], /"rev=A" cannot be a name/);
  await no(dir, ["plate", file, "change", "Base", "name=--x", ...WHO], /"--x" cannot be a name/);
  await no(dir, ["plate", file, "add", "rev=A", "stock=sheet 11ga", "at=20,0,0", "w=4", "h=4", ...WHO], /"rev=A" reads as a setting/);
  await no(dir, ["member", file, "frame", "rev=A", "stock=tube 1x1 16ga", "at=20,0,0", "w=24", "h=30", ...WHO], /"rev=A" reads as a setting/);
  // Named on screen: still reached by name, one starting with -- with a space before it so it is not read as an option.
  const made = written(dir, [{ ...PLATE, name: "rev=A" }, { ...RAIL, name: "--x" }]);
  const wider = await ok(["plate", made, "change", "rev=A", "w=14"]);
  assert.equal((wider.design.drawn![0] as { w: number }).w, 14);
  const gone = await ok(["step", wider.file, "remove", " --x"]);
  assert.deepEqual(names(gone.design), ["rev=A"]);
  assert.equal((await ok(["plate", gone.file, "remove", "rev=A"])).design.drawn, undefined);
}));
