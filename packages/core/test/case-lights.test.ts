// Lights per R63 (design standards, Dave 2026-11-20: "LED strip in an aluminum channel, a 24 V Class 2 driver and the switch hidden
// under or inside the piece, and 1/2" grommeted wire holes along the route. Our electrician wires it") as a setting on the case
// (DECISIONS 2026-12-10, Client A 11; Dave 2026-12-11 in popups: generic bought parts for the electrician, the driver sized by the
// strip; runs by default as Client A's hutch, under the front of each shelf and under the top, wall to wall, any left out per job;
// the driver's and switch's places and the grommeted holes given per job). Each run is placed as Client A's china hutch draws it
// (goldens/cabinets/client_a_china_hutch.json, moved onto the hutch's own datum by its rules file): a 1/2 x 5/16 channel behind
// the front ledger, under the shelf, between the end ledgers; a 3/8 strip in its mouth. Shop numbers are literals (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDesign, consoleCase, SCHEMA, worldBox, type ItemPart, type LinearPart, type Part, type SheetPart } from "../src/index.ts";
import { Refusal } from "../src/design.ts";

const HUTCH = { W: 92, D: 23, H: 48, standing: true, top_wood: "ebony oak butcher block 1.5", panel_wood: "ebony oak 3/4", side_panels: "wood", back: "closed",
  dividers: false, shelves: [16.5598, 31.0598],
  bays: [19, 19, 19, 19].map((w, i) => ({ w, door: { hinge: i % 2 ? "R" : "L", boxes: [{ fill: "glass", h: 42 }] } })) };
// The driver on the floor at the back right, the switch under the top at the front right; the wire down through the lower shelf
// and along the back right stile's front face (a job's places, for the test).
const LIGHTS = { driver: { x: 84, y: 18, z: 2.5 }, switch: { x: 86, y: 6, z: 46 },
  grommets: [{ part: "shelf.1.1", at: { x: 86, y: 18, z: 16.5 } }, { part: "back.stile.R", at: { x: 88, y: 20, z: 10 } }] };
const lit = (lights: Record<string, unknown> = LIGHTS, more: Record<string, unknown> = {}) => consoleCase.build({ ...HUTCH, ...more, lights }).parts;
const item = (ps: Part[], role: string) => {
  const p = ps.find((q) => q.role === role) as ItemPart | undefined;
  assert.ok(p && p.shape === "item", `no ${role}`);
  return p;
};
const bodies = (ps: Part[], role: string) => item(ps, role).bodies!.map((b) => `${b.name} ${b.box.map((x) => +x.toFixed(4)).join(",")}`);
const refused = (f: () => unknown, re: RegExp) => assert.throws(f, (e: unknown) => e instanceof Refusal && re.test(e.message) || assert.fail(String(e)));

test("three runs as Client A's hutch: a 1/2 x 5/16 channel behind the front ledger under each shelf and the top, between the end ledgers, a 3/8 strip in its mouth", () => {
  const ps = lit();
  assert.deepEqual(ps.filter((p) => p.role.startsWith("light.run.")).map((p) => p.role), ["light.run.1.1", "light.run.1.2", "light.run.top"]);
  assert.deepEqual(bodies(ps, "light.run.top"), [
    "Alu LED Channel 1/2x5/16 - Top 84 4,88,4,4.5,46.1875,46.5",
    "LED Strip 24V - Top 84 4,88,4.0625,4.4375,46.1875,46.25",
  ]);
  assert.deepEqual(bodies(ps, "light.run.1.1"), [
    "Alu LED Channel 1/2x5/16 - Shelf 1 84 4,88,4,4.5,16.1875,16.5",
    "LED Strip 24V - Shelf 1 84 4,88,4.0625,4.4375,16.1875,16.25",
  ]);
  assert.deepEqual(bodies(ps, "light.run.1.2"), [
    "Alu LED Channel 1/2x5/16 - Shelf 2 84 4,88,4,4.5,30.6875,31",
    "LED Strip 24V - Shelf 2 84 4,88,4.0625,4.4375,30.6875,30.75",
  ]);
  const run = item(ps, "light.run.1.1");
  assert.equal(run.name, "LED Strip 24V in Alu Channel 1/2x5/16 - Shelf 1 84");
  assert.deepEqual([run.stock, run.orderedBy, run.process, run.qty], ["led run 24v", "Electrician", "bought", 1]);
  // Behind the front ledger and touching it; its ends on the end ledgers.
  const ledger = (r: string) => worldBox(ps.find((p) => p.role === r) as LinearPart).map((x) => +x.toFixed(4));
  assert.deepEqual(ledger("ledger.1.1.F"), [4, 88, 3, 4, 15.5, 16.5]); // 1 short of each side (R42, Dave 2026-12-11)
  assert.deepEqual([ledger("ledger.1.1.L")[1], ledger("ledger.1.1.R")[0]], [4, 88]);
});

test("a 24 V Class 2 driver sized for the strip, and the switch, where the job puts them; the electrician's parts", () => {
  const ps = lit();
  const d = item(ps, "light.driver"), s = item(ps, "light.switch");
  assert.equal(d.name, "24 V Class 2 LED Driver for 21 ft of 24 V strip (the electrician sizes it by the strip's watts and picks the model)");
  assert.equal(d.where, "Hidden inside the case at x 84, y 18, z 2-1/2 (the job's place, R63); our electrician wires it");
  assert.equal(s.name, "Switch for the lights (the electrician's pick)");
  assert.equal(s.where, "Hidden inside the case at x 86, y 6, z 46 (the job's place, R63); our electrician wires it");
  assert.deepEqual([d, s].map((p) => [p.stock, p.orderedBy, p.qty]), [["led driver 24v", "Electrician", 1], ["led switch", "Electrician", 1]]);
});

test("a 1/2 grommeted hole wherever the job's wire crosses steel: through the shelf, into the back stile's front face", () => {
  const ps = lit();
  const shelf = ps.find((p) => p.role === "shelf.1.1") as SheetPart;
  assert.equal(shelf.name, "16ga Shelf 85.5x16.875 (1 x 1/2 grommet hole)");
  assert.deepEqual(shelf.holes, [{ x: 82.75, y: 15, d: 0.5 }]);
  const stile = ps.find((p) => p.role === "back.stile.R") as LinearPart;
  assert.equal(stile.name, "2x1 Back Stile R 43.5 (1 x 1/2 grommet hole)");
  assert.deepEqual(stile.features, [{ kind: "grommet hole", d: 0.5, face: "-z", at: 8, across: 1 }]);
  assert.deepEqual(ps.filter((p) => p.role.startsWith("light.grommet.")).map((p) => [p.role, p.name, p.where, (p as ItemPart).orderedBy]), [
    ["light.grommet.1", "Grommet for a 1/2 wire hole", "In the 1/2 hole through 16ga Shelf 85.5x16.875 at x 86, y 18, z 16-1/2 (the job's wire route, R63)", "Electrician"],
    ["light.grommet.2", "Grommet for a 1/2 wire hole", "In the 1/2 hole in 2x1 Back Stile R 43.5 at x 88, y 20, z 10 (the job's wire route, R63)", "Electrician"],
  ]);
});

test("a 1/2 grommeted hole through an angle, centred on the outer face of the leg the job names (Dave 2026-12-11: either leg's face)", () => {
  const ps = lit({ ...LIGHTS, grommets: [{ part: "ledger.1.1.F", leg: "front", at: { x: 40, y: 3, z: 15.7 } }] });
  const a = ps.find((p) => p.role === "ledger.1.1.F") as LinearPart;
  assert.equal(a.name, "1x1x1/8 Angle Shelf Ledger 1 Front 84 (1 x 1/2 grommet hole)");
  // The front leg stands upright at y 3 to 3-1/8; its outer face looks to the front, 1 tall, so the hole is centred at z 16 whatever z was given.
  assert.deepEqual(a.features, [{ kind: "grommet hole", d: 0.5, face: "-y", at: 48, across: 0.5 }]); // from its start at x 88, 1 short of the side (R42)
  assert.equal(item(ps, "light.grommet.1").where, "In the 1/2 hole in 1x1x1/8 Angle Shelf Ledger 1 Front 84 (its front leg, centred across it) at x 40, y 3, z 16 (the job's wire route, R63)");
  const up = lit({ ...LIGHTS, grommets: [{ part: "ledger.1.1.F", leg: "up", at: { x: 40, y: 3.2, z: 16.5 } }] }).find((p) => p.role === "ledger.1.1.F") as LinearPart;
  assert.deepEqual(up.features, [{ kind: "grommet hole", d: 0.5, face: "-z", at: 48, across: 0.5 }]);
});

test("a run left out per job: only the runs named are built, and the driver is sized for them", () => {
  const ps = lit({ ...LIGHTS, runs: ["top", 31.0598] });
  assert.deepEqual(ps.filter((p) => p.role.startsWith("light.run.")).map((p) => p.role), ["light.run.1.2", "light.run.top"]);
  assert.match(item(ps, "light.driver").name, /for 14 ft of 24 V strip/);
  // Without lights, nothing of them.
  assert.equal(consoleCase.build(HUTCH).parts.some((p) => p.role.startsWith("light.")), false);
});

test("refused in plain words: nothing to light, a run that is not there, a driver or switch outside the case, a place not given", () => {
  refused(() => lit({ ...LIGHTS, runs: [20] }), /There is no shelf at 20": the runs are "top" and the shelves at 16\.5598 and 31\.0598/);
  refused(() => lit({ ...LIGHTS, runs: ["bottom"] }), /"runs" lists "top" and shelf heights/);
  refused(() => lit({ ...LIGHTS, runs: [] }), /nothing to light/);
  refused(() => lit({ ...LIGHTS, driver: { x: 100, y: 18, z: 2.5 } }), /The driver at x 100, y 18, z 2-1\/2 is outside the case \(x 0 to 92, y 0 to 23, z 0 to 48\): R63 hides it under or inside the piece/);
  refused(() => lit({ ...LIGHTS, switch: { x: 86, y: -2, z: 46 } }), /The switch at x 86, y -2, z 46 is outside the case/);
  refused(() => lit({ switch: LIGHTS.switch }), /Say where the driver goes/);
  refused(() => lit({ driver: LIGHTS.driver }), /Say where the switch goes/);
  refused(() => lit({ ...LIGHTS, colour: "warm" }), /The lights have no setting called "colour"/);
  // A case with no shelf, its top over a drawer row: nothing to light.
  const base = { W: 60, D: 22, H: 36, side_panels: "wood", back: "closed", dividers: true, drawer_row: { face: 6.5, drawers: 2 },
    bays: [{ w: 24, door: { hinge: "L" } }, { w: 24, door: { hinge: "R" } }] };
  refused(() => consoleCase.build({ ...base, lights: LIGHTS }), /nothing to light: the case has no shelf, and lights under the top over a drawer row are not decided/);
  refused(() => consoleCase.build({ W: 48, D: 16, H: 30, back: "closed", bays: [{ w: 38 }], hutch: { d: 7, h: 60, shelves: [] }, lights: LIGHTS }), /Lights with a hutch on the top are not decided/);
});

test("refused in plain words: a grommet hole that is not in steel, not on its part, or does not fit", () => {
  refused(() => lit({ ...LIGHTS, grommets: [{ part: "shelf.9", at: { x: 1, y: 1, z: 1 } }] }), /There is no part "shelf\.9" for a grommet hole/);
  refused(() => lit({ ...LIGHTS, grommets: [{ part: "top.slab", at: { x: 46, y: 10, z: 46.5 } }] }), /A grommet hole goes in steel .* "Ebony Oak Butcher Block Top 92x23x1\.5" is wood/);
  // An angle takes a hole centred on the outer face of either leg (Dave 2026-12-11): the job names the leg by the way its face looks.
  refused(() => lit({ ...LIGHTS, grommets: [{ part: "ledger.1.1.F", at: { x: 40, y: 3, z: 16 } }] }), /Say which leg of 1x1x1\/8 Angle Shelf Ledger 1 Front 84 the hole goes through: "leg": "front" or "up"/);
  refused(() => lit({ ...LIGHTS, grommets: [{ part: "ledger.1.1.F", leg: "sideways", at: { x: 40, y: 3, z: 16 } }] }), /"leg" is the way the leg's outer face looks: up, down, front, back, left or right; "sideways" is not one/);
  refused(() => lit({ ...LIGHTS, grommets: [{ part: "ledger.1.1.F", leg: "back", at: { x: 40, y: 3, z: 16 } }] }), /No leg of 1x1x1\/8 Angle Shelf Ledger 1 Front 84 faces back: its legs' outer faces look front and up/);
  refused(() => lit({ ...LIGHTS, grommets: [{ part: "ledger.1.1.F", leg: "front", at: { x: 40, y: 3.5, z: 16 } }] }), /The grommet hole at x 40, y 3-1\/2, z 16 is not on the front leg's outer face of 1x1x1\/8 Angle Shelf Ledger 1 Front 84/);
  refused(() => lit({ ...LIGHTS, grommets: [{ part: "back.stile.R", leg: "front", at: { x: 88, y: 20, z: 10 } }] }), /"leg" is for an angle: 2x1 Back Stile R 43\.5 is a tube/);
  refused(() => lit({ ...LIGHTS, grommets: [{ part: "ledger.1.1.F", leg: "front", at: { x: 87.9, y: 3, z: 16 } }] }), /runs off the end of 1x1x1\/8 Angle Shelf Ledger 1 Front 84/);
  refused(() => lit({ ...LIGHTS, grommets: [{ part: "shelf.1.1", at: { x: 86, y: 18, z: 20 } }] }), /The grommet hole at x 86, y 18, z 20 is not on 16ga Shelf 85\.5x16\.875/);
  refused(() => lit({ ...LIGHTS, grommets: [{ part: "shelf.1.1", at: { x: 3.4, y: 18, z: 16.5 } }] }), /runs off the edge of 16ga Shelf 85\.5x16\.875/);
  refused(() => lit({ ...LIGHTS, grommets: [{ part: "back.stile.R", at: { x: 89, y: 20.1, z: 10 } }] }), /runs off the face of 2x1 Back Stile R 43\.5/);
  refused(() => lit({ ...LIGHTS, grommets: [{ part: "back.stile.R", at: { x: 88, y: 20.5, z: 10 } }] }), /is not on a face of 2x1 Back Stile R 43\.5/);
  refused(() => lit({ ...LIGHTS, grommets: [LIGHTS.grommets[0], LIGHTS.grommets[0]] }), /The grommet holes at x 86, y 18, z 16-1\/2 and x 86, y 18, z 16-1\/2 in 16ga Shelf 85\.5x16\.875 overlap/);
  refused(() => lit({ ...LIGHTS, grommets: [{ part: "shelf.1.1" }] }), /Each grommet is \{ "part": the part's role, "at": \{ "x", "y", "z" \} \}/);
});

test("the customer's notes say where the lights are and ask for them (R63: ask per job); the shop's note names the parts", () => {
  const p = { ...HUTCH, lights: LIGHTS }, b = consoleCase.build(p), lit = consoleCase.customer(p);
  assert.ok(lit.spec.includes("LED strip lights under the top and every shelf, wired by our electrician; the switch hidden in the cabinet."), lit.spec.join("\n"));
  assert.ok(lit.confirm.includes("Lights under the top and every shelf (shown), or none?"), lit.confirm.join("\n"));
  const one = consoleCase.customer({ ...HUTCH, lights: { ...LIGHTS, runs: [31.0598] } });
  assert.ok(one.confirm.includes(`Lights under the shelf at 31-1/16" (shown), or none?`), one.confirm.join("\n"));
  assert.equal(consoleCase.customer(HUTCH).confirm.some((c) => /Lights/.test(c)), false);
  assert.ok(b.notes.includes("Lights (R63): 3 runs of 24 V LED strip in a 1/2 x 5/16 aluminum channel (shelf 1, shelf 2, top), 21 ft of strip; a 24 V Class 2 driver at x 84, y 18, z 2-1/2 "
    + "and the switch at x 86, y 6, z 46, hidden in the case; 2 grommeted 1/2 wire holes. Our electrician wires it; his time and the parts go on the quote, and whether the client wants lights is asked per job (R63)."), b.notes.join("\n"));
});

test("a light under a shelf moved by hand is told at the shelf's own height (step 2.44g)", () => {
  const lights = { ...LIGHTS, runs: [31.0598], grommets: LIGHTS.grommets.slice(1) };
  const { spec, confirm } = buildDesign({ schema: SCHEMA, customer: "Client A", job: "Lights", item: "Hutch", version: "v1", qty: 1, template: consoleCase.ID,
    params: { ...HUTCH, lights }, overrides: [{ part: "shelf.1.2", move: [0, 0, 2], why: "test" }] }).customer!;
  assert.ok(spec.includes(`LED strip lights under the shelf at 33-1/16", wired by our electrician; the switch hidden in the cabinet.`), spec.join("\n"));
  assert.ok(confirm.includes(`Lights under the shelf at 33-1/16" (shown), or none?`), confirm.join("\n"));
  // Two bays: every shelf that is lit, low to high; two at one height are still two; one that left the case has no height.
  const two = (runs: number[], move: [number, number, number]) => buildDesign({ schema: SCHEMA, customer: "Client A", job: "Lights", item: "Case", version: "v1", qty: 1, template: consoleCase.ID,
    params: { W: 48, D: 20, H: 36, back: "closed", dividers: true, bays: [{ w: 16, shelves: [14, 24] }, { w: 20, shelves: [14] }], lights: { runs, driver: { x: 24, y: 10, z: 30 }, switch: { x: 24, y: 5, z: 30 } } },
    overrides: [{ part: "shelf.1.1", move, why: "test" }] }).customer!.confirm.find((l) => l.startsWith("Lights"));
  assert.equal(two([14], [0, 0, 4]), `Lights under the shelves at 14", 18" (shown), or none?`);
  assert.equal(two([14, 24], [0, 0, 10]), `Lights under the shelves at 14", 24" (shown), or none?`);
  assert.equal(two([14], [0, 0, 0]), `Lights under the shelves at 14" (shown), or none?`);
  assert.equal(two([14], [0, 0, -20]), `Lights under the shelves as drawn, or none?`);
});
