// Step 2.9l: a supplier's file whose corners do not meet its faces is bad, and says why. The modeller takes one by making the corner
// as loose as it is wrong, and then calls it valid. The limit is 0.01 in; every number here is worked by hand from a plain block.
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { getOC } from "replicad";
import { cornersMeet, initKernel, openStep } from "../src/index.ts";
import { block, noUnit, open, stepText } from "./outside-files.ts";
import { bothWays, bytesOf, changed, cornerOff, cornerOffMm, lastUnread, plain, point, twice } from "./moved-corners.ts";

before(() => initKernel());
const OFF = "its corners and edges do not lie on its faces";
const read = (text: string, unit?: Parameters<typeof openStep>[2]) => openStep(bytesOf(text), "part.step", unit);

test("E04: a corner 1/2 in off its faces: the file is bad, and says why", async () => {
  const r = await read(cornerOff(await plain()));
  assert.deepEqual([r.bad, r.bodies.length], [OFF, 1]);
});

test("several bodies: one that is off makes the file bad, and the words say how many of how many", async () => {
  const near = await stepText([{ shape: block(0, 0, 0, 4, 4, 2) }, { shape: block(9, 0, 0, 1, 1, 1) }]), three = await stepText([{ shape: block(0, 0, 0, 4, 4, 2) }, { shape: block(9, 0, 0, 1, 1, 1) }, { shape: block(20, 0, 0, 1, 1, 1) }]);
  const last = (text: string) => changed(text, [point(10, 1, 1), point(10.5, 1, 1)]);
  assert.deepEqual([(await read(near)).bad, (await read(last(near))).bad, (await read(cornerOff(last(three)))).bad],
    [undefined, "1 of its 2 solids has corners and edges that do not lie on its faces", "2 of its 3 solids have corners and edges that do not lie on their faces"]);
});

test("the limit is in inches, whatever the file is drawn in, and whatever unit is typed for one that names none", async () => {
  const inch = await plain(), mm = await cornerOffMm();
  assert.equal((await read(mm)).bad, OFF, "12.7 mm");
  // 0.1 of the file's unit: 0.1 in, 0.0039 in where it is millimetres, 1.2 in where it is feet. 0.5 is 0.0197 in where it is millimetres.
  const said = async (by: number, unit: "in" | "mm" | "ft") => (await read(noUnit(cornerOff(inch, by)), unit)).bad;
  assert.deepEqual([await said(0.1, "in"), await said(0.1, "mm"), await said(0.1, "ft"), await said(0.5, "mm")], [OFF, undefined, OFF, OFF]);
});

test("corners a few thousandths off, one each way, and a sound part 140000.007 in away are still sound, with the volume of the plain block", async () => {
  // The side the corners are on is 4 x 2: moved by no more than so much, it takes or gives no more than 8 times that.
  const far = await stepText([{ shape: block(0, 0, 0, 4, 4, 2).translate(140000.007, 0, 0) }]), files: [string, string, number][] = [["0.009 off", cornerOff(await plain(), 0.009), 0.009], ["0.003 each way", await bothWays(), 0.003], ["far", far, 1e-6]];
  for (const [what, text, by] of files) {
    const r = await read(text);
    assert.equal(r.bad, undefined, what);
    assert.ok(Math.abs(r.volume - 32) <= 8 * by, `${what}: ${r.volume} cu in, by hand 4 x 4 x 2`);
  }
  assert.equal((await read(cornerOff(await plain(), 0.011))).bad, OFF, "0.011 off is over the limit");
});

const big = () => ({ shape: block(0, 0, 0, 4, 4, 2) }), small = (x = 9) => ({ shape: block(x, 0, 0, 1, 1, 1) }), gap = () => ({ shape: open(big().shape, "solid") }), sheet = () => ({ shape: open(big().shape, "surface") });
const AT: [number, number, number] = [0, 20, 0];

test("a bad block placed twice, once turned, beside a sound one: the words count the bodies that were read, 2 of 3", async () => {
  const r = await read(twice(cornerOff(await stepText([big(), small()])), AT));
  assert.deepEqual([r.bodies.length, r.bad], [3, "2 of its 3 solids have corners and edges that do not lie on their faces"]);
  // The only solid written in the file, placed twice, beside a loose surface.
  const only = await read(twice(cornerOff(await stepText([big(), { shape: open(small().shape, "surface") }])), AT));
  assert.deepEqual([only.bodies.length, only.bad], [2, "2 of its 2 solids have corners and edges that do not lie on their faces"]);
});

test("a solid placed twice does not hide one that could not be read: the file is not taken for whole", async () => {
  const three = await stepText([big(), small(), small(20)]);
  assert.deepEqual([(await read(twice(three, AT))).bad, (await read(lastUnread(three))).bad], [undefined, "1 of its 3 solids could not be read"]);
  const r = await read(lastUnread(twice(three, AT)));
  assert.deepEqual([r.bodies.length, r.bad], [3, "1 of its 3 solids could not be read"]); // two of the three written came in, one of them at two places
});

test("an open solid placed twice is two open bodies, and a loose surface placed twice makes no solid open", async () => {
  assert.equal((await read(twice(await stepText([gap(), small()]), AT))).bad, "2 of its 3 solids have an open surface");
  const beside = await read(twice(await stepText([sheet(), small()]), AT));
  assert.deepEqual([beside.bad, beside.bodies.length], [undefined, 1]);
  // Which of the surfaces are the open solid's cannot be told once a loose one is among them, so then the solids are counted as the file writes them.
  assert.equal((await read(twice(await stepText([gap(), small(), sheet()]), AT))).bad, "1 of its 2 solids has an open surface");
  assert.equal((await read(lastUnread(await stepText([gap(), small(), small(20)])))).bad, "1 of its 3 solids has an open surface"); // the one that could not be read is still counted
});

test("a solid whose skin falls into two pieces is one open solid, not two", async () => {
  // Only the last two of the block's six faces are left in its skin, its base and its top: they touch nowhere.
  const apart = (text: string) => changed(text, [/(?<!CLOSED_SHELL[\s\S]*)(CLOSED_SHELL\('',\()#\d+,#\d+,#\d+,#\d+,/g, "$1"]);
  const alone = await read(apart(await plain()));
  assert.deepEqual([alone.bodies.length, alone.bad], [2, "its surface is open"]);
  assert.equal((await read(apart(await stepText([big(), small(), small(20)])))).bad, "1 of its 3 solids has an open surface");
});

test("a looseness that is no number is bad, and so is one that only the edges have", (t) => {
  // In every file tried the modeller has a corner as loose as its edges, so both are made up.
  const shape = block(0, 0, 0, 1, 1, 1), { BRep_Tool, TopAbs_ShapeEnum: kind } = getOC();
  assert.equal(cornersMeet(shape), true);
  for (const says of [() => NaN, () => Infinity, () => -Infinity, (of: { ShapeType(): unknown }) => (of.ShapeType() === kind.TopAbs_EDGE ? 0.5 : 0)]) {
    const made = t.mock.method(BRep_Tool, "Tolerance", says as typeof BRep_Tool.Tolerance);
    assert.equal(cornersMeet(shape), false);
    made.mock.restore();
  }
});
