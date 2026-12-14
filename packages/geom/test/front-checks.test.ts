// The fronts and sides of chunk 5b (R8, R9, R10, R58, R52, R3, R59, R13, R34,
// R12, the R43 and R36 panel rules on boards and mesh, R48a, mesh diamonds
// tall) on Client D's case and on random consoles, and proof that each one
// fails when its rule is broken on purpose. Shop numbers pinned as literals.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { caseGoods, type ItemPart, type Part, type SheetPart } from "@gerarden-cad/core";
import { failed, runChecks, type Check } from "../src/index.ts";

const CLIENT_D = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../../goldens/consoles/client-d-v3r7.case.json"), "utf8")).params;
const T = "case.console@1";
const clientD = () => caseGoods.build(CLIENT_D).parts;
const state = (cs: Check[], rule: string, name?: string) => {
  const c = cs.find((x) => x.rule === rule && (!name || x.name.startsWith(name)));
  assert.ok(c, `no check ${rule} ${name ?? ""}`);
  return c;
};
/** Move every part whose role starts with the prefix, solids and bought items' bodies alike. */
const move = (ps: Part[], prefix: string, d: [number, number, number]) => {
  let n = 0;
  for (const p of ps) {
    if (!p.role.startsWith(prefix)) continue;
    n++;
    if (p.shape === "item") { for (const b of p.bodies ?? []) b.box = [b.box[0] + d[0], b.box[1] + d[0], b.box[2] + d[1], b.box[3] + d[1], b.box[4] + d[2], b.box[5] + d[2]]; continue; }
    const o = p.place.o;
    p.place = { ...p.place, o: [o[0] + d[0], o[1] + d[1], o[2] + d[2]] };
  }
  assert.ok(n, `nothing under ${prefix}`);
};
const drop = (ps: Part[], r: string) => { const i = ps.findIndex((p) => p.role === r); assert.ok(i >= 0, r); ps.splice(i, 1); };
const item = (ps: Part[], r: string) => { const p = ps.find((x) => x.role === r); assert.ok(p && p.shape === "item", r); return p as ItemPart; };
const broken = (mut: (ps: Part[]) => void) => { const ps = clientD(); mut(ps); return runChecks(ps, { template: T }); };
const STILL_SKIP: string[] = []; // R68 is real since chunk 5e
const FRONT = ["R8", "R9", "R10", "R58", "R52", "R3", "R59", "R13", "R38", "R34", "R12", "R43", "R36", "R48a"];

test("Client D's case through its fronts, sides and interior passes every check but the 5e one, with its numbers", () => {
  const cs = runChecks(clientD(), { template: T });
  assert.deepEqual(failed(cs).map((c) => `${c.state} ${c.rule} ${c.name}`).sort(), STILL_SKIP);
  for (const r of FRONT) assert.equal(state(cs, r).state, "PASS", r);
  assert.equal(state(cs, "4.3", "Mesh diamonds").state, "PASS");
  assert.equal(state(cs, "4.3", "No two parts").state, "PASS");
  assert.equal(state(cs, "4.3", "Nothing floats").state, "PASS");
  assert.equal(state(cs, "R9").measured, "2 of 2 doors; overlaps 0.250");
  assert.equal(state(cs, "R10").measured, "2 of 2 door edges beside a leg at 1.750");
  assert.equal(state(cs, "R58").measured, "widest 13");
  assert.equal(state(cs, "R52").measured, "2 of 2 doors; 4 hinges");
  assert.equal(state(cs, "R38").measured, "2 of 2 handles on the latch tube's centre line at the door's mid-height");
  assert.equal(state(cs, "R43").measured, "6 panels; largest fit error 0.0000");
  assert.equal(state(cs, "R48a").measured, "4 of 4 panels laid out by R48a");
  assert.equal(state(cs, "4.3", "Mesh diamonds").measured, "2 of 2 mesh sheets with the long way of the diamonds vertical");
});

test("a bare carcass has no doors, side panels or mesh: N/A, never PASS", () => {
  const cs = runChecks(caseGoods.carcass({ W: 57, D: 20, H: 17.25, gusset_x: [11.25, 28.5, 45.75] }).parts, { template: T });
  for (const r of ["R8", "R9", "R10", "R58", "R52", "R3", "R59", "R13", "R38", "R34", "R12", "R43", "R36", "R48a"]) assert.equal(state(cs, r).state, "N/A", r);
  assert.equal(state(cs, "4.3", "Mesh diamonds").state, "N/A");
});

test("random consoles (bays, doors, boxes, wood or mesh sides) pass every 5b check", () => {
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const snap = (x: number) => Math.round(x * 16) / 16;
  for (let i = 0; i < 30; i++) {
    const n = 1 + Math.floor(rnd() * 4);
    const bays = Array.from({ length: n }, () => {
      const w = snap(8 + 21.5 * rnd());
      return rnd() < 0.7 ? { w, door: { hinge: rnd() < 0.5 ? "L" : "R" } } : { w };
    });
    const W = bays.reduce((s, b) => s + b.w, 0) + 2 * (n + 1) + 6;
    const H = snap(16 + 24 * rnd()), D = snap(12 + 10 * rnd());
    const p = { W, D, H, bays, side_panels: rnd() < 0.5 ? "wood" : "mesh", back: rnd() < 0.5 ? "closed" : "open", ...(n > 1 ? { dividers: rnd() < 0.5 } : {}) };
    const parts = caseGoods.build(p).parts;
    const cs = runChecks(parts, { template: T });
    const what = JSON.stringify(p);
    assert.deepEqual(failed(cs).map((c) => `${c.state} ${c.rule} ${c.name}`).sort(), STILL_SKIP, what);
    const doors = bays.filter((b) => b.door).length;
    assert.equal(state(cs, "R52").state, doors ? "PASS" : "N/A", what);
    assert.equal(state(cs, "R34").state, "PASS", what);
  }
});

test("a door taller than 60 gets three hinges, the third centred (R52)", () => {
  const cs = runChecks(caseGoods.build({ W: 30, D: 18, H: 72, bays: [{ w: 20, door: { hinge: "L" } }], back: "closed" }).parts, { template: T });
  assert.equal(state(cs, "R52").state, "PASS");
  assert.equal(state(cs, "R52").measured, "1 of 1 doors; 3 hinges");
  // Broken on purpose: the middle hinge taken off.
  const ps = caseGoods.build({ W: 30, D: 18, H: 72, bays: [{ w: 20, door: { hinge: "L" } }], back: "closed" }).parts;
  drop(ps, "door.1.hinge.middle");
  assert.equal(state(runChecks(ps, { template: T }), "R52").state, "FAIL");
});

test("caught R8: a door 1/8 proud of the legs", () => {
  const cs = broken((ps) => move(ps, "door.L.", [0, -0.125, 0]));
  assert.equal(state(cs, "R8").state, "FAIL");
  assert.deepEqual(state(cs, "R8").parts!.length, 1);
});

test("caught R9 and R10: a door slid 1/8 toward the centre", () => {
  const cs = broken((ps) => move(ps, "door.L.", [0.125, 0, 0]));
  assert.equal(state(cs, "R9").state, "FAIL");
  assert.match(state(cs, "R9").parts![0]!, /^Door L: left 0\.125, right 0\.375, bottom 0\.250, top 0\.250/);
  assert.equal(state(cs, "R10").state, "FAIL");
  assert.deepEqual(state(cs, "R10").parts, ["Door L: 1.875 from the leg"]);
  // A door dropped 1/16 overlaps the bottom rail 5/16 and the top 3/16.
  assert.equal(state(broken((ps) => move(ps, "door.R.", [0, 0, -0.0625])), "R9").state, "FAIL");
});

test("caught R58: a door frame stretched past 30", () => {
  const cs = broken((ps) => move(ps, "door.R.tube.right", [18, 0, 0]));
  assert.equal(state(cs, "R58").state, "FAIL");
  assert.match(state(cs, "R58").measured, /^widest 31/);
});

test("caught R52: a hinge missing, and one 1/4 off its place", () => {
  const gone = broken((ps) => drop(ps, "door.L.hinge.top"));
  assert.equal(state(gone, "R52").state, "FAIL");
  assert.match(state(gone, "R52").parts![0]!, /^Door L: 1 hinges/);
  const off = broken((ps) => move(ps, "door.R.hinge.bottom", [0, 0, 0.25]));
  assert.equal(state(off, "R52").state, "FAIL");
  assert.match(state(off, "R52").parts![0]!, /^Door R: 2 hinges at 2\.750, 8\.750 up the door; wanted 2\.500, 8\.750$/);
});

test("caught R3: a hinge's frame half off the stile face, and a hinge on a 1x1 stile", () => {
  const off = broken((ps) => { const h = item(ps, "door.L.hinge.top"); const b = h.bodies!.find((x) => x.what === "frame half")!; b.box = [b.box[0], b.box[1], b.box[2] - 0.125, b.box[3] - 0.125, b.box[4], b.box[5]]; });
  assert.equal(state(off, "R3").state, "FAIL");
  assert.deepEqual(state(off, "R3").parts, ["door.L.hinge.top: frame half not on the face of a face-frame stile"]);
  const thin = broken((ps) => { const st = ps.find((p) => p.role === "face.stile.L")!; if (st.shape === "linear") st.stock = "tube 1x1 16ga"; });
  assert.equal(state(thin, "R3").state, "FAIL"); // the narrower stile also moves its face away from the hinge
  assert.ok(state(thin, "R3").parts!.every((x) => /^door\.L\.hinge\.(top|bottom): frame half not on the face|not a 2x1 stile/.test(x)));
  const door = broken((ps) => { const h = item(ps, "door.R.hinge.top"); const b = h.bodies!.find((x) => x.what === "door half")!; b.box = [b.box[0] - 0.25, b.box[1] - 0.25, b.box[2], b.box[3], b.box[4], b.box[5]]; });
  assert.deepEqual(state(door, "R3").parts, ["door.R.hinge.top: door half not on the door's edge"]);
});

test("caught R59: a door with no magnet, a tab missing, a tab off the stile", () => {
  assert.deepEqual(state(broken((ps) => drop(ps, "door.L.magnet")), "R59").parts, ["Door L: no magnet"]);
  assert.deepEqual(state(broken((ps) => drop(ps, "door.R.tab")), "R59").parts, ["Door R: nothing for the magnet to close on"]);
  const off = broken((ps) => move(ps, "door.L.tab", [-0.25, 0, 0]));
  assert.equal(state(off, "R59").state, "FAIL");
  assert.ok(state(off, "R59").parts!.includes("Door L: tab not welded to a stile"));
  const behind = broken((ps) => move(ps, "door.L.tab", [0, 0.5, 0]));
  assert.ok(state(behind, "R59").parts!.includes("Door L: tab not behind the magnet"));
});

test("caught R13: a handle on an all-mesh door", () => {
  const p = { W: 30, D: 18, H: 30, bays: [{ w: 20, door: { hinge: "L", boxes: [{ fill: "mesh", h: 22 }] } }], back: "open" };
  const ok = caseGoods.build(p).parts;
  assert.equal(state(runChecks(ok, { template: T }), "R13").state, "PASS");
  assert.equal(ok.filter((x) => x.role.endsWith(".handle")).length, 0);
  const withHandle = caseGoods.build({ ...p, bays: [{ w: 20, door: { hinge: "L", boxes: [{ fill: "wood", h: 22 }] } }] }).parts;
  ok.push(item(withHandle, "door.1.handle"));
  const cs = runChecks(ok, { template: T });
  assert.equal(state(cs, "R13").state, "FAIL");
  assert.deepEqual(state(cs, "R13").parts, ["Door"]);
});

test("caught R34: a side frame member in tube, a side panel flush with the legs, a frame dropped 1/4 in its opening", () => {
  const tube = broken((ps) => { const m = ps.find((p) => p.role === "sidepanel.L.frame.top")!; if (m.shape === "linear") m.stock = "tube 1x1 16ga"; });
  assert.equal(state(tube, "R34").state, "FAIL");
  assert.ok(state(tube, "R34").parts!.some((x) => /side L: a tube frame/.test(x)));
  const flush = broken((ps) => move(ps, "sidepanel.R.", [1, 0, 0]));
  assert.ok(state(flush, "R34").parts!.includes("side R: flange 0.000 in from the leg face"));
  const short = broken((ps) => move(ps, "sidepanel.L.", [0, 0, -0.25]));
  assert.match(state(short, "R34").parts![0]!, /^side L: frame does not fill the opening/);
});

test("caught R12 and the diamonds: mesh on a drawer face, and a sheet with its diamonds lying down", () => {
  const drawer = broken((ps) => { const m = ps.find((p) => p.role === "door.L.box2.mesh")!; m.role = "drawer.1.mesh"; });
  assert.equal(state(drawer, "R12").state, "FAIL");
  const flat = broken((ps) => { const m = ps.find((p) => p.role === "door.R.box2.mesh") as SheetPart; m.diamonds = "x"; });
  assert.equal(state(flat, "4.3", "Mesh diamonds").state, "FAIL");
  assert.deepEqual(state(flat, "4.3", "Mesh diamonds").parts!.length, 1);
  const unset = broken((ps) => { const m = ps.find((p) => p.role === "sidepanel.L.mesh" || p.role === "door.L.box2.mesh") as SheetPart; delete m.diamonds; });
  assert.match(state(unset, "4.3", "Mesh diamonds").parts![0]!, /diamond direction not set/);
});

test("caught R43 and R36 on boards and mesh: a mesh sheet 1/4 short, a strap off the panel's edge, a door box with three straps", () => {
  const mesh = broken((ps) => { const m = ps.find((p) => p.role === "door.L.box2.mesh") as SheetPart; m.w -= 0.25; });
  assert.equal(state(mesh, "R43").state, "FAIL");
  const off = broken((ps) => move(ps, "door.R.box1.strap.top", [0, 0, -0.125]));
  assert.equal(state(off, "R36").state, "FAIL");
  assert.deepEqual(state(off, "R36").parts, ["door.R.box1: no strap flush with the panel's top edge (nearest 0.125 off)"]);
  const side = broken((ps) => move(ps, "sidepanel.L.strap.bottom", [0, 0, 0.5]));
  assert.ok(state(side, "R36").parts!.some((x) => x.startsWith("sidepanel.L: no strap flush with the panel's bottom edge")));
  const extra = broken((ps) => { const s = ps.find((p) => p.role === "door.L.box1.strap.top")!; ps.push({ ...s, id: "x3", role: "door.L.box1.strap.middle" }); });
  assert.ok(state(extra, "R43").parts!.includes("door.L.box1: 3 straps, expected 2"));
  const meshStrap = broken((ps) => { const s = ps.find((p) => p.role === "door.L.box1.strap.top")!; ps.push({ ...s, id: "x4", role: "door.L.box2.strap.top" }); });
  assert.ok(state(meshStrap, "R43").parts!.includes("door.L.box2: 1 straps, expected 0"));
});

test("caught R48a: the house helper's layout (a board dropped for a narrow filler) and a gap between boards", () => {
  // Client D's doors as built in Fusion: 2-11/16 + 5 + 2-11/16 on a 10-3/8 panel; R48a gives 3/16 + 5 + 5 + 3/16.
  const helper = broken((ps) => {
    for (const k of [1, 2, 3, 4]) { const i = ps.findIndex((p) => p.role === `door.L.box1.plank.${k}`); if (i >= 0) ps.splice(i, 1); }
    const side = clientD().find((p) => p.role === "door.R.box1.plank.2") as Exclude<Part, ItemPart>;
    const z = side.place.o[2];
    const x0 = clientD().filter((p) => p.role.startsWith("door.L.box1.plank.")).reduce((m, p) => Math.min(m, (p as Exclude<Part, ItemPart>).place.o[0]), Infinity);
    let x = x0;
    [2.6875, 5, 2.6875].forEach((w, k) => {
      if (side.shape !== "panel") throw new Error("plank");
      ps.push({ ...side, id: `h${k}`, role: `door.L.box1.plank.${k + 1}`, w, place: { ...side.place, o: [x, side.place.o[1], z] } });
      x += w;
    });
  });
  assert.equal(state(helper, "R48a").state, "FAIL");
  assert.deepEqual(state(helper, "R48a").parts, ["door.L.box1: 2-11/16 + 5 + 2-11/16, R48a gives 3/16 + 5 + 5 + 3/16"]);
  const gap = broken((ps) => move(ps, "door.R.box1.plank.4", [0.0625, 0, 0]));
  assert.match(state(gap, "R48a").parts![0]!, /\(gaps\)/);
});

test("caught R38: a handle on the hinge side, one 1/2 low, one lying flat, one left unplaced", () => {
  const hinge = broken((ps) => move(ps, "door.L.handle", [-11, 0, 0]));
  assert.equal(state(hinge, "R38").state, "FAIL");
  assert.ok(state(hinge, "R38").parts!.includes("Door L: handle -11.000 off the latch tube's centre line"));
  const low = broken((ps) => move(ps, "door.R.handle", [0, 0, -0.5]));
  assert.deepEqual(state(low, "R38").parts, ["Door R: handle -0.500 off the door's mid-height"]);
  const flat = broken((ps) => { const b = item(ps, "door.L.handle").bodies!.find((x) => x.what === "bar")!; const [x0, x1, y0, y1, z0, z1] = b.box; const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; b.box = [cx - 3, cx + 3, y0, y1, cz - 0.25, cz + 0.25]; });
  assert.ok(state(flat, "R38").parts!.includes("Door L: handle not vertical"));
  const unplaced = broken((ps) => { delete item(ps, "door.R.handle").bodies; });
  assert.deepEqual(state(unplaced, "R38").parts, ["Door R: handle not placed"]);
  const off = broken((ps) => move(ps, "door.L.handle", [0, -0.25, 0]));
  assert.deepEqual(state(off, "R38").parts, ["Door L: handle posts not on the latch tube's face"]);
});

// R43 (Brandon 2026-12-01) sizes HRPO like wood and mesh, and R36 puts straps at the top and bottom edges of every panel; HRPO side
// panels (bars.md, Client C v3: "16 ga HRPO sides with straps") are counted, never skipped.
test("HRPO side panels are checked like boards: R43 counts them, R36 holds their straps, and both catch a fault", () => {
  const hrpo = () => caseGoods.build({ ...CLIENT_D, side_panels: "hrpo" }).parts;
  const cs = runChecks(hrpo(), { template: T });
  assert.deepEqual(failed(cs).map((c) => `${c.state} ${c.rule} ${c.name}`).sort(), STILL_SKIP);
  assert.equal(state(cs, "R43").measured, "6 panels; largest fit error 0.0000");
  assert.equal(state(cs, "R36").state, "PASS");
  assert.match(state(cs, "R36").measured, /^4 panels \(2 wood, 2 HRPO\);/);
  assert.equal(state(cs, "R48a").measured, "2 of 2 panels laid out by R48a");
  const run = (mut: (ps: Part[]) => void) => { const ps = hrpo(); mut(ps); return runChecks(ps, { template: T }); };
  const short = run((ps) => { const m = ps.find((p) => p.role === "sidepanel.R.hrpo") as SheetPart; m.h -= 0.25; });
  assert.ok(state(short, "R43").parts!.some((x) => x.startsWith("sidepanel.R: ")), JSON.stringify(state(short, "R43").parts));
  const off = run((ps) => move(ps, "sidepanel.L.strap.top", [0, 0, -0.5]));
  assert.deepEqual(state(off, "R36").parts, ["sidepanel.L: no strap flush with the panel's top edge (nearest 0.500 off)"]);
  const noStrap = run((ps) => drop(ps, "sidepanel.R.strap.bottom"));
  assert.ok(state(noStrap, "R43").parts!.includes("sidepanel.R: 1 straps, expected 2"));
});

// HRPO in doors and drawer faces (case-goods-common, drawer face; R36 "wood or HRPO"; R46): counted by R43 and R36 like boards, and a door
// with an HRPO box under a mesh box is not "all mesh", so its handle stands (R13).
test("HRPO door boxes and drawer faces pass R43, R36 and R13; a short HRPO door panel is caught", () => {
  const p = { W: 60, D: 24, H: 36, finish: "raw-permalac", panel_wood: "walnut 3/4", side_panels: "hrpo", back: "closed", dividers: true,
    bays: [{ w: 23.5, door: { hinge: "L", boxes: [{ fill: "hrpo", h: 14 }, { fill: "mesh", h: 14 }], handle: "stainless" } }, { w: 24.5, drawers: { faces: [6.5, 9.5, 13], fill: "hrpo" } }] };
  const ps = () => caseGoods.build(p).parts;
  const cs = runChecks(ps(), { template: T });
  assert.deepEqual(failed(cs).map((c) => `${c.state} ${c.rule} ${c.name}`).sort(), STILL_SKIP);
  for (const r of ["R43", "R36", "R13"]) assert.equal(state(cs, r).state, "PASS", r);
  // 2 sides, 2 door boxes, 3 drawer faces; strapped: the sides, the HRPO door box and the faces.
  assert.equal(state(cs, "R43").measured, "7 panels; largest fit error 0.0000");
  assert.match(state(cs, "R36").measured, /^6 panels \(0 wood, 6 HRPO\);/);
  const short = ps(); (short.find((x) => x.role === "door.1.box1.hrpo") as SheetPart).h -= 0.25;
  assert.ok(state(runChecks(short, { template: T }), "R43").parts!.some((x) => x.startsWith("door.1.box1: ")));
});

// Glass in a door's angle box (R61; DECISIONS 2026-12-08, PLAN Q6): 3/16 plate sized like a panel, angle OD - 5/8, taped and glued,
// so no straps. It is a bought item, and R43 measures it from its body like any panel; R36 (straps) is for wood and HRPO only.
test("glass door boxes pass R43 at OD - 5/8 with no straps and stay out of R36; glass at OD - 1/4 or with a strap is caught", () => {
  const glazed = { ...CLIENT_D, bays: CLIENT_D.bays.map((b: { door?: { boxes: { fill: string; h: number }[] } }) =>
    b.door ? { ...b, door: { ...b.door, boxes: b.door.boxes.map((x) => ({ ...x, fill: x.fill === "wood" ? "glass" : x.fill })) } } : b) };
  const glass = () => caseGoods.build(glazed).parts;
  const cs = runChecks(glass(), { template: T });
  assert.deepEqual(failed(cs).map((c) => `${c.state} ${c.rule} ${c.name}`).sort(), STILL_SKIP);
  assert.equal(state(cs, "R43").state, "PASS");
  assert.equal(state(cs, "R43").measured, "6 panels; largest fit error 0.0000");
  assert.match(state(cs, "R36").measured, /^2 wood panels;/, "the two glass boxes have no straps to check");
  assert.equal(state(cs, "R13").state, "PASS", "a glass door keeps its handle");
  const run = (mut: (ps: Part[]) => void) => { const ps = glass(); mut(ps); return runChecks(ps, { template: T }); };
  // Glass cut to the Client A size, OD - 1/4 (cabinet-differences question 10), is 3/8 too big for the house fit.
  const big = run((ps) => { const b = item(ps, "door.L.box1.glass").bodies![0]!; b.box = [b.box[0] - 0.1875, b.box[1] + 0.1875, b.box[2], b.box[3], b.box[4] - 0.1875, b.box[5] + 0.1875]; });
  assert.equal(state(big, "R43").state, "FAIL");
  assert.ok(state(big, "R43").parts!.some((x) => x.startsWith("door.L.box1: ")), JSON.stringify(state(big, "R43").parts));
  const strapped = run((ps) => { const s = ps.find((p) => p.role === "door.L.box2.frame.bottom" || p.role.startsWith("sidepanel.L.strap."))!; ps.push({ ...s, id: "g1", role: "door.L.box1.strap.top" }); });
  assert.ok(state(strapped, "R43").parts!.includes("door.L.box1: 1 straps, expected 0"));
});
