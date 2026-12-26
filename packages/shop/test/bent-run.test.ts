// Step 3.1i: the shop files tool itself, for a design with a bent plate: what it writes, what it says, and that a fold which cannot be
// proven stops it before its first file, by the plate's name, with nothing left behind and no run in the job record.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { SCHEMA } from "@gerarden-cad/core";
import { readShopRun } from "../src/run.ts";

const TOOL = path.resolve(import.meta.dirname, "../../../tools/shop-files.ts");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-bent-run-"));
after(() => fs.rmSync(root, { recursive: true, force: true }));
const plate = { kind: "plate", name: "Tray", plane: "top", at: [0, 0, 0.1196], stock: "sheet 11ga", w: 12, h: 6 };
const lip = { kind: "flange", name: "Lip", plate: "Tray", edge: "bottom", height: 2, angle: 90, way: "up", from: 1 };
/** The same plate 20 in along: the same laser file, and a fold of its own. */
const moved = (drawn: unknown[]) => drawn.map((d) => ((d as { at?: number[] }).at ? { ...(d as object), at: [20, 0, 0.1196] } : d));
/** One run of the tool in a folder of its own. first: a program to load before it. */
function make(name: string, drawn: unknown[], first = "", more: { qty?: number; pieces?: number } = {}) {
  const dir = path.join(root, name), out = path.join(dir, "out"), data = path.join(dir, "data");
  fs.mkdirSync(dir);
  const files = ["Bracket", "Other"].slice(0, more.pieces ?? 1).map((item, i) => {
    const file = path.join(dir, `${item}.json`);
    fs.writeFileSync(file, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Bent", item, version: "v1", qty: more.qty ?? 1, template: "blank@1", params: {}, overrides: [], drawn: i ? moved(drawn) : drawn }));
    return more.qty ? file : `${file}:3`;
  });
  if (first) fs.writeFileSync(path.join(dir, "first.mjs"), first);
  const r = spawnSync(process.execPath, [...(first ? ["--import", pathToFileURL(path.join(dir, "first.mjs")).href] : []), TOOL, ...files, "--drawn", "Test", "--date", "12/26/2026", "--out", out, "--json"], { encoding: "utf8", env: { ...process.env, IVALDI_DATA: data, IVALDI_BACKUP: "off" } });
  const journal = path.join(data, "journal"), record = fs.existsSync(journal) ? fs.readdirSync(journal).map((f) => fs.readFileSync(path.join(journal, f), "utf8")).join("") : "";
  return { ...r, left: fs.existsSync(out) ? fs.readdirSync(out) : [], wrote: r.stderr.split("\n").filter((l) => l.startsWith("wrote ")), kinds: record.split("\n").filter(Boolean).map((l) => (JSON.parse(l) as { kind: string }).kind) };
}

test("a design with a bent plate gets its laser files, its lists, its STEP, GLB and STL, and the forming shop's STEP; the run says only the drawings and pictures are left out", { timeout: 240000 }, () => {
  const r = make("whole", [plate, lip]);
  assert.equal(r.status, 0, r.stderr);
  const run = readShopRun(r.stdout), files = run.files.map((f) => f.split(path.sep).join("/"));
  const flat = "Tray 12 x 7.7846 - 11ga - QTY 3";
  assert.deepEqual(files.filter((f) => /^(Laser\/Tray|Forming|Exports|Drawings)/.test(f)), [`Laser/${flat}.dxf`, `Forming/${flat}.step`, ...["step", "glb", "stl", "design.json"].map((e) => `Exports/Shop Stock - Bracket v1.${e}`)]);
  for (const f of run.files) assert.ok(fs.statSync(path.join(run.dir, f)).size > 0, f);
  assert.deepEqual(run.notes, ["No drawings or pictures of Bracket: they cannot show a bent plate yet. Its STEP, GLB and STL have it folded, and the Forming folder has a STEP of each bent plate for the forming shop."]);
  assert.ok(r.kinds.includes("output"), r.kinds.join());
});

test("E08: a fold that cannot be proven stops the run by the plate's name: no file, no folder and no run in the job record", { timeout: 240000 }, () => {
  // The modeller joins a lip to a plate and gives the plate back alone: one sound solid, with the lip's steel gone.
  const brep = JSON.stringify(import.meta.resolve("@gerarden-cad/brep")), replicad = JSON.stringify(import.meta.resolve("replicad"));
  const r = make("lost", [plate, lip], `import { initKernel } from ${brep}; import { getOC, makeBox } from ${replicad};
    await initKernel(); const box = makeBox([0, 0, 0], [12, 6, 0.1196]).wrapped; getOC().BRepAlgoAPI_Fuse.prototype.Shape = () => box;`);
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.match(r.stderr, /"Tray 12 x 6" folded into a shape that could not be proven right, so no STEP, GLB or STL file was written\. You could try .* Nothing was kept\./);
  assert.equal(r.stdout, "");
  assert.deepEqual(r.left, []);
  assert.ok(r.kinds.length > 0 && !r.kinds.includes("output"), r.kinds.join());
});

/** Says every file the tool writes in the folder it makes the run in, as it is written: what is taken away again is seen too. */
const WATCH = `import fs from "node:fs"; const write = fs.writeFileSync; fs.writeFileSync = function (f, ...a) { if (String(f).includes(" - partial ")) console.error("wrote " + f); return write.call(this, f, ...a); };`;

test("E08: a fold that fails after another one was proven stops the run with not one file ever written", { timeout: 240000 }, () => {
  const brep = JSON.stringify(import.meta.resolve("@gerarden-cad/brep")), replicad = JSON.stringify(import.meta.resolve("replicad"));
  // The same tray in two pieces of one job is one laser file and two folds. The second one comes back without its lip.
  const r = make("second", [plate, lip], `${WATCH} import { initKernel } from ${brep}; import { getOC, makeBox } from ${replicad};
    await initKernel(); const fuse = getOC().BRepAlgoAPI_Fuse.prototype, real = fuse.Shape; let n = 0;
    fuse.Shape = function () { return ++n === 2 ? makeBox([0, 0, 0], [12, 6, 0.1196]).wrapped : real.call(this); };`, { pieces: 2 });
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.match(r.stderr, /"Tray.*" folded into a shape that could not be proven right/);
  assert.deepEqual(r.wrote, []);
  assert.deepEqual(r.left, []);
  assert.ok(!r.kinds.includes("output"));
});

test("E08: a modeller that stops part way through a fold ends the run in plain words with the plate's name", { timeout: 240000 }, () => {
  const brep = JSON.stringify(import.meta.resolve("@gerarden-cad/brep")), replicad = JSON.stringify(import.meta.resolve("replicad"));
  const r = make("throws", [plate, lip], `${WATCH} import { initKernel } from ${brep}; import { getOC } from ${replicad};
    await initKernel(); getOC().BRepAlgoAPI_Fuse.prototype.Shape = () => { throw new Error("stand-in"); };`);
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.match(r.stderr, /"Tray.*" folded into a shape that could not be proven right/);
  assert.doesNotMatch(r.stderr, /\n\s+at /);
  assert.deepEqual([r.wrote, r.left], [[], []]);
});

test("a count so large the laser file writes it with an e gets its forming file of the same name", { timeout: 240000 }, () => {
  const r = make("many", [plate, lip], "", { qty: 1e21 });
  assert.equal(r.status, 0, r.stderr);
  const files = readShopRun(r.stdout).files.map((f) => f.split(path.sep).join("/")).filter((f) => /^(Laser\/Tray|Forming)/.test(f));
  assert.deepEqual(files, ["Laser/Tray 12 x 7.7846 - 11ga - QTY 1e+21.dxf", "Forming/Tray 12 x 7.7846 - 11ga - QTY 1e+21.step"]);
});
