// Step 2.28: nothing goes out of a design with a step that is not built, also when only the solid modeller knows it: no shop
// files, no price, no picture and no approval. Every way there is (the command, the tool, the screen's own request) refuses it in
// the same words, with exit code 2, and leaves the data folder and the job record byte for byte as they were.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { SCHEMA, sketchTools as T } from "@gerarden-cad/core";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-doors-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { run } = await import("../src/index.ts");
const { start } = await import("@gerarden-cad/server/src/server.ts");
let server: http.Server, port = 0;
after(() => { server.close(); fs.rmSync(data, { recursive: true, force: true }); });

const PLATE = { kind: "plate", name: "Foot", stock: "sheet 16ga", plane: "top", at: [0, 0, 0.0598], w: 48, h: 48 };
const square = (name: string, x: number) => {
  const { sketch } = T.rectangle(T.newSketch(name, "top", [0, 0, 0.0598]), [x, 0], [x + 3, 3]);
  Object.assign(sketch.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 3 }, k7: { size: "l2", value: 3 } });
  return sketch;
};
const drill = (x: number) => {
  const { sketch } = T.circle(T.newSketch("Centre", "top", [0, 0, 0.0598]), [x, 1.5], [x + 0.25, 1.5]);
  sketch.locks = { k1: { fixed: "p1" }, k2: { size: "o1", value: 0.5 } };
  return [sketch, { kind: "hole", name: "Drill", sketch: "Centre", into: "Block", depth: "through" }];
};
const BLOCK = [square("End", 0), { kind: "extrude", name: "Block", sketch: "End", distance: 1, way: "toward" }];
const JOIN = [square("Far", 40), { kind: "extrude", name: "Join", sketch: "Far", distance: 1, way: "toward", op: "join", into: "Block" }];
const call = async (at: string, body: object) => {
  const r = await fetch(`http://127.0.0.1:${port}/api/${at}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, ...await r.json() as { ok: boolean; refusal?: string; saved: string } };
};
/** Saved from the screen, which keeps a design with a step that is not built. */
const saved = async (item: string, drawn: unknown[]) => {
  const r = await call("save", { from: { schema: SCHEMA, customer: "Shop Stock", job: "Doors", item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [] }, first: true, params: {}, drawn, by: "Test", why: "kept" });
  assert.equal(r.ok, true, r.refusal);
  return { place: r.saved, file: path.join(data, r.saved) };
};
/** Everything under the data folder: each folder by name, each file byte for byte. */
const whole = () => Object.fromEntries((fs.readdirSync(data, { recursive: true }) as string[]).sort().map((f) => { const at = path.join(data, f); return [f, fs.statSync(at).isFile() ? fs.readFileSync(at, "base64") : "folder"]; }));
const WHO = ["--by", "Test", "--why", "let it out"], OUT = path.join(data, "out"), PICTURE = ["--view", "front", "--width", "64", "--samples", "1", "--out", OUT];
const DOORS = (file: string) => [["shop", file, "--drawn", "Test", "--out", OUT], ["price", file], ["render", file, ...PICTURE], ["record", "approval", file, ...WHO]];
const TOOLS = (file: string) => [["shop-files.ts", file, "--drawn", "Test", "--out", OUT], ["price.ts", file], ["render.ts", file, ...PICTURE], ["record.ts", "approval", file, ...WHO]];
const FAR = "Step 2 (extrude): the new shape does not touch the part along a face, so they cannot be one part. Move one until they meet or overlap.";
const MISS = "Step 2 (drill): circle o1 does not cut the target part. Check its centre, sketch plane, and depth.";

let good = "", fine = "", stuck = { place: "", file: "" }, missed = "";
// Saved first, all of them: a shop run by command holds this program up for longer than an idle request to the server lives.
before(async () => {
  server = await start(0);
  port = (server.address() as AddressInfo).port;
  good = (await saved("Good", [PLATE])).file;
  fine = (await saved("Fine", [PLATE, ...BLOCK, JOIN[0], { ...JOIN[1], off: true }, ...drill(1)])).file; // a step turned off on purpose holds nothing back
  stuck = await saved("Stuck", [PLATE, ...BLOCK, ...JOIN, ...drill(1)]);
  missed = (await saved("Missed", [PLATE, ...BLOCK, ...drill(20)])).file;
});

test("a design with a step only the modeller knows is not built goes out of no door: each names the steps and why, writes nothing, exit 2", { timeout: 240000 }, async (t) => {
  const words = `Stuck v1 is not finished: 2 steps are not built. Nothing was written.\n    "Join" does not build: ${FAR}\n    "Drill" waits on Join, which is broken: ${FAR}`;
  const door = (name: string, said: () => unknown, want: unknown) => t.test(name, async () => {
    const was = whole();
    const r = await said();
    assert.deepEqual(whole(), was, "it wrote something");
    assert.deepEqual(r, want);
  });
  for (const at of ["shop", "render"]) await door(`the screen's /api/${at}`, async () => { const { status, ok, refusal } = await call(at, { saved: stuck.place, view: "front", by: "Test", why: "let it out" }); return { status, ok, refusal }; }, { status: 400, ok: false, refusal: words });
  const command = async (args: string[]) => { const { exit, text } = await run(args); return { exit, text }; };
  for (const args of DOORS(stuck.file)) await door(`ivaldi ${args[0]}`, () => command(args), { exit: 2, text: words });
  await door("ivaldi shop, with a good piece before it", () => command(["shop", good, stuck.file, "--drawn", "Test", "--out", OUT]), { exit: 2, text: words });
  for (const [tool, ...rest] of TOOLS(stuck.file)) await door(`tools/${tool}`, () => { const r = spawnSync(process.execPath, [path.join(ROOT, "tools", tool!), ...rest], { encoding: "utf8", cwd: ROOT, env: process.env }); return { exit: r.status, said: r.stderr.trim(), out: r.stdout }; }, { exit: 2, said: words, out: "" });
  // A step that is broken with nothing after it is not built either.
  for (const args of DOORS(missed)) await door(`ivaldi ${args[0]}, one broken step`, () => command(args), { exit: 2, text: `Missed v1 is not finished: 1 step is not built. Nothing was written.\n    "Drill" does not build: ${MISS}` });
});

test("a design whose steps are all built goes out as it did, and what happened to an unfinished one is still kept in its record", { timeout: 240000 }, async () => {
  assert.equal((await run(["record", "approval", fine, ...WHO])).exit, 0);
  const shop = await run(["shop", fine, "--drawn", "Test", "--out", OUT]);
  assert.equal(shop.exit, 0, shop.text);
  assert.match(shop.text, /Fine v1: 1 solid is not in the views of the whole piece, the saw list, the cover picture or the customer's approval set yet: Block\./);
  for (const kind of ["design", "correction", "customer-change"]) assert.equal((await run(["record", kind, stuck.file, ...WHO])).exit, 0, kind);
});
