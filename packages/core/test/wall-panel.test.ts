// The wall panel (wall.panel@1): a wall-hung framed panel, the house way of
// case-goods-common.md "Wall-hung framed panel" (Dave 2026-12-07): a 2x2 16 ga tube picture frame
// mitred 45/45 and 2 deep, one mitred 1x1x1/8 angle frame filling its opening with the flange 1 in
// back from the face, 3/4 wood behind the flange at angle OD - 5/8 in 5 in boards (R34, R43, R48a)
// on two straps (R36), and 11 ga keyhole plates on the back of the top tube on studs 16 apart, with
// 11 ga pads on the bottom tube. Its golden is Client C's dart board panel v2 (goldens/wall-panels/),
// model only. Shop numbers are literals here (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { cutList, goldenParts, Refusal, wallPanel, worldBox, type GoldenPart, type Part, type SheetPart } from "../src/index.ts";
// A part's box; a bought item has none, so it fails here by its role.
const boxOf = (p: Part) => { assert.ok(p.shape !== "item", `${p.role} is a bought item, with no box`); return worldBox(p); };

const ROOT = path.resolve(import.meta.dirname, "../../..");
const G = path.join(ROOT, "goldens/wall-panels");
type Row = { name: string; comp: string; bb: number[]; mat: string };
const ROWS: Row[] = JSON.parse(fs.readFileSync(path.join(G, "client-c-dart-panel-v2.json"), "utf8"));
const RULES = JSON.parse(fs.readFileSync(path.join(G, "client-c-dart-panel-v2.rules.json"), "utf8"));
const GOLD = goldenParts(ROWS, RULES);
const CLIENT_C = { W: 32, H: 32, label: "Dart Panel", finish: "black-matte" };
const r4 = (b: readonly number[]) => b.map((x) => +x.toFixed(4));
const role = (ps: Part[], r: string) => { const p = ps.find((x) => x.role === r); assert.ok(p, r); return p; };

// ---- the golden
test("the frozen golden copy is the file on the shop's Drive (hash pinned); model only, so no drawing or laser pack", () => {
  assert.equal(createHash("sha256").update(fs.readFileSync(path.join(G, "client-c-dart-panel-v2.json"))).digest("hex"),
    "113279245eb295ab1a98ecf505f78c5c7edb38e691d06b3f8b17454c4b5f0f65");
  assert.deepEqual(fs.readdirSync(G).sort(), ["README.md", "client-c-dart-panel-v2.json", "client-c-dart-panel-v2.rules.json"]);
  const by: Record<string, number> = {};
  for (const r of ROWS) by[r.comp] = (by[r.comp] ?? 0) + 1;
  assert.deepEqual(by, { Frame: 4, "Walnut Panel": 13, Reference: 1, Mounting: 4 });
});

test("body to part: every golden body lands in exactly one chunk", () => {
  const chunks = RULES.chunks as Record<string, string[]>;
  const out: Record<string, number> = {};
  for (const g of GOLD) {
    const c = Object.entries(chunks).filter(([, pats]) => pats.some((re) => new RegExp(re).test(g.name))).map(([k]) => k);
    assert.equal(c.length, 1, `${g.name} in ${c.length} chunks (${c.join(", ")})`);
    out[c[0]!] = (out[c[0]!] ?? 0) + 1;
  }
  assert.deepEqual(out, { "wall panel: tube frame": 4, "wall panel: angle frame, wood and straps": 13, "wall panel: keyhole plates and pads": 4,
    "the customer's own, shown for fit (not built)": 1 });
});

// ---- the house build against the golden
/** The golden body each built part stands for: same box to the thou. */
const matchOf = (p: Part, gs: GoldenPart[]) => gs.filter((g) => r4(g.box).join() === r4(boxOf(p)).join());

test("built at Client C's size, every part is a golden body box for box, but the two straps (flush per R36, Dave 2026-12-11; KNOWN-DIFFERENCES)", () => {
  const parts = wallPanel.build(CLIENT_C).parts;
  assert.equal(parts.length, 21);
  const gold = GOLD.filter((g) => !/^REF /.test(g.name));
  const left = [...gold];
  for (const p of parts) {
    if (p.role.startsWith("panel.strap.")) continue;
    const m = matchOf(p, left);
    assert.ok(m.length >= 1, `${p.role} ${p.name} ${r4(boxOf(p))}`);
    left.splice(left.indexOf(m[0]!), 1);
  }
  assert.deepEqual(left.map((g) => g.name).sort(), ["1/8x1.5 Strap Bottom - Dart Panel 27.625", "1/8x1.5 Strap Top - Dart Panel 27.625"]);
});

test("the names read as the golden's, the boards to the 1/10000 where Fusion wrote three places", () => {
  const names = wallPanel.build(CLIENT_C).parts.map((p) => p.name).sort();
  assert.deepEqual(names, [
    "11ga Mounting Plate - keyhole 2x2 (x 24)", "11ga Mounting Plate - keyhole 2x2 (x 8)",
    "11ga Spacer Pad 2x2 - bottom (x 24)", "11ga Spacer Pad 2x2 - bottom (x 8)",
    "1/8x1.5 Strap Bottom - Dart Panel 27.625", "1/8x1.5 Strap Top - Dart Panel 27.625",
    "1x1x1/8 Angle - Dart Panel Bottom 28 LP", "1x1x1/8 Angle - Dart Panel Left 28 LP", "1x1x1/8 Angle - Dart Panel Right 28 LP", "1x1x1/8 Angle - Dart Panel Top 28 LP",
    "2x2 Tube - Dart Panel Bottom 32 LP", "2x2 Tube - Dart Panel Left 32 LP", "2x2 Tube - Dart Panel Right 32 LP", "2x2 Tube - Dart Panel Top 32 LP",
    "Walnut Plank 3/4 - Dart Panel 1.1875x27.375", "Walnut Plank 3/4 - Dart Panel 1.1875x27.375",
    ...Array.from({ length: 5 }, () => "Walnut Plank 3/4 - Dart Panel 5x27.375"),
  ].sort());
});

test("the golden's straps sit against the angle legs, 3/16 past the wood's edges; the house puts them flush with the wood's top and bottom edges (R36), logged with Dave's OK (2026-12-11, \"Flush per R36, log it\")", () => {
  const g = (re: RegExp) => r4(GOLD.find((x) => re.test(x.name))!.box);
  assert.deepEqual(g(/^1\/8x1\.5 Strap Bottom/), [2.1875, 29.8125, 1.875, 2, 2.125, 3.625]);
  assert.deepEqual(g(/^1\/8x1\.5 Strap Top/), [2.1875, 29.8125, 1.875, 2, 28.375, 29.875]);
  const parts = wallPanel.build(CLIENT_C).parts;
  assert.deepEqual(r4(boxOf(role(parts, "panel.strap.bottom"))), [2.1875, 29.8125, 1.875, 2, 2.3125, 3.8125]);
  assert.deepEqual(r4(boxOf(role(parts, "panel.strap.top"))), [2.1875, 29.8125, 1.875, 2, 28.1875, 29.6875]);
});

// ---- the house way, measured
test("the frame: 2x2 16 ga tube mitred 45/45, 2 deep, the face at Y 0; the angle frame fills the opening with its flange 1 back; the wood at angle OD - 5/8", () => {
  const parts = wallPanel.build({ W: 48, H: 30 }).parts;
  const box = (r: string) => r4(boxOf(role(parts, r)));
  assert.deepEqual(["bottom", "top", "left", "right"].map((s) => box(`frame.tube.${s}`)), [[0, 48, 0, 2, 0, 2], [0, 48, 0, 2, 28, 30], [0, 2, 0, 2, 0, 30], [46, 48, 0, 2, 0, 30]]);
  for (const s of ["bottom", "top", "left", "right"]) {
    const p = role(parts, `frame.tube.${s}`);
    assert.ok(p.shape === "linear" && p.stock === "tube 2x2 16ga" && p.ends.every((e) => e.angle === 45), s);
  }
  assert.deepEqual(["bottom", "top", "left", "right"].map((s) => box(`panel.frame.${s}`)), [[2, 46, 1, 2, 2, 3], [2, 46, 1, 2, 27, 28], [2, 3, 1, 2, 2, 28], [45, 46, 1, 2, 2, 28]]);
  const planks = parts.filter((p) => p.role.startsWith("panel.plank."));
  assert.deepEqual(planks.map((p) => (p.shape === "panel" ? p.w : 0)), [1.6875, 5, 5, 5, 5, 5, 5, 5, 5, 1.6875]);
  assert.ok(planks.every((p) => p.shape === "panel" && p.grain === "vertical" && p.h === 25.375 && p.stock === "walnut 3/4"));
  assert.deepEqual(r4(planks.map((p) => boxOf(p)).reduce((a, b) => [Math.min(a[0]!, b[0]!), Math.max(a[1]!, b[1]!), Math.min(a[2]!, b[2]!), Math.max(a[3]!, b[3]!), Math.min(a[4]!, b[4]!), Math.max(a[5]!, b[5]!)])),
    [2.3125, 45.6875, 1.125, 1.875, 2.3125, 27.6875]);
});

test("hanging: two 11 ga keyhole plates on the back of the top tube, 16 apart and centred, each with a 3/4 head hole and a 3/8 slot up; 11 ga pads under them on the bottom tube", () => {
  const parts = wallPanel.build({ W: 48, H: 30 }).parts;
  const plates = parts.filter((p) => p.role.startsWith("hang.plate.")) as SheetPart[];
  const pads = parts.filter((p) => p.role.startsWith("hang.pad.")) as SheetPart[];
  assert.deepEqual(plates.map((p) => r4(boxOf(p))), [[15, 17, 2, 2.1196, 28, 30], [31, 33, 2, 2.1196, 28, 30]]);
  assert.deepEqual(pads.map((p) => r4(boxOf(p))), [[15, 17, 2, 2.1196, 0, 2], [31, 33, 2, 2.1196, 0, 2]]);
  for (const p of [...plates, ...pads]) assert.ok(p.stock === "sheet 11ga" && p.process === "laser" && p.w === 2 && p.h === 2, p.name);
  const o = plates[0]!.outline!;
  assert.ok(o && o.holes.length === 1, "one keyhole");
  // The keyhole: a 3/4 head hole centred 3/4 up the plate, a 3/8 slot up to a 3/8 round end 1-1/2 up.
  const pts = o.holes[0]!.flatMap((s) => [s.a, s.b]);
  const ys = pts.map((q) => q[1]), xs = pts.map((q) => q[0]);
  assert.ok(Math.abs(Math.min(...xs) - 0.8125) < 1e-9 && Math.abs(Math.max(...xs) - 1.1875) < 1e-9, "slot 3/8 wide");
  assert.ok(Math.abs(Math.max(...ys) - 1.5) < 1e-9);
  const head = o.holes[0]!.find((s) => s.kind === "arc" && Math.abs(Math.hypot(s.a[0] - s.c[0], s.a[1] - s.c[1]) - 0.375) < 1e-9);
  assert.ok(head && head.kind === "arc" && head.c[0] === 1 && head.c[1] === 0.75, "the 3/4 head hole");
  assert.equal(pads[0]!.outline, undefined);
});

test("the cut list: four mitred 2x2 tubes, four mitred angles, two straps, two keyhole plates and two pads for the laser, the boards", () => {
  const cl = cutList(wallPanel.build(CLIENT_C).parts);
  const text = JSON.stringify(cl);
  assert.deepEqual(cl.steel.map((l) => `${l.qty} ${l.member} ${l.lengthText} ${l.cut}`), ["4 2x2 tube 32 45/45", "4 1x1x1/8 angle 28 45/45"]);

  assert.deepEqual(cl.straps.map((l) => `${l.qty} ${l.member} ${l.lengthText} ${l.cut}`), ["2 1/8 x 1-1/2 strap 27-5/8 90/90"]);

  assert.deepEqual(cl.laser.map((l) => `${l.qty} ${l.material} ${l.sizeText} ${l.where.split(",")[0]}`), ["2 11 ga 2 x 2 Keyhole plate", "2 11 ga 2 x 2 Spacer pad"]);

  assert.ok(text.includes("1-3/16 x 27-3/8 x 3/4"));
  assert.equal(cl.wood.reduce((n, l) => n + l.qty, 0), 7);
});

test("settings: the size, a label for the part names, the steel finish and the panel wood; left out, a raw Permalac frame and walnut", () => {
  const p = wallPanel.build({ W: 32, H: 32 }).parts;
  assert.equal(role(p, "frame.tube.top").name, "2x2 Tube - Wall Panel Top 32 LP");
  assert.equal(role(p, "frame.tube.top").finish, "raw-permalac");
  assert.equal(role(wallPanel.build(CLIENT_C).parts, "frame.tube.top").finish, "black-matte");
  assert.match(wallPanel.build(CLIENT_C).notes.join("\n"), /Hangs on 2 keyhole plates 16" apart/);
});

test("refusals in plain words: a panel too narrow for two plates 16 apart clear of the corners, too short for its straps, an unknown setting", () => {
  const no = (p: Record<string, unknown>, re: RegExp) => assert.throws(() => wallPanel.build(p), (e: unknown) => e instanceof Refusal && re.test((e as Error).message), JSON.stringify(p));
  no({ W: 21.5, H: 30 }, /at least 22" wide/);
  no({ W: 32, H: 7.5 }, /at least 7-5\/8" tall/);
  no({ W: 32 }, /"H"/);
  no({ W: 32, H: 32, depth: 3 }, /no setting called "depth"/);
  no({ W: 32, H: 32, finish: "chrome" }, /Pick a finish/);
  no({ W: 32, H: 32, panel_wood: "oak" }, /Pick a panel wood/);
  assert.doesNotThrow(() => wallPanel.build({ W: 22, H: 7.625 }));
});
