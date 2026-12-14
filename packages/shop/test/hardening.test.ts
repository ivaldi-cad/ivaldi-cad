// QA 2026-12-09: H3 (a line break in a name must never reach a laser file as
// DXF code) and M7 (a cell must never run as a spreadsheet formula).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildDesign } from "@gerarden-cad/core";
import { csv, dxfText, laserPack, profile } from "@gerarden-cad/shop";
import { csvCell } from "../src/csvcell.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const KING = JSON.parse(fs.readFileSync(path.join(ROOT, "goldens/beds/codey-king-v1r2.design.json"), "utf8"));

test("H3: a DXF comment with line breaks stays one 999 line, and the file keeps only its own entities", () => {
  const { parts } = buildDesign(KING);
  const plate = parts.find((p) => p.shape === "sheet" && p.process === "laser")!;
  const hostile = "Mallory\r\n0\r\nSECTION\r\n2\r\nENTITIES\r\n0\r\nCIRCLE\r\n8\r\n0\r\n10\r\n0\r\n20\r\n0\r\n40\r\n0.25\r\n0\r\nENDSEC\r\n0\r\nEOF";
  const good = dxfText(profile(plate as never), "Ivaldi CAD. Test.");
  const bad = dxfText(profile(plate as never), hostile);
  const lines = (t: string) => t.split(/\r?\n/);
  assert.equal(lines(bad).length, lines(good).length, "the comment adds no lines");
  assert.equal(lines(bad).filter((l) => l === "EOF").length, 1);
  assert.equal(lines(bad).filter((l) => l === "ENTITIES").length, 1);
  assert.ok(!/[\r\n]/.test(lines(bad)[1]!), "the comment is one line");
});

test("H3: the laser pack names Ivaldi CAD and writes one comment line even if a name got past the design check", () => {
  const { parts, design } = buildDesign(KING);
  const pack = laserPack([{ design: { ...design, customer: "A\r\nB" }, parts }]);
  for (const f of pack.files) {
    const [code, comment, next] = f.text.split(/\r?\n/);
    assert.equal(code, "999");
    assert.match(comment!, /^Ivaldi CAD\. A B, /);
    assert.equal(next, "0");
  }
});

test("M7: a text starting = + - @, a tab or a carriage return is not a formula; numbers stay numbers", () => {
  assert.equal(csvCell("=cmd|' /C calc'!A0"), "'=cmd|' /C calc'!A0");
  assert.equal(csvCell("+1"), "'+1");
  assert.equal(csvCell("-2+3"), "'-2+3");
  assert.equal(csvCell("@SUM(A1)"), "'@SUM(A1)");
  assert.equal(csvCell("\tx"), "'\tx");
  assert.equal(csvCell("=a,b"), `"'=a,b"`);
  assert.equal(csvCell(-1.5), "-1.5");
  assert.equal(csvCell("Codey Gerarden"), "Codey Gerarden");
  assert.equal(csv([["=x", 2]]), "'=x,2\r\n");
  const pack = laserPack([{ design: { ...buildDesign(KING).design, customer: "=HYPERLINK(1)" }, parts: buildDesign(KING).parts }]);
  assert.ok(!/(^|,)=/m.test(pack.csv), "no ProNest cell starts with =");
});
