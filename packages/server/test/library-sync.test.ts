// L2. Only local files in temporary folders stand in for the two computers and their sync program.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { SCHEMA, type Design } from "@gerarden-cad/core";
import * as library from "../src/library.ts";
import { hashOf, history, journalFile, readJournal, record, recordDesign, recording, verify, type Entry } from "../src/journal.ts";

const shelf: Design = { schema: SCHEMA, customer: "QA", job: "Room", item: "Shelf", version: "v1", qty: 1,
  template: "table.leg@1", params: { kind: "coffee", L: 48 }, overrides: [] };

function shop(t: TestContext) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-sync-")));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  const dir = path.join(root, "local"), folder = path.join(root, "shared");
  fs.mkdirSync(folder);
  library.addFolder(folder, dir);
  const put = (name: string, body: string | Design = shelf) => {
    const file = path.join(folder, name);
    fs.writeFileSync(file, typeof body === "string" ? body : JSON.stringify(body));
    return file;
  };
  return { root, dir, folder, put };
}
type Shop = ReturnType<typeof shop>;
const who = { by: "Blue", why: "Another" };
const listed = async (pc: Shop, file: string) => {
  const row = (await library.scan({ dir: pc.dir })).designs.flatMap(d => [d, ...d.copies ?? []]).find(d => d.file === file);
  assert.ok(row, `${file} is not in the list`);
  return library.openLibraryDesign(row, pc.dir);
};
const saves = (folder: string) => fs.readdirSync(folder).filter(f => / v\d+ [0-9a-f]{16}\.json$/.test(f)).sort();
const kept = (pc: Shop) => history("QA Room", pc.dir).map(e => `${e.kind} ${e.version}`);
/** Something happens to the folder after Save has looked at it, while the new file is still under its spare name. */
const meanwhile = (t: TestContext, folder: string, fn: () => void) => {
  const real = fs.writeFileSync;
  let done = false;
  return t.mock.method(fs, "writeFileSync", (at: string, ...rest: unknown[]) => {
    (real as (...a: unknown[]) => void)(at, ...rest);
    if (!done && path.dirname(String(at)) === folder && String(at).endsWith(".tmp")) { done = true; fn(); }
  });
};
/** What a person must never be shown. */
const RAW = /ENOENT|EPERM|EACCES|EBUSY|ENOSPC|no such file|not permitted/;
const inWords = (says: RegExp) => (e: Error) => { assert.equal(e.name, "Refusal", e.stack); assert.doesNotMatch(e.message, RAW); assert.match(e.message, says); return true; };

test("E38: a short, empty or still changing file waits for the rest and becomes usable by itself", async t => {
  const { dir, put } = shop(t);
  put("Empty.json", "");
  put("Short.json", JSON.stringify(shelf).slice(0, -2));
  put("Table.json");
  const spare = put("Table.json.tmp", "still writing");
  const first = await library.scan({ dir });
  assert.equal(first.designs.length, 3);
  for (const row of first.designs) {
    assert.equal(row.syncing, true, row.name);
    assert.match(row.cannotOpen!, /still coming/i);
    assert.equal(row.sha256, undefined);
    await assert.rejects(library.openLibraryDesign(row, dir), (e: Error) => /still coming/i.test(e.message) && !/damaged/i.test(e.message));
  }
  const whole = [{ ...shelf, item: "Empty" }, { ...shelf, item: "Short" }, shelf];
  put("Empty.json", whole[0]);
  put("Short.json", whole[1]);
  fs.unlinkSync(spare);
  const ready = (await library.scan({ dir })).designs;
  assert.deepEqual(ready.map(d => d.sha256), whole.map(hashOf));
  assert.deepEqual((await library.openLibraryDesign(ready[0]!, dir)).design, whole[0]);
});

test("E38: a file that never finishes is called damaged after 10 minutes without a change here, and opens by itself when the rest comes", async t => {
  const { dir, put } = shop(t), cut = JSON.stringify(shelf).slice(0, -20);
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const at = put("Short.json", cut), empty = put("Empty.json", "");
  // The sync program keeps the time of the other computer: a file from last year has only just arrived here.
  const old = new Date("2026-01-02T03:04:05Z");
  for (const f of [at, empty]) fs.utimesSync(f, old, old);
  const look = async (minutes: number) => { t.mock.timers.tick(minutes * 60000); return (await library.scan({ dir })).designs; };
  for (const d of await look(0)) assert.match(d.cannotOpen!, /still coming/i);
  for (const d of await look(9)) assert.match(d.cannotOpen!, /still coming/i);
  for (const d of await look(1)) {
    assert.match(d.cannotOpen!, /not changed for 10 minutes.*may be damaged.*sync program.*computer it came from/i);
    assert.equal(d.syncing, undefined);
    await assert.rejects(library.openLibraryDesign(d, dir), inWords(/not changed for 10 minutes/));
  }
  put("Short.json", cut + '"over');
  assert.match((await look(0)).find(d => d.name === "Short")!.cannotOpen!, /still coming/i, "it moved again, so the 10 minutes start again");
  put("Short.json");
  assert.equal((await look(1)).find(d => d.name === "Short")!.sha256, hashOf(shelf));
});

test("E38: a temporary file left behind by a program that stopped holds its design up for 10 minutes, not for good", async t => {
  const { dir, put } = shop(t);
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  put("Table.json");
  const spare = put("Table.json.tmp", "still");
  const look = async (minutes: number) => { t.mock.timers.tick(minutes * 60000); return (await library.scan({ dir })).designs[0]!; };
  assert.equal((await look(0)).syncing, true);
  fs.appendFileSync(spare, " writing");
  assert.equal((await look(9)).syncing, true);
  assert.equal((await look(9)).syncing, true, "the temporary file grew 9 minutes ago");
  for (let n = 0; n < 2; n++) assert.equal((await look(1)).sha256, hashOf(shelf));
});

test("An online only design is listed and searchable without opening its contents, even after a cached local copy", async t => {
  const { dir, put } = shop(t);
  put("Offline.json");
  put("Recall.json");
  put("Here.json");
  await library.scan({ dir });
  const real = fs.promises.readFile, reads: string[] = [];
  t.mock.method(fs.promises, "readFile", (...args: Parameters<typeof real>) => {
    reads.push(path.basename(String(args[0])));
    return real(...args);
  });
  const attributes = async (files: string[]) => files.map(f => f.endsWith("Offline.json") ? 0x1000 : f.endsWith("Recall.json") ? 0x400000 : 0);
  const result = await library.scan({ dir, attributes });
  assert.deepEqual(result.designs.filter(d => d.onlineOnly).map(d => d.name), ["Offline", "Recall"]);
  assert.equal(library.find(result.designs, { search: "recall" })[0]?.onlineOnly, true);
  assert.equal(result.designs[0]?.sha256, hashOf(shelf));
  assert.deepEqual(reads, ["Here.json"]);
  reads.length = 0;
  const unknown = await library.scan({ dir, attributes: async () => { throw new Error("unavailable"); } });
  assert.equal(unknown.designs.length, 3);
  assert.ok(unknown.designs.every(d => d.cannotOpen?.includes("could not check")));
  assert.deepEqual(reads, []);
});

test("E23: three sync names are copies beside their design, including in a search, and another job stays separate", async t => {
  const { dir, put } = shop(t);
  const names = ["Table (1).json", "Table (Computer's conflicted copy 2026-12-25).json", "Table-COMPUTER.json"];
  for (const [i, name] of names.entries()) put(name, { ...shelf, qty: i + 2 });
  const first = put("Table.json");
  put("Table-OTHER.json", { ...shelf, job: "Elsewhere" });
  for (let look = 0; look < 2; look++) {
    const now = await library.scan({ dir });
    assert.equal(now.designs.length, 2);
    const group = library.find(now.designs, { search: "conflicted" })[0]!;
    assert.equal(group.file, "Table.json");
    assert.deepEqual(group.copies?.map(d => d.file), names);
    assert.equal(new Set(group.copies?.map(d => d.sha256)).size, 3);
  }
  const nested = put("Table (1) (1).json", { ...shelf, qty: 8 });
  const again = (await library.scan({ dir })).designs.find(d => d.file === "Table.json")!;
  assert.equal(again.copies?.length, 4, "the second sync did not hide a copy of a copy");
  fs.unlinkSync(nested);
  fs.unlinkSync(first);
  const left = (await library.scan({ dir })).designs;
  assert.deepEqual(left.flatMap(d => [d.file, ...d.copies?.map(c => c.file) ?? []]).sort(), [...names, "Table-OTHER.json"].sort());
});

test("E23: a longer name of another item does not hide a copy, and one design kept twice is one row whatever the files are called", async t => {
  const { dir, put } = shop(t);
  put("Table.json");
  put("Table-LAPTOP.json", { ...shelf, item: "Stool" });
  put("Table-LAPTOP-2.json", { ...shelf, qty: 2 });
  put("Copy of the kitchen one.json", { ...shelf, qty: 3 });
  const now = (await library.scan({ dir })).designs;
  assert.deepEqual(now.map(d => [d.file, d.copies?.map(c => c.file)]), [["Table.json", ["Copy of the kitchen one.json", "Table-LAPTOP-2.json"]], ["Table-LAPTOP.json", undefined]]);
});

test("E18: a missing folder retains the last list across scans and a slow folder cannot block the rest", async t => {
  const { dir, folder, put } = shop(t);
  put("Earlier.json");
  await library.scan({ dir });
  fs.renameSync(folder, folder + "-away");
  const own = path.join(dir, "designs", "Ready.json");
  fs.writeFileSync(own, JSON.stringify(shelf));
  for (let look = 0; look < 2; look++) {
    const now = await library.scan({ dir });
    assert.equal(now.folders[1]?.there, false);
    assert.equal(now.folders[1]?.lastKnown?.[0]?.file, "Earlier.json");
    assert.deepEqual(now.designs.map(d => d.file), ["Ready.json"]);
  }
  fs.renameSync(folder + "-away", folder);
  const real = fs.promises.stat;
  const paused = t.mock.method(fs.promises, "stat", (...args: Parameters<typeof real>) =>
    args[0] === folder ? new Promise(() => {}) : real(...args));
  const late = await library.scan({ dir, waitMs: 100 });
  assert.equal(late.folders[1]?.slow, true);
  assert.equal(late.folders[1]?.lastKnown?.[0]?.file, "Earlier.json");
  assert.ok(late.designs.find(d => d.file === "Ready.json"));
  let watch: ReturnType<typeof library.watchLibrary> | undefined, timer: NodeJS.Timeout | undefined;
  const answer = new Promise<library.Library>((resolve, reject) => {
    watch = library.watchLibrary({ dir, waitMs: 100, onChange: now => { if (now.folders[1]?.slow) resolve(now); } });
    timer = setTimeout(() => reject(new Error("No slow folder notice")), 3000);
  });
  try {
    const now = await answer;
    assert.ok(now.designs.find(d => d.file === "Ready.json"));
    assert.equal(now.folders[1]?.lastKnown?.[0]?.file, "Earlier.json");
  } finally { clearTimeout(timer); watch?.close(); paused.mock.restore(); }
  assert.ok((await library.scan({ dir })).folders[1]?.there);
});

test("E22, E30: two computers save from v1, both designs are kept and the person can choose either", async t => {
  const a = shop(t), b = shop(t);
  const [one, two] = await Promise.all([a, b].map(async pc => {
    pc.put("Start.json");
    return library.openLibraryDesign((await library.scan({ dir: pc.dir })).designs[0]!, pc.dir);
  }));
  const saved = await library.saveLibraryDesign(one!, { ...shelf, params: { ...shelf.params, L: 50 } }, { by: "Red", why: "Longer" }, a.dir);
  assert.equal(saved.choices.length, 1);
  const incoming = b.put(saved.saved.file, saved.saved.design), before = fs.readFileSync(incoming);
  const both = await library.saveLibraryDesign(two!, { ...shelf, params: { ...shelf.params, L: 52 } }, { by: "Blue", why: "Wider" }, b.dir);
  assert.equal(both.choices.length, 2);
  assert.deepEqual(both.choices.map(c => c.design.params.L).sort(), [50, 52]);
  assert.match(both.message, /choose/i);
  for (const [by, version] of [["Red", "v2"], ["Blue", "v3"]] as const) {
    const chosen = both.choices.find(c => c.by === by)!;
    assert.equal(chosen.design.version, version);
    assert.equal(chosen.at, new Date(chosen.at).toISOString());
    for (const word of [by, version, chosen.at]) assert.ok(both.message.includes(word), both.message);
    const row = (await library.scan({ dir: b.dir })).designs.find(d => d.file === chosen.file)!;
    assert.deepEqual((await library.openLibraryDesign(row, b.dir)).design, chosen.design);
  }
  assert.deepEqual(fs.readFileSync(incoming), before);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(b.folder, "Start.json"), "utf8")), shelf);
  assert.ok(verify("QA Room", b.dir).ok);
});

test("E22: simultaneous disconnected saves have separate files even if sync keeps only one file per name", async t => {
  const a = shop(t), b = shop(t);
  const edits = await Promise.all([a, b].map(async (pc, i) => {
    pc.put("Start.json");
    const opened = await library.openLibraryDesign((await library.scan({ dir: pc.dir })).designs[0]!, pc.dir);
    return (await library.saveLibraryDesign(opened, { ...shelf, qty: i + 2 }, { by: "Writer " + i, why: "More" }, pc.dir)).saved;
  }));
  assert.notEqual(edits[0]!.file.toLowerCase(), edits[1]!.file.toLowerCase());
  b.put(edits[0]!.file, edits[0]!.design);
  const list = (await library.scan({ dir: b.dir })).designs;
  assert.equal(list.length, 2);
  const pair = list.find(d => d.version === "v2")!;
  assert.equal(pair.copies?.length, 1);
  assert.deepEqual([pair.sha256, pair.copies![0]!.sha256].sort(), edits.map(e => hashOf(e.design)).sort());
});

test("E18, E22: simultaneous journal appends survive a sync conflict copy and the next automatic backup", t => {
  const a = shop(t), b = shop(t);
  const backup = path.join(a.root, "backup"), job = "QA Room";
  const line = (by: string) => ({ job, kind: "correction" as const, item: "Shelf", version: "v1", by, why: "Test", data: {} });
  record(line("Start"), a.dir, false);
  fs.cpSync(path.join(a.dir, "journal"), path.join(b.dir, "journal"), { recursive: true });
  record(line("Red"), a.dir, false);
  record(line("Blue"), b.dir, false);
  const at = path.join(a.dir, "journal"), incoming = path.join(at, "QA Room (1).jsonl");
  fs.copyFileSync(journalFile(job, b.dir), incoming, fs.constants.COPYFILE_EXCL);
  assert.deepEqual(history(job, a.dir).map(e => e.by).sort(), ["Blue", "Red", "Start"]);
  const next = recording(() => record(line("Later"), a.dir, backup));
  assert.ok(next.backup.ok, next.backup.message);
  const restored = path.join(a.root, "restored");
  fs.cpSync(backup, path.join(restored, "journal"), { recursive: true });
  assert.deepEqual(history(job, restored).map(e => e.by).sort(), ["Blue", "Later", "Red", "Start"]);
  assert.ok(verify(job, restored).ok);
});

test("E22: a source that changed before the save is refused and stays as it is, and a file that has the new name already is never written over", async t => {
  const pc = shop(t), { dir, folder, put } = pc;
  put("Same.json");
  const row = (await library.scan({ dir })).designs[0]!;
  const opened = await library.openLibraryDesign(row, dir);
  const at = put("Same.json", { ...shelf, version: "v2", qty: 8 }), bytes = fs.readFileSync(at);
  await assert.rejects(library.openLibraryDesign(row, dir), /changed/i);
  await assert.rejects(library.saveLibraryDesign(opened, { ...shelf, qty: 3 }, who, dir), inWords(/changed/i));
  assert.deepEqual(fs.readFileSync(at), bytes);
  assert.deepEqual(saves(folder), []);
  // The clock stands still, so the name of the next save is known: another file takes it at the last moment.
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const again = await listed(pc, "Same.json"), edit = { ...again.design, qty: 4 };
  const first = await library.saveLibraryDesign(again, edit, who, dir), name = path.join(folder, first.saved.file);
  fs.unlinkSync(name);
  const fault = meanwhile(t, folder, () => fs.writeFileSync(name, "Another save"));
  fs.rmSync(path.join(dir, "journal"), { recursive: true });
  await assert.rejects(library.saveLibraryDesign(again, edit, who, dir), inWords(/another file/i));
  fault.mock.restore();
  assert.equal(fs.readFileSync(name, "utf8"), "Another save");
  assert.deepEqual(kept(pc), []);
});

test("E22: what was opened is changed, gone, or in another folder when the new file gets its name: refused in words and nothing is written", async t => {
  const other = { ...shelf, qty: 9 };
  const cases: Record<string, (pc: Shop) => void> = {
    changed: pc => { pc.put("Start.json", other); },
    "cut short": pc => { pc.put("Start.json", JSON.stringify(shelf).slice(0, 40)); },
    gone: pc => fs.unlinkSync(path.join(pc.folder, "Start.json")),
    "folder gone": pc => fs.renameSync(pc.folder, pc.folder + "-away"),
    "another folder": pc => { fs.renameSync(pc.folder, pc.folder + "-away"); fs.mkdirSync(pc.folder); pc.put("Start.json", { ...shelf, customer: "Other" }); },
  };
  for (const [name, happens] of Object.entries(cases)) await t.test(name, async t => {
    const pc = shop(t);
    pc.put("Start.json");
    const opened = await listed(pc, "Start.json");
    const fault = meanwhile(t, pc.folder, () => happens(pc));
    await assert.rejects(library.saveLibraryDesign(opened, { ...shelf, qty: 2 }, who, pc.dir), inWords(/nothing was (written|saved)/i));
    fault.mock.restore();
    for (const f of [pc.folder, pc.folder + "-away"]) if (fs.existsSync(f)) assert.deepEqual(saves(f), []);
    assert.deepEqual(kept(pc), []);
  });
});

test("E18: a file or a folder that goes away while it is read is said in words, and the last list is kept", async t => {
  const pc = shop(t), { dir, folder } = pc;
  const at = pc.put("Start.json"), row = (await library.scan({ dir })).designs[0]!;
  const read = fs.promises.readFile;
  let reads = 0;
  const gone = t.mock.method(fs.promises, "readFile", ((...a: Parameters<typeof read>) => { if (a[0] === at && ++reads === 2) fs.unlinkSync(at); return read(...a); }) as typeof read);
  await assert.rejects(library.openLibraryDesign(row, dir), inWords(/not there/));
  gone.mock.restore();
  assert.equal(reads, 2);
  pc.put("Start.json");
  await library.scan({ dir });
  const list = fs.promises.readdir;
  t.mock.method(fs.promises, "readdir", ((...a: unknown[]) => {
    if (a[0] === folder && a[1] && fs.existsSync(folder)) fs.renameSync(folder, folder + "-away");
    return (list as (...a: unknown[]) => unknown)(...a);
  }) as typeof list);
  for (let look = 0; look < 2; look++) {
    const state = (await library.scan({ dir })).folders[1]!;
    assert.equal(state.there, false, "an empty folder was shown for one that went away");
    assert.match(state.notes.join(" "), /not there/);
    assert.deepEqual(state.lastKnown?.map(d => d.file), ["Start.json"]);
  }
});

const LIBRARY = new URL("../src/library.ts", import.meta.url).href;
/** One save in a program of its own. It stops when its file has just got its name, or before it asks for its turn, until "go" is there. */
const CODE = `
import fs from "node:fs";
const [library, opened, qty, by, dir, stop, go] = JSON.parse(process.env.SAVE);
const { saveLibraryDesign } = await import(library);
const there = fs.existsSync, open = fs.openSync;
const hold = () => { process.stdout.write("STOPPED\\n"); while (!there(go)) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5); };
for (const name of ["linkSync", "renameSync"]) { const real = fs[name]; fs[name] = (a, b) => { real(a, b); if (stop === "named" && / v2 [0-9a-f]{16}\\.json$/.test(b)) hold(); }; }
let held = false;
fs.openSync = (at, ...rest) => { if (stop === "looked" && !held && String(at).endsWith(".lock")) { held = true; hold(); } return open(at, ...rest); };
try { process.stdout.write("DONE " + JSON.stringify(await saveLibraryDesign(opened, { ...opened.design, qty }, { by, why: "More" }, dir)) + "\\n"); }
catch (e) { process.stdout.write("DONE " + JSON.stringify({ said: e.name + ": " + e.message }) + "\\n"); }
`;
type Answer = Awaited<ReturnType<typeof library.saveLibraryDesign>> & { said?: string };
let programs = 0;
function program(t: TestContext, pc: Shop, opened: object, qty: number, stop = "", by = who.by) {
  const go = path.join(pc.root, `go${++programs}`);
  const p = spawn(process.execPath, ["--input-type=module", "-e", CODE], { cwd: import.meta.dirname, stdio: ["ignore", "pipe", "inherit"], windowsHide: true,
    env: { ...process.env, IVALDI_BACKUP: "off", SAVE: JSON.stringify([LIBRARY, opened, qty, by, pc.dir, stop, go]) } });
  t.after(() => p.kill("SIGKILL"));
  let out = "", stopped = () => {};
  const atStop = new Promise<void>(ok => { stopped = ok; });
  p.stdout.on("data", b => { out += b; if (out.includes("STOPPED")) stopped(); });
  const done = new Promise<Answer>(ok => p.on("exit", () => { stopped(); ok(JSON.parse(out.match(/DONE (.*)/)?.[1] ?? "{}")); }));
  return { atStop, done, go: () => fs.writeFileSync(go, ""), kill: async () => { p.kill("SIGKILL"); await done; } };
}

test("E22, E30: Save pressed again finishes the save that was stopped: one file, one design and one check in the record, and the backup", async t => {
  const pc = shop(t), backup = path.join(pc.root, "backup"), env = process.env.IVALDI_BACKUP;
  t.after(() => { if (env === undefined) delete process.env.IVALDI_BACKUP; else process.env.IVALDI_BACKUP = env; });
  pc.put("Start.json");
  const opened = await listed(pc, "Start.json"), edit = { ...shelf, qty: 2 };
  const first = program(t, pc, opened, 2, "named");
  await first.atStop;
  await first.kill();
  const [file] = saves(pc.folder), bytes = fs.readFileSync(path.join(pc.folder, file!));
  assert.deepEqual(kept(pc), [], "it was stopped before the record");
  // Also by a program that was started again since, which has seen the file already.
  process.env.IVALDI_BACKUP = backup;
  for (const again of [opened, await listed(pc, "Start.json"), opened]) {
    const answer = await library.saveLibraryDesign(again, edit, who, pc.dir);
    assert.equal(answer.saved.file, file);
    assert.deepEqual([answer.saved.design.version, answer.choices.length, answer.backup.ok], ["v2", 1, true]);
    assert.deepEqual(saves(pc.folder), [file]);
    assert.deepEqual(fs.readFileSync(path.join(pc.folder, file!)), bytes);
    assert.deepEqual(kept(pc), ["design v1", "design v2", "check v2"]);
    const [copy] = fs.readdirSync(backup);
    assert.deepEqual(fs.readFileSync(path.join(backup, copy!)), fs.readFileSync(journalFile("QA Room", pc.dir)));
    fs.rmSync(backup, { recursive: true }); // it was away, and the next Save makes it again
  }
  // E47: a backup that cannot be made is said, and the next Save makes it.
  fs.writeFileSync(backup, "in the way");
  const missed = await library.saveLibraryDesign(opened, edit, who, pc.dir);
  assert.equal(missed.backup.ok, false);
  assert.match(missed.message, /could not reach the backup folder/i);
  fs.unlinkSync(backup);
  assert.equal((await library.saveLibraryDesign(opened, edit, who, pc.dir)).backup.ok, true);
  assert.equal(fs.readdirSync(backup).length, 1);
  process.env.IVALDI_BACKUP = "off";
  // Another person, another edit and another start are each a save of their own. The same edit stays that one save, whatever came after it.
  const save = async (from: typeof opened, qty: number, by = who.by) => (await library.saveLibraryDesign(from, { ...from.design, qty }, { by, why: "More" }, pc.dir)).saved;
  assert.equal((await save(opened, 2, "Red")).design.version, "v3");
  const v4 = await save(opened, 3);
  assert.equal(v4.design.version, "v4");
  assert.equal((await save(await listed(pc, v4.file), 2)).design.version, "v5");
  assert.equal((await save(opened, 2)).design.version, "v2");
  assert.equal(saves(pc.folder).length, 4);
});

test("E22: two programs save at the same moment: the same edit is one version, also when the first is stopped, and two edits are both kept and shown", async t => {
  for (const [name, qty, killed] of [["the same edit", 2, false], ["the same edit, the first one stopped", 2, true], ["two edits", 3, false]] as const) await t.test(name, async t => {
    const pc = shop(t);
    pc.put("Start.json");
    const opened = await listed(pc, "Start.json");
    const one = program(t, pc, opened, 2, "named"), two = program(t, pc, opened, qty, "looked");
    await Promise.all([one.atStop, two.atStop]); // the second has looked at the folder, and waits for its turn
    two.go();
    if (killed) await one.kill(); else one.go();
    const [a, b] = await Promise.all([one.done, two.done]);
    assert.equal(b.said, undefined);
    if (qty === 2) {
      assert.equal(saves(pc.folder).length, 1);
      if (!killed) assert.deepEqual(a.saved, b.saved);
      assert.deepEqual(kept(pc), ["design v1", "design v2", "check v2"]);
    } else {
      assert.deepEqual([a.saved.design.version, b.saved.design.version], ["v2", "v3"]);
      assert.deepEqual(b.choices.map(c => c.design.qty), [2, 3], "the second is told of the first");
      assert.deepEqual(kept(pc), ["design v1", "design v2", "check v2", "design v3", "check v3"]);
    }
    assert.ok(verify("QA Room", pc.dir).ok);
  });
});

test("E22: a full, locked or link-free disk: Save says in words that it is not saved, leaves no half file, and works once the cause is gone", async t => {
  const pc = shop(t);
  pc.put("Start.json");
  const opened = await listed(pc, "Start.json"), was = fs.readdirSync(pc.folder);
  const fail = (code: string) => { throw Object.assign(new Error(`${code}: put in by the test`), { code }); };
  const write = fs.writeFileSync, rename = fs.renameSync, inFolder = (at: unknown) => path.dirname(String(at)) === pc.folder;
  const faults: [string, RegExp, () => { mock: { restore(): void } }][] = [
    ["ENOSPC", /disk is full/, () => t.mock.method(fs, "writeFileSync", (at: string, text: string, ...rest: unknown[]) => {
      (write as (...a: unknown[]) => void)(at, inFolder(at) ? text.slice(0, 60) : text, ...rest);
      if (inFolder(at)) fail("ENOSPC");
    })],
    ["EPERM", /does not let you write/, () => t.mock.method(fs, "writeFileSync", (at: string, ...rest: unknown[]) => { if (inFolder(at)) fail("EPERM"); (write as (...a: unknown[]) => void)(at, ...rest); })],
    ["EBUSY", /another program has it open/, () => t.mock.method(fs, "renameSync", (from: string, to: string) => { if (inFolder(to)) fail("EBUSY"); rename(from, to); })],
  ];
  for (const [code, says, put] of faults) {
    const fault = put();
    await assert.rejects(library.saveLibraryDesign(opened, { ...shelf, qty: 2 }, who, pc.dir), inWords(says), code);
    fault.mock.restore();
    assert.deepEqual(fs.readdirSync(pc.folder), was, code);
    assert.deepEqual(kept(pc), []);
  }
  for (const name of ["linkSync", "copyFileSync"] as const) t.mock.method(fs, name, () => fail("ENOTSUP")); // a USB stick
  assert.equal((await library.saveLibraryDesign(opened, { ...shelf, qty: 2 }, who, pc.dir)).saved.design.version, "v2");
  assert.equal(saves(pc.folder).length, 1);
});

test("E23: the design a save came from is in the record by its contents, also when another design has its version", async t => {
  const pc = shop(t);
  recordDesign({ ...shelf, qty: 7 }, { by: "Red", why: "The other v1" }, pc.dir);
  pc.put("Start.json");
  await library.saveLibraryDesign(await listed(pc, "Start.json"), { ...shelf, qty: 2 }, who, pc.dir);
  const { entries, chain } = readJournal("QA Room", pc.dir), data = (e: Entry) => e.data as { sha256: string; from?: { sha256: string } };
  const designs = entries.filter(e => e.kind === "design");
  assert.deepEqual(designs.map(e => e.version), ["v1", "v1", "v2"]);
  assert.ok(designs.some(e => data(e).sha256 === data(designs[2]!).from!.sha256), "v2 points at a design that is nowhere");
  assert.match(chain.message, /v1 has different designs. Both are listed/);
});

test("E18: a slow or missing folder elsewhere is never asked for by an open or a save", async t => {
  const pc = shop(t), slow = path.join(pc.root, "slow"), missing = path.join(pc.root, "missing");
  for (const f of [slow, missing]) { fs.mkdirSync(f); library.addFolder(f, pc.dir); }
  pc.put("Start.json");
  const row = (await library.scan({ dir: pc.dir })).designs[0]!, asked: string[] = [];
  fs.rmdirSync(missing);
  for (const name of ["stat", "readdir", "realpath"] as const) {
    const real = fs.promises[name] as (...a: unknown[]) => Promise<unknown>;
    t.mock.method(fs.promises, name, ((...a: unknown[]) => {
      if (![slow, missing].some(f => String(a[0]).startsWith(f))) return real(...a);
      asked.push(String(a[0]));
      return new Promise(() => {});
    }) as never);
  }
  const opened = await library.openLibraryDesign(row, pc.dir);
  await library.saveLibraryDesign(opened, { ...shelf, qty: 2 }, who, pc.dir);
  assert.deepEqual(asked, []);
});

test("E37, E44: odd names come back letter for letter, two that differ only in capitals stay apart, and 20 saves do not make the file grow", async t => {
  const pc = shop(t);
  const items = ["Shelf", "SHELF", "Tafel \u00e9 \u65e5\u672c & (b), a=b; #1", "L" + "o".repeat(200), "50% ^off! 'now'"];
  items.forEach((item, i) => pc.put(`${i}.json`, { ...shelf, item }));
  for (const [i, item] of items.entries()) {
    const { saved } = await library.saveLibraryDesign(await listed(pc, `${i}.json`), { ...shelf, item, qty: 2 }, who, pc.dir);
    assert.deepEqual([saved.design.item, saved.design.version], [item, "v2"]);
    assert.equal((await listed(pc, saved.file)).design.item, item);
  }
  assert.equal(saves(pc.folder).length, items.length);
  let at = await listed(pc, "0.json");
  const sizes: number[] = [];
  for (let i = 0; i < 20; i++) {
    const { saved } = await library.saveLibraryDesign(at, { ...at.design, qty: 3 + i % 2 }, who, pc.dir);
    sizes.push(fs.statSync(path.join(pc.folder, saved.file)).size);
    at = await listed(pc, saved.file);
  }
  assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1, `the file grew: ${sizes}`); // v9 to v10
  assert.equal(history("QA Room", pc.dir).filter(e => e.kind === "design" && e.item === "Shelf").length, 22);
});

test("A read-only design and a path of more than 260 letters open and save; on Windows an offline file stays unopened and one another program holds is said in words", async t => {
  const pc = shop(t), deep = ["a", "b", "c"].map(l => l.repeat(100)).join("/");
  fs.mkdirSync(path.join(pc.folder, deep), { recursive: true });
  const long = pc.put(`${deep}/Long.json`, { ...shelf, item: "Long" }), fixed = pc.put("Fixed.json");
  assert.ok(long.length > 260);
  fs.chmodSync(fixed, 0o444);
  for (const file of [`${deep}/Long.json`, "Fixed.json"]) {
    const opened = await listed(pc, file), { saved } = await library.saveLibraryDesign(opened, { ...opened.design, qty: 2 }, who, pc.dir);
    assert.equal((await listed(pc, saved.file)).design.qty, 2);
  }
  assert.deepEqual(JSON.parse(fs.readFileSync(fixed, "utf8")), shelf);
  if (process.platform !== "win32") return; // the marks and the locks below are Windows' own
  const opened = await listed(pc, "Fixed.json"), odd = pc.put("100% & ^!TEMP! \u65e5\u672c (1).json", { ...shelf, item: "Away" });
  execFileSync(path.join(process.env.SystemRoot!, "System32", "attrib.exe"), ["+O", odd]);
  const row = (await library.scan({ dir: pc.dir })).designs.find(d => d.file === path.basename(odd))!;
  assert.deepEqual([row.onlineOnly, row.sha256, row.item], [true, undefined, ""]);
  await assert.rejects(library.openLibraryDesign(row, pc.dir), inWords(/online only/i));
  const holder = spawn(path.join(process.env.SystemRoot!, "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
    ["-NoProfile", "-NonInteractive", "-Command", "$f = [IO.File]::Open($env:HOLD, 'Open', 'Read', 'None'); 'held'; [Console]::In.ReadLine() | Out-Null; $f.Close()"],
    { env: { ...process.env, HOLD: fixed }, stdio: ["pipe", "pipe", "inherit"], windowsHide: true });
  t.after(() => holder.kill());
  await new Promise(ok => holder.stdout.once("data", ok));
  const before = saves(pc.folder);
  await assert.rejects(library.saveLibraryDesign(opened, { ...shelf, qty: 5 }, who, pc.dir), inWords(/another program has it open/));
  assert.deepEqual(saves(pc.folder), before);
  holder.stdin.end("\n");
  await new Promise(ok => holder.once("exit", ok));
  assert.equal((await library.saveLibraryDesign(opened, { ...shelf, qty: 5 }, who, pc.dir)).saved.design.qty, 5);
});
