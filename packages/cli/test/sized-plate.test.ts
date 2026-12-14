// WORKLIST D3 (sketcher spec section 5): a plate made from a sketch that is not fully sized never reaches an output.
// The command line (and so the server, which runs it) checks before it builds, cuts, prices, renders or makes shop files.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SCHEMA, sketchTools as T, type SketchLock } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-sized-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const cli = await import("../src/index.ts");
after(() => fs.rmSync(data, { recursive: true, force: true }));

const rect = T.rectangle(T.newSketch("Sketch 1", "front", [0, 0, 0]), [0, 0], [6, 4]).sketch;
const sized = structuredClone(rect);
([{ fixed: "p1" }, { size: "l1", value: 6 }, { size: "l2", value: 4 }] as SketchLock[]).forEach((k, i) => { sized.locks![`k${5 + i}`] = k; });
const design = (sk: unknown) => ({ schema: SCHEMA, customer: "Shop Stock", job: "Sketch", item: "Sketch", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [],
  drawn: [sk, { kind: "plate", name: "Base", stock: "sheet 11ga", sketch: "Sketch 1" }] });
const write = (name: string, d: unknown) => { const f = path.join(data, name); fs.writeFileSync(f, JSON.stringify(d)); return f; };
const LOOSE = /"Base" is made from "Sketch 1", which is not fully sized: 4 sizes to go/;

test("a loose sketch plate is refused by every command that builds from the file, in plain words, exit 2", async () => {
  const f = write("loose.json", design(rect));
  for (const command of ["check", "cutlist", "parts"]) {
    const r = await cli.run([command, f]);
    assert.equal(r.exit, 2, `${command}: ${r.text}`);
    assert.match(r.text, LOOSE, command);
  }
  const shop = await cli.run(["shop", f, "--out", path.join(data, "o")]);
  assert.equal(shop.exit, 2);
  assert.match(shop.text, LOOSE);
  assert.equal(fs.existsSync(path.join(data, "o")), false, "nothing is written for a loose plate");
});

test("the app's Shop button path refuses it the same way", async () => {
  const f = write("loose2.json", design(rect));
  await assert.rejects(cli.shopFilesAsync([f, "--out", path.join(data, "o2")]), (e: unknown) => LOOSE.test((e as Error).message));
});

test("a fully sized sketch plate builds and lists", async () => {
  const f = write("sized.json", design(sized));
  const r = await cli.run(["cutlist", f]);
  assert.equal(r.exit, 0, r.text);
  assert.match(r.text, /6 x 4/);
});

test("a loose sketch no plate is made from does not stop a command", async () => {
  const form = { kind: "plate", name: "Form", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: 2, h: 2 };
  const f = write("plain.json", { ...design(rect), drawn: [rect, form] });
  const r = await cli.run(["parts", f]);
  assert.equal(r.exit, 0, r.text);
});
