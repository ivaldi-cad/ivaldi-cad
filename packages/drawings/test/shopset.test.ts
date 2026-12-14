import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { Refusal, SCHEMA, sketchTools, type Design } from "@gerarden-cad/core";
import { setName, shopDrawingSet } from "@gerarden-cad/drawings";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const design = (k: string) => JSON.parse(fs.readFileSync(path.join(ROOT, `goldens/beds/codey-${k}-v1r2.design.json`), "utf8")) as Design;

/** A small solid-grey PNG, so this test does not need the renderer (the cover test covers it). */
function png(w = 30, h = 20): Uint8Array {
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t: string, d: Buffer) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h, 180); for (let y = 0; y < h; y++) raw[y * (w * 3 + 1)] = 0;
  return new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]));
}

test("the king's shop drawing set: four ASME B sheets in Fusion's order, the title block filled on each, named as the shop names it", async () => {
  const d = design("king");
  assert.equal(setName(d), "Codey Gerarden - Bed King 80x85 v1 r2 - Shop Drawing (QTY 1).pdf", "the golden's own file name");
  const bytes = await shopDrawingSet(d, { drawn: "David Williams", date: "11/17/2026", cover: png() });
  const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "gcad-set-")), setName(d));
  fs.writeFileSync(p, bytes);
  const r = spawnSync("python", [path.join(ROOT, "tools/pdf_runs.py"), p], { encoding: "utf8", maxBuffer: 2 ** 26 });
  assert.equal(r.status, 0, r.stderr);
  const pages = JSON.parse(r.stdout) as { size: number[]; runs: { text: string }[] }[];
  assert.equal(pages.length, 4);
  const text = pages.map((pg) => pg.runs.map((x) => x.text).join(" "));
  pages.forEach((pg, i) => {
    assert.deepEqual(pg.size, [1224, 792]);
    for (const t of ["Gerarden Fabrication", "Codey Gerarden - Bed King 80x85 v1 r2", "David Williams", "11/17/2026", `${i + 1}/4`, "lb"]) assert.ok(text[i]!.includes(t), `sheet ${i + 1}: ${t}`);
    // The weight says what it covers (Dave, 9 Dec 2026): bought parts have no sourced weight and are not in it.
    assert.match(text[i]!, /\d lb steel\+wood/, `sheet ${i + 1}: the WEIGHT says steel and wood only`);
    assert.ok(!text[i]!.includes(String.fromCharCode(0x2014)), `sheet ${i + 1}: no em dash`);
  });
  assert.ok(text[1]!.includes("1:12") && text[2]!.includes("1:8"), "scales on the view sheets");
  assert.ok(text[1]!.includes("NOTES") && text[2]!.includes("NOTES") && text[1]!.includes("BUILD QTY 1"), "notes on the view sheets");
  assert.ok(text[3]!.includes("STEEL, PER BED"), "cut list on sheet 4");
});

test("every sheet of the shop set carries the small Ivaldi CAD by Ergane Group mark in the title block's empty top-left cell, and nothing else moves", async () => {
  const d = design("king");
  const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "gcad-set-")), setName(d));
  fs.writeFileSync(p, await shopDrawingSet(d, { drawn: "David Williams", date: "11/17/2026", cover: png() }));
  const r = spawnSync("python", [path.join(ROOT, "tools/pdf_runs.py"), p], { encoding: "utf8", maxBuffer: 2 ** 26 });
  assert.equal(r.status, 0, r.stderr);
  const pages = JSON.parse(r.stdout) as { runs: { text: string; x: number; y: number; size: number }[] }[];
  // The cell left of PROJECT and TITLE, above APPROVED: x 622 to 810.7, y 81.3 to 207.3 (PDF points, from the bottom left).
  const inCell = (x: { x: number; y: number }) => x.x > 622 && x.x < 810.7 && x.y > 81.3 && x.y < 207.3;
  pages.forEach((pg, i) => {
    const mark = pg.runs.filter(inCell);
    assert.deepEqual(mark.map((x) => x.text).sort(), ["CAD", "IVALDI", "by Ergane Group"], `sheet ${i + 1}: the mark, and only the mark, in the cell`);
    for (const x of mark) assert.ok(x.size >= 6 && x.size <= 14, `sheet ${i + 1}: ${x.text} is small (${x.size} pt)`);
  });
});

test("a design the sets are not yet laid out for is refused in plain words", async () => {
  const d = { ...design("king"), template: "bed.platform@1" } as Design;
  await assert.rejects(shopDrawingSet(d, { drawn: "x", date: "1/1/2027", cover: png() }), /only laid out for picket beds, consoles, bars and tables so far; Bed King 80x85 uses bed.platform@1/);
});

// ---- consoles: Client D's Mae media console r7 (goldens/drawings/, awaiting Dave's sign-off)
const GOLDEN_CLIENT_D = path.join(ROOT, "goldens/drawings/Client D - Mae Media Console v3 - Shop Drawing r7.pdf");
const console_ = (params: Record<string, unknown>, item = "Mae Media Console") =>
  ({ schema: SCHEMA, customer: "Client D", job: "Mae media console", item, version: "v3", qty: 1, template: "case.console@1", params, overrides: [] }) as Design;
const CLIENT_D = JSON.parse(fs.readFileSync(path.join(ROOT, "goldens/consoles/client-d-v3r7.case.json"), "utf8")).params;
type Run = { text: string; x: number; y: number; size: number };
const pdfRuns = (p: string) => {
  const r = spawnSync("python", [path.join(ROOT, "tools/pdf_runs.py"), p], { encoding: "utf8", maxBuffer: 2 ** 26 });
  assert.equal(r.status, 0, r.stderr);
  return (JSON.parse(r.stdout) as { size: number[]; runs: Run[] }[]);
};
async function consoleSet(params: Record<string, unknown>) {
  const d = console_(params);
  const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "gcad-set-")), setName(d));
  fs.writeFileSync(p, await shopDrawingSet(d, { drawn: "David Williams", date: "11/16/2026", cover: png() }));
  return pdfRuns(p);
}

test("Client D's console shop drawing set: four ASME B sheets as his r7, the title block values where his are, his dimension text at his size, cut list PER CONSOLE", async () => {
  const ours = await consoleSet(CLIENT_D), his = pdfRuns(GOLDEN_CLIENT_D);
  assert.equal(ours.length, 4);
  assert.equal(his.length, 4);
  // The title block values his sheets 2 and 3 fill: SCALE, SHEET, DRAWN and its date, where his are.
  for (const i of [1, 2]) {
    for (const t of ["1:5", `${i + 1}/4`, "David Williams", "11/16/2026", "Gerarden Fabrication"]) {
      const h = his[i]!.runs.find((r) => r.text === t)!, o = ours[i]!.runs.find((r) => r.text === t);
      assert.ok(o, `sheet ${i + 1}: ${t}`);
      assert.ok(Math.abs(o.x - h.x) < 1.5 && Math.abs(o.y - h.y) < 1.5, `sheet ${i + 1}: ${t} at ${o.x.toFixed(1)}, ${o.y.toFixed(1)}; his ${h.x.toFixed(1)}, ${h.y.toFixed(1)}`);
    }
  }
  // Above the title block and the notes, his text is the dimensions: ours are the same text at the same size.
  const dims = (pg: { runs: Run[] }) => pg.runs.filter((r) => r.y > 210 && r.x > 44.6).map((r) => `${r.text} ${r.size.toFixed(2)}`).sort();
  assert.deepEqual(dims(ours[1]!), dims(his[1]!), "sheet 2");
  assert.deepEqual(dims(ours[2]!), dims(his[2]!), "sheet 3");
  const text = ours.map((pg) => pg.runs.map((r) => r.text).join(" "));
  // His notes are split the same way: the frame, top and doors with the front; the inside, the back's scale and the cut list with the side and back.
  assert.match(text[1]!, /Door L: 13 x 11-1\/4/);
  assert.doesNotMatch(text[1]!, /Interior:/);
  assert.match(text[2]!, /Interior: 16 ga floor/);
  assert.match(text[2]!, /Back view drawn at 1:6 \(side view 1:5\)\./);
  assert.match(text[2]!, /Cut list on sheet 4\./);
  assert.ok(text[3]!.includes("STEEL, PER CONSOLE"), "cut list on sheet 4");
  for (const t of text) assert.ok(!t.includes(String.fromCharCode(0x2014)), "no em dash");
});

test("a console with more fronts than the front sheet's notes hold: the last of them move to sheet 3 rather than the set being refused", async () => {
  const many = { W: 78, D: 20, H: 30, bays: [{ w: 12, door: { hinge: "L" } }, { w: 12, drawers: { faces: [6.5, 7, 9.5] } }, { w: 12 }, { w: 12, drawers: { faces: [6.5, 7, 9.5] } }, { w: 12, door: { hinge: "R" } }], side_panels: "wood", back: "closed", dividers: true };
  const pages = await consoleSet(many);
  const text = pages.map((pg) => pg.runs.map((r) => r.text).join(" "));
  assert.equal(pages.length, 4);
  assert.match(text[1]!, /Door L:/);
  assert.match(text[2]!, /Bays left to right: 12 door, 12 3 drawers, 12 open/, "the last front note, moved");
  assert.match(text[2]!, /Interior:/);
  assert.match(text[3]!, /STEEL, PER CONSOLE/);
});

test("the standard slab top on a shop set (Dave 2026-12-08): the top note names the slab and its eased edges, the cut list's wood line the slab", async () => {
  const { top_wood: _his, ...params } = CLIENT_D;
  const text = (await consoleSet(params)).map((pg) => pg.runs.map((r) => r.text).join(" ")).join(" ");
  assert.match(text, /Top: Black Walnut Slab 1-1\/2, 57 x 20, 1" overhang all round, straight edges eased 1\/8/);
  assert.match(text, /Black Walnut Slab panel, lengthwise/);
  assert.ok(!/Butcher/.test(text));
});

// ---- bars: Client C's wet bar v8 (goldens/drawings/), the bar switched on 12 Dec 2026 (DECISIONS 2026-12-10, Client C bar 2)
const GOLDEN_CLIENT_C = path.join(ROOT, "goldens/drawings/Client C - Wet Bar 82x30x36 v8 - Shop Drawing.pdf");
const { CLIENT_C } = await import("../../core/test/client-c-bar.ts");

test("Client C's bar shop drawing set: four sheets; every size on her front and side views, at her text size; cut list PER BAR", async () => {
  const d = { schema: SCHEMA, customer: "Client C", job: "Wet Bar", item: "Wet Bar 82x30x36", version: "v8", qty: 1, template: "case.bar@1", params: CLIENT_C, overrides: [] } as Design;
  const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "gcad-bar-")), setName(d));
  fs.writeFileSync(p, await shopDrawingSet(d, { drawn: "David Williams", date: "12/12/2026", cover: png() }));
  const ours = pdfRuns(p), hers = pdfRuns(GOLDEN_CLIENT_C);
  assert.equal(ours.length, 4);
  // The dimension text above the title block and notes, as a multiset of values ("24 1 2" is 24-1/2 stacked).
  const dims = (pg: { runs: Run[] }) => pg.runs.filter((r) => r.y > 210 && r.x > 44.6).map((r) => `${r.text} ${r.size.toFixed(1)}`).sort();
  const has = (big: string[], small: string[]) => { const left = [...big]; for (const x of small) { const i = left.indexOf(x); if (i < 0) return x; left.splice(i, 1); } return ""; };
  // Her front: 82; 24-1/2 twice; 25-1/2; 36; 34-1/2; 1-1/2; 32. All of them are ours, at her size.
  assert.equal(has(dims(ours[1]!), dims(hers[1]!)), "", "sheet 2 has every size of hers");
  // Her side: 30 and 28; her back's 26, 26-1/2, 26 and 33 are three backers (one backer here, KNOWN-DIFFERENCES, Client C, OK'd 10 Dec).
  assert.equal(has(dims(ours[2]!), ["30", "28", "33"].map((t) => dims(hers[2]!).find((x) => x.startsWith(t + " "))!)), "", "sheet 3 has her side sizes and backer height");
  const text = ours.map((pg) => pg.runs.map((r) => r.text).join(" "));
  assert.match(text[1]!, /Door: 25-1\/2 x 32/);
  assert.match(text[2]!, /HOLD 24-1\/2 in OPENING/);
  assert.match(text[2]!, /Cut list on sheet 4\./);
  assert.ok(text[3]!.includes("STEEL, PER BAR"), "cut list on sheet 4");
  for (const t of text) assert.ok(!t.includes(String.fromCharCode(0x2014)), "no em dash");
});

// WORKLIST A9: the leg tables' shop drawing sets (Claude's layout, DECISIONS 2026-12-12; Dave signs one of each).
// Each size the sheets carry is one the model has; the numbers below are the house templates' own (STATUS 11 Dec).
for (const [kind, item, front, end] of [
  ["coffee", "Coffee table", ["48", "46", "18", "16 1 2", "42", "4"], ["24", "22", "14 1 2", "22", "46"]],
  ["end", "End table", ["24", "22", "21 1 2", "20", "18"], ["24", "22", "18", "22", "22"]],
  ["sofa", "Sofa table", ["120", "118", "35", "33 1 2", "114", "6"], ["16", "14", "31 1 2", "14", "118"]],
] as const) {
  test(`the ${kind} table's shop drawing set: four sheets, its sizes front and end, the plan with the top off, cut list PER TABLE`, async () => {
    const d = { schema: SCHEMA, customer: "House template", job: "Leg tables", item, version: "v1", qty: 1, template: "table.leg@1", params: { kind }, overrides: [] } as unknown as Design;
    const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "gcad-leg-")), setName(d));
    fs.writeFileSync(p, await shopDrawingSet(d, { drawn: "Claude", date: "12/12/2026", cover: png() }));
    const pages = pdfRuns(p);
    assert.equal(pages.length, 4);
    const dims = (pg: { runs: Run[] }) => pg.runs.filter((r) => r.y > 210 && r.x > 44.6).map((r) => r.text).sort();
    // A stacked fraction is three runs: "16 1 2" is 16-1/2.
    const want = (xs: readonly string[]) => xs.flatMap((x) => x.split(" ")).sort();
    assert.deepEqual(dims(pages[1]!), want(front), "sheet 2, from the front");
    assert.deepEqual(dims(pages[2]!), want(end), "sheet 3, the end and the plan");
    const text = pages.map((pg) => pg.runs.map((r) => r.text).join(" "));
    assert.match(text[1]!, new RegExp(`${item}: .* overall\\. BUILD QTY 1\\.`));
    assert.match(text[2]!, /Cut list on sheet 4\./);
    assert.ok(text[3]!.includes("PER TABLE"), "cut list on sheet 4");
    for (const t of text) assert.ok(!t.includes(String.fromCharCode(0x2014)), "no em dash");
  });
}

// END-RESULT B5: drawn plates on the shop drawing set. A sheet after the cut list (so "Cut list on sheet 4" stays true)
// draws each plate flat, as its laser file: its size, where each hole and slot sits from the lower left corner, a
// callout per hole size and slot size, the corner radius, its name under it, and a note of what it is cut from.
test("drawn plates get a sheet of their own after the cut list: each flat, sized, its holes and slots placed and called out", async () => {
  const d = {
    schema: SCHEMA, customer: "House template", job: "Leg tables", item: "Coffee table", version: "v1", qty: 2, template: "table.leg@1", params: { kind: "coffee" }, overrides: [],
    drawn: [
      { kind: "plate", name: "Mounting Plate", stock: "sheet 11ga", plane: "front", at: [1, 1, 4], w: 4, h: 4, r: 0.25, toward: true,
        holes: [{ x: 0.5, y: 0.5, d: 0.375 }, { x: 3.5, y: 0.5, d: 0.375 }, { x: 0.5, y: 3.5, d: 0.375 }, { x: 3.5, y: 3.5, d: 0.375 }], slots: [{ x: 2, y: 2, w: 1.5, h: 0.375, r: 0.1875 }] },
      { kind: "plate", name: "Side Tab", stock: "sheet 11ga", plane: "side", at: [47, 4, 6], w: 6, h: 3, holes: [{ x: 1, y: 1.5, d: 0.25 }, { x: 5, y: 1.5, d: 0.25 }] },
    ],
  } as unknown as Design;
  const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "gcad-plates-")), setName(d));
  fs.writeFileSync(p, await shopDrawingSet(d, { drawn: "Claude", date: "12/12/2026", cover: png() }));
  const pages = pdfRuns(p);
  assert.equal(pages.length, 5, "the four sheets, then the plates");
  const text = pages.map((pg) => pg.runs.map((r) => r.text).join(" "));
  assert.match(text[2]!, /Cut list on sheet 4\./);
  assert.ok(text[3]!.includes("PER TABLE"), "the cut list is still sheet 4");
  const t5 = text[4]!;
  for (const s of ["4 x Ø3/8", "1-1/2 x 3/8 SLOT", "R 1/4 TYP", "2 x Ø1/4", "Mounting Plate 4 x 4", "Side Tab 6 x 3"]) assert.ok(t5.includes(s), `${s}: ${t5}`);
  assert.match(t5, /Mounting Plate 4 x 4: 11ga, raw\. QTY 1 PER TABLE, BUILD 2\./);
  assert.match(t5, /drawn flat, as the laser cuts them\. Sizes from the lower left corner\./);
  // Sizes: the mounting plate 4 x 4 with holes and the slot at 1/2, 2 and 3-1/2 each way; the tab 6 x 3 with its holes
  // at 1 and 5 across and 1-1/2 up. A stacked fraction is three runs ("3 1 2").
  const dims = pages[4]!.runs.filter((r) => r.y > 210 && r.x > 44.6 && /^\d+$/.test(r.text)).map((r) => r.text).sort();
  const want = ["4", "4", "1 2", "2", "3 1 2", "1 2", "2", "3 1 2", "6", "3", "1", "5", "1 1 2"].flatMap((x) => x.split(" ")).sort();
  assert.deepEqual(dims, want);
  // Every page's title block counts five sheets.
  for (const pg of pages) assert.ok(pg.runs.some((r) => r.text === "5/5" || /\/5$/.test(r.text)), "of 5");
  for (const t of text) assert.ok(!t.includes(String.fromCharCode(0x2014)), "no em dash");
});

// A round plate (a foot pad: w = h, the corner radius half of it) and a round slot (w = h, r half of it) are a circle and a
// hole to the shop: called by their diameter, as the laser file cuts them, never "R 2 TYP" or "1/2 x 1/2 SLOT". A round
// slot the size of a hole is counted with it. A plate or slot that is only nearly round keeps its radius and slot callouts.
test("a round plate and a round slot are called out by diameter, as the shop reads them", async () => {
  const { plateSheet } = await import("../src/plates.ts");
  const said = (d: object) => plateSheet([{ kind: "plate", name: "Foot Pad", stock: "sheet 11ga", plane: "top", at: [0, 0, 0.1196], w: 4, h: 4, ...d } as never]).leaders!.map((l) => l.text).sort();
  assert.deepEqual(said({ r: 2, slots: [{ x: 2, y: 2, w: 0.5, h: 0.5, r: 0.25 }] }), ["Ø1/2", "Ø4"]);
  assert.deepEqual(said({ r: 2, holes: [{ x: 2, y: 1, d: 0.5 }], slots: [{ x: 2, y: 3, w: 0.5, h: 0.5, r: 0.25 }] }), ["2 x Ø1/2", "Ø4"]);
  assert.deepEqual(said({ r: 1.5, slots: [{ x: 2, y: 2, w: 0.5, h: 0.5, r: 0.2 }] }), ["1/2 x 1/2 SLOT", "R 1-1/2 TYP"]);
  assert.deepEqual(said({ w: 6, r: 2, slots: [{ x: 3, y: 2, w: 1, h: 0.5, r: 0.25 }] }), ["1 x 1/2 SLOT", "R 2 TYP"]);
  // QA R2-06: the same disc drawn corner by corner (as the app's Shape list turns a round pad into its four corners) is the
  // same circle to the laser, so it is called the same: by its diameter. Corners only nearly round keep their radius.
  const corners = (r: number) => ({ shape: [{ x: 0, y: 0, r }, { x: 4, y: 0, r }, { x: 4, y: 4, r }, { x: 0, y: 4, r }] });
  assert.deepEqual(said(corners(2)), ["Ø4"]);
  assert.deepEqual(said({ ...corners(2), slots: [{ x: 2, y: 2, w: 0.5, h: 0.5, r: 0.25 }] }), ["Ø1/2", "Ø4"]);
  assert.deepEqual(said(corners(1.5)), ["4 x R 1-1/2"]);
});

test("a design with no drawn plates keeps its four sheets", async () => {
  const d = { schema: SCHEMA, customer: "House template", job: "Leg tables", item: "End table", version: "v1", qty: 1, template: "table.leg@1", params: { kind: "end" }, overrides: [], drawn: [] } as unknown as Design;
  const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "gcad-plates-")), setName(d));
  fs.writeFileSync(p, await shopDrawingSet(d, { drawn: "Claude", date: "12/12/2026", cover: png() }));
  assert.equal(pdfRuns(p).length, 4);
});

// END-RESULT B9: a chamfered, notched plate on its sheet: drawn from its outline, the chamfer and notch called out.
test("a chamfered, notched plate on the plate sheet: its chamfer and notch called out, the notch's place sized", async () => {
  const d = {
    schema: SCHEMA, customer: "House template", job: "Leg tables", item: "Coffee table", version: "v1", qty: 1, template: "table.leg@1", params: { kind: "coffee" }, overrides: [],
    drawn: [{ kind: "plate", name: "Notch Bracket", stock: "sheet 11ga", plane: "front", at: [1, 1, 10], w: 6, h: 4, chamfer: 0.5, toward: true,
      notches: [{ edge: "top", at: 3, w: 2, depth: 1 }], holes: [{ x: 1, y: 1, d: 0.375 }, { x: 5, y: 1, d: 0.375 }] }],
  } as unknown as Design;
  const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "gcad-plates-")), setName(d));
  fs.writeFileSync(p, await shopDrawingSet(d, { drawn: "Claude", date: "12/12/2026", cover: png() }));
  const pages = pdfRuns(p);
  assert.equal(pages.length, 5);
  const t5 = pages[4]!.runs.map((r) => r.text).join(" ");
  for (const s of ["CHAMFER TYP", "2 x 1 DEEP NOTCH", "2 x Ø3/8", "Notch Bracket 6 x 4"]) assert.ok(t5.includes(s), `${s}: ${t5}`);
  const dims = pages[4]!.runs.filter((r) => r.y > 210 && r.x > 44.6 && /^\d+$/.test(r.text)).map((r) => r.text).sort();
  assert.deepEqual(dims, ["6", "4", "1", "3", "5", "1"].sort(), "6 x 4; holes at 1 and 5 across, the notch's middle at 3; 1 up");
});

// END-RESULT B9: a plate drawn corner by corner on its sheet: each corner's place sized, its rounding called out.
test("an L bracket drawn corner by corner on the plate sheet: each corner's place sized, its inside rounding called out", async () => {
  const d = {
    schema: SCHEMA, customer: "House template", job: "Leg tables", item: "Coffee table", version: "v1", qty: 1, template: "table.leg@1", params: { kind: "coffee" }, overrides: [],
    drawn: [{ kind: "plate", name: "L Bracket", stock: "sheet 11ga", plane: "front", at: [1, 1, 10], w: 6, h: 4, toward: true,
      shape: [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 2 }, { x: 2, y: 2, r: 0.5 }, { x: 2, y: 4 }, { x: 0, y: 4 }], holes: [{ x: 1, y: 3, d: 0.375 }, { x: 5, y: 1, d: 0.375 }] }],
  } as unknown as Design;
  const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "gcad-plates-")), setName(d));
  fs.writeFileSync(p, await shopDrawingSet(d, { drawn: "Claude", date: "12/12/2026", cover: png() }));
  const pages = pdfRuns(p);
  assert.equal(pages.length, 5);
  const t5 = pages[4]!.runs.map((r) => r.text).join(" ");
  for (const s of ["R 1/2", "2 x Ø3/8", "L Bracket 6 x 4"]) assert.ok(t5.includes(s), `${s}: ${t5}`);
  const dims = pages[4]!.runs.filter((r) => r.y > 210 && r.x > 44.6 && /^\d+$/.test(r.text)).map((r) => r.text).sort();
  assert.deepEqual(dims, ["6", "4", "1", "2", "5", "1", "2", "3"].sort(), "6 x 4; across: the hole at 1, the inside corner at 2, the hole at 5; up: 1, the corner at 2, 3");
});

// END-RESULT B6: a wood panel drawn beside a steel plate: on the plate sheet with its wood, finish and grain, and on the wood list.
test("a walnut panel on the plate sheet says its wood, finish and grain; the cut list has it with the wood", async () => {
  const d = {
    schema: SCHEMA, customer: "House template", job: "Leg tables", item: "Coffee table", version: "v1", qty: 1, template: "table.leg@1", params: { kind: "coffee" }, overrides: [],
    drawn: [
      { kind: "plate", name: "Shelf Back", stock: "walnut 3/4", plane: "front", at: [1, 30, 2], w: 24, h: 12, grain: "lengthwise" },
      { kind: "plate", name: "Cleat", stock: "sheet 11ga", plane: "front", at: [30, 30, 2], w: 4, h: 2, holes: [{ x: 1, y: 1, d: 0.375 }] },
    ],
  } as unknown as Design;
  const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "gcad-plates-")), setName(d));
  fs.writeFileSync(p, await shopDrawingSet(d, { drawn: "Claude", date: "12/12/2026", cover: png() }));
  const pages = pdfRuns(p);
  assert.equal(pages.length, 5);
  const t5 = pages[4]!.runs.map((r) => r.text).join(" ");
  for (const s of ["Shelf Back 24 x 12: Black walnut 3/4, stained to match, grain lengthwise.", "Cleat 4 x 2: 11ga, raw.", "as the laser and the wood shop cut them"]) assert.ok(t5.includes(s), `${s}: ${t5}`);
  const t4 = pages[3]!.runs.map((r) => r.text).join(" ");
  assert.match(t4, /walnut 3\/4 panel, lengthwise/i, "the panel on the cut list's wood");
});

// QA BUG-03: plates too big for any drawing scale are refused in plain words naming them, not thrown as a bare error
// (the shop files answered 500). checkDrawn holds a steel plate to 60 x 120, so this is only a last guard.
test("plates that fit no drawing scale are refused by name, not thrown as a bare error", async () => {
  const { plateSheet } = await import("../src/plates.ts");
  const { Refusal } = await import("@gerarden-cad/core");
  const big: import("@gerarden-cad/core").DrawnPlate = { kind: "plate", name: "Floor Plate", stock: "sheet 11ga", plane: "top", at: [0, 0, 0], w: 5000, h: 5000 };
  assert.throws(() => plateSheet([big, { ...big, name: "Roof Plate" }]), (e: unknown) => e instanceof Refusal && /"Floor Plate" and "Roof Plate" do not fit a drawing sheet at any standard scale/.test((e as Error).message));
});

// QA NEW-05 (Dave, 12 Dec 2026, "Yes to all 4"): a design drawn from scratch (blank@1) gets a short shop drawing set,
// built as the template sets are: the cover, the cut list, then its plate sheets. No view sheets of drawn members yet. It
// gets a customer approval set as well (approval.test.ts).
const scratch = (item: string, drawn: unknown[], qty = 2) =>
  ({ schema: SCHEMA, customer: "Shop Stock", job: "Brackets", item, version: "v1", qty, template: "blank@1", params: {}, overrides: [], drawn }) as unknown as Design;
test("a plate drawn from scratch gets a short shop set: the cover, the cut list, then its plate sheet, PER PIECE", async () => {
  const d = scratch("Wall Bracket", [{ kind: "plate", name: "Wall Bracket", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: 6, h: 4, chamfer: 0.5, holes: [{ x: 1, y: 2, d: 0.375 }, { x: 5, y: 2, d: 0.375 }] }]);
  assert.equal(setName(d), "Shop Stock - Wall Bracket v1 - Shop Drawing (QTY 2).pdf");
  const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "gcad-scratch-")), setName(d));
  fs.writeFileSync(p, await shopDrawingSet(d, { drawn: "Claude", date: "12/12/2026", cover: png() }));
  const pages = pdfRuns(p);
  assert.equal(pages.length, 3, "the cover, the cut list, the plate sheet");
  const text = pages.map((pg) => pg.runs.map((r) => r.text).join(" "));
  pages.forEach((pg, i) => {
    assert.deepEqual(pg.size, [1224, 792]);
    for (const t of ["Gerarden Fabrication", "Shop Stock - Wall Bracket v1", "Claude", "12/12/2026", `${i + 1}/3`]) assert.ok(text[i]!.includes(t), `sheet ${i + 1}: ${t}`);
    assert.match(text[i]!, /\d lb steel\+wood/);
    assert.ok(!text[i]!.includes(String.fromCharCode(0x2014)), `sheet ${i + 1}: no em dash`);
  });
  assert.match(text[1]!, /LASER, PER PIECE/);
  assert.match(text[2]!, /Wall Bracket 6 x 4/);
  assert.match(text[2]!, /2 x Ø3\/8/);
  assert.match(text[2]!, /Wall Bracket 6 x 4: 11ga, raw\. QTY 1 PER PIECE, BUILD 2\./);
});

test("members drawn from scratch get the cover and the cut list, and an approval set; nothing drawn yet is refused in plain words", async () => {
  const frame = scratch("Wall Frame", [
    { kind: "member", name: "Bottom", stock: "tube 1x1 16ga", from: [0, 0.5, 0.5], to: [24, 0.5, 0.5] },
    { kind: "member", name: "Left", stock: "tube 1x1 16ga", from: [-0.5, 0.5, 0], to: [-0.5, 0.5, 24] },
  ], 1);
  const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "gcad-scratch-")), setName(frame));
  fs.writeFileSync(p, await shopDrawingSet(frame, { drawn: "Claude", date: "12/12/2026", cover: png() }));
  const pages = pdfRuns(p);
  assert.equal(pages.length, 2, "the cover and the cut list");
  const cut = pages[1]!.runs.map((r) => r.text).join(" ");
  assert.match(cut, /STEEL, PER PIECE/);
  assert.match(cut, /Bottom/);
  await assert.rejects(shopDrawingSet(scratch("Empty", []), { drawn: "Claude", date: "12/12/2026", cover: png() }), /Empty has nothing drawn yet: draw its parts, then make its drawing set\./);
  // Its approval set is one sheet: the cover, with the customer notes and the approval block (Dave, 12 Dec 2026).
  const { approvalName, approvalSet } = await import("@gerarden-cad/drawings");
  const a = path.join(path.dirname(p), approvalName(frame));
  fs.writeFileSync(a, await approvalSet(frame, { drawn: "Claude", date: "12/12/2026", cover: png() }));
  const appr = pdfRuns(a);
  assert.equal(appr.length, 1);
  const words = appr[0]!.runs.map((r) => r.text);
  for (const t of ["FOR CUSTOMER APPROVAL", "SPECIFICATIONS", "PLEASE CONFIRM", "Made of 2 steel tubes.", "Steel: raw steel.", "1/1"]) assert.ok(words.includes(t), `${t}: ${words.join(" | ")}`);
  await assert.rejects(approvalSet(scratch("Empty", []), { drawn: "Claude", date: "12/12/2026", cover: png() }), /Empty has nothing drawn yet: draw its parts, then make its approval set\./);
});

test("the shop drawing set refuses a plate made from a sketch until its plate sheet can draw one", async () => {
  const sk = sketchTools.rectangle(sketchTools.newSketch("Sketch 1", "front", [0, 0, 0]), [0, 0], [6, 4]).sketch;
  const d: Design = { schema: SCHEMA, customer: "Shop Stock", job: "Sketch", item: "Base", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [],
    drawn: [sk, { kind: "plate", name: "Base", stock: "sheet 11ga", sketch: "Sketch 1" }] as Design["drawn"] };
  await assert.rejects(shopDrawingSet(d, { drawn: "x", date: "1/1/2027", cover: png() }), (e: unknown) => e instanceof Refusal && (e as Error).message
    === `"Base" is made from "Sketch 1", and the shop drawing set cannot draw a plate made from a sketch yet; draw it with the plate form for now. The cut list and laser files take it as it is.`);
});
