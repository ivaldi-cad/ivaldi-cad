// Step 2.4a: a supplier's STEP file read into solids. Every file is one we write ourselves (outside-files.ts).
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { Refusal, type FileUnit } from "@gerarden-cad/core";
import { initKernel, openStep, placeStep, STEP_MOST, unitWords, volumeOf } from "../src/index.ts";
import { block, noUnit, open, roundParts, seeded, stepBytes, stepText, swapLetters, together } from "./outside-files.ts";

before(() => initKernel());
const bytes = (text: string) => new Uint8Array(Buffer.from(text, "latin1"));
const near = (got: number, want: number, within: number, what: string) => assert.ok(Math.abs(got - want) <= within, `${what}: ${got}, should be ${want}`);
const said = (what: RegExp) => (e: unknown) => { assert.ok(e instanceof Refusal, String(e)); assert.match(e.message, what); assert.match(e.message, /^"part\.step" .*\. Nothing was brought in\.$/); return true; };
const refused = (text: string | Uint8Array, what: RegExp, unit?: FileUnit, most?: typeof STEP_MOST) => assert.rejects(openStep(typeof text === "string" ? bytes(text) : text, "part.step", unit, most), said(what));

test("E04: a half ball on a block, a ring, a cone and a rounded block, in inches and in millimetres: each one solid, to 0.001 percent and 0.001 in", async () => {
  const jobs = roundParts().flatMap((p) => (["in", "mm"] as const).map((unit) => ({ ...p, unit })));
  for (const p of jobs) {
    const what = `${p.name}, ${p.unit}`, r = await openStep(await stepBytes([p], p.unit), "part.step"), { shapes: [shape, ...more], box } = placeStep(r, {});
    assert.deepEqual([r.unit, r.skipped, r.bad, more.length], [p.unit, [], undefined, 0], what);
    for (const v of [r.volume, volumeOf(shape!)]) near(v, p.volume, p.volume * 1e-5, what);
    for (const b of [r.box, box]) p.size.forEach((s, i) => near(b[2 * i + 1]! - b[2 * i]!, s, 0.001, `${what}, side ${i + 1}`));
  }
});

test("E04: only loose surfaces is refused; a solid beside two loose surfaces opens, and they are counted", async () => {
  const sheet = (x: number) => ({ shape: open(block(x, 0, 0, 1, 1, 1), "surface") });
  await refused(await stepText([sheet(0)]), /holds no solid, only loose surfaces/);
  const r = await openStep(await stepBytes([{ shape: block(0, 0, 0, 4, 2, 1) }, sheet(6), sheet(9)]), "part.step");
  assert.deepEqual([r.bodies.length, r.skipped, r.bad], [1, ["2 loose surfaces"], undefined]);
  near(r.volume, 8, 1e-6, "the solid alone");
  assert.deepEqual(r.box.map((x) => Math.round(x * 1e3) / 1e3), [0, 4, 0, 2, 0, 1]);
});

test("two bodies come in as two, where the file has them", async () => {
  const r = await openStep(await stepBytes([{ shape: block(1, 2, 3, 4, 2, 1) }, { shape: block(6, 2, 3, 1, 1, 1) }], "mm"), "part.step");
  assert.equal(r.bodies.length, 2);
  near(r.volume, 9, 1e-6, "both");
  assert.deepEqual(r.box.map((x) => Math.round(x * 1e3) / 1e3), [1, 7, 2, 4, 3, 4]);
});

test("a solid with an open surface comes in and says so, alone, beside a sound one, and beside a loose surface", async () => {
  const bad = { shape: open(block(0, 0, 0, 4, 2, 1), "solid") }, good = { shape: block(6, 0, 0, 1, 1, 1) }, loose = { shape: open(block(9, 0, 0, 1, 1, 1), "surface") };
  const alone = await openStep(await stepBytes([bad]), "part.step");
  assert.deepEqual([alone.bad, alone.bodies.length, alone.skipped], ["its surface is open", 1, []]);
  assert.deepEqual(alone.box.map((x) => Math.round(x * 1e3) / 1e3), [0, 4, 0, 2, 0, 1]);
  const two = await openStep(await stepBytes([bad, good]), "part.step");
  assert.deepEqual([two.bad, two.bodies.length, two.skipped], ["1 of its 2 solids has an open surface", 2, []]);
  const three = await openStep(await stepBytes([bad, good, loose]), "part.step");
  assert.deepEqual([three.bad, three.bodies.length], ["1 of its 2 solids has an open surface", 1]);
});

test("the unit is the file's own; none is asked for, two are refused, and one that is not the file's is refused", async () => {
  const shape = block(0, 0, 0, 4, 2, 1), inch = await stepText([{ shape }]), mm = await stepText([{ shape }], "mm");
  await refused(noUnit(inch), /names no unit, so its size is not known. Say which .*unit=in or unit=mm/);
  for (const [unit, long] of [["in", 4], ["ft", 48], ["mm", 4 / 25.4], ["cm", 4 / 2.54], ["m", 4 / 0.0254]] as const) {
    const r = await openStep(bytes(noUnit(inch)), "part.step", unit);
    near(r.box[1] - r.box[0], long, 1e-6 * long, unit);
    assert.equal(r.unit, unit);
  }
  await refused(together(inch, mm), /drawn in two units \((inches and millimetres|millimetres and inches)\)/);
  await refused(together(inch, noUnit(inch)), /drawn in two units/);
  await refused(mm, /says it is drawn in millimetres, not inches. Leave the unit out/, "in");
  assert.equal((await openStep(bytes(mm), "part.step", "mm")).unit, "mm");
  await refused(mm.replaceAll(".MILLI.", ".NANO."), /a unit Ivaldi does not read/);
});

test("a unit's name is checked against what the file says it is long: when they disagree the unit is asked for, and a name we do not know goes by its length and says so", async () => {
  const inch = await stepText([{ shape: block(0, 0, 0, 4, 2, 1) }]), long = (r: { box: readonly number[] }) => r.box[1]! - r.box[0]!;
  assert.match(inch, /CONVERSION_BASED_UNIT\('INCH'/);
  /** The 4 in block with its unit called something else, and said to be so many millimetres. */
  const unit = (called: string, mm = 25.4) => inch.replaceAll("'INCH'", `'${called}'`).replace("LENGTH_MEASURE(25.4)", `LENGTH_MEASURE(${mm})`).replace(/LENGTH_MEASURE_WITH_UNIT\(25\.4/, `LENGTH_MEASURE_WITH_UNIT(${mm}`);
  const mine = [["inches", 25.4, "in", ["INCH", "inches", "In", "IN.", "INCH_UNIT"]], ["feet", 304.8, "ft", ["FOOT", "FEET", "ft"]], ["millimetres", 1, "mm", ["MILLIMETRE", "Millimeters", "MM"]],
    ["centimetres", 10, "cm", ["CENTIMETRE", "CENTIMETERS", "cm"]], ["metres", 1000, "m", ["METRE", "METERS", "m"]], ["micrometres", 0.001, "0.001 mm", ["MICROMETRE", "MICROMETERS", "MICRON", "um"]]] as const;
  for (const [words, mm, reads, names] of mine) {
    const r = await openStep(bytes(unit(names[0], mm)), "part.step"), other = mm === 25.4 ? 1 : 25.4;
    assert.equal(r.unit, reads);
    near(long(r), 4 * mm / 25.4, 1e-6 * mm, words);
    // The same names on another length: the Tester's was METRE on 25.4 mm, which opened as 4 in.
    for (const called of names) await refused(unit(called, other), new RegExp(`calls its unit ${words} and gives it ${other} mm, so its size is not known\\. Say which it is drawn in, like unit=in or unit=mm`));
  }
  // The unit typed is the one that counts, whatever the file says.
  for (const [typed, want] of [["in", 4], ["m", 4 / 0.0254], ["mm", 4 / 25.4]] as const) {
    const r = await openStep(bytes(unit("METRE")), "part.step", typed);
    assert.equal(r.unit, typed);
    near(long(r), want, 1e-6 * want, typed);
    near(r.volume, 8 * (want / 4) ** 3, 1e-5 * (want / 4) ** 3, typed);
  }
  // Two that disagree, each its own way, are still two units.
  await refused(together(unit("METRE"), unit("METRE", 1)), /drawn in two units/, "in");
  for (const [called, mm] of [["YARD", 914.4], ["ZOLL", 25.4], ["THOU", 0.0254]] as const) {
    const r = await openStep(bytes(unit(called, mm)), "part.step");
    assert.deepEqual([r.unit, unitWords(r.unit)], [`${mm} mm`, `units of ${mm} mm`]);
    near(long(r), 4 * mm / 25.4, 1e-6 * mm, called);
  }
  assert.equal((await openStep(bytes(unit("ZOLL")), "part.step", "in")).unit, "in");
  await refused(unit("ZOLL"), /says it is drawn in units of 25\.4 mm, not millimetres\. Leave the unit out/, "mm");
  for (const mm of [0, -25.4, 1e-9, 1e300]) await refused(unit("PACE", mm), /a unit Ivaldi does not read/);
});

test("a part goes with the corner of its outside box, after the turn, where it is asked to: turned about X, then Y, then Z", async () => {
  const r = await openStep(await stepBytes([{ shape: block(5, 6, 7, 4, 2, 1) }]), "part.step"), round = (b: number[]) => b.map((x) => Math.round(x * 1e6) / 1e6 + 0);
  assert.deepEqual(round(placeStep(r, {}).box), [5, 9, 6, 8, 7, 8]);
  assert.deepEqual(round(placeStep(r, { at: [0, 0, 0] }).box), [0, 4, 0, 2, 0, 1]);
  assert.deepEqual(round(placeStep(r, { turn: [90, 0, 0] }).box), [5, 9, -8, -7, 6, 8]); // about the file's own origin: its up goes to the front
  for (let twice = 0; twice < 2; twice++) assert.deepEqual(round(placeStep(r, { turn: [90, 0, 0], at: [10, 20, 30] }).box), [10, 14, 20, 21, 30, 32]);
  assert.deepEqual(round(placeStep(r, { turn: [90, 90, 0], at: [0, 0, 0] }).box), [0, 2, 0, 1, 0, 4]);
  assert.deepEqual(round(placeStep(r, { turn: [0, 90, 90], at: [0, 0, 0] }).box), [0, 2, 0, 1, 0, 4]);
  const { shapes, box } = placeStep(r, { turn: [0, 0, 30], at: [1, 1, 1] }), across = 4 * Math.cos(Math.PI / 6) + 2 * 0.5;
  near(box[1] - box[0], across, 1e-6, "turned 30 degrees");
  near(volumeOf(shapes[0]!), 8, 1e-9, "the same part");
  // A round part's box is its real outside, however it is turned.
  const [ball] = roundParts(), half = await openStep(await stepBytes([ball!]), "part.step"), tilted = placeStep(half, { turn: [90, 0, 45], at: [0, 0, 0] }).box;
  near(tilted[5], 2, 0.001, "its height once turned");
});

test("a path in the file is not followed: it is counted, and the part is the same", async () => {
  const text = await stepText([{ shape: block(0, 0, 0, 1, 1, 1) }]), last = Math.max(...[...text.matchAll(/^#(\d+)/gm)].map((m) => Number(m[1])));
  const r = await openStep(bytes(text.replace(/ENDSEC;\s*END-ISO/, `#${last + 1} = DOCUMENT_FILE('../../secret.step','','',#2,'','');\nENDSEC;\nEND-ISO`)), "part.step");
  assert.deepEqual(r.skipped, ["1 other file it points to"]);
  near(r.volume, 1, 1e-9, "the part");
});

test("E38: cut short at 100 places, 100 letters swapped, a number of 400 digits, a list of a billion, empty, and another kind of file: opened or refused in words", async () => {
  const [round] = roundParts(), text = await stepText([round!]), whole = text.trimEnd();
  for (let i = 0; i < 100; i++) await refused(whole.slice(0, Math.floor(whole.length * i / 100)), /is not a STEP file|is cut off/);
  const random = seeded(7);
  let opened = 0;
  for (let i = 0; i < 10; i++) {
    const started = Date.now();
    try { await openStep(bytes(swapLetters(text, 10, random)), "part.step"); opened++; } catch (e) { said(/./)(e); }
    assert.ok(Date.now() - started < STEP_MOST.seconds * 1000 + 1000, `file ${i} took ${Date.now() - started} ms`);
  }
  await refused(text.replace("1.E-07", `1${"0".repeat(399)}.`), /a number 400 digits long/);
  await refused(text.replace(/ENDSEC;\s*END-ISO/, "#99999 = B_SPLINE_CURVE_WITH_KNOTS('',1,(#1,#2),.UNSPECIFIED.,.F.,.F.,(1000000000,2),(0.,1.),.UNSPECIFIED.);\nENDSEC;\nEND-ISO"), /a list that says it holds 1000000000 entries/);
  await refused("", /is not a STEP file/);
  await refused("0\nSECTION\n2\nENTITIES\n0\nENDSEC\n0\nEOF\n", /is not a STEP file, whatever its name says/);
  await refused("ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n", /names no unit|holds no solid/);
  // The next good file opens in the same session.
  near((await openStep(bytes(text), "part.step")).volume, round!.volume, 1e-4, `after ${opened} of 10 damaged ones opened`);
});

test("too big, too many faces and too many solids are each refused in words", async () => {
  const two = await stepText([{ shape: block(0, 0, 0, 1, 1, 1) }, { shape: block(2, 0, 0, 1, 1, 1) }]);
  await refused(new Uint8Array(STEP_MOST.megabytes * 1e6 + 1), /is 10\.0 MB, and the most Ivaldi opens is 10 MB/);
  await refused(two, /it has 12 faces, and the most is 11/, undefined, { ...STEP_MOST, faces: 11 });
  await refused(two, /it has 2 solids, and the most is 1/, undefined, { ...STEP_MOST, solids: 1 });
});

test("E35: a file that takes too long is stopped at the time limit and says so, and the next one opens", async () => {
  const ring = roundParts()[1]!.shape, many = await stepBytes(Array.from({ length: 60 }, (_, i) => ({ shape: ring.clone().translate(4 * i, 0, 0) })));
  const started = Date.now();
  await refused(many, /took more than 0\.05 seconds to read, so it was stopped/, undefined, { ...STEP_MOST, seconds: 0.05 });
  assert.ok(Date.now() - started < 2000, `${Date.now() - started} ms`);
  assert.equal((await openStep(many, "part.step")).bodies.length, 60);
});
