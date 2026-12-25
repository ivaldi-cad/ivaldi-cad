// Step 3.1a: the rows of docs/errors about bent parts, tried by typing: E33, E50 (the parts a command can reach) and E52.
// 16 ga by hand: t 0.0598, inside radius 0.0598, K 0.4. A square bend takes 0.2392 - 0.1315070 = 0.1076930 off its two legs.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { run } from "../src/index.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-flange-errors-"));
process.env.IVALDI_DATA = dir;
process.env.IVALDI_BACKUP = "off";
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const WHO = ["--by", "Test", "--why", "Error rows"], TAKES = 0.107693, STEEL = 0.2836; // lb per cu in
type Flat = { plate: string; w: number; h: number; weightLb: number; folds: unknown[] };
const near = (got: number, want: number, what = "") => assert.ok(Math.abs(got - want) < 2e-6, `${what} ${got}, not ${want}`);
async function ok(file: string, [command, ...rest]: string[]) {
  const r = await run([command!, file, ...rest, ...WHO]);
  assert.equal(r.json.ok, true, `${command} ${rest.join(" ")}\n${r.text}`);
  return { file: r.json.file as string, flats: r.json.flats as Flat[], text: r.text };
}
let n = 0;
async function build(lines: string[][]) {
  const start = await run(["new", "blank@1", "--customer", "Shop Stock", "--job", "Bends", "--item", `Item ${++n}`, "--qty", "2", ...WHO]);
  let last = { file: start.json.file as string, flats: [] as Flat[], text: "" };
  for (const l of lines) last = await ok(last.file, l);
  return last;
}
async function no(file: string, [command, ...rest]: string[], words: RegExp) {
  const files = () => (fs.readdirSync(dir, { recursive: true }) as string[]).sort(), was = files(), r = await run([command!, file, ...rest, ...WHO]);
  assert.equal(r.exit, 2, r.text);
  assert.match(r.text, words);
  assert.deepEqual(files(), was, "refused, and still wrote");
}
const plate = (name: string, x: number, w: number, h: number, stock = "sheet 16ga") => ["plate", "add", name, `stock=${stock}`, "plane=top", `at=${x},0,0.0598`, `w=${w}`, `h=${h}`];
const lip = (name: string, on: string, edge: string, height: number, way = "up") => ["flange", "add", name, `plate=${on}`, `edge=${edge}`, `height=${height}`, `way=${way}`];

test("E33: a 3 in flange makes the flat exactly 1 in longer than a 2 in one, and two bent parts, two of each, keep their own flat in the answer, the cut list and the laser files", async () => {
  const two = await build([plate("Big", 0, 12, 6), plate("Small", 12, 10, 5), lip("Small lip", "Small", "bottom", 1.5), lip("Big lip", "Big", "bottom", 2)]);
  near(two.flats[0]!.h, 8 - TAKES, "2 in");
  const three = await ok(two.file, ["flange", "change", "Big lip", "height=3"]);
  near(three.flats[0]!.h, 9 - TAKES, "3 in");
  near(three.flats[0]!.h - two.flats[0]!.h, 1, "1 in more");
  const wants = [["Big", 12, 9 - TAKES], ["Small", 10, 6.5 - TAKES]] as const;
  const laser = ((await run(["cutlist", three.file])).json.cutList as { laser: { where: string; w: number; h: number }[] }).laser;
  const shop = await run(["shop", three.file, "--drawn", "Test", "--out", path.join(dir, "shop")]);
  assert.equal(shop.exit, 0, shop.text);
  const made = shop.json as { dir: string; files: string[] }, dxfs = made.files.filter((f) => f.endsWith(".dxf"));
  assert.equal(dxfs.length, 2, "one laser file each");
  for (const [name, w, h] of wants) {
    const line = laser.find((l) => l.where === `${name} (bent)`)!;
    near(line.w, w); near(line.h, h, name);
    const file = dxfs.find((f) => path.basename(f) === `${name} ${w} x ${+h.toFixed(4)} - 16ga - QTY 2.dxf`);
    assert.ok(file, `${name} in ${dxfs.join(", ")}`);
    const dxf = fs.readFileSync(path.join(made.dir, file), "utf8");
    const at = (key: string) => new RegExp(`\\$${key}\\r?\\n10\\r?\\n([-\\d.]+)\\r?\\n20\\r?\\n([-\\d.]+)`).exec(dxf)!.slice(1).map(Number);
    const [x0, y0] = at("EXTMIN"), [x1, y1] = at("EXTMAX");
    near(x1! - x0!, w, "DXF across"); near(y1! - y0!, h, "DXF up");
    assert.match(dxf, /\r\nUP 90\r\n/);
  }
});

test("Part of E50: a thickness with no bend row is refused by name with no flat, and an answer says which rule it used", async () => {
  const { file } = await build([plate("Thick", 0, 12, 6, "plate 1/4")]);
  await no(file, lip("Lip", "Thick", "top", 2), /"Lip": The bend table has no row for steel 0\.25 in thick, so its flat size would be a guess/);
  assert.match((await build([plate("Thin", 0, 12, 6), lip("Lip", "Thin", "top", 2)])).text, /inside radius 0\.0598, K 0\.4\n.*\n +Bend table "Published bend defaults", 2026-12-14: .*not calibrated/);
});

for (const [what, lips, w, h] of [
  ["two", [["bottom", "up"], ["top", "down"]], 12, 8 - 2 * TAKES],
  ["three", [["bottom", "up"], ["top", "down"], ["left", "up"]], 13 - TAKES, 8 - 2 * TAKES],
  ["four", [["bottom", "up"], ["top", "up"], ["left", "down"], ["right", "down"]], 14 - 2 * TAKES, 8 - 2 * TAKES],
] as [string, [string, string][], number, number][]) test(`E52: 1 in flanges on ${what} edges of a 12 x 6 plate, up and down, read the same in a fresh start of the program`, async () => {
  const made = await build([plate("Tray", 0, 12, 6), ...lips.map(([edge, way]) => lip(`${edge} lip`, "Tray", edge, 1, way))]), flat = made.flats[0]!;
  near(flat.w, w); near(flat.h, h); assert.equal(flat.folds.length, lips.length);
  if (what === "two") near(flat.weightLb, 12 * h * 0.0598 * STEEL, "weight"); // a plain rectangle
  const fresh = spawnSync(process.execPath, [path.resolve(import.meta.dirname, "../src/ivaldi.ts"), "cutlist", made.file, "--json"], { encoding: "utf8" });
  assert.equal(fresh.status, 0, fresh.stderr);
  const list = (JSON.parse(fresh.stdout) as { cutList: { laser: { w: number; h: number; bends: number }[]; weightLb: number } }).cutList;
  assert.deepEqual([list.laser[0]!.w, list.laser[0]!.h, list.laser[0]!.bends], [flat.w, flat.h, lips.length]);
  assert.ok(Math.abs(list.weightLb - flat.weightLb) < 1e-9, `${list.weightLb}, not ${flat.weightLb}`);
});

test("E52: a flange on a plate with rounded corners is refused by name, whichever comes first", async () => {
  const { file } = await build([plate("Tray", 0, 12, 6)]);
  const round = await ok(file, ["plate", "change", "Tray", "r=1/2", "--version", "round"]);
  await no(round.file, lip("Lip", "Tray", "bottom", 1), /"Lip": "Tray.*square corners/);
  const bent = await ok(file, [...lip("Lip", "Tray", "bottom", 1), "--version", "bent"]);
  await no(bent.file, ["plate", "change", "Tray", "r=1/2"], /"Lip" would no longer build: .*square corners/);
});
