// F4 and D4: bend lines on the laser DXF, and the note that says the numbers are published, not calibrated.
import { test } from "node:test";
import assert from "node:assert/strict";
import bends from "../../core/src/bends.json" with { type: "json" };
import { bendNote, bendRow, flatPattern, loadBendTable, sheetGeom } from "@gerarden-cad/core";
import { dxfText, flatProfile } from "../src/dxf.ts";

const table = loadBendTable(bends);
const row = bendRow(table, "steel", 0.0598);
const flat = (flanges: Parameters<typeof sheetGeom>[2]) => flatPattern(sheetGeom(row, { w: 12, h: 6 }, flanges));
const entities = (txt: string, layer: string) => txt.split("\r\n").reduce<string[]>((acc, v, i, a) => { if (a[i - 1] === "8" && v === layer) acc.push(a[i - 2]!); return acc; }, []);

test("bend lines go on layer BEND with UP or DOWN and the angle, never on the cut layer", () => {
  const f = flat([{ edge: "bottom", height: 2, angle: 90, way: "up" }, { edge: "top", height: 1, angle: 45, way: "down" }]);
  const txt = dxfText(flatProfile(f, bendNote(table)), "test");
  assert.match(txt, /999\r\ntest .*not calibrated/); // every flat DXF carries the note
  assert.deepEqual(entities(txt, "BEND").sort(), ["LINE", "LINE", "TEXT", "TEXT"]);
  assert.ok(txt.includes("\r\nUP 90\r\n") && txt.includes("\r\nDOWN 45\r\n"));
  const cut = entities(txt, "0");
  assert.ok(cut.length >= 6 && !cut.includes("TEXT"));
});

test("a tall flat is turned with its bend lines, so each line stays on its bend", () => {
  const f = flat([{ edge: "left", height: 2, angle: 90, way: "up" }]); // 12 x 6 plate, flange on a short side: flat is wide, not tall
  const tall = flatPattern(sheetGeom(row, { w: 6, h: 12 }, [{ edge: "left", height: 2, angle: 90, way: "up" }]));
  const pr = flatProfile(tall, bendNote(table));
  assert.equal(pr.plate!.turned, true);
  const m = pr.marks![0]!;
  assert.ok(Math.abs(m.a[0] - m.b[0]) > 11 || Math.abs(m.a[1] - m.b[1]) > 11, "the line runs the long way");
  assert.ok(f.bends.length === 1);
});

test("the bend note says published numbers, not calibrated, and a calibrated row says so", () => {
  assert.match(bendNote(table), /published numbers, not calibrated/);
  assert.match(bendNote(table, true), /calibrated from a test bend/);
});
