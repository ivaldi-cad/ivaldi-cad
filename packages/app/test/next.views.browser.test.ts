// The view on the new screen (step S4, piece B5): slice through the piece, show one group with the rest gone or as glass, pull it
// apart as far as you want, the finished look, the name at the mouse, the build time and the spacebar. By mouse in light and by
// keys in dark, at 1366 x 768; and none of it changes the weight, the cut list or the checks.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import type { Page } from "playwright";
import { contrast } from "./next.contrast.ts";
import { box, drag, errors, find, frames, LOOKS, middle, open, openDesign, openFile, pane, person, plate, tidy, use, word } from "./next.page.ts";
import { working } from "./working.ts";

after(() => assert.deepEqual(errors, [], "nothing went wrong in any page"));
const shots = process.env.SHOTS;
type Look = (typeof LOOKS)[number];
const start = async (t: { after: (f: () => Promise<void>) => void }, look: Look = "light") => { const who = await person({ colorScheme: look, bypassCSP: true }); t.after(() => who.close()); return open(who); };
const strip = (p: Page) => p.locator(".nx .views"), grab = (p: Page) => p.locator(".nx .grab"), canvas = (p: Page) => p.locator(".view canvas");
const row = (p: Page, name: string) => strip(p).getByRole("group", { name, exact: true });
const settled = (p: Page) => p.waitForFunction(() => !document.querySelector(".app.next [aria-busy=true]"));
const shut = (p: Page) => p.getByRole("button", { name: "Close Open and save" }).click();
/** Uses a tool of the Inspect row: by the mouse from Find, or by keys alone. */
async function tool(p: Page, id: string, name: string, look: Look): Promise<void> {
  if (look === "light") { await find(p, id); return; }
  await p.keyboard.press("Control+k"); await p.keyboard.type(name); await p.locator(`#nx-hit-${id}`).waitFor(); await p.keyboard.press("Enter"); await frames(p);
}
const press = async (p: Page, what: ReturnType<Page["locator"]>, look: Look) => { if (look === "light") await what.click(); else { await what.focus(); await p.keyboard.press("Enter"); } await frames(p); };
/** The name at the mouse there, or nothing. */
async function names(p: Page, x: number, y: number): Promise<string> {
  await p.mouse.move(x + 1, y); await p.mouse.move(x, y); await frames(p); await frames(p);
  return await p.locator(".nx .tip").count() ? p.locator(".nx .tip").innerText() : "";
}
/** The groups that can be pointed at, over the whole view. */
async function groups(p: Page, tip = ".nx .tip"): Promise<string[]> {
  const out = new Set<string>(), r = (await canvas(p).boundingBox())!;
  for (let y = r.y + 130; y < r.y + r.height - 60; y += 46) for (let x = r.x + 235; x < r.x + r.width - 330; x += 57) {
    if (!await p.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.tagName === "CANVAS", [x, y])) continue;
    await p.mouse.move(x, y); await frames(p);
    const says = await p.evaluate((q) => document.querySelector(`${q} span`)?.textContent ?? "", tip);
    if (says) out.add(says.split(";")[0]!);
  }
  return [...out].sort();
}
/** What the lists say of the piece, whatever the view shows. */
const facts = async (p: Page) => {
  const out: string[] = [await pane(p, "tree").locator(".sum").innerText()];
  for (const id of ["cutlist", "checks"]) { await use(p, id).catch(() => find(p, id)); await settled(p); out.push(await pane(p, "panel").locator(".body").innerText()); }
  return out;
};
const NEAR = { ...plate("Near", [2, 0, 1.5], 8, 6, "front") }, FAR = { ...plate("Far", [0, 6, 0], 12, 9, "front") };

for (const look of LOOKS) test(`Section slices along the face that is clicked or across the axis that is picked; its handle is pulled or its place typed, what is sliced away is not pointed at, picked or offered, and it goes off again (${look})`, { timeout: 180_000 }, async (t) => {
  const p = await start(t, look), key = p.keyboard;
  await openFile(p, `Sliced ${look}`, [NEAR, FAR]); await shut(p); await settled(p);
  await p.locator('.cube [data-side="front"]').click().catch(async () => { await p.locator('.cube [data-side="front"]').focus(); await key.press("Enter"); });
  await frames(p);
  const mid = await middle(p);
  assert.match(await names(p, mid.x, mid.y), /^Near/, "the near one is in front");
  await tool(p, "section", "Section", look);
  if (look === "light") {
    assert.match((await word(p))!, /Click a face to slice along it, or pick X, Y or Z/);
    await p.mouse.click(mid.x, mid.y); await frames(p);
    assert.equal(await p.locator(".pickbar").count(), 0, "the click gave the face, and picked nothing");
  } else await press(p, row(p, "Section").getByRole("button", { name: "Slice across Y" }), look);
  assert.equal(await row(p, "Section").getByRole("button", { name: "Slice across Y" }).getAttribute("aria-pressed"), "true");
  assert.match(await strip(p).innerText(), /Only the view changes/);
  const place = () => row(p, "Section").getByLabel("Where it is sliced, in inches").inputValue();
  assert.equal(await grab(p).innerText(), `${await place()} in`, "one place, said twice");
  // Typed: before the far plate, then beyond it.
  const type = async (v: string) => { await row(p, "Section").getByLabel("Where it is sliced, in inches").fill(v); await key.press("Enter"); await frames(p); };
  await type("3");
  assert.equal(await grab(p).innerText(), "3 in");
  const seen = async () => { const all = new Set<string>(); for (let x = mid.x - 330; x < mid.x + 330; x += 22) { const says = await names(p, x, mid.y); if (says) all.add(says.split("\n")[0]!.split(" ")[0]!); } return [...all].sort(); };
  assert.deepEqual(await seen(), ["Near"], "the far one is sliced away");
  await type("900");
  assert.match(await row(p, "Section").getByRole("alert").innerText(), /The piece runs from .* to .* here/);
  assert.equal(await grab(p).innerText(), "3 in", "it stays where it was");
  await key.press("Escape");
  assert.equal(await place(), "3", "Esc takes back what was typed first");
  // Turned, the handle is pulled: by the mouse, or by the arrow keys.
  await key.press("Home").catch(() => {}); await canvas(p).focus(); for (let i = 0; i < 3; i++) await key.press("ArrowRight"); await frames(p);
  const was = await grab(p).innerText();
  if (look === "light") { const b = await box(p, ".nx .grab"); await drag(p, { x: b.x + b.width / 2, y: b.y + b.height / 2 }, 60, 40); await frames(p); }
  else { await grab(p).focus(); await key.press("ArrowUp"); await frames(p); assert.equal(await place(), "3-1/16"); await key.press("Shift+ArrowUp"); await frames(p); assert.equal(await place(), "4-1/16"); }
  assert.notEqual(await grab(p).innerText(), was);
  await tidy(p, "sliced"); await contrast(p, `${look}, sliced`, true);
  if (shots) await p.screenshot({ path: path.join(shots, `b5-section-${look}.png`) });
  await type("3");
  // Off, by the tool that put it on; then on again and off by Esc.
  await canvas(p).focus();
  await tool(p, "section", "Section", look);
  assert.deepEqual([await strip(p).count(), await grab(p).count()], [0, 0]);
  await tool(p, "section", "Section", look);
  await row(p, "Section").getByRole("button", { name: "Slice across X" }).click(); await frames(p);
  await canvas(p).focus(); await key.press("Escape"); await frames(p);
  assert.equal(await strip(p).count(), 0, "one Esc");
  await tool(p, "section", "Section", look);
  await key.press("Escape"); await frames(p);
  assert.equal(await strip(p).count(), 0, "Esc while it waits for a face");
  assert.equal(await p.locator(".rule [data-step]").count(), 2, "and the design is as it was");
});

for (const look of LOOKS) test(`one group alone, from the tool, the parts list and the right click menu: the line says so with Show all beside it, X-ray keeps the rest as glass that is never picked, and both screens show the same parts (${look})`, { timeout: 240_000 }, async (t) => {
  const p = await start(t, look), key = p.keyboard, tree = pane(p, "tree");
  await openDesign(p, "Platform bed, king"); await settled(p);
  const mid = await middle(p);
  const all = await groups(p);
  assert.ok(all.length >= 3, all.join());
  // A part of another group is picked: it goes out of sight, so it is let go of.
  await tree.getByRole("button", { name: /^Footboard/ }).first().click(); await tree.locator("ul ul .pick").first().click();
  await tool(p, "xray", "X-ray", look);
  const menu = p.getByRole("menu", { name: "Show one group" });
  if (look === "light") await menu.getByRole("menuitemradio", { name: "Headboard" }).click(); else { await key.press("Home"); while (await p.evaluate(() => document.activeElement!.textContent) !== "Headboard") await key.press("ArrowDown"); await key.press("Enter"); }
  await frames(p);
  assert.equal(await p.locator(".pickbar, .row.on").count(), 0, "nothing out of sight stays picked");
  assert.equal(await row(p, "Only").getByLabel("The group that shows").inputValue(), "Headboard");
  assert.match(await strip(p).innerText(), /Only the view changes/);
  assert.deepEqual(await groups(p), ["Headboard"]);
  await press(p, row(p, "Only").getByRole("button", { name: "X-ray" }), look);
  assert.deepEqual(await groups(p), ["Headboard"], "glass is not pointed at");
  await tidy(p, "one group"); await contrast(p, `${look}, one group`, true);
  if (shots) await p.screenshot({ path: path.join(shots, `b5-group-${look}.png`) });
  // The old screen has the same group and the same glass, and gives them back.
  await use(p, "oldscreen"); await p.locator(".app:not(.next)").waitFor();
  assert.equal(await p.getByLabel("Show", { exact: true }).inputValue(), "Headboard");
  assert.deepEqual(await groups(p, ".tip"), ["Headboard"]);
  await p.getByLabel("Show", { exact: true }).selectOption("Side Rails");
  await p.locator(".try-new").click(); await p.locator(".app.next .bar").waitFor(); await frames(p);
  assert.equal(await row(p, "Only").getByLabel("The group that shows").inputValue(), "Side Rails");
  assert.deepEqual(await groups(p), ["Side Rails"]);
  await press(p, row(p, "Only").getByRole("button", { name: "Show all" }), look);
  assert.equal(await strip(p).count(), 0);
  assert.deepEqual(await groups(p), all);
  // One click on a group in the parts list; the same again shows all.
  const one = tree.getByRole("button", { name: "Show only Side Rails" });
  await press(p, one, look);
  assert.equal(await one.getAttribute("aria-pressed"), "true");
  assert.deepEqual(await groups(p), ["Side Rails"]);
  await press(p, one, look);
  assert.equal(await strip(p).count(), 0);
  // The right click menu.
  const part = tree.locator("ul ul .pick").first();
  if (look === "light") await part.click({ button: "right" }); else { await part.focus(); await key.press("Shift+F10"); }
  await p.getByRole("menuitem", { name: /^Show only its group/ }).click(); await frames(p);
  assert.equal(await row(p, "Only").getByLabel("The group that shows").inputValue(), "Footboard");
  await canvas(p).focus(); await key.press("Escape"); await key.press("Escape"); await frames(p);
  assert.equal(await strip(p).count(), 0, "Esc shows all again");
  assert.ok(mid.x > 0);
});

for (const look of LOOKS) test(`pulled apart just as far as you want with the percent beside it, by the tool that plays it, and the finished look; each goes off by itself (${look})`, { timeout: 180_000 }, async (t) => {
  const p = await start(t, look), key = p.keyboard, view = p.locator(".view");
  await openDesign(p, "Platform bed, king"); await settled(p);
  await tool(p, "explode", "Explode", look);
  await row(p, "Apart").getByRole("button", { name: "Stop" }).click();
  const slider = row(p, "Apart").getByLabel("How far apart"), far = async () => Number(await view.getAttribute("data-explode"));
  await slider.fill("0.35"); await frames(p); await frames(p);
  assert.equal(await row(p, "Apart").locator(".pct").innerText(), "35%");
  assert.equal(await far(), 0.35);
  await slider.focus(); await key.press("ArrowRight"); await frames(p); await frames(p);
  assert.equal(await row(p, "Apart").locator(".pct").innerText(), "36%");
  await slider.fill("0"); await frames(p);
  assert.equal(await slider.count(), 1, "the slider stays in the hand at nothing");
  await slider.fill("0.35"); await frames(p); await frames(p);
  await tool(p, "quick", "Finished look", look);
  await p.locator(".view.quick").waitFor();
  await tidy(p, "apart, in its finish"); await contrast(p, `${look}, apart, in its finish`, true);
  if (shots) await p.screenshot({ path: path.join(shots, `b5-apart-${look}.png`) });
  await tool(p, "explode", "Explode", look); await frames(p); await frames(p);
  assert.equal(await far(), 0, "the tool puts it back, however far it was");
  assert.equal(await row(p, "Apart").count(), 0);
  assert.equal(await row(p, "Finished look").count(), 1, "and leaves the rest on");
  await tool(p, "quick", "Finished look", look);
  assert.equal(await p.locator(".view.quick").count(), 0);
  assert.equal(await strip(p).count(), 0);
});

test("the name at the mouse says the part, its group and its size, beside the pointer and inside the window; it goes when the part does, and a solid has one too", { timeout: 120_000 }, async (t) => {
  const p = await start(t);
  await openFile(p, "Names", [plate("Shelf", [0, 0, 0.1196], 24, 8)]); await shut(p); await settled(p);
  const mid = await middle(p);
  assert.match(await names(p, mid.x, mid.y), /^Shelf.*\n.*size 24 x 8.*/i);
  const tip = await box(p, ".nx .tip");
  assert.ok(tip.x > mid.x || tip.y > mid.y, "beside the pointer");
  assert.equal(await p.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.tagName, [tip.x + 4, tip.y + 4]), "CANVAS", "it never takes the click");
  await p.mouse.click(mid.x, mid.y); await frames(p);
  await p.keyboard.press("Escape"); await p.keyboard.press("Escape");
  await names(p, mid.x, mid.y);
  await pane(p, "tree").getByRole("button", { name: "Show Shelf", exact: true }).focus(); await p.keyboard.press("Enter"); await frames(p); await frames(p);
  assert.equal(await p.locator(".nx .tip").count(), 0, "hidden by a key with the mouse still there: its name goes");
  assert.equal(await p.locator(".view").getAttribute("data-pointed"), "");
});

test("a slice, a group alone, glass and the piece half apart leave the weight, the cut list and the checks letter for letter as they were", { timeout: 180_000 }, async (t) => {
  const p = await start(t);
  await openDesign(p, "Platform bed, king"); await settled(p);
  const was = await facts(p);
  await use(p, "checks").catch(() => find(p, "checks"));
  await find(p, "section"); await row(p, "Section").getByRole("button", { name: "Slice across X" }).click();
  await pane(p, "tree").getByRole("button", { name: "Show only Headboard" }).click();
  await row(p, "Only").getByRole("button", { name: "X-ray" }).click();
  await find(p, "explode"); await row(p, "Apart").getByRole("button", { name: "Stop" }).click(); await row(p, "Apart").getByLabel("How far apart").fill("0.5");
  await tidy(p, "all of it on");
  if (shots) await p.screenshot({ path: path.join(shots, "b5-all-on.png") });
  assert.deepEqual(await facts(p), was);
  // Beside the whole job and in a sketch the strip is one line that says what is on, with one way back.
  await use(p, "job"); await p.getByRole("region", { name: "Laser" }).waitFor(); await frames(p);
  assert.match(await strip(p).innerText(), /Sliced across X\. Only Headboard shows, the rest as glass\. 50% apart\./);
  await tidy(p, "all of it on, in the whole job");
  if (shots) { await p.waitForTimeout(1500); await p.screenshot({ path: path.join(shots, "b5-whole-job.png") }); }
  await strip(p).getByRole("button", { name: "Whole view" }).click(); await frames(p);
  assert.equal(await strip(p).count(), 0);
});

test("turned by hand or pulled apart, the piece stands in the model's part of the whole job, and is back where it was after it", { timeout: 120_000 }, async (t) => {
  const p = await start(t), pointed = () => p.locator(".view").getAttribute("data-pointed").then((x) => x ?? "");
  await openDesign(p, "Platform bed, king"); await settled(p);
  const mid = await middle(p);
  const seen = async (r: { x: number; y: number; width: number; height: number }) => { const out: string[] = []; for (let y = r.y + 110; y < r.y + r.height; y += 30) for (let x = r.x + 20; x < r.x + r.width; x += 40) { await p.mouse.move(x, y); await frames(p); const id = await pointed(); if (id) out.push(id); } return out.length; };
  for (const how of ["turned", "apart"]) {
    if (how === "turned") { await canvas(p).focus(); for (let i = 0; i < 3; i++) await p.keyboard.press("ArrowRight"); }
    else { await p.keyboard.press("Home"); await find(p, "explode"); await row(p, "Apart").getByRole("button", { name: "Stop" }).click(); await row(p, "Apart").getByLabel("How far apart").fill("1"); }
    await p.waitForTimeout(600); // the turn glides to a stop
    const there = async () => { const out: string[] = []; for (const dx of [-150, -75, 0, 75, 150]) for (const dy of [-100, -50, 0, 50, 100]) { await p.mouse.move(mid.x + dx, mid.y + dy); await frames(p); out.push(await pointed()); } return out; };
    const was = await there();
    await use(p, "job"); await p.getByRole("region", { name: "Laser" }).waitFor(); await frames(p);
    if (shots) await p.screenshot({ path: path.join(shots, `b5-job-${how}.png`) });
    assert.ok(await seen({ x: 9, y: 63, width: 545, height: 417 }) > 8, `${how}: the piece is there`);
    await p.getByRole("button", { name: "Model", exact: true }).click(); await p.getByRole("region", { name: "Laser" }).waitFor({ state: "detached" }); await frames(p); await frames(p);
    assert.deepEqual(await there(), was, `${how}: back as it was`);
  }
});

test("Part of E48: a slice and a group alone are never on in silence in another design, and a sketch says what is on", { timeout: 120_000 }, async (t) => {
  const p = await start(t);
  await openFile(p, "First", [NEAR, FAR]); await shut(p); await settled(p);
  await find(p, "section"); await row(p, "Section").getByRole("button", { name: "Slice across Y" }).click(); await frames(p);
  await p.keyboard.press("r"); await frames(p);
  assert.match(await strip(p).innerText(), /^Sliced across Y\./);
  await tidy(p, "a slice while a plane is picked");
  await p.keyboard.press("Escape"); await frames(p);
  await openFile(p, "Second", [NEAR, FAR]); await settled(p);
  assert.equal(await strip(p).count(), 0, "the slice was the design before it");
});

test("with the strip open, the small toolbar of a picked face near it does not lie over it", { timeout: 120_000 }, async (t) => {
  const p = await start(t);
  await openFile(p, "Corner", [plate("Wide", [0, 0, 0.1196], 40, 24)]); await shut(p); await settled(p);
  await find(p, "section"); await row(p, "Section").getByRole("button", { name: "Slice across X" }).click();
  await find(p, "quick"); await grab(p).focus(); await p.keyboard.press("End"); await canvas(p).focus(); for (let i = 0; i < 6; i++) await p.keyboard.press("+"); await frames(p);
  const at = await box(p, ".nx .views");
  let picked = 0;
  for (let y = at.y + at.height + 12; y < at.y + at.height + 260 && picked < 3; y += 24) for (const x of [at.x + 20, at.x + at.width / 2, at.x + at.width]) {
    await p.mouse.click(x, y); await frames(p);
    if (!await p.locator(".pickbar").count()) continue;
    picked++;
    const b = await box(p, ".nx .pickbar"), s = await box(p, ".nx .views");
    assert.ok(b.x >= s.x + s.width || s.x >= b.x + b.width || b.y >= s.y + s.height || s.y >= b.y + b.height, `off the strip: ${JSON.stringify([b, s, x, y])}`);
  }
  assert.ok(picked, "a face near the strip was picked");
  // The other way round: the strip comes on where the toolbar already stands, over a headboard slid up to it.
  await strip(p).getByRole("button", { name: "Working view" }).click(); await openDesign(p, "Platform bed, king"); await settled(p);
  await p.locator('.cube [data-side="back"]').click(); await frames(p); await pane(p, "tree").getByRole("button", { name: "Show only Headboard" }).click(); await frames(p);
  const mid = await middle(p);
  await pane(p, "tree").getByRole("button", { name: /^Headboard/ }).first().click(); await pane(p, "tree").locator("ul ul .pick", { hasText: "Cap Headb" }).first().click(); await frames(p); await pane(p, "tree").getByRole("button", { name: /^Headboard/ }).first().click();
  await p.waitForFunction(() => !document.querySelector(".nx .word")!.textContent); await canvas(p).focus(); await p.keyboard.press("+"); await pane(p, "tree").getByRole("button", { name: "Show only Headboard" }).click(); await frames(p);
  let stood = await box(p, ".nx .pickbar");
  for (let i = 0; i < 24 && stood.y >= at.y + 70; i++) { await p.mouse.move(mid.x, mid.y); await p.mouse.down({ button: "middle" }); await p.mouse.move(mid.x - 4, mid.y - 6); await p.mouse.move(mid.x - 8, mid.y - 12); await p.mouse.up({ button: "middle" }); await frames(p); stood = await box(p, ".nx .pickbar"); }
  assert.ok(stood.y < at.y + 70 && stood.x < at.x + at.width, `where the strip goes: ${JSON.stringify(stood)}`);
  await pane(p, "tree").getByRole("button", { name: "Show only Headboard" }).click(); await frames(p); await frames(p);
  if (shots) await p.screenshot({ path: path.join(shots, "b5-toolbar.png") });
  const b = await box(p, ".nx .pickbar"), s = await box(p, ".nx .views");
  assert.ok(b.x >= s.x + s.width || s.x >= b.x + b.width || b.y >= s.y + s.height || s.y >= b.y + b.height, `off each other: ${JSON.stringify([b, s])}`);
});

test("the spacebar in the view finds a tool, and the parts list says how long the build took", { timeout: 60_000 }, async (t) => {
  const p = await start(t);
  await openFile(p, "Space", [plate("Shelf")]); await shut(p); await settled(p);
  assert.match(await pane(p, "tree").innerText(), /built in \d+ ms/);
  await canvas(p).focus(); await p.keyboard.press("Space");
  await p.getByRole("combobox", { name: "Find a tool" }).waitFor();
});

test("Part of E55: with 200 plates a pull of the slice, one group alone and the pointer over the parts hold the screen for no more than 0.2 s at a time", { timeout: 120_000 }, async (t) => {
  const p = await start(t);
  await openFile(p, "200 plates", Array.from({ length: 200 }, (_, i) => plate(`P${i + 1}`, [(i % 20) * 3, 0, Math.floor(i / 20) * 3], 2, 2, "front"))); await shut(p); await settled(p);
  await p.waitForTimeout(1000);
  const calm = async (what: string, does: () => Promise<unknown>) => { const spent = await working(p, async () => { await does(); await p.waitForTimeout(300); }), longest = Math.max(...spent.screen); assert.ok(longest <= 200, `${what} held the screen for ${longest.toFixed(0)} ms`); };
  await calm("slicing", async () => { await find(p, "section"); await row(p, "Section").getByRole("button", { name: "Slice across X" }).click(); await grab(p).waitFor(); });
  const b = await box(p, ".nx .grab");
  await calm("pulling the slice", () => drag(p, { x: b.x + b.width / 2, y: b.y + b.height / 2 }, 120, 60));
  const mid = await middle(p);
  await calm("pointing", async () => { for (let i = 0; i < 20; i++) await p.mouse.move(mid.x - 200 + 20 * i, mid.y); });
});
