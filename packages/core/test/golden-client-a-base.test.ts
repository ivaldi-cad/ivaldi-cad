// Client A's china base (goldens/cabinets/client_a_china_base), rebuilt through the cabinet template (case.cabinet@1)
// from its settings in client-a-cabinets.ts: every body of his Fusion file, hinges and handles included, matched by name and box
// but the differences pinned below, each group with its cause (docs/phase5/client-a-differences.md, china base groups 1 to 10).
// Every group is a decision of Dave's or a rule he OK'd; he OK'd them all as logged differences on 2026-12-11 ("OK, log them",
// goldens/KNOWN-DIFFERENCES.md). His names are mapped to the house names on the test side (clientAName); the golden file is never
// changed. Shop numbers are literals (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { cabinet, compareToGolden, goldenParts, worldBox, type ItemPart, type Part } from "../src/index.ts";
import { CLIENT_A, CLIENT_A_FILES, clientAName } from "./client-a-cabinets.ts";

const G = path.resolve(import.meta.dirname, "../../../goldens/cabinets");
const read = (f: string) => JSON.parse(fs.readFileSync(path.join(G, f), "utf8"));
const golden = goldenParts(read(`${CLIENT_A_FILES.base}.json`), read(`${CLIENT_A_FILES.base}.rules.json`)).map((g) => ({ ...g, name: clientAName("base", g.name, g.box) }));
const build = () => cabinet.build(structuredClone(CLIENT_A.base) as Record<string, unknown>).parts;
const H80 = "Hinge 80mm (Parts: Gerarden Weld-On Bullet Hinge 80mm (FSP080 size))";
/** His two placeholder barrels on each door; our two bullet hinges, 3 bodies each. */
const hinges = (doors: string[]) => doors.flatMap((d) => [
  ...["1", "2"].map((k) => `missing Hinge X-04838 weld-on barrel 3in - Door ${d} ${k}`),
  ...["Bottom", "Top"].flatMap((h) => ["brass bushing", "door half", "frame half (pin)"].map((b) => `extra ${H80} - Door ${d} ${h} - ${b}`)),
]);
const n = (k: number, line: string) => Array.from({ length: k }, () => line);

test("his china base, rebuilt: every Fusion body matched by name and box but the differences Dave OK'd on 2026-12-11", () => {
  const c = compareToGolden(build(), golden, 1 / 64);
  const left = c.mismatches.map((m) => `${m.kind} ${m.name}`).sort();
  assert.deepEqual(left, [
    // 1. The straps follow the panels (R36; DECISIONS 2026-12-09), 3/16 off his: the doors, the drawer faces and the sides.
    ...["1", "2", "3", "4"].flatMap((d) => ["Bottom", "Top"].map((s) => `box 1/8x1.5 Strap ${s} - Door ${d} 12.125`)),
    ...["Bottom - Drawer Bottom 22.125", "Top - Drawer Bottom 22.125", "Top - Drawer Top 22.125"].map((s) => `box 1/8x1.5 Strap ${s}`),
    ...["L", "R"].flatMap((d) => ["Bottom", "Top"].map((s) => `box 1/8x1.5 Strap ${s} - Drawer Long ${d} 42.125`)),
    ...["L", "R"].flatMap((d) => ["Bottom", "Top"].map((s) => `box 1/8x1.5 Strap ${s} - Side ${d} 18.625`)),
    // 2. The centre stack's top drawer is 1 taller: the house 1x1 rail between the drawers where his is a 2x1 (DECISIONS
    // 2026-12-08, "Rail between drawer rows: a) 1x1, as R16 and Client E"), so its face is 10-1/2 for his 9-1/2 and all on it moves.
    "box 1/8 Slide Plate Drawer Top L 20.5x1.625", "box 1/8 Slide Plate Drawer Top R 20.5x1.625", "box 1/8x1.5 Drawer Strap Drawer Top 18",
    "box 1/8x1.5 Strap Bottom - Drawer Top 22.125", "box 1x1x1/8 Angle - Drawer Top Bottom 22.5 LP", "box Maple Drawer Bottom 1/2 Drawer Top 20.094x16.75",
    ...["bar", "post (left)", "post (right)"].map((b) => `box Stainless Handle - Drawer Top - ${b}`),
    "extra 1x1 Drawer Rail Back z16 22", "extra 1x1 Drawer Rail Front z16 22", "missing 2x1 Back Drawer Rail (center stack) 22", "missing 2x1 Front Drawer Rail (center stack) 22",
    "extra 1x1x1/8 Angle - Drawer Top Left 10.5 LP", "extra 1x1x1/8 Angle - Drawer Top Right 10.5 LP", "missing 1x1x1/8 Angle - Drawer Top Left 9.5 LP", "missing 1x1x1/8 Angle - Drawer Top Right 9.5 LP",
    ...n(2, "extra Ebony Oak Plank 3/4 - Drawer Top 0.9375x9.875"), ...n(4, "extra Ebony Oak Plank 3/4 - Drawer Top 5x9.875"),
    ...n(2, "missing Ebony Oak Plank 3/4 - Drawer Top 0.9375x8.875"), ...n(4, "missing Ebony Oak Plank 3/4 - Drawer Top 5x8.875"),
    "extra Maple Drawer Back Drawer Top 20.094x9", "extra Maple Drawer Front Drawer Top 20.094x9", ...n(2, "extra Maple Drawer Side Drawer Top 18x9"),
    "missing Maple Drawer Back Drawer Top 20.094x8", "missing Maple Drawer Front Drawer Top 20.094x8", ...n(2, "missing Maple Drawer Side Drawer Top 18x8"),
    // 3. Top gussets: R17, 4 a rail spaced evenly on the 90 rail where his are 3 (Client A 13, "Keep R17; his counts logged").
    ...n(3, "box 11ga Top Gusset 3.72x1 Back"), ...n(3, "box 11ga Top Gusset 3.72x1 Front"), "extra 11ga Top Gusset 3.72x1 Back", "extra 11ga Top Gusset 3.72x1 Front",
    // 4. The backer is Brandon's r3, 87-1/2 x 32-1/2 with 27 holes; his file holds the v2 (Client A 2, "the r3 DXFs are the record").
    "extra 16ga Backer 87.5x32.5 (27 screw holes)", "missing 16ga Backer Base 89.875x33.875 (27 screw holes, 0 x 2in cord holes)",
    // 5. The floor: two, one each side of the drawer stack, 1/4 off the sides and dividers, 1/8 under the depth (R42; Client A 12).
    "missing 16ga Cabinet Floor 90x19", "extra 16ga Floor L 32.4701x18.875", "extra 16ga Floor R 32.4701x18.875",
    // 6. The dividers stand 1 up off the floor (DECISIONS 2026-12-08, the divider beside a drawer bay; R57).
    "missing 16ga Divider L (behind stile, door bay / drawer stack)", "missing 16ga Divider R (behind stile, door bay / drawer stack)",
    "extra 16ga Divider L 18.9375x22", "extra 16ga Divider R 18.9375x22",
    // 7. The shelves 1/8 under the depth where his are 1/16 (R42; Client A 12).
    "missing 16ga Shelf Door Bay L 32.47x18.9375", "missing 16ga Shelf Door Bay R 32.47x18.9375", "extra 16ga Shelf L 32.4701x18.875", "extra 16ga Shelf R 32.4701x18.875",
    // 8. A ledger under each end of each shelf, which his file does not draw (DECISIONS 2026-12-10 "Copy earlier builds"; his
    // front and back ledgers match ours, 2 short, since "2 short, as R42", 2026-12-11).
    ...["L", "R"].flatMap((b) => ["Left", "Right"].map((e) => `extra 1x1x1/8 Angle Shelf Ledger ${b} ${e} 17`)),
    // 9. The house hinge (R52; DECISIONS 2026-12-08): his 8 placeholder barrels, our 8 bullet hinges of 3 bodies.
    ...hinges(["1", "2", "3", "4"]),
    // 10. The door catch: each magnet reaches back to the steel shelf's front edge, no tab (R59); his 4 tabs on the stiles.
    ...["1", "2", "3", "4"].flatMap((d) => [`box Door Catch Magnet 1/2 on 1/4-20 Bolt - Door ${d}`, `missing 11ga Magnet Tab 1.25x1.5 - Door ${d}`]),
  ].sort());
  assert.equal(left.length, 121);
  assert.equal(c.goldenCount, 259);
  assert.equal(c.matched, 189);
});

// Dividers stile by stile (Client A 4, Dave 2026-12-10): [3, 4] (behind "2x1 Stile 3" and "2x1 Stile 4", Dave 2026-12-11) put his 2
// dividers and his 2 shelves where he has them across and up; they differ only in the depth and the 1 up (groups 6 and 7 above).
test("his china base, dividers beside the drawer stack only: his 2 dividers and 2 shelves, matched across and up", () => {
  const his = goldenParts(read(`${CLIENT_A_FILES.base}.json`), read(`${CLIENT_A_FILES.base}.rules.json`));
  const ours = build();
  const across = (bs: readonly (readonly number[])[]) => bs.map((b) => [b[0]!, b[1]!].map((x) => +x.toFixed(2))).sort((a, b) => a[0]! - b[0]!);
  const theirs = (re: RegExp) => across(his.filter((g) => re.test(g.name)).map((g) => g.box));
  const our = (re: RegExp) => across(ours.filter((p) => re.test(p.role)).map((p) => worldBox(p as Exclude<Part, ItemPart>)));
  assert.deepEqual(our(/^divider\./), theirs(/^16ga Divider /));
  assert.deepEqual(our(/^shelf\./), theirs(/^16ga Shelf /));
  const up = (bs: readonly (readonly number[])[]) => bs.map((b) => +b[5]!.toFixed(2));
  assert.deepEqual(up(ours.filter((p) => /^shelf\./.test(p.role)).map((p) => worldBox(p as Exclude<Part, ItemPart>))), up(his.filter((g) => /^16ga Shelf /.test(g.name)).map((g) => g.box)));
});
