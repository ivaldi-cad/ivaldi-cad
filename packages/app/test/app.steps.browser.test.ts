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

test("move a step earlier or later, turn it off and on; a plate cannot go above its sketch, and the move counts as an unsaved change", async () => {
  const rail = (name: string, y: number) => ({ kind: "member", name, stock: "tube 1x1 16ga", from: [0, y, 10], to: [24, y, 10] });
  const sk = T.rectangle(T.newSketch("Sketch 1", "front", [0, 0, 0]), [0, 0], [6, 4]).sketch;
  const f = path.join(data, "Movable steps.json");
  fs.writeFileSync(f, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Steps", item: "Move", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [rail("Rail A", 10), sk, { kind: "plate", name: "Base", stock: "sheet 11ga", sketch: "Sketch 1" }] }));
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  await p.goto(url);
  await p.waitForSelector(".badge");
  await p.waitForFunction(() => /\d+ parts/.test(document.querySelector(".meta")?.textContent ?? ""));
  await p.locator("input[type=file]").setInputFiles(f);
  await p.waitForFunction(() => /^2 parts/.test(document.querySelector(".meta")?.textContent ?? ""));
  const order = () => p.locator(".timeline [data-step]").evaluateAll((els) => els.map((e) => e.getAttribute("data-step")));
  await p.getByLabel("Step to change").selectOption("Base");
  await p.getByRole("button", { name: "Move earlier" }).click();
  await p.getByText(/Base is made from Sketch 1, so it stays after Sketch 1/).waitFor();
  assert.deepEqual(await order(), ["Rail A", "Sketch 1", "Base"]);
  await p.getByLabel("Step to change").selectOption("Rail A");
  await p.getByRole("button", { name: "Move later" }).click();
  await p.waitForFunction(() => document.querySelector(".timeline [data-step]")?.getAttribute("data-step") === "Sketch 1");
  assert.deepEqual(await order(), ["Sketch 1", "Rail A", "Base"]);
  await p.getByRole("button", { name: "Turn off or on" }).click();
  await p.waitForFunction(() => /^1 parts/.test(document.querySelector(".meta")?.textContent ?? ""));
  assert.equal(await p.locator('.timeline [data-step="Rail A"]').getAttribute("data-state"), "off");
  await p.getByRole("button", { name: "Turn off or on" }).click();
  await p.waitForFunction(() => /^2 parts/.test(document.querySelector(".meta")?.textContent ?? ""));
  assert.ok(await p.getByText(/unsaved change/).count() > 0, "the move is an unsaved change");
  await p.close();
});

test("a new step goes in at the marker when the timeline is rolled back", async () => {
  const rail = (name: string, y: number) => ({ kind: "member", name, stock: "tube 1x1 16ga", from: [0, y, 10], to: [24, y, 10] });
  const f = path.join(data, "Insert at marker.json");
  fs.writeFileSync(f, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Steps", item: "Insert", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [rail("Rail A", 10), rail("Rail B", 20)] }));
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  await p.goto(url);
  await p.waitForSelector(".badge");
  await p.waitForFunction(() => /\d+ parts/.test(document.querySelector(".meta")?.textContent ?? ""));
  await p.locator("input[type=file]").setInputFiles(f);
  await p.waitForFunction(() => /^2 parts/.test(document.querySelector(".meta")?.textContent ?? ""));
  await p.getByLabel("Roll back to").selectOption({ label: "step 1: Rail A" });
  await p.waitForFunction(() => /^1 parts/.test(document.querySelector(".meta")?.textContent ?? ""));
  await p.locator("[data-draw-member]").click();
  const type = async (label: string, text: string) => { const i = p.getByLabel(label, { exact: true }); await i.fill(text); await i.press("Enter"); };
  await type("Name", "Middle Rail");
  await p.getByLabel("Material").selectOption("tube 1x1 16ga");
  for (const [k, v] of [["From X", "0"], ["From Y", "15"], ["From Z", "10"], ["To X", "24"], ["To Y", "15"], ["To Z", "10"]]) await type(k!, v!);
  await p.locator(".sketch.members").getByRole("button", { name: "Make it a part" }).click();
  await p.waitForFunction(() => /^3 parts/.test(document.querySelector(".meta")?.textContent ?? ""));
  assert.deepEqual(await p.locator(".timeline [data-step]").evaluateAll((els) => els.map((e) => e.getAttribute("data-step"))), ["Rail A", "Middle Rail", "Rail B"]);
  await p.close();
});

test("the step buttons also roll back to a step and take one out", async () => {
  const rail = (name: string, y: number) => ({ kind: "member", name, stock: "tube 1x1 16ga", from: [0, y, 10], to: [24, y, 10] });
  const f = path.join(data, "Step buttons.json");
  fs.writeFileSync(f, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Steps", item: "Buttons", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [rail("Rail A", 10), rail("Rail B", 20), rail("Rail C", 30)] }));
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  await p.goto(url);
  await p.waitForSelector(".badge");
  await p.waitForFunction(() => /\d+ parts/.test(document.querySelector(".meta")?.textContent ?? ""));
  await p.locator("input[type=file]").setInputFiles(f);
  await p.waitForFunction(() => /^3 parts/.test(document.querySelector(".meta")?.textContent ?? ""));
  await p.getByLabel("Step to change").selectOption("Rail B");
  await p.getByRole("button", { name: "Roll back to here" }).click();
  await p.waitForFunction(() => /^2 parts/.test(document.querySelector(".meta")?.textContent ?? ""));
  await p.getByLabel("Roll back to").selectOption({ label: "every step" });
  await p.getByRole("button", { name: "Take out" }).click();
  await p.waitForFunction(() => /^2 parts/.test(document.querySelector(".meta")?.textContent ?? ""));
  assert.deepEqual(await p.locator(".timeline [data-step]").evaluateAll((els) => els.map((e) => e.getAttribute("data-step"))), ["Rail A", "Rail C"]);
  await p.close();
});
