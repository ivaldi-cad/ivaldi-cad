// Step 2.8e: the rows of docs/errors that a solid command could bring back, tried by typing: E01, E02, E14 and E40.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { run } from "../src/index.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-solid-errors-"));
process.env.IVALDI_DATA = dir;
process.env.IVALDI_BACKUP = "off";
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const WHO = ["--by", "Test", "--why", "Error rows"];
const files = () => (fs.readdirSync(dir, { recursive: true }) as string[]).sort();
async function ok(file: string, [command, ...rest]: string[]) {
  const r = await run([command!, file, ...rest, ...WHO]);
  assert.equal(r.json.ok, true, `${command} ${rest.join(" ")}\n${r.text}`);
  return { file: r.json.file as string, solids: r.json.solids as { name: string; volume: number }[] };
}
async function build(lines: string[][]) {
  const start = await run(["new", "blank@1", "--customer", "Shop Stock", "--job", "Errors", "--item", `Item ${n++}`, ...WHO]);
  let last = { file: start.json.file as string, solids: [] as { name: string; volume: number }[] };
  for (const l of lines) last = await ok(last.file, l);
  return last;
}
async function no(file: string, [command, ...rest]: string[], words: RegExp) {
  const was = files(), r = await run([command!, file, ...rest, ...WHO]);
  assert.equal(r.exit, 2, `${command} ${rest.join(" ")}\n${r.text}`);
  assert.match(r.text, words, `${command} ${rest.join(" ")}`);
  assert.doesNotMatch(r.text, /\[object|NaN|undefined/);
  assert.deepEqual(files(), was, "refused, and still wrote");
}
let n = 0, box = "";
const BLOCK = [["sketch", "add", "S", "plane=top", "--rect", "0,0,4,3"], ["extrude", "add", "Block", "sketch=S", "distance=2"]];
before(async () => { box = (await build(BLOCK)).file; });

for (const [what, lines, tool] of [
  ["a 2 in block that overlaps it by 1 in", [["sketch", "add", "O", "plane=top", "--rect", "3,0,2,2"], ["extrude", "add", "Tool", "sketch=O", "distance=2"]], 8],
  ["a round bar 1 in across and 6 in long through it", [["sketch", "add", "O", "plane=top", "at=0,0,-2", "--circle", "2,1.5,1"], ["extrude", "add", "Tool", "sketch=O", "distance=6"]], Math.PI * 1.5],
] as [string, string[][], number][]) test(`E01: a 4 x 3 x 2 block and ${what}: join plus overlap is both added up, cut plus overlap is the block`, async () => {
  const both = await build([...BLOCK, ...lines]), by: Record<string, number> = {};
  for (const op of ["join", "cut", "intersect"]) {
    const { solids } = await ok(both.file, ["combine", "add", op, `op=${op}`, "into=Block", "tool=Tool", "--version", op]);
    assert.deepEqual(solids.map((s) => s.name), ["Block"]);
    by[op] = solids[0]!.volume;
  }
  const close = (got: number, want: number) => assert.ok(Math.abs(got - want) <= want * 1e-6, `${got}, not ${want}`); // 0.0001 percent
  close(by.join! + by.intersect!, 24 + tool);
  close(by.cut! + by.intersect!, 24);
});

test("E01: a cut that removes nothing is refused by name, and nothing is written", async () => {
  const { file } = await build([...BLOCK, ["sketch", "add", "O", "plane=top", "--rect", "20,0,2,2"], ["extrude", "add", "Tool", "sketch=O", "distance=2"]]);
  await no(file, ["combine", "add", "Miss", "op=cut", "into=Block", "tool=Tool"], /"Miss"/);
  await no(file, ["extrude", "add", "Miss", "sketch=O", "distance=1", "op=cut", "into=Block"], /"Miss"/);
});

test("E02: four upright edges of a 4 x 3 x 2 block rounded to 1/2 leave 23.5708 cu in; a radius with no room is refused by name", async () => {
  const { solids } = await ok(box, ["fillet", "add", "Round", "into=Block", "edges=Z", "r=1/2", "--version", "rounded"]);
  assert.ok(Math.abs(solids[0]!.volume - 23.5708) < 1e-4, String(solids[0]!.volume));
  for (const [command, key] of [["fillet", "r"], ["chamfer", "d"]]) await no(box, [command!, "add", "Too big", "into=Block", "edges=Z", `${key}=2`], /"Too big"/);
});

test("E14: an outline that crosses the line it turns about is refused in words; one that touches it is a sound solid", async () => {
  const { file } = await build([["sketch", "add", "Across", "plane=front", "--rect", "-1,0,3,1"], ["sketch", "add", "Touching", "plane=front", "--rect", "0,0,1,2"]]);
  await no(file, ["revolve", "add", "Ball", "sketch=Across", "axis=y"], /"Ball".*(cross|line|axis)/i);
  const { solids } = await ok(file, ["revolve", "add", "Post", "sketch=Touching", "axis=y"]);
  assert.ok(Math.abs(solids[0]!.volume - 2 * Math.PI) < 1e-4);
});

// Every size box of every solid command, with the command around it, and true for a place, which may be at zero or below it.
const BOXES: [string, string, (v: string) => string[], boolean?][] = [
  ["distance=", "extrude", (v) => ["extrude", "add", "New", "sketch=S", `distance=${v}`]],
  ["angle=", "revolve", (v) => ["revolve", "add", "New", "sketch=S", "axis=y", `angle=${v}`]],
  ["depth=", "hole", (v) => ["hole", "add", "New", "sketch=S", "into=Block", `depth=${v}`]],
  ["counterbore= across", "hole", (v) => ["hole", "add", "New", "sketch=S", "into=Block", `counterbore=${v},1/4`]],
  ["counterbore= deep", "hole", (v) => ["hole", "add", "New", "sketch=S", "into=Block", `counterbore=2,${v}`]],
  ["countersink= across", "hole", (v) => ["hole", "add", "New", "sketch=S", "into=Block", `countersink=${v}`]],
  ["countersink= angle", "hole", (v) => ["hole", "add", "New", "sketch=S", "into=Block", `countersink=2,${v}`]],
  ["r=", "fillet", (v) => ["fillet", "add", "New", "into=Block", "edges=Z", `r=${v}`]],
  ["d=", "chamfer", (v) => ["chamfer", "add", "New", "into=Block", "edges=Z", `d=${v}`]],
  ["thickness=", "shell", (v) => ["shell", "add", "New", "into=Block", "open=top", `thickness=${v}`]],
  ["at= Z", "sketch", (v) => ["sketch", "add", "New", "plane=top", `at=0,0,${v}`, "--rect", "0,0,1,1"], true],
  ["--rect 1 x", "sketch", (v) => ["sketch", "add", "New", "plane=top", "--rect", `${v},0,1,1`], true],
  ["--rect 1 wide", "sketch", (v) => ["sketch", "add", "New", "plane=top", "--rect", `0,0,${v},1`]],
  ["--rect 1 high", "sketch", (v) => ["sketch", "add", "New", "plane=top", "--rect", `0,0,1,${v}`]],
  ["--circle 1 size", "sketch", (v) => ["sketch", "add", "New", "plane=top", "--circle", `0,0,${v}`]],
  ["--slot 1 long", "sketch", (v) => ["sketch", "add", "New", "plane=top", "--slot", `0,0,${v},1`]],
  ["--slot 1 wide", "sketch", (v) => ["sketch", "add", "New", "plane=top", "--slot", `0,0,2,${v}`]],
  ["--polygon 1 sides", "sketch", (v) => ["sketch", "add", "New", "plane=top", "--polygon", `0,0,${v},1`]],
  ["--polygon 1 size", "sketch", (v) => ["sketch", "add", "New", "plane=top", "--polygon", `0,0,6,${v}`]],
];
for (const [named, command, line, place] of BOXES) test(`E40: ${command} ${named} refuses 0, -1, blank, 0.0000001, 100000, 1/0 and abc in words that name the box, and writes nothing`, async () => {
  for (const v of ["0", "-1", "", "0.0000001", "100000", "1/0", "abc"]) {
    if (place && (v === "0" || v === "-1")) continue;
    // The size box of a solid step can hold a name, so there abc is a name nobody has given a size.
    if (command !== "sketch" && v === "abc") { await no(box, line(v), new RegExp(`New ${named.split("=")[0]}.*: "abc" is not a named size`)); continue; }
    const said = new RegExp(`"New".*(${named})`, "i");
    await no(box, line(v), said);
    await no(box, line(v), v === "0.0000001" ? /decimal|more than 0|at least|whole number/i : /more than 0|at least|from -?\d|whole number/i);
  }
});
