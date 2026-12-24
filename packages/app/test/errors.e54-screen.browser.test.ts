// Step 2.18, row E54: a window moved between a 100 and a 150 percent screen stays sharp.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { chromium, type Browser } from "playwright";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-screen-"));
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

test("E54: a window moved from a 100 to a 150 percent screen while open draws the view sharp", async () => {
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  await p.goto(url);
  await p.waitForSelector(".meta");
  const cdp = await p.context().newCDPSession(p);
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1000, height: 700, deviceScaleFactor: 1.5, mobile: false });
  await p.waitForTimeout(1500);
  const at = await p.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>(".view canvas")!;
    return { drawn: c.width, shown: c.getBoundingClientRect().width, ratio: window.devicePixelRatio };
  });
  assert.equal(at.ratio, 1.5);
  assert.ok(Math.abs(at.drawn - at.shown * 1.5) <= 2, `the picture is ${at.drawn} dots wide for ${Math.round(at.shown * 1.5)} on the screen`);
  await p.close();
});
