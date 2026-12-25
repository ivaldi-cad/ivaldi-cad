// WORKLIST D5/D6 plan 2 (docs/superpowers/specs/2026-12-13-sizes-timeline-design.md, section 5): the step list says what
// each step of the drawn list came to (built, broken, off, or waiting on another), and canMove says where a step may go.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildAround, buildDesign, canMove, checkDesign, checkKept, Refusal, rollBack, SCHEMA, sketchTools as T, stepList, type Design } from "../src/index.ts";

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

test("canMove: a change already above its part does not hold back a move that makes the order no worse", () => {
  const block = { kind: "extrude", name: "Block", sketch: "Sketch 1", distance: 2 };
  const spacer = { kind: "plate", name: "Spacer", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: 2, h: 2 };
  for (const change of [
    { kind: "extrude", name: "Change", sketch: "Sketch 1", op: "cut", into: "Block", distance: 1 },
    { kind: "hole", name: "Change", sketch: "Sketch 1", into: "Block", depth: "through" },
    { kind: "fillet", name: "Change", into: "Block", edges: { straightAxis: "Z" }, r: 0.25 },
    { kind: "shell", name: "Change", into: "Block", open: { axis: "Z", side: "max" }, thickness: 0.25 },
  ]) {
    const list = [SK, { ...change, off: true }, spacer, block] as never;
    assert.doesNotThrow(() => canMove(list, 3, 2), `${change.kind}: Block earlier, across Spacer`);
    assert.doesNotThrow(() => canMove(list, 1, 3), `${change.kind}: Change later, across Spacer`);
    assert.doesNotThrow(() => canMove(list, 1, 4), `${change.kind}: Change later, past Block`);
    const right = [SK, block, spacer, { ...change, off: true }] as never;
    assert.throws(() => canMove(right, 3, 1), /Change changes Block, so it stays after Block/);
    assert.throws(() => canMove(right, 1, 4), /Change changes Block, so Block stays before Change/);
  }
});

const BLOCK = { kind: "extrude", name: "Block", sketch: "Sketch 1", distance: 2 };
const TRAY = { kind: "shell", name: "Tray", into: "Block", open: { axis: "Z", side: "max" }, thickness: 0.25 };
const DRILL = { kind: "hole", name: "Drill", sketch: "Holes", into: "Block", depth: "through" };
const HOLES = T.circle(T.newSketch("Holes", "front", [0, 0, 0]), [1, 1], [1.25, 1]).sketch;

test("checkKept takes a step that is broken or waiting only by its order or a turned-off step, and shop files still refuse it", () => {
  const cut = { ...BLOCK, name: "Work", op: "cut", into: "Block", distance: 1 };
  const fillet = { kind: "fillet", name: "Work", into: "Block", edges: { straightAxis: "Z" }, r: 0.25 };
  const plate = { kind: "plate", name: "Plate", stock: "sheet 16ga", plane: "top", at: [0, 0, 0.0598], w: 12, h: 6 };
  const lip = { kind: "flange", name: "Lip", plate: "Plate", edge: "bottom", height: 2, angle: 90, way: "up" };
  const join = { kind: "combine", name: "Union", op: "join", into: "Block", tool: "Pad" };
  const off = (s: object) => ({ ...s, off: true });
  for (const [drawn, want] of [
    [[SK, BLOCK, HOLES, DRILL, TRAY], "Tray:broken"],
    ...[DRILL, cut, fillet, TRAY].map((s) => [[SK, HOLES, off(BLOCK), s], `${s.name}:waits`]),
    ...[DRILL, cut, fillet, TRAY].map((s) => [[SK, HOLES, s, BLOCK], `${s.name}:broken`]),
    [[off(SK), FROM_SK], "Base:waits"],
    [[off(plate), lip], "Lip:waits"],
    [[SK, BLOCK, { ...BLOCK, name: "Pad", off: true }, join], "Union:waits"],
  ] as [unknown[], string][]) {
    const d = blank(drawn);
    assert.equal(checkKept(d), d);
    assert.ok(states(d).includes(want), `${want} in ${states(d).join(", ")}`);
    const name = want.split(":")[0]!;
    assert.throws(() => buildDesign(d), (e: unknown) => e instanceof Refusal && e.message.includes(`"${name}"`), `shop files refuse ${want}`);
  }
});

test("checkKept still refuses a step that is wrong in itself, beside a broken step or not", () => {
  const order = [SK, BLOCK, HOLES, DRILL, TRAY];
  assert.doesNotThrow(() => checkKept(blank(order)));
  for (const [bad, words] of [
    [{ ...RAIL, from: "nowhere" }, /"Rail"/],
    [{ ...RAIL, off: "yes" }, /"off" is yes or no/],
    [{ kind: "widget", name: "Odd" }, /not "widget"/],
    [{ kind: "widget", name: "Odd", off: true }, /not "widget"/],
    [{ ...RAIL, name: "block" }, /read alike|name them alike/],
    [{ ...RAIL, name: "" }, /needs a name/],
    [BAD, /there is no point p9/],
    [{ ...DRILL, name: "Drill 2", depth: 0 }, /"Drill 2".*more than 0/],
    [{ ...DRILL, name: "Drill 2", into: "Nothing" }, /"Drill 2"/],
    [{ ...TRAY, name: "Tray 2", open: { axis: "Q", side: "max" } }, /"Tray 2".*axis/],
    [{ ...RAIL, stock: "nope" }, /nope/],
  ] as [object, RegExp][]) {
    assert.throws(() => checkKept(blank([...order, bad])), (e: unknown) => e instanceof Refusal && words.test(e.message), JSON.stringify(bad));
  }
  for (const drawn of [null, "x", [null], [{ kind: "plate" }]]) assert.throws(() => checkKept({ ...blank([]), drawn }), Refusal);
  assert.throws(() => checkKept(blank([{ ...BAD, name: "Holes", off: true }, SK, BLOCK, DRILL])), /"Drill"/, "a malformed sketch that is off is not kept for the step that needs it");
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

// Step 3.1f. By hand, 16 ga at 90 degrees: setback 2 x 0.0598 = 0.1196, allowance 1.4 x 0.0598 x pi/2 = 0.1315, so a lip adds
// its height less 0.1077 (2 x 0.1196 - 0.1315). A lip too low for its bend counts at 0.1197, the least there is: it adds 0.0120.
const SHEET = (w: number, h = 118) => ({ kind: "plate", name: "Tray", stock: "sheet 16ga", plane: "top", at: [0, 0, 0], w, h });
const lip = (edge: string, height: number | string, more: object = {}) => ({ kind: "flange", name: `Lip ${edge}`, plate: "Tray", edge, height, angle: 90, way: "up", ...more });
const LEAN = lip("right", 2, { angle: 135 }), SHORT = lip("bottom", 1, { to: 0.5 });
const why = (d: Design, name: string) => stepList(d).find((s) => s.name === name)!.why;
const whole = (d: Design) => { try { checkDesign(d); return undefined; } catch (e) { assert.ok(e instanceof Refusal); return e.message; } };
const tooBig = (w: string, h: string, name: string) => `"${name}": the developed flat at ${w} x ${h} will not fit the largest sheet the laser takes, 60 x 120 either way round.`;
const SQUARE = /, or make the right flange 90 degrees\.$/, NOT_SQUARE = /: stop the bottom flange at least 1\.4565 in short at its "to" end, or make one of them lower or the plate bigger\.$/;

test("the timeline offers no change that a lip further down the list makes too big for the laser's sheet (step 3.1f)", () => {
  // The right lip square: 58 + 1.8923 = 59.8923 wide beside the bottom lip alone, and 0.2673 more with the left one: 60.1596.
  const left = lip("left", 0.375), d = blank([SHEET(58), LEAN, SHORT, left]);
  assert.deepEqual(states(d), ["Tray:built", "Lip right:built", "Lip bottom:broken", "Lip left:built"]);
  assert.match(why(d, "Lip bottom")!, NOT_SQUARE);
  assert.equal(why(d, "Lip bottom"), whole(d));
  assert.equal(whole(blank([SHEET(58), { ...LEAN, angle: 90 }, SHORT, left])), tooBig("60.1596", "118.8923", "Tray 58 x 118"));
  assert.equal(whole(blank([SHEET(58), LEAN, { ...SHORT, to: 1.4565 }, left])), undefined, "the change it does offer builds");
  assert.match(why(blank([SHEET(58), LEAN, SHORT, lip("left", "low")], [{ name: "low", value: 0.375 }]), "Lip bottom")!, NOT_SQUARE, "its height a named size");
  assert.match(why(blank([SHEET(58), LEAN, SHORT, lip("left", "nope")]), "Lip bottom")!, SQUARE, "a lip with no height that can be worked out has no size to count");
});

test("a lip before the step counts too, built or broken (step 3.1f)", () => {
  assert.match(why(blank([SHEET(58), lip("left", 0.375), LEAN, SHORT]), "Lip bottom")!, NOT_SQUARE);
  // Too low for its bend, so broken: 58.1 + 1.8923 = 59.9923 without it, 60.0043 with it.
  const d = blank([SHEET(58.1), lip("left", 0.05), LEAN, SHORT]);
  assert.deepEqual(states(d), ["Tray:built", "Lip left:broken", "Lip right:built", "Lip bottom:broken"]);
  assert.match(why(d, "Lip bottom")!, NOT_SQUARE);
});

test("a lip that is turned off, or on another plate, is not counted (step 3.1f)", () => {
  const other = { ...SHEET(20, 20), name: "Other", at: [80, 0, 0] };
  for (const more of [[lip("left", 0.375, { off: true })], [other, lip("left", 0.375, { plate: "Other" })]]) {
    const d = blank([SHEET(58), LEAN, SHORT, ...more]);
    assert.match(why(d, "Lip bottom")!, SQUARE);
    assert.equal(why(d, "Lip bottom"), whole(d));
    assert.equal(whole(blank([SHEET(58), { ...LEAN, angle: 90 }, SHORT, ...more])), undefined, "that change builds");
  }
});

test("a flat too big for the sheet breaks only the lip that makes it so, and is said with every lip counted (step 3.1f)", () => {
  // 59 + 0.8923 = 59.8923, + 0.3923 = 60.2846 wide; the bottom lip, further down, makes it 118.8923 long.
  const d = blank([SHEET(59), lip("left", 1), lip("right", 0.5), lip("bottom", 1)]);
  assert.deepEqual(states(d), ["Tray:built", "Lip left:built", "Lip right:broken", "Lip bottom:built"]);
  assert.equal(why(d, "Lip right"), tooBig("60.2846", "118.8923", "Tray 59 x 118"));
  assert.equal(why(d, "Lip right"), whole(d));
  // A second lip on one edge is still told that, whatever comes after it.
  assert.match(why(blank([SHEET(59), lip("left", 1), lip("left", 2, { name: "Again" }), lip("right", 0.5)]), "Again")!, /the left edge already has the flange "Lip left"/);
});

test("a plate with no lips says what it did (step 3.1f)", () => {
  const words = '"Tray": at 70 x 118 it will not fit the largest sheet the laser takes, 60 x 120 either way round; draw it in pieces that fit.';
  assert.equal(why(blank([SHEET(70)]), "Tray"), words);
  assert.equal(why(blank([SHEET(70), { ...SHEET(20, 20), name: "Other" }, lip("left", 1, { plate: "Other" })]), "Tray"), words);
});

test("a save refused for a lip wrong in itself offers no height that the plate's other lips make too big (step 3.1f)", () => {
  // The left lip at its least, 59.8 + 0.0120 = 59.8120, fits alone; with the right one, 0.1923 more, it is 60.0043.
  const refused = (...lips: unknown[]) => { try { checkKept(blank([SHEET(59.8), lip("left", 0.05), ...lips])); return ""; } catch (e) { return (e as Error).message; } };
  assert.match(refused(), /make it at least 0\.1197 in\.$/);
  assert.equal(refused(lip("right", 0.3)), tooBig("60.0043", "118", "Tray 59-13/16 [59.8] x 118"));
});

test("a save is refused for the step that is wrong, not for an earlier lip of its own that would be too big with the others (step 3.1f)", () => {
  // Lip1 square on the left makes 59.8923 wide, Lip3 on the right 59.3923, both 60.2846. Lip2 names a lip as its plate, which is what is wrong.
  const one = lip("left", 1, { name: "Lip1" }), two = lip("top", 1, { name: "Lip2", plate: "Lip1" }), three = lip("right", 0.5, { name: "Lip3" });
  const words = '"Lip2": a flange needs an earlier active plate drawn as a plain rectangle. Its plate is "Lip1".';
  const refused = (d: Design) => { try { checkKept(d); return ""; } catch (e) { assert.ok(e instanceof Refusal); return e.message; } };
  assert.equal(refused(blank([SHEET(59), two, { ...one, off: true }, three])), words, "Lip1 off");
  assert.equal(refused(blank([SHEET(59), one, three, two])), words, "Lip1 on, Lip2 last");
  // The named sizes in use are still said after the words.
  assert.equal(refused(blank([SHEET(59.8), lip("left", "low"), lip("right", 0.3)], [{ name: "low", value: 0.05 }])), `${tooBig("60.0043", "118", "Tray 59-13/16 [59.8] x 118")} (Named sizes in use: low = 0.05.)`);
});
