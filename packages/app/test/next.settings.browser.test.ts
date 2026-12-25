// The settings of a piece in the new screen (step S4, piece B2): each line of docs/new-screen-list.md that is a setting's, by
// mouse and by keyboard, typed key by key as a person does. Named sizes have a file of their own beside this one.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import type { Page, Route } from "playwright";
import { errors, frames, holdBuilder, letGo, open, person, use } from "./next.page.ts";
import { alerts, at, focused, foot, heavier, kept, line, list, openLike, save, saveBar, saved, settled, show, type, weight } from "./next.settings.ts";

after(() => assert.deepEqual(errors.filter((e) => !/status of 500/.test(e)), []));
const COFFEE = /^Coffee table/, BED = /^Platform bed, queen/, CASE = /^Low dresser/;
async function start(t: { after: (f: () => Promise<void>) => void }, item: string, like: RegExp, extra: object = {}): Promise<Page> {
  const p = await open(await person());
  t.after(() => p.context().close());
  await openLike(p, item, like, extra);
  await show(p);
  return p;
}
const text = async (p: Page, id: string) => (await line(p, `param:${id}`).textContent())!;
const small = (p: Page, id: string) => line(p, `param:${id}`).locator("small");
const hint = (p: Page, label: string) => at(p, label).getAttribute("placeholder");

test("by mouse: every setting by its plain name, which is a default and which was changed and from what, and the piece follows at once", async (t) => {
  const p = await start(t, "Mouse settings", COFFEE);
  assert.deepEqual(await list(p).locator("[data-line] > label").evaluateAll((all) => all.map((e) => e.firstChild!.textContent)),
    ["Kind of table", "Length", "Depth", "Height", "Legs", "Top wood", "Top thickness", "Lower level", "Low frame height", "Stretcher height", "Finish", "Powder coat color"]);
  assert.equal(await at(p, "Kind of table").inputValue(), "coffee");
  assert.deepEqual([await at(p, "Length").inputValue(), await hint(p, "Length")], ["", "48 (coffee default)"]);
  assert.match((await at(p, "Finish").locator("option").first().textContent())!, /^default \(raw/, "the default stands first");
  assert.equal(await list(p).locator(".changed").count(), 0);
  // A size, as the shop writes it, and by its decimal.
  let lb = await weight(p);
  await at(p, "Length").click(); await p.keyboard.type("50-1/2"); await at(p, "Depth").click();
  lb = await heavier(p, lb);
  assert.deepEqual([await at(p, "Length").inputValue(), await small(p, "L").textContent()], ["50-1/2", "was the default"]);
  await type(p, "Length", "52.5");
  lb = await heavier(p, lb);
  assert.equal(await at(p, "Length").inputValue(), "52-1/2");
  // From a list, at once.
  await at(p, "Lower level").selectOption("none");
  lb = await heavier(p, lb);
  assert.equal(await list(p).locator(".changed").count(), 2);
  assert.match((await p.locator(".doc small").textContent())!, /2 not saved/);
  // The kind changes what the defaults are.
  await at(p, "Kind of table").selectOption("end");
  await heavier(p, lb);
  assert.equal(await hint(p, "Height"), "21-1/2 (end default)");
  assert.equal(await small(p, "kind").textContent(), "was coffee");
  // The line you are on is open: More for the rest, and Less.
  await at(p, "Low frame height").click(); await frames(p);
  assert.equal(await list(p).locator(".more").count(), 1, "one line is open");
  const more = line(p, "param:low_z").getByRole("button", { name: "More" }), brief = await text(p, "low_z");
  await more.click();
  assert.ok((await text(p, "low_z")).length > brief.length + 10);
  await line(p, "param:low_z").getByRole("button", { name: "Less" }).click();
  assert.equal(await text(p, "low_z"), brief);
});

test("by keyboard alone: from Find to the first box, sizes, a list stepped through, More, back to the default, and out", async (t) => {
  const p = await open(await person()), key = p.keyboard;
  t.after(() => p.context().close());
  await openLike(p, "Key settings", COFFEE);
  await key.press("Control+k"); await key.type("Named sizes"); await key.press("Enter");
  await list(p).waitFor(); await frames(p);
  assert.match(await focused(p), /^Settings/, "on a button, so that a letter is still a tool's key and never picks from a list");
  await key.press("Tab"); await key.press("Tab");
  assert.equal(await focused(p), "Kind of table");
  await key.press("Tab");
  assert.equal(await focused(p), "More", "the rest of what the line says, by the keys");
  await key.press("Enter");
  assert.equal(await focused(p), "Less");
  await key.press("Tab");
  assert.equal(await focused(p), "Length");
  let lb = await weight(p);
  await key.type("40"); await key.press("Enter");
  lb = await heavier(p, lb);
  assert.equal(await focused(p), "Length", "Enter stays in the box");
  // Escape drops what is typed, and only that.
  await key.press("Control+a"); await key.type("77"); await key.press("Escape");
  assert.equal(await at(p, "Length").inputValue(), "40");
  assert.equal(await list(p).count(), 1);
  // With nothing typed, Undo is the design's; one change is one Undo, not one key.
  await key.press("Control+z");
  lb = await heavier(p, lb);
  assert.equal(await at(p, "Length").inputValue(), "");
  await key.press("Control+y");
  lb = await heavier(p, lb);
  assert.equal(await at(p, "Length").inputValue(), "40");
  // A list stepped through is one change, made on Enter or on leaving it.
  await at(p, "Finish").focus();
  for (let i = 0; i < 3; i++) await key.press("ArrowDown");
  const third = await at(p, "Finish").inputValue();
  assert.match((await p.locator(".doc small").textContent())!, /1 not saved/, "not made while it is stepped through");
  await key.press("Tab"); await settled(p);
  assert.match((await p.locator(".doc small").textContent())!, /2 not saved/);
  assert.equal(await at(p, "Finish").inputValue(), third);
  await use(p, "undo"); await settled(p);
  assert.equal(await at(p, "Finish").inputValue(), "", "one Undo for the three steps");
  // Emptied, it is the default again.
  await type(p, "Length", "");
  await heavier(p, lb);
  assert.equal(await line(p, "param:L").getAttribute("class").then((c) => /changed/.test(c!)), false);
  assert.equal(await hint(p, "Length"), "48 (coffee default)");
  // Escape with nothing typed closes the window, and the keyboard is on the bar.
  await key.press("Escape");
  await list(p).waitFor({ state: "detached" });
  assert.match(await p.evaluate(() => document.activeElement!.closest(".bar") ? "bar" : document.activeElement!.tagName), /bar/);
});

test("a whole number, a yes or no and the lists of a cabinet: taken as the shop means them, refused in words", async (t) => {
  const p = await start(t, "Bed counts", BED);
  for (const bad of ["2.5", "abc", "-3"]) { await type(p, "Slats", bad); assert.match(await alerts(p), /Slats: ".*" is not a whole number/); assert.equal(await at(p, "Slats").inputValue(), bad); }
  await type(p, "Slats", "10"); await settled(p);
  assert.equal(await alerts(p), "");
  assert.equal((await saved(p)).params.slats, 10);

  const q = await start(t, "Case lists", CASE);
  let lb = await weight(q);
  await at(q, "Split sides").check();
  lb = await heavier(q, lb);
  await at(q, "Split sides").focus(); await q.keyboard.press("Space");
  lb = await heavier(q, lb);
  assert.equal(await list(q).locator(".changed").count(), 0, "put back as it was is no change");
  // A tick that cannot be built is refused by its own box, and stays as it was put.
  await at(q, "Top flush at the ends").check(); await settled(q);
  assert.match((await line(q, "param:top_flush_ends").getByRole("alert").textContent())!, /make the bays add up to/);
  assert.ok(await at(q, "Top flush at the ends").isChecked());
  assert.equal(await weight(q), lb);
  await at(q, "Top flush at the ends").uncheck(); await settled(q);
  assert.equal(await alerts(q), "");
  // Bays: two of drawers become three, one with shelves behind doors is a thing the file writes.
  await type(q, "Bays", '[{"w": 24');
  assert.match(await alerts(q), /Bays: that is not readable\. Write it as the design file does/);
  await type(q, "Bays", '[{"w": 24, "drawers": {"faces": [6.5, 6.5, 10]}}, {"w": 24, "drawers": {"faces": [11-1/2, 12]}}]');
  assert.equal(await alerts(q), "");
  await heavier(q, lb);
  assert.deepEqual((await saved(q)).params.bays, [{ w: 24, drawers: { faces: [6.5, 6.5, 10] } }, { w: 24, drawers: { faces: [11.5, 12] } }]);
});

test("a setting that cannot be built is refused in words by its box; the text and the last good piece stay, and Save waits (E40)", async (t) => {
  const p = await start(t, "Refused settings", COFFEE), lb = await weight(p);
  // Not a size: 1/0 and a stray word. No size at all: 0, less than 0, one ten millionth. Too much: 100000.
  for (const [label, id] of [["Height", "H"], ["Length", "L"], ["Top thickness", "top_t"]] as const) for (const bad of ["0", "-1", "0.0000001", "100000", "1/0", "abc"]) {
    await type(p, label, bad); await settled(p);
    await line(p, `param:${id}`).getByRole("alert").waitFor();
    const said = (await line(p, `param:${id}`).getByRole("alert").textContent())!;
    assert.ok(said.length > 15, `${label} ${bad}: ${said}`);
    assert.match(await foot(p), new RegExp(`To put right: ${label}\\.`));
    assert.equal(await at(p, label).inputValue(), bad, "what was typed stays");
    assert.equal(await at(p, label).getAttribute("aria-invalid"), "true");
    assert.equal(await weight(p), lb, "the last good piece stays");
    if (["0", "100000", "abc"].includes(bad)) assert.match(await foot(p), /The view shows the last piece that could be built/);
    await type(p, label, ""); await settled(p);
    assert.equal(await alerts(p), "", `${label} put right after ${bad}`);
  }
  // A blank box that must hold something is refused too.
  const q = await start(t, "Refused case", CASE);
  await type(q, "Width", "");
  assert.match(await alerts(q), /Width/);
  await q.keyboard.press("Escape");
  assert.equal(await at(q, "Width").inputValue(), "60");
});

test("Save waits while a refused size stands in its box and says which; put right or dropped, it saves", async (t) => {
  const p = await start(t, "Held back", COFFEE);
  const go = () => p.locator('[data-pane="panel"]').getByRole("button", { name: /^Save as/ });
  const ready = async () => { await p.locator(".doc").click(); await p.getByLabel("Your name").fill("Test"); await p.getByLabel("Why").fill("A longer table"); };
  await type(p, "Length", "50"); await settled(p);
  await type(p, "Height", "1/0", "Tab");
  assert.match(await alerts(p), /Height/);
  await ready();
  assert.ok(await go().isDisabled(), "Save waits");
  assert.match((await p.locator('[data-pane="panel"]').textContent())!, /Save waits: Height holds "1\/0", not taken yet/);
  await show(p); await type(p, "Height", "19"); await settled(p); await p.locator(".doc").click();
  assert.ok(await go().isEnabled(), "put right");
  await show(p); await type(p, "Height", "1/0", "Tab"); await p.locator(".doc").click();
  assert.ok(await go().isDisabled());
  await show(p); await at(p, "Height").focus(); await p.keyboard.press("Escape"); await p.locator(".doc").click();
  assert.ok(await go().isEnabled(), "dropped");
  assert.doesNotMatch((await p.locator('[data-pane="panel"]').textContent())!, /Save waits/);
  const { params } = await saved(p);
  assert.deepEqual([params.L, params.H], [50, 19]);
  assert.equal(await kept(p), 0, "nothing is left behind in the browser");
  // By Ctrl+S from inside the box itself: it is refused on the way out, and said.
  await show(p); await type(p, "Depth", "1/0", ""); await p.keyboard.press("Control+s");
  await p.locator('[data-pane="panel"]').getByText(/Save waits: Depth/).waitFor();
  assert.ok(await go().isDisabled());
});

test("a size the piece cannot be built with is named where you save as well, also by Ctrl+S straight from its box", async (t) => {
  const p = await start(t, "Too long", COFFEE);
  await type(p, "Length", "100000"); await p.keyboard.press("Control+s"); await settled(p);
  let { says, ready } = await saveBar(p);
  assert.match(says, /Save waits: Length .*Put it right under Sizes/);
  assert.equal(ready, false);
  await show(p); await type(p, "Length", "50"); await settled(p);
  ({ says, ready } = await saveBar(p));
  assert.deepEqual([says, ready], ["", true]);
});

test("the old screen waits too for what the new one holds, on every tab that saves, names one box at a time, and it can be dropped there by the keys", async (t) => {
  const p = await start(t, "Held in both", COFFEE);
  await type(p, "Height", "19"); await settled(p);
  await type(p, "Length", "1/0", "Tab"); await type(p, "Depth", "2/0", "Tab");
  await use(p, "oldscreen");
  const side = p.locator("aside"), go = side.getByRole("button", { name: /^Save as/ }), notice = side.locator("p.error", { hasText: "Save waits" }), drop = notice.getByRole("button");
  for (const tab of ["Sketch", "Members", "Parameters"]) {
    await p.getByRole("tab", { name: tab }).click();
    await side.getByLabel("Your name").fill("Test"); await side.getByLabel("Why").last().fill("A lower table");
    assert.match((await notice.textContent())!, /Save waits: Length holds "1\/0", not taken yet\. Put it right in the new screen under Sizes, or Drop it/, tab);
    assert.ok(await go.isDisabled(), `${tab}: Save waits`);
    const seen = (await notice.boundingBox())!, all = (await side.boundingBox())!;
    assert.ok(seen.y >= all.y && seen.y + seen.height <= 768 && seen.x + seen.width <= all.x + all.width + 1, `${tab}: in sight`); // CAD: the window's height
  }
  // By the keys, one box at a time.
  await p.getByRole("tab", { name: "Parameters" }).focus();
  for (let i = 0; i < 9 && !/^Drop it/.test(await focused(p)); i++) await p.keyboard.press("Tab");
  assert.equal(await focused(p), "Drop it: Length");
  await p.keyboard.press("Enter"); await frames(p);
  assert.match((await notice.textContent())!, /Depth holds "2\/0"/);
  assert.ok(await go.isDisabled(), "Depth still holds it");
  assert.equal(await focused(p), "Drop it: Depth");
  await p.keyboard.press("Enter"); await frames(p);
  assert.equal(await notice.count(), 0);
  assert.equal(await p.evaluate(() => document.activeElement!.getAttribute("role")), "tab", "the keyboard stands on the open tab");
  assert.ok(await go.isEnabled());
  const { params } = JSON.parse(await save(p)) as { params: Record<string, unknown> };
  assert.deepEqual([params.H, "L" in params, "D" in params, await kept(p)], [19, false, false, 0]);
  assert.equal(await drop.count(), 0);
});

test("what is typed is not lost by another list, the old screen, Undo, a late answer or opening the page again", async (t) => {
  const who = await person();
  t.after(() => who.close());
  let p = await open(who);
  const { designs } = await import("../../server/src/server.ts");
  assert.ok(designs().some((d) => COFFEE.test(d.name)));
  const { openDesign } = await import("./next.page.ts");
  await openDesign(p, "Coffee");
  await show(p);
  await type(p, "Length", "50"); await settled(p);
  await type(p, "Height", "18 +", "Tab");
  const there = async (when: string) => { assert.equal(await at(p, "Height").inputValue(), "18 +", when); assert.match(await foot(p), /Height/, when); };
  await there("at first");
  await p.locator(".tabrow").getByRole("button", { name: "Cut list" }).click(); await show(p); await there("after the cut list");
  await show(p, true); await show(p); await there("after the named sizes");
  await use(p, "undo"); await settled(p);
  assert.equal(await at(p, "Length").inputValue(), "", "Undo took the length");
  await there("after Undo");
  await use(p, "redo"); await settled(p); await there("after Redo");
  await use(p, "oldscreen"); await p.getByRole("button", { name: "Try the new screen" }).click(); await show(p); await there("after the old screen");
  // An answer that comes late finds the next box half typed.
  await holdBuilder(p);
  await type(p, "Length", "51");
  await type(p, "Depth", "2", "");
  await letGo(p); await settled(p);
  await p.keyboard.type("5");
  assert.equal(await at(p, "Depth").inputValue(), "25");
  await there("after a late answer");
  // The page is closed with 25 still in the box, and opened again.
  await p.close({ runBeforeUnload: false });
  p = await open(who);
  await openDesign(p, "Coffee");
  await show(p);
  await there("opened again");
  assert.equal(await at(p, "Depth").inputValue(), "25");
  await p.getByRole("button", { name: "Bring them back" }).click(); await settled(p);
  assert.equal(await at(p, "Length").inputValue(), "51");
  await there("with the rest brought back");
  // Another design has none of it.
  p.once("dialog", (d) => void d.accept());
  await openDesign(p, "End table");
  await show(p);
  assert.deepEqual([await at(p, "Height").inputValue(), await foot(p)], ["", ""]);
});

test("while a version is being saved the settings wait, and say so", async (t) => {
  const p = await start(t, "Waits for save", COFFEE);
  await type(p, "Length", "50"); await settled(p);
  let go!: () => void;
  const gate = new Promise<void>((done) => { go = done; });
  await p.route("**/api/save", async (r: Route) => { await gate; await r.continue(); });
  const file = save(p);
  await p.locator(".savebar").getByRole("button", { name: "Saving" }).waitFor();
  await show(p);
  assert.ok(await at(p, "Length").isDisabled() && await at(p, "Finish").isDisabled());
  assert.match((await list(p).textContent())!, /Saving the version; a moment/);
  await show(p, true);
  assert.ok(await list(p).locator("[data-add]").isDisabled());
  go();
  assert.match(await file, /"L": 50/);
  await show(p); await settled(p);
  assert.ok(await at(p, "Length").isEnabled());
  assert.equal(await at(p, "Length").inputValue(), "50");
});

test("the list of templates fails once: it is said, Named sizes still shows what there is, and Try again brings the settings", async (t) => {
  const p = await open(await person()), key = p.keyboard;
  t.after(() => p.context().close());
  await openLike(p, "No templates", COFFEE, { sizes: [{ name: "span", value: 40 }], params: { kind: "coffee", L: "span + 10" } });
  let fail = true;
  await p.route("**/api/templates", (r) => (fail ? r.fulfill({ status: 500, body: "boom" }) : r.continue()));
  await p.reload();
  await openLike(p, "No templates", COFFEE, { sizes: [{ name: "span", value: 40 }], params: { kind: "coffee", L: "span + 10" } });
  await show(p);
  assert.match(await alerts(p), /The list of templates could not be loaded, so settings are missing/);
  assert.match((await list(p).textContent())!, /span \+ 10/, "what the design has is still read");
  await show(p, true);
  assert.equal(await at(p, "Value of span").inputValue(), "40");
  assert.match(await alerts(p), /could not be loaded/);
  await show(p);
  const again = list(p).getByRole("button", { name: "Try again" });
  await again.focus(); await key.press("Enter");
  await p.waitForFunction(() => document.querySelector("[data-again]")?.getAttribute("aria-disabled") !== "true");
  assert.match(await alerts(p), /could not be loaded/, "it failed again, and says so again");
  assert.equal(await focused(p), "Try again");
  fail = false;
  await key.press("Enter");
  await at(p, "Length").waitFor();
  assert.equal(await at(p, "Length").inputValue(), "span + 10");
  assert.equal(await alerts(p), "");
  await p.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Kind of table");
});

const SAME: [string, RegExp, [string, string][]][] = [
  ["coffee table", COFFEE, [["Length", "50-1/2"], ["Depth", "10 / 3 + 20"], ["Lower level", "none"], ["Kind of table", "coffee"], ["Height", "19"], ["Height", ""]]],
  ["bed", BED, [["Headboard height", "46.5"], ["Slats", "14"], ["Panel grain", "diagonal"], ["Rail height", "7"]]],
  ["cabinet with bays", CASE, [["Bays", '[{"w": 24, "drawers": {"faces": [6-1/2, 6-1/2, 10]}}, {"w": 24, "drawers": {"faces": [11-1/2, 12]}}]'], ["Split sides", "tick"], ["Panel wood", ""], ["Top stain", "dark walnut"]]],
];
for (const [what, like, does] of SAME) test(`the same change on both screens is the same design file: a ${what}`, async (t) => {
  const files: string[] = [];
  for (const isNew of [false, true]) {
    const p = await open(await person());
    t.after(() => p.context().close());
    await openLike(p, `${what} ${isNew ? "new" : "old"}`, like);
    if (isNew) await show(p); else { await use(p, "oldscreen"); await p.getByRole("tab", { name: "Parameters" }).click(); }
    const root = p.locator(isNew ? ".settings" : ".params");
    for (const [label, to] of does) {
      const box = root.getByLabel(label, { exact: true });
      if (to === "tick") await box.click();
      else if (await box.evaluate((e) => e.tagName) === "SELECT") await box.selectOption(to);
      else { await box.fill(""); await box.pressSequentially(to); await box.press("Enter"); }
    }
    assert.deepEqual(await root.getByRole("alert").allTextContents(), []);
    if (isNew) await settled(p);
    files.push(await save(p));
  }
  const plain = (f: string) => f.replaceAll(new RegExp(`${what} (new|old)`, "g"), what).replaceAll(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, "then");
  assert.equal(plain(files[1]!), plain(files[0]!));
});

test("a click is not lost when the line above it closes, or says something new, under the mouse", async (t) => {
  const p = await start(t, "Clicks", CASE);
  const press = async (from: string, typed: string) => {
    await at(p, from).click(); await p.keyboard.type(typed); await frames(p);
    const tick = at(p, "Top flush at the ends"), was = await tick.isChecked();
    await tick.scrollIntoViewIfNeeded(); await frames(p);
    const r = (await tick.boundingBox())!;
    await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
    await p.mouse.down(); await p.waitForTimeout(150); // CAD: as long as a hand holds a button
    assert.deepEqual(await tick.boundingBox(), r, "nothing moves under a mouse button that is down");
    await p.mouse.up(); await settled(p);
    assert.equal(await tick.isChecked(), !was);
    assert.equal(await at(p, from).inputValue(), typed);
  };
  await press("Top stain", "dark");
  await press("Top gussets, front to back", "1/0");
  assert.match(await alerts(p), /Top gussets, front to back/);
});
