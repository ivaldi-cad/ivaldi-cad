// The Client E coffee bar v1, whole (signed 8 Dec): a 45 x 17 x 36 base of three
// drawers under a 7" deep open hutch on a 1x1 post frame (R42a), two walnut
// shelves and a walnut hutch top, 84" to the top. Every one of its 137 Fusion
// bodies is matched by name and box, except the differences Dave OK'd on 8 Dec
// and on 9 Dec (goldens/KNOWN-DIFFERENCES.md), two of them pinned here.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { caseGoods, compareToGolden, cutList, goldenParts, worldBox, type GoldenPart, type Part } from "../src/index.ts";
import { Refusal } from "../src/design.ts";
// A part's box; a bought item has none, so it fails here by its role.
const boxOf = (p: Part) => { assert.ok(p.shape !== "item", `${p.role} is a bought item, with no box`); return worldBox(p); };

const DIR = path.resolve(import.meta.dirname, "../../../goldens/case-goods");
const rows = JSON.parse(fs.readFileSync(path.join(DIR, "Client_E_-_Coffee_Bar_45x17_v1.json"), "utf8"));
// Fusion's words for two things we name from the catalogue: the bought butcher block top, and the handle's three bodies.
const RENAME: Record<string, string> = { "Walnut Butcher Block Top 45x17x1.5": "Black Walnut Butcher Block Top 45x17x1.5" };
const golden = goldenParts(rows, { translate: [0, 0, 0], stripCopySuffix: true, mergeAngleBodies: false, drop: [], rename: RENAME });

const HUTCH = { d: 7, h: 84, shelves: [52.5, 67.5] };
const CLIENT_E = {
  W: 45, D: 17, H: 36, finish: "black-matte", panel_wood: "walnut 3/4", top_wood: "walnut butcher block 1.5",
  bays: [{ w: 35, drawers: { faces: [6.5, 9.5, 13] } }], side_panels: "wood", back: "open", hutch: HUTCH,
};
const build = (p: Record<string, unknown> = CLIENT_E) => caseGoods.build(p);
const refuses = (p: Record<string, unknown>, re: RegExp) => assert.throws(() => build(p), (e: unknown) => e instanceof Refusal && re.test(e.message), String(re));

// The differences Dave OK'd on 8 Dec, each tested where it is built: the drawer face boards and their straps
// (case-drawers.test.ts), the base side boards (angle OD - 5/8) and the top gussets (R17, 3 a rail).
const OKD_GOLDEN = /^(Walnut Plank 3\/4 - (Drawer|Base Side) |1\/8x1\.5 Strap (Top|Bottom) - Drawer |11ga Top Gusset )/;
const okdOurs = (p: Part) => /\.face\.(plank|strap)\./.test(p.role) || /^sidepanel\.[LR]\.plank/.test(p.role) || p.role.startsWith("top.gusset.");
// One handle on a face (named with no "(left)" or "(right)") takes Fusion's body names; a face's two handles keep ours.
const handleName = /^Stainless Handle - Drawer [^()]* - (post|bar)/;
// Two handles on each 35-1/2 drawer face, a quarter of the opening in from each side (R38; DECISIONS 2026-12-11, "Two handles
// over 30"); his file has one centred on each, 9 bodies. Dave, 2026-12-11, "Yes, two on both" (KNOWN-DIFFERENCES).
const TWO_HANDLES = [...Array.from({ length: 6 }, () => "missing Body1"), ...Array.from({ length: 3 }, () => "missing Body3"),
  ...["Top", "Mid", "Bottom"].flatMap((d) => ["left", "right"].flatMap((s) => ["bar", "post (left)", "post (right)"].map((b) => `extra Stainless Handle - Drawer ${d} (${s}) - ${b}`)))];

const compare = (skipSideStraps = false) => {
  const sideStrap = (n: string) => skipSideStraps && /^1\/8x1\.5 Strap (Top|Bottom) - Base Side /.test(n);
  const ours = build().parts.filter((p) => !okdOurs(p) && !sideStrap(p.name)).map((p) => p.shape === "item" && p.bodies
    ? { ...p, bodies: p.bodies.map((b) => ({ ...b, name: handleName.test(b.name) ? ({ post: "Body1", bar: "Body3" } as const)[b.what as "post" | "bar"] : b.name })) } : p) as Part[];
  const want: GoldenPart[] = golden.filter((g) => !OKD_GOLDEN.test(g.name) && !sideStrap(g.name)).map((g) => (g.name === "Body2" ? { ...g, name: "Body1" } : g));
  return compareToGolden(ours, want, 1 / 64);
};

test("the frozen coffee bar golden is the file signed on 8 Dec: 137 bodies", () => {
  assert.equal(golden.length, 137);
});

test("Client E's coffee bar, whole: every Fusion body matched by name and box but the OK'd differences", () => {
  const c = compare();
  const left = c.mismatches.map((m) => `${m.kind} ${m.name}`).sort();
  // OK'd 9 Dec (Dave: "Take all 3 picks", KNOWN-DIFFERENCES): 1) the back stiles stay on an open back, which Fusion
  // left off (case-goods-common section 1); 2) the base side straps sit on the edges of our side panels (R36, as Client D's),
  // 3/16 in from Fusion's, which sit on the 14 Nov panel edges.
  assert.deepEqual(left, [
    "box 1/8x1.5 Strap Bottom - Base Side L 10.625", "box 1/8x1.5 Strap Bottom - Base Side R 10.625",
    "box 1/8x1.5 Strap Top - Base Side L 10.625", "box 1/8x1.5 Strap Top - Base Side R 10.625",
    "extra 2x1 Back Stile L 29.5", "extra 2x1 Back Stile R 29.5",
    ...TWO_HANDLES,
  ].sort());
  assert.equal(c.goldenCount, 137 - 27 - 6 - 6 - 2); // less the OK'd: 27 drawer face boards, their 6 straps, 6 base side boards, 2 gussets
  // Everything else lands within a thousandth (the side straps aside, 3/16 off as pinned above; his 9 handle bodies missing, as pinned).
  const rest = compare(true);
  assert.deepEqual(rest.mismatches.filter((m) => m.kind !== "extra").map((m) => `${m.kind} ${m.name}`).sort(), TWO_HANDLES.filter((l) => l.startsWith("missing")).sort());
  assert.ok(rest.worst <= 0.001, `worst ${rest.worst}`);
});

test("the hutch is R42a's post frame: rails recessed inside the posts, wood flush to the 1x1 outside, W x (D - 2) shelves, no notches", () => {
  const parts = build().parts.filter((p) => p.role.startsWith("hutch."));
  const box = (role: string) => boxOf(parts.find((p) => p.role === role)!).map((x) => +x.toFixed(4));
  assert.deepEqual(box("hutch.post.FL"), [1, 2, 10, 11, 36, 82.5]);
  assert.deepEqual(box("hutch.post.BR"), [43, 44, 16, 17, 36, 82.5]);
  assert.deepEqual(box("hutch.rail.1.front"), [2, 43, 11, 12, 50, 51]); // its outer face on the posts' inner face
  assert.deepEqual(box("hutch.rail.1.L"), [1, 2, 11, 16, 50, 51]); // in the plane of the side posts
  assert.deepEqual(box("hutch.shelf.1"), [1, 44, 11, 16, 51, 52.5]); // 43 x 5: flush with the posts' outside faces, between front and back posts
  assert.deepEqual(box("hutch.top"), [0, 45, 9, 17, 82.5, 84]); // 1" over the posts at the sides and front, flush at the wall
  assert.deepEqual(box("hutch.carrier"), [3, 42, 10, 11, 33.5, 34.5]); // in the base, under the front posts
  assert.equal(parts.filter((p) => p.role.startsWith("hutch.rail.")).length, 12); // a ring under each shelf and one under the top
});

test("the coffee bar's cut list carries the hutch as Fusion's shop drawing does", () => {
  const cl = cutList(build().parts);
  const steel = (where: RegExp) => cl.steel.filter((l) => where.test(l.where)).map((l) => `${l.qty} x ${l.lengthText}`);
  assert.deepEqual(steel(/^Hutch post/), ["4 x 46-1/2"]);
  assert.deepEqual(steel(/^Hutch rail/), ["6 x 41"]);
  assert.deepEqual(steel(/^Hutch side rail/), ["6 x 5"]);
  assert.deepEqual(steel(/^Hutch carrier rail/), ["1 x 39"]);
  // Fusion: hutch top 45 x 8 x 1.5 and 2 hutch shelves 43 x 5 x 1.5, butcher block, grain along the 45.
  const wood = cl.wood.filter((l) => /^Hutch/.test(l.where)).map((l) => `${l.qty} x ${l.part} ${l.sizeText}`);
  assert.deepEqual(wood, ["1 x Black Walnut Butcher Block panel, lengthwise 45 x 8 x 1-1/2", "2 x Black Walnut Butcher Block panel, lengthwise 43 x 5 x 1-1/2"]);
});

test("a hutch the house rules do not cover is refused in plain words", () => {
  refuses({ ...CLIENT_E, hutch: { ...HUTCH, legs: 4 } }, /hutch has no setting called "legs"/);
  refuses({ ...CLIENT_E, hutch: { ...HUTCH, d: 2 } }, /at least 4" deep/);
  refuses({ ...CLIENT_E, hutch: { ...HUTCH, d: 17 } }, /hutch is 17" deep/);
  refuses({ ...CLIENT_E, hutch: { ...HUTCH, h: 38, shelves: [] } }, /too low/);
  refuses({ ...CLIENT_E, hutch: { ...HUTCH, shelves: [37] } }, /shelf at 37"/);
  refuses({ ...CLIENT_E, hutch: { ...HUTCH, shelves: [52.5, 53] } }, /shelves at 52-1\/2" and 53"/);
  refuses({ ...CLIENT_E, hutch: { ...HUTCH, h: 400 } }, /24 ft stick/);
  refuses({ ...CLIENT_E, W: 17, D: 45, bays: [{ w: 7 }], side_panels: "mesh", hutch: HUTCH }, /deeper .* than it is wide/);
});

test("without a hutch the case is unchanged: no hutch parts and the sides keep their names", () => {
  const { hutch: _, ...noHutch } = CLIENT_E;
  const parts = build(noHutch).parts;
  assert.equal(parts.filter((p) => p.role.startsWith("hutch.")).length, 0);
  assert.ok(parts.some((p) => p.name.startsWith("1x1x1/8 Angle - Side L ")));
});
