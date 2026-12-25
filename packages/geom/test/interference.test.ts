// Interference and the connection graph on the four beds, and proof that
// both checks catch a fault: parts are moved on purpose and must be caught.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { bedPlatform, buildDesign, OUTLINES, SCHEMA, worldBox, type Part } from "@gerarden-cad/core";
import { analyse, boxPoly, clip, clipAll, contact, forgetPairs, isSolid, overlap, pieces, planesOf, triangulate, volume, width, OVERLAP_IN3, PENETRATION_IN, TOUCH_IN, type P2, type Piece } from "../src/index.ts";

const GOLDENS = path.resolve(import.meta.dirname, "../../../fixtures/beds");
const picket = (f: string) => () => buildDesign(JSON.parse(fs.readFileSync(path.join(GOLDENS, f), "utf8"))).parts;
const BEDS: [string, () => Part[]][] = [
  ["picket king (Codey v1 r2)", picket("king.design.json")],
  ["picket queen (Codey v1 r2)", picket("queen.design.json")],
  ["platform king", () => bedPlatform.build({ size: "king", finish: "black-matte" }).parts],
  ["platform queen", () => bedPlatform.build({ size: "queen", finish: "gold-satin" }).parts],
];

const piece = (b: number[]): Piece => { const poly = boxPoly(b); return { poly, planes: planesOf(poly) }; };

/** Moves the part with this role; returns the parts and the moved part's id. */
function moved(parts: Part[], role: string, by: [number, number, number]): { parts: Part[]; id: string } {
  const p = parts.find((x) => x.role === role);
  assert.ok(p && p.shape !== "item", `no part with role ${role}`);
  const o = p.place.o;
  p.place = { ...p.place, o: [o[0] + by[0], o[1] + by[1], o[2] + by[2]] };
  return { parts, id: p.id };
}

test("limits are the brief's numbers (HANDOFF 4.3)", () => {
  assert.equal(OVERLAP_IN3, 0.001);
  assert.equal(PENETRATION_IN, 0.002);
  assert.equal(TOUCH_IN, 0.002);
});

test("overlap of two boxes is exact; touching boxes share nothing; a box on a box bears", () => {
  const a = piece([0, 2, 0, 2, 0, 2]);
  const o = overlap(a, piece([1.5, 3, 0.5, 1, 0, 2]));
  assert.ok(Math.abs(o.volume - 0.5 * 0.5 * 2) < 1e-12);
  assert.ok(Math.abs(o.depth - 0.5) < 1e-12);
  assert.deepEqual(overlap(a, piece([2, 3, 0, 2, 0, 2])), { volume: 0, depth: 0 });
  assert.equal(contact(a, piece([2, 3, 0, 2, 0, 2])), "touch");
  assert.equal(contact(piece([0, 2, 0, 2, 2, 3]), a), "bears");
  assert.equal(contact(a, piece([2.01, 3, 0, 2, 0, 2])), "none");
});

for (const [name, parts] of BEDS) {
  test(`${name}: no two parts overlap, and nothing floats`, () => {
    const ps = parts();
    const r = analyse(ps);
    const nm = (id: string) => ps.find((p) => p.id === id)!.name;
    assert.deepEqual(r.clashes.map((c) => `${nm(c.a)} x ${nm(c.b)}: ${c.volume} in3, ${c.depth}"`), []);
    assert.equal(r.islands.length, 1, `islands: ${r.islands.slice(1).map((i) => i.map(nm).join(" | ")).join(" / ")}`);
    assert.ok(r.joints.length > ps.length, "every part touches at least one other");
  });
}

test("caught: a leg moved 0.05 into the rails", () => {
  const m = moved(BEDS[2]![1](), "headboard.leg.L", [0.05, 0, 0]);
  const r = analyse(m.parts);
  assert.ok(r.clashes.length >= 3);
  assert.ok(r.clashes.every((c) => c.a === m.id || c.b === m.id));
  assert.ok(r.clashes.some((c) => Math.abs(c.depth - 0.05) < 1e-9));
});

test("caught: a walnut panel pushed 0.01 into its angle flange", () => {
  const m = moved(BEDS[2]![1](), "headboard.panel.L", [0, 0.01, 0]);
  const r = analyse(m.parts);
  assert.equal(r.clashes.filter((c) => c.b === m.id || c.a === m.id).length, 4);
});

test("caught: a slat lifted 1/2 off its ledgers floats, though its ends still touch the side rails", () => {
  const m = moved(BEDS[2]![1](), "slat.1", [0, 0, 0.5]);
  const r = analyse(m.parts);
  assert.equal(r.clashes.length, 0);
  assert.deepEqual(r.islands.slice(1), [[m.id]]);
});

test("caught: a picket moved 3 out behind its headboard floats", () => {
  const m = moved(BEDS[0]![1](), "headboard.picket.1", [0, -3, 0]);
  const r = analyse(m.parts);
  assert.deepEqual(r.islands.slice(1), [[m.id]]);
});

test("not caught: a 0.001 shift that only touches, within the 0.002 touch band, along a face", () => {
  const r = analyse(moved(BEDS[2]![1](), "side-rail.L", [0, 0, 0.001]).parts);
  assert.equal(r.clashes.length, 0);
  assert.equal(r.islands.length, 1);
});

test("the pieces left out as far apart change nothing (step 2.11): every pair of parts meets as when each of its pieces is cut by every plane", () => {
  const cut = (a: Piece, b: Piece, by: number) => b.planes.reduce((p, { n, d }) => (p.faces.length ? clip(p, { n, d: d + by }) : p), a.poly);
  let touchThenBears = 0;
  // A slat on the flat leg of an angle, its edge against the upright one, which is that angle's first piece: they meet, and only then bear.
  const onAngle = () => {
    const bed = BEDS[2]![1](), angle = bed.find((p) => p.shape === "linear" && p.stock === "angle 1x1x1/8"), slat = bed.find((p) => p.role === "slat.1");
    assert.ok(angle?.shape === "linear" && slat?.shape === "board");
    return [{ ...angle, length: 6, place: { o: [0, 0, 0], x: [1, 0, 0], y: [0, 0, 1] } }, { ...slat, length: 4, place: { o: [1, -0.125 - (worldBox(slat)[3] - worldBox(slat)[2]), 0.125], x: [1, 0, 0], y: [0, 1, 0] } }] as Part[];
  };
  for (const [name, parts] of [...BEDS, ["a slat in an angle", onAngle] as const]) for (const by of [[0, 0, 0], [0.001, 0, 0.0015], [0, 0.0025, 0], [0.3, 0.2, -0.1]] as const) {
    const ps = moved(parts(), "slat.1", [...by]).parts.filter(isSolid), all = ps.map(pieces), joints: object[] = [], clashes: string[] = [];
    for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
      let touch = false, bears = false, vol = 0, depth = 0;
      for (const a of all[i]!) for (const b of all[j]!) {
        const o = cut(a, b, 0), slab = cut(a, b, TOUCH_IN);
        if (o.faces.length >= 4 && volume(o) > 0) { vol += volume(o); depth = Math.max(depth, Math.min(...[...a.planes, ...b.planes].map((p) => width(o, p.n)))); }
        if (slab.faces.length < 4) continue;
        const level = width(slab, [0, 0, 1]) <= 2 * TOUCH_IN + 1e-9 && width(slab, [1, 0, 0]) > 2 * TOUCH_IN && width(slab, [0, 1, 0]) > 2 * TOUCH_IN;
        if (level && touch && !bears) touchThenBears++;
        touch = true; bears ||= level;
      }
      if (touch) joints.push({ a: ps[i]!.id, b: ps[j]!.id, bears });
      if (vol > OVERLAP_IN3 || depth > PENETRATION_IN) clashes.push(`${ps[i]!.id} ${ps[j]!.id} ${vol.toFixed(9)} ${depth.toFixed(9)}`);
    }
    forgetPairs();
    const r = analyse(ps);
    assert.deepEqual(r.joints, joints, `${name} ${by.join()}`);
    assert.deepEqual(r.clashes.map((c) => `${c.a} ${c.b} ${c.volume.toFixed(9)} ${c.depth.toFixed(9)}`), clashes, `${name} ${by.join()}`);
  }
  assert.ok(touchThenBears, "some parts meet side by side first and bear after");
});

test("a board far out on an angle turned by a hair still bears on it, so it does not read as floating", () => {
  const bed = BEDS[2]![1](), angle = bed.find((p) => p.shape === "linear" && p.stock === "angle 1x1x1/8"), slat = bed.find((p) => p.role === "slat.1");
  assert.ok(angle?.shape === "linear" && slat?.shape === "board");
  const wide = worldBox(slat)[3] - worldBox(slat)[2];
  let farBears = 0;
  // The slat lies beside the upright leg, that angle's first piece, and laps the end of the flat one by a hair over the 0.004 that counts as bearing.
  for (const far of [0, 900, 9000]) for (const turn of [0, -8e-10, 8e-10, 1e-7]) for (const over of [0.004003, 0.0041]) {
    const ps = [{ ...slat, length: 2, place: { o: [far + 0.125, over - 0.002 - wide, 0.125], x: [1, 0, 0], y: [0, 1, 0] } },
      { ...angle, length: 6, ends: [{ angle: 90 }, { angle: 90 }], place: { o: [far, 0, 0], x: [turn, 1, 0], y: [0, 0, 1] } }] as Part[];
    const all = ps.filter(isSolid).map(pieces), bears = all[0]!.some((a) => all[1]!.some((b) => contact(a, b) === "bears"));
    forgetPairs();
    const r = analyse(ps);
    assert.equal(r.joints.some((j) => j.bears), bears, `${far} ${turn} ${over}`);
    assert.equal(r.islands.length, bears ? 1 : 2);
    if (far && turn && bears) farBears++;
  }
  assert.ok(farBears > 4, "it does bear there");
});

test("two square parts meet as their pieces, really cut, say: the short way for boxes is the same answer (step 2.12)", () => {
  const slat = BEDS[2]![1]().find((p) => p.role === "slat.1");
  assert.ok(slat?.shape === "board");
  const [, , y0, y1, z0, z1] = worldBox(slat), wide = y1 - y0, thick = z1 - z0, hair = [0, 1e-10, -1e-10, 1e-7, -1e-7, 0.001], seen = new Set<string>();
  const at = (o: [number, number, number]): Part => ({ ...slat, length: 6, place: { o, x: [1, 0, 0], y: [0, 1, 0] } });
  // One on the other or beside it, at the ends of the touch gap and of the lap that counts as bearing, give or take a hair.
  for (const far of [0, 1000]) for (const up of [0, TOUCH_IN, thick, thick + TOUCH_IN]) for (const lap of [0, TOUCH_IN, 1]) for (const a of hair) for (const b of hair) {
    const ps = [at([far, far, 0]), { ...at([far + 1, far + wide - lap + a, up + b]), id: "other" }];
    const [p, q] = ps.filter(isSolid).map((x) => pieces(x)[0]!) as [Piece, Piece], k = contact(p, q);
    forgetPairs();
    assert.deepEqual(analyse(ps).joints.map((j) => j.bears), k === "none" ? [] : [k === "bears"], `${far} ${up} ${lap} ${a} ${b}`);
    seen.add(k);
  }
  assert.equal(seen.size, 3, "none, touch and bears are all in it");
});

test("two mitred members at a corner, open or closed by a hair, meet as their pieces, really cut, say (step 2.12)", () => {
  const angle = BEDS[2]![1]().find((p) => p.shape === "linear" && p.stock === "angle 1x1x1/8"), seen = new Set<string>();
  assert.ok(angle?.shape === "linear");
  const cut = { angle: 45, long: "-y" } as const, L = 20, r = Math.SQRT1_2;
  // Laid flat and standing; the mitre open by g, and one member higher than the other by up.
  for (const [u, w, h] of [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[1, 0, 0], [0, 0, 1], [0, -1, 0]]] as const) for (const far of [0, 1000])
    for (const g of [-0.001, 0, 1e-9, 0.0018, 0.0021, 0.004, 0.006]) for (const up of [0, 0.001, 0.125, 1, 1.001, 1.003]) {
      const at = (k: number, along: number): number => far + (L + g * r) * u[k]! * along + g * r * w[k]! * along + up * h[k]! * along;
      const ps = [0, 1].map((n) => ({ ...angle, id: `m${n}`, length: L, features: [], ends: [cut, cut], place: { o: [at(0, n), at(1, n), at(2, n)], x: n ? w : u, y: n ? u.map((v) => 0 - v) : w } })) as unknown as Part[];
      const [a, b] = ps.filter(isSolid).map(pieces) as [Piece[], Piece[]], all = a.flatMap((p) => b.map((q) => contact(p, q))).filter((k) => k !== "none");
      forgetPairs();
      assert.deepEqual(analyse(ps).joints.map((j) => j.bears), all.length ? [all.includes("bears")] : [], `${far} ${g} ${up}`);
      seen.add(all.includes("bears") ? "bears" : all[0] ?? "none");
    }
  assert.equal(seen.size, 3, "none, touch and bears are all in it");
  // A gusset stood on edge against a strap: its triangles lean, so how much height the two share says nothing of whether they are level.
  const on = [{ ...angle, stock: "strap 1/8x1.5", length: 4, features: [], ends: [{ angle: 90, long: "-y" }, { angle: 45, long: "+z" }], place: { o: [12.002, 9.996, 12.002], x: [0, 1, 0], y: [0, 0, 1] } },
    { ...angle, id: "gusset", shape: "sheet", stock: "sheet 11ga", w: OUTLINES.gusset.w, h: OUTLINES.gusset.h, r: 0, holes: [], notches: [], outline: OUTLINES.gusset, place: { o: [12, 10, 13.502 + OUTLINES.gusset.w], x: [0, 0, -1], y: [0, 1, 0] } }] as unknown as Part[];
  const [strap, gusset] = on.filter(isSolid).map(pieces) as [Piece[], Piece[]];
  assert.ok(strap.some((p) => gusset.some((q) => contact(p, q) === "bears")));
  assert.deepEqual(analyse(on).joints.map((j) => j.bears), [true]);
});

/** A part of the bed's angle's kind, with these differences. */
const like = (o: object): Part => ({ ...BEDS[2]![1]().find((p) => p.shape === "linear" && p.stock === "angle 1x1x1/8")!, features: [], ends: [{ angle: 90, long: "-y" }, { angle: 90, long: "-y" }], ...o }) as unknown as Part;
/** How a list of two parts meets, by the check: [] is not at all, and whether they bear; and how many groups there are. */
const met = (ps: Part[]) => { forgetPairs(); const r = analyse(ps); return { bears: r.joints.map((j) => j.bears), groups: r.islands.length }; };
const APART = { bears: [], groups: 2 }, BEARS = { bears: [true], groups: 1 };

test("a part in clear air past a sharp corner touches nothing, and floats (step 2.12)", () => {
  // The 10 ft conference table's archway: cut into triangles, one of them is as sharp as 3e-9 at its upper corner. A strap 0.0024 clear of it.
  const arch = buildDesign({ schema: SCHEMA, customer: "Test", job: "Test", item: "Table", version: "v1", qty: 1, template: "table.conference@1", params: { size: "10ft", finish: "black-matte" }, overrides: [] }).parts.find((p) => p.name.startsWith("1/4 Archway 10"));
  assert.ok(arch?.shape === "sheet");
  const tip = [0, 15.876361], low = [1.23533, 1.450746], l = Math.hypot(low[0]! - tip[0]!, low[1]! - tip[1]!), on = [(tip[0]! - low[0]!) / l, (tip[1]! - low[1]!) / l];
  const { o, x, y } = arch.place, n = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], inWorld = (p: number, q: number, r: number) => [0, 1, 2].map((i) => p * x[i]! + q * y[i]! + r * n[i]!);
  const strap = like({ id: "strap", stock: "strap 1/8x1.5", length: 0.5, place: { o: inWorld(tip[0]! + on[0]! * 0.02, tip[1]! + on[1]! * 0.02, 0.05).map((v, i) => v + o[i]!), x: inWorld(on[0]!, on[1]!, 0), y: inWorld(-on[1]!, on[0]!, 0) } });
  assert.deepEqual(met([arch, strap]), APART);
  // A needle, and a corner of 2 degrees, each with a blunt dart in line with it, that far off.
  const r = Math.SQRT1_2, u = [r, r, 0], w = [-r, r, 0];
  const sheet = (id: string, stock: string, pts: P2[], at: number[], z: number) => { const [wide, high] = [0, 1].map((k) => Math.max(...pts.map((p) => p[k]!)));
    return like({ id, shape: "sheet", stock, w: wide, h: high, r: 0, holes: [], notches: [], outline: { id, w: wide, h: high, outer: pts.map((a, i) => ({ kind: "line", a, b: pts[(i + 1) % pts.length]! })), holes: [] }, place: { o: [0, 1, 2].map((i) => at[0]! * u[i]! + at[1]! * w[i]! + (i === 2 ? z : 0)), x: u, y: w } }); };
  const half = 10 * Math.tan(Math.PI / 180);
  for (const [pts, down, clear] of [[[[0, 0], [20, 0], [20, 1e-6]], 0, 0.15], [[[0, half], [10, 0], [10, 2 * half]], half, 0.004]] as [P2[], number, number][])
    assert.deepEqual(met([sheet("sharp", "plate 1/4", pts, [0, -down], 0), sheet("dart", "sheet 11ga", [[0, 0], [0.05, 2], [0, 4]], [-clear - 0.05, -2], 0.05)]), APART, `${clear} clear`);
});

test("a board in an angle bears on it however the two are turned, so it does not read as floating (step 2.12)", () => {
  // Turned by 3 or 120 degrees the board's top is square to Z but for the last bit: 0.9999999999999999. It meets the upright leg first.
  for (const far of [0, 1000]) for (const degrees of [0, 3, 45, 120]) for (const up of [0, 0.001, -0.0015]) {
    const t = degrees * Math.PI / 180, c = Math.cos(t), s = Math.sin(t), wide = 2.5;
    const angle = like({ id: "angle", length: 6, place: { o: [far, far, 0], x: [c, s, 0], y: [0, 0, 1] } });
    const board = like({ id: "board", shape: "board", stock: "pine 3x1", length: 2, place: { o: [far + 2 * c + (0.125 + wide) * s, far + 2 * s - (0.125 + wide) * c, 0.125 + up], x: [c, s, 0], y: [-s, c, 0] } });
    assert.deepEqual(met([angle, board]), BEARS, `${degrees} degrees at ${far}, ${up} up`);
    assert.deepEqual(met([board, angle]), BEARS, `${degrees} degrees at ${far}, ${up} up, the board first`);
  }
});

test("a part's pieces are all asked: none is taken for a whole box, and the first that touches does not end it (step 2.12)", () => {
  const strap = (o: object) => like({ stock: "strap 1/8x1.5", ...o }), flat = { x: [1, 0, 0], y: [0, 1, 0] };
  // A mitred strap with a notch in its end: its long piece has an end and a side on every side, and a seventh face where the corner is cut off. A strap in that corner is 0.4 clear.
  const mitred = strap({ id: "mitred", length: 6, ends: [{ angle: 45, long: "-y" }, { angle: 90, long: "-y" }], features: [{ kind: "notch", face: "+z", at: 0, length: 0.05, depth: 0.06 }], place: { o: [0, 0, 0], ...flat } });
  assert.ok(pieces(mitred as Parameters<typeof pieces>[0]).some((p) => p.planes.length === 7));
  const inCorner = strap({ id: "corner", length: 0.3, place: { o: [0.1, 1, 0], ...flat } });
  // A board on a strap with a notch across it: on one side it only laps 0.002, on the other it lies on it.
  const notched = strap({ id: "notched", length: 6, features: [{ kind: "notch", face: "+z", at: 2, length: 1, depth: 0.06 }], place: { o: [0, 0, 0], ...flat } });
  const over = like({ id: "over", shape: "board", stock: "pine 3x1", length: 3.002, place: { o: [0, 0, 0.125], ...flat } });
  // A board that lies on an angle's flat leg, its first piece, and runs 0.05 into the upright one.
  const angle = like({ id: "angle", length: 6, place: { o: [0, 0, 0], ...flat } }), into = like({ id: "into", shape: "board", stock: "pine 3x1", length: 2, place: { o: [2, 0.075, 0.125], ...flat } });
  for (const turn of [(ps: Part[]) => ps, (ps: Part[]) => [...ps].reverse()]) {
    assert.deepEqual(met(turn([mitred, inCorner])), APART);
    assert.deepEqual(met(turn([notched, over])), BEARS);
    assert.deepEqual(met(turn([angle, into])), BEARS);
    const { clashes } = analyse(turn([angle, into]));
    assert.equal(clashes.length, 1, "the overlap past the first piece is found");
    assert.ok(Math.abs(clashes[0]!.depth - 0.05) < 1e-9);
  }
});

test("what is kept of one question cannot be changed by who asked it (step 2.11): an outline's triangles, and a piece's corners", () => {
  const square: P2[] = [[0, 0], [4, 0], [4, 4], [0, 4]], tris = triangulate(square, []), first = [...tris];
  assert.throws(() => { (tris as number[]).length = 0; }, TypeError);
  assert.deepEqual(triangulate(square, []), first);
  const poly = boxPoly([10, 14, 0, 4, 0, 4]), { planes } = piece([0, 4, 0, 4, 0, 4]);
  assert.equal(clipAll(poly, planes).faces.length, 0);
  poly.faces = boxPoly([2, 6, 0, 4, 0, 4]).faces;
  assert.equal(volume(clipAll(poly, planes)), 32, "2 x 4 x 4 of it is inside now");
});
