// The case-goods interior (chunk 5d): the 16 ga floor split per bay, the
// dividers behind the bay stiles and the backer on the outside of the back
// frame with its screw and cord holes (R42, R57, R62, R67; Brandon's fit rules
// of 18 Nov). Shop numbers are pinned here as literals, never read from
// constants.ts (HANDOFF 8.3); Client D's numbers come from his released r7
// model and his r6 laser files.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { caseGoods, cutList, worldBox, type Part, type SheetPart } from "../src/index.ts";
import { Refusal } from "../src/design.ts";
import { C } from "../src/constants.ts";

const CLIENT_D = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../../goldens/consoles/client-d-v3r7.case.json"), "utf8")).params;
const r4 = (b: readonly number[]) => b.map((x) => +x.toFixed(4));
const sheets = (ps: Part[], re: RegExp) => ps.filter((p): p is SheetPart => p.shape === "sheet" && re.test(p.role));
const refuses = (p: Record<string, unknown>, re: RegExp) => assert.throws(() => caseGoods.build(p), (e: unknown) => e instanceof Refusal && re.test(e.message), String(re));

test("the interior constants (chunk 5d) hold their pinned values", () => {
  const want: [keyof typeof C, number][] = [["FLOOR_DEPTH_UNDER", 0.125], ["FLOOR_END_PLAY", 0.25], ["FLOOR_SPLIT_GAP", 0.0625], ["DIVIDER_DEPTH_UNDER", 0.0625],
    ["DIVIDER_UP", 1], ["BACKER_LAP", 0.75], ["BACKER_R", 0.25], ["BACKER_HOLE_D", 0.1875], ["BACKER_HOLE_EDGE", 0.25], ["BACKER_HOLE_MAX", 16],
    ["CORD_HOLE_D", 2], ["CORD_HOLE_UP", 1.5]];
  for (const [k, x] of want) assert.equal(C[k].value, x, k);
});

test("Client D's interior: three floors split under two dividers, the dividers behind stiles 2 and 3, the backer on the back frame", () => {
  const ps = caseGoods.build(CLIENT_D).parts;
  // Boxes from his released r7 model (Client_D_v3_r7.json), X 0 at the top's left end, Y 0 at its front, the floor at Z 0.
  const floors = sheets(ps, /^floor\./).map((p) => [p.name, ...r4(worldBox(p))]);
  assert.deepEqual(floors, [
    ["16ga Floor L 15.2188x13.875", 3.25, 18.4688, 3, 16.875, 3.9402, 4],
    ["16ga Floor C 19.9375x13.875", 18.5313, 38.4688, 3, 16.875, 3.9402, 4],
    ["16ga Floor R 15.2188x13.875", 38.5313, 53.75, 3, 16.875, 3.9402, 4],
  ]);
  const dividers = sheets(ps, /^divider\./).map((p) => [p.name, ...r4(worldBox(p))]);
  assert.deepEqual(dividers, [
    ["16ga Divider L 13.9375x9.75", 18.4701, 18.5299, 3, 16.9375, 5, 14.75],
    ["16ga Divider R 13.9375x9.75", 38.4701, 38.5299, 3, 16.9375, 5, 14.75],
  ]);
  const [backer] = sheets(ps, /^back\.backer$/);
  assert.ok(backer);
  assert.equal(backer.name, "16ga Backer 48.5x12.25 (10 screw holes, 3 x 2in cord holes)");
  assert.deepEqual(r4(worldBox(backer)), [4.25, 52.75, 18, 18.0598, 3.25, 15.5]);
  assert.equal(backer.r, 0.25);
  // His r6 laser file (Backer 48.5 x 12.25 - 16ga - QTY 1.dxf), from its lower left corner: ten 3/16 screw holes and three 2 cord holes.
  const holes = backer.holes.map((h) => [h.x, h.y, h.d].map((x) => +x.toFixed(5))).sort((a, b) => a[2]! - b[2]! || a[1]! - b[1]! || a[0]! - b[0]!);
  assert.deepEqual(holes, [
    ...[0.25, 12].flatMap((y) => [0.25, 12.25, 24.25, 36.25, 48.25].map((x) => [x, y, 0.1875])),
    [7, 2.25, 2], [24.25, 2.25, 2], [41.5, 2.25, 2],
  ]);
  assert.deepEqual(new Set([...sheets(ps, /^(floor|divider)\./), backer].map((p) => p.stock)), new Set(["sheet 16ga"]));
  assert.deepEqual([...new Set([...sheets(ps, /^(floor|divider)\./), backer].map((p) => p.laser))].sort(), ["Backer", "Divider", "Floor Center Bay", "Floor End Bay"]);
});

test("with the inside open through, one long floor and no dividers; with an open back, no backer", () => {
  const ps = caseGoods.build({ ...CLIENT_D, dividers: false, back: "open", bays: CLIENT_D.bays.map((b: Record<string, unknown>) => { const { cord_hole: _c, ...rest } = b; return rest; }) }).parts;
  assert.deepEqual(sheets(ps, /^floor\./).map((p) => [p.name, ...r4(worldBox(p))]), [["16ga Floor 50.5x13.875", 3.25, 53.75, 3, 16.875, 3.9402, 4]]);
  assert.equal(sheets(ps, /^divider\./).length, 0);
  assert.equal(sheets(ps, /^back\.backer$/).length, 0);
  assert.deepEqual([...new Set(sheets(ps, /^floor\./).map((p) => p.laser))], ["Floor"]);
});

test("random consoles: floors, dividers and backer follow the fit rules at every size", () => {
  let seed = 5;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const snap = (x: number) => Math.round(x * 16) / 16;
  for (let i = 0; i < 40; i++) {
    const n = 1 + Math.floor(rnd() * 4);
    const bays = Array.from({ length: n }, () => ({ w: snap(8 + 21.5 * rnd()), ...(rnd() < 0.5 ? { cord_hole: true } : {}) }));
    const W = bays.reduce((s, b) => s + b.w, 0) + 2 * (n + 1) + 6, H = snap(16 + 24 * rnd()), D = snap(12 + 10 * rnd());
    const dividers = n > 1 && rnd() < 0.7;
    const p = { W, D, H, bays, back: "closed", ...(n > 1 ? { dividers } : {}) };
    const ps = caseGoods.build(p).parts;
    const what = JSON.stringify(p);
    const fl = sheets(ps, /^floor\./).map(worldBox).sort((a, b) => a[0] - b[0]);
    assert.equal(fl.length, dividers ? n : 1, what);
    // 1/4 play at each end (off the inside of the side rails, x 3 and W - 3); 1/8 under the depth ID (D - 6); 1/16 between panels.
    assert.ok(Math.abs(fl[0]![0] - 3.25) < 1e-9 && Math.abs(fl[fl.length - 1]![1] - (W - 3.25)) < 1e-9, what);
    for (const b of fl) assert.ok(Math.abs(b[3] - b[2] - (D - 6 - 0.125)) < 1e-9 && Math.abs(b[2] - 3) < 1e-9 && Math.abs(b[5] - 4) < 1e-9, what);
    for (let k = 1; k < fl.length; k++) assert.ok(Math.abs(fl[k]![0] - fl[k - 1]![1] - 0.0625) < 1e-9, what);
    const dv = sheets(ps, /^divider\./).map(worldBox);
    assert.equal(dv.length, dividers ? n - 1 : 0, what);
    for (const b of dv) {
      assert.ok(Math.abs(b[3] - b[2] - (D - 6 - 0.0625)) < 1e-9, what);
      assert.ok(Math.abs(b[4] - 5) < 1e-9 && Math.abs(b[5] - (H - 2.5)) < 1e-9, `${what}: 1 up off the floor, top at the stile top`);
    }
    const [bk] = sheets(ps, /^back\.backer$/);
    assert.ok(bk, what);
    const bb = worldBox(bk);
    assert.ok(Math.abs(bb[0] - 4.25) < 1e-9 && Math.abs(bb[1] - (W - 4.25)) < 1e-9 && Math.abs(bb[4] - 3.25) < 1e-9 && Math.abs(bb[5] - (H - 1.75)) < 1e-9, what);
    assert.ok(Math.abs(bb[2] - (D - 2)) < 1e-9, `${what}: on the outside of the back frame`);
    // Screw holes 1/4 in from the edge, under 16 apart along each edge; one 2 cord hole a bay that asks for one.
    const screws = bk.holes.filter((h) => h.d === 0.1875), cords = bk.holes.filter((h) => h.d === 2);
    assert.equal(cords.length, bays.filter((b) => b.cord_hole).length, what);
    const row = screws.filter((h) => Math.abs(h.y - 0.25) < 1e-9).map((h) => h.x).sort((a, b) => a - b);
    assert.ok(row.length >= 2 && Math.abs(row[0]! - 0.25) < 1e-9 && Math.abs(row[row.length - 1]! - (bk.w - 0.25)) < 1e-9, what);
    for (let k = 1; k < row.length; k++) assert.ok(row[k]! - row[k - 1]! < 16 && row[k]! - row[k - 1]! > 8 - 1e-9, `${what}: holes ${row.join(", ")}`);
  }
});

test("the interior refuses in plain words what the house docs leave to the job", () => {
  const { back: _b, ...noBack } = CLIENT_D;
  refuses(noBack, /^Say whether the back is closed \(a 16 ga backer on the outside of the back frame, R57\), open, or framed \(where the back is seen, an island: a panel framed like the sides in each back opening, Client B kitchen 8\): "back": "closed", "open" or "framed"\.$/);
  const { dividers: _d, ...noDividers } = CLIENT_D;
  refuses(noDividers, /^Say whether the bays have dividers \(16 ga, behind each bay stile, R57\) or the inside is open all the way through: "dividers": true or false, or the stiles that take one as a list, named as on the parts \(stile 2 stands between bays 1 and 2\), for example \[3, 4\]\.$/);
  // A 3/4 plank floor is built since 11 Dec (case-wood-interior.test.ts); a floor of anything else is refused.
  refuses({ ...CLIENT_D, floor: "mesh" }, /^"floor" is "steel" \(16 ga, R57\) or "plank" \(3\/4 of the panel wood, the client's choice, R42\)\.$/);
  refuses({ ...CLIENT_D, back: "open" }, /^Bay 1 asks for a cord hole, but the back is open\./);
  // Shelves are built (Dave, 2026-12-08), on their ledgers since 10 Dec; a count is not a list of heights.
  refuses({ ...CLIENT_D, shelves: 1 }, /^The case: "shelves" lists each shelf's height/);
  refuses({ ...CLIENT_D, bays: [{ ...CLIENT_D.bays[0], shelves: 1 }, ...CLIENT_D.bays.slice(1)] }, /^Bay 1: "shelves" lists each shelf's height/);
  // A single bay has nothing to divide: "dividers" is not asked, and true is refused.
  refuses({ W: 30, D: 18, H: 30, bays: [{ w: 20 }], back: "closed", dividers: true }, /^One bay has no dividers/);
});

test("the cut list carries the interior on the laser list with its holes", () => {
  const cl = cutList(caseGoods.build(CLIENT_D).parts);
  const l16 = cl.laser.filter((l) => l.material === "16 ga").map((l) => [l.qty, l.sizeText, l.holes]);
  // The end-bay floors are 15-7/32, not on a sixteenth: the model decimal goes in brackets (R64, HANDOFF).
  assert.deepEqual(l16, [[2, "15-1/4 [15.2188] x 13-7/8", 0], [1, "19-15/16 x 13-7/8", 0], [2, "13-15/16 x 9-3/4", 0], [1, "48-1/2 x 12-1/4", 13]]);
});

// Found against Client D's r7 shop drawing set (sheet 4, HARDWARE: "10  #10 self-tapping screw  backer to the back
// frame"): the backer's screw holes were cut but their screws were never bought. case-goods-common.md section 6: a
// closed back is a 16 ga backer "with 3/16 self-tapping screw holes into the rails and dividers" (Dave 2026-11-09).
test("R57: a closed back buys its backer screws, #10 self-tapping, one a screw hole (Client D's r7: 10), from Kyle or Tone; an open back none", () => {
  const parts = caseGoods.build(CLIENT_D).parts;
  const backer = parts.find((p) => p.role === "back.backer");
  const holes = backer && backer.shape === "sheet" ? backer.holes.filter((h) => h.d < 0.25).length : 0;
  assert.equal(holes, 10);
  const screws = parts.find((p) => p.role === "backer-screws");
  assert.ok(screws && screws.shape === "item", "the backer screws are a bought item");
  assert.equal(screws.qty, 10);
  assert.equal(screws.name, "#10 self-tapping screw");
  assert.equal(screws.orderedBy, "Kyle or Tone");
  assert.match(screws.where, /backer to the back frame/);
  const open = caseGoods.build({ ...CLIENT_D, back: "open", bays: CLIENT_D.bays.map((b: Record<string, unknown>) => ({ ...b, cord_hole: false })) }).parts;
  assert.ok(!open.some((p) => p.role === "backer-screws"));
});
