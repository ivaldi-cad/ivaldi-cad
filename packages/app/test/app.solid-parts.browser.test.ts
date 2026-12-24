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

test("a plate and a block from scratch are 2 parts and 7.35 lb, in the tree, the cut list and the part's own panel", async () => {
  const p = await open();
  await p.locator("[data-new-scratch]").click();
  const form = p.getByRole("form", { name: "New design from scratch" });
  for (const [k, v] of [["Customer", "Shop Stock"], ["Job", "Solids"], ["Item", "Block Foot"]] as const) await form.getByLabel(k).fill(v);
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
  await meta(p, "2 parts, 7.35 lb, built");
  await p.locator(".badge", { hasText: /^every check passes$/ }).waitFor(); // the block lies against the plate, and is checked (2.8c)

  await tab(p, "Cut list");
  await p.getByRole("table", { name: /Modelled solids \(not in the shop files yet\)/ }).getByRole("row", { name: /Extrude 1 6 x 1 x 4 steel 6\.81 lb machined from a block/ }).waitFor();
  await p.getByText("Weight 7.35 lb. Point at a line").waitFor();
  await tab(p, "Parts");
  await p.locator("aside").getByRole("button", { name: "Extrude 1" }).click();
  await p.locator("[data-solid-weight]", { hasText: /^6\.81 lb$/ }).waitFor();

  await p.getByLabel("Material").selectOption("aluminum");
  await p.locator("[data-solid-weight]", { hasText: /^2\.34 lb$/ }).waitFor(); // 24 x 0.0975
  await meta(p, "2 parts, 2.88 lb");
  await p.getByLabel("Material").selectOption("brass");
  await p.locator("[data-solid-weight]", { hasText: "Not known: no known density for brass" }).waitFor();
  await meta(p, "2 parts, 0.54 lb, 1 solid not weighed");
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
    assert.match((await p.locator(".meta").textContent())!, /^2 parts, 0\.54 lb, 1 solid not weighed/);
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
  await meta(p, "1 parts, 0.54 lb, 1 solid not weighed");
  await p.locator(".badge", { hasText: /^1 solid not checked yet$/ }).waitFor();
  await p.locator("[data-modelled]").filter({ hasText: /not weighed: Drill does not build: / }).waitFor();
  await tab(p, "Cut list");
  await p.getByRole("row", { name: /Block steel Drill does not build: / }).waitFor();
  await p.close();
});
