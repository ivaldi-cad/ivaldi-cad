// The explode against docs/explode-rules.md, as far as step 10.2a goes: one speed (X03), straight (part of X02), an even gap
// (part of X04) and nothing through anything (part of X05). Every template, more than one size of each, with the parts the
// app shows, in their real shapes (geom's convex pieces: a tube is its four walls), never the boxes the plan works with.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { SCHEMA, TEMPLATES } from "@gerarden-cad/core";
import { cross, type Vec3 } from "@gerarden-cad/core/part";
import { boxPiece, dot, isSolid, pieces, vertices, PENETRATION_IN, type Piece } from "@gerarden-cad/geom";
import { CLIENT_A } from "../../core/test/client-a-cabinets.ts";
import { CLIENT_B_ISLAND, CLIENT_B_UPPER } from "../../core/test/client-b-kitchen.ts";
import { designs } from "../../server/src/server.ts";
import { buildModel } from "../src/model.ts";
import { boxOf, explodeAt, planExplode, type Box3, type Item, type Plan, type Vec } from "../src/explode.ts";

/** The slider's own 101 values. */
const POINTS = Array.from({ length: 101 }, (_, i) => i / 100);

// ---- The checker: when do two real shapes go into each other, one sliding straight past the other? Worked out for the whole
// way between two slider points, not only at them: a sheet 1/16 thick is past another between two points of a long run.

interface Hull { pts: Vec3[]; faces: Vec3[]; edges: Vec3[]; box: Box3 }
interface Shape { id: string; name: string; assembly: string; box: Box3; hulls: Hull[] }

/** Unit directions, each once (one way or the other is the same axis). */
const directions = (vs: Vec3[]): Vec3[] => vs.map((v): Vec3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; })
  .filter((v, i, all) => v.every(Number.isFinite) && all.findIndex((w) => Math.abs(dot(v, w)) > 1 - 1e-7) === i);
function hull({ poly }: Piece): Hull {
  const pts = vertices(poly), box = boxOf(pts.flat());
  const edges = poly.faces.flatMap((f) => f.pts.map((p, i): Vec3 => { const q = f.pts[(i + 1) % f.pts.length]!; return [q[0] - p[0], q[1] - p[1], q[2] - p[2]]; }));
  return { pts, box, faces: directions(poly.faces.map((f) => f.n)), edges: directions(edges.filter((e) => Math.hypot(...e) > 1e-9)) };
}
const shape = (id: string, name: string, assembly: string, ps: Piece[]): Shape => {
  const hulls = ps.map(hull);
  return { id, name, assembly, hulls, box: boxOf(hulls.flatMap((h) => [...h.box])) };
};
const span = (h: Hull, ax: Vec3): [number, number] => { let lo = Infinity, hi = -Infinity; for (const p of h.pts) { const d = dot(p, ax); if (d < lo) lo = d; if (d > hi) hi = d; } return [lo, hi]; };

/**
 * a starts `at` from its own place and goes `go`: the first share of the way at which it is in b by more than e along every
 * axis, or null. Exact for convex shapes on a straight way. `still`: they are kept apart along an axis square to the way.
 */
function enters(a: Hull, b: Hull, at: Vec, go: Vec, e: number): { first: number | null; still: boolean } {
  let from = 0, to = 1;
  const axes = directions([[1, 0, 0], [0, 1, 0], [0, 0, 1], ...a.faces, ...b.faces, ...a.edges.flatMap((x) => b.edges.map((y) => cross(x, y)).filter((c) => Math.hypot(...c) > 1e-7))]);
  for (const ax of axes) {
    const [al, ah] = span(a, ax), [bl, bh] = span(b, ax), o = dot(at, ax), w = dot(go, ax);
    const lo = bl - ah - o + e, hi = bh - al - o - e;
    if (Math.abs(w) < 1e-9) { if (lo >= 0 || hi <= 0) return { first: null, still: true }; }
    else { from = Math.max(from, Math.min(lo / w, hi / w)); to = Math.min(to, Math.max(lo / w, hi / w)); }
  }
  return { first: from < to ? from : null, still: false };
}
const passes = (a: Box3, b: Box3, at: Vec, go: Vec) => [0, 1, 2].every((k) =>
  a[k]! + at[k]! + Math.min(0, go[k]!) < b[k + 3]! + PENETRATION_IN && b[k]! - PENETRATION_IN < a[k + 3]! + at[k]! + Math.max(0, go[k]!));

/** Worst last. */
const HOW = ["slides flush past", "runs up against", "goes into"] as const;
type Meet = { how: (typeof HOW)[number]; a: Shape; b: Shape; f: number; way: Vec };
/**
 * Every pair of parts that go into each other by more than 0.002 on the way (geom's PENETRATION_IN), and every pair that were
 * clear of each other together and come nearer than that: sliding along a face, or run up against it. One line per pair.
 * Stops in a row that keep the pair going the same way are one straight way.
 */
function meets(shapes: Shape[], at: (id: string, f: number) => Vec, stops: number[]): Meet[] {
  const out: Meet[] = [];
  const places = new Map(shapes.map((s) => [s.id, stops.map((f) => at(s.id, f))])), less = (p: Vec, q: Vec): Vec => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
  const onward = (u: Vec, v: Vec) => Math.hypot(...cross(u, v)) < 1e-9 && (dot(u, v) > 0 || (Math.hypot(...u) < 1e-9 && Math.hypot(...v) < 1e-9));
  for (let i = 0; i < shapes.length; i++) for (let j = i + 1; j < shapes.length; j++) {
    const a = shapes[i]!, b = shapes[j]!, pa = places.get(a.id)!, pb = places.get(b.id)!, O: Vec = [0, 0, 0];
    const near = (o: Vec, go: Vec) => passes(a.box, b.box, o, go) ? a.hulls.flatMap((x) => b.hulls.filter((y) => passes(x.box, y.box, o, go)).map((y) => [x, y] as const)) : [];
    let joined: boolean | undefined, found: Meet | undefined;
    const r = stops.map((_, n) => less(pa[n]!, pb[n]!));
    const turns = stops.flatMap((_, n) => n > 0 && n < stops.length - 1 && onward(less(r[n]!, r[n - 1]!), less(r[n + 1]!, r[n]!)) ? [] : [n]);
    for (let t = 1; t < turns.length && found?.how !== "goes into"; t++) {
      const from = stops[turns[t - 1]!]!, to = stops[turns[t]!]!, o = r[turns[t - 1]!]!, go = less(r[turns[t]!]!, o);
      if (go.every((x) => Math.abs(x) < 1e-9)) continue;
      for (const [x, y] of near(o, go)) {
        joined ??= near(O, O).some(([p, q]) => enters(p, q, O, O, -PENETRATION_IN).first !== null);
        const into = enters(x, y, o, go, PENETRATION_IN);
        const touch = into.first === null && !joined ? enters(x, y, o, go, -PENETRATION_IN).first : null;
        const first = into.first ?? touch;
        if (first === null) continue;
        const how = into.first !== null ? "goes into" : into.still ? "slides flush past" : "runs up against";
        if (how === "runs up against" && first === 0) continue; // side by side since the way before, and only coming apart now
        const f = from + first * (to - from), worse = found ? HOW.indexOf(how) - HOW.indexOf(found.how) : 1;
        if (worse > 0 || (worse === 0 && f < found!.f)) found = { how, a, b, f, way: go };
      }
    }
    if (found) out.push(found);
  }
  return out;
}

test("the checker itself: a planted crossing is caught between two slider points, a tube drawn off a bar inside it and a flush slide are not", () => {
  const box = (...b: [number, number, number, number, number, number]) => boxPiece(b);
  const go = (v: Vec) => (id: string, f: number): Vec => id === "a" ? [v[0] * f, v[1] * f, v[2] * f] : [0, 0, 0];
  const how = (a: Piece[], b: Piece[], v: Vec) => meets([shape("a", "a", "A", a), shape("b", "b", "B", b)], go(v), [0, 1]).map((m) => m.how);
  const sheet = [box(0, 10, 0, 10, 0, 0.06)], above = [box(2, 8, 2, 8, 5, 5.06)];
  assert.deepEqual(how(sheet, above, [0, 0, 20]), ["goes into"], "past it by the next point");
  assert.deepEqual(how(sheet, above, [0, 0, 4.94]), ["runs up against"]);
  assert.deepEqual(how(sheet, [box(10, 12, 0, 10, 5, 6)], [0, 0, 20]), ["slides flush past"]);
  assert.deepEqual(how(sheet, [box(10.01, 12, 0, 10, 5, 6)], [0, 0, 20]), []);
  // A bar in a tube: inside its box all along. Off its end it is clear, out through its wall it is not.
  const tube = [box(0, 1, 0, 9, 0, 0.1), box(0, 1, 0, 9, 0.9, 1), box(0, 0.1, 0, 9, 0.1, 0.9), box(0.9, 1, 0, 9, 0.1, 0.9)], bar = [box(0.2, 0.8, 0, 9, 0.2, 0.8)];
  assert.deepEqual(how(tube, bar, [0, 20, 0]), []);
  assert.deepEqual(how(tube, bar, [0, 0, 20]), ["goes into"]);
});

// ---- Every template, at more than one size.

const more = (name: string, template: string, params: Record<string, unknown>, overrides: { part: string; move: Vec; why: string }[] = []) =>
  ({ name, design: { schema: SCHEMA, customer: "House template", job: "Sample", item: name, version: "v1", qty: 1, template, params, overrides } as unknown });
const file = (f: string) => ({ name: f, design: JSON.parse(fs.readFileSync(new URL(`../../core/test/old-files/${f}`, import.meta.url), "utf8")) as unknown });
// The review of step 10.2a (24 Dec 2026): two small consoles that broke a rule.
const NARROW = { W: 17.219, D: 8.28125, side_panels: "hrpo", back: "open" };
const IN_TUBE = "Console, a door plank moved into the front left leg", TALL = "Console with a wall unit 209 high";
const ALL = [
  ...designs(),
  ...["bed.picket@1", "bed.platform@1"].map((t) => more(`${t} cal-king`, t, { size: "cal-king", finish: "black-matte" })),
  ...Object.entries(CLIENT_A).map(([k, p]) => more(`cabinet, ${k}`, "case.cabinet@1", p)),
  more("cabinet, upper", "case.cabinet@1", CLIENT_B_UPPER), more("cabinet, island", "case.cabinet@1", CLIENT_B_ISLAND),
  ...["8ft", "12ft"].map((size) => more(`Conference table, ${size}`, "table.conference@1", { size, finish: "black-matte" })),
  more("Coffee table, 60 x 30 x 16", "table.leg@1", { kind: "coffee", L: 60, D: 30, H: 16 }),
  // Drawn parts beside a template's, a console, a bar and a sofa table of other sizes, and two designs drawn from scratch.
  ...["10-picket-bed-moved-part-and-notes", "12-console", "14-bar", "16-leg-table", "7-plate-cutouts-shape-and-wood", "8-members-every-cut-turn-and-stock"].map((f) => file(`${f}.json`)),
  more(IN_TUBE, "case.console@1", { ...NARROW, H: 17.25, bays: [{ w: 7.219, door: { hinge: "L" } }] }, [{ part: "door.1.box1.plank.1", move: [-3.28975, -0.015, -1.81], why: "a plank inside a tube's box" }]),
  more(TALL, "case.console@1", { ...NARROW, H: 11.28125, bays: [{ w: 7.219 }], wall_unit: { d: 8.28125, h: 209.21875, mid: 205.09375, crown: "none", bays: [{ w: 7.219, door: { hinge: "L" } }] } }),
].map(({ name, design }) => {
  const m = buildModel(design);
  const items: Item[] = m.shown.map((s) => ({ id: s.mesh.id, assembly: s.assembly, box: boxOf(s.mesh.positions), walls: s.walls }));
  return { name, template: (design as { template: string }).template, m, items, plan: planExplode(items, m.side) };
});
type One = (typeof ALL)[number];
const at = (plan: Plan, id: string, f: number) => explodeAt(plan.moves.get(id), f);
const far = (v: Vec) => Math.hypot(...v);
const byAssembly = ({ items }: One) => { const out = new Map<string, Item[]>(); for (const i of items) out.set(i.assembly, [...(out.get(i.assembly) ?? []), i]); return out; };

test("every template is here at more than one size", () => {
  for (const id of Object.keys(TEMPLATES)) assert.ok(new Set(ALL.filter((x) => x.template === id).map((x) => String(boxOf(x.items.flatMap((i) => [...i.box]))))).size > 1, id);
});

for (const x of ALL) {
  const { name, plan, items, m } = x;

  test(`X03: ${name}: everything on the move goes at one speed, there and back, and no move or run is too short or too long`, () => {
    const steps = items.map((i) => ({ id: i.id, p: POINTS.map((f) => at(plan, i.id, f)) }));
    const whole: number[] = [];
    for (const { id, p } of steps) {
      assert.deepEqual(p[0], [0, 0, 0], "together at 0");
      assert.deepEqual([...POINTS].reverse().map((f) => at(plan, id, f)), [...p].reverse(), "Assemble is Explode read backward");
      for (let n = 1; n < p.length; n++) {
        const d = far(p[n]!.map((v, k) => v - p[n - 1]![k]!) as Vec);
        // On the move the whole way between the two points: not still at rest at the first, nor there yet at the second.
        if (d > 1e-9 && far(p[n - 1]!) > 1e-9 && far(p[n]!) < far(p[100]!) - 1e-9) whole.push(d);
      }
    }
    if (!plan.order.length) { assert.equal(plan.ms, 0); return; }
    const run = Math.max(...whole) * 100;
    assert.ok(Math.min(...whole) * 100 > run - 1e-6, `${Math.min(...whole) * 100} to ${run} inches along the slider`);
    // Over 12 seconds only when the shortest move would else be over in under a quarter of a second.
    const quickest = Math.min(...steps.map(({ p }) => far(p[100]!)).filter((d) => d > 0)) / run * plan.ms;
    assert.ok(quickest >= 250 - 1e-6 && (plan.ms <= 12000 || quickest < 250 + 1e-6), `${plan.ms} ms, the shortest move ${quickest} ms`);
  });

  test(`${name}: one straight way out for each part, an assembly stays together or parts to the sides, the same part the same gap (part of X02 and X04)`, () => {
    for (const { id } of items) assert.ok(new Set(POINTS.flatMap((f) => at(plan, id, f).flatMap((v, k) => Math.abs(v) > 1e-9 ? [k * Math.sign(v) + Math.sign(v)] : []))).size <= 1, id);
    const [mid] = [boxOf(items.flatMap((i) => [...i.box]))].map((b) => (b[0] + b[3]) / 2);
    for (const [assembly, its] of byAssembly(x)) {
      const end = its.map((i) => at(plan, i.id, 1));
      if (end.every((v) => String(v) === String(end[0]))) continue;
      const gaps: number[] = [], went = new Map<string, number>();
      for (const s of [-1, 1]) {
        // Out from the middle: each layer's inner and outer face, where they end up.
        const side = its.flatMap((i, n) => (i.box[0] + i.box[3] < 2 * mid! ? -1 : 1) === s ? [{ i, v: end[n]!, in: s < 0 ? -i.box[3] - end[n]![0] : i.box[0] + end[n]![0], out: s < 0 ? -i.box[0] - end[n]![0] : i.box[3] + end[n]![0] }] : []);
        for (const { i, v } of side) {
          assert.ok(v[0] * s > 0 && v[1] === 0 && v[2] === 0, `${assembly} parts to the sides: ${v}`);
          const kind = `${m.parts.find((p) => p.id === i.id)!.stock} ${[0, 1, 2].map((k) => (i.box[k + 3]! - i.box[k]!).toFixed(3))}`;
          assert.ok(Math.abs((went.get(kind) ?? Math.abs(v[0])) - Math.abs(v[0])) < 1e-9, `${assembly}: ${kind} went ${went.get(kind)} and ${v[0]}`);
          went.set(kind, Math.abs(v[0]));
        }
        const layers = [...new Set(side.map((q) => q.v[0]))].map((to) => side.filter((q) => q.v[0] === to)).map((q) => ({ in: Math.min(...q.map((r) => r.in)), out: Math.max(...q.map((r) => r.out)) })).sort((p, q) => p.in - q.in);
        for (let n = 1; n < layers.length; n++) gaps.push(layers[n]!.in - layers[n - 1]!.out);
      }
      assert.ok(gaps.every((g) => g >= 3 - 1e-9 && Math.abs(g - gaps[0]!) < 1e-6), `${assembly}: gaps ${gaps}`);
    }
  });

  test(`${name}: no part goes into another on the way, there or back (part of X05)`, (t) => {
    const shapes = m.parts.filter(isSolid).map((p) => shape(p.id, p.name, p.assembly, pieces(p)));
    // Between two stops every part goes straight, so the way between them is looked at whole; back is the same way.
    const stops = [...new Set([...POINTS, ...[...plan.moves.values()].flat().flatMap((v) => [v.a, v.b])])].sort((a, b) => a - b);
    const found = meets(shapes, (id, f) => at(plan, id, f), stops), say = (q: Meet) => `[${q.a.assembly}] ${q.a.name} ${q.how} [${q.b.assembly}] ${q.b.name} at ${q.f.toFixed(3)}`;
    // Allowed, and counted for step 10.2b to judge from the joints: two flat faces passing with no gap. Only the count: a line
    // for each took a job's output past 64 KB, and its RESULT line was lost.
    const bad = found.filter((q) => q.how !== "slides flush past");
    if (found.length > bad.length) t.diagnostic(`flush slides: ${found.length - bad.length}`);
    assert.deepEqual(bad.map(say), []);
  });
}

test("a part that starts clear inside a tube's box never goes through the tube's wall, there or back", () => {
  const { m, plan } = ALL.find((x) => x.name === IN_TUBE)!, shapes = m.parts.filter(isSolid).map((p) => shape(p.id, p.name, p.assembly, pieces(p)));
  const stops = [...new Set([...POINTS, ...[...plan.moves.values()].flatMap((v) => [v.a, v.b])])].sort((a, b) => a - b);
  assert.deepEqual(([["Explode", (f) => f], ["Assemble", (f) => 1 - f]] as [string, (f: number) => number][]).flatMap(([way, share]) =>
    meets(shapes, (id, f) => at(plan, id, share(f)), stops.map(share).sort((a, b) => a - b)).filter((q) => q.how === "goes into").map((q) => `${way}: ${q.a.name} into ${q.b.name} at ${q.f.toFixed(3)}`)), []);
});

test("no move is over in under a quarter of a second, there or back, even when that takes the run past 12 seconds", () => {
  const { items, plan } = ALL.find((x) => x.name === TALL)!;
  assert.deepEqual(([["Explode", (f) => f], ["Assemble", (f) => 1 - f]] as [string, (f: number) => number][]).flatMap(([way, share]) => items.flatMap(({ id }) => {
    // How long it is on the move: how far it goes, at the most it goes between two of the slider's 101 points.
    const p = POINTS.map((f) => at(plan, id, share(f))), quick = Math.max(...p.slice(1).map((v, n) => far(v.map((c, k) => c - p[n]![k]!) as Vec))) * 100;
    const ms = quick ? (far(p[0]!) + far(p[100]!)) / quick * plan.ms : Infinity;
    return ms < 250 - 1e-6 ? [`${way}: ${id} in ${ms.toFixed(1)} ms`] : [];
  })), []);
});

test("the top comes off first and goes up; a console's doors go out the front, a bed's headboard back", () => {
  const one = (re: RegExp) => ALL.find((x) => re.test(x.name))!;
  const end = (x: One, assembly: string) => at(x.plan, x.items.find((i) => i.assembly === assembly)!.id, 1);
  const con = one(/\(console\)/), bed = ALL[0]!;
  assert.equal(con.plan.order[0], "Top");
  assert.ok(end(con, "Top")[2] > 0);
  assert.ok(end(con, "Doors")[1] < 0, "doors out the front (Y below 0)");
  assert.deepEqual(end(con, "Frame"), [0, 0, 0]);
  assert.ok(end(bed, "Headboard")[1] < 0 && end(bed, "Footboard")[1] > 0 && end(bed, "Slats and Spine")[2] > 0);
  assert.equal(bed.plan.order[0], "Slats and Spine");
});

test("side panels come out in layers: faces level but for a rounding hair are one layer, and a thin part inside never overtakes", () => {
  const sides = (id: string, x0: number, x1: number): Item[] => [{ id: `${id}L`, assembly: "Side Panels", box: [x0, 0, 0, x1, 9, 9] }, { id: `${id}R`, assembly: "Side Panels", box: [60 - x1, 0, 0, 60 - x0, 9, 9] }];
  const plan = planExplode([...sides("angle", 2, 3), ...sides("hair", 2 + 1e-9, 3), ...sides("plank", 2.125, 2.875), ...sides("strap", 2.875, 3)], "front");
  const went = (id: string) => at(plan, id, 1)[0], g = 0.08 * 56;
  assert.deepEqual([went("hairL"), went("hairR")], [went("angleL"), went("angleR")]);
  // The strap past its own 1/8, the plank a gap outside it, the angle a gap outside the plank, whose face it stood 7/8 behind.
  for (const [id, far] of [["strap", 0.125 + g], ["plank", 0.125 + 2 * g], ["angle", 1 + 3 * g]] as const) {
    assert.ok(Math.abs(went(`${id}L`) + far) < 1e-6 && Math.abs(went(`${id}R`) - far) < 1e-6, `${id}: ${went(`${id}L`)}, ${went(`${id}R`)}, not ${far}`);
  }
});

test("an assembly with something in its way stays put, whatever it is called, and the rest still comes off round it", () => {
  const frame: Item = { id: "f", assembly: "Frame", box: [0, 0, 0, 40, 20, 30] }, top: Item = { id: "t", assembly: "Top", box: [0, 0, 30, 40, 20, 31] };
  const door: Item = { id: "d", assembly: "Doors", box: [5, -1, 5, 35, 0, 25] }, over: Item = { id: "o", assembly: "Drawn", box: [10, 10, 33, 12, 12, 40] };
  assert.deepEqual(planExplode([frame, top, door], "front").order, ["Top", "Doors"]);
  const held = planExplode([frame, top, door, over], "front");
  assert.deepEqual([held.order, held.held], [["Doors"], ["Top"]]);
  assert.deepEqual([0, 0.5, 1].map((f) => at(held, "t", f)), [[0, 0, 0], [0, 0, 0], [0, 0, 0]]);
  // Nothing moves at all: no run, and the slider still answers.
  const none = planExplode([frame], "front");
  assert.deepEqual([none.order, none.held, none.ms, at(none, "f", 1)], [[], [], 0, [0, 0, 0]]);
  const shut = planExplode([frame, top, over], "front");
  assert.deepEqual([shut.moves.size, shut.held], [0, ["Top"]]);
  assert.deepEqual(planExplode([], "back").order, []);
});
