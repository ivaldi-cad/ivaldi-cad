// Steps 2.16d and 2.16e, row E15: the same locks listed in another order give the same answer, and a lock that points at one thing twice is refused.
// The engine picks what gives way, and which lock is one too many, by the order it is told in.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkSketch, Refusal, type DrawnSketch, type SketchLock } from "@gerarden-cad/core";
import { GcsWrapper } from "@salusoft89/planegcs";
import { solveSketch, type SolveOptions } from "../src/index.ts";

type P = [number, number];
const sketch = (points: Record<string, P>, items: DrawnSketch["items"], ...locks: SketchLock[]): DrawnSketch =>
  ({ kind: "sketch", name: "S", plane: "top", at: [0, 0, 0], points, items, locks: Object.fromEntries(locks.map((k, i) => [`k${i + 1}`, k])) });
/** The same numbers every time for one seed (mulberry32). */
const dice = (seed: number) => () => { let t = seed = (seed + 0x6d2b79f5) | 0; t = Math.imul(t ^ (t >>> 15), 1 | t); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
const apart = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!);
/** The farthest any point or circle size is from where the other has it. */
const farthest = (a: DrawnSketch, b: DrawnSketch) => Math.max(...Object.keys(a.points).map((p) => apart(a.points[p]!, b.points[p]!)), ...Object.entries(a.items).map(([id, it]) => ("circle" in it ? Math.abs(it.d - (b.items[id] as { d: number }).d) : 0)));

/** Points, lines and an arc or a circle anywhere, and one to eight locks on any of them: some hold, some repeat, some fight. */
function madeUp(seed: number): DrawnSketch {
  const R = dice(seed), int = (n: number) => Math.floor(R() * n), points: Record<string, P> = {}, items: DrawnSketch["items"] = {}, count = 5 + int(4), lines = 3 + int(2);
  for (let i = 1; i <= count; i++) points[`p${i}`] = [10 * R(), 10 * R()];
  const pair = (letter: string, n: number): [string, string] => { const a = int(n); return [`${letter}${a + 1}`, `${letter}${(a + 1 + int(n - 1)) % n + 1}`]; };
  for (let i = 1; i <= lines; i++) items[`l${i}`] = { line: pair("p", count) };
  const [c, a] = pair("p", count), r = apart(points[c]!, points[a]!), turn = 6 * R(), end = `p${count + 1}`;
  items.o1 = { circle: `p${1 + int(count)}`, d: 1 + 4 * R() };
  if (seed % 2) { points[end] = [points[c]![0] + r * Math.cos(turn), points[c]![1] + r * Math.sin(turn)]; items.a1 = { arc: [c, a, end] }; }
  const p = () => `p${1 + int(count)}`, l = () => `l${1 + int(lines)}`, value = () => 1 + 5 * R(), two = () => pair("l", lines);
  const kinds: (() => SketchLock)[] = [() => ({ horizontal: l() }), () => ({ vertical: l() }), () => ({ fixed: p() }), () => ({ size: l(), value: value() }), () => ({ size: seed % 2 ? "a1" : "o1", value: value() }), () => ({ parallel: two() }), () => ({ square: two() }), () => ({ equal: two() }),
    () => ({ distance: pair("p", count), value: value() }), () => ({ across: pair("p", count), value: value() }), () => ({ up: pair("p", count), value: value() }), () => ({ midpoint: [p(), l()] }), () => ({ on: [p(), "o1"] }), () => ({ symmetric: [...pair("p", count), l()] }), () => ({ angle: two(), value: 20 + 140 * R() })];
  return sketch(points, items, ...Array.from({ length: 1 + int(8) }, () => kinds[int(kinds.length)]!()));
}
const listed = <T>(o: Record<string, T>, R?: () => number): Record<string, T> => { // the other way round, or shuffled
  const e = Object.entries(o).reverse();
  if (R) for (let i = e.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [e[i], e[j]] = [e[j]!, e[i]!]; }
  return Object.fromEntries(e);
};
const LISTS = ["points", "items", "locks"] as const;
const anew = (s: DrawnSketch, which: readonly (typeof LISTS)[number][], R?: () => number) => ({ ...s, ...Object.fromEntries(which.map((m) => [m, listed<unknown>(s[m]!, R)])) }) as DrawnSketch;

test("E15, part of E51: 400 made-up sketches, half of them also dragged, solve to the same place and show the same things loose when their locks, or all their lists, stand in another order", async (t) => {
  const wrong: string[] = [], got = { solved: 0, fight: 0, failed: 0 };
  let moved = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const s = madeUp(seed), R = dice(seed + 1e6), asks: SolveOptions[] = [{}, ...(seed % 2 ? [{ drag: { point: "p1", to: [10 * R(), 10 * R()] as P } }] : [])];
    for (const opts of asks) {
      const first = await solveSketch(s, opts);
      got[first.status]++;
      if (first.status === "solved" && farthest(first.sketch, s) > 0.01) moved++;
      for (const [how, other] of [["the locks turned round", anew(s, ["locks"])], ["all turned round", anew(s, LISTS)], ["all shuffled", anew(s, LISTS, R)]] as const) {
        const r = await solveSketch(other, opts), far = farthest(first.sketch, r.sketch), what = `${seed}${opts.drag ? ", dragged" : ""}, ${how}`;
        if (!(far <= 1e-6)) wrong.push(`${what}: ${far} in apart`);
        const said = [first, r].map((x) => JSON.stringify([x.status, x.dof, x.loose, x.fights, x.redundant, x.message]));
        if (said[0] !== said[1]) wrong.push(`${what}: ${said.join(" and ")}`);
        for (const m of LISTS) if (Object.keys(r.sketch[m]!).join() !== Object.keys(other[m]!).join()) wrong.push(`${what}: its ${m} come back in another order`);
      }
    }
  }
  t.diagnostic(JSON.stringify({ ...got, moved }));
  assert.deepEqual(wrong, []);
  assert.ok(moved > 150 && got.fight > 100, `enough had to move, and enough fought: ${JSON.stringify({ ...got, moved })}`);
});

test("E15, part of E51: a sketch that can be solved is not called a fight for the order of its locks: p1 goes up where p6 only touches 1 in from p3", async () => {
  // By hand: p4 and p6 are plumb over p1, p6 stays at (3, 4) as p3 is 1 in from it, and with p4 at (3, y) the arc puts p5 at y - sqrt((y - 4)^2 - 1), p1 5 in under it.
  const s = (...locks: [string, SketchLock][]): DrawnSketch => ({ ...sketch({ p1: [3, 0], p2: [3, 3], p3: [2, 4], p4: [3, 5], p5: [2, 5], p6: [3, 4], p7: [0, 0] }, { l1: { line: ["p1", "p2"] }, l2: { line: ["p4", "p1"] }, a1: { arc: ["p4", "p5", "p6"] } }), locks: Object.fromEntries(locks) });
  const locks: [string, SketchLock][] = ([{ across: ["p1", "p6"], value: 0 }, { fixed: "p3" }, { fixed: "p2" }, { across: ["p4", "p6"], value: 0 }, { on: ["p6", "l1"] }, { across: ["p3", "p4"], value: 1 }, { distance: ["p3", "p6"], value: 1 }, { distance: ["p3", "l2"], value: 1 },
    { parallel: ["l1", "l2"] }, { distance: ["p1", "p5"], value: Math.hypot(1, 5) }, { across: ["p4", "p5"], value: -1 }, { fixed: "p7" }, { up: ["p7", "p1"], value: 0.1 }] as SketchLock[]).map((k, i) => [`k${i + 1}`, k]);
  for (const list of [locks, [...locks].reverse()]) {
    const r = await solveSketch(s(...list)), { p1, p4, p5, p6 } = r.sketch.points as Record<string, P>;
    assert.equal(r.status, "solved", r.message);
    for (const [got, want, by] of [[p1, [3, 0.1], 1e-6], [p5, [2, 5.1], 1e-6], [p6, [3, 4], 1e-4]] as [P, P, number][]) assert.ok(apart(got, want) < by, `${got}, not ${want}`); // p6 only touches: a hair out of level is as good as level
    assert.ok(Math.abs((p4![1] - 4) ** 2 - 1 - (p4![1] - 5.1) ** 2) < 1e-4, `p4 is at ${p4}`);
  }
});

test("E15: a half circle of 2 in typed 1 1/2 keeps its centre and both ends come in 1/2 in, alone, closed by a level line, and beside other shapes; where a lock needs the centre to give way it does", async () => {
  const at = async (s: DrawnSketch, want: Record<string, P>) => {
    const r = await solveSketch(s);
    assert.equal(r.status, "solved", r.message);
    for (const [id, p] of Object.entries(want)) assert.ok(apart(r.sketch.points[id]!, p) < 1e-6, `${id} is at ${r.sketch.points[id]}, not ${p}`);
  };
  const half: Record<string, P> = { p1: [0, 0], p2: [2, 0], p3: [-2, 0] }, a1 = { arc: ["p1", "p2", "p3"] as [string, string, string] }, typed: SketchLock = { size: "a1", value: 1.5 }, l1 = { line: ["p3", "p2"] as [string, string] };
  const come: Record<string, P> = { p1: [0, 0], p2: [1.5, 0], p3: [-1.5, 0] };
  await at(sketch(half, { a1 }, typed), come);
  await at(sketch(half, { a1 }, { size: "a1", value: 2.5 }), { p1: [0, 0], p2: [2.5, 0], p3: [-2.5, 0] });
  await at(sketch(half, { a1, l1 }, { horizontal: "l1" }, typed, { on: ["p1", "l1"] }), come);
  await at(sketch({ ...half, p4: [9, 9], p5: [9, 5] }, { a1, l2: { line: ["p4", "p5"] } }, { fixed: "p4" }, { vertical: "l2" }, typed), { ...come, p4: [9, 9], p5: [9, 5] });
  // One end fixed: it stays. A slot of 6 in: the centres stay and the sides come in.
  await at(sketch(half, { a1 }, { fixed: "p2" }, typed), { p2: [2, 0], p1: [0.5, 0], p3: [-1, 0] });
  await at(sketch({ p1: [0, 0], p2: [6, 0], p3: [0, 2], p4: [0, -2], p5: [6, -2], p6: [6, 2] }, { l1: { line: ["p4", "p5"] }, l2: { line: ["p6", "p3"] }, a1: { arc: ["p1", "p3", "p4"] }, a2: { arc: ["p2", "p5", "p6"] } },
    { tangent: ["l1", "a1"] }, { tangent: ["l2", "a1"] }, { tangent: ["l1", "a2"] }, { tangent: ["l2", "a2"] }, { equal: ["a1", "a2"] }, typed), { p1: [0, 0], p2: [6, 0], p3: [0, 1.5], p4: [0, -1.5], p5: [6, -1.5], p6: [6, 1.5] });
  // Come in, p2 would stand on p4, and nothing would be left of l1: then the centre gives way as before.
  const r = await solveSketch(sketch({ ...half, p4: [1.5, 0] }, { a1, l1: { line: ["p2", "p4"] } }, typed));
  assert.ok(r.status === "solved" && apart(r.sketch.points.p2!, r.sketch.points.p4!) > 0.1, r.message);
});

// p1 to p2 is a line, l2 the same line drawn back. p3 is the centre of an arc from p5 to p4, l3 runs to its start and l4 across its ends.
const POINTS: Record<string, P> = { p1: [0, 5], p2: [6, 2], p3: [2, 1], p4: [2, 3], p5: [4, 1], p6: [9, 9] };
const ITEMS: DrawnSketch["items"] = { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p1"] }, l3: { line: ["p3", "p5"] }, l4: { line: ["p5", "p4"] }, a1: { arc: ["p3", "p5", "p4"] }, o1: { circle: "p6", d: 2 } };

test("E15: a lock that can only hold when a line or an arc is gone is refused in words that name both, and nothing moves: a line square to itself, mirrored about itself, and 14 more", async () => {
  const gone: [SketchLock, string][] = [
    [{ square: ["l1", "l1"] }, "(l1 is square to l1) names l1 twice"],
    [{ symmetric: ["p1", "p2", "l1"] }, "(p1 and p2 mirror each other about l1) cannot hold: nothing would be left of l1"],
    [{ symmetric: ["p2", "p1", "l2"] }, "(p2 and p1 mirror each other about l2) cannot hold: nothing would be left of l1"],
    [{ symmetric: ["p3", "p5", "l4"] }, "(p3 and p5 mirror each other about l4) cannot hold: nothing would be left of a1"],
    [{ symmetric: ["p1", "p6", "l1"] }, "(p1 and p6 mirror each other about l1) cannot hold: p1 is an end of l1, so its mirror image is p1 itself"],
    [{ square: ["l1", "l2"] }, "(l1 is square to l2) cannot hold: nothing would be left of l1"],
    [{ angle: ["l1", "l2"], value: 30 }, "(l1 is at 30 degrees to l2) cannot hold: nothing would be left of l1"],
    [{ coincident: ["p1", "p2"] }, "(p1 and p2 are together) cannot hold: nothing would be left of l1"],
    [{ coincident: ["p5", "p4"] }, "(p5 and p4 are together) cannot hold: nothing would be left of a1"],
    [{ midpoint: ["p1", "l1"] }, "(p1 is the middle of l1) cannot hold: nothing would be left of l1"],
    [{ distance: ["p1", "l1"], value: 1 }, "(p1 is 1 from l1) cannot hold: p1 is an end of l1"],
    [{ on: ["p3", "a1"] }, "(p3 is on a1) cannot hold: nothing would be left of a1"],
    [{ on: ["p6", "o1"] }, "(p6 is on o1) cannot hold: nothing would be left of o1"],
    [{ tangent: ["l4", "a1"] }, "(l4 and a1 are tangent) cannot hold: nothing would be left of l4"],
    [{ tangent: ["a1", "l3"] }, "(a1 and l3 are tangent) cannot hold: nothing would be left of l3"],
    [{ parallel: ["l1", "l1"] }, "(l1 and l1 are parallel) names l1 twice"],
  ];
  for (const [k, words] of gone) for (const opts of [{}, { drag: { point: "p1", to: [1, 6] as P } }]) {
    const s = sketch(POINTS, ITEMS, { size: "l3", value: 2 }, k), r = await solveSketch(s, opts);
    assert.deepEqual([r.status, r.fights, r.message, r.sketch], ["fight", ["k2"], `Lock k2 ${words}. Take it off.`, s]);
    // A saved drawing with one still opens. What names one thing twice never got into a file.
    if (words.includes("twice")) assert.throws(() => checkSketch("S", { ...s }), (e) => e instanceof Refusal && e.message === `S: lock k2 names l1 twice.`); else checkSketch("S", { ...s });
  }
});

test("E15: a lock that says of a thing what is so anyway is still taken: a line's own end on it, two lines on the same two points equal", async () => {
  for (const k of [{ on: ["p1", "l1"] }, { on: ["p5", "a1"] }, { equal: ["l1", "l2"] }, { parallel: ["l1", "l2"] }, { up: ["p1", "p2"], value: 0 }] as SketchLock[]) {
    const r = await solveSketch(sketch(POINTS, ITEMS, k));
    assert.equal(r.status, "solved", `${JSON.stringify(k)}: ${r.message}`);
  }
});

test("E15: locks that flatten a line between them are a fight, by name, and in 600 made-up sketches none is called solved with a line gone or a fight with no lock named", async () => {
  const s = sketch({ p1: [0, 0], p2: [6, 1], p3: [3, 5] }, { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p3"] } }, { parallel: ["l1", "l2"] }, { square: ["l1", "l2"] }), r = await solveSketch(s);
  assert.deepEqual([r.status, r.fights, r.sketch], ["fight", ["k1", "k2"], s], r.message);
  // Two locks bring p1 and p2 together, and neither names the line between them.
  const met = await solveSketch(sketch({ p1: [0, 0], p2: [6, 1], p3: [3, 5] }, { l1: { line: ["p1", "p2"] } }, { coincident: ["p1", "p3"] }, { coincident: ["p3", "p2"] }));
  assert.deepEqual([met.status, met.fights], ["fight", ["k1", "k2"]], met.message);
  // Three lines on one level, two of them equal: p1 comes to p3, and the line between them is named by no lock, nor are its ends.
  const level = await solveSketch(sketch({ p1: [0, 0], p3: [0.2, 3], p5: [6, 1] }, { l1: { line: ["p1", "p3"] }, l2: { line: ["p5", "p1"] }, l3: { line: ["p5", "p3"] } }, { horizontal: "l2" }, { horizontal: "l3" }, { equal: ["l3", "l2"] }));
  assert.deepEqual([level.status, level.fights], ["fight", ["k1", "k2", "k3"]], level.message);
  const wrong: string[] = [], long = (of: DrawnSketch, l: string) => { const [a, b] = (of.items[l] as { line: [string, string] }).line; return apart(of.points[a]!, of.points[b]!); };
  let solved = 0;
  for (let seed = 1001; seed <= 1600; seed++) {
    const made = madeUp(seed), first = await solveSketch(made);
    if (first.status === "fight" && !first.fights.length) wrong.push(`${seed}: a fight with no lock named`);
    if (first.status !== "solved") continue;
    solved++;
    const flat = Object.keys(made.items).filter((id) => id[0] === "l" && long(first.sketch, id) < 1e-4 && long(made, id) > 1);
    if (flat.length) wrong.push(`${seed}: solved, with nothing left of ${flat}`);
  }
  assert.deepEqual(wrong, []);
  assert.ok(solved > 200, `${solved} solved`);
});

test("Part of E55: a sketch whose locks fight is asked both ways round once, not in every frame of a drag", async (t) => {
  const engine = GcsWrapper.prototype, solve = engine.solve;
  let asked = 0;
  t.after(() => { engine.solve = solve; });
  engine.solve = function (...a) { asked++; return solve.apply(this, a); };
  const s = sketch({ p1: [0, 0], p2: [4, 1], p3: [9, 9] }, { l1: { line: ["p1", "p2"] } }, { size: "l1", value: 3 }, { distance: ["p1", "p2"], value: 5 }), each: number[] = [];
  for (let n = 1; n <= 4; n++) {
    asked = 0;
    const r = await solveSketch(s, { drag: { point: "p2", to: [4 + n / 10, 1] } });
    assert.deepEqual([r.status, r.fights, r.sketch], ["fight", ["k1", "k2"], s], r.message);
    each.push(asked);
  }
  assert.deepEqual(each, [2, 1, 1, 1]);
});
