// Step 2.41, row E58: a setting the browser cannot keep (storage full, or turned off) is said once, in one plain line, holds until
// the page closes, and Ivaldi goes on. The same words on both screens.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import type { Page } from "playwright";
import { NOT_KEPT } from "../src/store.ts";
import { built, errors, frames, person, url, use } from "./next.page.ts";

after(() => assert.deepEqual(errors, []));
const BROKEN = {
  full: () => { Storage.prototype.setItem = () => { throw new DOMException("full", "QuotaExceededError"); }; },
  "turned off": () => { Object.defineProperty(window, "localStorage", { get() { throw new DOMException("off", "SecurityError"); } }); },
};
const theme = (p: Page) => p.evaluate(() => document.documentElement.dataset.theme);
/** A page whose browser keeps nothing. It writes down each line said on either screen as it comes. */
async function start(storage: keyof typeof BROKEN, screen: "old" | "new"): Promise<Page> {
  const who = await person(), p = await who.newPage();
  p.setDefaultTimeout(20_000);
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.addInitScript(BROKEN[storage]);
  await p.goto(`${url}?screen=${screen}`);
  await built(p);
  await p.evaluate(() => {
    const w = window as unknown as { said: string[] }, line = () => [...document.querySelectorAll<HTMLElement>(".nx .word, [data-news]")].find((e) => e.offsetWidth > 1)?.textContent ?? "";
    let was = "";
    w.said = [];
    new MutationObserver(() => { const now = line(); if (now !== was) { was = now; if (now) w.said.push(now); } }).observe(document.body, { childList: true, characterData: true, subtree: true, attributes: true });
  });
  return p;
}
/** How often it was said, after long enough for a second time. */
const said = async (p: Page) => { await p.waitForTimeout(300); return (await p.evaluate(() => (window as unknown as { said: string[] }).said)).filter((x) => x === NOT_KEPT).length; };
const line = (p: Page) => p.locator(".nx .word:visible, [data-news]:visible", { hasText: NOT_KEPT });

for (const storage of ["full", "turned off"] as const) {
  test(`E58: with the browser's storage ${storage}, a setting that cannot be kept is said once and holds, and Ivaldi goes on (old screen)`, async (t) => {
    const p = await start(storage, "old");
    t.after(() => p.context().close());
    await p.getByRole("button", { name: "Explode", exact: true }).click();
    assert.equal(await said(p), 0, "nothing was set yet");
    await p.getByRole("button", { name: "Dark" }).click();
    await line(p).waitFor({ timeout: 3000 });
    assert.equal(await theme(p), "dark");
    await line(p).waitFor({ state: "hidden" });
    await p.getByRole("button", { name: "Keys" }).click();
    await p.getByRole("checkbox", { name: "Single-letter keys" }).uncheck();
    await p.getByRole("button", { name: "Keys" }).click();
    await p.keyboard.press("d");
    assert.equal(await theme(p), "dark", "letters are off");
    await p.getByRole("button", { name: "Try the new screen" }).click();
    await p.locator(".nx .bar").waitFor();
    await use(p, "oldscreen");
    assert.equal(await theme(p), "dark", "it holds over a trip to the new screen");
    assert.equal(await said(p), 1);
    await p.reload();
    await built(p);
    assert.equal(await theme(p), "light", "opened again it is as it always was");
  });

  test(`E58: with the browser's storage ${storage}, a setting that cannot be kept is said once and holds, and Ivaldi goes on (new screen)`, async (t) => {
    const p = await start(storage, "new");
    t.after(() => p.context().close());
    const look = () => p.locator(".app.next").getAttribute("data-look");
    assert.equal(await said(p), 0, "nothing was set yet");
    await use(p, "look");
    await p.getByRole("menuitemradio", { name: /Dark/ }).click();
    await line(p).waitFor({ timeout: 3000 });
    assert.equal(await look(), "dark");
    await p.keyboard.press("Escape");
    await line(p).waitFor({ state: "hidden" }); // gone, so a second time would show
    await use(p, "fold");
    await frames(p);
    assert.equal(await p.locator(".nx.folded").count(), 1);
    await use(p, "help");
    await p.getByRole("checkbox", { name: "Single-letter keys" }).uncheck();
    await use(p, "oldscreen");
    await p.getByRole("button", { name: "Try the new screen" }).click();
    await p.locator(".nx .bar").waitFor();
    assert.deepEqual([await look(), await p.locator(".nx.folded").count()], ["dark", 1], "it holds over a trip to the old screen");
    assert.equal(await said(p), 1);
    await p.reload();
    await built(p);
    assert.deepEqual([await look(), await p.locator(".nx.folded").count()], ["light", 0], "opened again it is as it always was");
  });
}

for (const screen of ["old", "new"] as const) {
  test(`E58: a change of screen that cannot be kept is said once, also with the browser's Back and Forward (from the ${screen} screen)`, async (t) => {
    const p = await start("full", screen), bar = p.locator(".nx .bar"), other = screen === "old" ? "visible" : "hidden";
    t.after(() => p.context().close());
    if (screen === "old") await p.getByRole("button", { name: "Try the new screen" }).click(); else await use(p, "oldscreen");
    await bar.waitFor({ state: other });
    await line(p).waitFor({ timeout: 3000 });
    await p.keyboard.press("Escape"); // on the new screen it stays until it is let go of
    await line(p).waitFor({ state: "hidden" });
    for (const way of ["goBack", "goForward", "goBack"] as const) {
      await p[way]();
      await bar.waitFor({ state: way === "goForward" ? other : other === "visible" ? "hidden" : "visible" });
      assert.equal(await said(p), 1, way);
    }
  });
}

test("E58: a saver's name that cannot be kept is said too, and the version is saved", async (t) => {
  const p = await start("full", "old");
  t.after(() => p.context().close());
  await p.getByLabel("Design").selectOption({ label: "Coffee table, 48 x 24 x 18 (house template)" });
  await p.getByRole("tab", { name: /^Parameters/ }).click();
  await p.getByLabel("Length", { exact: true }).fill("50");
  await p.getByLabel("Length", { exact: true }).press("Enter");
  for (const [box, words] of [["Customer", "Shop Stock"], ["Job", "Kept"], ["Item", "Table"], ["Your name", "Dana"], ["Why", "Longer"]]) await p.getByLabel(box!, { exact: true }).fill(words!);
  await Promise.all([p.waitForResponse("**/api/save"), p.getByRole("button", { name: "Save as v1" }).click()]);
  await line(p).waitFor({ timeout: 3000 });
  await p.locator(".saved", { hasText: "Saved v1" }).waitFor();
  assert.equal(await said(p), 1);
});

test("E58: a name typed for shop files that cannot be kept is said too, and the files are asked for", async (t) => {
  const p = await start("turned off", "old");
  t.after(() => p.context().close());
  await p.route("**/api/shop", (r) => r.fulfill({ json: { ok: false, refusal: "not in this test" } }));
  await p.getByLabel("Design").selectOption(await p.getByLabel("Design").locator("option", { hasText: "Table v1 (saved)" }).getAttribute("value"));
  await p.getByRole("button", { name: "Make shop files" }).click();
  const panel = p.getByRole("region", { name: "Shop files" });
  await panel.getByLabel("Your name").fill("Dana");
  await panel.getByLabel("Why").fill("For the laser");
  assert.equal(await said(p), 0, "nothing was kept yet");
  await panel.getByRole("button", { name: "Make them" }).click();
  await line(p).waitFor({ timeout: 3000 });
  await panel.getByText("not in this test").waitFor();
  assert.equal(await said(p), 1);
});
