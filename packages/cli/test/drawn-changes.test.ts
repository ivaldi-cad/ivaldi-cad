// Drawn parts on the command line and in the app's What changed (QA 12 Dec 2026). NEW-03: a drawn part moved, added
// or taken out is a change: compare says it in plain words, never "No difference", and the job record keeps it, so
// "ivaldi history" says it too. Each test works in its own temp data folder with the Drive backup off.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { SCHEMA, sketchTools as T, type Design } from "@gerarden-cad/core";
import { compareDesigns, run, saveVersion } from "../src/index.ts";
import { history, record, recordDesign } from "@gerarden-cad/server/src/journal.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");

const EM_DASH = String.fromCharCode(0x2014);
const PAD = { kind: "plate", name: "Foot Pad", stock: "sheet 11ga", plane: "top", at: [0, 0, 0.25], w: 4, h: 4, r: 0.5, holes: [{ x: 2, y: 2, d: 0.375 }] };
const RAIL = { kind: "member", name: "Rail", stock: "tube 1x1 16ga", from: [0, 0.5, 0.5], to: [24, 0.5, 0.5] };
const scratch = (drawn: unknown[], version = "v1") =>
  ({ schema: SCHEMA, customer: "Shop Stock", job: "Pads", item: "Foot Pad", version, qty: 4, template: "blank@1", params: {}, overrides: [], drawn }) as Design;

/** Runs f with IVALDI_DATA in a new temp folder and the Drive backup off, then puts both back. */
async function inTemp<T>(f: (dir: string) => Promise<T> | T): Promise<T> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-drawn-"));
  const was = { data: process.env.IVALDI_DATA, backup: process.env.IVALDI_BACKUP };
  process.env.IVALDI_DATA = dir;
  process.env.IVALDI_BACKUP = "off";
  try { return await f(dir); } finally {
    for (const [k, v] of [["IVALDI_DATA", was.data], ["IVALDI_BACKUP", was.backup]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
}

test("What changed with one unsaved change: a drawn plate moved says where it went, not No difference", async () => {
  const moved = await compareDesigns(scratch([PAD]), scratch([{ ...PAD, at: [6, 0, 0.25] }]), ["v1", "v1 with 1 unsaved change"]);
  assert.doesNotMatch(moved.text, /No difference/);
  assert.match(moved.text, /What changed in the design file:\n {2}drawn: Foot Pad moved from 0, 0, 1\/4 to 6, 0, 1\/4\n/);
  assert.deepEqual((moved.json.changes as { path: string }[]).map((c) => c.path), ['drawn["Foot Pad"].at']);
  assert.ok(!moved.text.includes(EM_DASH));
});

test("compare names a drawn part added, taken out, resized, a hole changed and a new order, in plain words", async () => {
  const added = await compareDesigns(scratch([PAD]), scratch([PAD, RAIL]));
  assert.match(added.text, /drawn: Rail added/);
  assert.match(added.text, /Parts: 1 -> 2/);
  assert.match((await compareDesigns(scratch([PAD, RAIL]), scratch([PAD]))).text, /drawn: Rail taken out/);
  const resized = (await compareDesigns(scratch([PAD]), scratch([{ ...PAD, w: 6, r: 0.25, holes: [{ x: 2, y: 2, d: 0.5 }] }]))).text;
  assert.match(resized, /drawn: Foot Pad hole 1 size 3\/8 -> 1\/2/);
  assert.match(resized, /drawn: Foot Pad width 4 -> 6/);
  assert.match(resized, /drawn: Foot Pad corner radius 1\/2 -> 1\/4/);
  const more = (await compareDesigns(scratch([PAD]), scratch([{ ...PAD, holes: [...PAD.holes, { x: 3, y: 3, d: 0.25 }], slots: [{ x: 1, y: 1, w: 0.5, h: 0.25, r: 0.125 }] }]))).text;
  assert.match(more, /drawn: Foot Pad has 2 holes \(had 1 hole\)/);
  assert.match(more, /drawn: Foot Pad has 1 slot \(had none\)/);
  const ends = (await compareDesigns(scratch([RAIL]), scratch([{ ...RAIL, to: [30, 0.5, 0.5] }]))).text;
  assert.match(ends, /drawn: Rail's end moved from 24, 1\/2, 1\/2 to 30, 1\/2, 1\/2/);
  assert.match((await compareDesigns(scratch([PAD, RAIL]), scratch([RAIL, PAD]))).text, /drawn: the order is now Rail, Foot Pad \(was Foot Pad, Rail\)/);
});

test("a drawn change saved as a new version is in the job record, and ivaldi history says it", async () => {
  await inTemp(async (dir) => {
    const v1 = scratch([PAD]);
    const saved = await saveVersion(v1, {}, { by: "Dave", why: "move the pad" }, { folder: dir }, [{ ...PAD, at: [6, 0, 0.25] }]);
    assert.match(saved.text, /drawn: Foot Pad changed/);
    const h = await run(["history", "Shop Stock Pads"]);
    assert.equal(h.exit, 0, h.text);
    assert.match(h.text, /design +Foot Pad v2 +by Dave: move the pad +\(drawn: Foot Pad moved from 0, 0, 1\/4 to 6, 0, 1\/4, version: v1 -> v2\)/);
  });
});

// QA NEW-06: an override cannot move a drawn part (overrides are applied before the drawn parts are added, and a drawn
// part's role follows its place in the list). Said in plain words, with where to move it instead; nothing is written.
test("override on a drawn part, by role or by name, says to move it in the sketch or Members, and writes nothing", async () => {
  await inTemp(async (dir) => {
    const file = path.join(dir, "Shop Stock - Foot Pad v1.json");
    fs.writeFileSync(file, JSON.stringify(scratch([PAD, RAIL]), null, 2));
    const before = fs.readdirSync(dir).sort();
    const add = (part: string) => run(["override", file, "add", part, "--move", "1,0,0", "--by", "Verify", "--why", "test"]);
    // QA R-07: the part's own name, as typed in the sketch and as compare and history say it, is a drawn part too.
    for (const part of ["drawn.1", "Foot Pad 4 x 4", "Foot Pad"]) {
      const r = await add(part);
      assert.equal(r.exit, 2, r.text);
      assert.equal(r.text, "drawn.1 (Foot Pad 4 x 4) is a drawn part: move it by changing its place in the sketch (Edit sketch), not with an override.");
    }
    for (const part of ["drawn.2", "Rail"]) {
      const m = await add(part);
      assert.equal(m.exit, 2, m.text);
      assert.equal(m.text, "drawn.2 (Rail 24) is a drawn part: move it by changing its ends in Members, not with an override.");
    }
    assert.deepEqual(fs.readdirSync(dir).sort(), before, "nothing written");
  });
});

// QA NEW-01 and NEW-05 together, as the critic ran them: "ivaldi shop" on a round foot pad drawn from scratch writes
// every file, its STEP and its short shop drawing set among them, and its customer approval set (Dave, 12 Dec 2026).
test("ivaldi shop on a round foot pad drawn from scratch: laser, STEP, a short shop drawing set and a customer approval set", { timeout: 240000 }, async () => {
  await inTemp(async (dir) => {
    const pad = { ...PAD, at: [0, 0, 0], toward: true, r: 2, holes: [], slots: [{ x: 2, y: 2, w: 0.5, h: 0.5, r: 0.25 }] }; // on the floor, its base at Z = 0
    const file = path.join(dir, "Shop Stock - Foot Pad v1.json");
    fs.writeFileSync(file, JSON.stringify(scratch([pad]), null, 2));
    const r = await run(["shop", file, "--drawn", "Verify", "--out", path.join(dir, "out"), "--why", "QA NEW-05"]);
    assert.equal(r.exit, 0, r.text);
    const files = r.json.files as string[];
    for (const f of [".dxf", "Foot Pad v1.step", "Drawings/Shop Stock - Foot Pad v1 - Shop Drawing (QTY 4).pdf", "Drawings/Shop Stock - Foot Pad v1 - Customer Approval.pdf"]) {
      assert.ok(files.some((x) => x.split(path.sep).join("/").endsWith(f)), `wrote ${f}: ${files.join(", ")}`);
    }
    assert.doesNotMatch(r.text, /No approval set/);
    assert.ok(!r.text.includes(EM_DASH));
  });
});

// QA R2-02: the word filter that keeps shop words off the customer's set reads the names a person typed. "Welding Table"
// is a fair name for shop stock: the shop's own files are all made, and the run says in plain words why there is no
// approval set and what to change (no regex, no stack trace), as main did when scratch designs had no approval set.
test("ivaldi shop on a scratch design named Welding Table: every shop file is made, and it says plainly why there is no approval set", { timeout: 240000 }, async () => {
  await inTemp(async (dir) => {
    const plate = { kind: "plate", name: "Top", stock: "plate 1/4", plane: "top", toward: true, at: [0, 0, 0], w: 24, h: 18, r: 0.5 };
    const file = path.join(dir, "Shop Stock - Welding Table v1.json");
    fs.writeFileSync(file, JSON.stringify({ ...scratch([plate]), item: "Welding Table", qty: 1 }, null, 2));
    const r = await run(["shop", file, "--drawn", "Verify", "--out", path.join(dir, "out"), "--why", "QA R2-02"]);
    assert.equal(r.exit, 0, r.text);
    const files = (r.json.files as string[]).map((x) => x.split(path.sep).join("/"));
    for (const f of [".dxf", "Welding Table v1 - Cut List.csv", "Welding Table v1.step", "Drawings/Shop Stock - Welding Table v1 - Shop Drawing (QTY 1).pdf"]) {
      assert.ok(files.some((x) => x.endsWith(f)), `wrote ${f}: ${files.join(", ")}`);
    }
    assert.ok(!files.some((x) => /Customer Approval/.test(x)), "no approval set");
    assert.match(r.text, /No approval set for Welding Table\. The title "Shop Stock - Welding Table v1" has "Welding" in it \(how the shop cuts or joins steel\), which only the shop should see; rename the customer or the item, or ask Dave\. The shop files are made\./);
    assert.doesNotMatch(r.text, /\\b|Error|    at /);
    assert.ok(!r.text.includes(EM_DASH));
  });
});

// QA R-05: each drawn change in plain words. A member always has two ends, so a mitre is said as how its ends are cut
// (were square, square), never as "2 ends (had none)"; yes or no, finish words, across and up, a turn in words, and a
// plate drawn corner by corner said as that. An empty list and no list, a 0 radius and none, are the same: no change.
// A finish not given is the one it is made with (raw steel), as the sketch shows it, so picking raw is no change either.
test("What changed says each drawn change in words, not code words, and an empty list or a 0 radius is no change", async () => {
  const say = async (a: unknown[], b: unknown[]) => (await compareDesigns(scratch(a), scratch(b), ["v1", "v1 with 1 unsaved change"])).text;
  const MITRED = { ...RAIL, ends: ["45 long top", "45 long top"] };
  const texts = [
    [await say([RAIL], [MITRED]), /drawn: Rail's ends cut 45 long top, 45 long top \(were square, square\)\n/],
    [await say([MITRED], [RAIL]), /drawn: Rail's ends cut square, square \(were 45 long top, 45 long top\)\n/],
    [await say([RAIL], [{ ...RAIL, ends: ["square", "45 long left"] }]), /drawn: Rail's ends cut square, 45 long left \(were square, square\)\n/],
    [await say([PAD], [{ ...PAD, toward: true }]), /drawn: Foot Pad thickness toward you: yes \(was no\)\n/],
    [await say([PAD], [{ ...PAD, finish: "black-matte" }]), /drawn: Foot Pad finish black powder coat, matte \(was raw steel\)\n/],
    [await say([RAIL], [{ ...RAIL, turn: 90 }]), /drawn: Rail turned a quarter turn \(was upright\)\n/],
    [await say([PAD], [{ ...PAD, holes: [{ x: 1, y: 2, d: 0.375 }] }]), /drawn: Foot Pad hole 1 across 2 -> 1\n/],
    [await say([PAD], [{ ...PAD, holes: [{ x: 2, y: 1.5, d: 0.375 }] }]), /drawn: Foot Pad hole 1 up 2 -> 1-1\/2\n/],
    [await say([PAD], [{ ...PAD, r: 0, shape: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }] }]), /drawn: Foot Pad drawn corner by corner \(4 corners\)\n/],
    [await say([{ ...PAD, r: 0, shape: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }] }], [PAD]), /drawn: Foot Pad drawn as a rectangle again \(was 4 corners\)\n/],
  ] as const;
  for (const [text, want] of texts) {
    assert.match(text, want);
    assert.doesNotMatch(text, /\(none\)|had none|-> true|black-matte|"/, text);
    assert.ok(!text.includes(EM_DASH));
  }
  // An empty list and no list, a 0 radius and none: the same design.
  assert.match(await say([PAD], [{ ...PAD, slots: [], notches: [] }]), /^No difference/);
  const { r: _r, ...square } = PAD;
  assert.match(await say([{ ...square, r: 0 }], [square]), /^No difference/);
  assert.match(await say([RAIL], [{ ...RAIL, ends: ["square", "square"], turn: 0 }]), /^No difference/);
  assert.match(await say([PAD, RAIL], [{ ...PAD, finish: "raw" }, { ...RAIL, finish: "raw" }]), /^No difference/);
  // Drawn corner by corner, its corners carry the radius: the rectangle's own radius going to 0 is not a change to say.
  const cornered = await say([PAD], [{ ...PAD, r: 0, shape: [{ x: 0, y: 0, r: 0.5 }, { x: 4, y: 0, r: 0.5 }, { x: 4, y: 4, r: 0.5 }, { x: 0, y: 4, r: 0.5 }] }]);
  assert.match(cornered, /What changed in the design file:\n {2}drawn: Foot Pad drawn corner by corner \(4 corners\)\n\n/);
  // A slot's length and width and a corner's place, in the sketch's words.
  const slot = { x: 1, y: 1, w: 1, h: 0.25, r: 0.125 };
  assert.match(await say([{ ...PAD, slots: [slot] }], [{ ...PAD, slots: [{ ...slot, w: 1.5 }] }]), /drawn: Foot Pad slot 1 length 1 -> 1-1\/2\n/);
  const sq = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }];
  assert.match(await say([{ ...PAD, r: 0, shape: sq }], [{ ...PAD, r: 0, shape: [...sq.slice(0, 2), { x: 3, y: 4 }, sq[3]!] }]), /drawn: Foot Pad corner 3 across 4 -> 3\n/);
});

// QA R-06: the job record's own reader (node tools/record.ts history) says drawn changes in the same plain words as
// "ivaldi history", not as code paths with a whole part in JSON.
test("node tools/record.ts history says drawn changes in plain words, as ivaldi history does", async () => {
  await inTemp(async (dir) => {
    recordDesign(scratch([PAD]), { by: "Dave", why: "first" }, dir);
    recordDesign(scratch([PAD, RAIL], "v2"), { by: "Dave", why: "add a rail" }, dir);
    recordDesign(scratch([PAD, { ...RAIL, ends: ["45 long top", "45 long top"] }], "v3"), { by: "Dave", why: "mitre it" }, dir);
    const r = spawnSync(process.execPath, [path.join(ROOT, "tools/record.ts"), "history", "Shop Stock Pads"], { encoding: "utf8", env: { ...process.env, IVALDI_DATA: dir, IVALDI_BACKUP: "off" } });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /drawn: Rail added/);
    assert.match(r.stdout, /drawn: Rail's ends cut 45 long top, 45 long top \(were square, square\)/);
    assert.doesNotMatch(r.stdout, /drawn\[|"kind"|\(none\)/);
    const h = await run(["history", "Shop Stock Pads"]);
    assert.match(h.text, /drawn: Rail's ends cut 45 long top, 45 long top \(were square, square\)/);
  });
});

// QA R-08: "ivaldi shop" on a design drawn from scratch with nothing drawn yet says so in plain words (exit 2), as the
// drawing set does, instead of "Something went wrong" from deep in the STEP writer; the tool itself says the same.
test("ivaldi shop on a design with nothing drawn yet refuses in plain words and writes nothing", async () => {
  await inTemp(async (dir) => {
    const file = path.join(dir, "Shop Stock - Foot Pad v1.json");
    fs.writeFileSync(file, JSON.stringify(scratch([]), null, 2));
    const out = path.join(dir, "out");
    const said = "Foot Pad has nothing drawn yet: draw its parts, then make its shop files. Nothing was written.";
    const r = await run(["shop", file, "--drawn", "Verify", "--out", out]);
    assert.equal(r.exit, 2, r.text);
    assert.equal(r.text, said);
    const t = spawnSync(process.execPath, [path.join(ROOT, "tools/shop-files.ts"), file, "--drawn", "Verify", "--out", out], { encoding: "utf8", env: { ...process.env, IVALDI_DATA: dir, IVALDI_BACKUP: "off" } });
    assert.equal(t.status, 2, t.stderr + t.stdout);
    assert.equal(t.stderr.trim(), `${path.basename(file)}: ${said}`);
    assert.ok(!fs.existsSync(out) || fs.readdirSync(out).length === 0, "no shop files");
    assert.ok(!fs.existsSync(path.join(dir, "journal")) || fs.readdirSync(path.join(dir, "journal")).length === 0, "nothing in the job record");
  });
});

test("saveVersion saves the named sizes, and says what changed (D5)", async () => {
  await inTemp(async (dir) => {
    const v1 = { ...scratch([PAD]), sizes: [{ name: "leg", value: 2 }] } as Design;
    const saved = await saveVersion(v1, {}, { by: "Dave", why: "wider leg" }, { folder: dir }, undefined, [{ name: "leg", value: "2 + 1/2" }]);
    assert.match(saved.text ?? "", /sizes|leg/i);
    const file = JSON.parse(fs.readFileSync(path.join(dir, fs.readdirSync(dir).find((f) => f.endsWith("v2.json"))!), "utf8")) as Design;
    assert.deepEqual(file.sizes, [{ name: "leg", value: "2 + 1/2" }]);
  });
});

test("a version that only adds, renames or takes out a named size: compare, ivaldi history and the job record's own reader each say which and how (step 2.34a)", async () => {
  await inTemp(async (dir) => {
    let file = path.join(dir, "v1.json");
    fs.writeFileSync(file, JSON.stringify({ ...scratch([{ ...PAD, at: [0, 0, 0], toward: true, w: "W", h: "deep" }]), sizes: [{ name: "W", value: 4 }, { name: "deep", value: 4 }] }));
    const said: string[] = [];
    for (const [words, says] of [[["add", "gap", "value=1/2"], "sizes: gap added at 1/2"], [["change", "W", "name=span"], "sizes: W renamed to span"], [["remove", "gap"], "sizes: gap taken out (was 1/2)"]] as const) {
      const saved = await run(["size", file, ...words, "--by", "Test", "--why", "names"]);
      assert.equal(saved.json.ok, true, saved.text);
      const next = saved.json.file as string, compared = (await run(["compare", file, next])).text;
      assert.ok(compared.includes(`What changed in the design file:\n  ${says}\n  version: `), compared);
      said.push(says);
      file = next;
    }
    const own = spawnSync(process.execPath, ["tools/record.ts", "history", "Shop Stock Pads"], { cwd: ROOT, encoding: "utf8" }).stdout;
    for (const text of [(await run(["history", "Shop Stock Pads"])).text, own]) for (const says of said) assert.ok(text.includes(says), text);
  });
});

test("a setting saved as another number that rounds the same is told with every digit (step 2.34a)", async () => {
  await inTemp(async (dir) => {
    const table = { ...scratch([]), item: "Side", template: "table.leg@1", params: { L: 48.00001 } } as Design;
    assert.match((await saveVersion(table, { L: 48.00004 }, { by: "Test", why: "digits" }, { folder: dir })).text, /: L 48\.00001 -> 48\.00004\n/);
  });
});

test("ivaldi check names a step that is turned off, so nobody wonders where the part went (D6)", async () => {
  await inTemp(async (dir) => {
    const file = path.join(dir, "off.json");
    fs.writeFileSync(file, JSON.stringify(scratch([{ ...PAD, at: [0, 0, 0], toward: true }, { ...PAD, name: "Spare Pad", at: [0, 0, 0], toward: true, off: true }])));
    const r = await run(["check", file]);
    assert.equal(r.exit, 0, r.text);
    assert.match(r.text, /STEP.*Step "Spare Pad".*turned off/);
  });
});

// PLAN.md steps 2.8a and 2.8c: a solid the modeller looked at is checked with the other parts; one with a step that does not
// build is not, and no answer says every check passes while a design has one.
const FAR = T.circle(T.newSketch("Far", "front", [0, 0, 0]), [30, 1], [30.25, 1]).sketch;
FAR.locks = { k1: { fixed: "p1" }, k2: { size: "o1", value: 0.5 } };
/** A hole that misses the solid, so the modeller refuses the step. */
const miss = (into: string) => [FAR, { kind: "hole", name: "Drill", sketch: "Far", into, depth: "through" }];

test("a solid beside a plate checks as passing; with a hole that misses it, check, compare and record say it is not checked and why", async () => {
  await inTemp(async (dir) => {
    const flat = { ...PAD, at: [6, 0, 0.1196] }; // against the block's side
    const sketch = T.rectangle(T.newSketch("S1", "front", [0, 0, 0]), [0, 0], [6, 4]).sketch;
    Object.assign(sketch.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 6 }, k7: { size: "l2", value: 4 } }); // fully sized, as a saved sketch is
    const block = [sketch, { kind: "extrude", name: "Extrude 1", sketch: "S1", distance: 1 }];
    const file = (name: string, drawn: unknown[]) => { const f = path.join(dir, name); fs.writeFileSync(f, JSON.stringify(scratch(drawn))); return f; };
    for (const [name, drawn] of [["plain", [flat]], ["mixed", [flat, ...block]], ["alone", block], ["off", [flat, block[0], { ...block[1], off: true }]]] as const) {
      const r = await run(["check", file(`${name}.json`, [...drawn])]);
      assert.equal(r.exit, 0, r.text);
      assert.match(r.text, /PASS: every check passes/);
      assert.doesNotMatch(r.text, /not checked/);
      assert.deepEqual([r.json.result, "notChecked" in r.json], ["pass", false]);
      assert.equal(/Every solid is sound: measured 1 of 1/.test(r.text), name === "mixed" || name === "alone", name);
    }
    const said = /1 solid not checked yet \(Extrude 1: Drill does not build: /, missed = [flat, ...block, ...miss("Extrude 1")];
    const r = await run(["check", file("missed.json", missed)]);
    assert.equal(r.exit, 1);
    assert.doesNotMatch(r.text, /every check passes/);
    assert.match(r.text, /NOT ALL CHECKED: 1 solid not checked yet/);
    assert.match(r.text, said);
    assert.match(r.text, /PASS +4\.3 +No two parts overlap: measured .*; 1 solid not checked yet \(Extrude 1\)/);
    assert.deepEqual([r.json.result, r.json.notChecked], ["incomplete", ["Extrude 1"]]);
    assert.match((r.json.whyNotChecked as Record<string, string>)["Extrude 1"]!, /^Drill does not build: /);
    // A failing check still reads as failing, with the solid named after it.
    const loose = await run(["check", file("fails.json", [...missed, { ...flat, name: "Second", at: [7, 1, 0.1196] }])]);
    assert.match(loose.text, /FAIL: .*; 1 solid not checked yet \(Extrude 1: Drill/);
    assert.equal(loose.json.result, "fail");
    assert.match((await compareDesigns(scratch([flat]), scratch([flat, ...block], "v2"))).text, /Checks: PASS -> PASS\n/);
    assert.match((await compareDesigns(scratch([flat]), scratch(missed, "v2"))).text, /Checks: PASS -> INCOMPLETE \(1 solid not checked yet: Extrude 1: Drill does not build: /);
    const recorded = await run(["record", "design", file("record.json", missed), "--by", "Test", "--why", "solid"]);
    assert.match(recorded.text, /Check: INCOMPLETE, 1 parts, 1 solid not checked yet \(Extrude 1: Drill does not build: /);
  });
});

// The Tester's review of pull request 118: the job record said PASS where Check said INCOMPLETE.
const sized = (name: string, x = 0) => {
  const sketch = T.rectangle(T.newSketch(name, "front", [x, 0, 0]), [0, 0], [6, 4]).sketch;
  Object.assign(sketch.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 6 }, k7: { size: "l2", value: 4 } });
  return sketch;
};
const FLAT = { ...PAD, at: [6, 0, 0.1196] }; // against the block's side
const BLOCK = [sized("S1"), { kind: "extrude", name: "Block", sketch: "S1", distance: 1 }];

test("the job record keeps the result Check gives: a failure first, then incomplete with the solids named, and an old pass still reads", async () => {
  await inTemp(async (dir) => {
    const cases = [
      ["Fails", [FLAT, { ...FLAT, name: "Second", at: [7, 1, 0.1196] }, ...BLOCK, ...miss("Block")], "fail", /FAIL: .+; 1 solid not checked yet \(Block: Drill does not build: /],
      ["Clash", [{ ...FLAT, at: [5, 0, 0.1196] }, ...BLOCK], "fail", /FAIL: 4\.3 No two parts overlap/],
      ["Mixed", [FLAT, ...BLOCK, ...miss("Block")], "incomplete", /INCOMPLETE, 1 parts,.* 1 solid not checked yet \(Block: Drill does not build: /],
      ["Whole", [FLAT, ...BLOCK], "pass", /PASS, 2 parts/],
      ["Plain", [FLAT], "pass", /PASS, 1 parts/],
    ] as const;
    for (const [item, drawn, result, words] of cases) {
      const design = { ...scratch([...drawn]), item }, file = path.join(dir, `${item}.json`);
      fs.writeFileSync(file, JSON.stringify(design));
      assert.equal((await run(["check", file])).json.result, result);
      const recorded = await run(["record", "design", file, "--by", "Test", "--why", "result"]);
      assert.equal(recorded.exit, 0, recorded.text);
      assert.match(recorded.text, words);
      const stored = history("Shop Stock Pads").findLast((e) => e.kind === "check")!.data as { result: string; notChecked?: string[] };
      assert.equal(stored.result, result);
      assert.deepEqual(stored.notChecked, item === "Fails" || item === "Mixed" ? ["Block"] : undefined);
    }
    // An entry stored as a pass before there was an incomplete stays as it was written.
    record({ kind: "check", job: "Shop Stock Pads", item: "Old", version: "v1", by: "Test", why: "old", data: { result: "pass", parts: 7, checks: [], failed: [] } });
    // Nor does one from before the reason was kept with the name.
    record({ kind: "check", job: "Shop Stock Pads", item: "Older", version: "v1", by: "Test", why: "old", data: { result: "incomplete", parts: 6, checks: [], failed: [], notChecked: ["Foot"] } });
    const said = [(await run(["history", "Shop Stock Pads"])).text, spawnSync(process.execPath, ["tools/record.ts", "history", "Shop Stock Pads"], { cwd: ROOT, encoding: "utf8" }).stdout];
    for (const text of said) for (const words of [...cases.map((c) => c[3]), /Old v1 .*PASS, 7 parts/, /Older v1 .*INCOMPLETE, 6 parts,.* 1 solid not checked yet \(Foot\)/]) assert.match(text, words);
  });
});

test("a Join that fails leaves its part not checked, with why, and the other one floating, in check, save, compare, the record and history; one that works passes", async () => {
  await inTemp(async (dir) => {
    const join = (x: number) => [FLAT, ...BLOCK, sized("S2", x), { kind: "extrude", name: "Pad", sketch: "S2", distance: 1 }, { kind: "combine", name: "Join", into: "Block", tool: "Pad", op: "join" }];
    for (const [item, x, result, words] of [["Blocks Apart", 40, "fail", /1 solid not checked yet:? \(?Block: Join does not build: /], ["Joined Blocks", -3, "pass", /PASS/]] as const) {
      const from = { ...scratch([FLAT]), item } as Design, names = result === "pass" ? undefined : ["Block"];
      const saved = await saveVersion(from, {}, { by: "Test", why: "join" }, { folder: dir }, join(x));
      const check = saved.json.check as { result: string; notChecked?: string[]; failed: { name: string; parts: string[] }[] };
      assert.deepEqual([check.result, check.notChecked], [result, names], item);
      assert.deepEqual(check.failed.map((c) => [c.name, c.parts]), result === "pass" ? [] : [["Nothing floats", ["Pad"]]]);
      assert.match(saved.text, words);
      const again = (await run(["check", saved.json.file as string])).json;
      assert.deepEqual([again.result, again.notChecked], [result, names]);
      const compared = await compareDesigns(from, saved.json.design as Design);
      assert.match(compared.text, result === "pass" ? /Checks: PASS -> PASS\n/ : /Checks: PASS -> FAIL \(4\.3 Nothing floats\) \(1 solid not checked yet: Block: Join does not build: /);
      const stored = history("Shop Stock Pads").findLast((e) => e.kind === "check")!.data as { result: string; notChecked?: string[] };
      assert.deepEqual([stored.result, stored.notChecked], [result, names]);
      assert.match((await run(["history", "Shop Stock Pads"])).text, words);
    }
  });
});
