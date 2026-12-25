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
const blank = async (item = "Foot") => (await ok(["new", "blank@1", "--customer", "Shop Stock", "--job", "Solids", "--item", item])).file;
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

// Step 2.8h. Each box on a part of its own, sized by the one name: the step the screen keeps, the volume worked out by hand, a
// size it cannot be, and why.
for (const [tool, box, typed, step, volume, wrong, why] of [
  ["extrude", "distance", [OUTLINE], { kind: "extrude", sketch: "Outline", way: "toward" }, (s: number) => 24 * s, 2000, /pushed more than 1000 in/],
  ["revolve", "angle", [HALF], { kind: "revolve", sketch: "Half", axis: "y" }, (s: number) => Math.PI * (9 - 1) * 3 * s / 360, 720, /at most 360/],
  ["hole", "depth", [OUTLINE, BLOCK, BOLT], { kind: "hole", sketch: "Bolt", into: "Block" }, (s: number) => 24 - Math.PI / 4 * s, 0, /more than 0 and at most 1000 in/],
  ["fillet", "r", [OUTLINE, BLOCK], { kind: "fillet", into: "Block", edges: { straightAxis: "Z" } }, (s: number) => 24 - (4 - Math.PI) * s ** 2, 2, /smaller than half the shortest/],
  ["chamfer", "d", [OUTLINE, BLOCK], { kind: "chamfer", into: "Block", edges: { straightAxis: "Z" } }, (s: number) => 24 - 2 * s ** 2, -1, /more than 0 and at most 1000 in/],
  ["shell", "thickness", [OUTLINE, BLOCK], { kind: "shell", into: "Block", open: { axis: "Z", side: "max" } }, (s: number) => 24 - (6 - 2 * s) * (4 - 2 * s) * (1 - s), 1, /thickness must/],
] as [string, string, string[][], Record<string, unknown>, (s: number) => number, number, RegExp][]) {
  const by = tool === "revolve" ? 360 : 2; // a share of a full turn
  test(`${tool} ${box}= takes a named size, follows it, holds on to it, and is refused by its own name when the size makes it impossible`, () => inTemp(async (dir) => {
    const { edges, open, kind: _, ...fields } = step, words = Object.entries({ ...fields, ...(edges ? { edges: "Z" } : {}), ...(open ? { open: "top" } : {}) }).map(([k, v]) => `${k}=${v}`);
    const name = "Sized", made = await build(await blank(), [["size", "add", "s", "value=1/4"], ...typed, [tool, "add", name, ...words, `${box}=s * ${by}`]]);
    assert.deepEqual(made.design.drawn!.at(-1), { ...step, name, [box]: `s * ${by}` });
    const solid = (solids: Solid[], s: number) => { assert.equal(solids.length, 1); assert.ok(Math.abs(solids[0]!.volume! - volume(s)) < 1e-6, `${solids[0]!.volume}, not ${volume(s)}`); };
    solid(made.solids, 0.25 * by);
    const file = (await ok(["size", made.file, "change", "s", "value=3/8"])).file;
    solid((await ok([tool, file, "change", name, `${box}=s*${by}`, "--version", "v50"])).solids, 0.375 * by); // the size command gives the weight alone
    await no(dir, ["size", file, "remove", "s"], new RegExp(`s is used by ${name} ${box}; change those first`));
    await no(dir, ["size", file, "change", "s", `value=${wrong / by}`], new RegExp(`"${name}"[^]*${why.source}`));
    await no(dir, [tool, file, "change", name, `${box}=nothing`], new RegExp(`${name} ${box}: "nothing" is not a named size`));
    const renamed = await ok(["size", file, "change", "s", "name=wide"]);
    assert.equal((renamed.design.drawn!.at(-1) as unknown as Record<string, unknown>)[box], `wide * ${by}`);
  }));
}

test("every size of a step that is left empty says so, how a size is typed and its range", () => inTemp(async (dir) => {
  const { file } = await build(await blank(), [OUTLINE, BLOCK, BOLT]), bolt = ["hole", file, "add", "New", "sketch=Bolt", "into=Block"], edge = ["add", "New", "into=Block", "edges=Z"];
  for (const [argv, box] of [
    [["extrude", file, "add", "New", "sketch=Outline", "distance="], "distance="], [[...bolt, "depth="], "depth= \\(or through\\)"], [[...bolt, "counterbore=,1/4"], "counterbore= across"],
    [[...bolt, "counterbore=1,"], "counterbore= deep"], [[...bolt, "countersink="], "countersink= across"], [["fillet", file, ...edge, "r="], "r="], [["chamfer", file, ...edge, "d="], "d="],
    [["shell", file, "add", "New", "into=Block", "open=top", "thickness="], "thickness="],
  ] as const) await no(dir, [...argv], new RegExp(`${box} is empty\\. Type a size in inches, such as 12, 12-1/2 or 12\\.5, or the name of a named size\\. ${box} is more than 0 and at most 1000 inches\\.`));
}));

test("a size cannot be renamed to the word for a hole that goes all the way: a depth of that name would turn into it", () => inTemp(async (dir) => {
  const { file } = await build(await blank(), [["size", "add", "deep", "value=1/2"], OUTLINE, BLOCK, BOLT, [...DRILL, "depth=deep"]]);
  await no(dir, ["size", file, "change", "deep", "name=through"], /"through" is the word for a hole that goes all the way/);
}));

test("a hole takes a counterbore or a countersink, follows a named size with it, changes to the other and loses it: volume and weight by hand, and what cannot be is refused by name", () => inTemp(async (dir) => {
  const HALF = ["sketch", "add", "Bolt", "plane=top", "at=0,0,1", "--circle", "3,2,1/2"], { file } = await build(await blank(), [["size", "add", "head", "value=1"], OUTLINE, BLOCK, HALF]);
  const top = (d: Design) => { const { counterbore, countersink } = d.drawn!.at(-1) as unknown as Record<string, unknown>; return { ...(counterbore ? { counterbore } : {}), ...(countersink ? { countersink } : {}) }; };
  /** The block, its hole and what the wider top takes beside it: a ring 1/4 deep, or a cone that ends as wide as the hole. */
  const rest = 24 - Math.PI / 16, ring = Math.PI / 4 * (1 - 0.25) / 4, cone = (D: number, angle: number) => { const h = (D - 0.5) / 2 / Math.tan(angle * Math.PI / 360); return Math.PI * h / 12 * (D * D + D / 2 + 0.25) - Math.PI / 16 * h; };
  const exact = (solids: Solid[], volume: number) => { one(solids, "Block", volume); assert.ok(Math.abs(solids[0]!.volume! - volume) < 1e-6, `${solids[0]!.volume}, by hand ${volume}`); };
  const bored = await ok(["hole", file, "add", "Bolt hole", "sketch=Bolt", "into=Block", "counterbore=1,1/4", "--version", "v20"]);
  assert.deepEqual(top(bored.design), { counterbore: { d: 1, depth: 0.25 } });
  exact(bored.solids, rest - ring);
  const sunk = await ok(["hole", file, "add", "Bolt hole", "sketch=Bolt", "into=Block", "countersink=1", "--version", "v30"]);
  assert.deepEqual(top(sunk.design), { countersink: { d: 1, angle: 82 } }, "82 degrees is written down when it is not typed");
  exact(sunk.solids, rest - cone(1, 82));
  const other = await ok(["hole", bored.file, "change", "Bolt hole", "counterbore=none", "countersink=head,90"]);
  assert.deepEqual(top(other.design), { countersink: { d: "head", angle: 90 } });
  exact(other.solids, rest - cone(1, 90));
  const { file: wider } = await ok(["size", other.file, "change", "head", "value=5/4"]);
  await no(dir, ["size", wider, "remove", "head"], /head is used by Bolt hole countersink d/);
  await no(dir, ["size", wider, "change", "head", "value=1/4"], /"Bolt hole"[^]*Make the countersink wider than the hole/);
  exact((await ok(["hole", wider, "change", "Bolt hole", "countersink=head"])).solids, rest - cone(1.25, 82));
  const plain = await ok(["hole", wider, "change", "Bolt hole", "countersink=none", "--version", "v40"]);
  assert.deepEqual(plain.design.drawn!.at(-1), { kind: "hole", name: "Bolt hole", depth: "through", sketch: "Bolt", into: "Block" }, "the plain hole as it always was");
  exact(plain.solids, rest);
  for (const [typed, words] of [
    ["counterbore=3/8,1/4", /"Bolt hole".*the counterbore is 0\.375 across and the hole 0\.5/], ["counterbore=1,1", /"Bolt hole".*as deep as the part or deeper/], ["countersink=4", /"Bolt hole".*as deep as the part or deeper/],
    ["countersink=1,8.2", /"Bolt hole".*countersink= angle must be at least 60 and at most 120 degrees, not "8\.2"/], ["countersink=1,180", /angle must be at least 60 and at most 120 degrees/], ["countersink=1,head", /"Bolt hole".*angle must be from 60 to 120 degrees/],
    ["counterbore=1", /counterbore= is how far across and how deep/], ["countersink=1,82,1", /countersink= is how far across, and its angle/],
  ] as const) await no(dir, ["hole", plain.file, "change", "Bolt hole", typed], words);
  await no(dir, ["hole", bored.file, "change", "Bolt hole", "countersink=1"], /"Bolt hole".*a counterbore or a countersink, not both/);
}));

test("a wider top that no longer starts on its face is refused when a size changes, and ivaldi check says so of a file that has one", async () => {
  const HALF = (...at: string[]) => ["sketch", "add", "Bolt", "plane=top", "at=0,0,1", ...at.flatMap((c) => ["--circle", c])], block = [["size", "add", "thick", "value=1"], OUTLINE, [...BLOCK.slice(0, -1), "distance=thick", "way=toward"]];
  for (const top of ["counterbore=1,1/4", "countersink=1,90"]) {
    const add = ["add", "Bolt hole", "sketch=Bolt", "into=Block", top];
    await inTemp(async (dir) => {
      const { file, design } = await build(await blank(), [...block, HALF("3,2,1/2"), ["hole", ...add]]);
      for (const [thick, off] of [[0.875, "0\\.125"], [1.005, "0\\.005"]] as const) {
        const words = new RegExp(`it is ${off} off it\\. Put "Bolt" on the top of Block, at Z ${thick}\\.`);
        await no(dir, ["size", file, "change", "thick", `value=${thick}`], words);
        const old = path.join(dir, "old.json");
        fs.writeFileSync(old, JSON.stringify({ ...design, item: "old", sizes: [{ name: "thick", value: thick }] }));
        const said = await run(["check", old]);
        assert.notEqual(said.exit, 0, said.text);
        assert.match(said.text, words);
        fs.rmSync(old);
      }
    });
    for (const [at, words] of [[["3/8,2,1/2"], /circle o1, at 0\.375, 2 in the sketch, does not lie whole/], [["2,2,1/2", "2.75,2,1/2"], /centres are 0\.75 apart/]] as const) await inTemp(async (dir) => {
      await no(dir, ["hole", (await build(await blank(), [...block, HALF(...at)])).file, ...add], words);
    });
  }
});

test("what cannot be done is refused by the step's name and the place, and nothing is written", () => inTemp(async (dir) => {
  const { file } = await build(await blank(), [OUTLINE, BLOCK, BOLT, DRILL]);
  for (const [argv, words] of [
    [["hole", "add", "Side", "sketch=Bolt", "into=Block", "bore=2"], /"Side": a hole takes sketch=, into=, depth=, counterbore=, countersink=, not bore=/],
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

// ---- the review of this step, each one run as it was found
const POST = ["sketch", "add", "Post outline", "plane=top", "at=0,0,1", "--rect", "1,1,2,2"], post = ["extrude", "add", "Post", "sketch=Post outline", "distance=2"];
const step = (d: Design, name: string) => d.drawn!.find((s) => s.name === name) as unknown as Record<string, unknown>;

test("a change keeps the way an extrude goes, and says so when a part turned into a cut goes the other way", () => inTemp(async (dir) => {
  const { file } = await build(await blank(), [OUTLINE, [...BLOCK, "way=away"], POST, [...post, "way=away"]]);
  const deeper = await ok(["extrude", file, "change", "Block", "distance=2", "op=new", "--version", "v20"]);
  assert.deepEqual(step(deeper.design, "Block"), { ...block, distance: 2, way: "away" });
  const joined = await ok(["extrude", file, "change", "Post", "op=join", "into=Block", "distance=3/2", "--version", "v30"]);
  assert.equal(step(joined.design, "Post").way, "away");
  assert.doesNotMatch(joined.text, /now goes/);
  assert.equal(step((await ok(["extrude", joined.file, "change", "Post", "op=new", "--version", "v40"])).design, "Post").way, "away");
  await no(dir, ["extrude", file, "change", "Block", "op=new"], /"Block" is like that already, so nothing changes/);

  const up = await build(await blank("Up"), [OUTLINE, BLOCK, POST, post]);
  const cut = await ok(["extrude", up.file, "change", "Post", "op=cut", "into=Block", "distance=1/4"]);
  assert.equal(step(cut.design, "Post").way, "away");
  assert.match(cut.text, /"Post" now goes away from you, as a cut does unless way= says another/);
  one(cut.solids, "Block", 24 - 4 / 4);
  const back = await ok(["extrude", cut.file, "change", "Post", "op=new"]);
  assert.match(back.text, /"Post" now goes toward you, as a new part does/);
}));

test("a material is refused where a step has none of its own: intersect, join and cut", () => inTemp(async (dir) => {
  const { file } = await build(await blank(), [OUTLINE, BLOCK, POST, HALF]);
  for (const op of ["intersect", "join", "cut"]) for (const [tool, more] of [["extrude", ["sketch=Post outline", "distance=1"]], ["revolve", ["sketch=Half", "axis=y"]]] as const) for (const material of ["aluminum", "steel"]) {
    await no(dir, [tool, file, "add", "Shared", ...more, `op=${op}`, "into=Block", `material=${material}`], new RegExp(`"Shared": op=${op} changes "Block", so it has no material of its own`));
  }
}));

test("a material is not a setting of a sketch or of a tool that makes no part, with change as with add", () => inTemp(async (dir) => {
  const { file } = await build(await blank(), [OUTLINE, BLOCK, BOLT, DRILL]);
  for (const material of ["aluminum", "cheese"]) {
    await no(dir, ["hole", file, "change", "Bolt hole", `material=${material}`], /"Bolt hole": a hole takes sketch=, into=, depth=, counterbore=, countersink=, and name= to rename it, not material=/);
    await no(dir, ["sketch", file, "change", "Outline", `material=${material}`], /"Outline": a sketch takes .* not material=/);
  }
  let versions = 20;
  const plain = await build(await blank("Plain"), [OUTLINE, BLOCK, POST, post]);
  for (const [tool, ...more] of [["fillet", "into=Block", "edges=Z", "r=1/4"], ["chamfer", "into=Block", "edges=Z", "d=1/4"], ["shell", "into=Block", "open=top", "thickness=1/4"], ["combine", "op=join", "into=Block", "tool=Post"]]) {
    const made = await ok([tool!, plain.file, "add", "It", ...more, "--version", `v${versions++}`]);
    await no(dir, [tool!, made.file, "change", "It", "material=aluminum"], new RegExp(`"It": a ${tool} takes .* not material=`));
  }
}));

test("a joined solid takes a new name and a material in one change, and so does a step that is off", () => inTemp(async () => {
  const joined = await build(await blank(), [OUTLINE, BLOCK, POST, post, ["combine", "add", "Joined", "op=join", "into=Block", "tool=Post"]]);
  const foot = await ok(["extrude", joined.file, "change", "Block", "name=Foot", "material=aluminum", "--version", "v50"]);
  assert.deepEqual(["Foot", "Post"].map((n) => step(foot.design, n).material), ["aluminum", "aluminum"]);
  assert.equal(step(foot.design, "Joined").into, "Foot");
  one(foot.solids, "Foot", 24 + 8, ALUMINUM);
  const off = await ok(["step", joined.file, "off", "Block", "--version", "v60"]), painted = await ok(["extrude", off.file, "change", "Block", "material=aluminum"]);
  assert.deepEqual([step(painted.design, "Block").off, step(painted.design, "Block").material, step(painted.design, "Post").material], [true, "aluminum", "aluminum"]);
  one((await build(painted.file, [["step", "on", "Block"], ["extrude", "change", "Block", "distance=1", "name=Base"]])).solids, "Base", 32, ALUMINUM);
}));

test("a cut turned into a part of its own takes a material in the same change", () => inTemp(async () => {
  const cut = await build(await blank("Pocket"), [OUTLINE, BLOCK, POST, ["extrude", "add", "Pocket", "sketch=Post outline", "distance=1/4", "op=cut", "into=Block"], ["extrude", "change", "Pocket", "op=new", "material=aluminum"]]);
  one(cut.solids, "Pocket", 1, ALUMINUM);
  one(cut.solids, "Block", 24);
}));

test("a step moved or taken out may not stop one that built before, and a design that is broken already can still be mended that way", () => inTemp(async (dir) => {
  const { file } = await build(await blank(), [OUTLINE, BLOCK, BOLT, ["fillet", "add", "Round", "into=Block", "edges=Z", "r=1/4"], DRILL]);
  await no(dir, ["step", file, "earlier", "Bolt hole"], /With this change "Round" would no longer build: /);
  await no(dir, ["step", file, "later", "Round"], /With this change "Round" would no longer build: /);
  const boss = await build(await blank("Boss"), [OUTLINE, BLOCK, POST, [...post, "op=join", "into=Block"], ["sketch", "add", "Pin", "plane=top", "at=0,0,3", "--circle", "2,2,1/2"], ["hole", "add", "Pin hole", "sketch=Pin", "into=Block", "depth=1"]]);
  await no(dir, ["step", boss.file, "remove", "Post"], /With this change "Pin hole" would no longer build: /);

  // The same list as an older program could have written it: the hole before the round, and a second hole in the air.
  const drawn = (await ok(["extrude", file, "change", "Block", "distance=2", "--version", "v70"])).design.drawn!, at = drawn.findIndex((s) => s.name === "Round");
  const broken = path.join(dir, "Broken v1.json"), air = [{ ...onScreen("Air", "top", [40, 0, 0], ["circle", [0, 0], [1, 0]]) }, { kind: "hole", name: "Missed", sketch: "Air", into: "Block", depth: "through" }];
  fs.writeFileSync(broken, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Solids", item: "Broken", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [...drawn.toSpliced(at, 1), drawn[at], ...air] }));
  const mended = await build(broken, [["step", "earlier", "Round"], ["step", "remove", "Missed"]]);
  assert.doesNotMatch(mended.text, /not built|does not build/);
}));

test("a refusal of a solid says nothing about plates, and a plate's own still says what to type", () => inTemp(async (dir) => {
  const { file } = await build(await blank(), [OUTLINE, BLOCK, POST, post]);
  const hint = /--hole|w= and h=/;
  for (const line of [["extrude", file, "add", "Wrong", "sketch=Post outline", "distance=1", "way=toward", "op=cut", "into=Block"], ["combine", file, "add", "Wrong", "op=cut", "into=Block", "tool=Post"], ["combine", file, "add", "Wrong", "op=intersect", "into=Block", "tool=Post"]]) {
    await no(dir, line, /"Wrong".*overlap/);
    assert.doesNotMatch((await run([...line, ...WHO])).text, hint);
  }
  await no(dir, ["plate", file, "add", "Base", "stock=sheet 11ga", "at=0,0,0", "w=12", "h=8", "--hole", "3,3,1", "--hole", "3.5,3,1"], /holes 1 and 2 overlap\. .*--hole x,y,size/);
}));

test("a plate or member command on a solid names the solid's own command", () => inTemp(async (dir) => {
  const { file } = await build(await blank(), [OUTLINE, BLOCK]);
  await no(dir, ["plate", file, "change", "Block", "w=5"], /"Block" is an extrude, not a plate: use ivaldi extrude /);
  await no(dir, ["member", file, "change", "Outline", "stock=tube 1x1 16ga"], /"Outline" is a sketch, not a member: use ivaldi sketch /);
}));

test("a 6 x 4 rectangle opened from a DXF on the ground and pushed 1 in stands on it when the way is not said, and a cut goes into it", () => inTemp(async (dir) => {
  const from = path.join(dir, "outline.dxf"); // CAD: a 6 x 4 closed polyline in inches
  fs.writeFileSync(from, [0, "SECTION", 2, "HEADER", 9, "$INSUNITS", 70, 1, 0, "ENDSEC", 0, "SECTION", 2, "ENTITIES", 0, "LWPOLYLINE", 8, 0, 90, 4, 70, 1, 10, 0, 20, 0, 10, 6, 20, 0, 10, 6, 20, 4, 10, 0, 20, 4, 0, "ENDSEC", 0, "EOF"].join("\n"));
  const { file, design, solids } = await build(await blank(), [["open", from, "name=Outline", "plane=top"], BLOCK]);
  assert.equal(step(design, "Block").way, "toward");
  one(solids, "Block", 24);
  assert.equal((await run(["check", file])).json.result, "pass", "its base is on the ground, not 1 in under it");
  const cut = await build(file, [["open", from, "name=Top", "plane=top", "at=0,0,1"], ["extrude", "add", "Cut", "sketch=Top", "distance=1/4", "op=cut", "into=Block"]]);
  assert.equal(step(cut.design, "Cut").way, "away");
  one(cut.solids, "Block", 24 * 0.75);
  assert.doesNotMatch((await run(["help", "extrude"])).text, /the other way round/);
  assert.match((await run(["help", "extrude"])).text, /from a DXF before December 25 2026 keeps its old way/); // old designs keep their shape, see old file 29
}));
