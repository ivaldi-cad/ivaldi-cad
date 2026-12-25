// Step 2.9g: a plate's or a member's faces are read from the part, a solid's from the modeller. Every different part of the
// conference table (notched and mitred steel, gussets, wood) is read both ways, and both give the same edges and corners.
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { tableConference } from "@gerarden-cad/core";
import { isSolid } from "@gerarden-cad/geom";
import { initKernel, openUp, replay } from "../src/index.ts";
import { facesOf, partFaces, type Skin } from "../src/faces.ts";
import { middle } from "./skin.ts";

before(() => initKernel());

/** Every corner and every edge, a round one by its centre and middle, in an order of their own. */
const places = (s: Skin): number[][] => [...s.corners.map((c) => [...c.at]), ...s.edges.map((e) => (e.round ? [...e.round.centre, ...(Math.hypot(...e.a.map((v, k) => v - e.b[k]!)) < 1e-6 ? [0, 0, 0] : middle(e))] : e.a.map((v, k) => (v + e.b[k]!) / 2)))];
const same = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((v, k) => Math.abs(v - b[k]!) < 1e-5);

test("read from the part or from the modeller, a part has the same faces, edges and corners", () => {
  const kinds = new Map(tableConference.build({ finish: "black-matte" }).parts.filter(isSolid).map((p) => [JSON.stringify({ ...p, id: "", name: "", where: "", place: "" }), p]));
  assert.ok(kinds.size >= 5, `${kinds.size} different parts`);
  assert.ok([...kinds.values()].some((p) => p.shape === "linear" && p.features.length), "one of them is notched");
  for (const p of kinds.values()) {
    const mine = partFaces(p), its = facesOf(replay(openUp(p)));
    assert.deepEqual([mine.faces.length, mine.edges.length, mine.corners.length, its.curves.length], [its.faces.length, its.edges.length, its.corners.length, 0], p.name);
    const left = places(its);
    for (const at of places(mine)) { const i = left.findIndex((q) => same(q, at)); assert.ok(i >= 0, `${p.name}: the modeller has nothing at ${at.join(", ")}`); left.splice(i, 1); }
  }
});
