import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import PDFDocument from "pdfkit";

const ROOT = path.resolve(import.meta.dirname, "../../..");

// The title block squeezes long text sideways (the PDF Tz operator); the picture tool showed it at full width,
// so the title and the weight looked as if they ran over the next field (proofs 1, 2 and 4 sheet, 11 Dec).
test("pdf_svg draws text squeezed sideways at its squeeze, and text after it at full width", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pdf-svg-"));
  const pdf = path.join(dir, "squeeze.pdf"), svg = path.join(dir, "squeeze.svg");
  const doc = new PDFDocument({ size: [300, 200], margin: 0 });
  const done = new Promise((ok) => doc.pipe(fs.createWriteStream(pdf)).on("finish", ok));
  const squeezed: PDFKit.Mixins.TextOptions & { horizontalScaling: number } = { lineBreak: false, horizontalScaling: 80 };
  doc.font("Helvetica").fontSize(12).text("Squeezed title", 10, 20, squeezed);
  doc.text("Plain weight", 10, 60, { lineBreak: false });
  doc.end();
  await done;
  const r = spawnSync("python", [path.join(ROOT, "tools/pdf_svg.py"), pdf, "0", svg], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const texts = fs.readFileSync(svg, "utf8").match(/<text[^>]*>[^<]*<\/text>/g) ?? [];
  const of = (s: string) => texts.find((t) => t.includes(`>${s}<`)) ?? "";
  assert.match(of("Squeezed title"), /scale\(0\.8000 1\)/);
  assert.ok(of("Plain weight") && !/scale\(/.test(of("Plain weight")), of("Plain weight"));
  fs.rmSync(dir, { recursive: true, force: true });
});
