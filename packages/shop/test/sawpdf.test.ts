import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { inflateSync } from "node:zlib";
import { buildDesign, SCHEMA, type Design } from "@gerarden-cad/core";
import { sawList, sawListPDF, sawSolidWords, type Piece, type SawList, type ShopSolid } from "@gerarden-cad/shop";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const SHOP = path.join(ROOT, "goldens/shop/Codey Gerarden - Beds (2 Queen + 1 King) v1 r2 - Saw Cut List.pdf");
const bed = (file: string, qty: number, tag: string): Piece => {
  const b = buildDesign(JSON.parse(fs.readFileSync(path.join(ROOT, "fixtures/beds", file), "utf8")));
  return { design: b.design, parts: b.parts, qty, tag };
};
const head = { title: "Codey Gerarden - Beds r2 (2 Queen, 1 King)", subtitle: "r2 11/18: std 7ga plates, no king legs. Gold powder. Due 11/19.", date: "11/18/2026", saw: "Dennis" };

type Read = { title: string | null; sizes: [number, number][]; pages: string[] };
function read(files: string[]): Read[] {
  const r = spawnSync("python", [path.join(ROOT, "tools/pdf_text.py"), ...files], { encoding: "utf8", maxBuffer: 2 ** 26 });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout) as Read[];
}
/** Text with the drawn symbols gone and every run of white space one space. */
const flat = (s: string) => s.replace(/[\u2610\u2713\u25A0]/g, " ").replace(/\s+/g, " ").trim();

test("a saw list too long for one page carries its header and page number on every page", async () => {
  const pcs = [bed("queen.design.json", 2, "Queens"), bed("king.design.json", 1, "King")];
  for (const pc of pcs) for (const pt of pc.parts) if (pt.shape === "linear") pt.where += " and a long note that makes every row wrap onto a second line in the table";
  const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "gcad-saw-")), "saw.pdf");
  fs.writeFileSync(p, await sawListPDF(sawList(pcs), head));
  const [r] = read([p]);
  assert.ok(r!.pages.length >= 2);
  r!.pages.forEach((t, i) => { const f = flat(t); assert.ok(f.includes("SAW CUT LIST") && f.includes(`Page ${i + 1}`), `page ${i + 1}`); });
});

/** Each page's text runs and how high each sits (points from the bottom), read back by pypdf. */
function runs(file: string): { height: number; runs: [number, string][] }[] {
  const r = spawnSync("python", [path.join(ROOT, "tools/pdf_runs.py"), file], { encoding: "utf8", maxBuffer: 2 ** 26 });
  assert.equal(r.status, 0, r.stderr);
  const pages = JSON.parse(r.stdout) as { size: [number, number]; runs: { text: string; y: number }[] }[];
  return pages.map((p) => ({ height: p.size[1], runs: p.runs.map((x) => [x.y, x.text] as [number, string]) }));
}

test("a member with more rows than a page holds is split row by row, its heading and column header repeated; nothing is drawn below the footer rule (QA 2026-12-09, H5)", { timeout: 120000 }, async () => {
  // 40 queen beds, each a little different: 83 rows of 2x2 in one member, as the QA built it.
  const base = JSON.parse(fs.readFileSync(path.join(ROOT, "fixtures/beds/queen.design.json"), "utf8"));
  const pieces: Piece[] = [];
  for (let i = 0; i < 40; i++) {
    const b = buildDesign({ ...base, item: `Bed ${i}`, params: { ...base.params, foot_h: 18 + i * 0.5, head_h: 40 + i * 0.25 } });
    pieces.push({ design: b.design, parts: b.parts, qty: 1, tag: `B${i}` });
  }
  const s = sawList(pieces);
  const big = s.members.reduce((a, m) => (m.rows.length > a.rows.length ? m : a));
  assert.ok(big.rows.length > 60, `${big.member} has ${big.rows.length} rows`);
  const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "gcad-saw-")), "long.pdf");
  fs.writeFileSync(p, await sawListPDF(s, { title: "Long", subtitle: "", date: "12/9/2026", saw: "" }));
  const pages = runs(p);
  const FOOTER_RULE = 0.58 * 72, FOOTER_TEXT = 0.4 * 72;
  // About 28 rows a page: a sane page count, and no page that holds only a stray cell.
  assert.ok(pages.length <= 12, `${pages.length} pages`);
  pages.forEach((pg, i) => {
    const below = pg.runs.filter(([y]) => y < FOOTER_RULE && Math.abs(y - FOOTER_TEXT) > 0.5);
    assert.deepEqual(below, [], `page ${i + 1}: text below the footer rule`);
    assert.ok(pg.runs.every(([y]) => y > 0 && y < pg.height), `page ${i + 1}: text off the page`);
    const body = pg.runs.filter(([y]) => y > FOOTER_RULE && y < pg.height - 1.55 * 72);
    assert.ok(body.length >= 10, `page ${i + 1} is nearly empty (${body.length} runs)`);
  });
  // The split member's heading and the column header are on every page it runs over, and every row is drawn once.
  const text = pages.map((pg) => pg.runs.map(([, t]) => t).join("\n"));
  const withBig = text.filter((t) => t.includes(big.member.toUpperCase()));
  assert.ok(withBig.length >= 3, `${big.member} runs over ${withBig.length} pages`);
  for (const t of withBig) assert.ok(t.includes("WHERE IT GOES"), "column header repeated");
  // A long row wraps: read the words with every run of white space as one space.
  const all = text.join(" ").replace(/\s+/g, " ");
  for (const r of big.rows) assert.ok(all.includes(`[${r.tags}]`), `row ${r.lengthText} [${r.tags}] drawn`);
});

test("what is not on the saw list and runs over the page goes on at the top of the next one, and says which piece it is in", async () => {
  // Two pieces with a solid of the same name, as Extrude 1 often is, then enough of them to run over two pages.
  const L = { kind: "sketch", name: "S", plane: "top", at: [0, 0, 0], points: { p1: [0, 0], p2: [6, 0], p3: [6, 1], p4: [1, 1], p5: [1, 4], p6: [0, 4] }, items: { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p3"] }, l3: { line: ["p3", "p4"] }, l4: { line: ["p4", "p5"] }, l5: { line: ["p5", "p6"] }, l6: { line: ["p6", "p1"] } } };
  const piece = (item: string): Piece => {
    const design = { schema: SCHEMA, customer: "Shop Stock", job: "Saw", item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [L, { kind: "extrude", name: "Block", sketch: "S", distance: 2, way: "toward" }] } as unknown as Design;
    return { design, parts: [], solids: [{ line: { name: "Block", material: "steel", box: [0, 6, 0, 4, 0, 2] } as unknown as ShopSolid["line"], shapes: [], notFlat: "it is not flat" }] };
  };
  const why = "the design does not say what it is cut from: it is not a square cornered block with cuts in it, nor turned all the way round one line";
  const said = (pieces: Piece[]) => sawSolidWords(sawList(pieces));
  assert.deepEqual(said([piece("Foot"), piece("Arm")]), [`Not on this list: Block [Foot], as ${why}.`, `Not on this list: Block [Arm], as ${why}.`]);
  assert.deepEqual(said([piece("Foot")]), [`Not on this list: Block, as ${why}.`], "one piece needs no name");

  const list = sawList(Array.from({ length: 60 }, (_, i) => piece(`Piece ${i}`))), p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "gcad-saw-")), "over.pdf");
  fs.writeFileSync(p, await sawListPDF(list, { title: "Over", subtitle: "", date: "12/25/2026", saw: "" }));
  const pages = runs(p), TOP = 1.55 * 72, FOOTER_RULE = 0.58 * 72, FOOTER_TEXT = 0.4 * 72;
  assert.equal(pages.length, 3);
  let lines = 0;
  for (const [i, pg] of pages.entries()) {
    const body = pg.runs.filter(([y, t]) => /Not on this list/.test(t) || (y > FOOTER_RULE && y < pg.height - TOP));
    lines += pg.runs.filter(([, t]) => /Not on this list/.test(t)).length;
    assert.deepEqual(pg.runs.filter(([y]) => y < FOOTER_RULE && Math.abs(y - FOOTER_TEXT) > 0.5), [], `page ${i + 1}: text below the footer rule`);
    assert.ok(body.every(([y]) => y > FOOTER_RULE), `page ${i + 1}: a line is on the footer`);
    assert.ok(Math.max(...body.map(([y]) => y)) > pg.height - TOP - 12, `page ${i + 1} starts at the top`);
  }
  assert.equal(lines, 60);
});

/** The boxes to check on each page, 9 points square, off the page's own drawing orders. */
const boxesOn = (pdf: Uint8Array): number[] => {
  const raw = Buffer.from(pdf).toString("latin1"), pages: string[] = [];
  for (const m of raw.matchAll(/\/FlateDecode\n>>\nstream\n([\s\S]*?)\nendstream/g)) {
    const text = inflateSync(Buffer.from(m[1]!, "latin1")).toString("latin1");
    if (/ re\n/.test(text)) pages.push(text);
  }
  return pages.map((t) => (t.match(/ 9 9 re\n/g) ?? []).length);
};
const saw = async (...rows: [qty: number, length: number, cut: string, where: string][]) => {
  const total = rows.reduce((n, r) => n + r[0], 0);
  const list: SawList = { members: [{ member: "2x2 tube", pcs: total, rows: rows.map(([qty, length, cut, where]) => ({ qty, length, lengthText: String(length), cut, where, tags: "Rack" })), stick: 288, stickLabel: "24' sticks", sticks: [[60]] }], total, notHere: [] };
  const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "gcad-saw-")), "names.pdf"), pdf = await sawListPDF(list, { title: "Rack", subtitle: "", date: "12/25/2026", saw: "" });
  fs.writeFileSync(p, pdf);
  const pages = runs(p), FOOTER_RULE = 0.58 * 72, FOOTER_TEXT = 0.4 * 72;
  for (const [i, pg] of pages.entries()) {
    assert.deepEqual(pg.runs.filter(([y]) => y < FOOTER_RULE + 2 && Math.abs(y - FOOTER_TEXT) > 0.5), [], `page ${i + 1}: text on or below the footer rule`);
    assert.ok(pg.runs.some(([, t]) => /WHERE IT GOES|STICK PLAN/.test(t)), `page ${i + 1} of ${pages.length} has no table`);
  }
  assert.ok(pages[0]!.runs.some(([, t]) => t.includes("WHERE IT GOES")), "the first page starts the cuts");
  const text = pages.flatMap((pg) => pg.runs.map(([, t]) => t.trim()));
  return { pages, boxes: boxesOn(pdf), text, all: text.join(" ").replace(/\s+/g, " ").replaceAll("(continued) ", "") };
};
const rackOf = (n: number) => Array.from({ length: n }, (_, i) => `Rack upright ${i + 1} of the back row`).join(", ");

// Step 2.44c: parts alike share a row with every name on it, which ran past the foot of the page and took the count with it.
test("a row of names longer than a page goes on in the next one, above the footer; the count, length, cut and box stand once, and no page is empty", async () => {
  for (const n of [40, 118, 121, 125, 130, 150, 900]) {
    const { pages, boxes, text, all } = await saw([n, 72, "90/90", rackOf(n)], [7, 71, "45/90", "Last"]);
    assert.deepEqual(all.match(/upright \d+/g), Array.from({ length: n }, (_, i) => `upright ${i + 1}`), "every name once, in order");
    for (const once of [String(n), "72", "90/90", "7", "71", "45/90"]) assert.equal(text.filter((t) => t === once).length, 1, `${n} names: ${once} stands once`);
    assert.equal(boxes.length, pages.length);
    assert.equal(boxes.reduce((a, b) => a + b, 0), 2, `${n} names: a box for each row and no more`);
    assert.equal(pages.length > 1, n > 40);
  }
});

test("two rows of 160 names, one after the other: page 1 starts the first, and each has one box", async () => {
  const { boxes, all } = await saw([160, 72, "90/90", rackOf(160)], [161, 71, "45/90", rackOf(161)]);
  assert.equal(all.match(/upright \d+/g)!.length, 321);
  assert.equal(boxes.reduce((a, b) => a + b, 0), 2);
});

test("a comma near the start of a long word is no place to cut: the page is filled", async () => {
  const { pages, all } = await saw([1, 72, "90/90", `First short item, ${"Z".repeat(5000)}`]);
  assert.equal(all.match(/Z/g)!.length, 5000);
  assert.ok(pages[0]!.runs.map(([, t]) => t).join("").match(/Z/g)!.length > 1500, "page 1 is filled");
});
