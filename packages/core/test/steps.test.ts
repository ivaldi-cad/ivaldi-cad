// WORKLIST D5/D6 plan 2 (docs/superpowers/specs/2026-12-13-sizes-timeline-design.md, section 5): the step list says what
// each step of the drawn list came to (built, broken, off, or waiting on another), and canMove says where a step may go.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildAround, buildDesign, canMove, checkDesign, Refusal, rollBack, SCHEMA, sketchTools as T, stepList, type Design } from "../src/index.ts";

const SK = T.rectangle(T.newSketch("Sketch 1", "front", [0, 0, 0]), [0, 0], [6, 4]).sketch;
const OPEN = T.newSketch("Sketch 2", "front", [0, 0, 0]); // a sketch with no outline: it builds, a plate cut from it does not
const BAD = { ...OPEN, points: { p1: [0, 0] }, items: { l1: { line: ["p1", "p9"] } } }; // a line to a point that is not there
const FROM_SK = { kind: "plate", name: "Base", stock: "sheet 11ga", sketch: "Sketch 1" };
const FROM_OPEN = { kind: "plate", name: "Foot", stock: "sheet 11ga", sketch: "Sketch 2" };
const RAIL = { kind: "member", name: "Rail", stock: "tube 1x1 16ga", from: [0, 30, 10], to: [24, 30, 10] };
const blank = (drawn: unknown[], sizes?: Design["sizes"]): Design => ({ schema: SCHEMA, customer: "Shop Stock", job: "Steps", item: "Steps", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: drawn as Design["drawn"], ...(sizes ? { sizes } : {}) });
const states = (d: Design) => stepList(d).map((s) => `${s.name}:${s.state}`);

test("saved flanges follow their plate, resolve named sizes, and respect suppression and rollback", () => {
  const plate = { kind: "plate", name: "Tray", stock: "sheet 16ga", plane: "top", at: [0, 0, 0.0598], w: 12, h: 6 };
  const lip = { kind: "flange", name: "Lip", plate: "Tray", edge: "bottom", height: "lip_height", angle: 90, way: "up" };
  const d = blank([plate, lip], [{ name: "lip_height", value: 2 }]);
  const [part] = buildDesign(d).parts;
  assert.ok(part?.shape === "sheet" && part.sheetMetal);
  assert.equal(part.sheetMetal.geom.flanges[0]!.flange.height, 2);
  assert.equal(part.role, "drawn.1");
  assert.deepEqual(states(d), ["Tray:built", "Lip:built"]);
  assert.throws(() => canMove(d.drawn!, 1, 0), /stays after Tray/);
  const [before] = buildAround(rollBack(d, 1)).parts;
  assert.ok(before?.shape === "sheet" && !before.sheetMetal);
  const disabled = blank([{ ...plate, off: true }, lip], d.sizes);
  assert.deepEqual(states(disabled), ["Tray:off", "Lip:waits"]);
  assert.throws(() => buildDesign(disabled), /earlier active plate/);
  assert.throws(() => buildDesign(blank([plate, lip, { ...lip, name: "Other lip" }], d.sizes)), /already has the flange "Lip"/);
  assert.throws(() => buildDesign(blank([{ ...plate, holes: [{ x: 2, y: 2, d: 0.5 }] }, lip], d.sizes)), /holes, slots or notches/);
  assert.throws(() => buildDesign(blank([plate, { ...lip, height: 200 }])), /developed flat.*will not fit/);
  const off = buildDesign(blank([plate, { ...lip, off: true }]));
  assert.ok(off.parts[0]?.shape === "sheet" && !off.parts[0].sheetMetal);
});

test("every step built: each says built, in file order", () => {
  assert.deepEqual(stepList(blank([SK, FROM_SK, RAIL])), [
    { name: "Sketch 1", kind: "sketch", state: "built" }, { name: "Base", kind: "plate", state: "built" }, { name: "Rail", kind: "member", state: "built" },
  ]);
});

test("a broken step says why, the step that needs it waits, and a step that needs neither builds", () => {
  const list = stepList(blank([BAD, FROM_OPEN, SK, FROM_SK, RAIL]));
  assert.deepEqual(list.map((s) => `${s.name}:${s.state}`), ["Sketch 2:broken", "Foot:waits", "Sketch 1:built", "Base:built", "Rail:built"]);
  assert.match(list[0]!.why!, /Sketch 2/);
  assert.equal(list[1]!.waitsOn, "Sketch 2");
  assert.match(list[1]!.why!, /^waits on Sketch 2, which is broken$/);
});

test("a formula that fails breaks only its own step", () => {
  const d = blank([{ ...RAIL, from: ["nope", 30, 10] }, { ...RAIL, name: "Rail 2" }]);
  assert.deepEqual(states(d), ["Rail:broken", "Rail 2:built"]);
  assert.match(stepList(d)[0]!.why!, /"nope" is not a named size/);
});

test("a turned-off step leaves the model; a step that needs it waits, and a build refuses naming it", () => {
  const d = blank([{ ...SK, off: true }, FROM_SK, RAIL]);
  assert.deepEqual(states(d), ["Sketch 1:off", "Base:waits", "Rail:built"]);
  assert.equal(stepList(d)[1]!.why, "waits on Sketch 1, which is turned off");
  assert.throws(() => buildDesign(d), (e: unknown) => e instanceof Refusal && /Sketch 1.*turned off/.test((e as Error).message));
  const off = blank([SK, FROM_SK, { ...RAIL, off: true }]);
  assert.deepEqual(buildDesign(off).parts.map((p) => p.where), ["Base"]);
  assert.equal(buildDesign(off).parts[0]!.role, "drawn.2", "a part keeps the role of its place in the list");
});

test("off must be yes or no", () => {
  assert.throws(() => buildDesign(blank([{ ...RAIL, off: "yes" }])), /"off" is yes or no/);
});

test("editing the early sketch so it closes rebuilds the later plate (D6's test)", () => {
  assert.deepEqual(states(blank([OPEN, FROM_OPEN])), ["Sketch 2:built", "Foot:broken"]);
  assert.match(stepList(blank([OPEN, FROM_OPEN]))[1]!.why!, /Sketch 2/);
  const closed = T.rectangle(OPEN, [0, 0], [6, 4]).sketch;
  assert.deepEqual(states(blank([closed, FROM_OPEN])), ["Sketch 2:built", "Foot:built"]);
});

test("canMove: a free move is allowed; a plate above its sketch, or a sketch below its plate, is refused naming both", () => {
  const list = [SK, RAIL, FROM_SK] as never;
  assert.doesNotThrow(() => canMove(list, 1, 0));
  assert.doesNotThrow(() => canMove(list, 2, 1));
  assert.doesNotThrow(() => canMove(list, 0, 2), "the sketch may move to just before its plate");
  assert.throws(() => canMove(list, 2, 0), (e: unknown) => e instanceof Refusal && (e as Error).message === "Base is made from Sketch 1, so it stays after Sketch 1.");
  assert.throws(() => canMove(list, 0, 3), (e: unknown) => e instanceof Refusal && (e as Error).message === "Base is made from Sketch 1, so Sketch 1 stays before Base.");
  assert.throws(() => canMove(list, 0, 4), /no place/);
});

test("canMove: a hole, cut, fillet or shell stays after the part it changes, and that part stays before it", () => {
  const block = { kind: "extrude", name: "Block", sketch: "Sketch 1", distance: 2 };
  for (const step of [
    { kind: "hole", name: "Work", sketch: "Sketch 1", into: "Block", depth: "through" },
    { kind: "extrude", name: "Work", sketch: "Sketch 1", op: "cut", into: "Block", distance: 1 },
    { kind: "fillet", name: "Work", into: "Block", edges: { straightAxis: "Z" }, r: 0.25 },
    { kind: "shell", name: "Work", into: "Block", open: { axis: "Z", side: "max" }, thickness: 0.25 },
  ]) {
    const list = [SK, block, step, RAIL] as never;
    assert.throws(() => canMove(list, 2, 1), { name: "Refusal", message: "Work changes Block, so it stays after Block." });
    assert.throws(() => canMove(list, 1, 3), { name: "Refusal", message: "Work changes Block, so Block stays before Work." });
    assert.doesNotThrow(() => canMove(list, 2, 4));
  }
});

test("a repeated name breaks the second step and leaves the first, and the plate that names it, built", () => {
  assert.deepEqual(states(blank([SK, { ...SK }, FROM_SK])), ["Sketch 1:built", "Sketch 1:broken", "Base:built"]);
});

test("buildAround: a design with a broken step opens, builds every step that builds, and keeps each part's role", () => {
  const d = blank([BAD, FROM_OPEN, SK, FROM_SK, { ...RAIL, from: ["nope", 30, 10] }, RAIL]) as unknown;
  assert.throws(() => checkDesign(d), Refusal, "the strict check still refuses it");
  assert.throws(() => buildDesign(d), Refusal, "and so does the build that shop files use");
  const b = buildAround(d);
  assert.deepEqual(b.parts.map((p) => `${p.where}:${p.role}`), ["Base:drawn.4", "Rail:drawn.6"]);
  assert.deepEqual(b.steps.map((s) => s.state), ["broken", "waits", "built", "built", "broken", "built"]);
});

test("buildAround on a good design builds what buildDesign builds", () => {
  const d = blank([SK, FROM_SK, { ...RAIL, off: true }]);
  assert.deepEqual(buildAround(d).parts, buildDesign(d).parts);
});

test("a turned-off step is not checked beyond its name; turning it on checks it", () => {
  const sloppy = { ...RAIL, from: "nowhere", off: true };
  assert.doesNotThrow(() => checkDesign(blank([sloppy])));
  assert.throws(() => checkDesign(blank([{ ...sloppy, off: false }])), Refusal);
});

test("a drawn list that is not a list of named steps is refused at the door, not with a crash", () => {
  for (const drawn of [null, [null], [{ kind: "plate" }], "x"]) assert.throws(() => checkDesign({ ...blank([]), drawn }, true), (e: unknown) => e instanceof Refusal);
});

test("rollBack: the steps from the marker on are off in a copy, the design itself is untouched", () => {
  const d = blank([SK, FROM_SK, RAIL]);
  const back = rollBack(d, 2);
  assert.deepEqual(stepList(back).map((s) => s.state), ["built", "built", "off"]);
  assert.deepEqual(buildAround(back).parts.map((p) => p.where), ["Base"]);
  assert.equal(JSON.stringify(d).includes('"off"'), false, "the marker is never written into the design");
  assert.equal(rollBack(d, 3), d, "a marker after the last step changes nothing");
  assert.throws(() => rollBack(d, -1), Refusal);
});
