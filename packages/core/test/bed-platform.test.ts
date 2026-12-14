// The platform bed template (bed.platform@1): the king against the numbers in
// furniture-types/beds.md, the queen against its precedent (the Standard Queen
// Bed in Fusion), refusals and a random sweep. There is no golden yet.
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { build, SIZES } from "../src/templates/bed-platform.ts";
import { buildDesign } from "../src/build.ts";
import { cutList } from "../src/cutlist.ts";
import { worldBox, type Box, type Part } from "../src/part.ts";
import { Refusal } from "../src/design.ts";

const geo = (parts: Part[]) => parts.filter((p) => p.shape !== "item");
const box = (parts: Part[], role: string): Box => {
  const p = parts.find((x) => x.role === role);
  assert.ok(p && p.shape !== "item", `no part ${role}`);
  return worldBox(p).map((n) => Math.round(n * 1e4) / 1e4) as unknown as Box;
};
const union = (bs: Box[]): Box => [
  Math.min(...bs.map((b) => b[0])), Math.max(...bs.map((b) => b[1])), Math.min(...bs.map((b) => b[2])),
  Math.max(...bs.map((b) => b[3])), Math.min(...bs.map((b) => b[4])), Math.max(...bs.map((b) => b[5])),
];
const near = (a: readonly number[], b: readonly number[], tol = 1 / 64) =>
  assert.ok(a.every((x, i) => Math.abs(x - b[i]!) <= tol), `${JSON.stringify(a)} != ${JSON.stringify(b)}`);

test("king matches the beds.md platform table", () => {
  const { parts } = build({ size: "king", finish: "black-matte" });
  near(box(parts, "headboard.cap"), [0.125, 79.875, 0, 2, 43, 44]); // 79.75 tube with 1/8 caps
  near(box(parts, "footboard.cap"), [0.125, 79.875, 83, 85, 21, 22]);
  near(box(parts, "headboard.leg.L"), [1, 3, 0, 2, 0, 43]); // 1" in from the cap ends
  near(box(parts, "headboard.leg.R"), [77, 79, 0, 2, 0, 43]);
  near(box(parts, "footboard.leg.R"), [77, 79, 83, 85, 0, 21]);
  for (const [r, z] of [["headboard.rail.bottom", 6], ["headboard.rail.mid", 16], ["headboard.rail.top", 39], ["footboard.rail.bottom", 6], ["footboard.rail.top", 17]] as const) {
    const b = box(parts, r);
    near([b[0], b[1], b[4], b[5]], [3, 77, z, z + 2]); // 2x2 x 74
  }
  // 2" open reveal between the top rail and the cap
  assert.equal(box(parts, "headboard.cap")[4] - box(parts, "headboard.rail.top")[5], 2);
  // Angle frame OD = the opening: 36 x 21 head (z 18-39), 36 x 9 foot (z 8-17), flange 1" back from the visible face
  near(union(["bottom", "top", "left", "right"].map((m) => box(parts, `headboard.frame.L.${m}`))), [3, 39, 0, 1, 18, 39]);
  near(union(["bottom", "top", "left", "right"].map((m) => box(parts, `footboard.frame.R.${m}`))), [41, 77, 83, 84, 8, 17]);
  // Wood = OD - 5/8 each way: 35.375 x 20.375 head, 35.375 x 8.375 foot; straps OD - 3/8 = 35.625
  const cl = cutList(parts);
  assert.deepEqual(cl.wood.filter((l) => /panel/.test(l.part)).map((l) => [l.qty, l.sizeText]),
    [[2, "35-3/8 x 20-3/8 x 3/4"], [2, "35-3/8 x 8-3/8 x 3/4"]]);
  assert.deepEqual(cl.straps.map((l) => [l.qty, l.lengthText]), [[4, "35-5/8"], [4, "35-5/8"]]);
  // 15 slats, 74 long, flush with the rail top (z 8), ledger flange top z 7
  assert.deepEqual(cl.wood.filter((l) => /Pine/.test(l.part)).map((l) => [l.qty, l.sizeText]), [[15, "3 x 1 x 74"]]);
  near([box(parts, "slat.1")[4], box(parts, "slat.1")[5]], [7, 8]);
  near([box(parts, "ledger.L")[5]], [7]);
  // Side rails in line with the legs, z 6-8; spine 2x1 flat z 6-7
  near([box(parts, "side-rail.L")[0], box(parts, "side-rail.L")[1], box(parts, "side-rail.L")[4], box(parts, "side-rail.L")[5]], [1, 3, 6, 8]);
  near([box(parts, "spine")[0], box(parts, "spine")[1], box(parts, "spine")[4], box(parts, "spine")[5]], [39, 41, 6, 7]);
  // The angle frame members are 45/45 with the long point on the opening
  assert.ok(cl.steel.filter((l) => l.member === "1x1x1/8 angle" && /frame/.test(l.where)).every((l) => l.cut === "45/45"));
  const { ids: _ids, ...cap } = cl.laser.find((l) => /End cap/.test(l.where))!;
  assert.deepEqual(cap, { qty: 4, material: "1/8 plate", w: 2, h: 1, sizeText: "2 x 1", holes: 0, where: "End cap on the 2x1 cap (R32)" });
});

// ---- precedent: the Standard Queen Bed (Fusion), frozen copy of _geometry/sw_standard_queen_bed.json
const PREC = path.resolve(import.meta.dirname, "../../../precedents/beds/sw_standard_queen_bed.json");
const precBytes = fs.readFileSync(PREC);
const prec: { name: string; bb: number[] }[] = JSON.parse(precBytes.toString("utf8"));
/** Its origin is the headboard centre with Y running negative toward the foot and a 0.0008 lift. */
const fromPrec = (bb: number[]): Box => [bb[0]! + 31.25, bb[1]! + 31.25, -bb[3]!, -bb[2]!, bb[4]! - 0.0008, bb[5]! - 0.0008];
const P = (name: string) => fromPrec(prec.find((b) => b.name === name)!.bb);

test("the queen precedent file is the frozen copy", () => {
  assert.equal(crypto.createHash("sha256").update(precBytes).digest("hex"), "13a0c7af11147ca9d7ff9731872a966c446f8ddac637c37767bddcb35a147b82");
  assert.equal(prec.length, 39);
});

test("queen matches its precedent where the house rules have not changed since", () => {
  const { parts } = build({ size: "queen", finish: "gold-satin" });
  const same: [string, Box][] = [
    ["Body1", box(parts, "headboard.leg.L")], ["Body2", box(parts, "headboard.leg.R")],
    ["Body14", box(parts, "footboard.leg.L")], ["Body15", box(parts, "footboard.leg.R")],
    // cap: one body in the precedent; here the tube plus its two 1/8 end caps (R32)
    ["Body3", union(["cap", "end-cap.L", "end-cap.R"].map((r) => box(parts, `headboard.${r}`)))],
    ["Body16", union(["cap", "end-cap.L", "end-cap.R"].map((r) => box(parts, `footboard.${r}`)))],
    ["Body4", box(parts, "headboard.rail.top")], ["Body5", box(parts, "headboard.rail.mid")], ["Body6", box(parts, "headboard.rail.bottom")],
    ["Body17", box(parts, "footboard.rail.top")], ["Body18", box(parts, "footboard.rail.bottom")],
    ["Body7", box(parts, "headboard.center-post")], ["Body19", box(parts, "footboard.center-post")],
    // angle frames: one union body per opening in the precedent; here four mitred members
    ...([["Body9", "headboard", "L"], ["Body8", "headboard", "R"], ["Body20", "footboard", "L"], ["Body21", "footboard", "R"]] as const)
      .map(([b, a, s]): [string, Box] => [b, union(["bottom", "top", "left", "right"].map((m) => box(parts, `${a}.frame.${s}.${m}`)))]),
  ];
  for (const [name, ours] of same) near(ours, P(name));
});

test("queen differs from its precedent only where a later rule says so", () => {
  const { parts } = build({ size: "queen", finish: "gold-satin" });
  const T7 = 0.1793;
  // 1. Side rails and spine stop at the standard 7 ga plates (corrections-log 2026-11-18): 81 - 2 x 0.1793
  for (const [b, r] of [["Body12", "side-rail.L"], ["Body13", "side-rail.R"], ["Body24", "spine"]] as const) {
    const want = P(b);
    near(box(parts, r), [want[0], want[1], want[2] + T7, want[3] - T7, want[4], want[5]]);
  }
  // 2. Wood is angle OD - 5/8 each way (Brandon 2026-11-18), was OD - 2; with the straps behind it,
  //    wood + strap fill the same 7/8 behind the flange
  for (const [b, a, s] of [["Body11", "headboard", "L"], ["Body10", "headboard", "R"], ["Body22", "footboard", "L"], ["Body23", "footboard", "R"]] as const) {
    const want = P(b);
    const ours = union([box(parts, `${a}.panel.${s}`), box(parts, `${a}.strap.${s}.top`), box(parts, `${a}.strap.${s}.bottom`)]);
    near([ours[2], ours[3]], [want[2], want[3]]);
    const pn = box(parts, `${a}.panel.${s}`);
    near([pn[0], pn[1], pn[4], pn[5]], [want[0] - 1 + 5 / 16, want[1] + 1 - 5 / 16, want[4] - 1 + 5 / 16, want[5] + 1 - 5 / 16]);
  }
  // 3. Slats are 15 pine 3x1 (beds.md), were steel 2x1 at a 5-1/2 pitch: same count, length and height
  const slats = geo(parts).filter((p) => p.role.startsWith("slat."));
  const precSlats = prec.filter((b) => /^Body(2[5-9]|3\d)$/.test(b.name));
  assert.equal(slats.length, precSlats.length);
  for (const s of slats) {
    const b = worldBox(s as Exclude<Part, { shape: "item" }>);
    near([b[0], b[1], b[4], b[5]], [P("Body25")[0], P("Body25")[1], P("Body25")[4], P("Body25")[5]]);
  }
});

// ---- refusals, in plain words
test("refuses bad settings in plain words", () => {
  const r = (p: Record<string, unknown>, re: RegExp) => assert.throws(() => build(p), (e: unknown) => e instanceof Refusal && re.test((e as Error).message));
  r({ finish: "gold-satin" }, /Pick a bed size/);
  r({ size: "twin", finish: "gold-satin" }, /Pick a bed size/);
  r({ size: "king" }, /Pick a finish/);
  r({ size: "king", finish: "gold-satin", drawers: 3 }, /no setting called "drawers"/);
  r({ size: "king", finish: "gold-satin", grain: "plaid" }, /panel pattern/);
  r({ size: "king", finish: "gold-satin", panel_wood: "pine 3x1" }, /panel wood/);
  r({ size: "king", finish: "gold-satin", foot_h: 16 }, /footboard is too short for its panel.*at least/);
  r({ size: "king", finish: "gold-satin", head_mid_z: 36 }, /headboard is too short for its panel/);
  r({ size: "king", finish: "gold-satin", head_mid_z: 7 }, /mid rail must sit above the bottom rail/);
  r({ size: "king", finish: "gold-satin", rail_z: 1 }, /at least 1-3\/4".*R67/);
  r({ size: "king", finish: "gold-satin", grain: "vertical" }, /R48.*vertical grain is for case goods/);
  r({ size: "king", finish: "gold-satin", slats: 1 }, /at least 2 slats/);
  r({ size: "king", finish: "gold-satin", slats: 40 }, /do not fit/);
  r({ size: "king", finish: "gold-satin", head_h: "tall" }, /number of inches/);
});

test("builds from a design file and the pattern and wood reach the panels", () => {
  const b = buildDesign({
    schema: "gerarden-cad/design@1", customer: "Test", job: "0000", item: "Platform bed", version: "v1", qty: 1,
    template: "bed.platform@1", params: { size: "cal-king", finish: "raw-permalac", grain: "diagonal" }, overrides: [],
  });
  const panels = b.parts.filter((p) => p.shape === "panel");
  assert.equal(panels.length, 4);
  assert.ok(panels.every((p) => p.shape === "panel" && p.grain === "diagonal" && p.stock === "walnut 3/4"));
  assert.deepEqual(panels.map((p) => p.shape === "panel" && p.mirrored), [false, true, false, true]);
  near([box(b.parts, "headboard.frame.L.bottom")[1] - box(b.parts, "headboard.frame.L.bottom")[0]], [34]); // cal king frames 34 W
});

// ---- random sweep: every bed that builds is whole and sane
test("1000 random platform beds: parts inside the bed, panels inside their frames, cut list complete", () => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  let built = 0;
  for (let i = 0; i < 1000; i++) {
    const size = (["queen", "king", "cal-king"] as const)[Math.floor(rnd() * 3)]!;
    const p = {
      size, finish: "gold-satin", head_h: 30 + rnd() * 30, foot_h: 12 + rnd() * 30, rail_z: rnd() * 14,
      head_mid_z: 4 + rnd() * 24, slats: 1 + Math.floor(rnd() * 30),
    };
    let b;
    try { b = build(p); } catch (e) { assert.ok(e instanceof Refusal, String(e)); continue; }
    built++;
    const { W, L } = SIZES[size];
    const H = Math.max(p.head_h, p.foot_h);
    for (const part of geo(b.parts)) {
      const w = worldBox(part as Exclude<Part, { shape: "item" }>);
      assert.ok(w[0] >= -1e-9 && w[1] <= W + 1e-9 && w[2] >= -1e-9 && w[3] <= L + 1e-9 && w[4] >= -1e-9 && w[5] <= H + 1e-9, `${part.role} outside the bed`);
      assert.ok(w[1] > w[0] && w[3] > w[2] && w[5] > w[4], `${part.role} has no size`);
    }
    for (const a of ["headboard", "footboard"]) for (const s of ["L", "R"]) {
      const od = union(["bottom", "top", "left", "right"].map((m) => box(b.parts, `${a}.frame.${s}.${m}`)));
      const pn = box(b.parts, `${a}.panel.${s}`);
      near([pn[0] - od[0], od[1] - pn[1], pn[4] - od[4], od[5] - pn[5]], [5 / 16, 5 / 16, 5 / 16, 5 / 16], 1e-6);
      assert.ok(pn[3] <= od[3] - 0.125 + 1e-9 && pn[2] >= od[2] - 1e-9, `${a} ${s} panel not behind the flange`);
      const top = box(b.parts, `${a}.strap.${s}.top`), bot = box(b.parts, `${a}.strap.${s}.bottom`);
      assert.ok(bot[5] <= top[4] + 1e-9, `${a} ${s} straps overlap`);
    }
    const cl = cutList(b.parts);
    const n = (ls: { qty: number }[]) => ls.reduce((x, l) => x + l.qty, 0);
    assert.equal(n(cl.steel) + n(cl.straps) + n(cl.laser) + n(cl.wood), geo(b.parts).length);
    assert.ok(cl.weightLb > 100 && cl.weightLb < 400, `weight ${cl.weightLb}`);
  }
  assert.ok(built > 300, `only ${built} of 1000 built`);
});

test("no em dash anywhere in the platform bed output", () => {
  const b = build({ size: "king", finish: "gold-satin" });
  const text = JSON.stringify({ parts: b.parts, notes: b.notes, cut: cutList(b.parts) });
  assert.ok(!text.includes(String.fromCharCode(0x2014)));
});
