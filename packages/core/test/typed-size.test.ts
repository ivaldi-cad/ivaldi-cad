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

test("Part of E16: each size in a list or a group follows the rule and is named", () => {
  const read = units.typedList;
  for (const [name, text, where] of [["gusset_x", "[11.25, 12.12345]", "gusset_x 2=12.12345"], ["shelves", '["12.12345"]', "shelves 1=12.12345"],
    ["bays", '[{"w": 12.5}, {"w": 12.12345}]', "bays 2 w=12.12345"], ["bays", '[{"w": 12, "drawers": {"faces": [7, "1 + .12345"]}}]', "bays 1 drawers faces 2=1 + .12345"],
    ["lights", '{"driver": {"x": 1.100000}}', "lights driver x=1.100000"]] as const)
    assert.throws(() => read(text, name), (e: Error) => e.message.startsWith(`${where} has too many decimal places. Type at most four`));
  assert.throws(() => read('["1/0"]', "shelves"), /shelves 1=1\/0 is not a size/);
  assert.deepEqual(read('["10 / 3", "12-1/8", 12.1235]', "shelves"), [3.3333, 12.125, 12.1235]);
  // Counts, names, yes or no and a named size in a formula keep their own rule.
  for (const [name, text] of [["drawer_row", '{"face": 7, "drawers": 3, "handle": "none"}'], ["slots", '[{"x": 1, "about": "24"}]'],
    ["lights", '{"runs": ["top", 31.0598]}'], ["bays", '[{"w": "W / 3", "cord_hole": true}]']] as const) assert.deepEqual(read(text, name), JSON.parse(text));
  assert.equal(read("[1,", "shelves"), undefined);
});

test("Only sizes preserve the typed decimal places in a settings group", () => {
  assert.deepEqual(units.typedList('{"face":6.5,"drawers":2.00000}', "drawer_row"), { face: 6.5, drawers: 2 });
  assert.deepEqual(units.typedList('{"face":6.5,"drawers":"2.00000"}', "drawer_row"), { face: 6.5, drawers: "2.00000" });
});

test("List entries take arithmetic and keep the position of scientific notation", () => {
  assert.deepEqual(units.typedList("[10 / 3, 28.5, 45-3/4]", "gusset_x"), [3.3333, 28.5, 45.75]);
  assert.deepEqual(units.typedList('[{"w": 12 1/8, "drawers": 2.00000}]', "bays"), [{ w: 12.125, drawers: 2 }]);
  assert.throws(() => units.typedList("[1e-500]", "gusset_x"), /gusset_x 1=1e-500/);
  assert.throws(() => units.typedList("[1.12500e1,28.5,45.75]", "gusset_x"), /gusset_x 1=1.12500e1 has too many decimal places/);
  assert.equal(units.typedList('{"drawers": 4 / 2}', "drawer_row"), undefined);
});
