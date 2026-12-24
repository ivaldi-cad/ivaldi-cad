// Step AI3: the exact solids are remembered by what they were made from. A part names its stock and the rules say how thick
// that stock is, so what was made under one shop's rules is never handed back under another's.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import gerarden from "../../core/src/rules/gerarden.json" with { type: "json" };
import { checkDrawn, drawnParts, loadRuleSet } from "@gerarden-cad/core";
import { withRules } from "@gerarden-cad/core/rules/scope";
import { initKernel, solids, solidsMade, volumeOf } from "../src/index.ts";

before(() => initKernel());

test("a remembered solid is given back under the rules it was made by, and no others", () => {
  const thicker: any = structuredClone(gerarden);
  Object.assign(thicker, { id: "test-shop", version: 1, name: "Test Shop" });
  thicker.numbers.WALL_16GA.value = 0.12; // made up for the test
  const shop = loadRuleSet(thicker);
  const drawn = drawnParts(checkDrawn([{ kind: "member", name: "Tube", stock: "tube 2x2 16ga", from: [0, 0, 0], to: [10, 0, 0] }]), 0);
  const tube = drawn[0]!;
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is ${b}`);
  const area = (t: number) => 10 * (4 - (2 - 2 * t) ** 2);
  const ours = volumeOf(solids([tube])[0]!.shape);
  near(ours, area(0.0598));
  near(withRules(shop, () => volumeOf(solids([tube])[0]!.shape)), area(0.12));
  const made = solidsMade();
  near(volumeOf(solids([tube])[0]!.shape), ours);
  assert.equal(solidsMade(), made, "the first answer is still remembered");
});
