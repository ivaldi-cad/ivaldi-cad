// D7: a bent part is listed at its flat size and weighed by its flat's steel (16 ga, hand-worked).
import { test } from "node:test";
import assert from "node:assert/strict";
import bends from "../src/bends.json" with { type: "json" };
import { bendRow, bentList, flatPattern, loadBendTable, sheetGeom, type Flange } from "../src/index.ts";

const row = bendRow(loadBendTable(bends), "steel", 0.0598);
const flat = (f: Flange[]) => flatPattern(sheetGeom(row, { w: 12, h: 6 }, f));
const tray = [{ edge: "bottom", height: 2, angle: 90, way: "up" } as Flange];
const GROW = 2 - 0.107694;

test("D7: two equal bent parts are one line at the flat size, weighed by flat area x t x density", () => {
  const { lines, weightLb } = bentList([
    { id: "a", stock: "sheet 16ga", flat: flat(tray), where: "tray" },
    { id: "b", stock: "sheet 16ga", flat: flat(tray), where: "tray" },
  ]);
  assert.equal(lines.length, 1);
  assert.equal(lines[0]!.qty, 2);
  assert.equal(lines[0]!.bends, 1);
  assert.ok(Math.abs(lines[0]!.h - (6 + GROW)) < 1e-4);
  assert.ok(Math.abs(weightLb - 2 * 12 * (6 + GROW) * 0.0598 * 0.2836) < 0.02, String(weightLb)); // steel 0.2836 lb/in3
});

test("D7: a bend that differs in way makes a second line, and non-sheet stock is refused", () => {
  const down = flat([{ ...tray[0]!, way: "down" }]);
  const { lines } = bentList([{ id: "a", stock: "sheet 16ga", flat: flat(tray), where: "t" }, { id: "b", stock: "sheet 16ga", flat: down, where: "t" }]);
  assert.equal(lines.length, 2);
  assert.throws(() => bentList([{ id: "c", stock: "tube 2x2 16ga", flat: flat(tray), where: "t" }]), /not solid sheet stock/);
  assert.throws(() => bentList([{ id: "m", stock: "mesh #9 1/8", flat: flat(tray), where: "t" }]), /not solid sheet stock/);
});

test("D7: the same flat size with different reliefs or bend lengths is two lines", () => {
  const part = (n: number) => ({ id: `p${n}`, stock: "sheet 16ga", where: "t", flat: flat([{ ...tray[0]!, from: n, to: n }]) });
  assert.equal(bentList([part(1), part(2)]).lines.length, 2);
  assert.equal(bentList([part(1), part(1)]).lines.length, 1);
});
