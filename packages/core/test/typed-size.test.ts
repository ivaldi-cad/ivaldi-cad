import { test } from "node:test";
import assert from "node:assert/strict";
import * as units from "../src/units.ts";

test("Part of E16: check literals before arithmetic, round only the final answer", () => {
  for (const t of ["12.12345", "0.00000", "1 + .12345", "W - 1.00001", "12-1/8 [12.12345]"])
    assert.throws(() => units.typedSize(t), /too many decimal places. Type at most four, such as 12.1235/);
  for (const [t, n] of Object.entries({ "12.1235": 12.1235, "3/8": 0.375, "12-1/8": 12.125,
    "4-1/2 + 1/16": 4.5625, "10 / 3": 3.3333, "1/3 + 1/3": 0.6667, "12 - 1/2": 11.5, ".5": 0.5, "12.0001": 12.0001 })) {
    assert.equal(units.typedInches(t), n);
    assert.equal(units.typedInches(units.fractionWithDecimal(n)), n);
  }
  assert.equal(units.typedSize("W / 3"), "W / 3");
  assert.equal(units.parseInches("12.12345"), 12.12345);
  for (const t of ["1/0", "3 / 0", "1 2", ""]) assert.throws(() => units.typedInches(t));
});
