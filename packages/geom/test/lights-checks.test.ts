// The house checks on a lit case (R63; DECISIONS 2026-12-10, Client A 11; Dave 2026-12-11): Client A's hutch with its three runs,
// a driver, a switch and two grommeted holes. Every check passes or does not apply and none skips: the strip in its channel is
// one bought run, so it never clashes with itself, and each run touches the ledgers and gussets it sits against without going
// into them. R63's own check: every run a strip in a channel, one driver and one switch, and a 1/2 hole for every grommet the job
// lists. A strip, the driver, the switch, a hole or a grommet taken away is caught.
import { test } from "node:test";
import assert from "node:assert/strict";
import { consoleCase, intentOf, type Box, type Part, type SheetPart } from "@gerarden-cad/core";
import { runChecks } from "../src/index.ts";

const LIGHTS = { driver: { x: 84, y: 18, z: 2.5 }, switch: { x: 86, y: 6, z: 46 },
  grommets: [{ part: "shelf.1.1", at: { x: 86, y: 18, z: 16.5 } }, { part: "back.stile.R", at: { x: 88, y: 20, z: 10 } }] };
const H = { W: 92, D: 23, H: 48, standing: true, top_wood: "ebony oak butcher block 1.5", panel_wood: "ebony oak 3/4", side_panels: "wood", back: "closed",
  dividers: false, shelves: [16.5598, 31.0598], lights: LIGHTS,
  bays: [19, 19, 19, 19].map((w, i) => ({ w, door: { hinge: i % 2 ? "R" : "L", boxes: [{ fill: "glass", h: 42 }] } })) };
const check = (ps: Part[]) => runChecks(ps, intentOf({ template: consoleCase.ID, params: H }));
const r63 = (ps: Part[]) => check(ps).find((c) => c.rule === "R63")!;

test("Client A's lit hutch: every check passes or does not apply; nothing skips; the runs' bodies are in the overlap check", () => {
  const cs = check(consoleCase.build(structuredClone(H)).parts);
  assert.deepEqual(cs.filter((c) => c.state === "FAIL" || c.state === "SKIP").map((c) => `${c.state} ${c.rule} ${c.name}: ${c.measured} ${(c.parts ?? []).join("; ")}`), []);
  const c = cs.find((x) => x.rule === "R63")!;
  assert.deepEqual([c.name, c.state], ["Lights: a strip in a channel on every run, a driver and a switch, a 1/2 hole for every grommet", "PASS"]);
  assert.equal(c.measured, "3 runs, each a strip in its channel; 1 driver, 1 switch; 2 grommets, 2 grommet holes");
  assert.match(cs.find((x) => x.name === "No two parts overlap")!.measured, /bought items' bodies included/);
});

test("an unlit case has no R63 row: lights are asked per job", () => {
  const { lights: _l, ...plain } = H;
  assert.equal(runChecks(consoleCase.build(structuredClone(plain)).parts, intentOf({ template: consoleCase.ID, params: plain })).some((c) => c.rule === "R63"), false);
});

test("caught: a run with its strip taken out of the channel", () => {
  const ps = consoleCase.build(structuredClone(H)).parts.map((p) => p.role === "light.run.1.2" && p.shape === "item" ? { ...p, bodies: p.bodies!.filter((b) => b.what !== "strip") } : p);
  const c = r63(ps);
  assert.equal(c.state, "FAIL");
  assert.deepEqual(c.parts, ["LED Strip 24V in Alu Channel 1/2x5/16 - Shelf 2 84: no strip in its channel"]);
});

test("caught: a strip outside its channel", () => {
  const ps = consoleCase.build(structuredClone(H)).parts.map((p) => p.role === "light.run.top" && p.shape === "item"
    ? { ...p, bodies: p.bodies!.map((b) => b.what === "strip" ? { ...b, box: [4, 88, 5, 5.375, 46.1875, 46.25] as Box } : b) } : p);
  const c = r63(ps);
  assert.equal(c.state, "FAIL");
  assert.deepEqual(c.parts, ["LED Strip 24V in Alu Channel 1/2x5/16 - Top 84: no strip in its channel"]);
});

test("caught: the driver or the switch left off", () => {
  for (const role of ["light.driver", "light.switch"]) {
    const c = r63(consoleCase.build(structuredClone(H)).parts.filter((p) => p.role !== role));
    assert.equal(c.state, "FAIL");
    assert.deepEqual(c.parts, [role === "light.driver" ? "no 24 V Class 2 driver" : "no switch"]);
  }
});

test("caught: a grommet with no hole, and a hole with no grommet", () => {
  const noHole = consoleCase.build(structuredClone(H)).parts.map((p) => p.role === "shelf.1.1" ? { ...(p as SheetPart), holes: [] } : p);
  let c = r63(noHole);
  assert.equal(c.state, "FAIL");
  assert.deepEqual(c.parts, ["16ga Shelf 85.5x16.875 (1 x 1/2 grommet hole): named with 1 grommet hole, has 0", "2 grommets, 1 grommet hole"]);
  c = r63(consoleCase.build(structuredClone(H)).parts.filter((p) => p.role !== "light.grommet.2"));
  assert.equal(c.state, "FAIL");
  assert.deepEqual(c.parts, ["1 grommet, 2 grommet holes"]);
});

test("a grommeted hole through a ledger's front leg (Dave 2026-12-11: either leg's face): every check passes or does not apply", () => {
  const A = { ...H, lights: { ...LIGHTS, grommets: [...LIGHTS.grommets, { part: "ledger.1.1.F", leg: "front", at: { x: 40, y: 3, z: 16 } }] } };
  const cs = runChecks(consoleCase.build(structuredClone(A)).parts, intentOf({ template: consoleCase.ID, params: A }));
  assert.deepEqual(cs.filter((c) => c.state === "FAIL" || c.state === "SKIP").map((c) => `${c.state} ${c.rule} ${c.name}: ${c.measured} ${(c.parts ?? []).join("; ")}`), []);
  assert.match(cs.find((x) => x.rule === "R63")!.measured, /3 grommets, 3 grommet holes$/);
});
