// C5: two 9 cubic inch boxes sharing 4.5 cubic inches.
import { test, before, after, type TestContext } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { SCHEMA, sketchTools as T, canMove, v, walk, type Design } from "@gerarden-cad/core";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getOC, Solid } from "replicad";
import { initKernel } from "@gerarden-cad/brep";
import type { SolidOut } from "../src/solids.ts";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-combine-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { start } = await import("../src/server.ts");
const { MODELLER } = await import("../src/modeller.ts");
// A kernel failure faked in this program does not reach the thread the server's modeller runs on (step 2.37), so the two
// tests that fake one have the design looked at here.
async function inThisProgram(t: TestContext) { t.mock.method(MODELLER, "here", () => true); await initKernel(); }
let server: http.Server, base = "";
before(async () => { server = await start(0); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; });
after(() => { server.close(); fs.rmSync(data, { recursive: true, force: true }); });

const ask = (o: unknown, route = "solids") => fetch(`${base}/api/${route}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(o) });
function rectangle(name: string, x: number) {
  const profile = T.rectangle(T.newSketch(name, "front", [x, 0, 0]), [0, 0], [2, 3]).sketch;
  Object.assign(profile.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 2 }, k7: { size: "l2", value: 3 } });
  return profile;
}
const sk = rectangle("S1", 0);
const design = (drawn: unknown[]) => ({ schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn });
const foot = { kind: "extrude", name: "Foot", sketch: "S1", distance: 1.5 };

const offsetBox = (x: number) => rectangle("S2", x);
const tool = { ...foot, name: "Pad", sketch: "S2" };
const join = { kind: "combine", name: "Union", into: "Foot", tool: "Pad", op: "join" } as const;
const boxes = (x = 1) => [sk, foot, offsetBox(x), tool];

async function replay(drawn: unknown[], marker?: number): Promise<SolidOut[]> {
  const r = await ask({ design: design(drawn), marker });
  const body = await r.json();
  assert.equal(r.status, 200, body.refusal);
  return body.solids;
}

function both(solids: SolidOut[]) {
  assert.deepEqual(solids.map((s) => s.name), ["Foot", "Pad"]);
  for (const s of solids) {
    assert.ok(Math.abs(s.volume - 9) < 1e-6);
    assert.ok(Math.abs(s.weightLb! - 9 * v("STEEL_DENSITY")) < 1e-6);
    assert.ok(s.mesh.indices.length);
    assert.equal(s.consumed, undefined);
  }
}

test("Combine joins overlapping boxes under the target name and counts their union once", async () => {
  const solids = await replay([...boxes(), join]);
  assert.deepEqual(solids.map((s) => s.name), ["Foot"]);
  assert.ok(Math.abs(solids[0]!.volume - 13.5) < 1e-6);
  assert.ok(Math.abs(solids[0]!.weightLb! - 13.5 * v("STEEL_DENSITY")) < 1e-6);
  assert.deepEqual(solids[0]!.steps.map((s) => s.sourceName), ["Foot", "Union"]);
  assert.equal(solids[0]!.steps[1]!.status, "ok");
});

test("Combine restores both bodies when suppressed or rolled back, then consumes once", async () => {
  const steps = [...boxes(), join];
  const list = walk(design(steps) as Design).drawn;
  assert.throws(() => canMove(list, 4, 3), /Union.*after Pad/);
  assert.throws(() => canMove(list, 1, 5), /Foot.*before Union/);
  const built = await replay(steps);
  both(await replay(steps, 4));
  both(await replay([...boxes(), { ...join, off: true }]));
  assert.deepEqual(await replay(steps), built);
  assert.equal(built[0]!.consumed?.[0]?.steps[0]?.sourceName, "Pad");
  const waiting = walk(design([sk, foot, offsetBox(1), { ...tool, off: true }, join]) as Design);
  assert.equal(waiting.infos.at(-1)?.waitsOn, "Pad");
});

test("Combine refuses bad names and unsupported operations while walk retains the valid prefix", async () => {
  for (const change of [{ tool: "Missing" }, { into: "S1" }, { tool: "Foot" }, { op: "weld" }, { op: undefined }, { keepTool: true }]) {
    const invalid = design([...boxes(), { ...join, ...change }]);
    const r = await ask({ design: invalid });
    assert.equal(r.status, 400);
    assert.match((await r.json()).refusal, /Union/);
    const result = walk(invalid as Design);
    assert.equal(result.infos.at(-1)?.state, "broken");
    assert.match(result.infos.at(-1)!.why!, /Union/);
    both(await replay(result.drawn));
  }
});

test("Combine joins boxes that meet on a face: 9 + 9 = 18", async () => {
  const solids = await replay([...boxes(2), join]);
  assert.deepEqual(solids.map((s) => s.name), ["Foot"]);
  assert.ok(Math.abs(solids[0]!.volume - 18) < 1e-6);
});

test("Combine refuses separate boxes and skips later target edits", async () => {
  const solids = await replay([...boxes(3), join, { ...foot, name: "Later", op: "cut", into: foot.name }]);
  both(solids);
  const steps = solids[0]!.steps;
  assert.deepEqual(steps.map((s) => s.status), ["ok", "broken", "skipped"]);
  assert.match(steps[1]!.message!, /Pad does not touch the part along a face/);
});

test("Combine cuts and intersects, and each step says which in words", async () => {
  // Each box is 2 x 3 x 1.5 = 9; they share 1 x 3 x 1.5 = 4.5, so either answer is 4.5 on its own side of x = 1.
  for (const [op, words, box] of [["cut", "Cut away Pad", [0, 1]], ["intersect", "Keep the overlap with Pad", [1, 2]], ["join", "Join Pad", [0, 3]]] as const) {
    const [solid, ...others] = await replay([...boxes(), { ...join, op }]);
    assert.equal(others.length, 0);
    assert.ok(Math.abs(solid!.volume - (op === "join" ? 13.5 : 4.5)) < 1e-6);
    assert.deepEqual(solid!.box.slice(0, 2).map((n) => Math.round(n * 1e6) / 1e6), box);
    assert.equal(solid!.steps.at(-1)!.words, words);
  }
});

test("a Combine that breaks leaves the other solids in view and does not block Save", async () => {
  const drawn = [...boxes(3), { ...join, op: "cut" }, rectangle("S3", 10), { ...foot, name: "Other", sketch: "S3" }];
  const solids = await replay(drawn);
  assert.deepEqual(solids.map((s) => [s.name, s.mesh.indices.length > 0]), [["Foot", true], ["Pad", true], ["Other", true]]);
  assert.match(solids[0]!.steps.at(-1)!.message!, /nothing would be taken out/);
  const r = await ask({ from: { ...design([]), item: "Broken cut" }, drawn, params: {}, first: true, by: "Test", why: "Keep the work" }, "save");
  const body = await r.json();
  assert.equal(r.status, 200, body.refusal);
});

test("Combine cannot use the last good shape of a broken tool", async () => {
  const bad = { kind: "fillet", into: "Pad", name: "Oversize", edges: { straightAxis: "Z" }, r: 5 };
  const solids = await replay([...boxes(), bad, join]);
  both(solids);
  assert.equal(solids[1]!.steps.at(-1)!.status, "broken");
  assert.equal(solids[0]!.steps.at(-1)!.status, "broken");
  assert.match(solids[0]!.steps.at(-1)!.message!, /Pad.*broken/);
});

test("Combine preserves both prior bodies on kernel refusal", async (t) => {
  await inThisProgram(t);
  t.mock.method(Solid.prototype, "fuse", () => { throw new Error("synthetic fuse refusal"); });
  const solids = await replay([...boxes(), join]);
  both(solids);
  const failure = solids[0]!.steps.at(-1)!;
  assert.equal(failure.sourceName, "Union");
  assert.equal(failure.status, "broken");
  assert.match(failure.message!, /synthetic fuse refusal/);
});

test("Combine permits later target edits and explicitly refuses reuse of the consumed tool", async () => {
  const cut = { ...foot, name: "Trim", distance: 0.5, op: "cut", into: foot.name };
  const solids = await replay([...boxes(), join, cut, { ...cut, name: "Lost", into: tool.name }, { ...join, name: "Again" }]);
  assert.equal(solids.length, 1);
  const s = solids[0]!;
  assert.ok(Math.abs(s.volume - 10.5) < 1e-6);
  assert.deepEqual(s.steps.map((row) => [row.sourceName, row.status]), [["Foot", "ok"], ["Union", "ok"], ["Trim", "ok"], ["Again", "broken"]]);
  assert.match(s.steps.at(-1)!.message!, /Pad.*consumed/);
  const lost = s.consumed![0]!.steps.at(-1)!;
  assert.equal(lost.sourceName, "Lost");
  assert.equal(lost.status, "broken");
  assert.match(lost.message!, /Pad.*consumed/);
});

test("Save and reopen the two definitions and Combine through the design catalogue", async () => {
  const drawn = [...boxes(), join];
  const r = await ask({ from: design([]), drawn, params: {}, first: true, by: "Test", why: "Join boxes" }, "save");
  const body = await r.json();
  assert.equal(r.status, 200, body.refusal);
  const stored = JSON.parse(fs.readFileSync(path.join(data, body.saved), "utf8"));
  assert.deepEqual(stored.drawn, JSON.parse(JSON.stringify(drawn)));
  const catalogue = await (await fetch(base + "/api/designs")).json();
  const reopened = catalogue.find((d: { saved?: string }) => d.saved === body.saved).design;
  assert.deepEqual(reopened, stored);
  const answer = await (await ask({ design: reopened })).json();
  assert.deepEqual(answer.solids, await replay(drawn));
});

test("Combine rejects a kernel result that silently drops the tool", async (t) => {
  await inThisProgram(t);
  t.mock.method(Solid.prototype, "fuse", function (this: Solid) { return this.clone(); });
  // The other ways a failed join is tried (step 2.25) ask the kernel itself, so its own join drops the tool too.
  const oc = getOC() as unknown as Record<string, unknown>, real = oc.BRepAlgoAPI_Fuse;
  let tries = 0;
  oc.BRepAlgoAPI_Fuse = class {
    part: unknown;
    SetArguments(list: { First(): unknown }) { this.part = list.First(); tries++; }
    SetTools() {} Build() {} SimplifyResult() {} delete() {}
    HasErrors() { return false; }
    Shape() { return this.part; }
  };
  t.after(() => { oc.BRepAlgoAPI_Fuse = real; });
  const solids = await replay([...boxes(), join]);
  both(solids);
  assert.equal(solids[0]!.steps.at(-1)!.status, "broken");
  assert.ok(tries > 0, "the other ways met the faked join too");
});

test("Combine conversion names the orphan step and missing target even before validation", async () => {
  const { extrudeFeatures } = await import("@gerarden-cad/brep");
  assert.throws(() => extrudeFeatures([join]), /Union: "Foot" is not an earlier active modelled part/);
});
