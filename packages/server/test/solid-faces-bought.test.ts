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
import { initKernel } from "@gerarden-cad/brep";
import { block, open, stepText } from "../../brep/test/outside-files.ts";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-bought-faces-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { at, close, less, wall } = await import("./ask-faces.ts");
const { bought, drilled, faced, facing, none, whole } = await import("./ask-bought.ts");
const { fingerprint, keep, keptAt } = await import("../src/kept.ts");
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

test("E04: a file with one corner 1/2 in off its faces: no face is sent with triangles that do not lie on it", async () => {
  const text = await stepText([{ shape: block(0, 0, 0, 4, 4, 2) }]), off = text.replace(/CARTESIAN_POINT\('',\(4(\.0*)?,4(\.0*)?,2(\.0*)?\)\)/, "CARTESIAN_POINT('',(4.5,4.,2.))");
  assert.notEqual(off, text);
  const bytes = new Uint8Array(Buffer.from(off, "latin1"));
  keep(bytes, "step");
  const { solids: [s] } = await faced(base, [{ kind: "bought", name: "Caster", file: { name: "part.step", sha256: fingerprint(bytes) } }]);
  assert.equal(s!.mesh.indices.length / 3, 12);
  none(s!, "The file of Caster has a fault (its corners do not meet), so its faces cannot be trusted and none of them can be picked.");
});
