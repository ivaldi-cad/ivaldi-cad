// Step 2.18, row E37: odd names. Both FAIL at main. The shop drawing and saw cut list PDFs print Japanese part names as
// garbage (Helvetica has no Japanese letters: packages/drawings sheet text and packages/shop/src/sawpdf.ts). The CSV lists
// are UTF-8 with no byte order mark, so Excel on Windows reads them as Windows-1252 (packages/shop/src/csvcell.ts, lists).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildDesign, checkDesign, cutList, SCHEMA } from "@gerarden-cad/core";
import { shopDrawingSet } from "@gerarden-cad/drawings";
import { cutListCSV, laserPack, sawList, sawListCSV, sawListPDF } from "@gerarden-cad/shop";

const ROOT = path.resolve(import.meta.dirname, "../../..");
// A 1 x 1 picture for the cover, so no browser draws one.
const COVER = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNoaGgAAAMEAYFL09IQAAAAAElFTkSuQmCC", "base64");
const design = checkDesign({ schema: SCHEMA, customer: "Shop Stock", job: "Names", item: "Paper", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [
  { kind: "plate", name: "棚板の脚", stock: "sheet 11ga", plane: "top", at: [0, 0, 0.1196], w: 8, h: 4 },
  { kind: "member", name: "テーブル", stock: "tube 2x2 11ga", from: [10, 1, 0.1196], to: [10, 1, 12] },
] });

function printed(pdf: Uint8Array): string {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-paper-")), "p.pdf");
  fs.writeFileSync(file, pdf);
  const r = spawnSync("python", [path.join(ROOT, "tools/pdf_runs.py"), file], { encoding: "utf8", maxBuffer: 2 ** 26 });
  fs.rmSync(path.dirname(file), { recursive: true, force: true });
  assert.equal(r.status, 0, r.stderr);
  return (JSON.parse(r.stdout) as { runs: { text: string }[] }[]).flatMap((p) => p.runs.map((x) => x.text)).join("\n");
}

test("E37: Japanese part names print as typed on the shop drawing and the saw cut list", async () => {
  const { parts } = buildDesign(design);
  const drawing = printed(await shopDrawingSet(design, { drawn: "Test", date: "12/24/2026", cover: COVER }));
  assert.ok(drawing.includes("棚板の脚"), "the shop drawing prints the plate's name");
  const saw = printed(await sawListPDF(sawList([{ design, parts }]), { title: "Names", subtitle: "", date: "12/24/2026", saw: "" }));
  assert.ok(saw.includes("テーブル"), "the saw cut list prints the tube's name");
});

test("E37: the CSV lists start with the UTF-8 mark, so Excel reads their names letter for letter", () => {
  const { parts } = buildDesign(design);
  for (const [name, csv] of [["ProNest", laserPack([{ design, parts }]).csv], ["cut list", cutListCSV(cutList(parts))], ["saw list", sawListCSV(sawList([{ design, parts }]))]] as const) {
    assert.ok(csv.startsWith("\uFEFF"), `the ${name} CSV starts with the UTF-8 mark`);
  }
});
