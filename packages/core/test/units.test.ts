import { test } from "node:test";
import assert from "node:assert/strict";
import { fraction, fractionWithDecimal, decimal, parseInches, isSixteenth, toSixteenths } from "../src/units.ts";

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
