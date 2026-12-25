// Step 2.22, row E22: two programs saving the same job at the same moment, each a process of its own.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { journalFile } from "../src/journal.ts";
import { spawn, type ChildProcess } from "node:child_process";
import { SCHEMA } from "@gerarden-cad/core";

const top = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-e22-lock-"));
const running = new Set<ChildProcess>();
after(() => { for (const p of running) p.kill("SIGKILL"); fs.rmSync(top, { recursive: true, force: true, maxRetries: 5 }); });

const design = { schema: SCHEMA, customer: "Shop Stock", job: "Saving", item: "Two", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [] };
const plate = (w: number) => ({ kind: "plate", name: "Top", stock: "sheet 11ga", plane: "top", at: [0, 0, 0], w, h: 10 });
const v1 = { ...design, drawn: [plate(20)] };
const CLI = new URL("../../cli/src/index.ts", import.meta.url).href;

/** One save in a process of its own. It stops at the place named until "go" is there, and says when it is stopped. */
const CODE = `
import fs from "node:fs";
const [cli, folder, w, stop, go, old] = JSON.parse(process.env.SAVE);
const { saveVersion } = await import(cli);
const hold = () => { process.stdout.write("STOPPED\\n"); while (!real.existsSync(go)) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10); };
const real = { existsSync: fs.existsSync, linkSync: fs.linkSync };
let held = false;
if (stop === "looked") fs.existsSync = (f) => { const there = real.existsSync(f); if (!held && !there && String(f).endsWith("Two v2.json")) { held = true; hold(); } return there; };
if (stop === "published") fs.linkSync = (a, b) => { real.linkSync(a, b); hold(); };
const plate = { ...old.drawn[0], w };
try {
  const a = await saveVersion(old, {}, { by: "Test", why: "w " + w }, { folder }, [plate]);
  process.stdout.write("DONE " + JSON.stringify({ version: a.json.version }) + "\\n");
} catch (e) { process.stdout.write("DONE " + JSON.stringify({ name: e.constructor.name, said: e.message }) + "\\n"); }
`;
type Said = { version?: string; name?: string; said?: string };

function job() {
  const data = fs.mkdtempSync(path.join(top, "d-")), folder = path.join(data, "designs", "Shop Stock", "Saving"), record = journalFile("Shop Stock Saving", data);
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, "Two v1.json"), JSON.stringify(v1));
  let n = 0;
  const save = (w: number, stop = "") => {
    const go = path.join(data, `go${++n}`);
    const p = spawn(process.execPath, ["--input-type=module", "-e", CODE], { cwd: import.meta.dirname, stdio: ["ignore", "pipe", "inherit"],
      env: { ...process.env, IVALDI_DATA: data, IVALDI_BACKUP: "off", SAVE: JSON.stringify([CLI, folder, w, stop, go, v1]) } });
    running.add(p);
    let out = "", stopped = () => {};
    const atStop = new Promise<void>((ok) => { stopped = ok; });
    p.stdout!.on("data", (b) => { out += b; if (out.includes("STOPPED")) stopped(); });
    const done = new Promise<Said>((ok) => p.on("exit", () => { running.delete(p); stopped(); ok(JSON.parse(out.match(/DONE (.*)/)?.[1] ?? "{}")); }));
    return { atStop, done, go: () => fs.writeFileSync(go, ""), kill: async () => { p.kill("SIGKILL"); await done; } };
  };
  const files = () => fs.readdirSync(folder).sort();
  const kept = () => fs.readFileSync(record, "utf8").trim().split("\n").map((l) => JSON.parse(l)).map((e) => `${e.kind} ${e.version}`);
  return { save, files, kept, lock: path.join(data, "journal", createHash("sha256").update("shop stock saving").digest("hex") + ".lock"), record };
}
const ago = (f: string, s: number) => { const t = Date.now() / 1000 - s; fs.utimesSync(f, t, t); };
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

for (const stop of ["looked", "published"]) test(`E22: the same change saved by two programs, the first one stopped when it has ${stop}, is one version with one design and one check`, async () => {
  const j = job(), a = j.save(21, stop);
  await a.atStop;
  const b = j.save(21);
  await Promise.race([b.done, wait(3000)]);
  a.go();
  assert.deepEqual([(await a.done).version, (await b.done).version], ["v2", "v2"]);
  assert.deepEqual(j.files(), ["Two v1.json", "Two v2.json"]);
  assert.deepEqual(j.kept(), ["design v1", "design v2", "check v2"]);
});

test("E22: a save that was killed holds no other save up", async () => {
  const j = job(), a = j.save(21, "looked");
  await a.atStop;
  await a.kill();
  assert.ok(fs.existsSync(j.lock), "it left its lock behind");
  const t0 = Date.now();
  assert.equal((await j.save(22).done).version, "v2");
  assert.ok(Date.now() - t0 < 9000, "it waited for the lock of a program that is gone");
  assert.ok(!fs.existsSync(j.lock));
});

test("E22: a slow save that is still running keeps its place, and one that waits too long says so with nothing written", async () => {
  const j = job(), a = j.save(21, "looked");
  await a.atStop;
  ago(j.lock, 60);
  const b = await j.save(22).done;
  assert.equal(b.name, "Refusal");
  assert.match(b.said!, /^Another save for "Shop Stock Saving" is still running\. Nothing was written\. Try again/);
  assert.deepEqual(j.files(), ["Two v1.json"]);
  a.go();
  assert.equal((await a.done).version, "v2");
});

test("E22: two saves waiting on the lock of a program that is gone both go through, one after the other", async () => {
  for (let i = 0; i < 4; i++) {
    const j = job(), a = j.save(21, "looked");
    await a.atStop;
    await a.kill();
    const two = await Promise.all([j.save(22).done, j.save(23).done]);
    assert.deepEqual(two.map((x) => x.version).sort(), ["v2", "v3"], JSON.stringify(two));
    assert.deepEqual(j.kept().sort(), ["check v2", "check v3", "design v1", "design v2", "design v3"]);
    assert.deepEqual(fs.readdirSync(path.dirname(j.record)), [path.basename(j.record)], "no lock is left over");
  }
});

test("E22: a save stopped for over two minutes loses its place, and writes nothing when it goes on", async () => {
  const j = job(), a = j.save(21, "looked");
  await a.atStop;
  ago(j.lock, 121);
  assert.equal((await j.save(22).done).version, "v2");
  a.go();
  const said = await a.done;
  assert.equal(said.name, "Refusal", JSON.stringify(said));
  assert.match(said.said!, /Nothing was written/);
  assert.deepEqual(j.files(), ["Two v1.json", "Two v2.json"]);
  assert.deepEqual(j.kept(), ["design v1", "design v2", "check v2"]);
});

test("E22: a lock from another computer, or an old one with no number in it, is judged by its age alone", async () => {
  for (const text of ["", `some-other-computer ${process.pid} mark`]) {
    const j = job();
    fs.mkdirSync(path.dirname(j.lock), { recursive: true });
    fs.writeFileSync(j.lock, text);
    const a = j.save(21);
    assert.equal(await Promise.race([a.done, wait(4000)]), undefined, "a new one is waited for");
    ago(j.lock, 11);
    assert.equal((await a.done).version, "v2");
  }
});
