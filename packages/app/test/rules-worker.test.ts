// Step AI3: the page's worker starts with no rules. It builds only by the set it was sent and under that set's key, and
// refuses in words without one. It never uses the built-in rules in place of the shop's.
import { test } from "node:test";
import assert from "node:assert/strict";
import { GERARDEN, loadRuleSet, SCHEMA, type Part } from "@gerarden-cad/core";
import gerarden from "../../core/src/rules/gerarden.json" with { type: "json" };

type J = Record<string, any>;
const said: J[] = [];
Object.assign(globalThis, { self: globalThis, postMessage: (m: J) => { said.push(m); } });
await import("../src/worker.ts");
const tell = (data: unknown): J | undefined => { said.length = 0; (globalThis as unknown as { onmessage(e: unknown): void }).onmessage({ data }); return said[0]; };
const design = { schema: SCHEMA, customer: "TEST", job: "J", item: "I", version: "v1", qty: 1, template: "case.console@1", overrides: [],
  params: { W: 48, D: 16, H: 34, back: "closed", bays: [{ w: 18 }, { w: 18 }], dividers: false, finish: "raw-permalac" } };
const s: J = structuredClone(gerarden);
Object.assign(s, { id: "test-shop", version: 1, name: "Test Shop" });
s.numbers.TOE.value = 3;
const shop = loadRuleSet(s).key, ask = (key: string | undefined, seq = 1) => tell({ seq, key, design })!;
/** The lowest sheet: the floor, over the kick. */
const floor = (a: J) => Math.min(...(a.model.parts as Part[]).filter((p) => p.shape === "sheet").map((p) => (p as J).place.o[2] as number));

test("the worker builds only by the set it was sent, under its key", (t) => {
  t.mock.method(console, "error", () => {});
  const refused = (a: J) => { assert.equal(a.ok, false); assert.match(a.err, /does not have the shop's rules, so nothing was built/); };
  refused(ask(GERARDEN.key)); refused(ask(undefined));
  const plate = { kind: "plate", name: "P", stock: "sheet 11ga", plane: "top", at: [0, 0, 1], w: 4, h: 4 };
  assert.deepEqual(tell({ ghost: 1, key: GERARDEN.key, drawn: [plate] })!.shown, []);
  assert.equal(tell({ rules: { key: GERARDEN.key, rules: gerarden } }), undefined);
  const mine = ask(GERARDEN.key);
  assert.equal(mine.ok, true, mine.err); assert.equal(mine.key, GERARDEN.key);
  assert.equal(tell({ ghost: 2, key: GERARDEN.key, drawn: [plate] })!.shown.length, 1);
  refused(ask(shop)); // the page has the shop's rules and this worker does not yet
  tell({ rules: { key: shop, rules: s } });
  const theirs = ask(shop);
  assert.equal(theirs.key, shop);
  assert.equal(floor(theirs), floor(mine) + 1, "the floor is an inch higher, over the shop's kick");
  refused(ask(GERARDEN.key));
  tell({ rules: { key: shop, rules: { ...s, numbers: {} } } }); // a set that did not arrive whole leaves it with none
  refused(ask(shop));
});
