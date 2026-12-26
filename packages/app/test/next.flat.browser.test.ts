// The flat view and the timeline's small cards on the new screen (step S4, piece B6): each line of the list by mouse in light and by
// keyboard in dark, at 1366 x 768. The flat on screen is held to the laser file made from the same design, and to a flat worked out by hand.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { Page } from "playwright";
import { SCHEMA } from "@gerarden-cad/core";
import { contrast } from "./next.contrast.ts";
import { block, built, done, errors, find, frames, holdBuilder, letGo, LOOKS, middle, open, openDesign, openFile, pane, person, plate, size, tidy, url, use, word } from "./next.page.ts";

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
const card = (p: Page) => p.locator(".nx .stepcard");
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

test("Part of E33: the flat on screen is the laser file's, line for line, and the one worked out by hand from the bend table; with named sizes and a formula", { timeout: 180_000 }, async (t) => {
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
  await find(p, "sizes");
  const span = pane(p, "panel").getByLabel("Value of span", { exact: true });
  await span.fill("0"); await span.press("Enter"); await frames(p);
  await flatTool(p, "light");
  await none(p, /^Tray has no flat pattern: Lip is not built: waits on Tray, which is broken$/);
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

/** A saved version of a job, as another program could write it. */
const save = (item: string, version: string, drawn: object[]) => { const f = path.join(data, "designs", "Synthetic", item, `${item} ${version}.json`); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify({ schema: SCHEMA, customer: "Synthetic", job: item, item, version, qty: 1, template: "blank@1", params: {}, overrides: [], drawn })); };
const front = (w = 16) => [plate("Front", [0, 0, 0.1196], w, 9), { ...lip, name: "Foot", plate: "Front", height: 2 }];
/** The flat of it, by hand as OFF is: 11 ga is 0.1196 thick. */
const TALL = 9 + 2 - (2 * (0.1196 + 0.1196) - Math.PI / 2 * (0.1196 + 0.4 * 0.1196));

for (const look of LOOKS) test(`Part of E48: a file changed on the disk: once the app knows, neither the flat page nor the timeline passes the old one off as it, until it is opened again (${look})`, { timeout: 120_000 }, async (t) => {
  const item = `Written over ${look}`;
  for (const v of ["v1", "v2"]) save(item, v, front());
  const p = await start(t, look), rules = p.locator('.bar [data-tool="rules"] .st'), v2 = p.locator(".versions button").nth(1);
  await openDesign(p, `Synthetic: ${item} v2`);
  assert.deepEqual(await done(p, 2), ["Front 16 x 9", "Foot up 90\u00b0"]);
  await flatTool(p, look); await shows(p, "Front", 16, TALL);
  assert.match((await rules.textContent())!, /^\u2713 \d+$/);
  save(item, "v2", front(22));
  await p.keyboard.press("Control+k"); await p.keyboard.type("Shop files"); await p.keyboard.press("Enter");
  await pane(p, "panel").getByLabel("Your name", { exact: true }).fill("Tester"); await pane(p, "panel").getByLabel("Why", { exact: true }).fill("Of the 16"); await p.keyboard.press("Enter");
  await pane(p, "panel").getByRole("alert").getByText(/^Not made: This file has changed since you opened it/).waitFor();
  await flatTool(p, look);
  await none(p, /^This file has changed since you opened it\. Open it again, then look at its flat pattern\.$/);
  assert.doesNotMatch((await pane(p, "panel").textContent())!, /16 \u00d7|90\u00b0/);
  assert.deepEqual(await p.locator(".rule [data-step] .mono").allTextContents(), ["not confirmed", "not confirmed"], "no size and no bend");
  assert.equal(await step(p, "Foot").getAttribute("title"), "This file has changed since you opened it. Open it again.");
  assert.equal(await rules.textContent(), "file changed"); assert.equal(await p.locator('.bar [data-tool="rules"] .st.pass').count(), 0, "no green count");
  assert.equal(await v2.textContent(), "v2file changed");
  await step(p, "Foot").press("Enter"); await p.keyboard.press("Control+k"); await p.keyboard.type("Edit"); await p.keyboard.press("Enter");
  assert.match((await card(p).textContent())!, /This file has changed since you opened it\. Open it again\. *Bends Front\./);
  assert.doesNotMatch((await card(p).textContent())!, /90/);
  await fine(p, "the file has changed");
  await picture(p, `b6-changed-${look}`);
  await p.keyboard.press("Escape"); await frames(p);
  await press(p, v2, look);
  await step(p, "Front").getByText("22 x 9").waitFor();
  await done(p, 2);
  if (!await flat(p).count()) await flatTool(p, look);
  await shows(p, "Front", 22, TALL);
  assert.match((await rules.textContent())!, /^\u2713 \d+$/); assert.equal(await v2.textContent(), "v2");
});

/** A second rectangle in the sketch of that name, with its first corner clicked and both sizes typed; how it stands, to ask again later. */
async function half(p: Page, name: string, up = 30): Promise<() => Promise<string[]>> {
  if (!await p.locator(".bar .finish").count()) await step(p, name).dblclick();
  await size(p, "Width").waitFor();
  if (await p.locator('.bar [data-tool="rect"]').getAttribute("aria-pressed") !== "true") await use(p, "rect"); // it stays in hand after a shape
  const at = await middle(p);
  await p.mouse.click(at.x + 40, at.y - up);
  await size(p, "Width").fill("5.25"); await size(p, "Height").fill("2.25");
  const stands = async () => { await frames(p); return Promise.all(["Start X", "Start Y", "Width", "Height"].map((b) => size(p, b).inputValue())); };
  assert.deepEqual((await stands()).slice(2), ["5.25", "2.25"]);
  return stands;
}
for (const look of LOOKS) test(`a shape half drawn: whatever on the timeline lets go of it asks first, and Cancel keeps its corner and its sizes (${look})`, { timeout: 180_000 }, async (t) => {
  const item = `Half ${look}`;
  for (const v of ["v1", "v2"]) save(item, v, block("Slab", 8, 6, 1));
  const p = await start(t, look), asked: string[] = [], versions = p.locator(".versions button");
  let yes = false;
  p.on("dialog", (d) => { asked.push(d.message()); void (yes ? d.accept() : d.dismiss()); });
  await openDesign(p, `Synthetic: ${item} v2`); await done(p, 2);
  let stands = await half(p, "Slab outline"), was = await stands();
  const LEAVE = "Leave without saving? 1 unsaved change will be lost.", KEEP = "Leave without keeping it? The half drawn shape is not in the design yet; it will be lost.";
  const cancels = async (what: string, words: string, go: () => Promise<unknown>) => { asked.length = 0; await go(); assert.deepEqual(await stands(), was, `${what}: it is still there`); assert.deepEqual([...new Set(asked)], [words], what); };
  await cancels("another version", LEAVE, () => press(p, versions.first(), look));
  assert.equal(asked.length, 1, "one question");
  await cancels("a step", KEEP, () => press(p, step(p, "Slab"), look));
  await cancels("its own step", KEEP, () => press(p, step(p, "Slab outline"), look));
  await cancels("a step to open", KEEP, () => step(p, "Slab").dblclick());
  await cancels("the menu of a step", KEEP, () => (look === "light" ? step(p, "Slab").click({ button: "right" }) : step(p, "Slab").press("Shift+F10")));
  await cancels("the marker by key", KEEP, () => p.locator(".marker").press("Home"));
  await cancels("the marker by hand", KEEP, async () => { const m = (await p.locator(".marker").boundingBox())!, to = (await step(p, "Slab outline").boundingBox())!; await p.mouse.move(m.x + m.width / 2, m.y + m.height / 2); await p.mouse.down(); await p.mouse.move(to.x + to.width - 4, m.y + m.height / 2, { steps: 4 }); await p.mouse.up(); });
  // Another design from the list of designs is asked about in the same place as another version.
  await p.locator(".doc").click();
  await cancels("another design", LEAVE, async () => { await p.getByLabel("Find a design").fill(`${item} v1`); await p.locator(".line .show").first().click(); });
  await p.getByRole("button", { name: "Close Open and save" }).click();
  // It goes on from there; and what is not saved opens beside the next one, which asks nothing for it takes nothing away.
  await size(p, "Height").press("Enter");
  await p.locator(".unsaved").waitFor();
  stands = await half(p, "Slab outline", -40); was = await stands(); asked.length = 0;
  await press(p, p.locator(".unsaved"), look);
  await pane(p, "panel").getByRole("region", { name: "The changes" }).waitFor();
  assert.deepEqual([await stands(), asked], [was, []]);
  yes = true;
  await press(p, versions.first(), look);
  await p.waitForFunction(() => document.querySelector('.versions [aria-current="true"]')?.textContent === "v1");
  assert.deepEqual(asked, ["Leave without saving? 2 unsaved changes will be lost."]);
  assert.equal(await p.locator(".floats").count(), 0, "yes: it is let go of");
});

for (const look of LOOKS) test(`a part moved by hand, pressed while a shape is half drawn, asks first too (${look})`, { timeout: 120_000 }, async (t) => {
  const p = await start(t, look), asked: string[] = [];
  let yes = false;
  p.on("dialog", (d) => { asked.push(d.message()); void (yes ? d.accept() : d.dismiss()); });
  const moved = JSON.parse(fs.readFileSync(new URL("../../core/test/old-files/10-picket-bed-moved-part-and-notes.json", import.meta.url), "utf8"));
  await openFile(p, `Moved ${look}`, [], { ...moved, job: "Moved", item: `Moved ${look}`, drawn: block("Slab", 8, 6, 1).slice(0, 1) });
  await p.getByRole("button", { name: "Close Open and save" }).click();
  const stands = await half(p, "Slab outline"), was = await stands();
  await press(p, p.locator("[data-moved]"), look);
  assert.equal(asked.length, 1); assert.match(asked[0]!, /^Leave without keeping it\? The half drawn shape/);
  assert.deepEqual(await stands(), was); assert.equal(await card(p).count(), 0);
  yes = true;
  await press(p, p.locator("[data-moved]"), look);
  await card(p).waitFor(); assert.equal(asked.length, 2);
});

test("a flat says which checks its part fails, an overlap too, and not one that is about a part with a longer name", { timeout: 120_000 }, async (t) => {
  const p = await start(t), cut = { holes: [{ x: 3, y: 6, d: 0.375 }], slots: [{ x: 8, y: 6, w: 1.5, h: 0.5, r: 0 }] };
  const [one, foot] = front() as [object, object];
  await openFile(p, "Twice", [{ ...one, ...cut }, foot, { ...one, ...cut, name: "Copy" }]); await done(p, 3);
  await flatTool(p, "light");
  await step(p, "Front").click(); await shows(p, "Front", 16, TALL);
  assert.match((await flat(p).locator(".warn").textContent())!, /^Do not cut it yet\. This part fails: No two parts overlap\.$/);
  await fine(p, "a flat that fails");
  await picture(p, "b6-overlap");
  await find(p, "parts"); await pane(p, "panel").locator(".about").getByText("No two parts overlap").waitFor();
  // The bent one stands on its own; two others overlap, and the name of one begins with its name.
  await openFile(p, "Beside", [{ ...one, name: "Leg" }, { ...foot, plate: "Leg" }, { ...one, name: "Leg 2", at: [40, 0, 0.1196] }, { ...one, name: "Top", at: [44, 0, 0.1196] }]); await done(p, 4);
  await flatTool(p, "light"); await step(p, "Leg").click(); await shows(p, "Leg", 16, TALL);
  assert.doesNotMatch((await flat(p).textContent())!, /overlap/);
});
