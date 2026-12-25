import { test } from "node:test";
import assert from "node:assert/strict";
import { dimensionSize, fraction, fractionWithDecimal, decimal, parseInches, isSixteenth, toSixteenths } from "../src/units.ts";

test("fractions to the nearest 1/16, the way the shop reads them", () => {
  assert.equal(fraction(80.6414), "80-5/8");
  assert.equal(fraction(75.75), "75-3/4");
  assert.equal(fraction(62.5), "62-1/2");
  assert.equal(fraction(44), "44");
  assert.equal(fraction(0.3125), "5/16");
  assert.equal(fraction(0.0625), "1/16");
  assert.equal(fraction(3.5294), "3-1/2");
  assert.equal(fraction(3.5769), "3-9/16");
  assert.equal(fraction(-1.25), "-1-1/4");
  assert.equal(fraction(0.01), "0");
  assert.equal(fraction(15.97), "16");
});

test("the model decimal goes in brackets only where the value is not a sixteenth", () => {
  assert.equal(fractionWithDecimal(80.6414), "80-5/8 [80.6414]");
  assert.equal(fractionWithDecimal(80.625), "80-5/8");
  assert.equal(fractionWithDecimal(28), "28");
  assert.equal(decimal(82.82070000001), "82.8207");
  assert.equal(isSixteenth(58.25), true);
  assert.equal(isSixteenth(2.1793), false);
  assert.equal(toSixteenths(80.6414), 1290);
});

test("non-finite measurements display as unknown", () => {
  for (const size of [NaN, Infinity, -Infinity, undefined as unknown as number]) {
    assert.equal(fraction(size), "?");
    assert.equal(fractionWithDecimal(size), "?");
  }
});

test("lengths typed by people read back", () => {
  assert.equal(parseInches("80-5/8"), 80.625);
  assert.equal(parseInches("80 5/8"), 80.625);
  assert.equal(parseInches("5/16"), 0.3125);
  assert.equal(parseInches("44"), 44);
  assert.equal(parseInches("80.6414"), 80.6414);
  assert.throws(() => parseInches("80 inches"), /not a length/);
});

// QA BUG-08: what the editor shows for a size off the sixteenths ("12-1/16 [12.0313]", the cut-list form) reads back as the
// size itself, so retyping a shown value never moves a member's end.
test("the cut-list form reads back as its exact decimal; one whose two halves disagree is not a length", () => {
  for (const x of [12.0313, 0.4489, 9.2798, -1.2533, 80.6414, 80.625, 0]) assert.equal(parseInches(fractionWithDecimal(x)), x, fractionWithDecimal(x));
  assert.equal(parseInches("7/16 [0.4489]"), 0.4489);
  assert.throws(() => parseInches("7/16 [5]"), /not a length/);
  assert.throws(() => parseInches("[0.4489]"), /not a length/);
});

test("a size that is no sixteenth has its exact size beside it, and one that is never does, however the computer rounds it", () => {
  assert.equal(dimensionSize(40.37), "40-3/8 [40.37]");
  assert.equal(dimensionSize(18.34375), "18-3/8 [18.3438]");
  assert.equal(dimensionSize(0.0085), "0.0085");
  assert.equal(dimensionSize(0), "0");
  // Held to four decimals: less than 0.00005 off a sixteenth is that sixteenth, and off nothing is 0.
  assert.deepEqual([0.00004, -0.00004, 12.125016666667, 12.12504, 12.12506, 0.00006].map(dimensionSize), ["0", "0", "12-1/8", "12-1/8", "12-1/8 [12.1251]", "0.0001"]);
  // Sums that miss a sixteenth by a hair in the computer: 0.30000000000000004 + 0.2, and one a hundred thousand times worse.
  assert.equal(dimensionSize(0.1 + 0.2 + 0.2), "1/2");
  assert.equal(dimensionSize(3.7 - 0.2), "3-1/2");
  for (const off of [1e-15, 1e-9, 1e-5, 4e-5]) for (const x of [3.5, 10, 77.0625]) for (const y of [x - off, x + off]) assert.doesNotMatch(dimensionSize(y), /\[/, String(y));
});
