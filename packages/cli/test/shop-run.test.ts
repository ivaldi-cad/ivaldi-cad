// The shop files tool hands back one exact record of its run (architecture review 13 Dec 2026, weak spot 1), and
// "ivaldi shop" (the app's Shop button too) answers from that record, not from a reading of the printed lines.
// Each test works in its own temp data folder with the Drive backup off.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { SCHEMA, sketchTools as T } from "@gerarden-cad/core";
import { readShopRecordingFailure, readShopRun, shopRunText } from "@gerarden-cad/shop";
import { run } from "../src/index.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const TOOL = path.join(ROOT, "tools", "shop-files.ts");

// Shop stock drawn from scratch, named so its customer set is refused: the run carries a note as well as its files.
const PLATE = { kind: "plate", name: "Top", stock: "plate 1/4", plane: "top", toward: true, at: [0, 0, 0], w: 24, h: 18, r: 0.5 };
const DESIGN = { schema: SCHEMA, customer: "Shop Stock", job: "Tables", item: "Welding Table", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [PLATE] };

function setUp(drawn: unknown[] = [PLATE]): { dir: string; file: string; env: NodeJS.ProcessEnv } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-shop-run-"));
  const file = path.join(dir, "Shop Stock - Welding Table v1.json");
  fs.writeFileSync(file, JSON.stringify({ ...DESIGN, drawn }, null, 2));
  return { dir, file, env: { ...process.env, IVALDI_DATA: dir, IVALDI_BACKUP: "off" } };
}

/** Every file under dir, as the run names them (its own separators). */
const tree = (dir: string) => (fs.readdirSync(dir, { recursive: true }) as string[]).filter((f) => fs.statSync(path.join(dir, f)).isFile()).sort();

test("output recording failure evidence names only a bounded, safe run folder", () => {
  const read = (folder: unknown) => readShopRecordingFailure(JSON.stringify({ recordingFailedIn: folder }));
  assert.equal(read("Synthetic Job - Run 2"), "Synthetic Job - Run 2");
  // Run folders main made: a job name of 221 to 246 letters, and names this version writes another way.
  for (const job of ["a".repeat(221), "a".repeat(246), "con .x Tables", "CONIN$ .x", "\u68da".repeat(200)]) assert.equal(read(`${job} - Run 2`), `${job} - Run 2`);
  for (const invalid of [
    null, 2, ["Synthetic Job - Run 2"], "../Synthetic Job - Run 2", "/out/Synthetic Job - Run 2",
    "C:\\out\\Synthetic Job - Run 2", "C:Synthetic Job - Run 2", "shop\\..\\Synthetic Job - Run 2",
    "Synthetic\nJob - Run 2", "Synthetic Job - partial abcdef", "Synthetic Job - Run 0",
    "Synthetic Job - Run 2\n", `${"a".repeat(256)} - Run 2`,
  ]) assert.equal(read(invalid), undefined);
  assert.equal(readShopRecordingFailure("{"), undefined);
  assert.equal(readShopRecordingFailure(JSON.stringify({ dir: "Synthetic Job - Run 2" })), undefined);
  assert.equal(readShopRecordingFailure(`${" ".repeat(2049)}{"recordingFailedIn":"Synthetic Job - Run 2"}`), undefined);
});

test("the shop files tool, asked with --json, prints one record of its run: the folder, every file in it, the job record, its notes and the backup", { timeout: 240000 }, () => {
  const { dir, file, env } = setUp();
  const r = spawnSync(process.execPath, [TOOL, file, "--drawn", "Verify", "--out", path.join(dir, "out"), "--why", "record", "--json"], { encoding: "utf8", env });
  assert.equal(r.status, 0, r.stderr);
  const rec = readShopRun(r.stdout);
  assert.equal(path.dirname(rec.dir), path.join(dir, "out"));
  assert.deepEqual([...rec.files].sort(), tree(rec.dir), "the record names exactly the files in the run's folder");
  assert.equal(rec.notes.length, 1);
  assert.match(rec.notes[0]!, /^No approval set for Welding Table\. .* The shop files are made\.$/);
  assert.equal(rec.journals.length, 1);
  assert.ok(fs.existsSync(rec.journals[0]!), "the job record it names is there");
  assert.equal(rec.backups.length, 1);
  assert.equal(rec.backups[0]!.ok, true);
});

test("ivaldi shop answers from the tool's record: the same files, notes and words a person reads", { timeout: 240000 }, async () => {
  const { dir, file } = setUp();
  const was = { data: process.env.IVALDI_DATA, backup: process.env.IVALDI_BACKUP };
  process.env.IVALDI_DATA = dir;
  process.env.IVALDI_BACKUP = "off";
  try {
    const r = await run(["shop", file, "--drawn", "Verify", "--out", path.join(dir, "out"), "--why", "answer"]);
    assert.equal(r.exit, 0, r.text);
    const j = r.json as { dir: string; files: string[]; journal: string; notes: string[]; backup: { ok: boolean; message: string } };
    assert.deepEqual([...j.files].sort(), tree(j.dir));
    assert.equal(j.notes.length, 1);
    assert.match(j.notes[0]!, /^No approval set for Welding Table\./);
    assert.ok(fs.existsSync(j.journal));
    assert.equal(j.backup.ok, true);
    // The words are the record's words, laid out in the one place that lays them out.
    assert.equal(r.text, shopRunText({ dir: j.dir, files: j.files, journals: [j.journal], notes: j.notes, backups: [j.backup] }));
  } finally {
    for (const [k, v] of [["IVALDI_DATA", was.data], ["IVALDI_BACKUP", was.backup]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
});

test("0.00205 in: no shop file is written for a pin too big for its hole, nor for one 0.00195 too big, which is not called; each says why", { timeout: 240000 }, () => {
  for (const [d, why] of [[1.0041, /4\.3 No two parts overlap \(FAIL\)/], [1.0039, /Pin is not checked: it goes into .* by about 0\.0019\d in, too near the limit of 0\.002 to tell/]] as const) {
    const { sketch } = T.circle(T.newSketch("S", "top", [6, 6, -1]), [0, 0], [d / 2, 0]);
    sketch.locks = { k1: { fixed: "p1" }, k2: { size: "o1", value: d } };
    const { dir, file, env } = setUp([{ ...PLATE, stock: "sheet 16ga", w: 12, h: 12, r: 0, holes: [{ x: 6, y: 6, d: 1 }] }, sketch, { kind: "extrude", name: "Pin", sketch: "S", distance: 2, way: "toward" }]);
    const r = spawnSync(process.execPath, [path.join(ROOT, "packages/cli/src/ivaldi.ts"), "shop", file, "--drawn", "Verify", "--out", path.join(dir, "out"), "--why", "pin"], { env, encoding: "utf8" });
    assert.notEqual(r.status, 0);
    assert.match(r.stdout + r.stderr, why);
    assert.equal(fs.existsSync(path.join(dir, "out")), false, "nothing was written");
  }
});

test("ivaldi shop names the block that is left when a Join used the other one up, and refuses a second Join that asks for it", { timeout: 240000 }, () => {
  const rect = (name: string, x: number) => {
    const { sketch } = T.rectangle(T.newSketch(name, "top", [x, 0, 0]), [0, 0], [4, 3]);
    Object.assign(sketch.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 4 }, k7: { size: "l2", value: 3 } });
    return sketch;
  };
  const block = { kind: "extrude", name: "Block", sketch: "S", distance: 2, way: "toward" };
  const join = { kind: "combine", name: "Join", into: "Block", tool: "Pad", op: "join" };
  const once = [{ ...PLATE, at: [5, 0, 0] }, rect("S", 0), rect("S2", 1), block, { ...block, name: "Pad", sketch: "S2" }, join];
  const shop = (drawn: unknown[]) => {
    const { dir, file, env } = setUp(drawn), out = path.join(dir, "out");
    return { out, ...spawnSync(process.execPath, [path.join(ROOT, "packages/cli/src/ivaldi.ts"), "shop", file, "--drawn", "Verify", "--out", out, "--why", "joined twice"], { env, encoding: "utf8" }) };
  };
  const good = shop(once);
  assert.equal(good.status, 0, good.stderr);
  assert.match(good.stdout + good.stderr, /1 solid is not in the views of the whole piece, the saw list, the cover picture or the customer's approval set yet: Block\./);
  const twice = shop([...once, { ...join, name: "Again", into: "Pad", tool: "Block" }]);
  assert.equal(twice.status, 2);
  assert.match(twice.stdout + twice.stderr, /1 step is not built\. Nothing was written\.\n {4}"Again" does not build: Pad was already consumed by Join into Block, so it is no longer a part of its own\./);
  assert.equal(fs.existsSync(twice.out), false);
});
