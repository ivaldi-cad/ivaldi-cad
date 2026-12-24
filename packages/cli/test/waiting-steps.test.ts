// Step 2.28: a design the screen saves with a step left waiting opens in ivaldi check, cutlist, parts and set, which name the step
// and never call the job done; and a refused output name writes nothing at all. Only the last design here has a solid that is on,
// so until then the solid modeller, which takes a second to start, must not: every time its program is read is counted.
import { after, before, mock, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { buildAround, SCHEMA, sketchTools as T, type Design } from "@gerarden-cad/core";

let modeller = 0;
const { readFileSync } = fs;
mock.method(fs, "readFileSync", ((f: fs.PathOrFileDescriptor, ...rest: unknown[]) => { if (String(f).endsWith("replicad_single.wasm")) modeller++; return (readFileSync as (...a: unknown[]) => unknown)(f, ...rest); }) as typeof fs.readFileSync);
const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-waiting-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { run } = await import("../src/index.ts");
const { start } = await import("@gerarden-cad/server/src/server.ts");
let server: http.Server, port = 0;
before(async () => { server = await start(0); port = (server.address() as AddressInfo).port; });
after(() => { server.close(); fs.rmSync(data, { recursive: true, force: true }); });

type Draft = Omit<Design, "drawn">;
const fresh = (item: string): Draft => ({ schema: SCHEMA, customer: "Shop Stock", job: "Waiting", item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [] });
const king = (item: string): Draft => ({ ...JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../../fixtures/beds/king.design.json"), "utf8")) as Draft, customer: "Shop Stock", job: "Waiting", item, version: "v1" });
/** The screen's Save, as the page sends it: the file it wrote. */
const saved = async (from: Draft, drawn: unknown[]) => {
  const r = await fetch(`http://127.0.0.1:${port}/api/save`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ from, first: true, params: {}, drawn, by: "Test", why: "left waiting" }) });
  const said = await r.json() as { ok: boolean; refusal?: string; saved: string };
  assert.equal(said.ok, true, said.refusal);
  return path.join(data, said.saved);
};
const WHO = ["--by", "Test", "--why", "a change"];
const TRAY = { kind: "plate", name: "Tray", stock: "sheet 16ga", plane: "top", at: [0, 0, 100], w: 12, h: 6 }, LIP = { kind: "flange", name: "Lip", plate: "Tray", edge: "bottom", height: 2, angle: 90, way: "up" };
const { sketch: OUTLINE } = T.rectangle(T.newSketch("Outline", "top", [0, 0, 0]), [0, 0], [6, 4]);
Object.assign(OUTLINE.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 6 }, k7: { size: "l2", value: 4 } });
const push = (name: string) => ({ kind: "extrude", name, sketch: "Outline", distance: 1 });

/** Each command names the lines, gives the data the screen draws its timeline from (packages/app/src/model.ts), and exits 1. */
async function names(file: string, commands: string[][], lines: string[]) {
  const screen = buildAround(JSON.parse(fs.readFileSync(file, "utf8"))).steps.filter((s) => s.state === "waits" || s.state === "broken");
  const block = `\n  NOT FINISHED: ${lines.length === 1 ? "1 step is" : `${lines.length} steps are`} not built.\n${lines.map((l) => `    ${l}\n`).join("")}`;
  for (const [command, ...rest] of commands) {
    const r = await run([command!, file, ...rest]);
    assert.equal(r.exit, 1, `${command}: ${r.text}`);
    assert.deepEqual(r.json.notBuilt, screen, command);
    assert.ok(`${r.text}\n`.includes(block), `${command}: ${r.text}`);
    assert.doesNotMatch(r.text, /every check passes/, command);
  }
}
const READS = [["check"], ["cutlist"], ["parts"]];

test("a design the screen saved with a step left waiting opens by all four commands: each names it in the screen's words and exits 1, and the modeller never starts", async () => {
  await names(await saved(king("King"), [{ ...TRAY, off: true }, LIP]), [...READS, ["set", "foot_h=26", ...WHO]], ['"Lip" waits on Tray, which is turned off.']);
  // A solid whose sketch is off, and a step beside a waiting one that cannot be built at all: that one is named too.
  await names(await saved(fresh("Solid"), [{ ...OUTLINE, off: true }, push("Block"), { kind: "fillet", name: "Corners", into: "Block", edges: { straightAxis: "Z" }, r: 0.25 }]), READS,
    ['"Block" waits on Outline, which is turned off.', '"Corners" waits on Block, which is waiting.']);
  await names(await saved(fresh("Both"), [push("Early"), OUTLINE, { ...TRAY, off: true }, LIP]), READS,
    ['"Early" does not build: "Early" is made from "Outline", but no sketch comes before it in the drawn list.', '"Lip" waits on Tray, which is turned off.']);
  assert.equal(modeller, 0);
});

test("with no step that waits a design is refused as before: one that only cannot be built, and one with a waiting step wrong in itself", async () => {
  const only = await saved(fresh("Early"), [push("Early"), OUTLINE]);
  const wrong = path.join(data, "Wrong v1.json"); // a flange of no height is wrong whatever its plate is, so the screen does not save it either
  fs.writeFileSync(wrong, JSON.stringify({ ...fresh("Wrong"), drawn: [{ ...TRAY, off: true }, { ...LIP, height: 0 }] }));
  for (const [file, words] of [[only, /^"Early" is made from "Outline", which comes after it in the drawn list; put the sketch first\.$/], [wrong, /^"Lip": /], [path.join(data, "None v1.json"), /^There is no file called /]] as const) {
    for (const [command, ...rest] of [...READS, ["set", "x=1", ...WHO]]) {
      const r = await run([command!, file, ...rest]);
      assert.equal(r.exit, 2, `${command}: ${r.text}`);
      assert.match(r.text, words, command);
      assert.deepEqual(Object.keys(r.json), ["ok", "command", "refusal"]);
    }
  }
});

/** Every file under a folder, byte for byte. */
const bytes = (folder: string) => Object.fromEntries((fs.readdirSync(folder, { recursive: true }) as string[]).sort().flatMap((f) => { const at = path.join(folder, f); return fs.statSync(at).isFile() ? [[f, fs.readFileSync(at, "base64")]] : []; }));

test("a refused output name writes nothing at all: an old version nobody recorded stays out of the job record, which is the same byte for byte", async () => {
  const one = await run(["new", "bed.picket@1", "--param", "size=king", "--param", "finish=gold-satin", "--customer", "Shop Stock", "--job", "Refused names", "--item", "Bed", ...WHO]);
  assert.equal(one.exit, 0, one.text);
  const file = one.json.file as string, folder = path.dirname(file), outside = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-outside-"));
  // v2 was written by a save that could not reach the job record, and stands beside every name tried here.
  for (const at of [folder, outside]) fs.writeFileSync(path.join(at, "Bed v2.json"), JSON.stringify({ ...one.json.design as Design, version: "v2", qty: 2 }));
  const journal = path.join(data, "journal", "Shop Stock Refused names.jsonl"), record = fs.readFileSync(journal), all = [bytes(data), bytes(outside)];
  const set = ["set", file, "foot_h=26", ...WHO], override = ["override", file, "add", "slat.2", "--move", "0,1,0", ...WHO], plate = ["plate", file, "add", "Pad", "stock=sheet 11ga", "at=0,0,100", "w=4", "h=4", ...WHO];
  for (const command of [set, override, plate]) {
    for (const [out, words, more, exit = 2] of [
      [path.join(folder, "Next.txt"), /a design is written as a \.json file/, []],
      [path.join(outside, "Next.json"), /is outside the folders a design may be written in/, []],
      [path.join(folder, "Bed v2.json"), /already exists\. A version is never written over/, []],
      [path.join(folder, "Next.json"), /Bed v2 is already there as a different design, in ".*Bed v2\.json"/, ["--version", "v2"]],
      [path.join(folder, `${"n".repeat(300)}.json`), /name too long/, [], 1], // refused by the disk, not by Ivaldi
    ] as const) {
      const r = await run([...command, "--out", out, ...more]), what = `${command[0]} ${path.basename(out)}`;
      assert.equal(r.exit, exit, `${what}: ${r.text}`);
      assert.match(r.text, words, what);
      assert.ok(fs.readFileSync(journal).equals(record), `${what} changed the job record`);
      assert.deepEqual([bytes(data), bytes(outside)], all, what);
    }
  }
  // A name that is taken as it should be: v2 goes in the record before v3 is made, as it did (E22).
  const good = await run(set);
  assert.equal(good.exit, 0, good.text);
  const kept = fs.readFileSync(journal, "utf8");
  assert.ok(kept.startsWith(record.toString()));
  assert.deepEqual(kept.slice(record.length).trim().split("\n").map((l) => { const e = JSON.parse(l) as { kind: string; version: string }; return `${e.kind} ${e.version}`; }), ["design v2", "design v3", "check v3"]);
  fs.rmSync(outside, { recursive: true });
  // The count above is a real one: a design with a solid that is on does start the modeller.
  assert.equal(modeller, 0);
  assert.equal((await run(["check", await saved(fresh("Block"), [{ ...OUTLINE, at: [0, 0, 1] }, push("Block")])])).exit, 0);
  assert.equal(modeller, 1);
});
