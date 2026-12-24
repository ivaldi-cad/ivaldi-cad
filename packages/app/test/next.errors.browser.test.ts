// Errors other programs already fixed (docs/errors), asked of the new screen (step S3): what can be asked of its first half.
// The rest of S3's rows come with the tools, in its second half. A hidden browser: the pointer events are the browser's own,
// but no real touch pad, finger, pen or second screen is used.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import type { Page } from "playwright";
import { box, built, errors, frames, open, openDesign, openFile, pane, person, plate, SIZES, use } from "./next.page.ts";
import { keyOf, TOOLS } from "./next.list.ts";

after(() => assert.deepEqual(errors, [], "nothing went wrong in any page"));
const word = (p: Page) => p.locator(".nx .word");

test("Part of E36: the part that lights up under the pointer is the one a click and a right click take, for a plate and for a bigger one behind it (parts only: no faces, edges or holes)", async () => {
  const who = await person({ viewport: SIZES[1] }), p = await open(who);
  await openFile(p, "Two plates", [plate("Near plate", [2, 0, 1.5], 8, 6, "front"), plate("Far plate", [0, 6, 0], 12, 9, "front")]);
  await p.getByRole("button", { name: "Close Open and save" }).click();
  await p.locator('.nx .cube [data-side="front"]').click();
  await p.waitForTimeout(400);
  const mid = await p.evaluate(() => { const s = getComputedStyle(document.querySelector(".view")!); return { x: Math.round(parseFloat(s.getPropertyValue("--cx"))), y: Math.round(parseFloat(s.getPropertyValue("--cy"))) }; });
  const point = async (x: number) => { await p.mouse.move(x, mid.y); await frames(p); return p.evaluate(() => document.querySelector<HTMLElement>(".view")!.dataset.pointed ?? ""); };
  const ids = new Map<string, number[]>();
  for (let x = mid.x - 500; x <= mid.x + 500; x += 10) { const id = await point(x); if (id) ids.set(id, [...(ids.get(id) ?? []), x]); }
  assert.equal(ids.size, 2, "both are pointed at on the way across");
  const near_ = await point(mid.x), far = [...ids.keys()].find((id) => id !== near_)!;
  for (const [id, name, x] of [[near_, "Near plate", mid.x], [far, "Far plate", ids.get(far)![Math.floor(ids.get(far)!.length / 5)]!]] as const) {
    assert.equal(await point(x), id);
    await p.mouse.click(x, mid.y);
    await pane(p, "tree").locator(".row.on", { hasText: name }).waitFor({ timeout: 5000 });
    assert.equal(await pane(p, "tree").locator(".row.on").count(), 1, `a click takes ${name}, and only that`);
    await p.mouse.click(x, mid.y, { button: "right" });
    await p.getByRole("menu").waitFor();
    assert.match((await p.getByRole("menu").getAttribute("aria-label"))!, new RegExp(name), "a right click opens its menu");
    await p.keyboard.press("Escape");
    await p.getByRole("menu").waitFor({ state: "hidden" });
  }
  // The far one really was behind: with the near one hidden the middle gives it.
  await p.mouse.click(mid.x, mid.y, { button: "right" });
  await p.getByRole("menuitem", { name: "Hide it" }).click();
  await p.mouse.move(2, 2);
  assert.equal(await point(mid.x), far);
  await who.close();
});

test("Part of E54: a turn of the view, a panel or the edge of a panel let go outside the window does not go on when the pointer comes back, a finger turns the view, and on a 150 percent screen the picture is sharp, fills the window and follows a resize (no real touch pad, pen or second screen)", async () => {
  const who = await person({ deviceScaleFactor: 1.5, hasTouch: true }), p = await open(who);
  await openFile(p, "Sticky", [plate("Floor", [0, 0, 0.1196], 20, 10)]);
  const cam = () => p.evaluate(() => [...document.querySelectorAll(".nx .cube .cf")].flatMap((e) => e.getAttribute("d")!.match(/[\d.]+/g)!.map(Number)));
  /** How far the cube's corners moved, in pixels. */
  const moved = (a: number[], b: number[]) => (a.length === b.length ? Math.max(...a.map((x, i) => Math.abs(x - b[i]!))) : Infinity);
  const still = async () => { for (let was: number[] = [], i = 0; i < 50; i++) { await frames(p); const now = await cam(); if (moved(now, was) < 0.02) return now; was = now; await p.waitForTimeout(200); } throw new Error("the view never stopped turning"); };
  const cdp = await who.newCDPSession(p);
  const mouse = (type: "mouseMoved" | "mousePressed" | "mouseReleased", x: number, y: number, held: "left" | "middle" | "none", modifiers = 0) =>
    cdp.send("Input.dispatchMouseEvent", { type, x, y, button: held, buttons: type === "mouseReleased" || held === "none" ? 0 : held === "left" ? 1 : 4, modifiers, clickCount: type === "mouseMoved" ? 0 : 1 });
  /** Press, drag out past the edge of the window, let go there, and come back with nothing held. */
  const letGoOutside = async (x: number, y: number, held: "left" | "middle", modifiers = 0) => {
    await mouse("mouseMoved", x, y, "none");
    await mouse("mousePressed", x, y, held, modifiers);
    for (const d of [20, 60, 90]) await mouse("mouseMoved", x - d, y + d / 3, held, modifiers);
    await mouse("mouseMoved", -40, y + 40, held, modifiers);
    await mouse("mouseReleased", -40, y + 40, held, modifiers);
  };
  const before = await still();
  await letGoOutside(500, 400, "middle", 8); // 8 is Shift
  const turned = await still();
  assert.ok(moved(turned, before) > 3, "Shift and the middle button turned it");
  for (const d of [40, 160, 260]) await mouse("mouseMoved", 400 + d, 420, "none");
  assert.ok(moved(await still(), turned) < 1, "with nothing held the view stays");

  const h = await box(p, '[data-pane="panel"] h2');
  await letGoOutside(h.x + 20, h.y + 8, "left");
  await frames(p);
  const put = await box(p, '[data-pane="panel"]');
  assert.ok(put.x >= 0, "it stops at the rim");
  for (const d of [40, 160, 260]) await mouse("mouseMoved", put.x + d, put.y + 90, "none");
  await frames(p);
  assert.deepEqual(await box(p, '[data-pane="panel"]'), put, "with nothing held the panel stays");
  const edge = await box(p, '[data-pane="panel"] .edge');
  await letGoOutside(edge.x + 4, edge.y + 60, "left");
  await frames(p);
  const wide = await box(p, '[data-pane="panel"]');
  for (const d of [40, 160, 260]) await mouse("mouseMoved", wide.x + d, wide.y + 90, "none");
  await frames(p);
  assert.deepEqual(await box(p, '[data-pane="panel"]'), wide, "and so does its edge");

  const touch = (type: "touchStart" | "touchMove" | "touchEnd", at: { x: number; y: number }[]) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: at });
  await use(p, "panes");
  await p.getByRole("menuitem", { name: "Put panels back" }).click();
  const was = await still();
  await touch("touchStart", [{ x: 600, y: 400 }]);
  for (const d of [30, 60, 90]) await touch("touchMove", [{ x: 600 + d, y: 400 }]);
  await touch("touchEnd", []);
  assert.ok(moved(await still(), was) > 3, "one finger turns it");

  for (const size of [{ width: 1366, height: 768 }, { width: 1100, height: 700 }]) {
    await p.setViewportSize(size);
    await frames(p);
    const c = await p.evaluate(() => { const e = document.querySelector<HTMLCanvasElement>(".view canvas")!, r = e.getBoundingClientRect(); return { dots: [e.width, e.height], shown: [r.width, r.height] }; });
    assert.deepEqual(c.shown, [size.width, size.height], "it fills the window");
    assert.deepEqual(c.dots, [Math.floor(size.width * 1.5), Math.floor(size.height * 1.5)], "with a dot for every dot of the screen");
  }
  await who.close();
});

test("Part of E58: the look, the folded bar, the kind of tool, the panels and the letter keys come back as they were left over a restart and are not changed by opening a design, and a setting this browser cannot keep is said, not lost in silence (update and go back not tried)", async () => {
  const who = await person();
  let p = await open(who);
  await use(p, "look");
  await p.getByRole("menuitemradio", { name: /Dark/ }).click();
  await p.locator(".groups").getByRole("button", { name: "Sheet metal" }).click();
  await use(p, "help");
  await p.getByRole("checkbox", { name: "Single-letter keys" }).uncheck();
  await use(p, "fold");
  const kept = async () => ({
    look: await p.locator(".app.next").getAttribute("data-look"), folded: await p.locator(".nx.folded").count(), help: await pane(p, "help").count(),
    letters: await p.evaluate(() => localStorage.getItem("ivaldi.letterKeys") !== "off"), row: await p.evaluate(() => (JSON.parse(localStorage.getItem("ivaldi.next")!) as { row: string }).row),
  });
  const left = { look: "dark", folded: 1, help: 1, letters: false, row: "Sheet metal" };
  assert.deepEqual(await kept(), left);
  await p.close();
  p = await open(who);
  assert.deepEqual(await kept(), left, "after closing and opening again");
  await openFile(p, "Another", [plate("Floor")]);
  assert.deepEqual(await kept(), { ...left, help: 0 }, "after opening another design: only Help made room for the list of designs");
  // What another version or a hand wrote there is not trusted: what fits is kept, the rest starts afresh.
  await p.evaluate(() => localStorage.setItem("ivaldi.next", JSON.stringify({ look: "purple", row: 7, folded: "yes", at: { tree: { x: "far", y: 2 }, panel: null }, wide: null, page: "nothing", tree: true })));
  await p.close();
  p = await open(who);
  assert.equal(await p.locator(".app.next").getAttribute("data-look"), "light");
  assert.equal(await p.locator(".nx.folded").count(), 0);
  assert.equal(await pane(p, "tree").count(), 1);
  await p.evaluate(() => localStorage.setItem("ivaldi.next", "{not ours"));
  await p.reload();
  await built(p);
  assert.equal(await pane(p, "tree").count(), 1, "nor does a broken one stop the screen");

  // A browser that will not keep it says so, and the setting still holds until the page closes.
  await p.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException("full", "QuotaExceededError"); }; });
  await use(p, "fold");
  assert.equal(await p.locator(".nx.folded").count(), 1);
  assert.match((await word(p).textContent())!, /did not keep that setting/);
  await who.close();
});

test("Part of E60: every key in the list of tools does its tool with the cursor in the view, a letter typed in a box is typed and starts nothing, letters do nothing while they are off, on again they work after a restart, and Esc lets go of one thing at a time", async () => {
  const who = await person(), p = await open(who);
  await openFile(p, "Keys", [plate("Floor")]);
  await p.getByRole("button", { name: "Close Open and save" }).click();
  const state = () => p.evaluate(() => JSON.stringify([document.querySelector(".app")!.className, document.querySelector(".nx")?.className, document.querySelector(".nx .word")?.textContent, [...document.querySelectorAll(".nx [aria-pressed], .nx [aria-expanded]")].map((b) => `${b.textContent}${b.getAttribute("aria-pressed")}${b.getAttribute("aria-expanded")}`), [...document.querySelectorAll("[data-pane]")].map((e) => (e as HTMLElement).dataset.pane), !!document.querySelector(".search"), document.querySelector<HTMLElement>(".view")!.dataset.eye, document.querySelector<HTMLElement>(".view")!.dataset.far]));
  const browserKey = (key: string) => key.replace("Ctrl+", "Control+");
  let tried = 0;
  for (const t of TOOLS) for (const key of t.key?.split(" ") ?? []) {
    if (key === "Home" || key === "F6") { await p.locator(".view canvas").focus(); for (let i = 0; i < 3; i++) await p.keyboard.press(key === "F6" ? "-" : "ArrowLeft"); }
    await p.locator(".view canvas").focus();
    const was = await state();
    await p.keyboard.press(browserKey(key.length === 1 ? key.toLowerCase() : key));
    await frames(p);
    assert.notEqual(await state(), was, `${key} does something: ${t.name}`);
    if (!(await p.locator(".app.next").count())) { await p.goBack(); await p.locator(".nx .bar").waitFor(); await frames(p); }
    for (let i = 0; i < 4; i++) await p.keyboard.press("Escape");
    if (t.id === "fold") await p.keyboard.press("Control+F1");
    tried++;
  }
  assert.ok(tried > 20, `${tried} keys`);

  // In a box every letter is text. (Esc put New design away for good, so this window shows the designs.)
  await p.keyboard.press("Control+s");
  const field = p.getByLabel("Find a design"), letters = "slrcdtoxpehqfmjia";
  await field.focus();
  const was = await state();
  await field.pressSequentially(letters);
  assert.equal(await field.inputValue(), letters);
  assert.equal(await state(), was, "and starts nothing");
  await field.fill("");
  await p.keyboard.press("Home");
  assert.equal(await state(), was, "Home stays in the box");

  await p.keyboard.press("F1");
  await p.getByRole("checkbox", { name: "Single-letter keys" }).uncheck();
  const press = async (key: string) => { await p.locator(".view canvas").focus(); const b = await state(); await p.keyboard.press(key); await frames(p); return b !== await state(); };
  for (const key of ["i", "h", "s"]) assert.equal(await press(key), false, `${key} does nothing while letters are off`);
  assert.equal(await press("Control+k"), true, "the others still work");
  await p.keyboard.press("Escape");
  await p.reload();
  await built(p);
  assert.equal(await press("i"), false, "still off after a restart");
  await p.getByRole("checkbox", { name: "Single-letter keys" }).check();
  await p.reload();
  await built(p);
  assert.equal(await press("i"), true, "on again, and kept");

  // Esc: the menu, then the search, then what is picked, then Help.
  await p.keyboard.press("Escape"); // measuring
  await pane(p, "tree").locator(".pick").first().click(); // opens the group
  await pane(p, "tree").locator("ul ul .pick").first().click();
  await use(p, "look");
  const open_ = async () => [await p.getByRole("menu").count(), await pane(p, "tree").locator(".row.on").count(), await pane(p, "help").count()];
  assert.deepEqual(await open_(), [1, 1, 1]);
  await p.keyboard.press("Escape");
  assert.deepEqual(await open_(), [0, 1, 1]);
  await p.keyboard.press("Escape");
  assert.deepEqual(await open_(), [0, 0, 1]);
  await p.keyboard.press("Escape");
  assert.deepEqual(await open_(), [0, 0, 0]);
  assert.equal(keyOf({ key: "F1", ctrlKey: true, metaKey: false, shiftKey: false } as KeyboardEvent), "Ctrl+F1");
  await who.close();
});

test("Part of E62: a hidden part stays hidden and an opened group stays open through a changed size, Undo changes, the lists and a trip to the old screen, and a right click menu stays until it is used or closed (no fading, detail view or folded steps; rolling back comes with the timeline)", async () => {
  const who = await person(), p = await open(who);
  await openDesign(p, "Coffee table");
  const groups = pane(p, "tree").locator(".row .pick[aria-expanded]"), view = p.locator(".view");
  await groups.nth(0).click();
  const row = pane(p, "tree").locator("ul ul .row").first(), name = (await row.locator(".pick span").textContent())!;
  await row.locator(".eye").click();
  const kept = async (when: string) => {
    await built(p);
    assert.equal(await groups.nth(0).getAttribute("aria-expanded"), "true", `open ${when}`);
    assert.equal(await row.locator(".pick span").textContent(), name);
    assert.equal(await row.locator(".eye").getAttribute("aria-pressed"), "false", `hidden in the list ${when}`);
    assert.equal(await view.getAttribute("data-hidden"), "1", `hidden in the view ${when}`);
  };
  await kept("to begin with");
  await use(p, "cutlist");
  await kept("with the cut list open");
  await use(p, "cutlist");
  await use(p, "oldscreen");
  await p.getByRole("tab", { name: /^Parameters/ }).click();
  await p.getByLabel("Length", { exact: true }).fill("50-1/2");
  await p.getByLabel("Length", { exact: true }).press("Enter");
  await p.locator(".params .param.changed[data-name=L]").waitFor();
  await p.goBack();
  assert.match((await p.locator(".doc").textContent())!, /1 not saved/);
  await kept("after a size changed in the old screen");
  await use(p, "oldscreen");
  await p.getByRole("button", { name: "Undo changes" }).click();
  await p.goBack();
  await kept("after Undo changes");
  await row.locator(".eye").click();
  await frames(p);
  assert.equal(await view.getAttribute("data-hidden"), "0", "shown again");

  await row.locator(".pick").click({ button: "right" });
  await p.getByRole("menu").waitFor();
  await p.mouse.move(700, 500);
  await p.waitForTimeout(1500);
  assert.ok(await p.getByRole("menu").isVisible(), "the menu stays while it is not used");
  await p.getByRole("menuitem", { name: "Hide it" }).click();
  assert.equal(await p.getByRole("menu").count(), 0, "used, it closes");
  await frames(p);
  assert.equal(await view.getAttribute("data-hidden"), "1");
  await who.close();
});
