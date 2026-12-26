import { test } from "node:test";
import assert from "node:assert/strict";
import { evalFormula, resolveSizes, renameSize, deleteSize, sizeRows, readSizeText } from "../src/sizes.ts";
import { buildAround, buildDesign, checkDesign, Refusal, SCHEMA, type Design } from "../src/index.ts";

const ev = (t: string, names: Record<string, number> = {}) => evalFormula(t, names);

test("the formula reader: numbers, fractions, mixed numbers, inch and foot marks", () => {
  assert.equal(ev("2"), 2);
  assert.equal(ev("0.75"), 0.75);
  assert.equal(ev("3/4"), 0.75);
  assert.equal(ev("1 1/2"), 1.5);
  assert.equal(ev('1 1/2"'), 1.5);
  assert.equal(ev("6'"), 72);
  assert.equal(ev(`6' 8"`), 80);
  assert.equal(ev(`6' 8 1/2"`), 80.5);
});

test("precedence, brackets, a leading minus and names (any case)", () => {
  assert.equal(ev("2 + 3 * 4"), 14);
  assert.equal(ev("(2 + 3) * 4"), 20);
  assert.equal(ev("-3 + 5"), 2);
  assert.equal(ev("10 - 2 - 3"), 5);
  assert.equal(ev("width - 2 * leg", { width: 38, leg: 2 }), 34);
  assert.equal(ev("Width / 2", { width: 38 }), 19);
});

test("1-1/2 is refused, with both readings named", () => {
  assert.throws(() => ev("1-1/2"), (e: Error) => e instanceof Refusal && /1 1\/2 \(1\.5\)/.test(e.message) && /1 - 1\/2 \(0\.5\)/.test(e.message));
  assert.equal(ev("1 - 1/2"), 0.5);
});

test("broken formulas are refused in plain words", () => {
  assert.throws(() => ev("leg *", { leg: 2 }), /after "leg \*", a number or a name was expected/);
  assert.throws(() => ev("2 3"), /after "2", an operator or the end was expected/);
  assert.throws(() => ev("(2 + 3"), /closing bracket/);
  assert.throws(() => ev("4 / (2 - 2)"), /divides by zero/);
  assert.throws(() => ev("legg"), /"legg" is not a named size/);
  assert.throws(() => ev(""), /empty/);
});

const base = (extra: Partial<Design> = {}): Design => ({
  schema: SCHEMA, customer: "Client A", job: "J1", item: "Shelf", version: "v1", qty: 1,
  template: "blank@1", params: {}, overrides: [], ...extra,
});
const plate = (w: number | string, at: [number | string, number, number] = [0, 0, 0]) =>
  ({ kind: "plate", name: "Top", stock: "sheet 11ga", plane: "front", at, w, h: 10 }) as never;

test("a design with no sizes and no formulas comes back unchanged", () => {
  const d = base({ drawn: [plate(12)] });
  const r = resolveSizes(d);
  assert.equal(r.design, d);
  assert.deepEqual(r.values, {});
});

test("a plate sized by a named size builds the same as one with the number; changing the size changes only its users", () => {
  const sizes = [{ name: "leg", value: 2 }, { name: "top_w", value: "40 - 2 * leg" }];
  const d = base({ sizes, drawn: [plate("top_w", ["leg", 0, 0] as never)] });
  const r = resolveSizes(d);
  assert.deepEqual(r.values, { leg: 2, top_w: 36 });
  assert.deepEqual(r.usedBy.leg, ["size top_w", "Top at"]);
  assert.deepEqual(r.usedBy.top_w, ["Top w"]);
  const same = buildDesign(base({ drawn: [plate(36, [2, 0, 0])] }));
  const built = buildDesign(d);
  assert.ok(built.parts.length === 1);
  assert.deepEqual(built.parts, same.parts);
  assert.equal(built.design.sizes?.length, 2);
  // D5: change leg, and every size that uses it moves; the file keeps what was typed.
  const wider = resolveSizes({ ...d, sizes: [{ name: "leg", value: 3 }, sizes[1]!] });
  assert.equal(wider.values.top_w, 34);
  assert.equal((d.drawn![0] as { w: unknown }).w, "top_w");
});

test("template settings are readable by name", () => {
  const d = base({ params: { width: 38 }, sizes: [{ name: "inner", value: "width - 4" }], drawn: [plate("inner")] });
  assert.equal(resolveSizes(d).values.inner, 34);
});

test("loops, unknown names and bad names are refused", () => {
  const loop = base({ sizes: [{ name: "a", value: "b + 1" }, { name: "b", value: "a + 1" }] });
  assert.throws(() => resolveSizes(loop), /a uses b, and b uses a, so neither has a value/);
  assert.throws(() => resolveSizes(base({ sizes: [{ name: "a", value: "b" }, { name: "b", value: "c" }, { name: "c", value: "a" }] })), { message: "a uses b, b uses c, and c uses a, so none of them has a value." });
  // A size that uses itself, in any case of letters, also when another size is asked for first (step 2.34a).
  const own = "deck uses itself in its own formula, so it has no value.";
  assert.throws(() => resolveSizes(base({ sizes: [{ name: "deck", value: "DECK * 2" }] })), { message: own });
  assert.throws(() => resolveSizes(base({ sizes: [{ name: "top", value: "deck + 1" }, { name: "deck", value: "2 + deck" }] })), { message: own });
  assert.throws(() => resolveSizes(base({ drawn: [plate("legg")] })), /Top w: "legg" is not a named size or a setting/);
  assert.throws(() => resolveSizes(base({ sizes: [{ name: "2x", value: 1 }] })), /name/);
  assert.throws(() => resolveSizes(base({ sizes: [{ name: "A", value: 1 }, { name: "a", value: 2 }] })), /twice/);
  assert.throws(() => resolveSizes(base({ params: { width: 3 }, sizes: [{ name: "Width", value: 1 }] })), /setting of the template/);
});

test("rename rewrites every formula that uses the size; delete of a size in use is refused, naming its users", () => {
  const d = base({ sizes: [{ name: "leg", value: 2 }, { name: "top_w", value: "40 - 2 * LEG" }], drawn: [plate("top_w", ["leg", 0, 0] as never)] });
  const r = renameSize(d, "leg", "post");
  assert.deepEqual(r.sizes!.map((s) => s.name), ["post", "top_w"]);
  assert.equal(r.sizes![1]!.value, "40 - 2 * post");
  assert.equal((r.drawn![0] as { at: unknown[] }).at[0], "post");
  assert.deepEqual(resolveSizes(r).values, { post: 2, top_w: 36 });
  assert.throws(() => deleteSize(d, "leg"), /leg is used by size top_w, Top at/);
  assert.equal(deleteSize({ ...d, sizes: [...d.sizes!, { name: "spare", value: 1 }] }, "spare").sizes!.length, 2);
  assert.throws(() => renameSize(d, "leg", "top_w"), /twice/);
  assert.throws(() => renameSize(d, "leg", "$&x"), /name/);
});

test("checkDesign accepts formulas in drawn parts and keeps them as typed; a negative result is refused with where it came from", () => {
  const d = base({ sizes: [{ name: "w", value: "10 - 12" }], drawn: [plate("w")] });
  assert.throws(() => checkDesign(d), (e: Error) => e instanceof Refusal && /-2/.test(e.message));
  const ok = base({ sizes: [{ name: "w", value: "12" }], drawn: [plate("w")] });
  assert.equal(checkDesign(ok), ok);
});

test("a template setting can be a formula in named sizes; a word that is not a formula is left alone (D5)", () => {
  const d = base({ template: "table-conference@1", params: { L: "span + 12", kind: "queen" }, sizes: [{ name: "span", value: 60 }] });
  const r = resolveSizes(d);
  assert.equal(r.design.params.L, 72);
  assert.equal(r.design.params.kind, "queen"); // not a named size: stays text
  assert.deepEqual(r.usedBy.span, ["setting L"]);
  assert.equal((d.params as { L: unknown }).L, "span + 12"); // the file keeps what was typed
  assert.throws(() => resolveSizes({ ...d, params: { L: "span / 0" } }), /divide|zero/i);
});

test("sizeRows lists each named size with what it comes to and where it is used; a bad list is said once (D5 table)", () => {
  const d = base({ sizes: [{ name: "leg", value: 2, note: "leg stock" }, { name: "top_w", value: "40 - 2 * leg" }], drawn: [plate("top_w")] });
  const t = sizeRows(d);
  assert.equal(t.error, undefined);
  assert.deepEqual(t.rows.map((r) => [r.name, r.comes, r.usedBy]), [["leg", 2, ["size top_w"]], ["top_w", 36, ["Top w"]]]);
  assert.equal(sizeRows({ ...d, sizes: [{ name: "a", value: "b" }] }).error?.includes('"b" is not a named size'), true);
});

test("readSizeText keeps a plain number or fraction as a number and anything else as the formula typed", () => {
  assert.equal(readSizeText(" 1 1/2 "), 1.5);
  assert.equal(readSizeText("3/4"), 0.75);
  assert.equal(readSizeText("12.5"), 12.5);
  assert.equal(readSizeText("width - 2"), "width - 2");
  assert.equal(readSizeText("2 + 3"), "2 + 3");
  assert.throws(() => readSizeText(""), /empty/);
});

test("buildAround, which the screen builds with, works out a setting typed as a formula too", () => {
  const d = base({ template: "case.console@1", params: { W: "span + 12", D: 16, H: 30, back: "closed", finish: "raw-permalac", bays: [{ w: 62 }] }, sizes: [{ name: "span", value: 60 }] });
  const a = buildAround(d), b = buildDesign(d);
  assert.deepEqual(a.parts, b.parts);
});
