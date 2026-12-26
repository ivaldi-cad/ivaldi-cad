// Step 2.8b: a modelled solid by command and through the connector: the count, the weight and the material pick are one answer.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { SCHEMA, sketchTools as T } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-solid-parts-"));
process.env.IVALDI_DATA = data;
fs.mkdirSync(path.join(data, "designs")); // the one place the connector writes a design
process.env.IVALDI_BACKUP = "off";
const { run } = await import("@gerarden-cad/cli");
const { createServer } = await import("../src/index.ts");
const { readJournal } = await import("@gerarden-cad/server/src/journal.ts");

type Answer = { content: { text: string }[]; structuredContent?: any };
const [a, b] = InMemoryTransport.createLinkedPair();
await createServer({ internal: false }).connect(a);
const client = new Client({ name: "ivaldi-test", version: "0.0.0" });
await client.connect(b);
const tool = async (name: string, args: Record<string, unknown>) => (await client.callTool({ name, arguments: args })) as unknown as Answer;

const rect = (name: string, x: number) => {
  const { sketch } = T.rectangle(T.newSketch(name, "top", [x, 0, 0]), [0, 0], [4, 3]);
  Object.assign(sketch.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 4 }, k7: { size: "l2", value: 3 } });
  return sketch;
};
const sketch = rect("S", 0), S2 = rect("S2", 1);
const plate = { kind: "plate", name: "Plate", stock: "sheet 11ga", plane: "top", at: [-4, 0, 0.1196], w: 4, h: 4 };
const block = { kind: "extrude", name: "Block", sketch: "S", distance: 2, way: "toward" }; // stands on the floor, against the plate's side
const pad = { ...block, name: "Pad", sketch: "S2" };
// A hole that misses its block, so the modeller refuses the step.
const missed = { ...T.circle(T.newSketch("H", "top", [0, 0, 0]), [30, 1], [30.25, 1]).sketch, locks: { k1: { fixed: "p1" }, k2: { size: "o1", value: 0.5 } } };
const drill = { kind: "hole", name: "Drill", sketch: "H", into: "Block", depth: "through" };
const join = (name: string, into: string, tool: string) => ({ kind: "combine", name, into, tool, op: "join" });
// Invented rates, every one the plate needs, so the only thing a price can leave out is a solid.
const rate = (unit: string) => ({ value: 1, unit, date: "2026-12-24", source: "invented for this test", placeholder: false });
const rates = { "steel sheet 11ga": rate("$/lb"), "laser scrap": rate("share"), "hours blank@1": rate("hr"), "labour cost": rate("$/hr"), "labour sell": rate("$/hr") };
const isRates = (f: unknown) => /pricing[\\/]rates/.test(String(f));
const { existsSync, readFileSync } = fs;
mock.method(fs, "existsSync", (f: fs.PathLike) => isRates(f) || existsSync(f));
mock.method(fs, "readFileSync", ((f: fs.PathLike, o: "utf8") => (isRates(f) ? JSON.stringify({ rates }) : readFileSync(f, o))) as typeof fs.readFileSync);
const [c, d] = InMemoryTransport.createLinkedPair();
await createServer({ internal: true }).connect(c);
const inside = new Client({ name: "ivaldi-test", version: "0.0.0" });
await inside.connect(d);
const internal = async (name: string, args: Record<string, unknown>) => (await inside.callTool({ name, arguments: args })) as unknown as Answer;
const write = (item: string, drawn: unknown[]) => {
  const f = path.join(data, "designs", `${item} v1.json`);
  fs.writeFileSync(f, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Solids", item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn }));
  return f;
};

test("the block and the plate are 2 parts and 7.35 lb by parts, check and cutlist, and the connector says the same", async () => {
  const f = write("Block Foot", [plate, sketch, block]);
  for (const command of ["parts", "check", "cutlist"]) {
    const cli = await run([command, f]), via = await tool(`ivaldi_${command}`, { design: f });
    assert.equal(via.content[0]!.text, cli.text);
    assert.deepEqual(via.structuredContent, JSON.parse(JSON.stringify(cli.json)));
    assert.match(cli.text, /7\.35 lb/, command);
  }
  const parts = await run(["parts", f]);
  assert.match(parts.text, /: 2 parts, 7\.35 lb \(steel, wood and solids only\), overall 8 x 4 x 2/);
  assert.match(parts.text, /solid Block +4 x 3 x 2 steel, 6\.81 lb/);
  assert.equal(parts.json.count, 2);
  const check = await run(["check", f]);
  assert.equal(check.exit, 0, check.text);
  assert.match(check.text, /2 parts, 7\.35 lb .*PASS: every check passes/);
  assert.match((await run(["cutlist", f])).text, /Block .*machined from a block/);
});

test("a material picked by command or connector weighs the solid by it, and the next version keeps it", async () => {
  const f = write("Picked Foot", [sketch, block]);
  const args = ["--by", "Test", "--why", "material"];
  const al = await run(["set", f, "--material", "Block=aluminum", ...args]);
  assert.equal(al.exit, 0, al.text);
  const made = String(al.json.file);
  assert.equal((JSON.parse(fs.readFileSync(made, "utf8")) as { drawn: { material?: string }[] }).drawn[1]!.material, "aluminum");
  assert.match((await run(["parts", made])).text, /1 parts, 2\.34 lb/); // 24 x 0.0975
  const brass = await tool("ivaldi_set", { design: made, materials: { Block: "brass" }, by: "Test", why: "brass" });
  assert.match((await run(["parts", brass.structuredContent.file])).text, /: 1 parts, weight not known, 1 solid not weighed \(Block: no known density for brass\)/);
  assert.match((await run(["compare", f, made])).text, /6\.81 lb -> 2\.34 lb/);
  for (const [m, said] of [["Blok=aluminum", /no solid called "Blok".*The solids: Block\./], ["aluminum", /like "Block=aluminum"/]] as const) {
    const r = await run(["set", f, "--material", m, ...args]);
    assert.equal(r.exit, 2);
    assert.match(r.text, said);
  }
});

test("a design with nothing drawn has no overall size, not an endless one", async () => {
  const r = await run(["parts", write("Empty Foot", [])]);
  assert.match(r.text, /: 0 parts, 0\.0 lb \(steel and wood only\)$/);
  assert.equal(r.json.overall, null);
  assert.match((await run(["precedents", "--near", path.join(data, "designs", "Empty Foot v1.json")])).text, /no parts with a size/);
});

test("price names each solid it leaves out and gives no whole price, by command and by connector", async () => {
  const plain = await run(["price", write("Plate Price", [plate])]);
  assert.equal(plain.exit, 0, plain.text);
  assert.equal((plain.json.priced as { complete: boolean }).complete, true);

  const f = write("Block Price", [plate, sketch, block]);
  const cli = await run(["price", f]);
  assert.equal(cli.exit, 1, "a price that leaves the block out is not a whole price");
  assert.match(cli.text, /INCOMPLETE: 1 solid is not in this price yet: Block\./);
  assert.doesNotMatch(cli.text, /rates? missing|Margin \d|rate above/);
  const { complete, notPriced, missing, cost, price, margin, total } = cli.json.priced as Record<string, unknown>;
  assert.deepEqual({ complete, notPriced, missing, cost, price, margin, total }, { complete: false, notPriced: ["Block"], missing: [], cost: null, price: null, margin: null, total: null });
  const via = await internal("ivaldi_price", { design: f });
  assert.equal(via.content[0]!.text, cli.text);
  assert.deepEqual(via.structuredContent, JSON.parse(JSON.stringify(cli.json)));
});

test("a Join of a part an earlier Join used up: the block that stays is counted, weighed and checked as left out, and nothing is priced until that Join is gone", { timeout: 240000 }, async () => {
  // Join puts Pad into Block (5 x 3 x 2, 30 cu in). Again is refused, because Pad is gone, so Block stays.
  const f = write("Twice Joined", [plate, sketch, S2, block, pad, join("Join", "Block", "Pad"), join("Again", "Pad", "Block")]);
  const parts = await internal("ivaldi_parts", { design: f });
  assert.match(parts.content[0]!.text, /: 2 parts, 9\.05 lb /); // 30 x 0.2836 = 8.508, and the plate's 0.543
  const check = await internal("ivaldi_check", { design: f });
  assert.deepEqual([check.structuredContent.result, check.structuredContent.notChecked], ["incomplete", ["Block"]]);
  assert.match((await internal("ivaldi_price", { design: f })).content[0]!.text, /^Twice Joined v1 is not finished: 1 step is not built\. Nothing was written\.\n {4}"Again" does not build: /);
  const once = write("Once Joined", [plate, sketch, S2, block, pad, join("Join", "Block", "Pad")]);
  const { complete, notPriced, total } = (await internal("ivaldi_price", { design: once })).structuredContent.priced;
  assert.deepEqual({ complete, notPriced, total }, { complete: false, notPriced: ["Block"], total: null });
  const record = await internal("ivaldi_record", { kind: "design", design: f, by: "Test", why: "joined twice" });
  assert.match(record.content[0]!.text, /1 solid not checked yet \(Block: Again /);
  // What ivaldi shop says of it needs a browser: packages/cli/test/shop-run.test.ts.
});

test("a material goes on the parts there really are: a used up block follows its part, and one a failed Join left stands on its own", async () => {
  const args = ["--by", "Test", "--why", "material"];
  // Pad is in Block, so Block's material is Pad's too, and Pad is no part to give one to.
  const joined = write("Joined Foot", [sketch, S2, block, pad, join("Join", "Block", "Pad")]);
  const al = await tool("ivaldi_set", { design: joined, materials: { Block: "aluminum" }, by: "Test", why: "material" });
  assert.match(al.content[0]!.text, /Wrote/);
  assert.match((await run(["parts", al.structuredContent.file])).text, /1 parts, 2\.9[23] lb/); // 30 x 0.0975
  assert.match((await run(["set", joined, "--material", "Pad=aluminum", ...args])).text, /no solid called "Pad".*The solids: Block\./);
  // One each side of the plate, the Join fails and both stay: Pad can be named, and the refusal says what holds it.
  const apart = write("Apart Foot", [plate, sketch, { ...S2, at: [-8, 0, 0] }, block, pad, join("Join", "Block", "Pad")]);
  const one = await run(["set", apart, "--material", "Pad=aluminum", ...args]);
  assert.equal(one.exit, 2);
  assert.match(one.text, /"Join" joins "Block", which is steel, and "Pad", which is aluminum/);
  const both = await run(["set", apart, "--material", "Pad=aluminum", "--material", "Block=aluminum", ...args]);
  assert.equal(both.exit, 1, both.text); // written, and not finished: its Join does not build
  assert.match(both.text, /^Wrote .*\n[^]*\n  NOT FINISHED: 1 step is not built\.\n {4}"Join" does not build: /);
  assert.match((await run(["parts", String(both.json.file)])).text, /3 parts, 5\.22 lb/); // 48 x 0.0975, and the plate's 0.543
});

test("a weight nobody knows is null in the data, for the solid and for the whole, by command and connector", async () => {
  const brass = write("Brass Foot", [plate, sketch, { ...block, material: "brass" }]), steel = write("Steel Foot", [plate, sketch, block]);
  const notWeighed = [{ name: "Block", why: "no known density for brass" }];
  for (const command of ["parts", "check", "cutlist"]) {
    const cli = await run([command, brass]), via = await tool(`ivaldi_${command}`, { design: brass });
    assert.deepEqual(via.structuredContent, JSON.parse(JSON.stringify(cli.json)));
    const said = command === "cutlist" ? via.structuredContent.cutList : via.structuredContent;
    assert.equal(said.weightLb, null, command);
    assert.deepEqual(said.notWeighed, notWeighed, command);
    assert.match(cli.text, /0\.54 lb for the parts that are weighed, 1 solid not weighed \(Block: no known density for brass\)/, command);
    const known = (await run([command, steel])).json as Record<string, any>, all = command === "cutlist" ? known.cutList : known;
    assert.ok(Math.abs(all.weightLb - 7.35) < 0.005, command);
    assert.ok(!("notWeighed" in all), command);
  }
  const list = (await run(["parts", brass])).json.parts as { name: string; weightLb: number | null }[];
  assert.equal(list.find((p) => p.name === "Block")!.weightLb, null);
  const change = await tool("ivaldi_compare", { a: steel, b: brass });
  const { weightLb } = change.structuredContent.effect;
  assert.ok(Math.abs(weightLb.before - 7.35) < 0.005);
  assert.equal(weightLb.after, null);
  assert.deepEqual(change.structuredContent.effect.notWeighed, { before: [], after: notWeighed });
  assert.doesNotMatch(change.content[0]!.text, /\(-\d+\.\d lb\)/); // no difference to give when one side is not known
});

test("the connector gives each left out solid's whole name, in the words and in the data", async () => {
  const [one, two] = ["Left front foot block, drilled and tapped for the leveler, outside face", "Left front foot block, drilled and tapped for the leveler, inside face"];
  const f = write("Long Names", [plate, sketch, { ...S2, at: [4, 0, 0] }, { ...block, name: one }, { ...pad, name: two }, missed, { ...drill, into: one }, { ...drill, name: "Drill 2", into: two }]);
  const both = `${one}, ${two}`;
  const check = await tool("ivaldi_check", { design: f });
  assert.ok(check.content[0]!.text.includes(`2 solids not checked yet (${one}: Drill does not build: `) && check.content[0]!.text.includes(`; ${two}: Drill 2 `), check.content[0]!.text);
  assert.deepEqual(check.structuredContent.notChecked, [one, two]);
  assert.match((await internal("ivaldi_price", { design: f })).content[0]!.text, /^Long Names v1 is not finished: 2 steps are not built\. Nothing was written\.\n {4}"Drill" does not build: .*\n {4}"Drill 2" does not build: /);
  const built = write("Long Names Built", [plate, sketch, { ...S2, at: [4, 0, 0] }, { ...block, name: one }, { ...pad, name: two }]);
  const price = await internal("ivaldi_price", { design: built });
  assert.ok(price.content[0]!.text.includes(`2 solids are not in this price yet: ${both}.`), price.content[0]!.text);
  assert.deepEqual(price.structuredContent.priced.notPriced, [one, two]);
  for (const command of ["parts", "cutlist"]) {
    const { text } = (await tool(`ivaldi_${command}`, { design: f })).content[0]!;
    for (const name of [one, two]) assert.ok(text.includes(name), `${command}: ${text}`);
  }
});

test("a hole that misses its block: every command and the connector say the block is not counted or weighed, and why", async () => {
  const f = write("Missed Hole", [plate, sketch, block, missed, drill]);
  for (const command of ["parts", "check", "cutlist"]) {
    const via = await tool(`ivaldi_${command}`, { design: f });
    assert.match(via.content[0]!.text, /0\.54 lb for the parts that are weighed, 1 solid not weighed \(Block: Drill does not build: /, command);
    if (command !== "cutlist") assert.match(via.content[0]!.text, /: 1 parts, /, command);
  }
  const check = await tool("ivaldi_check", { design: f });
  assert.deepEqual([check.structuredContent.result, check.structuredContent.notChecked, check.structuredContent.parts, check.structuredContent.weightLb], ["incomplete", ["Block"], 1, null]);
  assert.match((await internal("ivaldi_price", { design: f })).content[0]!.text, /^Missed Hole v1 is not finished: 1 step is not built\. Nothing was written\.\n {4}"Drill" does not build: /);
  await internal("ivaldi_record", { kind: "design", design: f, by: "Test", why: "missed" });
  const entry = readJournal("Shop Stock Solids").entries.findLast((e) => e.kind === "check" && e.item === "Missed Hole")!, data = entry.data as Record<string, unknown>;
  assert.deepEqual([data.result, data.parts, data.notChecked], ["incomplete", 1, ["Block"]]);
});
