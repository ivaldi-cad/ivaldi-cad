// Step 2.18, row E48: an answer that arrives late lands on the wrong design. The modeller's answer for one size is held
// back while the size is changed again, the change is undone, another design is opened and a plate is started.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { chromium, type Browser } from "playwright";
import { SCHEMA, sketchTools as T } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-late-"));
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

/** A design file with one block, w x d x h inches, named. */
const block = (name: string, w: number, d: number, h: number) => {
  const s = T.rectangle(T.newSketch(`${name} sketch`, "top", [0, 0, 0]), [0, 0], [w, d]).sketch;
  Object.assign(s.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: w }, k7: { size: "l2", value: d } });
  return { name: `${name}.json`, mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Late", item: name,
    version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [s, { kind: "extrude", name, sketch: s.name, distance: h }] })) };
};

test("Part of E48: the modeller's answer for a size, held back while the size is changed again, the change is undone, another design is opened and a plate is started, is dropped: no old shape, no message, nothing written (the screen has no way to close a design; no other kind of answer tried)", async () => {
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  const errors: string[] = [], writes: string[] = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  p.on("request", (r) => {
    const { pathname } = new URL(r.url());
    if (r.method() !== "GET" && !["/api/timeline", "/api/solve", "/api/solids"].includes(pathname)) writes.push(`${r.method()} ${pathname}`);
  });
  let release = () => {}, ready = () => {};
  const released = new Promise<void>((resolve) => { release = resolve; });
  const held = new Promise<void>((resolve) => { ready = resolve; });
  try {
    // The page gives up on an old request; keep it open here, so its answer really does arrive late.
    await p.addInitScript(() => {
      const send = window.fetch.bind(window);
      window.fetch = (input, init) => input === "/api/solids" ? send(input, { ...init, signal: undefined }) : send(input, init);
    });
    await p.route("**/api/solids", async (route) => {
      if (route.request().postDataJSON().design.drawn.at(-1)?.distance !== 4) return route.continue();
      const response = await route.fetch();
      assert.equal((await response.json()).solids[0].volume.toFixed(2), "24.00"); // 2 x 3 x 4
      ready();
      await released;
      await route.fulfill({ response });
    });
    await p.goto(url);
    const solid = p.locator("[data-modelled]");
    await p.locator("input[type=file]").setInputFiles(block("First", 2, 3, 1.5));
    await solid.filter({ hasText: "First: 9.00 cu in" }).waitFor();
    await p.locator(".timeline").getByRole("button", { name: "Extrude: First", exact: true }).click();
    const dialog = p.getByRole("dialog", { name: "Extrude" }), distance = dialog.getByLabel("Distance");
    await distance.fill("4");
    await held;
    await distance.fill("3"); // the size again
    await dialog.getByRole("button", { name: "Cancel" }).click(); // and undone
    await dialog.waitFor({ state: "hidden" });
    await p.locator("input[type=file]").setInputFiles(block("Second", 4, 4, 2)); // another design
    await solid.filter({ hasText: "Second: 32.00 cu in" }).waitFor();
    await p.locator("[data-draw-plate]").click(); // a drawing started
    const name = p.getByLabel("Name", { exact: true });
    await name.waitFor();
    const screen = async () => ({ solids: await solid.allInnerTexts(), alerts: await p.getByRole("alert").allInnerTexts(), name: await name.inputValue() });
    const was = await screen();
    const delivered = p.waitForEvent("requestfinished", (r) => r.url().endsWith("/api/solids") && r.postDataJSON().design.drawn.at(-1)?.distance === 4);
    release();
    await delivered;
    await p.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    await p.waitForTimeout(500);
    assert.deepEqual(await screen(), was, "nothing on the screen changed");
    assert.equal(await solid.count(), 1);
    assert.match(was.solids[0]!, /Second: 32\.00 cu in/);
    assert.deepEqual(was.alerts, [], "no message");
    assert.equal(await dialog.isVisible(), false);
    assert.deepEqual([writes, errors], [[], []]);
  } finally { release(); await p.close(); }
});
