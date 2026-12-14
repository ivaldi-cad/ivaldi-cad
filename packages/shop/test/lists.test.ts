import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { bedPlatform, buildDesign, cutList, SCHEMA, type Design } from "@gerarden-cad/core";
import { cutListCSV, drop, orderLists, planSticks, sawList, sawListCSV, sawListHTML, stickText, type Piece } from "@gerarden-cad/shop";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const bed = (file: string, qty: number, tag: string): Piece => {
  const b = buildDesign(JSON.parse(fs.readFileSync(path.join(ROOT, "goldens/beds", file), "utf8")));
  return { design: b.design, parts: b.parts, qty, tag };
};
// The order codey_beds_saw.py added them in: queens, then the king.
const codey = () => [bed("codey-queen-v1r2.design.json", 2, "Queens"), bed("codey-king-v1r2.design.json", 1, "King")];
const platform = (size: string): Piece => {
  const d: Design = { schema: SCHEMA, customer: "House template", job: "Sample", item: `Platform ${size}`, version: "v1", qty: 1, template: bedPlatform.ID, params: { size, finish: "black-matte" }, overrides: [] };
  const b = buildDesign(d);
  return { design: b.design, parts: b.parts };
};

type Gold = { members: { member: string; pcs: number; rows: [number, string, string, string, string][]; sticks: string[] }[]; total: number };
const gold = JSON.parse(fs.readFileSync(path.join(ROOT, "goldens/beds/codey-beds-r2.saw.json"), "utf8")) as Gold;

test("the saw list for Codey's 2 queens and 1 king matches the shop's saw list line for line", () => {
  const s = sawList(codey());
  assert.deepEqual(s.members.map((m) => ({ member: m.member, pcs: m.pcs, rows: m.rows.map((r) => [r.qty, r.lengthText, r.cut, r.where, r.tags]) })),
    gold.members.map(({ sticks: _s, ...m }) => m));
  assert.equal(s.total, gold.total);
});

test("the stick plan for Codey's job matches the shop's, stick for stick, with the same drops", () => {
  const s = sawList(codey());
  assert.deepEqual(s.members.map((m) => m.sticks.map((x) => stickText(x, m.stick))), gold.members.map((m) => m.sticks));
});

test("the stick plan cuts at the saw's sixteenth, keeps a kerf between cuts, and never overfills a stick", () => {
  for (const pcs of [codey(), [platform("king")], [platform("queen")]]) {
    for (const m of sawList(pcs).members) {
      for (const st of m.sticks) {
        assert.ok(st.reduce((n, x) => n + x, 0) + 0.125 * (st.length - 1) <= m.stick + 1e-9, `${m.member}: a stick is overfilled`);
        for (const c of st) assert.equal(c * 16, Math.round(c * 16));
      }
      assert.equal(m.sticks.flat().length, m.pcs);
    }
  }
  // As saw_cutlist.py: a kerf after each cut already on the stick, none after the last.
  assert.deepEqual(planSticks([100, 100, 87.75], 288), [[100, 100, 87.75]]); // 287.75 + 2 kerfs = 288 exactly
  assert.deepEqual(planSticks([100, 100, 87.875], 288), [[100, 100], [87.875]]);
  assert.equal(drop([100, 100, 87.75], 288), 0);
  assert.throws(() => planSticks([300], 288), /longer than the 288/);
});

test("a fault in the model shows on the saw list: a post one sixteenth longer becomes its own line", () => {
  const pcs = codey();
  const post = pcs[1]!.parts.find((p) => p.shape === "linear" && p.where.startsWith("Headboard post"));
  assert.ok(post && post.shape === "linear");
  post.length += 1 / 16;
  const rows = sawList(pcs).members[0]!.rows.filter((r) => r.where.startsWith("Headboard post"));
  assert.deepEqual(rows.map((r) => [r.qty, r.lengthText, r.tags]), [[1, "44-1/16", "King 1"], [5, "44", "Queens 4, King 1"]]);
});

test("the platform bed's straps go on their own blanks after the sawn steel", () => {
  const s = sawList([platform("king")]);
  const last = s.members[s.members.length - 1]!;
  assert.match(last.member, /strap/);
  assert.equal(last.stick, 58);
  assert.equal(last.stickLabel, `58" strap blank`);
  assert.ok(s.members.slice(0, -1).every((m) => !/strap/.test(m.member) && m.stick === 288));
});

test("the saw list CSV and printable page carry every line, in brand blue and never orange", () => {
  const s = sawList(codey());
  const c = sawListCSV(s);
  assert.match(c, /^Member,Qty,Length,Length \(in\),Cut,Where it goes,Pieces\r\n/);
  assert.match(c, /2x2 tube,6,80-5\/8,80\.625,90\/90,Side rail L \+ R \(7ga std side rail plate welded on both ends\),"Queens 4, King 2"/);
  assert.match(c, /Total pieces,119/);
  const h = sawListHTML(s, { title: "Codey Gerarden - Beds r2 (2 Queen, 1 King)", subtitle: "Gold powder.", date: "11/18/2026", saw: "Dennis" });
  for (const m of gold.members) for (const r of m.rows) assert.ok(h.includes(r[3].replace(/"/g, "&quot;")), r[3]);
  assert.match(h, /#15B0DE/);
  assert.doesNotMatch(h, /orange|#f[a-f0-9]{1}[89a-f][0-9a-f]{3}\b|#ff[6-9a]/i);
  assert.match(h, /data:image\/png;base64,iVBOR/);
  assert.ok(!h.includes(String.fromCharCode(0x2014)), "no em dash");
});

test("each piece's cut list CSV has every steel, strap, laser, wood and hardware line", () => {
  const p = platform("king");
  const cl = cutList(p.parts);
  const rows = cutListCSV(cl).trimEnd().split("\r\n");
  const n = cl.steel.length + cl.straps.length + cl.laser.length + cl.wood.length + cl.hardware.length;
  assert.equal(rows.filter((r) => /^(Steel|Straps|Laser|Wood|Hardware),/.test(r)).length, n);
  assert.ok(cl.straps.length > 0 && cl.wood.length > 0 && cl.laser.length > 0);
});

test("steel and laser go to Kyle and Tone, wood and Brandon's items to Brandon (R80)", () => {
  const o = orderLists(codey());
  assert.deepEqual(o.kyleTone.filter((r) => /tube|angle/.test(r.what)).map((r) => [r.qty, r.what]), [[6, "2x2 tube"], [1, "2x1 tube"], [6, "1x1 tube"], [2, "1x1x1/8 angle"]]);
  assert.deepEqual(o.kyleTone.filter((r) => /laser/.test(r.what)).map((r) => [r.qty, r.what, r.size]), [[12, "7 ga laser", "2 x 4-1/2"], [6, "7 ga laser", "4-1/2 x 1"]]);
  assert.ok(o.kyleTone.some((r) => /bolt/.test(r.what)));
  assert.ok(o.brandon.some((r) => /Pine/.test(r.what)));
  assert.ok(o.brandon.some((r) => /plug/i.test(r.what)));
  assert.ok(!o.brandon.some((r) => /bolt|tube|angle|laser/.test(r.what)));
});

// Chunk 5e, R64: a drawer console's slide plates and drawer boxes have their own sections everywhere the cut list goes.
const clientE = (): Piece => {
  const d: Design = { schema: SCHEMA, customer: "House template", job: "Sample", item: "Coffee bar", version: "v1", qty: 1, template: "case.console@1",
    params: { W: 45, D: 17, H: 36, finish: "black-matte", panel_wood: "walnut 3/4", bays: [{ w: 35, drawers: { faces: [6.5, 9.5, 13] } }], side_panels: "wood", back: "open" }, overrides: [] };
  const b = buildDesign(d);
  return { design: b.design, parts: b.parts };
};

test("R64: slide plates are saw cut one to a Blum mount blank, not planned on the strap blanks; boxes and plates are in the cut list CSV", () => {
  const s = sawList([clientE()]);
  const plates = s.members.find((m) => m.member === "1/8 x 1-5/8 slide plate")!;
  assert.ok(plates, "a slide plate member");
  assert.deepEqual(plates.rows.map((r) => [r.qty, r.lengthText]), [[6, "12-1/2"]]);
  assert.equal(plates.stickLabel, "Blum mount blank, one per plate");
  assert.deepEqual(plates.sticks, [[12.5], [12.5], [12.5], [12.5], [12.5], [12.5]]);
  assert.equal(stickText(plates.sticks[0]!, plates.stick), "1 @ 12-1/2", "no drop: the blank length is not in the docs");
  assert.ok(!s.members.some((m) => m.member !== plates.member && m.rows.some((r) => /slide plate/i.test(r.where))));
  const rows = cutListCSV(cutList(clientE().parts)).trimEnd().split("\r\n");
  assert.deepEqual(rows.filter((r) => r.startsWith("Slide plates,")), ["Slide plates,6,1/8 x 1-5/8 slide plate,12-1/2,90/90,\"Slide plate, cut from the 12in Blum mount blank (R16)\""]);
  assert.deepEqual(rows.filter((r) => r.startsWith("Drawer boxes,")).map((r) => r.split(",").slice(0, 3).join(",")),
    ["Drawer boxes,1,34.34w x 12d x 5h", "Drawer boxes,1,34.34w x 12d x 8h", "Drawer boxes,1,34.34w x 12d x 11.5h"]);
});

test("R80 with R64: Brandon orders the drawer boxes by size and the slides; Kyle and Tone pull the slide plate blanks", () => {
  const o = orderLists([clientE()]);
  assert.deepEqual(o.brandon.filter((r) => /Drawer box/.test(r.what)).map((r) => [r.qty, r.size]), [[1, "34.34w x 12d x 5h"], [1, "34.34w x 12d x 8h"], [1, "34.34w x 12d x 11.5h"]]);
  assert.ok(o.brandon.some((r) => /Blum Tandem/.test(r.what)));
  assert.deepEqual(o.kyleTone.filter((r) => /slide plate/.test(r.what)).map((r) => [r.qty, r.size]), [[6, "Blum mount blank, one per plate"]]);
  assert.ok(!o.kyleTone.some((r) => /Drawer box/.test(r.what)));
});

test("channel on the saw list is planned on its own 20 ft sticks", () => {
  const p = platform("king");
  const c = (id: string, length: number) => ({ ...p.parts.find((x) => x.shape === "linear")!, id, name: id, stock: "channel 2x1x1/8", length, ends: [{ angle: 90 }, { angle: 90 }] } as typeof p.parts[number]);
  // 2 x 120 is 240 less one kerf short of a 20 ft stick, so each needs its own stick; 288 would have held both.
  const s = sawList([{ design: p.design, parts: [c("a", 120), c("b", 120)] }]);
  const m = s.members.find((x) => x.member === "2x1x1/8 channel")!;
  assert.equal(m.stick, 240);
  assert.equal(m.stickLabel, "20' stick");
  assert.equal(m.sticks.length, 2);
});

test("R63: the lights' parts go on the electrician's list, not Kyle and Tone's or Brandon's (Dave 2026-12-11, Client A 11)", () => {
  const d: Design = { schema: SCHEMA, customer: "House template", job: "Sample", item: "Hutch", version: "v1", qty: 1, template: "case.console@1",
    params: { W: 92, D: 23, H: 48, standing: true, top_wood: "ebony oak butcher block 1.5", panel_wood: "ebony oak 3/4", side_panels: "wood", back: "closed",
      dividers: false, shelves: [16.5598, 31.0598], bays: [19, 19, 19, 19].map((w, i) => ({ w, door: { hinge: i % 2 ? "R" : "L", boxes: [{ fill: "glass", h: 42 }] } })),
      lights: { driver: { x: 84, y: 18, z: 2.5 }, switch: { x: 86, y: 6, z: 46 }, grommets: [{ part: "back.stile.R", at: { x: 88, y: 20, z: 10 } }] } }, overrides: [] };
  const b = buildDesign(d);
  const o = orderLists([{ design: b.design, parts: b.parts }]);
  assert.deepEqual(o.electrician.map((r) => [r.qty, r.what]), [
    [1, "LED Strip 24V in Alu Channel 1/2x5/16 - Shelf 1 84"],
    [1, "LED Strip 24V in Alu Channel 1/2x5/16 - Shelf 2 84"],
    [1, "LED Strip 24V in Alu Channel 1/2x5/16 - Top 84"],
    [1, "24 V Class 2 LED Driver for 21 ft of 24 V strip (the electrician sizes it by the strip's watts and picks the model)"],
    [1, "Switch for the lights (the electrician's pick)"],
    [1, "Grommet for a 1/2 wire hole"],
  ]);
  assert.ok(![...o.kyleTone, ...o.brandon].some((r) => /LED|Driver|Switch|Grommet/.test(r.what)));
});
