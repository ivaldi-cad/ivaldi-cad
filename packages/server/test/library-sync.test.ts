// L2. Only local files in temporary folders stand in for the two computers and their sync program.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SCHEMA, type Design } from "@gerarden-cad/core";
import * as library from "../src/library.ts";
import { hashOf, history, journalFile, record, recording, verify } from "../src/journal.ts";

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
  put("Empty.json");
  put("Short.json");
  fs.unlinkSync(spare);
  const ready = (await library.scan({ dir })).designs;
  assert.deepEqual(ready.map(d => d.sha256), Array(3).fill(hashOf(shelf)));
  assert.deepEqual((await library.openLibraryDesign(ready[0]!, dir)).design, shelf);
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

test("E22: a changed source at the same path is offered by author and a late arrival is never overwritten", async t => {
  const { dir, put } = shop(t);
  put("Same.json");
  const row = (await library.scan({ dir })).designs[0]!;
  const opened = await library.openLibraryDesign(row, dir);
  const changed = { ...shelf, version: "v2", qty: 8 };
  put("Same.json", changed);
  const { recordDesign } = await import("../src/journal.ts");
  recordDesign(changed, { by: "Green", why: "More" }, dir);
  await assert.rejects(library.openLibraryDesign(row, dir), /changed/i);
  const who = { by: "Blue", why: "Another" };
  const answer = await library.saveLibraryDesign(opened, { ...shelf, qty: 3 }, who, dir);
  assert.equal(answer.choices.find(c => c.by === "Green")?.design.qty, 8);
  const target = (await library.scan({ dir })).designs.find(d => d.file === answer.saved.file)!;
  const again = await library.openLibraryDesign(target, dir);
  let claimed = "";
  const link = fs.linkSync;
  t.mock.method(fs, "linkSync", (from: string, to: string) => {
    claimed = to;
    fs.writeFileSync(to, "Another save", { flag: "wx" });
    link(from, to);
  });
  await assert.rejects(library.saveLibraryDesign(again, { ...again.design, qty: 4 }, who, dir), /another file|already exists/i);
  assert.equal(fs.readFileSync(claimed, "utf8"), "Another save");
  assert.equal(history("QA Room", dir).some(e => e.version === "v4"), false);
});
