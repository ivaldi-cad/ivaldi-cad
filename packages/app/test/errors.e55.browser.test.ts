// Step 2.18, row E55: screens get slow on a big design. 200 small plates in a 20 x 10 grid, opened from a file. The drag of
// a corner in a sketch of 200 locks is too slow by far and is on its own branch.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { chromium, type Browser } from "playwright";
import { SCHEMA } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-big-"));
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

test("Part of E55: a design of 200 parts opens in under 5 s and never stops the screen for more than 0.2 s on the way (not select all, a size change, the drawing or close; not a sketch of 200 locks)", async () => {
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  await p.goto(url);
  await p.waitForSelector(".meta");
  await p.waitForTimeout(3000); // the page's own start is not what is timed
  const drawn = Array.from({ length: 200 }, (_, i) => ({ kind: "plate", name: `P${i + 1}`, stock: "sheet 11ga", plane: "front", at: [(i % 20) * 3, 0, Math.floor(i / 20) * 3], w: 2, h: 2 }));
  await p.evaluate(() => {
    const w = window as unknown as { gap: number };
    let last = performance.now();
    w.gap = 0;
    setInterval(() => { const t = performance.now(); w.gap = Math.max(w.gap, t - last); last = t; }, 10);
  });
  const from = Date.now();
  await p.locator("input[type=file]").setInputFiles({ name: "Big.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({
    schema: SCHEMA, customer: "Shop Stock", job: "Big", item: "200 plates", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn })) });
  await p.locator('.view[data-shown="200"]').waitFor({ timeout: 60000 });
  await p.locator(".meta").filter({ hasText: "200 parts" }).waitFor();
  const took = Date.now() - from;
  await p.waitForTimeout(1000); // whatever the drawing of them still holds up
  const gap = await p.evaluate(() => (window as unknown as { gap: number }).gap);
  assert.ok(took < 5000, `opening took ${took} ms`);
  assert.ok(gap <= 200, `the screen stopped for ${gap.toFixed(0)} ms`);
  assert.deepEqual(errors, []);
  await p.close();
});
