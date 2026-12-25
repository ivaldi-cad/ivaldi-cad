// The flat view and the timeline's small cards on the new screen (step S4, piece B6): each line of the list by mouse in light and by
// keyboard in dark, at 1366 x 768. The flat on screen is held to the laser file made from the same design, and to a flat worked out by hand.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { Page } from "playwright";
import { SCHEMA } from "@gerarden-cad/core";
import { contrast } from "./next.contrast.ts";
import { built, done, errors, find, frames, holdBuilder, letGo, LOOKS, open, openFile, pane, person, plate, size, tidy, url, word } from "./next.page.ts";

const data = process.env.IVALDI_DATA!, shots = process.env.SHOTS;
after(() => assert.deepEqual(errors, [], "nothing went wrong in any page"));
type Look = (typeof LOOKS)[number];
type T = { after: (f: () => Promise<void>) => void };
const start = async (t: T, look: Look = "light", more = {}) => { const who = await person({ colorScheme: look, bypassCSP: true, ...more }); t.after(() => who.close()); return open(who); };
const picture = async (p: Page, name: string) => { if (shots) await p.screenshot({ path: path.join(shots, `${name}.png`) }); };
const fine = async (p: Page, when: string) => { await tidy(p, when); await contrast(p, when, true); };

const tray = { kind: "plate", name: "Tray", stock: "sheet 16ga", plane: "top", at: [0, 0, 0.0598], w: "span", h: 6 };
const lip = { kind: "flange", name: "Lip", plate: "Tray", edge: "bottom", height: "deep * 2", angle: 90, way: "up" };
const back = { kind: "flange", name: "Back", plate: "Tray", edge: "top", height: 1.5, angle: 90, way: "down" };
/** Named sizes and a formula in every design here: a flat drawn from the name instead of its value would show. */
const sizes = [{ name: "span", value: 12 }, { name: "deep", value: 1 }];
/** What a 90 degree bend in 16ga steel takes off, by hand from the published table: inside radius 0.0598, K 0.4. */
const OFF = 2 * (0.0598 + 0.0598) - Math.PI / 2 * (0.0598 + 0.4 * 0.0598);
const flat = (p: Page) => pane(p, "panel").locator(".flat");
const drawing = (p: Page) => flat(p).getByRole("img");
const shows = async (p: Page, name: string, w: number, h: number) => {
  await pane(p, "panel").getByRole("img", { name: `Flat pattern of ${name}, ${w} × ${+h.toFixed(3)} in` }).waitFor();
  const seen = (await drawing(p).getAttribute("viewBox"))!.split(" ").map(Number);
  assert.ok(Math.abs(seen[2]! - w) < 1e-6 && Math.abs(seen[3]! - h) < 1e-6, `${seen} is not ${w} x ${h}`);
};
const none = async (p: Page, says: RegExp) => { await pane(p, "panel").getByRole("status").filter({ hasText: says }).waitFor(); assert.equal(await drawing(p).count(), 0, "no flat stands beside those words"); };
const step = (p: Page, name: string) => p.locator(`.rule [data-step="${name}"]`);
const card = (p: Page) => p.locator(".nx .card");
const active = (p: Page) => p.evaluate(() => document.activeElement?.textContent ?? "");
/** Presses it: by the mouse, or with the keyboard on it. */
const press = async (p: Page, what: ReturnType<Page["locator"]>, look: Look) => { if (look === "light") await what.click(); else await what.press("Enter"); await frames(p); };
const flatTool = async (p: Page, look: Look) => { if (look === "light") return void await find(p, "unfold"); await p.keyboard.press("Control+k"); await p.keyboard.type("Flat pattern"); await p.keyboard.press("Enter"); await frames(p); };

for (const look of LOOKS) test(`the flat stands beside the folded part and follows what is picked: its size, its bend lines, how the bend was worked out (${look})`, { timeout: 120_000 }, async (t) => {
  const p = await start(t, look);
  const box = { ...tray, name: "Box", at: [20, 0, 0.0598], w: 8 }, side = { ...lip, name: "Side", plate: "Box", height: 1 };
  await openFile(p, `Flats ${look}`, [tray, lip, back, box, side, plate("Plain", [40, 0, 0.1196])], { sizes });
  await done(p, 6);
  await flatTool(p, look);
  await none(p, /^Pick a bent part first/);
  await fine(p, "nothing picked");
  await press(p, step(p, "Tray"), look);
  await shows(p, "Tray", 12, 6 + 2 + 1.5 - 2 * OFF);
  const lines = drawing(p).locator("[data-bend]"), rows = flat(p).locator(".bends button");
  assert.equal(await lines.count(), 2);
  assert.deepEqual((await rows.allTextContents()).sort(), ["Backdown 90°", "Lipup 90°"]);
  assert.match((await flat(p).textContent())!, /Published bend defaults.*published numbers, not calibrated/);
  assert.match((await flat(p).textContent())!, /Not saved yet\. The laser file is made from a saved version\./);
  const dash = await lines.evaluateAll((all) => all.map((e) => getComputedStyle(e).strokeDasharray));
  assert.notEqual(dash[0], dash[1], "up and down differ in more than color");
  // Pointing at a line in the list lights it in the flat, and the other way round.
  const lit = async () => [await drawing(p).locator(".lit [data-bend]").evaluateAll((all) => all.map((e) => e.getAttribute("data-bend"))), await flat(p).locator(".bends .lit b").allTextContents()];
  const row = rows.filter({ hasText: "Lip" });
  if (look === "light") {
    await row.hover(); assert.deepEqual(await lit(), [["bottom"], ["Lip"]]);
    const r = (await drawing(p).locator('[data-bend="top"]').boundingBox())!;
    await p.mouse.move(r.x + r.width / 3, r.y + 4);
    assert.deepEqual(await lit(), [["top"], ["Back"]], "from the drawing, a few pixels beside the line");
    await p.mouse.move(5, 300); assert.deepEqual(await lit(), [[], []]);
  } else { await row.focus(); assert.deepEqual(await lit(), [["bottom"], ["Lip"]]); }
  await fine(p, "the flat");
  await picture(p, `b6-flat-${look}`);
  await press(p, row, look);
  assert.equal(await step(p, "Lip").getAttribute("aria-pressed"), "true", "a line pressed picks its flange on the timeline");
  await p.mouse.move(5, 300);
  await step(p, "Lip").focus();
  assert.deepEqual(await lit(), [["bottom"], ["Lip"]], "and it stays lit");
  // Another part, a flange that stands for its plate, and a part with no bend.
  await press(p, step(p, "Box"), look); await shows(p, "Box", 8, 6 + 2 * 0.5 - OFF);
  await press(p, step(p, "Lip"), look); await shows(p, "Tray", 12, 6 + 2 + 1.5 - 2 * OFF);
  await press(p, step(p, "Plain"), look); await none(p, /^Plain is not bent/);
  // Rolled back to before the flange it says why, and does not leave the old flat there.
  await press(p, step(p, "Tray"), look);
  await p.getByRole("slider", { name: "Built up to here" }).press("Home");
  await none(p, /rolled back to before Lip/);
  assert.match((await word(p))!, /saving keeps every step/);
  await p.getByRole("slider", { name: "Built up to here" }).press("End");
  await shows(p, "Tray", 12, 6 + 2 + 1.5 - 2 * OFF);
  // Escape goes one step back: out of the window it closes the page, and what is picked stays.
  await rows.first().focus(); await p.keyboard.press("Escape"); await frames(p);
  assert.equal(await pane(p, "panel").count(), 0);
  assert.equal(await step(p, "Tray").getAttribute("aria-pressed"), "true");
});

test("Part of E50: the flat on screen is the laser file's, line for line, and the one worked out by hand from the bend table; with named sizes and a formula", { timeout: 180_000 }, async (t) => {
  const p = await start(t), file = path.join(data, "designs", "Synthetic", "Bent job", "Tray v1.json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ schema: SCHEMA, customer: "Synthetic", job: "Bent job", item: "Tray", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], sizes, drawn: [{ ...tray, holes: [{ x: 3, y: 3, d: 0.5 }] }, lip] }));
  await p.reload(); await built(p);
  await p.locator(".doc").click();
  await p.getByLabel("Find a design").fill("Synthetic: Tray"); await p.locator(".line .show").first().click();
  await done(p, 2);
  await flatTool(p, "light");
  const h = 6 + 2 - OFF, y = 2 - OFF / 2;
  await shows(p, "Tray", 12, h);
  const bend = await drawing(p).locator("[data-bend]").evaluate((e) => ["x1", "y1", "x2", "y2"].map((k) => Number(e.getAttribute(k))));
  [0, y, 12, y].forEach((want, i) => assert.ok(Math.abs(bend[i]! - want) < 1e-6, `bend ${bend} by hand ${y}`));
  assert.doesNotMatch((await flat(p).textContent())!, /Not saved/);
  const d = (await drawing(p).locator("path").getAttribute("d"))!;
  await p.keyboard.press("Control+k"); await p.keyboard.type("Shop files"); await p.keyboard.press("Enter");
  await pane(p, "panel").getByLabel("Your name", { exact: true }).fill("Tester"); await pane(p, "panel").getByLabel("Why", { exact: true }).fill("Compare"); await p.keyboard.press("Enter");
  await pane(p, "panel").getByRole("region", { name: "Shop results" }).waitFor({ timeout: 60_000 });
  const run = path.join(data, "shop", "Synthetic Bent job - Run 1", "Laser"), dxf = fs.readdirSync(run).filter((f) => f.endsWith(".dxf"));
  assert.equal(dxf.length, 1);
  const lines = fs.readFileSync(path.join(run, dxf[0]!), "utf8").split("0\r\nSECTION\r\n2\r\nENTITIES\r\n")[1]!.split("0\r\nENDSEC\r\n")[0]!.trimEnd().split("\r\n");
  const parts: { type: string; g: Map<string, number>; layer: string }[] = [];
  for (let i = 0; i < lines.length; i += 2) if (lines[i] === "0") parts.push({ type: lines[i + 1]!, g: new Map(), layer: "" }); else { const e = parts.at(-1)!; if (lines[i] === "8") e.layer = lines[i + 1]!; else e.g.set(lines[i]!, Number(lines[i + 1])); }
  // The file has its middle at 0, 0; the screen its corner. Each end of each line of the one is an end in the other.
  const at = (e: (typeof parts)[number], a: string, b: string) => [e.g.get(a)! + 6, e.g.get(b)! + h / 2];
  const cut = parts.filter((e) => e.layer === "0" && e.type === "LINE").flatMap((e) => [at(e, "10", "20"), at(e, "11", "21")]);
  const drawn = [...d.split("Z")[0]!.matchAll(/[ML] ([-\d.e]+) ([-\d.e]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
  const same = (a: number[], b: number[]) => Math.abs(a[0]! - b[0]!) < 1e-5 && Math.abs(a[1]! - b[1]!) < 1e-5;
  assert.ok(cut.length >= 8);
  assert.deepEqual(cut.filter((q) => !drawn.some((r) => same(q, r))), [], "every corner of the laser file is on the screen");
  assert.deepEqual(drawn.filter((q) => !cut.some((r) => same(q, r))), [], "and the other way round");
  const line = parts.find((e) => e.layer === "BEND" && e.type === "LINE")!;
  assert.ok(same(at(line, "10", "20"), [bend[0]!, bend[1]!]) && same(at(line, "11", "21"), [bend[2]!, bend[3]!]), "and the bend line");
});

for (const look of LOOKS) test(`the flange says its way and angle; Edit opens a small card with Bend it the other way and its plate, never the old screen (${look})`, { timeout: 120_000 }, async (t) => {
  const p = await start(t, look);
  await openFile(p, `Card ${look}`, [tray, lip], { sizes });
  assert.deepEqual((await done(p, 2))[1], "Lip up 90°");
  assert.match((await step(p, "Lip").getAttribute("title"))!, /^Folded preview\..*not calibrated/);
  await flatTool(p, look);
  if (look === "light") await step(p, "Lip").dblclick(); else { await step(p, "Lip").press("Enter"); await p.keyboard.press("Control+k"); await p.keyboard.type("Edit"); await p.keyboard.press("Enter"); }
  await card(p).waitFor();
  assert.equal(await p.locator(".app.next").count(), 1, "still the new screen");
  assert.match((await card(p).textContent())!, /Bends Tray up 90°\. Folded preview\./);
  assert.equal(await active(p), "Bend it the other way", "the keyboard is in the card");
  await fine(p, "the card");
  await picture(p, `b6-card-${look}`);
  await press(p, card(p).getByRole("button", { name: "Bend it the other way" }), look);
  await step(p, "Lip").getByText("down 90°").waitFor();
  await flat(p).getByText("down 90°").waitFor();
  assert.match((await card(p).textContent())!, /down 90°/);
  assert.equal(await active(p), "Bend it the other way", "the keyboard stays where it was");
  await p.keyboard.press("Escape"); await frames(p);
  assert.equal(await card(p).count(), 0, "Escape closes the card first");
  assert.equal(await step(p, "Lip").getAttribute("aria-pressed"), "true", "and the step stays picked");
  await p.keyboard.press("Control+z");
  await step(p, "Lip").getByText("up 90°").waitFor();
  assert.equal(await p.locator(".unsaved").count(), 0, "one Undo takes it all back");
  await step(p, "Lip").dblclick(); await card(p).waitFor();
  // Its plate, made wider while the flat is open: the flat follows, and never shows the old one as the new.
  await press(p, card(p).getByRole("button", { name: "Change its plate" }), look);
  assert.equal(await card(p).count(), 0);
  const wide = size(p, "Width");
  await wide.fill("13");
  await flat(p).getByText("This is the flat without the change that is still open.").waitFor();
  await wide.press("Enter");
  await shows(p, "Tray", 13, 6 + 2 - OFF);
  assert.deepEqual((await done(p, 2))[1], "Lip up 90°", "its flange stays with it");
});

test("Bend it the other way makes the same design on both screens, but for name and time", { timeout: 120_000 }, async (t) => {
  const p = await start(t), drawn: unknown[] = [];
  for (const old of [true, false]) {
    await openFile(p, `Same ${old}`, [tray, lip], { sizes }); await done(p, 2);
    if (old) { await p.locator('.bar [data-tool="oldscreen"]').click(); await p.getByRole("button", { name: "Reverse Lip" }).click(); await p.locator('.timeline [data-step="Lip"]', { hasText: "down 90°" }).waitFor(); await p.getByRole("button", { name: "Try the new screen" }).click(); }
    else { await step(p, "Lip").dblclick(); await card(p).getByRole("button", { name: "Bend it the other way" }).click(); }
    await step(p, "Lip").getByText("down 90°").waitFor();
    if (!await pane(p, "panel").getByLabel("Your name").count()) await p.locator(".doc").click();
    await pane(p, "panel").getByLabel("Your name").fill("Tester"); await pane(p, "panel").getByLabel("Why").fill("Turned round");
    const [r] = await Promise.all([p.waitForResponse((r) => r.url().endsWith("/api/save")), pane(p, "panel").getByRole("button", { name: /^Save/ }).click()]);
    const d = JSON.parse(fs.readFileSync(path.join(data, (await r.json() as { saved: string }).saved), "utf8"));
    drawn.push({ ...d, item: "", job: "", created: "", source: "" });
    await p.waitForFunction(() => !document.querySelector(".unsaved"));
  }
  assert.deepEqual(drawn[1], drawn[0]);
  assert.equal((drawn[0] as { drawn: { way: string }[] }).drawn[1]!.way, "down");
});

test("Part of E48: a flat that is still being built is not shown as the new one, nor is the last design's", { timeout: 120_000 }, async (t) => {
  const p = await start(t);
  p.on("dialog", (d) => void d.accept());
  await openFile(p, "Wait one", [tray, lip], { sizes }); await done(p, 2);
  await flatTool(p, "light"); await shows(p, "Tray", 12, 6 + 2 - OFF);
  await holdBuilder(p);
  await step(p, "Lip").dblclick(); await card(p).getByRole("button", { name: "Bend it the other way" }).click();
  await none(p, /being built/);
  assert.match((await card(p).textContent())!, /It is being built/);
  assert.doesNotMatch((await step(p, "Lip").textContent())!, /90/, "nor is the bend from before said");
  await letGo(p);
  await flat(p).getByText("down 90°").waitFor();
  // Turned off, and a size that makes the design not possible: words, and no flat from before.
  await p.keyboard.press("Escape"); await frames(p);
  await find(p, "off");
  await none(p, /^Tray has no flat pattern: Lip is turned off/);
  await find(p, "off"); await flat(p).getByText("down 90°").waitFor();
  await p.keyboard.press("Control+k"); await p.keyboard.type("Sizes"); await p.keyboard.press("Enter");
  const span = pane(p, "panel").getByLabel("Value of span", { exact: true });
  await span.fill("0"); await span.press("Enter"); await frames(p);
  await flatTool(p, "light");
  await none(p, /^No flat pattern: the design is not possible as it is\. \S/);
  await openFile(p, "Wait two", [plate("Plain")]);
  await flatTool(p, "light").catch(() => {});
  assert.equal(await drawing(p).count(), 0);
  assert.equal(await card(p).count(), 0, "the card went with its design");
});

test("a part moved by hand is a step with its reason, and a bought part says which file it waits for", { timeout: 120_000 }, async (t) => {
  const p = await start(t);
  const moved = JSON.parse(fs.readFileSync(new URL("../../core/test/old-files/10-picket-bed-moved-part-and-notes.json", import.meta.url), "utf8"));
  await openFile(p, "Moved", [], { ...moved, job: "Moved", item: "Moved" });
  const one = p.locator("[data-moved]");
  assert.match((await one.textContent())!, /^Move 1headboard\.post\.L$/);
  await one.press("Enter");
  assert.match((await card(p).textContent())!, /does not stand where the template puts it\. Why: Raised for the test/);
  assert.match((await card(p).textContent())!, /2x2 Post L Headboard/);
  await fine(p, "a moved part");
  await picture(p, "b6-moved");
  await p.keyboard.press("Escape"); await frames(p);
  assert.equal(await card(p).count(), 0);
  await openFile(p, "Bought", [plate("Shelf"), { kind: "bought", name: "Caster", file: { name: "a caster with quite a long name.step", sha256: "8".repeat(64) }, at: [10, 0, 0], weight: 2.5 }]);
  await step(p, "Caster").getByText("waiting for its file").waitFor();
  await step(p, "Caster").press("Enter"); await p.keyboard.press("Control+k"); await p.keyboard.type("Edit"); await p.keyboard.press("Enter");
  assert.equal(await p.locator(".app.next").count(), 1, "still the new screen");
  assert.match((await card(p).textContent())!, /from the file a caster with quite a long name\.step\. *It is waiting for its file\. \S/);
  await fine(p, "a bought part");
});

test("what is not saved, and the versions side by side: another one asks first when work would be lost", { timeout: 120_000 }, async (t) => {
  const p = await start(t), asked: string[] = [];
  let yes = false;
  p.on("dialog", (d) => { asked.push(d.message()); void (yes ? d.accept() : d.dismiss()); });
  for (const version of ["v1", "v2"]) { const f = path.join(data, "designs", "Synthetic", "Two", `Two ${version}.json`); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify({ schema: SCHEMA, customer: "Synthetic", job: "Two", item: "Two", version, qty: 1, template: "blank@1", params: {}, overrides: [], sizes: [{ name: "span", value: version === "v1" ? 10 : 12 }, sizes[1]], drawn: [tray, lip] })); }
  await p.goto(`${url}?screen=new`); await built(p);
  await p.locator(".doc").click();
  await p.getByLabel("Find a design").fill("Synthetic: Two v2"); await p.locator(".line .show").first().click();
  await done(p, 2);
  await p.getByRole("button", { name: "Close Open and save" }).click();
  const versions = p.getByRole("group", { name: "Versions" }).getByRole("button");
  assert.deepEqual(await versions.allTextContents(), ["v1", "v2"]);
  assert.equal(await versions.nth(1).getAttribute("aria-current"), "true");
  await flatTool(p, "light"); await shows(p, "Tray", 12, 6 + 2 - OFF);
  await step(p, "Lip").dblclick(); await card(p).getByRole("button", { name: "Bend it the other way" }).click();
  await step(p, "Lip").getByText("down 90°").waitFor(); await p.keyboard.press("Escape");
  await versions.first().press("Enter"); await frames(p);
  assert.equal(asked.length, 1); assert.match(asked[0]!, /Leave without saving\? 1 unsaved change will be lost/);
  assert.match((await step(p, "Lip").textContent())!, /down/, "no: the work is still there");
  await p.locator(".unsaved").press("Enter");
  const said = pane(p, "panel").getByRole("region", { name: "The changes" });
  await said.locator("li").first().waitFor();
  assert.match((await said.textContent())!, /Lip/);
  await fine(p, "what is not saved");
  await picture(p, "b6-versions");
  yes = true;
  await versions.first().press("Enter");
  await p.waitForFunction(() => document.querySelector('.versions [aria-current="true"]')?.textContent === "v1");
  await done(p, 2);
  await flatTool(p, "light"); await shows(p, "Tray", 10, 6 + 2 - OFF);
});

test("in a narrow window one switch goes between Folded and Flat, by mouse and by key", { timeout: 120_000 }, async (t) => {
  const p = await start(t, "light", { viewport: { width: 700, height: 760 } });
  await openFile(p, "Narrow", [tray, lip], { sizes }); await done(p, 2);
  await flatTool(p, "light"); await shows(p, "Tray", 12, 6 + 2 - OFF);
  const both = pane(p, "panel").getByRole("group", { name: "Folded or flat" });
  await both.getByRole("button", { name: "Folded" }).click(); await frames(p);
  assert.equal(await drawing(p).count(), 0);
  assert.equal(await both.getByRole("button", { name: "Folded" }).getAttribute("aria-pressed"), "true");
  await picture(p, "b6-narrow-folded");
  await both.getByRole("button", { name: "Flat" }).press("Enter");
  await shows(p, "Tray", 12, 6 + 2 - OFF);
  await picture(p, "b6-narrow-flat");
});
