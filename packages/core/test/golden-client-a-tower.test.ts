// Client A's fireplace tower (goldens/cabinets/client_a_tower), rebuilt through the cabinet template (case.cabinet@1)
// from its settings in client-a-cabinets.ts: every body of his Fusion file, hinges included, matched by name and box but the
// differences pinned below, each group with its cause (docs/phase5/client-a-differences.md, fireplace tower groups 2 to 11). Dave
// OK'd them all as logged differences on 2026-12-11 ("OK, log them", goldens/KNOWN-DIFFERENCES.md). His print still waits for
// Brandon's markup of the cord holes (DECISIONS 2026-12-10, Client A 15). His names are mapped to the house names on the test side
// (clientAName); the golden file is never changed. Shop numbers are literals (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { cabinet, compareToGolden, goldenParts } from "../src/index.ts";
import { CLIENT_A, CLIENT_A_FILES, clientAName } from "./client-a-cabinets.ts";

const G = path.resolve(import.meta.dirname, "../../../goldens/cabinets");
const read = (f: string) => JSON.parse(fs.readFileSync(path.join(G, f), "utf8"));
const golden = goldenParts(read(`${CLIENT_A_FILES.tower}.json`), read(`${CLIENT_A_FILES.tower}.rules.json`)).map((g) => ({ ...g, name: clientAName("tower", g.name, g.box) }));
const H80 = "Hinge 80mm (Parts: Gerarden Weld-On Bullet Hinge 80mm (FSP080 size))";
/** His two placeholder barrels on each door; our two bullet hinges, 3 bodies each. */
const hinges = (doors: string[]) => doors.flatMap((d) => [
  ...["1", "2"].map((k) => `missing Hinge X-04838 weld-on barrel 3in - Door ${d} ${k}`),
  ...["Bottom", "Top"].flatMap((h) => ["brass bushing", "door half", "frame half (pin)"].map((b) => `extra ${H80} - Door ${d} ${h} - ${b}`)),
]);
const OPEN = ["30", "41.75", "67.75", "80.25"]; // his four open shelves' rails, by their bottoms

test("his fireplace tower, rebuilt: every Fusion body matched by name and box but the differences Dave OK'd on 2026-12-11", () => {
  const c = compareToGolden(cabinet.build(structuredClone(CLIENT_A.tower) as Record<string, unknown>).parts, golden, 1 / 64);
  const left = c.mismatches.map((m) => `${m.kind} ${m.name}`).sort();
  assert.deepEqual(left, [
    // 2. The 1/8 x 1 flange on the left door of the pair, which his file does not have (Client A 8; 11 Dec "Stop the flange short",
    // "Lap a full 1/2").
    "extra 1/8 Flange 1x25 - Door L",
    // 3. The side panel straps follow the panels (R36; DECISIONS 2026-12-09), 3/16 off his.
    ...["L", "R"].flatMap((d) => ["Bottom", "Top"].map((s) => `box 1/8x1.5 Strap ${s} - Side ${d} 17.625`)),
    // 5. Top gussets: R17, 3 on the 36 rail where his are 2 (Client A 13, "Keep R17; his counts logged").
    "box 11ga Top Gusset 3.72x1 Back", "box 11ga Top Gusset 3.72x1 Back", "box 11ga Top Gusset 3.72x1 Front", "box 11ga Top Gusset 3.72x1 Front",
    "extra 11ga Top Gusset 3.72x1 Back", "extra 11ga Top Gusset 3.72x1 Front",
    // 6. The backer by Brandon's formula, 33-1/2 x 91 (his v2 35-7/8 x 92-3/8), its 20 holes, 7 cord holes and slot as his (Client A 2, 15).
    "extra 16ga Backer 33.5x91 (20 screw holes, 7 x 2in cord holes, 15x5 cable slot behind the receiver)",
    "missing 16ga Backer Tower L 35.875x92.375 (20 screw holes, 7 x 2in cord holes, 15x5 cable slot behind the receiver)",
    // 7. The floor 1/4 off each side and 1/8 under the depth; his the full inside (R42; Client A 12).
    "extra 16ga Floor 35.5x17.875", "missing 16ga Cabinet Floor 36x18",
    // 8. His open shelves sit on 1x1 rails front and back; ours on angle ledgers (Client A 9, "his rails logged").
    ...OPEN.flatMap((z) => [`missing 1x1 Shelf Rail Back z${z} 36`, `missing 1x1 Shelf Rail Front z${z} 36`]),
    // 9. Four ledgers under each open shelf (front and back 34, 2 short as R42; ends 16) and the 2 ends under the door-bay shelf,
    // which his file does not draw (Client A 9; DECISIONS 2026-12-10 and 2026-12-11 ledgers, "2 short, as R42").
    "extra 1x1x1/8 Angle Shelf Ledger Left 16", "extra 1x1x1/8 Angle Shelf Ledger Right 16",
    ...["1", "2", "3", "4"].flatMap((k) => ["Back 34", "Front 34", "Left 16", "Right 16"].map((e) => `extra 1x1x1/8 Angle Shelf Ledger Open ${k} ${e}`)),
    // 10. Wood shelves 1/4 off each side and 5/16 under the depth, R42's middle wood shelf (Client A 9); his the whole frame on the
    // rails, and the door-bay shelf 1/16 under.
    ...["Open Shelf 1", "Open Shelf 2", "Open Shelf 3", "Open Shelf 4", "Shelf 1"].map((s) => `extra Ebony Oak Shelf 3/4 ${s} 35.5x17.6875`),
    ...["31.75", "43.5", "69.5", "82"].map((z) => `missing Ebony Oak Shelf 3/4 36x18 top z${z}`), "missing Ebony Oak Shelf 3/4 Door Bay 35.5x17.9375",
    // 11. The house hinge (R52; DECISIONS 2026-12-08): his 4 placeholder barrels, our 4 bullet hinges of 3 bodies.
    ...hinges(["L", "R"]),
  ].sort());
  assert.equal(left.length, 67);
  assert.equal(c.goldenCount, 89);
  assert.equal(c.matched, 62);
});
