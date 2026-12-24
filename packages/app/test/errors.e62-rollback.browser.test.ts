// Step 2.18, row E62: rolling back past a hidden part and forward again forgets that it was hidden.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { chromium, type Browser } from "playwright";
import { SCHEMA } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-roll-"));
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

test("E62: a hidden part is still hidden after a roll back past it and forward again", async () => {
  const rail = (name: string, y: number) => ({ kind: "member", name, stock: "tube 1x1 16ga", from: [0, y, 10], to: [24, y, 10] });
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  await p.goto(url);
  await p.waitForSelector(".badge");
  await p.locator("input[type=file]").setInputFiles({ name: "Rails.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({
    schema: SCHEMA, customer: "Shop Stock", job: "Roll", item: "Rails", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [rail("Rail A", 0), rail("Rail B", 6), rail("Rail C", 12)] })) });
  const parts = (n: number) => p.waitForFunction((n) => document.querySelector(".meta")?.textContent?.startsWith(`${n} parts`), n);
  await parts(3);
  await p.locator(".browser .assembly").first().getByRole("button", { name: /^Open / }).click();
  await p.getByRole("button", { name: /^Visible: Rail C/ }).click();
  assert.equal(await p.locator(".view").getAttribute("data-hidden"), "1");
  await p.getByLabel("Roll back to").selectOption({ label: "step 2: Rail B" });
  await parts(2);
  await p.getByLabel("Roll back to").selectOption({ label: "every step" });
  await parts(3);
  await p.waitForTimeout(500);
  assert.equal(await p.locator(".view").getAttribute("data-hidden"), "1", "Rail C is still hidden");
  await p.close();
});
