// Step 2.38, row E51: what is shown loose is just what can move. Asked the slow and plain way: hold a thing a little way off,
// shake the rest, solve again, and see whether every lock still holds.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { DrawnSketch, SketchLock } from "@gerarden-cad/core";
import { solveSketch } from "../src/index.ts";

type P2 = [number, number];
type Item = { line?: P2ids; arc?: [string, string, string]; circle?: string; d?: number };
type P2ids = [string, string];
/** The same numbers every time for one seed (mulberry32). */
const dice = (seed: number) => () => { let t = seed = (seed + 0x6d2b79f5) | 0; t = Math.imul(t ^ (t >>> 15), 1 | t); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
const to = (a: P2, b: P2): P2 => [b[0] - a[0], b[1] - a[1]];
const cross = (a: P2, b: P2) => a[0] * b[1] - a[1] * b[0], dot = (a: P2, b: P2) => a[0] * b[0] + a[1] * b[1], long = (a: P2) => Math.hypot(...a);
const lockOf = (k: SketchLock) => { const [kind, named] = Object.entries(k).find(([x]) => x !== "value")!; return { kind, ids: [named].flat() as string[], value: k.value as number }; };

/** How far a sketch is from keeping a lock, in inches (for a direction, in parts of 1; for an angle, in degrees). */
function off(s: DrawnSketch, k: SketchLock): number {
  const { kind, ids: [i, j, m], value } = lockOf(k) as { kind: string; ids: [string, string, string]; value: number };
  const p = (id: string) => s.points[id] as P2, it = (id: string) => s.items[id] as Item;
  const from = (id: string) => p(it(id).line![0]), way = (id: string) => to(from(id), p(it(id).line![1]));
  const centre = (id: string) => p(it(id).circle ?? it(id).arc![0]), r = (id: string) => (it(id).arc ? long(to(p(it(id).arc![0]), p(it(id).arc![1]))) : it(id).d! / 2);
  const aside = (id: string, q: P2) => cross(way(id), to(from(id), q)) / long(way(id));
  switch (kind) {
    case "fixed": return 0;
    case "horizontal": return way(i)[1];
    case "vertical": return way(i)[0];
    case "coincident": return long(to(p(i), p(j)));
    case "on": return it(j).line ? aside(j, p(i)) : long(to(centre(j), p(i))) - r(j);
    case "parallel": return cross(way(i), way(j)) / long(way(i)) / long(way(j));
    case "square": return dot(way(i), way(j)) / long(way(i)) / long(way(j));
    case "equal": return it(i).line ? long(way(i)) - long(way(j)) : r(i) - r(j);
    case "tangent": {
      const [a, b] = it(j).line ? [j, i] : [i, j];
      if (it(a).line) return Math.abs(aside(a, centre(b))) - r(b);
      const d = long(to(centre(a), centre(b)));
      return Math.min(Math.abs(d - r(a) - r(b)), Math.abs(d - Math.abs(r(a) - r(b))));
    }
    case "symmetric": return Math.hypot(aside(m, p(i)) + aside(m, p(j)), dot(way(m), to(p(i), p(j))) / long(way(m)));
    case "midpoint": return long(to(p(i), [0, 1].map((u) => (p(it(j).line![0])[u]! + p(it(j).line![1])[u]!) / 2) as P2));
    case "size": return (it(i).line ? long(way(i)) : it(i).d ?? r(i)) - value;
    case "distance": return (Object.hasOwn(s.points, j) ? long(to(p(i), p(j))) : Math.abs(aside(j, p(i)))) - value;
    case "across": return p(j)[0] - p(i)[0] - value;
    case "up": return p(j)[1] - p(i)[1] - value;
    case "angle": return ((Math.atan2(cross(way(i), way(j)), dot(way(i), way(j))) * 180 / Math.PI - value + 540) % 360) - 180;
    default: throw new Error(kind);
  }
}

/** A sketch on whole inches, so level, square, equal, touching, in line and mirrored all happen by themselves, with a random share of the locks true of it. */
function made(rnd: () => number): DrawnSketch {
  const int = (n: number) => Math.floor(rnd() * n), points: Record<string, P2> = {}, items: Record<string, Item> = {}, count: Record<string, number> = {};
  const s = { kind: "sketch", name: "Made up", plane: "front", at: [0, 0, 0], points, items, locks: {} } as unknown as DrawnSketch;
  const point = (p: P2) => { const id = `p${Object.keys(points).length + 1}`; points[id] = p; return id; };
  const some = () => (Object.keys(points).length && rnd() < 0.6 ? `p${1 + int(Object.keys(points).length)}` : point([int(7), int(7)]));
  const add = (l: string, it: Item) => { items[`${l}${count[l] = (count[l] ?? 0) + 1}`] = it; };
  for (let parts = 2 + int(5); parts > 0; parts--) {
    const kind = rnd(), a = some(), b = some(), w = to(points[a]!, points[b]!);
    if (a === b || long(w) < 0.5) continue;
    if (kind >= 0.62 && kind < 0.8) add("o", { circle: a, d: 2 * long(w) });
    else if (kind >= 0.8) {
      const turned = [[-w[1], w[0]], [-w[0], -w[1]], [w[1], -w[0]]][int(3)] as P2, end: P2 = [points[a]![0] + turned[0], points[a]![1] + turned[1]];
      add("a", { arc: [a, b, Object.keys(points).find((id) => id !== b && long(to(points[id]!, end)) === 0) ?? point(end)] });
    } else if (!Object.values(items).some((i) => i.line?.includes(a) && i.line.includes(b))) add("l", { line: [a, b] });
  }
  const P = Object.keys(points), I = Object.keys(items), lines = I.filter((x) => items[x]!.line), round = I.filter((x) => !items[x]!.line), all: SketchLock[] = P.map((p) => ({ fixed: p }));
  const ends = (x: string): string[] => items[x]!.line ?? items[x]!.arc?.slice(1) ?? [], joined = (a: string, b: string) => ends(a).some((e) => ends(b).includes(e));
  const ifTrue = (k: SketchLock) => { if (Math.abs(off(s, k)) < 1e-9) all.push(k); };
  const sized = (k: SketchLock) => { const value = off(s, { ...k, value: 0 }); if (Math.abs(value) > 0.1 || "across" in k || "up" in k) all.push({ ...k, value }); };
  const pairs = <T>(xs: T[]) => xs.flatMap((a, i) => xs.slice(i + 1).map((b): [T, T] => [a, b]));
  for (const l of lines) { ifTrue({ horizontal: l }); ifTrue({ vertical: l }); }
  for (const x of I) sized({ size: x });
  for (const two of pairs(P)) {
    if (long(to(points[two[0]]!, points[two[1]]!)) === 0) { all.push({ coincident: two }); continue; }
    sized([{ distance: two }, { across: two }, { up: two }][int(3)] as SketchLock);
    for (const l of lines) if (!two.every((p) => ends(l).includes(p))) ifTrue({ symmetric: [...two, l] } as SketchLock);
  }
  for (const p of P) for (const x of I) {
    if (ends(x).includes(p) || p === (items[x]!.circle ?? items[x]!.arc?.[0])) continue;
    ifTrue({ on: [p, x] });
    if (items[x]!.line) { ifTrue({ midpoint: [p, x] }); if (rnd() < 0.5) sized({ distance: [p, x] }); }
  }
  for (const two of pairs(lines)) {
    ifTrue({ parallel: two }); ifTrue({ square: two }); ifTrue({ equal: two });
    const turn = off(s, { angle: two, value: 0 });
    if (Math.abs(turn) > 1 && Math.abs(turn) < 179) all.push(turn > 0 ? { angle: two, value: turn } : { angle: [two[1], two[0]], value: -turn });
  }
  for (const two of pairs(round)) { ifTrue({ equal: two }); if (joined(...two)) ifTrue({ tangent: two }); }
  for (const l of lines) for (const a of round) if (joined(l, a)) ifTrue({ tangent: [l, a] });
  for (let i = int(Math.min(all.length, 2 * P.length + 3) + 1); i > 0; i--) s.locks![`k${i}`] = all.splice(int(all.length), 1)[0]!;
  return s;
}

const things = (s: DrawnSketch) => [...Object.keys(s.points), ...Object.keys(s.items).filter((x) => "circle" in s.items[x]!)];
/** Can this thing be a little way off with every lock held? Tried a few ways each time: near and far, both ways, and with the locks that repeat others left out. */
async function canMove(s: DrawnSketch, repeats: string[], what: string, rnd: () => number, tries: number): Promise<boolean> {
  const held = Object.values(s.locks!).flatMap((k) => ("fixed" in k ? [k.fixed as string] : [])), d = (of: DrawnSketch) => (of.items[what] as { d: number }).d;
  const isPoint = Object.hasOwn(s.points, what);
  for (let t = 0; t < tries; t++) for (const by of [0.1, -0.1, 0.02, -0.02]) for (const u of isPoint ? [0, 1] : [2]) {
    const c = structuredClone(s), shake = [0, 0.02, 0.1, 0.05, 0.2, 0.01, 0.15, 0.3, 0.07][t % 9]!; // nine, so each is tried with and without the repeats
    for (const id of Object.keys(c.points)) if (!held.includes(id)) c.points[id] = c.points[id]!.map((v) => v + shake * (rnd() * 2 - 1)) as P2;
    if (t % 2) for (const k of repeats) delete c.locks![k];
    c.points.p99 = [0, 0]; c.locks!.k98 = { fixed: "p99" };
    c.locks!.k99 = isPoint ? { [u ? "up" : "across"]: ["p99", what], value: s.points[what]![u]! + by } as SketchLock : { size: what, value: d(s) + by };
    const r = await solveSketch(c).catch(() => undefined);
    if (r?.status !== "solved") continue;
    const P = r.sketch.points as Record<string, P2>;
    const kept = Math.abs((isPoint ? P[what]![u]! - s.points[what]![u]! : d(r.sketch) - d(s)) - by) < 1e-9
      && Object.values(s.locks!).every((k) => Math.abs(off(r.sketch, k)) < 1e-9) && held.every((id) => long(to(P[id]!, s.points[id] as P2)) < 1e-9)
      && Object.values(s.items).every((i) => !("arc" in i) || Math.abs(long(to(P[i.arc[0]]!, P[i.arc[1]]!)) - long(to(P[i.arc[0]]!, P[i.arc[2]]!))) < 1e-9);
    // Gone far, it may have jumped over to another shape that no drag reaches.
    if (kept && Object.keys(s.points).every((id) => long(to(P[id]!, s.points[id] as P2)) < 1.5)) return true;
  }
  return false;
}

// 4,700 more were tried by hand for step 2.38; docs/steps/2.38.md has what came of it.
for (const shaken of [false, true]) test(`E51: in 40 made-up sketches${shaken ? ", pulled out of true and solved," : ""} just the things that can move are shown loose`, async () => {
  const wrong: string[] = []; let loose = 0, held = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const s = made(dice(seed)), rnd = dice(seed + 1e6), fixed = Object.values(s.locks!).flatMap((k) => ("fixed" in k ? [k.fixed as string] : []));
    if (!Object.keys(s.items).length) continue;
    const onArc = (id: string) => Object.values(s.items).some((i) => "arc" in i && i.arc.includes(id));
    if (shaken) for (const id of Object.keys(s.points)) if (!fixed.includes(id) && !onArc(id)) s.points[id] = s.points[id]!.map((v) => v + 0.4 * (rnd() - 0.5)) as P2;
    const r = await solveSketch(s);
    if (r.status !== "solved") { assert.ok(shaken, `made-up sketch ${seed} holds its own locks: ${r.message}`); continue; }
    for (const x of things(s)) {
      const said = r.loose.includes(x), can = await canMove(r.sketch, r.redundant, x, rnd, said ? 40 : 3);
      if (can) loose++; else held++;
      if (said !== can) wrong.push(`${seed}: ${x} is ${said ? "" : "not "}shown loose and can${can ? "" : "not"} move`);
    }
    assert.equal(r.dof === 0, r.loose.length === 0, `${seed}: ${r.message}`);
  }
  assert.deepEqual(wrong, []);
  assert.ok(loose > 50 && held > 50, `both kinds were tried: ${loose} loose, ${held} held`);
});
