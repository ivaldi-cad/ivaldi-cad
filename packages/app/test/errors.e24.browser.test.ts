// Step 2.18, row E24: undo cannot take something back, or does not bring it all back. Step-by-step undo and redo are not
// built (step 2.16); the one undo there is today is "Undo changes", which goes back to the saved version.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { chromium, type Browser } from "playwright";
import { SCHEMA } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-undo-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const server_ = await import("../../server/src/server.ts");
const { buildApp } = await import("../build.mjs");

let server: http.Server, browser: Browser, url = "", saved = "";
before(async () => {
  await buildApp();
  server = await server_.start(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  const r = await fetch(`${url}api/save`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({
    from: { schema: SCHEMA, customer: "Shop Stock", job: "Undo", item: "Tray", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [] },
    drawn: [{ kind: "plate", name: "Tray", stock: "sheet 16ga", plane: "top", at: [0, 0, 1], w: 12, h: 6 }, { kind: "flange", name: "Lip", plate: "Tray", edge: "bottom", height: 1.5, angle: 90, way: "up" }],
    params: {}, by: "Test", why: "A bent tray", first: true,
  }) });
  saved = ((await r.json()) as { saved: string }).saved;
  browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
});
after(async () => { await browser?.close(); server?.close(); fs.rmSync(data, { recursive: true, force: true }); });

test("Part of E24: Undo changes right after a bent part is taken out brings it back with its flange and weight (no step-by-step undo or redo yet)", async () => {
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  await p.goto(url);
  await p.waitForSelector(".badge");
  await p.getByLabel("Design").selectOption(String((server_.designs() as { saved?: string }[]).findIndex((d) => d.saved === saved)));
  // The count and weight, without the "built in N ms" after them.
  const size = () => p.locator(".meta").textContent().then((t) => t!.replace(/, built in .*$/, ""));
  await p.waitForFunction(() => /^1 parts?, /.test(document.querySelector(".meta")?.textContent ?? ""));
  const was = await size();
  const timeline = p.locator(".timeline .step.drawn");
  const steps = await timeline.allTextContents();

  await p.locator("nav.tabs button", { hasText: /^Sketch/ }).click();
  await p.locator(".sketch .drawn tr", { hasText: "Tray" }).getByRole("button", { name: "Take out" }).click();
  await p.waitForFunction(() => /^0 parts, /.test(document.querySelector(".meta")?.textContent ?? ""));
  await p.getByRole("button", { name: "Undo changes" }).click();
  await p.waitForFunction(() => /^1 parts?, /.test(document.querySelector(".meta")?.textContent ?? ""));
  assert.equal(await size(), was, "the same count and weight");
  assert.deepEqual(await timeline.allTextContents(), steps);
  assert.ok(await p.getByRole("button", { name: "Undo changes" }).isDisabled(), "nothing is left to save");
  assert.deepEqual(errors, []);
  await p.close();
});
