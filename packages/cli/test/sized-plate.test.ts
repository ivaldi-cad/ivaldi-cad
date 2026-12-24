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

// Before 24 Dec 2026 a solve read an arc's size as a diameter, so a saved 1 in fillet has its points at 1/2 in.
const filleted = (r: number, typed: number) => {
  const s = T.fillet(rect, "p3", r).sketch;
  ([{ fixed: "p1" }, { size: "l1", value: 6 }, { size: "l4", value: 4 }] as SketchLock[]).forEach((k, i) => { s.locks![`k${20 + i}`] = k; });
  for (const k of Object.values(s.locks!)) if (k.size === "a1") k.value = typed;
  return s;
};

test("a plate saved with an arc at half its typed radius makes nothing until it is opened and saved again", async () => {
  const old = write("old-arc.json", design(filleted(0.5, 1)));
  const why = /"Sketch 1" was saved with arc a1 at a radius of 0\.5, but the size typed for it is 1.*Sketch tab.*save the next version/;
  for (const command of ["check", "cutlist", "parts"]) {
    const r = await cli.run([command, old]);
    assert.equal(r.exit, 2, `${command}: ${r.text}`);
    assert.match(r.text, why, command);
  }
  await assert.rejects(cli.shopFilesAsync([old, "--out", path.join(data, "o3")]), (e: unknown) => why.test((e as Error).message));
  assert.equal(fs.existsSync(path.join(data, "o3")), false, "nothing is cut from the old arc");
  const good = await cli.run(["cutlist", write("good-arc.json", design(filleted(1, 1)))]);
  assert.equal(good.exit, 0, good.text);
});

test("ivaldi set and ivaldi override solve the old arc they carry into the next version, and leave the old file as it was", async () => {
  const { designs } = await import("../../server/src/server.ts");
  const coffee = (designs() as { name: string; design: Record<string, unknown> }[]).find((d) => /^Coffee table/.test(d.name))!.design;
  const why = ["--by", "Claude test", "--why", "old arc"];
  for (const [item, args] of [["Set", ["set", "FILE", "lower=none"]], ["Override", ["override", "FILE", "add", "top.slab", "--move", "0,0,0.0625", "--force"]]] as const) {
    const f = write(`${item}.json`, { ...coffee, customer: "Shop Stock", job: "Old arc", item, version: "v1", drawn: design(filleted(0.5, 1)).drawn });
    const bytes = fs.readFileSync(f, "utf8"), out = path.join(data, `${item}-v2.json`);
    const r = await cli.run([...args.map((x) => (x === "FILE" ? f : x)), ...why, "--out", out]);
    assert.ok(fs.existsSync(out), r.text);
    const said = '"Sketch 1" was saved with arc a1 at a radius of 0.5, but the size typed for it is 1. This version has it at 1.';
    assert.ok(r.text.includes(said), `${item}: ${r.text}`);
    assert.deepEqual(r.json.arcs, [said], item);
    const sk = JSON.parse(fs.readFileSync(out, "utf8")).drawn[0] as ReturnType<typeof filleted>;
    const [c, a] = (sk.items.a1 as { arc: string[] }).arc.map((p) => sk.points[p]!);
    assert.ok(Math.abs(Math.hypot(a![0] - c![0], a![1] - c![1]) - 1) < 1e-6, `${item}: the next version holds the 1 in radius`);
    assert.equal(fs.readFileSync(f, "utf8"), bytes, `${item}: v1 is not touched`);
  }
});
