// Step 2.37: a modeller that stops halfway leaves that design not checked, in the words used before, the program running, and
// the next question answered by a fresh thread. The failures are made up inside the real thread (modeller-faulty.ts).
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import { buildAround, SCHEMA, sketchTools as T, solidsNotChecked, solidsWith, type Design } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-modeller-faults-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { start } = await import("../src/server.ts");
const { onlyIfBuilt, solidsOf } = await import("../src/solids.ts");
const { inLine, MODELLER } = await import("../src/modeller.ts");
const { history } = await import("../src/journal.ts");
MODELLER.thread = new URL("./modeller-faulty.ts", import.meta.url);
MODELLER.always = true; // what is asked here goes to the thread, as a page's question does
let server: http.Server;
before(async () => { server = await start(0); });
after(() => { server.close(); fs.rmSync(data, { recursive: true, force: true }); });

const { sketch } = T.rectangle(T.newSketch("S", "top", [0, 0, 0]), [0, 0], [4, 3]);
Object.assign(sketch.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 4 }, k7: { size: "l2", value: 3 } });
const design = { schema: SCHEMA, customer: "Shop Stock", job: "Modeller", item: "Block", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [sketch, { kind: "extrude", name: "Block", sketch: "S", distance: 2, way: "toward" }] } as unknown as Design;
const notChecked = () => solidsNotChecked(solidsWith(buildAround(design).parts)).why;
const threads = () => fs.readFileSync(path.join(data, "threads"), "utf8").trim().split("\n");

// First, while there is no thread yet.
test("a thread that cannot be made fails the question that met it, and the next one starts a fresh thread", { timeout: 60_000 }, async () => {
  const real = MODELLER.thread;
  MODELLER.thread = new URL("https://not-a-thread.invalid/"); // the Worker constructor throws
  try { await assert.rejects(solidsOf({ design }), { code: "ERR_INVALID_URL_SCHEME" }); } finally { MODELLER.thread = real; }
  assert.equal((await solidsOf({ design })).solids.length, 1);
  assert.deepEqual(inLine(), { going: 0, waiting: 0, threads: 1 });
});

for (const [how, what, said, seconds] of [
  ["killed", "is killed in the middle", "it stopped before it answered", 120],
  ["throws", "throws", "made up failure", 120],
  ["hangs", "never answers", "it took more than 3 s, so it was stopped", 3],
] as const) {
  test(`a modeller that ${what} leaves the design not checked, and the next question gets a fresh one`, { timeout: 200_000 }, async () => {
    const good = await solidsOf({ design });
    assert.deepEqual(notChecked(), {});
    const was = threads().at(-1);
    fs.writeFileSync(path.join(data, "fault"), how);
    MODELLER.seconds = seconds;
    const r = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/save`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ from: { ...design, job: how, drawn: undefined }, drawn: design.drawn, first: true, params: {}, by: "Test", why: "Saved meanwhile" }) });
    assert.match((await r.json() as { text: string }).text, /NOT ALL CHECKED: /, "a save says so too, whatever an older look found");
    const check = history(`Shop Stock ${how}`).find((e) => e.kind === "check")!.data as { result: string; notChecked: string[] };
    assert.deepEqual([check.result, check.notChecked], ["incomplete", ["Block"]], "and so does the job record");
    await assert.rejects(solidsOf({ design }), { name: "Error", message: said });
    assert.deepEqual(notChecked(), { Block: "the solid modeller has not looked at it" }, "what an earlier look found does not stand");
    await assert.rejects(onlyIfBuilt(design), { message: `Block v1 was not looked at, so it may have steps that are not built. The solid modeller failed, so no solid is checked: ${said}. Nothing was written.` });
    fs.rmSync(path.join(data, "fault"));
    MODELLER.seconds = 120; // CAD: seconds, as it is
    assert.deepEqual(await solidsOf({ design }), good);
    assert.deepEqual(notChecked(), {});
    assert.notEqual(threads().at(-1), was, "a fresh thread");
  });
}
