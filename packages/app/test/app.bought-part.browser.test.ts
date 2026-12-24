// PLAN.md step 2.4a: a part from a supplier's file on the page. It shows in 3D, nothing reads "every check passes" before the
// server has looked at it, it weighs what was typed or what its material gives, and it is a bought line, never one to make.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { chromium, type Browser, type Page } from "playwright";
import { initKernel } from "@gerarden-cad/brep";
import { SCHEMA } from "@gerarden-cad/core";
import { block, open as openBlock, stepBytes, type Bodies } from "../../brep/test/outside-files.ts";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-app-bought-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { start } = await import("../../server/src/server.ts");
const { fingerprint, keep } = await import("../../server/src/kept.ts");
const { buildApp } = await import("../build.mjs");

/** The step of a part from a file of these bodies, whose copy is kept. */
async function bought(bodies: Bodies, more: object) {
  const bytes = await stepBytes(bodies);
  keep(bytes, "step");
  return { kind: "bought", name: "Caster", file: { name: "caster.step", sha256: fingerprint(bytes) }, ...more };
}
let server: http.Server, browser: Browser, url = "";
before(async () => {
  await buildApp();
  await initKernel();
  const caster = [{ shape: block(0, 0, 0, 4, 2, 1) }], plate = { kind: "plate", name: "Plate", stock: "plate 1/4", plane: "top", at: [0, 2, 0.25], w: 4, h: 4 }; // 8 cu in, and 4 cu in of steel against its back
  const designs = {
    Alone: [await bought(caster, {})],
    Typed: [plate, await bought(caster, { weight: 2.5 })],
    Steel: [plate, await bought(caster, { material: "steel" })],
    Holed: [plate, await bought([{ shape: openBlock(block(0, 0, 0, 4, 2, 1), "solid") }], { material: "steel" })],
    Gone: [plate, { ...await bought(caster, { weight: 2.5 }), file: { name: "gone.step", sha256: "0".repeat(64) } }], // CAD: the letters in a fingerprint
  };
  fs.mkdirSync(path.join(data, "designs"));
  for (const [item, drawn] of Object.entries(designs)) {
    fs.writeFileSync(path.join(data, "designs", `${item}.json`), JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Bought", item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn }));
  }
  server = await start(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
});
after(async () => { await browser?.close(); server?.close(); fs.rmSync(data, { recursive: true, force: true }); });

const pick = (p: Page, item: string) => p.getByLabel("Design", { exact: true }).selectOption({ label: `Shop Stock: ${item} v1 (saved)` });
const badge = (p: Page, text: string) => p.locator(".badge", { hasText: new RegExp(`^${text}$`) }).waitFor();
const said = (p: Page, text: string) => p.locator("[data-modelled]").getByText(text).waitFor();
const tab = async (p: Page, name: RegExp) => { await p.getByRole("tab", { name }).click(); return (await p.locator("aside").innerText()).replace(/\s+/g, " "); };

test("a bought part shows in 3D alone in a design, is not called checked before it is, weighs as typed or by its material, and is one bought line; a bad or missing one says so", { timeout: 240000 }, async () => {
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  await p.goto(url);

  // The server holds its answer back: the part is not checked yet, whatever else passes.
  let go = () => {};
  const held = new Promise<void>((r) => { go = r; });
  await p.route("**/api/solids", async (r) => { await held; await r.continue(); });
  await pick(p, "Alone");
  await badge(p, "1 solid not checked yet");
  go();
  await badge(p, "every check passes");
  await p.unroute("**/api/solids");
  await said(p, "Caster: 8.00 cu in, weight not known");
  assert.match((await p.locator(".meta").textContent())!, /^1 parts, weight not known, 1 bought part not weighed, built in/);
  assert.match(await tab(p, /^Cut/), /Weight not known, 1 bought part not weighed \(Caster: weight not known\)\. Point at a line/);
  assert.equal(await p.locator(".view[data-shown], .view [data-shown]").first().getAttribute("data-shown"), "1", "it is in the 3D view");

  // As typed: 2.5 lb and the plate's 4 cu in of steel.
  await pick(p, "Typed");
  await said(p, "Caster: 8.00 cu in, 2.50 lb as typed");
  assert.match((await p.locator(".meta").textContent())!, /^2 parts, 3\.63 lb/);
  const cut = await tab(p, /^Cut/);
  assert.match(cut, /Hardware .*1 caster\.step, 2\.5 lb each .*Caster/);
  assert.doesNotMatch(cut, /Modelled solids|not weighed/, "listed once, to buy");
  assert.match(cut, /Weight: 3\.63 lb\./);
  await tab(p, /^Parts/);
  await p.locator("aside").getByRole("button", { name: "Caster", exact: true }).click();
  const part = (await p.locator("aside").innerText()).replace(/\s+/g, " ");
  assert.match(part, /Weight 2\.50 lb .*Checks Checked with the other parts\./);
  assert.doesNotMatch(part, /shop files/, "it never belongs in them");
  await p.getByRole("button", { name: "Make shop files" }).click();
  const shop = p.getByRole("region", { name: "Shop files" });
  await shop.waitFor();
  assert.doesNotMatch(await shop.innerText(), /not in the shop files yet/);
  await shop.getByRole("button", { name: "Close" }).click();

  // By its material: 12 cu in of steel in all. A surface that is not closed has no volume to trust, so no weight is guessed.
  await pick(p, "Steel");
  await said(p, "Caster: 8.00 cu in, 2.27 lb steel");
  assert.match((await p.locator(".meta").textContent())!, /^2 parts, 3\.40 lb/);
  await pick(p, "Holed");
  await badge(p, "1 solid not checked yet");
  await said(p, "weight not known: ");
  assert.match(await tab(p, /^Cut/), /Weight: 1\.13 lb for the parts that are weighed, 1 bought part not weighed \(Caster: weight not known: /);

  // Without its kept copy the part is named, the rest is there, and the timeline says what it waits for.
  await pick(p, "Gone");
  await badge(p, "1 solid not checked yet");
  const step = p.locator('.timeline [data-step="Caster"]', { hasText: "Bought: Caster (waiting for its file)" });
  await step.waitFor();
  assert.match((await step.getAttribute("title"))!, /the kept copy of "gone\.step" is not on this computer/);
  await p.close();
});
