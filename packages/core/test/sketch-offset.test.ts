// Step 4.9a: offset, each kind of side and corner worked out by hand, through the real solver as a command runs it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { editShape, lockWords, loopArea, profileOf, Refusal, sketchTools as T, type DrawnSketch, type P2, type SketchLock } from "../src/index.ts";
import { offset } from "../src/sketch-offset.ts";
import { solveSketch } from "@gerarden-cad/solver";

type Points = DrawnSketch["points"];
type How = Parameters<typeof offset>[4];
const sketch = (points: Points, items: DrawnSketch["items"], ...locks: SketchLock[]): DrawnSketch =>
  ({ kind: "sketch", name: "S", plane: "top", at: [0, 0, 0], points, items, locks: Object.fromEntries(locks.map((k, i) => [`k${i + 1}`, k])) });
const near = (a: readonly number[], b: readonly number[], tol = 1e-6) => assert.ok(a?.length === b.length && a.every((x, i) => Math.abs(x - b[i]!) <= tol), `${a} vs ${b}`);
/** Every point fixed, and every circle sized: the source stands, so all that can move is the copy. */
const still = (points: Points, items: DrawnSketch["items"]) => sketch(points, items, ...Object.keys(points).map((p) => ({ fixed: p })), ...Object.entries(items).flatMap(([id, it]) => ("circle" in it ? [{ size: id, value: it.d }] : [])));
/** The copy by itself, without its guides. */
function copy(m: { sketch: DrawnSketch; items: string[] }): DrawnSketch {
  const items = Object.fromEntries(Object.entries(m.sketch.items).filter(([id, it]) => m.items.includes(id) && !it.construction));
  const used = new Set(Object.values(items).flatMap((it) => ("line" in it ? it.line : "arc" in it ? it.arc : [it.circle])));
  return { ...m.sketch, items, locks: {}, points: Object.fromEntries(Object.entries(m.sketch.points).filter(([p]) => used.has(p))) };
}
const area = (s: DrawnSketch) => loopArea(profileOf(s).outline.outer);
/** The ends of the item so many along the copy. */
const ends = (m: { sketch: DrawnSketch; items: string[] }, i: number): number[] => { const it = m.sketch.items[m.items[i]!]!; return ("line" in it ? it.line : "arc" in it ? it.arc.slice(1) : [it.circle]).flatMap((p) => m.sketch.points[p]!); };

/** Offsets as a command does, holds it to what every offset must do, and changes its one size afterwards. */
async function run(s: DrawnSketch, at: P2, toward: P2, d: number, how?: How, then = d * 0.9) {
  const was = structuredClone(s), before = await solveSketch(s), m = await editShape(s, (x) => offset(x, at, toward, d, how), solveSketch), said = await solveSketch(m.sketch);
  assert.deepEqual(s, was, "the sketch given is never changed");
  assert.deepEqual([said.status, said.dof, said.redundant], ["solved", before.dof, before.redundant], "what was sized still is, with no lock too many");
  for (const [id, it] of Object.entries(s.items)) assert.deepEqual(m.sketch.items[id], it, "what it was made from is as it was");
  assert.equal(m.sketch.locks![m.size]!.value, d);
  assert.deepEqual(Object.values(m.sketch.locks!).filter((k) => k.value !== undefined).length, Object.values(s.locks!).filter((k) => k.value !== undefined).length + 1, "one size holds it");
  // The one size changed by hand gives what an offset by that much would have.
  const other = structuredClone(m.sketch);
  other.locks![m.size]!.value = then;
  const solved = await solveSketch(other), fresh = offset(s, at, toward, then, how);
  assert.equal(solved.status, "solved", solved.message);
  for (const p of m.points) near(solved.sketch.points[p]!, fresh.sketch.points[p]!, 1e-5);
  return m;
}
async function refused(s: DrawnSketch, at: P2, toward: P2, d: number, why: RegExp, how?: How) {
  const was = structuredClone(s);
  await assert.rejects(editShape(s, (x) => offset(x, at, toward, d, how), solveSketch), (e: unknown) => (e instanceof Refusal && why.test(e.message)) || assert.fail(String((e as Error).stack)));
  assert.deepEqual(s, was);
}
const RECT = (w: number, h: number) => still({ p1: [0, 0], p2: [w, 0], p3: [w, h], p4: [0, h] }, { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p3"] }, l3: { line: ["p3", "p4"] }, l4: { line: ["p4", "p1"] } });
const Q = Math.SQRT1_2;

test("offset a line, to either side", async () => {
  const s = still({ p1: [0, 0], p2: [6, 0] }, { l1: { line: ["p1", "p2"] } });
  near(ends(await run(s, [3, 0], [3, 1], 0.5), 0), [0, 0.5, 6, 0.5]);
  near(ends(await run(s, [3, 0], [1, -9], 0.5), 0), [0, -0.5, 6, -0.5]);
});

test("offset an arc: about the same middle, with its ends straight across", async () => {
  const s = still({ p1: [0, 0], p2: [2, 0], p3: [0, 2] }, { a1: { arc: ["p1", "p2", "p3"] } }), m = await run(s, [2 * Q, 2 * Q], [0, 0], 0.5);
  near(ends(m, 0), [1.5, 0, 0, 1.5]);
  near(ends(await run(s, [2 * Q, 2 * Q], [5, 5], 0.5), 0), [2.5, 0, 0, 2.5]);
  assert.equal((copy(m).items.a2 as { arc: string[] }).arc[0], "p1", "it turns about the point the first one turns about");
  await refused(s, [2 * Q, 2 * Q], [0, 0], 2, /an offset of 2 does not fit on that side: a1 would have nothing left\. The most that fits is 1\.999/);
});

test("offset a circle; E13: a 1 in circle inward 0.5 in is refused, and the ring between 4 in and 2 in circles gives 4.7124 sq in", async () => {
  const one = still({ p1: [0, 0] }, { o1: { circle: "p1", d: 1 } });
  await refused(one, [0.5, 0], [0, 0], 0.5, /an offset of 0\.5 does not fit on that side: o1 would have nothing left\. The most that fits is 0\.499/);
  const s = still({ p1: [1, 1] }, { o1: { circle: "p1", d: 4 }, o2: { circle: "p1", d: 2 } }), big = await run(s, [3, 1], [1, 1], 0.25), small = await run(big.sketch, [2, 1], [3, 1], 0.25);
  // Into the ring from both of its sides: 3.5 in and 2.5 in across, pi / 4 (3.5^2 - 2.5^2).
  near([area(copy(big)) - area(copy(small))], [4.7124], 5e-5);
});

test("offset an open chain: sharp at a corner on either side, or round on the outside when that is asked", async () => {
  const s = still({ p1: [0, 0], p2: [4, 0], p3: [4, 3] }, { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p3"] } });
  const inner = await run(s, [2, 0], [2, 1], 0.5);
  near(ends(inner, 0), [0, 0.5, 3.5, 0.5]);
  near(ends(inner, 1), [3.5, 0.5, 3.5, 3]);
  const outer = await run(s, [2, 0], [2, -1], 0.5);
  near(ends(outer, 0), [0, -0.5, 4.5, -0.5]);
  near(ends(outer, 1), [4.5, -0.5, 4.5, 3]);
  const round = await run(s, [2, 0], [2, -1], 0.5, { round: true });
  near(ends(round, 0), [0, -0.5, 4, -0.5]);
  near(ends(round, 1), [4.5, 0, 4.5, 3]);
  const corner = Object.values(copy(round).items).find((it) => "arc" in it) as { arc: string[] };
  assert.equal(corner.arc[0], "p2", "it goes round the corner itself");
  near(corner.arc.slice(1).flatMap((p) => round.sketch.points[p]!), [4, -0.5, 4.5, 0]);
  near(ends(await run(s, [2, 0], [2, 1], 0.5, { round: true }), 0), [0, 0.5, 3.5, 0.5]); // the inside of a corner is sharp either way
  const alone = await run(s, [2, 0], [2, -1], 0.5, { alone: true });
  near(ends(alone, 0), [0, -0.5, 4, -0.5]);
  assert.equal(Object.keys(copy(alone).items).length, 1);
});

test("E13: a 4 x 2 in rectangle inward 0.5 in is 3 x 1, 3 sq in; inward 1 in or more is refused with the most that fits", async () => {
  const s = RECT(4, 2), m = await run(s, [2, 0], [2, 1], 0.5);
  near([area(copy(m))], [3]);
  assert.deepEqual([m.dof, Object.keys(copy(m).items).length], [0, 4]);
  for (const d of [1, 1.5, 40]) await refused(s, [2, 0], [2, 1], d, /does not fit on that side: l\d would have nothing left\. The most that fits is 0\.9999/);
  near([area(copy(await run(s, [2, 0], [2, -1], 0.5)))], [15]); // out: 5 x 3
  // Out with round corners: 4 x 2, a strip 0.5 wide along each side, and the four quarters of a 1 in circle.
  near([area(copy(await run(s, [2, 0], [2, -1], 0.5, { round: true })))], [8 + 6 + Math.PI / 4]);
});

test("a rectangle sized the way a person does keeps its offset when it grows", async () => {
  let s = T.rectangle(T.newSketch("S", "top", [0, 0, 0]), [0, 0], [4, 2]).sketch;
  for (const k of [{ fixed: "p1" }, { size: "l1", value: 4 }, { size: "l2", value: 2 }] as SketchLock[]) s = T.addLock(s, k).sketch;
  const m = await run(s, [2, 0], [2, 1], 0.5), wide = structuredClone(m.sketch);
  Object.values(wide.locks!).find((k) => k.size === "l1")!.value = 10;
  near([area(copy({ ...m, sketch: (await solveSketch(wide)).sketch }))], [9]);
});

/** A slot 4 between its middles and 2 wide, from lines and half circles that run into each other. */
const SLOT = still({ p1: [0, 0], p2: [4, 0], p3: [0, -1], p4: [4, -1], p5: [4, 1], p6: [0, 1] }, { l1: { line: ["p3", "p4"] }, a1: { arc: ["p2", "p4", "p5"] }, l2: { line: ["p5", "p6"] }, a2: { arc: ["p1", "p6", "p3"] } });

test("offset a slot: the lines and the ends still run into each other, and no guide lines are needed", async () => {
  const m = await run(SLOT, [2, -1], [2, 0], 0.25);
  near([area(copy(m))], [4 * 1.5 + Math.PI * 0.75 ** 2]);
  assert.ok(!m.items.some((id) => m.sketch.items[id]!.construction), "one distance says it all");
  near([area(copy(await run(SLOT, [2, -1], [2, -3], 0.25)))], [4 * 2.5 + Math.PI * 1.25 ** 2]);
  await refused(SLOT, [2, -1], [2, 0], 1, /does not fit on that side.*The most that fits is 0\.999/);
});

test("a rounded rectangle inward past its corners: those have no room left, so the sides meet in sharp corners, and that is said", async () => {
  // 6 x 4 with its corners round, 0.5.
  const [a, b, c, d] = [0.5, 5.5, 3.5, 6];
  const s = still({ p1: [a, 0], p2: [b, 0], p3: [d, a], p4: [d, c], p5: [b, 4], p6: [a, 4], p7: [0, c], p8: [0, a], p9: [b, a], p10: [b, c], p11: [a, c], p12: [a, a] },
    { l1: { line: ["p1", "p2"] }, a1: { arc: ["p9", "p2", "p3"] }, l2: { line: ["p3", "p4"] }, a2: { arc: ["p10", "p4", "p5"] }, l3: { line: ["p5", "p6"] }, a3: { arc: ["p11", "p6", "p7"] }, l4: { line: ["p7", "p8"] }, a4: { arc: ["p12", "p8", "p1"] } });
  const little = await run(s, [3, 0], [3, 1], 0.25);
  near([area(copy(little)), little.lost.length], [5.5 * 3.5 - (4 - Math.PI) * 0.25 ** 2, 0]);
  const far = await run(s, [3, 0], [3, 1], 1);
  near([area(copy(far))], [4 * 2]);
  assert.deepEqual(far.lost.toSorted(), ["a1", "a2", "a3", "a4"]);
  near([area(copy(await run(s, [3, 0], [3, 1], 0.5, {}, 0.6)))], [5 * 3]); // just at the middle of each corner
});

test("E13: lines and arcs with a 30 degree point, out 0.25: one closed outline that does not cross itself, every line 0.25 from its own", async () => {
  // A blade: from the point at the zero point level to (6, 0), an arc over to where a line comes back at 30 degrees.
  const x = 6 * Math.cos(Math.PI / 6), y = 3, s = still({ p1: [0, 0], p2: [6, 0], p3: [x, y] }, { l1: { line: ["p1", "p2"] }, a1: { arc: ["p1", "p2", "p3"] }, l2: { line: ["p3", "p1"] } });
  const m = await run(s, [3, 0], [3, -1], 0.25), out = copy(m), p = (i: number) => ends(m, i);
  // The point goes back by 0.25 / sin 15 along the middle of the blade.
  const tip = 0.25 / Math.sin(Math.PI / 12);
  near(p(0).slice(0, 2), [-tip * Math.cos(Math.PI / 12), -tip * Math.sin(Math.PI / 12)]);
  // The round side is 6.25 from the zero point, and the level one meets it 0.25 under.
  near(p(0).slice(2), [Math.sqrt(6.25 ** 2 - 0.25 ** 2), -0.25]);
  assert.equal(Object.keys(out.items).length, 3);
  // By hand: the slice of the bigger circle between its two corners, and the two triangles from the zero point to the point of the blade.
  const wedge = Math.PI / 6 + 2 * Math.asin(0.25 / 6.25), base = Math.sqrt(6.25 ** 2 - 0.25 ** 2) + tip * Math.cos(Math.PI / 12);
  near([area(out)], [(6.25 ** 2 * wedge) / 2 + base * 0.25]);
  const round = await run(s, [3, 0], [3, -1], 0.25, { round: true });
  assert.equal(Object.keys(copy(round).items).length, 6);
  // Round: the area, a strip along the way round it, and one whole turn of a 0.25 circle.
  near([area(copy(round))], [Math.PI * 36 / 12 + 0.25 * (12 + Math.PI) + Math.PI * 0.25 ** 2]);
});

test("a line in two pieces is one side: the copy has the two pieces, in line", async () => {
  const s = still({ p1: [0, 0], p2: [2, 0], p3: [6, 0] }, { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p3"] } }), m = await run(s, [1, 0], [1, 1], 0.5);
  near([...ends(m, 0), ...ends(m, 1)], [0, 0.5, 2, 0.5, 2, 0.5, 6, 0.5]);
});

test("out by d and back by d is the first shape", async () => {
  for (const [s, at] of [[RECT(4, 2), [2, 0]], [SLOT, [2, -1]]] as [DrawnSketch, P2][]) {
    const out = await run(s, at, [at[0], at[1] - 5], 0.3), source = copy(out), back = await run(still(source.points, source.items), [at[0], at[1] - 0.3], [at[0], 0.5], 0.3), was = Object.values(s.points);
    const got = Object.values(copy(back).points);
    for (const p of was) assert.ok(got.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-6), `${p} is there again`);
    near([area(copy(back))], [area(s)]);
  }
});

test("a shape with a neck: where the copy would run into itself, or come nearer to a side it is not from, it is refused with the most that fits", async () => {
  // Two rooms 4 x 4 with a passage 4 long and 1 high between them: at 0.5 the passage closes.
  const xy: P2[] = [[0, 0], [4, 0], [4, 1.5], [8, 1.5], [8, 0], [12, 0], [12, 4], [8, 4], [8, 2.5], [4, 2.5], [4, 4], [0, 4]];
  const s = still(Object.fromEntries(xy.map((p, i) => [`p${i + 1}`, [...p]])) as Points, Object.fromEntries(xy.map((_, i) => [`l${i + 1}`, { line: [`p${i + 1}`, `p${(i + 1) % xy.length + 1}`] }])) as DrawnSketch["items"]);
  await refused(s, [2, 0], [2, 1], 0.6, /an offset of 0\.6 does not fit on that side: it would .*The most that fits is 0\.4999/);
  const m = await run(s, [2, 0], [2, 1], 0.4);
  // Each room 3.2 x 3.2, and the passage 4.8 long and 0.2 high.
  near([area(copy(m))], [2 * 3.2 * 3.2 + 4.8 * 0.2]);
  // A gap 1 wide in a U, from the outside: the two sides meet at 0.5.
  const u: P2[] = [[0, 0], [5, 0], [5, 4], [3, 4], [3, 1], [2, 1], [2, 4], [0, 4]];
  const U = still(Object.fromEntries(u.map((p, i) => [`p${i + 1}`, [...p]])) as Points, Object.fromEntries(u.map((_, i) => [`l${i + 1}`, { line: [`p${i + 1}`, `p${(i + 1) % u.length + 1}`] }])) as DrawnSketch["items"]);
  await refused(U, [2.5, 0], [2.5, -1], 0.5, /l5 would have nothing left\. The most that fits is 0\.4999/);
});

test("a corner between a line and an arc that would not meet any more is refused, and fits when it is round", async () => {
  // The line comes in level under the top of a 2 in circle, which stands 0.2 over it, and goes on round under it. Up by d the circle is
  // d smaller and the line d higher, so past 0.1 they do not meet.
  const s = still({ p1: [0, 0], p2: [4, 0], p3: [4.6, -0.8], p4: [5.6, -0.8] }, { l1: { line: ["p1", "p2"] }, a1: { arc: ["p3", "p2", "p4"] } });
  await run(s, [2, 0], [2, 1], 0.09);
  await refused(s, [2, 0], [2, 1], 0.3, /l1 and a1 would not meet in a corner\. The most that fits is 0\.(1|0999)\./);
  near(ends(await run(s, [2, 0], [2, 1], 0.3, { round: true }), 1), [4 + 0.6 * 0.3, -0.8 * 0.3, 5.3, -0.8]);
});

test("a smooth loop with a side in two pieces, whichever side is pointed at, and one nothing holds smooth", async () => {
  const two = still({ ...SLOT.points, p7: [1, -1] }, { ...SLOT.items, l1: { line: ["p3", "p7"] }, l3: { line: ["p7", "p4"] } });
  for (const at of [[0.5, -1], [2, -1], [2, 1], [-1, 0], [5, 0]] as P2[]) near([area(copy(await run(two, at, [2, 0], 0.25)))], [4 * 1.5 + Math.PI * 0.75 ** 2]);
  const loose = await run({ ...SLOT, locks: {} }, [2, -1], [2, 0], 0.25, {}, 0.25);
  assert.equal(loose.dof, 10); // six points, and two arcs that each hold two of them as far from a third
});

test("what is not a side or not a distance is refused in words, and a guide's copy is a guide", async () => {
  const s = RECT(4, 2);
  for (const d of [0, -0.5, Number.NaN, Infinity, 0.0005]) await refused(s, [2, 0], [2, 1], d, /an offset is a number of inches, at least 0\.001/);
  await refused(s, [2, 0], [9, 0], 0.5, /the side is not clear: 9, 0 is in line with l1/);
  await refused(s, [2, 1], [2, 0], 0.5, /nothing is within 0\.25 of 2, 1/);
  await refused(s, [0, 0], [2, 1], 0.5, /0, 0 is as near to l1 as to l4; say which/);
  near([area(copy(await run(s, [0, 0], [2, 1], 0.5, { of: "l1" })))], [3]);
  const g = still({ p1: [0, 0], p2: [6, 0] }, { l1: { line: ["p1", "p2"], construction: true } }), m = await editShape(g, (x) => offset(x, [3, 0], [3, 1], 0.5), solveSketch);
  assert.ok(m.items.every((id) => m.sketch.items[id]!.construction));
});

test("the words of what holds a line's copy", async () => {
  const m = await run(still({ p1: [0, 0], p2: [6, 0] }, { l1: { line: ["p1", "p2"] } }), [3, 0], [3, 1], 0.5);
  assert.deepEqual(m.locks.map((k) => lockWords(m.sketch.locks![k]!)), ["l2 and l1 are parallel", "l3 is square to l1", "l4 is square to l1", "l3 is 0.5"]);
});
