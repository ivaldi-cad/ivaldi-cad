// The interior of chunk 5d (R42 floor and dividers, R57 backer) on Client D's
// console, and proof that each check fails when its rule is broken on purpose.
// Shop numbers pinned as literals.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { caseGoods, type Part, type SheetPart } from "@gerarden-cad/core";
import { failed, runChecks, type Check } from "../src/index.ts";

const CLIENT_D = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../../goldens/consoles/client-d-v3r7.case.json"), "utf8")).params;
const T = "case.console@1";
const clientD = () => caseGoods.build(CLIENT_D).parts;
const state = (cs: Check[], rule: string) => { const c = cs.find((x) => x.rule === rule); assert.ok(c, rule); return c; };
const sheet = (ps: Part[], r: string) => { const p = ps.find((x) => x.role === r); assert.ok(p && p.shape === "sheet", r); return p as SheetPart; };
const move = (ps: Part[], r: string, d: [number, number, number]) => { const p = sheet(ps, r); const o = p.place.o; p.place = { ...p.place, o: [o[0] + d[0], o[1] + d[1], o[2] + d[2]] }; };
const broken = (mut: (ps: Part[]) => void) => { const ps = clientD(); mut(ps); return runChecks(ps, { template: T }); };

test("Client D's interior passes R42 and R57 with his numbers, and the whole console fails nothing (R68 travel included, chunk 5e)", () => {
  const cs = runChecks(clientD(), { template: T });
  assert.deepEqual(failed(cs).map((c) => `${c.state} ${c.rule}`), []);
  assert.equal(state(cs, "R42").state, "PASS");
  assert.equal(state(cs, "R42").measured, "3 floor panels, 2 dividers in a 14 depth ID; every one fits");
  assert.equal(state(cs, "R57").state, "PASS");
  assert.equal(state(cs, "R57").measured, "1 backer, 48-1/2 x 12-1/4 on a 47 x 10-3/4 opening; 10 screw holes, 3 cord holes");
  assert.equal(state(cs, "R67").state, "PASS", "the floor is 4 off the floor, sheet parts never on the slab");
});

test("an open back has no backer (N/A); open through, one floor panel and no dividers passes", () => {
  const p = { ...CLIENT_D, back: "open", dividers: false, bays: CLIENT_D.bays.map((b: Record<string, unknown>) => ({ ...b, cord_hole: false })) };
  const cs = runChecks(caseGoods.build(p).parts, { template: T });
  assert.equal(state(cs, "R57").state, "N/A");
  assert.equal(state(cs, "R42").state, "PASS");
  assert.equal(state(cs, "R42").measured, "1 floor panel, 0 dividers in a 14 depth ID; every one fits");
});

test("caught R42: a floor panel deep enough to bind, a floor tight to the side, a divider low, off its stile, too deep; a missing split", () => {
  const deep = broken((ps) => { sheet(ps, "floor.2").h += 0.125; });
  assert.equal(state(deep, "R42").state, "FAIL");
  assert.deepEqual(state(deep, "R42").parts, ["16ga Floor C 19.9375x13.875: 14 deep in a 14 depth ID, wanted 13-7/8 inside it"]);
  const tight = broken((ps) => move(ps, "floor.1", [-0.25, 0, 0]));
  assert.ok(state(tight, "R42").parts!.includes("16ga Floor L 15.2188x13.875: 0.000 off the left side, wanted 0.250"));
  const low = broken((ps) => move(ps, "divider.1", [0, 0, -0.5]));
  assert.ok(state(low, "R42").parts!.includes("16ga Divider L 13.9375x9.75: 0.500 up off the floor, wanted 1.000"));
  assert.ok(state(low, "R42").parts!.includes("16ga Divider L 13.9375x9.75: top -0.500 from the stile top"));
  const off = broken((ps) => move(ps, "divider.2", [0.5, 0, 0]));
  assert.ok(state(off, "R42").parts!.includes("16ga Divider R 13.9375x9.75: not behind a bay stile"));
  const thick = broken((ps) => { sheet(ps, "divider.1").w += 0.0625; });
  assert.ok(state(thick, "R42").parts!.includes("16ga Divider L 13.9375x9.75: 14 deep, wanted 13-15/16 inside the 14 depth ID"));
  // A divider added where the floor is not split under it.
  const extra = broken((ps) => { const d = sheet(ps, "divider.1"); ps.push({ ...d, id: "d3", role: "divider.3", place: { ...d.place, o: [d.place.o[0] + 4, d.place.o[1], d.place.o[2]] } }); });
  assert.ok(state(extra, "R42").parts!.includes("3 floor panels with 3 dividers: one panel a bay between dividers, one panel with none"));
  const gap = broken((ps) => move(ps, "floor.3", [0.0625, 0, 0]));
  assert.match(state(gap, "R42").parts!.join("\n"), /16ga Floor C 19\.9375x13\.875 and 16ga Floor R 15\.2188x13\.875: 0\.125 apart/);
});

test("caught R57: a backer 1/8 to the left, one inside the frame, square corners, 14 ga, a hole missing, a stray hole, a wrong-size hole", () => {
  const left = broken((ps) => move(ps, "back.backer", [-0.125, 0, 0]));
  assert.equal(state(left, "R57").state, "FAIL");
  assert.match(state(left, "R57").parts![0]!, /laps 0\.875, 0\.625, 0\.750, 0\.750 \(left, right, bottom, top\), wanted 0\.750$/);
  const inside = broken((ps) => move(ps, "back.backer", [0, -1.0598, 0]));
  assert.ok(state(inside, "R57").parts!.some((x) => /not on the outside of the back frame/.test(x)));
  assert.ok(state(broken((ps) => { sheet(ps, "back.backer").r = 0; }), "R57").parts!.some((x) => /R0 corners, wanted R0\.25/.test(x)));
  assert.ok(state(broken((ps) => { sheet(ps, "back.backer").stock = "sheet 14ga"; }), "R57").parts!.some((x) => /14 ga, not 16 ga/.test(x)));
  const gone = broken((ps) => { const b = sheet(ps, "back.backer"); b.holes = b.holes.filter((h) => !(Math.abs(h.x - 24.25) < 1e-6 && Math.abs(h.y - 0.25) < 1e-6)); });
  assert.ok(state(gone, "R57").parts!.some((x) => /bottom edge holes at 0\.250, 12\.250, 36\.250, 48\.250, wanted/.test(x)));
  const stray = broken((ps) => { sheet(ps, "back.backer").holes.push({ x: 30, y: 6, d: 0.1875 }); });
  assert.ok(state(stray, "R57").parts!.some((x) => /1 screw holes off the edges and the back stiles/.test(x)));
  const odd = broken((ps) => { sheet(ps, "back.backer").holes.push({ x: 30, y: 6, d: 1 }); });
  assert.ok(state(odd, "R57").parts!.some((x) => /1 holes neither 3\/16 screw holes nor 2 cord holes/.test(x)));
});
