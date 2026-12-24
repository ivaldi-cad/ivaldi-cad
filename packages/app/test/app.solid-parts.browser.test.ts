// Step 2.8b: Dave's exact steps of 24 Dec 2026. A plate and an extruded block are 2 parts and 7.35 lb; the block takes a
// material; hidden, in one group with a plate, saved and opened again, the weights stay the same.
import { fault } from "../../server/test/solid-faults.ts";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { chromium, type Browser, type Page } from "playwright";
import { SCHEMA, sketchTools as T } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-app-solid-parts-"));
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
const meta = (p: Page, starts: string) => p.waitForFunction((t) => document.querySelector(".meta")?.textContent?.startsWith(t), starts);
const tab = (p: Page, name: string) => p.getByRole("tab", { name, exact: true }).click();

/** A plate and a 6 x 1 x 4 steel block, drawn from scratch and not saved. */
async function plateAndBlock(p: Page, item: string) {
  await p.locator("[data-new-scratch]").click();
  const form = p.getByRole("form", { name: "New design from scratch" });
  for (const [k, v] of [["Customer", "Shop Stock"], ["Job", "Solids"], ["Item", item]] as const) await form.getByLabel(k).fill(v);
  await form.getByRole("button", { name: "Start drawing" }).click();
  await p.locator(".sketch-view").waitFor();
  for (const k of ["Width", "Height"]) { const i = p.getByLabel(k, { exact: true }); await i.fill("4"); await i.press("Enter"); }
  await p.getByRole("button", { name: "Make it a part" }).click();
  await meta(p, "1 parts, 0.5 lb");
  await p.getByRole("region", { name: "Sketches" }).getByRole("button", { name: "New sketch" }).click();
  await p.locator("[data-extrude]").click();
  await p.getByLabel("Distance").fill("1"); // the new sketch is 6 x 4, so the block is 24 cu in
  await p.locator("[data-modelled]").filter({ hasText: "Extrude 1: 24.00 cu in, 6.81 lb steel" }).waitFor();
  await p.locator("[data-solid-ok]").click();
}

test("a plate and a block from scratch are 2 parts and 7.35 lb, in the tree, the cut list and the part's own panel", async () => {
  const p = await open();
  await plateAndBlock(p, "Block Foot");
  await meta(p, "2 parts, 7.35 lb, built");
  await p.locator(".badge", { hasText: /^every check passes$/ }).waitFor(); // the block lies against the plate, and is checked (2.8c)

  await tab(p, "Cut list");
  await p.getByRole("table", { name: /Modelled solids \(not in the shop files yet\)/ }).getByRole("row", { name: /Extrude 1 6 x 1 x 4 steel 6\.81 lb machined from a block/ }).waitFor();
  await p.getByText("Weight: 7.35 lb. Point at a line").waitFor();
  await tab(p, "Parts");
  await p.locator("aside").getByRole("button", { name: "Extrude 1" }).click();
  await p.locator("[data-solid-weight]", { hasText: /^6\.81 lb$/ }).waitFor();

  await p.getByLabel("Material").selectOption("aluminum");
  await p.locator("[data-solid-weight]", { hasText: /^2\.34 lb$/ }).waitFor(); // 24 x 0.0975
  await meta(p, "2 parts, 2.88 lb");
  await p.getByLabel("Material").selectOption("brass");
  await p.locator("[data-solid-weight]", { hasText: "Not known: no known density for brass" }).waitFor();
  await meta(p, "2 parts, 0.54 lb for the parts that are weighed, 1 solid not weighed");
  await p.close();
});

test("a block in one group with a plate: hidden it still counts and the bar says so; its material is saved and opens again", async () => {
  const sketch = structuredClone(T.rectangle(T.newSketch("S", "top", [0, 0, 0]), [0, 0], [4, 3]).sketch);
  Object.assign(sketch.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 4 }, k7: { size: "l2", value: 3 } });
  const drawn = [{ kind: "plate", name: "Plate", stock: "sheet 11ga", plane: "top", at: [20, 0, 0.1196], w: 4, h: 4, assembly: "Modelled" }, sketch, { kind: "extrude", name: "Block", sketch: "S", distance: 2 }];
  fs.mkdirSync(path.join(data, "designs"), { recursive: true });
  fs.writeFileSync(path.join(data, "designs/Group Foot v1.json"), JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Solids", item: "Group Foot", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn }));
  let p = await open();
  const pick = (v: string) => p.getByLabel("Design", { exact: true }).selectOption({ label: `Shop Stock: Group Foot ${v} (saved)` });
  await pick("v1");
  await meta(p, "2 parts, 7.35 lb");
  const tree = p.getByRole("tree", { name: "Parts tree" });
  assert.equal(await tree.locator(".assembly").count(), 1);
  assert.equal(await tree.locator(".count").textContent(), "2");
  await tree.getByRole("button", { name: "Open Modelled" }).click();
  await tree.getByRole("button", { name: "Visible: Block" }).click();
  await meta(p, "2 parts, 7.35 lb, 1 hidden but counted");
  await tree.getByRole("button", { name: "Visible: Modelled" }).click();
  await meta(p, "2 parts, 7.35 lb, 2 hidden but counted");
  await tree.getByRole("button", { name: "Block", exact: true }).click();
  await p.getByLabel("Material").selectOption("aluminum");
  await meta(p, "2 parts, 2.88 lb, 2 hidden but counted");

  await tab(p, "Sketch (1)");
  await p.getByLabel("Your name").fill("Claude test");
  await p.getByLabel("Why").fill("aluminum block");
  await p.getByRole("button", { name: /^Save as/ }).click();
  await p.waitForFunction(() => [...document.querySelectorAll("select[aria-label=Design] option")].some((o) => /Group Foot v2/.test(o.textContent!)));
  await p.close();
  p = await open();
  await pick("v2");
  await meta(p, "2 parts, 2.88 lb, built");
  await pick("v1");
  await meta(p, "2 parts, 7.35 lb, built");
  await p.close();
});

test("two blocks that do not touch, a failed Join: a material the Join refuses is said, and the picker goes back to steel", async () => {
  const sized = (name: string, x: number) => {
    const { sketch } = structuredClone(T.rectangle(T.newSketch(name, "top", [x, 0, 0]), [0, 0], [4, 3]));
    Object.assign(sketch.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 4 }, k7: { size: "l2", value: 3 } });
    return sketch;
  };
  const drawn = [sized("S", 0), sized("S2", 40), { kind: "extrude", name: "Block", sketch: "S", distance: 2 }, { kind: "extrude", name: "Pad", sketch: "S2", distance: 2 }, { kind: "combine", name: "Join", into: "Block", tool: "Pad", op: "join" }];
  fs.mkdirSync(path.join(data, "designs"), { recursive: true });
  fs.writeFileSync(path.join(data, "designs/Apart Foot v1.json"), JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Solids", item: "Apart Foot", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn }));
  const p = await open(), thrown: string[] = [];
  p.on("pageerror", (e) => thrown.push(e.message));
  await p.getByLabel("Design", { exact: true }).selectOption({ label: "Shop Stock: Apart Foot v1 (saved)" });
  await meta(p, "2 parts, 13.61 lb"); // twice 6.81
  await tab(p, "Parts");
  await p.locator("aside").getByRole("button", { name: "Pad", exact: true }).click();
  await p.getByLabel("Material").selectOption("aluminum");
  await p.getByText('"Join" joins "Block", which is steel, and "Pad", which is aluminum.').first().waitFor();
  assert.equal(await p.getByLabel("Material").inputValue(), "steel");
  await p.locator("[data-solid-weight]", { hasText: /^6\.81 lb$/ }).waitFor();
  assert.deepEqual(thrown, []);
  await p.close();
});

test("an answer that names no solid, for a design with one: the block stays, not weighed and not checked, until it is named", async () => {
  const p = await open();
  let body: string | undefined = JSON.stringify({ ok: true, solids: [] });
  await p.route("**/api/solids", (r) => (body === undefined ? r.continue() : r.fulfill({ contentType: "application/json", body })));
  const pick = (v: string) => p.getByLabel("Design", { exact: true }).selectOption({ label: `Shop Stock: Group Foot ${v} (saved)` });
  const blockStays = async (v: string) => {
    const answered = p.waitForResponse("**/api/solids");
    await pick(v);
    await answered;
    await p.waitForTimeout(300); // the answer is taken in after it comes; before it, the same words show
    assert.match((await p.locator(".meta").textContent())!, /^2 parts, 0\.54 lb for the parts that are weighed, 1 solid not weighed/);
    assert.equal(await p.locator(".badge").textContent(), "1 solid not checked yet");
  };
  await blockStays("v1");
  body = JSON.stringify({ ok: true });
  await blockStays("v2");
  body = undefined;
  await pick("v1");
  await meta(p, "2 parts, 7.35 lb");
  await p.close();
});

test("a good answer with an empty checks list, or one that lost a solid: the screen names what is not checked, never every check passes", async () => {
  const sized = (name: string, x: number) => {
    const { sketch } = structuredClone(T.rectangle(T.newSketch(`${name} end`, "top", [x, 0, 0]), [0, 0], [1, 1]));
    Object.assign(sketch.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 1 }, k7: { size: "l2", value: 1 } });
    return [sketch, { kind: "extrude", name, sketch: sketch.name, distance: 1, way: "toward" }]; // they stand on the floor
  };
  const save = (item: string) => fs.writeFileSync(path.join(data, `designs/${item} v1.json`), JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Solids", item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [...sized("Left", 0), ...sized("Right", 1)] }));
  fs.mkdirSync(path.join(data, "designs"), { recursive: true });
  for (const item of ["Cubes", "Cubes again"]) save(item);
  const p = await open();
  const badge = async (item: string, want: string) => {
    const answered = p.waitForResponse((r) => r.url().endsWith("/api/solids") && r.status() === 200); // not a server still busy with the design before
    await p.getByLabel("Design", { exact: true }).selectOption({ label: `Shop Stock: ${item} v1 (saved)` });
    await answered;
    await p.waitForTimeout(300); // the answer is taken in after it comes; before it, the solids read as not checked too
    if (want === "every check passes") await p.locator(".badge", { hasText: /^every check passes$/ }).waitFor();
    assert.equal(await p.locator(".badge").textContent(), want);
    assert.equal(/good/.test((await p.locator(".badge").getAttribute("class"))!), want === "every check passes");
  };
  await badge("Cubes", "every check passes");
  // The model is good, and the rows are not there.
  await p.route("**/api/solids", async (r) => { const a = await (await r.fetch()).json(); assert.equal(a.solids.length, 2); await r.fulfill({ json: { ...a, checks: [] } }); });
  await badge("Cubes again", "2 solids not checked yet");
  await p.unroute("**/api/solids");
  // The modeller's own answer comes back without one of them, then with none.
  try {
    fault.replay = (r) => { r.delete("Right"); return r; };
    await badge("Cubes", "1 solid not checked yet");
    assert.match((await p.locator(".badge").getAttribute("title"))!, /^Right: the solid modeller has not looked at it/);
    fault.replay = () => new Map();
    await badge("Cubes again", "2 solids not checked yet");
  } finally { fault.replay = undefined; }
  await badge("Cubes", "every check passes");
  await p.close();
});

test("a hole that misses its block: the block is named with the reason, and not counted or weighed", async () => {
  const s = T.rectangle(T.newSketch("S", "top", [0, 0, 0]), [0, 0], [4, 3]).sketch;
  Object.assign(s.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 4 }, k7: { size: "l2", value: 3 } });
  const centre = { ...T.circle(T.newSketch("H", "top", [0, 0, 0]), [30, 1], [30.25, 1]).sketch, locks: { k1: { fixed: "p1" }, k2: { size: "o1", value: 0.5 } } };
  const drawn = [{ kind: "plate", name: "Plate", stock: "sheet 11ga", plane: "top", at: [20, 0, 0.1196], w: 4, h: 4 }, s, { kind: "extrude", name: "Block", sketch: "S", distance: 2 }, centre, { kind: "hole", name: "Drill", sketch: "H", into: "Block", depth: "through" }];
  fs.writeFileSync(path.join(data, "designs/Missed Foot v1.json"), JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Solids", item: "Missed Foot", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn }));
  const p = await open();
  await p.getByLabel("Design", { exact: true }).selectOption({ label: "Shop Stock: Missed Foot v1 (saved)" });
  await meta(p, "1 parts, 0.54 lb for the parts that are weighed, 1 solid not weighed");
  await p.locator(".badge", { hasText: /^1 solid not checked yet$/ }).waitFor();
  await p.locator("[data-modelled]").filter({ hasText: /not weighed: Drill does not build: / }).waitFor();
  await tab(p, "Cut list");
  await p.getByRole("row", { name: /Block steel Drill does not build: / }).waitFor();
  await p.close();
});

// A save changes no byte of what the modeller was asked, so it is not asked again: what it was asked, and answered, has to go along.
const hold = () => { let go = () => {}; const gate = new Promise<void>((r) => { go = r; }); return { gate, go: () => go() }; };
const step = (p: Page, state = "") => p.locator(`.timeline [data-step="Extrude 1"]${state && `[data-state="${state}"]`}`);
const passes = (p: Page) => p.locator(".badge", { hasText: /^every check passes$/ }).waitFor();
async function lock(p: Page, kind: string, on: string, value = "") {
  await p.getByRole("tab", { name: /^Sketch/ }).click();
  const sketch = p.getByRole("region", { name: "Sketches" });
  await sketch.getByLabel("Lock kind").selectOption(kind);
  await sketch.getByLabel("Lock on").fill(on);
  await sketch.getByLabel("Lock value").fill(value);
  await sketch.getByRole("button", { name: "Add lock" }).click();
}
/** The plate and the block, its sketch fully sized as a save asks, built and checked. */
async function sizedBlock(p: Page, item: string) {
  await plateAndBlock(p, item);
  await lock(p, "fixed", "p1");
  await lock(p, "size", "l2", "4");
  await lock(p, "size", "l1", "6");
  await p.getByRole("region", { name: "Sketches" }).getByText("Fully sized").waitFor();
  await meta(p, "2 parts, 7.35 lb, built");
  await step(p, "built").waitFor();
  await passes(p);
}
/** Everything the page says of the block. */
async function said(p: Page) {
  const all = [await step(p).getAttribute("data-state"), await step(p).getAttribute("title"), await p.locator(".badge").textContent()];
  for (const name of [/^Cut list/, /^Checks/]) { await p.getByRole("tab", { name }).click(); all.push(await p.locator("aside table").last().innerText(), await p.locator("aside").getByText(/^Weight|not checked|not in the checks/).allInnerTexts().then((t) => t.join())); }
  return all;
}
async function save(p: Page) {
  await p.getByRole("tab", { name: /^Parameters/ }).click();
  await p.getByLabel("Your name").fill("QA");
  await p.getByLabel("Why").fill("Saved as drawn");
  await p.getByRole("button", { name: "Save as v1" }).click();
}
test("a save: the timeline, the weight, the cut list and the checks read as before it", async () => {
  const p = await open();
  await sizedBlock(p, "Saved Block");
  const before = await said(p);
  await save(p);
  await p.locator(".saved", { hasText: "Saved v1" }).waitFor();
  await meta(p, "2 parts, 7.35 lb, built");
  assert.deepEqual(await said(p), before);
  await p.close();
});

for (const [when, item] of [["while the save is on its way", "Quick Block"], ["after the save", "Late Block"]] as const) {
  test(`a save before the modeller has answered: its answer counts for the saved version when it comes ${when}`, async () => {
    const p = await open(), answer = hold(), saving = hold();
    await sizedBlock(p, item);
    await p.route("**/api/solids", async (r) => { const a = await r.fetch(); await answer.gate; await r.fulfill({ response: a }).catch(() => {}); }); // one the page gave up on has nobody to go to
    await p.route("**/api/save", async (r) => { await saving.gate; await r.continue(); });
    await tab(p, "Parts");
    await p.locator("aside").getByRole("button", { name: "Extrude 1" }).click();
    await p.getByLabel("Material").selectOption("aluminum");
    await step(p, "pending").waitFor();
    await save(p);
    if (when === "after the save") {
      saving.go();
      await p.locator(".saved", { hasText: "Saved v1" }).waitFor();
      assert.equal(await step(p).getAttribute("data-state"), "pending", "saved, and not answered yet");
      answer.go();
    } else {
      answer.go();
      await step(p, "built").waitFor();
      saving.go();
      await p.locator(".saved", { hasText: "Saved v1" }).waitFor();
    }
    await step(p, "built").waitFor();
    await meta(p, "2 parts, 2.88 lb, built");
    await passes(p);
    await p.close();
  });
}

test("a size changed while the save is on its way: an answer for the size before it is never taken for the new one", async () => {
  const p = await open(), answer = hold(), saving = hold();
  await sizedBlock(p, "Changed Block");
  await p.route("**/api/save", async (r) => { await saving.gate; await r.continue(); });
  await save(p);
  await p.route("**/api/solids", async (r) => { const a = await r.fetch(); await answer.gate; await r.fulfill({ response: a }).catch(() => {}); }); // one the page gave up on has nobody to go to
  await p.getByRole("tab", { name: /^Sketch/ }).click();
  await p.getByRole("region", { name: "Sketches" }).getByRole("listitem").filter({ hasText: "l2 is 4" }).getByRole("button", { name: /Remove lock/ }).click();
  await lock(p, "size", "l2", "5");
  await step(p, "pending").waitFor();
  saving.go();
  await p.getByText("Saved as v1. Newer unsaved changes are still on the source design.").waitFor();
  assert.equal(await step(p).getAttribute("data-state"), "pending", "the old answer is not the new size's");
  await p.locator(".badge", { hasText: /^1 solid not checked yet$/ }).waitFor();
  answer.go();
  await step(p, "built").waitFor();
  await meta(p, "2 parts, 9.05 lb, built"); // 6 x 1 x 5 of steel, and the plate
  await passes(p);
  await p.close();
});
