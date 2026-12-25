// PLAN.md steps 2.8a and 2.8c: Dave's exact steps from scratch. A solid is checked with the other parts; one with a step that is
// refused is said in the top bar, the Checks tab and the Shop panel, and nothing reads "every check passes" or shows green while there is one.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { chromium, type Browser, type Page } from "playwright";
import { SCHEMA, sketchTools as T } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-app-left-out-"));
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

async function open(): Promise<Page> {
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  await p.goto(url);
  return p;
}
const badge = (p: Page, text: string) => p.locator(".badge", { hasText: new RegExp(`^${text}$`) }).waitFor();

test("a plate and an extruded block from scratch, side by side: every check passes with the block in them, until it is rolled back", async () => {
  const p = await open();
  await p.locator("[data-new-scratch]").click();
  const form = p.getByRole("form", { name: "New design from scratch" });
  for (const [k, v] of [["Customer", "Shop Stock"], ["Job", "Solids"], ["Item", "Block Foot"]] as const) await form.getByLabel(k).fill(v);
  await form.getByRole("button", { name: "Start drawing" }).click();
  await p.locator(".sketch-view").waitFor();
  for (const k of ["Width", "Height"]) { const i = p.getByLabel(k, { exact: true }); await i.fill("4"); await i.press("Enter"); }
  await p.getByRole("button", { name: "Make it a part" }).click();
  await badge(p, "every check passes");
  assert.match((await p.locator(".badge").getAttribute("class"))!, /good/);
  await p.getByRole("region", { name: "Sketches" }).getByRole("button", { name: "New sketch" }).click();
  await p.locator("[data-extrude]").click();
  await p.getByLabel("Distance").fill("1");
  await p.locator("[data-modelled]").filter({ hasText: "Extrude 1: 24.00 cu in, 6.81 lb steel" }).waitFor();
  await p.locator("[data-solid-ok]").click();

  await badge(p, "every check passes");
  assert.match((await p.locator(".badge").getAttribute("class"))!, /good/);
  assert.match((await p.locator(".meta").textContent())!, /^2 parts, 7.35 lb/); // step 2.8b: the solid is a part, 6.81 lb and 0.54
  await p.getByRole("tab", { name: /^Checks/ }).click();
  const line = p.locator("aside").getByText("1 of 1 modelled solids are one closed, sound solid");
  await line.waitFor();

  // Rolled back to before the extrude, there is no solid to speak of.
  await p.getByLabel("Roll back to").selectOption({ label: "step 2: Sketch 1" });
  await badge(p, "every check passes");
  assert.equal(await line.count(), 0);
  await p.getByLabel("Roll back to").selectOption({ label: "every step" });
  await line.waitFor();
  await badge(p, "every check passes");
  await p.close();
});

test("a saved plate and block: a clash is named with how much they share, a touch passes, and the Shop panel names the block before the files are made and after", { timeout: 240000 }, async () => {
  const sketch = structuredClone(T.rectangle(T.newSketch("Sketch 1", "front", [0, 0, 0]), [0, 0], [6, 4]).sketch);
  Object.assign(sketch.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 6 }, k7: { size: "l2", value: 4 } });
  const drawn = [{ kind: "plate", name: "Plate", stock: "sheet 11ga", plane: "top", at: [6, 0, 0.1196], w: 4, h: 4 }, sketch, { kind: "extrude", name: "Extrude 1", sketch: "Sketch 1", distance: 1 }];
  fs.mkdirSync(path.join(data, "designs"), { recursive: true });
  const clash = [{ ...drawn[0], at: [5, 0, 0.1196] }, ...drawn.slice(1)]; // 1 x 1 x 0.1196 into the block
  fs.writeFileSync(path.join(data, "designs/Clash Foot.json"), JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Solids", item: "Clash Foot", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: clash }));
  fs.writeFileSync(path.join(data, "designs/Saved Foot.json"), JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Solids", item: "Saved Foot", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn }));
  const p = await open();
  await p.getByLabel("Design", { exact: true }).selectOption({ label: "Shop Stock: Clash Foot v1 (saved)" });
  await badge(p, "1 check failing");
  await p.getByRole("tab", { name: /^Checks/ }).click();
  await p.locator("aside").getByText("Extrude 1 x Plate 4 x 4 (they share 0.11960 in3)").waitFor();
  await p.getByLabel("Design", { exact: true }).selectOption({ label: "Shop Stock: Saved Foot v1 (saved)" });
  await badge(p, "every check passes"); // the plate lies against the block's side
  assert.match((await p.locator(".badge").getAttribute("class"))!, /good/);
  await p.getByRole("tab", { name: /^Checks/ }).click();
  await p.locator("aside").getByText("Every solid is sound").waitFor();
  assert.equal(await p.locator("aside").getByText("not in the checks yet").count(), 0);
  await p.getByRole("button", { name: "Make shop files" }).click();
  const panel = p.getByRole("region", { name: "Shop files" });
  await panel.getByText("1 solid is not in the views of the whole piece, the saw list, the cover picture or the customer's approval set yet: Extrude 1. The laser cuts a solid only when").waitFor();
  await panel.getByLabel("Your name").fill("Claude test");
  await panel.getByLabel("Why").fill("solids left out");
  await panel.getByRole("button", { name: "Make them" }).click();
  const made = panel.getByRole("region", { name: "Shop results" });
  await made.getByText("Saved Foot v1: 1 solid is not in the views of the whole piece, the saw list, the cover picture or the customer's approval set yet: Extrude 1.").waitFor({ timeout: 120000 });
  assert.match((await made.locator("pre").textContent())!, /Solids left out\.txt/);
  await p.close();
});

// The Tester's review of pull request 118: rolled back, the warning came from the drawn list, which takes every Combine to work.
test("a saved Join of two solids that do not touch: its part is not checked and says why, and the Shop panel names both before the files are made, rolled back too", async () => {
  const block = (sketchName: string, name: string, x: number) => {
    const sketch = structuredClone(T.rectangle(T.newSketch(sketchName, "front", [x, 0, 0]), [0, 0], [6, 4]).sketch);
    Object.assign(sketch.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 6 }, k7: { size: "l2", value: 4 } });
    return [sketch, { kind: "extrude", name, sketch: sketchName, distance: 1 }];
  };
  const plate = { kind: "plate", name: "Plate", stock: "sheet 11ga", plane: "top", at: [6, 0, 0.1196], w: 4, h: 4 }; // between the two, against both
  const drawn = [plate, ...block("Sketch 1", "Block", 0), ...block("Sketch 2", "Pad", 10), { kind: "combine", name: "Join", into: "Block", tool: "Pad", op: "join" }];
  fs.mkdirSync(path.join(data, "designs"), { recursive: true });
  fs.writeFileSync(path.join(data, "designs/Blocks Apart.json"), JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Solids", item: "Blocks Apart", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn }));
  const p = await open();
  await p.getByLabel("Design", { exact: true }).selectOption({ label: "Shop Stock: Blocks Apart v1 (saved)" });
  await badge(p, "1 check failing, 1 solid not checked yet"); // the Join that does not build is counted too (step S14)
  assert.match((await p.locator(".badge").getAttribute("class"))!, /bad/);
  assert.match((await p.locator(".badge").getAttribute("title"))!, /^Block: Join does not build: /);
  await p.getByRole("tab", { name: /^Checks/ }).click();
  await p.locator("aside").getByText(/1 solid is not in the checks yet: Block: Join does not build: /).waitFor();
  await p.getByRole("button", { name: "Make shop files" }).click();
  const both = p.getByRole("region", { name: "Shop files" }).getByText("2 solids are not in the views of the whole piece, the saw list, the cover picture or the customer's approval set yet: Block, Pad.");
  await both.waitFor();
  await p.getByLabel("Roll back to").selectOption({ label: "step 1: Plate" });
  await badge(p, "every check passes");
  await both.waitFor();
  await p.close();
});
