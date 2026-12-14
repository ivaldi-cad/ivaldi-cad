// Client A's cabinets against his files (docs/phase5/client-a-differences.md): two faults and two of Dave's decisions of 11 Dec.
// 1. FAULT (base group 4, tower group 6): R57's screw holes run "along the perimeter, plus any back mid rail or back stiles". A row
//    along the drawer row's back rail (base) and the stacked case's back mid rail (tower), spaced as the edge rows; the holes up a
//    stile or an edge spaced between the rows. Brandon's r3 base backer has 27 (a row of 7 at z 28, one on the row's centre stile at
//    x 48); his tower backer 20 (a row across the mid rail at z 30-1/2).
// 2. FAULT (hutch group 7): the standing hutch's tie bolts run up through the base's top and on through the 1/8 tapped leg plate
//    they thread into (his z -1-1/2 to +1/8); ours stopped at the plate's underside.
// 3. DECISION (Dave 2026-12-11, "Two handles over 30"): a drawer face wider than 30 gets two handles, at the quarter points; 30 or
//    under, one centred. Placed as his base's long drawers: centres a quarter of the opening in from each side.
// 4. DECISION (Dave 2026-12-11, "2 short, as R42"): a shelf's front and back ledgers stop 1 short at each end, 2 short of the space.
// Shop numbers are literals (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { caseGoods, worldBox, type ItemPart, type Part, type SheetPart } from "../src/index.ts";
import { CLIENT_A } from "./client-a-cabinets.ts";

const build = (which: keyof typeof CLIENT_A, more: Record<string, unknown> = {}) => caseGoods.build({ ...structuredClone(CLIENT_A[which]) as Record<string, unknown>, ...more }).parts;
const backerOf = (ps: Part[]) => ps.find((p): p is SheetPart => p.shape === "sheet" && p.role === "back.backer")!;
const r4 = (x: number) => +x.toFixed(4);
/** The backer's 3/16 screw holes as rows: each height (world z) with the world x of its holes. */
const rows = (bk: SheetPart) => {
  const [x0, , , , z0] = worldBox(bk);
  const out = new Map<number, number[]>();
  for (const h of bk.holes.filter((q) => q.d === 0.1875)) out.set(r4(z0 + h.y), [...(out.get(r4(z0 + h.y)) ?? []), r4(x0 + h.x)].sort((a, b) => a - b));
  return [...out.entries()].sort((a, b) => a[0] - b[0]);
};

test("the base's backer: 27 screw holes as Brandon's r3, a row of 7 along the drawer row's back rail at z 28, on its centre stile at x 48", () => {
  const bk = backerOf(build("base"));
  assert.equal(bk.name, "16ga Backer 87.5x32.5 (27 screw holes)");
  const row = [4.5, 19, 33.5, 48, 62.5, 77, 91.5];
  // The edge rows and the rail's row spaced evenly (R57, under 16 apart); the sides and the four back bay stiles one between the
  // bottom row and the rail's; none above the rail (7-1/2 to the top row). The centre stile at x 48 carries the rail's row's hole.
  assert.deepEqual(rows(bk), [[3.5, row], [15.75, [4.5, 20, 36, 60, 76, 91.5]], [28, row], [35.5, row]]);
  assert.equal(build("base").find((p) => p.role === "backer-screws")!.shape === "item" && (build("base").find((p) => p.role === "backer-screws") as ItemPart).qty, 27);
});

test("the tower's backer: 20 screw holes as his, a row of 4 along the back mid rail at z 30-1/2; the edges spaced between the rows", () => {
  const bk = backerOf(build("tower"));
  assert.match(bk.name, /^16ga Backer 33\.5x91 \(20 screw holes, /);
  const row = [4.5, 15.5, 26.5, 37.5];
  // His DXF up each edge: 3, 16-3/4, 30-1/2, then four even steps to the top row; ours the same from our own bottom row.
  assert.deepEqual(rows(bk), [[3.5, row], [17, [4.5, 37.5]], [30.5, row], [46.375, [4.5, 37.5]], [62.25, [4.5, 37.5]], [78.125, [4.5, 37.5]], [94, row]]);
});

test("a case with no back mid rail keeps its holes: the hutch's 24, as Brandon's r3", () => {
  assert.equal(backerOf(build("hutch")).name, "16ga Backer 83.5x45 (24 screw holes)");
});

test("the standing hutch's tie bolts run up through the base's top and the 1/8 tapped plate, z -1-1/2 to 1/8, as his", () => {
  const bolts = build("hutch").filter((p): p is ItemPart => p.shape === "item" && /^stand\.bolt\./.test(p.role));
  assert.equal(bolts.length, 2);
  for (const b of bolts) {
    const shank = b.bodies!.find((x) => x.what === "bolt")!;
    assert.deepEqual([shank.box[4], shank.box[5]], [-1.5, 0.125]);
  }
});

const handles = (ps: Part[], re: RegExp) => ps.filter((p): p is ItemPart => p.shape === "item" && re.test(p.role))
  .map((p) => p.bodies!.find((b) => b.what === "bar")!.box).map((b) => [r4((b[0] + b[1]) / 2), r4((b[4] + b[5]) / 2)]).sort((a, b) => a[0]! - b[0]!);

test("a drawer face over 30 wide gets two handles at the quarter points of its opening, as Client A's long drawers; 30 or under, one centred", () => {
  const ps = build("base");
  // His: Body3 bars centred at x 15-1/2, 36-1/2, 59-1/2 and 80-1/2, z 32 (the 42-1/2 faces over 42 openings, 5 to 47 and 49 to 91).
  assert.deepEqual(handles(ps, /^drawer\.row-[LR]\.handle/), [[15.5, 32], [36.5, 32], [59.5, 32], [80.5, 32]]);
  // The centre stack's 22-1/2 faces: one each, centred at x 48.
  assert.deepEqual(handles(ps, /^drawer\.3-\d\.handle/).map((h) => h[0]), [48, 48]);
  // A drawer stack's face over 30 the same: a 34 bay's 34-1/2 face gets two, a 29-1/2 bay's 30 face one.
  const stack = (w: number) => caseGoods.build({ W: w + 10, D: 20, H: 30, back: "closed", side_panels: "wood", bays: [{ w, drawers: { faces: [11, 12.5] } }] }).parts;
  assert.deepEqual(handles(stack(34), /^drawer\.1-1\.handle/).map((h) => h[0]), [r4(5 + 34 / 4), r4(5 + 34 * 3 / 4)]);
  assert.deepEqual(handles(stack(29.5), /^drawer\.1-1\.handle/).map((h) => h[0]), [r4(5 + 29.5 / 2)]);
});

test("a shelf's front and back ledgers stop 1 short at each end, 2 short of the space (R42), as Client A's; the end ledgers unchanged", () => {
  const ps = build("base");
  const box = (role: string) => worldBox(ps.find((p) => p.role === role) as Exclude<Part, ItemPart>).map(r4);
  // Bay 1-2's shelf: side at 3, divider at 35.9701; his front and back 30.97 long, 1 in from each.
  for (const s of ["F", "B"]) {
    const b = box(`ledger.1.1.${s}`);
    assert.deepEqual([b[0], b[1]], [4, 34.9701]);
    assert.match(ps.find((p) => p.role === `ledger.1.1.${s}`)!.name, new RegExp(`^1x1x1/8 Angle Shelf Ledger L ${s === "F" ? "Front" : "Back"} 30\\.9701$`));
  }
  assert.deepEqual([box("ledger.1.1.L")[0], box("ledger.1.1.R")[1]], [3, 35.9701]);
});
