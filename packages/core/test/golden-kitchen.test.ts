// Client B's kitchen, the kitchen goldens (prep.md order 4: base cabinet v8 r2,
// upper cabinet v8 r2 QTY 2, island v5). Copied unchanged on 2026-12-08 from the shop's
// Drive and waiting on Dave's sign-off (goldens/kitchens/README.md). The base and upper are
// their r3 (12-08: the HRPO panels cut to angle OD - 5/8, "r3 SENT to Brandon + Kyle"); the
// island is v5 as released 11/30. Where they leave the house construction is drafted for
// Dave in docs/phase5/kitchen-differences.md, never fixed and never logged.
// Shop numbers are literals here (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { goldenParts, type GoldenPart } from "../src/index.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const G = path.join(ROOT, "goldens");
type Row = { name: string; comp: string; bb: number[]; path?: string; mat?: string };
const rows = (f: string): Row[] => JSON.parse(fs.readFileSync(path.join(G, "kitchens", f), "utf8"));
const BASE = rows("client-b-base-v8r2-r3.json"), UPPER = rows("client-b-upper-v8r2-r3.json"), ISLAND = rows("client-b-island-v5.json");
const one = (rs: Row[], re: RegExp) => { const n = rs.filter((r) => re.test(r.name)); assert.equal(n.length, 1, `${re}: ${n.length} bodies`); return n[0]!.bb; };
const many = (rs: Row[], re: RegExp) => rs.filter((r) => re.test(r.name));
/** The box around several bodies. */
const around = (rs: Row[]) => [0, 1, 2, 3, 4, 5].map((i) => (i % 2 ? Math.max : Math.min)(...rs.map((r) => r.bb[i]!))).map((x) => +x.toFixed(4));

test("the frozen golden copies are the files on the shop's Drive (hashes pinned), and each laser folder holds exactly them", () => {
  const files: Record<string, string> = {
    "kitchens/client-b-base-v8r2-r3.json": "e67983f92e721268280a85f8307581b5933ae6c73174ad9d4708cf4e9d83390e",
    "kitchens/client-b-upper-v8r2-r3.json": "09aaf9a974c724b8e36387b8b414828d82f18ff6b8061d181913631482fb3967",
    "kitchens/client-b-island-v5.json": "71954cb689415fad50bd5f2b802468955b6d9a3d44077f69188cea58132d18d9",
    "drawings/Client B - BASE cabinet v8 r2 - Shop Drawing r3.pdf": "315f46ab4862a998902bb65ee3b6bc5867e9a4fc6001d0a6f404aee79cfd4640",
    "drawings/Client B - UPPER cabinet v8 r2 (QTY 2) - Shop Drawing r3.pdf": "4c621132437263ed9ac2c9b42b28038d460d6527961ff71a41493089e85b5b62",
    "drawings/Client B - Island v5 - Shop Drawing.pdf": "c7a9c065cdaa9bb30f1eb7fa40beaf98b3f1339cd46d40a40d54ab24e45da515",
    "shop/Client B - Kitchenette v8 r2 - Saw Cut List.pdf": "91d58bad52c008b311924bce5066af96b2e8de7bc5bf1581b6c16ed4173b634c",
    "shop/Client B - Island v5 - Saw Cut List.pdf": "d74cb309db903f4fc02213d46960da6325cf4d5bd26db379fc47c540244d8b5c",
    "laser/client-b-v8r2/Backer HRPO R0.25 6 holes 36 x 30 - 16ga - QTY 2.dxf": "49ea48509fdb659703c140fc0f8626b9e7f0ae8cbaf4e80ceb7c09460fbf0df6",
    "laser/client-b-v8r2/Cabinet Floor 30 x 17 - 16ga - QTY 2.dxf": "89c7ce35904b80a8691e60efcb2e627bb1299ae3a88fcf0643cef0026bf9faac",
    "laser/client-b-v8r2/Cabinet Floor L 29.44 x 18 - 16ga - QTY 1.dxf": "a91238dfd9e90cad7587225c71858fa951a377394d292f9bca623157cbd12b8a",
    "laser/client-b-v8r2/Cabinet Floor R 50.97 x 18 - 16ga - QTY 1.dxf": "4ea50c0cadab4f8a2c50f78089725e2ad516c4d0ebc46c75c75cba165d870704",
    "laser/client-b-v8r2/Divider Fridge (1-2 off floor) 32 x 17.9375 - 16ga - QTY 1.dxf": "1e60f55e9672d643ed02dd48ff48617df06e44005e80420742e826d2e1ce5911",
    "laser/client-b-v8r2/Divider L 28.5 x 17.9375 - 16ga - QTY 1.dxf": "1bb4541f2c57ddbfd8d022a9a09e610b7493cc34490bf5ca498015ca2af2d200",
    "laser/client-b-v8r2/Divider R 28.5 x 17.9375 - 16ga - QTY 1.dxf": "1bb4541f2c57ddbfd8d022a9a09e610b7493cc34490bf5ca498015ca2af2d200",
    "laser/client-b-v8r2/HRPO Fridge Back Panel (16 vent slots 6x0.5, 1-2 off floor) 34 x 20.5 - 16ga - QTY 1.dxf": "322bf949ad2c049106fea8b3b57fb7cfe45c286678a370ca6d50d53f069c45ae",
    "laser/client-b-v8r2/HRPO Fridge Liner L (1-2 off floor) 34 x 19 - 16ga - QTY 1.dxf": "c54415e0914942bdeaeb5293c5e26f7540722b5288801409262891c16c6c0626",
    "laser/client-b-v8r2/HRPO Fridge Liner R (1-2 off floor) 34 x 19 - 16ga - QTY 1.dxf": "c54415e0914942bdeaeb5293c5e26f7540722b5288801409262891c16c6c0626",
    "laser/client-b-v8r2/Shelf Door Bay L 29.19 x 17.9375 - 16ga - QTY 1.dxf": "07e786e9f7b0993e8dbe69add2813c91f0324b03d9158b56b0c5952eda3e9f65",
    "laser/client-b-v8r2/Shelf Door Bay R 50.72 x 17.9375 - 16ga - QTY 1.dxf": "d8910c894e845803eb17571181642c46f10b81b137416a5269a5ab9d1f4f37c5",
    "laser/client-b-v8r2/Shelf Upper L 29.75 x 16.9375 - 16ga - QTY 2.dxf": "07ce6ec9dbefd93afefa2beeaa0972ac65ec00e69edad6d692a27bc9afa5ff66",
    "laser/client-b-v8r2/Shelf Upper R 29.75 x 16.9375 - 16ga - QTY 2.dxf": "2bde1e094049a70bb5161ab75bb5de0c03b49acbd3618e53417754f566ab14d3",
    "laser/client-b-v8r2-hrpo-r3/HRPO Panel - Base Door 1 27.375 x 11.125 - 16ga - QTY 1.dxf": "06e653e38b0238f28859f9aa7eba2f4770db9c8b1c2ff269e33903e4338c50d0",
    "laser/client-b-v8r2-hrpo-r3/HRPO Panel - Base Door 2 27.375 x 11.125 - 16ga - QTY 1.dxf": "06e653e38b0238f28859f9aa7eba2f4770db9c8b1c2ff269e33903e4338c50d0",
    "laser/client-b-v8r2-hrpo-r3/HRPO Panel - Base Door 3 27.375 x 21.375 - 16ga - QTY 1.dxf": "133cc2d4313770f34f4e809cd6b1c4a29a6e0790148294874d5880e5e68b845f",
    "laser/client-b-v8r2-hrpo-r3/HRPO Panel - Base Door 4 27.375 x 21.375 - 16ga - QTY 1.dxf": "133cc2d4313770f34f4e809cd6b1c4a29a6e0790148294874d5880e5e68b845f",
    "laser/client-b-v8r2-hrpo-r3/HRPO Panel - Base Side L 28.875 x 17.375 - 16ga - QTY 1.dxf": "a7824dd42ae7954289b34b6d780426c3a40fb766e9bac06d2247a0ca4664326c",
    "laser/client-b-v8r2-hrpo-r3/HRPO Panel - Base Side R 28.875 x 17.375 - 16ga - QTY 1.dxf": "a7824dd42ae7954289b34b6d780426c3a40fb766e9bac06d2247a0ca4664326c",
    "laser/client-b-v8r2-hrpo-r3/HRPO Panel - Drawer Bottom 33.875 x 12.375 - 16ga - QTY 1.dxf": "d092008b76683ec0f2c74b489fa4502444673415f89e0f64e8e92b691b300360",
    "laser/client-b-v8r2-hrpo-r3/HRPO Panel - Drawer Mid 33.875 x 8.875 - 16ga - QTY 1.dxf": "11a6d79693bf5ce8b1ae0c2dde26e66f36f5d6e8a716c861bcbdc45c66293ed0",
    "laser/client-b-v8r2-hrpo-r3/HRPO Panel - Drawer Top 33.875 x 5.875 - 16ga - QTY 1.dxf": "8e6aacac985c6a98c622487c7aedb67bc2e49e3c2e2669d50ae74dcbbebebc6b",
    "laser/client-b-v8r2-hrpo-r3/HRPO Panel - Upper Side (L and R, both uppers) 32.375 x 16.375 - 16ga - QTY 4.dxf": "35f713a8239cffd870b3c132729aa0529923b38c79277fa9c68047004db76c99",
    "laser/client-b-island-v5/Cabinet Floor 66 x 24 - 16ga - QTY 1.dxf": "d914fb223f2a0c442a3e336344ae14912fd146cce66ae1f176ce992d28b26667",
    "laser/client-b-island-v5/Caster Mount Plate 3 x 3 - 1-4in - QTY 4.dxf": "7e9b4a226f416efd9b94dbf274026cfc0fb4a79cf48988c6489d10455a96ff48",
    "laser/client-b-island-v5/Divider 27.295 x 24 - 16ga - QTY 2.dxf": "c8b8664b26f7f92c8b34e1a176ac3b8e74a038b60b24c93841aa8685e995f602",
    "laser/client-b-island-v5/HRPO Panel - Back 1 and 3 27.045 x 17.75 - 16ga - QTY 2.dxf": "1cdf7c3c948e3102f5b0706fa1c56eaa79208deb61ca6f788aee0a052663632c",
    "laser/client-b-island-v5/HRPO Panel - Back 2 27.045 x 21.75 - 16ga - QTY 1.dxf": "7b092bb4b22f9de9333549314eb1688be24b17f0b401f055790f4103cb7d143d",
    "laser/client-b-island-v5/HRPO Panel - Door CL and CR 25.545 x 8.75 - 16ga - QTY 2.dxf": "268fb0870727ddd75c0099e89a88ff591749f14cbeb996b2d06464b4a50bc379",
    "laser/client-b-island-v5/HRPO Panel - Door L and R 25.545 x 16.25 - 16ga - QTY 2.dxf": "df1eccb9689fb6f67906f6e26314ef49db5eee692a220f757eb389a591c22335",
    "laser/client-b-island-v5/HRPO Panel - End 27.045 x 23.75 - 16ga - QTY 2.dxf": "9124df5ec9b16712771687f30c3a12e649815655d76fec8219f0ebdbb35f12b4",
    "laser/client-b-island-v5/Shelf C 23.75 x 23.69 - 16ga - QTY 1.dxf": "e4ffe491d988c58eca39344602bccac0605f00973f93dc3184dbc2fe4d44f3b7",
    "laser/client-b-island-v5/Shelf L and R 23.75 x 20.72 - 16ga - QTY 2.dxf": "f4a44d609d6f89df427169db8b9f6898c0fd27710bcf5d105bf6c43c580a5d81"
  };
  for (const [f, h] of Object.entries(files)) assert.equal(createHash("sha256").update(fs.readFileSync(path.join(G, f))).digest("hex"), h, f);
  for (const dir of ["laser/client-b-v8r2", "laser/client-b-v8r2-hrpo-r3", "laser/client-b-island-v5"]) {
    assert.deepEqual(fs.readdirSync(path.join(G, dir)).sort(), Object.keys(files).filter((f) => f.startsWith(`${dir}/`)).map((f) => path.basename(f)).sort(), dir);
  }
  // The v8r2 folder's 13 files marked "SUPERSEDED 12-08 (OD-1-4, too big)" on the Drive were left there: the r3 folder replaces them.
  assert.ok(!fs.readdirSync(path.join(G, "laser/client-b-v8r2")).some((f) => /SUPERSEDED/.test(f)));
});

test("the base: 195 bodies in 9 assemblies, its walnut and river top 144 x 24 on 34-1/2 legs inset 1 at the ends, front and back", () => {
  assert.equal(BASE.length, 195);
  const by: Record<string, number> = {};
  for (const r of BASE) by[r.path!.split("/")[0]!] = (by[r.path!.split("/")[0]!] ?? 0) + 1;
  assert.deepEqual(by, { "Base - Side Panels": 14, "Base - Top": 3, "Base - Frame": 26, "Base - Interior": 28, "Base - Doors": 52, "Base - Drawer Faces": 21,
    "Base - Drawer Boxes": 24, "Stainless Handle": 21, "Base - Fridge Surround (option)": 6 });
  assert.deepEqual(around(many(BASE, /^(Walnut Butcher Block Top|Teal Epoxy River)/)), [0, 144, 0, 24, 34.5, 36]);
  assert.deepEqual(around(many(BASE, /^2x2 Leg /)), [1, 143, 1, 23, 0, 34.5]);
});

test("the upper (one of two): 72 bodies, a 36 x 23 walnut top on 36 legs hung with their bottoms at 54; the top 1 over the legs front and back", () => {
  assert.equal(UPPER.length, 72);
  assert.deepEqual(one(UPPER, /^Walnut Butcher Block Top /), [0, 36, 1, 24, 90, 91.5]);
  assert.deepEqual(around(many(UPPER, /^2x2 Leg /)), [1, 35, 2, 23, 54, 90]);
  // Its datum is the wall: the case-goods datum (top front at Y 0, floor at Z 0) is this file moved 1 back and 54 down.
});

test("the island: 140 bodies, a 72 x 30 walnut and river top; legs inset 1 all round, on 1/4 caster plates, the frame bottom 4.205 off the floor", () => {
  assert.equal(ISLAND.length, 140);
  assert.deepEqual(around(many(ISLAND, /^(Walnut Butcher Block Top|Teal Epoxy River)/)), [0, 72, 0, 30, 34.5, 36]);
  assert.deepEqual(around(many(ISLAND, /^2x2 Leg /)), [1, 71, 1, 29, 4.205, 34.5]);
  assert.deepEqual(around(many(ISLAND, /^1\/4 Caster Mount Plate /)), [0.5, 71.5, 0.5, 29.5, 3.955, 4.205]);
});

// ---- body to part: every body is built by exactly one part of the case builder, or is its own chunk named for its question.
const rulesOf = (f: string) => JSON.parse(fs.readFileSync(path.join(G, "kitchens", `${f}.rules.json`), "utf8"));
const parts = (f: string) => goldenParts(rows(`${f}.json`), rulesOf(f));
const chunkCounts = (f: string) => {
  const chunks = rulesOf(f).chunks as Record<string, string[]>;
  const counts: Record<string, number> = {};
  for (const g of parts(f)) {
    const c = Object.entries(chunks).filter(([, pats]) => pats.some((re) => new RegExp(re).test(g.name))).map(([k]) => k);
    assert.equal(c.length, 1, `${f}: ${g.name} in ${c.length} chunks (${c.join(", ")})`);
    counts[c[0]!] = (counts[c[0]!] ?? 0) + 1;
  }
  return counts;
};
const box = (gs: GoldenPart[], re: RegExp) => { const n = gs.filter((g) => re.test(g.name)); assert.equal(n.length, 1, `${re}: ${n.length}`); return n[0]!.box.map((x) => +x.toFixed(4)); };

test("body to part: every base, upper and island body lands in exactly one chunk", () => {
  assert.deepEqual(chunkCounts("client-b-base-v8r2-r3"), { "5a carcass": 29, "5b bays, doors, panels, mesh, hardware": 95, "5c drawers": 49, "5d interior": 10,
    "kitchen: fridge bay to the floor (question 3)": 7, "kitchen: door pairs (question 4)": 2, "kitchen: river top (question 10)": 3 });
  assert.deepEqual(chunkCounts("client-b-upper-v8r2-r3"), { "5a carcass": 19, "5b bays, doors, panels, mesh, hardware": 44, "5d interior": 8, "kitchen: door pairs (question 4)": 1 });
  assert.deepEqual(chunkCounts("client-b-island-v5"), { "5a carcass": 16, "5b bays, doors, panels, mesh, hardware": 62, "5d interior": 12, "kitchen: framed back (question 8)": 15,
    "kitchen: casters (question 9)": 4, "kitchen: river top (question 10)": 3, "bought for fit: 4 handles and 4 casters (counted)": 28 });
});

test("the upper's rules move it onto the case-goods datum: its top X 0 to 36, Y 0 to 23 on 36 legs from the floor", () => {
  const up = parts("client-b-upper-v8r2-r3");
  assert.deepEqual(box(up, /^Walnut Butcher Block Top /), [0, 36, 0, 23, 36, 37.5]);
  assert.deepEqual(box(up, /^2x2 Leg FL /), [1, 3, 1, 3, 0, 36]);
});

test("the island's bought bodies: 12 handle bodies on the doors and 16 caster bodies under the plates, told apart by place", () => {
  const b = parts("client-b-island-v5").filter((g) => /^Body[1-4]$/.test(g.name));
  assert.equal(b.filter((g) => g.box[5]! <= 4.205 + 1e-6).length, 16);
  assert.equal(b.filter((g) => g.box[4]! >= 20).length, 12);
});

// ---- where they leave the house, measured from the files (docs/phase5/kitchen-differences.md): pinned, never fixed, never logged.
test("not decided: door pairs under 30 (R58 is one door up to 30): the base's 27-1/2 left bay and the upper's 26 bay; his 48 right bay needs its pair", () => {
  const base = parts("client-b-base-v8r2-r3"), up = parts("client-b-upper-v8r2-r3");
  assert.equal(box(base, /^2x1 Divider Stile L /)[0]! - box(base, /^2x1 Fridge Stile /)[1]!, 27.5);
  assert.equal(box(base, /^2x1 Stile R /)[0]! - box(base, /^2x1 Divider Stile R /)[1]!, 48);
  assert.deepEqual([box(base, /^1x1 Tube - Base Door 1 Top /), box(base, /^1x1 Tube - Base Door 2 Top /)].map((b) => b[1]! - b[0]!), [13.75, 13.75]);
  assert.equal(box(up, /^2x1 Stile R /)[0]! - box(up, /^2x1 Stile L /)[1]!, 26);
  assert.deepEqual([box(up, /^1x1 Tube - Upper L Door L Top /), box(up, /^1x1 Tube - Upper L Door R Top /)].map((b) => b[1]! - b[0]!), [13, 13]);
});

test("not decided: his base door pulls sit 26-3/4 to 27-1/4 at their lower post, high on the door (R38 is mid-height, 18-3/4); his mesh uppers have handles (R13)", () => {
  const base = parts("client-b-base-v8r2-r3").filter((g) => /^Body1$/.test(g.name) && g.box[1]! - g.box[0]! < 1);
  // Door pulls are vertical (the 3 drawer pulls are at X 69.75 to 70.25, one above another): 4 lower posts at Z 26.75 to 27.25.
  assert.deepEqual(base.filter((g) => g.box[0]! !== 69.75).map((g) => [g.box[4], g.box[5]]), [[26.75, 27.25], [26.75, 27.25], [26.75, 27.25], [26.75, 27.25]]);
  const up = parts("client-b-upper-v8r2-r3");
  assert.ok(up.some((g) => /^#9 Expanded Mesh - Upper L Door/.test(g.name)) && up.filter((g) => /^Body[123]$/.test(g.name)).length === 6);
});

test("not decided: top gussets against R17's count (3 a rail up to 60, one more each full 16 beyond; none on side rails)", () => {
  const count = (gs: GoldenPart[], re: RegExp) => gs.filter((g) => re.test(g.name)).length;
  const base = parts("client-b-base-v8r2-r3"), up = parts("client-b-upper-v8r2-r3"), isl = parts("client-b-island-v5");
  const r17 = (len: number) => 3 + Math.max(0, Math.floor((len - 60) / 16));
  assert.deepEqual([count(base, /Top Gusset .* Front$/), count(base, /Top Gusset .* Back$/), count(base, /Top Gusset .* Side [LR]$/)], [7, 8, 2]);
  assert.deepEqual([r17(115.5), r17(138)], [6, 7]);
  assert.deepEqual([count(up, /Top Gusset .* Front$/), count(up, /Top Gusset .* Back$/), count(up, /Top Gusset .* Side [LR]$/)], [2, 2, 2]);
  assert.equal(r17(30), 3);
  assert.deepEqual([count(isl, /Top Gusset .* Front x\d+$/), count(isl, /Top Gusset .* Back x\d+$/)], [2, 2]);
  assert.equal(r17(66), 3);
});

test("not decided: the island's HRPO panels are angle OD - 1/4 (R43 is OD - 5/8 since 1 Dec) and none has a strap (R36)", () => {
  const isl = parts("client-b-island-v5");
  const frame = isl.filter((g) => /^1x1x1\/8 Angle - End L /.test(g.name));
  assert.equal(frame.length, 4);
  const fy = Math.max(...frame.map((g) => g.box[3]!)) - Math.min(...frame.map((g) => g.box[2]!)), fz = Math.max(...frame.map((g) => g.box[5]!)) - Math.min(...frame.map((g) => g.box[4]!));
  const p = box(isl, /^16ga HRPO Panel - End L /);
  assert.deepEqual([+(fy - (p[3]! - p[2]!)).toFixed(4), +(fz - (p[5]! - p[4]!)).toFixed(4)], [0.25, 0.25]);
  assert.equal(isl.filter((g) => /Strap/.test(g.name)).length, 0);
});
