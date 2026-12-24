// Step 2.18, row E51: what was loosened is shown as loose. A point that can move only as another turns round a corner
// is not named.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Refusal, sketchTools as T, type DrawnSketch, type DrawnStep, type SketchLock } from "@gerarden-cad/core";
import { checkSketchesSized, solveSketch } from "../src/index.ts";

test("E51: with the right side's plumb lock taken off an 8 x 4 outline, both corners that can now move are shown loose", async () => {
  let s = T.rectangle(T.newSketch("Outline", "top", [0, 0, 0]), [0, 0], [8, 4]).sketch;
  for (const k of [{ fixed: "p1" }, { size: "l1", value: 8 }, { size: "l2", value: 4 }]) s = T.addLock(s, k).sketch;
  s = T.removeLock(s, "k2"); // l2 is plumb
  const pulled = await solveSketch(s, { drag: { point: "p3", to: [9, 4] } });
  assert.equal(pulled.status, "solved", pulled.message);
  assert.ok(pulled.sketch.points.p4![1] < 3.9, `the drag moves p4 too: ${pulled.sketch.points.p4}`); // to sqrt(15) = 3.87
  assert.deepEqual((await solveSketch(s)).loose, ["p3", "p4"]);
});

/** A sketch in a few words: its points, its items and its locks. */
const sketch = (points: DrawnSketch["points"], items: DrawnSketch["items"], ...locks: SketchLock[]): DrawnSketch =>
  ({ kind: "sketch", name: "S", plane: "top", at: [0, 0, 0], points, items, locks: Object.fromEntries(locks.map((k, i) => [`k${i + 1}`, k])) });
const looseIn = async (s: DrawnSketch) => { const r = await solveSketch(s); assert.equal(r.status, "solved", r.message); assert.equal(r.dof === 0, r.loose.length === 0, r.message); return r.loose; };

test("E51: a point held by its mirror image is not loose, and both are when neither is held", async () => {
  const s = (...more: SketchLock[]) => sketch({ p1: [0, 0], p2: [0, 4], p3: [-2, 1], p4: [2, 1] }, { l1: { line: ["p1", "p2"] } }, { fixed: "p1" }, { fixed: "p2" }, { symmetric: ["p3", "p4", "l1"] }, ...more);
  assert.deepEqual(await looseIn(s({ fixed: "p3" })), []);
  assert.deepEqual(await looseIn(s()), ["p3", "p4"]);
});

test("E51: locks that say the same thing twice neither hold nor free a corner", async () => {
  let s = T.rectangle(T.newSketch("Outline", "top", [0, 0, 0]), [0, 0], [8, 4]).sketch;
  for (const k of [{ fixed: "p1" }, { size: "l1", value: 8 }, { size: "l3", value: 8 }, { equal: ["l1", "l3"] }, { parallel: ["l1", "l3"] }] as SketchLock[]) s = T.addLock(s, k).sketch;
  assert.deepEqual(await looseIn(s), ["p3", "p4"]);
  assert.deepEqual(await looseIn(T.addLock(s, { distance: ["p1", "p3"], value: Math.hypot(8, 4) }).sketch), []);
});

test("E51: a circle touching a line slides along it, and is named when its size is free", async () => {
  // It touches at p4, on them both and straight below the centre.
  const s = (...more: SketchLock[]) => sketch({ p1: [0, 0], p2: [8, 0], p3: [4, 1], p4: [4, 0] }, { l1: { line: ["p1", "p2"] }, o1: { circle: "p3", d: 2 } },
    { fixed: "p1" }, { fixed: "p2" }, { on: ["p4", "l1"] }, { on: ["p4", "o1"] }, { across: ["p3", "p4"], value: 0 }, ...more);
  assert.deepEqual(await looseIn(s()), ["p3", "p4", "o1"]);
  assert.deepEqual(await looseIn(s({ size: "o1", value: 2 })), ["p3", "p4"]);
  assert.deepEqual(await looseIn(s({ size: "o1", value: 2 }, { distance: ["p3", "l1"], value: 1 })), ["p3", "p4"]);
  assert.deepEqual(await looseIn(s({ size: "o1", value: 2 }, { across: ["p1", "p3"], value: 4 })), []);
});

test("E51: a point where a line just touches a circle is held, though each lock alone lets it slide that way", async () => {
  const s = (y: number) => sketch({ p1: [0, 0], p2: [-4, y], p3: [4, y], p4: [0.3, 1.9] }, { l1: { line: ["p2", "p3"] }, o1: { circle: "p1", d: 4 } },
    { fixed: "p1" }, { fixed: "p2" }, { fixed: "p3" }, { size: "o1", value: 4 }, { on: ["p4", "o1"] }, { on: ["p4", "l1"] });
  assert.deepEqual(await looseIn(s(2)), []);
  assert.deepEqual(await looseIn(s(1.5)), []);
});

test("E51: a chain pulled straight is held between its ends, and swings with an end that is free", async () => {
  const s = (...more: SketchLock[]) => sketch({ p1: [0, 0], p2: [4, 0.2], p3: [8, 0] }, { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p3"] } }, { fixed: "p1" }, { size: "l1", value: 4 }, { size: "l2", value: 4 }, ...more);
  assert.deepEqual(await looseIn(s({ fixed: "p3" })), []);
  assert.deepEqual(await looseIn(s({ distance: ["p1", "p3"], value: 8 })), ["p2", "p3"]);
});

test("E51: links folded flat that can part two ways are loose", async () => {
  assert.deepEqual(await looseIn(sketch({ p1: [0, 0], p2: [4, 0], p3: [3, 0], p4: [7, 0] }, { l1: { line: ["p1", "p3"] }, l2: { line: ["p3", "p4"] }, l3: { line: ["p4", "p2"] } },
    { fixed: "p1" }, { fixed: "p2" }, { size: "l1", value: 3 }, { size: "l2", value: 4 }, { size: "l3", value: 3 })), ["p3", "p4"]);
});

// From the review of step 2.38: what is free was called held. A thing is held only when the locks prove it.

/** Numbers from -1/2 to 1/2, the same ones every time. */
const dice = () => { let seed = 238; return () => (seed = (seed * 48271) % 2147483647) / 2147483647 - 0.5; };

/** A line `long` in long, level only as its length is its reach, with an arc of radius r standing on its end. */
const lineAndArc = (long: number, r: number, ...more: SketchLock[]) => sketch({ p1: [0, 0], p2: [long, 0], p3: [long, r], p4: [long, 2 * r] }, { l1: { line: ["p1", "p2"] }, a1: { arc: ["p3", "p2", "p4"] } },
  { across: ["p1", "p2"], value: long }, { size: "l1", value: long }, { distance: ["p3", "l1"], value: r }, { tangent: ["l1", "a1"] }, { distance: ["p3", "p1"], value: Math.hypot(long, r) }, ...more);

test("E51: a line and an arc with nothing fixed slide two ways and the arc's end runs round: 3 to go, in 48 sizes, and no plate is made of it", async () => {
  const wrong: string[] = [];
  for (const long of [2, 4, 6, 8, 10, 12]) for (const r of [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]) {
    const s = lineAndArc(long, r), { status, dof, loose } = await solveSketch(s);
    if (status !== "solved" || dof !== 3 || loose.join() !== "p1,p2,p3,p4") wrong.push(`${long} x ${r}: ${status}, ${dof} to go, ${loose}`);
    const plate = { kind: "plate", name: "Base", stock: "sheet 11ga", sketch: s.name } as DrawnStep;
    await assert.rejects(checkSketchesSized([s, plate]), (e: unknown) => e instanceof Refusal && /not fully sized: 3 sizes to go/.test(e.message));
  }
  assert.deepEqual(wrong, []);
  assert.deepEqual(await looseIn(lineAndArc(4, 1, { fixed: "p1" })), ["p4"]);
  assert.deepEqual(await looseIn(lineAndArc(4, 1, { fixed: "p1" }, { across: ["p3", "p4"], value: 0 })), []);
});

test("E51: in a slot with three points fixed, the two that can only swing up together are loose", async () => {
  const s = sketch({ p1: [0, 0], p2: [4, 0], p3: [4, 1], p4: [4, 2], p5: [0, 2], p6: [0, 1] }, { l1: { line: ["p1", "p2"] }, a1: { arc: ["p3", "p2", "p4"] }, l2: { line: ["p4", "p5"] }, a2: { arc: ["p6", "p5", "p1"] } },
    { fixed: "p3" }, { fixed: "p5" }, { fixed: "p6" }, { size: "l2", value: 4 }, { distance: ["p2", "p4"], value: 2 }, { distance: ["p5", "p1"], value: 2 });
  // Another place, worked out by hand: p4 a tenth of a turn's radian up on its 4 in, and p2 as far from p3 as p4 is and 2 in from p4.
  const p4: [number, number] = [4 * Math.cos(0.1), 2 + 4 * Math.sin(0.1)], way = [p4[0] - 4, p4[1] - 1] as const, r = Math.hypot(...way), turn = -2 * Math.asin(1 / r);
  const p2: [number, number] = [4 + way[0] * Math.cos(turn) - way[1] * Math.sin(turn), 1 + way[0] * Math.sin(turn) + way[1] * Math.cos(turn)];
  const there = await solveSketch({ ...s, points: { ...s.points, p2, p4 } });
  assert.equal(there.status, "solved");
  for (const [id, p] of Object.entries({ p2, p4 })) assert.ok(Math.hypot(there.sketch.points[id]![0] - p[0], there.sketch.points[id]![1] - p[1]) < 1e-6, `every lock holds there too: ${id} is at ${there.sketch.points[id]}`);
  assert.deepEqual(await looseIn(s), ["p2", "p4"]);
});

test("E51: a 4 x 2 rectangle with its height free is loose, drawn 300 ways out of true or squashed to next to nothing", async () => {
  const rnd = dice(), s = (high: number, by: number) => sketch({ p1: [by * rnd(), 2 - high + by * rnd()], p2: [4 + by * rnd(), 2 - high + by * rnd()], p3: [4, 2], p4: [0, 2] }, { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p3"] }, l3: { line: ["p3", "p4"] }, l4: { line: ["p4", "p1"] } },
    { fixed: "p3" }, { fixed: "p4" }, { parallel: ["l1", "l3"] }, { parallel: ["l2", "l4"] }, { equal: ["l2", "l4"] }, { square: ["l3", "l4"] });
  let held = 0;
  for (let i = 0; i < 300; i++) if ((await looseIn(s(2, 0.4))).join() !== "p1,p2") held++;
  // Squashed, the solver may find no shape at all and say so.
  for (const high of [0.01, 1e-3, 1e-4, 1e-5]) for (let i = 0; i < 25; i++) { const { status, loose } = await solveSketch(s(high, 0.1)); if (status === "solved" && loose.join() !== "p1,p2") held++; }
  assert.equal(held, 0, "called held");
});

test("E51: links that hang on each other's swing all move, though the last moves by next to nothing at first", async () => {
  // p2 swings over p1. p4 keeps level with it on a link from p3, so it goes across by the square of that; and p6 up by the square of p4's.
  for (const long of [1, 8, 40, 240]) assert.deepEqual(await looseIn(sketch({ p1: [0, 0], p2: [0, long], p3: [3, long], p4: [3 + long, long], p5: [3 + long, long + 3], p6: [3 + long, 2 * long + 3] },
    { l1: { line: ["p1", "p2"] }, l2: { line: ["p3", "p4"] }, l3: { line: ["p5", "p6"] } }, { fixed: "p1" }, { fixed: "p3" }, { fixed: "p5" }, { size: "l1", value: long }, { size: "l2", value: long }, { size: "l3", value: long },
    { up: ["p2", "p4"], value: 0 }, { across: ["p4", "p6"], value: 0 })), ["p2", "p4", "p6"], `${long} long`);
});

test("E51: a point that slides on a line is loose where the solver stops a little short of the place that line only just reaches", async () => {
  const rnd = dice(), near = (x: number, y: number): [number, number] => [x + 0.1 * rnd(), y + 0.1 * rnd()];
  // p3 turns about p4 on 1 in, and p6 is on that line and level with p4. p3 stays 1 in off the line p6 p7, so it is level with p4 too. p9, on that line and level with p4, slides.
  const level = () => sketch({ p3: near(1, 1), p4: [0, 1], p6: near(0, 1), p7: [0, 5], p9: near(2, 1) }, { l1: { line: ["p4", "p3"] }, l3: { line: ["p6", "p7"] } },
    { fixed: "p4" }, { fixed: "p7" }, { up: ["p6", "p7"], value: 4 }, { on: ["p6", "l1"] }, { size: "l1", value: 1 }, { distance: ["p3", "l3"], value: 1 }, { up: ["p4", "p9"], value: 0 }, { on: ["p9", "l1"] });
  // l1 stays 1 in off p6, so it is level, and p2 on it 2 in from p4 is right under p4. p8, on the line p2 p4 and right over p4, slides.
  const plumb = () => sketch({ p1: [0, 0], p2: near(4, 0), p4: [4, 2], p6: [0, 1], p8: near(4, 5) }, { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p4"] } },
    { fixed: "p1" }, { fixed: "p4" }, { fixed: "p6" }, { distance: ["p6", "l1"], value: 1 }, { distance: ["p2", "p4"], value: 2 }, { across: ["p4", "p8"], value: 0 }, { on: ["p8", "l2"] });
  const held = { p9: 0, p8: 0 };
  for (let i = 0; i < 50; i++) { if (!(await looseIn(level())).includes("p9")) held.p9++; if (!(await looseIn(plumb())).includes("p8")) held.p8++; }
  assert.deepEqual(held, { p9: 0, p8: 0 }, "called held, of 50 each");
});

test("E51: a stick on a swinging link is loose at any size, down to lines a thousandth of an inch long", async () => {
  // p3 is on the stick p2 p1 only as the two lengths add up to the whole, and the stick's slant is set by p3 being 2 under p2. The link p4 p1 swings.
  const rnd = dice(), S2 = Math.SQRT2, held: string[] = [];
  for (const size of [1, 0.01, 0.001, 0.0001]) for (let i = 0; i < 25; i++) {
    const at = (x: number, y: number): [number, number] => [size * (x + 0.05 * rnd()), size * (y + 0.05 * rnd())];
    const loose = await looseIn(sketch({ p1: at(4, 2), p2: at(1, 5), p3: at(3, 3), p4: [6 * size, 4 * size] }, { l1: { line: ["p2", "p1"] }, l2: { line: ["p4", "p1"] } }, { fixed: "p4" }, { size: "l2", value: 2 * S2 * size },
      { size: "l1", value: 3 * S2 * size }, { distance: ["p2", "p3"], value: 2 * S2 * size }, { distance: ["p3", "p1"], value: S2 * size }, { up: ["p2", "p3"], value: -2 * size }));
    if (loose.join() !== "p1,p2,p3") held.push(`size ${size}: only ${loose.join() || "nothing"} loose`);
  }
  assert.deepEqual(held, []);
});

test("E51: an arc that runs on from a fixed line has its centre held square to the line's end", async () => {
  const s = (...more: SketchLock[]) => sketch({ p1: [0, 0], p2: [4, 0], p3: [4, 1], p4: [5, 1] }, { l1: { line: ["p1", "p2"] }, a1: { arc: ["p3", "p2", "p4"] } }, { fixed: "p1" }, { fixed: "p2" }, { size: "a1", value: 1 }, ...more);
  assert.deepEqual(await looseIn(s({ tangent: ["l1", "a1"] })), ["p4"]);
  assert.deepEqual(await looseIn(s()), ["p3", "p4"]);
});
