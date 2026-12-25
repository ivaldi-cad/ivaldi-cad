// Dividers chosen stile by stile (Dave, 10 Dec 2026, DECISIONS "Client A 4: dividers": "A per-stile divider choice, 'every
// stile' the default"). "dividers" is true (a 16 ga divider behind every bay stile), false (the inside open through) or a list
// of the stiles that take one, numbered as the parts name them (Dave, 11 Dec: "Like the parts"): "2x1 Stile 2" stands between bays 1 and 2. Bays with no divider between them share one compartment: one
// floor across them and one shelf at each height (R42: 1/4 off a side, 1/16 apart under a divider, 1/4 off a divider with
// nothing beyond). Client A's china base: 5 bays (14, 14, 22, 14, 14), dividers only beside the centre drawer stack (x 36, x 60),
// his "16ga Shelf Door Bay L" 3.25 to 35.72. Shop numbers are literals (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { caseGoods, worldBox, type ItemPart, type LinearPart, type Part } from "../src/index.ts";
import { Refusal } from "../src/design.ts";
import { customer } from "../src/templates/console.ts";

const T16 = 0.0598;
const H = 15.5 + T16;
const BASE = { W: 96, D: 25, H: 37.5, side_panels: "wood", back: "closed", dividers: [3, 4],
  bays: [
    { w: 14, door: { hinge: "L" }, shelves: [H] }, { w: 14, door: { hinge: "R" }, shelves: [H] },
    { w: 22, drawers: { faces: [18.5, 12.5] } },
    { w: 14, door: { hinge: "L" }, shelves: [H] }, { w: 14, door: { hinge: "R" }, shelves: [H] },
  ] };
const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
const box = (p: Part) => worldBox(p as Exclude<Part, ItemPart>).map(r4);
const of = (ps: Part[], re: RegExp) => ps.filter((p) => re.test(p.role));
const refuses = (p: Record<string, unknown>, re: RegExp) => assert.throws(() => caseGoods.build(p), (e: unknown) => e instanceof Refusal && re.test(e.message), String(re));

test("Client A's base, dividers [3, 4]: two dividers, behind the stiles beside the drawer stack (x 36 and x 60)", () => {
  const ps = caseGoods.build(BASE).parts;
  const dv = of(ps, /^divider\./);
  assert.deepEqual(dv.map((p) => (box(p)[0]! + box(p)[1]!) / 2), [36, 60]);
  // Stiles 2 and 5 (between bays 1 and 2 and between bays 4 and 5) stand with nothing behind them; the dividers are behind stiles 3 and 4.
  assert.deepEqual(of(ps, /^face\.stile\.\d+$/).map((p) => (box(p)[0]! + box(p)[1]!) / 2), [20, 36, 60, 76]);
});

test("Client A's base: a floor under each pair of door bays, none under the drawers, 1/4 off the side and 1/4 off the divider", () => {
  const ps = caseGoods.build(BASE).parts;
  const fl = of(ps, /^floor\./);
  assert.deepEqual(fl.map((p) => p.name), ["16ga Floor L 32.4701x18.875", "16ga Floor R 32.4701x18.875"]);
  assert.deepEqual(fl.map((p) => [box(p)[0], box(p)[1]]), [[3.25, r4(36 - T16 / 2 - 0.25)], [r4(60 + T16 / 2 + 0.25), 92.75]]);
});

test("Client A's base: one shelf across bays 1 and 2 and one across bays 4 and 5, as his 'Shelf Door Bay L' (3.25 to 35.72)", () => {
  const ps = caseGoods.build(BASE).parts;
  const sh = of(ps, /^shelf\./);
  assert.deepEqual(sh.map((p) => p.name), ["16ga Shelf L 32.4701x18.875", "16ga Shelf R 32.4701x18.875"]);
  assert.deepEqual(sh.map((p) => box(p).slice(0, 2).map((x) => +x.toFixed(2))), [[3.25, 35.72], [60.28, 92.75]]);
  assert.deepEqual(sh.map((p) => box(p)[5]), [r4(H), r4(H)]);
});

test("Client A's base: each shelf's end ledgers at its walls (the side and the divider), the front and back ledgers 2 short of the space, as his (R42)", () => {
  const ps = caseGoods.build(BASE).parts as LinearPart[];
  const ends = of(ps, /^ledger\..*\.[LR]$/).map((p) => [p.role, box(p)[0], box(p)[1]]);
  const d1 = 36 - T16 / 2, d2 = 60 + T16 / 2;
  assert.deepEqual(ends, [
    ["ledger.1.1.L", 3, 4], ["ledger.1.1.R", r4(d1 - 1), r4(d1)],
    ["ledger.3.1.L", r4(d2), r4(d2 + 1)], ["ledger.3.1.R", 92, 93],
  ]);
  const edges = (of(ps, /^ledger\..*\.[FB]$/) as LinearPart[]).map((p) => [p.role, r4(p.length)]);
  assert.deepEqual(edges, [["ledger.1.1.F", r4(d1 - 5)], ["ledger.1.1.B", r4(d1 - 5)], ["ledger.3.1.F", r4(91 - d2)], ["ledger.3.1.B", r4(91 - d2)]]);
});

test("every door closes on the shared shelf behind it (R59), and the notes and the customer's words count two shelves", () => {
  const c = caseGoods.build(BASE);
  assert.match(c.notes.join("\n"), /16 ga floor in 2 panels split under 2 dividers, none under the drawers \(R42\)/);
  assert.match(c.notes.join("\n"), /Shelves: bays 1 and 2 at 15-9\/16 \[15\.5598\]; bays 4 and 5 at 15-9\/16 \[15\.5598\] /);
  const words = customer(BASE);
  assert.ok(words.spec.includes("2 steel shelves."), words.spec.join("\n"));
  assert.ok(words.confirm.some((s) => s === `Shelf heights (bays 1 and 2 at 15-9/16"; bays 4 and 5 at 15-9/16" shown).`), words.confirm.join("\n"));
});

test("true is every stile and false none, as before; a list of every stile builds as true", () => {
  const every = { ...BASE, dividers: [2, 3, 4, 5] };
  const t = caseGoods.build({ ...BASE, dividers: true }).parts, l = caseGoods.build(every).parts;
  assert.deepEqual(l.map((p) => [p.role, p.name]), t.map((p) => [p.role, p.name]));
  assert.equal(of(t, /^divider\./).length, 4);
});

test("the list refuses in plain words a number that is not a stile, an empty list and a stile given twice", () => {
  refuses({ ...BASE, dividers: [1, 3] }, /^"dividers" lists the stiles that take a divider, named as on the parts: stiles 2 to 5 stand between bays \(stile 2 between bays 1 and 2, stile 5 between bays 4 and 5\): 1 is not one\.$/);
  refuses({ ...BASE, dividers: [3, 6] }, /: 6 is not one\.$/);
  refuses({ ...BASE, dividers: [3.5] }, /: 3\.5 is not one\.$/);
  refuses({ ...BASE, dividers: ["3"] }, /: "3" is not one\.$/);
  refuses({ ...BASE, dividers: [] }, /^"dividers" is an empty list: give the stiles that take a divider, or false for none \(the inside open through\)\.$/);
  refuses({ ...BASE, dividers: [3, 4, 3] }, /^"dividers" lists stile 3 twice: give each stile once\.$/);
  // One bay has no stile between bays, so nothing to list.
  refuses({ W: 30, D: 18, H: 30, bays: [{ w: 20 }], back: "closed", dividers: [2] }, /^One bay has no dividers/);
  // Missing, the words now name the list too.
  const { dividers: _d, ...none } = BASE;
  refuses(none, /^Say whether the bays have dividers \(16 ga, behind each bay stile, R57\) or the inside is open all the way through: "dividers": true or false, or the stiles that take one as a list, named as on the parts \(stile 2 stands between bays 1 and 2\), for example \[3, 4\]\.$/);
});

test("bays sharing a compartment must give the same shelves (one panel across them); refused in plain words with the fix", () => {
  const bays = BASE.bays.map((b, i) => (i === 1 ? { ...b, shelves: [12] } : b));
  refuses({ ...BASE, bays }, /^Bays 1 and 2 share one compartment \(no divider at stile 2\), so each shelf runs across both as one panel \(R42\): give them the same "shelves" \(bay 1 has 15\.5598, bay 2 has 12\), or add stile 2 to "dividers"\.$/);
  const none = BASE.bays.map((b, i) => (i === 4 ? { w: b.w, door: b.door } : b));
  refuses({ ...BASE, bays: none }, /^Bays 4 and 5 share one compartment \(no divider at stile 5\), so each shelf runs across both as one panel \(R42\): give them the same "shelves" \(bay 4 has 15\.5598, bay 5 has none\), or add stile 5 to "dividers"\.$/);
  // With a list, shelves go on the bays, as with true.
  refuses({ ...BASE, shelves: [12] }, /^With dividers each bay has its own shelves: give "shelves" on the bays, not on the case\.$/);
});

test("a compartment holding drawers and a door or open bay is refused: no floor goes under drawers (R42), so a divider must stand between them", () => {
  refuses({ ...BASE, dividers: [4] }, /^Bays 1, 2 and 3 share one compartment \(no divider at stiles 2 and 3\), but bay 3 holds drawers: no floor goes under drawers \(R42\), so a divider stands between drawers and a door or open bay\. Add stile 3 to "dividers"\.$/);
  refuses({ ...BASE, dividers: [3] }, /^Bays 3, 4 and 5 share one compartment \(no divider at stiles 4 and 5\), but bay 3 holds drawers: .* Add stile 4 to "dividers"\.$/);
  // Drawer bays side by side may share one compartment (no floor under either), as a case of drawers open through.
  const two = { W: 60, D: 20, H: 30, side_panels: "wood", back: "closed", dividers: [3],
    bays: [{ w: 16, drawers: { faces: [6.5, 7, 9.5] } }, { w: 16, drawers: { faces: [6.5, 7, 9.5] } }, { w: 14, door: { hinge: "R" } }] };
  const ps = caseGoods.build(two).parts;
  assert.equal(of(ps, /^floor\./).length, 1);
  assert.equal(of(ps, /^divider\./).length, 1);
});
