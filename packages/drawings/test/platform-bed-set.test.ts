// Step 5.3: the platform bed's whole shop set as a PDF, read back with a separate library (tools/pdf_runs.py, pdf_svg.py):
// row E28 of the error list (the PDF holds everything the sheets show), every printed size against the parts, and nothing off
// the page or on top of something else, for each size of bed, an odd one, the lowest and a tall one.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import zlib from "node:zlib";
import PDFDocument from "pdfkit";
import { cutList, type Design } from "@gerarden-cad/core";
import { approvalSet, dimText, DIM, FRAME, NOTES_BOX, setName, shopDrawingSet, VIEW_AREA, WEIGHT, type Dim } from "@gerarden-cad/drawings";
import { BEDS, design, make, sizesOn, wanted, type Bed } from "./platform-bed-helpers.ts";

const ROOT = path.resolve(import.meta.dirname, "../../.."), run = promisify(execFile), BIG = { maxBuffer: 2 ** 27 };
/** A small grey PNG for the cover: the cover test draws the real picture. */
function png(w = 30, h = 20): Uint8Array {
  const chunk = (t: string, d: Buffer) => { const td = Buffer.concat([Buffer.from(t), d]), l = Buffer.alloc(4), c = Buffer.alloc(4); l.writeUInt32BE(d.length); c.writeUInt32BE(zlib.crc32(td)); return Buffer.concat([l, td, c]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h, 180); for (let y = 0; y < h; y++) raw[y * (w * 3 + 1)] = 0;
  return new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]));
}
const BY = { drawn: "David Williams", date: "12/24/2026", cover: png() };

interface Run { text: string; x: number; y: number; size: number }
type Seg = [number, number, number, number, number]; // two ends and the width, points from the bottom left
interface Page { size: number[]; runs: Run[]; segs: Seg[]; pictures: number }
async function read(bytes: Uint8Array): Promise<Page[]> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "platform-set-")), pdf = path.join(dir, "set.pdf");
  fs.writeFileSync(pdf, bytes);
  try {
    const pages = JSON.parse((await run("python", [path.join(ROOT, "tools/pdf_runs.py"), pdf], BIG)).stdout) as Page[];
    await Promise.all(pages.map(async (p, i) => {
      const svg = path.join(dir, `${i}.svg`), tool = path.join(ROOT, "tools/pdf_svg.py");
      if (i === 0) { await run("python", [tool, pdf, "0", svg], BIG); p.pictures = (fs.readFileSync(svg, "utf8").match(/fill="#ddd" stroke="#999"/g) ?? []).length; }
      else p.segs = JSON.parse((await run("python", [tool, pdf, String(i), "-"], BIG)).stdout) as Seg[];
    }));
    return pages;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

const doc = new PDFDocument();
const CAP = 0.72; // of the type size: a figure's or a capital's height
interface Box { text: string; x0: number; x1: number; y0: number; y1: number }
const boxOfRun = (r: Run, bold: boolean): Box => {
  const w = doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(r.size).widthOfString(r.text);
  return { text: r.text, x0: r.x, x1: r.x + w, y0: r.y - (/[gjpqy(),;]/.test(r.text) ? 0.21 * r.size : 0), y1: r.y + CAP * r.size };
};
/** The sizes printed in the view area, each put together from its whole number and its stacked fraction (the shop's own way of
 *  stacking them, close up), with its middle, the runs it is made of and the box round them. */
interface Printed { text: string; x: number; y: number; of: Run[]; box: Box }
function printed(runs: Run[]): Printed[] {
  const left = runs.filter((r) => /^\d+$/.test(r.text) && r.y > VIEW_AREA.y0 && Math.abs(r.size - DIM.size) < 0.05), out: Printed[] = [];
  const wide = (r: Run) => boxOfRun(r, false).x1 - r.x, mid = (r: Run) => r.x + wide(r) / 2;
  for (const den of [...left].filter((d) => left.some((n) => Math.abs(n.y - d.y - 11.6) < 0.15 && Math.abs(mid(n) - mid(d)) < 0.3))) {
    const num = left.find((n) => Math.abs(n.y - den.y - 11.6) < 0.15 && Math.abs(mid(n) - mid(den)) < 0.3)!, bar = Math.min(num.x, den.x);
    const whole = left.find((w) => Math.abs(w.y - den.y - 5.9) < 0.15 && Math.abs(w.x + wide(w) - bar) < 1.5);
    out.push(put(`${whole?.text ?? ""} ${num.text}/${den.text}`.trim(), [...(whole ? [whole] : []), num, den], den.y + 5.9));
    for (const r of out.at(-1)!.of) left.splice(left.indexOf(r), 1);
  }
  // The exact size in brackets stands after its number, on the same line.
  return [...out, ...left.map((r) => put(r.text, [r], r.y))].map((p) => {
    const exact = runs.find((r) => /^\[[\d.]+\]$/.test(r.text) && Math.abs(r.y + (CAP * DIM.size) / 2 - p.y) < 0.15 && r.x > p.box.x1 && r.x - p.box.x1 < 8);
    if (!exact) return p;
    const of = [...p.of, exact], text = `${p.text} ${exact.text}`;
    return { ...put(text, of, 0), x: p.x, y: p.y };
  });
}
function put(text: string, of: Run[], base: number): Printed {
  const bs = of.map((r) => boxOfRun(r, false)), box = { text, x0: Math.min(...bs.map((b) => b.x0)), x1: Math.max(...bs.map((b) => b.x1)), y0: Math.min(...bs.map((b) => b.y0)), y1: Math.max(...bs.map((b) => b.y1)) };
  return { text, x: (box.x0 + box.x1) / 2, y: base + (CAP * DIM.size) / 2, of, box };
}
const said = (inches: number) => { const t = dimText(inches); return `${t.whole} ${t.num ? `${t.num}/${t.den}` : ""}${t.exact ? ` ${t.exact}` : ""}`.trim(); };
const close = (a: number, b: number, tol = 0.03) => Math.abs(a - b) <= tol;

for (const name of Object.keys(BEDS) as Bed[]) {
  const d = design(BEDS[name]);
  test(`Part of E28: ${name}: the PDF holds every line, size, name, note and picture of the sheets, at their scale, none off the page or on another (no section, detail, drawing-only sketch line or sheet over 11 x 17: none exists yet)`, async () => {
    const [m, pages] = await Promise.all([make(d), shopDrawingSet(d, BY).then(read)]);
    const cut = cutList(m.parts), want = wanted(m.parts);
    assert.equal(pages.length, 7, "cover, five view sheets, cut list");
    assert.equal(pages[0]!.pictures, 1, "the cover's picture");
    pages.forEach((p, i) => {
      const text = p.runs.map((r) => r.text).join(" ");
      assert.deepEqual(p.size, [1224, 792]);
      for (const t of ["Gerarden Fabrication", "House template - Platform Bed v1", "David Williams", "12/24/2026", `${i + 1}/7`, `${cut.weightLb.toFixed(1)} lb steel+wood`]) assert.ok(text.includes(t), `sheet ${i + 1}: ${t}`);
      for (const dash of [0x2013, 0x2014]) assert.ok(!text.includes(String.fromCharCode(dash)), `sheet ${i + 1}: no long dash`);
    });
    m.sheets.forEach((s, i) => {
      const n = i + 2, { runs, segs } = pages[i + 1]!, at = `${name}, sheet ${n}`;
      assert.ok(runs.some((r) => r.text === s.scale), `${at}: the scale ${s.scale}`);

      // Every size is printed once on its own dimension line, and no other number is.
      const read = printed(runs), left = [...read];
      const { h, v } = want[i]!;
      assert.deepEqual(read.map((r) => r.text).sort(), [...h, ...v].map(said).sort(), `${at}: the printed sizes are the parts'`);
      const on = (q: { x: number; y: number }, z: Dim) => (z.axis === "h" ? close(q.y, z.at, 1) && Math.abs(q.x - (z.a[0] + z.b[0]) / 2) < Math.abs(z.a[0] - z.b[0]) / 2 + 60 : close(q.x, z.at, 1) && Math.abs(q.y - (z.a[1] + z.b[1]) / 2) < Math.abs(z.a[1] - z.b[1]) / 2 + 60);
      for (const z of s.dims) {
        const k = left.findIndex((q) => q.text === said(z.value) && on(q, z));
        assert.ok(k >= 0, `${at}: ${said(z.value)} is not on its line`);
        left.splice(k, 1);
        // Its two extension lines, and its own line between or beside them.
        for (const e of [z.a, z.b]) assert.ok(segs.some((g) => (z.axis === "h" ? close(g[0], e[0]) && close(g[2], e[0]) && Math.abs(g[3] - z.at) <= DIM.over + 0.1 : close(g[1], e[1]) && close(g[3], e[1]) && Math.abs(g[2] - z.at) <= DIM.over + 0.1) || Math.abs((z.axis === "h" ? e[1] : e[0]) - z.at) < 0.1), `${at}: ${said(z.value)} lost an extension line`);
        assert.ok(segs.some((g) => (z.axis === "h" ? close(g[1], z.at) && close(g[3], z.at) : close(g[0], z.at) && close(g[2], z.at)) && close(g[4], DIM.line)), `${at}: ${said(z.value)} lost its line`);
      }

      // Every line of the views, where and as long as the scale puts it, and not one more.
      const lines = s.views.flatMap(({ lines: l, place: p }) => l.paths.flatMap((q) => {
        const pts = [...q.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((g) => [p.x + p.s * +g[1]!, p.y - p.s * +g[2]!] as const);
        return pts.slice(1).map((b, j) => [...pts[j]!, ...b]);
      }));
      const solid = segs.filter((g) => close(g[4], WEIGHT.object, 0.01));
      assert.equal(solid.length, lines.length, `${at}: lines in the PDF and on the sheet`);
      const key = (g: readonly number[]) => g.slice(0, 4).map((x) => Math.round(x * 2)).join(); // to half a point, both sides of a rounding step tried below
      const have = new Set(solid.flatMap((g) => [-0.02, 0.02].flatMap((a) => [-0.02, 0.02].flatMap((b) => [key([g[0] + a, g[1] + b, g[2] + a, g[3] + b])]))));
      for (const g of lines) assert.ok(have.has(key(g)) || solid.some((q) => q.slice(0, 4).every((x, j) => close(x, g[j]!, 0.05))), `${at}: a line is lost at ${g.map((x) => x.toFixed(1))}`);

      // Every name, every callout and every note, word for word.
      for (const l of s.labels!) assert.ok(runs.some((r) => r.text === l.text && close(r.x + (boxOfRun(r, true).x1 - r.x) / 2, l.at[0], 0.5)), `${at}: "${l.text}" under its view`);
      for (const l of s.leaders ?? []) assert.ok(runs.some((r) => r.text === l.text), `${at}: callout ${l.text}`);
      const notes = runs.filter((r) => r.x >= NOTES_BOX.x0 && r.x < NOTES_BOX.x1 && r.y > NOTES_BOX.y0 && r.y < NOTES_BOX.y1 && !(r.x > 622)).sort((a, b) => b.y - a.y || a.x - b.x).map((r) => r.text).join(" ");
      assert.equal(notes, ["NOTES", ...m.said[i]!].join(" ").replace(/\s+/g, " ").trim(), `${at}: the notes`);

      // Nothing off the page: text and lines stay in the frame, and what belongs to the views stays above the title block.
      const names = new Set(s.labels!.map((l) => l.text)), inSize = new Set(read.flatMap((q) => q.of));
      const text = [...read.map((q) => q.box), ...runs.filter((r) => !inSize.has(r)).map((r) => boxOfRun(r, names.has(r.text)))];
      for (const t of text.filter((b) => b.y0 > VIEW_AREA.y0 - 20 || b.x0 < NOTES_BOX.x1)) assert.ok(t.x0 > FRAME.x0 && t.x1 < FRAME.x1 && t.y0 > FRAME.y0 && t.y1 < FRAME.y1, `${at}: "${t.text}" is off the frame`);
      const drawn = segs.filter((g) => close(g[4], WEIGHT.object, 0.01) || close(g[4], DIM.line, 0.01));
      for (const g of drawn) assert.ok(Math.min(g[0], g[2]) > VIEW_AREA.x0 && Math.max(g[0], g[2]) < VIEW_AREA.x1 && Math.min(g[1], g[3]) > VIEW_AREA.y0 && Math.max(g[1], g[3]) < VIEW_AREA.y1, `${at}: a line leaves the view area at ${g.map((x) => x.toFixed(1))}`);
      // Nothing on top of anything: no two words, and no line through a word.
      const mine = text.filter((b) => b.y1 > VIEW_AREA.y0 || b.x1 < NOTES_BOX.x1);
      for (const t of mine) if (t.y1 > VIEW_AREA.y0) assert.ok(t.y0 > VIEW_AREA.y0, `${at}: "${t.text}" runs into the title block`);
      read.forEach((a, j) => read.slice(j + 1).forEach((b) => assert.ok(a.box.x1 + 2 < b.box.x0 || b.box.x1 + 2 < a.box.x0 || a.box.y1 <= b.box.y0 || b.box.y1 <= a.box.y0, `${at}: "${a.text}" runs into "${b.text}"`)));
      mine.forEach((a, j) => mine.slice(j + 1).forEach((b) => assert.ok(a.x1 <= b.x0 + 0.3 || b.x1 <= a.x0 + 0.3 || a.y1 <= b.y0 + 0.3 || b.y1 <= a.y0 + 0.3, `${at}: "${a.text}" is on "${b.text}"`)));
      const crosses = (g: Seg, b: Box) => { // the piece of the line inside the word's box, a little in from its edges
        const [x0, y0, x1, y1] = [b.x0 + 0.4, b.y0 + 0.4, b.x1 - 0.4, b.y1 - 0.4]; let lo = 0, hi = 1;
        for (const [p, q0, q1, e0, e1] of [[g[0], g[2] - g[0], 0, x0, x1], [g[1], g[3] - g[1], 0, y0, y1]] as const) {
          if (Math.abs(q0) < 1e-9) { if (p < e0 || p > e1) return false; continue; }
          const [t0, t1] = [(e0 - p) / q0, (e1 - p) / q0]; lo = Math.max(lo, Math.min(t0, t1)); hi = Math.min(hi, Math.max(t0, t1));
        }
        return lo < hi;
      };
      const bar = (g: Seg, b: Box) => /\//.test(b.text) && g[1] === g[3] && Math.min(g[0], g[2]) >= b.x0 && Math.max(g[0], g[2]) <= b.x1; // a fraction's own
      for (const t of mine) for (const g of segs) assert.ok(!crosses(g, t) || bar(g, t), `${at}: a line runs through "${t.text}" at ${g.map((x) => x.toFixed(1))}`);
    });
    // The cut list sheet has every length, plate and count of the cut list.
    const last = pages[6]!.runs.map((r) => r.text).join(" ").replaceAll("\u00d7", "x"); // the list prints a times sign
    for (const l of [...cut.steel, ...cut.straps]) assert.ok(last.includes(l.lengthText), `cut list: ${l.lengthText} ${l.where}`);
    for (const l of [...cut.laser, ...cut.wood]) assert.ok(last.includes(l.sizeText), `cut list: ${l.sizeText} ${l.where}`);
    assert.ok(last.includes("STEEL, PER BED"));
    for (const b of m.built) b.shape.delete();
  });
}

test("Part of E28: at 1 to 8 the king's 79-3/4 in cap is 9.969 in long on paper (no section, detail, drawing-only sketch line or sheet over 11 x 17: none exists yet)", async () => {
  const [, , head] = await read(await shopDrawingSet(design({ size: "king" }), BY));
  const long = Math.max(...head!.segs.filter((g) => close(g[4], WEIGHT.object, 0.01)).map((g) => Math.hypot(g[2] - g[0], g[3] - g[1]) / 72));
  assert.ok(Math.abs(long - 79.75 / 8) < 0.01, `${long}`);
});

test("the set is named as the shop names it, and three beds say BUILD 3, with twice that many side rails", async () => {
  const d = design({ size: "king" }, 3);
  assert.equal(setName(d), "House template - Platform Bed v1 - Shop Drawing (QTY 3).pdf");
  const m = await make(d);
  assert.ok(m.said[0]![0]!.includes("BUILD QTY 3") && m.said[1]![0] === "Headboard weldment: 1 PER BED, BUILD 3." && m.said[3]![0] === "Side rail: 2 PER BED, BUILD 6, one left and one right. Center spine: 1 PER BED, BUILD 3.", m.said.map((n) => n[0]).join("\n"));
  assert.ok(m.said[4]![0] === "End Cap 2 x 1: 1/8 plate, black-matte. QTY 4 PER BED, BUILD 12.", m.said[4]![0]);
});

test("a customer's approval set of a platform bed shows the bed and its two boards, and none of the shop's plates, joints or notes", async () => {
  const d: Design = { ...design({ size: "king" }), drawing: { customer: { spec: ["Overall 80 W x 85 L x 44 H."], confirm: ["Finish: black."] } } };
  const pages = await read(await approvalSet(d, BY)), m = await make(d);
  assert.equal(pages.length, 4, "cover, whole bed, headboard, footboard");
  assert.deepEqual(m.sheets.map((s) => !!s.shop), [false, false, false, true, true]);
  pages.slice(1).forEach((p, i) => assert.deepEqual(printed(p.runs).map((r) => r.text).sort(), (({ h, v }) => [...h, ...v].map(said).sort())(sizesOn(m.sheets[i]!)), `sheet ${i + 2}`));
  for (const p of pages) assert.ok(!/NOTES|PER BED|Tapped|\bplate|weldment|\blb\b/i.test(p.runs.map((r) => r.text).join(" ")), p.runs.map((r) => r.text).join(" "));
});
