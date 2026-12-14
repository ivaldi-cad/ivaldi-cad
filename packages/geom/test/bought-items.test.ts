// Bought items with a body (glass, drawer boxes, hinges, handles, catch magnets) take part in the
// overlap check and in R68 (QA 2026-12-09, M17): a drawer box pushed into a divider fails, a bought
// body standing in a drawer's path fails its travel, and the consoles as built still pass.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { caseGoods, type Box, type ItemPart, type Part } from "@gerarden-cad/core";
import { analyse, failed, runChecks, type Check } from "../src/index.ts";

const T = "case.console@1";
const CLIENT_D = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../../goldens/consoles/client-d-v3r7.case.json"), "utf8")).params;
const MIXED = { W: 57, D: 20, H: 30, bays: [{ w: 14.5, door: { hinge: "L" } }, { w: 14, drawers: { faces: [6.5, 7, 9.5] } }, { w: 14.5, door: { hinge: "R" } }], side_panels: "wood", back: "closed", dividers: true };
const GLASS = { W: 36, D: 18, H: 36, bays: [{ w: 26, door: { hinge: "L", boxes: [{ fill: "glass", h: 28 }] } }], side_panels: "mesh", back: "closed" };
const find = (cs: Check[], rule: string, name: RegExp) => { const c = cs.find((x) => x.rule === rule && name.test(x.name)); assert.ok(c, `${rule} ${name}`); return c; };
const item = (ps: Part[], role: string) => { const p = ps.find((x) => x.role === role); assert.ok(p && p.shape === "item", role); return p as ItemPart; };
const shift = (b: Box, d: [number, number, number]): Box => [b[0] + d[0], b[1] + d[0], b[2] + d[1], b[3] + d[1], b[4] + d[2], b[5] + d[2]];
const OVERLAP = /^No two parts overlap/;

test("a drawer box pushed sideways into the divider beside it fails the overlap check, naming both", () => {
  const ps = caseGoods.build(MIXED).parts;
  const box = item(ps, "drawer.2-2.box");
  box.bodies = box.bodies!.map((b) => ({ ...b, box: shift(b.box, [-1.5, 0, 0]) }));
  const c = find(runChecks(ps, { template: T }), "4.3", OVERLAP);
  assert.equal(c.state, "FAIL");
  assert.ok(c.parts!.some((x) => /Drawer box .* x 16ga Divider|16ga Divider .* x Drawer box/.test(x)), c.parts!.join("\n"));
});

test("glass pushed sideways into its door's angle box fails the overlap check", () => {
  const ps = caseGoods.build(GLASS).parts;
  const glass = ps.find((p) => p.shape === "item" && p.role.endsWith(".glass")) as ItemPart;
  glass.bodies = glass.bodies!.map((b) => ({ ...b, box: shift(b.box, [0.5, 0, 0]) }));
  assert.equal(find(runChecks(ps, { template: T }), "4.3", OVERLAP).state, "FAIL");
});

test("R68: a bought body that stays put (another drawer's handle) in a drawer's path fails its travel", () => {
  const ps = caseGoods.build(MIXED).parts;
  // The top drawer's handle moved down in front of the middle drawer's face: the middle drawer runs into it.
  const h = item(ps, "drawer.2-1.handle");
  const top = ps.find((p) => p.role === "drawer.2-1.face.frame.bottom")!, mid = ps.find((p) => p.role === "drawer.2-2.face.frame.bottom")!;
  assert.ok(top.shape === "linear" && mid.shape === "linear");
  const dz = mid.place.o[2] - top.place.o[2] + 2;
  h.role = "stray.handle";
  h.bodies = h.bodies!.map((b) => ({ ...b, box: shift(b.box, [0, 0, dz]) }));
  const c = runChecks(ps, { template: T }).find((x) => x.rule === "R68")!;
  assert.equal(c.state, "FAIL");
  assert.ok(c.parts!.some((x) => /^Drawer Mid .* into Stainless Handle - Drawer Top - (post|bar)/.test(x)), c.parts!.join("\n"));
});

test("R68: a drawer's own handle moves with it; a door's hinge turns on its pin", () => {
  for (const p of [CLIENT_D, MIXED, GLASS]) {
    const cs = runChecks(caseGoods.build(p).parts, { template: T });
    assert.equal(cs.find((x) => x.rule === "R68")!.state, "PASS");
  }
});

test("the consoles as built still pass with every bought body in the overlap check, and the report says how many it tried", () => {
  for (const p of [CLIENT_D, MIXED, GLASS]) {
    const ps = caseGoods.build(p).parts;
    const cs = runChecks(ps, { template: T });
    assert.deepEqual(failed(cs).map((c) => `${c.state} ${c.rule} ${c.name}: ${c.measured}`), []);
    const n = ps.filter((x) => x.shape === "item" && x.bodies?.length).length;
    assert.ok(n > 0);
    assert.match(find(cs, "4.3", OVERLAP).measured, new RegExp(`; ${n} bought items' bodies included$`));
  }
  // The engine reports the items too: the overlap report counts their bodies, and they stay out of the joints (they are held by their own fixings).
  const r = analyse(caseGoods.build(MIXED).parts);
  assert.equal(r.clashes.length, 0);
});
