// Step 2.18, row E36: a click picks something else than what lights up. Two plates seen from the front, a small one with a
// bigger one 6 in behind it, so the middle of the view is over both.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { chromium, type Browser } from "playwright";
import { SCHEMA } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-pick-"));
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

test("Part of E36: the part that lights up under the pointer is the one a click and a right click take, for a plate and for a bigger one behind it (parts only: no faces, edges or holes, no groups, step form or patterns)", async () => {
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  const plate = (name: string, at: [number, number, number], w: number, h: number) => ({ kind: "plate", name, stock: "sheet 11ga", plane: "front", at, w, h });
  await p.goto(url);
  await p.locator("input[type=file]").setInputFiles({ name: "Pick.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({
    schema: SCHEMA, customer: "Shop Stock", job: "Pick", item: "Two plates", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [],
    drawn: [plate("Near plate", [2, 0, 1.5], 8, 6), plate("Far plate", [0, 6, 0], 12, 9)],
  })) });
  await p.locator('.view[data-shown="2"]').waitFor();
  await p.getByRole("button", { name: "Front", exact: true }).click();
  await p.waitForTimeout(500);
  const canvas = (await p.locator(".view canvas").boundingBox())!;
  const view = p.locator(".view"), tip = p.locator(".tip b"), menu = p.getByRole("menu"), named = p.locator("table.props tr", { hasText: "Name" }).locator("td");
  // Whole pixels, as a mouse gives them: a right click is told in whole pixels, a move in parts of one.
  const px = (x: number, y: number) => [Math.round(canvas.x + canvas.width * x), Math.round(canvas.y + canvas.height * y)] as const;
  const point = async (x: number, y: number) => {
    await p.mouse.move(...px(x, y));
    await p.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    return (await view.getAttribute("data-pointed")) ? await tip.textContent() : "";
  };
  // Across the middle of the view: the near plate in the middle, the far one showing round it.
  const seen = new Map<string, number>();
  for (let x = 0.05; x < 0.96; x += 0.025) {
    const name = await point(x, 0.5);
    if (name) seen.set(name, seen.get(name) ?? x);
  }
  assert.deepEqual([...seen.keys()].sort(), ["Far plate 12 x 9", "Near plate 8 x 6"]);
  assert.equal(await point(0.5, 0.5), "Near plate 8 x 6", "the one in front lights");
  // Well inside each: half way across the strip of the far plate that shows, and the middle of the view.
  const strip = (seen.get("Far plate 12 x 9")! + seen.get("Near plate 8 x 6")!) / 2;
  for (const [name, x] of [["Far plate 12 x 9", strip], ["Near plate 8 x 6", 0.5]] as const) {
    assert.equal(await point(x, 0.5), name);
    await p.mouse.down();
    await p.mouse.up();
    await assert.doesNotReject(p.waitForFunction((want) => [...document.querySelectorAll("table.props tr")].some((r) => r.textContent!.startsWith("Name") && r.querySelector("td")!.textContent === want), name, { timeout: 5000 }), `a click takes ${name}`);
    assert.equal(await named.textContent(), name);
    await p.mouse.click(...px(x, 0.5), { button: "right" });
    await menu.waitFor();
    assert.equal(await menu.getAttribute("aria-label"), name, "a right click keeps it");
    await p.keyboard.press("Escape");
    await menu.waitFor({ state: "hidden" });
  }
  // The far plate really was behind: with the near one hidden the middle gives it.
  await point(0.5, 0.5);
  await p.mouse.click(...px(0.5, 0.5), { button: "right" });
  await p.getByRole("menuitem", { name: "Hide it" }).click();
  await p.mouse.move(2, 2);
  assert.equal(await point(0.5, 0.5), "Far plate 12 x 9");
  assert.deepEqual(errors, []);
  await p.close();
});
