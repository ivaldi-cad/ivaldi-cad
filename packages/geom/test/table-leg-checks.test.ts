// The house-rule checks on the leg table (table.leg@1, DECISIONS 2026-12-11, Leg tables 1 to 7): every check passes
// or says why it does not apply, none skips; R31 (1 in over all round), R17 (the leg tables' gusset counts) and R42
// (the lower shelf and its ledgers) run on it for real; nothing overlaps.
import { test } from "node:test";
import assert from "node:assert/strict";
import { intentOf, Refusal, tableLeg, worldBox, type Part } from "@gerarden-cad/core";
import { runChecks, type Check } from "../src/index.ts";
import { makers } from "./furniture-maker.ts";

const run = (params: Record<string, unknown>, parts?: Part[]) => {
  const d = { template: tableLeg.ID, params };
  return runChecks(parts ?? tableLeg.build(params).parts, intentOf(d));
};
const bad = (cs: Check[]) => cs.filter((c) => c.state === "FAIL" || c.state === "SKIP").map((c) => `${c.state} ${c.rule} ${c.name}: ${c.measured} ${(c.parts ?? []).join("; ")}`);
const find = (cs: Check[], rule: string, name: RegExp) => { const c = cs.find((x) => x.rule === rule && name.test(x.name)); assert.ok(c, `${rule} ${name}`); return c!; };

const CASES: Record<string, unknown>[] = [
  { kind: "coffee" }, { kind: "end" }, { kind: "sofa" },
  { kind: "coffee", lower: "steel" }, { kind: "coffee", lower: "stretcher" }, { kind: "coffee", lower: "none" },
  { kind: "coffee", legs: "1.5x1.5" }, { kind: "end", legs: "1.5x1.5", lower: "shelf" }, { kind: "end", legs: "1.5x1.5", lower: "none" }, { kind: "coffee", legs: "1.5x1.5", lower: "steel" },
  { kind: "sofa", lower: "shelf" }, { kind: "sofa", lower: "steel", L: 180 }, { kind: "sofa", L: 60 },
  { kind: "coffee", top_t: 3, top_wood: "maple butcher block 1.5", finish: "powder-coat", color: "red" },
];

for (const params of CASES) {
  test(`${JSON.stringify(params)}: every check passes or does not apply; nothing skips, nothing overlaps`, () => {
    const cs = run(params);
    assert.deepEqual(bad(cs), []);
    assert.equal(find(cs, "4.3", /No two parts overlap/).state, "PASS");
    assert.equal(find(cs, "4.3", /Nothing floats/).state, "PASS");
    assert.equal(find(cs, "R31", /overhang/).state, "PASS");
    assert.equal(find(cs, "R17", /gussets/).state, "PASS");
    assert.equal(find(cs, "R32", /Legs to the floor/).state, "PASS");
    for (const c of cs) assert.ok(["PASS", "N/A"].includes(c.state), `${c.rule} ${c.name}`);
    for (const c of cs.filter((x) => x.state === "N/A")) assert.ok(c.measured.length > 3, `${c.rule} ${c.name} says why it does not apply`);
  });
}

test("seeded leg tables (the sweep's maker): each one either is refused in plain words or builds with no FAIL and no SKIP", () => {
  for (const seed of [20261211, 7, 42]) {
    const { aLegTable } = makers(seed);
    for (let i = 0; i < 40; i++) {
      const params = aLegTable();
      let parts: Part[];
      try { parts = tableLeg.build(params).parts; } catch (e) { assert.ok(e instanceof Refusal, `${JSON.stringify(params)}: ${(e as Error).message}`); continue; }
      assert.deepEqual(bad(run(params, parts)), [], JSON.stringify(params));
    }
  }
});

test("coffee: R31 measures 1 in all round, R17 counts 3, 3, 2, 2, R42 measures the shelf and its four ledgers", () => {
  const cs = run({ kind: "coffee" });
  assert.match(find(cs, "R31", /overhang/).measured, /left 1\.000, right 1\.000, front 1\.000, back 1\.000/);
  assert.match(find(cs, "R17", /gussets/).measured, /front 3, back 3, left 2, right 2/);
  const shelf = find(cs, "R42", /shelf/i);
  assert.equal(shelf.state, "PASS");
  assert.match(shelf.measured, /41-1\/2 x 17-7\/8/);
  const ledgers = find(cs, "R42", /ledgers/i);
  assert.equal(ledgers.state, "PASS");
  assert.match(ledgers.measured, /4 ledgers/);
});

test("sofa: R17 counts 6 on each long rail (3 in each open span), 2 on each short; the shelf checks do not apply", () => {
  const cs = run({ kind: "sofa" });
  assert.match(find(cs, "R17", /gussets/).measured, /front 6, back 6, left 2, right 2/);
  assert.equal(find(cs, "R42", /shelf/i).state, "N/A");
});

test("a gusset taken away fails R17; a top moved 1/4 fails R31; a shelf moved down into its ledgers fails the overlap and R42", () => {
  const params = { kind: "coffee" };
  const parts = tableLeg.build(params).parts;
  const noGusset = parts.filter((p) => p.role !== "top.gusset.front.2");
  assert.equal(find(run(params, noGusset), "R17", /gussets/).state, "FAIL");
  const moved = parts.map((p) => p.role === "top.slab" && p.shape === "panel" ? { ...p, place: { ...p.place, o: [p.place.o[0] + 0.25, p.place.o[1], p.place.o[2]] as const } } : p);
  assert.equal(find(run(params, moved), "R31", /overhang/).state, "FAIL");
  const shelfIn = parts.map((p) => p.role === "shelf.low" && p.shape === "panel" ? { ...p, place: { ...p.place, o: [p.place.o[0], p.place.o[1], p.place.o[2] - 0.5] as const } } : p);
  const cs = run(params, shelfIn);
  assert.equal(find(cs, "4.3", /No two parts overlap/).state, "FAIL");
  assert.equal(find(cs, "R42", /shelf/i).state, "FAIL");
});

test("a shelf the design asks for and the build leaves out fails R42, not N/A", () => {
  const params = { kind: "coffee" };
  const parts = tableLeg.build(params).parts.filter((p) => p.role !== "shelf.low");
  assert.equal(find(run(params, parts), "R42", /shelf/i).state, "FAIL");
});

test("the frame's corners are mitred 45/45 and its rails stand on the legs' outer faces", () => {
  const parts = tableLeg.build({ kind: "coffee" }).parts;
  for (const r of ["front", "back", "left", "right"]) {
    const p = parts.find((x) => x.role === `frame.rail.${r}`)!;
    assert.ok(p.shape === "linear" && p.ends.every((e) => e.angle === 45));
  }
  const legs = parts.filter((p) => p.role.startsWith("frame.leg.")).map((p) => worldBox(p as never));
  assert.deepEqual([Math.min(...legs.map((b) => b[0])), Math.max(...legs.map((b) => b[1]))], [1, 47]);
});
