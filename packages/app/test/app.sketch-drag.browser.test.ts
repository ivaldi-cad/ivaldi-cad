// Step 2.8j: a corner of a sketch dragged 1 inch goes 1 inch, in however many moves the mouse gets there. The drawing used to be
// fitted to the sketch again after every move, so the inches under the pointer changed and each move added to the last.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { chromium, type Browser } from "playwright";
import { SCHEMA, sketchTools as T } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-app-sketch-drag-"));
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

test("a sized sketch with no fixed point, its corner dragged 1 in right in one move, two and four: it lands 1 in away each time, under the pointer all the way, and the drawing is fitted again after", async () => {
  const s = T.rectangle(T.newSketch("Loose", "front", [0, 0, 0]), [0, 0], [6, 4]).sketch;
  Object.assign(s.locks ??= {}, { k6: { size: "l1", value: 6 }, k7: { size: "l2", value: 4 } });
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  await p.goto(url);
  await p.waitForSelector(".badge");
  await p.locator("input[type=file]").setInputFiles({ name: "Drag.json", mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Drag", item: "Drag", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [s] })) });
  await p.getByRole("tab", { name: /^Sketch/ }).click();
  const card = p.locator('[data-source-sketch="Loose"]'), corner = (id: string) => card.locator(`[data-point="${id}"]`);
  await card.getByText("can still move").waitFor();
  await corner("p1").scrollIntoViewIfNeeded();
  const middle = async (id: string) => { const b = (await corner(id).boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2] as const; };
  const inches = async () => Number(await corner("p1").getAttribute("data-x"));
  const drawn = () => p.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));

  const went: number[] = [], off: number[] = [];
  for (const moves of [1, 2, 4]) {
    const was = await inches(), [x, y] = await middle("p1"), inch = ((await middle("p2"))[0] - x) / 6;
    await p.mouse.move(x, y);
    await p.mouse.down();
    for (let k = 1; k <= moves; k++) {
      await Promise.all([p.waitForResponse((r) => r.url().endsWith("/api/solve")), p.mouse.move(x + (inch * k) / moves, y)]);
      await drawn();
      off.push(Math.abs((await middle("p1"))[0] - (x + (inch * k) / moves)));
    }
    await p.mouse.up();
    await drawn();
    went.push(Math.round(((await inches()) - was) * 100) / 100);
    const [now] = await middle("p1");
    assert.ok(Math.abs(now - x) < 1, `the drawing is fitted again: the corner is at ${now}, first at ${x}`);
  }
  assert.deepEqual(went, [1, 1, 1], "inches, in one move, two and four");
  assert.ok(Math.max(...off) < 1, `pixels from the pointer: ${off}`);
  await p.close();
});
