// Interference and the connection graph on the four beds, and proof that
// both checks catch a fault: parts are moved on purpose and must be caught.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { bedPlatform, buildDesign, type Part } from "@gerarden-cad/core";
import { analyse, boxPoly, contact, overlap, planesOf, OVERLAP_IN3, PENETRATION_IN, TOUCH_IN, type Piece } from "../src/index.ts";

const GOLDENS = path.resolve(import.meta.dirname, "../../../goldens/beds");
const picket = (f: string) => () => buildDesign(JSON.parse(fs.readFileSync(path.join(GOLDENS, f), "utf8"))).parts;
const BEDS: [string, () => Part[]][] = [
  ["picket king (Codey v1 r2)", picket("codey-king-v1r2.design.json")],
  ["picket queen (Codey v1 r2)", picket("codey-queen-v1r2.design.json")],
  ["platform king", () => bedPlatform.build({ size: "king", finish: "black-matte" }).parts],
  ["platform queen", () => bedPlatform.build({ size: "queen", finish: "gold-satin" }).parts],
];

const piece = (b: number[]): Piece => { const poly = boxPoly(b); return { poly, planes: planesOf(poly) }; };

/** Moves the part with this role; returns the parts and the moved part's id. */
function moved(parts: Part[], role: string, by: [number, number, number]): { parts: Part[]; id: string } {
  const p = parts.find((x) => x.role === role);
  assert.ok(p && p.shape !== "item", `no part with role ${role}`);
  const o = p.place.o;
  p.place = { ...p.place, o: [o[0] + by[0], o[1] + by[1], o[2] + by[2]] };
  return { parts, id: p.id };
}

test("limits are the brief's numbers (HANDOFF 4.3)", () => {
  assert.equal(OVERLAP_IN3, 0.001);
  assert.equal(PENETRATION_IN, 0.002);
  assert.equal(TOUCH_IN, 0.002);
});

test("overlap of two boxes is exact; touching boxes share nothing; a box on a box bears", () => {
  const a = piece([0, 2, 0, 2, 0, 2]);
  const o = overlap(a, piece([1.5, 3, 0.5, 1, 0, 2]));
  assert.ok(Math.abs(o.volume - 0.5 * 0.5 * 2) < 1e-12);
  assert.ok(Math.abs(o.depth - 0.5) < 1e-12);
  assert.deepEqual(overlap(a, piece([2, 3, 0, 2, 0, 2])), { volume: 0, depth: 0 });
  assert.equal(contact(a, piece([2, 3, 0, 2, 0, 2])), "touch");
  assert.equal(contact(piece([0, 2, 0, 2, 2, 3]), a), "bears");
  assert.equal(contact(a, piece([2.01, 3, 0, 2, 0, 2])), "none");
});

for (const [name, parts] of BEDS) {
  test(`${name}: no two parts overlap, and nothing floats`, () => {
    const ps = parts();
    const r = analyse(ps);
    const nm = (id: string) => ps.find((p) => p.id === id)!.name;
    assert.deepEqual(r.clashes.map((c) => `${nm(c.a)} x ${nm(c.b)}: ${c.volume} in3, ${c.depth}"`), []);
    assert.equal(r.islands.length, 1, `islands: ${r.islands.slice(1).map((i) => i.map(nm).join(" | ")).join(" / ")}`);
    assert.ok(r.joints.length > ps.length, "every part touches at least one other");
  });
}

test("caught: a leg moved 0.05 into the rails", () => {
  const m = moved(BEDS[2]![1](), "headboard.leg.L", [0.05, 0, 0]);
  const r = analyse(m.parts);
  assert.ok(r.clashes.length >= 3);
  assert.ok(r.clashes.every((c) => c.a === m.id || c.b === m.id));
  assert.ok(r.clashes.some((c) => Math.abs(c.depth - 0.05) < 1e-9));
});

test("caught: a walnut panel pushed 0.01 into its angle flange", () => {
  const m = moved(BEDS[2]![1](), "headboard.panel.L", [0, 0.01, 0]);
  const r = analyse(m.parts);
  assert.equal(r.clashes.filter((c) => c.b === m.id || c.a === m.id).length, 4);
});

test("caught: a slat lifted 1/2 off its ledgers floats, though its ends still touch the side rails", () => {
  const m = moved(BEDS[2]![1](), "slat.1", [0, 0, 0.5]);
  const r = analyse(m.parts);
  assert.equal(r.clashes.length, 0);
  assert.deepEqual(r.islands.slice(1), [[m.id]]);
});

test("caught: a picket moved 3 out behind its headboard floats", () => {
  const m = moved(BEDS[0]![1](), "headboard.picket.1", [0, -3, 0]);
  const r = analyse(m.parts);
  assert.deepEqual(r.islands.slice(1), [[m.id]]);
});

test("not caught: a 0.001 shift that only touches, within the 0.002 touch band, along a face", () => {
  const r = analyse(moved(BEDS[2]![1](), "side-rail.L", [0, 0, 0.001]).parts);
  assert.equal(r.clashes.length, 0);
  assert.equal(r.islands.length, 1);
});
