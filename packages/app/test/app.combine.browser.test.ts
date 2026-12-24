// Roadmap step 2.2 on screen: Join, Cut and Intersect a box and a turned pin. Block is 4 x 2 x 4 = 32 cu in, Pin is
// radius 1 x 3 tall = 3 pi, and the pin stands 1 in deep in the block, so they share 1 pi.
import { test, before, after } from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { chromium, type Browser, type Page } from "playwright";
import { SCHEMA, sketchTools as T, type Design } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-app-combine-"));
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

/** A sketch that may be saved: its corner fixed and both sides sized. */
const sized = (name: string, at: [number, number, number], w: number, h: number) => {
  const sketch = T.rectangle(T.newSketch(name, "front", at), [0, 0], [w, h]).sketch;
  Object.assign(sketch.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: w }, k7: { size: "l2", value: h } });
  return sketch;
};
const drawn = [sized("Block sketch", [-2, 0, 0], 4, 2), { kind: "extrude", name: "Block", sketch: "Block sketch", distance: 4, way: "both" },
  sized("Pin sketch", [0, 0, 1], 1, 3), { kind: "revolve", name: "Pin", sketch: "Pin sketch", axis: "y" },
  { kind: "member", name: "Rail", stock: "tube 1x1 16ga", from: [0, 20, 10], to: [24, 20, 10] }];
const names = drawn.map((d) => d.name);

const row = (p: Page, state = "built") => p.locator(`.timeline button[data-step="Combine 1"][data-state="${state}"]`);
const stepNames = (p: Page) => p.locator(".timeline [data-step]").evaluateAll((els) => els.map((e) => e.getAttribute("data-step")));
/** Waits for exactly these modelled parts, each with its volume. */
const solids = (p: Page, want: Record<string, number>) => p.waitForFunction((want) =>
  JSON.stringify([...document.querySelectorAll("[data-modelled] > div")].map((e) => e.textContent!.split(" cu in")[0])) === want,
JSON.stringify(Object.entries(want).map(([name, v]) => `${name}: ${v.toFixed(2)}`)));
const both = { Block: 32, Pin: 3 * Math.PI };
const change = async (p: Page, button: string) => {
  await p.getByLabel("Step to change").selectOption("Combine 1");
  await p.getByRole("group", { name: "Change a step" }).getByRole("button", { name: button, exact: true }).click();
};
const dialogOf = (p: Page) => {
  const dialog = p.getByRole("dialog", { name: "Combine" });
  return { dialog, op: dialog.getByLabel("Operation"), target: dialog.getByLabel(/Target.*keep/), tool: dialog.getByLabel(/Tool.*consume/),
    swap: dialog.getByRole("button", { name: "Swap target and tool" }), ok: dialog.getByRole("button", { name: "OK" }) };
};

async function page(item: string, body: (p: Page) => Promise<void>, steps: object[] = drawn) {
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  p.setDefaultTimeout(10000);
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  try {
    await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    await p.goto(url);
    await p.locator('select[aria-label="Design"] option:checked').waitFor({ state: "attached" });
    await p.locator("input[type=file]").setInputFiles({ name: `${item}.json`, mimeType: "application/json", buffer: Buffer.from(JSON.stringify({
      schema: SCHEMA, customer: "Shop Stock", job: "Combine", item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: steps })) });
    await body(p);
    assert.deepEqual(errors, []);
  } finally { await p.close(); }
}
async function saveAndReopen(p: Page, item: string): Promise<Design> {
  await p.getByRole("tab", { name: /^Parameters/ }).click();
  await p.getByLabel("Your name").fill("Test");
  await p.getByLabel("Why").fill("Combine two solids");
  const [response] = await Promise.all([p.waitForResponse((r) => r.url().endsWith("/api/save")), p.getByRole("button", { name: /^Save as/ }).click()]);
  const answer = await response.json();
  assert.ok(answer.ok, answer.refusal);
  await p.reload();
  await p.getByLabel("Design", { exact: true }).selectOption({ label: `Shop Stock: ${item} ${answer.version} (saved)` });
  return JSON.parse(fs.readFileSync(path.join(data, answer.saved), "utf8")) as Design;
}

for (const [op, title, volume] of [
  ["join", "Join Pin into Block", 32 + 3 * Math.PI - Math.PI],
  ["cut", "Cut Pin out of Block", 32 - Math.PI],
  ["intersect", "Keep what Block and Pin share", Math.PI],
] as const) {
  test(`${op} a box and a turned pin on screen, save, reopen and find the same shape and step`, () => page(`A ${op}`, async (p) => {
    await solids(p, both);
    await p.locator("[data-combine]").click();
    const d = dialogOf(p);
    await d.op.selectOption(op);
    assert.deepEqual([await d.target.inputValue(), await d.tool.inputValue()], ["Block", "Pin"]);
    await solids(p, { Block: volume });
    await d.ok.click();
    await row(p).waitFor();
    const saved = await saveAndReopen(p, `A ${op}`);
    assert.deepEqual(saved.drawn, [...drawn, { kind: "combine", name: "Combine 1", into: "Block", tool: "Pin", op }]);
    await row(p).waitFor();
    await solids(p, { Block: volume });
    assert.equal(await row(p).getAttribute("title"), `${title}; click to edit`);
    assert.deepEqual(await stepNames(p), [...names, "Combine 1"]);
  }));
}

test("a saved Cut is edited, swapped, rolled back, turned off and moved like the other steps", () => page("Changed cut", async (p) => {
  const d = dialogOf(p), cut = { Block: 32 - Math.PI }, swapped = { Pin: 2 * Math.PI };
  await solids(p, cut);
  await row(p).click();
  await d.dialog.getByText("Block is kept, with the shape of Pin taken out of it. Pin is used up.").waitFor();
  assert.deepEqual(await d.target.locator("option").allTextContents(), ["Block", "Pin"]);
  await d.swap.click();
  await d.dialog.getByText("Pin is kept, with the shape of Block taken out of it. Block is used up.").waitFor();
  await solids(p, swapped);
  await d.dialog.getByRole("button", { name: "Cancel" }).click();
  await solids(p, cut);
  await row(p).click();
  await d.swap.click();
  await solids(p, swapped);
  await d.ok.click();
  await row(p).waitFor();
  assert.equal(await row(p).getAttribute("title"), "Cut Block out of Pin; click to edit");

  await p.getByLabel("Roll back to").selectOption({ label: "step 4: Pin" });
  await solids(p, both);
  await row(p, "off").waitFor();
  // Editing from a rolled-back view shows the whole piece again, with the same choices.
  await row(p, "off").click();
  await solids(p, swapped);
  assert.deepEqual(await d.tool.locator("option").allTextContents(), ["Block", "Pin"]);
  await d.dialog.getByRole("button", { name: "Cancel" }).click();

  await change(p, "Turn off");
  await row(p, "off").waitFor();
  await solids(p, both);
  await change(p, "Turn on");
  await row(p).waitFor();
  await solids(p, swapped);

  await change(p, "Move earlier");
  assert.deepEqual(await stepNames(p), [...names.slice(0, 4), "Combine 1", "Rail"]);
  await solids(p, swapped);
  await change(p, "Move earlier");
  await p.getByText("Combine 1 is made from Pin, so it stays after Pin.", { exact: true }).first().waitFor();

  const saved = await saveAndReopen(p, "Changed cut");
  assert.deepEqual(saved.drawn, [...drawn.slice(0, 4), { kind: "combine", name: "Combine 1", into: "Pin", tool: "Block", op: "cut" }, drawn[4]]);
  await row(p).waitFor();
  await solids(p, swapped);
}, [...drawn, { kind: "combine", name: "Combine 1", into: "Block", tool: "Pin", op: "cut" }]));

const cutStep = { kind: "combine", name: "Combine 1", into: "Block", tool: "Pin", op: "cut" };
const later = [sized("Slab sketch", [-2, 0, -1], 4, 1.5), { kind: "extrude", name: "Slab", sketch: "Slab sketch", distance: 4, way: "both" },
  { kind: "combine", name: "Base", into: "Slab", tool: "Block", op: "join" }];
for (const [when, steps] of [["on its own", [...drawn, cutStep]], ["when a later step uses up its target", [...drawn, cutStep, ...later]]] as const) {
  test(`an answer with nothing to draw keeps the last preview and OK off, ${when}`, () => page("Empty answer", async (p) => {
    const d = dialogOf(p), ok = p.locator("[data-solid-ok]:enabled");
    await row(p).waitFor();
    const shown = p.locator("[data-modelled] > div"), before = await shown.allTextContents();
    assert.equal(before.length, 1);
    await row(p).click();
    await ok.waitFor();
    await p.route("**/api/solids", async (route) => {
      const response = await route.fetch(), body = await response.json();
      for (const s of body.solids) if (s.mesh.id.startsWith("solid:")) s.mesh = { ...s.mesh, positions: [], indices: [] };
      await route.fulfill({ response, json: body });
    });
    await d.op.selectOption("join");
    await d.dialog.getByRole("alert").filter({ hasText: "The new Combine result could not be checked" }).waitFor();
    assert.ok(await d.ok.isDisabled());
    assert.deepEqual(await shown.allTextContents(), before);
    assert.equal(await p.locator(".view").getAttribute("data-shown"), "2"); // the rail and the last good solid
    await p.unroute("**/api/solids");
    await d.op.selectOption("intersect");
    await ok.waitFor();
  }, [...steps]));
}

test("a Combine that leaves nothing says so and cannot be made; one added at the marker goes in there", () =>
  page("Refused cut", async (p) => {
    const d = dialogOf(p), all = { Block: 32, Pin: Math.PI / 2 };
    await solids(p, all);
    await p.locator("[data-combine]").click();
    await d.op.selectOption("cut");
    await d.swap.click();
    await d.dialog.getByRole("alert").filter({ hasText: "the cut leaves nothing: Block covers the whole part" }).waitFor();
    assert.ok(await d.ok.isDisabled());
    await solids(p, all); // the parts in view stay as they were
    await d.dialog.getByRole("button", { name: "Cancel" }).click();
    assert.equal(await row(p).count(), 0);

    await p.getByLabel("Roll back to").selectOption({ label: "step 4: Pin" });
    await p.locator("[data-combine]:enabled").click();
    await d.op.selectOption("cut");
    await solids(p, { Block: 32 - Math.PI / 2 });
    await d.ok.click();
    await row(p).waitFor();
    assert.deepEqual(await stepNames(p), [...names.slice(0, 4), "Combine 1", "Rail"]);
    // The pin inside the block: radius 1 x 1/2 tall = pi / 2, buried from z 1 to z 1-1/2.
  }, drawn.with(2, sized("Pin sketch", [0, 0, 1], 1, 0.5))));
