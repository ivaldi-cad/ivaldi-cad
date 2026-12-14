// A stacked case (Client A 7, DECISIONS 2026-12-10): its doors measured under the mid rail, its shelves above it measured on their
// ledgers like any (R42). Every check passes or does not apply, nothing skips; an open shelf's ledger taken away is caught.
import { test } from "node:test";
import assert from "node:assert/strict";
import { consoleCase, intentOf, type Part } from "@gerarden-cad/core";
import { runChecks } from "../src/index.ts";

const T = { W: 42, D: 24, H: 96, top_wood: "ebony oak butcher block 1.5", panel_wood: "ebony oak 3/4", side_panels: "wood", back: "closed",
  shelf: "wood", shelves: [17.25], stack: { mid: 30, shelves: [31.75, 43.5, 69.5, 82] }, bays: [{ w: 32, door: { pair: true, boxes: [{ fill: "mesh", h: 24.5 }] } }] };
const check = (P: Record<string, unknown>, ps: Part[]) => runChecks(ps, intentOf({ template: consoleCase.ID, params: P }));

for (const shelf of ["wood", "steel"]) {
  test(`a stacked tower with ${shelf} shelves: every check passes or does not apply; nothing skips; the 5 shelves measured`, () => {
    const P = { ...T, shelf };
    const cs = check(P, consoleCase.build(P).parts);
    assert.deepEqual(cs.filter((c) => c.state === "FAIL" || c.state === "SKIP").map((c) => `${c.state} ${c.rule} ${c.name}: ${c.measured} ${(c.parts ?? []).join("; ")}`), []);
    assert.match(cs.find((c) => c.name === "Shelves fit the case")!.measured, /^5 shelves/);
    assert.equal(cs.find((c) => c.rule === "R9" && /^Doors overlap/.test(c.name))!.state, "PASS");
  });
}

test("caught: an open shelf with its front ledger taken away", () => {
  const ps = consoleCase.build(T).parts.filter((p) => p.role !== "ledger.open.3.F");
  const bad = check(T, ps).filter((c) => c.state === "FAIL").flatMap((c) => c.parts ?? []);
  assert.ok(bad.some((x) => /Open Shelf 3.*no ledger along its front edge/.test(x)), bad.join("\n"));
});
