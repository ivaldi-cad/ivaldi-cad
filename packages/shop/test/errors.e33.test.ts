// Step 2.18, row E33: a bent part's flat pattern is stale or belongs to another part. Worked by hand for 16 ga (0.0598 in,
// inside radius 0.0598): K 0.44 takes 0.103932 in off each bend and K 0.4, the table designs use today, 0.107694. The screen's
// flat view is not tried; shop drawings of bent parts are refused (not built), and a design cannot yet change its bend row (3.2).
import { test } from "node:test";
import assert from "node:assert/strict";
import fusion from "../../core/src/bends-fusion.json" with { type: "json" };
import { buildDesign, cutList, flangePart, loadBendTable, SCHEMA, type SheetPart } from "@gerarden-cad/core";
import { cutListCSV } from "../src/lists.ts";
import { laserPack } from "../src/laser.ts";

const plate = (name: string, x: number, w: number, h: number) => ({ kind: "plate", name, stock: "sheet 16ga", plane: "top", at: [x, 0, 1], w, h });
const lip = (name: string, height: number) => ({ kind: "flange", name: `${name} lip`, plate: name, edge: "bottom", height, angle: 90, way: "up" });
const build = (bigHeight: number) => buildDesign({ schema: SCHEMA, customer: "Shop Stock", job: "Bend", item: "Two", version: "v1", qty: 2, template: "blank@1", params: {}, overrides: [],
  drawn: [plate("Big", 0, 12, 6), lip("Big", bigHeight), plate("Small", 20, 10, 5), lip("Small", 1.5)] });
const near = (got: number, want: number, what: string) => assert.ok(Math.abs(got - want) < 1e-5, `${what}: ${got}, not ${want}`);
const extents = (dxf: string) => {
  const at = (name: string) => new RegExp(`\\$${name}\\r?\\n10\\r?\\n([-\\d.]+)\\r?\\n20\\r?\\n([-\\d.]+)`).exec(dxf)!.slice(1).map(Number);
  const [x0, y0] = at("EXTMIN"), [x1, y1] = at("EXTMAX");
  return [x1! - x0!, y1! - y0!];
};

test("Part of E33: two bent parts of two sizes, two of each, show their own flat in the model, the laser DXF and both lists, a 3 in flange makes a flat exactly 1 in longer than a 2 in one, and a changed bend row moves every flat (not the screen's flat view or drawings)", () => {
  for (const big of [2, 3]) {
    const { parts, design } = build(big);
    const pack = laserPack([{ design, parts }]), cut = cutListCSV(cutList(parts)).split("\r\n");
    const flats: [string, number, number][] = [["Big", 12, 6 + big - 0.107694], ["Small", 10, 5 + 1.5 - 0.107694]];
    assert.equal(pack.files.length, 2, "one laser file each");
    for (const [name, w, h] of flats) {
      const flat = (parts.find((p) => p.where === name) as SheetPart).sheetMetal!.flat;
      near(flat.w, w, `${name} width`);
      near(flat.h, h, `${name} length with a ${big} in flange on Big`);
      const file = pack.files.find((f) => f.name.startsWith(`${name} `))!;
      assert.equal(file.name, `${name} ${w} x ${h.toFixed(4)} - 16ga - QTY 2.dxf`);
      const [x, y] = extents(file.text);
      near(x!, w, `${name} DXF width`);
      near(y!, h, `${name} DXF length`);
      assert.ok(cut.some((l) => l.startsWith(`Laser,1,16 ga,${w} x `) && l.includes(`[${h.toFixed(4)}]`) && l.endsWith(`${name} (bent)`)), `${name} on the cut list, ${w} by ${h.toFixed(4)}`);
      assert.ok(pack.csv.includes(`\r\n${name},${file.name},2,`) && pack.csv.includes(`,${h.toFixed(3)},${w.toFixed(3)}\r\n`), `${name} on the ProNest list`);
    }
  }
  // The same parts with a row of K 0.44 instead of K 0.4: the row's own number, 7.896068, and the small one with it.
  const { parts } = buildDesign({ schema: SCHEMA, customer: "Shop Stock", job: "Bend", item: "Two", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [plate("Big", 0, 12, 6), plate("Small", 20, 10, 5)] });
  for (const [i, height, want] of [[0, 2, 7.896068], [1, 1.5, 6.396068]] as const) {
    const bent = flangePart(parts[i]!, [{ edge: "bottom", way: "up", angle: 90, height }], loadBendTable(fusion));
    near(bent.sheetMetal!.flat.h, want, `${parts[i]!.name} with the other row`);
  }
});
