// The house checks on Client C's wet bar v8, rebuilt with her three choices (Dave, 2026-12-10): each check measures
// the client's choice and says so, and a choice the design did not make is still a fault.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bar, intentOf, type Part } from "@gerarden-cad/core";
import { runChecks } from "../src/index.ts";
import { CLIENT_C } from "../../core/test/client-c-bar.ts";

const run = (params: Record<string, unknown>, parts?: Part[], choices?: string[]) => {
  const intent = intentOf({ template: bar.ID, params });
  return runChecks(parts ?? bar.build(params).parts, choices ? { ...intent, choices } : intent);
};
const one = (cs: ReturnType<typeof run>, rule: string, name?: RegExp) => cs.find((c) => c.rule === rule && (!name || name.test(c.name)))!;

test("Client C's bar with her three choices: every check passes or does not apply; nothing skips", () => {
  const cs = run(CLIENT_C);
  assert.deepEqual(cs.filter((c) => c.state === "FAIL" || c.state === "SKIP").map((c) => `${c.state} ${c.rule} ${c.name}: ${c.measured} ${(c.parts ?? []).join("; ")}`), []);
  assert.match(one(cs, "R32", /Toe/).measured, /at z 0\.000 \(the client's choice: no toe\)/);
  assert.match(one(cs, "R31").measured, /left 0\.000, right 0\.000, front 1\.000, back 1\.000; top 0\.000 above the leg tops \(the client's choice: flush at the ends\)/);
  assert.match(one(cs, "R17").measured, /^front 3 on 25, back 4 on 78 \(a 82 top\); 4 on the side and depth rails beside the appliances on the room floor/);
  assert.match(one(cs, "R42", /Floor and dividers/).measured, /^1 floor panel, 2 dividers .*every one fits/);
});

test("caught: the same bar checked as if the client had not chosen it fails R31, R32, R17 and R42", () => {
  const cs = run(CLIENT_C, undefined, []);
  for (const [rule, name] of [["R31", undefined], ["R32", /Toe/], ["R17", undefined], ["R42", /Floor and dividers/]] as const) assert.equal(one(cs, rule, name).state, "FAIL", rule);
});

test("caught: a gusset beside a bay on the floor that is not 8 back from the top's front edge", () => {
  const ps = bar.build(CLIENT_C).parts;
  const g = ps.find((p) => p.role === "top.gusset.side.L")!;
  if (g.shape !== "item") g.place = { ...g.place, o: [g.place.o[0], g.place.o[1] + 1, g.place.o[2]] };
  const r17 = one(run(CLIENT_C, ps), "R17");
  assert.equal(r17.state, "FAIL");
  assert.deepEqual(r17.parts, ["11ga Top Gusset 3.72x1 Side L: centred 9.000 back from the top's front edge, wanted 8.000"]);
});
