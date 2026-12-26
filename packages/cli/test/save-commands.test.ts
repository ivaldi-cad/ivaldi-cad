// Step 4.15 by command: one part, one flat face or one sketch saved, opened again with ivaldi open and measured, and every
// refusal leaving nothing behind (docs/errors E08, E20, E37, E47).
import { after, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SCHEMA, sketchTools as T } from "@gerarden-cad/core";
import { dxfIn, initKernel, openStep } from "@gerarden-cad/brep";

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-save-command-"))), data = path.join(root, "data"), designs = path.join(data, "designs");
Object.assign(process.env, { IVALDI_DATA: data, IVALDI_BACKUP: "off" });
after(() => fs.rmSync(root, { recursive: true, force: true }));
const { run } = await import("../src/index.ts");
await initKernel();

// A 6 x 4 plate of 11 ga with one 1/2 in hole 1 in from the left and front, beside a drawn 6 x 4 x 1 block.
const rect = T.rectangle(T.newSketch("Pad", "top", [0, 0, 0]), [0, 0], [6, 4]).sketch;
Object.assign(rect.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 6 }, k7: { size: "l2", value: 4 } });
const design = path.join(designs, "Stand v1.json");
fs.mkdirSync(designs, { recursive: true });
fs.writeFileSync(design, JSON.stringify({
  schema: SCHEMA, customer: "Shop Stock", job: "Save", item: "Stand", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [],
  drawn: [
    { kind: "plate", name: "Plate", stock: "sheet 11ga", plane: "top", at: [6, 0, 0.1196], w: 6, h: 4, holes: [{ x: 1, y: 1, d: 0.5 }] },
    rect, { kind: "extrude", name: "Block", sketch: "Pad", distance: 1, way: "toward" },
  ],
}, null, 2));
/** Every file under the try-out folder with its bytes and its time, so nothing is written or touched unseen. */
const all = () => (fs.readdirSync(root, { recursive: true }) as string[]).sort().map((f) => { const s = fs.lstatSync(path.join(root, f)); return [f, s.isFile() ? `${s.mtimeMs} ${fs.readFileSync(path.join(root, f), "base64")}` : ""]; });
const save = (...a: string[]) => run(["save", design, ...a]);
const near = (got: number, want: number, what: string) => assert.ok(Math.abs(got - want) < 1e-6, `${what}: ${got}, by hand ${want}`);

test("each file goes beside the design, opens again with ivaldi open, and is the size and the steel of the design; the design and the job record stay as they were", { timeout: 120000 }, async () => {
  const was = all(), files: string[] = [];
  for (const a of [["part", "Block"], ["part", "Plate"], ["part", "Block", "--as", "stl"], ["face", "Plate"], ["face", "Block", "--face", "front"], ["sketch", "Pad"]]) {
    const r = await save(...a);
    assert.equal(r.exit, 0, r.text);
    const file = r.json.file as string;
    assert.equal(path.dirname(file), designs);
    assert.ok(r.text.startsWith(`Wrote ${file}`), r.text);
    assert.equal(fs.statSync(file).size, r.json.bytes);
    files.push(file);
  }
  const [block, plate, stl, laser, front, pad] = files.map((f) => fs.readFileSync(f)) as [Buffer, Buffer, Buffer, Buffer, Buffer, Buffer];
  near((await openStep(block, "b.step")).volume, 24, "the block's steel");
  near((await openStep(plate, "p.step")).volume, (24 - Math.PI / 16) * 0.1196, "the plate's steel"); // CAD: a 1/2 in hole is pi/16 sq in
  assert.equal(stl.length, 84 + 50 * 12, "a block is twelve triangles"); // CAD: an STL's own sizes
  for (const f of [laser, front, pad]) assert.equal(dxfIn(f, "x.dxf", { name: "X" }).unit, "in");
  assert.deepEqual([laser, front, pad].map((f) => f.toString().split("CIRCLE").length - 1), [1, 0, 0], "the plate has its hole, the others none");
  assert.deepEqual(all().filter(([f]) => !files.some((g) => g === path.join(root, f!))), was);

  // By the command a person would use to look at them again: into a design of its own.
  const by = ["--by", "Pat", "--why", "a test"], step = files[0]!, open = await run(["open", design, step, "name=Again", "at=12,0,0", ...by, "--out", path.join(designs, "Again.json")]);
  assert.equal(open.exit, 0, open.text);
  const again = await run(["save", path.join(designs, "Again.json"), "part", "Again"]);
  assert.equal(again.exit, 0, again.text);
  near((await openStep(fs.readFileSync(again.json.file as string), "a.step")).volume, 24, "the block, out, in and out again");

  // Again: a file that is there is never written over.
  const now = all(), twice = await save("part", "Block");
  assert.equal(twice.exit, 2, twice.text);
  assert.match(twice.text, /there already/);
  assert.deepEqual(all(), now);
});

test("what cannot be saved is said, and nothing is written", { timeout: 120000 }, async () => {
  fs.mkdirSync(path.join(root, "elsewhere"));
  fs.symlinkSync(path.join(root, "elsewhere"), path.join(designs, "way out"));
  fs.mkdirSync(path.join(data, "rules"));
  const was = all(), at = (f: string) => ["--out", path.join(designs, f)];
  const no: [string[], RegExp][] = [
    [[], /Usage: ivaldi save/], [["part"], /Usage/], [["part", "Block", "more"], /Usage/], [["part", ""], /Usage/],
    [["thing", "Block"], /not something save does/],
    [["part", "Nobody"], /Nobody/], [["part", "0"], /"0"/], [["part", "-1"], /"-1"/],
    [["part", "Block", "--as", "dxf"], /For a DXF, save a face/], [["part", "Block", "--as", ""], /--as is step or stl/],
    [["face", "Block", "--as", "step"], /leave --as out/], [["part", "Block", "--face", "top"], /--face goes with face/],
    [["part", "Block", ...at("b.stl")], /ends in \.step/], [["part", "Block", ...at("b.json")], /ends in \.step/], [["face", "Plate", ...at("b.step")], /ends in \.dxf/],
    [["part", "Block", ...at("CON.step")], /some computers do not take/], [["part", "Block", ...at(`${"n".repeat(300)}.step`)], /some computers do not take/],
    [["part", "Block", "--out", path.join(root, "elsewhere", "b.step")], /outside the folders/],
    [["part", "Block", ...at("way out/b.step")], /outside the folders/],
    [["part", "Block", ...at("../../b.step")], /outside the folders/],
    [["part", "Block", "--out", path.join(data, "rules", "b.step")], /a folder Ivaldi keeps for itself/],
  ];
  for (const [a, words] of no) {
    const r = await save(...a);
    assert.equal(r.exit, 2, `${a.join(" ")}: ${r.text}`);
    assert.match(r.text, words, a.join(" "));
    assert.equal(r.json.ok, false);
  }
  assert.deepEqual(all(), was);
});
