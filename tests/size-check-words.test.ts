// K1. A setting belongs to its template. A result belongs to the build that measured it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { describeTemplates, run } from "../packages/cli/src/index.ts";
import { activeRules } from "../packages/core/src/rules/active.ts";
import { loadRuleSet } from "../packages/core/src/rules/load.ts";
import { withRules } from "../packages/core/src/rules/scope.ts";
import { CHECK_IDS } from "../packages/core/src/rules/schema.ts";
import builtIn from "../packages/core/src/rules/gerarden.json" with { type: "json" };
import { checkWords, ruleWords, settingWords } from "../packages/core/src/words/sizes-checks.ts";
import type { Check } from "../packages/geom/src/checks.ts";

test("every template setting reads its own label and help, including its current limits", async () => {
  const list = await run(["templates"]);
  const templates = describeTemplates();
  assert.deepEqual(list.json.templates, templates);
  for (const t of templates) for (const p of t.params) {
    const w = settingWords(p);
    assert.equal(w.name, p.label);
    assert.ok(list.text.includes(p.about), t.id + " " + p.name);
    assert.doesNotMatch(p.about, /\b(?:Client [A-Z]|20\d\d-\d\d-\d\d)\b/);
    if (p.kind === "inches" || p.kind === "count") assert.equal(w.more, p.about);
    else {
      assert.equal([w.line, w.more].filter(Boolean).join(" "), p.about);
      assert.match(w.line, /^[A-Z][^.]*\.$/);
      assert.doesNotMatch(w.line, /JSON|\bR\d+\b/);
      assert.notEqual(w.line, `Sets the ${p.label.toLowerCase()}.`);
    }
  }
});

test("the same setting and rule read a different shop's numbers, then the original ones", () => {
  const head = () => settingWords(describeTemplates().find(t => t.id === "bed.picket@1")!.params.find(p => p.name === "head_h")!);
  const before = head(), stock = ruleWords("stock.length");
  const other = structuredClone(builtIn);
  other.machines.saw.STICK_LENGTH.value = 240;
  other.rules.find(r => r.check === "stock.length")!.name = "Stock up to {STICK_LENGTH:in}";
  withRules(loadRuleSet(other), () => {
    assert.notEqual(head().more, before.more);
    assert.match(head().more, /240"/);
    assert.equal(ruleWords("stock.length")!.name, 'Stock up to 240"');
  });
  assert.deepEqual(head(), before);
  assert.deepEqual(ruleWords("stock.length"), stock);
});

test("the rule name uses the size, count and angle formats accepted by the loader", () => {
  const shop = structuredClone(builtIn);
  shop.numbers.TOE.value = 1.25;
  shop.numbers.DOOR_SWING.value = 90;
  shop.numbers.GUSSET_PER_RAIL.value = 2;
  shop.machines.saw.STICK_LENGTH.value = 240;
  shop.rules.find(r => r.check === "carcass.toe")!.name =
    "{TOE:frac} {TOE:in} {TOE:n3} {TOE:dec} {STICK_LENGTH:ft} {DOOR_SWING:deg} {GUSSET_PER_RAIL:n}";
  withRules(loadRuleSet(shop), () => {
    assert.equal(ruleWords("carcass.toe")!.name, '1-1/4 1-1/4" 1.250 1.25 20 ft 90 degrees 2');
  });
});

test("all shop rules and the checks on a built piece use the words of their source", async () => {
  const names = new Set<string>();
  for (const id of CHECK_IDS) {
    const r = activeRules().rule(id)!;
    const w = ruleWords(id)!;
    assert.ok(w.name.includes(r.name), id);
    assert.equal(w.more, r.code);
    assert.ok(!names.has(w.name), w.name);
    names.add(w.name);
  }
  const file = fileURLToPath(new URL("../fixtures/beds/king.design.json", import.meta.url));
  const out = await run(["check", file]);
  assert.equal(out.exit, 0);
  const rows = out.json.checks as Check[];
  assert.ok(rows.length);
  for (const row of rows) {
    const w = checkWords(row);
    assert.equal(w.name, row.name);
    assert.equal(w.line, row.measured);
    assert.ok(w.more.includes(row.expected));
    for (const text of [w.name, w.line, row.expected]) assert.ok(out.text.includes(text), row.name);
  }
});
