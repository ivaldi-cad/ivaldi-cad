// Step 2.8e: one whole run by an AI, from words to shop files: a block 6 x 4 x 1 in steel with rounded edges, beveled edges
// and a hole, checked, listed and exported through the connector alone. The volumes are worked out by hand.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-solid-tools-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { createServer } = await import("../src/index.ts");
const [a, b] = InMemoryTransport.createLinkedPair();
await createServer({ internal: true }).connect(a); // the shop files are an inside tool
const client = new Client({ name: "ivaldi-test", version: "0.0.0" });
await client.connect(b);
after(async () => { await client.close(); fs.rmSync(data, { recursive: true, force: true }); });

type Solid = { name: string; volume: number; weightLb: number; sizeText: string };
type Body = { ok: boolean; file: string; dir: string; count: number; weightLb: number; solids: Solid[]; design: { drawn: { kind: string }[] } };
const WHO = { by: "Claude test", why: "a foot from words" };
const call = async (name: string, args: Record<string, unknown>) => {
  const r = (await client.callTool({ name: `ivaldi_${name}`, arguments: args })) as unknown as { content: { text: string }[]; isError?: boolean; structuredContent: Body };
  return { text: r.content[0]!.text, isError: !!r.isError, json: r.structuredContent };
};
const near = (got: number, want: number) => assert.ok(Math.abs(got - want) < 1e-4, `${got}, not ${want}`);

test("from words to shop files: a 6 x 4 x 1 steel block with rounded and beveled edges and a hole", { timeout: 240000 }, async () => {
  const start = await call("new", { template: "blank@1", params: {}, customer: "Shop Stock", job: "Solids", item: "Foot", ...WHO });
  let design = start.json.file, last = start;
  const step = async (tool: string, name: string, args: object) => {
    last = await call(tool, { design, action: "add", name, ...args, ...WHO });
    assert.equal(last.json.ok, true, last.text);
    design = last.json.file;
    return last.json.solids;
  };
  // An edge tool works on a plain box, so the two are made on two boxes, each an inch over on the side the other one shapes.
  await step("sketch", "Round outline", { params: { plane: "top", at: [0, 0, 0] }, rects: [{ x: 0, y: -1, wide: 6, high: 5 }] });
  await step("extrude", "Block", { params: { sketch: "Round outline", distance: 1 } });
  const round = (1 - Math.PI / 4) / 16 * 6, bevel = (1 / 4) ** 2 / 2 * 6; // what one edge 6 long loses at 1/4
  near((await step("fillet", "Round", { params: { into: "Block", edges: "X", r: "1/4" } }))[0]!.volume, 30 - 4 * round);
  await step("sketch", "Bevel outline", { params: { plane: "top" }, rects: [{ x: 0, y: 0, wide: 6, high: 5 }] });
  await step("extrude", "Beveled", { params: { sketch: "Bevel outline", distance: 1 } });
  near((await step("chamfer", "Bevel", { params: { into: "Beveled", edges: "X", d: 0.25 } }))[1]!.volume, 30 - 4 * bevel);
  const one = await step("combine", "Shared", { params: { op: "intersect", into: "Block", tool: "Beveled" } });
  assert.deepEqual(one.map((s) => s.name), ["Block"]);
  near(one[0]!.volume, 24 - 2 * round - 2 * bevel);
  assert.match(last.text, /Beveled is no longer a part of its own/);
  await step("sketch", "Bolt", { params: { plane: "top", at: [0, 0, 1] }, circles: [{ x: 3, y: 2, size: 1 }] });
  const cu = 24 - 2 * round - 2 * bevel - Math.PI / 4, lb = cu * 0.2836;
  const [foot] = await step("hole", "Bolt hole", { params: { sketch: "Bolt", into: "Block" } });
  near(foot!.volume, cu);
  near(foot!.weightLb, lb);
  assert.match(foot!.sizeText, /6 x 4 x 1/);
  assert.match(last.text, new RegExp(`Block: ${cu.toFixed(4)} cu in, ${lb.toFixed(2)} lb steel, 6 x 4 x 1 \\(was `));
  assert.match(last.text, /1 parts, /);

  const check = await call("check", { design });
  assert.match(check.text, /PASS: every check passes/);
  assert.match((await call("cutlist", { design })).text, /Block/);
  const parts = await call("parts", { design });
  assert.equal(parts.json.count, 1);
  near(parts.json.weightLb, lb);

  // The laser plate it stands beside, so there is something the shop files carry today.
  await step("plate", "Base", { params: { stock: "sheet 11ga", plane: "top", at: [-4, 0, 0.1196], w: 4, h: 4 } });
  const shop = await call("shop", { pieces: [{ design }], drawn: "Claude", out: path.join(data, "shop") });
  assert.equal(shop.isError, false, shop.text);
  const files = (fs.readdirSync(shop.json.dir, { recursive: true }) as string[]).join("\n");
  assert.match(files, /\.dxf/i);
  // What no shop file carries is said in words, by name, and never left for someone to find out (step 2.8d changes which).
  assert.ok(/Block/.test(shop.text) || /Block/.test(files), `nothing says where the Block is:\n${shop.text}`);
});

test("a tool that is refused is an error in the command's words with nothing written, and an unknown input is named", async () => {
  const v1 = await call("new", { template: "blank@1", params: {}, customer: "Shop Stock", job: "Solids", item: "Refused", ...WHO });
  const v2 = await call("sketch", { design: v1.json.file, action: "add", name: "Outline", params: { plane: "top" }, rects: [{ x: 0, y: 0, wide: 6, high: 4 }], ...WHO });
  const v3 = await call("extrude", { design: v2.json.file, action: "add", name: "Block", params: { sketch: "Outline", distance: 1 }, ...WHO });
  const was = fs.readdirSync(data, { recursive: true }).length;
  const big = await call("fillet", { design: v3.json.file, action: "add", name: "Round", params: { into: "Block", edges: "X", r: 3 }, ...WHO });
  assert.equal(big.isError, true);
  assert.match(big.text, /"Round".*Nothing was written\./s);
  const bore = await call("hole", { design: v3.json.file, action: "add", name: "Drill", params: { sketch: "Outline", into: "Block", bore: 2 }, ...WHO });
  assert.equal(bore.isError, true);
  assert.match(bore.text, /bore/);
  assert.equal(fs.readdirSync(data, { recursive: true }).length, was);
});

test("Part of E40, by an AI: 0, -1, blank, 0.0000001, 100000, 1/0 and abc get into no size box of a solid step, each refused by the step's name with its range, and nothing is written", async () => {
  let design = (await call("new", { template: "blank@1", params: {}, customer: "Shop Stock", job: "Solids", item: "Boxes", ...WHO })).json.file;
  for (const [tool, name, args] of [
    ["sketch", "Outline", { params: { plane: "top" }, rects: [{ x: 1, y: 0, wide: 6, high: 4 }] }], ["extrude", "Block", { params: { sketch: "Outline", distance: 1 } }],
    ["sketch", "Bolt", { params: { plane: "top", at: [0, 0, 1] }, circles: [{ x: 3, y: 2, size: 0.5 }] }],
  ] as const) { const r = await call(tool, { design, action: "add", name, ...args, ...WHO }); assert.equal(r.isError, false, r.text); design = r.json.file; }
  const was = fs.readdirSync(data, { recursive: true }).length, drill = { sketch: "Bolt", into: "Block" };
  for (const [tool, box, params] of [
    ["revolve", /angle/, (v) => ({ sketch: "Outline", axis: "y", angle: v })], ["hole", /depth/, (v) => ({ ...drill, depth: v })],
    ["fillet", /\br\b/, (v) => ({ into: "Block", edges: "Z", r: v })], ["chamfer", /\bd\b/, (v) => ({ into: "Block", edges: "Z", d: v })], ["shell", /thickness/, (v) => ({ into: "Block", open: "top", thickness: v })],
    ["hole", /counterbore/, (v) => ({ ...drill, counterbore: [v, 0.25] })], ["hole", /counterbore/, (v) => ({ ...drill, counterbore: [1, v] })],
    ["hole", /countersink/, (v) => ({ ...drill, countersink: v })], ["hole", /countersink/, (v) => ({ ...drill, countersink: `1,${v}` })],
  ] as [string, RegExp, (v: number | string) => object][]) for (const v of [0, -1, "", "0.0000001", 100000, "1/0", "abc"]) {
    const r = await call(tool, { design, action: "add", name: "New", params: params(v), ...WHO }), what = `${tool} ${JSON.stringify(params(v))}: ${r.text}`;
    assert.equal(r.isError, true, what);
    assert.match(r.text, /New/, what); assert.match(r.text, box, what);
    assert.match(r.text, v === "abc" ? /"abc" is not a named size/ : v === "0.0000001" ? /decimal places/ : /more than 0|at least 60/, what);
  }
  assert.equal(fs.readdirSync(data, { recursive: true }).length, was);
});
