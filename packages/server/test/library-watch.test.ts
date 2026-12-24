// Step L1: a file added, renamed, changed or removed outside Ivaldi shows up by itself. Each test waits for the list to
// say it, never for a set time; the wait has an end only so that a fault is a failed test and not a hang.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { addFolder, folders, turnFolder, watchLibrary, type Library } from "../src/library.ts";
import { madeUp } from "../../../tools/library-designs.ts";

const put = (full: string, n = 1) => { fs.mkdirSync(path.dirname(full), { recursive: true }); fs.writeFileSync(full, JSON.stringify(madeUp(n))); };

/** A library of folder "one" with a.json in it, watched. until() waits for the list to be as asked. */
function watched(t: TestContext, everyMs = 3600000) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-watch-"))), dir = path.join(root, "data"), one = path.join(root, "one");
  put(path.join(one, "a.json"));
  addFolder(one, dir);
  let now: Library | undefined, asked: (() => void) | undefined;
  const all: Library[] = [], read: string[] = [];
  const open = () => watchLibrary({ dir, everyMs, onFound: (rows) => { read.push(...rows.filter((d) => !d.reading).map((d) => d.file)); asked?.(); }, onChange: (l) => { now = l; all.push(l); asked?.(); } });
  let w = open();
  t.after(() => { w.close(); fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }); });
  const until = (what: string, yes: (l: Library) => boolean) => new Promise<Library>((done, fail) => {
    const late = setTimeout(() => fail(new Error(`not seen: ${what}. The list: ${JSON.stringify(now)}`)), 20000);
    asked = () => { if (now && yes(now)) { clearTimeout(late); asked = undefined; done(now); } };
    asked();
  });
  const files = (want: string) => until(want, (l) => l.folders.every((f) => !f.looking) && l.designs.map((d) => d.file).join(" ") === want);
  return { root, dir, one, all, read, until, files, again: () => { w.close(); all.length = 0; now = undefined; w = open(); } };
}

test("a file added, renamed, changed and removed from outside each shows up by itself, in new folders too", async (t) => {
  const { one, files, until } = watched(t), at = (f: string) => path.join(one, f);
  await files("a.json");
  put(at("b.json"), 2);
  await files("a.json b.json");
  fs.renameSync(at("b.json"), at("c.json"));
  await files("a.json c.json");
  put(at("c.json"), 3);
  await until("c.json changed", (l) => l.designs.some((d) => d.file === "c.json" && d.item === madeUp(3).item));
  fs.rmSync(at("a.json"));
  await files("c.json");
  put(at("new/deep/d.json"), 4);
  await files("c.json new/deep/d.json");
  put(at("new/deep/e.json"), 5);
  await files("c.json new/deep/d.json new/deep/e.json");
  fs.renameSync(at("new"), at("old"));
  await files("c.json old/deep/d.json old/deep/e.json");
  put(at("old/deep/f.json"), 6);
  await files("c.json old/deep/d.json old/deep/e.json old/deep/f.json");
  fs.rmSync(at("old"), { recursive: true });
  await files("c.json");
  put(at("old/deep/g.json"), 7);
  await files("c.json old/deep/g.json");
  put(at("old/deep/h.json"), 8);
  await files("c.json old/deep/g.json old/deep/h.json");
});

test("opened again, what was listed last time is there at once, then what changed in between", async (t) => {
  const { one, files, all, again } = watched(t);
  await files("a.json");
  put(path.join(one, "b.json"), 2);
  await files("a.json b.json");
  put(path.join(one, "c.json"), 3);
  await files("a.json b.json c.json");
  again();
  assert.deepEqual(all.map((l) => [l.designs.length, l.folders[1]!.looking]), [[3, true]], "before anything was looked at");
  await files("a.json b.json c.json");
});

test("a folder that cannot be watched is looked at again now and then, and says so", async (t) => {
  t.mock.method(fs, "watch", () => { throw Object.assign(new Error("no"), { code: "ENOSPC" }); });
  const { one, files } = watched(t, 100);
  await files("a.json");
  put(path.join(one, "b.json"), 2);
  assert.deepEqual((await files("a.json b.json")).folders[1]!.notes, ["This folder cannot be watched, so it is looked at again every 0.1 seconds."]);
});

test("a folder on a network drive is not trusted to be watched: it is looked at again, and says so", async (t) => {
  // What Windows and Linux say of such a folder: its place is on another computer, or its disk is SMB.
  const real = fs.promises.realpath;
  t.mock.method(fs.promises, "realpath", (async (p: string) => (process.platform === "win32" && p.endsWith("one") ? "\\\\computer\\one" : real(p))) as unknown as typeof real);
  if (process.platform === "linux") t.mock.method(fs.promises, "statfs", async () => ({ type: 0xff534d42 }));
  const { one, files } = watched(t, 100);
  await files("a.json");
  put(path.join(one, "b.json"), 2);
  assert.deepEqual((await files("a.json b.json")).folders[1]!.notes, ["This folder is on a network or a cloud drive, so it is looked at again every 0.1 seconds."]);
});

test("a folder that goes away is marked, and lists again when it is back; one put in its place is watched", async (t) => {
  const { one, files, until } = watched(t, 100);
  await files("a.json");
  fs.renameSync(one, `${one} away`);
  await until("gone", (l) => !l.folders[1]!.there && l.designs.length === 0);
  put(path.join(one, "other.json"), 2);
  await files("other.json");
  put(path.join(one, "p.json"), 3);
  await files("other.json p.json");
});

test("a folder that goes away without a word from the computer (its drive pulled out) is still marked soon", async (t) => {
  t.mock.method(fs, "watch", () => Object.assign(new EventEmitter(), { close: () => {} })); // takes the folder and never tells of a change
  // Every tenth turn everything is looked at, which is past the end of the wait: so what sees it is the look at each turn.
  const { one, read, until } = watched(t, 2100);
  await until("the second look, just after the watching starts", () => read.length === 2);
  fs.renameSync(one, `${one} away`);
  await until("gone", (l) => !l.folders[1]!.there);
});

test("closed in the middle of a look, it stops reading and nothing calls back", async (t) => {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-watch-"))), dir = path.join(root, "data"), one = path.join(root, "one");
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  for (let i = 0; i < 20; i++) put(path.join(one, `${i}.json`), i);
  addFolder(one, dir);
  const real = fs.promises.readFile;
  let reads = 0, calls = 0, go = () => {}, started = () => {};
  const waits = new Promise<void>((r) => { go = r; }), reading = new Promise<void>((r) => { started = r; });
  t.mock.method(fs.promises, "readFile", (async (...a: Parameters<typeof real>) => { reads++; started(); await waits; return real(...a); }) as typeof real);
  const w = watchLibrary({ dir, onChange: () => { calls++; }, onFound: () => { calls++; } });
  await reading;
  w.close();
  const was = calls;
  go();
  await new Promise((r) => setTimeout(r, 500)); // time for a call that must not come
  assert.deepEqual([reads, calls - was], [1, 0]);
});

test("a change to the list of folders is taken up, and one that cannot be read any more is said, with the designs still listed", async (t) => {
  const { dir, one, files, until } = watched(t, 100), list = path.join(dir, "library", "folders.json");
  await files("a.json");
  turnFolder(one, false, dir);
  await files("");
  turnFolder(one, true, dir);
  await files("a.json");
  const whole = fs.readFileSync(list, "utf8");
  fs.writeFileSync(list, whole.slice(0, 40));
  const now = await until("trouble", (l) => !!l.trouble);
  assert.match(now.trouble!, /cannot be read: the file is damaged/);
  assert.equal(now.designs.length, 1);
  fs.writeFileSync(list, whole);
  await until("put right", (l) => !l.trouble);
  assert.equal(folders(dir).length, 2);
});
