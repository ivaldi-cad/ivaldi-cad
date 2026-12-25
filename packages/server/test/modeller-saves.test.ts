// Steps 2.37a and 2.37b: neither a timeline being built nor two long solid checks, nor all three, hold up a save. The threads are
// real, and what is long is held in the middle of its work until the test lets it go (modeller-held.ts), so no test here goes by
// how long anything takes: a save that waited for a held question would never be answered.
import { after, afterEach, before, test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import { SCHEMA, sketchTools as T } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-modeller-saves-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { start } = await import("../src/server.ts");
const { inLine, MODELLER, shut } = await import("../src/modeller.ts");
const { timeline } = await import("../src/timeline.ts");
MODELLER.thread = new URL("./modeller-held.ts", import.meta.url);
const KEPT = MODELLER.idle;
let server: http.Server;
before(async () => { server = await start(0); });
after(() => { server.close(); fs.rmSync(data, { recursive: true, force: true }); });

interface Said { status: number; ok: boolean; refusal?: string; text?: string; version?: string; saved?: string; steps?: { status: string; message?: string }[]; solids?: { name: string }[] }
const post = async (route: string, o: unknown, signal?: AbortSignal, to = server): Promise<Said> => {
  const r = await fetch(`http://127.0.0.1:${(to.address() as AddressInfo).port}/api/${route}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(o), ...(signal ? { signal } : {}) });
  return { status: r.status, ...(await r.json() as object) } as Said;
};
/** A design with one 4 x 3 x 2 solid of this name. */
const solid = (name: string) => {
  const { sketch } = T.rectangle(T.newSketch("S", "top", [0, 0, 0]), [0, 0], [4, 3]);
  Object.assign(sketch.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 4 }, k7: { size: "l2", value: 3 } });
  return [sketch, { kind: "extrude", name, sketch: "S", distance: 2, way: "toward" }];
};
const design = (item: string, drawn: unknown[] = []) => ({ schema: SCHEMA, customer: "Shop Stock", job: "Saves", item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], ...(drawn.length ? { drawn } : {}) });
const check = (name: string, signal?: AbortSignal) => post("solids", { design: design(name, solid(name)) }, signal);
const block = { op: "extrude", plane: { origin: [0, 0, 0], x: [1, 0, 0], normal: [0, 0, 1] }, region: { outer: { rect: [0, 0, 4, 3] } }, depth: 2, mode: "new" };
/** A block with its edges rounded and a round too big for it. note: a word modeller-held.ts knows, or none. */
const steps = (note = "") => ({ features: [block, { op: "fillet", r: 0.25, edges: "all" }, { op: "fillet", r: 50, edges: "all" }, { op: "chamfer", d: 0.01, edges: "all" }], note });
const save = (item: string, drawn: unknown[]) => post("save", { from: design(item), drawn, first: true, params: {}, by: "Test", why: "A save beside long work" });

async function until(so: () => boolean) {
  for (let i = 0; !so(); i++) { assert.ok(i < 3000, `still ${JSON.stringify(inLine())}`); await new Promise((done) => setTimeout(done, 10)); }
}
const go = () => fs.writeFileSync(path.join(data, "go"), "");
/** Nothing asked, nothing let go, and no thread. */
afterEach(async () => {
  go();
  await until(() => !inLine().going && !inLine().waiting);
  shut(new AbortController()); // as closing a server that asked nothing does: it ends the threads that are idle
  fs.rmSync(path.join(data, "go"));
  MODELLER.idle = KEPT;
});
/** Saves a design with a solid while these are held, and lets them go only once it is answered. */
async function besideThese(t: TestContext, item: string, held: (() => Promise<Said>)[]): Promise<Said[]> {
  assert.equal((await check("Warm")).status, 200);
  const alone = performance.now();
  assert.equal((await save(`${item}, alone`, solid("Block"))).status, 200);
  const from = performance.now(), asked = held.map((ask) => ask());
  await until(() => inLine().going + inLine().waiting === held.length && inLine().going === Math.min(held.length, 2)); // the third has no thread to go to
  const sent = performance.now(), saved = await save(item, solid("Block"));
  t.diagnostic(`the save took ${((from - alone) / 1000).toFixed(2)} s alone and ${((performance.now() - sent) / 1000).toFixed(2)} s beside them`);
  assert.equal(saved.status, 200, saved.refusal);
  assert.match(saved.text!, /PASS: every check passes/, "its solid was checked, not only saved");
  assert.equal(inLine().going, Math.min(held.length, 2), "they are still held");
  assert.equal(inLine().threads, 3);
  go();
  return Promise.all(asked);
}

test("a save is answered while a timeline is being built, and the timeline's answer is the one it always was", { timeout: 60_000 }, async (t) => {
  const [answer] = await besideThese(t, "Beside a timeline", [() => post("timeline", steps("Held"))]);
  const { status, ok, ...rest } = answer!;
  assert.deepEqual([status, ok], [200, true]);
  assert.deepEqual(rest, JSON.parse(JSON.stringify(await timeline(steps()))), "word for word what the program itself says of it");
  assert.deepEqual(rest.steps!.map((s) => s.status), ["ok", "ok", "broken", "skipped"]);
});

test("a save is answered beside two long solid checks, on the thread that stands ready for saves", { timeout: 60_000 }, async (t) => {
  const answers = await besideThese(t, "Beside two checks", [() => check("Held 1"), () => check("Held 2")]);
  assert.deepEqual(answers.map((a) => a.solids![0]!.name), ["Held 1", "Held 2"]);
});

test("a save is answered beside two long solid checks and a timeline together", { timeout: 60_000 }, async (t) => {
  const answers = await besideThese(t, "Beside all three", [() => check("Held 1"), () => check("Held 2"), () => post("timeline", steps("Held"))]);
  assert.deepEqual(answers.map((a) => a.status), [200, 200, 200]);
});

test("a design with no solids is saved beside two long checks without asking the modeller", { timeout: 60_000 }, async () => {
  const held = [check("Held 1"), check("Held 2")];
  await until(() => inLine().going === 2);
  const plate = { kind: "plate", name: "Plate", stock: "sheet 11ga", plane: "top", at: [0, 0, 0.1196], w: 4, h: 4 };
  const saved = await save("Plain", [plate]);
  assert.equal(saved.status, 200, saved.refusal);
  assert.deepEqual(inLine(), { going: 2, waiting: 0, threads: 3 });
  go();
  await Promise.all(held);
});

test("the thread for saves is ready before a save asks, takes nobody else's question, and is let go with the second", { timeout: 60_000 }, async () => {
  MODELLER.idle = 0.01; // CAD: seconds
  const held = [check("Held 1"), check("Held 2")];
  await until(() => inLine().going === 2);
  assert.equal(inLine().threads, 3);
  const other = check("Other");
  await until(() => inLine().waiting === 1);
  assert.equal((await save("Ready", solid("Block"))).status, 200);
  await new Promise((done) => setTimeout(done, 100)); // well past the idle time
  assert.deepEqual(inLine(), { going: 2, waiting: 1, threads: 3 }, "it stays while the second works");
  go();
  await Promise.all([...held, other]);
  await until(() => inLine().threads === 1);
});

test("a save goes before the questions that wait", { timeout: 60_000 }, async () => {
  const patience = MODELLER.patience;
  MODELLER.patience = 1e6; // CAD: seconds; one thread, so there is one line
  try {
    const ended: string[] = [], held = check("Held 1");
    await until(() => inLine().going === 1);
    const other = check("Other").then(() => ended.push("other"));
    await until(() => inLine().waiting === 1);
    const saved = save("First in line", solid("Block")).then((a) => { ended.push("save"); return a; });
    await until(() => inLine().waiting === 2);
    go();
    assert.equal((await saved).status, 200);
    await Promise.all([held, other]);
    assert.deepEqual(ended, ["save", "other"]);
  } finally { MODELLER.patience = patience; }
});

test("of two timelines asked one after the other, the last one asked is answered last, however long the first takes (part of E48)", { timeout: 60_000 }, async () => {
  const ended: string[] = [];
  const older = post("timeline", steps("Held")).then((a) => { ended.push("older"); return a; });
  await until(() => inLine().going === 1);
  const newer = post("timeline", { ...steps(), upTo: 0 }).then((a) => { ended.push("newer"); return a; });
  await until(() => inLine().waiting === 1);
  assert.equal((await check("Between")).status, 200); // the second thread is there, and passes the newer one by
  assert.deepEqual(ended, []);
  go();
  assert.deepEqual((await Promise.all([older, newer])).map((a) => a.steps!.map((s) => s.status)), [["ok", "ok", "broken", "skipped"], ["ok", "rolled back", "rolled back", "rolled back"]]);
  assert.deepEqual(ended, ["older", "newer"]);
});

test("a timeline whose page hangs up stops at its next step, and the one behind it is answered", { timeout: 60_000 }, async () => {
  const page = new AbortController(), left = assert.rejects(post("timeline", steps("Held"), page.signal), { name: "AbortError" });
  await until(() => inLine().going === 1);
  const newer = post("timeline", steps());
  await until(() => inLine().waiting === 1);
  page.abort();
  await left;
  assert.equal((await newer).status, 200); // the "go" file was never written
});

test("a thread that dies in the middle of a timeline is said as before, and the next timeline gets a fresh one", { timeout: 60_000 }, async (t) => {
  const said = t.mock.method(console, "error", () => {});
  const { status, refusal } = await post("timeline", steps("Killed"));
  assert.deepEqual([status, refusal], [500, "The timeline could not be built on this computer. Try again; if it keeps happening, tell Dave."]);
  assert.deepEqual(said.mock.calls.map((c) => c.arguments[0]), ["Ivaldi CAD server: the timeline failed: it stopped before it answered"]);
  assert.equal((await post("timeline", steps())).status, 200);
});

test("a save whose own check dies beside two long ones says its solid was not checked, keeps the design, and the next save is checked (part of E22)", { timeout: 60_000 }, async (t) => {
  t.mock.method(console, "error", () => {});
  const held = [check("Held 1"), check("Held 2")];
  await until(() => inLine().going === 2);
  const saved = await save("Dies", solid("Killed"));
  assert.equal(saved.status, 200, saved.refusal);
  assert.match(saved.text!, /NOT ALL CHECKED: /);
  assert.ok(fs.existsSync(path.join(data, saved.saved!)));
  assert.match((await save("Next", solid("Block"))).text!, /PASS: every check passes/);
  go();
  await Promise.all(held);
});

test("closing the server ends a timeline, a check and a save's own check at once, and leaves no thread (part of E49)", { timeout: 60_000 }, async (t) => {
  t.mock.method(console, "error", () => {});
  const closing = await start(0), ask = (route: string, o: unknown) => post(route, o, undefined, closing);
  const timelineAsked = ask("timeline", steps("Held")), checkAsked = ask("solids", { design: design("Held", solid("Held")) });
  await until(() => inLine().going === 2);
  const saved = ask("save", { from: design("Closing"), drawn: solid("Held"), first: true, params: {}, by: "Test", why: "Closing" });
  await until(() => inLine().going === 3);
  const ended = new Promise((done) => closing.close(done));
  assert.deepEqual([(await timelineAsked).status, (await checkAsked).status], [503, 503]);
  assert.match((await saved).text!, /NOT ALL CHECKED: /, "the work is kept, and it says it is not checked");
  assert.deepEqual(inLine(), { going: 0, waiting: 0, threads: 0 });
  closing.closeAllConnections();
  await ended;
});
