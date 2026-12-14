// Client A's china hutch (goldens/cabinets/client_a_china_hutch), standing on the base, rebuilt through the cabinet
// template (case.cabinet@1) from its settings in client-a-cabinets.ts: every body of his Fusion file, hinges and handles included,
// matched by name and box but the differences pinned below, each group with its cause (docs/phase5/client-a-differences.md, china
// hutch groups 1 to 11). Dave OK'd them all as logged differences on 2026-12-11 ("OK, log them", goldens/KNOWN-DIFFERENCES.md).
// It is rebuilt unlit: his lights wait on the electrician for the driver's and switch's places (Dave 2026-12-11, "Electrician gives
// them"); lit with a test's own places, his 3 channels and 3 strips match (the second test). His names are mapped to the house
// names on the test side (clientAName); the golden file is never changed. Shop numbers are literals (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { cabinet, compareToGolden, goldenParts } from "../src/index.ts";
import { CLIENT_A, CLIENT_A_FILES, clientAName } from "./client-a-cabinets.ts";

const G = path.resolve(import.meta.dirname, "../../../goldens/cabinets");
const read = (f: string) => JSON.parse(fs.readFileSync(path.join(G, f), "utf8"));
const golden = goldenParts(read(`${CLIENT_A_FILES.hutch}.json`), read(`${CLIENT_A_FILES.hutch}.rules.json`)).map((g) => ({ ...g, name: clientAName("hutch", g.name, g.box) }));
const compare = (more: Record<string, unknown> = {}) => compareToGolden(cabinet.build({ ...structuredClone(CLIENT_A.hutch) as Record<string, unknown>, ...more }).parts, golden, 1 / 64);
const H80 = "Hinge 80mm (Parts: Gerarden Weld-On Bullet Hinge 80mm (FSP080 size))";
const DOORS = ["1", "2", "3", "4"];
/** His two placeholder barrels on each door; our two bullet hinges, 3 bodies each. */
const hinges = (doors: string[]) => doors.flatMap((d) => [
  ...["1", "2"].map((k) => `missing Hinge X-04838 weld-on barrel 3in - Door ${d} ${k}`),
  ...["Bottom", "Top"].flatMap((h) => ["brass bushing", "door half", "frame half (pin)"].map((b) => `extra ${H80} - Door ${d} ${h} - ${b}`)),
]);
const n = (k: number, line: string) => Array.from({ length: k }, () => line);
/** Group 8: his 3 aluminium channels and 3 LED strips, under the two shelf fronts and the top (R63). */
const LIGHTS = ["Shelf 1", "Shelf 2", "Top"].flatMap((r) => [`missing Alu LED Channel 1/2x5/16 - ${r} 84`, `missing LED Strip 24V - ${r} 84`]);

const DIFFERENCES = [
  // 1. The side panel straps follow the panels (R36; DECISIONS 2026-12-09), 3/16 off his.
  ...["L", "R"].flatMap((d) => ["Bottom", "Top"].map((s) => `box 1/8x1.5 Strap ${s} - Side ${d} 16.625`)),
  // 2. Top gussets: R17, 4 on the 86 rail where his are 3 (Client A 13, "Keep R17; his counts logged").
  ...n(3, "box 11ga Top Gusset 3.72x1 Back"), ...n(3, "box 11ga Top Gusset 3.72x1 Front"), "extra 11ga Top Gusset 3.72x1 Back", "extra 11ga Top Gusset 3.72x1 Front",
  // 3. The backer is Brandon's r3, 83-1/2 x 45 with 24 holes; his file holds the v2 (Client A 2, "the r3 DXFs are the record").
  "extra 16ga Backer 83.5x45 (24 screw holes)", "missing 16ga Backer Hutch 85.875x46.375 (24 screw holes, 0 x 2in cord holes)",
  // 4. The floor 1/4 off each side and 1/8 under the depth; his the full inside (R42; Client A 12).
  "extra 16ga Floor 85.5x16.875", "missing 16ga Hutch Floor 86x17",
  // 5. The shelves 1/8 under the depth where his are 1/16 (R42; Client A 12).
  ...n(2, "extra 16ga Shelf 85.5x16.875"), "missing 16ga Shelf Hutch z54 85.5x16.9375", "missing 16ga Shelf Hutch z68.5 85.5x16.9375",
  // 6. A ledger under each end of each shelf, which his file does not draw (DECISIONS 2026-12-10 "Copy earlier builds"; his front
  // and back ledgers match ours, 2 short, since "2 short, as R42", 2026-12-11).
  ...["1", "2"].flatMap((k) => ["Left", "Right"].map((e) => `extra 1x1x1/8 Angle Shelf Ledger ${k} ${e} 15`)),
  // 7. (The tie bolts, a fault fixed 11 Dec, match his.) 8. Unlit: his lights wait on the electrician (Dave 2026-12-11).
  ...LIGHTS,
  // 9. Glass: 3/16 plate at angle OD - 5/8, taped and glued (R61; Client A 10); his 1/4 wire glass at OD - 1/4, a wire body in each.
  ...DOORS.flatMap((d) => [`extra Glass 3/16 Plate - Door ${d} 16.875x41.375`, `missing Glass 3/16 Plate - Door ${d}`, `missing Diamond Wire 1-1/8 (in the glass) - Door ${d} 17.25x41.75`]),
  // 10. The house hinge (R52; DECISIONS 2026-12-08): his 8 placeholder barrels, our 8 bullet hinges of 3 bodies.
  ...hinges(DOORS),
  // 11. The door catch on the lower shelf's front edge, no tab (R59); his 4 tabs at mid-height.
  ...DOORS.flatMap((d) => [`box Door Catch Magnet 1/2 on 1/4-20 Bolt - Door ${d}`, `missing 11ga Magnet Tab 1.25x1.5 - Door ${d}`]),
];

test("his china hutch, rebuilt unlit: every Fusion body matched by name and box but the differences Dave OK'd on 2026-12-11", () => {
  const c = compare();
  assert.deepEqual(c.mismatches.map((m) => `${m.kind} ${m.name}`).sort(), [...DIFFERENCES].sort());
  assert.equal(DIFFERENCES.length, 82);
  assert.equal(c.goldenCount, 143);
  assert.equal(c.matched, 99);
});

test("his china hutch lit with a test's own driver and switch places: his 3 channels and 3 strips match too (R63, Client A 11)", () => {
  const c = compare({ lights: { driver: { x: 84, y: 18, z: 2.5 }, switch: { x: 86, y: 6, z: 46 } } });
  assert.deepEqual(c.mismatches.map((m) => `${m.kind} ${m.name}`).sort(), DIFFERENCES.filter((l) => !LIGHTS.includes(l)).sort());
  assert.equal(c.matched, 105);
});
