// Step 2.4a: a supplier's file opened through the connector: the same design as the command, the same refusals in words, and
// nothing written when refused. The files are ones we write ourselves, in this test's own temp data folder with the backup off.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { Design } from "@gerarden-cad/core";
import { initKernel } from "@gerarden-cad/brep";
import { block, stepText } from "../../brep/test/outside-files.ts";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-mcp-open-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { run } = await import("@gerarden-cad/cli");
const { createServer } = await import("../src/index.ts");
before(() => initKernel());

type Answer = { isError?: boolean; content: { text: string }[]; structuredContent?: any };
const [a, b] = InMemoryTransport.createLinkedPair();
await createServer({ internal: false }).connect(a);
const client = new Client({ name: "ivaldi-test", version: "0.0.0" });
await client.connect(b);
const WHO = { by: "Test", why: "Step check" }, ARGS = ["--by", "Test", "--why", "Step check"];
const tool = async (name: string, args: Record<string, unknown>) => (await client.callTool({ name, arguments: { ...WHO, ...args } })) as unknown as Answer;
async function done(name: string, args: Record<string, unknown>) {
  const r = await tool(name, args);
  assert.equal(r.structuredContent?.ok, true, r.content[0]!.text);
  return r.structuredContent as { file: string; design: Design; opened: { size: number[]; skipped: string[]; kept: string } };
}
async function typed(argv: string[]) {
  const r = await run([...argv, ...ARGS]);
  assert.equal(r.json.ok, true, r.text);
  return r.json as unknown as { file: string; design: Design; opened: unknown };
}
const blank = async (item: string) => (await run(["new", "blank@1", "--customer", "Shop Stock", "--job", "Connector", "--item", item, ...ARGS])).json.file as string;
const caster = path.join(data, "caster.step"), bracket = path.join(data, "bracket.dxf");
const DXF = [0, "SECTION", 2, "ENTITIES", 0, "LINE", 8, 0, 10, 0, 20, 0, 11, 4, 21, 0, 0, "TEXT", 1, "Hello", 0, "ENDSEC", 0, "EOF"].join("\n");

test("the connector opens the same bought part and the same sketch the command does, and changes the part the same", async () => {
  fs.writeFileSync(caster, await stepText([{ shape: block(0, 0, 0, 4, 2, 1) }]));
  fs.writeFileSync(bracket, DXF);
  const one = await done("ivaldi_open", { design: await blank("By AI"), file: caster, params: { name: "Caster", at: [0, "1-1/2", 0], turn: [90, 0, 0], weight: 2.5 } });
  const two = await done("ivaldi_bought", { design: one.file, action: "change", name: "Caster", params: { weight: "none", material: "steel" } });
  const three = await done("ivaldi_open", { design: two.file, file: bracket, params: { unit: "in", plane: "top" } });
  const a = await typed(["open", await blank("By hand"), caster, "name=Caster", "at=0,1-1/2,0", "turn=90,0,0", "weight=2.5"]);
  const c = await typed(["open", (await typed(["bought", a.file, "change", "Caster", "weight=none", "material=steel"])).file, bracket, "unit=in", "plane=top"]);
  assert.deepEqual([one.design.drawn, one.opened, three.design.drawn, three.opened], [a.design.drawn, a.opened, c.design.drawn, c.opened]);
  assert.deepEqual([three.design.drawn!.map((d) => [d.kind, d.name]), three.opened.size, three.opened.skipped], [[["bought", "Caster"], ["sketch", "bracket"]], [4, 0], ["1 piece of text"]]);
  // With no weight given, both say so, and neither gives a number.
  const { file: bare } = await done("ivaldi_bought", { design: one.file, action: "change", name: "Caster", params: { weight: "none" } });
  for (const command of ["parts", "cutlist"]) {
    const r = await client.callTool({ name: `ivaldi_${command}`, arguments: { design: bare } }) as unknown as Answer, by = (await run([command, bare])).text;
    assert.match(r.content[0]!.text, /weight not known, 1 bought part not weighed \(Caster: weight not known\)/i);
    assert.ok(r.content[0]!.text.includes(by) && !/\d lb/.test(by), `${r.content[0]!.text}\n${by}`);
  }
  const shown = async (file: string) => { const { weightLb } = (await run(["parts", file])).json, { cutList } = (await run(["cutlist", file])).json as { cutList: Record<string, unknown> }; return { weightLb, laser: cutList.laser, hardware: cutList.hardware }; };
  assert.deepEqual(await shown(three.file), await shown(c.file));
});

test("E38: the connector refuses a file that is not what it says, or not one it opens, in the command's words, and writes nothing", async () => {
  const design = await blank("Refused"), renamed = path.join(data, "renamed.step"), secret = path.join(data, "notes.txt");
  fs.writeFileSync(renamed, "The gate code is 1234"); fs.writeFileSync(secret, "The gate code is 1234");
  const files = () => (fs.readdirSync(data, { recursive: true }) as string[]).sort().join("\n"), was = files();
  for (const [args, what] of [
    [{ file: renamed }, /"renamed\.step" is not a STEP file, whatever its name says.*Nothing was brought in/],
    [{ file: secret }, /"notes\.txt" is not a file Ivaldi opens here.*Nothing was written/],
    [{ file: path.join(data, "none.step") }, /none\.step" is not on this computer\. Nothing was written/],
    [{ file: "--out" }, /file "--out" starts with --/],
    [{ file: bracket }, /names no unit, so its size is not known/],
    [{ file: caster, params: { at: [0, 0] } }, /at/],
    [{ file: caster, params: { unit: "yd" } }, /unit/],
    [{ file: caster, params: { stock: "plate 1/4" } }, /stock/],
  ] as [Record<string, unknown>, RegExp][]) {
    const r = await tool("ivaldi_open", { design, ...args });
    assert.equal(r.isError, true, r.content[0]!.text);
    assert.match(r.content[0]!.text, what);
    assert.doesNotMatch(JSON.stringify(r), /gate code/, "it says what is in a file it does not open");
    assert.equal(files(), was, "a refusal wrote something");
  }
});
