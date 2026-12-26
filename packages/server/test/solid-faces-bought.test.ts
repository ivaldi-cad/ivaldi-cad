// Step 2.9k: whoever asks /api/solids for the faces gets those of a bought part too: every body of its supplier's file, in the room
// where the design puts it, each face with its triangles in the part's one mesh. The files are written here, and every number is
// worked out by hand from the block and the turn.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import type { Vec3 } from "@gerarden-cad/core";
import { assembleWire, genericSweep, getOC, loft, makeBSplineApproximation, makeCircle, makeCylinder, makePolygon, type Shape3D } from "replicad";
import { initKernel, openStep, placeStep } from "@gerarden-cad/brep";
import * as drawn from "../../brep/test/skin.ts";
import { block, open, roundParts, stepBytes, stepText } from "../../brep/test/outside-files.ts";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-bought-faces-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { at, close, design, disc, less, look, named, post, wall } = await import("./ask-faces.ts");
const { bought, drilled, faced, facing, none, sieve, whole, written } = await import("./ask-bought.ts");
const { keptAt } = await import("../src/kept.ts");
const { start } = await import("../src/server.ts");
let server: http.Server, base = "";
before(async () => { await initKernel(); server = await start(0); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; });
after(() => { server.close(); fs.rmSync(data, { recursive: true, force: true }); });

test("a 6 x 4 x 1 block with a 1/2 in hole, turned and moved, in inches and in millimetres: 6 flat faces, 1 curved one and the exact hole in the room", async () => {
  // Turned 90 about X a place x, y, z goes to x, -z, y, and 90 about Z that goes to z, x, y: 1 along X, 6 deep, 4 high. Its corner
  // then goes to -3.125, 10, 2.5. So the hole's middle, 1, 1, 0.5, is at 0.5 - 3.125, 1 + 10, 1 + 2.5, and it runs along X.
  for (const unit of ["in", "mm"] as const) {
    const { solids: [s] } = await faced(base, [await bought("Hinge", [{ shape: drilled() }], { turn: [90, 0, 90], at: [-3.125, 10, 2.5] }, unit)]), area = whole(s!);
    assert.deepEqual(s!.faces!.map((f) => f.kind).sort(), ["cylinder", "flat", "flat", "flat", "flat", "flat", "flat"]);
    const flats: [Vec3, number, number | [number, number]][] = [
      [[1, 0, 0], -2.125, less(24, 0.5)], [[-1, 0, 0], 3.125, less(24, 0.5)], // the top and the base, 6 x 4 less the hole
      [[0, 1, 0], 16, 4], [[0, -1, 0], -10, 4], [[0, 0, 1], 6.5, 6], [[0, 0, -1], -2.5, 6]];
    for (const [way, out, want] of flats) { const [a, by] = typeof want === "number" ? [want, 1e-5] : want; close(area[facing(s!, way, out).name]!, a, `the face along ${way}, sq in,`, by); }
    const hole = s!.faces!.find((f) => f.kind === "cylinder")!;
    assert.ok(hole.kind === "cylinder");
    at(hole.centre, [-2.625, 11, 3.5], "the middle of the hole");
    at([Math.abs(hole.axis[0]), hole.axis[1], hole.axis[2], hole.r], [1, 0, 0, 0.25], "its axis and radius");
    assert.equal(hole.hollow, true);
    const [round, by] = wall(0.5, 1);
    close(area[hole.name]!, round, "the hole's wall, sq in,", by);
    // 12 straight edges with 8 corners, and the hole's two circles.
    const rims = s!.edges!.filter((e) => e.round);
    assert.deepEqual([s!.edges!.length, rims.length, s!.corners!.length, s!.curves!.length], [14, 2, 8, 0]);
    at(rims.map((e) => e.round!.centre).sort((a, b) => a[0] - b[0]).flat(), [-3.125, 11, 3.5, -2.125, 11, 3.5], "the hole's centre at each end");
    const corners = s!.corners!.map((c) => c.at.map((x) => Math.round(x * 1e5) / 1e5).join()).sort();
    assert.deepEqual(corners, [-3.125, -2.125].flatMap((x) => [10, 16].flatMap((y) => [2.5, 6.5].map((z) => [x, y, z].join()))).sort());
  }
});

/** A plain block's six faces, by the way each looks: where it lies along that way and its area. The part's corner is at x, y, z. */
const six = ([x, y, z]: Vec3, [w, d, h]: Vec3): [Vec3, number, number][] => [[[1, 0, 0], x + w, d * h], [[-1, 0, 0], -x, d * h], [[0, 1, 0], y + d, w * h], [[0, -1, 0], -y, w * h], [[0, 0, 1], z + h, w * d], [[0, 0, -1], -z, w * d]];

test("two bodies in one file: each face has its own triangles in the one mesh, and its name says which body it is of", async () => {
  // 2 x 3 x 1 at 0 and 1 x 1 x 4 at 5, 0, 0. No face of one lies on the plane of another but the base, the front and nothing else.
  const { solids: [s] } = await faced(base, [await bought("Caster", [{ shape: block(0, 0, 0, 2, 3, 1) }, { shape: block(5, 0, 0, 1, 1, 4) }], { at: [10, -20, 30] })]), area = whole(s!);
  assert.deepEqual([s!.faces!.length, s!.edges!.length, s!.corners!.length], [12, 24, 16]);
  for (const [n, corner, size] of [[1, [10, -20, 30], [2, 3, 1]], [2, [15, -20, 30], [1, 1, 4]]] as [number, Vec3, Vec3][]) {
    const of = <T extends { name: string }>(list: T[]) => list.filter((x) => x.name.startsWith(`body ${n} `)), own = { ...s!, faces: of(s!.faces!) };
    assert.deepEqual([own.faces.length, of(s!.edges!).length, of(s!.corners!).length], [6, 12, 8]);
    for (const [way, out, a] of six(corner, size)) close(area[facing(own, way, out).name]!, a, `body ${n}, the face along ${way}, sq in,`);
  }
});

test("a part of one body has no body number in its names", async () => {
  const { solids: [s] } = await faced(base, [await bought("Foot", [{ shape: block(0, 0, 0, 2, 3, 1) }])]);
  assert.ok([...s!.faces!, ...s!.edges!, ...s!.corners!].every((x) => !/body/.test(x.name)));
});

test("a part whose file is missing or was changed says it is not built, not that its faces failed, and with the copy back its faces are there", async () => {
  const part = await bought("Wheel", [{ shape: block(0, 0, 0, 2, 3, 1.5) }]), file = keptAt(part.file.sha256, "step"), copy = fs.readFileSync(file);
  for (const spoil of [() => fs.rmSync(file), () => fs.writeFileSync(file, "another part")]) {
    spoil();
    const { solids: [s] } = await faced(base, [part]);
    assert.match(s!.unbuilt!, /^the kept copy of "part.step"/);
    none(s!, "Wheel is not built, so it has no faces yet.");
  }
  fs.writeFileSync(file, copy);
  assert.equal(Object.keys(whole((await faced(base, [part])).solids[0]!)).length, 6);
  fs.writeFileSync(file, copy);
});

test("E04: a file with an open surface, alone or beside a sound body: it still shows, and says why it has no faces", async () => {
  // The open block shows its 5 faces, but the 4 edges round the opening have a face on one side only: some of its edges are not sent as if they were all.
  const gap = { shape: open(block(0, 0, 0, 4, 4, 2), "solid") };
  for (const [bodies, triangles, why] of [[[gap], 10, "its surface is open"], [[{ shape: block(9, 0, 0, 1, 1, 1) }, gap], 22, "1 of its 2 solids has an open surface"]] as const) {
    const { solids: [s] } = await faced(base, [await bought("Caster", bodies)]);
    assert.deepEqual([s!.mesh.indices.length / 3, s!.unbuilt, s!.notChecked], [triangles, undefined, why]);
    none(s!, `The file of Caster has a fault (${why}), so its faces cannot be trusted and none of them can be picked.`);
  }
});

test("E04: a file with a loose surface beside a sound body: the body's faces are sent", async () => {
  const { solids: [s] } = await faced(base, [await bought("Caster", [{ shape: block(0, 0, 0, 4, 4, 2) }, { shape: open(block(9, 0, 0, 1, 1, 1), "surface") }])]);
  assert.equal(Object.keys(whole(s!)).length, 6);
});

/** The text of a file with some of its numbers changed: what each line of text was, and is. */
const changed = (text: string, ...swaps: [RegExp | string, string][]) => swaps.reduce((t, [was, is]) => { const now = t.replaceAll(was, is); assert.notEqual(now, t, `${was} is in the file`); return now; }, text);
/** How far off its faces the modeller says the loosest corner or edge of a file's bodies is, in inches, where the design puts them. */
async function looseness(bytes: Uint8Array, to: Parameters<typeof placeStep>[1]): Promise<number> {
  const { TopExp_Explorer, TopAbs_ShapeEnum: kind, TopoDS, BRep_Tool } = getOC();
  let most = 0;
  for (const s of placeStep(await openStep(bytes, "part.step"), to).shapes) {
    for (const at = new TopExp_Explorer(s.wrapped, kind.TopAbs_VERTEX, kind.TopAbs_SHAPE); at.More(); at.Next()) most = Math.max(most, BRep_Tool.Tolerance(TopoDS.Vertex(at.Current())));
    for (const at = new TopExp_Explorer(s.wrapped, kind.TopAbs_EDGE, kind.TopAbs_SHAPE); at.More(); at.Next()) most = Math.max(most, BRep_Tool.Tolerance(TopoDS.Edge(at.Current())));
  }
  return most;
}
const point = (x: number, y: number, z: number) => `CARTESIAN_POINT('',(${[x, y, z].map((v) => (Number.isInteger(v) ? `${v}.` : v)).join(",")}))`;
const plain = () => stepText([{ shape: block(0, 0, 0, 4, 4, 2) }]);

test("E04: corners, edges or faces that do not meet by over 0.01 in, on a flat face or a round one: no face is sent, and the reason is", async () => {
  // How loose each is, by hand: how far the one place, circle or face was moved from where the others still have it.
  const files: [string, string, number][] = [
    ["a corner of a block, 1/2 in along", changed(await plain(), [point(4, 4, 2), point(4.5, 4, 2)]), 0.5],
    ["the same in millimetres", changed(await stepText([{ shape: block(0, 0, 0, 4, 4, 2) }], "mm"), [/\(101\.6,101\.6,50\.8\)/g, "(114.3,101.6,50.8)"]), 0.5],
    ["the seam of a hole, 1/2 in out along the top", changed(await stepText([{ shape: drilled() }]), [point(1.25, 1, 1), point(1.75, 1, 1)]), 0.5],
    ["the seam of a round bar 2 in across, 1/2 in out along its end", changed(await stepText([{ shape: makeCylinder(1, 2) }]), [/\(1\.,[^,()]*,2\.\)/g, "(1.5,0.,2.)"]), 0.5],
    ["the wall of a round bar, 2.6 in across between ends of 2", changed(await stepText([{ shape: makeCylinder(1, 2) }]), [/(?<=CYLINDRICAL_SURFACE\('',#\d+,)1\.\)/g, "1.3)"]), 0.3],
    ["one body of two", changed(await stepText([{ shape: block(9, 0, 0, 1, 1, 1) }, { shape: block(0, 0, 0, 4, 4, 2) }]), [point(4, 4, 2), point(4.5, 4, 2)]), 0.5],
    ["a corner 0.011 in off", changed(await plain(), [point(4, 4, 2), point(4.011, 4, 2)]), 0.011]];
  const said: [string, string | undefined][] = [];
  for (const [what, text, off] of files) {
    const bytes = new Uint8Array(Buffer.from(text, "latin1")), place = { turn: [10, 20, 30], at: [100, -5, 5] } as { turn: Vec3; at: Vec3 };
    close(await looseness(bytes, place), off, `${what}: how loose,`);
    const { solids: [s] } = await faced(base, [written("Caster", bytes, place)]);
    assert.ok(s!.mesh.indices.length && !s!.unbuilt, what);
    if (s!.noFaces) none(s!, s!.noFaces);
    said.push([what, s!.noFaces]);
  }
  assert.deepEqual(said, files.map(([what]) => [what, "The file of Caster has a fault (its corners and edges do not lie on its faces), so its faces cannot be trusted and none of them can be picked."]));
});

test("E04: a file a few thousandths off, or a sound one far from everything, keeps its faces", async () => {
  const both = (z: number): [string, string][] => [[point(4, 4, z), point(4.003, 4, z)], [point(4, 0, z), point(3.997, 0, z)]];
  const far = block(0, 0, 0, 4, 4, 2).translate(140000.007, 0, 0);
  // Two corners of one side 0.003 out and two 0.003 in are 0.006 from each other, which is how loose the modeller makes them.
  const files: [string, string, number][] = [["0.009 in off", changed(await plain(), [point(4, 4, 2), point(4.009, 4, 2)]), 0.009],
    ["0.003 in out and 0.003 in", changed(await plain(), ...both(0), ...both(2)), 0.006], ["at its own place, 140000.007 along", await stepText([{ shape: far }]), 0]];
  const said: unknown[] = [];
  for (const [what, text, off] of files) {
    const bytes = new Uint8Array(Buffer.from(text, "latin1"));
    close(await looseness(bytes, {}), off, `${what}: how loose,`);
    const { solids: [s] } = await faced(base, [written("Caster", bytes)]);
    said.push([what, s!.noFaces, s!.faces?.length, s!.edges?.length]);
    // Where the file's edges end at two places a hair apart, both are sent as corners: each near one of the block's eight, and none of those without.
    const x0 = what.startsWith("at") ? 140000.007 : 0, eight = [0, 4].flatMap((x) => [0, 4].flatMap((y) => [0, 2].map((z): Vec3 => [x0 + x, y, z]))), near = (p: Vec3, q: Vec3) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) <= 0.01;
    if (s!.corners) assert.ok(s!.corners.every((c) => eight.some((p) => near(p, c.at))) && eight.every((p) => s!.corners!.some((c) => near(p, c.at))), `${what}: ${JSON.stringify(s!.corners)}`);
    if (s!.corners) assert.equal(new Set(s!.corners.map((c) => c.name)).size, s!.corners.length, what);
    if (s!.faces && what.startsWith("at")) at([facing(s!, [-1, 0, 0], -140000.007).at[0]], [140000.007], "its left side");
  }
  assert.deepEqual(said, files.map(([what]) => [what, undefined, 6, 12]));
});

test("sound files, as the modeller has them: a swept bar, a loft and rounds on a crossing of two bars are each under 0.00001 in loose, and have their faces", async () => {
  const ring = (r: number, at: [number, number, number], way: [number, number, number]) => assembleWire([makeCircle(r, at, way)]);
  const shapes: Shape3D[] = [makeCylinder(1, 6).fuse(makeCylinder(0.7, 6, [0, 0, 3], [0.3, 1, 0.2])).fillet(0.1) as Shape3D,
    genericSweep(ring(0.25, [0, 0, 0], [0, 0, 1]), assembleWire([makeBSplineApproximation([[0, 0, 0], [0, 0.5, 3], [1, 2, 5], [4, 3, 6]])]), {}) as Shape3D,
    loft([ring(1, [0, 0, 0], [0, 0, 1]), makePolygon([[-1, -1, 3], [1, -1, 3], [1, 1, 3], [-1, 1, 3]]).outerWire()]) as Shape3D];
  for (const [i, shape] of shapes.entries()) {
    const bytes = await stepBytes([{ shape }]), loose = await looseness(bytes, {});
    assert.ok(loose < 1e-5, `file ${i + 1} is ${loose} in loose`);
    assert.equal((await faced(base, [written("Part", bytes)])).solids[0]!.noFaces, undefined, `file ${i + 1}`);
  }
});

test("two bodies turned about all three axes: each face is where its own body is", async () => {
  // 90 about X takes x, y, z to x, -z, y; 180 about Y that to -x, -z, -y; 270 about Z that to -z, x, -y. So 2 x 3 x 1 at 0 goes to
  // -1, 0, -3 and is 1 x 2 x 3, and 1 x 1 x 4 at 5, 0, 0 goes to -4, 5, -1 and is 4 x 1 x 1. The part's corner is -4, 0, -3, and goes to 10, -20, 30.
  const { solids: [s] } = await faced(base, [await bought("Caster", [{ shape: block(0, 0, 0, 2, 3, 1) }, { shape: block(5, 0, 0, 1, 1, 4) }], { turn: [90, 180, 270], at: [10, -20, 30] })]), area = whole(s!);
  for (const [n, corner, size] of [[1, [13, -20, 30], [1, 2, 3]], [2, [10, -15, 32], [4, 1, 1]]] as [number, Vec3, Vec3][]) {
    const own = { ...s!, faces: s!.faces!.filter((f) => f.name.startsWith(`body ${n} `)) };
    for (const [way, out, a] of six(corner, size)) close(area[facing(own, way, out).name]!, a, `body ${n}, the face along ${way}, sq in,`);
  }
});

test("rolled back with the marker: a bought part before it has its faces, and one after it is not sent", async () => {
  const drawnList = [await bought("Foot", [{ shape: drilled() }]), ...drawn.block(), await bought("Cap", [{ shape: block(0, 0, 0, 1, 1, 1) }], { at: [20, 0, 0] })];
  for (const [marker, want] of [[4, ["Block", "Foot", "Cap"]], [3, ["Block", "Foot"]], [1, ["Foot"]], [0, []]] as const) {
    const { solids } = await faced(base, drawnList, { marker });
    assert.deepEqual(solids.map((s) => s.name), want, `marker ${marker}`);
    if (marker) assert.equal(Object.keys(whole(named(solids, "Foot"))).length, 7);
  }
});

test("the same body twice in one file, and the same file at two places in one design: each face is where its own body is", async () => {
  // 2 x 3 x 1 at 0 and again 5 in along. The part once as the file has it, and once moved to 0, 40, -7.
  const twin = block(0, 0, 0, 2, 3, 1), part = await bought("Pair", [{ shape: twin }, { shape: twin.clone().translate(5, 0, 0) }]);
  const { solids } = await faced(base, [part, { ...part, name: "Pair 2", at: [0, 40, -7] }]);
  assert.deepEqual(solids.map((s) => s.name), ["Pair", "Pair 2"]);
  for (const [name, y, z] of [["Pair", 0, 0], ["Pair 2", 40, -7]] as const) {
    const s = named(solids, name), area = whole(s);
    assert.equal(s.faces!.length, 12);
    for (const [n, x] of [[1, 0], [2, 5]] as const) {
      const own = { ...s, faces: s.faces!.filter((f) => f.name.startsWith(`body ${n} `)) };
      for (const [way, out, a] of six([x, y, z], [2, 3, 1])) close(area[facing(own, way, out).name]!, a, `${name}, body ${n}, the face along ${way}, sq in,`);
    }
  }
  assert.deepEqual(solids[0]!.faces!.map((f) => f.name), solids[1]!.faces!.map((f) => f.name));
});

test("a bought part beside a solid and a bent plate: each has its own faces, and those two are as they are without it", async () => {
  const fold = [{ kind: "plate", name: "Base", plane: "top", at: [0, 10, 0.1196], stock: "sheet 11ga", w: 12, h: 6 }, { kind: "flange", name: "Lip", plate: "Base", edge: "bottom", height: 2, angle: 90, way: "up" }];
  const others = [...drawn.block(), ...drawn.drill, ...fold], alone = await faced(base, others), { solids } = await faced(base, [...others, await bought("Foot", [{ shape: drilled() }], { at: [20, 0, 0] })]);
  assert.deepEqual(solids.map((s) => [s.name, s.faces?.length]), [["Block", 7], ["Foot", 7], ["Base", 10]]);
  for (const name of ["Block", "Base"]) assert.deepEqual(named(solids, name).faces, named(alone.solids, name).faces);
  whole(named(solids, "Foot"));
});

test("turned 33.3333 degrees and moved to a minus with five decimals, under a name of 299 letters: every place is exact", async () => {
  // About Z a place x, y goes to x cos - y sin, x sin + y cos. The most to the left is then the corner 0, 4, at -4 sin, and the
  // nearest is 0, 0: so the part goes 4 sin - 1.23457 along and 0.00001 forward.
  const t = 33.3333 * Math.PI / 180, [c, s] = [Math.cos(t), Math.sin(t)], put = (x: number, y: number, z: number): Vec3 => [x * c - y * s + 4 * s - 1.23457, x * s + y * c - 0.00001, z + 2.71828];
  const long = "Very long name ".repeat(20).trim(), { solids: [one] } = await faced(base, [await bought(long, [{ shape: drilled() }], { turn: [0, 0, 33.3333], at: [-1.23457, -0.00001, 2.71828] })]);
  assert.equal(one!.name, long);
  whole(one!);
  const hole = one!.faces!.find((f) => f.kind === "cylinder")!;
  assert.ok(hole.kind === "cylinder");
  at(hole.centre, put(1, 1, 0.5), "the middle of the hole");
  const [x, y] = put(6, 0, 0);
  at(facing(one!, [c, s, 0], x * c + y * s).normal, [c, s, 0], "the right side");
  const near = (p: Vec3) => one!.corners!.filter((k) => Math.hypot(...k.at.map((v, i) => v - p[i]!)) < 1e-6).length;
  for (const x of [0, 6]) for (const y of [0, 4]) for (const z of [0, 1]) assert.equal(near(put(x, y, z)), 1, `the corner ${x}, ${y}, ${z}`);
});

test("E04: a half ball on a block, a ring, a cone and a rounded block, in inches and in millimetres: every face, with its area by formula", async () => {
  // Round faces come as short lines, up to 0.2 radians each both ways: within 1.5 percent of the formula.
  const want: Record<string, Record<string, number>> = {
    "Block with a half ball": { flat: 2 * 4 + 4 * 2 - Math.PI, sphere: 2 * Math.PI },
    Ring: { torus: 4 * Math.PI ** 2 * 1.5 * 0.25 },
    Cone: { flat: Math.PI, cone: Math.PI * Math.sqrt(5) },
    "Rounded block": { flat: 2 * 1.5 * 1.5 + 4 * 1.5 * 0.5, cylinder: Math.PI / 2 * 0.25 * (8 * 1.5 + 4 * 0.5), sphere: 4 * Math.PI * 0.25 ** 2 } };
  for (const p of roundParts()) for (const unit of ["in", "mm"] as const) {
    const { solids: [s] } = await faced(base, [await bought(p.name, [{ shape: p.shape }], {}, unit)]), area = whole(s!), sum: Record<string, number> = {};
    for (const f of s!.faces!) sum[f.kind] = (sum[f.kind] ?? 0) + area[f.name]!;
    assert.deepEqual(Object.keys(sum).sort(), Object.keys(want[p.name]!).sort(), p.name);
    for (const [kind, a] of Object.entries(want[p.name]!)) close(sum[kind]!, a, `${p.name}, ${unit}, ${kind}, sq in,`, 0.015 * a);
  }
});

test("a round hole across a round bar: where they cross is sent as a curve, with its ends in the room and no centre", async () => {
  // The bar is 2 in across and 4 long about Z, the hole 1 in across along Y at Z 2, and the part's corner -1, -1, 0 goes to 9, 9, 0.
  // So the curves are on x^2 + y^2 = 1 and x^2 + (z - 2)^2 = 1/4 about 10, 10, one in front and one behind.
  const { solids: [s] } = await faced(base, [await bought("Bar", [{ shape: makeCylinder(1, 4).cut(makeCylinder(0.5, 4, [0, -2, 2], [0, 1, 0])) }], { at: [9, 9, 0] })]);
  whole(s!);
  assert.ok(s!.curves!.some((c) => c.a[1] < 10) && s!.curves!.some((c) => c.a[1] > 10), "one in front and one behind");
  for (const c of s!.curves!) {
    assert.equal(Object.hasOwn(c, "round"), false);
    for (const [x, y, z] of [c.a, c.b]) { close(Math.hypot(x - 10, y - 10), 1, "on the bar"); close(Math.hypot(x - 10, z - 2), 0.5, "on the hole"); }
  }
});

test("60 holes in one part: 66 faces, each hole where the file has it", async () => {
  // 11 x 7 x 1, 10 across by 6 deep, 1 in apart, 1/4 in each.
  const { solids: [s] } = await faced(base, [await bought("Sieve", [{ shape: sieve(10, 6) }])]), area = whole(s!), spots = Array.from({ length: 60 }, (_, i) => `${1 + (i % 10)},${1 + Math.floor(i / 10)}`);
  assert.equal(s!.faces!.length, 66);
  const [top, by] = [77 - 60 * disc(0.25), 0.007 * 60 * disc(0.25)];
  close(area[facing(s!, [0, 0, 1], 1).name]!, top, "the top, sq in,", by);
  assert.deepEqual(s!.faces!.flatMap((f) => (f.kind === "cylinder" ? [f.centre.slice(0, 2).map((x) => Math.round(x * 1e6) / 1e6).join()] : [])).sort(), spots.sort());
});

test("60 copies of one part: each has all its faces at its own place", async () => {
  const part = await bought("Foot", [{ shape: block(0, 0, 0, 1, 1, 1) }]), { solids } = await faced(base, Array.from({ length: 60 }, (_, i) => ({ ...part, name: `Foot ${i + 1}`, at: [2 * i, 0, 0] })));
  assert.equal(solids.length, 60);
  solids.forEach((s, i) => { close(look(s)[facing(s, [-1, 0, 0], -2 * i).name]!, 1, `${s.name}, its left side, sq in,`); });
});

test("without the field a design with bought parts gives nothing new, and with it nothing old is changed", async () => {
  const gone = await bought("Gone", [{ shape: block(0, 0, 0, 1, 2, 7) }], { at: [0, 30, 0] });
  fs.rmSync(keptAt(gone.file.sha256, "step"));
  const d = design([await bought("Pair", [{ shape: drilled() }, { shape: block(9, 0, 0, 1, 1, 1) }], { material: "steel" }), await bought("Open", [{ shape: open(block(0, 0, 0, 4, 4, 2), "solid") }], { at: [0, 20, 0] }), gone]);
  const plain = await post(base, { design: d }), asked = await post(base, { design: d, faces: true });
  assert.deepEqual(asked.json.solids.map((s) => [!!s.faces, !!s.noFaces]), [[true, false], [false, true], [false, true]]);
  const bare = asked.json.solids.map(({ faces: _f, edges: _e, curves: _c, corners: _k, noFaces: _n, ...s }) => s);
  assert.equal(JSON.stringify({ ...asked.json, solids: bare }), plain.text);
  assert.equal((await post(base, { design: d, faces: false })).text, plain.text);
});
