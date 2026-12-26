// Step 4.9a: trim, extend and break, each pair of kinds worked out by hand, through the real solver as a command runs them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { editShape, lockWords, Refusal, sketchTools as T, type DrawnSketch, type P2, type SketchLock } from "../src/index.ts";
import { breakAt, extend, trim } from "../src/sketch-edit.ts";
import { solveSketch } from "@gerarden-cad/solver";

type Points = DrawnSketch["points"];
const sketch = (points: Points, items: DrawnSketch["items"], ...locks: SketchLock[]): DrawnSketch =>
  ({ kind: "sketch", name: "S", plane: "top", at: [0, 0, 0], points, items, locks: Object.fromEntries(locks.map((k, i) => [`k${i + 1}`, k])) });
const near = (a: readonly number[], b: readonly number[], tol = 1e-6) => assert.ok(a?.length === b.length && a.every((x, i) => Math.abs(x - b[i]!) <= tol), `${a} vs ${b}`);
const words = (s: DrawnSketch) => Object.values(s.locks!).map(lockWords);
const ends = (s: DrawnSketch, id: string): P2[] => { const it = s.items[id]!; return ("line" in it ? it.line : "arc" in it ? it.arc.slice(1) : [it.circle]).map((p): P2 => s.points[p]!); };

/** Runs a tool as a command does, and holds it to what every one of them must do. */
async function run(s: DrawnSketch, tool: typeof trim, at: P2, of?: string) {
  const was = structuredClone(s), before = await solveSketch(s), m = await editShape(s, (x, guide) => tool(x, at, of, guide), solveSketch);
  assert.deepEqual(s, was, "the sketch given is never changed");
  const said = await solveSketch(m.sketch), old = s.locks ?? {}, now = m.sketch.locks!;
  assert.equal(said.status, "solved", said.message);
  assert.deepEqual(said.redundant.filter((k) => !before.redundant.includes(k)), [], "no lock too many");
  assert.deepEqual(m.off.map((k) => k.id), Object.keys(old).filter((k) => !now[k]), "every lock that went is named");
  assert.deepEqual(m.turned.map((k) => k.id), Object.keys(old).filter((k) => now[k] && lockWords(now[k]) !== lockWords(old[k]!)), "and every one that changed");
  assert.deepEqual(m.gone.toSorted(), [...Object.keys(s.items).filter((i) => !m.sketch.items[i]), ...Object.keys(s.points).filter((p) => !m.sketch.points[p])].toSorted(), "and all that is gone");
  return { ...m, words: words(m.sketch), had: before.dof! };
}
async function refused(s: DrawnSketch, tool: typeof trim, at: P2, why: RegExp, of?: string) {
  const was = structuredClone(s);
  await assert.rejects(editShape(s, (x, guide) => tool(x, at, of, guide), solveSketch), (e: unknown) => e instanceof Refusal && why.test(e.message) || assert.fail(String((e as Error).stack)));
  assert.deepEqual(s, was);
}

/** A level line 6 long from the zero point, and a plumb one that crosses it 4 along, from 2 under it to 3 over it. */
const CROSS = sketch({ p1: [0, 0], p2: [6, 0], p3: [4, -2], p4: [4, 3] }, { l1: { line: ["p1", "p2"] }, l2: { line: ["p3", "p4"] } },
  { fixed: "p1" }, { horizontal: "l1" }, { size: "l1", value: 6 }, { vertical: "l2" }, { across: ["p1", "p3"], value: 4 }, { up: ["p3", "p1"], value: 2 }, { size: "l2", value: 5 });

test("trim a line at a line: the piece past the crossing goes with its end and its length, and the new end is held on the other line", async () => {
  const m = await run(CROSS, trim, [5, 0]);
  assert.deepEqual(m.sketch.items.l1, { line: ["p1", "p5"] }, "it keeps its name");
  near(m.sketch.points.p5!, [4, 0]);
  assert.deepEqual([m.gone, m.off, m.turned, m.dof], [["p2"], [{ id: "k3", was: "l1 is 6" }], [], 0]);
  assert.deepEqual(m.words, ["p1 is fixed", "l1 is level", "l2 is plumb", "p3 is 4 across from p1", "p1 is 2 up from p3", "l2 is 5", "p5 is on l2"]);
  // The other line moves an inch, and the end goes with it.
  const moved = structuredClone(m.sketch);
  moved.locks!.k5!.value = 5;
  near((await solveSketch(moved)).sketch.points.p5!, [5, 0]);
});

test("trim the piece at the start of a line: what is left keeps its name and the way it runs", async () => {
  const m = await run(CROSS, trim, [1, 0]);
  assert.deepEqual(m.sketch.items.l1, { line: ["p5", "p2"] });
  // Its start was pinned and 6 from its end, and the plumb line is placed from it: without that point the sketch would be loose, so it stays as a point.
  assert.deepEqual([m.gone, m.bare, m.dof], [[], ["p1"], 0]);
  assert.deepEqual(m.words.toSorted(), ["p1 is fixed", "l1 is level", "p1 is 6 from p2", "l2 is plumb", "p3 is 4 across from p1", "p1 is 2 up from p3", "l2 is 5", "p1 is on l1", "p5 is on l2"].toSorted());
});

test("trim the middle of a line: two lines, in line with each other, the level lock still true of both", async () => {
  const s = sketch({ p1: [0, 0], p2: [6, 0], p3: [2, -1], p4: [2, 1], p5: [4, -1], p6: [4, 1] }, { l1: { line: ["p1", "p2"] }, l2: { line: ["p3", "p4"] }, l3: { line: ["p5", "p6"] } },
    { fixed: "p1" }, { horizontal: "l1" }, { size: "l1", value: 6 }, { fixed: "p3" }, { fixed: "p4" }, { fixed: "p5" }, { fixed: "p6" });
  const m = await run(s, trim, [3, 0]);
  assert.deepEqual([m.sketch.items.l1, m.sketch.items.l4, m.items, m.gone, m.dof], [{ line: ["p1", "p7"] }, { line: ["p8", "p2"] }, ["l4"], [], 0]);
  near(m.sketch.points.p7!, [2, 0]);
  near(m.sketch.points.p8!, [4, 0]);
  assert.deepEqual(m.turned, [{ id: "k3", was: "l1 is 6", now: "p1 is 6 from p2" }], "the length said how far apart two points are that are both still there");
  assert.deepEqual(m.words.slice(-4), ["p2 is on l1", "p8 is on l1", "p7 is on l2", "p8 is on l3"]);
});

test("trim at the end of another line: the two share that point, and the lock that held it there is not needed", async () => {
  const s = sketch({ p1: [0, 0], p2: [6, 0], p3: [4, 0], p4: [4, 3] }, { l1: { line: ["p1", "p2"] }, l2: { line: ["p3", "p4"] } },
    { fixed: "p1" }, { horizontal: "l1" }, { size: "l1", value: 6 }, { on: ["p3", "l1"] }, { fixed: "p4" }, { vertical: "l2" });
  const m = await run(s, trim, [5, 0]);
  assert.deepEqual([m.sketch.items.l1, m.off.map((k) => k.was), m.gone, m.dof, m.locks], [{ line: ["p1", "p3"] }, ["l1 is 6", "p3 is on l1"], ["p2"], 0, []]);
});

test("a corner of a rectangle is cut out: the outline closes, and both typed sizes still say how big it is", async () => {
  // 6 x 4 with 2 x 3 taken out of the top right by a second rectangle from (4, 1) to (8, 6). By hand: 6 x 4 less 2 x 3 is 18 sq in.
  let s = T.rectangle(T.rectangle(T.newSketch("S", "top", [0, 0, 0]), [0, 0], [6, 4]).sketch, [4, 1], [8, 6]).sketch;
  for (const k of [{ fixed: "p1" }, { size: "l1", value: 6 }, { size: "l2", value: 4 }, { fixed: "p5" }, { size: "l5", value: 4 }, { size: "l6", value: 5 }] as SketchLock[]) s = T.addLock(s, k).sketch;
  // Any order will do: the outside of the second one first here, then each side at a crossing.
  for (const at of [[8, 3], [6, 6], [7, 1], [4, 5], [6, 3], [5, 4]] as P2[]) { const m = await run(s, trim, at); assert.equal(m.dof, 0, `${at}: ${m.message}`); s = m.sketch; }
  const { profileOf } = await import("../src/profile.ts"), { loopArea } = await import("../src/outlines.ts"), o = profileOf(s).outline;
  near([loopArea(o.outer), o.outer.length], [18, 6]);
  // The bracket is made 8 wide and 5 high afterwards: the cut stays where it was put, so 40 less 4 x 4.
  const wide = structuredClone(s), sized = Object.entries(wide.locks!).filter(([, k]) => k.value !== undefined);
  assert.deepEqual(sized.map(([, k]) => lockWords(k)), ["l1 is 6", "p2 is 4 from p3"]);
  sized[0]![1].value = 8; sized[1]![1].value = 5;
  const r = await solveSketch(wide);
  assert.equal(r.message, "Fully sized.");
  near([loopArea(profileOf(r.sketch).outline.outer)], [24]);
});

/** A circle 4 across about (0, 0), its centre pinned, and a level line 1 over its middle that goes right through: it meets it at (sqrt 3, 1) and (-sqrt 3, 1). */
const HALF = Math.sqrt(3), ROUND = sketch({ p1: [0, 0], p2: [-3, 1], p3: [3, 1] }, { o1: { circle: "p1", d: 4 }, l1: { line: ["p2", "p3"] } }, { fixed: "p1" }, { size: "o1", value: 4 }, { fixed: "p2" }, { fixed: "p3" });

test("trim a circle at a line: an arc past half a turn, and its size now says its radius", async () => {
  const m = await run(ROUND, trim, [0, 2]);
  assert.deepEqual([m.sketch.items.a1, m.gone, m.turned, m.dof], [{ arc: ["p1", "p4", "p5"] }, ["o1"], [{ id: "k2", was: "o1 is 4", now: "a1 is 2" }], 0]);
  // Counter-clockwise from the left crossing, under the middle, to the right one: two thirds of the way round.
  near(m.sketch.points.p4!, [-HALF, 1]);
  near(m.sketch.points.p5!, [HALF, 1]);
  assert.deepEqual(m.words.slice(-2), ["p4 is on l1", "p5 is on l1"]);
  const small = await run(ROUND, trim, [0, -2]);
  near(small.sketch.points.p4!, [HALF, 1]); // the other piece taken: the small one over the line is left
  near(small.sketch.points.p5!, [-HALF, 1]);
});

test("trim a line at a circle: the piece inside it goes, or the one outside", async () => {
  const inside = await run(ROUND, trim, [0, 1]);
  near(ends(inside.sketch, "l1")[1]!, [-HALF, 1]);
  near(ends(inside.sketch, "l2")[0]!, [HALF, 1]);
  assert.deepEqual([inside.dof, inside.words.slice(-4)], [0, ["p3 is on l1", "p5 is on l1", "p4 is on o1", "p5 is on o1"]]);
  const out = await run(ROUND, trim, [2.5, 1]);
  near(ends(out.sketch, "l1")[1]!, [HALF, 1]);
  assert.deepEqual([out.bare, out.dof], [["p3"], 0], "the way the line runs was held by its pinned end, so that stays");
});

test("trim a circle at a circle", async () => {
  // Two circles 4 across, 2 apart: they meet at (1, sqrt 3) and (1, -sqrt 3).
  const s = sketch({ p1: [0, 0], p2: [2, 0] }, { o1: { circle: "p1", d: 4 }, o2: { circle: "p2", d: 4 } }, { fixed: "p1" }, { fixed: "p2" }, { size: "o1", value: 4 }, { equal: ["o1", "o2"] });
  const one = await run(s, trim, [2, 0]);
  near(ends(one.sketch, "a1")[0]!, [1, HALF]);
  near(ends(one.sketch, "a1")[1]!, [1, -HALF]);
  assert.deepEqual([one.dof, one.words.slice(2)], [0, ["a1 is 2", "a1 and o2 are equal", "p3 is on o2", "p4 is on o2"]]);
  // The other one too: it is cut at the ends that are there, so the two share them and the shape is closed.
  const two = await run(one.sketch, trim, [0, 0.01]);
  assert.deepEqual([two.sketch.items.a2, two.gone, two.off.map((k) => k.was), two.dof], [{ arc: ["p2", "p4", "p3"] }, ["o2"], ["p3 is on o2", "p4 is on o2"], 0]);
  const { profileOf } = await import("../src/profile.ts"), { loopArea } = await import("../src/outlines.ts");
  // Two circles less the lens they share, which is 2 r^2 acos(d / 2r) - d / 2 sqrt(4 r^2 - d^2) = 8 pi / 3 - 2 sqrt 3.
  near([loopArea(profileOf(two.sketch).outline.outer)], [8 * Math.PI - (8 * Math.PI / 3 - 2 * HALF)]);
});

/** A half circle over the zero point, radius 2, from (2, 0) round to (-2, 0), its ends on nothing. */
const ARCH = (items: DrawnSketch["items"], points: Points, ...locks: SketchLock[]) => sketch({ p1: [0, 0], p2: [2, 0], p3: [-2, 0], ...points }, { a1: { arc: ["p1", "p2", "p3"] }, ...items }, { fixed: "p1" }, { size: "a1", value: 2 }, { up: ["p1", "p2"], value: 0 }, { up: ["p1", "p3"], value: 0 }, ...locks);

test("trim an arc at a line: at one crossing the end piece goes, between two the middle, and both are still one circle", async () => {
  const s = ARCH({ l1: { line: ["p4", "p5"] } }, { p4: [0, -1], p5: [0, 3] }, { fixed: "p4" }, { fixed: "p5" });
  const m = await run(s, trim, [-HALF, 1]);
  assert.deepEqual([m.sketch.items.a1, m.gone, m.off.map((k) => k.was), m.dof], [{ arc: ["p1", "p2", "p6"] }, ["p3"], ["p3 is 0 up from p1"], 0]);
  near(m.sketch.points.p6!, [0, 2]);
  const two = ARCH({ l1: { line: ["p4", "p5"] } }, { p4: [-3, 1], p5: [3, 1] }, { fixed: "p4" }, { fixed: "p5" }), mid = await run(two, trim, [0, 2]);
  near(ends(mid.sketch, "a1")[1]!, [HALF, 1]);
  near(ends(mid.sketch, "a2")[0]!, [-HALF, 1]);
  assert.deepEqual([mid.dof, mid.gone, mid.words.slice(4)], [0, [], ["p4 is fixed", "p5 is fixed", "a1 and a2 are equal", "p6 is on l1", "p7 is on l1"]]);
});

test("trim an arc at an arc, and at a circle", async () => {
  // A second half circle about (2, 0): they meet at (1, sqrt 3) only, as both are the upper halves.
  const s = ARCH({ a2: { arc: ["p4", "p5", "p6"] } }, { p4: [2, 0], p5: [4, 0], p6: [0, 0.0] }, { fixed: "p4" }, { fixed: "p5" }, { up: ["p4", "p6"], value: 0 });
  const m = await run(s, trim, [HALF, 1]);
  near(ends(m.sketch, "a1")[0]!, [1, HALF]);
  assert.deepEqual([m.words.at(-1), m.dof, m.gone], ["p7 is on a2", 0, ["p2"]]);
  const c = ARCH({ o1: { circle: "p4", d: 4 } }, { p4: [2, 0] }, { fixed: "p4" }, { size: "o1", value: 4 }), n = await run(c, trim, [-HALF, 1]);
  near(ends(n.sketch, "a1")[1]!, [1, HALF]);
  assert.deepEqual([n.words.at(-1), n.dof], ["p5 is on o1", 0]);
});

test("an arc past half a turn is trimmed on its far side", async () => {
  // Three quarters of a circle, radius 2, from (2, 0) round to (0, -2); a level line 1 under the middle meets it at (-sqrt 3, -1) only within it.
  const s = sketch({ p1: [0, 0], p2: [2, 0], p3: [0, -2], p4: [-3, -1], p5: [3, -1] }, { a1: { arc: ["p1", "p2", "p3"] }, l1: { line: ["p4", "p5"] } }, { fixed: "p1" }, { fixed: "p2" }, { across: ["p1", "p3"], value: 0 }, { fixed: "p4" }, { fixed: "p5" });
  const m = await run(s, trim, [-1, -HALF]);
  assert.deepEqual([m.sketch.items.a1, m.dof], [{ arc: ["p1", "p2", "p6"] }, 0]);
  near(m.sketch.points.p6!, [-HALF, -1]);
  // The line meets the whole circle at (sqrt 3, -1) too, where the arc is not: that is no place to cut the line at.
  const l = await run(s, trim, [2, -1]);
  near(ends(l.sketch, "l1")[1]!, [-HALF, -1]);
});

test("two that touch in one place meet there: a line is cut where it touches a circle, and a circle met in one place is refused", async () => {
  const s = sketch({ p1: [0, 0], p2: [-3, 2], p3: [3, 2] }, { o1: { circle: "p1", d: 4 }, l1: { line: ["p2", "p3"] } }, { fixed: "p1" }, { size: "o1", value: 4 }, { fixed: "p2" }, { fixed: "p3" });
  const m = await run(s, trim, [2, 2]);
  near(ends(m.sketch, "l1")[1]!, [0, 2]);
  assert.equal(m.dof, 0);
  await refused(s, trim, [0, -2], /only l1 meets circle o1, in one place; a piece of a circle lies between two places/);
});

test("a circle nothing meets is refused, and a line nothing meets goes whole", async () => {
  const s = sketch({ p1: [0, 0], p2: [5, 0], p3: [9, 0] }, { o1: { circle: "p1", d: 2 }, l1: { line: ["p2", "p3"] } }, { fixed: "p1" }, { size: "o1", value: 2 }, { fixed: "p2" }, { horizontal: "l1" }, { size: "l1", value: 4 });
  await refused(s, trim, [1, 0], /nothing meets circle o1; a piece of a circle/);
  const m = await run(s, trim, [6, 0]);
  assert.deepEqual([m.gone.toSorted(), m.off.map((k) => k.was), Object.keys(m.sketch.items)], [["l1", "p2", "p3"], ["p2 is fixed", "l1 is level", "l1 is 4"], ["o1"]]);
});

test("nothing to trim: an empty sketch, a place beside everything, and a place on a crossing or a corner", async () => {
  await refused(sketch({}, {}), trim, [0, 0], /there is nothing in it yet/);
  await refused(CROSS, trim, [2, 1], /nothing is within 0\.25 of 2, 1; the nearest is l1, 1 away/);
  await refused(CROSS, trim, [4, 0], /4, 0 is as near to l1 as to l2; say which, or give a place farther along/);
  await refused(CROSS, trim, [4, 0], /4, 0 is where l2 meets l1; give a place farther along, on the piece/, "l1");
  await refused(CROSS, trim, [5, 0], /there is no line, arc or circle l9/, "l9");
  await refused(CROSS, trim, [5, 0], /nothing is within 0\.25 of 5, 0; l2 is 1 away/, "l2");
  await refused(CROSS, trim, [Number.NaN, 0], /a place is two numbers/);
});

test("two crossings a hair apart: nearer than a millionth they are one, farther they are two", async () => {
  const s = (gap: number) => sketch({ p1: [0, 0], p2: [6, 0], p3: [3, -1], p4: [3, 1], p5: [3 + gap, -1], p6: [3 + gap, 1] }, { l1: { line: ["p1", "p2"] }, l2: { line: ["p3", "p4"] }, l3: { line: ["p5", "p6"] } }, ...["p1", "p2", "p3", "p4", "p5", "p6"].map((p) => ({ fixed: p })));
  const one = await run(s(5e-7), trim, [1, 0]), two = await run(s(5e-7), trim, [5, 0]);
  near(ends(one.sketch, "l1")[0]!, [3, 0]);
  near(ends(two.sketch, "l1")[1]!, [3, 0]);
  const apart = await run(s(0.001), trim, [5, 0]);
  near(ends(apart.sketch, "l1")[1]!, [3.001, 0], 1e-9);
  near(ends((await run(s(0.001), trim, [1, 0])).sketch, "l1")[0]!, [3, 0], 1e-9);
});

test("two lines on top of each other: a place on both is refused, and one is cut where the other begins", async () => {
  const s = sketch({ p1: [0, 0], p2: [6, 0], p3: [4, 0], p4: [9, 0] }, { l1: { line: ["p1", "p2"] }, l2: { line: ["p3", "p4"] } }, ...["p1", "p2", "p3", "p4"].map((p) => ({ fixed: p })));
  await refused(s, trim, [5, 0], /as near to l1 as to l2/);
  const m = await run(s, trim, [8, 0]);
  assert.deepEqual([m.sketch.items.l2, m.sketch.items.l1], [{ line: ["p3", "p2"] }, { line: ["p1", "p2"] }], "cut at the end of the first, which both now end at");
  const c = ARCH({ a2: { arc: ["p1", "p4", "p5"] } }, { p4: [0, 2], p5: [0, -2] }, { up: ["p1", "p4"], value: 2 }, { across: ["p1", "p5"], value: 0 }), n = await run(c, trim, [HALF, 1]);
  assert.deepEqual(n.sketch.items.a1, { arc: ["p1", "p4", "p3"] }, "the same of two arcs of one circle");
});

test("what is held on the piece that goes stays held: that piece stays as a guide line, and only then", async () => {
  // A circle 1 across about (3, 0), its middle held on the line, a guide that stands on the line at 3.25, and a wall that ends on it at 1.
  const s = sketch({ p1: [0, 0], p2: [6, 0], p3: [3, 0], p4: [3.25, 0], p5: [3.25, 2], p6: [1, 0], p7: [1, 2] }, { l1: { line: ["p1", "p2"] }, o1: { circle: "p3", d: 1 }, l2: { line: ["p4", "p5"], construction: true }, l3: { line: ["p6", "p7"] } },
    { fixed: "p1" }, { horizontal: "l1" }, { size: "l1", value: 6 }, { on: ["p3", "l1"] }, { across: ["p1", "p3"], value: 3 }, { size: "o1", value: 1 }, { on: ["p4", "l1"] }, { vertical: "l2" }, { fixed: "p5" }, { on: ["p6", "l1"] }, { fixed: "p7" }, { vertical: "l3" });
  const m = await run(s, trim, [3.1, 0]);
  near([ends(m.sketch, "l1")[1]![0], ends(m.sketch, "l4")[0]![0]], [2.5, 3.5]);
  // The middle of the circle would come loose without the piece it is on.
  assert.deepEqual([m.guides, m.sketch.items.l5!.construction, m.off, m.had, m.dof], [["l5"], true, [], 0, 0]);
  assert.ok(["p3 is on l5", "p4 is on l5", "p6 is on l1"].every((x) => m.words.includes(x)), m.words.join());
  // Held where it is by a size of its own, it needs no piece: the lock on that goes, and is named.
  const held = structuredClone(s);
  held.locks!.k4 = { up: ["p1", "p3"], value: 0 };
  held.locks!.k7 = { up: ["p1", "p4"], value: 0 };
  const n = await run(held, trim, [3.1, 0]);
  assert.deepEqual([n.guides, n.off, n.dof], [[], [], 0]);
});

test("extend a line to a line, an arc and a circle", async () => {
  const base = { p1: [0, 0], p2: [2, 0] } as Points, l1 = { line: ["p1", "p2"] as [string, string] }, held: SketchLock[] = [{ fixed: "p1" }, { horizontal: "l1" }, { size: "l1", value: 2 }];
  const s = sketch({ ...base, p3: [5, -1], p4: [5, 1], p5: [7, -1], p6: [7, 1] }, { l1, l2: { line: ["p3", "p4"] }, l3: { line: ["p5", "p6"] } }, ...held, ...["p3", "p4", "p5", "p6"].map((p) => ({ fixed: p })));
  const m = await run(s, extend, [1.8, 0]);
  near(ends(m.sketch, "l1")[1]!, [5, 0]);
  assert.deepEqual([m.gone, m.off, m.dof, m.words.at(-1)], [["p2"], [{ id: "k3", was: "l1 is 2" }], 0, "p7 is on l2"], "to the first of the two, and its old length is not true any more");
  // A circle 2 across about (5, 0): it is met on its near side.
  const c = await run(sketch({ ...base, p3: [5, 0] }, { l1, o1: { circle: "p3", d: 2 } }, ...held, { fixed: "p3" }, { size: "o1", value: 2 }), extend, [1.8, 0]);
  near(ends(c.sketch, "l1")[1]!, [4, 0]);
  // The right half of that circle, from (5, -1) round to (5, 1): it is met on its far side.
  const a = await run(sketch({ ...base, p3: [5, 0], p4: [5, -1], p5: [5, 1] }, { l1, a1: { arc: ["p3", "p4", "p5"] } }, ...held, { fixed: "p3" }, { fixed: "p4" }, { across: ["p3", "p5"], value: 0 }), extend, [1.8, 0]);
  near(ends(a.sketch, "l1")[1]!, [6, 0]);
  await refused(s, extend, [0.2, 0], /nothing lies ahead of l1 at p1/);
  await refused(s, extend, [1, 0], /1, 0 is the middle of l1/);
});

test("extend the corner of a shape: the line goes on, and the corner stays on it for the one that ends there", async () => {
  let s = T.rectangle(T.newSketch("S", "top", [0, 0, 0]), [0, 0], [6, 4]).sketch;
  for (const k of [{ fixed: "p1" }, { size: "l1", value: 6 }, { size: "l2", value: 4 }] as SketchLock[]) s = T.addLock(s, k).sketch;
  const wall = T.line(s, [9, -1], [9, 5]).sketch, m = await run(T.addLock(T.addLock(wall, { fixed: "p5" }).sketch, { fixed: "p6" }).sketch, extend, [5.5, 0]);
  near(ends(m.sketch, "l1")[1]!, [9, 0]);
  assert.deepEqual([m.gone, m.off, m.turned.map((k) => k.now), m.dof, m.words.slice(-2)], [[], [], ["p1 is 6 from p2"], 0, ["p2 is on l1", "p7 is on l5"]]);
});

test("extend an arc round to a line and to a circle, from either end; one with nothing ahead is refused", async () => {
  // A quarter from (2, 0) to (0, 2); the level line 1 under the middle meets its circle at (-sqrt 3, -1) and (sqrt 3, -1).
  const quarter = (points: Points, items: DrawnSketch["items"], ...locks: SketchLock[]) => sketch({ p1: [0, 0], p2: [2, 0], p3: [0, 2], ...points }, { a1: { arc: ["p1", "p2", "p3"] }, ...items }, { fixed: "p1" }, { fixed: "p2" }, { across: ["p1", "p3"], value: 0 }, ...locks);
  const s = quarter({ p4: [-3, -1], p5: [3, -1] }, { l1: { line: ["p4", "p5"] } }, { fixed: "p4" }, { fixed: "p5" });
  const m = await run(s, extend, [0.1, 2]);
  assert.deepEqual([m.sketch.items.a1, m.gone, m.dof], [{ arc: ["p1", "p2", "p6"] }, ["p3"], 0]);
  near(m.sketch.points.p6!, [-HALF, -1]);
  const back = await run(s, extend, [2, 0.1]);
  near(ends(back.sketch, "a1")[0]!, [HALF, -1]);
  assert.deepEqual([back.bare, back.dof], [["p2"], 0], "its radius was held by that pinned end");
  const c = await run(quarter({ p4: [-2, 0] }, { o1: { circle: "p4", d: 4 } }, { fixed: "p4" }, { size: "o1", value: 4 }), extend, [0.1, 2]);
  near(ends(c.sketch, "a1")[1]!, [-1, HALF]);
  await refused(quarter({}, {}), extend, [0.1, 2], /nothing lies ahead of a1 at p3/);
  await refused(ROUND, extend, [0, 2], /o1 is a circle, and has no end to grow/);
});

test("break a line: where another crosses it, at a point that is there, and at a place of its own", async () => {
  const m = await run(CROSS, breakAt, [4, 0], "l1");
  assert.deepEqual([m.sketch.items.l1, m.sketch.items.l3, m.gone, m.off, m.dof], [{ line: ["p1", "p5"] }, { line: ["p5", "p2"] }, [], [], 0]);
  assert.deepEqual([m.turned.map((k) => k.now), m.words.slice(-2)], [["p1 is 6 from p2"], ["p2 is on l1", "p5 is on l2"]]);
  const free = await run(CROSS, breakAt, [1.5, 0.01]);
  near(free.sketch.points.p5!, [1.5, 0]);
  assert.deepEqual([free.words.at(-1), free.dof], ["p1 is 1.5 from p5", 0], "held where it was put, from the nearer end");
  // At the middle, where a point is held: the two halves are as long as each other.
  const half = sketch({ p1: [0, 0], p2: [6, 0], p3: [3, 0] }, { l1: { line: ["p1", "p2"] } }, { fixed: "p1" }, { horizontal: "l1" }, { size: "l1", value: 6 }, { midpoint: ["p3", "l1"] }), h = await run(half, breakAt, [3, 0]);
  assert.deepEqual([h.sketch.items.l2, h.turned.map((k) => k.now), h.dof, h.points], [{ line: ["p3", "p2"] }, ["p1 is 6 from p2", "l1 and l2 are equal"], 0, []]);
  await refused(CROSS, breakAt, [0, 0], /0, 0 is the end of l1/);
});

test("break an arc, and a circle at the two places round the one given", async () => {
  const s = ARCH({ l1: { line: ["p3", "p4"] } }, { p4: [-2, -3] }, { tangent: ["l1", "a1"] }, { size: "l1", value: 3 }), m = await run(s, breakAt, [0, 2]);
  assert.deepEqual([m.sketch.items.a1, m.sketch.items.a2, m.dof], [{ arc: ["p1", "p2", "p5"] }, { arc: ["p1", "p5", "p3"] }, 0]);
  assert.deepEqual(m.turned, [{ id: "k5", was: "l1 and a1 are tangent", now: "l1 and a2 are tangent" }], "the line touches the second half now");
  const c = await run(ROUND, breakAt, [0, 2]);
  assert.deepEqual([c.sketch.items.a1, c.sketch.items.a2, c.dof, c.gone], [{ arc: ["p1", "p4", "p5"] }, { arc: ["p1", "p5", "p4"] }, 0, ["o1"]]);
  near(c.sketch.points.p4!, [HALF, 1]);
  await refused(sketch({ p1: [0, 0] }, { o1: { circle: "p1", d: 2 } }), breakAt, [1, 0], /circle o1 has no ends, so it breaks only where.*nothing meets it/);
});

test("what a lock said of the way a line runs still holds; what it said of its length goes, and the others stay as long as each other", async () => {
  // Three plumb lines as long as each other, 4; the first is square to l4, 1 from p9, and cut by a level line 3 up.
  const s = sketch({ p1: [0, 0], p2: [0, 4], p3: [2, 0], p4: [2, 4], p5: [4, 0], p6: [4, 4], p7: [-1, 3], p8: [1, 3], p9: [1, 1] }, { l1: { line: ["p1", "p2"] }, l2: { line: ["p3", "p4"] }, l3: { line: ["p5", "p6"] }, l4: { line: ["p7", "p8"] } },
    { fixed: "p1" }, { fixed: "p3" }, { fixed: "p5" }, { fixed: "p7" }, { horizontal: "l4" }, { size: "l4", value: 2 }, { square: ["l1", "l4"] }, { parallel: ["l1", "l2"] }, { parallel: ["l2", "l3"] }, { equal: ["l1", "l2"] }, { equal: ["l1", "l3"] }, { size: "l2", value: 4 }, { distance: ["p9", "l1"], value: 1 }, { up: ["p1", "p9"], value: 1 });
  const m = await run(s, trim, [0, 3.5]);
  assert.deepEqual([m.off, m.turned, m.dof], [[{ id: "k10", was: "l1 and l2 are equal" }], [{ id: "k11", was: "l1 and l3 are equal", now: "l2 and l3 are equal" }], 0]);
  assert.ok(["l1 is square to l4", "l1 and l2 are parallel", "p9 is 1 from l1"].every((x) => m.words.includes(x)), m.words.join());
});

test("a sketch whose locks fight is left alone, and so is one a refusal stopped", async () => {
  await refused(sketch(CROSS.points as Points, CROSS.items, ...Object.values(CROSS.locks!), { size: "l1", value: 7 }), trim, [5, 0], /is not right yet, so nothing in it can be cut: These locks fight/);
});
