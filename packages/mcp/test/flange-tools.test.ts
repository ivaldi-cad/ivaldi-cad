// Step 3.1a: a bent tray by an AI through the connector alone, from words to the laser file; the flange tool answers exactly
// what the command answers.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-flange-tools-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { run } = await import("@gerarden-cad/cli");
const { createServer } = await import("../src/index.ts");
const [a, b] = InMemoryTransport.createLinkedPair();
await createServer({ internal: true }).connect(a); // the shop files are an inside tool
const client = new Client({ name: "ivaldi-test", version: "0.0.0" });
await client.connect(b);
after(async () => { await client.close(); fs.rmSync(data, { recursive: true, force: true }); });

type Body = { ok: boolean; file: string; dir: string; files: string[]; weightLb: number; flats: { w: number; h: number; weightLb: number }[]; design: { drawn: unknown[] } };
const WHO = { by: "Claude test", why: "a tray from words" }, ARGS = ["--by", WHO.by, "--why", WHO.why];
const call = async (name: string, args: Record<string, unknown>) => {
  const r = (await client.callTool({ name: `ivaldi_${name}`, arguments: args })) as unknown as { content: { text: string }[]; isError?: boolean; structuredContent: Body };
  return { text: r.content[0]!.text, isError: !!r.isError, json: r.structuredContent };
};
const near = (got: number, want: number) => assert.ok(Math.abs(got - want) < 1e-6, `${got}, not ${want}`);

test("from words to the laser file: a 7 ga tray with a 2 in lip, changed to 75 degrees by the connector, step for step what the command makes", { timeout: 120000 }, async () => {
  const start = await call("new", { template: "blank@1", params: {}, customer: "Shop Stock", job: "Trays", item: "Tray", ...WHO });
  const plate = await call("plate", { design: start.json.file, action: "add", name: "Base", params: { stock: "sheet 7ga", plane: "top", at: [0, 0, 0.1793], w: 12, h: 6 }, ...WHO });
  const add = await call("flange", { design: plate.json.file, action: "add", name: "Lip", params: { way: "up", height: 2, edge: "bottom", plate: "Base", from: 0.5, to: "1/2" }, ...WHO });
  assert.equal(add.json.ok, true, add.text);
  const change = await call("flange", { design: add.json.file, action: "change", name: "Lip", params: { angle: 75, from: 0, to: 0 }, ...WHO });
  // By hand: the setback is 2t tan(37.5), the steel round the bend 75 degrees of 1.4t, and the flat is both legs less two setbacks plus that.
  const t = 0.1793, h = 8 - 4 * t * Math.tan(37.5 * Math.PI / 180) + 75 * Math.PI / 180 * 1.4 * t;
  near(change.json.flats[0]!.h, h); near(change.json.flats[0]!.weightLb, 12 * h * t * 0.2836);

  const typedAdd = await run(["flange", plate.json.file, "add", "Lip", "plate=Base", "edge=bottom", "height=2", "from=1/2", "to=1/2", "--version", "typed", ...ARGS]);
  assert.equal(JSON.stringify((typedAdd.json.design as Body["design"]).drawn), JSON.stringify(add.json.design.drawn), "the same saved steps, letter for letter");
  const typed = await run(["flange", typedAdd.json.file as string, "change", "Lip", "angle=75", "from=0", "to=0", "--version", "typed 2", ...ARGS]);
  assert.equal(JSON.stringify((typed.json.design as Body["design"]).drawn), JSON.stringify(change.json.design.drawn));
  assert.deepEqual(typed.json.flats, change.json.flats);

  const shop = await call("shop", { pieces: [{ design: change.json.file }], drawn: "Claude", out: path.join(data, "shop") });
  assert.equal(shop.isError, false, shop.text);
  const dxf = shop.json.files.filter((f) => f.endsWith(".dxf"));
  assert.deepEqual(dxf.map((f) => path.basename(f)), [`Base 12 x ${+h.toFixed(4)} - 7ga - QTY 1.dxf`]);
  assert.match(fs.readFileSync(path.join(shop.json.dir, dxf[0]!), "utf8"), /\r\nUP 75\r\n/);

  const out = await call("flange", { design: change.json.file, action: "remove", name: "Lip", ...WHO });
  assert.equal(JSON.stringify(out.json.design.drawn), JSON.stringify(plate.json.design.drawn));
});

test("a refusal comes back in the command's words with nothing written, and an unknown input is named", async () => {
  const start = await call("new", { template: "blank@1", params: {}, customer: "Shop Stock", job: "Trays", item: "Refused", ...WHO });
  const plate = await call("plate", { design: start.json.file, action: "add", name: "Base", params: { stock: "sheet 11ga", plane: "top", at: [0, 0, 1], w: 12, h: 6 }, ...WHO });
  const was = fs.readdirSync(data, { recursive: true }).length, add = (params: object) => call("flange", { design: plate.json.file, action: "add", name: "Lip", params, ...WHO });
  const low = await add({ plate: "Base", edge: "top", height: 0.1 });
  assert.equal(low.isError, true);
  assert.match(low.text, /"Lip": The top flange is 0\.1 in high.*make it at least [\d.]+ in\. Nothing was written\./);
  const radius = await add({ plate: "Base", edge: "top", height: 2, radius: 0.25 });
  assert.equal(radius.isError, true);
  assert.match(radius.text, /radius/);
  assert.equal(fs.readdirSync(data, { recursive: true }).length, was);
});

test("ivaldi_step turns on no step that leaves the design unable to be made, a flange or a cut, and lets one wait", { timeout: 120000 }, async () => {
  const start = await call("new", { template: "blank@1", params: {}, customer: "Shop Stock", job: "Trays", item: "Turned on", ...WHO });
  let file = start.json.file;
  const does = async (tool: string, args: Record<string, unknown>) => { const r = await call(tool, { design: file, ...args, ...WHO }); if (r.json?.ok) file = r.json.file; return r; };
  const lip = { plate: "Base", edge: "bottom" };
  await does("plate", { action: "add", name: "Base", params: { stock: "sheet 7ga", plane: "top", at: [0, 0, 0.1793], w: 12, h: 6 } });
  await does("flange", { action: "add", name: "Lip", params: { ...lip, height: 2 } });
  await does("step", { action: "off", name: "Lip" });
  assert.equal((await does("flange", { action: "add", name: "Other", params: { ...lip, height: 3 } })).json.ok, true);
  const files = () => (fs.readdirSync(data, { recursive: true }) as string[]).sort(), was = files();
  const no = await does("step", { action: "on", name: "Lip" });
  assert.ok(no.isError);
  assert.match(no.text, /With this change "Other" would no longer build: the bottom edge already has the flange "Lip"\. Nothing was written\./);
  assert.deepEqual(files(), was);
  for (const [action, name] of [["off", "Other"], ["off", "Base"], ["on", "Lip"], ["on", "Base"]]) assert.equal((await does("step", { action, name })).json.ok, true, `${action} ${name}`);
});

test("E20 E33: connector and command save the same cut lip and the laser arcs have the two developed centres", async () => {
  const start = await call("new", { template: "blank@1", params: {}, customer: "Shop Stock", job: "Trays", item: "Pierced", ...WHO });
  const plate = await call("plate", { design: start.json.file, action: "add", name: "Base", params: { stock: "sheet 11ga", plane: "top", at: [0, 0, 0.1196], w: 12, h: 6 }, holes: [{ x: 3, y: 2, d: 0.5 }], ...WHO });
  const add = await call("flange", { design: plate.json.file, action: "add", name: "Lip", params: { height: 2, edge: "bottom", plate: "Base" }, holes: [{ x: 6, y: 1, d: 0.5 }], slots: [{ x: 9, y: 1, w: 1, h: 0.5 }], ...WHO });
  assert.equal(add.isError, false, add.text);
  const typed = await run(["flange", plate.json.file, "add", "Lip", "plate=Base", "edge=bottom", "height=2", "--hole", "6,1,1/2", "--slot", "9,1,1,1/2", "--version", "typed", ...ARGS]);
  assert.equal(JSON.stringify((typed.json.design as Body["design"]).drawn), JSON.stringify(add.json.design.drawn));
  assert.deepEqual(typed.json.flats, add.json.flats);
  const shop = await call("shop", { pieces: [{ design: add.json.file }], drawn: "Test", out: path.join(data, "pierced") });
  assert.equal(shop.isError, false, shop.text);
  const text = fs.readFileSync(path.join(shop.json.dir, shop.json.files.find(f => f.endsWith(".dxf"))!), "utf8");
  const arcs = text.split("\r\n0\r\nARC\r\n").slice(1).map(s => s.split("\r\n"));
  const h = 8 - (4 - 0.7 * Math.PI) * 0.1196;
  for (const [x, y, count] of [[-3, h / 2 - 4, 4], [0, 1 - h / 2, 4], [2.75, 1 - h / 2, 2], [3.25, 1 - h / 2, 2]] as const) {
    const group = arcs.filter(a => +a[3]! === x);
    assert.equal(group.length, count);
    for (const a of group) { near(+a[5]!, y); near(+a[9]!, 0.25); }
  }
});
