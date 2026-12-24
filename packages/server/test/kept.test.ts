// Step 2.4a: the kept copy of a file from outside: put there whole, once, checked each time it is read, and backed up.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Refusal } from "@gerarden-cad/core";
import { backupAll } from "../src/journal.ts";
import { backUpKept, fingerprint, keep, keptAt, readKept } from "../src/kept.ts";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-kept-")), dir = path.join(root, "data"), backup = path.join(root, "backup");
after(() => fs.rmSync(root, { recursive: true, force: true }));
const bytes = new Uint8Array(Buffer.from("a supplier's part")), sha256 = fingerprint(bytes), from = { name: "caster.step", sha256 };
const names = (where: string) => (fs.existsSync(path.join(where, "files")) ? fs.readdirSync(path.join(where, "files")) : []);
const read = () => readKept(from, "step", dir);
const refused = (what: RegExp) => assert.throws(read, (e: unknown) => { assert.ok(e instanceof Refusal, String(e)); assert.match(e.message, what); assert.match(e.message, /^the kept copy of "caster\.step" .*, or open "caster\.step" again$/); return true; });

test("a copy is kept under its fingerprint, once, and read back the same", () => {
  refused(/is not on this computer\. Copy [0-9a-f]{64}\.step into /);
  for (let twice = 0; twice < 2; twice++) assert.equal(keep(bytes, "step", dir), keptAt(sha256, "step", dir));
  assert.deepEqual(names(dir), [`${sha256}.step`]);
  assert.deepEqual(read(), bytes);
});

test("a copy that was changed is refused by name; opening the file again puts the right one there and keeps the changed one", () => {
  const file = keep(bytes, "step", dir);
  fs.writeFileSync(file, "another part");
  refused(/was changed after it was kept, so it is not used/);
  assert.equal(fs.readFileSync(file, "utf8"), "another part");
  keep(bytes, "step", dir);
  assert.deepEqual(read(), bytes);
  assert.equal(names(dir).filter((n) => /\.step\.changed-/.test(n)).length, 1);
});

test("a kept copy is opened once and read no further than the limit, even one that grows as it is looked at; one that is a folder is refused", (t) => {
  const dir = path.join(root, "grows"), file = keep(bytes, "step", dir), { fstatSync, openSync, readSync, readFileSync } = fs, most = 10e6;
  let opened = 0, got = 0;
  t.mock.method(fs, "openSync", ((...a: Parameters<typeof openSync>) => { if (a[1] !== "r+") opened++; return openSync(...a); }) as typeof openSync);
  t.mock.method(fs, "readSync", ((...a: Parameters<typeof readSync>) => { const n = readSync(...a); got += n; return n; }) as typeof readSync);
  t.mock.method(fs, "readFileSync", ((...a: Parameters<typeof readFileSync>) => { const all = readFileSync(...a); opened++; got += all.length; return all; }) as typeof readFileSync);
  assert.deepEqual(readKept(from, "step", dir), bytes);
  assert.deepEqual([opened, got], [1, bytes.length]);
  const refuses = (what: RegExp) => assert.throws(() => readKept(from, "step", dir), (e: unknown) => e instanceof Refusal && what.test(e.message));
  // Its size is told, and then it is another's: 30 MB of it.
  t.mock.method(fs, "fstatSync", ((fd: number) => { const was = fstatSync(fd); fs.truncateSync(file, 3 * most); return was; /* opens it to write, r+ */ }) as typeof fstatSync);
  for (const what of [/^the kept copy of "caster\.step" (is over 10 MB, the most Ivaldi opens|was changed while it was read)\. Copy /, /^the kept copy of "caster\.step" is over 10 MB, the most Ivaldi opens\. Copy /]) {
    opened = got = 0;
    refuses(what);
    assert.equal(opened, 1);
    assert.ok(got <= most + 1, `${got} bytes were read`);
  }
  assert.match(backUpKept(file, path.join(root, "grows backup")).message, /is over 10 MB, the most Ivaldi opens, so it was not copied/);
  t.mock.restoreAll();
  fs.rmSync(file); fs.mkdirSync(file);
  refuses(/^the kept copy of "caster\.step" is not an ordinary file\. Copy /);
  // Opened again, the right one takes its place, and what was there is moved aside.
  keep(bytes, "step", dir);
  assert.deepEqual([readKept(from, "step", dir), names(dir).length], [bytes, 2]);
});

test("the backup gets the same copy, once, never over another; a backup that cannot be reached is said and loses nothing", () => {
  const file = keep(bytes, "step", dir), copy = path.join(backup, "files", `${sha256}.step`);
  assert.deepEqual(backUpKept(file, backup), { ok: true, message: `Backed up to ${copy}.` });
  const was = fs.statSync(copy).mtimeMs;
  assert.equal(backUpKept(file, backup).ok, true);
  assert.deepEqual([fs.statSync(copy).mtimeMs, names(backup), new Uint8Array(fs.readFileSync(copy))], [was, [`${sha256}.step`], bytes]);
  fs.writeFileSync(path.join(root, "a file"), "");
  const missed = backUpKept(file, path.join(root, "a file"));
  assert.equal(missed.ok, false);
  assert.match(missed.message, /^It is kept on this computer, but could not be copied to the backup folder/);
  assert.deepEqual(read(), bytes);
});

test("backing up every job also copies the kept files an earlier backup missed; one that was changed is named and never takes the place of the good one", () => {
  const dir = path.join(root, "all"), backup = path.join(root, "all backup"), good = keep(bytes, "step", dir);
  const other = keep(new Uint8Array(Buffer.from("a sketch")), "dxf", dir);
  fs.writeFileSync(`${good}.changed-00000000`, "an older one, moved aside");
  assert.deepEqual(backupAll(dir, backup), { copied: 0, files: 2, failed: [] });
  assert.deepEqual(names(backup).sort(), [path.basename(good), path.basename(other)].sort());
  fs.writeFileSync(good, "another part");
  const r = backupAll(dir, backup);
  assert.deepEqual([r.files, r.failed.length], [1, 1]);
  assert.match(r.failed[0]!, new RegExp(`${path.basename(good)} was changed after it was kept, so it was not copied`));
  assert.deepEqual(new Uint8Array(fs.readFileSync(path.join(backup, "files", path.basename(good)))), bytes);
  assert.equal(names(backup).length, 2);
});
