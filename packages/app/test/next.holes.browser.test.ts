// Holes, patterns, slots and notches of a plate in the new screen (step S4, piece A2): each line of docs/new-screen-list.md that
// is one of them, by mouse and by keyboard, and the same plate from both screens as the same design file and the same laser file.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import type { Dialog, Page } from "playwright";
import { buildModel } from "../src/model.ts";
import { dxfText, profile } from "../../shop/src/dxf.ts";
import { box, built, errors, frames, LOOKS, open, person, plate, size, SIZES, tidy, url, use, word } from "./next.page.ts";
import { begin, button, corner, field, more, panel, put, save, says, startPlate } from "./next.plate.ts";
import { inSight, LONG } from "./next.member.ts";
import { contrast } from "./next.contrast.ts";

after(() => assert.deepEqual(errors, []));
const FLOOR = plate("Floor", [0, 0, 0.1196], 24, 12);
const step = (p: Page, name: string) => p.locator(`.rule [data-step="${name}"]`);
const card = (p: Page) => p.locator(".cutcard");
const inCard = (p: Page, label: string) => p.locator(".nx").getByLabel(label, { exact: true });
const rows = async (p: Page) => (await panel(p).locator("[data-cut]").allTextContents()).map((t) => t.trim());
const focused = (p: Page) => p.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.textContent ?? "");
const make = async (p: Page, name: string) => { await p.locator(".pfoot .go").click(); await panel(p).waitFor({ state: "detached" }); await step(p, name).waitFor(); await built(p); };
/** Where a place on the plate stands in the window, seen straight on. */
async function at(p: Page, x: number, y: number, w: number, h: number): Promise<[number, number]> {
  const b = await p.locator(".cutview path.shape").evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  return [b.x + b.w * x / w, b.y + b.h * (1 - y / h)];
}
const click = async (p: Page, x: number, y: number, w: number, h: number) => { const q = await at(p, x, y, w, h); await p.mouse.move(...q); await frames(p); await p.mouse.click(...q); await frames(p); };
/** Types in a box the way a person does: all of it picked, then one key at a time. */
async function keys(p: Page, label: string, text: string, root = p.locator(".nx")): Promise<void> {
  await root.getByLabel(label, { exact: true }).click();
  await p.keyboard.press("Control+a");
  for (const k of text) { await p.keyboard.press(k); await frames(p); }
  await p.keyboard.press("Tab"); await frames(p);
}
/** The design's own step, from its file. */
const stepOf = (file: string, name: string) => JSON.parse(file).drawn.find((d: { name: string }) => d.name === name);
/** The laser's file of a part of a saved design, from the shop's own code. */
function laser(file: string, name: string): string {
  const part = buildModel(JSON.parse(file)).parts.find((x) => "where" in x && x.where === name)!;
  return dxfText(profile(part as never), "test");
}
const count = (dxf: string) => ["CIRCLE", "ARC", "LINE"].map((what) => dxf.split(/\r?\n/).filter((l) => l === what).length);
/** A new plate of this size, square corners. */
async function start(p: Page, w: string, h: string, square = true): Promise<void> {
  await startPlate(p);
  await put(p, "Width", w); await put(p, "Height", h);
  if (square) { await more(p); await put(p, "Corner radius", "0"); await panel(p).locator("summary").click(); }
}

test("by mouse: a click puts a hole on the plate at its true size, its sizes are typed right there, and a click on it opens it again", async (t) => {
  const p = await open(await person());
  t.after(() => p.context().close());
  await begin(p, "Mouse", [FLOOR]);
  await start(p, "12", "8");
  await button(p, "Add a hole").click();
  assert.match(await says(p), /Click where the hole goes on the plate/);
  await p.mouse.move(...await at(p, 3, 2, 12, 8)); await frames(p);
  assert.equal(await p.locator("[data-would]").count(), 1, "it shows before it is taken");
  await click(p, 3, 2, 12, 8);
  assert.equal(await focused(p), "Hole 1 size", "the first key types its size");
  assert.deepEqual([await inCard(p, "Hole 1 x").inputValue(), await inCard(p, "Hole 1 y").inputValue(), await inCard(p, "Hole 1 size").inputValue()], ["3", "2", "3/8"]);
  const wide = () => p.locator('[data-cutout="hole1"]').evaluate((e) => (e as SVGPathElement).getBBox().width), was = await wide();
  await p.keyboard.type("3/4"); await frames(p);
  assert.ok(Math.abs(await wide() / was - 2) < 0.05, "twice the size on the plate, as it is typed");
  await keys(p, "Hole 1 x", "2-1/2");
  await p.keyboard.press("Enter"); await frames(p);
  assert.equal(await card(p).count(), 0, "Enter closes it");
  assert.deepEqual(await rows(p), ["Hole 1 3/4 at 2-1/2, 2"]);
  // A slot by its middle, and a notch in the edge that was clicked.
  await button(p, "Add a slot").click(); await click(p, 7, 5, 12, 8);
  assert.equal(await focused(p), "Slot 1 length");
  await keys(p, "Slot 1 length", "3"); await keys(p, "Slot 1 width", "1/2");
  await button(p, "Add a notch").click(); await click(p, 11.9, 4, 12, 8);
  assert.deepEqual([await inCard(p, "Notch 1 edge").inputValue(), await inCard(p, "Notch 1 at").inputValue()], ["right", "4"]);
  await keys(p, "Notch 1 width", "2"); await keys(p, "Notch 1 depth", "1");
  // The hole is changed by a click on it, and copied to the corners.
  await p.locator('[data-cutout="hole1"]').click();
  assert.equal(await focused(p), "Hole 1 size");
  await keys(p, "Hole 1 size", "1/2");
  await button(p, "Copy to four corners").click();
  assert.deepEqual(await rows(p), ["Hole 1 1/2 at 2-1/2, 2", "Hole 2 1/2 at 9-1/2, 2", "Hole 3 1/2 at 2-1/2, 6", "Hole 4 1/2 at 9-1/2, 6", "Slot 1 3 x 1/2 at 7, 5", "Notch 1 2 x 1, right at 4"]);
  assert.deepEqual(await p.locator(".cuttag").allTextContents(), ["4 x 1/2 holes", "3 x 1/2 slot", "2 x 1 notch"]);
  await p.locator('[data-cut="hole3"]').click(); await button(p, "Take out hole 3").click();
  assert.equal((await rows(p)).length, 5);
  await make(p, "Plate 2");
  const made = stepOf(await save(p), "Plate 2");
  assert.deepEqual([made.holes, made.slots, made.notches], [[{ x: 2.5, y: 2, d: 0.5 }, { x: 9.5, y: 2, d: 0.5 }, { x: 9.5, y: 6, d: 0.5 }], [{ x: 7, y: 5, w: 3, h: 0.5, r: 0.25 }], [{ edge: "right", at: 4, w: 2, depth: 1 }]]);
});

test("a click off the plate adds nothing and says so, Escape stops the placing, and the tool's own key starts it", async (t) => {
  const p = await open(await person());
  t.after(() => p.context().close());
  await begin(p, "Off", [FLOOR]);
  await start(p, "12", "8");
  await button(p, "Add a hole").click();
  await click(p, 12.6, 9, 12, 8);
  assert.match((await word(p))!, /That is not on the plate/);
  assert.deepEqual(await rows(p), []);
  await p.keyboard.press("Escape"); await frames(p);
  assert.equal(await panel(p).locator("[data-aiming]").count(), 0);
  assert.equal(await word(p), "", "the words go with it");
  assert.equal(await panel(p).count(), 1, "the plate stays open");
  await p.locator('.bar [data-tool="hole"]').click();
  assert.match(await says(p), /Click where the hole goes on the plate/);
});

test("by keyboard alone: a hole, the four corners, a slot, a notch, one taken out, one step back at a time", async (t) => {
  const p = await open(await person()), key = p.keyboard;
  t.after(() => p.context().close());
  await begin(p, "Keys", [FLOOR]);
  await key.press("Control+k"); await key.type("Plate"); await key.press("Enter");
  await size(p, "Width").waitFor();
  await key.type("10"); await key.press("Tab"); await key.type("6"); await key.press("Tab"); await frames(p);
  await button(p, "Add a hole").focus(); await key.press("Enter"); await frames(p);
  assert.equal(await focused(p), "Put it in the middle");
  await key.press("Enter"); await frames(p);
  assert.equal(await focused(p), "Hole 1 size");
  await key.type("1/4"); await key.press("Tab"); assert.equal(await focused(p), "Hole 1 x");
  await key.type("1"); await key.press("Tab"); await key.type("1-1/2"); await key.press("Enter"); await frames(p);
  assert.equal(await focused(p), "Add a hole");
  assert.deepEqual(await rows(p), ["Hole 1 1/4 at 1, 1-1/2"]);
  await button(p, "Copy to four corners").focus(); await key.press("Enter"); await frames(p);
  assert.equal(await focused(p), "Add a hole");
  await key.press("Tab"); assert.equal(await focused(p), "Add a slot");
  await key.press("Enter"); await frames(p); await key.press("Enter"); await frames(p);
  await key.type("2"); await key.press("Tab"); await key.type("0.5"); await key.press("Enter"); await frames(p);
  await key.press("Tab"); await key.press("Enter"); await frames(p); await key.press("Enter"); await frames(p);
  assert.equal(await focused(p), "Notch 1 width");
  await key.press("Escape"); await frames(p); // closes the notch, not the plate
  assert.equal(await card(p).count(), 0);
  assert.equal((await rows(p)).length, 6);
  await panel(p).locator('[data-cut="hole2"]').focus(); await key.press("Enter"); await frames(p);
  await key.type("9"); await key.press("Escape"); await frames(p);
  assert.equal(await inCard(p, "Hole 2 size").inputValue(), "1/4", "Escape takes back what was typed first");
  await button(p, "Take out hole 2").focus(); await key.press("Enter"); await frames(p);
  assert.equal((await rows(p)).length, 5);
  await size(p, "Width").focus(); await key.press("Enter");
  await panel(p).waitFor({ state: "detached" });
  const made = stepOf(await save(p), "Plate 2");
  assert.deepEqual(made.holes, [{ x: 1, y: 1.5, d: 0.25 }, { x: 1, y: 4.5, d: 0.25 }, { x: 9, y: 4.5, d: 0.25 }]);
  assert.deepEqual([made.slots, made.notches], [[{ x: 5, y: 3, w: 2, h: 0.5, r: 0.25 }], [{ edge: "top", at: 5, w: 1, depth: 0.5 }]]);
});

/** The same work on either screen: only where the hand goes differs. */
async function add(p: Page, isNew: boolean, kind: string, sizes: Record<string, string>): Promise<void> {
  const root = p.locator(isNew ? ".nx" : ".sketch");
  await root.getByRole("button", { name: `Add a ${kind}`, exact: true }).click();
  if (isNew) await button(p, "Put it in the middle").click();
  for (const [label, v] of Object.entries(sizes)) if (label.endsWith("edge")) await root.getByLabel(label, { exact: true }).selectOption(v); else await keys(p, label, v, root);
  if (isNew) { await card(p).locator(".sz").first().focus(); await p.keyboard.press("Enter"); await frames(p); }
}
async function repeat(p: Page, isNew: boolean, kind: string, sizes: Record<string, string>): Promise<void> {
  const root = p.locator(isNew ? ".nx" : ".sketch");
  if (isNew) await panel(p).locator("[data-repeat]").click();
  await root.getByLabel("Pattern", { exact: true }).selectOption(kind);
  for (const [label, v] of Object.entries(sizes)) await keys(p, label, v, root);
  await root.getByRole("button", { name: "Make the pattern" }).click(); await frames(p);
}
test("the same plates made on both screens are the same design file and the same laser file, circle for circle, arc for arc, line for line", async (t) => {
  const files: string[] = [];
  for (const isNew of [false, true]) {
    const p = await open(await person());
    t.after(() => p.context().close());
    await begin(p, isNew ? "Same new" : "Same old", [FLOOR]);
    if (!isNew) { await use(p, "oldscreen"); await p.locator("[data-draw-plate]").waitFor(); }
    const root = p.locator(isNew ? ".nx" : ".sketch");
    const begun = async (name: string) => {
      if (isNew) await startPlate(p); else { await p.locator("[data-draw-plate]").click(); await p.locator(".sketch-view").waitFor(); }
      await root.getByLabel("Name", { exact: true }).fill(name);
      await keys(p, "Width", "12", root); await keys(p, "Height", "10", root);
      if (isNew) await more(p);
      await keys(p, "Corner radius", "0", root);
    };
    const done = async (name: string) => { await root.getByRole("button", { name: "Make it a part" }).click(); if (isNew) await panel(p).waitFor({ state: "detached" }); await built(p); if (isNew) await step(p, name).waitFor(); };
    await begun("Mixed");
    await add(p, isNew, "hole", { "Hole 1 x": "1", "Hole 1 y": "1", "Hole 1 size": "1/2" });
    await root.getByRole("button", { name: "Copy to four corners" }).click();
    await add(p, isNew, "slot", { "Slot 1 x": "6", "Slot 1 y": "4.0313", "Slot 1 length": "1/4", "Slot 1 width": "2" });
    await add(p, isNew, "notch", { "Notch 1 edge": "left", "Notch 1 at": "5", "Notch 1 width": "1-1/2", "Notch 1 depth": "3/4" });
    await done("Mixed");
    for (const [name, kind, sizes] of [
      ["Row", "across", { "How many": "5", Spacing: "2" }], ["Up", "up", { "How many": "3", Spacing: "1.5" }],
      ["Grid", "grid", { "How many": "4", Rows: "3", Spacing: "1", "Row spacing": "3/4" }], ["Bolts", "circle", { "How many": "6", "Bolt circle diameter": "3" }]] as const) {
      await begun(name);
      await add(p, isNew, "hole", { "Hole 1 x": "3", "Hole 1 y": "4", "Hole 1 size": "1/4" });
      await repeat(p, isNew, kind, sizes);
      await done(name);
    }
    files.push(await save(p));
  }
  const plain = (f: string) => f.replaceAll(/Same (new|old)/g, "Same").replaceAll(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, "then");
  assert.equal(plain(files[1]!), plain(files[0]!));
  // By hand: 4 holes; a slot is 2 round ends, each two quarters, and 2 sides; a square plate is 4 sides, and a notch in one of them makes that side 5.
  for (const [name, want] of [["Mixed", [4, 4, 2 + 3 + 5]], ["Row", [5, 0, 4]], ["Up", [3, 0, 4]], ["Grid", [12, 0, 4]], ["Bolts", [6, 0, 4]]] as const) {
    const [old, now] = files.map((f) => laser(f, name));
    assert.deepEqual(count(now!), want, name);
    assert.equal(now, old, name);
  }
});

test("the keyboard stays where the hand is: on the line that opens and closes a hole", async (t) => {
  const p = await open(await person());
  t.after(() => p.context().close());
  await begin(p, "Focus", [FLOOR]);
  await start(p, "12", "8");
  await add(p, true, "hole", {});
  const line = panel(p).locator('[data-cut="hole1"]'), on = () => p.evaluate(() => (document.activeElement as HTMLElement).dataset.cut);
  await line.click(); assert.equal(await focused(p), "Hole 1 size");
  await line.click(); await frames(p); assert.equal(await on(), "hole1");
  await button(p, "Add a slot").click(); await frames(p); assert.equal(await focused(p), "Put it in the middle");
  // The tool's own key while a face is being picked: the picking stops and the hole is placed.
  await p.keyboard.press("Escape"); await panel(p).getByRole("button", { name: "Pick a face" }).click();
  await button(p, "Add a hole").click(); await frames(p);
  assert.equal(await focused(p), "Put it in the middle");
  assert.equal(await panel(p).locator("[data-picking]").count(), 0);
});

test("where the browser cannot draw 3D the panel alone does it all", async (t) => {
  const who = await person();
  await who.addInitScript(() => { const real = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...more: never[]) { return /webgl/.test(kind) ? null : (real as (...a: unknown[]) => unknown).call(this, kind, ...more); } as never; });
  const p = await who.newPage();
  t.after(() => who.close());
  p.setDefaultTimeout(Number(process.env.WAIT ?? 20_000));
  await p.goto(`${url}?screen=new`); await p.locator(".bar").waitFor();
  await p.locator(".groups").getByRole("button", { name: "Sheet metal", exact: true }).click();
  await p.locator('.bar [data-tool="plate"]').click(); await panel(p).waitFor();
  await keys(p, "Width", "12"); await keys(p, "Height", "8");
  await button(p, "Add a hole").click(); await button(p, "Put it in the middle").click();
  await keys(p, "Hole 1 size", "1/2"); await keys(p, "Hole 1 x", "1"); await keys(p, "Hole 1 y", "1");
  await button(p, "Copy to four corners").click();
  assert.deepEqual(await rows(p), ["Hole 1 1/2 at 1, 1", "Hole 2 1/2 at 11, 1", "Hole 3 1/2 at 1, 7", "Hole 4 1/2 at 11, 7"]);
  assert.ok(await button(p, "Make it a part").isEnabled());
});

test("a pattern shows every copy before it is taken, one that leaves the plate is refused in words, and the plate waits for it", async (t) => {
  const p = await open(await person());
  t.after(() => p.context().close());
  await begin(p, "Pattern", [FLOOR]);
  await start(p, "12", "8");
  await add(p, true, "hole", { "Hole 1 x": "2", "Hole 1 y": "2" });
  await panel(p).locator("[data-repeat]").click(); await frames(p);
  assert.equal(await focused(p), "Pattern");
  const copies = () => p.locator(".cutview .copy").count(), take = button(p, "Make the pattern"), go = button(p, "Make it a part");
  assert.equal(await copies(), 4);
  assert.deepEqual(await rows(p), []);
  assert.match(await says(p), /Make the pattern first, or let it go/);
  assert.ok(await go.isDisabled());
  await keys(p, "How many", "6"); assert.equal(await copies(), 6);
  await keys(p, "Spacing", "3");
  assert.match(await says(p), /hole 5 at 14, 2 runs off the plate\. Move hole 5 or make the plate bigger/);
  assert.equal(await p.locator(".cutview .copy.bad").count(), 6);
  assert.ok(await take.isDisabled());
  // What is no count, none at all, and far too many stay in the box, red.
  for (const [text, said] of [["0", /How many: Type a whole number/], ["2.5", /How many: Type a whole number/], ["", /How many: Type a whole number/], ["100000", /at most 1000 holes/]] as const) {
    await keys(p, "How many", text || "1"); if (!text) { await field(p, "How many").focus(); await p.keyboard.press("Backspace"); await p.keyboard.press("Tab"); await frames(p); }
    assert.deepEqual([await field(p, "How many").inputValue(), await field(p, "How many").getAttribute("aria-invalid")], [text, "true"]);
    assert.match(await says(p), said);
    assert.ok(await take.isDisabled());
  }
  // Let go, nothing of it is left behind.
  await panel(p).locator("[data-repeat]").click(); await frames(p);
  assert.equal(await says(p), "");
  assert.deepEqual(await rows(p), ["Hole 1 3/8 at 2, 2"]);
  assert.ok(await go.isEnabled());
  await panel(p).locator("[data-repeat]").click();
  await field(p, "Pattern").selectOption("grid");
  await keys(p, "How many", "4"); await keys(p, "Rows", "2"); await keys(p, "Spacing", "2"); await keys(p, "Row spacing", "3");
  assert.equal(await copies(), 8);
  await field(p, "Row spacing").focus(); await p.keyboard.press("Tab"); assert.equal(await focused(p), "Make the pattern");
  await p.keyboard.press("Enter"); await frames(p);
  assert.equal((await rows(p)).length, 8);
  await make(p, "Plate 2");
  // Nothing of it is there for the next plate.
  await start(p, "12", "8");
  await add(p, true, "hole", {});
  await panel(p).locator("[data-repeat]").click();
  assert.deepEqual([await field(p, "Pattern").inputValue(), await field(p, "How many").inputValue()], ["across", "4"]);
});

test("a hole or slot off the plate is refused, stays in its box, red, and the words say how to fix it", async (t) => {
  const p = await open(await person());
  t.after(() => p.context().close());
  await begin(p, "Refused", [FLOOR]);
  await start(p, "8", "6");
  await add(p, true, "hole", { "Hole 1 x": "2" }); await add(p, true, "slot", { "Slot 1 y": "1" }); await add(p, true, "notch", {});
  const go = button(p, "Make it a part");
  for (const [row, label, text, said] of [
    ["hole1", "Hole 1 x", "20", /hole 1 at 20, 3 runs off the plate\. Move hole 1 or make the plate bigger/], ["hole1", "Hole 1 size", "0", /hole 1 needs x, y and a size/], ["hole1", "Hole 1 size", "abc", /Hole 1 size: "abc" is not inches/],
    ["hole1", "Hole 1 size", "1/0", /Hole 1 size/], ["slot1", "Slot 1 length", "9", /slot 1 .*runs off the plate\. Move slot 1/], ["slot1", "Slot 1 y", "", /Slot 1 y/], ["notch1", "Notch 1 depth", "7", /cut the plate in two/], ["notch1", "Notch 1 at", "0", /notch 1 runs off the edge/]] as const) {
    await panel(p).locator(`[data-cut="${row}"]`).click();
    const b = inCard(p, label), was = await b.inputValue(), before = await rows(p);
    await keys(p, label, text || "1"); if (!text) { await b.focus(); await p.keyboard.press("Backspace"); await p.keyboard.press("Tab"); await frames(p); }
    assert.deepEqual([await b.inputValue(), await b.getAttribute("aria-invalid")], [text, "true"], `${label} "${text}"`);
    assert.match(await says(p), said);
    assert.ok(await go.isDisabled());
    // It waits there while something else is changed and while it is closed.
    await field(p, "Name").fill(`Try ${label}`);
    await panel(p).locator(`[data-cut="${row}"]`).click(); await frames(p);
    assert.match((await panel(p).locator(".cutline.red").textContent())!, new RegExp(row.replace(/1$/, " 1"), "i"));
    await panel(p).locator(`[data-cut="${row}"]`).click(); await frames(p);
    assert.equal(await b.inputValue(), text);
    await b.focus(); await p.keyboard.press("Escape"); await frames(p);
    assert.equal(await b.inputValue(), was, `${label}: the last good size`);
    assert.deepEqual(await rows(p), before);
    assert.equal(await says(p), "");
    await panel(p).locator(`[data-cut="${row}"]`).click(); await frames(p);
  }
  // Two that need each other: a slot too far along is taken once the plate is long enough for it.
  await panel(p).locator('[data-cut="slot1"]').click();
  await keys(p, "Slot 1 x", "15"); await put(p, "Width", "20");
  assert.equal(await says(p), "");
  assert.match((await rows(p)).join(), /Slot 1 1-1\/2 x 3\/8 at 15, 1/);
});

test("nought, less, nothing, a hair, a mile, 1/0 and a word get into no box of a hole, slot, notch or pattern (E40)", async (t) => {
  const p = await open(await person());
  t.after(() => p.context().close());
  await begin(p, "Bad", [FLOOR]);
  await start(p, "8", "6");
  await add(p, true, "hole", { "Hole 1 x": "1", "Hole 1 y": "1" }); await add(p, true, "slot", {}); await add(p, true, "notch", {});
  const good = await rows(p), go = button(p, "Make it a part"), BAD = ["0", "-1", "", "0.0000001", "100000", "1/0", "abc"];
  const refused = async (label: string, root: () => ReturnType<typeof inCard>) => {
    const was = await root().inputValue();
    for (const text of BAD) {
      await root().fill(text); await root().blur(); await frames(p);
      assert.deepEqual([await root().inputValue(), await go.isDisabled()], [text, true], `${label} "${text}"`);
      assert.ok((await says(p)).length > 12, `${label} "${text}" is said`);
      await root().focus(); await p.keyboard.press("Escape"); await frames(p);
      assert.equal(await root().inputValue(), was, `${label}: the last good one after "${text}"`);
    }
  };
  for (const [row, labels] of [["hole1", ["Hole 1 size", "Hole 1 x", "Hole 1 y"]], ["slot1", ["Slot 1 length", "Slot 1 width", "Slot 1 x", "Slot 1 y"]], ["notch1", ["Notch 1 width", "Notch 1 depth", "Notch 1 at"]]] as const) {
    await panel(p).locator(`[data-cut="${row}"]`).click();
    for (const label of labels) await refused(label, () => inCard(p, label));
  }
  assert.deepEqual(await rows(p), good);
  await panel(p).locator("[data-repeat]").click();
  await field(p, "Pattern").selectOption("grid");
  await keys(p, "How many", "2");
  // A pattern's sizes only make sense together (a row may run the other way): what cannot be is refused by its box or by its copies.
  const never = async (label: string) => {
    const was = await field(p, label).inputValue();
    assert.ok(await button(p, "Make the pattern").isEnabled(), label);
    for (const text of BAD) {
      await field(p, label).fill(text); await field(p, label).blur(); await frames(p);
      assert.ok(await button(p, "Make the pattern").isDisabled(), `${label} "${text}"`);
      assert.ok((await panel(p).getByRole("alert").allTextContents()).join("").length > 12, `${label} "${text}" is said`);
    }
    await put(p, label, was);
  };
  for (const label of ["How many", "Rows", "Spacing", "Row spacing"]) await never(label);
  await panel(p).locator("[data-repeat]").click(); await panel(p).locator('[data-cut="hole1"]').click();
  await keys(p, "Hole 1 x", "1-1/2"); await keys(p, "Hole 1 y", "1-1/2");
  await panel(p).locator("[data-repeat]").click(); await field(p, "Pattern").selectOption("circle");
  await never("Bolt circle diameter");
});

test("a row of five and a circle of six are all there, each in its place, and a row of seven names the hole that misses (E25)", async (t) => {
  const p = await open(await person());
  t.after(() => p.context().close());
  await begin(p, "Rows", [FLOOR]);
  const holes = (dxf: string) => { const l = dxf.split(/\r?\n/).map((x) => x.trim()); return l.flatMap((x, i) => (x === "CIRCLE" ? [["10", "20", "40"].map((k) => { let j = i + 1; while (l[j] !== k) j++; return Number(l[j + 1]); })] : [])); };
  await start(p, "12", "6");
  await add(p, true, "hole", { "Hole 1 x": "2", "Hole 1 y": "3", "Hole 1 size": "1/2" });
  await repeat(p, true, "across", { "How many": "5", Spacing: "2" });
  assert.equal((await rows(p)).length, 5);
  await panel(p).locator("[data-repeat]").click(); await keys(p, "How many", "7");
  assert.match(await says(p), /hole 6 at 12, 3 runs off the plate/);
  await panel(p).locator("[data-repeat]").click();
  await make(p, "Plate 2");
  await start(p, "12", "6");
  await add(p, true, "hole", { "Hole 1 size": "1/2" });
  await repeat(p, true, "circle", { "How many": "6", "Bolt circle diameter": "4" });
  await make(p, "Plate 3");
  const file = await save(p), row = holes(laser(file, "Plate 2")), ring = holes(laser(file, "Plate 3"));
  // The laser's file may start its page elsewhere: the holes are held against the first of them, and against their middle.
  assert.equal(row.length, 5); assert.equal(ring.length, 6);
  row.sort((a, b) => a[0]! - b[0]!).forEach((h, i) => { assert.ok(Math.abs(h[0]! - row[0]![0]! - 2 * i) < 0.001 && Math.abs(h[1]! - row[0]![1]!) < 0.001, `hole ${i + 1} of the row`); });
  const mid = [0, 1].map((k) => ring.reduce((n, h) => n + h[k]!, 0) / 6);
  for (const h of ring) assert.ok(Math.abs(Math.hypot(h[0]! - mid[0]!, h[1]! - mid[1]!) - 2) < 0.001);
});

test("no size's words lie on others, on a cut-out or over the plate's edge (E61), and Make takes the last size typed at once (E32)", async (t) => {
  const p = await open(await person());
  t.after(() => p.context().close());
  const six = Array.from({ length: 6 }, (_, i) => ({ x: 1 + 0.375 * i, y: 1, d: 0.25 }));
  await begin(p, "Words", [{ ...plate("Tight", [0, 0, 0.1196], 6, 3), chamfer: 0.0625, holes: [...six, { x: 5.5, y: 0.4, d: 0.5 }, { x: 5.5, y: 1.2, d: 0.375 }], slots: [{ x: 5, y: 2.5, w: 1, h: 0.25, r: 0.125 }], notches: [{ edge: "left", at: 1.5, w: 0.0625, depth: 0.0625 }, { edge: "top", at: 2, w: 0.5, depth: 0.25 }] }]);
  await step(p, "Tight").dblclick(); await panel(p).waitFor();
  await p.locator('.nx .cube [data-side="top"]').click(); await frames(p); await p.waitForTimeout(300);
  const wrong = await p.evaluate(() => {
    const out: string[] = [], tags = [...document.querySelectorAll<SVGGraphicsElement>(".cuttag")], rim = document.querySelector<SVGPathElement>(".cutview path.shape")!, cuts = [...document.querySelectorAll<SVGGraphicsElement>(".cutout")];
    const r = (e: SVGGraphicsElement) => e.getBBox(), hits = (a: DOMRect, b: DOMRect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y + 3 < b.y + b.height && b.y + 3 < a.y + a.height;
    tags.forEach((a, i) => { for (const b of [...tags.slice(i + 1), ...cuts]) if (hits(r(a), r(b))) out.push(`${a.textContent} on ${b.textContent || b.dataset.cutout}`); });
    for (let n = 0, long = rim.getTotalLength(); n < long; n += 2) { const q = rim.getPointAtLength(n); for (const a of tags) { const b = r(a); if (q.x > b.x && q.x < b.x + b.width && q.y > b.y + 3 && q.y < b.y + b.height - 3) out.push(`${a.textContent} over the edge`); } }
    return { out: [...new Set(out)], tags: tags.length };
  });
  assert.deepEqual(wrong, { out: [], tags: 7 });
  await panel(p).locator('[data-cut="hole7"]').click();
  await p.keyboard.type("5/8"); // and nothing else: the box is still in the hand
  await make(p, "Tight");
  assert.equal(stepOf(await save(p), "Tight").holes[6].d, 0.625);
});

test("undo takes one hole with all that was typed for it, not one key, and redo brings it back", async (t) => {
  const p = await open(await person()), key = p.keyboard;
  t.after(() => p.context().close());
  await begin(p, "Undo", [FLOOR]);
  await start(p, "12", "8");
  await add(p, true, "hole", { "Hole 1 size": "1/2", "Hole 1 x": "2-1/2", "Hole 1 y": "3" });
  await add(p, true, "hole", { "Hole 2 size": "3/4", "Hole 2 x": "9" });
  const both = await rows(p);
  assert.equal(both.length, 2);
  await key.press("Control+z"); await frames(p); assert.deepEqual(await rows(p), both.slice(0, 1));
  await key.press("Control+z"); await frames(p); assert.deepEqual(await rows(p), []);
  await key.press("Control+y"); await frames(p); await key.press("Control+Shift+Z"); await frames(p);
  assert.deepEqual(await rows(p), both);
  // A size changed later is one step of its own, from inside its box too.
  await panel(p).locator('[data-cut="hole1"]').click(); await keys(p, "Hole 1 size", "1-1/16");
  await inCard(p, "Hole 1 size").focus(); await key.press("Control+z"); await frames(p);
  assert.deepEqual(await rows(p), both);
  await key.press("Control+z"); await key.press("Control+z"); await frames(p);
  assert.deepEqual(await rows(p), []);
  assert.equal(await size(p, "Width").inputValue(), "12");
});

test("a hole that is a named size or a formula is kept as it was typed, follows it, and a slot's ends stay round", async (t) => {
  const p = await open(await person());
  t.after(() => p.context().close());
  await begin(p, "Named", [FLOOR], { sizes: [{ name: "bolt", value: 0.5 }, { name: "wide", value: 10 }] });
  await start(p, "12", "8");
  await put(p, "Width", "wide");
  await add(p, true, "hole", { "Hole 1 size": "bolt", "Hole 1 x": "wide / 4", "Hole 1 y": "bolt * 4" });
  await add(p, true, "slot", { "Slot 1 length": "wide / 5", "Slot 1 width": "bolt", "Slot 1 y": "6" });
  assert.deepEqual(await rows(p), ["Hole 1 bolt at wide / 4, bolt * 4", "Slot 1 wide / 5 x bolt at 5, 6"]);
  assert.match((await p.locator(".cuttag").allTextContents()).join(), /1\/2 hole/, "the drawing says how big it is");
  await panel(p).locator('[data-cut="hole1"]').click(); await keys(p, "Hole 1 size", "nut");
  assert.equal(await inCard(p, "Hole 1 size").getAttribute("aria-invalid"), "true", "a name that is not there");
  await inCard(p, "Hole 1 size").focus(); await p.keyboard.press("Escape");
  await button(p, "Copy to four corners").click();
  await make(p, "Plate 2");
  const file = await save(p), made = stepOf(file, "Plate 2");
  assert.deepEqual(made.holes[0], { x: "wide / 4", y: "bolt * 4", d: "bolt" });
  assert.deepEqual(made.holes.map((h: { d: string }) => h.d), ["bolt", "bolt", "bolt", "bolt"]);
  assert.deepEqual(count(laser(file, "Plate 2")), [4, 4, 6]);
  const bigger = JSON.parse(file); bigger.sizes.find((s: { name: string }) => s.name === "bolt").value = 0.75;
  assert.deepEqual(count(laser(JSON.stringify(bigger), "Plate 2")), [4, 4, 6], "a bigger bolt: the ends are still round");
});

/** Does it while the app asks something, answers, and gives back what was asked; "" when nothing was. */
async function asked(p: Page, yes: boolean, what: () => Promise<unknown>): Promise<string> {
  let said = "";
  const answer = (d: Dialog) => { said = d.message(); void (yes ? d.accept() : d.dismiss()); };
  p.on("dialog", answer);
  await what(); await frames(p);
  p.off("dialog", answer);
  return said;
}
/** The plate that is there, opened on either screen; what holds its boxes comes back. */
async function edit(p: Page, isNew: boolean, name: string) {
  if (isNew) { await step(p, name).dblclick(); await panel(p).waitFor(); return p.locator(".nx"); }
  if (await p.locator(".app.next").count()) await use(p, "oldscreen");
  await p.locator(".timeline .step.drawn").getByText(`Plate: ${name}`).click(); await p.locator(".sketch-view").waitFor();
  return p.locator(".sketch");
}
const ON_BOTH = [["the new screen", true], ["the old screen", false]] as const;

test("turned to wood, or drawn corner by corner, a plate names each cut-out that goes before it goes; no keeps them, and Undo brings them back", async (t) => {
  const p = await open(await person()), key = p.keyboard;
  t.after(() => p.context().close());
  const all = { ...plate("All", [0, 0, 0.1196], 12, 8), holes: [{ x: 1, y: 1, d: 0.375 }, { x: 3, y: 1, d: 0.375 }], slots: [{ x: 6, y: 4, w: 2, h: 0.5, r: 0.25 }], notches: [{ edge: "left", at: 5, w: 1, depth: 0.5 }] };
  const { holes: _h, slots: _s, ...one } = all;
  for (const [where, isNew] of ON_BOTH) {
    await begin(p, `Wood ${where}`, [all, { ...one, name: "One", at: [20, 0, 0.1196] }]);
    for (const [name, inWood, inCorners] of [["All", /takes holes 1 and 2, slot 1 and notch 1 away/, /takes notch 1 away/], ["One", /takes notch 1 away/, /takes notch 1 away/]] as const) {
      const root = await edit(p, isNew, name), box = (l: string) => root.getByLabel(l, { exact: true }), cuts = async () => (isNew ? (await rows(p)).length : root.locator("[data-hole], [data-slot], [data-notch]").count());
      if (isNew) await more(p);
      const n = await cuts(), id = (await root.locator('optgroup[label="Wood"] option').first().getAttribute("value"))!;
      for (const [label, to, was, words] of [["Material", id, "sheet 11ga", inWood], ["Shape", "corners", "rectangle", inCorners]] as const) {
        const about = `${where}, ${name}, ${label}`;
        assert.match(await asked(p, false, () => box(label).selectOption(to)), words, about);
        assert.deepEqual([await box(label).inputValue(), await cuts()], [was, n], `${about}: no`);
        assert.match(await asked(p, true, () => box(label).selectOption(to)), words, about);
        assert.deepEqual([await box(label).inputValue(), await cuts()], [to, label === "Material" ? 0 : n - 1], `${about}: yes`);
        // The old screen has no Undo of its own for a plate being drawn: its change is a step of the new screen's.
        if (!isNew) { await p.goBack(); await panel(p).waitFor(); }
        await panel(p).locator("summary").focus(); await key.press("Control+z"); await frames(p);
        assert.equal((await rows(p)).length, n, `${about}: Undo`);
        if (!isNew) { await use(p, "oldscreen"); await p.locator(".sketch-view").waitFor(); }
      }
      // Wood is all there is left to say of it: nothing is refused but the grain.
      await asked(p, true, () => box("Material").selectOption(id)); await box("Grain").selectOption("lengthwise"); await frames(p);
      assert.ok(await root.getByRole("button", { name: "Update the part" }).isEnabled(), `${where}, ${name}`);
      if (isNew) for (const no of ["Add a hole", "Add a slot", "Add a notch"]) assert.equal(await button(p, no).count(), 0, no);
      if (isNew && name === "All") { await p.locator('.bar [data-tool="hole"]').click(); assert.match((await word(p))!, /a wood plate takes no holes, slots or notches/); }
      await root.getByRole("button", { name: "Update the part" }).click(); await built(p);
    }
    const file = await save(p);
    for (const name of ["All", "One"]) { const made = stepOf(file, name); assert.ok(!made.holes?.length && !made.slots?.length && !made.notches, `${where}, ${name}`); }
    if (!isNew) await p.goBack();
    await p.locator(".rule").waitFor();
  }
});

test("a hole is changed after the plate is drawn corner by corner, and one the new edge leaves out is refused", async (t) => {
  const p = await open(await person());
  t.after(() => p.context().close());
  await begin(p, "Corners", [FLOOR]);
  await start(p, "12", "8");
  await add(p, true, "hole", { "Hole 1 x": "10", "Hole 1 y": "6" });
  await more(p);
  await field(p, "Shape").selectOption("corners");
  assert.equal(await button(p, "Add a notch").count(), 0, "a notch is drawn as corners here");
  await keys(p, "Corner 3 x", "7");
  assert.match(await says(p), /runs off the plate's edge\. Move hole 1 or make the plate bigger/);
  await panel(p).locator('[data-cut="hole1"]').click(); await keys(p, "Hole 1 x", "4"); await keys(p, "Hole 1 size", "1");
  assert.equal(await says(p), "", "the corner that waited is taken with it");
  assert.equal(await field(p, "Corner 3 x").inputValue(), "7");
  await make(p, "Plate 2");
  assert.deepEqual(count(laser(await save(p), "Plate 2")), [1, 0, 4]);
});

test("an old plate with holes, slots and notches opened and kept unchanged is the same, letter for letter, and a cut-out keeps its own corners", async (t) => {
  const p = await open(await person());
  t.after(() => p.context().close());
  const old = { ...plate("Old", [0, 0, 0.1196], 12, 8), r: 0.5, holes: [{ x: 1.03125, y: 1, d: 0.28 }, { x: "wide / 2", y: 7, d: 0.375 }], slots: [{ x: 6, y: 4, w: 3, h: 2, r: 0.25 }], notches: [{ edge: "top", at: 2, w: 1, depth: 0.5 }] };
  await begin(p, "Old", [old], { sizes: [{ name: "wide", value: 10 }] });
  await step(p, "Old").dblclick(); await panel(p).waitFor();
  for (const row of ["hole1", "hole2", "slot1", "notch1"]) { await panel(p).locator(`[data-cut="${row}"]`).click(); await frames(p); await p.keyboard.press("Tab"); await p.keyboard.press("Tab"); await frames(p); }
  await make(p, "Old");
  await start(p, "3", "3"); await make(p, "Plate 2"); // something to save
  assert.equal(JSON.stringify(stepOf(await save(p), "Old")), JSON.stringify(old));
  await step(p, "Old").dblclick(); await panel(p).waitFor();
  await panel(p).locator('[data-cut="slot1"]').click(); await keys(p, "Slot 1 length", "4");
  await make(p, "Old");
  assert.deepEqual(stepOf(await save(p), "Old").slots, [{ x: 6, y: 4, w: 4, h: 2, r: 0.25 }], "a cut-out with small corners is not made a slot");
});

test("a size in red stays in its box, and hole 1 is not repeated or copied until it is put right or dropped, whatever is done meanwhile", async (t) => {
  const p = await open(await person()), key = p.keyboard;
  t.after(() => p.context().close());
  await begin(p, "Red", [FLOOR]);
  for (const [label, text, good] of [["Hole 1 x", "1.12345", "1"], ["Hole 1 size", "0.12345", "3/8"]] as const) {
    await start(p, "12", "8");
    await add(p, true, "hole", { "Hole 1 x": "1", "Hole 1 y": "2" });
    const line = (what: string) => panel(p).locator(`[data-cut="${what}"]`), four = button(p, "Copy to four corners"), again = panel(p).locator("[data-repeat]"), old = p.locator(".sketch");
    await line("hole1").click(); await keys(p, label, text);
    /** It is there, red, named, and nothing is made from the size before. */
    const waits = async (when: string) => {
      if (!await inCard(p, label).count()) await line("hole1").click();
      assert.deepEqual([await inCard(p, label).inputValue(), await inCard(p, label).getAttribute("aria-invalid")], [text, "true"], when);
      assert.ok(await again.isDisabled(), `${when}: Repeat`);
      if (await four.count()) assert.ok(await four.isDisabled(), `${when}: four corners`);
      assert.match(await says(p), new RegExp(`Put ${label} right first`), when);
      assert.ok(await button(p, "Make it a part").isDisabled(), `${when}: Make`);
    };
    await waits("as it was typed");
    await line("hole1").click(); await waits("closed and opened");
    await add(p, true, "slot", { "Slot 1 y": "6" }); await waits("a slot beside it");
    await line("slot1").click(); await waits("another one open");
    await key.press("Control+z"); await frames(p); await waits("the slot's size taken back"); // the slot and its size are one
    assert.deepEqual((await rows(p)).length, 1);
    await key.press("Control+y"); await frames(p); await waits("and brought again");
    await line("slot1").click(); await button(p, "Take out slot 1").click(); await waits("a neighbour taken out");
    await use(p, "oldscreen"); await old.locator(".sketch-view").or(p.locator(".sketch-view")).first().waitFor();
    assert.equal(await old.getByLabel(label, { exact: true }).inputValue(), text, "on the old screen");
    for (const name of ["Copy to four corners", "Make the pattern"]) assert.ok(await old.getByRole("button", { name }).isDisabled(), `the old screen: ${name}`);
    await p.goBack(); await panel(p).waitFor(); await waits("the old screen and back");
    // Dropped, all of it can go on, and every copy has the size that is there.
    await inCard(p, label).focus(); await key.press("Escape"); await frames(p);
    assert.equal(await inCard(p, label).inputValue(), good);
    assert.equal(await panel(p).locator("[data-waits]").count(), 0);
    await repeat(p, true, "across", {});
    assert.equal((await rows(p)).length, 4);
    await make(p, `Plate ${label === "Hole 1 x" ? 2 : 3}`);
  }
});

test("a pattern that is open waits for a hole put in red on the old screen, and is not let go while a box of its own is red", async (t) => {
  const p = await open(await person());
  t.after(() => p.context().close());
  await begin(p, "Red pattern", [FLOOR]);
  await start(p, "12", "8");
  await add(p, true, "hole", { "Hole 1 x": "2", "Hole 1 y": "2" });
  const again = panel(p).locator("[data-repeat]"), take = button(p, "Make the pattern"), old = p.locator(".sketch");
  await again.click(); await use(p, "oldscreen"); await p.locator(".sketch-view").waitFor();
  await keys(p, "Hole 1 size", "0.12345", old); await p.goBack(); await panel(p).waitFor();
  assert.ok(await take.isDisabled());
  assert.match(await says(p), /Put Hole 1 size right first/);
  await again.click(); await panel(p).locator('[data-cut="hole1"]').click();
  await inCard(p, "Hole 1 size").focus(); await p.keyboard.press("Escape"); await frames(p);
  // A count in red: neither another tool, a hole that is clicked, the four corners nor another pattern takes it away.
  await again.click(); await keys(p, "How many", "2.5");
  const stays = async (when: string) => { assert.deepEqual([await field(p, "How many").inputValue(), await field(p, "How many").getAttribute("aria-invalid")], ["2.5", "true"], when); };
  await p.locator('.bar [data-tool="hole"]').click(); await stays("the Hole tool");
  assert.match((await word(p))!, /Put How many right first/);
  await button(p, "Add a slot").click(); await stays("Add a slot");
  await p.locator('[data-cutout="hole1"]').click(); await stays("a hole clicked in the view");
  assert.ok(await button(p, "Copy to four corners").isDisabled());
  assert.ok(await field(p, "Pattern").isDisabled());
  await use(p, "oldscreen"); await p.locator(".sketch-view").waitFor();
  assert.equal(await old.getByLabel("How many", { exact: true }).inputValue(), "2.5", "on the old screen");
  await old.getByLabel("How many", { exact: true }).fill("3"); await frames(p);
  assert.equal(await old.locator(".refusal").count(), 0, "it can be put right there");
  await old.getByLabel("How many", { exact: true }).fill("0"); await p.goBack(); await panel(p).waitFor();
  await keys(p, "How many", "3");
  assert.equal(await says(p).then((s) => s.replace("Make the pattern first, or let it go.", "").trim()), "", "and one refused there can be put right here");
  await take.click(); await frames(p);
  assert.equal((await rows(p)).length, 3);
});

test("a slot keeps a radius that is a name on both screens, says so when it no longer fits, and one step back takes a width with the radius that followed it", async (t) => {
  const p = await open(await person()), key = p.keyboard;
  t.after(() => p.context().close());
  const sizes = [{ name: "edge", value: 0.25 }, { name: "bolt", value: 0.5 }], cut = { x: 6, y: 4, w: 2, h: 0.5 };
  for (const [where, isNew] of ON_BOTH) {
    await begin(p, `Radius ${where}`, [{ ...plate("Named", [0, 0, 0.1196], 12, 8), slots: [{ ...cut, r: "edge" }] }, { ...plate("Half", [20, 0, 0.1196], 12, 8), slots: [{ ...cut, r: "edge / 2" }] }], { sizes });
    for (const name of ["Named", "Half"]) {
      const root = await edit(p, isNew, name);
      if (isNew) await panel(p).locator('[data-cut="slot1"]').click();
      await keys(p, "Slot 1 width", "1/16", root);
      assert.match((await root.locator(".refusal").allTextContents()).join(), /slot 1's corner radius must be from 0 to half its smaller side/, `${where}, ${name}`);
      if (isNew) assert.equal(await inCard(p, "Slot 1 width").getAttribute("aria-invalid"), "true");
      assert.ok(await root.getByRole("button", { name: "Update the part" }).isDisabled());
      await keys(p, "Slot 1 width", "1/2", root); await keys(p, "Slot 1 length", "3", root);
      await root.getByRole("button", { name: "Update the part" }).click(); await built(p);
    }
    const file = await save(p);
    assert.deepEqual([stepOf(file, "Named").slots, stepOf(file, "Half").slots], [[{ ...cut, w: 3, r: "edge" }], [{ ...cut, w: 3, r: "edge / 2" }]], where);
    if (!isNew) await p.goBack();
    await p.locator(".rule").waitFor();
  }
  // The half the screen writes itself goes on following its own width, by name or not.
  await begin(p, "Follows", [FLOOR], { sizes });
  await start(p, "12", "8");
  await add(p, true, "slot", { "Slot 1 width": "bolt" });
  const line = panel(p).locator('[data-cut="slot1"]'), rim = () => p.locator('[data-cutout="slot1"]').getAttribute("d"), was = await rim();
  await line.click(); await keys(p, "Slot 1 width", "3/4"); await key.press("Enter"); await frames(p);
  assert.deepEqual([await rows(p), await p.locator(".cuttag").allTextContents()], [["Slot 1 1-1/2 x 3/4 at 6, 4"], ["1-1/2 x 3/4 slot"]], "its ends are round");
  await key.press("Control+z"); await frames(p);
  assert.deepEqual([await rows(p), await rim()], [["Slot 1 1-1/2 x bolt at 6, 4"], was]);
  await make(p, "Plate 2");
  assert.equal(stepOf(await save(p), "Plate 2").slots[0].r, "(bolt) / 2");
});

test("the words on the plate say a size as its line does, on both screens", async (t) => {
  const p = await open(await person());
  t.after(() => p.context().close());
  const at = { ...plate("Odd", [0, 0, 0.1196], 12, 8), r: 0.26, holes: [{ x: 2, y: 2, d: 0.4 }], slots: [{ x: 7, y: 5, w: 2.03, h: 0.5, r: 0.125 }], notches: [{ edge: "left", at: 5, w: 1.03, depth: 0.52 }] };
  await begin(p, "Words both", [at, { ...plate("Cut", [20, 0, 0.1196], 12, 8), chamfer: 0.26 }]);
  const drawing = (root: ReturnType<Page["locator"]>) => root.locator(".cuttag, .sk-dim-text").allTextContents();
  for (const [where, isNew] of ON_BOTH) for (const [name, words] of [["Odd", ["R 1/4 [0.26] corners", "3/8 [0.4] hole", "2 [2.03] x 1/2 slot, R 1/8 corners", ...(isNew ? ["1 [1.03] x 1/2 [0.52] notch"] : [])]], ["Cut", ["1/4 [0.26] x 45 chamfers"]]] as const) {
    const root = await edit(p, isNew, name), seen = await drawing(root);
    for (const w of words) assert.ok(seen.includes(w), `${where}, ${name}: "${w}" is not in ${seen.join(" | ")}`);
    if (isNew && name === "Odd") assert.deepEqual(await rows(p), ["Hole 1 3/8 [0.4] at 2, 2", "Slot 1 2 [2.03] x 1/2 at 7, 5, corners R 1/8", "Notch 1 1 [1.03] x 1/2 [0.52], left at 5"]);
    await root.getByRole("button", { name: "Cancel", exact: true }).click(); await frames(p);
    if (!isNew) await p.goBack();
    await p.locator(".rule").waitFor();
  }
});

test("one Undo takes back one change: the width typed beside a new hole, the kind of pattern, a face, and what was changed on the old screen", async (t) => {
  const p = await open(await person()), key = p.keyboard;
  t.after(() => p.context().close());
  await begin(p, "One each", [FLOOR]);
  await start(p, "12", "8");
  await button(p, "Add a hole").click(); await button(p, "Put it in the middle").click();
  await keys(p, "Hole 1 x", "3"); // and its card stays open
  await put(p, "Width", "16"); await keys(p, "Hole 1 y", "5");
  const now = async () => [await size(p, "Width").inputValue(), ...await rows(p)], back = async () => { await panel(p).locator("summary").focus(); await key.press("Control+z"); await frames(p); return now(); };
  assert.deepEqual(await now(), ["16", "Hole 1 3/8 at 3, 5"]);
  assert.deepEqual(await back(), ["16", "Hole 1 3/8 at 3, 4"]);
  assert.deepEqual(await back(), ["12", "Hole 1 3/8 at 3, 4"], "the width alone");
  assert.deepEqual(await back(), ["12"], "then the hole with its own sizes");
  for (let i = 0; i < 3; i++) await key.press("Control+y");
  await frames(p); assert.deepEqual(await now(), ["16", "Hole 1 3/8 at 3, 5"]);
  // Changed on the old screen in between: none of it is jumped over.
  const old = p.locator(".sketch");
  await use(p, "oldscreen"); await p.locator(".sketch-view").waitFor();
  await keys(p, "Hole 1 y", "6", old); await keys(p, "Hole 1 x", "abc", old); await old.getByLabel("Name", { exact: true }).fill("Lid");
  await p.goBack(); await panel(p).waitFor();
  await add(p, true, "slot", {});
  assert.deepEqual(await back(), ["16", "Hole 1 3/8 at 3, 6"]);
  assert.equal(await field(p, "Name").inputValue(), "Lid");
  assert.match(await says(p), /Hole 1 x: "abc" is not inches/, "what was refused there is still there");
  await back(); assert.equal(await field(p, "Name").inputValue(), "Plate 2");
  assert.match(await says(p), /"abc" is not inches/);
  assert.deepEqual(await back(), ["16", "Hole 1 3/8 at 3, 6"]); assert.equal(await says(p), "");
  assert.deepEqual(await back(), ["16", "Hole 1 3/8 at 3, 5"]);
  // The kind of a pattern is a change as its boxes are.
  await panel(p).locator("[data-repeat]").click(); await field(p, "Pattern").selectOption("grid"); await keys(p, "Rows", "3");
  await back(); assert.deepEqual([await field(p, "Pattern").inputValue(), await field(p, "Rows").inputValue()], ["grid", "2"]);
  await back(); assert.equal(await field(p, "Pattern").inputValue(), "across");
  await panel(p).locator("[data-repeat]").click();
  // A face the plate is put on.
  const place = await corner(p);
  await button(p, "Pick a face").click(); await p.locator(".nx .face").first().focus(); await key.press("Enter"); await frames(p);
  assert.notDeepEqual(await corner(p), place);
  assert.deepEqual(await back(), ["16", "Hole 1 3/8 at 3, 5"]);
  assert.deepEqual(await corner(p), place);
});

test("a hole that leaves too little steel is refused at its box before the part is made, on both screens, and a design that has one opens and keeps it", async (t) => {
  const p = await open(await person());
  t.after(() => p.context().close());
  const thin = { ...plate("Thin", [0, 0, 0.1196], 12, 8), holes: [{ x: 0.1875, y: 2, d: 0.375 }] }, said = /the steel between hole 1 and the edge is 0", under the 0\.0625" the laser can cut\. It is at 0, 2 from the plate's lower left corner: move hole 1 in from the edge or make it smaller/;
  await begin(p, "Thin steel", [thin]);
  await start(p, "12", "8");
  await add(p, true, "hole", { "Hole 1 y": "2" });
  await panel(p).locator('[data-cut="hole1"]').click(); await keys(p, "Hole 1 x", "3/16");
  assert.deepEqual([await inCard(p, "Hole 1 x").inputValue(), await inCard(p, "Hole 1 x").getAttribute("aria-invalid")], ["3/16", "true"]);
  assert.match(await says(p), said);
  assert.ok(await button(p, "Make it a part").isDisabled());
  await keys(p, "Hole 1 x", "1/4"); assert.equal(await says(p), "", "1/16 is enough");
  // A row that ends too near the other side is refused before it is made.
  await panel(p).locator("[data-repeat]").click(); await keys(p, "How many", "2"); await keys(p, "Spacing", "11.53");
  assert.match(await says(p), /the steel between hole 2 and the edge is 0\.0325"/);
  assert.ok(await button(p, "Make the pattern").isDisabled());
  await panel(p).locator("[data-repeat]").click();
  await make(p, "Plate 2");
  // The one that was there: nothing of it is lost, and it is said as soon as it is opened.
  for (const [where, isNew] of ON_BOTH) {
    const root = await edit(p, isNew, "Thin");
    assert.match((await root.locator(".refusal").allTextContents()).join(), said, where);
    assert.ok(await root.getByRole("button", { name: "Update the part" }).isDisabled(), where);
    if (isNew) { await button(p, "Cancel").click(); await panel(p).waitFor({ state: "detached" }); continue; }
    await keys(p, "Hole 1 x", "1/4", root); assert.ok(await root.getByRole("button", { name: "Update the part" }).isEnabled(), where);
    await keys(p, "Hole 1 x", "3/16", root); assert.ok(await root.getByRole("button", { name: "Update the part" }).isDisabled(), where);
    await asked(p, true, () => root.getByRole("button", { name: "Cancel", exact: true }).click());
  }
  assert.deepEqual(stepOf(await save(p), "Thin"), thin);
});

test("half done it waits through the old screen: the plate, its holes and what is typed", async (t) => {
  const p = await open(await person());
  t.after(() => p.context().close());
  await begin(p, "Waits", [FLOOR]);
  await start(p, "12", "8");
  await add(p, true, "hole", { "Hole 1 x": "3" });
  await panel(p).locator('[data-cut="hole1"]').click(); await keys(p, "Hole 1 y", "abc");
  await use(p, "oldscreen"); await p.locator(".sketch-view").waitFor();
  const old = p.locator(".sketch");
  assert.deepEqual([await old.getByLabel("Hole 1 x", { exact: true }).inputValue(), await old.getByLabel("Hole 1 y", { exact: true }).inputValue()], ["3", "abc"]);
  await keys(p, "Hole 1 y", "5", old);
  await p.goBack(); await panel(p).waitFor();
  assert.deepEqual(await rows(p), ["Hole 1 3/8 at 3, 5"]);
  await make(p, "Plate 2");
});

test("a bolt circle of 24 and a grid of 10 x 10 stay quick to type in", async (t) => {
  const p = await open(await person());
  t.after(() => p.context().close());
  await begin(p, "Quick", [FLOOR]);
  /** The middle one of the times from a key to the picture that shows it, in milliseconds. */
  const speed = async (label: string, text: string) => {
    await p.locator(".nx").getByLabel(label, { exact: true }).click(); await p.keyboard.press("Control+a");
    const ms: number[] = [];
    for (const k of text) { const from = performance.now(); await p.keyboard.press(k); await frames(p); ms.push(performance.now() - from); }
    await p.keyboard.press("Tab"); await frames(p);
    return ms.sort((a, b) => a - b)[ms.length >> 1]!;
  };
  await start(p, "20", "20");
  const bare = await speed("Width", "20.125");
  for (const [kind, sizes, n] of [["circle", { "How many": "24", "Bolt circle diameter": "12" }, 24], ["grid", { "How many": "10", Rows: "10", Spacing: "1", "Row spacing": "1" }, 100]] as const) {
    if (kind === "circle") await add(p, true, "hole", {}); else { await keys(p, "Hole 1 x", "3"); await keys(p, "Hole 1 y", "3"); }
    await panel(p).locator("[data-repeat]").click(); await field(p, "Pattern").selectOption(kind);
    const typing = await speed(Object.keys(sizes).at(-1)!, "1.0625");
    for (const [label, v] of Object.entries(sizes)) await keys(p, label, v);
    assert.equal(await says(p).then((s) => s.replace("Make the pattern first, or let it go.", "").replace(/Put the holes in the pattern.*replaced\./, "").trim()), "");
    await button(p, "Make the pattern").click(); await frames(p);
    assert.equal((await rows(p)).length, n);
    if (kind === "grid") await panel(p).locator('[data-cut="hole1"]').click(); else await p.locator('[data-cutout="hole1"]').click();
    const one = await speed("Hole 1 size", "0.3125");
    t.diagnostic(`${n} holes: a key took ${typing.toFixed(0)} ms in the pattern and ${one.toFixed(0)} ms in a hole; ${bare.toFixed(0)} ms on a bare plate`);
    for (const ms of [typing, one]) assert.ok(ms < bare + 150, `${n} holes: ${ms.toFixed(0)} ms a key, ${bare.toFixed(0)} on a bare plate`);
  }
});

test("light and dark at 1366 x 768: nothing covers a box or the plate, every word reads, and many refusals never push the buttons away", async (t) => {
  for (const look of LOOKS) {
    const p = await open(await person({ viewport: SIZES[0], colorScheme: look, bypassCSP: true }));
    t.after(() => p.context().close());
    await begin(p, `Look ${look}`, [FLOOR]);
    const clear = async (when: string) => {
      await p.waitForTimeout(300); await frames(p);
      const over = await p.evaluate(() => {
        const r = (e: Element) => e.getBoundingClientRect(), out: string[] = [], hits = (a: DOMRect, b: DOMRect) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
        const panes = [...document.querySelectorAll(".nx > .ui, .nx > .cube")], spots = [...document.querySelectorAll(".floats.free .spot")], rim = document.querySelector(".cutview path.shape")!, tags = [...document.querySelectorAll(".cuttag")];
        const name = (e: Element) => e.getAttribute("aria-label") ?? e.getAttribute("data-tag") ?? e.textContent ?? "";
        for (const q of panes) for (const e of [...spots, ...tags, rim]) if (hits(r(e), r(q))) out.push(`${name(e) || "the plate"} under ${q.className}`);
        for (const e of spots) { if (hits(r(e), r(rim))) out.push(`${name(e)} on the plate`); if (r(e).right > innerWidth || r(e).left < 0) out.push(`${name(e)} runs out`); }
        spots.forEach((a, i) => spots.slice(i + 1).forEach((b) => { if (hits(r(a), r(b))) out.push(`${name(a)} on ${name(b)}`); }));
        tags.forEach((a, i) => [...tags.slice(i + 1), ...spots].forEach((b) => { if (hits(r(a), r(b))) out.push(`${name(a)} on ${name(b)}`); }));
        return out;
      });
      assert.deepEqual(over, [], when);
      await tidy(p, when);
      if (when.includes("12 x 8")) assert.ok(await contrast(p, when) > 20); // the colours are the same on every plate
      for (const name of ["Cancel", "Make it a part"]) assert.ok(await button(p, name).evaluate((e) => { const b = e.getBoundingClientRect(), hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return hit === e || e.contains(hit); }), `${when}: ${name}`);
    };
    for (const [w, h] of [["12", "8"], ["30", "4"], ["4", "20"]] as const) {
      await start(p, w, h, false);
      await button(p, "Add a hole").click(); await clear(`${look}, ${w} x ${h}, placing`);
      await button(p, "Put it in the middle").click(); await clear(`${look}, ${w} x ${h}, a hole`);
      await keys(p, "Hole 1 x", "1-1/16"); await keys(p, "Hole 1 y", "1-1/16"); await clear(`${look}, ${w} x ${h}, a hole near the corner`);
      await button(p, "Copy to four corners").click();
      await add(p, true, "slot", {});
      await button(p, "Add a notch").click(); await button(p, "Put it in the middle").click(); await clear(`${look}, ${w} x ${h}, a notch`);
      await p.keyboard.press("Enter"); await clear(`${look}, ${w} x ${h}, all closed`);
      await panel(p).locator("[data-repeat]").click(); await field(p, "Pattern").selectOption("grid"); await clear(`${look}, ${w} x ${h}, a grid`);
      await p.keyboard.press("Escape"); await frames(p);
      for (let i = 1; i <= 4; i++) { await panel(p).locator(`[data-cut="hole${i}"]`).click(); for (const f of ["x", "y"]) await keys(p, `Hole ${i} ${f}`, "1/0"); }
      assert.equal(await panel(p).getByRole("alert").count(), 8);
      await clear(`${look}, ${w} x ${h}, eight refusals`);
      p.once("dialog", (d) => void d.accept());
      await button(p, "Cancel").click(); await panel(p).waitFor({ state: "detached" });
    }
  }
});

for (const look of LOOKS) test(`${look} at 1366 x 768: what is refused in the boxes of a plate and its holes stays in the window and covers no cut-out`, async (t) => {
  const p = await open(await person({ viewport: SIZES[0], colorScheme: look }));
  t.after(() => p.context().close());
  await begin(p, `Refused ${look}`, [{ ...FLOOR, holes: [{ x: 2, y: 6, d: 1 }, { x: 22, y: 6, d: 1 }] }]);
  await step(p, "Floor").dblclick(); await panel(p).waitFor(); await built(p);
  await inSight(p, "nothing red");
  for (const what of ["Width", "Height"]) { const b = inCard(p, what); await b.fill(LONG); await b.blur(); }
  await inSight(p, "its two sides red");
  await panel(p).locator("[data-cut=hole2]").click(); await card(p).waitFor();
  for (const b of await card(p).locator("input").all()) { await b.fill(LONG); await b.blur(); }
  assert.equal(await p.locator(".floats .err").count(), 5, "every box in the view is red");
  await inSight(p, "its sides and a hole red");
});
