// Client A's wall display (goldens/cabinets/client_a_display), hung, rebuilt through the cabinet template
// (case.cabinet@1) from its settings in client-a-cabinets.ts: every body of his Fusion file, hinges and handles included, matched by
// name and box but the differences pinned below, each group with its cause (docs/phase5/client-a-differences.md, wall display
// groups 1 to 10). Dave OK'd them all as logged differences on 2026-12-11 ("OK, log them", goldens/KNOWN-DIFFERENCES.md). His
// print still waits for Brandon's markup (DECISIONS 2026-12-10, Client A 15). His names are mapped to the house names on the test
// side (clientAName); the golden file is never changed. Shop numbers are literals (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { cabinet, compareToGolden, goldenParts } from "../src/index.ts";
import { CLIENT_A, CLIENT_A_FILES, clientAName } from "./client-a-cabinets.ts";

const G = path.resolve(import.meta.dirname, "../../../goldens/cabinets");
const read = (f: string) => JSON.parse(fs.readFileSync(path.join(G, f), "utf8"));
const golden = goldenParts(read(`${CLIENT_A_FILES.display}.json`), read(`${CLIENT_A_FILES.display}.rules.json`)).map((g) => ({ ...g, name: clientAName("display", g.name, g.box) }));
const H80 = "Hinge 80mm (Parts: Gerarden Weld-On Bullet Hinge 80mm (FSP080 size))";
const DOORS = ["1", "2", "3", "4"];
/** His two placeholder barrels on each door; our two bullet hinges, 3 bodies each. */
const hinges = (doors: string[]) => doors.flatMap((d) => [
  ...["1", "2"].map((k) => `missing Hinge X-04838 weld-on barrel 3in - Door ${d} ${k}`),
  ...["Bottom", "Top"].flatMap((h) => ["brass bushing", "door half", "frame half (pin)"].map((b) => `extra ${H80} - Door ${d} ${h} - ${b}`)),
]);
const n = (k: number, line: string) => Array.from({ length: k }, () => line);

test("his wall display, rebuilt: every Fusion body matched by name and box but the differences Dave OK'd on 2026-12-11", () => {
  const c = compareToGolden(cabinet.build(structuredClone(CLIENT_A.display) as Record<string, unknown>).parts, golden, 1 / 64);
  const left = c.mismatches.map((m) => `${m.kind} ${m.name}`).sort();
  assert.deepEqual(left, [
    // 1. The side panel straps follow the panels (R36; DECISIONS 2026-12-09), 3/16 off his.
    ...["L", "R"].flatMap((d) => ["Bottom", "Top"].map((s) => `box 1/8x1.5 Strap ${s} - Side ${d} 6.625`)),
    // 2. How it hangs: a 2x2 rail flush with the back legs' backs, two keyhole plates on it and two pads on the back legs' feet,
    // where his is a 2x1 rail lagged to the studs (DECISIONS 2026-12-10, "Hanging an upper", "Where an upper's 2x2 back top rail sits").
    "extra 2x2 Back Top Rail (hanging) 78", "missing 2x1 Back Top Rail (wall mount: lag into studs) 78",
    "extra 11ga Mounting Plate - keyhole 2x2 (x 34)", "extra 11ga Mounting Plate - keyhole 2x2 (x 50)", "extra 11ga Spacer Pad 2x2 - back leg L", "extra 11ga Spacer Pad 2x2 - back leg R",
    // 3. Top gussets: R17, 4 on the 78 front rail where his are 3, and 4 on the hanging rail where he has none (Client A 13;
    // DECISIONS 2026-12-11, "Gussets on a hung case's back rail").
    ...n(3, "box 11ga Top Gusset 3.72x1 Front"), "extra 11ga Top Gusset 3.72x1 Front", ...n(4, "extra 11ga Top Gusset 3.72x1 Back"),
    // 4. The R57 backer, 75-1/2 x 31-1/4 with 17 holes, stopping under the hanging rail; his 77-7/8 x 34-3/8 to the top, 14 holes
    // (DECISIONS 2026-12-10, "Hanging an upper").
    "extra 16ga Backer 75.5x31.25 (17 screw holes)", "missing 16ga Backer Display 77.875x34.375 (14 screw holes, 0 x 2in cord holes)",
    // 5. A ledger under each end of the floor and both shelves, which his file does not draw (his front and back ledgers match ours,
    // 2 short, since "2 short, as R42", 2026-12-11; DECISIONS 2026-12-11, "A 3/4 plank floor").
    ...["1", "2", "Floor"].flatMap((k) => ["Left", "Right"].map((e) => `extra 1x1x1/8 Angle Shelf Ledger ${k} ${e} 5`)),
    // 6. The back frame is the front's members: back stiles at each end and behind front stiles 2 and 4 (CG 1; DECISIONS 2026-12-09).
    ...["2", "4", "L", "R"].map((s) => `extra 2x1 Back Stile ${s} 30.5`),
    // 8. Wood shelves 5/16 under the depth, R42's middle wood shelf, where his are 1/16 under (Client A 9).
    "extra Ebony Oak Shelf 3/4 Shelf 1 77.5x6.6875", "extra Ebony Oak Shelf 3/4 Shelf 2 77.5x6.6875",
    "missing Ebony Oak Shelf 3/4 Shelf 1 77.5x6.9375", "missing Ebony Oak Shelf 3/4 Shelf 2 77.5x6.9375",
    // 9. Glass: 3/16 plate at angle OD - 5/8 (R61; Client A 10); his 1/8 glass at OD - 1/4.
    ...DOORS.flatMap((d) => [`extra Glass 3/16 Plate - Door ${d} 14.875x29.375`, `missing Glass 3/16 Plate - Door ${d}`]),
    // 10. The house hinge (R52; DECISIONS 2026-12-08): his 8 placeholder barrels, our 8 bullet hinges of 3 bodies.
    ...hinges(DOORS),
  ].sort());
  assert.equal(left.length, 74);
  assert.equal(c.goldenCount, 118);
  assert.equal(c.matched, 95);
});
