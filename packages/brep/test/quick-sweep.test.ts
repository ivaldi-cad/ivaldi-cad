// Step 2.43: a bent sweep is quick. The work is counted (outlines swept, insides cut out, searches of a mesh), so a busy computer
// cannot fail these; the clock is read once for one bar and once for fifty, as the middle of several runs with a lot of room.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { getOC } from "replicad";
import { boxOf, initKernel, replay, type Feature, type PathStep, type PlaneSpec, type Profile } from "../src/index.ts";
import { sweepWork, workedOut } from "../src/sweep.ts";

before(() => initKernel());

const S = Math.SQRT1_2, floor: PlaneSpec = { origin: [0, 0, 0], x: [1, 0, 0], normal: [0, 0, 1] };
const circle = (r: number): Profile => ({ circle: { x: 0, y: 0, r } });
/** 10 in along X, a quarter bend 3 in wide, then this much further along Y; moved by x and y on the plane. */
const bend = (more: number, x = 0, y = 0): PathStep[] => [{ line: [10 + x, y] }, { arc: { via: [10 + 3 * S + x, 3 - 3 * S + y], to: [13 + x, 3 + y] } }, { line: [13 + x, 3 + more + y] }];
const LONG = 10 + (3 * Math.PI) / 2;
const bar = (more: number, over: Partial<Extract<Feature, { op: "sweep" }>> = {}): Feature => ({ op: "sweep", plane: floor, from: [0, 0], path: bend(more), profile: { outer: circle(0.5) }, mode: "new", ...over });
const PIPE = { outer: circle(0.5), holes: [circle(0.375)] };

/** Builds each as a part of its own; says what the modeller was asked to do for them all. */
function work(...list: Feature[]) {
  const was = { ...sweepWork };
  const made = list.map((f) => {
    const { steps: [step], body } = replay([f]);
    assert.equal(step!.status, "ok", step!.message);
    return { volume: step!.volume!, box: boxOf(body!), faces: body!.faces.length };
  });
  return { made, swept: sweepWork.swept - was.swept, cut: sweepWork.cut - was.cut, searched: sweepWork.searched - was.searched };
}
const near = (got: number, by: number) => assert.ok(Math.abs(got - by) < 1e-6 * by, `${got}, worked by hand ${by}`);
const middle = (runs: number, once: () => void) => {
  const took = Array.from({ length: runs }, () => { const from = performance.now(); once(); return performance.now() - from; });
  return took.sort((a, b) => a - b)[runs >> 1]!;
};

test("a bar round a bend is swept once and never searched for crossings, and a tube is made without a cut", () => {
  const one = work(bar(1.01));
  assert.deepEqual([one.swept, one.cut, one.searched], [1, 0, 0]);
  near(one.made[0]!.volume, Math.PI / 4 * (LONG + 1.01));
  assert.equal(one.made[0]!.faces, 8);
  const tube = work(bar(1.01, { profile: PIPE }));
  assert.deepEqual([tube.swept, tube.cut, tube.searched], [2, 0, 0]);
  near(tube.made[0]!.volume, Math.PI * (0.5 ** 2 - 0.375 ** 2) * (LONG + 1.01));
  assert.equal(tube.made[0]!.faces, 8);
});

test("the same sweep is worked out once wherever it stands, and a changed one makes its own", () => {
  const up: PlaneSpec = { origin: [1, 2, 3], x: [0, 1, 0], normal: [1, 0, 0] };
  const four = work(bar(2.02), bar(2.02, { from: [0.1, -7.3], path: bend(2.02, 0.1, -7.3) }), bar(2.02, { plane: { ...floor, origin: [0, 0, 40] } }), bar(2.02, { plane: up }));
  assert.equal(four.swept, 1);
  const boxes = [[0, 13.5, -0.5, 5.02, -0.5, 0.5], [0.1, 13.6, -7.8, -2.28, -0.5, 0.5], [0, 13.5, -0.5, 5.02, 39.5, 40.5], [0.5, 1.5, 2, 15.5, 2.5, 8.02]];
  four.made.forEach(({ volume, box }, i) => {
    near(volume, Math.PI / 4 * (LONG + 2.02));
    box.forEach((v, k) => assert.ok(Math.abs(v - boxes[i]![k]!) < 1e-5, `bar ${i + 1} stands at ${box}, drawn at ${boxes[i]}`));
  });
  const changed = work(bar(2.02), bar(2.03));
  assert.equal(changed.swept, 1);
  near(changed.made[1]!.volume, Math.PI / 4 * (LONG + 2.03));
});

test("cutting one of two alike leaves the other whole", () => {
  const cut: Feature = { op: "extrude", plane: { origin: [5, 0, 0], x: [0, 1, 0], normal: [1, 0, 0] }, region: { outer: { rect: [-20, -20, 20, 20] } }, depth: 20, mode: "cut" };
  const last = replay([bar(3.03), cut]).steps.at(-1)!;
  near(last.volume!, Math.PI / 4 * 5);
  near(work(bar(3.03)).made[0]!.volume, Math.PI / 4 * (LONG + 3.03));
});

test("a path is only passed without a look when its strip stays clear of itself", () => {
  const line = { area: 1, x: 0, y: 0, low: -0.5, high: 0.5 };
  const hairpin = (gap: number): PathStep[] => [{ line: [10, 0] }, { line: [10, gap] }, { line: [0, gap] }];
  const [clear] = workedOut(hairpin(1.01), [line])!;
  near(clear!, 21.01);
  assert.equal(workedOut(hairpin(0.99), [line]), null, "the two legs overlap");
  assert.equal(workedOut([{ line: [10, 0] }, { line: [10, 5] }, { line: [5, 5] }, { line: [5, -5] }], [line]), null, "it comes back across itself");
  assert.equal(workedOut([{ line: [10, 0] }, { arc: { via: [10.4, 0.4], to: [10, 0.8] } }], [line]), null, "the bend is tighter than the outline is wide");
  assert.equal(workedOut([{ line: [10, 0] }, { arc: { via: [12, 4], to: [10, 6] } }], [line]), null, "a bend that does not leave its line smoothly");
});

test("one bar round a bend takes 0.2 s or less and fifty take 5 s or less, the first time", () => {
  let next = 4;
  const build = (count: number) => { for (let i = 0; i < count; i++) assert.equal(replay([bar(next += 1 / 64)]).steps[0]!.status, "ok"); };
  build(1);
  const one = middle(7, () => build(1)), fifty = middle(3, () => build(50));
  assert.ok(one <= 200, `one bar took ${Math.round(one)} ms`);
  assert.ok(fifty <= 5000, `fifty bars took ${Math.round(fifty)} ms`);
});

test("fifty bars and tubes opened twenty times are made once, and do not grow the modeller's memory", async () => {
  const list = Array.from({ length: 50 }, (_, i) => bar(20 + i / 16, i % 2 ? { profile: PIPE } : {}));
  const from = sweepWork.swept, open = () => list.forEach((f) => assert.equal(replay([f]).steps[0]!.status, "ok"));
  for (let opened = 0; opened < 3; opened++) open();
  const size = () => getOC().wasmMemory.buffer.byteLength, was = size();
  for (let opened = 0; opened < 20; opened++) {
    open();
    await new Promise((done) => setTimeout(done, 0)); // JavaScript lets go of what nobody holds between turns
  }
  assert.equal(sweepWork.swept - from, 75);
  assert.equal(size(), was);
});

test("only the last 200 sweeps are kept", () => {
  work(bar(30));
  work(...Array.from({ length: 200 }, (_, i) => bar(31 + i / 64, { path: [{ line: [31 + i / 64, 0] }] })));
  assert.equal(work(bar(30)).swept, 1);
});
