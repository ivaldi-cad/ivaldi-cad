// Step 2.18, row E58: a setting is forgotten or comes back changed. The settings there are today: the theme, the single-letter
// keys switch and the saver's name (there is no setting for view, units, folders or title block). The other half of the row, a
// setting that cannot be kept, fails: nothing says so, and that test is on its own branch.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { chromium, type Browser, type Page } from "playwright";
import { SCHEMA, type Design } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-settings-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const server_ = await import("../../server/src/server.ts");
const { buildApp } = await import("../build.mjs");

const plate = (name: string) => ({ kind: "plate", name, stock: "sheet 11ga", plane: "top", at: [0, 0, 0.1196], w: 8, h: 4 });
const tray = { schema: SCHEMA, customer: "Shop Stock", job: "Settings", item: "Tray", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [] };
let server: http.Server, browser: Browser, url = "", saved = "";
before(async () => {
  await buildApp();
  server = await server_.start(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  const r = await fetch(`${url}api/save`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ from: tray, drawn: [plate("Floor")], params: {}, by: "Setup", why: "Start", first: true }) });
  saved = ((await r.json()) as { saved: string }).saved;
  browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
});
after(async () => { await browser?.close(); server?.close(); fs.rmSync(data, { recursive: true, force: true }); });

const at = (file: string) => String((server_.designs() as { saved?: string }[]).findIndex((d) => d.saved === file));
const addPlate = async (p: Page, name: string) => {
  await p.locator("[data-draw-plate]").click();
  await p.getByLabel("Name", { exact: true }).fill(name);
  await p.getByRole("button", { name: "Make it a part" }).click();
  await p.locator(".timeline .step.drawn").getByText(`Plate: ${name}`).waitFor();
};
const settings = async (p: Page) => ({
  theme: await p.evaluate(() => document.documentElement.dataset.theme),
  letters: await p.evaluate(() => localStorage.getItem("ivaldi.letterKeys")),
  by: await p.evaluate(() => localStorage.getItem("ivaldi.by")),
});

test("Part of E58: the theme, the single-letter keys switch and the saver's name stay as they were left over a reload, and opening other designs does not change them (no view, units, folder or title block setting exists; update and go back not tried)", async () => {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  const p = await context.newPage();
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  p.on("dialog", (d) => void d.accept());
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  await p.goto(url);
  await p.waitForSelector(".badge");
  await p.getByLabel("Design").selectOption(at(saved));

  await p.getByRole("button", { name: "Dark" }).click();
  await p.getByRole("button", { name: "Keys" }).click();
  await p.getByRole("checkbox", { name: "Single-letter keys" }).uncheck();
  await p.getByRole("button", { name: "Keys" }).click();
  await addPlate(p, "Lid");
  await p.getByLabel("Your name").fill("Dana");
  await p.getByLabel("Why").fill("Add a lid");
  await Promise.all([p.waitForResponse("**/api/save"), p.getByRole("button", { name: "Save as next version" }).click()]);
  const left = { theme: "dark", letters: "off", by: "Dana" };
  assert.deepEqual(await settings(p), left);

  await p.reload();
  await p.waitForSelector(".badge");
  assert.deepEqual(await settings(p), left, "after closing and opening again");
  await p.getByRole("button", { name: "Keys" }).click();
  assert.equal(await p.getByRole("checkbox", { name: "Single-letter keys" }).isChecked(), false);
  await p.getByRole("button", { name: "Keys" }).click();

  await p.getByLabel("Design").selectOption(at(saved));
  await p.locator("input[type=file]").setInputFiles({ name: "Other.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ ...tray, item: "Other", drawn: [plate("Floor")] })) });
  await p.locator('select[aria-label="Design"] option:checked').filter({ hasText: "Other.json (opened)" }).waitFor({ state: "attached" });
  assert.deepEqual(await settings(p), left, "after opening other designs");
  await addPlate(p, "Lid");
  assert.equal(await p.getByLabel("Your name").inputValue(), "Dana", "the name is filled in for the next save");
  assert.deepEqual(errors, []);
  await context.close();
});
