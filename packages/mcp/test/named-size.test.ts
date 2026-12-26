// Step 2.34: a named size added, changed, renamed and taken out by command, through the connector and by the save the
// screen's Sizes table sends: the same files, parts, weight and cut list. What cannot be is refused in words by both,
// and nothing is written. Each way works in a data folder of its own with the Drive backup off.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { deleteSize, renameSize, SCHEMA, sketchTools as T, typedSize, type Design, type DrawnSketch, type SketchLock } from "@gerarden-cad/core";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-named-size-"));
process.env.IVALDI_DATA = root;
process.env.IVALDI_BACKUP = "off";
const { run } = await import("@gerarden-cad/cli");
const { createServer } = await import("../src/index.ts");
const { start } = await import("../../server/src/server.ts");

type Answer = { isError?: boolean; content: { text: string }[]; structuredContent?: any };
const client = new Client({ name: "ivaldi-test", version: "0.0.0" });
let server: http.Server;
before(async () => {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer({ internal: false }).connect(a);
  await client.connect(b);
  server = await start(0);
});
after(async () => { await client.close(); server.close(); fs.rmSync(root, { recursive: true, force: true }); });

const WHY = "Step check", ARGS = ["--by", "Command", "--why", WHY];
const tool = async (args: Record<string, unknown>) => (await client.callTool({ name: "ivaldi_size", arguments: args })) as unknown as Answer;

/** Every file in a data folder with what is in it. */
const everything = (dir: string): Record<string, string> => Object.fromEntries((fs.readdirSync(dir, { recursive: true, withFileTypes: true }) as fs.Dirent[])
  .filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name)).sort().map((f) => [path.relative(dir, f), fs.readFileSync(f, "utf8")]));
/** A design written by hand as v1, in the folder its versions go to. */
function written(dir: string, item: string, drawn: unknown[], sizes: unknown[], more: object = {}): string {
  const folder = path.join(dir, "designs", "Shop Stock", "Sizes");
  fs.mkdirSync(folder, { recursive: true });
  const file = path.join(folder, `${item} v1.json`);
  fs.writeFileSync(file, `${JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Sizes", item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn, sizes, ...more }, null, 2)}\n`);
  return file;
}
const read = (file: string) => JSON.parse(fs.readFileSync(file, "utf8")) as Design;

const PANEL = { kind: "plate", name: "Panel", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: "W", h: 4, r: 0, holes: [{ x: 2, y: 2, d: 0.5 }, { x: "2 + W/4", y: 2, d: 0.5 }], slots: [] };
const SHELF = { kind: "plate", name: "Shelf", stock: "sheet 11ga", plane: "front", at: [0, 9, 0], w: "W - 4", h: 3, r: 0, holes: [], slots: [] };
const RAIL = { kind: "member", name: "Rail", stock: "tube 2x2 11ga", from: [0, 5, 10], to: ["W - 2", 5, 10] };

/** What the table on screen does with each edit (packages/app/src/sizes.tsx), and the save it then sends (save.ts). */
async function byScreen(file: string, edit: (d: Design) => Design): Promise<string> {
  const from = read(file), next = edit(from), differs = (k: "drawn" | "sizes") => JSON.stringify(next[k]) !== JSON.stringify(from[k]);
  const params = Object.fromEntries(Object.entries(next.params).filter(([k, v]) => from.params[k] !== v));
  const r = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/save`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ from, params, ...(differs("drawn") ? { drawn: next.drawn } : {}), ...(differs("sizes") ? { sizes: next.sizes } : {}), by: "Screen", why: WHY }),
  });
  const o = await r.json() as { ok: boolean; refusal?: string; saved: string };
  assert.equal(o.ok, true, o.refusal);
  return path.join(process.env.IVALDI_DATA!, o.saved);
}
async function byCommand(argv: string[]): Promise<string> {
  const r = await run(["size", ...argv, ...ARGS]);
  assert.equal(r.json.ok, true, r.text);
  return r.json.file as string;
}
async function byConnector(args: Record<string, unknown>): Promise<string> {
  const r = await tool({ ...args, by: "Connector", why: WHY });
  assert.equal(r.structuredContent?.ok, true, r.content[0]!.text);
  return r.structuredContent.file as string;
}
const patch = (name: string, to: object) => (d: Design): Design => ({ ...d, sizes: d.sizes!.map((s) => (s.name === name ? { ...s, ...to } : s)) });

/** The same edits each of the three ways. span: what the size is after it, where the parts are looked at. */
const EDITS: { words: string[]; args: Record<string, unknown>; screen: (d: Design) => Design; span?: 24 | 30 }[] = [
  { words: ["change", "w", "value=30"], args: { action: "change", name: "W", params: { value: 30 } }, screen: patch("W", { value: 30 }), span: 30 },
  { words: ["change", "W", "name=span"], args: { action: "change", name: "W", params: { name: "span" } }, screen: (d) => renameSize(d, "W", "span") },
  { words: ["add", "inner", "value=span - 2 * 2 1/2", "note=Between the legs"], args: { action: "add", name: "inner", params: { note: "Between the legs", value: "span - 2 * 2 1/2" } },
    screen: (d) => patch("inner", { note: "Between the legs" })({ ...d, sizes: [...d.sizes!, { name: "inner", value: typedSize("span - 2 * 2 1/2") }] }) },
  { words: ["change", "inner", "value=12-1/2"], args: { action: "change", name: "inner", params: { value: "12-1/2" } }, screen: patch("inner", { value: 12.5 }) },
  { words: ["remove", "Inner"], args: { action: "remove", name: "Inner" }, screen: (d) => deleteSize(d, "inner") },
  { words: ["change", "span", "value=24"], args: { action: "change", name: "span", params: { value: "24" } }, screen: patch("span", { value: 24 }), span: 24 },
];
// By hand, in 11 ga (0.1196 in) and steel at 0.2836 lb a cubic inch: the panel W x 4 less two 1/2 in holes, the shelf W - 4 x 3
// and the tube W - 2 long.
const POUNDS = { 24: 3.24286 + 2.03511 + 5.61268, 30: 4.05691 + 2.64565 + 7.14341 };

test("Part of E16: a named size two plates, a hole and a member use, by command, by the connector and by the screen's save: the same files, parts, weight and cut list", async () => {
  const ways: Record<string, (file: string, e: (typeof EDITS)[number]) => Promise<string>> = {
    command: (file, e) => byCommand([file, ...e.words]),
    connector: (file, e) => byConnector({ design: file, ...e.args }),
    screen: (file, e) => byScreen(file, e.screen),
  };
  const made: Record<string, { files: Record<string, string>; built: unknown[] }> = {};
  for (const [way, edit] of Object.entries(ways)) {
    const dir = process.env.IVALDI_DATA = path.join(root, way);
    const built: unknown[] = [];
    let file = written(dir, "Table", [PANEL, SHELF, RAIL], [{ name: "W", value: 24 }]);
    for (const e of EDITS) {
      file = await edit(file, e);
      if (!e.span) continue;
      const parts = (await run(["parts", file])).json, cuts = (await run(["cutlist", file])).json.cutList as { laser: { sizeText: string }[]; steel: { lengthText: string }[]; weightLb: number };
      assert.deepEqual([cuts.laser.map((r) => r.sizeText), cuts.steel.map((r) => r.lengthText)], [[`${e.span} x 4`, `${e.span - 4} x 3`], [`${e.span - 2}`]], way);
      assert.ok(Math.abs(cuts.weightLb - POUNDS[e.span]) < 3e-5, `${way}, ${e.span}: ${cuts.weightLb} lb`);
      built.push({ parts: parts.parts, weight: parts.weightLb, cuts });
    }
    const last = read(file);
    assert.deepEqual([last.version, last.sizes, last.drawn!.map((s) => (s as { w?: unknown }).w)], ["v7", [{ name: "span", value: 24 }], ["span", "span - 4", undefined]], way);
    // Time and who are the only things that may differ, the seal each line of the record puts on the line before it, which has both, where each folder is, and the mark of the folder in the name of its record.
    const plain = (s: string) => s.replaceAll(JSON.stringify(dir).slice(1, -1), "DATA").replace(/"at":"[^"]*"/g, '"at":""').replace(/"by":"[^"]*"/g, '"by":""').replace(/"prev":"[^"]*"/g, '"prev":""');
    made[way] = { files: Object.fromEntries(Object.entries(everything(dir)).map(([f, s]) => [f.replace(/~[0-9a-f]{16}(?=\.jsonl$)/, ""), plain(s)])), built };
  }
  assert.equal(Object.keys(made.screen!.files).filter((f) => f.startsWith("designs")).length, 1 + EDITS.length, "v1 and a version for each edit");
  for (const way of ["command", "connector"]) assert.deepEqual(made[way], made.screen, `${way} against the screen`);
});

/** Refused in the same words by command and by the connector, with nothing written anywhere. */
async function refused(file: string, words: string[], args: Record<string, unknown>, says: RegExp): Promise<void> {
  const dir = process.env.IVALDI_DATA!, was = everything(dir);
  const typed = await run(["size", file, ...words, ...ARGS]);
  assert.equal(typed.exit, 2, `${words.join(" ")}: ${typed.text}`);
  assert.match(typed.text, says, words.join(" "));
  const asked = await tool({ design: file, ...args, by: "Connector", why: WHY });
  assert.equal(asked.isError, true, asked.content[0]!.text);
  assert.equal(asked.content[0]!.text, typed.text, "the connector says the same");
  assert.deepEqual(everything(dir), was, `${words.join(" ")} was refused and still wrote`);
}
const change = (name: string, params: object) => ({ action: "change", name, params });
const add = (name: string, params: object) => ({ action: "add", name, params });

test("Part of E16, E37 and E40: what cannot be is refused in words by command and by the connector, and nothing is written", async () => {
  const dir = process.env.IVALDI_DATA = path.join(root, "refused");
  const f = written(dir, "Table", [PANEL, SHELF, RAIL, { kind: "flange", name: "Lip", plate: "Shelf", edge: "bottom", height: "lip", angle: 90, way: "up", off: true }],
    [{ name: "W", value: 24 }, { name: "deck", value: "W / 2" }, { name: "leg", value: 2 }, { name: "lip", value: 1 }]);
  // A size that is not there: the nearest names first.
  await refused(f, ["change", "dekc", "value=3"], change("dekc", { value: 3 }), /^There is no named size "dekc"\. The named sizes, nearest first: deck, leg, .*Nothing was written\.$/);
  await refused(f, ["remove", "legs"], { action: "remove", name: "legs" }, /There is no named size "legs"\. The named sizes, nearest first: leg, /);
  // A name used already, in any case, and names that are no good.
  await refused(f, ["add", "Deck", "value=3"], add("Deck", { value: 3 }), /"Deck" is used twice.*Nothing was written/);
  await refused(f, ["change", "leg", "name=w"], change("leg", { name: "w" }), /The name "w?W?" is used twice.*Nothing was written/);
  for (const bad of ["2x", "top w", "Größe", "a".repeat(33), "leg ", 'a"b', "a/b", "<b>"]) {
    await refused(f, ["add", bad, "value=3"], add(bad, { value: 3 }), /needs a name of letters, digits and underscores, starting with a letter, 32 characters at most.*Nothing was written/);
    await refused(f, ["change", "leg", `name=${bad}`], change("leg", { name: bad }), /needs a name of letters, digits and underscores.*Nothing was written/);
  }
  // A ring, and a name that is not there.
  await refused(f, ["change", "W", "value=deck * 2"], change("W", { value: "deck * 2" }), /W uses deck, and deck uses W, so neither has a value\. Nothing was written/);
  await refused(f, ["change", "leg", "value=leg + 1"], change("leg", { value: "leg + 1" }), /^leg uses itself in its own formula, so it has no value\. Nothing was written\.$/);
  await refused(f, ["add", "gap", "value=GAP / 2"], add("gap", { value: "GAP / 2" }), /^gap uses itself in its own formula, so it has no value\. Nothing was written\.$/);
  const ring = written(dir, "Ring", [PANEL], [{ name: "W", value: 24 }, { name: "deck", value: "W / 2" }, { name: "leg", value: "deck / 6" }]);
  await refused(ring, ["change", "W", "value=leg * 12"], change("W", { value: "leg * 12" }), /^W uses leg, leg uses deck, and deck uses W, so none of them has a value\. Nothing was written\.$/);
  await refused(f, ["add", "gap", "value=dekc / 2"], add("gap", { value: "dekc / 2" }), /size gap: "dekc" is not a named size or a setting\. The named sizes are W, deck, leg, lip, gap\. Nothing was written/);
  // A value that is no size (E40).
  await refused(f, ["change", "leg", "value="], change("leg", { value: "" }), /value= is empty/);
  await refused(f, ["change", "leg", "value=0.0000001"], change("leg", { value: "0.0000001" }), /too many decimal places/);
  await refused(f, ["change", "leg", "value=1/0"], change("leg", { value: "1/0" }), /zero|not a size/);
  await refused(f, ["change", "leg", "value=abc"], change("leg", { value: "abc" }), /"abc" is not a named size/);
  await refused(f, ["change", "leg", "value=2 *"], change("leg", { value: "2 *" }), /was expected/);
  // A value that breaks a part: the part and the reason.
  for (const [value, why] of [["0", /"Panel": the width and height must be sizes above 0/], ["-1", /"Panel": the width and height must be sizes above 0/],
    ["100000", /"Panel": at 100000 x 4 it will not fit the largest sheet/], ["2", /"Panel": hole 1 at 2, 2 runs off the plate/]] as const) {
    await refused(f, ["change", "W", `value=${value}`], change("W", { value }), new RegExp(`${why.source}.*Named sizes in use: .*Nothing was written\\.$`));
  }
  // A size in use, also by a flange that is switched off.
  await refused(f, ["remove", "W"], { action: "remove", name: "W" }, /^W is used by size deck, Panel w, Panel hole 2 x, Shelf w, Rail to; change those first\. Nothing was written\.$/);
  await refused(f, ["remove", "lip"], { action: "remove", name: "lip" }, /^lip is used by Lip height; change those first\. Nothing was written\.$/);
  // Words that say what to type.
  await refused(f, ["add", "gap"], add("gap", {}), /Give value= for a new size, such as value=24/);
  await refused(f, ["change", "leg"], change("leg", {}), /Say what to change, as name=value/);
  await refused(f, ["change", "leg", "value=2"], change("leg", { value: 2 }), /Nothing changes: .*the named sizes are the same/);
  const typedOnly = async (words: string[], says: RegExp) => { const r = await run(["size", f, ...words, ...ARGS]); assert.equal(r.exit, 2, r.text); assert.match(r.text, says); };
  await typedOnly(["add", "gap=3"], /Name the size after add: "gap=3" reads as a setting/);
  await typedOnly(["change", "value=3"], /Name the size after change: "value=3" reads as a setting/);
  await typedOnly(["change", "leg", "3"], /"3" is not a setting\. Type name=value, such as value=24/);
  await typedOnly(["change", "leg", "w=3"], /takes value= and note=.*not w=/);
  await typedOnly(["add", "gap", "value=3", "name=hole"], /not name=/);
  await typedOnly(["off", "leg"], /Say what to do: list, add, change or remove/);
  assert.match((await run(["size", f, "change", "leg", "value=3"])).text, /Say who and why/);
  // A setting of the template is not a named size, and one a size breaks is refused in the template's words.
  const table = written(dir, "Coffee", [], [{ name: "span", value: 48 }], { template: "table.leg@1", params: { L: "span" } });
  await refused(table, ["add", "L", "value=3"], add("L", { value: 3 }), /"L" is a setting of the template already.*Nothing was written/);
  // Also one the design leaves at its default, in any case of letters, and by a new name for a size it has.
  const left = written(dir, "Side", [], [], { template: "table.leg@1", params: { L: 48 } });
  await refused(left, ["add", "D", "value=30"], add("D", { value: 30 }), /^"D" is a setting of the template already, so it cannot be a named size too\. Nothing was written\.$/);
  await refused(table, ["add", "l", "value=30"], add("l", { value: 30 }), /^"l" is a setting of the template already/);
  await refused(table, ["change", "span", "name=H"], change("span", { name: "H" }), /^"H" is a setting of the template already/);
  assert.deepEqual(read(await byCommand([left, "add", "deck", "value=30"])).sizes, [{ name: "deck", value: 30 }]);
  // A design that holds such a size already, made on the screen, opens, and the size can be changed, renamed out of it or removed.
  const holds = written(dir, "Held", [], [{ name: "D", value: 30 }], { template: "table.leg@1", params: { L: 48 } });
  assert.match((await run(["size", holds, "list"])).text, /D +30 +not used/);
  for (const [words, sizes] of [[["change", "D", "value=31"], [{ name: "D", value: 31 }]], [["change", "D", "name=deck"], [{ name: "deck", value: 30 }]], [["remove", "D"], []]] as const) {
    assert.deepEqual(read(await byCommand([holds, ...words])).sizes ?? [], sizes, words.join(" "));
  }
  await refused(table, ["remove", "span"], { action: "remove", name: "span" }, /span is used by setting L; change those first/);
  await refused(table, ["change", "span", "value=1"], change("span", { value: 1 }), /^L is the long side.*only 1" long.*Nothing was written\.$/);
  // A rename reaches the setting.
  const renamed = read(await byCommand([table, "change", "span", "name=reach"]));
  assert.deepEqual([renamed.params, renamed.sizes], [{ L: "reach" }, [{ name: "reach", value: 48 }]]);
});

const rect = (name: string, w: number, h: number, y = 0): DrawnSketch => {
  const sk = T.rectangle(T.newSketch(name, "front", [0, y, 0]), [0, 0], [w, h]).sketch;
  ([{ fixed: "p1" }, { size: "l1", value: w }, { size: "l2", value: h }] as SketchLock[]).forEach((k, i) => { sk.locks![`k${5 + i}`] = k; });
  return sk;
};

test("Part of E40: a value the solid modeller cannot build names the step and why, and nothing is written; one it can build changes the solid", async () => {
  const dir = process.env.IVALDI_DATA = path.join(root, "solids");
  const block = (name: string, sketch: string, distance: unknown) => ({ kind: "extrude", name, sketch, distance, way: "away" });
  // Pad starts where a 2 in thick Block ends, so they join only while T reaches it.
  const drawn = [rect("S", 6, 4), block("Block", "S", "T"), rect("S2", 6, 4, 2), block("Pad", "S2", 1), { kind: "combine", name: "Union", into: "Block", tool: "Pad", op: "join" }];
  const f = written(dir, "Blocks", drawn, [{ name: "T", value: 2 }]);
  await refused(f, ["change", "T", "value=1"], change("T", { value: 1 }), /With this change "Union" would no longer build: .*Nothing was written\.$/);
  const thicker = (await run(["parts", await byCommand([f, "change", "T", "value=2 1/2"])])).json;
  const was = (await run(["parts", f])).json;
  // 6 x 4 x 3 before and 6 x 4 x 3 after: the pad still ends at 3 in, and the block now reaches half way into it.
  assert.ok(Math.abs((thicker.weightLb as number) - (was.weightLb as number)) < 1e-6);
  assert.ok(Math.abs((was.weightLb as number) - 72 * 0.2836) < 1e-3, `${String(was.weightLb)}`);
  // The look is at the sketches as they will be saved: S is drawn 6 wide with 3 typed, so in the saved design Tool stands clear of Block.
  const at = (name: string, x: number, y: number, w: number, h: number, typed = w): DrawnSketch => {
    const sk = T.rectangle(T.newSketch(name, "top", [x, y, 0]), [0, 0], [w, h]).sketch;
    Object.assign(sk.locks!, { k5: { fixed: "p1" }, k6: { size: "l1", value: typed }, k7: { size: "l2", value: h } });
    return sk;
  };
  const pocket = written(dir, "Pocket", [at("S", 0, 0, 6, 4, 3), block("Block", "S", "T"), at("S2", 4, 2, 2, 2), block("Tool", "S2", 1), { kind: "combine", name: "Pocket", into: "Block", tool: "Tool", op: "cut" }], [{ name: "T", value: 3 }]);
  await refused(pocket, ["change", "T", "value=2.5"], change("T", { value: 2.5 }), /With this change "Pocket" would no longer build: .*Nothing was written\.$/);
  // A step that did not build before stops no other size, and the right size puts it right.
  const bad = written(dir, "Apart", drawn, [{ name: "T", value: 1 }, { name: "gap", value: 1 }]);
  const right = await byCommand([await byCommand([bad, "change", "gap", "value=2"]), "change", "T", "value=2"]);
  assert.equal((await run(["parts", right])).json.weightLb, was.weightLb);
});

test("a sketch a plate is made from is worked out again before the save, and what is pulled from it follows the size", async () => {
  const dir = process.env.IVALDI_DATA = path.join(root, "sketch");
  // Drawn 6 wide, with 7 typed: the save must draw it at 7.
  const sk = rect("Outline", 6, 4);
  sk.locks!.k6!.value = 7;
  const f = written(dir, "Drawn", [sk, { kind: "plate", name: "Cover", stock: "sheet 11ga", sketch: "Outline" }, rect("S", 6, 4), { kind: "extrude", name: "Block", sketch: "S", distance: "T", way: "toward" }], [{ name: "T", value: 1 }]);
  const next = await byCommand([f, "change", "T", "value=2"]), now = read(next).drawn![0] as DrawnSketch;
  const [a, b] = (now.items.l1 as { line: [string, string] }).line.map((p) => now.points[p]!);
  assert.ok(Math.abs(Math.hypot(b![0] - a![0], b![1] - a![1]) - 7) < 1e-6, "drawn at the 7 typed");
  assert.match((await run(["cutlist", next])).text, /7 x 4/);
  const pulled = (await run(["parts", next])).json.weightLb as number;
  assert.ok(Math.abs(pulled - (28 * 0.1196 + 48) * 0.2836) < 1e-3, `the block is 2 thick: ${pulled}`);
  // A name inside a sketch's own size does not work yet, on screen or here (step 9.12): it is refused in words, not passed by.
  const named = structuredClone(rect("Outline", 6, 4)) as unknown as { locks: Record<string, { value: unknown }> };
  named.locks.k6!.value = "T";
  const g = written(dir, "Named", [named, { kind: "plate", name: "Cover", stock: "sheet 11ga", sketch: "Outline" }], [{ name: "T", value: 6 }]);
  await refused(g, ["change", "T", "value=7"], change("T", { value: 7 }), /"Outline": lock k6 \(size\) needs a value/);
});

test("the list says each named size, what it comes to and what uses it, the same by command and by the connector", async () => {
  const dir = process.env.IVALDI_DATA = path.join(root, "list");
  const f = written(dir, "Table", [PANEL, RAIL], [{ name: "W", value: 24.5 }, { name: "deck", value: "W / 2", note: "Half" }]), was = everything(dir);
  const typed = await run(["size", f, "list"]);
  assert.equal(typed.exit, 0, typed.text);
  assert.equal(typed.text, ["  W     24-1/2  used by size deck, Panel w, Panel hole 2 x, Rail to", "  deck  W / 2 = 12-1/4  not used (Half)"].join("\n"));
  assert.deepEqual(typed.json.sizes, [{ name: "W", value: 24.5, comes: 24.5, usedBy: ["size deck", "Panel w", "Panel hole 2 x", "Rail to"] }, { name: "deck", value: "W / 2", note: "Half", comes: 12.25, usedBy: [] }]);
  const asked = await tool({ design: f, action: "list" });
  assert.equal(asked.content[0]!.text, typed.text);
  assert.deepEqual(asked.structuredContent.sizes, typed.json.sizes);
  assert.deepEqual(everything(dir), was, "listing writes nothing");
  assert.match((await run(["size", written(dir, "None", [{ ...PANEL, w: 24, holes: [] }], []), "list"])).text, /no named sizes/);
  // A switched off flange that names a size that is gone: the list says so, and still says what the others come to and what uses them.
  const lost = await run(["size", written(dir, "Lost", [PANEL, { kind: "flange", name: "Lip", plate: "Panel", edge: "bottom", height: "lip", angle: 90, way: "up", off: true }], [{ name: "W", value: 24 }, { name: "deck", value: "W / 2" }]), "list"]);
  assert.equal(lost.text, ["  W     24  used by size deck, Panel w, Panel hole 2 x", "  deck  W / 2 = 12  not used", 'Lip height: "lip" is not a named size or a setting. The named sizes are W, deck.'].join("\n"));
});
