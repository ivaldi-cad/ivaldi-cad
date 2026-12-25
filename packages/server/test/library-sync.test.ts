// L2. Only local files in temporary folders stand in for the two computers and their sync program.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SCHEMA, type Design } from "@gerarden-cad/core";
import * as library from "../src/library.ts";
import { hashOf } from "../src/journal.ts";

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
    await assert.rejects(library.openLibraryDesign(row, dir), /still coming/i);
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
