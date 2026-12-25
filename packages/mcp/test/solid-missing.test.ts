// Step 2.8c: whatever goes wrong while the solid modeller works, a solid it gave no answer for reads as not checked, by command and
// connector. The failures are made up (server test/solid-faults.ts): a solid lost, an empty answer, no checks, an error.
import { fault, inPlace } from "../../server/test/solid-faults.ts";
import { afterEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { SCHEMA, sketchTools as T, type Design } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-solid-missing-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { run } = await import("@gerarden-cad/cli");
const { createServer } = await import("../src/index.ts");
const { solidsOf } = await import("@gerarden-cad/server/src/solids.ts");
const { journalFile } = await import("@gerarden-cad/server/src/journal.ts");
const said = mock.method(console, "error", () => undefined);
const [a, b] = InMemoryTransport.createLinkedPair();
await createServer({ internal: false }).connect(a);
const client = new Client({ name: "ivaldi-test", version: "0.0.0" });
await client.connect(b);
afterEach(() => { fault.replay = fault.checks = undefined; });

const cube = (name: string, x: number) => {
  const { sketch } = T.rectangle(T.newSketch(`${name} end`, "top", [x, 0, 0]), [0, 0], [1, 1]);
  Object.assign(sketch.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 1 }, k7: { size: "l2", value: 1 } });
  return [sketch, { kind: "extrude", name, sketch: sketch.name, distance: 1, way: "toward" }];
};
let made = 0;
/** Two touching cubes, every check passing, at a place of their own so no test meets another's answer. */
const two = (more: unknown[] = []) => { const x = 10 * ++made; return [...cube("Left", x), ...cube("Right", x + 1), ...more]; };
const write = (item: string, drawn: unknown[]) => {
  const f = path.join(data, `${item} v1.json`);
  fs.writeFileSync(f, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Missing", item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn }));
  return f;
};
/** The same words and data both ways, then the result and the solids it names. */
async function check(f: string) {
  const cli = await run(["check", f]);
  const via = (await client.callTool({ name: "ivaldi_check", arguments: { design: f } })) as unknown as { content: { text: string }[]; structuredContent: Record<string, unknown> };
  assert.equal(via.content[0]!.text, cli.text);
  assert.deepEqual(via.structuredContent, JSON.parse(JSON.stringify(cli.json)));
  if (cli.json.result !== "pass") assert.doesNotMatch(cli.text, /every check passes/);
  return [cli.json.result, ...((cli.json.notChecked as string[] | undefined) ?? [])];
}
const LOOKED = "the solid modeller has not looked at it";

test("0 or 1 of 2 solids in the modeller's answer: the ones it leaves out are named as not checked, never a pass", async () => {
  for (const [what, lose, left] of [["one lost", (r: Map<string, unknown>) => { r.delete("Right"); return r; }, ["Right"]], ["an empty answer", () => new Map(), ["Left", "Right"]]] as const) {
    fault.replay = lose;
    const f = write(what, two());
    assert.deepEqual(await check(f), ["incomplete", ...left], what);
    const { json } = await run(["check", f]);
    assert.deepEqual(json.whyNotChecked, Object.fromEntries(left.map((n) => [n, LOOKED])));
    assert.match((await run(["record", "design", f, "--by", "Test", "--why", what])).text, /Check: INCOMPLETE/);
    const { checks } = await solidsOf({ design: JSON.parse(fs.readFileSync(f, "utf8")) });
    for (const row of checks!.filter((c) => c.name === "No two parts overlap" || c.name === "Nothing floats")) assert.match(row.measured, new RegExp(`${left.length} solids? not checked yet \\(${left.join("; ")}\\)`));
  }
  assert.ok(inPlace());
});

test("1 solid used up by a Join that built is not missing; the solid it went into is, when the answer has only the other", async () => {
  const join = { kind: "combine", name: "Join", into: "Left", tool: "Right", op: "join" };
  assert.deepEqual(await check(write("Joined", two([join]))), ["pass"]);
  fault.replay = (r) => { r.delete("Left"); return r; };
  assert.deepEqual(await check(write("Joined and lost", two([join, ...cube("Third", 0)]))), ["incomplete", "Left", "Right"]);
});

test("0 of 2 solids in the checks' answer: both are named as not checked", async () => {
  fault.checks = () => new Map();
  assert.deepEqual(await check(write("No checks", two())), ["incomplete", "Left", "Right"]);
});

test("a pass, then a failure: the old result is gone, for every design with the same steps, asked again and at the same time", async () => {
  const drawn = two(), one = write("Cubes", drawn), other = write("Same cubes", drawn), apart = write("Other cubes", two());
  for (const f of [one, other, apart]) assert.deepEqual(await check(f), ["pass"]);
  fault.replay = () => { throw new Error("made up failure"); };
  assert.deepEqual(await check(one), ["incomplete", "Left", "Right"]);
  assert.deepEqual(await check(one), ["incomplete", "Left", "Right"]);
  assert.deepEqual(await check(other), ["incomplete", "Left", "Right"]);
  assert.match(said.mock.calls.map((c) => String(c.arguments[0])).join("\n"), /no solid is checked: made up failure/);

  // The screen asked and failed: the next command must not read what an earlier one found.
  fault.replay = undefined;
  for (const f of [one, other]) assert.deepEqual(await check(f), ["pass"]);
  fault.replay = () => { throw new Error("made up failure"); };
  await assert.rejects(solidsOf({ design: JSON.parse(fs.readFileSync(one, "utf8")) as Design }), /made up failure/);
  const { buildDesign, solidsNotChecked, solidsWith } = await import("@gerarden-cad/core");
  assert.deepEqual(solidsNotChecked(solidsWith(buildDesign(JSON.parse(fs.readFileSync(one, "utf8"))).parts)).names, ["Left", "Right"]);

  // Two at once on the same steps, and the second look or both of them fail: neither the old pass nor the other's stands.
  for (const failing of [[1], [0, 1]]) {
    fault.replay = undefined;
    assert.deepEqual(await check(one), ["pass"]);
    let n = 0;
    fault.replay = (r) => { if (failing.includes(n++)) throw new Error("made up failure"); return r; };
    const said = await Promise.all([run(["check", one]), run(["check", other])]);
    assert.equal(n, 2);
    assert.equal(said[1].json.result, "incomplete");
    if (failing.length === 2) assert.equal(said[0].json.result, "incomplete");
    assert.deepEqual(solidsNotChecked(solidsWith(buildDesign(JSON.parse(fs.readFileSync(one, "utf8"))).parts)).names, ["Left", "Right"]);
  }
});

test("a modeller that stops, or gives no answer for one solid: no approval is recorded, in the modeller's own words, and nothing is called stuck", async () => {
  for (const [what, replay, words] of [
    ["stopped", () => { throw new Error("made up failure"); }, "The solid modeller failed, so no solid is checked: made up failure."],
    ["lost", (r: Map<string, unknown>) => { r.delete("Right"); return r; }, "The solid modeller gave no answer for Right."],
  ] as const) {
    const f = write(`Out ${what}`, two()), approve = ["record", "approval", f, "--by", "Test", "--why", "yes"], journal = journalFile("Shop Stock Missing", data);
    fault.replay = undefined;
    await run(["record", "design", f, "--by", "Test", "--why", what]);
    const was = fs.readFileSync(journal, "utf8");
    fault.replay = replay;
    const r = await run(approve);
    assert.deepEqual([r.exit, r.text], [2, `Out ${what} v1 was not looked at, so it may have steps that are not built. ${words} Nothing was written.`]);
    assert.equal(fs.readFileSync(journal, "utf8"), was);
    fault.replay = undefined;
    assert.equal((await run(approve)).exit, 0);
  }
});
