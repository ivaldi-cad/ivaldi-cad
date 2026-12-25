// Review of step 3.1a: turning a step on is held to what adding and changing it are held to. It may not be broken itself, no
// step that built before may stop, and one that only waits on a step still off may be turned on, so a design is put right in
// any order. Each test works in its own temp data folder with the Drive backup off.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Design } from "@gerarden-cad/core";
import { run } from "../src/index.ts";

const WHO = ["--by", "Test", "--why", "Turned on"];
async function inTemp(f: (dir: string) => Promise<void>): Promise<void> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-step-on-")), was = { data: process.env.IVALDI_DATA, backup: process.env.IVALDI_BACKUP };
  process.env.IVALDI_DATA = dir;
  process.env.IVALDI_BACKUP = "off";
  try { await f(dir); } finally {
    for (const [k, v] of [["IVALDI_DATA", was.data], ["IVALDI_BACKUP", was.backup]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
/** Several in a row on a new blank design, each on the file the one before wrote. Exit 1 is a house check failing on a test shape. */
let items = 0;
async function build(lines: string[][]) {
  let r = await run(["new", "blank@1", "--customer", "Shop Stock", "--job", "On", "--item", `Tray ${++items}`, ...WHO]);
  for (const [command, ...rest] of lines) {
    r = await run([command!, r.json.file as string, ...rest, ...WHO]);
    assert.equal(r.json.ok, true, `${command} ${rest.join(" ")}\n${r.text}`);
  }
  return { file: r.json.file as string, design: r.json.design as Design, text: r.text };
}
const files = (dir: string) => (fs.readdirSync(dir, { recursive: true }) as string[]).sort();
async function no(dir: string, argv: string[], words: RegExp) {
  const before = files(dir), r = await run([...argv, ...WHO]);
  assert.equal(r.exit, 2, `${argv.join(" ")}\n${r.text}`);
  assert.match(r.text, words);
  assert.match(r.text, /[^.]\. Nothing was written\.$/);
  assert.deepEqual(files(dir), before, "refused, and still wrote");
}

const base = (w: number, h: number) => ["plate", "add", "Base", "stock=sheet 11ga", "plane=top", "at=0,0,1", `w=${w}`, `h=${h}`];
const lip = (name: string, edge: string, ...more: string[]) => ["flange", "add", name, "plate=Base", `edge=${edge}`, ...more];
for (const [what, plate, one, two, why] of [
  ["two on one edge", base(12, 6), lip("Lip1", "bottom", "height=2"), lip("Lip2", "bottom", "height=3"), /the bottom edge already has the flange/],
  ["two that lean into each other at a corner", base(12, 6), lip("Lip1", "bottom", "height=2", "angle=135"), lip("Lip2", "right", "height=2", "angle=135"), /at their corner/],
  ["two that lean into each other across the plate", base(12, 2.5), lip("Lip1", "bottom", "height=2", "angle=135"), lip("Lip2", "top", "height=2", "angle=135"), /flange \(2 in at 135 degrees\)/],
  ["a flat too big for the sheet", base(48, 118.5), lip("Lip1", "bottom", "height=1.5"), lip("Lip2", "top", "height=1.5"), /sheet/],
  ["a web too thin", base(12, 6), lip("Lip1", "bottom", "height=2", "to=0.48"), lip("Lip2", "right", "height=2", "from=0.4"), /The flat /],
] as [string, string[], string[], string[], RegExp][]) test(`a flange is not turned on into a plate that cannot be made: ${what}, whichever is first`, () => inTemp(async (dir) => {
  const { file } = await build([plate, one, ["step", "off", "Lip1"], two]);
  await no(dir, ["step", file, "on", "Lip1"], why);
  const other = await build([plate, one, ["step", "off", "Lip1"], two, ["step", "off", "Lip2"], ["step", "on", "Lip1"]]);
  await no(dir, ["step", other.file, "on", "Lip2"], why);
}));

const OUTLINE = ["sketch", "add", "Outline", "plane=top", "--rect", "0,0,6,4"], BLOCK = ["extrude", "add", "Block", "sketch=Outline", "distance=1"];
const PAD = ["sketch", "add", "Pad", "plane=top", "at=0,0,1", "--rect", "1,1,2,1"], AWAY = ["sketch", "change", "Pad", "--rect", "40,1,2,1"], THIN = ["sketch", "change", "Outline", "--rect", "0,0,6,1/4"];
const post = ["extrude", "add", "Post", "sketch=Pad", "distance=1", "way=both"];
for (const [kind, before, it, after] of [
  ["extrude", [PAD], ["extrude", "add", "It", "sketch=Pad", "distance=1/4", "op=cut", "into=Block"], AWAY],
  ["revolve", [["sketch", "add", "Half", "plane=front", "at=3,2,0", "--rect", "0,0,1/2,3"]], ["revolve", "add", "It", "sketch=Half", "axis=y", "op=cut", "into=Block"], ["sketch", "change", "Half", "at=40,2,0"]],
  ["hole", [["sketch", "add", "Bolt", "plane=top", "at=0,0,1", "--circle", "3,2,1"]], ["hole", "add", "It", "sketch=Bolt", "into=Block"], ["sketch", "change", "Bolt", "--circle", "30,2,1"]],
  ["fillet", [], ["fillet", "add", "It", "into=Block", "edges=Z", "r=1/2"], THIN],
  ["chamfer", [], ["chamfer", "add", "It", "into=Block", "edges=Z", "d=1/2"], THIN],
  ["shell", [], ["shell", "add", "It", "into=Block", "open=top", "thickness=1/4"], THIN],
  ["combine", [PAD, post], ["combine", "add", "It", "op=cut", "into=Block", "tool=Post"], AWAY],
] as [string, string[][], string[], string[]][]) test(`${kind}: one that no longer builds is not turned on, and one that waits is`, () => inTemp(async (dir) => {
  const lines = [OUTLINE, BLOCK, ...before, it, ["step", "off", "It"]];
  await no(dir, ["step", (await build([...lines, after])).file, "on", "It"], /It/);
  // The part it is on is off as well: turned on it waits, and is built once the part is on.
  const waits = await build([...lines, ["step", "off", "Block"], ["step", "on", "It"]]);
  assert.match(waits.text, /"It" waits on Block, which is turned off|"It" .*Block/);
  const right = await run(["step", waits.file, "on", "Block", ...WHO]);
  assert.equal(right.json.ok, true, right.text);
  assert.doesNotMatch(right.text, /not built/);
}));

test("a step is not turned on when one that built before would stop: a part used up under a later step", () => inTemp(async (dir) => {
  const { file } = await build([OUTLINE, BLOCK, PAD, post, ["combine", "add", "One", "op=join", "into=Block", "tool=Post"], ["step", "off", "One"], ["fillet", "add", "Round", "into=Post", "edges=Z", "r=1/8"]]);
  await no(dir, ["step", file, "on", "One"], /With this change "Round" would no longer build: /);
}));

test("a plate, a member and a sketch are turned on again, and what waited on them is built", () => inTemp(async () => {
  const { design, text } = await build([base(12, 6), lip("Lip", "bottom", "height=2"), ["member", "add", "Rail", "stock=tube 1x1 16ga", "from=0,20,0.5", "to=24,20,0.5"], ["sketch", "add", "Face", "plane=top", "at=40,0,1", "--rect", "0,0,6,4"], ["extrude", "add", "Slab", "sketch=Face", "distance=1"],
    ["step", "off", "Base"], ["step", "off", "Lip"], ["step", "off", "Rail"], ["step", "off", "Face"], ["step", "on", "Lip"], ["step", "on", "Base"], ["step", "on", "Rail"], ["step", "on", "Face"]]);
  assert.ok(design.drawn!.every((s) => !s.off));
  assert.doesNotMatch(text, /not built/);
}));

test("a plate turned on under two flanges that clash is saved, because it broke neither, and the answer names the one not built", () => inTemp(async () => {
  const { file, text } = await build([base(12, 6), lip("Lip1", "bottom", "height=2"), ["step", "off", "Lip1"], lip("Lip2", "bottom", "height=3"), ["step", "off", "Base"], ["step", "on", "Lip1"], ["step", "on", "Base"]]);
  assert.match(text, /1 step is not built\.\n +"Lip2" does not build: .*already has the flange "Lip1"/);
  assert.doesNotMatch((await run(["step", file, "off", "Lip2", ...WHO])).text, /not built/);
}));
