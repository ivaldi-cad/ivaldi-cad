// Client D's Mae media console v3 r7, the first case-goods golden
// (prep.md order 2), compared chunk by chunk as Phase 5 builds it: chunk 5a
// builds the carcass, and every golden part of the carcass must match by name
// and box (HANDOFF 8.2, 1/64"). Every other golden part is named by the chunk
// that will build it, so none is left out without being counted.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { caseGoods, compareToGolden, cutList, goldenParts, toSixteenths, type GoldenPart } from "../src/index.ts";

const DIR = path.resolve(import.meta.dirname, "../../../goldens/consoles");
const read = (f: string) => JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8"));
const rules = read("client-d-v3r7.rules.json");
const golden = goldenParts(read("Client_D_v3_r7.json"), rules);
const chunkOf = (g: GoldenPart) => Object.entries(rules.chunks as Record<string, string[]>)
  .filter(([, pats]) => pats.some((re) => new RegExp(re).test(g.name))).map(([k]) => k);

test("the frozen golden copy is the file exported on 19 Nov (hash pinned)", async () => {
  const { createHash } = await import("node:crypto");
  const h = createHash("sha256").update(fs.readFileSync(path.join(DIR, "Client_D_v3_r7.json"))).digest("hex");
  assert.equal(h, "761b486aff8f0c5c1834a0012ed11163bfea82df814c2d1fffd2e0477b22d586");
});

test("the golden sits on the case-goods datum: its top is X 0 to 57, Y 0 to 20, on 15-3/4 legs", () => {
  const top = golden.filter((g) => / Top 57x20x1\.5 /.test(g.name));
  assert.equal(top.length, 1);
  assert.deepEqual(top[0]!.box.map((x) => +x.toFixed(4)), [0, 57, 0, 20, 15.75, 17.25]);
});

test("every golden part belongs to exactly one Phase 5 chunk", () => {
  const counts: Record<string, number> = {};
  for (const g of golden) {
    const c = chunkOf(g);
    assert.equal(c.length, 1, `${g.name}: in ${c.length} chunks (${c.join(", ")})`);
    counts[c[0]!] = (counts[c[0]!] ?? 0) + 1;
  }
  // 111 bodies; every angle here is one body, so nothing merges.
  assert.equal(golden.length, 111);
  assert.deepEqual(counts, { "5a carcass": 23, "5b bays, doors, panels, mesh, hardware": 82, "5d interior": 6 });
});

test("chunk 5a: every carcass part of the golden matched by name and box within 1/64, same count, nothing extra", () => {
  const built = caseGoods.carcass(read("client-d-v3r7.carcass.json").params);
  const want = golden.filter((g) => chunkOf(g)[0] === "5a carcass");
  const c = compareToGolden(built.parts, want);
  assert.deepEqual(c.mismatches, []);
  assert.equal(c.ourCount, 23);
  assert.equal(c.goldenCount, 23);
  assert.equal(c.matched, 23);
  // The gussets are the shop file's true outline, 3.7172 over its rounds; Fusion modelled a 3.72 box.
  assert.ok(c.worst <= 0.0015, `worst ${c.worst}`);
});

// ---- chunks 5b and 5d: bays, doors, hinges, catches, side panels, mesh, handles; the floor, dividers and backer.
const HANDLE = /^Body[123]$/;
const fronts = () => caseGoods.build(read("client-d-v3r7.case.json").params);

test("chunks 5a, 5b and 5d: every golden part of Client D's console matched by name and box, except the differences pinned here", () => {
  const built = fronts();
  const want = golden.filter((g) => !HANDLE.test(g.name));
  assert.equal(want.length, 111 - 6);
  // Client D's handles were exported at the origin: they are compared in their own test below, placed as his script placed them.
  const c = compareToGolden(built.parts.filter((p) => !(p.shape === "item" && p.stock === "handle stainless")), want);
  const got = c.mismatches.map((m) => `${m.kind} ${m.name}${m.kind === "box" ? ` ${m.detail.split(" (")[0]}` : ""}`).sort();
  // Built to R36 with Dave's OK (goldens/KNOWN-DIFFERENCES.md): Client D's side straps sit at the angle OD + 1/8, ours flush with the panel edge.
  const knownSideStraps = ["L", "R"].flatMap((s) => ["Bottom", "Top"].map((p) => `box 1/8x1.5 Strap ${p} - Side ${s} 13.625 off by 0.1875"`));
  // Built to R36 with Dave's OK (KNOWN-DIFFERENCES, "Flush, per R36"): his door straps sit at OD + 1/8 too ...
  const knownDoorStraps = ["L", "R"].flatMap((s) => ["Bottom", "Top"].map((p) => `box 1/8x1.5 Strap ${p} - Door ${s} Walnut 10.625 off by 0.1875"`));
  // ... and his door boards are 2-11/16 + 5 + 2-11/16 (the house helper drops a board when a filler is under 1/2);
  // R48a as written (floor(10-3/8 / 5) = 2 boards) gives 3/16 + 5 + 5 + 3/16 (KNOWN-DIFFERENCES, "R48a as written").
  const knownDoorBoards = ["L", "R"].flatMap((s) => [
    `box Walnut Plank 3/4 - Door ${s} 5x4.125 off by 2.5000"`,
    `missing Walnut Plank 3/4 - Door ${s} 2.6875x4.125`, `missing Walnut Plank 3/4 - Door ${s} 2.6875x4.125`,
    `extra Walnut Plank 3/4 - Door ${s} 0.1875x4.125`, `extra Walnut Plank 3/4 - Door ${s} 0.1875x4.125`, `extra Walnut Plank 3/4 - Door ${s} 5x4.125`,
  ]);
  assert.deepEqual(got, [...knownSideStraps, ...knownDoorStraps, ...knownDoorBoards].sort());
  assert.equal(c.goldenCount, 105);
  assert.equal(c.ourCount, 107, "4 door boards a door under R48a, 3 in the golden");
  assert.equal(c.matched, 105 - 4 - 4 - 2 - 4);
  assert.ok(c.worst <= 2.5 + 1e-9);
});

test("chunk 5b: the side-strap, door-strap and door-board differences are on KNOWN-DIFFERENCES with Dave's dated OKs", () => {
  const kd = fs.readFileSync(path.resolve(import.meta.dirname, "../../../goldens/KNOWN-DIFFERENCES.md"), "utf8");
  const row = kd.split("\n").find((l) => l.startsWith("| Client D Mae console v3 r7") && /side-panel straps/.test(l));
  assert.ok(row, "row for Client D's side straps");
  assert.match(row, /R36/);
  assert.match(row, /3\/16 from ours/);
  assert.ok(row.trim().endsWith(`| Dave, 2026-12-08: "Take all 7 picks" |`), row);
  const doorStraps = kd.split("\n").find((l) => l.startsWith("| Client D Mae console v3 r7") && /door-panel straps/.test(l));
  assert.ok(doorStraps, "row for Client D's door straps");
  assert.match(doorStraps, /R36/);
  assert.match(doorStraps, /Strap Bottom - Door L Walnut 10\.625/);
  assert.match(doorStraps, /3\/16 from ours/);
  assert.ok(doorStraps.trim().endsWith(`| Dave, 2026-12-08: "Flush, per R36" |`), doorStraps);
  const boards = kd.split("\n").find((l) => l.startsWith("| Client D Mae console v3 r7") && /door boards/.test(l));
  assert.ok(boards, "row for Client D's door boards");
  assert.match(boards, /R48a/);
  assert.match(boards, /3\/16 \+ 5 \+ 5 \+ 3\/16/);
  assert.match(boards, /2-11\/16 \+ 5 \+ 2-11\/16/);
  assert.ok(boards.trim().endsWith(`| Dave, 2026-12-08: "R48a as written" |`), boards);
});

test("chunk 5b: Client D's two Stainless Handles were exported unplaced at the origin; ours are his part placed as his design script placed it", () => {
  const h = golden.filter((g) => HANDLE.test(g.name));
  assert.equal(h.length, 6, "Body1 to Body3, twice");
  for (const g of h) assert.ok(g.box[0] >= -3 && g.box[1] <= 3 && g.box[2] >= -0.25 && g.box[3] <= 0.25 && g.box[4] >= 0 && g.box[5] <= 1.51, `${g.name} at the origin`);
  const ours = fronts().parts.filter((p) => p.shape === "item" && p.stock === "handle stainless");
  assert.equal(ours.length, 2);
  // Dave, 8 Dec ("Latch side, mid-height"): client-d-mae-media-console-v2.py door() puts B.handle(c, (lx, yf, mid), 'v') on the
  // latch tube's centre line (17-1/4 on Door L, 39-3/4 on Door R), on the door's face (y 1), at the door's mid-height (9-3/8),
  // the bar vertical and the posts standing off the face toward the front (gfb.place_handles: part x to world z, part z to world -y).
  const place = (b: readonly number[], c: [number, number, number]) => [c[0] - b[3]!, c[0] - b[2]!, c[1] - b[5]!, c[1] - b[4]!, c[2] + b[0]!, c[2] + b[1]!];
  const parts3 = h.slice(0, 3).map((g) => g.box);
  for (const [role, c] of [["door.L.handle", [17.25, 1, 9.375]], ["door.R.handle", [39.75, 1, 9.375]]] as const) {
    const p = ours.find((x) => x.role === role);
    assert.ok(p && p.shape === "item" && p.qty === 1 && p.bodies?.length === 3, role);
    const got = p.bodies!.map((b) => b.box.map((x) => +x.toFixed(4))).sort((m, n) => m[4]! - n[4]! || m[2]! - n[2]!);
    const want = parts3.map((b) => place(b, [...c]).map((x) => +x.toFixed(4))).sort((m, n) => m[4]! - n[4]! || m[2]! - n[2]!);
    assert.deepEqual(got, want, role);
  }
});

test("chunk 5b: Client D's steel and strap cut list is the saw list's (Nov 16) line for line: member, quantity, length, cut and order", () => {
  const cl = cutList(fronts().parts);
  const row = (l: { member: string; qty: number; length: number; cut: string }) => [l.member, l.qty, toSixteenths(l.length) / 16, l.cut];
  // "Client D - Mae Media Console v3 - Saw Cut List.pdf" (SD), read with tools/pdf_text.py; its "where" wording is the shop's own.
  assert.deepEqual(cl.steel.map(row), [
    ["2x2 tube", 4, 15.75, "90/90"], ["2x2 tube", 2, 14, "90/90"],
    ["2x1 tube", 2, 51, "90/90"], ["2x1 tube", 2, 14, "90/90"], ["2x1 tube", 8, 10.75, "90/90"],
    ["1x1 tube", 4, 13, "45/45"], ["1x1 tube", 4, 11.25, "45/45"], ["1x1 tube", 2, 51, "90/90"],
    ["1x1x1/8 angle", 4, 14, "45/45"], ["1x1x1/8 angle", 8, 11, "45/45"], ["1x1x1/8 angle", 4, 10.75, "45/45"],
    ["1x1x1/8 angle", 4, 4.75, "45/45"], ["1x1x1/8 angle", 4, 4.5, "45/45"],
  ]);
  assert.deepEqual(cl.straps.map(row), [["1/8 x 1-1/2 strap", 4, 13.625, "90/90"], ["1/8 x 1-1/2 strap", 4, 10.625, "90/90"]]);
  assert.equal(cl.steel.reduce((n, l) => n + l.qty, 0) + cl.straps.reduce((n, l) => n + l.qty, 0), 60, "Total: 60 pieces");
  // Mesh is hand cut, in its own section, never a laser line (R72).
  assert.deepEqual(cl.mesh.map((l) => [l.qty, l.sizeText]), [[2, "10-3/8 x 3-7/8"]]);
  assert.ok(cl.laser.every((l) => !/mesh/i.test(l.material)));
  // Laser: the 6 shop gussets and 2 magnet tabs, then the interior as his r6 laser pack has it (floors 2 end and 1 centre, 2 dividers, 1 backer).
  assert.deepEqual(cl.laser.map((l) => [l.qty, l.material, l.sizeText]), [[6, "11 ga", "3-11/16 [3.7172] x 1"], [2, "11 ga", "1-1/4 x 1-1/2"],
    [2, "16 ga", "15-1/4 [15.2188] x 13-7/8"], [1, "16 ga", "19-15/16 x 13-7/8"], [2, "16 ga", "13-15/16 x 9-3/4"], [1, "16 ga", "48-1/2 x 12-1/4"]]);
  // The saw list has no hardware lines. The backer screws are on his r7 set's sheet 4 HARDWARE ("10  #10 self-tapping
  // screw  backer to the back frame"), found in chunk 5f (R57 test in case-interior.test.ts).
  assert.deepEqual(cl.hardware.map((l) => [l.item, l.qty, l.orderedBy]), [
    ["Leg plug, 2x2", 4, "Brandon"], ["GRK cabinet screw 1-1/4 (T15)", 12, "Kyle or Tone"],
    ["Weld-on bullet hinge 80 mm (X-04838)", 4, "Brandon"], ["1/2 neodymium magnet on a 1/4-20 bolt (door catch)", 2, "Brandon"], ["Stainless Handle", 2, "Brandon"],
    ["#10 self-tapping screw", 10, "Kyle or Tone"],
  ]);
});
