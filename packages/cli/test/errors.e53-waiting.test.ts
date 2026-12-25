// Step 2.28, row E53 by command: a step that used the joined part says it is waiting. ivaldi check, cutlist, parts and set ask the
// modeller, as the screen does, and give each step the words the screen's timeline has for it. None of them calls the job done.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SCHEMA, sketchTools as T, type Design } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-e53-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { run } = await import("../src/index.ts");
const { solidsOf } = await import("@gerarden-cad/server/src/solids.ts");

/** A 3 x 3 square sketch at x, 1 in up, fully sized: pushed 1 in away it stands on the floor. */
const square = (name: string, x: number) => {
  const { sketch } = T.rectangle(T.newSketch(name, "top", [0, 0, 1]), [x, 0], [x + 3, 3]);
  Object.assign(sketch.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 3 }, k7: { size: "l2", value: 3 } });
  return sketch;
};
const block = (name: string, x: number) => [square(`${name} sketch`, x), { kind: "extrude", name, sketch: `${name} sketch`, distance: 1 }];
/** A 1/2 in hole through Left at x. */
const drill = (name: string, x: number) => {
  const { sketch } = T.circle(T.newSketch(`${name} centre`, "top", [0, 0, 1]), [x, 1.5], [x + 0.25, 1.5]);
  sketch.locks = { k1: { fixed: "p1" }, k2: { size: "o1", value: 0.5 } };
  return [sketch, { kind: "hole", name, sketch: sketch.name, into: "Left", depth: "through" }];
};
/** Left is x 0 to 3, and Right x to x + 3, joined into Left. */
const joined = (x: number, more = {}) => [...block("Left", 0), ...block("Right", x), { kind: "combine", name: "Join", op: "join", into: "Left", tool: "Right", ...more }];
/** Left with a second square pushed into it, 1.5 in further along: a join with a size of its own. */
const pushed = (distance: number | string, more = {}) => [...block("Left", 0), square("Join sketch", 1.5), { kind: "extrude", name: "Join", sketch: "Join sketch", distance, op: "join", into: "Left", ...more }];
const written = (item: string, drawn: unknown[], sizes?: Design["sizes"]) => {
  const design = { schema: SCHEMA, customer: "Shop Stock", job: "Waiting", item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn, ...(sizes ? { sizes } : {}) } as unknown as Design;
  const file = path.join(data, `${item} v1.json`);
  fs.writeFileSync(file, JSON.stringify(design));
  return { design, file };
};
const four = (file: string) => [["check", file], ["cutlist", file], ["parts", file], ["set", file, "--material", "Left=aluminum", "--by", "Test", "--why", "waiting"]];
/** What the screen's timeline is sent for each step that is not built: the words it shows. */
const onScreen = async (design: Design) => (await solidsOf({ design })).solids.flatMap((s) => s.steps).filter((s) => s.status !== "ok")
  .map((s) => ({ name: s.sourceName, state: s.status === "skipped" ? "waits" : "broken", why: s.message, ...(s.waitsOn ? { waitsOn: s.waitsOn } : {}) }));
type Stuck = { name: string; state: string; why: string; waitsOn?: string };
/** What the data says of each step not built, its kind left out: the screen has that from the list. */
const inData = (json: Record<string, unknown>) => (json.notBuilt as (Stuck & { kind: string })[] | undefined)?.map(({ kind: _, ...s }) => s);

/** All four commands name each step in the screen's words, in the text and the data, and end with exit code 1. */
async function allFour(item: string, drawn: unknown[], want: Stuck[], sizes?: Design["sizes"]) {
  const { design, file } = written(item, drawn, sizes);
  assert.deepEqual(await onScreen(design), want, `${item} on screen`);
  for (const command of four(file)) {
    const r = await run(command), what = `${item}, ${command[0]}`;
    assert.equal(r.exit, 1, `${what}: ${r.text}`);
    assert.deepEqual(inData(r.json), want, what);
    for (const s of want) assert.ok(r.text.includes(`\n    "${s.name}" ${s.state === "waits" ? "" : "does not build: "}${s.why.replace(/\.$/, "")}.`), `${what} does not say ${s.name}: ${r.text}`);
    assert.match(r.text, new RegExp(`\n  NOT FINISHED: ${want.length === 1 ? "1 step is" : `${want.length} steps are`} not built\\.\n`), what);
    assert.doesNotMatch(r.text, /every check passes/, what);
  }
  assert.notEqual((await run(["check", file])).json.result, "pass");
}
/** The one it waits on is named in the words and by itself, as for a flange (core steps.ts). */
const waits = (name: string, why: string) => ({ name, state: "waits", why, waitsOn: "Join" });
const APART = "Step 2 (combine): Right does not touch the part along a face, so they cannot be one part. Move one until they meet or overlap.";

test("E53: a hole in the steel a turned off join brought in waits for that join, and so does the next one, by all four commands", async () => {
  // Pushed, not combined: the material set picks is then only Left's.
  await allFour("Off", [...pushed(1, { off: true }), ...drill("Drill", 4), ...drill("Second", 1)], [waits("Drill", "waits on Join, which is turned off"), waits("Second", "waits on Join, which is turned off")]);
});

test("E53: the same when the join's size is a formula: it counts as turned off, and nothing is called broken", async () => {
  await allFour("Formula", [...pushed("deep / 2", { off: true }), ...drill("Drill", 4)], [waits("Drill", "waits on Join, which is turned off")], [{ name: "deep", value: 2 }]);
});

test("a hole after a join the modeller refused waits for that join, with the modeller's words, and in a chain every step names it once", async () => {
  const cut = [square("Cut sketch", 2.5), { kind: "extrude", name: "Cut", sketch: "Cut sketch", distance: 0.5, op: "cut", into: "Left" }];
  const why = `waits on Join, which is broken: ${APART}`;
  const { design, file } = written("Refused", [...joined(40), ...cut, ...drill("Drill", 1)]);
  const want = [{ name: "Join", state: "broken", why: APART }, waits("Cut", why), waits("Drill", why)];
  assert.deepEqual(await onScreen(design), want);
  for (const command of ["check", "cutlist", "parts"]) {
    const r = await run([command, file]);
    assert.equal(r.exit, 1, r.text);
    assert.deepEqual(inData(r.json), want);
    assert.ok(r.text.includes(`\n    "Join" does not build: ${APART}\n    "Cut" ${why}\n    "Drill" ${why}\n`), r.text);
    assert.ok(r.text.includes(`Left: Cut ${why}`), r.text); // the line of its solid says it in the same words
  }
});

test("a join left waiting by its own sketch is said to be waiting, not turned off", async () => {
  const drawn = [...pushed(1), ...drill("Drill", 4)].map((s) => (s.name === "Join sketch" ? { ...s, off: true } : s)), { design, file } = written("Its sketch", drawn);
  assert.deepEqual(await onScreen(design), [waits("Drill", "waits on Join, which is waiting")]);
  for (const command of ["check", "cutlist", "parts"]) {
    const r = await run([command, file]);
    assert.equal(r.exit, 1, r.text);
    assert.match(r.text, /\n {4}"Join" waits on Join sketch, which is turned off\.\n {4}"Drill" waits on Join, which is waiting\./);
  }
});

test("turning the join off by command says at once which hole waits, and turning it back on is done", async () => {
  const { file } = written("Turned", [...pushed(1), ...drill("Drill", 4)]), who = ["--by", "Test", "--why", "try it without"];
  const off = await run(["step", file, "off", "Join", ...who]);
  assert.equal(off.exit, 1, off.text);
  assert.equal(off.text.match(/"Drill" waits on Join, which is turned off\./g)?.length, 1, off.text);
  const on = await run(["step", off.json.file as string, "on", "Join", ...who]);
  assert.equal(on.exit, 0, on.text);
  assert.match(on.text, /PASS: every check passes/);
  assert.ok(!("notBuilt" in on.json));
});

test("a hole in Left's own steel passes beside a join that is off, and one that misses is broken, not waiting, and named by all four commands", async () => {
  const { file } = written("Own steel", [...pushed(1, { off: true }), ...drill("Drill", 1)]);
  for (const command of four(file)) {
    const r = await run(command);
    assert.equal(r.exit, 0, r.text);
    assert.ok(!("notBuilt" in r.json));
    assert.doesNotMatch(r.text, /NOT FINISHED|waits on/);
  }
  await allFour("Missed", [...pushed(1, { off: true }), ...drill("Drill", 20)], [{ name: "Drill", state: "broken", why: "Step 2 (drill): circle o1 does not cut the target part. Check its centre, sketch plane, and depth." }]);
});
