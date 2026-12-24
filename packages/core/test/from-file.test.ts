// Step 2.4a: what a design says of a file from outside: a bought part's step, and the file a sketch came from.
import { test } from "node:test";
import assert from "node:assert/strict";
import { boughtWeight, checkDrawn, drawnParts, Refusal, SOLID_MATERIALS, type DrawnStep } from "../src/index.ts";

const sha256 = "0123456789abcdef".repeat(4), file = { name: "caster.step", sha256 };
const bought = (more: object = {}) => ({ kind: "bought", name: "Caster", file, ...more });
const refused = (step: object, what: RegExp) => assert.throws(() => checkDrawn([step]), (e: unknown) => { assert.ok(e instanceof Refusal, String(e)); assert.match(e.message, what); return true; });

test("a bought part is its file, where it goes, which way it is turned, and its weight or its material", () => {
  for (const more of [{}, { at: [1, 2, 3], turn: [90, 0, 0], weight: 2.5 }, { material: "steel" }, { file: { ...file, unit: "mm" } }, { off: true }]) checkDrawn([bought(more)]);
  // It is no plate, member or panel: nothing is cut from stock.
  assert.deepEqual(drawnParts([bought()] as DrawnStep[], 1), []);
});

test("what is wrong with a bought part is said by name", () => {
  refused(bought({ at: [1, 2] }), /"Caster": "at" is where the front left bottom corner of its outside box goes, after the turn, as \[x, y, z\] inches/);
  refused(bought({ at: [0, 0, 5000] }), /"Caster"/);
  refused(bought({ turn: [90, 0] }), /"Caster": "turn" is how far it is turned about X, then Y, then Z, as \[x, y, z\] degrees/);
  refused(bought({ turn: [400, 0, 0] }), /from -360 to 360/);
  refused(bought({ weight: 0 }), /"Caster": "weight" is what one weighs, in pounds, above 0/);
  refused(bought({ weight: "2" }), /"weight"/);
  refused(bought({ weight: 2, material: "steel" }), /"Caster" has a weight typed and a material to work it out from: give one or the other/);
  refused(bought({ material: " " }), /"material"/);
  refused(bought({ stock: "caster" }), /a bought part has no "stock"/);
  refused(bought({ file: undefined }), /"Caster": "file" must be the file it came from/);
});

test("the file is a name and a fingerprint, never a path, on a bought part and on a sketch alike", () => {
  const sketch = (f: unknown) => ({ kind: "sketch", name: "Caster", plane: "front", at: [0, 0, 0], points: {}, items: {}, file: f });
  checkDrawn([sketch(file)]);
  for (const step of [(f: unknown) => bought({ file: f }), sketch]) {
    refused(step({ ...file, name: "../caster.step" }), /folder path/);
    refused(step({ ...file, name: "" }), /needs "name"/);
    for (const bad of ["../../secret", sha256.toUpperCase(), sha256.slice(1), 5, undefined]) refused(step({ ...file, sha256: bad }), /"Caster": "sha256" is the fingerprint of "caster\.step": 64 letters/);
    refused(step({ ...file, unit: "yd" }), /"Caster": "unit" is the unit of "caster\.step", one of "in", "ft", "mm", "cm" or "m", not "yd"/);
    refused(step({ ...file, path: "C:/x" }), /"file" has no "path"/);
  }
});

test("a bought part weighs what was typed, or its volume in the material named; otherwise its weight is not known, and why", () => {
  const good = { volume: 10 }, bad = { volume: 10, bad: "its surface is open" };
  assert.deepEqual(boughtWeight({ weight: 2.5 }, bad), { weightLb: 2.5 });
  assert.deepEqual(boughtWeight({ material: "Steel" }, good), { weightLb: 10 * SOLID_MATERIALS.get("steel")! });
  assert.deepEqual(boughtWeight({}, good), { weightLb: null, why: "weight not known" });
  assert.deepEqual(boughtWeight({ material: "steel" }, bad), { weightLb: null, why: "weight not known: its surface is open" });
  assert.deepEqual(boughtWeight({ material: "steel" }), { weightLb: null, why: "weight not known: its file was not read" });
  assert.deepEqual(boughtWeight({ material: "rubber" }, good), { weightLb: null, why: "weight not known: no known density for rubber" });
});
