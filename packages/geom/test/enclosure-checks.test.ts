// Client B's fridge bay in its enclosure (Dave 2026-12-10, "His bay as built"): every house check passes or does not
// apply, and R42 measures the divider beside it at 1/2 off the floor (R67), not 1 up off a floor it has none of.
// Checked as a plain bay on the room floor, the same build fails R42. Shop numbers are literals (HANDOFF 8.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { bar, intentOf } from "@gerarden-cad/core";
import { runChecks } from "../src/index.ts";
import { CLIENT_B_BASE } from "../../core/test/client-b-kitchen.ts";

const parts = bar.build(CLIENT_B_BASE).parts;
const run = (checked: Record<string, unknown>) => runChecks(parts, intentOf({ template: bar.ID, params: checked }));

test("his base with the fridge enclosure: every check passes or does not apply, nothing skips", () => {
  const cs = run(CLIENT_B_BASE);
  assert.deepEqual(cs.filter((c) => c.state !== "PASS" && c.state !== "N/A").map((c) => `${c.state} ${c.rule} ${c.name}: ${c.measured}`), []);
  const r42 = cs.find((c) => c.rule === "R42" && c.name === "Floor and dividers fit the case")!;
  assert.match(r42.measured, /; the divider beside the fridge's enclosure 1\/2 off the floor \(the client's choice\)$/);
});

test("checked without the enclosure, its divider fails R42", () => {
  const plain = { ...CLIENT_B_BASE, bays: [{ ...CLIENT_B_BASE.bays[0], appliance: { kind: "fridge", w: 15.75, h: 33.5, on_floor: true } }, ...CLIENT_B_BASE.bays.slice(1)] };
  const r42 = run(plain).find((c) => c.rule === "R42" && c.name === "Floor and dividers fit the case")!;
  assert.equal(r42.state, "FAIL");
  assert.ok(r42.parts!.some((p) => /16ga Divider Fridge .*: -3\.500 up off the floor, wanted 1\.000/.test(p)), r42.parts!.join("\n"));
});
