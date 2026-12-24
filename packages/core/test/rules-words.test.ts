// The help words and refusals of the templates follow the rules that are on (step AI3): a shop with another stick, strap or
// bed plate reads the limit its builds hold to. Also here: nothing is kept from the first set a program happens to use.
// Not seen here: a number typed as words that no case below asks about. tests/rules-hardcoded.test.mjs counts those, by file.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import gerarden from "../src/rules/gerarden.json" with { type: "json" };
import { bedPicket, bedPlatform, caseGoods, consoleCase, GERARDEN, loadRuleSet, Refusal, tableConference, tableLeg, wallPanel, type RuleSet } from "../src/index.ts";
import { useRules } from "../src/rules/active.ts";

type J = Record<string, any>;
/** A made-up shop: the built-in numbers with these changed. */
const shop = (numbers: Record<string, number>): RuleSet => {
  const s: J = structuredClone(gerarden);
  Object.assign(s, { id: "test-shop", version: 1, name: "Test Shop" });
  for (const [k, x] of Object.entries(numbers)) (s.numbers[k] ?? s.machines.saw[k]).value = x;
  return loadRuleSet(s);
};
afterEach(() => useRules(GERARDEN));

interface Template { LIMITS: Readonly<Record<string, string>>; build(p: J): unknown }
const steel = { finish: "raw-permalac" };
/** [what, template, its other settings, the setting, which end, the numbers that move it] */
const CASES: [string, Template, J, string, "most" | "least", Record<string, number>[]][] = [
  ["picket bed", bedPicket, { size: "queen", ...steel }, "head_h", "most", [{ STICK_LENGTH: 240 }]],
  ["picket bed", bedPicket, { size: "queen", ...steel }, "rail_z", "least", [{ SHEET_OFF_FLOOR: 2 }, { BED_PLATE_SIDE_H: 6 }]],
  ["platform bed", bedPlatform, { size: "queen", ...steel }, "head_h", "most", [{ STICK_LENGTH: 240 }]],
  ["platform bed", bedPlatform, { size: "queen", ...steel }, "rail_z", "least", [{ SHEET_OFF_FLOOR: 2 }, { BED_PLATE_SIDE_H: 6 }]],
  ["leg table", tableLeg, { kind: "sofa", D: 24, ...steel }, "L", "most", [{ STICK_LENGTH: 240 }, { TOP_OVERHANG: 1.5 }]],
  ["wall panel", wallPanel, { W: 32, H: 32, ...steel }, "H", "most", [{ STICK_LENGTH: 240 }]],
  ["wall panel", wallPanel, { W: 32, H: 32, ...steel }, "W", "most", [{ STRAP_BLANK: 40 }, { STRAP_UNDER: 0.5 }]],
  ["conference table", tableConference, { size: "12ft", ...steel }, "top_l", "most", [{ CONF_TOP_MAX_L: 200 }]],
  ["case", { LIMITS: caseGoods.LIMITS, build: consoleCase.build }, { W: 48, D: 16, H: 34, back: "open", bays: [{ w: 38 }], side_panels: "hrpo", ...steel }, "H", "most", [{ STICK_LENGTH: 240 }]],
  ["case", { LIMITS: caseGoods.LIMITS, build: consoleCase.build }, { W: 48, D: 16, H: 34, back: "open", bays: [{ w: 38 }], side_panels: "mesh", ...steel }, "H", "least", [{ TOE: 3 }, { TOP_T: 2 }]],
  ["conference table", tableConference, { size: "12ft", ...steel }, "top_w", "most", [{ CONF_TOP_MAX_W: 60 }]],
];
const inches = (t: string) => t.split("-").reduce((n, x) => { const [a, b] = x.split("/").map(Number); return n + (b ? a! / b : a!); }, 0);

for (const [what, t, other, key, end, changes] of CASES) for (const numbers of [{}, ...changes]) {
  test(`${what}: ${key} says the limit the build holds to, with ${JSON.stringify(numbers)}`, () => {
    useRules(shop(numbers));
    const said = [...t.LIMITS[key]!.matchAll(new RegExp(`at ${end} (\\d[\\d./-]*)`, "g"))].map((m) => m[1]!);
    assert.equal(said.length, 1, t.LIMITS[key]);
    const limit = inches(said[0]!), past = limit + (end === "most" ? 1 : -1) / 16;
    const why = (x: number): string => { try { t.build({ ...other, [key]: x }); return ""; } catch (e) { if (!(e instanceof Refusal)) throw e; return e.message; } };
    assert.equal(why(limit), "", `${limit} is what the words allow`);
    assert.ok(why(past).includes(said[0]!), `${past} is past it, and the refusal says ${said[0]}: ${why(past) || "it built"}`);
    if ("STICK_LENGTH" in numbers) for (const w of [...Object.values(t.LIMITS), why(past)]) assert.doesNotMatch(w, /24 ft/);
  });
}

test("no template's words name the built-in stick when the shop's is another length", () => {
  useRules(shop({ STICK_LENGTH: 240 }));
  const still = Object.entries({ bedPicket, bedPlatform, tableLeg, wallPanel, tableConference, caseGoods }).filter(([, t]) => Object.values(t.LIMITS).some((w) => /24 ft/.test(w))).map(([k]) => k);
  assert.deepEqual(still, []);
});

// A value kept on first use hides from the test that watches files load. So a program that used the built-in rules first
// must give the shop's answers exactly as one that never did.
test("nothing is kept from the rules used first: every template builds the same in a program that began with another set", () => {
  const ask = (first: boolean) => execFileSync(process.execPath, ["--input-type=module", "-e", `
    const at = (p) => import(new URL(p, ${JSON.stringify(new URL("../src/", import.meta.url).href)}));
    const c = await at("index.ts"), { useRules } = await at("rules/active.ts"), { default: json } = await import(${JSON.stringify(new URL("../src/rules/gerarden.json", import.meta.url).href)}, { with: { type: "json" } });
    const s = structuredClone(json); Object.assign(s, { id: "test-shop", version: 1, name: "Test Shop" });
    for (const [k, e] of Object.entries({ ...s.numbers })) if (e.unit === "lb/in3" || /^WALL_|_T$|LEDGER|FLOOR_|TOE|HOLE_EDGE/.test(k)) e.value *= 1.25;
    s.machines.saw.STICK_LENGTH.value = 270;
    const steel = { finish: "raw-permalac" }, made = [
      ["bedPicket", { size: "queen", ...steel }], ["bedPlatform", { size: "king", ...steel }], ["tableLeg", { kind: "sofa", ...steel }], ["tableLeg", { kind: "coffee", ...steel }],
      ["wallPanel", { W: 32, H: 32, ...steel }], ["tableConference", { size: "10ft", ...steel }],
      ["consoleCase", { W: 57, D: 20, H: 30, bays: [{ w: 14.5, door: { hinge: "L" } }, { w: 14 }, { w: 14.5, door: { hinge: "R" }, shelves: [11] }], side_panels: "wood", back: "closed", dividers: true, ...steel }]];
    const all = () => JSON.stringify(made.map(([k, p]) => { const t = c[k], b = t.build(p); return [k, b, b.parts.map(c.weight), t.LIMITS ?? c.caseGoods.LIMITS]; }).concat([[...c.STOCK]]));
    ${first ? "useRules(c.GERARDEN); all();" : ""}
    useRules(c.loadRuleSet(s)); console.log(all());`], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  const fresh = ask(false);
  assert.ok(fresh.length > 100_000 && (fresh.match(/"role"/g)?.length ?? 0) > 200, "the pieces were built");
  assert.ok(ask(true) === fresh, "a value from the first set is still in use");
});
