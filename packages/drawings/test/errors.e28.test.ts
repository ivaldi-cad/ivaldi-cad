// Row E28 of the error list for the drawing sets the platform bed's test does not read back (platform-bed-set.test.ts): the
// PDF holds everything the sheets have. A sheet is its own data here (views, sizes, callouts, names, notes); there is no
// sheet on screen yet, and no section, detail, drawing-only sketch line or sheet over 11 x 17 to try.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import PDFDocument from "pdfkit";
import { buildDesign, cutList, platesOf, SCHEMA, solidsWith, walk, type Design } from "@gerarden-cad/core";
import { initKernel, solids } from "@gerarden-cad/brep";
import { dimText, DIM, FRAME, NOTES_BOX, shopDrawingSet, VIEW_AREA, WEIGHT } from "@gerarden-cad/drawings";
import { shopSolids } from "@gerarden-cad/shop";
import { solidsOf } from "../../server/src/solids.ts";
import { viewSheets } from "../src/shopset.ts";
import { spillNotes } from "../src/notes.ts";
import type { ViewSheet } from "../src/beds.ts";
import { solidGroups, solidNotes, solidSheet } from "../src/solids.ts";
import { plateGroups, plateNotes, plateSheet } from "../src/plates.ts";
import { builtSolids, isSolidRole } from "../src/whole.ts";
import { CLIENT_C } from "../../core/test/client-c-bar.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const file = (p: string) => JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8"));
const design = (template: string, params: object, drawn?: object[]) => ({ schema: SCHEMA, customer: "House template", job: "Sets", item: "Piece", version: "v1", qty: 1, template, params, overrides: [], ...(drawn ? { drawn } : {}) }) as unknown as Design;

const PLATES = [
  { kind: "plate", name: "Mounting Plate", stock: "sheet 11ga", plane: "front", at: [1, 1, 4], w: 4, h: 4, r: 0.25, toward: true,
    holes: [{ x: 0.5, y: 0.5, d: 0.375 }, { x: 3.5, y: 3.5, d: 0.375 }], slots: [{ x: 2, y: 2, w: 1.5, h: 0.375, r: 0.1875 }] },
  { kind: "plate", name: "Notch Bracket", stock: "sheet 11ga", plane: "front", at: [8, 1, 10], w: 6, h: 4, chamfer: 0.5, toward: true,
    notches: [{ edge: "top", at: 3, w: 2, depth: 1 }], holes: [{ x: 1, y: 1, d: 0.375 }] },
];
/** A block w wide, h high and deep deep (step 2.8f): in the views of the whole piece, on the list of solids and on its own sheet. */
const block = (at: number[], w: number, h: number, deep: number) => [
  { kind: "sketch", name: "Riser sketch", plane: "top", at, points: { p1: [0, 0], p2: [w, 0], p3: [w, deep], p4: [0, deep] }, items: { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p3"] }, l3: { line: ["p3", "p4"] }, l4: { line: ["p4", "p1"] } } },
  { kind: "extrude", name: "Riser", sketch: "Riser sketch", distance: h, way: "toward" }];
const SETS: [string, Design][] = [
  ["king picket bed", file("fixtures/beds/king.design.json")],
  ["console", design("case.console@1", file("fixtures/consoles/console.case.json").params)],
  ["bar", design("case.bar@1", CLIENT_C)],
  ["conference table", design("table.conference@1", { finish: "black-matte", size: "10ft" })],
  ["coffee table with drawn plates", design("table.leg@1", { kind: "coffee" }, PLATES)],
  ["king picket bed with a block past its end", { ...file("fixtures/beds/king.design.json"), drawn: block([30, 85, 0], 20, 8, 14) }],
  ["console with a block on top, past its end", design("case.console@1", file("fixtures/consoles/console.case.json").params, block([50, 2, 17.25], 14, 6, 10))],
  ["bar with a block over it", design("case.bar@1", CLIENT_C, block([5, 2, 50], 14, 6, 10))],
  ["conference table with a block on top, past its end", design("table.conference@1", { finish: "black-matte", size: "10ft" }, block([110, 2, 31], 14, 6, 10))],
  ["coffee table with drawn plates and a bar through it", design("table.leg@1", { kind: "coffee" }, [...PLATES, ...block([3, 1, 5], 60, 2, 1)])],
  ["drawn plates and a block", design("blank@1", {}, [...PLATES, ...block([20, 0, 0], 6, 4, 2)])],
];

/** A small grey PNG for the cover: the cover test draws the real picture. */
function png(w = 30, h = 20): Uint8Array {
  const chunk = (t: string, d: Buffer) => { const td = Buffer.concat([Buffer.from(t), d]), l = Buffer.alloc(4), c = Buffer.alloc(4); l.writeUInt32BE(d.length); c.writeUInt32BE(zlib.crc32(td)); return Buffer.concat([l, td, c]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h, 180); for (let y = 0; y < h; y++) raw[y * (w * 3 + 1)] = 0;
  return new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]));
}

interface Run { text: string; x: number; y: number }
type Seg = [number, number, number, number, number]; // two ends and the width, points from the bottom left
/** The PDF read back by a separate library (tools/pdf_runs.py, pdf_svg.py): each page's words and lines, the cover's pictures. */
function read(bytes: Uint8Array): { runs: Run[]; segs: Seg[]; pictures: number }[] {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "e28-")), pdf = path.join(dir, "set.pdf"), svg = path.join(dir, "cover.svg");
  fs.writeFileSync(pdf, bytes);
  const py = (...args: string[]) => execFileSync("python", [path.join(ROOT, "tools", args[0]!), ...args.slice(1)], { encoding: "utf8", maxBuffer: 2 ** 27 });
  try {
    py("pdf_svg.py", pdf, "0", svg);
    const pictures = (fs.readFileSync(svg, "utf8").match(/fill="#ddd" stroke="#999"/g) ?? []).length;
    return (JSON.parse(py("pdf_runs.py", pdf)) as { runs: Run[] }[]).map((p, i) => ({ runs: p.runs, pictures: i ? 0 : pictures, segs: i ? JSON.parse(py("pdf_svg.py", pdf, String(i), "-")) as Seg[] : [] }));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
const close = (a: number, b: number, tol = 0.05) => Math.abs(a - b) <= tol;

/** Page `page` holds all of sheet s and its notes, at its scale, and no line more. */
function holds(pages: ReturnType<typeof read>, page: number, s: ViewSheet, notes: string[]): void {
  const { runs, segs } = pages[page]!, at = `sheet ${page + 1}`;
  // Every line of the views, where and as long as "1 : n" puts it (72 points of paper to n inches), and not one more. A view
  // at another scale than the title block's (a console's back) has its own named in the notes.
  const n = Number(s.scale.split(":")[1]);
  for (const v of s.views) assert.ok(close(v.place.s, 72 / n, 1e-9) || notes.some((t) => t.includes(`drawn at 1:${Math.round(72 / v.place.s)} `)), `${at}: a view at ${v.place.s} pt to the inch, ${s.scale} in the block`);
  assert.ok(runs.some((r) => r.text === s.scale), `${at}: the scale ${s.scale}`);
  const lines = s.views.flatMap(({ lines: l, place: p }) => l.paths.flatMap((q) => {
    const pts = [...q.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((g) => [p.x + p.s * +g[1]!, p.y - p.s * +g[2]!] as const);
    if (q.trimEnd().endsWith("Z")) pts.push(pts[0]!);
    return pts.slice(1).map((e, j) => [...pts[j]!, ...e]);
  }));
  const solid = segs.filter((g) => close(g[4], WEIGHT.object, 0.01));
  assert.equal(solid.length, lines.length, `${at}: lines in the PDF and on the sheet`);
  const near = new Map<number, Seg[]>();
  for (const g of solid) { const k = Math.floor(g[0]); near.set(k, [...(near.get(k) ?? []), g]); }
  for (const g of lines) assert.ok([-1, 0, 1].some((k) => (near.get(Math.floor(g[0]!) + k) ?? []).some((q) => g.every((x, j) => close(x, q[j]!)))), `${at}: a line is lost at ${g.map((x) => x.toFixed(1))}`);
  // Every size: its figures (a stacked fraction is its whole number, top and bottom), and its own line.
  const figures = runs.filter((r) => r.y > VIEW_AREA.y0 && r.x > FRAME.x0 && /^\d+$/.test(r.text)).map((r) => r.text).sort();
  assert.deepEqual(figures, s.dims.flatMap((z) => { const t = dimText(z.value); return [t.whole, t.num, t.den].filter((x): x is string => !!x); }).sort(), `${at}: the sizes`);
  for (const z of s.dims) assert.ok(segs.some((g) => close(g[4], DIM.line, 0.01) && (z.axis === "h" ? close(g[1], z.at) && close(g[3], z.at) : close(g[0], z.at) && close(g[2], z.at))), `${at}: ${z.value} lost its line`);
  // Every callout with its leader, every name, every note word for word.
  for (const l of s.leaders ?? []) {
    assert.ok(runs.some((r) => r.text === l.text), `${at}: callout ${l.text}`);
    assert.ok(segs.some((g) => close(g[0], l.from[0]) && close(g[1], l.from[1]) && close(g[2], l.to[0]) && close(g[3], l.to[1])), `${at}: ${l.text} lost its leader`);
  }
  for (const l of s.labels ?? []) assert.ok(runs.some((r) => r.text === l.text), `${at}: the name ${l.text}`);
  const block = runs.filter((r) => r.x >= NOTES_BOX.x0 && r.x < 622 && r.y > NOTES_BOX.y0 && r.y < NOTES_BOX.y1).sort((p, q) => q.y - p.y || p.x - q.x).map((r) => r.text).join(" ");
  assert.equal(block, ["NOTES", ...notes].join(" ").replace(/\s+/g, " ").trim(), `${at}: the notes`);
}

await initKernel();

for (const [name, d] of SETS) {
  test(`Part of E28: ${name}: the PDF holds every view line at the sheet's scale, size, callout, name, note, cut length and the cover picture (no section, detail, drawing-only sketch line or sheet over 11 x 17: none exists yet)`, async () => {
    if (d.drawn?.some((x) => x.kind === "extrude")) await solidsOf({ design: d });
    const b = buildDesign(d), modelled = shopSolids(walk(d).drawn, solidsWith(b.parts)), built = [...solids(b.parts), ...builtSolids(modelled)], views = viewSheets(d, b.parts, b.notes, built, "Shop drawing sets");
    const said = views.notes.length > 1 ? [...spillNotes(new PDFDocument(), views.notes[0]!, views.notes[1]!), ...views.notes.slice(2)] : views.notes;
    const groups = plateGroups(platesOf(d.drawn)), solid = solidGroups(modelled), after = 2 + views.sheets.length + groups.length;
    // The pages in order: the cover, the view sheets, the cut list, the plate sheets, the list of solids and their sheets.
    const want = [...views.sheets.map((s, i) => ({ s, notes: said[i]!, page: 1 + i })),
      ...groups.map((g, i) => ({ s: plateSheet(g), notes: plateNotes(g, d.qty, views.per), page: 2 + views.sheets.length + i })),
      ...solid.map((g, i) => ({ s: solidSheet(g), notes: solidNotes(g, d.qty, views.per), page: after + 1 + i }))];
    const pages = read(await shopDrawingSet(d, { drawn: "Claude", date: "12/24/2026", cover: png(), modelled }));
    assert.equal(pages.length, after + (solid.length ? 1 + solid.length : 0));
    assert.equal(pages[0]!.pictures, 1, "the cover's picture");
    for (const { s, notes, page } of want) holds(pages, page, s, notes);
    const cut = cutList(b.parts), list = pages[1 + views.sheets.length]!.runs.map((r) => r.text).join(" ").replaceAll("\u00d7", "x");
    // Each row's size as often as rows have it, so one printed row never stands in for two.
    const sizes = new Map<string, number>();
    for (const t of [...[...cut.steel, ...cut.straps].map((l) => l.lengthText), ...[...cut.laser, ...cut.wood].map((l) => l.sizeText)]) sizes.set(t, (sizes.get(t) ?? 0) + 1);
    for (const [t, rows] of sizes) assert.ok(list.split(t).length - 1 >= rows, `cut list: ${t} is on ${list.split(t).length - 1} of its ${rows} rows`);
    for (const x of built) if (!isSolidRole(x.part.role)) x.shape.delete();
  });
}

test("Part of E28: modelled solids on the shop set: the PDF's list has every one and its sheet, and each sheet holds every view line at its scale, size, name and note (no section, detail, drawing-only sketch line or sheet over 11 x 17: step 6.8 brings those)", async () => {
  // An outline of 6 x 4 with a rounded corner and a round hole, 1 in thick, and a plain 2 x 2 x 3 block beside it.
  const shape = { kind: "sketch", name: "S", plane: "top", at: [0, 0, 0], points: { p1: [0, 0], p2: [6, 0], p3: [6, 3], p4: [5, 3], p5: [5, 4], p6: [0, 4], p7: [2, 2] },
    items: { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p3"] }, a1: { arc: ["p4", "p3", "p5"] }, l3: { line: ["p5", "p6"] }, l4: { line: ["p6", "p1"] }, o1: { circle: "p7", d: 1 } } };
  const square = { kind: "sketch", name: "S2", plane: "top", at: [10, 0, 0], points: { p1: [0, 0], p2: [2, 0], p3: [2, 2], p4: [0, 2] }, items: { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p3"] }, l3: { line: ["p3", "p4"] }, l4: { line: ["p4", "p1"] } } };
  const d = design("blank@1", {}, [shape, { kind: "extrude", name: "Shoe", sketch: "S", distance: 1, way: "toward" }, square, { kind: "extrude", name: "Post", sketch: "S2", distance: 3, way: "toward" }]);
  await solidsOf({ design: d });
  const modelled = shopSolids(walk(d).drawn, solidsWith(buildDesign(d).parts)), groups = solidGroups(modelled);
  assert.deepEqual(groups.map((g) => g.map((s) => s.line.name)), [["Shoe"], ["Post"]]);
  const pages = read(await shopDrawingSet(d, { drawn: "Claude", date: "12/25/2026", cover: png(), modelled }));
  assert.equal(pages.length, 5, "the cover, the whole piece, the list and two sheets");
  const list = pages[2]!.runs.map((r) => r.text).join(" ");
  for (const row of [/Shoe .*6 x 4 x 1 .* 4 1 Post/, /Post 2 x 2 x 3 .* 5$/]) assert.match(list, row);
  groups.forEach((g, i) => holds(pages, i + 3, solidSheet(g), solidNotes(g, 1, "PIECE")));
});
