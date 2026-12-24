// The new screen's frame (step S3, first half): how it opens and how you get back, with the design and unsaved work kept; what
// is where; and the bar that folds. In a real browser, at both of the windows the page was approved at.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import type { Page } from "playwright";
import { box, built, errors, near, open, openDesign, openFile, pane, person, plate, SIZES, tidy, url, use } from "./next.page.ts";

const { testPage, TEST_STYLE } = await import(new URL("../../desktop/copies.mjs", import.meta.url).href) as { testPage: (html: string) => string; TEST_STYLE: string };
after(() => assert.deepEqual(errors, [], "nothing went wrong in any page"));
const isNew = (p: Page) => p.locator(".app.next").count().then((n) => n > 0);
const tryNew = (p: Page) => p.getByRole("button", { name: "Try the new screen" });
const oldBar = (p: Page) => p.locator(".toolbar, .bar.old, [data-draw-plate]").first();

test("the old screen is the one that opens, the address opens the new one, and what you chose last is kept after closing", async () => {
  const who = await person();
  let p = await open(who, "");
  assert.equal(await isNew(p), false, "the old screen opens by itself");
  assert.ok(await oldBar(p).isVisible());
  assert.equal(await p.evaluate(() => [...document.fonts].some((f) => f.status !== "unloaded")), false, "and loads no font file");
  await p.close();

  p = await open(who);
  assert.equal(await isNew(p), true, "?screen=new opens the new one");
  assert.equal(await oldBar(p).isVisible().catch(() => false), false, "with nothing of the old one in sight");
  await p.close();
  p = await open(who, "");
  assert.equal(await isNew(p), false, "looking at it once by its address does not turn it on");
  await tryNew(p).click();
  assert.equal(await isNew(p), true, "Try the new screen opens it");
  await p.close();

  p = await open(who, "");
  assert.equal(await isNew(p), true, "turned on, it is the one that opens");
  await p.goto(`${url}?screen=old`);
  await built(p);
  assert.equal(await isNew(p), false, "and ?screen=old opens the old one all the same");
  await who.close();
});

test("in the test copy its red strip stays in sight under the new screen, and covers none of it", async () => {
  const who = await person();
  // The page and its style as the test copy's installer changes them (packages/desktop/package-installer.mjs).
  await who.route((u) => u.pathname === "/", async (r) => r.fulfill({ contentType: "text/html", body: testPage(await (await r.fetch()).text()) }));
  await who.route("**/style.css", async (r) => r.fulfill({ contentType: "text/css", body: await (await r.fetch()).text() + TEST_STYLE }));
  const p = await open(who), look = () => p.evaluate(() => { const e = document.querySelector("#test-copy")!, s = getComputedStyle(e), r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height, s.backgroundColor, s.color, s.font, s.textAlign]; });
  const strip = await box(p, "#test-copy"), line = await box(p, ".nx .rule"), view = await box(p, ".view canvas");
  assert.deepEqual([strip.y, strip.height], [SIZES[0]!.height - 26, 26], "the strip is at the bottom of the window");
  assert.equal(await p.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.id, { x: 683, y: strip.y + 13 }), "test-copy", "with nothing over it");
  assert.equal(view.y + view.height, strip.y, "the view ends where it starts");
  assert.ok(line.y + line.height <= strip.y, "and so does the timeline");
  const here = await look();
  await use(p, "oldscreen");
  await p.locator(".app:not(.next)").waitFor();
  assert.deepEqual(here, await look(), "and it looks as it does under the old screen");
  await who.close();
});

test("the open design, work that is not saved and a part half drawn come along to the old screen and back", async () => {
  const who = await person(), p = await open(who);
  await openFile(p, "Come along", [plate("Floor")]);
  await use(p, "oldscreen");
  assert.equal(await isNew(p), false);
  assert.match(p.url(), /screen=old/);
  await p.locator("[data-draw-plate]").click();
  await p.getByLabel("Name", { exact: true }).fill("Lid");
  await p.getByRole("button", { name: "Make it a part" }).click();
  await p.locator('.view[data-shown="2"]').waitFor();
  await p.locator("[data-draw-plate]").click();
  await p.getByLabel("Name", { exact: true }).fill("Half drawn");

  await p.goBack();
  assert.equal(await isNew(p), true, "the browser's Back button goes back to the new one");
  assert.deepEqual(await pane(p, "tree").locator(".pick span").allTextContents(), ["Floor", "Lid"]);
  assert.match((await p.locator(".doc").textContent())!, /Come along v1.*1 not saved/);
  assert.equal(await p.locator('.rule [data-step="Lid"]').count(), 1, "the new step is in the timeline");
  assert.equal(await p.locator(".view").getAttribute("data-shown"), "2", "the same view, with nothing loaded again");

  await use(p, "oldscreen");
  assert.equal(await p.getByLabel("Name", { exact: true }).inputValue(), "Half drawn", "what was being drawn is still there");
  await tryNew(p).click();
  assert.match((await p.locator(".doc").textContent())!, /Come along v1.*1 not saved/, "the button in the old screen brings it all along too");
  await use(p, "oldscreen");
  await p.close();

  // Closed and opened again, the last screen chosen is the one that opens, by the plain address too.
  const again = await open(who, "");
  assert.equal(await isNew(again), false);
  await who.close();
});

for (const size of SIZES) {
  const at = `${size.width} x ${size.height}`;
  test(`at ${at} the view fills the window, everything else floats over it in its place, and nothing overlaps, runs out or is cut off`, async () => {
    const who = await person({ viewport: size }), p = await open(who);
    await openDesign(p, "Tall dresser");
    const canvas = await box(p, ".view canvas"), bar = await box(p, ".bar"), tree = await box(p, '[data-pane="tree"]'), cube = await box(p, ".nx .cube"), rule = await box(p, ".rule");
    assert.deepEqual([canvas.x, canvas.y, canvas.width, canvas.height], [0, 0, size.width, size.height]);
    assert.ok(bar.y < 20 && bar.width > size.width - 40, "the bar along the top");
    assert.ok(tree.x < 20 && tree.y > bar.y + bar.height, "the parts on the left under it");
    assert.ok(cube.x + cube.width > size.width - 40 && cube.y > bar.y + bar.height, "the cube at the top right");
    assert.ok(rule.y + rule.height > size.height - 20 && rule.width > size.width - 40, "the timeline along the bottom");
    if (size.width === 1366) assert.ok(bar.y + bar.height + size.height - rule.y <= 170, "the bars take at most 170 pixels of 768");
    await tidy(p, "with the parts open");
    for (const row of ["Sketch", "Sheet metal"]) { await p.locator(".groups").getByRole("button", { name: row, exact: true }).click(); await tidy(p, `with the ${row} tools`); }
    for (const id of ["cut", "rules", "checks", "sizes", "parts"]) {
      if (await p.locator('.bar [data-tool="cutlist"]').getAttribute("aria-pressed") !== "true" && id === "cut") await use(p, "cutlist");
      await pane(p, "panel").locator(".tabrow button").nth(["cut", "rules", "checks", "sizes", "parts"].indexOf(id)).click();
      await tidy(p, `with ${id} open`);
    }
    await use(p, "help");
    await tidy(p, "with Help open");

    // The piece is seen whole in the part the panels leave clear, and moves over when one opens.
    const seen = () => p.evaluate(() => { const s = getComputedStyle(document.querySelector(".view")!); return { x: parseFloat(s.getPropertyValue("--cx")), y: parseFloat(s.getPropertyValue("--cy")) }; });
    const mid = await seen();
    assert.equal(await p.locator(".view").getAttribute("data-outside"), "0", "every part is in the view");
    assert.ok(mid.x < size.width / 2 + tree.width / 2 && mid.x > tree.x + tree.width);
    await who.close();
  });

  test(`at ${at} the bar folds to one slim row by mouse and by key, and is as it was left after closing`, async () => {
    const who = await person({ viewport: size });
    let p = await open(who);
    const tall = (await box(p, ".bar")).height;
    await use(p, "fold");
    assert.ok((await box(p, ".bar")).height < 50 && tall > 90, "one row");
    await tidy(p, "folded");
    await p.close();
    p = await open(who);
    assert.ok((await box(p, ".bar")).height < 50, "still folded next time");
    await p.keyboard.press("Control+F1");
    near((await box(p, ".bar")).height, tall, 1, "Ctrl and F1 opens it");
    await p.locator(".view canvas").focus();
    await p.keyboard.press("Control+F1");
    assert.ok((await box(p, ".bar")).height < 50, "and folds it, with the cursor in the view");
    await use(p, "fold");
    near((await box(p, ".bar")).height, tall, 1, "the button opens it");
    await who.close();
  });
}
