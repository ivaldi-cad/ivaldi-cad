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
const { history } = await import("../src/journal.ts");
MODELLER.thread = new URL("./modeller-held.ts", import.meta.url);
const KEPT = MODELLER.idle, PATIENCE = MODELLER.patience, NEVER = 1e6; // CAD: seconds; with NEVER there is one thread, so one line
let server: http.Server;
before(async () => { server = await start(0); });
after(() => { server.close(); fs.rmSync(data, { recursive: true, force: true }); });

interface Said { status: number; connection: string | null; ok: boolean; intervening?: string; design?: object; refusal?: string; text?: string; version?: string; saved?: string; steps?: { status: string; message?: string }[]; solids?: { name: string }[] }
const post = async (route: string, o: unknown, signal?: AbortSignal, to = server): Promise<Said> => {
  const r = await fetch(`http://127.0.0.1:${(to.address() as AddressInfo).port}/api/${route}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(o), ...(signal ? { signal } : {}) });
  return { status: r.status, connection: r.headers.get("connection"), ...(await r.json() as object) } as Said;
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
/** job: its own, so that no save waits for another of its job. to: a server other than the first. */
const save = (item: string, drawn: unknown[], job = item, to = server) => post("save", { from: { ...design(item), job }, drawn, first: true, params: {}, by: "Test", why: "A save beside long work" }, undefined, to);
/** What the threads were asked, a line each with its thread before it; with looks, each look they took too. */
const asked = (looks = false) => (fs.existsSync(path.join(data, "asked")) ? fs.readFileSync(path.join(data, "asked"), "utf8").trim().split("\n") : []).filter((l) => looks || !l.endsWith(" look"));
/** The check in the job record of a design saved here: its result, and the solids it says were not checked. */
const recorded = (item: string) => {
  const { result, notChecked } = history(`Shop Stock ${item}`).findLast((e) => e.kind === "check")!.data as { result: string; notChecked?: string[] };
  return { result, notChecked };
};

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
  fs.rmSync(path.join(data, "asked"), { force: true });
  MODELLER.idle = KEPT;
  MODELLER.patience = PATIENCE;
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
  const { status, ok, connection: _, ...rest } = answer!;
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
  await until(() => inLine().going === 2 && asked().length >= 2);
  const was = asked(), plate = { kind: "plate", name: "Plate", stock: "sheet 11ga", plane: "top", at: [0, 0, 0.1196], w: 4, h: 4 };
  const saved = await save("Plain", [plate]);
  assert.equal(saved.status, 200, saved.refusal);
  assert.deepEqual(asked(), was, "no thread was asked anything");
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
  MODELLER.patience = NEVER;
  const held = check("Held 1");
  await until(() => inLine().going === 1);
  const other = check("Other");
  await until(() => inLine().waiting === 1);
  const saved = save("First in line", solid("Block"));
  await until(() => inLine().waiting === 2);
  go();
  assert.equal((await saved).status, 200);
  await Promise.all([held, other]);
  assert.deepEqual(asked().map((l) => l.replace(/^\d+ /, "")), ["solids Held 1", "solids First in line", "solids Other"]);
});

test("saves in a row let the question that has waited longest go after every third", { timeout: 60_000 }, async () => {
  MODELLER.patience = NEVER;
  const work = [check("Held 1")];
  await until(() => inLine().going === 1);
  work.push(check("Other"));
  await until(() => inLine().waiting === 1);
  work.push(post("timeline", steps()));
  await until(() => inLine().waiting === 2);
  for (let i = 1; i <= 8; i++) {
    work.push(save(`Row ${i}`, solid("Block")));
    await until(() => inLine().waiting === 2 + i);
  }
  go();
  assert.deepEqual((await Promise.all(work)).map((a) => a.status), Array(11).fill(200));
  assert.deepEqual(asked().map((l) => l.replace(/^\d+ (solids )?/, "")), ["Held 1", "Row 1", "Row 2", "Row 3", "Other", "Row 4", "Row 5", "Row 6", "timeline", "Row 7", "Row 8"]);
});

test("saves of one job land in the order they came, though the older one's check takes longer, and another job's save does not wait", { timeout: 60_000 }, async () => {
  const one = await save("Turns", solid("Block"));
  assert.equal(one.status, 200, one.refusal);
  const ended: string[] = [], next = (name: string, params = {}) => post("save", { from: one.design, drawn: solid(name), params, by: name, why: "In turn" }).then((a) => { ended.push(name); return a; });
  const older = next("Held");
  await until(() => inLine().going === 1);
  const newer = next("Newer");
  assert.equal((await save("Another job", solid("Block"))).status, 200);
  assert.deepEqual(ended, [], "the newer one waits");
  const refused = next("Refused", { none_such: 1 }), last = next("Last"); // one that is refused gives its turn on
  go();
  const [a, b, r, c] = await Promise.all([older, newer, refused, last]);
  assert.deepEqual([[a.version, a.intervening], [b.version, b.intervening], r.status, [c.version, c.intervening]], [["v2", undefined], ["v3", "v2"], 400, ["v4", "v3"]]);
  assert.deepEqual(history("Shop Stock Turns").filter((e) => e.kind === "design").map((e) => [e.version, e.by]), [["v1", "Test"], ["v2", "Held"], ["v3", "Newer"], ["v4", "Last"]]);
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

test("a timeline whose page hangs up stops at its next step, and the one behind it is answered on the same thread", { timeout: 60_000 }, async () => {
  MODELLER.patience = NEVER;
  const page = new AbortController(), left = assert.rejects(post("timeline", steps("Held"), page.signal), { name: "AbortError" });
  await until(() => asked(true).length === 3); // it is held at its second step
  const newer = post("timeline", steps());
  await until(() => inLine().waiting === 1);
  page.abort();
  await left;
  assert.equal((await newer).status, 200); // the "go" file was never written
  assert.deepEqual(inLine(), { going: 0, waiting: 0, threads: 1 });
  const [thread] = asked()[0]!.split(" "), look = `${thread} look`, timelineAsked = `${thread} timeline`;
  assert.deepEqual(asked(true), [timelineAsked, look, look, timelineAsked, look, look, look, look], "the one let go of stopped at its second step, and the newer one built all four");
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
  assert.deepEqual(recorded("Dies"), { result: "incomplete", notChecked: ["Killed"] });
  assert.match((await save("Next", solid("Block"))).text!, /PASS: every check passes/);
  go();
  await Promise.all(held);
});

test("closing the server ends a timeline, a check and a save's own check at once, and leaves no thread (part of E49); saves cut off so are kept and never say an older look's PASS", { timeout: 60_000 }, async (t) => {
  t.mock.method(console, "error", () => {});
  const closing = await start(0);
  // Both designs were looked at before, as the 3D view does before a save.
  go();
  for (const item of ["Running", "Waiting"]) assert.equal((await post("solids", { design: { ...design(item, solid("Held")), job: item } }, undefined, closing)).status, 200);
  fs.rmSync(path.join(data, "go"));
  const others = [post("timeline", steps("Held"), undefined, closing), post("solids", { design: design("Held", solid("Held")) }, undefined, closing)];
  await until(() => inLine().going === 2);
  const saves = [save("Running", solid("Held"), "Running", closing)];
  await until(() => inLine().going === 3);
  saves.push(save("Waiting", solid("Held"), "Waiting", closing));
  await until(() => inLine().waiting === 1);
  const ended = new Promise((done) => closing.close(done));
  assert.deepEqual((await Promise.all(others)).map((a) => [a.status, a.connection]), [[503, "close"], [503, "close"]]);
  for (const [i, item] of ["Running", "Waiting"].entries()) {
    const saved = await saves[i]!;
    assert.equal(saved.status, 200, saved.refusal);
    assert.ok(fs.existsSync(path.join(data, saved.saved!)), "the work is kept");
    assert.match(saved.text!, /NOT ALL CHECKED: /, `${item}: it says it is not checked`);
    assert.deepEqual(recorded(item), { result: "incomplete", notChecked: ["Held"] });
    assert.equal(saved.connection, "close", "the closed server does not wait for this connection to idle out");
  }
  assert.deepEqual(inLine(), { going: 0, waiting: 0, threads: 0 });
  await ended;
});
