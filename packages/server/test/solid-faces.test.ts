// Step 2.9g, third piece: whoever asks /api/solids for them gets the faces, edges and corners of every solid, and which triangles
// make each face. Every number here is worked out by hand from the drawing.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { buildAround, solidsWith, type Design } from "@gerarden-cad/core";
import type { SolidOut } from "../src/solids.ts";
import type { PartFace } from "../../brep/src/faces.ts";
import { block, circles, drill, outline } from "../../brep/test/skin.ts";
import { areas, at, close, design, disc, less, look, named, post, wall } from "./ask-faces.ts";

process.env.IVALDI_BACKUP = "off";
const { start } = await import("../src/server.ts");
let server: http.Server, base = "";
before(async () => { server = await start(0); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; });
after(() => { server.close(); });
const faced = async (drawn: unknown[], more: object = {}) => {
  const { status, json } = await post(base, { design: design(drawn), faces: true, ...more });
  assert.equal(status, 200, json.refusal);
  return json;
};
/** 12 x 6, 11 ga, base at Z 0 and front edge along X at Y 0, a 2 in lip up along the front with a 1/2 in hole in its middle, 1 up. */
const bracket = (more: object = {}) => [{ kind: "plate", name: "Base", plane: "top", at: [0, 0, 0.1196], stock: "sheet 11ga", w: 12, h: 6, ...more },
  { kind: "flange", name: "Lip", plate: "Base", edge: "bottom", height: 2, angle: 90, way: "up", holes: [{ x: 6, y: 1, d: 0.5 }] }];
const BOUGHT = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "../../core/test/old-files/28-bought-parts-and-a-sketch-from-a-file.json"), "utf8")) as { drawn: unknown[] };
/** No list at all, and the words why. */
const none = (s: SolidOut, why: string) => { assert.equal(s.noFaces, why); for (const k of ["faces", "edges", "curves", "corners"]) assert.ok(!Object.hasOwn(s, k), k); };

test("a drilled block has 6 flat faces, 1 curved one and the exact hole centre and axis", async () => {
  // 6 x 4 x 1, base at Z 0. A 1/2 in hole through it at 1, 1: 0.0625 pi off the top and the base, a wall pi x 1/2 round and 1 high.
  const { solids: [s] } = await faced([...block(), ...drill]);
  assert.ok(s!.faces, "the faces were sent");
  assert.deepEqual(s!.faces.map((f) => f.kind).sort(), ["cylinder", "flat", "flat", "flat", "flat", "flat", "flat"]);
  areas(s!, { "Block > near": less(24, 0.5), "Block > far": less(24, 0.5), "Block > l1": 6, "Block > l2": 4, "Block > l3": 6, "Block > l4": 4, "Drill > o1": wall(0.5, 1) });
  // Which way each looks, and how far out that way it lies.
  for (const [name, way, out] of [["near", [0, 0, 1], 1], ["far", [0, 0, -1], 0], ["l1", [0, -1, 0], 0], ["l2", [1, 0, 0], 6], ["l3", [0, 1, 0], 4], ["l4", [-1, 0, 0], 0]] as const) {
    const f: PartFace = named(s!.faces, `Block > ${name}`);
    assert.ok(f.kind === "flat");
    at(f.normal, way, name);
    at([f.at[0] * way[0] + f.at[1] * way[1] + f.at[2] * way[2]], [out], name);
  }
  const hole = named(s!.faces, "Drill > o1");
  assert.ok(hole.kind === "cylinder");
  at(hole.centre, [1, 1, 0.5], "the middle of the hole");
  at([Math.abs(hole.axis[0]), Math.abs(hole.axis[1]), Math.abs(hole.axis[2]), hole.r], [0, 0, 1, 0.25], "its axis and radius");
  assert.equal(hole.hollow, true);
  // 12 straight edges with 8 corners, and the hole's two circles, each with its centre and its axis and no radius.
  assert.deepEqual([s!.edges!.length, s!.edges!.filter((e) => e.round).length, s!.corners!.length, s!.curves!.length], [14, 2, 8, 0]);
  const rim = named(s!.edges, "Block > near + Drill > o1"), front = named(s!.edges, "Block > near + Block > l1");
  at(rim.round!.centre, [1, 1, 1], "the hole's centre on top");
  at([rim.round!.axis[0], rim.round!.axis[1], Math.abs(rim.round!.axis[2])], [0, 0, 1], "the axis of its rim");
  assert.deepEqual(Object.keys(rim.round!).sort(), ["axis", "centre"]);
  at([front.a, front.b].sort((a, b) => a[0] - b[0]).flat(), [0, 0, 1, 6, 0, 1], "the front edge's ends");
});

test("a 12 x 6 plate with a 2 in lip and a hole in it is sent with its names, in the room", async () => {
  // 11 ga is 0.1196 thick and bends round 0.1196, so the bend takes 0.2392 off the plate and off the lip: 12 x 5.7608 flat, and a
  // lip 1.7608 high. Seen from the end: 5.7608 x 0.1196 and 1.7608 x 0.1196, and a quarter ring between radii 0.1196 and 0.2392.
  const T = 0.1196, ring = Math.PI * (0.2392 ** 2 - T ** 2) / 4, end: [number, number] = [(5.7608 + 1.7608) * T + ring, 0.01 * ring];
  const { solids: [s] } = await faced(bracket());
  areas(s!, {
    near: 12 * 5.7608, far: 12 * 5.7608, top: 12 * T, left: end, right: end,
    "Lip > near": less(12 * 1.7608, 0.5), "Lip > far": less(12 * 1.7608, 0.5), "Lip > tip": 12 * T,
    "Lip > bend near": wall(2 * T, 12, 0.25), "Lip > bend far": wall(4 * T, 12, 0.25), "Lip > hole": wall(0.5, T),
  });
  at(named(s!.edges, "Lip > near + Lip > hole").round!.centre, [6, T, 1], "the hole's centre inside");
  at(named(s!.corners, "right + Lip > near + Lip > tip").at, [12, T, 2], "the lip's inside top corner");
  assert.ok([...s!.faces!, ...s!.edges!, ...s!.corners!].every((x) => !x.loose));
});

test("a solid whose first step does not build says it has no faces to give, and the other is sent with its own", async () => {
  // Turned about a line through its own middle.
  const { solids } = await faced([...block(), outline("Across", [[-1, -1], [2, -1], [2, 1], [-1, 1]]), { kind: "revolve", name: "Bad", sketch: "Across", axis: "x" }]);
  const [good, bad] = ["Block", "Bad"].map((n) => named(solids, n));
  assert.equal(good!.faces!.length, 6);
  assert.equal(good!.noFaces, undefined);
  assert.match(bad!.unbuilt!, /Bad does not build/);
  none(bad!, "Bad is not built, so it has no faces yet.");
});

test("a bought part says that its faces are not read yet", async () => {
  const { solids } = await faced(BOUGHT.drawn);
  const bought = solids.filter((s) => s.made === "bought");
  assert.ok(bought.length);
  for (const s of bought) none(s, `${s.name} is a bought part, and the faces of a bought part are not read yet.`);
});

test("the field is true or false: anything else is refused in words, and half typed ones too", async () => {
  for (const faces of ["true", "", 0, 1, -1, null, [], {}, "yes".repeat(5000)]) {
    const { status, json } = await post(base, { design: design(block()), faces });
    assert.equal(status, 400, JSON.stringify(faces));
    assert.equal(json.refusal, 'Whether to send the faces ("faces") is true or false. Nothing was worked out.');
  }
});

test("a block with its four upright edges rounded: four flat sides, four rounds and the two ends, each with its triangles", async () => {
  // Rounds of 1/4 take 1/4 off both ends of each side, and (4 - pi) / 16 sq in off the top. Each is a quarter of a wall 1/2 across.
  const { solids: [s] } = await faced([...block(), { kind: "fillet", name: "Ease", into: "Block", edges: { straightAxis: "Z" }, r: 0.25 }]), quarter = wall(0.5, 1, 0.25);
  const end: [number, number] = [24 - (4 - Math.PI) * 0.0625, 0.007 * disc(0.5)], of = (a: number, b: number) => `Ease > round beside Block > l${a} and Block > l${b}`;
  areas(s!, { "Block > near": end, "Block > far": end, "Block > l1": 5.5, "Block > l2": 3.5, "Block > l3": 5.5, "Block > l4": 3.5, [of(1, 2)]: quarter, [of(2, 3)]: quarter, [of(3, 4)]: quarter, [of(1, 4)]: quarter });
  const round = named(s!.edges, `Block > near + ${of(2, 3)}`).round!;
  at(round.centre, [5.75, 3.75, 1], "the round's own centre on top, back right");
});

test("two blocks joined into one: the faces of both, and the level base is one face", async () => {
  // Tower, 2 x 2 x 3 on the same base inside the block: 2 of its 3 in stand clear of the top, which loses 4 sq in.
  const tower = [outline("Tower plan", [[2, 1], [4, 1], [4, 3], [2, 3]]), { kind: "extrude", name: "Tower", sketch: "Tower plan", distance: 3, way: "toward" }];
  const { solids } = await faced([...block(), ...tower, { kind: "combine", name: "Union", into: "Block", tool: "Tower", op: "join" }]);
  assert.deepEqual(solids.map((s) => s.name), ["Block"]);
  areas(solids[0]!, { "Block > near": 20, "Block > far": 24, "Block > l1": 6, "Block > l2": 4, "Block > l3": 6, "Block > l4": 4, "Tower > near": 4, "Tower > l1": 4, "Tower > l2": 4, "Tower > l3": 4, "Tower > l4": 4 });
});

test("a step that does not build: the faces are those of the shape that is shown, the solid as it was before it", async () => {
  const { solids: [s] } = await faced([...block(), ...drill, { kind: "fillet", name: "Too big", into: "Block", edges: { straightAxis: "Z" }, r: 5 }]);
  assert.match(s!.unbuilt!, /^Too big does not build/);
  areas(s!, { "Block > near": less(24, 0.5), "Block > far": less(24, 0.5), "Block > l1": 6, "Block > l2": 4, "Block > l3": 6, "Block > l4": 4, "Drill > o1": wall(0.5, 1) });
});

test("a step that waits on one that does not build: the faces are still those of the shape that is shown", async () => {
  const { solids: [s] } = await faced([...block(), { kind: "fillet", name: "Too big", into: "Block", edges: { straightAxis: "Z" }, r: 5 }, ...drill]);
  assert.deepEqual(s!.steps.map((x) => [x.sourceName, x.status]), [["Block", "ok"], ["Too big", "broken"], ["Drill", "skipped"]]);
  areas(s!, { "Block > near": 24, "Block > far": 24, "Block > l1": 6, "Block > l2": 4, "Block > l3": 6, "Block > l4": 4 });
});

test("a round hole across a round bar: where they cross is sent as a curve, with its ends and no centre", async () => {
  // The bar is 2 in across and 4 long about Z, the hole 1 in across along Y at Z 2. So the curves are on x^2 + y^2 = 1 and x^2 + (z - 2)^2 = 1/4, one in front and one behind.
  const { solids: [s] } = await faced([circles("Plan", [0, 0, 0], [0, 0, 2]), { kind: "extrude", name: "Bar", sketch: "Plan", distance: 4, way: "toward" },
    { ...circles("Dot", [0, 0, 0], [0, 2, 1]), plane: "front" }, { kind: "hole", name: "Drill", sketch: "Dot", into: "Bar", depth: "through" }]);
  look(s!);
  assert.deepEqual(s!.edges!.map((e) => e.name).sort(), ["Bar > far + Bar > o1", "Bar > near + Bar > o1"]);
  assert.ok(s!.curves!.some((c) => c.a[1] < 0) && s!.curves!.some((c) => c.a[1] > 0), "one in front and one behind");
  for (const c of s!.curves!) {
    assert.deepEqual([c.faces, Object.hasOwn(c, "round")], [["Bar > o1", "Drill > o1"], false]);
    for (const [x, y, z] of [c.a, c.b]) { close(Math.hypot(x, y), 1, "on the bar"); close(Math.hypot(x, z - 2), 0.5, "on the hole"); }
  }
});

test("rolled back with the marker: the faces of the solid as it is there", async () => {
  const drawn = [...block(), ...drill], plain = { "Block > near": 24, "Block > far": 24, "Block > l1": 6, "Block > l2": 4, "Block > l3": 6, "Block > l4": 4 };
  areas((await faced(drawn, { marker: 3 })).solids[0]!, plain);
  assert.equal((await faced(drawn, { marker: 4 })).solids[0]!.faces!.length, 7);
  assert.deepEqual((await faced(drawn, { marker: 0 })).solids, []);
  assert.deepEqual((await faced([])).solids, []);
});

test("two solids in one design: each has its own faces on its own triangles", async () => {
  // The second is 3 x 2 x 1, 10 in to the right.
  const { solids } = await faced([...block(), ...drill, { ...outline("Plan 2", [[0, 0], [3, 0], [3, 2], [0, 2]], [10, 0, 0]) }, { kind: "extrude", name: "Other", sketch: "Plan 2", distance: 1, way: "toward" }]);
  assert.deepEqual(solids.map((s) => s.name), ["Block", "Other"]);
  assert.equal(Object.keys(look(solids[0]!)).length, 7);
  areas(solids[1]!, { "Other > near": 6, "Other > far": 6, "Other > l1": 3, "Other > l2": 2, "Other > l3": 3, "Other > l4": 2 });
  at(named(solids[1]!.corners, "Other > near + Other > l2 + Other > l3").at, [13, 2, 1], "its back right top corner");
});

test("the plate with a lip stood upright and moved: the same names and areas, in their new places", async () => {
  const flat = await faced(bracket()), { solids: [s] } = await faced(bracket({ plane: "front", at: [20, 5, 7] }));
  const was = look(flat.solids[0]!), now = look(s!);
  assert.deepEqual(Object.keys(now).sort(), Object.keys(was).sort());
  for (const [name, a] of Object.entries(was)) close(now[name]!, a, name, 1e-3 * a);
  // Its near face looks at the front, at Y 5, and the steel goes back to Y 5.1196. The lip runs along Z 7 and comes 2 in forward from there.
  const T = 0.1196;
  for (const [name, way, out] of [["near", [0, -1, 0], -5], ["far", [0, 1, 0], 5 + T], ["left", [-1, 0, 0], -20], ["right", [1, 0, 0], 32], ["top", [0, 0, 1], 13], ["Lip > far", [0, 0, -1], -7], ["Lip > near", [0, 0, 1], 7 + T], ["Lip > tip", [0, -1, 0], -(3 + T)]] as const) {
    const f: PartFace = named(s!.faces, name);
    assert.ok(f.kind === "flat");
    at(f.normal, way, name);
    at([f.at[0] * way[0] + f.at[1] * way[1] + f.at[2] * way[2]], [out], name);
  }
  at(named(s!.edges, "Lip > far + Lip > hole").round!.centre, [26, 4 + T, 7], "the hole's centre underneath");
});

test("a place below zero with more than two decimals, and a name of 299 letters, are sent as they are", async () => {
  const long = "Very long name ".repeat(20).trim(), [plan, push] = block();
  const { solids: [s] } = await faced([{ ...plan!, at: [-3.14159, 0, -0.00001] }, { ...push!, name: long }, circles("Dot", [-3.14159, 0, 1], [1.23456, 2.00001, 0.40625]), { kind: "hole", name: "Drill", sketch: "Dot", into: long, depth: "through" }]);
  assert.equal(s!.name, long);
  const hole: PartFace = named(s!.faces, "Drill > o1"), base = named(s!.edges, `${long} > far + Drill > o1`).round!.centre;
  assert.ok(hole.kind === "cylinder");
  close(hole.r, 0.203125, "half of 13/32", 1e-9);
  [-1.90703, 2.00001, -0.00001].forEach((x, i) => close(base[i]!, x, `the hole's centre at the base [${i}]`, 1e-9));
});

test("a sketch drawn roughly and sized by its locks: the names are the sketch's, on the shape as sized", async () => {
  // Drawn 5 x 3, locked to 6 x 4.
  const rough = { ...outline("Plan", [[0, 0], [5, 0], [5, 3], [0, 3]]), locks: { k1: { horizontal: "l1" }, k2: { vertical: "l2" }, k3: { horizontal: "l3" }, k4: { vertical: "l4" }, k5: { fixed: "p1" }, k6: { size: "l1", value: 6 }, k7: { size: "l2", value: 4 } } };
  const dot = { ...circles("Dot", [0, 0, 1], [1, 1, 0.5]), locks: { k1: { fixed: "p1" }, k2: { size: "o1", value: 0.5 } } };
  const { solids: [s] } = await faced([rough, block()[1]!, dot, drill[1]!]);
  areas(s!, { "Block > near": less(24, 0.5), "Block > far": less(24, 0.5), "Block > l1": 6, "Block > l2": 4, "Block > l3": 6, "Block > l4": 4, "Drill > o1": wall(0.5, 1) });
});

test("200 holes in one block: 206 faces, each hole where it is drawn", async () => {
  // 21 x 11 x 1, 20 across by 10 deep, 1 in apart, 1/4 in each.
  const spots = Array.from({ length: 200 }, (_, i): [number, number, number] => [1 + (i % 20), 1 + Math.floor(i / 20), 0.25]);
  const drawn = [outline("Plan", [[0, 0], [21, 0], [21, 11], [0, 11]]), block()[1]!, circles("Dots", [0, 0, 1], ...spots), { kind: "hole", name: "Drill", sketch: "Dots", into: "Block", depth: "through" }];
  const { solids: [s] } = await faced(drawn), top = less(231, ...spots.map(([, , d]) => d));
  areas(s!, { "Block > near": top, "Block > far": top, "Block > l1": 21, "Block > l2": 11, "Block > l3": 21, "Block > l4": 11, ...Object.fromEntries(spots.map((_, i) => [`Drill > o${i + 1}`, wall(0.25, 1)])) });
  spots.forEach(([x, y], i) => at(named(s!.edges, `Block > near + Drill > o${i + 1}`).round!.centre, [x, y, 1], `hole ${i + 1}`));
});

test("a wrong value in the field: what is known of the design stays as it was", async () => {
  // 7 wide, which no other test here asks for: 28 cu in less the hole.
  const d = design([...block(7), ...drill]) as unknown as Design, known = () => solidsWith(buildAround(d).parts)[0]!.volume;
  assert.equal(known(), null);
  await post(base, { design: d });
  close(known()!, 28 - Math.PI / 16, "the block's volume");
  assert.equal((await post(base, { design: d, faces: "yes" })).status, 400);
  close(known()!, 28 - Math.PI / 16, "the block's volume after it");
});
