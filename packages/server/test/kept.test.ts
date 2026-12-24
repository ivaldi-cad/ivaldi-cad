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

test("a copy is kept under its fingerprint, once, and read back the same; undo takes away only what it put there", () => {
  refused(/is not on this computer\. Copy [0-9a-f]{64}\.step into /);
  const first = keep(bytes, "step", dir);
  assert.deepEqual([first.file, names(dir)], [keptAt(sha256, "step", dir), [`${sha256}.step`]]);
  assert.deepEqual(read(), bytes);
  keep(bytes, "step", dir).undo();
  assert.deepEqual(read(), bytes);
  first.undo();
  assert.deepEqual(names(dir), []);
});

test("a copy that was changed is refused by name; opening the file again puts the right one there and keeps the changed one", () => {
  const { file } = keep(bytes, "step", dir);
  fs.writeFileSync(file, "another part");
  refused(/was changed after it was kept, so it is not used/);
  assert.equal(fs.readFileSync(file, "utf8"), "another part");
  keep(bytes, "step", dir);
  assert.deepEqual(read(), bytes);
  assert.equal(names(dir).filter((n) => /\.step\.changed-/.test(n)).length, 1);
});

test("the backup gets the same copy, once, never over another; a backup that cannot be reached is said and loses nothing", () => {
  const { file } = keep(bytes, "step", dir), copy = path.join(backup, "files", `${sha256}.step`);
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
  const dir = path.join(root, "all"), backup = path.join(root, "all backup"), good = keep(bytes, "step", dir).file;
  const other = keep(new Uint8Array(Buffer.from("a sketch")), "dxf", dir).file;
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
