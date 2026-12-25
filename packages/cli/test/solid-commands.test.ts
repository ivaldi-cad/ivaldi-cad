// Step 2.8e: sketches and solids by command: made, changed, renamed and taken out as the same steps the screen makes, with
// volumes and weights worked out by hand here. Each test works in its own temp data folder with the Drive backup off.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SCHEMA, sketchTools as T, type Design, type DrawnSketch } from "@gerarden-cad/core";
import { withShape } from "../../app/src/next/shapes.ts";
import { run } from "../src/index.ts";

const WHO = ["--by", "Test", "--why", "Solid check"], STEEL = 0.2836, ALUMINUM = 0.0975; // lb per cu in
type Solid = { name: string; material: string; volume: number | null; weightLb: number | null; sizeText: string; why?: string };

async function inTemp(f: (dir: string) => Promise<void>): Promise<void> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-solid-commands-")), was = { data: process.env.IVALDI_DATA, backup: process.env.IVALDI_BACKUP };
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
  return { file: r.json.file as string, design: r.json.design as Design, solids: r.json.solids as Solid[], json: r.json, text: r.text };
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
  assert.deepEqual(everything(dir), before, `${argv.join(" ")} was refused and still wrote`);
}
const blank = async () => (await ok(["new", "blank@1", "--customer", "Shop Stock", "--job", "Solids", "--item", "Foot"])).file;
const near = (got: number | null, want: number) => assert.ok(got !== null && Math.abs(got - want) < 1e-4, `${got}, not ${want}`);
/** The one solid of an answer, by its hand worked volume and what it is made of. */
function one(solids: Solid[], name: string, volume: number, density = STEEL) {
  const s = solids.find((x) => x.name === name)!;
  near(s.volume, volume);
  near(s.weightLb, volume * density);
}

/** A sketch as the new screen draws it: each shape from where it starts, its typed sizes kept. */
const onScreen = (name: string, plane: "top" | "front", at: [number, number, number], ...shapes: ["rect" | "circle", [number, number], [number, number]][]): DrawnSketch =>
  shapes.reduce((s, [shape, a, b]) => withShape(s, shape, a, b, { w: true, h: shape === "rect" }), T.newSketch(name, plane, at, true));
/** The same list of steps written by hand as the screen keeps it, saved and measured. */
async function screenMade(dir: string, drawn: unknown[]) {
  const file = path.join(dir, "Screen v1.json");
  fs.writeFileSync(file, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Solids", item: "Screen", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn }));
  return lists(file);
}
const lists = async (file: string) => { const p = await run(["parts", file]), c = await run(["cutlist", file]); return { count: p.json.count, weightLb: p.json.weightLb, cutList: c.json.cutList }; };
/** Locks say the same whatever order they were set in. */
const locks = (s: DrawnSketch) => Object.values(s.locks ?? {}).map((k) => JSON.stringify(k)).sort();

const OUTLINE = ["sketch", "add", "Outline", "plane=top", "--rect", "0,0,6,4"], BLOCK = ["extrude", "add", "Block", "sketch=Outline", "distance=1"];
const BOLT = ["sketch", "add", "Bolt", "plane=top", "at=0,0,1", "--circle", "3,2,1"], DRILL = ["hole", "add", "Bolt hole", "sketch=Bolt", "into=Block"];

test("a sketch by command holds the shapes, places and sizes the screen's own drawing gives", () => inTemp(async () => {
  const { design } = await build(await blank(), [["sketch", "add", "Outline", "plane=front", "at=1,2,3", "--rect", "1/2,-1,6,4", "--circle", "3,1,1-1/2"]]);
  const made = design.drawn![0] as DrawnSketch, screen = onScreen("Outline", "front", [1, 2, 3], ["rect", [0.5, -1], [6.5, 3]], ["circle", [3, 1], [3.75, 1]]);
  assert.deepEqual({ ...made, locks: 0 }, { ...screen, locks: 0 });
  assert.deepEqual(locks(made), locks(screen));
}));

// Each solid tool: what is typed, the step the screen keeps for it, and the volume worked out by hand.
const S = { outline: onScreen("Outline", "top", [0, 0, 0], ["rect", [0, 0], [6, 4]]), bolt: onScreen("Bolt", "top", [0, 0, 1], ["circle", [3, 2], [3.5, 2]]) };
const block = { kind: "extrude", name: "Block", sketch: "Outline", distance: 1, way: "toward" }, cu = 6 * 4 * 1;
const pocket = onScreen("Pocket", "top", [0, 0, 1], ["rect", [1, 1], [3, 2]]), half = onScreen("Half", "front", [20, 0, 0], ["rect", [1, 0], [3, 3]]);
const POCKET = ["sketch", "add", "Pocket", "plane=top", "at=0,0,1", "--rect", "1,1,2,1"], HALF = ["sketch", "add", "Half", "plane=front", "at=20,0,0", "--rect", "1,0,2,3"];
for (const [tool, typed, steps, volume, density, name = "Block"] of [
  ["extrude", [OUTLINE, [...BLOCK, "material=aluminum"]], [S.outline, { ...block, material: "aluminum" }], cu, ALUMINUM],
  ["extrude, cut", [OUTLINE, BLOCK, POCKET, ["extrude", "add", "Cut", "sketch=Pocket", "distance=1/4", "op=cut", "into=Block"]],
    [S.outline, block, pocket, { kind: "extrude", name: "Cut", sketch: "Pocket", distance: 0.25, way: "away", op: "cut", into: "Block" }], cu - 2 * 1 * 0.25, STEEL],
  ["extrude, join", [OUTLINE, BLOCK, POCKET, ["extrude", "add", "Boss", "sketch=Pocket", "distance=1/2", "op=join", "into=Block"]],
    [S.outline, block, pocket, { kind: "extrude", name: "Boss", sketch: "Pocket", distance: 0.5, way: "toward", op: "join", into: "Block" }], cu + 2 * 1 * 0.5, STEEL],
  ["extrude, intersect", [OUTLINE, BLOCK, POCKET, ["extrude", "add", "Shared", "sketch=Pocket", "distance=1/2", "way=away", "op=intersect", "into=Block"]],
    [S.outline, block, pocket, { kind: "extrude", name: "Shared", sketch: "Pocket", distance: 0.5, way: "away" }, { kind: "combine", name: "Shared intersect", into: "Block", tool: "Shared", op: "intersect" }], 2 * 1 * 0.5, STEEL],
  ["revolve", [HALF, ["revolve", "add", "Ring", "sketch=Half", "axis=y", "angle=90"]], [half, { kind: "revolve", name: "Ring", sketch: "Half", axis: "y", angle: 90 }], Math.PI * (9 - 1) * 3 / 4, STEEL, "Ring"],
  ["hole", [OUTLINE, BLOCK, BOLT, DRILL], [S.outline, block, S.bolt, { kind: "hole", name: "Bolt hole", sketch: "Bolt", into: "Block", depth: "through" }], cu - Math.PI / 4, STEEL],
  ["hole of a depth", [OUTLINE, BLOCK, BOLT, [...DRILL, "depth=1/2"]], [S.outline, block, S.bolt, { kind: "hole", name: "Bolt hole", sketch: "Bolt", into: "Block", depth: 0.5 }], cu - Math.PI / 8, STEEL],
  ["fillet", [OUTLINE, BLOCK, ["fillet", "add", "Round", "into=Block", "edges=Z", "r=1/2"]], [S.outline, block, { kind: "fillet", name: "Round", into: "Block", edges: { straightAxis: "Z" }, r: 0.5 }], cu - (1 - Math.PI / 4), STEEL],
  ["chamfer", [OUTLINE, BLOCK, ["chamfer", "add", "Bevel", "into=Block", "edges=X", "d=1/4"]], [S.outline, block, { kind: "chamfer", name: "Bevel", into: "Block", edges: { straightAxis: "X" }, d: 0.25 }], cu - 4 * 6 * 0.25 ** 2 / 2, STEEL],
  ["shell", [OUTLINE, BLOCK, ["shell", "add", "Hollow", "into=Block", "open=top", "thickness=1/4"]], [S.outline, block, { kind: "shell", name: "Hollow", into: "Block", open: { axis: "Z", side: "max" }, thickness: 0.25 }], cu - 5.5 * 3.5 * 0.75, STEEL],
  ...(["join", "cut", "intersect"] as const).map((op) => [`combine, ${op}`, [OUTLINE, BLOCK, POCKET, ["extrude", "add", "Post", "sketch=Pocket", "distance=1", "way=both"], ["combine", "add", "One", `op=${op}`, "into=Block", "tool=Post"]],
    [S.outline, block, pocket, { kind: "extrude", name: "Post", sketch: "Pocket", distance: 1, way: "both" }, { kind: "combine", name: "One", into: "Block", tool: "Post", op }], op === "join" ? cu + 1 : op === "cut" ? cu - 1 : 1, STEEL] as const),
] as [string, string[][], { kind: string; locks?: object }[], number, number, string?][]) {
  test(`${tool} by command: the screen's steps, and the volume and weight worked out by hand`, () => inTemp(async (dir) => {
    const did = await build(await blank(), typed), bare = (list: unknown[]) => (list as DrawnSketch[]).map((s) => (s.kind === "sketch" ? { ...s, locks: locks(s) } : s));
    assert.deepEqual(bare(did.design.drawn!), bare(steps));
    assert.equal(did.solids.length, 1);
    one(did.solids, name, volume, density);
    near(did.json.weightLb as number, volume * density);
    assert.match(did.text, new RegExp(`${name}: ${volume.toFixed(4)} cu in, ${(volume * density).toFixed(2)} lb`));
    assert.deepEqual(await lists(did.file), await screenMade(dir, steps));
  }));
}

test("a slot is as long as typed end to end, a polygon as wide as the circle its corners stand on, and both stay sized", () => inTemp(async () => {
  const { file, solids } = await build(await blank(), [["sketch", "add", "Outline", "plane=top", "--rect", "0,0,10,6", "--slot", "3,3,3,1", "--slot", "8,2,1/2,2", "--polygon", "6,4,6,2"], BLOCK]);
  const slot = (long: number, wide: number) => (long - wide) * wide + Math.PI * wide ** 2 / 4;
  one(solids, "Block", 60 - slot(3, 1) - slot(2, 0.5) - 3 * Math.sqrt(3) / 2); // a hexagon in a circle of radius 1
  assert.doesNotMatch((await run(["check", file])).text, /loose|not fully/i);
}));

test("changed, renamed and taken out: what was made from a step follows it, and each answer gives before and after", () => inTemp(async (dir) => {
  const made = await build(await blank(), [OUTLINE, BLOCK, BOLT, DRILL]), old = fs.readFileSync(made.file, "utf8");
  const wide = await ok(["sketch", made.file, "change", "Outline", "name=Base", "--rect", "0,0,8,4"]);
  assert.equal(fs.readFileSync(made.file, "utf8"), old, "the version before keeps every byte");
  assert.equal((wide.design.drawn![1] as { sketch: string }).sketch, "Base");
  one(wide.solids, "Block", 32 - Math.PI / 4);
  one((wide.json.before as { solids: Solid[] }).solids, "Block", 24 - Math.PI / 4);
  const thick = await build(wide.file, [["extrude", "change", "Block", "distance=1-1/2", "name=Foot"], ["hole", "change", "Bolt hole", "depth=3/4"]]);
  assert.equal((thick.design.drawn![3] as { into: string }).into, "Foot");
  one(thick.solids, "Foot", 48 - Math.PI / 4 * 0.75); // the sketch stays 1 up and the block is 1-1/2 high now: drilled from 1 down to 1/4
}));

test("material of a solid by the screen's list: changed, and brass is said to be not weighed", () => inTemp(async (dir) => {
  const { file } = await build(await blank(), [OUTLINE, BLOCK]);
  one((await ok(["extrude", file, "change", "Block", "material=Aluminum"])).solids, "Block", 24, ALUMINUM);
  const brass = await ok(["extrude", file, "change", "Block", "material=brass"]);
  assert.equal(brass.solids[0]!.weightLb, null);
  assert.equal(brass.json.weightLb, null);
  assert.match(brass.text, /not weighed \(.*brass/);
  await no(dir, ["extrude", file, "change", "Block", "material=cheese"], /"Block": material= is "steel", .* or "brass", not "cheese"/);
}));

test("how far an extrude is pushed takes a named size and follows it; the other boxes say that a name does not work yet", () => inTemp(async (dir) => {
  const { file } = await build(await blank(), [["size", "add", "thick", "value=1"], OUTLINE]);
  const made = await ok(["extrude", file, "add", "Block", "sketch=Outline", "distance=thick*2"]);
  one(made.solids, "Block", 48);
  await no(dir, ["fillet", made.file, "add", "Round", "into=Block", "edges=Z", "r=thick"], /"Round".*r=.*named size.*does not work here yet/);
  assert.match((await ok(["size", made.file, "change", "thick", "value=2"])).text, /parts/);
}));

test("what cannot be done is refused by the step's name and the place, and nothing is written", () => inTemp(async (dir) => {
  const { file } = await build(await blank(), [OUTLINE, BLOCK, BOLT, DRILL]);
  for (const [argv, words] of [
    [["hole", "add", "Side", "sketch=Bolt", "into=Block", "bore=2"], /bore= does not work yet: a hole has no counterbore or countersink/],
    [["hole", "add", "Side", "sketch=Bolt", "into=Block", "sink=2"], /sink= does not work yet/],
    [["hole", "add", "Side", "sketch=Bolt", "into=Nothing"], /"Side".*"Nothing"/],
    [["hole", "add", "Side", "into=Block"], /"Side": give sketch=/],
    [["fillet", "add", "Round", "into=Block", "edges=Z", "r=1/4"], /"Round".*box/i], // the hole is in it already
    [["extrude", "add", "Block", "sketch=Outline", "distance=1"], /"Block"/], // a name used twice
    [["extrude", "change", "Bolt hole", "distance=2"], /"Bolt hole" is made with hole, not extrude: use ivaldi hole/],
    [["extrude", "change", "Block", "radius=2"], /"Block": an extrude takes sketch=, .* not radius=/],
    [["extrude", "change", "Block", "op=intersect", "into=Block"], /op=intersect works with add only/],
    [["extrude", "change", "Block"], /Say what to change/],
    [["extrude", "remove", "Block"], /"Block".*Bolt hole|Bolt hole.*Block/],
    [["sketch", "remove", "Outline"], /Block/],
    [["sketch", "add", "Empty", "plane=top"], /"Empty": give one shape or more/],
    [["sketch", "change", "Bolt", "--circle", "30,2,1"], /Bolt hole/], // now it misses the block
    [["combine", "add", "One", "op=join", "into=Block", "tool=Block"], /"One"/],
  ] as [string[], RegExp][]) { const [command, ...rest] = argv; await no(dir, [command!, file, ...rest], words); }
}));
