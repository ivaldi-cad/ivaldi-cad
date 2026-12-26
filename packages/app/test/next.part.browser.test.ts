// All about one part or solid on the new screen (step S4, piece B4): one card for what is picked in the view, the parts list or
// the cut list, by mouse in light and by keys in dark, at 1366 x 768, with the old screen's facts; what a solid is made of; what a
// check expects; and the lists, which keep their place while the whole job is open (step S13a).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Page } from "playwright";
import { buildDesign, cutList, SCHEMA, sketchTools as T, solidsWith, walk, type Design } from "@gerarden-cad/core";
import { initKernel } from "@gerarden-cad/brep";
import { run } from "@gerarden-cad/cli";
import { cutListCSV, shopSolids } from "@gerarden-cad/shop";
import { block as shape, stepBytes } from "../../brep/test/outside-files.ts";
import { fingerprint, keep } from "../../server/src/kept.ts";
import { solidsOf } from "../../server/src/solids.ts";
import { contrast } from "./next.contrast.ts";
import { built, errors, find, frames, LOOKS, open, openDesign, openFile, pane, person, plate, tidy, use } from "./next.page.ts";

after(() => assert.deepEqual(errors, [], "nothing went wrong in any page"));
const shots = process.env.SHOTS;
type Look = (typeof LOOKS)[number];
const start = async (t: { after: (f: () => Promise<void>) => void }, look: Look = "light") => { const who = await person({ colorScheme: look, bypassCSP: true }); t.after(() => who.close()); return open(who); };
const panel = (p: Page) => pane(p, "panel"), about = (p: Page) => panel(p).locator(".about");
const inTree = (p: Page, name: string) => pane(p, "tree").getByRole("button", { name: new RegExp(`^${name}\\s*\\d+$`) });
/** A block w x d x h with its corner at x, y, fully sized. */
const solid = (name: string, x: number, y: number, w: number, d: number, h: number, material?: string) => {
  const sketch = structuredClone(T.rectangle(T.newSketch(`${name} outline`, "top", [x, y, 0]), [0, 0], [w, d]).sketch);
  Object.assign(sketch.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: w }, k7: { size: "l2", value: d } });
  return [sketch, { kind: "extrude", name, sketch: `${name} outline`, distance: h, ...(material ? { material } : {}) }];
};
const folded = [{ kind: "plate", name: "Tray", stock: "sheet 16ga", plane: "top", at: [40, 0, 0.0598], w: 12, h: 6 }, { kind: "flange", name: "Lip", plate: "Tray", edge: "bottom", height: 2, angle: 90, way: "up" }];
/** One of every kind a person can pick. */
async function kinds(): Promise<object[]> {
  await initKernel();
  const bytes = await stepBytes([{ shape: shape(0, 20, 0, 4, 22, 1) }]);
  keep(bytes, "step");
  return [
    { ...plate("Shelf", [0, 0, 0.1196], 24, 8), holes: [{ x: 2, y: 2, d: 0.5 }, { x: 4, y: 2, d: 0.5 }], slots: [{ x: 12, y: 4, w: 2, h: 0.5, r: 0.25 }] },
    { kind: "member", name: "Rail", stock: "tube 1x1 16ga", from: [0, 12, 0.5], to: [24, 12, 0.5] },
    { kind: "member", name: "Brace", stock: "angle 1x1x1/8", from: [0, 16, 0.5], to: [18.3, 16, 0.5] },
    { kind: "plate", name: "Top", stock: "walnut 3/4", plane: "top", at: [0, 30, 0.75], w: 20, h: 10, grain: "lengthwise" },
    ...folded, ...solid("Block", 30, 14, 2, 3, 1), ...solid("Knob", 30, 24, 2, 2, 1, "brass"),
    { kind: "bought", name: "Caster", file: { name: "caster.step", sha256: fingerprint(bytes) } },
  ];
}
/** Every line of the card, by its word. */
const facts = (p: Page) => about(p).evaluate((e) => Object.fromEntries([...e.querySelectorAll("dt")].map((dt) => {
  const dd = dt.nextElementSibling!, pick = dd.querySelector("select");
  return [dt.textContent!, pick ? pick.value : [...dd.childNodes].filter((n) => n.nodeName !== "BUTTON").map((n) => n.textContent).join("")];
})) as Record<string, string>);
/** Whole in sight: inside the part of its panel that scrolls, and under nothing. */
const inSight = (p: Page, what: string) => panel(p).locator(what).first().evaluate((e) => {
  const r = e.getBoundingClientRect(), b = e.closest(".body")!.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 9));
  return r.top >= b.top - 1 && Math.min(r.bottom, r.top + b.height) <= b.bottom + 1 && !!t && (e.contains(t) || t.contains(e));
});
const settled = (p: Page) => p.waitForFunction(() => !document.querySelector(".app.next [aria-busy=true]"));
const focused = (p: Page) => p.evaluate(() => document.activeElement?.closest(".line, tr")?.querySelector("b")?.textContent);
/** Asks what a part is: by the right button, or by the keys on its line in the parts list. */
async function what(p: Page, name: string, look: Look): Promise<void> {
  if (look === "light") { await inTree(p, name).click({ button: "right" }); await p.getByRole("menuitem", { name: "What is it" }).click(); }
  else { await inTree(p, name).focus(); await p.keyboard.press("Shift+F10"); assert.equal(await p.evaluate(() => document.activeElement?.textContent), "What is it", "the first of the menu"); await p.keyboard.press("Enter"); }
  await panel(p).getByRole("region", { name: `About ${name}` }).waitFor({ timeout: 10_000 }).catch(async () => assert.fail(`no card for ${name}: ${await panel(p).textContent()}`));
  await frames(p);
}

const NAMES: [name: string, line: RegExp][] = [["Shelf", /^Laser: 11 ga.* 24 x 8$/], ["Rail", /^1x1.* 24$/], ["Brace", /18-5\/16/], ["Top", /^Wood: .*20 x 10 x 3\/4$/], ["Tray", /^Laser: 16 ga/], ["Block", /^Modelled solids: Block 2 x 3 x 1$/], ["Knob", /^Modelled solids: Knob 2 x 2 x 1$/], ["Caster", /^Hardware: caster\.step/]];
for (const look of LOOKS) test(`all about one part: What is it on the right click menu opens one card, with the old screen's facts for every kind of part (${look})`, { timeout: 180_000 }, async (t) => {
  const p = await start(t, look), said: Record<string, Record<string, string>> = {};
  await openFile(p, `Kinds ${look}`, await kinds());
  await p.getByRole("button", { name: "Close Open and save" }).click();
  await settled(p);
  for (const [name, line] of NAMES) {
    await what(p, name, look);
    await frames(p);
    assert.equal(await about(p).count(), 1, "one card, for what is picked now");
    assert.equal(await focused(p), (said[name] = await facts(p)).Name, `${name}: the keyboard is on its line`);
    assert.match(said[name]!["On the cut list"]!, line);
    assert.ok(await inSight(p, ".line.on .show") , `${name}: its line is in sight`);
    if (["Shelf", "Block", "Caster"].includes(name)) { await tidy(p, name); await contrast(p, `${look}, ${name}`, true); if (shots) await p.screenshot({ path: path.join(shots, `b4-${name.toLowerCase()}-${look}.png`) }); }
  }
  const { Shelf, Rail, Brace, Top, Tray, Block, Knob, Caster } = said as Record<string, Record<string, string>>;
  assert.deepEqual([Shelf!.Size, Shelf!.Holes, Shelf!.Slots, Shelf!.Weight], ["24 x 8", "2", "1", "6.47 lb"]);
  assert.deepEqual([Rail!.Length, Rail!.Cut, Brace!.Length], ["24", "90/90", "18-5/16 [18.3]"]);
  assert.ok(Top!.Grain && Top!.Finish && Top!.Process && Top!["Ordered by"], JSON.stringify(Top));
  assert.deepEqual([Tray!.Size, Tray!["On the cut list"]], ["12 x 6", "Laser: 16 ga 12 x 7-7/8 [7.8923]"]);
  assert.deepEqual([Block!.Size, Block!.Volume, Block!.Material, Block!.Weight, Block!.Made, Block!.Checks], ["2 x 3 x 1", "6.00 cu in", "steel", "1.70 lb", "machined from a block", "Checked with the other parts."]);
  assert.match(Knob!.Weight!, /^Not known: no known density for brass$/);
  assert.equal(Knob!.Volume, "4.00 cu in", "the volume is known without a weight");
  assert.match(Caster!.Weight!, /^Not known/);
  assert.doesNotMatch(Caster!.Checks!, /shop files/, "it never belongs in them");
  // The old screen, of the same design.
  await use(p, "oldscreen");
  await p.locator(".app:not(.next)").waitFor();
  for (const [name] of NAMES) {
    await p.getByRole("tab", { name: /^Parts/ }).click();
    await p.locator("aside").getByRole("button", { name: said[name]!.Name!, exact: true }).click();
    const old = await p.locator("aside table.props").first().evaluate((e) => Object.fromEntries([...e.querySelectorAll("tr")].map((tr) => { const td = tr.querySelector("td")!, pick = td.querySelector("select"); return [tr.querySelector("th")!.textContent!, pick ? pick.value : td.textContent!.replace(/ Show in cut list$/, "")]; }))) as Record<string, string>;
    for (const [k, v] of Object.entries(old)) assert.equal(said[name]![k]?.replace(/ \[[\d.]+\]/g, "").replace("Not known", "").trim(), v.replace(/ \[[\d.]+\]/g, "").replace("Not known: weight not known", "").replace("Not known", "").trim(), `${name}, ${k}`);
  }
});

for (const look of LOOKS) test(`one card for what is picked in the view, the parts list or the cut list: it scrolls into sight, leads to the cut list line, and never speaks for the part before (${look})`, { timeout: 120_000 }, async (t) => {
  const p = await start(t, look), many = Array.from({ length: 30 }, (_, i) => plate(`P${i + 1}`, [0, i * 5, 0.1196], 8 + i / 2, 4));
  await openFile(p, `Many ${look}`, many);
  await p.getByRole("button", { name: "Close Open and save" }).click();
  await settled(p);
  const press = async (name: string) => { if (look === "light") await inTree(p, name).click(); else { await inTree(p, name).focus(); await p.keyboard.press("Enter"); } await frames(p); };
  await use(p, "parts").catch(() => find(p, "parts"));
  for (const name of ["P28", "P2", "P17"]) {
    await press(name);
    assert.deepEqual([await about(p).count(), (await facts(p)).Name!.startsWith(name)], [1, true], name);
    assert.ok(await inSight(p, ".line.on .show"), `${name}: its line is in sight`);
    assert.ok(await inSight(p, ".about"), `${name}: and its card`);
  }
  const go = about(p).getByRole("button", { name: "Show in the cut list" });
  if (look === "light") await go.click(); else { await go.focus(); await p.keyboard.press("Enter"); }
  await panel(p).locator(".cut tr.on").waitFor();
  await frames(p);
  assert.ok(await inSight(p, ".cut tr.on .show"));
  assert.equal(await panel(p).locator(".cut tr.on").evaluate((e) => e.contains(document.activeElement)), true, "the keyboard goes along");
  assert.match((await panel(p).locator(".cut tr.on").textContent())!, /16 x 4/);
  await tidy(p, "the cut list line"); await contrast(p, `${look}, the cut list line`, true);
  if (shots) await p.screenshot({ path: path.join(shots, `b4-cut-list-line-${look}.png`) });
  // From the cut list: a line picks its part, and its card is under it.
  const line = panel(p).locator(".cut .show").first();
  if (look === "light") await line.click(); else { await line.focus(); await p.keyboard.press("Enter"); }
  await frames(p);
  assert.equal(await about(p).count(), 1);
  const now = (await facts(p)).Name!;
  assert.ok(!now.startsWith("P17"));
  assert.equal(await pane(p, "tree").locator(".row.on").count(), 1);
  // Nothing picked: no card. Another design: none of the one before.
  await p.keyboard.press("Escape"); await p.keyboard.press("Escape"); await frames(p);
  assert.equal(await about(p).count(), 0);
  await openFile(p, `Other ${look}`, [plate("P1", [0, 0, 0.1196], 5, 5)]);
  assert.equal(await about(p).count(), 0);
});

for (const look of LOOKS) test(`what a solid is made of: the weight follows, one with no known weight says so, and what cannot be joined is refused in words (${look})`, { timeout: 120_000 }, async (t) => {
  const p = await start(t, look), key = p.keyboard;
  await openFile(p, `Made of ${look}`, [...solid("Block", 0, 0, 2, 3, 1), ...solid("Pad", 40, 0, 2, 2, 1), { kind: "combine", name: "Join", into: "Block", tool: "Pad", op: "join" }, ...solid("Loose", 80, 0, 2, 3, 1)]);
  await p.getByRole("button", { name: "Close Open and save" }).click();
  await settled(p);
  await what(p, "Loose", look);
  const material = about(p).getByLabel("Material", { exact: true });
  const make = async (m: string, more = "") => { if (look === "light") await material.selectOption({ label: m + more }); else { await material.focus(); await key.type(m); await key.press("Enter"); } await settled(p); await frames(p); };
  assert.equal((await facts(p)).Weight, "1.70 lb");
  await make("aluminum");
  assert.deepEqual([(await facts(p)).Material, (await facts(p)).Weight, (await facts(p)).Volume], ["aluminum", "0.58 lb", "6.00 cu in"]);
  await make("brass", " (no weight known)");
  assert.equal((await facts(p)).Weight, "Not known: no known density for brass");
  assert.match((await panel(p).locator(".line.on > .st").textContent())!, /^not weighed$/);
  assert.match((await pane(p, "tree").locator(".sum").textContent())!, /not all weighed/, "never a total that leaves one out");
  await use(p, "undo"); await settled(p);
  await what(p, "Loose", look); // taking back lets go of what is picked
  assert.equal((await facts(p)).Weight, "0.58 lb");
  await what(p, "Block", look);
  await make("aluminum");
  assert.equal(await about(p).getByRole("alert").textContent(), '"Join" joins "Block", which is aluminum, and "Pad", which is steel. One solid is one material: give both the same, or keep them apart.');
  assert.equal((await facts(p)).Material, "steel", "it stays what it was");
  assert.match((await facts(p)).Checks!, /^Not checked yet: .*[^.]\.$/, "a reason that is a sentence has one full stop");
  assert.ok(await inSight(p, ".about [role=alert]"), "in sight");
  await tidy(p, "refused"); await contrast(p, `${look}, refused`, true);
  if (shots) await p.screenshot({ path: path.join(shots, `b4-material-refused-${look}.png`) });
  await what(p, "Loose", look);
  assert.equal(await about(p).getByRole("alert").count(), 0, "it was about the other one");
});

test("a solid that is not built or not checked yet: the card says so, with no size, volume or weight of its own, and nothing late is said of it", { timeout: 120_000 }, async (t) => {
  const p = await start(t), hole = T.circle(T.newSketch("Far", "top", [0, 0, 1]), [9, 9], [9.25, 9]).sketch;
  hole.locks = { k1: { fixed: "p1" }, k2: { size: "o1", value: 0.5 } };
  await openFile(p, "Not built", [plate("Beside", [20, 0, 0.1196]), ...solid("Block", 0, 0, 2, 3, 1), hole, { kind: "hole", name: "Miss", sketch: "Far", into: "Block", depth: "through" }]);
  await p.getByRole("button", { name: "Close Open and save" }).click();
  await settled(p);
  await what(p, "Block", "light");
  const bad = await facts(p);
  assert.match(bad.Weight!, /^Not known: ./);
  assert.match(bad.Checks!, /^Not checked yet: ./);
  assert.doesNotMatch(JSON.stringify(bad), /\b0(\.00)? (lb|cu in)|null|undefined/);
  // The modeller's answer is held back: checking, never checked. Then it comes, for another part's card.
  let go = () => {};
  const free = new Promise<void>((r) => { go = r; });
  await p.route("**/api/solids", async (r) => { await free; await r.continue(); });
  await p.locator('.rule [data-step="Miss"]').click(); await p.keyboard.press("Delete");
  await what(p, "Block", "light");
  await p.waitForFunction(() => /Checking/.test(document.querySelector(".about")?.textContent ?? ""));
  assert.doesNotMatch((await facts(p)).Checks!, /^Checked/);
  await what(p, "Beside", "light");
  go();
  await settled(p); await frames(p);
  assert.match((await facts(p)).Name!, /^Beside|Beside/);
  await what(p, "Block", "light");
  assert.deepEqual([(await facts(p)).Weight, (await facts(p)).Checks], ["1.70 lb", "Checked with the other parts."]);
});

test("the checks say what they expect also when they pass, and that a folded plate is measured as folded; the cut list says what straps and slide plates are cut from", { timeout: 120_000 }, async (t) => {
  const p = await start(t);
  await openFile(p, "Folded", folded.map((d) => ("at" in d ? { ...d, at: [0, 0, 0.0598] } : d)));
  await use(p, "rules");
  const row = panel(p).locator(".line").filter({ hasText: "Z up, base at Z = 0" });
  await row.getByText("Pass").waitFor();
  assert.match((await row.textContent())!, /Expected: ./);
  await row.getByText("For flanged plates, those bounds are the folded shape.").waitFor();
  assert.equal(await panel(p).getByText("those bounds are the folded shape").count(), 1);
  await tidy(p, "the rules"); await contrast(p, "the rules", true);
  await openFile(p, "Flat", [plate("Shelf")]);
  await panel(p).locator(".line").first().waitFor();
  assert.equal(await panel(p).getByText("those bounds are the folded shape").count(), 0, "nothing is folded here");
  // A bed has both kinds of blank.
  await openDesign(p, "Platform bed, king");
  await use(p, "cutlist");
  const heads = await panel(p).locator(".cut th[scope=rowgroup]").allTextContents();
  await use(p, "oldscreen"); await p.getByRole("tab", { name: /^Cut/ }).click();
  const old = await p.locator("aside table.list caption").allTextContents();
  for (const head of ["Straps (58 blanks)", "Slide plates (one to a Blum mount blank)"]) assert.equal(heads.includes(head), old.includes(head), head);
});

for (const look of LOOKS) test(`the parts list says how many parts there are and how many of them are hidden and still counted (${look})`, async (t) => {
  const p = await start(t, look), tree = pane(p, "tree"), sum = () => tree.locator(".sum").textContent();
  await openFile(p, `Count ${look}`, [plate("A"), plate("B", [0, 6, 0.1196]), ...solid("Block", 20, 0, 2, 3, 1)]);
  await settled(p);
  await tree.getByText("3 parts", { exact: true }).waitFor();
  const all = await sum();
  for (const [name, says] of [["A", "3 parts, 1 hidden but counted"], ["Block", "3 parts, 2 hidden but counted"]] as const) {
    const eye = tree.getByRole("button", { name: `Show ${name}`, exact: true });
    if (look === "light") await eye.click(); else { await eye.focus(); await p.keyboard.press("Enter"); }
    await tree.getByText(says, { exact: true }).waitFor();
  }
  assert.equal(await sum(), all, "and weighed");
  await tidy(p, "two hidden"); await contrast(p, `${look}, two hidden`, true);
  // Hidden, it is out of the way of a click where it stood.
  await inTree(p, "B").click(); await p.keyboard.press("Escape"); await p.keyboard.press("Escape");
});

test("Part of E55: with 200 plates the parts list and the timeline are where they were after a look at the whole job, are neither read out nor reached there, and say what changed meanwhile (step S13a)", { timeout: 120_000 }, async (t) => {
  const p = await start(t), at = () => p.evaluate(() => [document.querySelector('[data-pane="tree"] .scroll')!.scrollTop, document.querySelector(".rule .track")!.scrollLeft]);
  await openFile(p, "Place", Array.from({ length: 200 }, (_, i) => ({ ...plate(`P${i + 1}`, [(i % 20) * 3, 0, Math.floor(i / 20) * 3], 2, 2, "front") })));
  await settled(p);
  await p.locator('.rule [data-step="P200"]').click(); await p.keyboard.press("Delete");
  await p.locator('.rule [data-step="P200"]').waitFor({ state: "detached" });
  await p.locator('.rule [data-step="P190"]').click();
  await frames(p);
  const seen = () => inTree(p, "P190").evaluate((e) => { const r = e.getBoundingClientRect(), b = e.closest(".scroll")!.getBoundingClientRect(); return r.top >= b.top - 1 && r.bottom <= b.bottom + 1; });
  assert.ok(await seen(), "the row picked on the timeline comes into sight by itself");
  let was = await at();
  await p.locator('.rule [data-step="P189"]').click(); await frames(p);
  assert.equal((await at())[0], was[0], "a row that is in sight does not move the list");
  await p.locator('.rule [data-step="P190"]').click(); await frames(p);
  was = await at();
  assert.ok(was[0]! > 1000 && was[1]! > 1000, `both are scrolled: ${was}`);
  await use(p, "job");
  await p.getByRole("region", { name: "Laser" }).locator("li").first().waitFor();
  assert.equal(await p.getByRole("complementary", { name: "Parts", exact: true }).count(), 0, "not read out");
  assert.equal(await p.locator('[data-pane="tree"] button:visible, .rule button:visible').count(), 0, "and not reached");
  await tidy(p, "the whole job");
  await p.keyboard.press("Control+z"); // the change that is taken back is P200's
  await p.locator('.view[data-shown="200"]').waitFor();
  await p.getByRole("button", { name: "Model", exact: true }).click();
  await p.locator(".tools").first().waitFor(); await frames(p);
  assert.deepEqual(await at(), was, "at the same place");
  assert.ok(await seen(), "with the picked row in sight");
  await built(p);
  assert.equal(await p.locator(".rule [data-step]").count(), 200);
});

/** Every line of a table of the old screen or a list of the new one that names this, as text. */
const told = (p: Page, what: string, name: string) => p.locator(what).filter({ hasText: name }).first().innerText().then((t) => t.replace(/\s+/g, " "));
test("a solid's card, both cut lists, the command and the exported list say how the shop run makes it, and its exact size, in the same words", { timeout: 180_000 }, async (t) => {
  const p = await start(t);
  const round = T.circle(T.newSketch("Ring", "top", [0, 30, 0]), [1, 1], [2, 1]).sketch;
  round.locks = { k1: { fixed: "p1" }, k2: { size: "o1", value: 2 } };
  const drawn = [...solid("Cover", 0, 0, 8.01, 4, 0.1196), ...solid("Block", 20, 0, 2, 3, 1), round, { kind: "extrude", name: "Puck", sketch: "Ring", distance: 1 }];
  await openFile(p, "Made how", drawn);
  await settled(p);
  // What the run itself writes, from the same steps.
  const design = { schema: SCHEMA, customer: "Shop Stock", job: "Made how", item: "Made how", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn } as unknown as Design;
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-made-")), "made.json");
  t.after(() => fs.rmSync(path.dirname(file), { recursive: true, force: true }));
  fs.writeFileSync(file, JSON.stringify(design));
  await solidsOf({ design });
  const { parts } = buildDesign(design), csv = cutListCSV(cutList(parts), shopSolids(walk(design).drawn, solidsWith(parts)));
  assert.match(csv, /"Cover, steel",8 \[8\.01\] x 4 x 1\/8 \[0\.1196\],"laser, 11 ga"/);
  const how = { Cover: ["8 [8.01] x 4 x 1/8 [0.1196]", "laser, 11 ga"], Block: ["2 x 3 x 1", "machined from a block"], Puck: ["2 x 2 x 1", "not decided yet"] } as const;
  const cmd = (await run(["cutlist", file])).text;
  for (const [name, [size, made]] of Object.entries(how)) {
    await what(p, name, "light");
    const card = await facts(p);
    assert.deepEqual([card.Size, card.Made, card["On the cut list"]], [size, made, `Modelled solids: ${name} ${size}`]);
    assert.doesNotMatch(JSON.stringify(card), /shop files/);
    await about(p).getByRole("button", { name: "Show in the cut list" }).click(); await frames(p);
    const line = await told(p, ".cut tr", `${name} `);
    assert.ok(line.includes(size) && line.includes(`Made: ${made}`), line);
    const said = cmd.split("\n").find((l) => l.trim().startsWith(`${name} `))!;
    assert.ok(said.includes(` ${size} `) && said.trimEnd().endsWith(made), said);
  }
  assert.doesNotMatch(await panel(p).innerText(), /not in the shop files/i);
  await use(p, "oldscreen"); await p.getByRole("tab", { name: /^Cut/ }).click();
  for (const [name, [size, made]] of Object.entries(how)) { const line = await told(p, "aside table.list tbody tr", name); assert.ok(line.includes(size) && line.endsWith(made), line); }
  assert.doesNotMatch(await p.locator("aside").innerText(), /not in the shop files/i);
});

test("Part of E48: while a new material is being looked at, the card does not say how the solid is made", { timeout: 120_000 }, async (t) => {
  const p = await start(t);
  await openFile(p, "Material", solid("Cover", 0, 0, 8, 4, 0.1196));
  await settled(p); await what(p, "Cover", "light");
  assert.equal((await facts(p)).Made, "laser, 11 ga");
  let go = () => {};
  const free = new Promise<void>((r) => { go = r; });
  await p.route("**/api/solids", async (r) => { await free; await r.continue(); });
  await about(p).getByLabel("Material", { exact: true }).selectOption("aluminum");
  await p.waitForFunction(() => /Checking/.test(document.querySelector(".about")?.textContent ?? ""));
  assert.doesNotMatch((await facts(p)).Made!, /laser/);
  go(); await settled(p); await frames(p);
  assert.equal((await facts(p)).Made, "machined from a block", "the laser list has only steel");
});

test("a total that leaves out bought things says it is steel and wood only, over the parts and under the cut list, in the command's words", { timeout: 120_000 }, async (t) => {
  const p = await start(t);
  await openDesign(p, "Platform bed, king");
  await settled(p);
  const tree = pane(p, "tree"), whole = await tree.boundingBox(), shut = await tree.getByRole("button", { name: "Close Parts" }).boundingBox();
  await tree.getByText("The weight is steel and wood only", { exact: true }).waitFor();
  assert.ok(shut!.x + shut!.width <= whole!.x + whole!.width, "and its Close stays in the panel");
  await use(p, "cutlist");
  assert.match((await panel(p).locator(".cut tfoot").textContent())!, /^Total weight, steel and wood only[\d.]+ lb$/);
  await tidy(p, "the bed's weight"); await contrast(p, "the bed's weight", true);
  if (shots) await p.screenshot({ path: path.join(shots, "b4-bed-weight.png") });
  await openFile(p, "All weighed", [plate("Shelf")]);
  await settled(p);
  assert.equal(await tree.getByText("The weight is").count(), 0, "nothing is left out");
  await use(p, "cutlist");
  assert.doesNotMatch((await panel(p).locator(".cut tfoot").textContent())!, /only/);
  await openFile(p, "One brass", [plate("Shelf"), ...solid("Knob", 20, 0, 2, 2, 1, "brass")]);
  await settled(p); await use(p, "cutlist");
  assert.match((await panel(p).locator(".cut tfoot").textContent())!, /^Total weight, steel, wood and solids only.*1 solid not weighed$/);
});

test("a name of 80 letters in one word, and the reason a join is refused, wrap inside the panel at 1366 x 768", { timeout: 120_000 }, async (t) => {
  const p = await start(t), long = "W".repeat(80), pad = "M".repeat(60);
  await openFile(p, "Long", [plate(long, [0, 0, 0.1196]), ...solid("Block", 40, 0, 2, 3, 1), ...solid(pad, 80, 0, 2, 2, 1), { kind: "combine", name: "Join", into: "Block", tool: pad, op: "join" }]);
  await p.getByRole("button", { name: "Close Open and save" }).click(); await settled(p);
  const fits = async (when: string) => assert.deepEqual(await panel(p).locator(".body").evaluate((b) => { const r = b.getBoundingClientRect(); return [b.scrollWidth <= b.clientWidth, [...b.querySelectorAll("*")].filter((e) => e.getBoundingClientRect().right > r.right + 1).map((e) => e.outerHTML.slice(0, 80))]; }), [true, []], when);
  await inTree(p, long).click(); await use(p, "parts").catch(() => find(p, "parts")); await frames(p);
  await fits("the long name");
  await about(p).getByRole("button", { name: "Show in the cut list" }).click(); await frames(p);
  await fits("its card in the cut list");
  await what(p, "Block", "light");
  await fits("the reason the join is refused");
  await about(p).getByRole("button", { name: "Show in the cut list" }).click(); await frames(p);
  await fits("the same in the cut list");
  if (shots) await p.screenshot({ path: path.join(shots, "b4-long-names.png") });
});

test("Part of E55: the cut list line of 200 plates alike has its stock, size, quantity and card in sight together", { timeout: 120_000 }, async (t) => {
  const p = await start(t);
  await openFile(p, "Alike", Array.from({ length: 200 }, (_, i) => plate(`P${i + 1}`, [(i % 20) * 3, 0, Math.floor(i / 20) * 3], 2, 2, "front")));
  await p.getByRole("button", { name: "Close Open and save" }).click(); await settled(p);
  await what(p, "P190", "light");
  await about(p).getByRole("button", { name: "Show in the cut list" }).click(); await frames(p);
  assert.ok(await inSight(p, ".cut tr.on b"), "the stock"); assert.ok(await inSight(p, ".cut tr.on .r"), "the quantity"); assert.ok(await inSight(p, ".about"), "the card");
  assert.match((await panel(p).locator(".cut tr.on").textContent())!, /P1, P2, P3, P4, P5 and 195 more/);
  assert.match((await facts(p)).Name!, /^P190/);
});
