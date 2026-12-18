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

test("size a plate from scratch, recover a busy extrusion preview, and edit it from the timeline", async () => {
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  let releaseOlder = () => {};
  const olderInFlight = new Promise<void>((resolve) => { releaseOlder = resolve; });
  try {
    await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    await p.goto(url);
    await p.getByRole("button", { name: "New from scratch" }).click();
    const form = p.getByRole("form", { name: "New design from scratch" });
    await form.getByLabel("Customer").fill("Shop Stock");
    await form.getByLabel("Job").fill("Solids");
    await form.getByLabel("Item").fill("Test Plate");
    await form.getByRole("button", { name: "Start drawing" }).click();
    await p.locator(".sketch").getByRole("button", { name: "Cancel" }).click();
    const sketches = p.getByRole("region", { name: "Sketches" });
    await sketches.getByRole("button", { name: "New sketch" }).click();
    for (const [kind, target, value] of [["fixed", "p1", ""], ["size", "l1", "2"], ["size", "l2", "3"]] as const) {
      await sketches.getByLabel("Lock kind").selectOption(kind);
      await sketches.getByLabel("Lock on").fill(target);
      await sketches.getByLabel("Lock value").fill(value);
      await sketches.getByRole("button", { name: "Add lock" }).click();
    }
    await sketches.getByText(/fully sized/i).waitFor();

    const volume = (n: string, timeout?: number) => p.locator("[data-modelled]").filter({ hasText: `Extrude 1: ${n} cu in` }).waitFor({ timeout });
    const feature = p.locator(".timeline").getByRole("button", { name: "Extrude: Extrude 1" });
    // Hold the first preview in flight and refuse the newer one once, as a server still building the old request would.
    const busy = "The solids are already being built on this computer: wait for them to finish, then try again.";
    let holdOlder = true, refuseNewer = true;
    await p.route("**/api/solids", async (route) => {
      const distance = route.request().postDataJSON().design.drawn.at(-1)?.distance;
      if (distance === 1.5 && holdOlder) {
        holdOlder = false;
        await olderInFlight;
        await route.abort();
      } else if (distance === 2 && refuseNewer) {
        refuseNewer = false;
        await route.fulfill({ status: 429, json: { ok: false, refusal: busy } });
        releaseOlder();
      } else await route.continue();
    });
    await p.getByRole("button", { name: "Extrude", exact: true }).click();
    const dialog = p.getByRole("dialog", { name: "Extrude" });
    const distance = dialog.getByLabel("Distance");
    await Promise.all([
      p.waitForRequest((r) => r.url().endsWith("/api/solids") && r.postDataJSON().design.drawn.at(-1)?.distance === 1.5),
      distance.fill("1.5"),
    ]);
    await Promise.all([
      p.waitForResponse((r) => r.url().endsWith("/api/solids") && r.status() === 429),
      distance.fill("2"),
    ]);
    await volume("12.00", 10000);
    assert.ok(await dialog.getByRole("button", { name: "OK" }).isEnabled());
    await distance.fill("1.5");
    await volume("9.00");
    await dialog.getByRole("button", { name: "OK" }).click();
    await feature.click({ timeout: 5000 });
    assert.equal(await dialog.getByLabel("Distance").inputValue(), "1.5");
    await dialog.getByLabel("Distance").fill("2");
    await volume("12.00");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await volume("9.00");
    await feature.click();
    await dialog.getByLabel("Distance").fill("2");
    await dialog.getByRole("button", { name: "OK" }).click();
    await volume("12.00");
    assert.equal(await feature.count(), 1);
    await p.waitForFunction(() => document.querySelector(".view")?.getAttribute("data-shown") === "1");
    await sketches.getByRole("listitem").filter({ hasText: "l1 is 2" }).getByRole("button", { name: /Remove lock/ }).click();
    await sketches.getByLabel("Lock on").fill("l1");
    await sketches.getByLabel("Lock value").fill("4");
    await sketches.getByRole("button", { name: "Add lock" }).click();
    await volume("24.00");

    await p.getByLabel("Your name").fill("Test operator");
    await p.getByLabel("Why").fill("Size the extrusion");
    await p.getByRole("button", { name: "Save as v1" }).click();
    await p.locator(".sketch .saved").waitFor();
    const saved = (server_.designs() as { saved?: string; design: { item: string; drawn?: { kind: string; distance?: number }[] } }[])
      .find((d) => d.saved && d.design.item === "Test Plate");
    assert.deepEqual(saved?.design.drawn?.filter((d) => d.kind === "extrude").map((d) => d.distance), [2]);
  } finally {
    releaseOlder();
    await p.close();
  }
});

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
  await p.locator("[data-modelled]").filter({ hasText: "Extrude 1: 9.00 cu in, 2.55 lb steel" }).waitFor();
  assert.equal(await shown(p), 1); // the preview is in the view before OK
  await p.getByLabel("Distance").fill("0");
  await p.getByText("more than 0").waitFor();
    await p.getByLabel("Distance").fill('1.5"');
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

test("a revolve step without an angle opens as a full ring of 24 pi cubic inches", async () => {
  const sk = structuredClone(T.rectangle(T.newSketch("S1", "front", [0, 0, 0]), [1, 0], [3, 3]).sketch);
  const f = path.join(data, "Ring.json");
  fs.writeFileSync(f, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Solids", item: "Ring", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [sk, { kind: "revolve", name: "Revolve 1", sketch: "S1", axis: "y" }] }));
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  await p.goto(url);
  await p.waitForSelector(".badge");
  await p.waitForFunction(() => /\d+ parts/.test(document.querySelector(".meta")?.textContent ?? ""));
  await p.locator("input[type=file]").setInputFiles(f);
  await p.waitForFunction(() => /Revolve 1: 75\.40 cu in, 21\.38 lb steel/.test(document.querySelector("[data-modelled]")?.textContent ?? "")); // 24 pi x 0.2836
  await p.locator('.timeline [data-step="Revolve 1"][data-state="built"]').waitFor();
  await p.waitForFunction(() => document.querySelector(".view")?.getAttribute("data-shown") === "1");
  await p.close();
});

test("Revolve creates and edits a solid, restores it after cancel and rollback, and reopens the saved step", async () => {
  const sk = structuredClone(T.rectangle(T.newSketch("Profile", "front", [0, 0, 0]), [1, 1], [3, 4]).sketch);
  Object.assign(sk.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 2 }, k7: { size: "l2", value: 3 } });
  const f = path.join(data, "Turn blank.json");
  fs.writeFileSync(f, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Solids", item: "Turn blank", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [sk] }));
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  try {
    await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    await p.goto(url);
    await p.locator("input[type=file]").setInputFiles(f);
    const tool = p.getByRole("button", { name: "Revolve", exact: true });
    const dialog = p.getByRole("dialog", { name: "Revolve" });
    const axis = dialog.getByLabel("Axis");
    const angle = dialog.getByLabel("Angle");
    const ok = dialog.getByRole("button", { name: "OK" });
    const cancel = dialog.getByRole("button", { name: "Cancel" });
    const feature = p.locator(".timeline").getByRole("button", { name: "Revolve: Revolve 1" });
    const volume = (n: string) => p.locator("[data-modelled]").filter({ hasText: `Revolve 1: ${n} cu in` }).waitFor({ timeout: 15000 });
    const focused = (target: string) => p.waitForFunction((selector) => document.activeElement?.matches(selector), target);
    const visibleParts = (count: string) => p.waitForFunction((n) => document.querySelector(".view")?.getAttribute("data-shown") === n, count);

    await tool.click({ timeout: 10000 });
    assert.equal(await dialog.getByLabel("Profile").inputValue(), "Profile");
    assert.equal(await axis.inputValue(), "y");
    assert.equal(await angle.inputValue(), "360");
    await volume("75.40"); // 24 pi about y
    await visibleParts("1");
    await cancel.click();
    await focused("[data-revolve]");
    await visibleParts("0");
    assert.equal(await feature.count(), 0);

    await tool.click();
    await angle.fill("90");
    await volume("18.85"); // a quarter turn about y
    await tool.click();
    await volume("75.40");
    assert.equal(await angle.inputValue(), "360", "reopening the tool resets both the displayed angle and the preview");
    await angle.fill('90"');
    await dialog.getByRole("alert").filter({ hasText: "degrees" }).waitFor({ timeout: 5000 });
    assert.ok(await ok.isDisabled());
    await tool.click();
    assert.equal(await angle.inputValue(), "360");
    await ok.click();
    assert.match((await feature.getAttribute("title"))!, /360 degrees/);
    await feature.click();
    await axis.selectOption("x");
    await angle.fill("361");
    await dialog.getByRole("alert").filter({ hasText: "at most 360" }).waitFor();
    assert.ok(await ok.isDisabled());
    await angle.fill("180");
    await volume("47.12"); // 15 pi about x
    await ok.click();
    await feature.click();
    assert.equal(await axis.inputValue(), "x");
    assert.equal(await angle.inputValue(), "180");
    await angle.fill("90");
    await volume("23.56");
    await angle.press("Escape");
    await focused('.timeline button[data-step="Revolve 1"]');
    await volume("47.12");
    await feature.click();
    await angle.fill("90");
    await volume("23.56");
    await feature.click();
    await volume("47.12");
    assert.equal(await angle.inputValue(), "180", "reopening the timeline step resets the draft to its saved angle");
    await angle.fill("90");
    await volume("23.56");
    await ok.click();
    await p.locator('.timeline [data-step="Revolve 1"][data-state="built"]').waitFor();
    assert.equal(await feature.count(), 1);

    await p.getByLabel("Roll back to").selectOption({ label: "step 1: Profile" });
    await visibleParts("0");
    await p.getByLabel("Roll back to").selectOption({ label: "every step" });
    await volume("23.56");
    await visibleParts("1");

    await p.getByRole("tab", { name: /^Sketch/ }).click();
    await p.getByLabel("Your name").fill("Test operator");
    await p.getByLabel("Why").fill("Set the arc of the solid");
    await p.getByRole("button", { name: /^Save as/ }).click();
    await p.locator(".sketch .saved").waitFor();
    const saved = (server_.designs() as { name: string; saved?: string; design: { item: string; drawn?: { kind: string; angle?: number }[] } }[])
      .find((d) => d.saved && d.design.item === "Turn blank");
    assert.ok(saved?.saved);
    assert.equal(saved.design.drawn?.find((d) => d.kind === "revolve")?.angle, 90);
    await p.reload();
    await p.getByLabel("Design", { exact: true }).selectOption({ label: saved.name });
    await volume("23.56");
    await visibleParts("1");
    await feature.click();
    assert.equal(await axis.inputValue(), "x");
    assert.equal(await angle.inputValue(), "90");
  } finally {
    await p.close();
  }
});

test("Hole switches operations, rebuilds from its circle diameter and reopens the saved depth", async () => {
  const profile = T.rectangle(T.newSketch("Blank profile", "front", [0, 0, 0]), [0, 0], [4, 4]).sketch;
  Object.assign(profile.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 4 }, k7: { size: "l2", value: 4 } });
  const placement = T.circle(T.newSketch("Hole centres", "front", [0, 0, 0]), [1, 2], [1.5, 2]).sketch;
  placement.locks = { k1: { fixed: "p1" }, k2: { size: "o1", value: 1 } };
  const blank = { kind: "extrude", name: "Blank", sketch: profile.name, distance: 1 };
  const f = path.join(data, "Drill blank.json");
  fs.writeFileSync(f, JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Solids", item: "Drill blank", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [profile, blank, placement] }));

  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  try {
    await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    await p.goto(url);
    await p.locator("input[type=file]").setInputFiles(f);
    const tool = p.getByRole("button", { name: "Hole", exact: true });
    const dialog = p.getByRole("dialog", { name: "Hole" });
    const depth = dialog.getByLabel("Depth");
    const ok = dialog.getByRole("button", { name: "OK" });
    const feature = p.locator('.timeline button[data-step="Hole 1"]');
    const volume = (n: string) => p.locator("[data-modelled]").filter({ hasText: `Blank: ${n} cu in` }).waitFor();

    await volume("16.00");
    await tool.click();
    assert.equal(await dialog.getByLabel("Circle sketch").inputValue(), placement.name);
    assert.equal(await dialog.getByLabel("Part").inputValue(), blank.name);
    assert.equal(await depth.inputValue(), "through");
    assert.match((await dialog.locator("#hole-depth-help").textContent())!, /starts at the sketch plane and drills away from you/);
    await volume("15.21");
    await depth.fill("0");
    await dialog.getByRole("alert").filter({ hasText: "greater than 0" }).waitFor();
    assert.ok(await ok.isDisabled());
    await depth.fill("1/2");
    await volume("15.61");

    await p.getByRole("button", { name: "Extrude", exact: true }).click();
    await p.getByRole("dialog", { name: "Extrude" }).getByLabel("Distance").fill("2");
    await tool.click();
    assert.equal(await depth.inputValue(), "through");
    await volume("15.21");
    await ok.click();
    assert.match((await feature.getAttribute("title"))!, /through/);

    await feature.click();
    await depth.fill("1/2");
    await volume("15.61");
    await feature.click();
    assert.equal(await depth.inputValue(), "through");
    await volume("15.21");
    await depth.fill("1/2");
    await volume("15.61");
    await ok.click();
    assert.match((await feature.getAttribute("title"))!, /0.5 in deep/);
    await p.getByLabel("Roll back to").selectOption({ label: "step 3: Hole centres" });
    await volume("16.00");
    await p.getByLabel("Roll back to").selectOption({ label: "every step" });
    await volume("15.61");

    await p.getByRole("tab", { name: /^Sketch/ }).click();
    const sketches = p.getByRole("region", { name: "Sketches" });
    const circle = sketches.locator(".sketch-card").filter({ hasText: "Hole centres" });
    await circle.getByRole("listitem").filter({ hasText: "o1 is 1" }).getByRole("button", { name: /Remove lock/ }).click();
    await circle.getByLabel("Lock kind").selectOption("size");
    await circle.getByLabel("Lock on").fill("o1");
    await circle.getByLabel("Lock value").fill("2");
    await circle.getByRole("button", { name: "Add lock" }).click();
    await volume("14.43");

    await p.getByLabel("Your name").fill("Test operator");
    await p.getByLabel("Why").fill("Drill the blank");
    await p.getByRole("button", { name: /^Save as/ }).click();
    await p.locator(".sketch .saved").waitFor();
    const saved = (server_.designs() as { name: string; saved?: string; design: { item: string; drawn?: unknown[] } }[])
      .find((d) => d.saved && d.design.item === "Drill blank");
    assert.ok(saved?.saved);
    assert.deepEqual(saved.design.drawn?.at(-1), { kind: "hole", name: "Hole 1", sketch: placement.name, into: blank.name, depth: 0.5 });
    await p.reload();
    await p.getByLabel("Design", { exact: true }).selectOption({ label: saved.name });
    await volume("14.43");
    await feature.click();
    assert.equal(await depth.inputValue(), "0.5");
    assert.equal(await dialog.getByLabel("Circle sketch").inputValue(), placement.name);
    assert.equal(await dialog.getByLabel("Part").inputValue(), blank.name);
    await volume("14.43");
  } finally {
    await p.close();
  }
});
