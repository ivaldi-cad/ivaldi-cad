// The counterbore and the countersink of a hole on both screens, in a real browser (step 2.8g): the volumes by hand, the same
// step from both, and what cannot be refused in words that name the box and the range (docs/errors E40).
import { after, test } from "node:test";
import assert from "node:assert/strict";
import type { Locator } from "playwright";
import { box as place, drag, errors, open, person, size, tidy, use } from "./next.page.ts";
import { step, stepOf } from "./next.member.ts";
import { begin, save } from "./next.plate.ts";
import { BLOCK, BORE, centre, choose, clear, HOLE, holds, old, press, ready, says, spot, volumes } from "./next.solid.ts";

after(() => assert.deepEqual(errors, [], "nothing went wrong in any page"));

const SIZES = { sizes: [{ name: "head", value: 1 }, { name: "thick", value: 2 }] };
/** The block is as deep as a named size, or as a formula. */
const small = JSON.parse(JSON.stringify(spot("Small", [6, 2])).replaceAll("0.5", "0.3125")) as object;
const drawn = (distance: string) => [BLOCK[0]!, { ...BLOCK[1], distance }, small, spot("Spot", [3, 2])];
/** What a top 1 across takes beside its 1/2 in hole: a ring that deep, or a cone that ends as wide as the hole. */
const ring = (deep: number, d = 1) => Math.PI / 4 * (d * d - 0.25) * deep, cone = (angle: number, d = 1) => (Math.PI / 12 * (d * d + d / 2 + 0.25) - Math.PI / 16) * (d - 0.5) / 2 / Math.tan(angle * Math.PI / 360);
const BAD = ["0", "-1", "", "0.0000001", "100000", "1/0", "abc"];
const start = async (t: { after: (f: () => Promise<void>) => void }, deep: string) => { const p = await open(await person()); t.after(() => p.context().close()); const got = volumes(p); await begin(p, "Topped", drawn(deep), SIZES); return { p, got }; };
/** Each bad size in a box, and the range said of it: on the new screen in the line under the view, on the old one in the box. */
async function refuses(input: Locator, words: RegExp, good: string, said: (words: RegExp) => Promise<void>, okay: Locator, name: RegExp) {
  for (const v of BAD) {
    await input.fill(v);
    await said(v === "0.0000001" ? /decimal places/ : v === "abc" ? name : words);
    assert.ok(await okay.isDisabled(), `"${v}" cannot be kept`);
  }
  await input.fill(good);
}
const RANGES = { across: (kind: string) => new RegExp(`how far across the ${kind} is, greater than 0 and at most 1000 inches`), deep: /how deep the counterbore is, greater than 0 and at most 1000 inches/, angle: /angle for the countersink from 60 to 120 degrees/ };

test("the new screen: a hole gets a counterbore, then a countersink, by its boxes; bad sizes are refused in words, a name is followed, and it opens again as it was", { timeout: 240000 }, async (t) => {
  const { p, got } = await start(t, "thick"), okay = p.getByRole("button", { name: "Keep it" }), said = async (w: RegExp) => { await p.keyboard.press("Enter"); await says(p, w); }; // as everywhere here, what is wrong is said when it is to be kept
  await step(p, "Spot").click(); await use(p, "hole"); await ready(p);
  await holds(got, "Block", 64 - BORE, "a plain hole");
  await choose(p, "Top", "counterbore"); await ready(p);
  assert.deepEqual([await size(p, "Across").inputValue(), await size(p, "Top depth").inputValue()], ["1", "1/4"], "it starts twice as wide as the hole and half as deep");
  await holds(got, "Block", 64 - BORE - ring(0.25), "with a counterbore");
  await says(p, /^Cuts Block, right through, with a counterbore 1 across and 1\/4 deep\.$/);
  await clear(p, "the boxes of a top"); await tidy(p, "a hole with a top");
  await refuses(size(p, "Across"), RANGES.across("counterbore"), "1", said, okay, /"abc" is not a named size/);
  await refuses(size(p, "Top depth"), RANGES.deep, "2", said, okay, /"abc" is not a named size/);
  await says(p, /the counterbore goes as deep as the part or deeper/); // the block is 2 thick
  await size(p, "Top depth").fill("1/2"); await ready(p);
  await holds(got, "Block", 64 - BORE - ring(0.5), "twice as deep");
  await size(p, "Across").fill("3/8"); await says(p, /the counterbore is 0\.375 across and the hole 0\.5/);
  await choose(p, "Top", "countersink"); await ready(p);
  assert.equal(await size(p, "Top angle").inputValue(), "82");
  await holds(got, "Block", 64 - BORE - cone(82), "with a countersink");
  await refuses(size(p, "Top angle"), RANGES.angle, "90", said, okay, /"abc" is not a named size/);
  await holds(got, "Block", 64 - BORE - cone(90), "at 90 degrees");
  await size(p, "Across").fill("head"); await ready(p);
  await says(p, /with a countersink 1 across at 90 degrees\.$/);
  await press(p, "Row"); await size(p, "Spacing").fill("2"); await ready(p);
  await holds(got, "Block", 64 - 2 * (BORE + cone(90)), "both holes of a row have one");
  await press(p, "Once"); await ready(p);
  await press(p, "Keep it"); await p.locator(".floats").waitFor({ state: "detached" });
  await use(p, "oldscreen"); await p.locator('.timeline [data-step="Hole 1"]').click();
  assert.deepEqual([await old(p).getByLabel("Top", { exact: true }).inputValue(), await old(p).getByLabel("Across").inputValue(), await old(p).getByLabel("Top angle").inputValue()], ["countersink", "head", "90"], "the old screen opens the same hole");
  await old(p).getByRole("button", { name: "Cancel" }).click(); await p.goBack();
  assert.deepEqual(stepOf(await save(p), "Hole 1"), { ...HOLE, countersink: { d: "head", angle: 90 } });
});

test("the new screen: a size called all wins from the word, five decimals are refused as by command, and a formula that cannot be says its own reason", { timeout: 240000 }, async (t) => {
  const p = await open(await person()), got = volumes(p), okay = p.getByRole("button", { name: "Keep it" });
  t.after(() => p.context().close());
  await begin(p, "Words", drawn("2"), { sizes: [...SIZES.sizes, { name: "all", value: 0.5 }] });
  await step(p, "Spot").click(); await use(p, "hole"); await ready(p);
  await size(p, "Deep").fill("all"); await ready(p);
  await holds(got, "Block", 64 - BORE / 4, "1/2 deep, as the size says");
  await says(p, /^Cuts Block, 1\/2 deep\.$/);
  await size(p, "Deep").fill("all the way"); await ready(p);
  await holds(got, "Block", 64 - BORE, "the words that are no size still go right through");
  const refused = async (label: string, typed: string, words: RegExp, good: string) => {
    await size(p, label).fill(typed); await p.keyboard.press("Enter"); await says(p, words);
    assert.ok(await okay.isDisabled(), `${label} ${typed} cannot be kept`);
    await size(p, label).fill(good); await ready(p);
  };
  const REASONS = [["noSuchSize", /^"noSuchSize" is not a named size or a setting\. The named sizes are head, thick, all\.$/], ["head / 0", /^The formula "head \/ 0" divides by zero\.$/]] as const;
  await choose(p, "Top", "counterbore"); await ready(p);
  for (const [label, typed, good] of [["Deep", "0.71235", "all"], ["Across", "1.12345", "1"], ["Top depth", "0.12345", "1/4"]] as const) {
    await refused(label, typed, new RegExp(`^${typed.replace(".", "\\.")} has too many decimal places\\. Type at most four`), good);
    for (const [bad, words] of REASONS) await refused(label, bad, words, good);
  }
  await choose(p, "Top", "countersink"); await ready(p);
  for (const label of ["Across", "Top angle"]) for (const [bad, words] of REASONS) await refused(label, bad, words, label === "Across" ? "1" : "82");
  await press(p, "Keep it"); await p.locator(".floats").waitFor({ state: "detached" });
  assert.deepEqual(stepOf(await save(p), "Hole 1"), { ...HOLE, depth: "all", countersink: { d: 1, angle: 82 } });
});

test("the new screen: a hole picked on the bottom by keyboard gets its top there, and a top over the edge, into its neighbour or off its face says what to move", { timeout: 240000 }, async (t) => {
  const { p, got } = await start(t, "thick"), okay = p.getByRole("button", { name: "Keep it" });
  await p.keyboard.press("h"); await p.keyboard.press("ArrowDown");
  for (let i = 0; i < 12 && await p.evaluate(() => document.activeElement?.getAttribute("aria-label")) !== "Bottom of Block"; i++) await p.keyboard.press("ArrowDown");
  assert.equal(await p.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Bottom of Block");
  await p.keyboard.press("Enter"); await ready(p);
  await size(p, "X").fill("1"); await size(p, "Y").fill("1"); await size(p, "Size").fill("1/2"); await ready(p);
  await choose(p, "Top", "counterbore"); await ready(p);
  await holds(got, "Block", 64 - BORE - ring(0.25), "a counterbore from below");
  await choose(p, "Top", "countersink"); await ready(p);
  await holds(got, "Block", 64 - BORE - cone(82), "a countersink from below");
  await size(p, "X").fill("3/8"); await says(p, /circle \w+, at 0\.375, 1 in the sketch, does not lie whole on one flat face.*needs 0\.5 of flat face.*Move that centre/);
  assert.ok(await okay.isDisabled(), "over the edge");
  await size(p, "X").fill("1"); await ready(p);
  await press(p, "Row"); await size(p, "Spacing").fill("3/4"); await says(p, /run into each other: their centres are 0\.75 apart.*Put the centres more than 1 apart/);
  assert.ok(await okay.isDisabled(), "into its neighbour");
  await size(p, "Spacing").fill("2"); await ready(p);
  await holds(got, "Block", 64 - 2 * (BORE + cone(82)), "a row from below");
  await press(p, "Once"); await ready(p);
  await press(p, "Keep it"); await p.locator(".floats").waitFor({ state: "detached" });
  // On top, then the block gets thinner: the top is refused where it stands.
  await step(p, "Spot").click(); await use(p, "hole"); await ready(p); await choose(p, "Top", "counterbore"); await ready(p);
  await press(p, "Keep it"); await p.locator(".floats").waitFor({ state: "detached" });
  await step(p, "Block").dblclick(); await size(p, "Thick").fill("1-7/8");
  await says(p, /in the place of thick; Esc leaves thick\.$/); // typed over, the name goes just as when the arrow is pulled
  await press(p, "Keep it"); await p.locator(".floats").waitFor({ state: "detached" });
  await p.locator('[data-step="Hole 2"][data-state="broken"][title*="it is 0.125 off it. Put \\"Spot\\" on the top of Block, at Z 1.875"]').waitFor();
});

test("the new screen: an extrude held by a name shows the name, and while its arrow is pulled it says that the name goes; Esc leaves it", { timeout: 240000 }, async (t) => {
  const { p, got } = await start(t, "thick"), pull = async () => drag(p, await centre(p.locator(".pull .hold")), 0, -40);
  await holds(got, "Block", 64, "as saved");
  await step(p, "Block").dblclick(); await size(p, "Thick").waitFor();
  assert.equal(await size(p, "Thick").inputValue(), "thick");
  await says(p, /2 thick\.$/);
  const was = (await place(p, ".pull circle")).y;
  await pull(); await says(p, /^A new part, \S+ thick\. Keeping it puts a plain size in the place of thick; Esc leaves thick\.$/);
  assert.notEqual(await size(p, "Thick").inputValue(), "thick");
  await p.keyboard.press("Escape"); await p.locator(".floats").waitFor({ state: "detached" });
  assert.doesNotMatch(await p.locator(".nx .word").textContent().catch(() => "") ?? "", /plain size/);
  await step(p, "Block").dblclick(); await size(p, "Thick").waitFor();
  assert.equal(await size(p, "Thick").inputValue(), "thick", "Esc left the name");
  assert.ok(Math.abs((await place(p, ".pull circle")).y - was) < 3, "and the arrow where it was");
});

test("the old screen: the same two tops from the hole's own dialog, with the same step, the same volumes and the same words for what cannot be", { timeout: 240000 }, async (t) => {
  const { p, got } = await start(t, "head * 0 + thick / 2 + 1"), box = (label: string) => old(p).getByLabel(label, { exact: true }), okay = old(p).locator("[data-solid-ok]");
  const said = (w: RegExp) => old(p).getByRole("alert").filter({ hasText: w }).waitFor();
  await use(p, "oldscreen"); await p.locator("[data-hole]:enabled").click();
  // A 5/16 hole starts at half as deep, which has more places than a person may type: it is not refused for that.
  await old(p).getByLabel("Circle sketch").selectOption("Small"); await box("Top").selectOption("counterbore");
  assert.equal(await box("Top depth").inputValue(), "0.15625"); await old(p).locator("[data-solid-ok]:enabled").waitFor();
  await box("Top").selectOption("plain"); await old(p).getByLabel("Circle sketch").selectOption("Spot");
  await box("Top").selectOption("counterbore");
  await holds(got, "Block", 64 - BORE - ring(0.25), "with a counterbore");
  await refuses(box("Across"), RANGES.across("counterbore"), "1", said, okay, /"abc" is not a named size/);
  await refuses(box("Top depth"), RANGES.deep, "2", said, okay, /"abc" is not a named size/);
  await said(/the counterbore goes as deep as the part or deeper/);
  await box("Top").selectOption("countersink");
  await holds(got, "Block", 64 - BORE - cone(82), "with a countersink");
  await refuses(box("Top angle"), RANGES.angle, "90", said, okay, /"abc" is not a named size/);
  await box("Across").fill("head"); await holds(got, "Block", 64 - BORE - cone(90), "at 90 degrees");
  await old(p).locator("[data-solid-ok]:enabled").click(); await old(p).waitFor({ state: "detached" });
  assert.match((await p.locator('.timeline [data-step="Hole 1"]').getAttribute("title"))!, /through, with a countersink head across at 90 degrees/);
  // The size that holds it changes, and a top made smaller than its hole is said on the step.
  await p.getByRole("tab", { name: /^Parameters/ }).click();
  const head = p.getByLabel("Value of head");
  await head.fill("1-1/4"); await head.press("Enter");
  await holds(got, "Block", 64 - BORE - cone(90, 1.25), "it follows the size");
  await head.fill("1/4"); await head.press("Enter");
  await p.locator('.timeline [data-step="Hole 1"][data-state="broken"][title*="wider than the hole"]').waitFor();
  await head.fill("1"); await head.press("Enter");
  await holds(got, "Block", 64 - BORE - cone(90), "and is good again");
  assert.deepEqual(stepOf(await save(p), "Hole 1"), { ...HOLE, countersink: { d: "head", angle: 90 } });
});
