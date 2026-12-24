// Step 2.18, row E58: "a setting that cannot be kept goes back to its default and says so". FAILS at main: where the browser
// cannot keep it (storage blocked or full) the app takes the change, forgets it at the next start and says nothing
// (packages/app/src/store.ts swallows the error).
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
const { start } = await import("../../server/src/server.ts");
const { buildApp } = await import("../build.mjs");
let server: http.Server, browser: Browser, url = "";
before(async () => {
  await buildApp();
  server = await start(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
});
after(async () => { await browser?.close(); server?.close(); fs.rmSync(data, { recursive: true, force: true }); });

test("E58: a theme that cannot be kept says so", async () => {
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  await p.addInitScript(() => { Storage.prototype.setItem = () => { throw new DOMException("full", "QuotaExceededError"); }; });
  await p.goto(url);
  await p.waitForSelector(".badge");
  await p.getByRole("button", { name: "Dark" }).click();
  await p.waitForFunction(() => document.documentElement.dataset.theme === "dark");
  await p.getByText(/(not|cannot|could not)( be)? (kept|saved|remembered)/i).first().waitFor({ timeout: 3000 });
  await p.close();
});
