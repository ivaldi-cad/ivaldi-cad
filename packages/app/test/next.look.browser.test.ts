// The new screen in light, in dark and as the computer is set (step S3, first half): each kept after closing, without touching
// the old screen's own look; and every word, icon, edge and focus ring measured against what is really behind it.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import type { Page } from "playwright";
import { built, done, errors, find, frames, holdBuilder, letGo, LOOKS, open, openDesign, openFile, person, plate, SIZES, tidy, use } from "./next.page.ts";
import { contrast } from "./next.contrast.ts";

after(() => assert.deepEqual(errors, [], "nothing went wrong in any page"));
const now = (p: Page) => p.locator(".app.next").getAttribute("data-look");
/** The choice with the tick, read from the menu, which is then closed. */
const ticked = async (p: Page) => {
  await use(p, "look");
  const all = p.getByRole("menuitemradio", { checked: true });
  assert.equal(await all.count(), 1);
  const words = (await all.textContent())!;
  assert.match(words, /\u2713/, "a tick, and not colour alone");
  await p.keyboard.press("Escape");
  await p.getByRole("menu").waitFor({ state: "hidden" });
  return /Light/.test(words) ? "light" : /Dark/.test(words) ? "dark" : "auto";
};
const pick = async (p: Page, name: RegExp) => { await use(p, "look"); await p.getByRole("menuitemradio", { name }).click(); await frames(p); };

for (const computer of LOOKS) {
  const other = computer === "light" ? "dark" : "light";
  test(`on a ${computer} computer it follows the computer until you choose, and light, dark and follow are each kept after closing`, async () => {
    const who = await person({ colorScheme: computer });
    let p = await open(who);
  assert.deepEqual(await p.evaluate(async () => (await Promise.all(["400", "600"].map((w) => document.fonts.load(`${w} 15px "Ivaldi Barlow"`)))).map((f) => f[0]?.status)), ["loaded", "loaded"], "its own font, in both weights");
    assert.equal(await now(p), computer);
    assert.equal(await ticked(p), "auto", "the first setting is Follow the computer");
    await p.emulateMedia({ colorScheme: other });
    await frames(p);
    assert.equal(await now(p), other, "it changes as the computer does, with the page open");
    const ground = () => p.evaluate(() => getComputedStyle(document.querySelector(".bar")!).backgroundColor);
    const seen = new Map([[other, await ground()]]);
    await p.emulateMedia({ colorScheme: computer });
    await frames(p);
    seen.set(computer, await ground());
    assert.notEqual(seen.get("light"), seen.get("dark"), "and the colours really change");

    for (const look of [other, computer]) {
      await pick(p, look === "light" ? /Light/ : /Dark/);
      assert.equal(await now(p), look);
      await p.close();
      p = await open(who);
      await p.emulateMedia({ colorScheme: look === "light" ? "dark" : "light" });
      await frames(p);
      assert.equal(await now(p), look, `${look} is kept after closing, whatever the computer says`);
      assert.equal(await ground(), seen.get(look));
      assert.equal(await ticked(p), look);
    }
    // By key: End goes to the last choice, Enter takes it.
    await p.locator('.bar [data-tool="look"]').focus();
    await p.keyboard.press("Enter");
    await p.keyboard.press("End");
    await p.keyboard.press("Enter");
    await p.close();
    p = await open(who);
    assert.equal(await ticked(p), "auto", "Follow the computer is kept too");
    assert.equal(await now(p), computer);
    await who.close();
  });
}

test("the look of the new screen and the look of the old one are two settings", async () => {
  const who = await person();
  let p = await open(who, "");
  const old = () => p.evaluate(() => document.documentElement.dataset.theme);
  const was = await old();
  await p.goto(`${p.url().split("?")[0]}?screen=new`);
  await built(p);
  await pick(p, was === "dark" ? /Light/ : /Dark/);
  await use(p, "oldscreen");
  assert.equal(await old(), was, "the old screen keeps its own");
  await p.close();
  p = await open(who, "?screen=old");
  assert.equal(await old(), was, "after closing too");
  await who.close();
});

for (const size of SIZES) for (const look of LOOKS) {
  test(`${look} at ${size.width} x ${size.height}: every word is seen at 4.5 to 1 and every icon, edge and focus ring at 3 to 1, against what is really behind it`, async (t) => {
    const who = await person({ viewport: size, colorScheme: look, bypassCSP: true }), p = await open(who);
    await openDesign(p, "Low dresser");
    let n = await contrast(p, "the parts and the view", true);
    await find(p, "overall"); // its sizes are words over the piece
    for (const id of ["cut", "rules", "checks", "sizes", "parts"]) {
      if (id === "cut") await use(p, "cutlist"); else await p.locator(".tabrow button").nth(["cut", "rules", "checks", "sizes", "parts"].indexOf(id)).click();
      n += await contrast(p, `the ${id} list`, id === "parts");
    }
    // A part picked, one hidden, a panel moved over the piece and the words at the bottom.
    await p.locator('[data-pane="panel"] .line .show').nth(1).click();
    await p.locator('[data-pane="tree"] .eye').nth(1).click();
    await p.keyboard.press("Control+z"); // Nothing to undo.
    n += await contrast(p, "a part picked, one hidden, and a line of words");
    await use(p, "help");
    n += await contrast(p, "Help", true);
    await use(p, "find");
    n += await contrast(p, "Find", true);
    await p.keyboard.press("Escape");
    for (const id of ["look", "panes", "more"]) {
      await p.locator(`.bar [data-tool="${id}"]`).click();
      n += await contrast(p, `the ${id} menu`);
      await p.keyboard.press("Escape");
    }
    await p.locator(".doc").click();
    n += await contrast(p, "open and save", true);
    for (const row of ["Sketch", "Sheet metal"]) { await p.locator(".groups").getByRole("button", { name: row, exact: true }).click(); n += await contrast(p, `the ${row} tools`); }
    await use(p, "fold");
    n += await contrast(p, "the bar folded");
    await tidy(p, "at the end");
    t.diagnostic(`${n} words, icons, edges and rings measured`);
    await who.close();
  });
}

test("numbers that are still the last build's are underlined and keep their full colour, light and dark", async () => {
  for (const colorScheme of LOOKS) {
    const who = await person({ bypassCSP: true, colorScheme }), p = await open(who);
    await openFile(p, "Old numbers", [plate("A", [0, 0, 0.1196], 4, 4), plate("B", [10, 0, 0.1196], 4, 4), plate("C", [5, 0, 0.1196], 4, 4)]);
    await done(p, 3);
    await find(p, "overall");
    await use(p, "cutlist");
    await holdBuilder(p);
    await p.locator('.rule [data-step="C"]').click();
    await p.keyboard.press("Delete");
    await p.locator('.counted[aria-busy="true"]').first().waitFor();
    await p.waitForTimeout(600); // past the 0.4 s the underline waits
    await contrast(p, `${colorScheme}, while the piece is built again`);
    await letGo(p);
    await done(p, 2);
    await who.close();
  }
});
