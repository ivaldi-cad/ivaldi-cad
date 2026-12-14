// WORKLIST I3: a DXF outline read into a sketch.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkSketch, Refusal } from "@gerarden-cad/core";
import { dxfIn } from "../src/index.ts";

/** An R12-style DXF: header units then the entities, each entity as [type, ...group pairs]. */
const dxf = (units: number, ...ents: (string | number)[][]): string => {
  const g = (...x: (string | number)[]) => x.join("\n");
  return [g(0, "SECTION", 2, "HEADER", 9, "$INSUNITS", 70, units, 0, "ENDSEC", 0, "SECTION", 2, "ENTITIES"),
    ...ents.map((e) => g(0, ...e)), g(0, "ENDSEC", 0, "EOF")].join("\n") + "\n";
};
const LINE = (x0: number, y0: number, x1: number, y1: number) => ["LINE", 8, 0, 10, x0, 20, y0, 11, x1, 21, y1];

test("a closed outline of lines and an arc keeps its ends joined, in inches", () => {
  const text = dxf(1, LINE(0, 0, 4, 0), LINE(4, 0, 4, 2), LINE(4, 2, 1, 2), ["ARC", 8, 0, 10, 1, 20, 1, 40, 1, 50, 90, 51, 180], LINE(0, 1, 0, 0));
  const { sketch, skipped } = dxfIn(text, "Outline");
  checkSketch("Outline", sketch as never);
  assert.deepEqual(skipped, []);
  assert.equal(Object.keys(sketch.items).length, 5);
  // 5 corners and ends + the centre = 6 points, not 11: shared ends are one point.
  assert.equal(Object.keys(sketch.points).length, 6);
  assert.deepEqual(sketch.items.a1, { arc: ["p6", "p4", "p5"] });
  assert.deepEqual(sketch.points.p6, [1, 1]);
});

test("millimetres become inches; a circle gives its diameter", () => {
  const { sketch } = dxfIn(dxf(4, ["CIRCLE", 8, 0, 10, 25.4, 20, 50.8, 40, 12.7]), "Hole");
  assert.deepEqual(sketch.points.p1, [1, 2]);
  assert.deepEqual(sketch.items.o1, { circle: "p1", d: 1 });
});

test("a polyline with a bulge makes a counter-clockwise arc, and a clockwise bulge is turned round", () => {
  const poly = (b: number) => ["LWPOLYLINE", 8, 0, 90, 2, 70, 0, 10, 0, 20, 0, 42, b, 10, 2, 20, 0];
  const up = dxfIn(dxf(1, poly(1)), "Up").sketch; // a semicircle below the chord, centre (1, 0)
  assert.deepEqual(up.points.p3, [1, 0]);
  assert.deepEqual(up.items.a1, { arc: ["p3", "p1", "p2"] });
  const down = dxfIn(dxf(1, poly(-1)), "Down").sketch; // clockwise p1 to p2 is counter-clockwise p2 to p1
  const [, from, to] = (down.items.a1 as { arc: string[] }).arc as [string, string, string];
  assert.deepEqual([down.points[from!], down.points[to!]], [[2, 0], [0, 0]]);
});

test("closed polylines close; what is not read is named; nothing readable, or the wrong file, is refused", () => {
  const sq = ["LWPOLYLINE", 8, 0, 90, 4, 70, 1, 10, 0, 20, 0, 10, 2, 20, 0, 10, 2, 20, 2, 10, 0, 20, 2];
  const { sketch, skipped } = dxfIn(dxf(1, sq, ["SPLINE", 8, 0], ["SPLINE", 8, 0]), "Sq");
  assert.equal(Object.keys(sketch.items).length, 4);
  assert.deepEqual(skipped, ["SPLINE"]);
  assert.throws(() => dxfIn(dxf(1, ["SPLINE", 8, 0]), "S"), Refusal);
  assert.throws(() => dxfIn(dxf(3, LINE(0, 0, 1, 0)), "U"), /units/);
  assert.throws(() => dxfIn("AutoCAD Binary DXF\r\n\x1a\x00junk\n", "B"), Refusal);
});
