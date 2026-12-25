// Step L1: the design library. The folders a person keeps, one list of every design in them, and the cache behind it.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SCHEMA } from "@gerarden-cad/core";
import { addFolder, find, folders, markForNew, removeFolder, scan, SORTS, turnFolder, type Listed } from "../src/library.ts";
import { hashOf } from "../src/journal.ts";
import { madeUp, makeDesigns } from "../../../tools/library-designs.ts";

/** A data folder and a place for source folders, both gone when the test ends. */
function place(t: TestContext) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-library-")));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, "data");
  const folder = (name: string) => { const f = path.join(root, name); fs.mkdirSync(f, { recursive: true }); return f; };
  return { root, dir, folder, list: path.join(dir, "library", "folders.json"), cache: path.join(dir, "library", "cache.json") };
}
const put = (folder: string, file: string, design: unknown = madeUp(1)) => {
  const full = path.join(folder, file);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, typeof design === "string" ? design : JSON.stringify(design, null, 2));
  return full;
};
/** Every file under a folder: name, size, times and contents. */
const everything = (root: string) => (fs.readdirSync(root, { recursive: true }) as string[]).sort().map((name) => {
  const f = path.join(root, name), s = fs.statSync(f);
  return { name, size: s.size, mtime: s.mtimeMs, ctime: s.ctimeMs, holds: s.isFile() ? crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex") : "" };
});
/** As if the files were written 10 seconds ago: only one that has been still for a while is trusted from the cache. */
const later = (t: TestContext) => t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 10000 });
const middle = (times: number[]) => times.toSorted((a, b) => a - b)[Math.floor(times.length / 2)]!;

test("the list starts with Ivaldi's own folder; folders are added, marked, turned off and taken out", (t) => {
  const { dir, folder } = place(t), one = folder("one"), two = folder("two"), own = path.join(dir, "designs");
  assert.deepEqual(folders(dir), [{ path: own, real: own, on: true, forNew: true }]);
  addFolder(one, dir);
  addFolder(two, dir);
  assert.deepEqual(markForNew(two, dir).map((f) => f.forNew), [false, false, true], "one folder has the mark");
  assert.deepEqual(turnFolder(two, false, dir)[2], { path: two, real: two, on: false, forNew: false }, "one that is off is not for new designs");
  assert.throws(() => markForNew(two, dir), /turned off, so new designs in it would not show/);
  assert.deepEqual(turnFolder(two, true, dir)[2], { path: two, real: two, on: true, forNew: false });
  assert.deepEqual(removeFolder(own, dir).map((f) => f.path), [one, two]);
  assert.deepEqual(folders(dir).map((f) => f.path), [one, two]);
});

test("Ivaldi's own place in the data folder is never a source folder, nor one inside it or around it, by any name; a design kept there stays as it was", async (t) => {
  const { root, dir, cache, list } = place(t), home = path.dirname(cache);
  assert.throws(() => addFolder(root, dir), /holds the place Ivaldi keeps/, "before the place is even made");
  const design = put(home, "cache.json"), other = put(home, "folders.json"), was = everything(home);
  fs.mkdirSync(path.join(home, "inner"));
  const link = path.join(root, "shortcut"), around = path.join(root, "around");
  fs.symlinkSync(home, link, "junction");
  fs.symlinkSync(dir, around, "junction");
  const names = [home, home + path.sep, path.join(home, "inner"), dir, root, link, path.join(link, "inner"), around];
  if (process.platform === "win32") {
    names.push(home.toUpperCase());
    names.push(spawnSync("cmd", ["/d", "/c", `for %I in ("${home}") do @echo %~sI`], { encoding: "utf8", windowsVerbatimArguments: true }).stdout.trim());
  }
  for (const n of names) assert.throws(() => addFolder(n, dir), /the place Ivaldi keeps/, n);
  assert.throws(() => folders(dir), /cannot be read: it is not a list Ivaldi made/);
  await assert.rejects(scan({ dir }), /not a list Ivaldi made/);
  fs.rmSync(other);
  const now = await scan({ dir });
  assert.match(now.note!, /cache\.json is not a file Ivaldi made, so it was left as it is/);
  assert.deepEqual(everything(home).filter((f) => f.name === "cache.json"), was.filter((f) => f.name === "cache.json"));
  // A list from another hand that names the place all the same: still nothing in it is listed or written over.
  addFolder(path.dirname(put(path.join(root, "one"), "a.json")), dir);
  fs.writeFileSync(list, fs.readFileSync(list, "utf8").replaceAll(JSON.stringify(path.join(root, "one")), JSON.stringify(home)));
  assert.deepEqual((await scan({ dir })).designs, []);
  assert.equal(JSON.parse(fs.readFileSync(design, "utf8")).item, madeUp(1).item);
});

test("a folder is in the list once, whichever of its names came first, also when it is away", (t) => {
  const { root, dir, folder } = place(t), one = folder("one"), inner = folder("one/inner"), link = path.join(root, "shortcut");
  fs.symlinkSync(one, link, "junction");
  addFolder(link, dir);
  assert.equal(folders(dir)[1]!.path, link, "kept as it was typed");
  assert.throws(() => addFolder(one, dir), /already in the list/);
  assert.throws(() => addFolder(inner, dir), /is inside/);
  // The shortcut is gone, so only the real place it had can tell.
  fs.renameSync(link, path.join(root, "elsewhere"));
  assert.throws(() => addFolder(one, dir), /already in the list/);
  assert.throws(() => addFolder(inner, dir), /is inside/);
  assert.deepEqual(removeFolder(one, dir).length, 1, "taken out by its real name");
});

test("a folder that cannot join the list is refused in words, and the list stays as it was", (t) => {
  const { root, dir, folder } = place(t), one = folder("up/one"), inner = folder("up/one/inner"), beside = folder("up/one more");
  addFolder(one, dir);
  const was = folders(dir), file = put(one, "a.json");
  assert.throws(() => addFolder(one, dir), /already in the list/);
  assert.throws(() => addFolder(inner, dir), /is inside .* listed already/);
  assert.throws(() => addFolder(folder("up"), dir), /holds .* Take that one out first/);
  assert.throws(() => addFolder(file, dir), /is a file/);
  assert.throws(() => addFolder(path.join(root, "nowhere"), dir), /cannot be added: it is not there/);
  assert.throws(() => addFolder(" ", dir), /Say which folder/);
  const link = path.join(root, "same one");
  fs.symlinkSync(one, link, "junction");
  assert.throws(() => addFolder(link, dir), /already in the list/, "by another name");
  assert.throws(() => removeFolder(inner, dir), /is not in the list/);
  assert.deepEqual(folders(dir), was);
  assert.equal(addFolder(beside, dir).length, 3, "a name that only starts the same is another folder");
});

test("Part of E58 (the list of folders; the other settings are not the library's): after a restart it is as it was left", (t) => {
  const { dir, folder } = place(t);
  addFolder(folder("one"), dir);
  addFolder(folder("two"), dir);
  turnFolder(folder("one"), false, dir);
  const left = markForNew(folder("two"), dir);
  const again = spawnSync(process.execPath, ["--input-type=module", "-e", `
    const { folders } = await import(${JSON.stringify(new URL("../src/library.ts", import.meta.url).href)});
    process.stdout.write(JSON.stringify(folders()));`], { encoding: "utf8", env: { ...process.env, IVALDI_DATA: dir } });
  assert.equal(again.status, 0, again.stderr);
  assert.deepEqual(JSON.parse(again.stdout), left);
});

test("a list of folders that cannot be read is said in words, and no change or look ever writes over it", async (t) => {
  const { dir, folder, list } = place(t), one = folder("one"), two = folder("two");
  addFolder(one, dir);
  const whole = fs.readFileSync(list, "utf8");
  for (const bad of [whole.slice(0, -20), "", "null", "[]", '{"folders":[{"path":"designs","on":true,"forNew":true}]}', '{"folders":[{"path":7}]}']) {
    fs.writeFileSync(list, bad);
    assert.throws(() => folders(dir), /list of library folders cannot be read: (the file is (damaged|empty)|it is not a list Ivaldi made)\. .*Nothing was changed/);
    assert.throws(() => addFolder(two, dir), /cannot be read/);
    assert.throws(() => removeFolder(one, dir), /cannot be read/);
    await assert.rejects(scan({ dir }), /cannot be read/);
    assert.equal(fs.readFileSync(list, "utf8"), bad, "left as it is");
  }
});

test("a virus scanner that holds the list for a moment does not lose a change, and one that never lets go is said", (t) => {
  const { dir, folder, list } = place(t), real = fs.renameSync;
  let refusals = 3;
  t.mock.method(fs, "renameSync", (...a: Parameters<typeof real>) => { if (refusals-- > 0) throw Object.assign(new Error("EPERM: held"), { code: "EPERM" }); real(...a); });
  assert.equal(addFolder(folder("one"), dir).length, 2);
  assert.equal(folders(dir).length, 2);
  refusals = Infinity;
  const was = fs.readFileSync(list, "utf8");
  assert.throws(() => addFolder(folder("two"), dir), /was not changed: .*another program holds it \(EPERM\)/);
  assert.equal(fs.readFileSync(list, "utf8"), was);
  assert.deepEqual(fs.readdirSync(path.dirname(list)), ["folders.json"], "no spare copy is left");
});

test("one list of every design in every folder that is on, with what the file itself says", async (t) => {
  const { dir, folder } = place(t), one = folder("one"), two = folder("two"), three = folder("three");
  put(one, "Some Folder/my own name.JSON", { ...madeUp(3), customer: "Heron House", job: "Lobby", item: "Bench", version: "v7" });
  put(two, "b.json", madeUp(4));
  put(three, "c.json", madeUp(5));
  put(two, "notes.txt", "not listed");
  put(two, ".sync/old.json", madeUp(6));
  for (const f of [one, two, three]) addFolder(f, dir);
  turnFolder(three, false, dir);
  const { designs, folders: states } = await scan({ dir });
  assert.deepEqual(designs.map((d) => [d.folder, d.file]), [[one, "Some Folder/my own name.JSON"], [two, "b.json"]]);
  const d = designs[0]!, at = path.join(one, d.file);
  assert.deepEqual([d.name, d.customer, d.job, d.item, d.version, d.changed, d.sha256], ["my own name", "Heron House", "Lobby", "Bench", "v7", fs.statSync(at).mtime.toISOString(), hashOf(JSON.parse(fs.readFileSync(at, "utf8")))]);
  assert.deepEqual(states.map((f) => [f.on, f.there, f.designs, f.notes.length]), [[true, true, 0, 0], [true, true, 1, 0], [true, true, 1, 0], [false, true, 0, 0]]);
});

test("a folder that is not there is marked so, and the others still list", async (t) => {
  const { dir, folder } = place(t), one = folder("one"), two = folder("two");
  put(one, "a.json");
  put(two, "b.json");
  addFolder(one, dir);
  addFolder(two, dir);
  await scan({ dir });
  fs.renameSync(one, `${one} away`);
  let now = await scan({ dir });
  assert.deepEqual(now.designs.map((d) => d.file), ["b.json"]);
  assert.deepEqual([now.folders[1]!.there, now.folders[1]!.notes], [false, ["This folder cannot be read: it is not there."]]);
  assert.equal(removeFolder(one, dir).length, 2, "it can be taken out while it is away");
  fs.renameSync(`${one} away`, one);
  addFolder(one, dir);
  now = await scan({ dir });
  assert.equal(now.designs.length, 2, "back again");
});

test("search takes a few letters of any field, sort goes by each field, and one folder can be picked", () => {
  const row = (o: Partial<Listed>): Listed => ({ folder: path.resolve("one"), file: "x.json", name: "x", customer: "", job: "", item: "", version: "", changed: "", size: 1, mtimeMs: 1, ctimeMs: 1, ...o });
  const rows = [
    row({ name: "p", file: "p.json", customer: "Heron House", job: "Lobby", item: "Bench", version: "v10", changed: "2026-01-02" }),
    row({ name: "q", file: "sub/q.json", customer: "alder Café", job: "Kitchen", item: "Table", version: "v2", changed: "2026-01-03", folder: path.resolve("two") }),
    row({ name: "r", file: "r.json", cannotOpen: "the file is empty" }),
  ];
  const names = (o: Parameters<typeof find>[1]) => find(rows, o).map((d) => d.name).join("");
  assert.deepEqual(["hero", "lob", "BENCH", "sub/q", "cafe", "her ben", "r.js", "her tab", "  "].map((search) => names({ search })), ["p", "p", "p", "q", "q", "p", "r", "", "pqr"]);
  assert.deepEqual(SORTS.map((sort) => names({ sort })), ["pqr", "qpr", "qpr", "pqr", "qpr", "pqr", "prq"]);
  assert.equal(names({ sort: "customer", reverse: true }), "pqr", "one with no customer is last either way");
  assert.equal(names({ folder: "two" }), "q");
  assert.deepEqual(rows.map((r) => r.name), ["p", "q", "r"], "the list itself keeps its order");
});

test("part of E38 (the design file; STEP and DXF come in with step 2.4): each damaged file is listed with the reason and never stops the list", async (t) => {
  const { dir, folder } = place(t), one = folder("one"), good = JSON.stringify(madeUp(1), null, 2);
  const cases: [string, string, RegExp][] = [
    ["empty", "", /the file is empty/],
    ["other", '{"name":"something else"}', /not an Ivaldi design/],
    ["nothing", "null", /not an Ivaldi design/],
    ["binary", "\u0000\u0001PK", /damaged or cut short/],
    ["newer", good.replace(SCHEMA, "gerarden-cad/design@999"), /saved by a newer Ivaldi/],
    ["billion", good.replace('"drawn": [', '"drawn": { "length": 1000000000, "was": [').replace(/\]\s*\}$/, "] } }"), /"drawn" must be a list/],
    ["digits", good.replace('"w": 9', `"w": ${"9".repeat(400)}`), /./],
    ["deep", good.replace('"params": {}', `"params": {"a":${"[".repeat(200000)}${"]".repeat(200000)}}`), /lists inside lists/],
    ["nameless", good.replace(/"customer": "[^"]*"/, '"customer": ""'), /"customer" must be/],
  ];
  for (const [name, text] of cases) put(one, `${name}.json`, text);
  fs.closeSync(fs.openSync(put(one, "huge.json", ""), "r+"));
  fs.truncateSync(path.join(one, "huge.json"), 300 * 2 ** 20);
  put(one, "good.json", good);
  // Cut short at 100 places, and 100 single letters swapped, the same ones every time.
  for (let i = 0; i < 100; i++) put(one, `cut/${i}.json`, good.slice(0, 1 + Math.floor((good.length - 3) * i / 100)));
  for (let i = 0; i < 100; i++) { const at = (i * 7919) % good.length; put(one, `swapped/${i}.json`, `${good.slice(0, at)}${"#}7x\""[i % 5]}${good.slice(at + 1)}`); }
  addFolder(one, dir);
  const was = everything(one), t0 = performance.now(), before = process.memoryUsage().rss;
  const designs = (await scan({ dir, waitMs: 60000 })).designs.flatMap((d) => [d, ...d.copies ?? []]); // a swapped letter can leave the same design
  assert.ok(performance.now() - t0 < 10000, "within 10 s");
  assert.ok(process.memoryUsage().rss - before < 2 ** 30, "under 1 GB");
  const why = new Map(designs.map((d) => [d.file, d.cannotOpen]));
  assert.equal(designs.length, cases.length + 2 + 200, "every file is listed");
  for (const [name, , words] of cases) assert.match(why.get(`${name}.json`) ?? "", words, name);
  assert.match(why.get("huge.json")!, /far too large for a design \(300 MB\)/);
  assert.equal(why.get("good.json"), undefined);
  for (let i = 0; i < 100; i++) assert.match(why.get(`cut/${i}.json`)!, /damaged or cut short/, `cut ${i}`);
  const says = designs.find((d) => d.file === "newer.json")!;
  assert.equal(says.customer, madeUp(1).customer, "what it says of itself can still be searched");
  assert.deepEqual(everything(one), was, "nothing was written");
});

test("a file that may not be read is listed with the reason, and is tried again the next time", async (t) => {
  const { dir, folder } = place(t), one = folder("one");
  put(one, "a.json");
  put(one, "b.json", madeUp(2));
  addFolder(one, dir);
  const read = fs.promises.readFile;
  const m = t.mock.method(fs.promises, "readFile", (async (...a: Parameters<typeof read>) => {
    if (String(a[0]).endsWith("a.json")) throw Object.assign(new Error("no"), { code: "EACCES" });
    return read(...a);
  }) as typeof read);
  assert.deepEqual((await scan({ dir })).designs.map((d) => d.cannotOpen), ["this computer does not let you read it", undefined]);
  m.mock.restore();
  assert.deepEqual((await scan({ dir })).designs.map((d) => d.cannotOpen), [undefined, undefined]);
});

test("a link that leads out of the folder, or round in a ring, is not followed, and the folder says so", async (t) => {
  const { dir, folder } = place(t), one = folder("one"), outside = folder("outside");
  put(outside, "secret.json");
  put(one, "a.json");
  fs.symlinkSync(outside, path.join(one, "out"), "junction");
  fs.symlinkSync(one, path.join(one, "round"), "junction");
  addFolder(one, dir);
  const now = await scan({ dir });
  assert.deepEqual(now.designs.map((d) => d.file), ["a.json"]);
  assert.deepEqual(now.folders[1]!.notes, ["2 links inside it were not followed: only what is really in the folder is listed."]);
});

test("the first look hands over every name before it reads, and a folder that hangs does not hold up the others", async (t) => {
  const { dir, folder } = place(t), slow = folder("slow"), quick = folder("quick");
  for (let i = 0; i < 30; i++) put(quick, `sub ${i % 3}/${i}.json`, madeUp(i));
  put(slow, "s.json");
  addFolder(slow, dir);
  addFolder(quick, dir);
  let go = () => {};
  const waits = new Promise<void>((r) => { go = r; }), stat = fs.promises.stat;
  t.mock.method(fs.promises, "stat", (async (...a: Parameters<typeof stat>) => { if (String(a[0]).startsWith(slow)) await waits; return stat(...a); }) as typeof stat);
  const seen: Listed[] = [];
  let finished = false, all = () => {};
  const quickDone = new Promise<void>((r) => { all = r; });
  const whole = scan({ dir, waitMs: 60000, onFound: (rows) => { seen.push(...rows); if (seen.filter((d) => !d.reading).length === 30) all(); } }).then((l) => { finished = true; return l; });
  const late = setTimeout(() => go(), 20000); // so that a fault fails here and does not hang
  await Promise.race([quickDone, waits]);
  clearTimeout(late);
  assert.equal(seen.length, 60, "all 30 of the quick folder, found and then read, and nothing of the slow one yet");
  assert.equal(finished, false, "the slow folder is still being waited for");
  assert.ok(seen.slice(0, 30).every((d) => d.reading && d.name && !d.customer), "30 names came before the first design was read");
  assert.ok(seen.slice(30).every((d) => !d.reading && d.customer));
  go();
  assert.equal((await whole).designs.length, 31);
});

test("a file changed to the same length within one tick of a slow clock is read again: the list shows the right customer", async (t) => {
  const { dir, folder } = place(t), one = folder("one"), real = fs.promises.stat, tick = Math.floor(Date.now() / 2000) * 2000;
  t.mock.method(fs.promises, "stat", (async (...a: Parameters<typeof real>) => Object.assign((await real(...a))!, { mtimeMs: tick, ctimeMs: tick, mtime: new Date(tick) })) as typeof real);
  put(one, "a.json", { ...madeUp(1), customer: "Heron House" });
  addFolder(one, dir);
  assert.equal((await scan({ dir })).designs[0]!.customer, "Heron House");
  put(one, "a.json", { ...madeUp(1), customer: "Birch House" });
  assert.equal((await scan({ dir })).designs[0]!.customer, "Birch House");
});

test("a folder that hangs does not hold up the finished list: it is named as still being read, with what is known of it", async (t) => {
  const { dir, folder } = place(t), slow = folder("slow"), quick = folder("quick");
  put(slow, "s.json");
  put(quick, "q.json", madeUp(2));
  addFolder(slow, dir);
  addFolder(quick, dir);
  let go = () => {};
  const waits = new Promise<void>((r) => { go = r; }), real = fs.promises.readdir, late: Listed[] = [];
  const held = t.mock.method(fs.promises, "readdir", (async (...a: [string]) => { if (String(a[0]).startsWith(slow)) await waits; return real(...a); }) as unknown as typeof real);
  let now = await scan({ dir, waitMs: 300, onFound: (rows) => late.push(...rows) });
  assert.deepEqual(now.designs.map((d) => d.file), ["q.json"]);
  assert.deepEqual([now.folders[1]!.looking, now.folders[1]!.designs, now.folders[1]!.notes], [true, undefined, ["This folder is still being read, so there may be more in it. Look again in a moment."]]);
  assert.equal(now.folders[2]!.looking, undefined);
  const told = late.length;
  go();
  await new Promise((r) => setTimeout(r, 100)); // time for a call that must not come
  assert.equal(late.length, told, "nothing calls back after the answer");
  held.mock.restore();
  assert.equal((await scan({ dir })).designs.length, 2);
  // Known from last time, it is listed while the folder hangs, and stays in the cache.
  t.mock.method(fs.promises, "readdir", (async (...a: [string]) => (String(a[0]).startsWith(slow) ? new Promise(() => {}) : real(...a))) as unknown as typeof real);
  for (let i = 0; i < 2; i++) { now = await scan({ dir, waitMs: 300 }); assert.deepEqual(now.designs.map((d) => [d.file, d.customer]), [["s.json", madeUp(1).customer], ["q.json", madeUp(2).customer]]); }
});

test("the files are the truth: a cache thrown away, damaged or made by hand gives the same list and the same cache again", async (t) => {
  const { root, dir, cache } = place(t), sources = makeDesigns(path.join(root, "src"), 80);
  for (const s of sources) addFolder(s, dir);
  put(sources[0]!, "bad.json", "{");
  later(t);
  const first = await scan({ dir }), bytes = fs.readFileSync(cache);
  const row = JSON.parse(bytes.toString()) as { designs: Listed[] };
  assert.equal(row.designs.length, 81);
  assert.doesNotMatch(bytes.toString(), /weight|check|pass/i, "no weight and no check result is kept");
  for (const spoil of [() => fs.rmSync(cache), () => fs.writeFileSync(cache, bytes.subarray(0, 900)), () => fs.writeFileSync(cache, JSON.stringify({ ...row, designs: [{ ...row.designs[0], customer: 7 }] })), () => fs.writeFileSync(cache, JSON.stringify({ ...row, reader: "another Ivaldi", designs: row.designs.map((d) => ({ ...d, customer: "Read another way" })) }))]) {
    spoil();
    assert.deepEqual(await scan({ dir }), first);
    assert.ok(fs.readFileSync(cache).equals(bytes), "byte for byte");
  }
});

test("with the cache built only a changed file is read again, and a changed design can be told from the old one (what E63's pictures need)", async (t) => {
  const { dir, folder } = place(t), one = folder("one");
  for (let i = 0; i < 5; i++) put(one, `${i}.json`, madeUp(i));
  const at = path.join(one, "2.json"), date = new Date("2026-01-02T03:04:05Z");
  fs.utimesSync(at, date, date);
  addFolder(one, dir);
  later(t);
  const first = await scan({ dir }), read = t.mock.method(fs.promises, "readFile");
  await scan({ dir });
  assert.equal(read.mock.callCount(), 0);
  // The same length and the same date, as a sync program may leave it.
  fs.writeFileSync(at, fs.readFileSync(at, "utf8").replace('"h": 4', '"h": 5'));
  fs.utimesSync(at, date, date);
  const next = await scan({ dir });
  assert.equal(read.mock.callCount(), 1);
  assert.deepEqual(next.designs.filter((d, i) => d.sha256 !== first.designs[i]!.sha256).map((d) => d.file), ["2.json"]);
});

test("a folder turned off or taken out keeps every file as it was: names, sizes, times and contents", async (t) => {
  const { root, dir } = place(t), [one, two] = makeDesigns(path.join(root, "src"), 80);
  addFolder(one!, dir);
  addFolder(two!, dir);
  await scan({ dir });
  const was = everything(path.join(root, "src"));
  assert.ok(was.length > 80);
  turnFolder(one!, false, dir);
  removeFolder(two!, dir);
  assert.equal((await scan({ dir })).designs.length, 0);
  assert.deepEqual(everything(path.join(root, "src")), was);
});

test("2,000 designs in four folders: with the cache built the list takes under 1 second and a search under a tenth", async (t) => {
  const { root, dir } = place(t), sources = makeDesigns(path.join(root, "src"));
  for (const s of sources) addFolder(s, dir);
  later(t);
  let t0 = performance.now();
  const { designs } = await scan({ dir, waitMs: 60000 });
  const first = performance.now() - t0;
  assert.equal(designs.length, 2000);
  assert.ok(designs.every((d) => !d.cannotOpen));
  const lists: number[] = [], searches: number[] = [];
  for (let i = 0; i < 9; i++) {
    t0 = performance.now();
    const now = await scan({ dir });
    lists.push(performance.now() - t0);
    t0 = performance.now();
    assert.equal(find(now.designs, { search: "her ben", sort: "changed" }).length, designs.filter((d) => /heron/i.test(d.customer) && /bench/i.test(d.item)).length);
    searches.push(performance.now() - t0);
  }
  t.diagnostic(`first look ${first.toFixed(0)} ms; list, middle of 9: ${middle(lists).toFixed(0)} ms; search, middle of 9: ${middle(searches).toFixed(1)} ms`);
  assert.ok(middle(lists) < 1000, `the list took ${middle(lists)} ms`);
  assert.ok(middle(searches) < 100, `a search took ${middle(searches)} ms`);
});
