// Every shelf on four angle ledgers (Dave 2026-12-11, in a popup: "Add front and back ledgers"): the two end ledgers of
// 2026-12-10 and one along its front and one along its back, 1 short of each wall (side or divider), 2 short of the space (R42;
// Dave 2026-12-11, "2 short, as R42"), each in the inch the end ledgers
// leave at the depth ID's front and back, the top at the shelf's underside, the heel at the shelf's edge. Client B's
// upper (36 wide, a 26 bay, shelves at 13 and 24). Shop numbers are literals (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { consoleCase, worldBox, type Part } from "../src/index.ts";
import { CLIENT_B_UPPER } from "./client-b-kitchen.ts";

const box = (ps: Part[], role: string) => {
  const p = ps.find((q) => q.role === role);
  assert.ok(p && p.shape !== "item", `no ${role}`);
  return worldBox(p as Exclude<Part, { shape: "item" }>).map((x) => +x.toFixed(4));
};
const named = (ps: Part[], role: string) => ps.find((q) => q.role === role)!.name;

test("each shelf on four ledgers: the ends front to back, the front and back 2 short of the space (R42)", () => {
  const ps = consoleCase.build(CLIENT_B_UPPER).parts;
  assert.deepEqual(box(ps, "ledger.1.1.L"), [3, 4, 4, 20, 12, 13]);
  assert.deepEqual(box(ps, "ledger.1.1.F"), [4, 32, 3, 4, 12, 13]);
  assert.deepEqual(box(ps, "ledger.1.1.B"), [4, 32, 20, 21, 12, 13]);
  assert.deepEqual(box(ps, "ledger.1.2.F"), [4, 32, 3, 4, 23, 24]);
  assert.equal(named(ps, "ledger.1.1.F"), "1x1x1/8 Angle Shelf Ledger 1 Front 28");
  assert.equal(named(ps, "ledger.1.2.B"), "1x1x1/8 Angle Shelf Ledger 2 Back 28");
  assert.equal(ps.filter((p) => /^ledger\./.test(p.role)).length, 8);
});
