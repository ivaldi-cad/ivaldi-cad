// Step 4.9a: trim, extend, break and offset by command, each typed line one new version, with areas and volumes worked out by hand here.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { profileOf, SCHEMA, sketchTools as T, type Design, type DrawnSketch } from "@gerarden-cad/core";
import { run } from "../src/index.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-sketch-edit-"));
process.env.IVALDI_DATA = dir;
process.env.IVALDI_BACKUP = "off";
after(() => fs.rmSync(dir, { recursive: true, force: true }));

const WHO = ["--by", "Test", "--why", "Sketch check"], STEEL = 0.2836; // lb per cu in
const at = (...places: string[]) => places.flatMap((p) => ["--near", p]);
async function ok(argv: string[]) {
  const r = await run([...argv, ...WHO]);
  assert.equal(r.json.ok, true, `${argv.join(" ")}\n${r.text}`);
  return { file: r.json.file as string, design: r.json.design as Design, solids: r.json.solids as { name: string; volume: number; weightLb: number }[], json: r.json, text: r.text };
}
/** Several in a row, each on the file the one before wrote. */
async function build(item: string, lines: string[][]) {
  let last = await ok(["new", "blank@1", "--customer", "Shop Stock", "--job", "Sketches", "--item", item]);
  for (const [command, ...rest] of lines) last = await ok([command!, last.file, ...rest]);
  return last;
}
const files = () => (fs.readdirSync(dir, { recursive: true, withFileTypes: true }) as fs.Dirent[]).filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name)).sort().map((f) => [f, fs.readFileSync(f, "utf8")]);
async function no(argv: string[], words: RegExp) {
  const before = files(), r = await run([...argv, ...WHO]);
  assert.equal(r.exit, 2, `${argv.join(" ")}\n${r.text}`);
  assert.match(r.text, words, argv.join(" "));
  assert.deepEqual(files(), before, `${argv.join(" ")} was refused and still wrote`);
}
const near = (got: number, want: number) => assert.ok(Math.abs(got - want) < 1e-4, `${got}, not ${want}`);
const sketchOf = (d: Design, name = "Outline") => d.drawn!.find((s) => s.name === name) as DrawnSketch;

test("a bracket the quick way, by laying shapes over each other and trimming, is the bracket drawn line by line: the same outline, volume, weight and cut list", async () => {
  // An angle 6 x 4 with legs 2 and 1 wide, and a slot 1/2 wide that runs in 1-1/2 from its left side at 3 up; 1/2 thick.
  const quick = await build("Bracket quick", [
    ["sketch", "add", "Outline", "plane=top", "--rect", "0,0,6,4", "--rect", "2,1,6,5", "--slot", "0,3,3,1/2"],
    ["sketch", "trim", "Outline", ...at("8,3", "5,6", "7,1", "2,5", "6,3", "5,4", "-1.5,3", "-0.5,2.75", "-0.5,3.25", "0,3")],
    ["extrude", "add", "Bracket", "sketch=Outline", "distance=1/2"],
  ]);
  // Line by line, every point where it belongs.
  let s = T.newSketch("Outline", "top", [0, 0, 0], true);
  const xy: [number, number][] = [[0, 2.75], [0, 0], [6, 0], [6, 1], [2, 1], [2, 4], [0, 4], [0, 3.25], [1.25, 3.25]];
  for (const [i, p] of xy.entries()) if (i) s = T.line(s, i > 1 ? `p${i}` : xy[0]!, p).sketch;
  s = T.line(s, [1.25, 2.75], "p1").sketch;
  s = T.arc(s, [1.25, 3], "p10", "p9").sketch;
  for (const p of Object.keys(s.points)) s = T.addLock(s, { fixed: p }).sketch;
  const file = path.join(dir, "Bracket long v1.json");
  fs.writeFileSync(file, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Sketches", item: "Bracket long", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [s] }));
  const long = await ok(["extrude", file, "add", "Bracket", "sketch=Outline", "distance=1/2"]);
  const segs = (d: Design) => { const { outer, holes } = profileOf(sketchOf(d)).outline; return JSON.stringify([outer, holes], (_, v: unknown) => (typeof v === "number" ? Number(v.toFixed(6)) + 0 : v)); };
  assert.equal(segs(quick.design), segs(long.design));
  // By hand: 6 x 1 and 2 x 3, less 1-1/4 x 1/2 and half a circle 1/2 across; times 1/2.
  const volume = (6 + 6 - 1.25 * 0.5 - Math.PI * 0.25 ** 2 / 2) / 2;
  for (const { solids } of [quick, long]) { near(solids[0]!.volume, volume); near(solids[0]!.weightLb, volume * STEEL); }
  const cut = async (f: string) => (await run(["cutlist", f])).json.cutList;
  assert.deepEqual(await cut(quick.file), await cut(long.file));
});

test("each says what it made, what went and what holds it now; a line typed is one version, and the file before it is as it was", async () => {
  const drawn = await build("Words", [["sketch", "add", "Outline", "plane=top", "--rect", "0,0,6,4", "--rect", "4,1,4,5"]]), was = fs.readFileSync(drawn.file, "utf8");
  const cut = await ok(["sketch", drawn.file, "trim", "Outline", ...at("6,3,l2")]);
  assert.match(cut.text, /trim near 6, 3 on l2:\n {4}now: line l2 from 6, 0 to 6, 1\n {4}held another way: k\d+, p2 is 4 from p3 \(was l2 is 4\)\n {4}Fully sized\./);
  assert.deepEqual((cut.json.edits as { near: number[]; gone: string[] }[]).map((e) => e.near), [[6, 3]]);
  assert.equal(fs.readFileSync(drawn.file, "utf8"), was);
  assert.match(path.basename(cut.file), /v3/);
  const broken = await ok(["sketch", drawn.file, "break", "Outline", ...at("3,0"), "--version", "v9"]);
  assert.match(broken.text, /new: line l9 from 3, 0 to 6, 0/);
  const grown = await build("Grown", [["sketch", "add", "Outline", "plane=top", "--rect", "0,0,2,2", "--rect", "4,-1,1,4"], ["sketch", "extend", "Outline", ...at("1.9,0")]]);
  assert.deepEqual(sketchOf(grown.design).points[(sketchOf(grown.design).items.l1 as { line: string[] }).line[1]!], [4, 0]);
  assert.match(grown.text, /held another way: .*\(was l1 is 2\)/);
});

test("offset by command: a frame from one rectangle, the copy round outside, one side alone; and what does not fit says the most that does", async () => {
  const frame = await build("Frame", [["sketch", "add", "Outline", "plane=top", "--rect", "0,0,6,4"], ["sketch", "offset", "Outline", ...at("3,0"), "distance=1/2", "toward=3,2"], ["extrude", "add", "Frame", "sketch=Outline", "distance=1"]]);
  near(frame.solids[0]!.volume, 24 - 5 * 3);
  const one = await build("Offsets", [["sketch", "add", "Outline", "plane=top", "--rect", "0,0,6,4"]]);
  const round = await ok(["sketch", one.file, "offset", "Outline", ...at("3,0"), "distance=1/2", "toward=3,-1", "corners=round"]);
  assert.equal(Object.keys(sketchOf(round.design).items).filter((id) => id.startsWith("a")).length, 4);
  assert.match(round.text, /held by one size: k\d+, /);
  const alone = await ok(["sketch", one.file, "offset", "Outline", ...at("0,0,l1"), "distance=0.125", "toward=3,-1", "chain=no", "--version", "v8"]);
  assert.match(alone.text, /new: line l5 from 0, -0\.125 to 6, -0\.125\n/);
  await no(["sketch", one.file, "offset", "Outline", ...at("3,0"), "distance=2", "toward=3,2"], /an offset of 2 does not fit on that side: .*The most that fits is 1\.999/);
  await no(["sketch", one.file, "offset", "Outline", ...at("3,0"), "distance=deck", "toward=3,2"], /named size or a formula with one does not work here yet: type the number/);
  for (const d of ["0", "-1", "", "abc"]) await no(["sketch", one.file, "offset", "Outline", ...at("3,0"), `distance=${d}`, "toward=3,2"], /distance= /);
});

test("a hole step is named before it loses a circle, and loses it only with --force; an outline a solid stands on may not be left open", async () => {
  const drilled = await build("Holes", [["sketch", "add", "Outline", "plane=top", "--rect", "0,0,6,4"], ["extrude", "add", "Block", "sketch=Outline", "distance=1"],
    ["sketch", "add", "Bolt", "plane=top", "at=0,0,1", "--circle", "2,2,1", "--circle", "4,2,1", "--rect", "1,2,2,1"], ["hole", "add", "Bolt hole", "sketch=Bolt", "into=Block"]]);
  near(drilled.solids[0]!.volume, 24 - 2 * Math.PI / 4);
  const line = ["sketch", drilled.file, "trim", "Bolt", ...at("2,2.5")];
  await no(line, /"Bolt hole" drills circle o1 of "Bolt", and would lose it\. If that is meant, run it again with --force/);
  near((await ok([...line, "--force"])).solids[0]!.volume, 24 - Math.PI / 4);
  await no(["sketch", drilled.file, "trim", "Outline", ...at("3,0")], /"Block"/);
});

test("what cannot be read is refused in words, and nothing is written", async () => {
  const { file } = await build("Refused", [["sketch", "add", "Outline", "plane=top", "--rect", "0,0,6,4", "--circle", "3,2,1"], ["extrude", "add", "Block", "sketch=Outline", "distance=1"]]);
  await no(["sketch", file, "trim", "Outline"], /Say where, with --near x,y/);
  await no(["sketch", file, "trim", "Nothing", ...at("3,0")], /Nothing/);
  for (const bad of ["3", "3,0,l1,l2", "3,0,", ""]) await no(["sketch", file, "trim", "Outline", ...at(bad)], /--near is x,y on the sketch/);
  await no(["sketch", file, "trim", "Outline", ...at("3,abc")], /--near 1 y must be from -\d+ to/);
  await no(["sketch", file, "trim", "Outline", ...at("3,1")], /nothing is within 0\.25 of 3, 1/);
  await no(["sketch", file, "trim", "Outline", ...at("3,0,l9")], /there is no line, arc or circle l9/);
  await no(["sketch", file, "trim", "Outline", ...at("3,2.5")], /nothing meets circle o1/);
  await no(["sketch", file, "trim", "Outline", "distance=1", ...at("3,0")], /trim takes --near only, not distance=/);
  await no(["sketch", file, "trim", "Outline", "--rect", "0,0,1,1", ...at("3,0")], /trim takes --near, not --rect/);
  await no(["sketch", file, "offset", "Outline", ...at("3,0")], /offset needs distance= and toward=x,y/);
  await no(["sketch", file, "offset", "Outline", ...at("3,0"), "distance=1", "toward=3"], /toward= is x,y/);
  await no(["sketch", file, "offset", "Outline", ...at("3,0"), "distance=1", "toward=3,1", "corners=soft"], /corners= is "sharp" or "round"/);
  await no(["sketch", file, "change", "Outline", "plane=top", ...at("3,0")], /--near goes with trim, extend, break or offset/);
  await no(["sketch", file, "add", "Other", "plane=top", "--rect", "0,0,1,1", "--force"], /--force goes with/);
  await no(["extrude", file, "trim", "Block"], /Say what to do: add, change or remove/);
  await no(["sketch", file, "cut", "Outline"], /Say what to do: add, change, trim, extend, break, offset or remove/);
  // Two in one line, the second one wrong: the first is not kept either.
  await no(["sketch", file, "break", "Outline", ...at("3,0", "9,9")], /nothing is within/);
});
