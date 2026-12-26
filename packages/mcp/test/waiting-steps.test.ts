// Step 2.28: an AI hears the same of a step that waits as the command says, because the connector passes the command's own answer
// on: the words, the data and the exit code. The words themselves are proven against the screen's in packages/cli/test.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { SCHEMA, sketchTools as T } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-waiting-ai-"));
process.env.IVALDI_DATA = data;
fs.mkdirSync(path.join(data, "designs")); // the one place the connector writes a design
process.env.IVALDI_BACKUP = "off";
const { run } = await import("@gerarden-cad/cli");
const { createServer } = await import("../src/index.ts");
type Answer = { isError?: boolean; content: { text: string }[]; structuredContent: Record<string, unknown>; _meta: Record<string, unknown> };
const [a, b] = InMemoryTransport.createLinkedPair();
await createServer({ internal: true }).connect(a);
const client = new Client({ name: "ivaldi-test", version: "0.0.0" });
await client.connect(b);
const tool = async (name: string, args: Record<string, unknown>) => (await client.callTool({ name, arguments: args })) as unknown as Answer;

const square = (name: string, x: number) => {
  const { sketch } = T.rectangle(T.newSketch(name, "top", [0, 0, 1]), [x, 0], [x + 3, 3]);
  Object.assign(sketch.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 3 }, k7: { size: "l2", value: 3 } });
  return sketch;
};
const centre = { ...T.circle(T.newSketch("Centre", "top", [0, 0, 1]), [4, 1.5], [4.25, 1.5]).sketch, locks: { k1: { fixed: "p1" }, k2: { size: "o1", value: 0.5 } } };
const LEFT = [square("S1", 0), { kind: "extrude", name: "Left", sketch: "S1", distance: 1 }], DRILL = [centre, { kind: "hole", name: "Drill", sketch: "Centre", into: "Left", depth: "through" }];
const push = (x: number, more: object) => [...LEFT, square("S2", x), { kind: "extrude", name: "Join", sketch: "S2", distance: "deep", op: "join", into: "Left", ...more }, ...DRILL];
const CASES: [string, unknown[], RegExp][] = [
  ["Off", push(1.5, { off: true }), /\n {4}"Drill" waits on Join, which is turned off\./],
  ["Refused", push(40, {}), /\n {4}"Join" does not build: Step 2 .+\n {4}"Drill" waits on Join, which is broken: Step 2 /],
  ["List", [{ kind: "plate", name: "Tray", stock: "sheet 16ga", plane: "top", at: [0, 0, 0.0598], w: 12, h: 6, off: true }, { kind: "flange", name: "Lip", plate: "Tray", edge: "bottom", height: 2, angle: 90, way: "up" }, ...LEFT],
    /\n {4}"Lip" waits on Tray, which is turned off\./],
];

test("a step that waits: check, cutlist, parts and set give an AI the command's own words, data and exit code 1", async () => {
  for (const [item, drawn, words] of CASES) {
    const file = path.join(data, "designs", `${item} v1.json`);
    fs.writeFileSync(file, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Waiting", item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], sizes: [{ name: "deep", value: 1 }], drawn }));
    for (const command of ["check", "cutlist", "parts"]) {
      const cli = await run([command, file]), via = await tool(`ivaldi_${command}`, { design: file });
      assert.match(cli.text, words, `${item}, ${command}`);
      assert.equal(via.content[0]!.text, cli.text);
      assert.deepEqual(via.structuredContent, JSON.parse(JSON.stringify(cli.json)));
      assert.ok((via.structuredContent.notBuilt as unknown[]).length);
      assert.deepEqual([via._meta["ivaldi/exit"], cli.exit, !!via.isError], [1, 1, false], `${item}, ${command}`); // answered, and not done
    }
    // Each writes a version of its own, so only what they say of the step is compared.
    const cli = await run(["set", file, "--material", "Left=aluminum", "--by", "Test", "--why", "waiting"]), via = await tool("ivaldi_set", { design: file, materials: { Left: "brass" }, by: "Test", why: "waiting" });
    for (const text of [cli.text, via.content[0]!.text]) assert.match(text, words, `${item}, set`);
    assert.deepEqual([via._meta["ivaldi/exit"], cli.exit], [1, 1]);
    assert.deepEqual(via.structuredContent.notBuilt, JSON.parse(JSON.stringify(cli.json.notBuilt)));
  }
});

test("shop, price, render and record approval: an AI gets the command's own refusal of a design with a step that is not built, and nothing is written", async () => {
  const file = path.join(data, "designs", "Refused v1.json"), out = path.join(data, "out"); // of the test above: only the modeller knows its Join does not build
  const whole = () => Object.fromEntries((fs.readdirSync(data, { recursive: true }) as string[]).sort().map((f) => { const at = path.join(data, f); return [f, fs.statSync(at).isFile() ? fs.readFileSync(at, "base64") : "folder"]; }));
  const was = whole();
  for (const [name, args, command] of [
    ["ivaldi_shop", { pieces: [{ design: file }], drawn: "Test", out }, ["shop", file, "--drawn", "Test", "--out", out]],
    ["ivaldi_price", { design: file }, ["price", file]],
    ["ivaldi_render", { design: file, view: "front", width: 64, samples: 1, out }, ["render", file, "--view", "front", "--width", "64", "--samples", "1", "--out", out]],
    ["ivaldi_record", { kind: "approval", design: file, by: "Test", why: "yes" }, ["record", "approval", file, "--by", "Test", "--why", "yes"]],
  ] as const) {
    const via = await tool(name, args), cli = await run([...command]);
    assert.match(cli.text, /^Refused v1 is not finished: 2 steps are not built\. Nothing was written\.\n {4}"Join" does not build: .+\n {4}"Drill" waits on Join, which is broken: /, name);
    assert.deepEqual([via.content[0]!.text, via._meta["ivaldi/exit"], via.isError, cli.exit], [cli.text, 2, true, 2], name);
    assert.deepEqual(whole(), was, name);
  }
});
