import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildDesign } from "@gerarden-cad/core";
import { sawList, sawListPDF, type Piece } from "@gerarden-cad/shop";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const SHOP = path.join(ROOT, "goldens/shop/Codey Gerarden - Beds (2 Queen + 1 King) v1 r2 - Saw Cut List.pdf");
const bed = (file: string, qty: number, tag: string): Piece => {
  const b = buildDesign(JSON.parse(fs.readFileSync(path.join(ROOT, "goldens/beds", file), "utf8")));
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

test("the saw list PDF for Codey's beds says what the shop's own saw list PDF says, read back by pypdf", async () => {
  const bytes = await sawListPDF(sawList([bed("codey-queen-v1r2.design.json", 2, "Queens"), bed("codey-king-v1r2.design.json", 1, "King")]), head);
  const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "gcad-saw-")), "saw.pdf");
  fs.writeFileSync(p, bytes);
  const [ours, shop] = read([p, SHOP]);
  assert.equal(ours!.title, `${head.title} - Saw Cut List`);
  assert.deepEqual(ours!.sizes, shop!.sizes, "letter pages, as many as the shop's");
  const o = flat(ours!.pages.join(" "));
  // Every row, stick-plan line and the total from the shop's PDF, as pypdf reads it.
  const lines = shop!.pages.join("\n").split("\n").map(flat).filter((l) => /^\d+ \S+ (45\/45|45\/90|90\/90) /.test(l) || /^#\d+: /.test(l) || /^Total: /.test(l));
  assert.ok(lines.length >= 15, `read ${lines.length} lines from the shop PDF`);
  for (const l of lines) {
    // A row's where-it-goes can wrap in either PDF; compare its words in order.
    assert.ok(o.includes(l) || o.replace(/ /g, "").includes(l.replace(/ /g, "")), `missing from ours: ${l}`);
  }
  for (const t of ["SAW CUT LIST", head.title, head.subtitle, "Dennis", "11/18/2026", "CUT BY / DONE", "GERARDEN", "FABRICATION & DESIGN", "STOCK TO PULL", "Page 2"]) assert.ok(o.includes(t), t);
  assert.ok(!o.includes(String.fromCharCode(0x2014)), "no em dash");
});

test("a saw list too long for one page carries its header and page number on every page", async () => {
  const pcs = [bed("codey-queen-v1r2.design.json", 2, "Queens"), bed("codey-king-v1r2.design.json", 1, "King")];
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
  const base = JSON.parse(fs.readFileSync(path.join(ROOT, "goldens/beds/codey-queen-v1r2.design.json"), "utf8"));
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
