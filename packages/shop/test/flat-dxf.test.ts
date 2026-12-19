// F4 and D4: bend lines on the laser DXF, and the note that says the numbers are published, not calibrated.
import { test } from "node:test";
import assert from "node:assert/strict";
import bends from "../../core/src/bends.json" with { type: "json" };
import { bendNote, bendRow, buildDesign, flangePart, flatPattern, loadBendTable, SCHEMA, sheetGeom, sweep, type Flange } from "@gerarden-cad/core";
import { dxfText, flatProfile, type P2 } from "../src/dxf.ts";
import { laserPack } from "../src/laser.ts";
import { glb } from "../src/glb.ts";
import { stl } from "../src/stl.ts";
import { looseEnds } from "./dxf-read.ts";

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

for (const { name, w, h, flanges, lines, arcs } of [
  {
    name: "rectangular bend reliefs", w: 12, h: 6, lines: 14, arcs: 0,
    flanges: [{ edge: "bottom", height: 2, angle: 90, way: "up", from: 1, to: 1 }],
  },
  {
    name: "round corner relief on a turned flat", w: 6, h: 12, lines: 8, arcs: 1,
    flanges: [
      { edge: "bottom", height: 2, angle: 90, way: "up" },
      { edge: "right", height: 2, angle: 110, way: "down" },
    ],
  },
] satisfies { name: string; w: number; h: number; lines: number; arcs: number; flanges: Flange[] }[]) {
  test(`laser DXF preserves the computed ${name} in inches`, () => {
    const { design, parts: [base] } = buildDesign({
      schema: SCHEMA, template: "blank@1", customer: "Synthetic", job: "DXF fidelity", item: "Plate", version: "v1",
      qty: 1, params: {}, overrides: [],
      drawn: [{ kind: "plate", name: "Plate", stock: "sheet 16ga", plane: "top", at: [0, 0, row.t], w, h }],
    });
    const part = flangePart(base!, flanges, table);
    const flat = part.sheetMetal!.flat;
    const { files } = laserPack([{ design, parts: [part] }]);
    assert.equal(files.length, 1);
    const txt = files[0]!.text;
    assert.match(txt, /^999\r\nIvaldi CAD\. Synthetic, DXF fidelity\./);
    assert.match(txt, /\r\n9\r\n\$ACADVER\r\n1\r\nAC1009\r\n9\r\n\$INSUNITS\r\n70\r\n1\r\n/);

    // Read the stored group pairs directly so a polyline cannot be expanded into passing LINEs and ARCs.
    const records = txt.split("0\r\nSECTION\r\n2\r\nENTITIES\r\n")[1]!
      .split("0\r\nENDSEC\r\n")[0]!.trimEnd().split("\r\n");
    const read: { type: string; groups: Map<string, string> }[] = [];
    for (let i = 0; i < records.length; i += 2) {
      const [code, value] = [records[i]!, records[i + 1]!];
      if (code === "0") read.push({ type: value, groups: new Map() });
      else read.at(-1)!.groups.set(code, value);
    }
    const cut = read.filter(({ groups }) => groups.get("8") === "0");
    const bend = read.filter(({ groups }) => groups.get("8") === "BEND");
    assert.equal(read.length, lines + arcs + 2 * flanges.length);
    assert.deepEqual(cut.map(({ type }) => type).sort(), [
      ...Array<string>(arcs).fill("ARC"), ...Array<string>(lines).fill("LINE"),
    ]);
    assert.deepEqual(looseEnds(txt, "0"), []);

    const map = ([x, y]: P2): P2 => h > w ? [flat.h / 2 - y, x - flat.w / 2] : [x - flat.w / 2, y - flat.h / 2];
    // The writer rounds coordinates and angles to six decimal places.
    const near = (actual: number, expected: number) =>
      assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} vs ${expected}`);
    const point = (actual: P2, expected: P2) => {
      near(actual[0], expected[0]);
      near(actual[1], expected[1]);
    };
    const xy = (groups: Map<string, string>, x: string, y: string): P2 => [Number(groups.get(x)), Number(groups.get(y))];
    assert.equal(cut.length, flat.outline.outer.length);
    flat.outline.outer.forEach((seg, i) => {
      const { type, groups } = cut[i]!;
      assert.equal(type, seg.kind.toUpperCase());
      const origin = xy(groups, "10", "20");
      if (seg.kind === "line") {
        point(origin, map(seg.a));
        point(xy(groups, "11", "21"), map(seg.b));
      } else {
        point(origin, map(seg.c));
        const radius = Number(groups.get("40"));
        near(radius, Math.hypot(seg.a[0] - seg.c[0], seg.a[1] - seg.c[1]));
        const [start, end] = [Number(groups.get("50")), Number(groups.get("51"))];
        const at = (degrees: number): P2 => {
          const angle = degrees * Math.PI / 180;
          return [origin[0] + radius * Math.cos(angle), origin[1] + radius * Math.sin(angle)];
        };
        point(at(start), map(seg.ccw ? seg.a : seg.b));
        point(at(end), map(seg.ccw ? seg.b : seg.a));
        near((end - start + 360) % 360, Math.abs(sweep(seg)) * 180 / Math.PI);
      }
    });
    assert.equal(bend.length, 2 * flat.bends.length);
    flat.bends.forEach((mark, i) => {
      const [line, label] = bend.slice(2 * i, 2 * i + 2);
      assert.equal(line!.type, "LINE");
      point(xy(line!.groups, "10", "20"), map(mark.a));
      point(xy(line!.groups, "11", "21"), map(mark.b));
      assert.equal(label!.type, "TEXT");
      assert.equal(label!.groups.get("1"), `${mark.way.toUpperCase()} ${mark.angle}`);
    });
  });
}

test("the laser pack groups identical bent parts and refuses conflicting bend instructions or provenance", () => {
  const { design, parts: [base] } = buildDesign({ schema: SCHEMA, template: "blank@1", customer: "Test", job: "Bends", item: "Tray", version: "v1", qty: 1, params: {}, overrides: [],
    drawn: [{ kind: "plate", name: "Tray", stock: "sheet 16ga", plane: "top", at: [0, 0, row.t], w: 12, h: 6 }] });
  const bottom = { edge: "bottom", height: 2, angle: 90, way: "up" } as const;
  const make = (part: ReturnType<typeof flangePart>, qty = 1) => ({ design, parts: [part], qty });
  const up = flangePart(base!, [bottom], table);
  const down = flangePart(base!, [{ ...bottom, way: "down" }], table);
  const source = flangePart(base!, [bottom], { ...table, name: "Synthetic alternative table" });
  const back = { edge: "top", height: 1, angle: 45, way: "down" } as const;
  const [file] = laserPack([make(up), make(up)]).files;
  assert.equal(file!.qty, 2);
  assert.match(file!.text, /\r\nUP 90\r\n/);
  assert.throws(() => laserPack([make(up, 2), make(down)]), /Two different laser parts/);
  assert.throws(() => laserPack([make(up), make(source)]), /Two different laser parts/);
  assert.equal(laserPack([make(flangePart(base!, [bottom, back], table)), make(flangePart(base!, [back, bottom], table))]).files[0]!.qty, 2);
  assert.throws(() => glb([up], "Tray"), /Folded geometry/);
  assert.throws(() => stl([up], "Tray"), /Folded geometry/);
});
