// Step 5.3: row E11 of the error list for the platform bed's view sheets. Every view is checked against the solids by looking
// for ourselves: from each point of each part's edges, is anything of any part nearer the eye? What is drawn must be what
// is seen: no hidden edge drawn, no sharp edge in sight left out, and no part missing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeBox, makeCylinder, type Shape3D } from "replicad";
import { initKernel, type Built } from "@gerarden-cad/brep";
import { project, type ViewDir, type ViewLines } from "../src/views.ts";
import { BEDS, design, make, platesOf, type Bed } from "./platform-bed-helpers.ts";

type V3 = [number, number, number];
// Where the eye is, and what is right and up from there: right x up points at the eye.
const EYE: Partial<Record<ViewDir, { eye: V3; right: V3; up: V3 }>> = {
  front: { eye: [0, -1, 0], right: [1, 0, 0], up: [0, 0, 1] },
  back: { eye: [0, 1, 0], right: [-1, 0, 0], up: [0, 0, 1] },
  right: { eye: [1, 0, 0], right: [0, 1, 0], up: [0, 0, 1] },
  top: { eye: [0, 0, 1], right: [-1, 0, 0], up: [0, -1, 0] },
};
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

const MESH = { tolerance: 0.002, angularTolerance: 0.1 }, STEP = 0.75, OFF = 2e-3, NEAR = 0.01, BAND = 1;
type P2 = readonly [number, number];
interface Edge { a: V3; b: V3; /** False where a round starts. */ sharp: boolean }
/** Every edge of these solids as the eye has it (right, up, towards the eye), and whether the point this far along one is seen. */
function look(shapes: Shape3D[], dir: ViewDir): { edges: Edge[]; seen: (e: Edge, along: number) => boolean } {
  const { eye, right, up } = EYE[dir]!, to = (p: V3): V3 => [dot(p, right), dot(p, up), dot(p, eye)];
  const bands = new Map<number, number[][]>(), edges: Edge[] = []; // the facets, by the bands of the view they cross
  const key = (p: readonly number[]) => p.map((x) => x.toFixed(4)).join();
  for (const s of shapes) {
    const m = s.mesh(MESH), e = s.meshEdges(MESH), P = (i: number): V3 => [m.vertices[3 * i]!, m.vertices[3 * i + 1]!, m.vertices[3 * i + 2]!];
    const sides = new Map<string, V3[]>(); // the facets' directions on each side of an edge
    for (let i = 0; i < m.triangles.length; i += 3) {
      const [a, b, c] = [P(m.triangles[i]!), P(m.triangles[i + 1]!), P(m.triangles[i + 2]!)] as [V3, V3, V3];
      const n = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]), l = Math.hypot(...n);
      if (l < 1e-9) continue;
      for (const [p, q] of [[a, b], [b, c], [c, a]] as const) { const k = [key(p), key(q)].sort().join("|"); sides.set(k, [...(sides.get(k) ?? []), [n[0] / l, n[1] / l, n[2] / l]]); }
      if (Math.abs(dot(n, eye)) / l < 1e-6) continue; // edge on to the eye: hides nothing
      const [A, B, C] = [to(a), to(b), to(c)];
      const t = [Math.min(A[0], B[0], C[0]), Math.max(A[0], B[0], C[0]), Math.min(A[1], B[1], C[1]), Math.max(A[1], B[1], C[1]), Math.max(A[2], B[2], C[2]), ...A, ...B, ...C];
      for (let k = Math.floor(t[2]! / BAND); k <= Math.floor(t[3]! / BAND); k++) { const band = bands.get(k); if (band) band.push(t); else bands.set(k, [t]); }
    }
    for (let i = 0; i < e.lines.length; i += 6) {
      const a = e.lines.slice(i, i + 3) as V3, b = e.lines.slice(i + 3, i + 6) as V3, two = sides.get([key(a), key(b)].sort().join("|"));
      edges.push({ a: to(a), b: to(b), sharp: two?.length === 2 && dot(two[0]!, two[1]!) < Math.cos(Math.PI / 9) });
    }
  }
  const hides = (u: number, v: number, d: number) => (bands.get(Math.floor(v / BAND)) ?? []).some((t) => {
    if (u < t[0]! || u > t[1]! || v < t[2]! || v > t[3]! || t[4]! < d) return false;
    const D = (t[9]! - t[12]!) * (t[5]! - t[11]!) + (t[11]! - t[8]!) * (t[6]! - t[12]!);
    const p = ((t[9]! - t[12]!) * (u - t[11]!) + (t[11]! - t[8]!) * (v - t[12]!)) / D, q = ((t[12]! - t[6]!) * (u - t[11]!) + (t[5]! - t[11]!) * (v - t[12]!)) / D;
    return p >= 0 && q >= 0 && p + q <= 1 && p * t[7]! + q * t[10]! + (1 - p - q) * t[13]! > d;
  });
  const seen = ({ a, b }: Edge, f: number) => {
    const u = a[0] + f * (b[0] - a[0]), v = a[1] + f * (b[1] - a[1]), d = a[2] + f * (b[2] - a[2]) + 5 * OFF;
    // Seen if anything a hair to any side of it is open: a line on the outline of a nearer part is that part's own line.
    return [[OFF, OFF], [OFF, -OFF], [-OFF, OFF], [-OFF, -OFF]].some(([x, y]) => !hides(u + x!, v + y!, d));
  };
  return { edges: edges.filter(({ a, b }) => Math.hypot(b[0] - a[0], b[1] - a[1]) > 1e-6), seen }; // not those seen end on
}

/** The drawn lines as straight pieces, right and up in inches. */
const drawn = (l: ViewLines) => l.paths.flatMap((d) => {
  const p = [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((q) => [+q[1]!, -+q[2]!] as const);
  return p.slice(1).map((b, i) => [p[i]!, b] as const);
});
/** How far along a line its nearest point to this one is (0 to 1), and how far off the line. */
const beside = ([x, y]: P2, a: readonly number[], b: readonly number[]) => {
  const dx = b[0]! - a[0]!, dy = b[1]! - a[1]!, f = Math.max(0, Math.min(1, ((x - a[0]!) * dx + (y - a[1]!) * dy) / (dx * dx + dy * dy || 1)));
  return { f, off: Math.hypot(x - a[0]! - f * dx, y - a[1]! - f * dy) };
};
/** Whether a point is in a line's own box, or as good as: a quick first look. */
const close = ([x, y]: P2, a: readonly number[], b: readonly number[]) => Math.min(a[1]!, b[1]!) - y < NEAR && y - Math.max(a[1]!, b[1]!) < NEAR
  && Math.min(a[0]!, b[0]!) - x < NEAR && x - Math.max(a[0]!, b[0]!) < NEAR;
/** Points along a line, at most STEP apart, none at its ends. */
const along = (a: readonly number[], b: readonly number[]) => {
  const n = Math.max(1, Math.ceil(Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!) / STEP));
  return Array.from({ length: n }, (_, i) => { const f = (i + 0.5) / n; return { f, at: [a[0]! + f * (b[0]! - a[0]!), a[1]! + f * (b[1]! - a[1]!)] as P2 }; });
};
/** What is wrong with a view: drawn where nothing is seen, or seen and not drawn. */
function wrong(l: ViewLines, shapes: Shape3D[]): string[] {
  const { edges, seen } = look(shapes, l.dir), lines = drawn(l), out: string[] = [];
  const say = (p: P2) => p.map((x) => x.toFixed(3)).join(", ");
  for (const e of edges) if (e.sharp) for (const { f, at } of along(e.a, e.b)) if (!lines.some(([a, b]) => close(at, a, b) && beside(at, a, b).off < NEAR) && seen(e, f)) out.push(`left out at ${say(at)}`);
  for (const [a, b] of lines) for (const { at } of along(a, b)) {
    if (!edges.some((e) => { if (!close(at, e.a, e.b)) return false; const q = beside(at, e.a, e.b); return q.off < NEAR && seen(e, q.f); })) out.push(`hidden, but drawn, at ${say(at)}`);
  }
  return [...new Set(out)];
}

await initKernel();

/** Lines drawn, by length to 0.001 in. */
const lengthsOf = (paths: string[]) => drawn({ paths } as ViewLines).map(([a, b]) => +Math.hypot(b[0] - a[0], b[1] - a[1]).toFixed(3)).sort((p, q) => p - q);
const lengths = (shapes: Shape3D[], dir: ViewDir) => lengthsOf(project(shapes, dir).paths);
test("E11: a 2 in block and a 4 x 4 x 1/4 plate, from each side the bed's views use: the side the block is on shows both, the other the plate alone, and a 1 in hole in the plate is one whole circle until the block is over it", () => {
  const plate = [4, 4, 4, 4], both = [2, 2, 2, 2, 4, 4, 4, 4];
  const cases: [ViewDir, V3, V3, V3, V3][] = [ // the plate's corners, and the block's on the side the eye should be
    ["front", [0, 0, 0], [4, 0.25, 4], [1, -2, 1], [3, 0, 3]], ["back", [0, 0, 0], [4, 0.25, 4], [1, 0.25, 1], [3, 2.25, 3]],
    ["right", [0, 0, 0], [0.25, 4, 4], [0.25, 1, 1], [2.25, 3, 3]], ["top", [0, 0, 0], [4, 4, 0.25], [1, 1, 0.25], [3, 3, 2.25]],
  ];
  for (const [dir, a, b, c, d] of cases) {
    const k = EYE[dir]!.eye.findIndex((x) => x), through = (p: V3): V3 => p.map((x, i) => (i === k ? 0.25 - x : x)) as V3;
    const p = makeBox(a, b), near = makeBox(c, d), behind = makeBox(through(c), through(d));
    assert.deepEqual(lengths([p, near], dir), both, `${dir}: the block in front`);
    assert.deepEqual(lengths([p, behind], dir), plate, `${dir}: the block behind`);
    // A 1 in hole through the plate, inside the block's outline: with the block behind, a circle more and nothing else;
    // with the block over it, no circle at all.
    const o = a.map((x, i) => (i === k ? -1 : 2)) as V3, axis = [0, 0, 0].map((_, i) => (i === k ? 1 : 0)) as V3, holed = p.clone().cut(makeCylinder(0.5, 3, o, axis));
    const mid = dot([2, 2, 2], EYE[dir]!.right), up = dot([2, 2, 2], EYE[dir]!.up);
    for (const [block, circles, edges, where] of [[behind, 1, plate, "behind"], [near, 0, both, "over it"]] as const) {
      const l = project([holed, block], dir), say = `${dir}, the block ${where}`;
      const curved = (x: string) => (x.match(/L/g) ?? []).length > 1;
      assert.deepEqual(lengthsOf(l.paths.filter((x) => !curved(x))), edges, `${say}: the straight edges in sight and no other`);
      // Exactly one whole circle: as long as one, all of it on the hole's rim, and with no gap on the way round.
      const round = drawn({ paths: l.paths.filter(curved) } as ViewLines), long = round.reduce((t, [u, v]) => t + Math.hypot(v[0] - u[0], v[1] - u[1]), 0);
      assert.ok(Math.abs(long - circles * Math.PI) < 0.01, `${say}: ${long} in of curve, where ${circles} circle of ${Math.PI} is in sight`);
      assert.ok(round.every((s) => s.every(([x, y]) => Math.abs(Math.hypot(x - mid, y - up) - 0.5) < 0.001)), `${say}: 1 in across, in the middle`);
      const turns = round.map(([[x, y]]) => Math.atan2(y - up, x - mid)).sort((m, n) => m - n);
      assert.ok(turns.every((t, i) => (i ? t - turns[i - 1]! : t + 2 * Math.PI - turns.at(-1)!) < 0.1), `${say}: all the way round`);
    }
    assert.deepEqual(wrong(project([p, near], dir), [p, near]), []);
    assert.ok(wrong(project([p, behind], dir), [p, near]).length > 0 && wrong(project([p, near], dir), [p, behind]).length > 0, "the look for ourselves tells the two apart");
  }
});

const views = (built: Built[], parts: Parameters<typeof platesOf>[0]) => {
  const of = (re: RegExp, not = /^$/) => built.filter((b) => re.test(b.part.role) && !not.test(b.part.role)).map((b) => b.shape);
  const board = (b: string) => [["back", of(new RegExp(`^${b}\\.`))], ["right", of(new RegExp(`^${b}\\.`), /\.(leg|end-cap)\.R$/)]] as const;
  const L = /^(side-rail\.L|side-plate\.L\..*|ledger\.L)$/;
  return [[["right", of(/./)], ["top", of(/./)]], board("headboard"), board("footboard"),
    [["right", of(L)], ["front", of(L, /\.head$/)], ["right", of(/^spine/)], ["front", of(/^spine/, /\.head$/)]],
    platesOf(parts).map((p) => [p.place.x[0] ? "front" : "right", [built.find((b) => b.part.id === p.id)!.shape]] as const)] as readonly (readonly (readonly [ViewDir, Shape3D[]])[])[];
};
for (const name of ["king", "lowest, fewest slats", "tall, most slats", "narrow"] as Bed[]) {
  test(`E11: ${name}: every view shows what is seen of its parts from there, all of it and nothing hidden`, async () => {
    const m = await make(design(BEDS[name]));
    const want = views(m.built, m.parts);
    assert.deepEqual(m.sheets.map((s) => s.views.map((v) => v.lines.dir)), want.map((s) => s.map((v) => v[0])));
    m.sheets.forEach((s, i) => s.views.forEach((v, j) => assert.deepEqual(wrong(v.lines, want[i]![j]![1]).slice(0, 8), [], `sheet ${i + 2}, view ${j + 1}`)));
    for (const b of m.built) b.shape.delete();
  });
}
