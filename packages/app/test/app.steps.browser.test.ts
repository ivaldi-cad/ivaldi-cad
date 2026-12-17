// WORKLIST D6: a design with a broken step opens; the timeline shows that step red with its reason, the step that waits on
// it, and a turned-off step struck through; the Checks list says so; the steps that build are still in the view.
import { test, before, after } from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { chromium, type Browser } from "playwright";
import { SCHEMA, sketchTools as T } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-app-steps-"));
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

test("broken, waiting and turned-off steps show on the timeline and in the checks; the rest still builds", async () => {
  const rail = { kind: "member", name: "Rail", stock: "tube 1x1 16ga", from: [0, 30, 10], to: [24, 30, 10] };
  const bad = { ...T.newSketch("Bad sketch", "front", [0, 0, 0]), points: { p1: [0, 0] }, items: { l1: { line: ["p1", "p9"] } } };
  const drawn = [bad, { kind: "plate", name: "Foot", stock: "sheet 11ga", sketch: "Bad sketch" }, { ...rail, name: "Spare", off: true }, rail];
  const f = path.join(data, "Broken steps.json");
  fs.writeFileSync(f, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Steps", item: "Steps", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn }));
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  await p.goto(url);
  await p.waitForSelector(".badge");
  await p.waitForFunction(() => /\d+ parts/.test(document.querySelector(".meta")?.textContent ?? ""));
  await p.locator("input[type=file]").setInputFiles(f);
  await p.waitForFunction(() => /Broken steps\.json/.test(document.querySelector("select[aria-label=Design] option:checked")?.textContent ?? ""));
  const chip = (name: string) => p.locator(`.timeline [data-step="${name}"]`);
  await p.locator('.timeline [data-step="Bad sketch"][data-state="broken"]').waitFor();
  assert.equal(await chip("Bad sketch").getAttribute("data-state"), "broken");
  assert.match((await chip("Bad sketch").getAttribute("title"))!, /p9/);
  assert.equal(await chip("Foot").getAttribute("data-state"), "waits");
  assert.match((await chip("Foot").getAttribute("title"))!, /waits on Bad sketch, which is broken/);
  assert.equal(await chip("Spare").getAttribute("data-state"), "off");
  assert.equal(await chip("Rail").getAttribute("data-state"), "built");
  assert.match((await p.locator(".meta").textContent())!, /^1 parts/);
  await p.getByRole("tab", { name: /Checks/ }).click();
  await p.getByText('Step "Bad sketch"').waitFor();
  await p.getByText('Step "Spare"').waitFor();
  await p.close();
});

test("roll back: the piece shows as it was after a step, later steps leave the view, and every step comes back", async () => {
  const rail = (name: string, y: number) => ({ kind: "member", name, stock: "tube 1x1 16ga", from: [0, y, 10], to: [24, y, 10] });
  const f = path.join(data, "Three rails.json");
  fs.writeFileSync(f, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Steps", item: "Rails", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [rail("Rail A", 10), rail("Rail B", 20), rail("Rail C", 30)] }));
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  await p.goto(url);
  await p.waitForSelector(".badge");
  await p.waitForFunction(() => /\d+ parts/.test(document.querySelector(".meta")?.textContent ?? ""));
  await p.locator("input[type=file]").setInputFiles(f);
  await p.waitForFunction(() => /^3 parts/.test(document.querySelector(".meta")?.textContent ?? ""));
  await p.getByLabel("Roll back to").selectOption({ label: "step 2: Rail B" });
  await p.waitForFunction(() => /^2 parts/.test(document.querySelector(".meta")?.textContent ?? ""));
  assert.match((await p.locator(".timeline .rolled-note").textContent())!, /saving keeps every step/);
  assert.equal(await p.locator('.timeline [data-step="Rail C"]').getAttribute("data-state"), "off");
  await p.getByLabel("Roll back to").selectOption({ label: "every step" });
  await p.waitForFunction(() => /^3 parts/.test(document.querySelector(".meta")?.textContent ?? ""));
  await p.close();
});

test("a saved flange version reopens on the timeline and makes its Shop flat pattern", async () => {
  const d = { schema: SCHEMA, customer: "Test", job: "Bends", item: "Flange Control", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [
    { kind: "plate", name: "Tray", stock: "sheet 16ga", plane: "top", at: [0, 0, 0.0598], w: 12, h: 6 },
    { kind: "flange", name: "Lip", plate: "Tray", edge: "bottom", height: 2, angle: 90, way: "up" },
  ] };
  fs.mkdirSync(path.join(data, "designs"), { recursive: true });
  fs.writeFileSync(path.join(data, "designs", "Flange Control.json"), JSON.stringify(d));
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  try {
    await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    await p.goto(url);
    await p.getByLabel("Design").selectOption({ label: "Test: Flange Control v1 (saved)" });
    const lip = p.locator('.timeline [data-step="Lip"][data-state="built"]');
    await lip.waitFor();
    assert.match((await lip.getAttribute("title"))!, /folded shape is unavailable/);
    await p.getByRole("button", { name: "Make shop files" }).click();
    const panel = p.getByRole("region", { name: "Shop files" });
    await panel.getByLabel("Your name").fill("Test");
    await panel.getByLabel("Why").fill("Test the developed blank");
    await panel.getByRole("button", { name: "Make them" }).click();
    await panel.getByText(/omits its 3D exports and drawing sets/).waitFor({ timeout: 120000 });
    assert.match((await panel.locator("pre").textContent())!, /Tray 12 x 7\.89\d+ - 16ga - QTY 1\.dxf/);
  } finally { await p.close(); }
});
