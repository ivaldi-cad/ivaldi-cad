// Step 2.16g, row E55: a corner of a big sketch drags as quickly when a lock repeats, and the answer is the one the whole sketch gives.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sketchTools as T, type DrawnSketch, type SketchLock } from "@gerarden-cad/core";
import { GcsWrapper } from "@salusoft89/planegcs";
import { solveSketch, type SolveOptions, type SolveResult } from "../src/index.ts";
import { fixedWork, LIMIT, middle } from "./fixed-work.ts";

type P = [number, number];
const engine = GcsWrapper.prototype, SHAPES = ["point", "line", "circle", "arc"];
/** What the engine was asked: how many locks in the last pull, whether it left any out, and the numbers it filled in for all. */
interface Asked { r: SolveResult; pull: number; left: boolean; numbers: number }
/**
 * One solve, and what it asked the engine. With `whole` the engine says of every sketch that a part of some lock is left over too. No quick way is for that, so all of the
 * sketch is asked every time, and the answer hangs on nothing else in it.
 */
async function ask(s: DrawnSketch, opts: SolveOptions, whole = false): Promise<Asked> {
  const { solve, has_gcs_partially_redundant_constraints: has, get_gcs_partially_redundant_constraints: get } = engine, out = { pull: 0, left: false, numbers: 0 };
  engine.solve = function (...a) {
    const code = solve.apply(this, a), told = this.sketch_index.get_primitives().filter((p) => !SHAPES.includes(p.type));
    if (told.at(-1)?.id === "drag_y") out.pull = told.length;
    out.numbers += this.gcs.params_size() * told.length;
    out.left ||= this.has_gcs_redundant_constraints() || has.call(this);
    return code;
  };
  if (whole) { engine.has_gcs_partially_redundant_constraints = () => true; engine.get_gcs_partially_redundant_constraints = () => ["all"]; }
  try { return { r: await solveSketch(s, opts), ...out }; } finally { Object.assign(engine, { solve, has_gcs_partially_redundant_constraints: has, get_gcs_partially_redundant_constraints: get }); }
}
/** The farthest any point or circle size is from where the other has it. */
const farthest = (a: DrawnSketch, b: DrawnSketch) => Math.max(...Object.keys(a.points).map((p) => Math.hypot(a.points[p]![0] - b.points[p]![0], a.points[p]![1] - b.points[p]![1])),
  ...Object.entries(a.items).map(([id, it]) => ("circle" in it ? Math.abs(it.d - (b.items[id] as { d: number }).d) : 0)));
/** What differs between the quick answer and the whole sketch's: places by more than a rounding, or anything said. */
function differs(quick: SolveResult, whole: SolveResult): string {
  const far = farthest(quick.sketch, whole.sketch), said = [quick, whole].map((r) => JSON.stringify([r.status, r.dof, r.loose, r.fights, r.redundant, r.message]));
  return `${far <= 1e-9 ? "" : `${far} in apart `}${said[0] === said[1] ? "" : said.join(" and ")}`; // CAD: inches; the solver holds its locks to 1e-10
}

const squares = (n: number, ...more: ((i: number) => SketchLock)[]): DrawnSketch => {
  let s = T.newSketch("Big", "top", [0, 0, 0]);
  for (let i = 0; i < n; i++) s = T.rectangle(s, [(i % 10) * 3, Math.floor(i / 10) * 3], [(i % 10) * 3 + 2, Math.floor(i / 10) * 3 + 2]).sketch;
  for (let i = 0; i < n; i++) for (const lock of more) s = T.addLock(s, lock(4 * i)).sketch;
  return s;
};
/** Lines of 1 in up a stair, each level or plumb, and sized or not, and then these. */
const stairs = (lines: number, sized: boolean, ...more: SketchLock[]): DrawnSketch => {
  let s = T.newSketch("Stairs", "top", [0, 0, 0]), at: P = [0, 0];
  for (let i = 0; i < lines; i++) {
    const to: P = i % 2 ? [at[0], at[1] + 1] : [at[0] + 1, at[1]], r = T.line(s, i ? `p${i + 1}` : at, to), id = r.items[0]!;
    s = T.addLock(r.sketch, i % 2 ? { vertical: id } : { horizontal: id }).sketch;
    if (sized) s = T.addLock(s, { size: id, value: 1 }).sketch;
    at = to;
  }
  return more.reduce((t, k) => T.addLock(t, k).sketch, s);
};
const level = (i: number): SketchLock => ({ parallel: [`l${i + 1}`, `l${i + 3}`] });
const BIG: Record<string, DrawnSketch> = {
  "a stair of 200 lines, one parallel too many far off": stairs(200, false, { parallel: ["l101", "l103"] }),
  "a stair of 200 lines, one parallel too many at the corner": stairs(200, false, { parallel: ["l1", "l3"] }),
  "50 squares, one repeat in one of them": T.addLock(squares(50), level(100)).sketch,
  "50 squares, one repeat in each": squares(50, level),
  "40 squares sized across, one repeat in each": squares(40, (i) => ({ size: `l${i + 1}`, value: 2 }), level),
};

// Counted, not timed, so that it says the same on every computer. Before the step a frame took 163,000 to 206,000 of these numbers.
test("E55: with a lock that repeats a frame of a drag asks the engine for what moved alone, by the count of its numbers, and says what the whole sketch says", async (t) => {
  for (const [name, start] of Object.entries(BIG)) {
    let s = (await solveSketch(start)).sketch; const [x, y] = s.points.p3!;
    assert.ok(Object.keys(s.locks!).length >= 200);
    const drag = (n: number) => ({ drag: { point: "p3", to: [x + 0.02 * n, y + 0.01 * n] as P } });
    let quick = await ask(s, drag(0)); // the first frame asks every piece once
    for (let n = 1; n <= 5; n++) {
      const from = s;
      quick = await ask(from, drag(n)); s = quick.r.sketch;
      if (n < 5) continue;
      const whole = await ask(from, drag(n), true);
      assert.equal(differs(quick.r, whole.r), "", name);
      assert.ok(whole.left && whole.pull > 200 && quick.r.redundant.length, `${name}: ${quick.r.message}`);
      t.diagnostic(`${name}: ${quick.numbers} numbers for the engine, ${whole.numbers} for the whole sketch`);
      assert.ok(quick.numbers > 0 && quick.numbers < 8_000, `${name}: ${quick.numbers} numbers for the engine`);
    }
  }
});

test("E55: a corner of a sketch with 200 locks, one of them or many a repeat, drags in under 50 ms a frame; so does an outline in one piece, every line sized", async (t) => {
  const spent = async (what: () => unknown) => { const from = process.cpuUsage(); await what(); const { user, system } = process.cpuUsage(from); return user + system; };
  for (const [name, start] of Object.entries({ ...BIG, "an outline of 100 lines, all sized, one parallel too many": stairs(100, true, { parallel: ["l51", "l53"] }) })) {
    let s = (await solveSketch(start)).sketch, n = 0; const [x, y] = s.points.p3!, each: number[] = [];
    const frame = async () => {
      const to: P = [x + 0.02 * ++n, y + 0.01 * n], r = await solveSketch(s, { drag: { point: "p3", to } }); s = r.sketch;
      assert.ok(r.redundant.length && Math.hypot(s.points.p3![0] - to[0], s.points.p3![1] - to[1]) < 1e-6, r.message);
    };
    const five = async (what: () => unknown) => { for (let i = 0; i < 5; i++) await what(); }; // Windows counts this time in steps of 15 ms
    await five(frame); // the solver's own start is not what is timed
    for (let i = 0; i < 5; i++) { const work = await spent(() => five(fixedWork)); each.push(await spent(() => five(frame)) / work); }
    t.diagnostic(`${name}: a frame is ${middle(each).toFixed(2)} fixed works`);
    assert.ok(middle(each) < LIMIT, `${name}: a drag frame took ${middle(each).toFixed(1)} fixed works`);
  }
});

/** Plates at these places, 20 in apart, their lines not locked, and then these locks. */
const plates = (sizes: P[], ...locks: SketchLock[]): DrawnSketch => {
  const s = sizes.reduce((t, [w, h], i) => T.rectangle(t, [20 * i, 0], [20 * i + w, h]).sketch, T.newSketch("Plates", "top", [0, 0, 0]));
  return { ...s, locks: Object.fromEntries(locks.map((k, i) => [`k${i + 1}`, k])) };
};
test("E55: where the quick way could say something else the whole sketch is asked: equal lines, a pull longer than a sized line, a lock that no longer repeats after the pull, a corner that only slides", async () => {
  const cases: [string, DrawnSketch, string, P][] = [
    // The engine reads a hair too much of two level lines set equal, and so finds k11 a repeat or not by what else is in the sketch.
    ["equal lines", plates([[4, 1], [4, 1], [3, 1]], { vertical: "l2" }, { horizontal: "l9" }, { equal: ["l2", "l4"] }, { vertical: "l6" }, { size: "l2", value: 1 }, { up: ["p2", "p4"], value: 1 }, { parallel: ["l6", "l8"] }, { size: "l1", value: 4 }, { square: ["l1", "l4"] }, { horizontal: "l7" }, { parallel: ["l1", "l3"] }), "p11", [0.02, 0.01]],
    // l4 is 1 in long: pulled 3 in, the engine turns it round on its way and takes that for a fight.
    ["a long pull", plates([[4, 1], [1, 3]], { vertical: "l6" }, { horizontal: "l3" }, { vertical: "l6" }, { size: "l4", value: 1 }, { vertical: "l2" }, { up: ["p1", "p3"], value: 1 }, { vertical: "l4" }, { size: "l5", value: 1 }, { horizontal: "l7" }, { parallel: ["l6", "l8"] }), "p1", [-0.8988057868555188, 3.1409913231618702]],
    // Level, l5 is as long as it is far across; with one end pulled down it is not.
    ["a lock that no longer repeats", plates([[4, 3], [4, 2]], { across: ["p5", "p6"], value: 4 }, { parallel: ["l1", "l3"] }, { size: "l5", value: 4 }, { vertical: "l4" }, { across: ["p3", "p4"], value: -4 }, { horizontal: "l1" }, { vertical: "l2" }, { vertical: "l2" }), "p5", [-0.03, -0.02]],
    ["a corner that only slides", plates([[4, 1], [4, 1]], { fixed: "p1" }, { horizontal: "l1" }, { horizontal: "l5" }, { horizontal: "l5" }), "p2", [0.5, 0.25]],
  ];
  for (const [name, s, point, [x, y]] of cases) {
    const [a, b] = s.points[point]!, opts = { drag: { point, to: [a + x, b + y] as P } };
    await ask(s, opts, true); // the names of a drag are proved from the ones found before it, so both answers have the same behind them
    const whole = await ask(s, opts, true), quick = await ask(s, opts);
    assert.equal(differs(quick.r, whole.r), "", name);
    assert.equal(quick.pull, whole.pull, `${name}: the whole sketch is asked`);
  }
});

/** The same numbers every time for one seed (mulberry32). */
const dice = (seed: number) => () => { let t = seed = (seed + 0x6d2b79f5) | 0; t = Math.imul(t ^ (t >>> 15), 1 | t); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
/**
 * Shapes in a row, squares, branches, slots and round ones, with some of the locks that are true there: some repeat, some only touch. Seven in ten have only level and
 * plumb locks and sizes, which the quick way is for; the rest any lock, and some of those stand turned.
 */
function madeUp(seed: number, shapes: number): DrawnSketch {
  const R = dice(seed), int = (n: number) => Math.floor(R() * n), points: DrawnSketch["points"] = {}, items: DrawnSketch["items"] = {}, told: SketchLock[] = [];
  let n = 0;
  for (let b = 0; b < shapes; b++) {
    const plain = R() < 0.7, turn = plain || R() < 0.5 ? 0 : 6 * R();
    const own: string[] = [], lines: { id: string; ends: [string, string] }[] = [], rounds: { id: string; c: string; r: number }[] = [], all: SketchLock[] = [], w = 1 + int(4), h = 1 + int(3), kind = plain && R() < 0.6 ? 0 : int(4);
    const at = (x: number, y: number) => { const id = `p${Object.keys(points).length + 1}`; points[id] = [20 * b + x * Math.cos(turn) - y * Math.sin(turn), x * Math.sin(turn) + y * Math.cos(turn)]; own.push(id); return id; };
    const line = (a: string, z: string) => { const id = `l${++n}`; items[id] = { line: [a, z] }; lines.push({ id, ends: [a, z] }); return id; };
    const round = (id: string, c: string, r: number, it: DrawnSketch["items"][string]) => { items[id] = it; rounds.push({ id, c, r }); return id; };
    if (kind === 0) { const q = [at(0, 0), at(w, 0), at(w, h), at(0, h)]; q.forEach((p, i) => line(p, q[(i + 1) % 4]!)); }
    else if (kind === 1) { const places = [[0, 0], [w, 0], [w, h], [0, h], [w + 1, h + 1], [2 * w + 1, 0]].slice(0, 3 + int(4)) as P[]; places.forEach((p) => at(...p)); for (let i = 1; i < own.length; i++) line(own[int(i)]!, own[i]!); }
    else if (kind === 2) {
      const [c, a, z, d, e, f] = [at(0, 0), at(0, -h), at(0, h), at(w, 0), at(w, h), at(w, -h)] as [string, string, string, string, string, string];
      const one = round(`a${++n}`, c, h, { arc: [c, z, a] }), two = round(`a${++n}`, d, h, { arc: [d, f, e] });
      all.push({ tangent: [line(a, f), two] }, { tangent: [line(z, e), one] });
    } else { const c = at(0, 0); line(c, at(h, 0)); line(c, at(0, h)); round(`o${++n}`, c, h, { circle: c, d: 2 * h }); }
    const way = (a: string, z: string): P => [points[z]![0] - points[a]![0], points[z]![1] - points[a]![1]], cross = (a: P, z: P) => a[0] * z[1] - a[1] * z[0], dot = (a: P, z: P) => a[0] * z[0] + a[1] * z[1], none = (v: number) => Math.abs(v) < 1e-9;
    for (const p of own) if (R() < 0.1) all.push({ fixed: p });
    lines.forEach(({ id, ends }, i) => {
      const v = way(...ends), flat: SketchLock[] = none(v[1]) ? [{ horizontal: id }] : none(v[0]) ? [{ vertical: id }] : [];
      all.push(...flat, ...(R() < 0.5 ? flat : []), { size: id, value: Math.hypot(...v) });
      if (!plain) for (const p of own) if (!ends.includes(p) && none(cross(v, way(ends[0], p)))) all.push({ on: [p, id] });
      for (const o of lines.slice(i + 1)) {
        const u = way(...o.ends), deg = Math.atan2(cross(v, u), dot(v, u)) * 180 / Math.PI;
        if (none(cross(v, u))) all.push({ parallel: [id, o.id] });
        if (!plain && none(dot(v, u))) all.push({ square: [id, o.id] });
        if (!plain && none(Math.hypot(...v) - Math.hypot(...u))) all.push({ equal: [id, o.id] });
        if (!plain && deg > 5 && deg < 175) all.push({ angle: [id, o.id], value: deg });
      }
    });
    own.forEach((a, i) => own.slice(i + 1).forEach((z) => { const v = way(a, z); if (!plain && R() < 0.4) all.push({ distance: [a, z], value: Math.hypot(...v) }); if (R() < 0.3) all.push({ across: [a, z], value: v[0] }, { up: [a, z], value: v[1] }); }));
    for (const { id, r } of rounds) all.push({ size: id, value: id[0] === "o" ? 2 * r : r });
    for (let i = 1 + int(own.length + 2); i > 0 && all.length; i--) told.push(all.splice(int(all.length), 1)[0]!);
  }
  for (let i = told.length - 1; i > 0; i--) { const j = int(i + 1); [told[i], told[j]] = [told[j]!, told[i]!]; }
  return { ...T.newSketch("S", "top", [0, 0, 0]), points, items, locks: Object.fromEntries(told.map((k, i) => [`k${i + 1}`, k])) };
}

test("E55: in 900 made-up sketches, 6 of them of 20 shapes and more, a drag beside locks that repeat puts every corner where the whole sketch does and says the same", async (t) => {
  const wrong: string[] = []; let frames = 0, quickly = 0;
  for (let seed = 1; seed <= 900; seed++) {
    let { sketch: s, status } = await solveSketch(madeUp(seed, seed % 150 ? 2 + seed % 4 : 20 + seed % 9)); const R = dice(seed + 1e6), ids = Object.keys(s.points), point = ids[Math.floor(R() * ids.length)]!, reach = [0.1, 0.3, 1, 3, 10][seed % 5]!;
    assert.equal(status, "solved", `${seed}`);
    for (let n = 1; n <= 3; n++) {
      const [x, y] = s.points[point]!, drag = { point, to: [x + reach * (R() - 0.5), y + reach * (R() - 0.5)] as P };
      if (n === 1) await ask(s, { drag }, true); // the names of a drag are proved from the ones found before it, so both answers have the same behind them
      const whole = await ask(s, { drag }, true), quick = whole.left ? await ask(s, { drag }) : undefined;
      s = whole.r.sketch;
      if (!quick) continue; // nothing repeats: that is asked as it was before this step
      frames++; if (quick.pull < whole.pull) quickly++;
      const why = differs(quick.r, whole.r); if (why) wrong.push(`${seed}, frame ${n}: ${why}`);
    }
  }
  t.diagnostic(`${frames} frames where a lock repeats, ${quickly} of them asked the quick way`);
  assert.deepEqual(wrong, []);
  assert.ok(quickly > 400, `${quickly} of ${frames} asked the quick way`);
});
