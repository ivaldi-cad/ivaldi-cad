import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const data = fs.mkdtempSync(path.join(os.tmpdir(), "typed-size-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_PRECEDENTS = data;
process.env.IVALDI_BACKUP = "off";
after(() => fs.rmSync(data, { recursive: true, force: true }));
const { run, readDesign } = await import("../src/index.ts");
const who = ["--by", "Test", "--why", "Precision"];
const blank = async (item: string) => (await run(["new", "blank@1", "--customer", "Shop Stock", "--job", "Precision", "--item", item, ...who])).json.file as string;

test("Part of E16: opening an old plate and saving a different edit preserves its full precision", async () => {
  const file = path.join(data, "Legacy v1.json");
  const plate = { kind: "plate", name: "Top", stock: "plate 1/4", plane: "front", at: [0, 0, 0], w: 12.123456, h: 8, r: 0, holes: [], slots: [] };
  const source = { ...readDesign(await blank("Original")), item: "Legacy", drawn: [plate], sizes: [{ name: "Span", value: 10 / 3 }] };
  fs.writeFileSync(file, JSON.stringify(source));
  assert.deepEqual(readDesign(file).drawn, source.drawn);
  const next = await run(["plate", file, "change", "Top", "h=9", ...who]);
  assert.equal(next.json.ok, true, next.text);
  const saved = JSON.parse(fs.readFileSync(next.json.file as string, "utf8"));
  assert.deepEqual(saved.drawn, [{ ...plate, h: 9 }]);
  assert.deepEqual(saved.sizes, source.sizes);
  assert.deepEqual(readDesign(file).drawn, source.drawn);
});

test("Part of E16: template settings, precedent size and move coordinates check typed decimals", async () => {
  const file = await blank("Move");
  const answers = await Promise.all([["precedents", "console", "--size", "12.12345"], ["new", "bed.picket@1", "--param", "size=king", "--param", "foot_h=12.12345", "--customer", "Shop Stock", "--job", "Precision", "--item", "Template", ...who],
    ["override", file, "add", "Top", "--move", "0,12.12345,0", ...who]].map(args => run(args)));
  for (const r of answers) {
    assert.match(r.text, /too many decimal places. Type at most four/);
    assert.equal(r.exit, 2);
  }
});

test("Part of E16: a bought part's place, turn and weight take the same rule", async () => {
  const file = path.join(data, "Bought v1.json");
  const part = { kind: "bought", name: "Caster", file: { name: "caster.step", sha256: "0".repeat(64) } };
  fs.writeFileSync(file, JSON.stringify({ ...readDesign(await blank("Bought")), item: "Bought", drawn: [part] }));
  for (const [key, typed] of [["at", "12.12345,0,0"], ["turn", "12.12345,0,0"], ["weight", "12.12345"]]) {
    const r = await run(["bought", file, "change", "Caster", `${key}=${typed}`, ...who]);
    assert.match(r.text, new RegExp(`${key}=12.12345 has too many decimal places. Type at most four`));
    assert.equal(r.exit, 2);
  }
});

test("Part of E16: a size in a template list or group follows the same rule, and an old list saves untouched", async () => {
  const { params } = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "../../../fixtures/consoles/console.case.json"), "utf8"));
  const pairs = Object.entries(params).flatMap(([k, v]) => ["--param", `${k}=${typeof v === "boolean" ? "yes" : typeof v === "object" ? JSON.stringify(v) : v}`]);
  const made = await run(["new", "case.console@1", ...pairs, "--customer", "Shop Stock", "--job", "Precision", "--item", "Lists", ...who]);
  assert.equal(made.json.ok, true, made.text);
  const file = made.json.file as string, count = () => fs.readdirSync(data, { recursive: true }).length, before = count();
  for (const [param, where] of [["gusset_x=[11.25, 12.12345]", "gusset_x 2"], ['bays=[{"w": 12.5}, {"w": 12.12345}]', "bays 2 w"], ['hutch={"shelves": [52.5, 12.12345]}', "hutch shelves 2"]]) {
    const r = await run(["set", file, "--param", param!, ...who]);
    assert.match(r.text, new RegExp(`${where}=12.12345 has too many decimal places. Type at most four`));
    assert.equal(r.exit, 2);
  }
  assert.equal(count(), before);

  const old = path.join(data, "Old list v1.json"), source = readDesign(file);
  fs.writeFileSync(old, JSON.stringify({ ...source, item: "Old list", params: { ...source.params, gusset_x: [11.251234, 28.5, 45.75] } }));
  const next = await run(["set", old, "--param", "top_stain=Ebony", ...who]);
  assert.equal(next.json.ok, true, next.text);
  assert.deepEqual(readDesign(next.json.file as string).params.gusset_x, [11.251234, 28.5, 45.75]);
  const sum = await run(["set", file, "--param", 'gusset_x=[34 / 3, 28.5, "45-3/4"]', ...who]);
  assert.equal(sum.json.ok, true, sum.text);
  assert.deepEqual(readDesign(sum.json.file as string).params.gusset_x, [11.3333, 28.5, 45.75]);
});

test("List help and refusals show how to quote an expression", async () => {
  const help = await run(["templates", "case.console@1"]);
  const bad = await run(["new", "case.console@1", "--param", "gusset_x=[Span / 3,28.5]", "--customer", "Shop Stock", "--job", "Precision", "--item", "List", ...who]);
  assert.equal(bad.exit, 2);
  for (const r of [help, bad]) assert.match(r.text, /quotes.*"10 \/ 3"/i);
});

test("A repeated hole flag identifies the refused hole and dimension", async () => {
  const file = await blank("Holes");
  const r = await run(["plate", file, "add", "Top", "stock=plate 1/4", "w=12", "h=8", "at=0,0,0", "--hole", "2,2,0.25", "--hole", "3,2,0.25001", ...who]);
  assert.equal(r.exit, 2);
  assert.match(r.text, /hole 2 (size|diameter)=0\.25001 has too many decimal places/i);
});
