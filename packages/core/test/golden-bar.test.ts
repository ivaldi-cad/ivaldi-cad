// Client C's wet bar 82x30x36 v8, the bar golden (prep.md order 3; DECISIONS
// 2026-12-08: "consoles and bars rest on Client D Mae and Client C"). Her
// files are copied unchanged, signed by Dave 2026-12-10 (Client C question 3).
// Dave decided the template builds the house way (back frame 1 in in, 3 front top
// gussets). Her bar was built to her own change list (v4, 14 Nov), so it leaves
// the house in more places; each is pinned here as measured from her file. Dave
// answered them on 10 Dec (DECISIONS): her three choices became settings, and her
// v8 is rebuilt in bar-client-c.test.ts with the rest logged on KNOWN-DIFFERENCES.
// Shop numbers are literals here (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { goldenParts, type GoldenPart } from "../src/index.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const G = path.join(ROOT, "goldens");
const read = (f: string) => JSON.parse(fs.readFileSync(path.join(G, "bars", f), "utf8"));
const rules = read("client-c-v8.rules.json");
const golden = goldenParts(read("Client_C_Bar_v8_shop.json"), rules);
const chunkOf = (g: GoldenPart) => Object.entries(rules.chunks as Record<string, string[]>)
  .filter(([, pats]) => pats.some((re) => new RegExp(re).test(g.name))).map(([k]) => k);
const named = (re: RegExp) => golden.filter((g) => re.test(g.name));
const one = (re: RegExp) => { const n = named(re); assert.equal(n.length, 1, `${re}: ${n.length} bodies`); return n[0]!.box; };
const r4 = (b: readonly number[]) => b.map((x) => +x.toFixed(4));

const SAW = "shop/Client C - Wet Bar v8 - Saw Cut List.pdf";
test("the frozen golden copies are the files the shop was sent on 12/07 (hashes pinned)", () => {
  const files: Record<string, string> = {
    "bars/Client_C_Bar_v8_shop.json": "0b732b8dda201cb4db49433a143c279a3343a9a4d6aad75c3b2bcfe0f4c0ce48",
    "drawings/Client C - Wet Bar 82x30x36 v8 - Shop Drawing.pdf": "017e358500597131d9ff26ba4347da45916291114e8a9da992b882293762a007",
    [SAW]: "f9dd7f4a7893659fc7e64aa69e39ef81343401ba6c8d486bfb2553f712ff19cd",
    "laser/client-c-v8/Backer freezer bay 26 x 33 - 14x14 opening - 16ga - QTY 1.dxf": "c593025a83ef457af881c82c9fb1b125f6f7bed9143aa72330d0805e16f391ff",
    "laser/client-c-v8/Backer fridge bay 26 x 33 - 14x14 opening - 16ga - QTY 1.dxf": "ee33a2b9923c3a11fa7bcae7a1468c92f460503b666a567421c0cbe46781c120",
    "laser/client-c-v8/Backer sink bay 26.5 x 33 - 12x10 opening - 16ga - QTY 1.dxf": "46c9b63b984433182349d1ded13cf1559b358b33bead51538a9d8c9152c42e87",
    "laser/client-c-v8/Divider 24.9375 x 31.4375 - 16ga - QTY 2.dxf": "d1fcf8227f616e85d0d9ee3c5bff0306c38a26f830d18df80b38ffc3a7e057ca",
    "laser/client-c-v8/Floor sink bay 27 x 24.875 - 16ga - QTY 1.dxf": "e561e13571d0b0308329c8d6d798659bf6358681fea9b5edf0245a2d47776837",
    "laser/client-c-v8/Side panel 23.375 x 30.875 - 16ga HRPO - QTY 2.dxf": "7856ff770d8fb0e175540c8e1f55857227b00dfcbbd9463b6b077575cdd166b2",
    "laser/client-c-v8/Top gusset rotated slot 3.72 x 1 - 11ga - QTY 11.dxf": "42a2e57181bb96550187da20a5b48263fb552da7170c5d07ac6d08b05db78c95",
  };
  for (const [f, h] of Object.entries(files)) assert.equal(createHash("sha256").update(fs.readFileSync(path.join(G, f))).digest("hex"), h, f);
  assert.deepEqual(fs.readdirSync(path.join(G, "laser/client-c-v8")).sort(), Object.keys(files).filter((f) => f.startsWith("laser/")).map((f) => path.basename(f)).sort());
});

test("the golden sits on the case-goods datum: its top is X 0 to 82, Y 0 to 30, on 34-1/2 legs", () => {
  assert.deepEqual(r4(one(/^Wood Top 82x30x1\.5 /)), [0, 82, 0, 30, 34.5, 36]);
});

test("every golden body belongs to exactly one part of the case builder", () => {
  const counts: Record<string, number> = {};
  for (const g of golden) {
    const c = chunkOf(g);
    assert.equal(c.length, 1, `${g.name}: in ${c.length} chunks (${c.join(", ")})`);
    counts[c[0]!] = (counts[c[0]!] ?? 0) + 1;
  }
  assert.equal(golden.length, 66);
  assert.deepEqual(counts, { "5a carcass": 24, "5b bays, doors, panels, mesh, hardware": 36, "5d interior": 6 });
});

// ---- the saw list, typed from the PDF and read back from it, so the transcription is proved (HANDOFF 8.1).
// Each section: member, then [qty, length, cut, where] as the sheet prints them.
const SAW_ROWS: [string, [number, string, string, string][]][] = [
  ["2X2 TUBE", [[4, "34-1/2", "90/90", "Legs"], [2, "24", "90/90", "Side bottom rails (on the floor)"]]],
  ["2X1 TUBE", [
    [1, "78", "90/90", "Back bottom rail (on the floor)"],
    [2, "34-1/2", "90/90", "Front stiles, fridge|sink + sink|freezer"],
    [2, "31-1/2", "90/90", "Back stiles, between the bottom + top rails"],
    [5, "25", "90/90", "Depth rails, top + bottom, each side of the sink bay (4); front bottom rail, sink bay, on the floor (1)"],
    [2, "24", "90/90", "Side top rails"],
  ]],
  ["1X1 TUBE", [
    [2, "32", "45/45", "Sink door frame, sides"], [2, "25-1/2", "45/45", "Sink door frame, top/bottom"],
    [1, "78", "90/90", "Back top rail"], [1, "25", "90/90", "Front top rail, sink bay only"],
  ]],
  ["1X1X1/8 ANGLE", [
    [4, "31-1/2", "45/45", "Side panel frame, front + back"], [2, "30", "45/45", "Sink door frame, sides"],
    [4, "24", "45/45", "Side panel frame, top/bottom"], [2, "23-1/2", "45/45", "Sink door frame, top/bottom"],
  ]],
  ["1/8 X 1-1/2 FLAT", [[4, "23-5/8", "90/90", "Side panel straps, top + bottom (2 per side)"]]],
];

test("the saw list as typed is the PDF's, row for row: 5 members, 40 pieces", () => {
  const r = spawnSync("python", [path.join(ROOT, "tools/pdf_text.py"), path.join(G, SAW)], { encoding: "utf8", maxBuffer: 2 ** 26 });
  assert.equal(r.status, 0, r.stderr);
  const text: string = JSON.parse(r.stdout)[0].pages.join("\n");
  const lines = text.split("\n");
  const got: [string, [number, string, string, string][]][] = [];
  for (const l of lines) {
    const h = l.match(/^■\s+(.+?)\s+(\d+) pcs$/);
    if (h) { got.push([h[1]!, []]); continue; }
    const row = l.match(/^☐ (\d+) (\S+) (\d+\/\d+) (.+)$/);
    if (row && got.length) got.at(-1)![1].push([+row[1]!, row[2]!, row[3]!, row[4]!]);
  }
  assert.deepEqual(got, SAW_ROWS);
  for (const [m, rows] of SAW_ROWS) {
    const n = rows.reduce((k, x) => k + x[0], 0);
    assert.ok(lines.some((l) => new RegExp(`^\\u25a0\\s+${m.replace(/[/.]/g, "\\$&")}\\s+${n} pcs$`).test(l)), `${m}: ${n} pcs`);
  }
  assert.ok(lines.includes("Total: 40 pieces. Use drops from stock on hand first if they are long enough."));
  assert.equal(SAW_ROWS.reduce((k, [, rows]) => k + rows.reduce((j, x) => j + x[0], 0), 0), 40);
});

// ---- where her bar leaves the house construction, measured from her file (docs/phase5/bar-differences.md).
test("decided by Dave (8 Dec, house way): her back frame is flush with the back legs, and her front top rail has 2 gussets", () => {
  const legBack = one(/^2x2 Leg BL /)[3]!;
  assert.equal(legBack, 29);
  // House: the back frame 1 in in from the back face of the back legs (case-goods-common section 1).
  for (const re of [/^1x1 Back Top Rail /, /^2x1 Back Bottom Rail /, /^2x1 Back Stile Fridge\|Sink /, /^2x1 Back Stile Sink\|Freezer /]) {
    assert.equal(legBack - one(re)[3]!, 0, `${re}: recess 0, the house 1`);
  }
  // House: 3 a rail up to 60 in (R17, DECISIONS 2026-12-08); her 25 in sink front rail has 2.
  assert.equal(named(/^11ga Top Gusset 3\.72x1 Front Sink Rail /).length, 2);
});

test("follows from the gusset count Dave set (8 Dec): her 78 in back rail has 5 gussets, the count gives 4", () => {
  const back = one(/^1x1 Back Top Rail /);
  assert.equal(back[1]! - back[0]!, 78);
  assert.equal(named(/^11ga Top Gusset 3\.72x1 Back /).length, 5);
  assert.equal(3 + Math.floor((78 - 60) / 16), 4, "3 a rail up to 60 in, one more for each full 16 in beyond");
});

test("her choice, a setting since 10 Dec (top_flush_ends): her top is flush at the ends (R31 is 1 in all round); the front and back overhang 1", () => {
  assert.deepEqual([one(/^2x2 Leg FL /)[0], one(/^2x2 Leg FR /)[1]], [0, 82]);
  assert.deepEqual([one(/^2x2 Leg FL /)[2], one(/^2x2 Leg BL /)[3]], [1, 29]);
});

test("her choice, a setting since 10 Dec (no_toe): every bottom rail sits on the floor, no toe (R32 is 2 in)", () => {
  for (const re of [/^2x2 Side L Bottom Rail /, /^2x2 Side R Bottom Rail /, /^2x1 Back Bottom Rail /, /^2x1 Front Bottom Rail - Sink Bay /, /^2x1 Bottom Depth Rail /]) {
    for (const g of named(re)) assert.deepEqual([g.box[4], g.box[5]], [0, 2], g.name);
  }
  // The front stiles run to the floor beside the open appliance bays.
  for (const g of named(/^2x1 Stile /)) assert.deepEqual([g.box[4], g.box[5]], [0, 34.5], g.name);
});

test("her choice, a setting since 10 Dec (on_floor): the fridge and freezer bays have no front rails and no floor; the appliances stand on the room floor, 24-1/2 wide", () => {
  const bays = [[2, 26.5], [55.5, 80]];
  for (const [x0, x1] of bays) {
    assert.equal(x1! - x0!, 24.5, "her opening; the house HOLD is 25 x 35 (bars.md)");
    const over = golden.filter((g) => /Front (Top|Bottom) Rail|^16ga Floor/.test(g.name) && g.box[0]! < x1! - 1e-6 && g.box[1]! > x0! + 1e-6);
    assert.deepEqual(over.map((g) => g.name), [], `bay ${x0} to ${x1}`);
  }
  assert.deepEqual(named(/^16ga Floor /).map((g) => g.name), ["16ga Floor - Sink Bay 27x24.875"]);
  // With no front rail over those bays, the top's front is held by gussets on the side and depth rails, 8 in back (v7 note).
  const sideGussets = named(/^11ga Top Gusset 3\.72x1 (Side|Depth Rail) /);
  assert.equal(sideGussets.length, 4);
  for (const g of sideGussets) assert.deepEqual([g.box[2], g.box[3]], [6.14, 9.86], g.name);
  // And two 2x1 depth rails, top and bottom, at each sink-bay stile tie the front to the back.
  assert.equal(named(/^2x1 (Top|Bottom) Depth Rail /).length, 4);
});

test("decided by Dave (10 Dec, house way, logged): her dividers stand on the sink floor (the house sets them 1 in up), and her back is three backers, one a bay", () => {
  const floorTop = one(/^16ga Floor - Sink Bay /)[5]!;
  for (const g of named(/^16ga Divider /)) assert.ok(Math.abs(g.box[4]! - floorTop) < 0.001, `${g.name}: z ${g.box[4]} on the floor at ${floorTop}`);
  assert.deepEqual(named(/^16ga Backer - /).map((g) => r4([g.box[0]!, g.box[1]!])), [[1.25, 27.25], [27.75, 54.25], [54.75, 80.75]]);
});
