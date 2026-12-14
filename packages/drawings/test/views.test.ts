import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import PDFDocument from "pdfkit";
import { buildDesign } from "@gerarden-cad/core";
import { initKernel, solids } from "@gerarden-cad/brep";
import { PAGE_W, PAGE_H, TITLE_BLOCK, boardsSheet, dimText, drawSheet, drawViewSheet, pickScale, sideSheet, type ViewSheet } from "@gerarden-cad/drawings";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const GOLDEN = {
  king: path.join(ROOT, "goldens/drawings/Codey Gerarden - Bed King 80x85 v1 r2 - Shop Drawing (QTY 1).pdf"),
  queen: path.join(ROOT, "goldens/drawings/Codey Gerarden - Bed Queen 62.5x85 v1 r2 - Shop Drawing (QTY 2).pdf"),
};

type Seg = [number, number, number, number, number];
function segments(file: string, page: number): Seg[] {
  const r = spawnSync("python", [path.join(ROOT, "tools/pdf_svg.py"), file, String(page), "-"], { encoding: "utf8", maxBuffer: 2 ** 26 });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout) as Seg[];
}
type Run = { text: string; x: number; y: number; size: number };
function runs(file: string, page: number): Run[] {
  const r = spawnSync("python", [path.join(ROOT, "tools/pdf_runs.py"), file, String(page)], { encoding: "utf8", maxBuffer: 2 ** 26 });
  assert.equal(r.status, 0, r.stderr);
  return (JSON.parse(r.stdout) as { runs: Run[] }[])[0]!.runs;
}

await initKernel();
const bed = (k: string) => solids(buildDesign(JSON.parse(fs.readFileSync(path.join(ROOT, `fixtures/beds/codey-${k}-v1r2.design.json`), "utf8"))).parts);
const BEDS = [{ k: "king" as const, built: bed("king"), scales: ["1:12", "1:8"] }, { k: "queen" as const, built: bed("queen"), scales: ["1:10", "1:8"] }];

async function pdf(sheets: ViewSheet[]): Promise<string> {
  const doc = new PDFDocument({ size: [PAGE_W, PAGE_H], margin: 0, autoFirstPage: false });
  const parts: Buffer[] = [];
  doc.on("data", (b: Buffer) => parts.push(b));
  const done = new Promise<void>((ok) => doc.on("end", ok));
  sheets.forEach((s, i) => {
    doc.addPage();
    drawSheet(doc, { project: "Gerarden Fabrication", title: "Codey Gerarden - Airbnb Bed King v1", drawn: "David Williams", date: "11/17/2026", scale: s.scale, weight: "", sheet: i + 2, sheets: 4 });
    drawViewSheet(doc, s);
  });
  doc.end();
  await done;
  const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "gcad-views-")), "views.pdf");
  fs.writeFileSync(p, Buffer.concat(parts));
  return p;
}

/** Object lines (Fusion's 1.44 pt) of the views on one side of a split, moved so their box starts at 0, 0. */
function view(segs: Seg[], keep: (x: number) => boolean): { segs: Seg[]; w: number; h: number } {
  const s = segs.filter((g) => Math.abs(g[4] - 1.44) < 0.01 && keep((g[0] + g[2]) / 2));
  const x0 = Math.min(...s.flatMap((g) => [g[0], g[2]])), y0 = Math.min(...s.flatMap((g) => [g[1], g[3]]));
  const x1 = Math.max(...s.flatMap((g) => [g[0], g[2]])), y1 = Math.max(...s.flatMap((g) => [g[1], g[3]]));
  return { segs: s.map((g) => [g[0] - x0, g[1] - y0, g[2] - x0, g[3] - y0, g[4]]), w: x1 - x0, h: y1 - y0 };
}

function distToSeg(px: number, py: number, g: Seg): number {
  const [ax, ay, bx, by] = g, dx = bx - ax, dy = by - ay;
  const L = dx * dx + dy * dy;
  const t = L === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Points every 1 pt along the lines of a that are further than tol from every line of b. */
function uncovered(a: Seg[], b: Seg[], tol = 0.75): string[] {
  const miss: string[] = [];
  for (const g of a) {
    const n = Math.max(1, Math.ceil(Math.hypot(g[2] - g[0], g[3] - g[1])));
    for (let i = 0; i <= n; i++) {
      const x = g[0] + (g[2] - g[0]) * i / n, y = g[1] + (g[3] - g[1]) * i / n;
      if (!b.some((h) => distToSeg(x, y, h) <= tol)) { miss.push(`(${x.toFixed(1)}, ${y.toFixed(1)}) on ${g.slice(0, 4).join(",")}`); break; }
    }
  }
  return miss;
}

function sameLines(ours: Seg[], fusion: Seg[], keep: (x: number) => boolean, what: string): void {
  const o = view(ours, keep), f = view(fusion, keep);
  assert.ok(f.segs.length > 0, `${what}: Fusion has lines`);
  assert.ok(Math.abs(o.w - f.w) < 0.5 && Math.abs(o.h - f.h) < 0.5, `${what}: ours ${o.w.toFixed(2)} x ${o.h.toFixed(2)} pt, Fusion ${f.w.toFixed(2)} x ${f.h.toFixed(2)} pt`);
  const a = uncovered(f.segs, o.segs), b = uncovered(o.segs, f.segs);
  assert.deepEqual(a, [], `${what}: Fusion lines missing from ours`);
  assert.deepEqual(b, [], `${what}: our lines that Fusion does not have`);
}

const dimTexts = (rs: Run[]) => rs.filter((r) => !(r.x > TITLE_BLOCK.x0 - 2 && r.y < TITLE_BLOCK.y1)).map((r) => r.text).sort();

for (const { k, built, scales } of BEDS) {
  test(`sheet 2 of the ${k}: the whole bed from the head end and from the foot end, the same lines as Fusion's, hidden lines removed, at ${scales[0]}`, async () => {
    const s = boardsSheet(built);
    assert.equal(s.scale, scales[0], "Fusion's scale");
    const file = await pdf([s]);
    const ours = segments(file, 0), fusion = segments(GOLDEN[k], 1);
    sameLines(ours, fusion, (x) => x < PAGE_W / 2, "head end");
    sameLines(ours, fusion, (x) => x > PAGE_W / 2, "foot end");
    // The same dimensions, in the same fractions.
    assert.deepEqual(dimTexts(runs(file, 0)), dimTexts(runs(GOLDEN[k], 1)));
  });

  test(`sheet 3 of the ${k}: the bed from the side, headboard on the left, the same lines and dimensions as Fusion's, at ${scales[1]}`, async () => {
    const s = sideSheet(built);
    assert.equal(s.scale, scales[1], "Fusion's scale");
    const file = await pdf([s]);
    sameLines(segments(file, 0), segments(GOLDEN[k], 2), () => true, "side");
    assert.deepEqual(dimTexts(runs(file, 0)), dimTexts(runs(GOLDEN[k], 2)));
  });
}

test("dimension text: to the nearest 1/16, fraction stacked apart from the whole inches", () => {
  assert.deepEqual(dimText(80), { whole: "80" });
  assert.deepEqual(dimText(3.5294), { whole: "3", num: "1", den: "2" });
  assert.deepEqual(dimText(80.6414), { whole: "80", num: "5", den: "8" });
  assert.deepEqual(dimText(0.3125), { whole: "", num: "5", den: "16" });
  assert.deepEqual(dimText(11.97), { whole: "12" });
});

test("the scale is the largest standard one at which the views fit; a piece too big for any scale is refused", () => {
  assert.equal(pickScale([{ u0: 0, v0: 0, u1: 80, v1: 44 }, { u0: 0, v0: 0, u1: 80, v1: 44 }]), 12);
  assert.equal(pickScale([{ u0: 0, v0: 0, u1: 85, v1: 44 }]), 8);
  assert.equal(pickScale([{ u0: 0, v0: 0, u1: 20, v1: 10 }]), 2);
  assert.throws(() => pickScale([{ u0: 0, v0: 0, u1: 10000, v1: 10 }]), /do not fit/);
});

test("a box seen in each view lands where the projection draws it (the plan view was mirrored, 9 Dec)", async () => {
  const { boxOf } = await import("@gerarden-cad/brep");
  const { boxInView, project } = await import("../src/views.ts");
  const king = bed("king").filter((b) => b.part.role === "side-rail.L");
  assert.equal(king.length, 1);
  for (const dir of ["front", "back", "left", "right", "top"] as const) {
    const drawn = project(king.map((b) => b.shape), dir).box, said = boxInView(dir, boxOf(king[0]!.shape));
    for (const k of ["u0", "u1", "v0", "v1"] as const) assert.ok(Math.abs(drawn[k] - said[k]) < 1e-6, `${dir} ${k}: drawn ${drawn[k]}, boxInView ${said[k]}`);
  }
});
