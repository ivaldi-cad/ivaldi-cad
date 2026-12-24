// Step 2.38, row E55: a sketch of 200 locks follows the mouse. A corner of one of its 50 squares is dragged on the screen,
// one move of the pointer after another, and the page's own work for each is timed. The solver's share is in errors.e55.test.ts.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { chromium, type Browser } from "playwright";
import { SCHEMA, sketchTools as T } from "@gerarden-cad/core";
import { working } from "./working.ts";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-drag-"));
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

test("E55: a corner of a sketch with 200 locks follows the mouse with under 50 ms of the page's own work a frame", async () => {
  let s = T.newSketch("Big", "top", [0, 0, 0]);
  for (let i = 0; i < 50; i++) s = T.rectangle(s, [(i % 10) * 3, Math.floor(i / 10) * 3], [(i % 10) * 3 + 2, Math.floor(i / 10) * 3 + 2]).sketch;
  assert.equal(Object.keys(s.locks!).length, 200);
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  await p.goto(url);
  await p.waitForSelector(".meta");
  await p.locator("input[type=file]").setInputFiles({ name: "Big.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({
    schema: SCHEMA, customer: "Shop Stock", job: "Big", item: "200 locks", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [s] })) });
  await p.getByRole("tab", { name: /^Sketch/ }).click();
  const sketch = p.locator('[data-source-sketch="Big"]'), corner = sketch.locator('[data-point="p3"]');
  await corner.scrollIntoViewIfNeeded();
  await p.waitForTimeout(3000); // the page's own start is not what is timed
  const box = (await corner.boundingBox())!, x = box.x + box.width / 2, y = box.y + box.height / 2;
  await p.mouse.move(x, y);
  await p.mouse.down();
  /** Moves the pointer, and waits for the page to show the corner where the solver put it. */
  const frame = async (n: number) => {
    const [answer] = await Promise.all([p.waitForResponse((r) => r.url().endsWith("/api/solve") && r.request().postDataJSON().drag?.point === "p3"), p.mouse.move(x + 2 * n, y - n)]);
    const { status, message, sketch: solved } = await answer.json();
    assert.equal(status, "solved", message);
    await sketch.locator(`[data-point="p3"][data-x="${Math.round(solved.points.p3[0] * 1e4) / 1e4}"]`).waitFor();
  };
  await frame(1);
  const FRAMES = 20;
  const spent = await working(p, async () => { for (let n = 2; n < FRAMES + 2; n++) await frame(n); });
  await p.mouse.up();
  const sum = (xs: number[]) => xs.reduce((t, v) => t + v, 0), each = (sum(spent.screen) + sum(spent.worker)) / FRAMES;
  assert.ok(each > 0.1, `the trace saw the page at work: ${each.toFixed(1)} ms a frame`);
  assert.ok(each < 50, `a frame of the drag took ${each.toFixed(0)} ms of the page's work: ${(sum(spent.screen) / FRAMES).toFixed(0)} on the screen, ${(sum(spent.worker) / FRAMES).toFixed(0)} behind it`);
  assert.deepEqual(errors, []);
  await p.close();
});
