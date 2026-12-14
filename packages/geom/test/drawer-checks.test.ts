// The drawer rules of chunk 5c (R9 face overlap, R16 slide plates, R53 boxes,
// R37 graduated faces, R38 drawer handles, case-goods-common section 3 the
// strap under each box, R42 no floor under drawers) on Client E's coffee bar and
// a console mixing drawers and doors, and proof that each check fails when its
// rule is broken on purpose. Shop numbers pinned as literals.
import { test } from "node:test";
import assert from "node:assert/strict";
import { caseGoods, type ItemPart, type Part } from "@gerarden-cad/core";
import { failed, runChecks, type Check } from "../src/index.ts";

const T = "case.console@1";
const CLIENT_E = { W: 45, D: 17, H: 36, finish: "black-matte", panel_wood: "walnut 3/4", bays: [{ w: 35, drawers: { faces: [6.5, 9.5, 13] } }], side_panels: "wood", back: "open" };
const MIXED = { W: 57, D: 20, H: 30, bays: [{ w: 14.5, door: { hinge: "L" } }, { w: 14, drawers: { faces: [6.5, 7, 9.5] } }, { w: 14.5, door: { hinge: "R" } }], side_panels: "wood", back: "closed", dividers: true };
const clientE = () => caseGoods.build(CLIENT_E).parts;
const find = (cs: Check[], rule: string, name?: RegExp) => { const c = cs.find((x) => x.rule === rule && (!name || name.test(x.name))); assert.ok(c, `${rule} ${name ?? ""}`); return c; };
const part = (ps: Part[], r: string) => { const p = ps.find((x) => x.role === r); assert.ok(p, r); return p; };
const move = (ps: Part[], r: string, d: [number, number, number]) => {
  const p = part(ps, r);
  if (p.shape === "item") { p.bodies = p.bodies!.map((b) => ({ ...b, box: [b.box[0] + d[0], b.box[1] + d[0], b.box[2] + d[1], b.box[3] + d[1], b.box[4] + d[2], b.box[5] + d[2]] })); return; }
  const o = p.place.o; p.place = { ...p.place, o: [o[0] + d[0], o[1] + d[1], o[2] + d[2]] };
};
const broken = (mut: (ps: Part[]) => void, p: Record<string, unknown> = CLIENT_E) => { const ps = caseGoods.build(p).parts; mut(ps); return runChecks(ps, { template: T }); };
const R9 = /^Drawer faces overlap/, R38 = /^Drawer handles/;

test("Client E's coffee bar passes every drawer rule with its numbers, and fails nothing, R68 travel included", () => {
  const cs = runChecks(clientE(), { template: T });
  assert.deepEqual(failed(cs).map((c) => `${c.state} ${c.rule} ${c.name}`), []);
  assert.equal(find(cs, "R16", /^Slide plates/).measured, "6 slide plates, 12-1/2 long on a 13 face-frame depth; every one on its rail and against its stile");
  assert.equal(find(cs, "R53").measured, "3 boxes: 34.344 wide on a 34.750 plate opening, 12 deep on 12 slides");
  assert.equal(find(cs, "R37").measured, "bay 1: 6-1/2, 9-1/2, 13 top to bottom");
  assert.equal(find(cs, "R9", R9).state, "PASS");
  assert.equal(find(cs, "R38", R38).measured, "6 of 6 drawer handles centred on the face (two at its quarter points over 30) at mid-height, horizontal");
  assert.equal(find(cs, "CG 3").state, "PASS");
  assert.equal(find(cs, "R42").measured, "0 floor panels, 0 dividers in a 11 depth ID; every one fits; none under the 3 drawers");
  assert.equal(find(cs, "4.3", /^Nothing floats/).state, "PASS");
});

test("a console mixing drawers and doors passes, floor in the door bays only", () => {
  const cs = runChecks(caseGoods.build(MIXED).parts, { template: T });
  assert.deepEqual(failed(cs).map((c) => `${c.state} ${c.rule}`), []);
  assert.equal(find(cs, "R42").measured, "2 floor panels, 2 dividers in a 14 depth ID; every one fits; none under the 3 drawers");
  assert.equal(find(cs, "R53").measured, "3 boxes: 13.344 wide on a 13.750 plate opening, 15 deep on 15 slides");
});

test("a case with no drawers reports the drawer rules N/A, and Client D's console still passes", () => {
  const CLIENT_D = { W: 57, D: 20, H: 30, bays: [{ w: 14.5, door: { hinge: "L" } }, { w: 14, door: { hinge: "L" } }, { w: 14.5, door: { hinge: "R" } }], side_panels: "wood", back: "closed", dividers: true };
  const cs = runChecks(caseGoods.build(CLIENT_D).parts, { template: T });
  for (const [rule, name] of [["R16", /^Slide plates/], ["R53", undefined], ["R37", undefined], ["R9", R9], ["R38", R38], ["CG 3", undefined]] as const) {
    assert.equal(find(cs, rule, name).state, "N/A", rule);
  }
});

test("caught R16: a slide plate cut short, one off its rail, one off its stile", () => {
  const short = broken((ps) => { const p = part(ps, "drawer.1-2.plate.L"); if (p.shape === "linear") p.length -= 0.25; });
  assert.equal(find(short, "R16", /^Slide plates/).state, "FAIL");
  assert.deepEqual(find(short, "R16", /^Slide plates/).parts, ["1/8 Slide Plate Drawer Mid L 12.5x1.625: 12-1/4 long, wanted 12-1/2 (the 13 face-frame depth - 1/2)"]);
  const up = broken((ps) => move(ps, "drawer.1-1.plate.R", [0, 0, 0.125]));
  assert.deepEqual(find(up, "R16", /^Slide plates/).parts, ["1/8 Slide Plate Drawer Top R 12.5x1.625: 0.125 above its rail"]);
  const off = broken((ps) => move(ps, "drawer.1-3.plate.L", [0.25, 0, 0]));
  assert.ok(find(off, "R16", /^Slide plates/).parts!.includes("1/8 Slide Plate Drawer Bottom L 12.5x1.625: 0.250 off its stile"));
});

test("caught R53: a box too wide, one standing low, a slide longer than the box, a box shorter than the case takes", () => {
  const wide = broken((ps) => { const b = part(ps, "drawer.1-1.box") as ItemPart; b.bodies = b.bodies!.map((x, k) => k === 1 ? { ...x, box: [x.box[0] + 0.125, x.box[1] + 0.125, x.box[2], x.box[3], x.box[4], x.box[5]] } : x); });
  assert.equal(find(wide, "R53").state, "FAIL");
  assert.ok(find(wide, "R53").parts!.includes("Drawer box 34.34w x 12d x 5h: 34.469 wide, wanted 34.344 (the 34.750 between the plates - 13/32)"));
  const low = broken((ps) => move(ps, "drawer.1-2.box", [0, 0, -0.25]));
  assert.ok(find(low, "R53").parts!.includes("Drawer box 34.34w x 12d x 8h: 0.250 above its rail, wanted 0.500"));
  const slide = broken((ps) => { const s = part(ps, "drawer.1-3.slides") as ItemPart; s.stock = "slide 15"; });
  assert.ok(find(slide, "R53").parts!.includes("Drawer box 34.34w x 12d x 11.5h: 12 deep on a 15 slide"));
  const deeper = broken(() => undefined, { ...CLIENT_E, D: 20 });
  assert.equal(find(deeper, "R53").state, "PASS", "20 deep takes 15 boxes");
  // A 20 deep case given Client E's 12 boxes (the same widths and heights, from the same face frame): a 15 box fits.
  const twelve = clientE();
  const shallow = broken((ps) => { for (const k of [1, 2, 3]) { (part(ps, `drawer.1-${k}.box`) as ItemPart).bodies = (part(twelve, `drawer.1-${k}.box`) as ItemPart).bodies; (part(ps, `drawer.1-${k}.slides`) as ItemPart).stock = "slide 12"; } }, { ...CLIENT_E, D: 20 });
  assert.match(find(shallow, "R53").parts!.join("\n"), /12 deep, but a 15 box and its slide fit/);
});

test("caught R37: faces largest on top; a top drawer over 7-1/2", () => {
  const upside = runChecks(caseGoods.build({ ...CLIENT_E, bays: [{ w: 35, drawers: { faces: [13, 9.5, 6.5] } }] }).parts, { template: T });
  assert.equal(find(upside, "R37").state, "FAIL");
  assert.deepEqual(find(upside, "R37").parts, ["bay 1: 13, 9-1/2, 6-1/2 top to bottom, not graduated (shortest on top)", "bay 1: top drawer 13, wanted 6-1/2 to 7-1/2"]);
});

test("caught the drawer R9, R38 and the strap under the box", () => {
  const face = broken((ps) => { for (const k of ["top", "bottom", "left", "right"]) move(ps, `drawer.1-2.face.frame.${k}`, [0, 0, -0.125]); });
  assert.equal(find(face, "R9", R9).state, "FAIL");
  assert.deepEqual(find(face, "R9", R9).parts, ["Drawer Mid: left 0.250, right 0.250, bottom 0.375, top 0.125"]);
  // Each 35-1/2 face has two handles, a quarter of the opening in from each side (Dave 2026-12-11, "Two handles over 30").
  const handle = broken((ps) => move(ps, "drawer.1-1.handle.L", [0.5, 0, 0]));
  assert.deepEqual(find(handle, "R38", R38).parts, ["Drawer Top (left handle): handle 0.500 off the face's quarter point"]);
  const noStrap = broken((ps) => { ps.splice(ps.indexOf(part(ps, "drawer.1-3.boxstrap")), 1); });
  assert.deepEqual(find(noStrap, "CG 3").parts, ["Drawer Bottom: no strap under the box"]);
});

test("caught R42: a floor panel under the drawers", () => {
  const under = broken((ps) => { const f = part(ps, "floor.1"); if (f.shape !== "item") ps.push({ ...f, id: "f9", role: "floor.9", place: { ...f.place, o: [f.place.o[0] + 16.5, f.place.o[1], f.place.o[2]] } }); }, MIXED);
  assert.equal(find(under, "R42").state, "FAIL");
  assert.ok(find(under, "R42").parts!.some((x) => /^16ga Floor L [\d.]+x13\.875: under the drawers in Drawer Top/.test(x)), find(under, "R42").parts!.join("\n"));
});

test("random consoles mixing drawers, doors and open bays pass every check, R68 travel included", () => {
  let seed = 23;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const snap = (x: number) => Math.round(x * 16) / 16;
  for (let i = 0; i < 20; i++) {
    const H = snap(24 + 16 * rnd()), D = snap(17 + 13 * rnd());
    const open = H - 1.5 - 1 - 4;
    const n = 1 + Math.floor(rnd() * 3);
    const bays = Array.from({ length: n }, (_, k) => {
      const w = snap(10 + 19.5 * rnd());
      const r = rnd();
      if (k === 0 || r < 0.5) {
        // Graduated faces, the top 6-1/2 to 7-1/2, adding up to the opening + 1/2 a face less 1 a rail (R37, R9, R33).
        const m = 2 + Math.floor(rnd() * 3), top = snap(6.5 + rnd()), need = open + m * 0.5 - (m - 1), rest = need - top;
        if (rest < (m - 1) * top) return { w, drawers: { faces: [open + 0.5] } };
        const tri = ((m - 1) * m) / 2;
        const faces = [top, ...Array.from({ length: m - 1 }, (_, j) => snap(top + (rest - (m - 1) * top) * (j + 1) / tri))];
        faces[m - 1] = faces[m - 1]! + (need - faces.reduce((s, x) => s + x, 0));
        return { w, drawers: { faces } };
      }
      return r < 0.8 ? { w, door: { hinge: rnd() < 0.5 ? "L" : "R" } } : { w };
    });
    const W = bays.reduce((s, b) => s + b.w, 0) + 2 * (n + 1) + 6;
    const p = { W, D, H, bays, side_panels: rnd() < 0.5 ? "wood" : "mesh", back: rnd() < 0.5 ? "closed" : "open", ...(n > 1 ? { dividers: true } : {}) };
    const what = JSON.stringify(p);
    const cs = runChecks(caseGoods.build(p).parts, { template: T });
    const single = bays.some((b) => "drawers" in b && b.drawers!.faces.length === 1 && (b.drawers!.faces[0]! < 6.5 || b.drawers!.faces[0]! > 7.5));
    assert.deepEqual(failed(cs).map((c) => `${c.state} ${c.rule}`).sort(), single ? ["FAIL R37"] : [], what);
    for (const rule of ["R16", "R53", "CG 3"]) assert.equal(find(cs, rule, rule === "R16" ? /^Slide plates/ : undefined).state, "PASS", `${rule} ${what}`);
  }
});

// Dave 2026-12-11, "Two handles over 30": a face over 30 with one handle, or one centred, is caught.
test("caught R38: a 35-1/2 drawer face with one of its two handles taken away", () => {
  const one = broken((ps) => { ps.splice(ps.indexOf(part(ps, "drawer.1-2.handle.R")), 1); });
  assert.deepEqual(find(one, "R38", R38).parts, ["Drawer Mid: 1 handle on a 35-1/2 face, wanted two at the quarter points (over 30)"]);
});
