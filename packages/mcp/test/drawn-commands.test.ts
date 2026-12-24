// Step 2.10: plates, members and drawn steps through the connector: the same design as the command, the same refusals in
// words, and nothing written when refused. Works in its own temp data folder with the Drive backup off.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { Design } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-mcp-drawn-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { run } = await import("@gerarden-cad/cli");
const { createServer } = await import("../src/index.ts");

type Answer = { isError?: boolean; content: { text: string }[]; structuredContent?: any };
const [a, b] = InMemoryTransport.createLinkedPair();
await createServer({ internal: false }).connect(a);
const client = new Client({ name: "ivaldi-test", version: "0.0.0" });
await client.connect(b);
const tool = async (name: string, args: Record<string, unknown>) => (await client.callTool({ name, arguments: args })) as unknown as Answer;

const WHO = { by: "Test", why: "Step check" }, ARGS = ["--by", "Test", "--why", "Step check"];
/** A call that must go through: the file it wrote and the design in it. */
async function done(name: string, args: Record<string, unknown>) {
  const r = await tool(name, { ...WHO, ...args });
  assert.equal(r.structuredContent?.ok, true, r.content[0]!.text);
  return { file: r.structuredContent.file as string, design: r.structuredContent.design as Design, text: r.content[0]!.text };
}
async function typed(argv: string[]) {
  const r = await run([...argv, ...ARGS]);
  assert.equal(r.json.ok, true, r.text);
  return { file: r.json.file as string, design: r.json.design as Design };
}
const blank = async (item: string) => (await run(["new", "blank@1", "--customer", "Shop Stock", "--job", "Connector", "--item", item, ...ARGS])).json.file as string;
const shown = async (file: string) => {
  const parts = (await run(["parts", file])).json, cuts = (await run(["cutlist", file])).json.cutList as Record<string, unknown>;
  return { weight: parts.weightLb, laser: cuts.laser, steel: cuts.steel };
};

test("the connector makes the same plate and frame the commands do: same steps, same weight, same cut list", async () => {
  const one = await typed(["plate", await blank("Typed"), "add", "Top", "stock=plate 1/4", "at=0,0,30", "w=24", "h=18", "r=1/4", "toward=yes",
    "--hole", "2,2,3/8", "--slot", "12,9,4,1/2", "--notch", "top,6,2,1"]);
  const two = await done("ivaldi_plate", { design: await blank("Asked"), action: "add", name: "Top",
    params: { stock: "plate 1/4", at: [0, 0, 30], w: 24, h: "18", r: 0.25, toward: true },
    holes: [{ x: 2, y: 2, d: "3/8" }], slots: [{ x: 12, y: 9, w: 4, h: 0.5 }], notches: [{ edge: "top", at: 6, w: 2, depth: 1 }] });
  const frame = await typed(["member", one.file, "frame", "Side", "stock=tube 1x1 16ga", "at=0,0,0", "w=18", "h=30"]);
  const asked = await done("ivaldi_member", { design: two.file, action: "frame", name: "Side", params: { stock: "tube 1x1 16ga", at: [0, 0, 0], w: 18, h: 30 } });
  assert.deepEqual(asked.design.drawn, frame.design.drawn);
  assert.equal(asked.design.drawn!.length, 5);
  assert.deepEqual(await shown(asked.file), await shown(frame.file));

  const rail = await done("ivaldi_member", { design: asked.file, action: "add", name: "Rail", params: { stock: "tube 1x1 16ga", from: [0, 5, 0.5], to: [18, 5, 0.5], ends: ["45 long top", "square"] } });
  assert.deepEqual((rail.design.drawn!.at(-1) as { ends: string[] }).ends, ["45 long top", "square"]);
  const bare = await done("ivaldi_plate", { design: rail.file, action: "change", name: "Top", holes: [], slots: [], notches: [] });
  const top = bare.design.drawn![0] as unknown as Record<string, unknown>;
  assert.deepEqual([top.holes, top.slots, "notches" in top], [[], [], false]);
  const off = await done("ivaldi_step", { design: bare.file, action: "off", name: "Rail" });
  const list = await tool("ivaldi_step", { design: off.file, action: "list" });
  assert.equal(list.content[0]!.text, (await run(["step", off.file, "list"])).text);
  assert.match(list.content[0]!.text, /Rail +member +off/);
  const gone = await done("ivaldi_member", { design: off.file, action: "remove", name: "Rail" });
  assert.equal(gone.design.drawn!.length, 5);
});

test("the connector refuses a wrong call in words that say what to type, and writes nothing", async () => {
  const made = await done("ivaldi_plate", { design: await blank("Refused"), action: "add", name: "Base", params: { stock: "sheet 11ga", at: [0, 0, 0], w: 12, h: 8 } });
  const f = (await done("ivaldi_member", { design: made.file, action: "add", name: "Rail", params: { stock: "tube 1x1 16ga", from: [0, 2, 0.5], to: [24, 2, 0.5] } })).file;
  const flanged = path.join(data, "Flanged v1.json");
  fs.writeFileSync(flanged, JSON.stringify({ ...JSON.parse(fs.readFileSync(made.file, "utf8")), item: "Flanged", version: "v1", drawn: [...made.design.drawn!, { kind: "flange", name: "Lip", plate: "Base", edge: "bottom", height: 2, angle: 90, way: "up" }] }));
  const files = () => (fs.readdirSync(data, { recursive: true }) as string[]).sort().join("\n");
  const before = files();
  const cases: [string, Record<string, unknown>, RegExp][] = [
    ["ivaldi_plate", { design: f, action: "change", name: "Base", params: { w: 12.000001 } }, /w=12\.000001 has too many decimal places\. Type at most four/],
    ["ivaldi_plate", { design: f, action: "add", name: "Base", params: { stock: "sheet 11ga", at: [0, 0, 0], w: 4, h: 4 } }, /are called "Base".*Type another name/s],
    ["ivaldi_plate", { design: f, action: "change", name: "Base", holes: [{ x: 12, y: 4, d: 0.375 }] }, /hole 1 at 12, 4 runs off the plate.*--hole x,y,size/s],
    ["ivaldi_plate", { design: f, action: "change", name: "Base", holes: [{ x: 1, y: 1, size: 0.375 }] }, /holes\[0\]\.d is required.*"holes\[0\]\.size" is not an input here\. The inputs: x, y, d\./s],
    ["ivaldi_plate", { design: f, action: "change", name: "Base", params: { width: 14 } }, /did you mean "w"/],
    ["ivaldi_member", { design: f, action: "change", name: "Rail", params: { ends: ["45 round", "square"] } }, /its from end is cut "square".*not "45 round"/],
    ["ivaldi_member", { design: f, action: "change", name: "Rail", params: { stock: "round 1 16ga" } }, /there is no stock called "round 1 16ga".*such as "tube 1x1 16ga"/s],
    ["ivaldi_plate", { design: flanged, action: "remove", name: "Base" }, /"Lip" is made from "Base".*remove "Lip"/s],
    ["ivaldi_step", { design: f, action: "earlier", name: "Base" }, /"Base" is already the first step/],
  ];
  for (const [name, args, words] of cases) {
    const r = await tool(name, { ...WHO, ...args });
    assert.equal(r.isError, true, `${name} ${JSON.stringify(args)}: ${r.content[0]!.text}`);
    assert.match(r.content[0]!.text, words);
    assert.equal(files(), before, `${name} was refused and still wrote`);
  }
  const who = await tool("ivaldi_plate", { design: f, action: "remove", name: "Base" });
  assert.match(who.content[0]!.text, /by is required.*why is required/s);
});
