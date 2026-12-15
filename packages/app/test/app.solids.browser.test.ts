// WORKLIST C1 slices 2 and 3: the Extrude button on the toolbar. A 2 x 3 sketch pushed 1.5 in is 9 cubic inches, which
// weighs 9 x 0.2836 = 2.55 lb in steel. The solid is in the 3D view while the dialog is open (the preview), stays after OK,
// is a step on the timeline, goes out of the view when the timeline is rolled back before it, and saves in the design file.
import { test, before, after } from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { chromium, type Browser, type Page } from "playwright";
import { SCHEMA, sketchTools as T } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-app-solids-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const server_ = await import("../../server/src/server.ts");
const { start } = server_;
const { buildApp } = await import("../build.mjs");

let server: http.Server, browser: Browser, url = "";
before(async () => {
  await buildApp();
  server = await start(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
});
after(async () => { await browser?.close(); server?.close(); fs.rmSync(data, { recursive: true, force: true }); });

const shown = (p: Page) => p.locator(".view").getAttribute("data-shown").then(Number);

test("extrude a sketch: preview, OK, the step on the timeline, roll back, and save", async () => {
  const sk = structuredClone(T.rectangle(T.newSketch("S1", "front", [0, 0, 0]), [0, 0], [2, 3]).sketch);
  // Saved only when fully sized (a loose sketch never reaches the shop): pin the corner and size both sides.
  Object.assign(sk.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 2 }, k7: { size: "l2", value: 3 } });
  const f = path.join(data, "Foot.json");
  fs.writeFileSync(f, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Solids", item: "Foot", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [sk] }));
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  await p.goto(url);
  await p.waitForSelector(".badge");
  await p.waitForFunction(() => /\d+ parts/.test(document.querySelector(".meta")?.textContent ?? ""));
  await p.locator("input[type=file]").setInputFiles(f);
  await p.waitForFunction(() => /Foot\.json/.test(document.querySelector("select[aria-label=Design] option:checked")?.textContent ?? ""));
  await p.waitForFunction(() => /^0 parts/.test(document.querySelector(".meta")?.textContent ?? ""));
  await p.waitForFunction(() => document.querySelector(".view")?.getAttribute("data-shown") === "0");

  await p.locator("[data-extrude]").click();
  await p.getByLabel("Distance").fill("1.5");
  await p.locator("[data-modelled]").waitFor();
  assert.match((await p.locator("[data-modelled]").textContent())!, /Extrude 1: 9\.00 cu in, 2\.55 lb steel/);
  assert.equal(await shown(p), 1); // the preview is in the view before OK
  await p.getByLabel("Distance").fill("0");
  await p.getByText("more than 0").waitFor();
  await p.getByLabel("Distance").fill("1.5");
  await p.locator("[data-solid-ok]").click();
  await p.locator('.timeline [data-step="Extrude 1"][data-state="built"]').waitFor();
  await p.waitForFunction(() => document.querySelector(".view")?.getAttribute("data-shown") === "1"); // the timeline settles (its marker resets on an edit) before it is rolled back
  await p.getByText("1 unsaved change").waitFor();

  await p.getByLabel("Roll back to").selectOption({ label: "step 1: S1" });
  await p.waitForFunction(() => document.querySelector(".view")?.getAttribute("data-shown") === "0");
  await p.getByLabel("Roll back to").selectOption({ label: "every step" });
  await p.waitForFunction(() => document.querySelector(".view")?.getAttribute("data-shown") === "1");

  await p.getByText("1 unsaved change").waitFor(); // the extrude counts as a change, so Save writes it
  await p.getByRole("tab", { name: /Sketch/ }).click();
  await p.getByLabel("Your name").fill("Claude test");
  await p.getByLabel("Why").fill("a foot");
  await p.getByRole("button", { name: /^Save as/ }).click();
  await p.locator(".saved, [role=alert]").first().waitFor();
  assert.match((await p.locator(".saved, [role=alert]").first().textContent())!, /Saved/);
  const saved = (server_.designs() as { saved?: string; design: { drawn?: unknown[] } }[]).find((d) => d.saved && JSON.stringify(d.design.drawn ?? []).includes('"Extrude 1"'));
  assert.ok(saved, "the extrude step is in a saved design file");
  await p.close();
});

test("revolve a sketch about its y axis: a 2 x 3 rectangle 1 in out makes a ring of 24 pi cubic inches", async () => {
  const sk = structuredClone(T.rectangle(T.newSketch("S1", "front", [0, 0, 0]), [1, 0], [3, 3]).sketch);
  Object.assign(sk.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 2 }, k7: { size: "l2", value: 3 } });
  const f = path.join(data, "Ring.json");
  fs.writeFileSync(f, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Solids", item: "Ring", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [sk] }));
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  await p.goto(url);
  await p.waitForSelector(".badge");
  await p.waitForFunction(() => /\d+ parts/.test(document.querySelector(".meta")?.textContent ?? ""));
  await p.locator("input[type=file]").setInputFiles(f);
  await p.waitForFunction(() => /^0 parts/.test(document.querySelector(".meta")?.textContent ?? "") && document.querySelector(".view")?.getAttribute("data-shown") === "0");
  await p.locator("[data-revolve]").click();
  await p.locator("[data-modelled]").waitFor();
  assert.match((await p.locator("[data-modelled]").textContent())!, /Revolve 1: 75\.40 cu in, 21\.38 lb steel/); // 24 pi x 0.2836
  await p.getByLabel("Angle").fill("400");
  await p.getByText("at most 360").waitFor();
  await p.getByLabel("Angle").fill("180");
  await p.waitForFunction(() => /37\.70 cu in/.test(document.querySelector("[data-modelled]")?.textContent ?? ""));
  await p.locator("[data-solid-ok]").click();
  await p.locator('.timeline [data-step="Revolve 1"][data-state="built"]').waitFor();
  await p.close();
});

test("drill a 1 in hole through a 4 x 4 x 1 plate: 16 - pi/4 = 15.21 cubic inches", async () => {
  const plate = T.rectangle(T.newSketch("S1", "front", [0, 0, 0]), [0, 0], [4, 4]).sketch;
  const dot = T.circle(T.newSketch("S2", "front", [0, 0, 0]), [2, 2], [2.5, 2]).sketch;
  const f = path.join(data, "Drilled.json");
  fs.writeFileSync(f, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Solids", item: "Drilled", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [plate, dot, { kind: "extrude", name: "Plate", sketch: "S1", distance: 1 }] }));
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  await p.goto(url);
  await p.waitForSelector(".badge");
  await p.waitForFunction(() => /\d+ parts/.test(document.querySelector(".meta")?.textContent ?? ""));
  await p.locator("input[type=file]").setInputFiles(f);
  await p.waitForFunction(() => /Plate: 16\.00 cu in/.test(document.querySelector("[data-modelled]")?.textContent ?? ""));
  await p.locator("[data-hole]").click();
  await p.waitForFunction(() => /Plate: 15\.21 cu in, 4\.31 lb steel/.test(document.querySelector("[data-modelled]")?.textContent ?? ""));
  await p.getByLabel("Depth").fill("0");
  await p.getByText("or through").waitFor();
  await p.getByLabel("Depth").fill("through");
  await p.locator("[data-solid-ok]").click();
  await p.locator('.timeline [data-step="Hole 1"][data-state="built"]').waitFor();
  await p.close();
});
