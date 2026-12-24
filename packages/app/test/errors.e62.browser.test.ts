// Step 2.18, row E62: the screen forgets what you hid or folded. A house table: two groups of the parts tree opened, one
// part hidden, then a size changed, undone, and the parts list looked at. Rolling back past a hidden part and forward again
// forgets it, which is on its own branch.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { chromium, type Browser } from "playwright";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-kept-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const server_ = await import("../../server/src/server.ts");
const { buildApp } = await import("../build.mjs");

let server: http.Server, browser: Browser, url = "";
before(async () => {
  await buildApp();
  server = await server_.start(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
});
after(async () => { await browser?.close(); server?.close(); fs.rmSync(data, { recursive: true, force: true }); });

test("Part of E62: a hidden part stays hidden and two opened groups stay open through a changed size, Undo changes and a trip to the cut list, showing it again shows it fully, and a right click menu stays until it is used or closed (no fading, detail view or folding of a sketch edit; not a roll back)", async () => {
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  await p.goto(url);
  await p.waitForSelector(".badge");
  await p.getByLabel("Design").selectOption({ label: "Coffee table, 48 x 24 x 18 (house template)" });
  await p.waitForFunction(() => /\d+ parts/.test(document.querySelector(".meta")?.textContent ?? ""));
  const groups = p.locator(".browser .assembly"), view = p.locator(".view");
  const open = () => groups.evaluateAll((els) => els.map((e) => e.getAttribute("aria-expanded")));
  await groups.nth(0).getByRole("button", { name: /^Open / }).click();
  await groups.nth(1).getByRole("button", { name: /^Open / }).click();
  const was = await open();
  assert.equal(was.filter((x) => x === "true").length, 2);
  const eye = groups.nth(0).locator(".part").first().getByRole("button", { name: /^Visible: / });
  const name = (await eye.getAttribute("aria-label"))!;
  await eye.click();
  const kept = async (when: string) => {
    await p.waitForTimeout(500);
    assert.deepEqual(await open(), was, `open groups ${when}`);
    assert.equal(await p.getByRole("button", { name, exact: true }).getAttribute("aria-pressed"), "false", `the same part hidden ${when}`);
    assert.equal(await view.getAttribute("data-hidden"), "1", `one part hidden in the view ${when}`);
  };
  await kept("to begin with");
  // The count and weight; the same line also says how long the build took.
  const count = async () => (await p.locator(".meta").textContent())!.split(" lb")[0]!;
  const before = await count();
  await p.getByRole("tab", { name: /^Parameters/ }).click();
  await p.getByLabel("Length", { exact: true }).fill("50-1/2");
  await p.getByLabel("Length", { exact: true }).press("Enter");
  await p.locator(".params .param.changed[data-name=L]").waitFor();
  await p.waitForFunction((t) => document.querySelector(".meta")?.textContent?.split(" lb")[0] !== t, before);
  await kept("after a size change");
  await p.getByRole("button", { name: "Undo changes" }).click();
  await p.waitForFunction((t) => document.querySelector(".meta")?.textContent?.split(" lb")[0] === t, before);
  await kept("after Undo changes");
  await p.getByRole("tab", { name: "Cut list" }).click();
  await p.getByRole("tab", { name: /^Parameters/ }).click();
  await kept("after the cut list and back");
  await p.getByRole("button", { name, exact: true }).click();
  await p.waitForTimeout(300);
  assert.equal(await view.getAttribute("data-hidden"), "0", "shown again, fully");

  const row = groups.nth(0).locator(".part .name").first(), menu = p.getByRole("menu");
  await row.click({ button: "right" });
  await menu.waitFor();
  await p.mouse.move(700, 500);
  await p.waitForTimeout(2500);
  assert.ok(await menu.isVisible(), "the menu stays while it is not used");
  await p.keyboard.press("Escape");
  await menu.waitFor({ state: "hidden" });
  await row.click({ button: "right" });
  await p.getByRole("menuitem", { name: "Hide it" }).click();
  assert.equal(await menu.count(), 0, "used, it closes");
  await p.waitForTimeout(300);
  assert.equal(await view.getAttribute("data-hidden"), "1");
  assert.deepEqual(errors, []);
  await p.close();
});
