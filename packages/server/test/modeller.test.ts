// Step 2.37: in the server the solid modeller works on a thread beside the program that answers the page, so nobody else waits
// behind a long check. Its failures are in modeller-faults.test.ts and the order of two looks in modeller-order.test.ts.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { once } from "node:events";
import { pathToFileURL } from "node:url";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import { buildAround, GERARDEN, loadRuleSet, SCHEMA, sketchTools as T, solidsNotChecked, solidsWith, type Design } from "@gerarden-cad/core";
import { useRules } from "@gerarden-cad/core/rules/active";
import gerarden from "../../core/src/rules/gerarden.json" with { type: "json" };
import { runFeatures, initKernel } from "@gerarden-cad/brep";
import { block, stepBytes, UP } from "../../brep/test/outside-files.ts";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-modeller-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { start } = await import("../src/server.ts");
const { modelled, onlyIfBuilt, solidsOf } = await import("../src/solids.ts");
const { Dropped, inLine, MODELLER } = await import("../src/modeller.ts");
const { fingerprint, keep } = await import("../src/kept.ts");
const NEVER = 1e6; // CAD: seconds
MODELLER.always = true; // what is asked here goes to the thread, as a page's question does
MODELLER.patience = NEVER; // one thread: the line these tests watch is the whole line (the second is in modeller-order.test.ts)
let server: http.Server;
before(async () => { server = await start(0); });
after(() => { server.close(); fs.rmSync(data, { recursive: true, force: true }); });

const design = (drawn: unknown[], more: object = {}) => ({ schema: SCHEMA, customer: "Shop Stock", job: "Modeller", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn, ...more }) as unknown as Design;
/** A w x d block standing on at, h high, its sizes locked. */
function box(name: string, at: [number, number, number], w: number, d: number, h: number) {
  const { sketch } = T.rectangle(T.newSketch(`${name} end`, "top", at), [0, 0], [w, d]);
  Object.assign(sketch.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: w }, k7: { size: "l2", value: d } });
  return [sketch, { kind: "extrude", name, sketch: sketch.name, distance: h, way: "toward" }];
}
/** The king bed with n blocks along its side, each into it a little, so every one is tried on it. */
function besideABed(n: number, high = 12): Design {
  const bed = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../../fixtures/beds/king.design.json"), "utf8")) as Design;
  return { ...bed, drawn: Array.from({ length: n }, (_, i) => box(`B${i}`, [79.9, 1 + i * 1.65, 0], 1, 1.5, high)).flat() } as Design;
}
const post = async (to: http.Server, route: string, o: unknown) => {
  const r = await fetch(`http://127.0.0.1:${(to.address() as AddressInfo).port}/api/${route}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(o) });
  return await r.json() as Record<string, any>;
};
const plate = { kind: "plate", name: "Plate", stock: "sheet 11ga", plane: "top", at: [0, 0, 0.1196], w: 4, h: 4 };
const plainSave = (item: string) => post(server, "save", { from: design([], { item }), drawn: [plate], first: true, params: {}, by: "Test", why: "A plain save" });
const notLooked = (d: Design) => solidsNotChecked(solidsWith(buildAround(d).parts)).names;
const names = (a: { solids: { name: string }[] }) => a.solids.map((s) => s.name);
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

test("with 50 solids beside a king bed being checked, a plain save is answered without waiting for the check", async (t) => {
  // What is timed is the check and the save, not the loading of either.
  assert.equal((await plainSave("Warm")).ok, true);
  assert.equal((await post(server, "solids", { design: besideABed(1) })).ok, true);
  let checked = 0;
  const began = performance.now(), check = post(server, "solids", { design: besideABed(50) }).then((a) => { checked = performance.now() - began; return a; });
  await sleep(100);
  const saved = await plainSave("While checking"), took = performance.now() - began - 100;
  assert.equal(saved.ok, true, saved.refusal);
  assert.equal(checked, 0, "the save was answered only after the check was");
  assert.equal((await check).solids.length, 50);
  t.diagnostic(`the check took ${(checked / 1000).toFixed(2)} s, the save sent during it ${(took / 1000).toFixed(3)} s`);
});

test("a page that hangs up takes only its own question: another page and the check before shop files are still answered", { timeout: 120_000 }, async () => {
  const d = besideABed(30, 11); // blocks no other test has made, so the checks on them take their time
  const ask = (signal?: AbortSignal) => fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/solids`,
    { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ design: d }), ...(signal ? { signal } : {}) });
  const until = async (so: () => boolean) => { for (let i = 0; !so(); i++) { assert.ok(i < 1000, `still ${JSON.stringify(inLine())}`); await sleep(5); } };
  const page = new AbortController(), left = assert.rejects(ask(page.signal), { name: "AbortError" });
  await until(() => !!inLine().going);
  const other = ask(), shop = onlyIfBuilt(d);
  await until(() => inLine().waiting === 2);
  page.abort();
  await left;
  const answered = await other, { ok, ...answer } = await answered.json() as Record<string, unknown>;
  assert.deepEqual([answered.status, ok], [200, true]);
  assert.equal((await shop).length, 30);
  assert.deepEqual(notLooked(d), []);
  assert.deepEqual(answer, JSON.parse(JSON.stringify(await solidsOf({ design: d }))), "the answer is the one anyone gets");
});

test("a question nobody waits for is not started, or is stopped, and takes nothing away from what was found", async () => {
  const small = design(box("Kept", [0, 0, 0], 2, 3, 1)), other = design(box("Other", [9, 0, 0], 2, 3, 1));
  await solidsOf({ design: small });
  assert.deepEqual(notLooked(small), []);
  const going = new AbortController(), waiting = new AbortController();
  const first = solidsOf({ design: besideABed(20) }, going.signal), second = solidsOf({ design: small }, waiting.signal);
  await sleep(100);
  waiting.abort();
  going.abort();
  await assert.rejects(first, Dropped);
  await assert.rejects(second, Dropped);
  assert.deepEqual(notLooked(small), [], "a question that never looked forgets nothing");
  await assert.rejects(solidsOf({ design: small }, going.signal), Dropped, "already gone when asked");
  assert.deepEqual(names(await solidsOf({ design: other })), ["Other"], "the next question has its own answer");
});

test("the modeller's work stops between solids and between pairs once nobody waits", async () => {
  let asked = 0;
  await modelled({ design: besideABed(6) }, () => { asked++; });
  const all = asked;
  assert.ok(all >= 1 + 6 + 6, `${all} places to stop`); // before the replay, at each of 6 solids, and at each pair, one a solid at least
  asked = 0;
  await assert.rejects(modelled({ design: besideABed(6) }, () => { if (++asked === all - 1) throw new Dropped(); }), Dropped);
  assert.equal(asked, all - 1);
});

test("the check before anything goes out is never dropped, and answers for its own design", async () => {
  const [s, block2] = box("Block", [0, 0, 0], 4, 3, 2);
  const centre = { ...T.circle(T.newSketch("H", "top", [0, 0, 0]), [30, 1], [30.25, 1]).sketch, locks: { k1: { fixed: "p1" }, k2: { size: "o1", value: 0.5 } } };
  const stuck = design([s, block2, centre, { kind: "hole", name: "Drill", sketch: "H", into: "Block", depth: "through" }], { item: "Stuck" });
  const gone = new AbortController();
  const screen = solidsOf({ design: besideABed(20) }, gone.signal), door = onlyIfBuilt(stuck);
  gone.abort();
  await assert.rejects(screen, Dropped);
  await assert.rejects(door, (e: Error) => /^Stuck v1 is not finished: 1 step is not built\. Nothing was written\.\n {4}"Drill" does not build: /.test(e.message));
});

test("the thread reads a bought part's kept copy from the data folder of the program that asked", async () => {
  await initKernel();
  const theirs = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-modeller-theirs-"));
  const bytes = await stepBytes([{ shape: runFeatures([{ op: "extrude", plane: UP, region: { outer: { rect: [0, 0, 2, 2] } }, depth: 1, mode: "new" }]) }]);
  keep(bytes, "step", theirs); // only there, as the desktop app keeps a listener's own folders
  const desk = await start(0, { data: theirs, backup: undefined });
  try {
    const a = await post(desk, "solids", { design: design([{ kind: "bought", name: "Bought", file: { name: "b.step", sha256: fingerprint(bytes) } }]) });
    assert.equal(a.ok, true, a.refusal);
    assert.equal(a.solids[0].unbuilt, undefined);
    assert.ok(Math.abs(a.solids[0].volume - 4) < 1e-6, `${a.solids[0].volume}`);
  } finally { desk.close(); fs.rmSync(theirs, { recursive: true, force: true }); }
});

// A 1/2 in square core down the middle of a 1 in square tube touches nothing. With a 0.3 in wall the same core is in the steel.
const theirs = structuredClone(gerarden) as { id: string; numbers: Record<string, { value: number }> };
theirs.id = "test-shop";
theirs.numbers.WALL_16GA!.value = 0.3;
const sleeved = design([{ kind: "member", name: "Sleeve", stock: "tube 1x1 16ga", from: [0, 0, 0], to: [0, 0, 24] }, ...box("Core", [-0.25, -0.25, 0], 0.5, 0.5, 12)]);
const overlap = async () => (await solidsOf({ design: sleeved })).checks!.find((c) => c.name === "No two parts overlap")!.state;

test("a shop rule that a solid's check reads is changed, and the next answer follows it", async () => {
  assert.equal(await overlap(), "PASS");
  try {
    useRules(loadRuleSet(theirs));
    assert.equal(await overlap(), "FAIL");
    const asked = overlap();
    useRules(GERARDEN);
    assert.equal(await asked, "FAIL", "asked under their rules, so answered by them, though others were on by then");
  } finally { useRules(GERARDEN); }
  assert.equal(await overlap(), "PASS");
});

test("a second real thread answers as the first does, under the shop rules its question was asked under", async () => {
  MODELLER.patience = 0;
  try {
    const long = solidsOf({ design: besideABed(20, 10) }); // blocks no other test has made
    let asked: Promise<string>;
    useRules(loadRuleSet(theirs));
    try { asked = overlap(); } finally { useRules(GERARDEN); }
    assert.equal(await asked, "FAIL");
    assert.equal(inLine().threads, 3); // and one ready for a save
    assert.equal((await long).solids.length, 20);
  } finally { MODELLER.patience = NEVER; }
});

/** How many programs a program has started. */
function programsOf(pid: number): number {
  if (process.platform !== "win32") return execFileSync("ps", ["-e", "-o", "ppid="]).toString().split("\n").filter((l) => Number(l) === pid).length;
  return Number(execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", `@(Get-CimInstance Win32_Process -Filter "ParentProcessId=${pid}" | Where-Object Name -ne 'conhost.exe').Count`], { windowsHide: true }).toString());
}

/** A server program of its own: it asks itself for a check, says when the check is on its way, and does what `then` says. */
async function serverProgram(n: number, then: string) {
  const asked = path.join(data, `asked-${n}.json`);
  fs.writeFileSync(asked, JSON.stringify({ design: besideABed(n) }));
  const code = `
    const fs = await import("node:fs");
    const { start } = await import(${JSON.stringify(pathToFileURL(path.resolve(import.meta.dirname, "../src/server.ts")).href)});
    const server = await start(0);
    const answer = fetch("http://127.0.0.1:" + server.address().port + "/api/solids", { method: "POST", headers: { "content-type": "application/json" }, body: fs.readFileSync(${JSON.stringify(asked)}) });
    ${then}`;
  const child = spawn(process.execPath, ["--input-type=module", "-e", code], { env: process.env, windowsHide: true, stdio: ["ignore", "pipe", "inherit"] });
  let said = "";
  child.stdout.on("data", (c) => { said += c; });
  return { child, ended: once(child, "exit") as Promise<[number | null, string | null]>, said: () => said };
}

test("the modeller's thread goes with the server: it ends by itself once closed, and leaves nothing when stopped mid check", { timeout: 300_000 }, async () => {
  const closed = await serverProgram(1, `console.log((await (await answer).json()).solids.length); server.close();`);
  const stop = setTimeout(() => closed.child.kill(), 120_000); // CAD: ms; a program an idle thread held up would end only here
  assert.deepEqual(await closed.ended, [0, null]);
  clearTimeout(stop);
  assert.equal(closed.said().trim(), "1");

  const killed = await serverProgram(50, `answer.then(() => console.log("answered"), () => {}); setTimeout(() => console.log("checking"), 1500);`);
  try {
    while (!killed.said().includes("checking")) { assert.equal(killed.child.exitCode, null, "it ended before it was stopped"); await sleep(50); }
    assert.equal(programsOf(killed.child.pid!), 0, "the modeller is a thread, not a second program");
    assert.doesNotMatch(killed.said(), /answered/, "it was stopped in the middle of the check");
  } finally { killed.child.kill(); }
  await killed.ended;
  assert.throws(() => process.kill(killed.child.pid!, 0), "no program is left");
});

test("closing the server ends both threads at once, stuck as they are, and each question is told why", { timeout: 120_000 }, async () => {
  const asked = path.join(data, "asked-stuck.json"), fault = path.join(data, "fault");
  fs.writeFileSync(asked, JSON.stringify({ design: besideABed(1) }));
  fs.writeFileSync(fault, "hangs"); // modeller-faulty.ts: a step that never ends
  const at = (file: string) => JSON.stringify(pathToFileURL(path.resolve(import.meta.dirname, file)).href);
  const code = `
    const fs = await import("node:fs");
    const { start } = await import(${at("../src/server.ts")});
    const { inLine, MODELLER } = await import(${at("../src/modeller.ts")});
    MODELLER.thread = new URL(${at("./modeller-faulty.ts")});
    MODELLER.patience = 0.1;
    const server = await start(0);
    const ask = () => fetch("http://127.0.0.1:" + server.address().port + "/api/solids", { method: "POST", headers: { "content-type": "application/json" }, body: fs.readFileSync(${JSON.stringify(asked)}) });
    const answers = [ask(), ask()];
    for (let i = 0; i < 250 && inLine().going !== 2; i++) await new Promise((done) => setTimeout(done, 20));
    console.log(inLine().going);
    server.close();
    for (const r of await Promise.all(answers)) console.log(r.status);`;
  const child = spawn(process.execPath, ["--input-type=module", "-e", code], { env: process.env, windowsHide: true, stdio: ["ignore", "pipe", "inherit"] });
  let said = "";
  child.stdout.on("data", (c) => { said += c; });
  const stop = setTimeout(() => child.kill(), 60_000); // CAD: ms, half the time one question may take: a server that waits for it ends only here
  try { assert.deepEqual(await once(child, "exit"), [0, null]); } finally { clearTimeout(stop); child.kill(); fs.rmSync(fault); }
  assert.deepEqual(said.trim().split(/\r?\n/), ["2", "503", "503"]);
});
