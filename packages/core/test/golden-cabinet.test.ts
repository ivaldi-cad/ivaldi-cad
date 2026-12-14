// Client A's cabinets, the cabinet goldens (prep.md order 5: china cabinet BASE v2 and
// HUTCH v2, fireplace tower v3 BUILD 2, wall display case v2, all released 24 Nov). Copied
// unchanged on 2026-12-08 from the shop's Drive and waiting on Dave's sign-off
// (goldens/cabinets/README.md). The base and hutch prints are their r3 (12-08: Brandon's backers and
// a doors sheet, R84); the geometry is the 25 Nov export, before that change. Where they leave the
// house construction is drafted for Dave in docs/phase5/cabinet-differences.md, never fixed and
// never logged. Shop numbers are literals here (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { goldenParts, caseGoods, type GoldenPart, type SheetPart } from "../src/index.ts";
import { CLIENT_A } from "./client-a-cabinets.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const G = path.join(ROOT, "goldens");
type Row = { name: string; comp: string; bb: number[]; mat: string };
const rows = (f: string): Row[] => JSON.parse(fs.readFileSync(path.join(G, "cabinets", `${f}.json`), "utf8"));
const FILES = ["client_a_china_base", "client_a_china_hutch", "client_a_tower", "client_a_display"] as const;
const rulesOf = (f: string) => JSON.parse(fs.readFileSync(path.join(G, "cabinets", `${f}.rules.json`), "utf8"));
const parts = (f: string) => goldenParts(rows(f), rulesOf(f));
const one = (gs: GoldenPart[], re: RegExp) => { const n = gs.filter((g) => re.test(g.name)); assert.equal(n.length, 1, `${re}: ${n.length}`); return n[0]!.box.map((x) => +x.toFixed(4)); };
const count = (gs: GoldenPart[], re: RegExp) => gs.filter((g) => re.test(g.name)).length;
/** The box around several bodies. */
const around = (gs: GoldenPart[]) => [0, 1, 2, 3, 4, 5].map((i) => (i % 2 ? Math.max : Math.min)(...gs.map((g) => g.box[i]!))).map((x) => +x.toFixed(4));
const span = (b: readonly number[], ax: 0 | 1 | 2) => +(b[2 * ax + 1]! - b[2 * ax]!).toFixed(4);

test("the frozen golden copies are the files on the shop's Drive (hashes pinned), and each laser folder holds exactly them", () => {
  const files: Record<string, string> = {
    "cabinets/client_a_china_base.json": "b987f3ea2ced57632e9d63994f95b7e909f21bb840b3c9a06bfc827a10cd1973",
    "cabinets/client_a_china_hutch.json": "acb5013da3d61fff8f6efb06433fb3b03c5842a2c588e783095cd599452f3867",
    "cabinets/client_a_tower.json": "de04406c47d633ac2f2cecd52da81b59ab51c7cf494f2cfafae1844cb4b84576",
    "cabinets/client_a_display.json": "f4791bd6e5a5a565c899b74b76f26a6e72f0394001385267cf77d353a5d101fd",
    "drawings/Client A - China Cabinet BASE 96x25x37.5 v2 - Shop Drawing r3.pdf": "f0ca401124f00f4bfb58aa71fe92561d53ace8dbcfb3183dad8b1b29bb15c3dd",
    "drawings/Client A - China Cabinet HUTCH 92x23.5x49.75 v2 - Shop Drawing r3.pdf": "e6ea2fa96eb574cef95abece97ceebbcb8c1c61456fe7c3e4801ba1172a7dabd",
    "drawings/Client A - Fireplace Tower 42x24x96 v3 - Shop Drawing (BUILD 2).pdf": "3389825ff56cdf35851451134db86b8f56125ff819b7516a592a4a64f0c1ec38",
    "drawings/Client A - Wall Display Case 84x12x36 v2 - Shop Drawing.pdf": "564e110b428728c623cc40e1c34778ae12edf8b84aa7608f312ed426a69178e3",
    "shop/Client A - Whole Job v2 - Saw Cut List.pdf": "3a2eaf7a4d158b59a8d38eb6ec0c2b0d8b7b1ff6f98f6540b0ce17f51e1461d4",
    "laser/client-a-v2/china-base/11ga Magnet Tab 1.25x1.5 - Base Door 1.dxf": "4002f01a4596ae4e17ed46e137089de7cc354fae946d4f8ac446d57f1ad27344",
    "laser/client-a-v2/china-base/11ga Magnet Tab 1.25x1.5 - Base Door 2.dxf": "1ff27278cbf0ef6ae7b676aa4a361aafe840d3c3e873fc9c406fa71d281eb747",
    "laser/client-a-v2/china-base/11ga Magnet Tab 1.25x1.5 - Base Door 3.dxf": "f81cfcea51ea52ccbd5e09f65d9978240653de18efc95d40471e4eade63bc503",
    "laser/client-a-v2/china-base/11ga Magnet Tab 1.25x1.5 - Base Door 4.dxf": "2e5c540913fe347f5b2d63b2d4e8f7eb63963d4a3ae35eccfc2b6f545dd318f8",
    "laser/client-a-v2/china-base/11ga Top Gusset 3.72x1 Back.dxf": "d8ebfc68a3d1073637bdebb5d0d8728b2cc3e64c69091d957994003301ddb0c9",
    "laser/client-a-v2/china-base/11ga Top Gusset 3.72x1 Front.dxf": "e24afb7f57033a9f8fa4015b3f8f5a114c635daed0b4d03b9720f06659547268",
    "laser/client-a-v2/china-base/16ga Cabinet Floor 90x19.dxf": "eb40e35269b2a53ad739bd778615da21b0ce22e2e571b59a3ccebcf1730aa620",
    "laser/client-a-v2/china-base/16ga Divider L (behind stile, door bay - drawer stack).dxf": "a4c342ac5642faf71809bc7f5fe397389910ae1c2e09a6d8448300f4974548b0",
    "laser/client-a-v2/china-base/16ga Divider R (behind stile, door bay - drawer stack).dxf": "a4c342ac5642faf71809bc7f5fe397389910ae1c2e09a6d8448300f4974548b0",
    "laser/client-a-v2/china-base/16ga Shelf Door Bay L 32.47x18.938.dxf": "448fc5e3407c740a4ad5383c8d1fcb59367f9cad40b392de57bb05cbe49f3dd6",
    "laser/client-a-v2/china-base/16ga Shelf Door Bay R 32.47x18.938.dxf": "389af8e31286fc7d04d64df92a7ad1d85493d4114e5f651571978d765f43983b",
    "laser/client-a-v2/china-hutch/1-8 Leg Bottom Plate 2x2 BL.dxf": "a8c93b17e8abe9033651834d30b7001d8ccaab283d6aea95adc3803aa17872b8",
    "laser/client-a-v2/china-hutch/1-8 Leg Bottom Plate 2x2 BR.dxf": "6b548d3da58af90a3dc76590e04c522dbe6e71a94f9ad0a78cf5e53eb8c7dc02",
    "laser/client-a-v2/china-hutch/1-8 Leg Bottom Plate 2x2 FL (tapped 5-16-18 for the tie bolt).dxf": "b660483e30faa684cb43009c102cec7ed61ec2aca810757b5079dcd0ea62c43c",
    "laser/client-a-v2/china-hutch/1-8 Leg Bottom Plate 2x2 FR (tapped 5-16-18 for the tie bolt).dxf": "12005a32a6ea268e062e2cc260ec72750f5ab76253e5283f9c75fe328b4a5977",
    "laser/client-a-v2/china-hutch/11ga Magnet Tab 1.25x1.5 - Hutch Door 1.dxf": "d5f0d4054e90f25e8435ce20e41bfba8bc5de34ef69476e2e95972eccdcfe49f",
    "laser/client-a-v2/china-hutch/11ga Magnet Tab 1.25x1.5 - Hutch Door 2.dxf": "aeba2310a076dd5e87349a49a954a21ea2a0605a5b7a32fc9261d54e75ccfd31",
    "laser/client-a-v2/china-hutch/11ga Magnet Tab 1.25x1.5 - Hutch Door 3.dxf": "c818d28f23daeb390cffb73ce2a604c95f3e44deb2eafa0bc26fa66d8a322052",
    "laser/client-a-v2/china-hutch/11ga Magnet Tab 1.25x1.5 - Hutch Door 4.dxf": "006812d74d471c27da719094bc3543531d45d7aea51d7768ea3a59a74c0247ec",
    "laser/client-a-v2/china-hutch/11ga Top Gusset 3.72x1 Back.dxf": "9f1bf4c1cf53273fa407ea1ed5f937d35923ebd46b98e6af5fa0b43f78082f69",
    "laser/client-a-v2/china-hutch/11ga Top Gusset 3.72x1 Front.dxf": "5aff6b032e5a0c35cc4d072c4f0e0c1add9e51578da8f792ac23fe6c16f403f0",
    "laser/client-a-v2/china-hutch/16ga Hutch Floor 86x17.dxf": "1ce619fe0dee5c85a8ef2e7cdceed72e0dcc814d744eac6a7dc20220ce91aece",
    "laser/client-a-v2/china-hutch/16ga Shelf Hutch z54 85.5x16.938.dxf": "bcc5808cdb5f74140139bf777c6ffa7f61594a68bcac6ef2e6223995002d9a2d",
    "laser/client-a-v2/china-hutch/16ga Shelf Hutch z68.5 85.5x16.938.dxf": "bcc5808cdb5f74140139bf777c6ffa7f61594a68bcac6ef2e6223995002d9a2d",
    "laser/client-a-v2/display-case/1-8 End Cap 2x2 BL (bottom of post, R32).dxf": "530a09fa4fabd091516ff02c94076eb84ae4ffec900fdc240d3ba1d55ad94d23",
    "laser/client-a-v2/display-case/1-8 End Cap 2x2 BR (bottom of post, R32).dxf": "caaaebece2c955778b7eba0c52c0ed6e3ca7dd0664f714465d098b21c6283a2f",
    "laser/client-a-v2/display-case/1-8 End Cap 2x2 FL (bottom of post, R32).dxf": "49fe2136e2a589719eb2fad1e802af4897cf924b57dd8ccaf56db9fd1cc9cba1",
    "laser/client-a-v2/display-case/1-8 End Cap 2x2 FR (bottom of post, R32).dxf": "beb015dd48274544eab9a2de57b07075ec61268b21b4960b3f50e07c89fd3253",
    "laser/client-a-v2/display-case/11ga Magnet Tab 1.25x1.5 - Display Door 1.dxf": "81791045a7a7df805716acb6b28dc22275016a5976f74c4fed0798cd99455b6e",
    "laser/client-a-v2/display-case/11ga Magnet Tab 1.25x1.5 - Display Door 2.dxf": "3a70141cdc18441bc51879ad839b193ab3806664c66977a79222a49ad3b0d4a0",
    "laser/client-a-v2/display-case/11ga Magnet Tab 1.25x1.5 - Display Door 3.dxf": "60b4b09069367e5310cd000d7de7a4c12b8b07066c47116156a16fd6589c7b64",
    "laser/client-a-v2/display-case/11ga Magnet Tab 1.25x1.5 - Display Door 4.dxf": "e5dcc042c9e29ecbb00f9fa2f7ae6267d46366f7d59abce7a87f7088fa3bac89",
    "laser/client-a-v2/display-case/11ga Top Gusset 3.72x1 Front.dxf": "d756f4e04072fc659d10ab822cbce6f0a5ab8b4f42beece01979ff96e7e4a44e",
    "laser/client-a-v2/display-case/16ga Backer Display 77.875x34.375 (14 screw holes, 0 x 2in cord holes).dxf": "fe2ad9a84322bc625c64a195617a3324b409ee79a62b5d99c901ec6ad3dc522e",
    "laser/client-a-v2/tower/11ga Magnet Tab 2.5x1.25 under Mid Rail (both doors) - Tower L.dxf": "b01b0fda5ca4709cbf330d308f84cf3947d16ccbea35254f2b0f71771b7b5d65",
    "laser/client-a-v2/tower/11ga Top Gusset 3.72x1 Back.dxf": "112d21c4ef3345c0e94314bec9c75772d6f7283f9c68e7fff02a8b8a2e485996",
    "laser/client-a-v2/tower/11ga Top Gusset 3.72x1 Front.dxf": "e24afb7f57033a9f8fa4015b3f8f5a114c635daed0b4d03b9720f06659547268",
    "laser/client-a-v2/tower/16ga Backer Tower L 35.875x92.375 (20 screw holes, 7 x 2in cord holes, 15x5 cable slot behind the receiver).dxf": "ff0400ca86b964fdecd16673edbf74559d812693f72c3b36232fa308450b81fc",
    "laser/client-a-v2/tower/16ga Cabinet Floor 36x18.dxf": "988288ca022a00aff9a85904d783a2471906f8646eacb403fee397380f39ad8f",
    "laser/client-a-v2-r3-backers/china-base/16ga Backer Base 87.5x32.5 (27 screw holes, 0 x 2in cord holes).dxf": "b102f5b69b2478b72e111cf2021c3865b8481ffacb58111c7614ca5c84fbbd47",
    "laser/client-a-v2-r3-backers/china-hutch/16ga Backer Hutch 83.5x45 (24 screw holes, 0 x 2in cord holes).dxf": "c86cd029393a7c6ab651bca3fea3f0b99807b01356e7e7bb6844e628c20c5514"
  };
  for (const [f, h] of Object.entries(files)) assert.equal(createHash("sha256").update(fs.readFileSync(path.join(G, f))).digest("hex"), h, f);
  for (const dir of ["laser/client-a-v2/china-base", "laser/client-a-v2/china-hutch", "laser/client-a-v2/display-case", "laser/client-a-v2/tower",
    "laser/client-a-v2-r3-backers/china-base", "laser/client-a-v2-r3-backers/china-hutch"]) {
    assert.deepEqual(fs.readdirSync(path.join(G, dir)).sort(), Object.keys(files).filter((f) => f.startsWith(`${dir}/`)).map((f) => path.basename(f)).sort(), dir);
  }
  assert.deepEqual(fs.readdirSync(path.join(G, "laser/client-a-v2")).sort(), ["china-base", "china-hutch", "display-case", "tower"]);
  // The two v2 backers marked "SUPERSEDED 12-08" on the Drive were left there: the r3 folder replaces them. The tower's mesh has no DXF (R72).
  for (const d of ["china-base", "china-hutch"]) assert.ok(!fs.readdirSync(path.join(G, "laser/client-a-v2", d)).some((f) => /SUPERSEDED|Backer/.test(f)), d);
  assert.ok(!fs.readdirSync(path.join(G, "laser/client-a-v2/tower")).some((f) => /Mesh/i.test(f)));
});

test("bodies by assembly: base 259, hutch 143, tower 89 (one of two), display 118", () => {
  const by = (f: string) => { const o: Record<string, number> = {}; for (const r of rows(f)) o[r.comp] = (o[r.comp] ?? 0) + 1; return o; };
  assert.deepEqual(by("client_a_china_base"), { "Base - Frame": 30, "Base - Side Panels": 22, "Base - Interior": 15, "Base - Doors": 68, "Base - Door Catches": 4,
    "Base - Drawer Faces": 56, "Base - Drawer Boxes": 32, "Base - Backer": 1, "Base - Top": 1, "Stainless Handle": 30 });
  assert.deepEqual(by("client_a_china_hutch"), { "Hutch - Frame": 26, "Hutch - Tie Bolts": 6, "Hutch - Side Panels": 22, "Hutch - Interior": 13, "Hutch - Doors (wire glass)": 48,
    "Hutch - Door Catches": 4, "Hutch - Backer": 1, "Hutch - Top": 1, "Stainless Handle": 12, "Hutch - Wire in Glass": 4, "Hutch - Lighting": 6 });
  assert.deepEqual(by("client_a_tower"), { "Tower L - Frame": 20, "Tower L - Side Panels": 22, "Tower L - Interior": 20, "Tower L - Backer": 1, "Tower L - Top": 1,
    "Tower L - Doors (mesh)": 22, "Tower L - Door Catches": 3 });
  assert.deepEqual(by("client_a_display"), { "Display - Frame": 22, "Display - Side Panels": 18, "Display - Interior": 12, "Display - Doors (glass)": 48, "Display - Door Catches": 4,
    "Display - Backer": 1, "Display - Top": 1, "Stainless Handle": 12 });
});

test("datums after the rules: each top's left front corner at X 0, Y 0; legs 1 in from the top's edges; the hutch moved off the base", () => {
  const top = (f: string) => one(parts(f), /Butcher Block/);
  const legs = (f: string) => around(parts(f).filter((g) => /^2x2 (Leg|Corner Post) /.test(g.name)));
  assert.deepEqual([top("client_a_china_base"), legs("client_a_china_base")], [[0, 96, 0, 25, 36, 37.5], [1, 95, 1, 24, 0, 36]]);
  assert.deepEqual([top("client_a_china_hutch"), legs("client_a_china_hutch")], [[0, 92, 0, 23, 46.5, 48], [1, 91, 1, 22, 0.125, 46.5]]);
  assert.deepEqual([top("client_a_tower"), legs("client_a_tower")], [[0, 42, 0, 24, 94.5, 96], [1, 41, 1, 23, 0, 94.5]]);
  // The display's back posts stand flush with the top's back edge (it hangs on the wall), on 1/8 end caps.
  assert.deepEqual([top("client_a_display"), legs("client_a_display")], [[0, 84, 0, 12, 34.5, 36], [1, 83, 1, 12, 0.125, 34.5]]);
  // The hutch's tie bolts run down through the 1-1/2 base top: their heads end 1/4 under it.
  assert.equal(around(parts("client_a_china_hutch").filter((g) => /^5\/16 Bolt Head/.test(g.name)))[4], -1.75);
});

test("body to part: every body lands in exactly one chunk (the case builder's, or one named for its question)", () => {
  const chunkCounts = (f: string) => {
    const chunks = rulesOf(f).chunks as Record<string, string[]>;
    const out: Record<string, number> = {};
    for (const g of parts(f)) {
      const c = Object.entries(chunks).filter(([, pats]) => pats.some((re) => new RegExp(re).test(g.name))).map(([k]) => k);
      assert.equal(c.length, 1, `${f}: ${g.name} in ${c.length} chunks (${c.join(", ")})`);
      out[c[0]!] = (out[c[0]!] ?? 0) + 1;
    }
    return out;
  };
  assert.deepEqual(chunkCounts("client_a_china_base"), { "5a carcass": 19, "5b bays, doors, panels, mesh, hardware": 136, "5c drawers": 90, "5d interior": 10,
    "cabinet: a drawer row over the doors (question 3)": 4 });
  assert.deepEqual(chunkCounts("client_a_china_hutch"), { "5a carcass": 19, "5b bays, doors, panels, mesh, hardware": 92, "5d interior": 8,
    "cabinet: a hutch on a base (question 5)": 10, "cabinet: glass (question 10)": 8, "cabinet: lighting (question 11)": 6 });
  assert.deepEqual(chunkCounts("client_a_tower"), { "5a carcass": 17, "5b bays, doors, panels, mesh, hardware": 49, "5d interior": 4,
    "cabinet: open bays over a door bay (question 7)": 14, "cabinet: wood shelves (question 9)": 5 });
  assert.deepEqual(chunkCounts("client_a_display"), { "5a carcass": 11, "5b bays, doors, panels, mesh, hardware": 84, "5d interior": 7,
    "cabinet: wall hung (question 6)": 9, "cabinet: wood shelves (question 9)": 3, "cabinet: glass (question 10)": 4 });
});

// ---- what matches the house construction, measured
test("the house way where it matches: bays + 2 in stiles fill W - 6; doors and faces the opening + 1/2; panels and mesh angle OD - 5/8 (R43)", () => {
  const stiles = (gs: GoldenPart[], re: RegExp) => gs.filter((g) => re.test(g.name)).map((g) => g.box).sort((a, b) => a[0]! - b[0]!);
  const bays = (ss: readonly (readonly number[])[]) => ss.slice(1).map((s, k) => +(s[0]! - ss[k]![1]!).toFixed(4));
  const base = parts("client_a_china_base"), hutch = parts("client_a_china_hutch"), disp = parts("client_a_display");
  assert.deepEqual(bays(stiles(base, /^2x1 Front Stile /)), [14, 14, 22, 14, 14]);
  assert.deepEqual(bays(stiles(hutch, /^2x1 Front Stile /)), [19, 19, 19, 19]);
  assert.deepEqual(bays(stiles(disp, /^2x1 (Hinge Stile|Center Hinge Stile|Pair Center) /)), [17, 17, 17, 17]);
  assert.equal(14 * 4 + 22 + 6 * 2, 96 - 6);
  assert.equal(19 * 4 + 5 * 2, 92 - 6);
  assert.equal(17 * 4 + 5 * 2, 84 - 6);
  // Doors: the base's 14 x 23 openings take 14-1/2 x 23-1/2 doors; the hutch's 19 x 43-1/2 take 19-1/2 x 44; the display's 17 x 31-1/2 take 17-1/2 x 32.
  assert.deepEqual([span(one(base, /^1x1 Tube - Base Door 1 Top /), 0), span(one(base, /^1x1 Tube - Base Door 1 Left /), 2)], [14.5, 23.5]);
  assert.deepEqual([span(one(hutch, /^1x1 Tube - Hutch Door 1 Top /), 0), span(one(hutch, /^1x1 Tube - Hutch Door 1 Left /), 2)], [19.5, 44]);
  assert.deepEqual([span(one(disp, /^1x1 Tube - Display Door 1 Top /), 0), span(one(disp, /^1x1 Tube - Display Door 1 Left /), 2)], [17.5, 32]);
  // The display's 2x1 "pair centres" leave the R11 1-1/2 gap: four single doors, the house layout.
  assert.equal(one(disp, /^1x1 Tube - Display Door 2 Left /)[0]! - one(disp, /^1x1 Tube - Display Door 1 Right /)[1]!, 1.5);
  // Panels and mesh: the base door's boards fill 12-1/2 - 5/8 with the house's 5 in boards and equal fillers (R48a); the tower's mesh 14-3/16 x 24-1/2 - 5/8.
  assert.deepEqual(caseGoods.boardWidths(12.5 - 0.625), [0.9375, 5, 5, 0.9375]);
  assert.equal(count(base, /^Ebony Oak Plank 3\/4 - Base Door 1 (0\.9375|5)x20\.875$/), 4);
  const tower = parts("client_a_tower");
  assert.deepEqual([span(one(tower, /^#9 Expanded Mesh - Tower L Door L /), 0), span(one(tower, /^#9 Expanded Mesh - Tower L Door L /), 2)], [13.5625, 23.875]);
  assert.deepEqual([span(one(tower, /^1x1x1\/8 Angle - Tower L Door L Top /), 0) - 0.625, span(one(tower, /^1x1x1\/8 Angle - Tower L Door L Left /), 2) - 0.625], [13.5625, 23.875]);
  // No handles on the tower's mesh doors (R13).
  assert.equal(count(tower, /^Body\d$/), 0);
});

test("the backers: the geometry still carries the v2 backers; the r3 DXFs are Brandon's formula, and the house build gives the same 87-1/2 x 32-1/2 at the base's size", () => {
  const b = one(parts("client_a_china_base"), /^16ga Backer /), h = one(parts("client_a_china_hutch"), /^16ga Backer /);
  assert.deepEqual([span(b, 0), span(b, 2), span(h, 0), span(h, 2)], [89.875, 33.875, 85.875, 46.375]);
  // Brandon (12-08): leg ID less 2-1/2 by stile plus 1-1/2. Base: legs 90 apart inside, stiles 31; hutch: 86 and 43-1/2.
  assert.deepEqual([90 - 2.5, 31 + 1.5, 86 - 2.5, 43.5 + 1.5], [87.5, 32.5, 83.5, 45]);
  const r3 = fs.readdirSync(path.join(G, "laser/client-a-v2-r3-backers/china-base"));
  assert.deepEqual(r3, ["16ga Backer Base 87.5x32.5 (27 screw holes, 0 x 2in cord holes).dxf"]);
  const door = (hinge: "L" | "R") => ({ w: 14, door: { hinge } });
  const house = caseGoods.build({ W: 96, D: 25, H: 37.5, side_panels: "wood", back: "closed", dividers: true,
    bays: [door("L"), door("R"), { w: 22, drawers: { faces: [15.5, 15.5] } }, door("L"), door("R")] });
  const backer = house.parts.find((p): p is SheetPart => p.shape === "sheet" && /Backer/.test(p.name))!;
  assert.deepEqual([backer.w, backer.h], [87.5, 32.5]);
  // With no drawer row there is no back mid rail: 26 holes, the edges and up each back bay stile.
  assert.match(backer.name, /\(26 screw holes\)$/);
  // The job as built, with his drawer row: 27, as Brandon's r3. This pin (ours, not a golden) said 26 with "his back stiles stop
  // under the drawer row", written before the drawer row was built; the 27th hole was our fault (client-a-differences.md, base group 4):
  // R57's holes run "plus any back mid rail", and the drawer row's back rail had none. Corrected to his count on 11 Dec; not a re-bless.
  const job = caseGoods.build(structuredClone(CLIENT_A.base) as Record<string, unknown>).parts.find((p): p is SheetPart => p.shape === "sheet" && p.role === "back.backer")!;
  assert.equal(job.name, "16ga Backer 87.5x32.5 (27 screw holes)");
});

// ---- where they leave the house, measured from the files (docs/phase5/cabinet-differences.md): pinned, never fixed, never logged.
test("not decided: the base's row of two 42-1/2 drawers over the four doors and the centre stack, on a 2x1 rail across the case (question 3)", () => {
  const base = parts("client_a_china_base");
  assert.deepEqual(one(base, /^2x1 Front Drawer Rail \(under long drawers\) /), [5, 91, 2, 3, 27, 29]);
  assert.deepEqual([one(base, /^1x1x1\/8 Angle - Drawer Long L Top /), one(base, /^1x1x1\/8 Angle - Drawer Long R Top /)].map((b) => span(b, 0)), [42.5, 42.5]);
  // The bay stiles stop under the drawer row (23 long); only the end stiles run the full 31.
  assert.deepEqual(parts("client_a_china_base").filter((g) => /^2x1 Front Stile /.test(g.name)).map((g) => span(g.box, 2)).sort(), [23, 23, 23, 23, 31, 31]);
});

test("not decided: dividers only beside the base's drawer stack; each pair of door bays shares one compartment and one shelf (question 4)", () => {
  const base = parts("client_a_china_base");
  assert.equal(count(base, /^16ga Divider /), 2);
  assert.deepEqual(one(base, /^16ga Shelf Door Bay L /).slice(0, 2), [3.25, 35.72]);
});

test("not decided: the hutch stands on the base on 1/8 leg plates, bolted at the front and pinned at the back, with no toe (question 5)", () => {
  const hutch = parts("client_a_china_hutch");
  assert.equal(count(hutch, /^1\/8 Leg Bottom Plate 2x2 /), 4);
  assert.equal(count(hutch, /^5\/16-18 x 1\.75 Hex Bolt /), 2);
  assert.equal(count(hutch, /^3\/8 Locating Pin /), 2);
  assert.deepEqual(one(hutch, /^2x1 Front Bottom Rail /).slice(4), [0, 2]);
});

test("not decided: the display hangs on the wall: posts on end caps, its bottom rails at the bottom, a 2x1 back top rail for the lags, no back gussets (question 6)", () => {
  const d = parts("client_a_display");
  assert.equal(count(d, /^1\/8 End Cap 2x2 /), 4);
  assert.deepEqual(one(d, /^2x1 Front Bottom Rail /).slice(4), [0, 2]);
  assert.deepEqual(one(d, /^2x1 Back Top Rail \(wall mount/).slice(4), [32.5, 34.5]);
  assert.deepEqual([count(d, /Top Gusset .* Front$/), count(d, /Top Gusset .* Back$/)], [3, 0]);
});

test("not decided: the tower's open bays over a door bay, a 1x1 mid rail between, wood shelves on 1x1 rails (questions 7 and 9)", () => {
  const t = parts("client_a_tower");
  assert.deepEqual(one(t, /^1x1 Front Mid Rail /).slice(4), [30, 31]);
  assert.equal(count(t, /^1x1 Shelf Rail (Front|Back) /), 8);
  // His wood shelves fill the inside 36 x 18 (R42 house: 16 ga, 1/4 off the sides and 1/8 under the depth; wood planks 1/16 or 5/16 under).
  assert.deepEqual(one(t, /^Ebony Oak Shelf 3\/4 36x18 top z43\.5$/).slice(0, 4), [3, 39, 3, 21]);
});

test("not decided: the tower's pair of doors meets 1/8 apart with no centre member (R11), one magnet tab under the mid rail catching both (question 8)", () => {
  const t = parts("client_a_tower");
  assert.equal(+(one(t, /^1x1 Tube - Tower L Door R Left /)[0]! - one(t, /^1x1 Tube - Tower L Door L Right /)[1]!).toFixed(4), 0.125);
  assert.equal(count(t, /Center|Centre/), 0);
  assert.equal(count(t, /^11ga Magnet Tab 2\.5x1\.25 /), 1);
});

test("not decided: glass, his 1/4 wire and 1/8 antique cut to the angle OD - 1/4 (house, Dave 12-08: 3/16 plate at OD - 5/8, R61) (question 10)", () => {
  const h = parts("client_a_china_hutch"), d = parts("client_a_display");
  const glass = one(h, /^Wire Glass 1\/4 - Hutch Door 1 /), ang = [one(h, /^1x1x1\/8 Angle - Hutch Door 1 Top /), one(h, /^1x1x1\/8 Angle - Hutch Door 1 Left /)];
  assert.deepEqual([span(ang[0]!, 0) - span(glass, 0), span(ang[1]!, 2) - span(glass, 2), span(glass, 1)], [0.25, 0.25, 0.25]);
  const lite = one(d, /^German New Antique Glass 1\/8 - Display Door 1 /), dang = [one(d, /^1x1x1\/8 Angle - Display Door 1 Top /), one(d, /^1x1x1\/8 Angle - Display Door 1 Left /)];
  assert.deepEqual([span(dang[0]!, 0) - span(lite, 0), span(dang[1]!, 2) - span(lite, 2), span(lite, 1)], [0.25, 0.25, 0.125]);
  // No straps on a glass door: glass is taped and glued (R61).
  assert.equal(count(h, /^1\/8x1\.5 Strap .* Door /) + count(d, /^1\/8x1\.5 Strap .* Door /), 0);
});

test("not decided: the hutch's lights are strips in channels under each shelf and the top, with no driver, switch or wire holes modelled (R63) (question 11)", () => {
  const h = parts("client_a_china_hutch");
  assert.deepEqual([count(h, /^LED Strip 24V - /), count(h, /^Alu LED Channel /), count(h, /Driver|Switch|Grommet/i)], [3, 3, 0]);
});

test("not decided: floors and shelves against Brandon's 18 Nov fit rules (R42): his floors the full inside, one piece; his shelves 1/16 under the depth (question 12)", () => {
  const base = parts("client_a_china_base"), hutch = parts("client_a_china_hutch");
  assert.deepEqual([span(one(base, /^16ga Cabinet Floor /), 0), span(one(base, /^16ga Cabinet Floor /), 1)], [90, 19]);
  assert.deepEqual([span(one(hutch, /^16ga Hutch Floor /), 0), span(one(hutch, /^16ga Hutch Floor /), 1)], [86, 17]);
  assert.equal(span(one(base, /^16ga Shelf Door Bay L /), 1), 19 - 0.0625);
  assert.equal(span(one(hutch, /^16ga Shelf Hutch z54 /), 1), 17 - 0.0625);
});

test("not decided: top gussets against R17's count, on the rail (Dave, 8 Dec): the 96 and 92 tops' 90 and 86 rails take 4 a rail, the 42's 36 rails 3, the 84's 78 rails 4", () => {
  const n = (f: string) => [count(parts(f), /Top Gusset .* Front$/), count(parts(f), /Top Gusset .* Back$/)];
  assert.deepEqual([n("client_a_china_base"), n("client_a_china_hutch"), n("client_a_tower"), n("client_a_display")], [[3, 3], [3, 3], [2, 2], [3, 0]]);
  assert.deepEqual([96, 92, 42, 84].map((top) => caseGoods.gussetsPerRail(top - 6)), [4, 4, 3, 4]);
});

// Question 14, decided 2026-12-10 (DECISIONS "Client A 14: Ebony Oak"): Ebony Oak is Ebony-stained red oak, now a panel wood
// with its butcher block (woods.test.ts). His models still call it white oak: a difference his goldens keep.
test("Ebony Oak: his models call it white oak; the house offers it as Ebony-stained red oak (question 14, Dave 2026-12-10)", () => {
  const mats = (f: string) => [...new Set(rows(f).filter((r) => /^Ebony Oak/.test(r.name)).map((r) => r.mat))];
  for (const f of FILES) assert.deepEqual(mats(f), ["Oak, White"], f);
  assert.ok(caseGoods.PANEL_WOODS.includes("ebony oak 3/4") && caseGoods.TOP_WOODS.includes("ebony oak butcher block 1.5"));
});
