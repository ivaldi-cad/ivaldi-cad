// Step 2.37: of two looks at the same design, the one asked last is the one remembered. In one program nothing waited between a
// look and remembering it. Beside the server a second thread can end two looks in the other order, so what each found is
// remembered as if they had ended in the order asked. And the line itself: when the second thread is there, how long the line
// is, and what closing the server does. No test here goes by how long anything takes: a question is held until the test lets it go.
import { after, afterEach, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import { buildAround, GERARDEN, loadRuleSet, rememberSolids, SCHEMA, sketchTools as T, solidsWith, type Design } from "@gerarden-cad/core";
import { useRules } from "@gerarden-cad/core/rules/active";
import gerarden from "../../core/src/rules/gerarden.json" with { type: "json" };

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-modeller-order-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { start } = await import("../src/server.ts");
const { inLine, MODELLER } = await import("../src/modeller.ts");
const { solidsOf } = await import("../src/solids.ts");

MODELLER.thread = new URL("./modeller-stand-in.ts", import.meta.url);
MODELLER.always = true; // what is asked here goes to the thread, as a page's question does
const NEVER = 1e6, SOON = 0.01; // CAD: seconds; with NEVER there is one thread, with SOON a second is there for whoever waits
let server: http.Server;
before(async () => { server = await start(0); });
after(() => { server.close(); fs.rmSync(data, { recursive: true, force: true }); });
MODELLER.patience = NEVER;
const KEPT = MODELLER.idle;
afterEach(() => { MODELLER.patience = NEVER; MODELLER.idle = KEPT; fs.rmSync(path.join(data, "go"), { force: true }); });
/** Lets the "late" questions be answered. */
const go = () => fs.writeFileSync(path.join(data, "go"), "");

const { sketch } = T.rectangle(T.newSketch("S", "top", [0, 0, 0]), [0, 0], [4, 3]);
// The same steps and parts twice over, so both looks are of the same design; only the version tells the stand-in them apart.
const design = (version: string) => ({ schema: SCHEMA, customer: "Shop Stock", job: "Modeller", item: "Twice", version, qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [sketch, { kind: "extrude", name: "Block", sketch: "S", distance: 2, way: "toward" }] }) as unknown as Design;
const found = () => solidsWith(buildAround(design("v1")).parts)[0]!.volume;

test("two looks asked at once, the older one the slower: they are answered in the order asked, and the newer one is remembered", async () => {
  const ended: string[] = [];
  await Promise.all(["v1", "v2"].map((v) => solidsOf({ design: design(v) }).then(() => ended.push(v))));
  assert.deepEqual(ended, ["v1", "v2"]);
  assert.equal(found(), 2);
});

test("an older look that nobody waits for any more ends first, and its late answer is not remembered", async () => {
  const gone = new AbortController();
  const older = solidsOf({ design: design("v1") }, gone.signal), newer = solidsOf({ design: design("v2") });
  gone.abort();
  await assert.rejects(older);
  await newer; // after the older one's late answer, which the queue waits for before it sends this one
  assert.equal(found(), 2);
});

test("shop rules that change while a question is under way: what was found under the old ones is not remembered, nor does an older look stand", async () => {
  await solidsOf({ design: design("v2") }); // an older look, under the old ones too
  const asked = solidsOf({ design: design("v1") });
  try {
    useRules(loadRuleSet({ ...structuredClone(gerarden), id: "test-shop" }));
    await asked;
  } finally { useRules(GERARDEN); }
  assert.equal(found(), null);
});

/** A page's question, over the wire as the screen asks it. */
const page = (version: string, signal?: AbortSignal, to = server) => fetch(`http://127.0.0.1:${(to.address() as AddressInfo).port}/api/solids`,
  { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ design: design(version) }), ...(signal ? { signal } : {}) })
  .then(async (r) => ({ status: r.status, ...(await r.json() as { refusal?: string }) }));
/** Pages that stay on the line until they hang up: what each got, or "hung up". */
function pages(n: number, version = "held") {
  const all = Array.from({ length: n }, () => new AbortController());
  return { all, got: all.map((p) => page(version, p.signal).then((a) => a.status, () => "hung up")), leave: () => all.forEach((p) => p.abort()) };
}
async function until(so: () => boolean) {
  for (let i = 0; !so(); i++) { assert.ok(i < 1000, `still ${JSON.stringify(inLine())}`); await new Promise((done) => setTimeout(done, 10)); }
}
const idle = () => until(() => !inLine().going && !inLine().waiting);
const BUSY = "The solids are already being built on this computer: wait for them to finish, then try again.";

test("20 questions wait, the next is refused in today's words, and a page that hangs up takes its question with it", { timeout: 60_000 }, async () => {
  const one = pages(1);
  await until(() => !!inLine().going);
  const more = pages(20), last = new AbortController();
  try {
    await until(() => inLine().waiting === 20);
    let next: Awaited<ReturnType<typeof page>> | undefined;
    const asked = page("v2", last.signal).then((a) => { next = a; }, () => {});
    await until(() => next !== undefined || inLine().waiting > 20);
    assert.equal(inLine().waiting, 20);
    await asked;
    assert.deepEqual([next!.status, next!.refusal], [429, BUSY]);
  } finally { last.abort(); one.leave(); more.leave(); }
  assert.deepEqual(await Promise.all([...one.got, ...more.got]), Array(21).fill("hung up"));
  await idle(); // the one the modeller was on was told, and ended
  assert.equal((await page("v2")).status, 200);
});

test("while the first question is held, the next is answered on a second thread, and the one asked last is remembered though it ended first", { timeout: 30_000 }, async () => {
  MODELLER.patience = SOON;
  const ended: string[] = [];
  const older = solidsOf({ design: design("late") }).then(() => ended.push("late"));
  await solidsOf({ design: design("v2") }).then(() => ended.push("v2"));
  assert.equal(found(), 2);
  go();
  await older;
  assert.deepEqual(ended, ["v2", "late"]);
  assert.equal(found(), 2);
});

test("an older look that fails late does not take away what a newer one found", { timeout: 30_000 }, async () => {
  MODELLER.patience = SOON;
  const older = assert.rejects(solidsOf({ design: design("late-fail") }), { message: "made up failure" });
  await solidsOf({ design: design("v2") });
  go();
  await older;
  assert.equal(found(), 2);
});

test("never more than two at work and a thread ready for a save, and a page that hangs up takes only its own question", { timeout: 30_000 }, async () => {
  MODELLER.patience = SOON;
  const three = pages(3);
  try {
    await until(() => inLine().going === 2 && inLine().waiting === 1);
    assert.equal(inLine().threads, 3);
    three.all[0]!.abort();
    await until(() => inLine().waiting === 0);
    assert.deepEqual(inLine(), { going: 2, waiting: 0, threads: 3 });
  } finally { three.leave(); }
  await idle();
});

/** Back to one thread, by using the second and letting it go when it has had nothing to do. */
async function oneThread() {
  MODELLER.patience = MODELLER.idle = SOON;
  const two = pages(2);
  await until(() => inLine().going === 2);
  two.leave();
  await until(() => !inLine().going && inLine().threads === 1);
  MODELLER.idle = KEPT;
}

test("a second thread and the one for saves are let go once idle, and none is started while nothing waits", { timeout: 30_000 }, async () => {
  await oneThread();
  const alone = pages(1);
  await until(() => !!inLine().going);
  await new Promise((done) => setTimeout(done, 100)); // well past the patience, with nothing waiting
  assert.equal(inLine().threads, 1);
  alone.leave();
  await idle();
});

test("the question that takes a dropped one's place waits for the first thread to stop, and starts no second", { timeout: 30_000 }, async () => {
  await oneThread();
  MODELLER.patience = 0.5; // CAD: seconds
  const gone = new AbortController(), dragged = assert.rejects(solidsOf({ design: design("held") }, gone.signal));
  await new Promise((done) => setTimeout(done, 600)); // by now it has been going longer than the patience
  gone.abort();
  await solidsOf({ design: design("v2") }); // as the screen asks, once a size has changed again
  assert.equal(inLine().threads, 1);
  await dragged;
});

test("a second thread that cannot be started leaves the question waiting for the first", { timeout: 30_000 }, async (t) => {
  await oneThread();
  const real = MODELLER.thread, said = t.mock.method(console, "error", () => {});
  try {
    const older = solidsOf({ design: design("late") });
    MODELLER.thread = new URL("https://not-a-thread.invalid/"); // the constructor throws
    const newer = solidsOf({ design: design("v2") });
    await until(() => said.mock.callCount() > 0);
    assert.deepEqual(inLine(), { going: 1, waiting: 1, threads: 1 });
    go();
    await Promise.all([older, newer]);
  } finally { MODELLER.thread = real; }
});

test("closing the server ends the threads at once: its questions fail, nothing of them is remembered, and another server's go on", { timeout: 30_000 }, async () => {
  const closing = await start(0);
  rememberSolids(buildAround(design("v1")).parts); // nothing is known of it
  MODELLER.patience = SOON;
  const mine = pages(1);
  await until(() => !!inLine().going);
  const theirs = ["late", "late", "late"].map((v) => page(v, undefined, closing));
  try {
    await until(() => inLine().going === 2 && inLine().waiting === 2);
    await new Promise((done) => closing.close(done));
    assert.deepEqual(await Promise.all(theirs), Array(3).fill({ status: 503, ok: false, refusal: "Ivaldi CAD is closing, so the solids were not worked out." }));
    assert.deepEqual(inLine(), { going: 1, waiting: 0, threads: 1 });
    go();
    assert.equal(found(), null);
  } finally { mine.leave(); closing.closeAllConnections(); }
  await idle();
});

test("a question asked for a server that has closed fails at once", { timeout: 30_000 }, async () => {
  const closing = await start(0, undefined, (_req, res) => {
    closing.close();
    solidsOf({ design: design("v2") }).then(() => "answered", (e: Error) => e.message).then((said) => res.setHeader("connection", "close").end(said));
    return true;
  });
  const r = await fetch(`http://127.0.0.1:${(closing.address() as AddressInfo).port}/`);
  assert.equal(await r.text(), "Ivaldi CAD is closing, so the solids were not worked out.");
});
