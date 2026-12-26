// Step 2.9g, row E21 whole: when an early sketch is changed, moved or loses a corner, a hole and a plate drawn on its solid go with
// their face or say which face they lost. They never land elsewhere without a word. The two tests at the end are those of pull
// request 147, at its sizes, each step now held to the face it was drawn on.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildDesign, checkKept, SCHEMA, sketchTools as T, standOn, worldBox, type Design, type DrawnStep, type SheetPart } from "@gerarden-cad/core";
import { initKernel, replayDrawn } from "@gerarden-cad/brep";
import { facesOf } from "@gerarden-cad/brep/faces";
import { circles } from "../../brep/test/skin.ts";
import { changeText, designChanges } from "../src/journal.ts";
import { lookOver, onlyIfBuilt, solidsOf } from "../src/solids.ts";

process.env.IVALDI_BACKUP = "off";
await initKernel();

type P2 = [number, number];
const design = (drawn: readonly unknown[], more: Partial<Design> = {}) => ({ schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn, ...more }) as unknown as Design;
/** The step held to the face it lies on, as the modeller names the faces of the solid there. */
function hold(drawn: DrawnStep[], name: string, face: string, solid = "Block"): DrawnStep[] {
  const { faces } = facesOf(replayDrawn(drawn).get(solid)!, drawn), held = standOn(drawn, name, face, faces);
  return drawn.map((s) => (s.name === name ? held : s));
}
/** The block's sketch: its lines keep their names, l1 the front, l2 the right, l3 the back, l4 the left; l5 cuts off the front left corner. */
const plan = (w: number, x = 0, cut = 0): DrawnStep => {
  const corners: P2[] = cut ? [[cut, 0], [w, 0], [w, 4], [0, 4], [0, cut]] : [[0, 0], [w, 0], [w, 4], [0, 4]];
  return { kind: "sketch", name: "Plan", plane: "top", at: [x, 0, 0], points: Object.fromEntries(corners.map((p, i) => [`p${i + 1}`, p])),
    items: Object.fromEntries(corners.map((_, i) => [`l${i + 1}`, { line: [`p${i + 1}`, `p${(i + 1) % corners.length + 1}`] }])) } as DrawnStep;
};
/** The row's piece: 6 x 4 pushed 1 in, four upright edges rounded 1/4 (first: only a plain box can be), a 1/2 hole 1 in from the left and the front, a 2 x 2 plate on top. */
const drawn = (): DrawnStep[] => {
  const steps: DrawnStep[] = [plan(6), { kind: "extrude", name: "Block", sketch: "Plan", distance: 1, way: "toward" },
    { kind: "fillet", name: "Ease", into: "Block", edges: { straightAxis: "Z" }, r: 0.25 },
    circles("Dot", [0, 0, 1], [1, 1, 0.5]), { kind: "hole", name: "Drill", sketch: "Dot", into: "Block", depth: "through" },
    { kind: "plate", name: "Plate", stock: "sheet 11ga", plane: "top", at: [2, 1.5, 1], w: 2, h: 2, toward: true }];
  return hold(hold(steps, "Dot", "Block > near"), "Plate", "Block > near");
};
/** Where the hole and the plate are now, and what is said of every step that is not built. */
async function state(d: Design) {
  const [s] = (await solidsOf({ design: d, faces: true })).solids, hole = s!.faces?.find((f) => f.name === "Drill > o1") as { centre: number[] } | undefined;
  const { notBuilt } = await lookOver(d);
  let plate: number[] | undefined;
  try { plate = worldBox(buildDesign(d).parts[0] as SheetPart).map((v) => Math.round(v * 1e6) / 1e6); } catch { /* the plate is not made: notBuilt says why */ }
  return { hole: hole?.centre.map((v) => Math.round(v * 1e6) / 1e6), plate, notBuilt: Object.fromEntries(notBuilt.map((i) => [i.name, i.why!])), mesh: s!.mesh.positions.length > 0 };
}

test("E21: the sketch made 8 x 4, then moved 2 in, then a corner cut off it: the hole and the plate go with their face, or name it as lost", async () => {
  const first = drawn(), edit = (step: DrawnStep) => design([step, ...first.slice(1)]), top = [1, 1.1196]; // CAD: 11 ga is 0.1196 thick
  assert.deepEqual(await state(design(first)), { hole: [1, 1, 0.5], plate: [2, 4, 1.5, 3.5, ...top], notBuilt: {}, mesh: true });
  assert.deepEqual(await state(edit(plan(8))), { hole: [1, 1, 0.5], plate: [2, 4, 1.5, 3.5, ...top], notBuilt: {}, mesh: true }, "8 x 4: 1 in from the left and the front still");
  assert.deepEqual(await state(edit(plan(8, 2))), { hole: [3, 1, 0.5], plate: [4, 6, 1.5, 3.5, ...top], notBuilt: {}, mesh: true }, "moved 2 in: both 2 in further");
  // A box with a corner off is no box to round, and that step says so. What comes after it in the block waits on it, by name.
  const off = await state(edit(plan(8, 2, 1)));
  assert.deepEqual([Object.keys(off.notBuilt), off.mesh], [["Ease", "Drill", "Plate"], true]);
  for (const name of ["Drill", "Plate"]) assert.match(off.notBuilt[name]!, /^waits on Ease, which is broken: /);
  await assert.rejects(onlyIfBuilt(edit(plan(8, 2, 1))), /3 steps are not built\. Nothing was written\./);
  // With the rounds taken out: 1 in off the corner leaves both where they were, 1 in and 2 in from the sides.
  const bare = (step: DrawnStep) => design([step, ...first.slice(1).filter((s) => s.name !== "Ease")]);
  assert.deepEqual(await state(bare(plan(8, 2, 1))), { hole: [3, 1, 0.5], plate: [4, 6, 1.5, 3.5, ...top], notBuilt: {}, mesh: true });
  // 3 in off it takes the hole's own middle away (1 + 1 is less than 3). Some of the plate is still on the block, so it stays.
  const hole = '"Dot" has lost the face it stands on, Block > near: circle o1, at 1, 1 in the sketch, is not on what is left of it. Put it on a face again.';
  const gone = await state(bare(plan(8, 2, 3)));
  assert.deepEqual(gone, { hole: undefined, plate: [4, 6, 1.5, 3.5, ...top], notBuilt: { Drill: hole, Plate: `waits on Drill, which is broken: ${hole}` }, mesh: true });
  await assert.rejects(onlyIfBuilt(bare(plan(8, 2, 3))), /"Drill" does not build: "Dot" has lost the face it stands on, Block > near/);
});

test("E21: a plate that lost its face is named with it, not the block, and the block is there to see; nothing of it goes to the shop", async () => {
  const first = drawn().filter((s) => !["Ease", "Dot", "Drill"].includes(s.name)), take = [circles("Pit sketch", [0, 0, 1], [3, 2.5, 3]), { kind: "extrude", name: "Pit", sketch: "Pit sketch", distance: 0.5, op: "cut", into: "Block" }];
  const d = design([...first, ...take]), { solids } = await solidsOf({ design: d }), why = '"Plate" has lost the face it stands on, Block > near: none of its steel is on what is left of it. Put it on a face again.';
  assert.equal(solids[0]!.unbuilt, `Plate does not build: ${why}`);
  assert.ok(solids[0]!.mesh.positions.length > 0 && Math.abs(solids[0]!.volume - (24 - Math.PI * 1.5 ** 2 / 2)) < 1e-6, "the block is drawn, pit and all");
  assert.deepEqual((await lookOver(d)).notBuilt.map((i) => [i.name, i.state, i.why]), [["Plate", "broken", why]]);
  await assert.rejects(onlyIfBuilt(d), /1 step is not built\. Nothing was written\.\n    "Plate" does not build: "Plate" has lost the face it stands on, Block > near/);
});

test("E21: the block turned off: the hole and the plate say what they wait on, and are back in their place when it is on", async () => {
  const first = drawn(), off = design(first.map((s) => (s.name === "Block" ? { ...s, off: true } : s)));
  const said = Object.fromEntries((await lookOver(off)).notBuilt.map((i) => [i.name, i.why]));
  assert.deepEqual(said, { Ease: "waits on Block, which is turned off", Dot: "waits on Block, which is turned off", Drill: "waits on Dot, which is waiting", Plate: "waits on Block, which is turned off" });
  assert.deepEqual(await state(design(first)), await state(checkKept(design(checkKept(off).drawn!.map((s) => (s.name === "Block" ? { ...s, off: false } : s))))));
});

/** Pull request 147's piece: a 6 x 4 block pushed 1 in, a 1/2 hole 1 in from its left and front edges, and a plate on its top face; the block's sketch starts at x. */
async function moved(x: number) {
  const circle = T.circle(T.newSketch("C1", "top", [0, 0, 0]), [1, 1], [1.25, 1]).sketch;
  const start = [T.rectangle(T.newSketch("S1", "top", [0, 0, 0]), [0, 0], [6, 4]).sketch,
    { kind: "extrude", name: "Block", sketch: "S1", distance: 1, way: "toward" },
    circle, { kind: "hole", name: "Hole", sketch: "C1", into: "Block", depth: "through" },
    { kind: "plate", name: "Plate", stock: "sheet 11ga", plane: "top", at: [0, 0, 1], w: 2, h: 2, toward: true }] as DrawnStep[];
  const d = design(hold(hold(start, "C1", "Block > far"), "Plate", "Block > near").map((s) => (s.name === "S1" ? { ...s, at: [x, 0, 0] } : s)));
  const built = buildDesign(d), block = (await solidsOf({ design: d })).solids[0]!;
  const words = [...built.notes, ...block.steps.map((s) => s.message ?? "")].join(" ");
  return { block, words, plateLeft: worldBox(built.parts[0] as SheetPart)[0] };
}

test("E21: a block moved 1/2 in under its hole: the hole stays 1 in from the edge, or the step says it lost the edge", async () => {
  const { block, words } = await moved(0.5);
  // The hole's wall is the only surface left of the middle and inside the outline: its leftmost point is the edge distance less 1/4.
  const p = block.mesh.positions;
  let wall = Infinity;
  for (let i = 0; i < p.length; i += 3) if (p[i + 1]! > 0.5 && p[i + 1]! < 1.5) wall = Math.min(wall, p[i]! > 0.5 + 1e-6 ? p[i]! : Infinity);
  const edge = wall + 0.25 - 0.5;
  assert.ok(Math.abs(edge - 1) < 0.01 || /Hole|circle/.test(words), `the hole is now ${edge.toFixed(3)} in from the edge, and nothing says so`);
});

test("E21: a block moved 2 in under the plate on its top face: the plate goes with it, or something says it lost the face", async () => {
  const { plateLeft, words } = await moved(2);
  assert.ok(Math.abs(plateLeft - 2) < 1e-6 || /Plate/.test(words), `the block now starts at 2 in and the plate still at ${plateLeft}, off its corner, and nothing says so`);
});

/** Runs f with a new data folder of its own and the backup off. */
async function inTemp(f: (dir: string) => Promise<void>): Promise<void> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-e21-")), was = process.env.IVALDI_DATA;
  process.env.IVALDI_DATA = dir;
  try { await f(dir); } finally {
    if (was === undefined) delete process.env.IVALDI_DATA; else process.env.IVALDI_DATA = was;
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test("E21: saved and opened again it is the same, the save says what its face carried along, and a second save has nothing to say", () => inTemp(async (dir) => {
  const { readDesign, saveVersion } = await import("@gerarden-cad/cli"), who = { by: "Test", why: "E21" };
  const first = design(drawn()), file = path.join(dir, "I v1.json"), next = [plan(8, 2), ...first.drawn!.slice(1)];
  fs.writeFileSync(file, JSON.stringify(first));
  const saved = (await saveVersion(readDesign(file), {}, who, { folder: dir }, next)).json.file as string, again = readDesign(saved);
  assert.deepEqual(await state(again), await state(design(next)));
  assert.deepEqual(again.drawn, next, "the file holds what was typed: the plate's at is where it was drawn last");
  const said = designChanges(first, again).filter((c) => c.path.startsWith("drawn")).map(changeText);
  assert.ok(said.includes("drawn: Plate went along with its face from 2, 1-1/2, 1 to 4, 1-1/2, 1"), said.join("\n"));
  assert.ok(said.includes("drawn: Dot went along with its face from 0, 0, 1 to 2, 0, 1"), said.join("\n"));
  assert.ok(!said.some((s) => /(Plate|Dot) moved/.test(s)), "nobody moved them by hand");
  assert.deepEqual(designChanges(again, readDesign(saved)), []);
  await assert.rejects(saveVersion(again, {}, who, { folder: dir }, again.drawn), /Nothing changes/);
  await assert.rejects(saveVersion(again, {}, who, { folder: dir }, again.drawn!.map((s) => (s.name === "Plate" ? { ...s, at: [5, 1.5, 1] } : s))), /"Plate" stands on Block > near, which decides its place/);
  assert.deepEqual(fs.readdirSync(dir).filter((f) => f.endsWith(".json")).length, 2, "neither wrote a file");
}));
