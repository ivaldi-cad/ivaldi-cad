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
/** One run of the tool in a folder of its own. first: a program to load before it. */
function make(name: string, drawn: unknown[], first = "") {
  const dir = path.join(root, name), file = path.join(dir, "Bracket.json"), out = path.join(dir, "out"), data = path.join(dir, "data");
  fs.mkdirSync(dir);
  fs.writeFileSync(file, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Bent", item: "Bracket", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn }));
  if (first) fs.writeFileSync(path.join(dir, "first.mjs"), first);
  const r = spawnSync(process.execPath, [...(first ? ["--import", pathToFileURL(path.join(dir, "first.mjs")).href] : []), TOOL, `${file}:3`, "--drawn", "Test", "--date", "12/26/2026", "--out", out, "--json"], { encoding: "utf8", env: { ...process.env, IVALDI_DATA: data, IVALDI_BACKUP: "off" } });
  const journal = path.join(data, "journal"), record = fs.existsSync(journal) ? fs.readdirSync(journal).map((f) => fs.readFileSync(path.join(journal, f), "utf8")).join("") : "";
  return { ...r, left: fs.existsSync(out) ? fs.readdirSync(out) : [], kinds: record.split("\n").filter(Boolean).map((l) => (JSON.parse(l) as { kind: string }).kind) };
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
  assert.match(r.stderr, /"Tray" folded into a shape that could not be proven right, so no STEP file was written\. You could try .* Nothing was kept\./);
  assert.equal(r.stdout, "");
  assert.deepEqual(r.left, []);
  assert.ok(r.kinds.length > 0 && !r.kinds.includes("output"), r.kinds.join());
});
