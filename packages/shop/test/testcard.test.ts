// D6: the test bend card and its strips.
import { test } from "node:test";
import assert from "node:assert/strict";
import bends from "../../core/src/bends.json" with { type: "json" };
import { bendRow, calibrateFromTestBend, loadBendTable } from "@gerarden-cad/core";
import { STRIP_LENGTH, testBendCard } from "../src/testcard.ts";

const table = loadBendTable(bends);

test("one strip and one DXF per row, each with its bend line across the middle on layer BEND", async () => {
  const card = await testBendCard(table);
  assert.equal(card.strips.length, table.rows.length);
  const s = card.strips[0]!; // steel 16 ga: deduction 0.107694, so each leg (6 + 0.107694) / 2
  assert.ok(Math.abs(s.predictedLeg - 3.053847) < 1e-5);
  assert.match(s.dxfName, /^Test bend steel 0\.0598 - 6 x 2 - QTY 1\.dxf$/);
  const lines = s.dxf.split("\r\n");
  const i = lines.indexOf("BEND");
  assert.ok(i > 0 && lines[i - 2] === "LINE" && Number(lines[i + 2]) === 0 && Number(lines[i + 8]) === 0, "bend line at x 0, the middle of the centred strip");
  assert.ok(s.dxf.includes("not calibrated"));
  assert.equal(STRIP_LENGTH, 6);
});

test("the card is a PDF, and a second page opens after six rows", async () => {
  const card = await testBendCard(table);
  assert.equal(new TextDecoder().decode(card.pdf.slice(0, 5)), "%PDF-");
  const pages = (new TextDecoder("latin1").decode(card.pdf).match(/\/Type \/Page\b/g) ?? []).length;
  assert.equal(pages, Math.ceil(table.rows.length / 6));
});

test("a row worked from a test bend is not labelled published, and a published row beside it still is", async () => {
  const r0 = bendRow(table, "steel", 0.0598);
  const cal = calibrateFromTestBend(r0, { flat: 6, legA: 3.05, legB: 3.05 }, "2026-12-18");
  const card = await testBendCard(table, [cal, bendRow(table, "steel", 0.0747)]);
  assert.ok(card.strips[0]!.dxf.includes("calibrated from a test bend") && !card.strips[0]!.dxf.includes("not calibrated"));
  assert.ok(card.strips[1]!.dxf.includes("not calibrated"));
});
