// Step 2.48, found by the Tester: equal parts are one line on every list, wherever they stand. A size is read off the model, where
// the place of a part adds last digits of its own (12.004999999999995 and 12.005000000000003), and on the half of a rounding step
// those split four equal drawer boxes into three at 12 and one at 12.01, and cut equal rails a sixteenth apart.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDesign, cutList, parseInches, SCHEMA, type CutList, type Part } from "../src/index.ts";

const build = (params: object) => buildDesign({ schema: SCHEMA, customer: "House", job: "Lists", item: "Equal parts", version: "v1", qty: 1, template: "case.console@1", params, overrides: [] });
const CASE = { D: 24, H: 36, back: "open", side_panels: "wood" };
const to7 = (x: number) => Number(x.toFixed(7));
/** A case with one bay and a row of drawers over it whose boxes are `box` wide: 1/8 slide plates and 13/32 between them, 2 in stiles. */
const row = (box: number, drawers: number, fill = "wood") => { const w = to7((box + 0.65625) * drawers + 2 * (drawers - 1)); return { ...CASE, W: to7(w + 10), bays: [{ w }], drawer_row: { face: 6.5, drawers, fill } }; };
/** Two equal bays behind one of an odd width, so nothing in them stands on a round number. */
const pair = (first: number, bay: { w: number }, H = 36) => ({ ...CASE, H, W: to7(first + 2 * bay.w + 14), dividers: true, bays: [{ w: first }, bay, bay] });
/** The halves of the steps sizes are rounded by: a hundredth on an order, a sixteenth on a cut, the last place of a decimal, the lists' own 1e-5. */
const HALVES = [0.005, 1 / 32, 0.00005, 0.000005];

const sizeOf = (p: Part) => p.shape === "linear" || p.shape === "board" ? [p.length] : p.shape !== "item" ? [p.w, p.h]
  : [0, 2, 4].map((i) => Math.max(...(p.bodies ?? []).map((b) => b.box[i + 1]!)) - Math.min(...(p.bodies ?? []).map((b) => b.box[i]!)));
/** Two lines of one list that say the same of parts of one size. */
function split(parts: Part[], cut: CutList): string[] {
  const part = new Map(parts.map((p) => [p.id, p])), found: string[] = [];
  for (const [list, lines] of Object.entries(cut)) if (Array.isArray(lines)) lines.forEach((a, i) => lines.slice(i + 1).forEach((b) => {
    const [p, q] = [part.get(a.ids[0])!, part.get(b.ids[0])!], [s, t] = [sizeOf(p), sizeOf(q)];
    if (p.stock === q.stock && a.where === b.where && a.cut === b.cut && a.holes === b.holes && Number.isFinite(s[0]) && s.every((x, k) => Math.abs(x - t[k]!) < 1e-6)) found.push(`${list}: ${a.lengthText ?? a.sizeText ?? a.size ?? a.item} and ${b.lengthText ?? b.sizeText ?? b.size ?? b.item}`);
  }));
  return found;
}

test("four equal drawer boxes of 12.005 are one line on the order, and the note says the same", () => {
  const { parts, notes } = build({ W: 66.645, D: 24, H: 36, back: "open", side_panels: "wood", bays: [{ w: 56.645 }], drawer_row: { face: 6.5, drawers: 4 } });
  assert.deepEqual(cutList(parts).drawerBoxes.map((l) => l.line), ["(x4) 12.01w x 18d x 5h"]);
  assert.match(notes.find((n) => n.startsWith("A drawer row"))!, /box 12 \[12\.005\] wide \(ordered as 12\.01\), 18" deep/);
});

test("equal boxes on the half of any rounding step are one line, over a sweep of widths, heights and drawer counts", () => {
  let n = 0;
  for (const drawers of [1, 2, 3, 4, 5, 6, 7, 8]) for (let k = 0; k < 40; k++) for (const half of HALVES) {
    const params = row(8 + k * 0.17 + half, drawers), { parts, notes } = build(params), lines = cutList(parts).drawerBoxes;
    assert.deepEqual(lines.map((l) => l.qty), [drawers], `${JSON.stringify(params)}: ${lines.map((l) => l.line).join(", ")}`);
    const note = notes.find((x) => x.startsWith("A drawer row"))!, said = note.match(/box ([\d-]+(?:\/\d+)?)(?: \[([\d.]+)\])? wide(?: \(ordered as ([\d.]+)\))?/)!;
    assert.equal(lines[0]!.size.split("w")[0], said[3] ?? said[2] ?? String(parseInches(said[1]!)), note);
    n++;
  }
  // The height: four equal faces, one over the other.
  for (let k = 0; k < 40; k++) for (const half of HALVES) {
    const f = to7(6.5 + k * 0.03 + half), lines = cutList(build(pair(14.1, { w: to7(17 + half), drawers: { faces: [f, f, f, f] } } as { w: number }, to7(4 * f + 7.5))).parts).drawerBoxes;
    assert.deepEqual(lines.map((l) => l.qty), [8], `${f}: ${lines.map((l) => l.line).join(", ")}`);
    n++;
  }
  assert.equal(n, 1440);
});

test("equal steel, straps, laser parts, mesh, wood and glass in different places are one line too", () => {
  const seen = new Set<string>();
  const check = (params: object) => { const { parts } = build(params), cut = cutList(parts); assert.deepEqual(split(parts, cut), [], JSON.stringify(params)); for (const [k, l] of Object.entries(cut)) if (Array.isArray(l) && l.length) seen.add(k); };
  for (let k = 0; k < 20; k++) for (const half of HALVES) {
    const w = to7(Math.floor((14 + k * 0.31) * 16) / 16 + half), f = to7(6.5 + (k % 7) / 8 + half);
    for (const first of [14.1, 15.37]) {
      for (const fill of ["wood", "hrpo"]) check(pair(first, { w, drawers: { faces: [f, f, f, f], fill } } as { w: number }, to7(4 * f + 7.5)));
      for (const fill of ["glass", "mesh"]) check(pair(first, { w, shelves: [15.5598], door: { hinge: "L", boxes: [{ fill, h: 28 }] } } as { w: number }));
    }
    check(row(w, 4, "hrpo"));
    check(row(to7(w - 0.65625), 4, "hrpo"));
  }
  assert.deepEqual([...seen].sort(), ["drawerBoxes", "hardware", "laser", "mesh", "slidePlates", "steel", "straps", "wood"]);
});
