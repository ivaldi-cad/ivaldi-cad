// Step 2.18, row E64: a cut view lets you pick what it has cut away. Two plates 6 in apart, seen from the front and cut
// half way between them. The program does not fill or hatch a cut face.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { chromium, type Browser } from "playwright";
import { SCHEMA } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-cut-"));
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

test("Part of E64: with a cut through between two plates, the one cut away cannot be lit or clicked while the one in sight can, in the working and the quick view, and turning the cut off brings it back (parts only, no faces or outlines; no filled cut face; no size change, sketch edit or render)", async () => {
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  const plate = (name: string, at: [number, number, number], w: number, h: number) => ({ kind: "plate", name, stock: "sheet 11ga", plane: "front", at, w, h });
  await p.goto(url);
  await p.locator("input[type=file]").setInputFiles({ name: "Cut.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({
    schema: SCHEMA, customer: "Shop Stock", job: "Cut", item: "Two plates", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [],
    drawn: [plate("Near plate", [2, 0, 1.5], 8, 6), plate("Far plate", [0, 6, 0], 12, 9)],
  })) });
  const view = p.locator(".view");
  await p.locator('.view[data-shown="2"]').waitFor();
  await p.getByRole("button", { name: "Front", exact: true }).click();
  await p.waitForTimeout(500);
  const canvas = (await p.locator(".view canvas").boundingBox())!;
  const px = (x: number) => [Math.round(canvas.x + canvas.width * x), Math.round(canvas.y + canvas.height / 2)] as const;
  const point = async (x: number) => {
    await p.mouse.move(2, 2);
    await p.mouse.move(...px(x));
    await p.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    return (await view.getAttribute("data-pointed")) ? await p.locator(".tip b").textContent() : "";
  };
  // Where only the far plate shows, and the middle, which is the near one.
  let far = 0;
  for (let x = 0.05; x < 0.5 && !far; x += 0.025) if ((await point(x)) === "Far plate 12 x 9" && (await point(x + 0.03)) === "Far plate 12 x 9") far = x + 0.015;
  assert.ok(far, "the far plate shows round the near one");
  const both = async (farName: string, when: string) => {
    assert.equal(await point(far), farName, `the far plate ${when}`);
    assert.equal(await point(0.5), "Near plate 8 x 6", `the near plate ${when}`);
    await p.mouse.click(...px(far), { button: "right" });
    await p.waitForTimeout(200);
    assert.equal(await p.getByRole("menu").count(), farName ? 1 : 0, `a right click on the far plate ${when}`);
    if (farName) await p.keyboard.press("Escape");
  };
  await both("Far plate 12 x 9", "before the cut");
  await p.getByLabel("Section", { exact: true }).selectOption("y");
  await p.getByLabel("Section position").fill("0.5");
  await both("", "cut away");
  await p.getByRole("button", { name: "Quick view", exact: true }).click();
  await p.locator('.view[data-quick-ready="yes"]').waitFor({ timeout: 60000 });
  await p.waitForTimeout(500);
  await both("", "cut away, in quick view");
  await p.getByRole("button", { name: "Working view", exact: true }).click();
  await p.getByLabel("Section", { exact: true }).selectOption("");
  await both("Far plate 12 x 9", "with the cut off");
  assert.deepEqual(errors, []);
  await p.close();
});
