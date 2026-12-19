import { test, before, after } from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { chromium, type Browser, type Page } from "playwright";
import { buildAround, SCHEMA, type Design } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-app-legacy-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { start } = await import("../../server/src/server.ts");
const { buildApp } = await import("../build.mjs");
const formulaPath = path.join(data, "designs", "Formula parts.json");

let server: http.Server, browser: Browser, url: string;
before(async () => {
  const designs = path.join(data, "designs");
  fs.mkdirSync(designs);
  fs.copyFileSync(new URL("../../core/test/old-files/2-sketch-and-plate.json", import.meta.url), path.join(designs, "Sketch and plate.json"));
  fs.writeFileSync(formulaPath, JSON.stringify({
    schema: SCHEMA, customer: "Test", job: "Compatibility", item: "Formula parts", version: "v1", qty: 1,
    template: "blank@1", params: {}, overrides: [], sizes: [{ name: "leg", value: 3.25 }],
    drawn: [
      { kind: "plate", name: "Formula plate", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: "leg * 2", h: 4 },
      { kind: "member", name: "Formula rail", stock: "tube 1x1 16ga", from: [0, 30, 10], to: ["leg * 8", 30, 10] },
    ],
  }));
  await buildApp();
  server = await start(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
});
after(async () => { await browser?.close(); server?.close(); fs.rmSync(data, { recursive: true, force: true }); });

async function withPage<T>(label: string, check: (page: Page) => Promise<T>): Promise<T> {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  page.setDefaultTimeout(30000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.stack?.split("\n").slice(0, 4).join("\n") ?? String(error)));
  try {
    await page.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    const response = await page.goto(url);
    assert.equal(response?.status(), 200);
    await page.getByLabel("Design").selectOption({ label });
    return await check(page);
  } finally {
    await page.close();
    assert.deepEqual(errors, []);
  }
}

test("a legacy formula plate and rail stay live after editing, Save, and catalogue reopen", async () => {
  const original = fs.readFileSync(formulaPath);
  const source = JSON.parse(original.toString("utf8")) as Design;
  const [plateStep, railStep] = source.drawn!;
  assert.ok(plateStep?.kind === "plate" && railStep?.kind === "member");
  const identities = (design: Design) => buildAround(design).parts.map(({ id, role }) => ({ id, role }));
  const expectedDrawn = [{ ...plateStep, h: 5 }, { ...railStep, to: ["leg * 8", 40, 10] }];
  const expectedSizes = [{ name: "leg", value: 4 }];
  const { savedPath, savedBytes } = await withPage("Test: Formula parts v1 (saved)", async (page) => {
    const plate = page.locator('[data-step="Formula plate"][data-state="built"]');
    const rail = page.locator('[data-step="Formula rail"][data-state="built"]');
    assert.match((await plate.getAttribute("title"))!, /6-1\/2 x 4/);
    assert.match((await rail.getAttribute("title"))!, /to 26, 30, 10/);

    await plate.press("Enter");
    const width = page.getByLabel("Width", { exact: true });
    assert.equal(await width.inputValue(), "leg * 2");
    await width.press("Enter");
    assert.match((await page.locator(".sketch-view").textContent())!, /6-1\/2/);
    const height = page.getByLabel("Height", { exact: true });
    await height.fill("5");
    await height.press("Enter");
    await page.getByRole("button", { name: "Update the part" }).press("Enter");
    await page.waitForFunction(() => document.querySelector('[data-step="Formula plate"]')?.getAttribute("title")?.includes("6-1/2 x 5"));
    assert.match((await page.locator(".sketch .drawn").textContent())!, /6-1\/2 x 5/);
    await plate.press("Enter");
    assert.equal(await width.inputValue(), "leg * 2");

    await rail.press("Enter");
    assert.equal(await page.getByLabel("To X", { exact: true }).inputValue(), "leg * 8");

    assert.match((await page.locator("[data-length]").textContent())!, /26 long/);
    const toY = page.getByLabel("To Y", { exact: true });
    await toY.fill("40");
    await toY.press("Enter");
    await page.getByRole("button", { name: "Update the part" }).press("Enter");
    await page.waitForFunction(() => document.querySelector('[data-step="Formula rail"]')?.getAttribute("title")?.includes("to 26, 40, 10"));
    await rail.press("Enter");
    assert.equal(await page.getByLabel("To X", { exact: true }).inputValue(), "leg * 8");

    await page.getByRole("tab", { name: /^Parameters/ }).press("Enter");
    const leg = page.getByLabel("Value of leg");
    await leg.fill("4");
    await leg.press("Tab");
    await page.waitForFunction(() =>
      document.querySelector('[data-step="Formula plate"]')?.getAttribute("title")?.includes("8 x 5")
      && document.querySelector('[data-step="Formula rail"]')?.getAttribute("title")?.includes("to 32, 40, 10"));

    await page.getByLabel("Your name").fill("Test");
    await page.getByLabel("Why").fill("Edit the legacy plate and rail");
    const [response] = await Promise.all([
      page.waitForResponse((res) => new URL(res.url()).pathname === "/api/save" && res.request().method() === "POST"),
      page.getByRole("button", { name: "Save as next version" }).press("Enter"),
    ]);
    assert.equal(response.status(), 200, await response.text());
    const saved: { saved: string; version: string } = await response.json();
    assert.equal(saved.version, "v2");
    const savedPath = path.join(data, saved.saved);
    const savedBytes = fs.readFileSync(savedPath);
    const persisted = JSON.parse(savedBytes.toString("utf8")) as Design;
    assert.deepEqual(persisted.drawn, expectedDrawn);
    assert.deepEqual(persisted.sizes, expectedSizes);
    assert.deepEqual(identities(persisted), identities(source));
    return { savedPath, savedBytes };
  });

  await withPage("Test: Formula parts v2 (saved)", async (page) => {
    const plate = page.locator('[data-step="Formula plate"][data-state="built"]');
    const rail = page.locator('[data-step="Formula rail"][data-state="built"]');
    assert.match((await plate.getAttribute("title"))!, /8 x 5/);
    assert.match((await rail.getAttribute("title"))!, /to 32, 40, 10/);
    await plate.press("Enter");
    assert.equal(await page.getByLabel("Width", { exact: true }).inputValue(), "leg * 2");
    await rail.press("Enter");
    assert.equal(await page.getByLabel("To X", { exact: true }).inputValue(), "leg * 8");

    await page.getByRole("tab", { name: /^Parameters/ }).press("Enter");
    const leg = page.getByLabel("Value of leg");
    assert.equal(await leg.inputValue(), "4");
    await leg.fill("5");
    await leg.press("Tab");
    await page.waitForFunction(() =>
      document.querySelector('[data-step="Formula plate"][data-state="built"]')?.getAttribute("title")?.includes("10 x 5")
      && document.querySelector('[data-step="Formula rail"][data-state="built"]')?.getAttribute("title")?.includes("to 40, 40, 10"));
  });
  assert.deepEqual(fs.readFileSync(formulaPath), original);
  assert.deepEqual(fs.readFileSync(savedPath), savedBytes);
});

test("a legacy plate timeline step opens its editable source sketch", async () => {
  await withPage("Shop Stock: Sketch and plate v1 (saved)", async (page) => {
    await page.locator('[data-step="Base"][data-state="built"]').press("Enter");
    const source = page.locator('[data-source-sketch="Sketch 1"]');
    const line = source.getByRole("button", { name: "Line", exact: true });
    await page.waitForFunction(() => document.activeElement?.closest('[data-source-sketch="Sketch 1"]'));
    await line.press("Enter");
    assert.equal(await line.getAttribute("aria-pressed"), "true");

    await page.getByRole("tab", { name: /^Checks/ }).press("Enter");
    const tree = page.getByRole("tree", { name: "Parts tree" });
    const drawn = tree.getByRole("button", { name: /^(Open|Close) Drawn$/ });
    if (await drawn.getAttribute("aria-label") === "Open Drawn") await drawn.press("Enter");
    await tree.locator(".part button.name").filter({ hasText: /^Base/ }).press("Shift+F10");
    await page.getByRole("menuitem", { name: "Edit sketch", exact: true }).press("Enter");
    await page.waitForFunction(() => document.activeElement?.closest('[data-source-sketch="Sketch 1"]'));
  });
});
