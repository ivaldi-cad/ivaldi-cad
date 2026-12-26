// Step 4.9a: many sketches made by a fixed seed, cut and offset one tool after another. What must always hold is asked the slow and plain way, with
// places along the lines and none of the tools' own arithmetic. With rows E51 and E39, and two hundred items.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkSketch, editShape, lockWords, loopArea, profileOf, Refusal, sketchTools as T, type DrawnSketch, type P2, type SketchLock } from "../src/index.ts";
import { breakAt, extend, trim } from "../src/sketch-edit.ts";
import { offset } from "../src/sketch-offset.ts";
import { solveSketch } from "@gerarden-cad/solver";
import { fixedWork } from "../../solver/test/fixed-work.ts";

/** The same numbers every run, from 0 to 1. */
function seeded(seed: number): () => number {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const far = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Places along an item, its ends with it. */
function along(s: DrawnSketch, id: string, n: number): P2[] {
  const it = s.items[id]!, steps = Array.from({ length: n + 1 }, (_, i) => i / n), P = (p: string) => s.points[p]!;
  if ("line" in it) { const a = P(it.line[0]), b = P(it.line[1]); return steps.map((t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  const c = P("arc" in it ? it.arc[0] : it.circle), a = "arc" in it ? P(it.arc[1]) : [c[0] + it.d / 2, c[1]] as P2, r = far(a, c), t0 = Math.atan2(a[1] - c[1], a[0] - c[0]);
  let turn = 2 * Math.PI;
  if ("arc" in it) { const b = P(it.arc[2]); turn = Math.atan2(b[1] - c[1], b[0] - c[0]) - t0; if (turn <= 0) turn += 2 * Math.PI; }
  return steps.map((t) => [c[0] + r * Math.cos(t0 + turn * t), c[1] + r * Math.sin(t0 + turn * t)]);
}
/** How far a place is from an item, within its ends. */
function off(s: DrawnSketch, id: string, p: P2): number {
  const it = s.items[id]!, P = (x: string) => s.points[x]!;
  if ("line" in it) { const a = P(it.line[0]), b = P(it.line[1]), l2 = far(a, b) ** 2, t = Math.min(1, Math.max(0, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l2)); return far(p, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  const c = P("arc" in it ? it.arc[0] : it.circle);
  if ("circle" in it) return Math.abs(far(p, c) - it.d / 2);
  const [a, b] = [P(it.arc[1]), P(it.arc[2])], turn = (q: P2) => ((Math.atan2(q[1] - c[1], q[0] - c[0]) - Math.atan2(a[1] - c[1], a[0] - c[0])) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
  return turn(p) <= turn(b) ? Math.abs(far(p, c) - far(a, c)) : Math.min(far(p, a), far(p, b));
}
const on = (s: DrawnSketch, ids: string[], p: P2) => ids.some((id) => off(s, id, p) < 1e-5);
const outline = (s: DrawnSketch): number | undefined => { try { const o = profileOf(s).outline; return Math.abs(loopArea(o.outer)); } catch (e) { if (e instanceof Refusal) return undefined; throw e; } };
/** Every lock names something that is there: read from its words' ids, not with the tools. */
const named = (s: DrawnSketch) => Object.values(s.locks!).flatMap((k) => Object.entries(k).filter(([n]) => n !== "value").flatMap(([, v]) => [v].flat() as string[])).filter((x) => !s.points[x] && !s.items[x]);

test("trim, extend and break, one after another on 60 made-up sketches: what stays is where it was, what goes is one piece, and the solver agrees", async (t) => {
  const did = { trim: 0, extend: 0, break: 0, refused: 0, closed: 0, guides: 0, looser: 0 };
  for (let seed = 1; seed <= 60; seed++) {
    const rnd = seeded(seed), at = (): P2 => [Math.round(rnd() * 32) / 4, Math.round(rnd() * 24) / 4];
    let s = T.newSketch("S", "top", [0, 0, 0]);
    for (let i = 0; i < (seed % 3 ? 1 + Math.floor(rnd() * 5) : 1); i++) {
      const [a, b] = [at(), at()], kind = Math.floor(rnd() * 5);
      try { s = [() => T.rectangle(s, a, b), () => T.circle(s, a, b), () => T.line(s, a, b), () => T.slot(s, a, b, 1), () => T.arcThrough(s, a, at(), b)][kind]!().sketch; } catch (e) { if (!(e instanceof Refusal)) throw e; }
    }
    // Some of them sized and pinned: a third of the points where they are, and a size here and there.
    for (const p of Object.keys(s.points)) if (rnd() < 0.3) s = T.addLock(s, { fixed: p }).sketch;
    s = (await solveSketch(s)).sketch;
    for (let step = 0; step < 6; step++) {
      const ids = Object.keys(s.items);
      if (!ids.length) break;
      const id = ids[Math.floor(rnd() * ids.length)]!, spot = along(s, id, 97)[Math.floor(rnd() * 98)]!, name = (["trim", "trim", "extend", "break"] as const)[Math.floor(rnd() * 4)]!, tool = { trim, extend, break: breakAt }[name];
      const was = structuredClone(s), before = await solveSketch(s), what = `seed ${seed}, step ${step}: ${name} ${id} at ${spot}`;
      let m;
      try { m = await editShape(s, (x, guide) => tool(x, spot, id, guide), solveSketch); }
      catch (e) { if (!(e instanceof Refusal)) throw e; did.refused++; assert.deepEqual(s, was, what); assert.doesNotMatch(e.message, /out of place|do not hold/, what); continue; }
      did[name]++;
      assert.deepEqual(s, was, what);
      checkSketch(what, m.sketch as unknown as Record<string, unknown>);
      assert.deepEqual(named(m.sketch), [], `${what}: a lock names something that is gone`);
      const said = await solveSketch(m.sketch);
      if (said.dof! > before.dof!) { did.looser++; assert.ok(s.items[id]!.construction || name === "extend", `${what}: ${said.dof} to go, and it was ${before.dof}`); }
      if (m.guides.length) did.guides++;
      assert.deepEqual([said.status, said.redundant.filter((k) => !before.redundant.includes(k) || !s.locks![k])], ["solved", []], what);
      // Nothing else moved, and each piece lies on the line or circle it came from.
      const [old, now] = [Object.keys(s.items), Object.keys(m.sketch.items)], own = now.filter((x) => (x === id || !old.includes(x)) && (!m.guides.includes(x) || !!s.items[id]!.construction));
      for (const x of old) if (x !== id) for (const p of along(s, x, 12)) assert.ok(off(m.sketch, x, p) < 1e-4, `${what}: ${x} moved`);
      const pieces = own.flatMap((x) => along(m.sketch, x, 24));
      if (name !== "extend") for (const p of pieces) assert.ok(off(s, id, p) < 1e-4, `${what}: a piece lies off ${id}`);
      const lost = along(s, id, 200).filter((p) => !own.some((x) => off(m.sketch, x, p) < 1e-4));
      if (name !== "trim") assert.equal(lost.length, 0, `${what}: some of it is lost`);
      else {
        assert.ok(lost.length === 0 || lost.every((p) => far(p, spot) < 1e3), what);
        assert.ok(own.every((x) => off(m.sketch, x, spot) > 1e-5), `${what}: what was pointed at is still there`);
        // Nothing crosses the piece that went: the others meet it at its two ends at most.
        const others = old.filter((x) => x !== id && !s.items[x]!.construction);
        const inside = "circle" in s.items[id]! ? [] : lost.slice(3, -3), side = (a: P2, b: P2, c: P2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        for (const x of others) {
          const way = along(s, x, 100);
          for (let i = 1; i < inside.length; i++) for (let j = 1; j < way.length; j++) {
            const a = inside[i - 1]!, b = inside[i]!, c = way[j - 1]!, d = way[j]!;
            assert.ok(!(side(a, b, c) * side(a, b, d) < -1e-9 && side(c, d, a) * side(c, d, b) < -1e-9), `${what}: it went on past ${x} at ${a}`);
          }
        }
      }
      // A new end is on something, or is somebody's end: never near it.
      if (name !== "break") for (const p of m.points) { const q: P2 = m.sketch.points[p]!; assert.ok(on(m.sketch, now.filter((x) => !own.includes(x) && !m.guides.includes(x)), q), `${what}: ${p} ends on nothing`); }
      const [a, b] = [outline(s), outline(m.sketch)];
      if (a !== undefined && name === "break") { did.closed++; assert.ok(b !== undefined && Math.abs(a - b) < 1e-4, `${what}: a closed outline of ${a} is ${b}`); }
      s = m.sketch;
    }
  }
  t.diagnostic(JSON.stringify(did));
  assert.ok(did.trim > 60 && did.extend > 10 && did.break > 30 && did.closed > 3, JSON.stringify(did));
});

test("offset 60 made-up closed outlines: the copy is closed, every place on it is as far away as asked and no nearer, and back again gives the first", async (t) => {
  const did = { made: 0, refused: 0, back: 0, lost: 0 };
  for (let seed = 1; seed <= 60; seed++) {
    const rnd = seeded(1000 + seed), n = 3 + Math.floor(rnd() * 6), corners = Array.from({ length: n }, (_, i): P2 => { const r = 2 + rnd() * 3, a = 2 * Math.PI * (i + rnd() * 0.6) / n; return [Number((r * Math.cos(a)).toFixed(3)), Number((r * Math.sin(a)).toFixed(3))]; });
    let s: DrawnSketch = { ...T.newSketch("S", "top", [0, 0, 0]), points: Object.fromEntries(corners.map((p, i) => [`p${i + 1}`, [...p] as [number, number]])), items: Object.fromEntries(corners.map((_, i) => [`l${i + 1}`, { line: [`p${i + 1}`, `p${(i + 1) % n + 1}`] as [string, string] }])) };
    for (let i = 1; i <= n; i++) if (rnd() < 0.4) try { s = T.fillet(s, `p${i}`, 0.2 + rnd() * 0.4).sketch; } catch (e) { if (!(e instanceof Refusal)) throw e; }
    if (outline(s) === undefined) continue; // the corners were drawn over each other
    for (const p of Object.keys(s.points)) s = T.addLock(s, { fixed: p }).sketch;
    const ids = Object.keys(s.items), id = ids[Math.floor(rnd() * ids.length)]!, spot = along(s, id, 2)[1]!, next = along(s, id, 200)[101]!, side = rnd() < 0.5 ? 1 : -1, u = [next[0] - spot[0], next[1] - spot[1]], k = 1e-3 / Math.hypot(...u) * side;
    const toward: P2 = [spot[0] - u[1]! * k, spot[1] + u[0]! * k], d = Number((0.05 + rnd() * 3).toFixed(3)), round = rnd() < 0.5, what = `seed ${seed}: ${id} by ${d}${round ? " round" : ""}, side ${side}`;
    const was = structuredClone(s);
    const go = (by: number) => editShape(s, (x) => offset(x, spot, toward, by, { round, of: id }), solveSketch);
    let m;
    try { m = await go(d); }
    catch (e) {
      if (!(e instanceof Refusal)) throw e;
      did.refused++;
      assert.deepEqual(s, was, what);
      const most = Number(/The most that fits is ([\d.]+)\.$/.exec(e.message)?.[1]);
      if (/None does/.test(e.message)) continue;
      assert.ok(most > 0 && most < d, `${what}: ${e.message}`);
      m = await go(most); // and what is said to fit does
    }
    did.made++;
    if (m.lost.length) did.lost++;
    const by = m.sketch.locks![m.size]!.value!, own = m.items.filter((x) => !m.sketch.items[x]!.construction), alone: DrawnSketch = { ...m.sketch, items: Object.fromEntries(own.map((x) => [x, m.sketch.items[x]!])), locks: {} };
    alone.points = Object.fromEntries(Object.entries(alone.points).filter(([p]) => Object.values(alone.items).some((it) => Object.values(it).flat().includes(p))));
    assert.notEqual(outline(alone), undefined, `${what}: the copy is not one closed outline`);
    for (const x of own) {
      const dists = along(alone, x, 40).map((p) => Math.min(...ids.map((i) => off(s, i, p))));
      assert.ok(dists.every((q) => q > by - 2e-5), `${what}: ${x} comes as near as ${Math.min(...dists)}`);
      if (round) assert.ok(dists.every((q) => q < by + 2e-5), `${what}: ${x} goes as far off as ${Math.max(...dists)}`); // with round corners it is just that far off all the way
    }
    const back = m.sketch, start = own[0]!, mid = along(back, start, 2)[1]!, home = ids.toSorted((a, b) => off(s, a, mid) - off(s, b, mid))[0]!, to = along(s, home, 400).toSorted((a, b) => far(a, mid) - far(b, mid))[0]!;
    if (!m.lost.length && !round) {
      const pinned = Object.keys(alone.points).reduce((x, p) => T.addLock(x, { fixed: p }).sketch, alone);
      const r = await editShape(pinned, (x) => offset(x, mid, to, by, { of: start }), solveSketch).catch((e: Error) => { throw new Error(`${what}, back: ${e.message}`); });
      const got = r.items.filter((x) => !r.sketch.items[x]!.construction);
      for (const i of ids) for (const p of along(s, i, 10)) assert.ok(got.some((x) => off(r.sketch, x, p) < 2e-5), `${what}: back again misses ${i}`);
      did.back++;
    }
  }
  t.diagnostic(JSON.stringify(did));
  assert.ok(did.made > 45 && did.back > 15 && did.refused > 5, JSON.stringify(did));
});

/** An 8 x 4 plate held by 7 locks, with a 1 in slot held by 9 that runs out over its right side, as a bracket is drawn the quick way. */
function slotted(): DrawnSketch {
  let s = T.slot(T.rectangle(T.newSketch("S", "top", [0, 0, 0]), [0, 0], [8, 4]).sketch, [5, 2], [9, 2], 1).sketch;
  for (const k of [{ fixed: "p1" }, { size: "l1", value: 8 }, { size: "l2", value: 4 }, { across: ["p1", "p5"], value: 5 }, { up: ["p1", "p5"], value: 2 }, { horizontal: "l5" }, { size: "a1", value: 0.5 }, { size: "l5", value: 4 }] as SketchLock[]) s = T.addLock(s, k).sketch;
  return s;
}

test("E51: a slotted plate, held all over: each line trimmed, grown and broken in turn, and each lock taken off first, then a corner dragged", async () => {
  const s = slotted(), whole = await solveSketch(s);
  assert.deepEqual([whole.dof, whole.redundant], [0, []]);
  let made = 0;
  for (const off of [undefined, ...Object.keys(s.locks!)]) for (const id of Object.keys(s.items)) for (const tool of [trim, extend, breakAt]) {
    const from = off ? T.removeLock(s, off) : s, was = structuredClone(from), at = along(from, id, 100)[30]!, what = `${tool.name} ${id} without ${off}`;
    let m;
    try { m = await editShape(from, (x, guide) => tool(x, at, id, guide), solveSketch); }
    catch (e) { assert.ok(e instanceof Refusal && tool === extend && /nothing lies ahead/.test(e.message), `${what}: ${(e as Error).message}`); assert.deepEqual(from, was); continue; }
    made++;
    assert.deepEqual(named(m.sketch), [], what);
    // Undo is the sketch it was given, which is as it was, with its locks.
    assert.deepEqual(from, was, what);
    // What is loose is said, and a drag of a corner moves nothing that is not.
    const said = await solveSketch(m.sketch), corner = "p3" in m.sketch.points ? "p3" : "p1", [x, y] = m.sketch.points[corner]!;
    if (!off) assert.ok(said.dof === 0 || said.loose.length > 0, what);
    const pulled = await solveSketch(m.sketch, { drag: { point: corner, to: [x + 0.05, y + 0.05] } });
    assert.equal(pulled.status, "solved", `${what}: ${pulled.message}`);
    for (const [p, q] of Object.entries(pulled.sketch.points)) if (!said.loose.includes(p)) assert.ok(far(q, m.sketch.points[p]!) < 1e-5, `${what}: ${p} moved and was not said to be loose`);
  }
  assert.ok(made > 300, String(made));
});

test("E51, E39: the slot run out over the edge is trimmed to an open slot: one closed area, worked by hand, before and after its sizes change", async () => {
  let s = slotted();
  // The end past the plate, the two side pieces past it, and the edge between them.
  for (const [at, of] of [[[9.5, 2]], [[8.5, 1.5]], [[8.5, 2.5]], [[8, 2]]] as [P2, string?][]) s = (await editShape(s, (x, guide) => trim(x, at, of, guide), solveSketch)).sketch;
  const said = await solveSketch(s);
  assert.deepEqual([said.dof, said.redundant], [0, []], said.message);
  // 8 x 4, less a slot 3 long and 1 high to its middle, less half a circle 1 across.
  assert.ok(Math.abs(outline(s)! - (32 - 3 - Math.PI / 8)) < 1e-6, String(outline(s)));
  const wide = structuredClone(s), set = (words: string, value: number) => { const k = Object.values(wide.locks!).find((x) => lockWords(x) === words); assert.ok(k, `${words}: ${Object.values(wide.locks!).map(lockWords).join("; ")}`); k.value = value; };
  set("l1 is 8", 10); set("a1 is 0.5", 0.75);
  const r = await solveSketch(wide);
  assert.equal(r.message, "Fully sized.");
  assert.ok(Math.abs(outline(r.sketch)! - (40 - 5 * 1.5 - Math.PI * 0.75 ** 2 / 2)) < 1e-6, String(outline(r.sketch)));
});

test("E39: a rectangle crossed by a circle, and two arcs over each other: each part is a closed outline once the rest is trimmed", async () => {
  // 4 x 2 with a circle 2 across about its top right corner: the plate without the quarter, and with the three quarters.
  const base = T.circle(T.rectangle(T.newSketch("S", "top", [0, 0, 0]), [0, 0], [4, 2]).sketch, [4, 2], [5, 2]).sketch, all = async (s: DrawnSketch, ...at: P2[]) => { for (const p of at) s = (await editShape(s, (x, guide) => trim(x, p, undefined, guide), solveSketch)).sketch; return s; };
  assert.ok(Math.abs(outline(await all(base, [4.7071068, 2.7071068], [4, 1.5], [3.5, 2]))! - (8 - Math.PI / 4)) < 1e-6);
  assert.ok(Math.abs(outline(await all(base, [3.2928932, 1.2928932], [4, 1.5], [3.5, 2]))! - (8 + 3 * Math.PI / 4)) < 1e-6);
});

test("two hundred items: each tool stays quick", async (t) => {
  // 190 upright lines, fixed, over a long level one, and a plate round them.
  const points: DrawnSketch["points"] = { p1: [0, 0], p2: [200, 0] }, items: DrawnSketch["items"] = { l1: { line: ["p1", "p2"] } };
  for (let i = 1; i <= 195; i++) { points[`p${2 * i + 1}`] = [i, -1]; points[`p${2 * i + 2}`] = [i, 1]; items[`l${i + 1}`] = { line: [`p${2 * i + 1}`, `p${2 * i + 2}`] }; }
  const s = T.rectangle({ ...T.newSketch("S", "top", [0, 0, 0]), points, items }, [-10, -10], [210, 10]).sketch;
  assert.equal(Object.keys(s.items).length, 200);
  const spent = (what: () => unknown) => { const from = performance.now(); what(); return performance.now() - from; }; // the processor's own clock ticks too slowly on Windows to see these
  for (const [name, f] of Object.entries({ trim: () => trim(s, [100.5, 0]), extend: () => extend(s, [199.5, 0]), break: () => breakAt(s, [100.4, 0]), offset: () => offset(s, [100, -10], [100, -5], 1), "offset that does not fit": () => assert.throws(() => offset(s, [100, -10], [100, -5], 30), Refusal) })) {
    let least = Infinity;
    for (let i = 0; i < 5; i++) { const work = spent(fixedWork); least = Math.min(least, spent(f) / work); }
    t.diagnostic(`${name}: ${least.toFixed(2)} fixed works`);
    assert.ok(least < 3, `${name} took ${least.toFixed(1)} fixed works`);
  }
});
