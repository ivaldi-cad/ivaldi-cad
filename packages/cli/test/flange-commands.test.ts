// Step 3.1a: a flange (a bent up edge) by command: added, changed and taken out, with the flat size, the fold lines and the
// weight worked out by hand here. Each test works in its own temp data folder with the Drive backup off.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Design } from "@gerarden-cad/core";
import { run } from "../src/index.ts";

const WHO = ["--by", "Test", "--why", "Flange check"], STEEL = 0.2836; // lb per cu in
type Fold = { edge: string; way: string; angle: number; a: [number, number]; b: [number, number] };
type Flat = { plate: string; w: number; h: number; sizeText: string; weightLb: number; insideRadius?: number; k?: number; folds: Fold[]; note?: string };

async function inTemp(f: (dir: string) => Promise<void>): Promise<void> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-flange-commands-")), was = { data: process.env.IVALDI_DATA, backup: process.env.IVALDI_BACKUP };
  process.env.IVALDI_DATA = dir;
  process.env.IVALDI_BACKUP = "off";
  try { await f(dir); } finally {
    for (const [k, v] of [["IVALDI_DATA", was.data], ["IVALDI_BACKUP", was.backup]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
/** A command that must go through: exit 1 is a house check failing on a test shape, which is written all the same. */
async function ok(argv: string[]) {
  const r = await run([...argv, ...WHO]);
  assert.equal(r.json.ok, true, `${argv.join(" ")}\n${r.text}`);
  return { file: r.json.file as string, design: r.json.design as Design, flats: r.json.flats as Flat[], before: r.json.before as { flats: Flat[] }, text: r.text };
}
/** Several in a row, each on the file the one before wrote. */
async function build(file: string, lines: string[][]) {
  let last!: Awaited<ReturnType<typeof ok>>;
  for (const [command, ...rest] of lines) { last = await ok([command!, file, ...rest]); file = last.file; }
  return last;
}
const everything = (dir: string) => Object.fromEntries((fs.readdirSync(dir, { recursive: true, withFileTypes: true }) as fs.Dirent[])
  .filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name)).sort().map((f) => [f, fs.readFileSync(f, "utf8")]));
async function no(dir: string, argv: string[], words: RegExp) {
  const before = everything(dir), r = await run([...argv, ...WHO]);
  assert.equal(r.exit, 2, `${argv.join(" ")}\n${r.text}`);
  assert.match(r.text, words, argv.join(" "));
  assert.doesNotMatch(r.text, /\[object|NaN|undefined/);
  assert.deepEqual(everything(dir), before, `${argv.join(" ")} was refused and still wrote`);
}
const near = (got: number | undefined, want: number, what = "") => assert.ok(got !== undefined && Math.abs(got - want) < 1e-6, `${what} ${got}, not ${want}`);
const blank = async (item = "Tray") => (await ok(["new", "blank@1", "--customer", "Shop Stock", "--job", "Flanges", "--item", item])).file;
const base = (stock = "sheet 11ga", w = 12, h = 6) => ["plate", "add", "Base", `stock=${stock}`, "plane=top", "at=0,0,1", `w=${w}`, `h=${h}`];
const LIP = ["flange", "add", "Lip", "plate=Base", "edge=bottom", "height=2"];
/** What the lists and the laser file say of a design with one plate, read from its saved file. */
async function shopSays(file: string) {
  const cut = (await run(["cutlist", file])).json.cutList as { laser: { w: number; h: number; sizeText: string; holes: number; bends?: number }[]; weightLb: number };
  assert.equal(cut.laser.length, 1);
  return { ...cut.laser[0]!, weightLb: cut.weightLb };
}

test("a flange by command is the step a design holds: 90 degrees and up unless said, and every value it has can be typed", () => inTemp(async () => {
  const made = await build(await blank(), [base(), LIP]);
  assert.equal(JSON.stringify(made.design.drawn![1]), '{"kind":"flange","name":"Lip","plate":"Base","edge":"bottom","height":2,"angle":90,"way":"up"}');
  // Typed in another order, the same step letter for letter but for what was typed.
  const all = await ok(["flange", made.file, "add", "Side", "to=3/4", "way=Down", "from=1/2", "angle=22-1/2", "height=1-1/4", "edge=right", "plate=Base"]);
  assert.equal(JSON.stringify(all.design.drawn![2]), '{"kind":"flange","name":"Side","plate":"Base","edge":"right","height":1.25,"angle":22.5,"way":"down","from":0.5,"to":0.75}');
}));

// By hand, from the published table: the inside radius is the thickness t and K is 0.4. For a bend of A degrees the setback is
// 2t tan(A/2), the steel round the bend A x (t + 0.4t), and a lip adds its height less twice the setback plus that steel.
const rad = (deg: number) => (deg * Math.PI) / 180;
const setback = (t: number, deg: number) => 2 * t * Math.tan(rad(deg) / 2), round = (t: number, deg: number) => rad(deg) * 1.4 * t;
const adds = (t: number, deg: number, height: number) => height - 2 * setback(t, deg) + round(t, deg);
/** How far in from the plate's edge the fold line sits. */
const inset = (t: number, deg: number) => setback(t, deg) - round(t, deg) / 2;

test("the hand formula gives the plain numbers: 11 ga and 7 ga at 90 degrees", () => {
  near(adds(0.1196, 90, 2), 1.7846141, "11 ga"); // 2 - 0.4784 + 0.2630141
  near(adds(0.1793, 90, 2), 1.6771013, "7 ga"); // 2 - 0.7172 + 0.3943013
});

for (const [stock, t] of [["sheet 11ga", 0.1196], ["sheet 7ga", 0.1793]] as const) for (const angle of [90, 45, 120]) {
  test(`${stock}, one 2 in lip at ${angle} degrees on a 12 x 6 plate: flat, fold line and weight by hand, and in the lists`, () => inTemp(async () => {
    const made = await build(await blank(), [base(stock), [...LIP, `angle=${angle}`]]), flat = made.flats[0]!, h = 6 + adds(t, angle, 2), lb = 12 * h * t * STEEL;
    assert.equal(made.flats.length, 1);
    near(flat.w, 12); near(flat.h, h, "flat"); near(flat.weightLb, lb, "weight");
    near(flat.insideRadius, t); near(flat.k, 0.4);
    // The lip is below the plate on the flat, so the fold line is the lip's own part plus how far it sits in from the edge.
    assert.equal(flat.folds.length, 1);
    const [fold] = flat.folds, y = adds(t, angle, 2) + inset(t, angle);
    assert.deepEqual([fold!.edge, fold!.way, fold!.angle], ["bottom", "up", angle]);
    near(fold!.a[1], y, "fold"); near(fold!.b[1], y, "fold"); near(Math.abs(fold!.b[0] - fold!.a[0]), 12, "fold length");
    near(made.before.flats[0]!.h, 6); near(made.before.flats[0]!.weightLb, 12 * 6 * t * STEEL);
    assert.match(made.text, /Base, cut flat: 12 x .* lb.*\(was 12 x 6, /);
    assert.match(made.text, new RegExp(`fold line .*bottom.*up ${angle} degrees`));
    assert.match(made.text, /not calibrated/);
    const listed = await shopSays(made.file);
    near(listed.h, h, "cut list"); near(listed.weightLb, lb, "cut list weight"); assert.equal(listed.bends, 1);
  }));

  if (angle === 120) continue; // four lips past 90 lean into each other's corners, and their relief grows: core's own tests have it
  test(`${stock}, four 1 in lips at ${angle} degrees on a 12 x 6 plate: flat, fold lines and weight by hand`, () => inTemp(async () => {
    const made = await build(await blank(), [base(stock), ...["bottom", "right", "top", "left"].map((e) => ["flange", "add", `Lip ${e}`, "plate=Base", `edge=${e}`, "height=1", `angle=${angle}`])]);
    const g = adds(t, angle, 1), d = inset(t, angle), flat = made.flats[0]!;
    near(flat.w, 12 + 2 * g, "across"); near(flat.h, 6 + 2 * g, "up");
    // Each corner is cut by a round relief of radius R = 2t, centred where the two fold lines cross. Its edge meets the plate's
    // edge lines c = d + sqrt(R x R - d x d) in from the corner, and there each lip starts.
    const R = 2 * t, c = d + Math.sqrt(R * R - d * d);
    const lip = { bottom: 12 - 2 * R - 2 * d, right: 6 - 2 * R - 2 * d } as const, y = g + d;
    const folds = Object.fromEntries(flat.folds.map((f) => [f.edge, f]));
    assert.deepEqual(Object.keys(folds), ["bottom", "right", "top", "left"]);
    near(folds.bottom!.a[1], y); near(folds.bottom!.b[1], y); near(folds.top!.a[1], 6 + 2 * g - y); near(folds.left!.a[0], y); near(folds.right!.a[0], 12 + 2 * g - y);
    near(Math.abs(folds.bottom!.b[0] - folds.bottom!.a[0]), lip.bottom, "long fold"); near(Math.abs(folds.right!.b[1] - folds.right!.a[1]), lip.right, "short fold");
    // Steel: the plate, plus four lips each c short at both ends, less what the relief takes out of the plate's corner: the
    // part of the circle inside it, which is the quarter circle, two d-wide half segments and the d x d square.
    const strip = (d * Math.sqrt(R * R - d * d) + R * R * Math.asin(d / R)) / 2;
    const corner = Math.PI * R * R / 4 + 2 * strip + d * d;
    const area = 72 + 2 * g * (12 - 2 * c) + 2 * g * (6 - 2 * c) - 4 * corner;
    near(flat.weightLb, area * t * STEEL, "weight");
    const listed = await shopSays(made.file);
    near(listed.w, 12 + 2 * g); near(listed.h, 6 + 2 * g); near(listed.weightLb, area * t * STEEL); assert.equal(listed.bends, 4);
  }));
}

test("one value changed and the others stay, also a formula; a named size moves the flat with it", () => inTemp(async () => {
  const made = await build(await blank(), [["size", "add", "deep", "value=2"], base(), ["flange", "add", "Lip", "plate=Base", "edge=top", "height=deep + 1/2", "angle=60", "way=down", "from=1", "to=2"]]);
  const step = made.design.drawn![1] as unknown as Record<string, unknown>;
  assert.equal(step.height, "deep + 1/2");
  near(made.flats[0]!.h, 6 + adds(0.1196, 60, 2.5));
  const turned = await ok(["flange", made.file, "change", "lip", "angle=75"]);
  assert.deepEqual(turned.design.drawn![1], { ...step, angle: 75 }, "the formula and the rest stay as typed");
  near(turned.before.flats[0]!.h, 6 + adds(0.1196, 60, 2.5)); near(turned.flats[0]!.h, 6 + adds(0.1196, 75, 2.5));
  const deeper = await ok(["size", turned.file, "change", "deep", "value=3"]);
  near((await shopSays(deeper.file)).h, 6 + adds(0.1196, 75, 3.5));
  const each: [string, string, unknown][] = [["height=1-1/2", "height", 1.5], ["way=up", "way", "up"], ["edge=left", "edge", "left"], ["from=deep/4", "from", "deep/4"]];
  let { file } = deeper, now = deeper.design.drawn![1] as unknown as Record<string, unknown>;
  for (const [typed, key, value] of each) {
    const did = await ok(["flange", file, "change", "Lip", typed]);
    assert.deepEqual(did.design.drawn![1], now = { ...now, [key]: value }, typed);
    file = did.file;
  }
  const full = await ok(["flange", file, "change", "Lip", "from=0", "to=0", "name=Front lip"]), { from: _f, to: _t, ...rest } = now;
  assert.deepEqual(full.design.drawn![1], { ...rest, name: "Front lip" }, "0 is the whole edge, as when it was never said");
}));

test("a lip put on another plate gives both flats, before and after", () => inTemp(async () => {
  const made = await build(await blank(), [base(), ["plate", "add", "Other", "stock=sheet 7ga", "plane=top", "at=20,0,1", "w=10", "h=5"], LIP, ["flange", "change", "Lip", "plate=Other"]]);
  const h = (list: Flat[]) => Object.fromEntries(list.map((f) => [f.plate, f.h]));
  near(h(made.before.flats).Base, 6 + adds(0.1196, 90, 2)); near(h(made.before.flats).Other, 5);
  near(h(made.flats).Base, 6); near(h(made.flats).Other, 5 + adds(0.1793, 90, 2));
}));

test("taken out: the plate is flat again to the byte, and a plate or a value something hangs on is refused by name", () => inTemp(async (dir) => {
  const plain = await build(await blank(), [base()]), lip = await ok([LIP[0]!, plain.file, ...LIP.slice(1)]);
  const gone = await ok(["flange", lip.file, "remove", "Lip"]);
  assert.equal(JSON.stringify(gone.design.drawn), JSON.stringify(plain.design.drawn));
  near(gone.flats[0]!.h, 6); assert.deepEqual(gone.flats[0]!.folds, []);
  assert.equal((await run(["cutlist", gone.file])).text.split("\n").slice(1).join("\n"), (await run(["cutlist", plain.file])).text.split("\n").slice(1).join("\n"));
  await no(dir, ["flange", lip.file, "remove", "Lid"], /There is no drawn step called "Lid"\. The steps are: Base \(plate\), Lip \(flange\)/);
  await no(dir, ["flange", lip.file, "remove", "Lip", "height=2"], /"remove" takes only the name/);
  await no(dir, ["plate", lip.file, "remove", "Base"], /"Lip" is made from "Base", so "Base" stays/);

  const second = await ok(["plate", lip.file, "change", "Base", "--hole", "2,2,1/2", "--version", "second"]);
  const holed = await ok(["plate", plain.file, "change", "Base", "--hole", "2,2,1/2", "--version", "holed"]);
  const first = await ok(["flange", holed.file, ...LIP.slice(1), "--version", "first"]);
  assert.deepEqual(first.design.drawn, second.design.drawn);
  const bad = await ok(["plate", plain.file, "change", "Base", "--hole", "2,0.3,1/2", "--version", "near"]);
  await no(dir, ["flange", bad.file, ...LIP.slice(1)], /hole 1.*bend.*0.5517/);
  await no(dir, ["plate", lip.file, "change", "Base", "--hole", "2,0.3,1/2"], /hole 1.*bend.*0.5517/);
  await no(dir, ["plate", lip.file, "change", "Base", "h=0.2"], /With this change "Lip" would no longer build: The bottom flange need/);
}));

test("a refusal is core's own words with the change it offers, and that change then goes through", () => inTemp(async (dir) => {
  const { file } = await build(await blank(), [base("sheet 16ga", 10, 6)]);
  const said = async (argv: string[]) => (await run([...argv, ...WHO])).text;
  await no(dir, ["flange", file, "add", "Lip", "plate=Base", "edge=bottom", "height=0.1"], /"Lip": The bottom flange is 0\.1 in high, which does not clear its own bend: make it at least [\d.]+ in\. Nothing was written\./);
  const least = /at least ([\d.]+) in/.exec(await said(["flange", file, "add", "Lip", "plate=Base", "edge=bottom", "height=0.1"]))![1]!;
  assert.equal((await ok(["flange", file, "add", "Lip", "plate=Base", "edge=bottom", `height=${least}`, "--version", "low"])).flats[0]!.folds.length, 1);
  const right = await ok(["flange", file, "add", "Right", "plate=Base", "edge=right", "height=2"]);
  const short = ["flange", right.file, "add", "Lip", "plate=Base", "edge=bottom", "height=2"];
  await no(dir, [...short, "to=0.07"], /"Lip": The bottom flange stops 0\.07 in short of a corner .* stop at least 0\.1794 in short at its "to" end/);
  assert.equal((await ok([...short, "to=0.1794", "--version", "stopped"])).flats[0]!.folds.length, 2);
}));

test("what a flange cannot take is refused by its name and the box, and nothing is written", () => inTemp(async (dir) => {
  const { file } = await build(await blank(), [base(), LIP]);
  for (const [rest, words] of [
    [["add", "Two", "plate=Base", "edge=bottom", "height=1"], /"Two": the bottom edge already has the flange "Lip"/],
    [["add", "Lip", "plate=Base", "edge=top", "height=1"], /called "Lip"/],
    [["add", "Two", "plate=Nothing", "edge=top", "height=1"], /"Two": a flange needs an earlier active plate drawn as a plain rectangle\. Its plate is "Nothing"/],
    [["add", "Two", "plate=Base", "height=1"], /"Two": give edge= for a new flange, for example edge=bottom/],
    [["add", "plate=Base", "edge=top", "height=1"], /Name the flange after add/],
    [["change", "Lip", "edge=front"], /"Lip": edge= is "bottom", "right", "top" or "left", not "front"/],
    [["change", "Lip", "way=in"], /"Lip": way= is "up" or "down", not "in"/],
    [["change", "Lip", "angle=136"], /"Lip": The bottom flange's angle must be 1 to 135 degrees, not 136/],
    [["change", "Lip", "height=-2"], /"Lip"/],
    [["change", "Lip", "height="], /"Lip": height= is empty/],
    [["change", "Lip", "height=deep"], /^Lip height: "deep" is not a named size/],
    [["change", "Lip", "from=7", "to=6"], /"Lip": The bottom flange would be shorter than 0/],
    [["change", "Lip", "r=1/8"], /"Lip": r= is not typed: the inside radius and the K factor are the bend table's row for the plate's steel/],
    [["change", "Lip", "radius=1/8"], /"Lip": radius= is not typed/],
    [["change", "Lip", "relief=1/8"], /"Lip": relief= is not typed: .*from= and to=/],
    [["change", "Lip", "size=2"], /"Lip": a flange takes plate=, edge=, height=, angle=, way=, from=, to=, and name= to rename it, not size=/],
    [["change", "Lip", "name=h=2"], /cannot be a name/],
    [["change", "Lip"], /Say what to change/],
    [["change", "Base", "height=2"], /"Base" is a plate, not a flange: use ivaldi plate/],
    [["bend", "Lip"], /Say what to do: add, change or remove/],
  ] as [string[], RegExp][]) await no(dir, ["flange", file, ...rest], words);
  await no(dir, ["plate", file, "change", "Lip", "w=2"], /"Lip" is a flange, not a plate: use ivaldi flange/);
}));

test("a switched off lip can be changed and stays off; one whose plate is off is refused with the reason", () => inTemp(async (dir) => {
  const { file } = await build(await blank(), [base(), LIP, ["step", "off", "Lip"]]);
  const did = await ok(["flange", file, "change", "Lip", "height=3"]);
  assert.deepEqual(did.design.drawn![1], { kind: "flange", name: "Lip", plate: "Base", edge: "bottom", height: 3, angle: 90, way: "up", off: true });
  assert.match(did.text, /"Lip" is turned off, so it is not in the flat/);
  await no(dir, ["flange", file, "change", "Lip", "height=0.1"], /"Lip": The bottom flange is 0\.1 in high/);
  const plateOff = await build(did.file, [["step", "on", "Lip"], ["step", "off", "Base"]]);
  await no(dir, ["flange", plateOff.file, "change", "Lip", "height=2"], /"Lip": waits on Base, which is turned off/);
  await no(dir, ["flange", plateOff.file, "add", "Back", "plate=Base", "edge=top", "height=2"], /"Back": waits on Base, which is turned off/);
}));

test("saved and opened again the design is the same letter for letter, and gives the same flat", () => inTemp(async () => {
  const made = await build(await blank(), [base("sheet 7ga"), [...LIP, "angle=30", "from=1"], ["flange", "add", "Back", "plate=Base", "edge=top", "height=1.5", "way=down"]]);
  assert.equal(JSON.stringify(JSON.parse(fs.readFileSync(made.file, "utf8")).drawn), JSON.stringify(made.design.drawn));
  const old = fs.readFileSync(made.file, "utf8"), there = await ok(["flange", made.file, "change", "Back", "height=2"]), back = await ok(["flange", there.file, "change", "Back", "height=1-1/2"]);
  assert.equal(fs.readFileSync(made.file, "utf8"), old, "the version before keeps every byte");
  assert.equal(JSON.stringify(back.design.drawn), JSON.stringify(made.design.drawn));
  assert.deepEqual(back.flats, made.flats);
}));

test("a switched off lip named in other letters is still said to be off", () => inTemp(async () => {
  const { file } = await build(await blank(), [base(), ["flange", "add", "BotLip", ...LIP.slice(3)], ["step", "off", "BotLip"]]);
  assert.match((await ok(["flange", file, "change", "botlip", "height=3"])).text, /"BotLip" is turned off, so it is not in the flat\. Turn it on with ivaldi step \.\.\. on "BotLip"/);
}));

const saysOnce = async (argv: string[], text: string) => assert.equal((await run([...argv, ...WHO])).text, text);
test("a refusal says the step's name once, in every command", () => inTemp(async () => {
  const { file } = await build(await blank(), [base(), LIP, ["sketch", "add", "Outline", "plane=top", "at=20,0,0", "--rect", "0,0,6,4"], ["extrude", "add", "Block", "sketch=Outline", "distance=1"]]);
  const unknown = '"no_such" is not a named size or a setting. The named sizes are none yet. Type a size in inches, such as 12, 12-1/2 or 12.5, or the name of a named size. Nothing was written.';
  await saysOnce(["plate", file, "add", "PBad", "stock=sheet 11ga", "at=0,0,0", "w=no_such", "h=6"], `PBad w: ${unknown}`);
  await saysOnce(["member", file, "add", "MBad", "stock=tube 1x1 16ga", "from=0,0,0", "to=no_such,0,0"], `MBad to: ${unknown}`);
  await saysOnce(["extrude", file, "add", "BBad", "sketch=Outline", "distance=no_such"], `BBad distance: ${unknown}`);
  await saysOnce(["extrude", file, "change", "block", "distance=no_such"], `Block distance: ${unknown}`);
  await saysOnce(["flange", file, "change", "Lip", "angle=no_such"], `Lip angle: ${unknown}`);
  // A new name typed with a setting that is wrong: the name it has now, and no other.
  for (const typed of ["Lip", "lip"]) await saysOnce(["flange", file, "change", typed, "name=NewLip", "badkey=1"], '"Lip": a flange takes plate=, edge=, height=, angle=, way=, from=, to=, and name= to rename it, not badkey=. Nothing was written.');
  await saysOnce(["extrude", file, "change", "block", "name=NewBlock", "distance="], '"block": distance= is empty. Type a size in inches, such as 12, 12-1/2 or 12.5, or the name of a named size. distance= is more than 0 and at most 1000 inches. Nothing was written.');
  // A name that is only the first letters of the reason is not the name said.
  assert.match((await run(["flange", file, "add", "T", "plate=Base", "edge=top", "height=0.1", ...WHO])).text, /^"T": The top flange/);
}));

test("with its plate off: a flange refused ends its sentence, and a hole that would stop the flange is refused as the hole", () => inTemp(async (dir) => {
  const { file } = await build(await blank(), [base(), LIP, ["step", "off", "Base"]]);
  await saysOnce(["flange", file, "add", "Top", "plate=Base", "edge=top", "height=2"], '"Top": waits on Base, which is turned off. Nothing was written.');
  await no(dir, ["plate", file, "change", "Base", "--hole", "6,0.3,1/2"], /^With this change "Lip" would no longer build: .*hole 1.*bend.*[^.]\. Nothing was written\.$/);
  assert.equal((await ok(["plate", file, "change", "Base", "w=14"])).design.drawn![0]!.off, true);
}));

test("the angle on the laser file is the one the flat was worked out for and the answer says", () => inTemp(async (dir) => {
  for (const [typed, says] of [["45.25", "45.25"], ["22-1/2", "22.5"], ["100/3", "33.3333"], ["90", "90"]] as const) {
    const made = await build(await blank(`Tray ${says}`), [base().with(5, "at=0,0,0.1196"), [...LIP, `angle=${typed}`]]), shop = await run(["shop", made.file, "--drawn", "Test", "--out", path.join(dir, "shop")]);
    assert.match(made.text, new RegExp(`up ${says} degrees`));
    const dxf = (shop.json.files as string[])?.find((f) => f.endsWith(".dxf"));
    assert.ok(dxf, shop.text);
    assert.ok(fs.readFileSync(path.join(shop.json.dir as string, dxf), "utf8").includes(`\r\nUP ${says}\r\n`), typed);
  }
  const { file } = await build(await blank("Lean"), [base(), [...LIP, "angle=400/3"]]);
  await no(dir, ["flange", file, "add", "Side", "plate=Base", "edge=right", "height=2", "angle=400/3"], /The bottom flange at 133\.3333 degrees and the right flange at 133\.3333 degrees/);
}));

test("E21 E33: lip cuts stay on the lip and block its removal or shortening", () => inTemp(async dir => {
  const p = await build(await blank(), [[...base(), "--hole", "3,2,1/2"], [...LIP, "--hole", "6,1,1/2"]]);
  const t = 0.1196, h = 6 + adds(t, 90, 2);
  assert.equal((await shopSays(p.file)).holes, 2);
  near((await shopSays(p.file)).weightLb, (12 * h - Math.PI / 8) * t * STEEL);
  for (const command of ["flange", "step"]) await no(dir, [command, p.file, "remove", "Lip"], /Lip.*hole 1/);
  await no(dir, ["flange", p.file, "change", "Lip", "height=1"], /hole 1.*height/);
  const cleared = await ok(["flange", p.file, "change", "Lip", "holes=none"]);
  await ok(["flange", cleared.file, "remove", "Lip"]);
}));

test("E16: a named position on a stopped lip follows its size and refuses a move into the bend", () => inTemp(async dir => {
  const made = await build(await blank(), [["size", "add", "rise", "value=1"], base(),
    [...LIP, "from=1", "--hole", "6,rise,1/2", "--slot", "3,rise,1,1/4,1/8"]]);
  const changed = await ok(["size", made.file, "change", "rise", "value=1.25"]);
  assert.deepEqual(made.design.drawn, changed.design.drawn);
  assert.equal((await shopSays(changed.file)).holes, 1);
  await no(dir, ["size", changed.file, "change", "rise", "value=0.5"], /hole 1.*bend/);
}));

test("thin steel in a lip names its own holes and uses its own coordinates", () => inTemp(async dir => {
  const p = await build(await blank(), [[...base(), "--hole", "3,2,1/2"], LIP]);
  await no(dir, ["flange", p.file, "change", "Lip", "--hole", "6,1,1/2", "--hole", "6.53,1,1/2"], /Lip.*holes 1 and 2.*6\.265, 1.*lip/i);
}));

test("only a pierced or notched bend adds the shop question, without changing any other check", () => inTemp(async () => {
  const plain = await build(await blank(), [base(), LIP]);
  const checks = async (file: string) => (await run(["check", file])).json.checks as { state: string; name: string; measured: string }[];
  const original = await checks(plain.file);
  assert.doesNotMatch(JSON.stringify(original), /no shop rule yet/i);
  for (const [i, edit] of [["flange", "Lip", "--hole", "6,1,1/2"], ["plate", "Base", "--notch", "top,6,1,1"], ["plate", "Base", "--slot", "6,3,1,1/2"]].entries()) {
    const changed = await ok([edit[0]!, plain.file, "change", ...edit.slice(1), "--version", "cut" + i]);
    const result = await checks(changed.file);
    const note = result.find(c => /no shop rule yet/i.test(c.measured));
    assert.equal(note?.state, "N/A");
    assert.match(note!.measured, /hole.*bend/);
    assert.deepEqual(result.filter(c => c !== note), original);
  }
}));
