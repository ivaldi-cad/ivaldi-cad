// Step 2.10: plates, members and drawn steps through the connector: the same design as the command, the same refusals in
// words, and nothing written when refused. Works in its own temp data folder with the Drive backup off.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { sketchTools as T, type Design } from "@gerarden-cad/core";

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

/** Each call must be refused in these words, with nothing written. */
async function refusedAll(cases: [string, Record<string, unknown>, RegExp][]) {
  const files = () => (fs.readdirSync(data, { recursive: true }) as string[]).sort().join("\n");
  const before = files();
  for (const [name, args, words] of cases) {
    const r = await tool(name, { ...WHO, ...args });
    assert.equal(r.isError, true, `${name} ${JSON.stringify(args)}: ${r.content[0]!.text}`);
    assert.match(r.content[0]!.text, words);
    assert.equal(files(), before, `${name} was refused and still wrote`);
  }
}
/** A design with these drawn steps, written by hand: what only the screen makes. */
async function onScreen(item: string, drawn: unknown[]) {
  const file = path.join(data, "designs", `${item} v1.json`);
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(await blank(`${item} seed`), "utf8")), item, drawn }));
  return file;
}
const PLATE = { kind: "plate", name: "Base", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: 12, h: 8, r: 0, holes: [], slots: [] };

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
  const flanged = path.join(data, "designs", "Flanged v1.json");
  fs.writeFileSync(flanged, JSON.stringify({ ...JSON.parse(fs.readFileSync(made.file, "utf8")), item: "Flanged", version: "v1", drawn: [...made.design.drawn!, { kind: "flange", name: "Lip", plate: "Base", edge: "bottom", height: 2, angle: 90, way: "up" }] }));
  const cases: [string, Record<string, unknown>, RegExp][] = [
    ["ivaldi_plate", { design: f, action: "change", name: "Base", params: { w: 12.000001 } }, /w=12\.000001 has too many decimal places\. Type at most four/],
    ["ivaldi_plate", { design: f, action: "add", name: "Base", params: { stock: "sheet 11ga", at: [0, 0, 0], w: 4, h: 4 } }, /are called "Base".*Type another name/s],
    ["ivaldi_plate", { design: f, action: "change", name: "Base", holes: [{ x: 12, y: 4, d: 0.375 }] }, /hole 1 at 12, 4 runs off the plate.*--hole x,y,size/s],
    ["ivaldi_plate", { design: f, action: "change", name: "Base", holes: [{ x: 1, y: 1, size: 0.375 }] }, /holes\[0\]\.d is required.*"holes\[0\]\.size" is not an input here\. The inputs: x, y, d\./s],
    ["ivaldi_plate", { design: f, action: "change", name: "Base", params: { width: 14 } }, /did you mean "w"/],
    ["ivaldi_plate", { design: f, action: "add", name: "Lid", params: { stock: "walnut 3/4", grain: "lengthwise", at: [0, 0, 0], w: 100000, h: 8 } }, /"Lid": its width is 100000 in; it must be at most 1000 in/], // E40
    ["ivaldi_plate", { design: f, action: "change", name: "Base", params: { at: [100000, 0, 0] } }, /its corner is at X 100000, more than 1000 in from the origin/],
    ["ivaldi_member", { design: f, action: "change", name: "Rail", params: { ends: ["45 round", "square"] } }, /its from end is cut "square".*not "45 round"/],
    ["ivaldi_member", { design: f, action: "change", name: "Rail", params: { stock: "round 1 16ga" } }, /there is no stock called "round 1 16ga".*such as "tube 1x1 16ga"/s],
    ["ivaldi_plate", { design: flanged, action: "remove", name: "Base" }, /"Lip" is made from "Base".*remove "Lip"/s],
    ["ivaldi_step", { design: f, action: "earlier", name: "Base" }, /"Base" is already the first step/],
  ];
  await refusedAll(cases);
  const who = await tool("ivaldi_plate", { design: f, action: "remove", name: "Base" });
  assert.match(who.content[0]!.text, /by is required.*why is required/s);
});

test("the connector asks the screen's Save check: a plate from an unsized sketch is not turned on, and turning off always works", async () => {
  const S = T.rectangle(T.newSketch("S", "front", [0, 0, 0]), [0, 0], [6, 4]).sketch, P = { kind: "plate", name: "P", stock: "sheet 11ga", sketch: "S" };
  const off = await onScreen("Sketched", [{ ...S, off: true }, P]);
  await refusedAll([["ivaldi_step", { design: off, action: "on", name: "S" }, /"P" is made from "S", which is not fully sized.*Nothing was written/s]]);
  const bad = await onScreen("Saved loose", [S, P]);
  assert.equal((await done("ivaldi_step", { design: bad, action: "off", name: "S" })).design.drawn![0]!.off, true);
});

/** A 12 x 8 plate to change, and the call that changes it. */
async function base(item: string) {
  const f = (await done("ivaldi_plate", { design: await blank(item), action: "add", name: "Base", params: { stock: "sheet 11ga", at: [0, 0, 0], w: 12, h: 8 } })).file;
  return { design: f, action: "change", name: "Base" };
}
const CORNERS = [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 0, y: 4 }];

test("the connector says a chamfer or notch typed beside the corners is refused, and drops nothing", async () => {
  const change = await base("Cornered");
  await refusedAll([
    ["ivaldi_plate", { ...change, corners: CORNERS, params: { chamfer: 0.5 } }, /takes no corner radius, chamfer or notches/],
    ["ivaldi_plate", { ...change, corners: CORNERS, notches: [{ edge: "top", at: 3, w: 1, depth: 0.5 }] }, /takes no corner radius, chamfer or notches/],
  ]);
});

test("the connector checks each list against its own form before turning it into words", async () => {
  const change = await base("Listed");
  const leg = (params: object) => ({ design: change.design, action: "add", name: "Leg", params: { stock: "tube 1x1 16ga", from: [0, 2, 0], to: [0, 2, 30], ...params } });
  await refusedAll([
    ["ivaldi_plate", { ...change, params: { at: [[4, 0], 0] } }, /params\.at needs at least 3 items.*params\.at\[0\] must be a number or a string, not \[4,0\]/s],
    ["ivaldi_plate", { ...change, params: { at: [[4, 0], 0, 0] } }, /params\.at\[0\] must be a number or a string/],
    ["ivaldi_member", leg({ from: [0, 2, 0, 9] }), /params\.from takes at most 3 items/],
    ["ivaldi_member", leg({ to: [[0, 2], 30] }), /params\.to needs at least 3 items/],
    ["ivaldi_member", leg({ ends: [["square", "square"]] }), /params\.ends needs at least 2 items/],
    ["ivaldi_plate", { ...change, params: { name: ["Left", "Right"] } }, /params\.name must be a number or a string or a boolean/],
    ["ivaldi_plate", { ...change, holes: [{ x: "1,2", y: 3, d: 0.5 }] }, /holes x is "1,2": give one size/],
    ["ivaldi_plate", { ...change, slots: [{ x: "4,2", y: 4, w: 2, h: 0.5 }] }, /slots x is "4,2": give one size/],
    ["ivaldi_plate", { ...change, notches: [{ edge: "top", at: "6,1", w: 1, depth: 0.5 }] }, /notches at is "6,1": give one size/],
    ["ivaldi_plate", { ...change, corners: [{ x: "0,0", y: 0 }, ...CORNERS.slice(1)] }, /corners x is "0,0": give one size/],
  ]);
});

test("the connector refuses a name nothing could point at, and still reaches one made on screen", async () => {
  const change = await base("Reach");
  await refusedAll([
    ["ivaldi_plate", { ...change, params: { name: "rev=A" } }, /"rev=A" cannot be a name/],
    ["ivaldi_plate", { ...change, params: { name: "--x" } }, /"--x" cannot be a name/],
  ]);
  const made = await onScreen("Named on screen", [{ ...PLATE, name: "rev=A" }, { ...PLATE, name: "--x", at: [20, 0, 0] }]);
  const wider = await done("ivaldi_plate", { design: made, action: "change", name: "rev=A", params: { w: 14 } });
  const gone = await done("ivaldi_step", { design: wider.file, action: "remove", name: " --x" });
  assert.deepEqual(gone.design.drawn!.map((d) => d.name), ["rev=A"]);
});
