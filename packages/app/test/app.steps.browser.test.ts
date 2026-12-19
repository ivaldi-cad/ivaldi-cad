// WORKLIST D6: a design with a broken step opens; the timeline shows that step red with its reason, the step that waits on
// it, and a turned-off step struck through; the Checks list says so; the steps that build are still in the view.
import { test, before, after } from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { buildAround, buildDesign, SCHEMA, sketchTools as T, type Design } from "@gerarden-cad/core";
import { foldedBox } from "@gerarden-cad/core/sheet";
import { meshBox } from "@gerarden-cad/geom";
import type { SolidsAnswer } from "../../server/src/solids.ts";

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

test("flange revisions with the same part ID cannot bleed across designs or an in-flight Save", async (t) => {
  const source = JSON.parse(fs.readFileSync(new URL("../../core/test/old-files/6-flanges.json", import.meta.url), "utf8"));
  const [base, lower, upper] = source.drawn;
  const make = (item: string, span: number) => ({
    ...source, item, drawn: [{ ...base, w: "span" }, lower, upper], sizes: [{ name: "span", value: span }],
  });
  const a = make("Flange Alpha", 13), b = make("Flange Beta", 17);
  const folder = path.join(data, "designs");
  fs.mkdirSync(folder, { recursive: true });
  const originals = [a, b].map((design) => {
    const file = path.join(folder, `${design.item}.json`);
    const bytes = Buffer.from(JSON.stringify(design));
    fs.writeFileSync(file, bytes);
    return { file, bytes };
  });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  const problems: string[] = [];
  try {
    await page.addInitScript(() => {
      localStorage.setItem("ivaldi.explodeUsed", "yes");
      const send = Worker.prototype.postMessage;
      let release: (() => void) | undefined;
      let held = false;
      Worker.prototype.postMessage = function (...args: [message: { design?: { item?: string; version?: string } }, options?: Transferable[] | StructuredSerializeOptions]) {
        if (!held && args[0]?.design?.item === "Flange Beta" && args[0].design.version === "v2") {
          held = true;
          release = () => Reflect.apply(send, this, args);
          document.documentElement.dataset.betaHeld = "yes";
          return;
        }
        Reflect.apply(send, this, args);
      };
      window.addEventListener("release-beta-model", () => release?.(), { once: true });
    });
    const down = [b.drawn[0], { ...lower, way: "down" }, upper];
    const edited = await page.request.post(new URL("api/save", url).href, {
      data: { from: b, params: {}, drawn: down, by: "Test", why: "Reverse the lower bend" },
    });
    assert.equal(edited.status(), 200);
    const b2 = await edited.json();
    assert.equal(b2.design.version, "v2");
    assert.deepEqual(b2.design.drawn, down);
    const b2Path = path.join(data, b2.saved);
    const b2Bytes = fs.readFileSync(b2Path);
    const beforeRefusal = fs.readdirSync(folder, { recursive: true }).sort();

    const picker = page.getByLabel("Design");
    const compare = page.getByRole("button", { name: "Compare flat", exact: true });
    const checks = page.getByRole("tab", { name: /^Checks/ });
    const flat = page.getByRole("region", { name: "Developed flat" });
    const widthBox = page.getByLabel("Value of span");
    const responseFor = (item: string, width: number, version?: string) => page.waitForResponse((response) => {
      if (!response.ok() || !response.url().endsWith("/api/solids")) return false;
      const { design } = response.request().postDataJSON();
      return design.item === item && (!version || design.version === version) &&
        design.sizes.some(({ value }: { value: number }) => value === width);
    });
    const check = async (response: Awaited<ReturnType<typeof responseFor>>, width: number, way: "up" | "down") => {
      const { solids } = await response.json() as SolidsAnswer;
      assert.equal(solids.length, 1);
      const folded = solids[0]!;
      assert.equal(folded.mesh.id, "d1");
      assert.deepEqual(meshBox(folded.mesh).map((n) => +n.toFixed(4) + 0),
        way === "up" ? [0, width, -1.4402, 0.0598, 0, 6] : [0, width, 0, 1.5, 0, 6]);
      await flat.getByRole("img", { name: new RegExp(`Base, ${width} × 7.392 in`) }).waitFor();
      await flat.getByText(`Lower bend · ${way} 90°`, { exact: true }).waitFor();
      assert.equal(await flat.locator("[data-bend]").count(), 1);
      await page.locator('.timeline [data-step="Lower bend"]').filter({ hasText: `· ${way} 90°` }).waitFor();
      t.diagnostic(JSON.stringify({ item: response.request().postDataJSON().design.item, width, way, box: folded.box }));
    };
    await page.goto(url);
    let reply = responseFor(a.item, 13);
    await picker.selectOption({ label: "Synthetic fixture: Flange Alpha v1 (saved)" });
    await compare.press("Enter");
    await check(await reply, 13, "up");
    await checks.press("Enter");
    await page.locator(".checks").getByText(/overall 13 x 1\/16 x 6/).waitFor();
    assert.equal(await page.locator(".view").getAttribute("data-shown"), "1");

    reply = responseFor(b.item, 17, "v2");
    await picker.selectOption({ label: "Synthetic fixture: Flange Beta v2 (saved)" });
    await page.locator("html[data-beta-held=yes]").waitFor();
    if (await page.locator(".view").getAttribute("data-shown") !== "0") problems.push("Alpha mesh remained visible while Beta was loading");
    if (await page.locator(".checks").getByText(/overall 13 x 1\/16 x 6/).count()) problems.push("Alpha check dimensions remained visible while Beta was loading");
    assert.equal(await flat.getByRole("img").count(), 0);
    await page.evaluate(() => window.dispatchEvent(new Event("release-beta-model")));
    await check(await reply, 17, "down");

    await page.getByRole("tab", { name: /^Parameters/ }).press("Enter");
    const reverse = page.getByRole("button", { name: "Reverse Lower bend", exact: true });
    const reversedOnly = responseFor(b.item, 17);
    await reverse.press("Enter");
    await check(await reversedOnly, 17, "up");
    await page.getByText("1 change", { exact: true }).waitFor();
    const undoReverse = responseFor(b.item, 17);
    await page.getByRole("button", { name: "Undo changes", exact: true }).press("Enter");
    await check(await undoReverse, 17, "down");

    const changeWidth = async () => {
      const next = responseFor(b.item, 18);
      await widthBox.fill("18");
      await widthBox.press("Tab");
      await check(await next, 18, "down");
    };
    await changeWidth();
    const undo = responseFor(b.item, 17);
    await page.getByRole("button", { name: "Undo changes", exact: true }).press("Enter");
    await check(await undo, 17, "down");
    assert.equal(await widthBox.inputValue(), "17");
    await changeWidth();
    const reversed = responseFor(b.item, 18);
    await reverse.press("Enter");
    await check(await reversed, 18, "up");
    await page.getByLabel("Your name").fill("Test");
    await page.getByLabel("Why").fill("Widen the reversed flange");

    let releaseSave!: () => void;
    const saveGate = new Promise<void>((resolve) => { releaseSave = resolve; });
    await page.route("**/api/save", async (route) => {
      await saveGate;
      await route.fulfill({ status: 409, json: { ok: false, refusal: "Synthetic refusal before writing." } });
    }, { times: 1 });
    const refused = page.waitForResponse((response) => response.url().endsWith("/api/save"));
    try {
      await page.getByRole("button", { name: "Save as next version" }).press("Enter");
      await page.getByRole("button", { name: "Saving", exact: true }).waitFor();
      if (await picker.isEnabled()) {
        page.once("dialog", (dialog) => dialog.accept());
        await picker.selectOption({ label: "Synthetic fixture: Flange Alpha v1 (saved)" });
      }
      const active = await picker.locator("option:checked").textContent();
      if (!active?.includes("Flange Beta v2")) problems.push("The editor switched to Alpha while Beta Save was pending");
    } finally {
      releaseSave();
    }
    const rejection = await refused;
    assert.equal(rejection.status(), 409);
    assert.equal(rejection.request().postDataJSON().from.item, b.item);
    await page.getByRole("alert").filter({ hasText: "Not saved: Synthetic refusal before writing." }).waitFor();
    assert.equal(await picker.isEnabled(), true);
    assert.match((await picker.locator("option:checked").textContent())!, /Flange Beta v2/);
    assert.equal(await widthBox.inputValue(), "18");
    await flat.getByRole("img", { name: /Base, 18 × 7.392 in/ }).waitFor();
    await flat.getByText("Lower bend · up 90°", { exact: true }).waitFor();
    assert.equal(await page.locator(".view").getAttribute("data-shown"), "1");
    assert.deepEqual(fs.readdirSync(folder, { recursive: true }).sort(), beforeRefusal);
    const current = await page.request.get(new URL("api/designs", url).href);
    assert.ok(current.ok());
    const revisions = ((await current.json()) as { design: Design }[]).map(({ design }) => design);
    assert.deepEqual(revisions.filter(({ item }) => item === b.item).map(({ version }) => version).sort(), ["v1", "v2"]);
    for (const { file, bytes } of originals) assert.deepEqual(fs.readFileSync(file), bytes);
    assert.deepEqual(fs.readFileSync(b2Path), b2Bytes);

    const [response] = await Promise.all([
      page.waitForResponse((r) => r.url().endsWith("/api/save")),
      page.getByRole("button", { name: "Save as next version" }).press("Enter"),
    ]);
    assert.equal(response.status(), 200);
    assert.equal(response.request().postDataJSON().from.item, b.item);
    const v3 = await response.json();
    assert.equal(v3.design.item, b.item);
    assert.equal(v3.design.version, "v3");
    assert.deepEqual(v3.design.drawn, b.drawn);
    assert.deepEqual(v3.design.sizes, [{ name: "span", value: 18 }]);
    const checked = await page.request.get(new URL("api/designs", url).href);
    assert.ok(checked.ok());
    const afterRetry = (await checked.json()) as { design: Design }[];
    assert.deepEqual(afterRetry.filter(({ design }) => design.item === b.item).map(({ design }) => design.version).sort(), ["v1", "v2", "v3"]);
    t.diagnostic("Beta Save refused with HTTP 409 and no new files. Retry saved Beta v3 with HTTP 200.");
    await picker.locator("option:checked").filter({ hasText: "Flange Beta v3" }).waitFor({ state: "attached" });
    await flat.getByRole("img", { name: /Base, 18 × 7.392 in/ }).waitFor();
    await page.close();

    const reopened = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
    try {
      await reopened.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
      await reopened.goto(url);
      const catalogue = reopened.getByLabel("Design");
      assert.equal(await catalogue.locator("option").filter({ hasText: /Flange Alpha v[23]/ }).count(), 0);
      const current = reopened.waitForResponse((r) => r.ok() && r.url().endsWith("/api/solids") &&
        r.request().postDataJSON().design.item === b.item);
      await catalogue.selectOption({ label: "Synthetic fixture: Flange Beta v3 (saved)" });
      await reopened.getByRole("button", { name: "Compare flat", exact: true }).press("Enter");
      await current;
      await reopened.getByRole("img", { name: /Base, 18 × 7.392 in/ }).waitFor();
      await reopened.getByText("Lower bend · up 90°", { exact: true }).waitFor();
    } finally {
      await reopened.close();
    }
    for (const { file, bytes } of originals) assert.deepEqual(fs.readFileSync(file), bytes);
    assert.deepEqual(fs.readFileSync(b2Path), b2Bytes);
    assert.deepEqual(problems, []);
  } finally {
    await page.close();
  }
});

test("an unsaved Reverse restores only its design after a same-origin server restart and can be discarded", async (t) => {
  const source = JSON.parse(fs.readFileSync(new URL("../../core/test/old-files/6-flanges.json", import.meta.url), "utf8"));
  const [base, lower, upper] = source.drawn;
  const folder = path.join(data, "designs");
  fs.mkdirSync(folder, { recursive: true });
  const originals = [["Rescue Alpha", 12], ["Rescue Beta", 16]].map(([item, width]) => {
    const file = path.join(folder, `${item}.json`);
    const bytes = Buffer.from(JSON.stringify({ ...source, item, drawn: [{ ...base, w: width }, lower, upper] }));
    fs.writeFileSync(file, bytes);
    return { file, bytes };
  });
  const beforeRecovery = fs.readdirSync(folder, { recursive: true }).sort();
  const serverUrl = new URL("../../server/src/server.ts", import.meta.url).href;
  let port = 0;
  const withProcess = async (run: (origin: string, pid: number) => Promise<void>) => {
    const child = spawn(process.execPath, [...process.execArgv, "--input-type=module", "--eval", `
      const { start } = await import(${JSON.stringify(serverUrl)});
      const web = await start(${port});
      process.send(web.address().port);
      process.once("message", () => web.close(() => process.disconnect()));
    `], { stdio: ["ignore", "ignore", "inherit", "ipc"] });
    const exited = once(child, "exit");
    try {
      const address = await Promise.race([once(child, "message").then(([p]) => Number(p)),
        exited.then(([code]) => { throw new Error(`Recovery server exited before listening (${code})`); })]);
      if (port) assert.equal(address, port);
      port = address;
      assert.ok(child.pid);
      await run(`http://127.0.0.1:${port}/`, child.pid);
    } finally {
      if (child.connected) child.send("stop");
      assert.equal((await exited)[0], 0);
    }
  };
  const choose = async (page: Page, name: "Alpha" | "Beta") => {
    await page.getByLabel("Design").selectOption({ label: `Synthetic fixture: Rescue ${name} v1 (saved)` });
  };
  const shape = async (page: Page, width: number, way: "up" | "down") => {
    await page.getByRole("img", { name: `Developed flat of Base, ${width} × 7.392 in`, exact: true }).waitFor();
    await page.getByText(`Lower bend · ${way} 90°`, { exact: true }).waitFor();
    await page.locator('.timeline [data-step="Lower bend"][title*="Folded preview."]')
      .filter({ hasText: `· ${way} 90°` }).waitFor();
  };
  const compare = (page: Page) => page.getByRole("button", { name: "Compare flat", exact: true }).press("Enter");
  const keys = (page: Page) => page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("ivaldi.rescue.") && JSON.parse(localStorage.getItem(key)!).bytes !== null).sort());
  let initialPid = 0;
  let savedStorage: Awaited<ReturnType<BrowserContext["storageState"]>> | undefined;
  await withProcess(async (origin, pid) => {
    initialPid = pid;
    const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    try {
      const page = await context.newPage();
      await page.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
      await page.goto(origin);
      await choose(page, "Beta");
      await compare(page);
      await shape(page, 16, "up");
      await page.getByRole("button", { name: "Reverse Lower bend", exact: true }).press("Enter");
      await shape(page, 16, "down");
      await page.waitForFunction(() => Object.keys(localStorage).some((key) => key.startsWith("ivaldi.rescue.") &&
        key.includes("Rescue Beta") && JSON.parse(localStorage.getItem(key)!).bytes?.includes('"way":"down"')));
      assert.equal((await keys(page)).length, 1);
      await page.close({ runBeforeUnload: false });
      const storage = await context.storageState();
      savedStorage = { cookies: [], origins: storage.origins.filter((entry) => entry.origin === new URL(origin).origin) };
      assert.equal(savedStorage.origins.length, 1);
    } finally {
      await context.close();
    }
  });

  await withProcess(async (origin, pid) => {
    assert.notEqual(pid, initialPid);
    assert.ok(savedStorage);
    for (const action of ["Restore", "Discard"] as const) {
      const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, storageState: savedStorage });
      try {
        const page = await context.newPage();
        await page.goto(origin);
        await choose(page, "Alpha");
        await compare(page);
        await shape(page, 12, "up");
        assert.equal(await page.getByRole("button", { name: "Restore", exact: true }).count(), 0);
        await choose(page, "Beta");
        await shape(page, 16, "up");
        if (action === "Restore") {
          const folded = page.waitForResponse((response) => {
            if (!response.ok() || !response.url().endsWith("/api/solids")) return false;
            const { design } = response.request().postDataJSON();
            return design.item === "Rescue Beta" && design.drawn.some(({ kind, way }: { kind: string; way?: string }) =>
              kind === "flange" && way === "down");
          });
          await page.getByRole("button", { name: "Restore", exact: true }).press("Enter");
          const { solids } = await (await folded).json() as SolidsAnswer;
          assert.deepEqual(solids.map(({ mesh }) => [mesh.id, meshBox(mesh).map((n) => +n.toFixed(4) + 0)]),
            [["d1", [0, 16, 0, 1.5, 0, 6]]]);
        } else {
          await page.getByRole("button", { name: "Discard", exact: true }).press("Enter");
        }
        await shape(page, 16, action === "Restore" ? "down" : "up");
        if (action === "Discard") {
          await page.waitForFunction(() => !Object.keys(localStorage).some((key) => key.startsWith("ivaldi.rescue.") && JSON.parse(localStorage.getItem(key)!).bytes !== null));
          assert.deepEqual(await keys(page), []);
          await page.reload();
          await choose(page, "Beta");
          await compare(page);
          await shape(page, 16, "up");
          assert.equal(await page.getByRole("button", { name: "Restore", exact: true }).count(), 0);
        }
      } finally {
        await context.close();
      }
    }
    t.diagnostic(JSON.stringify({ beforePid: initialPid, afterPid: pid, origin, restored: "Beta, 16 in, Lower down", discarded: "Beta, 16 in, Lower up", alpha: "12 in, Lower up" }));
  });
  assert.deepEqual(fs.readdirSync(folder, { recursive: true }).sort(), beforeRecovery);
  for (const { file, bytes } of originals) assert.deepEqual(fs.readFileSync(file), bytes);
});

test("a single flanged plate distinguishes the stock envelope from its folded and flat previews", async (t) => {
  const source = JSON.parse(fs.readFileSync(new URL("../../core/test/old-files/6-flanges.json", import.meta.url), "utf8"));
  const [base, ...bends] = source.drawn;
  const item = "Flat comparison control";
  const folder = path.join(data, "designs");
  fs.mkdirSync(folder, { recursive: true });
  const file = path.join(folder, `${item}.json`);
  const bytes = Buffer.from(JSON.stringify({
    ...source, item, drawn: [{ ...base, w: "span" }, ...bends], sizes: [{ name: "span", value: 12 }],
  }));
  fs.writeFileSync(file, bytes);
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  let reopened: Page | undefined;
  try {
    await page.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    await page.goto(url);
    await page.getByLabel("Design").selectOption({ label: `Synthetic fixture: ${item} v1 (saved)` });
    const checks = page.getByRole("tab", { name: /^Checks/ });
    const table = page.locator("table.checks");
    const panel = page.getByRole("region", { name: "Developed flat" });
    const noFailures = async () => {
      await table.getByRole("row").filter({ hasText: /4\.3 Nothing floats/ }).waitFor();
      assert.equal(await table.locator("tr.fail, tr.skip").count(), 0);
    };
    const show = async (width: number) => {
      await panel.getByRole("img", { name: new RegExp(`Base, ${width} × 7.392 in`) }).waitFor();
      await panel.getByText(/published numbers, not calibrated/).waitFor();
      await noFailures();
    };
    await page.locator('.timeline [data-step="Upper bend"][data-state="off"]').waitFor();
    await checks.press("Enter");
    await noFailures();
    await page.getByRole("button", { name: "Compare flat", exact: true }).press("Enter");
    await show(12);
    await page.getByRole("tab", { name: /^Parameters/ }).press("Enter");
    const span = page.getByLabel("Value of span");
    const folded = page.waitForResponse((response) => response.url().endsWith("/api/solids") &&
      response.request().postDataJSON().design.sizes?.some(({ value }: { value: number }) => value === 13));
    await span.fill("13");
    await span.press("Tab");
    const reply = await folded;
    assert.ok(reply.ok());
    const { solids } = await reply.json() as SolidsAnswer;
    const mesh = solids.find(({ name }) => name === "Base")?.mesh;
    assert.ok(mesh);
    const bounds = meshBox(mesh).map((value) => +value.toFixed(4) + 0);
    assert.deepEqual(bounds, [0, 13, -1.4402, 0.0598, 0, 6]);
    await checks.press("Enter");
    await show(13);
    const r83 = table.getByRole("row").filter({ hasText: /R83 Z up, base at Z = 0/ });
    await r83.getByText(/overall 13 x 1\/16 x 6/).waitFor();
    await r83.getByText(/those bounds use the base plate before folding/).waitFor();
    assert.match(await r83.innerText(), /PASS/);
    t.diagnostic(JSON.stringify({ bounds, r83: await r83.innerText() }));

    if (process.env.IVALDI_R83_EVIDENCE) {
      await page.getByRole("button", { name: "Fit", exact: true }).press("Enter");
      await page.screenshot({ path: path.join(process.env.IVALDI_R83_EVIDENCE, "item183-clarified-1440x900.png") });
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await show(13);
    if (process.env.IVALDI_R83_EVIDENCE) {
      await r83.evaluate((row) => row.scrollIntoView({ block: "center" }));
      await page.screenshot({ path: path.join(process.env.IVALDI_R83_EVIDENCE, "item183-clarified-390x844.png") });
    }
    assert.deepEqual(fs.readFileSync(file), bytes);

    await page.getByRole("tab", { name: /^Parameters/ }).press("Enter");
    await page.getByLabel("Your name").fill("Test");
    await page.getByLabel("Why").fill("Verify the saved flange sizes");
    const [save] = await Promise.all([
      page.waitForResponse((response) => response.url().endsWith("/api/save")),
      page.getByRole("button", { name: "Save as next version" }).press("Enter"),
    ]);
    assert.equal(save.status(), 200);
    const saved = await save.json();
    assert.equal(saved.version, "v2");
    assert.equal(saved.check.result, "pass");
    assert.deepEqual(saved.design.drawn, [{ ...base, w: "span" }, ...bends]);
    assert.deepEqual(saved.design.sizes, [{ name: "span", value: 13 }]);
    await page.close();

    reopened = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
    await reopened.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    await reopened.goto(url);
    await reopened.getByLabel("Design").selectOption({ label: `Synthetic fixture: ${item} v2 (saved)` });
    await reopened.getByRole("button", { name: "Compare flat", exact: true }).press("Enter");
    await reopened.getByRole("img", { name: /Developed flat of Base, 13 × 7.392 in/ }).waitFor();
    await reopened.locator('.timeline [data-step="Upper bend"][data-state="off"]').waitFor();
    assert.deepEqual(fs.readFileSync(file), bytes);
  } finally {
    await page.close();
    await reopened?.close();
  }
});

test("compare flat follows the current folded part on laptop and narrow screens", async (t) => {
  const design = JSON.parse(fs.readFileSync(new URL("../../core/test/old-files/6-flanges.json", import.meta.url), "utf8"));
  const item = "Flat comparison";
  const base = design.drawn[0];
  const folder = path.join(data, "designs");
  fs.mkdirSync(folder, { recursive: true });
  const file = path.join(folder, `${item}.json`);
  const bytes = Buffer.from(JSON.stringify({
    ...design, item, sizes: [{ name: "span", value: 12 }],
    drawn: [{ ...base, w: "span" }, ...design.drawn.slice(1), { ...base, name: "Plain", at: [0, 10, 0] }],
  }));
  fs.writeFileSync(file, bytes);
  const snapshot = () => fs.readdirSync(data, { recursive: true, withFileTypes: true })
    .map((entry) => path.join(entry.parentPath, entry.name)).sort()
    .map((entry) => [entry, fs.statSync(entry).isFile() ? fs.readFileSync(entry) : null]);
  const before = snapshot();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  try {
    await page.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    await page.goto(url);
    await page.getByLabel("Design").selectOption({ label: `Synthetic fixture: ${item} v1 (saved)` });
    const toggle = page.getByRole("button", { name: "Compare flat", exact: true });
    const panel = page.getByRole("region", { name: "Developed flat" });
    const diagram = panel.getByRole("img");
    const canvas = page.locator(".view canvas").first();
    const show = async (w: number) => {
      await diagram.and(panel.getByRole("img", { name: new RegExp(`Base, ${w} × 7.392 in`) })).waitFor();
      const viewBox = (await diagram.getAttribute("viewBox"))!.split(" ").map(Number);
      assert.equal(viewBox[2], w);
      assert.ok(Math.abs(viewBox[3]! - 7.392307068) < 1e-9);
      const bends = diagram.locator("[data-bend]");
      assert.equal(await bends.count(), 1);
      assert.equal(await bends.getAttribute("data-bend"), "bottom");
      assert.equal(await bends.getAttribute("x2"), String(w));
      assert.match(await panel.innerText(), /Lower bend · up 90°/);
      assert.match(await panel.innerText(), /not calibrated/);
      assert.doesNotMatch(await panel.innerText(), /Upper bend/);
      return viewBox;
    };
    await toggle.press("Enter");
    await show(12);
    await page.getByRole("tab", { name: /^Parameters/ }).press("Enter");
    const span = page.getByLabel("Value of span");
    await span.fill("0");
    await span.press("Tab");
    await panel.getByText(/comparison unavailable/).waitFor();
    assert.equal(await diagram.count(), 0);
    await span.fill("13");
    await span.press("Tab");
    t.diagnostic(JSON.stringify({ developedViewBox: await show(13) }));

    const shot = async (name: string) => {
      if (process.env.IVALDI_FLAT_EVIDENCE) await page.screenshot({
        path: path.join(process.env.IVALDI_FLAT_EVIDENCE, `item181-${name}.png`),
      });
    };
    await page.getByRole("button", { name: "Fit", exact: true }).press("Enter");
    const foldedBox = await canvas.boundingBox(), panelBox = await panel.boundingBox();
    assert.ok(foldedBox && panelBox && foldedBox.x + foldedBox.width <= panelBox.x + 1);
    await shot("laptop-1440x900");

    const rollback = page.getByLabel("Roll back to");
    await rollback.selectOption({ label: "step 1: Base" });
    await panel.getByText(/comparison unavailable/).waitFor();
    assert.equal(await diagram.count(), 0);
    await rollback.selectOption({ label: "every step" });
    await show(13);

    await page.getByRole("tab", { name: /^Checks/ }).press("Enter");
    const r83 = page.locator("table.checks").getByRole("row").filter({ hasText: /R83 Z up, base at Z = 0/ });
    await r83.getByText(/overall 13 x 10-1\/16 x 6/).waitFor();
    await r83.getByText(/overall rule-check bounds in rounded inch fractions/).waitFor();
    assert.match(await r83.innerText(), /For flanged plates, those bounds use the base plate before folding/);
    const disconnected = page.locator("table.checks tr.fail").filter({ hasText: /4\.3 Nothing floats/ });
    await disconnected.waitFor();
    assert.match(await disconnected.innerText(), /2 connected groups, 0 joints/);
    assert.equal(await disconnected.locator(".parts").innerText(), "Plain 12 x 6");
    const tree = page.getByRole("tree", { name: "Parts tree" });
    const expand = tree.getByRole("button", { name: "Open Drawn", exact: true });
    if (await expand.count()) await expand.press("Enter");
    await tree.locator("button.name").filter({ hasText: /^Plain/ }).press("Enter");
    await panel.getByText(/comparison unavailable/).waitFor();
    await tree.locator("button.name").filter({ hasText: /^Base/ }).press("Enter");
    await show(13);

    await page.setViewportSize({ width: 390, height: 844 });
    await canvas.waitFor({ state: "hidden" });
    await show(13);
    const narrowPanel = await panel.boundingBox();
    const note = await panel.getByText(/published numbers, not calibrated/).boundingBox();
    assert.ok(narrowPanel && note && note.y + note.height <= narrowPanel.y + narrowPanel.height);
    await shot("narrow-390x844");
    await page.getByRole("button", { name: "Folded", exact: true }).press("Enter");
    await canvas.waitFor({ state: "visible" });
    await panel.waitFor({ state: "hidden" });
    await page.getByRole("button", { name: "Developed flat", exact: true }).press("Enter");
    await show(13);
    await toggle.press("Enter");
    await panel.waitFor({ state: "hidden" });
    await canvas.waitFor({ state: "visible" });
    assert.deepEqual(snapshot(), before);
  } finally {
    await page.close();
  }
});

test("the editor previews folded flange geometry for the current timeline revision", async (t) => {
  const fixture = fs.readFileSync(new URL("../../core/test/old-files/6-flanges.json", import.meta.url));
  const folder = path.join(data, "designs");
  fs.mkdirSync(folder, { recursive: true });
  const file = path.join(folder, "Folded preview.json");
  const design = { ...JSON.parse(fixture.toString("utf8")), item: "Folded preview" };
  const bytes = Buffer.from(JSON.stringify(design));
  fs.writeFileSync(file, bytes);
  const withLowerBend = (item: string, patch: Record<string, number>) => ({
    ...design, item, drawn: [design.drawn[0], { ...design.drawn[1], ...patch }, design.drawn[2]],
  });
  const partial = withLowerBend("Partial bend", { from: 1 });
  fs.writeFileSync(path.join(folder, "Partial bend.json"), JSON.stringify(partial));
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  try {
    await page.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    await page.goto(url);
    const reply = (item = design.item) => page.waitForResponse((response) => response.url().endsWith("/api/solids")
      && response.request().postDataJSON().design.item === item);
    const first = reply();
    await page.getByLabel("Design").selectOption({ label: "Synthetic fixture: Folded preview v1 (saved)" });
    const lower = page.locator('.timeline [data-step="Lower bend"]');
    await page.locator('.timeline [data-step="Upper bend"][data-state="off"]').waitFor();
    const canvas = page.locator(".view canvas").first();
    const folded = () => lower.and(page.locator('[title*="Folded preview."][title*="not calibrated"]')).waitFor();
    const measure = async (pending: ReturnType<typeof reply>, width: number) => {
      const response = await pending;
      assert.ok(response.ok());
      const { solids } = await response.json() as SolidsAnswer;
      assert.equal(solids.length, 1);
      const { name, mesh } = solids[0]!;
      assert.equal(name, "Base");
      assert.equal(mesh.id, "d1");
      const box = meshBox(mesh).map((n) => Number(n.toFixed(4)) + 0);
      assert.deepEqual(box, [0, width, -1.4402, 0.0598, 0, 6]);
      assert.deepEqual(solids[0]!.box, meshBox(mesh));
      const end: [number, number][] = [];
      for (let i = 0; i < mesh.positions.length; i += 3) {
        if (mesh.positions[i + 1]! < -1) end.push([mesh.positions[i]!, mesh.positions[i + 2]!]);
      }
      assert.deepEqual([...new Set(end.map(([x]) => x))].sort((a, b) => a - b), [0, width]);
      assert.ok(end.every(([, z]) => Math.abs(z) <= 0.0600), "only the lower edge has the projecting flange");
      assert.ok(mesh.indices.length > 36, "the folded surface has more faces than a box");
      t.diagnostic(JSON.stringify({ width, box, triangles: mesh.indices.length / 3 }));
      await folded();
    };
    await measure(first, 12);
    await page.getByRole("button", { name: "Fit", exact: true }).click();
    const shot = (label: string) => canvas.screenshot(process.env.IVALDI_FOLD_EVIDENCE
      ? { path: path.join(process.env.IVALDI_FOLD_EVIDENCE, `item180-${label}.png`) } : {});
    const folded12 = await shot("folded-12");
    const rollback = page.getByLabel("Roll back to");
    await rollback.selectOption({ label: "step 1: Base" });
    await lower.and(page.locator('[data-state="off"]')).waitFor();
    const flat = await shot("rolled-back");
    assert.notDeepEqual(flat, folded12);

    const restored = reply();
    await rollback.selectOption({ label: "every step" });
    await measure(restored, 12);
    const rebuilt = reply();
    await page.locator('.timeline [data-step="Base"]').press("Enter");
    await page.getByLabel("Width", { exact: true }).fill("13");
    await page.getByLabel("Width", { exact: true }).press("Enter");
    await page.getByRole("button", { name: "Update the part" }).press("Enter");
    await measure(rebuilt, 13);
    assert.notDeepEqual(await shot("folded-13"), flat);
    assert.deepEqual(fs.readFileSync(file), bytes);

    await page.getByRole("button", { name: "Undo changes", exact: true }).press("Enter");
    const partialReply = reply(partial.item);
    await page.getByLabel("Design").selectOption({ label: "Synthetic fixture: Partial bend v1 (saved)" });
    const noFold = await partialReply;
    assert.ok(noFold.ok());
    assert.deepEqual((await noFold.json() as SolidsAnswer).solids, []);
    await lower.and(page.locator('[data-state="built"][title*="inspect the part before the bend"]')).filter({ hasText: "· up 90°" }).waitFor();
    await shot("unsupported");

    const invalid = withLowerBend("Invalid bend", { angle: 0 });
    await page.locator("input[type=file]").setInputFiles({
      name: "Invalid bend.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(invalid)),
    });
    await lower.and(page.locator('[data-state="broken"][title*="angle must be"]')).waitFor();
    assert.equal(await lower.and(page.locator('[title*="Folded preview."]')).count(), 0);
  } finally {
    await page.close();
  }
});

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
    await lip.and(p.locator('[title*="Folded preview."]')).waitFor();
    await p.getByRole("button", { name: "Make shop files" }).click();
    const panel = p.getByRole("region", { name: "Shop files" });
    await panel.getByLabel("Your name").fill("Test");
    await panel.getByLabel("Why").fill("Test the developed blank");
    await panel.getByRole("button", { name: "Make them" }).click();
    await panel.getByText("This Shop run includes the developed laser DXF for Flange Control and omits its 3D exports and drawing sets.", { exact: true }).waitFor({ timeout: 120000 });
    const files = (await panel.locator("pre").textContent())!;
    assert.match(files, /Tray 12 x 7\.89\d+ - 16ga - QTY 1\.dxf/);
    assert.doesNotMatch(files, /\.(?:step|stp|glb|stl)$|^Drawings[\\/]/im);
  } finally { await p.close(); }
});

test("editing a saved flanged plate keeps its dependencies in order across Save and reopen", async () => {
  const original = fs.readFileSync(new URL("../../core/test/old-files/6-flanges.json", import.meta.url));
  const savedDir = path.join(data, "designs");
  const originalPath = path.join(savedDir, "Flanges.json");
  fs.mkdirSync(savedDir, { recursive: true });
  fs.writeFileSync(originalPath, original);
  const initial = JSON.parse(original.toString("utf8")) as Design;
  assert.ok(initial.drawn);
  const [baseStep, ...bends] = initial.drawn;

  async function openVersion(version: string, width: number, check: (page: Page) => Promise<void>) {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
    try {
      await page.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
      await page.goto(url);
      await page.getByLabel("Design").selectOption({ label: `Synthetic fixture: Flanges ${version} (saved)` });
      const timeline = page.locator(".timeline");
      const base = timeline.locator('[data-step="Base"][data-state="built"]');
      await base.waitFor();
      await timeline.locator('[data-step="Lower bend"][data-state="built"]').waitFor();
      await timeline.locator('[data-step="Upper bend"][data-state="off"]').waitFor();
      assert.match((await base.getAttribute("title"))!, new RegExp(`\\b${width} x 6\\b`));
      assert.deepEqual(await timeline.locator("[data-step]").evaluateAll((steps) =>
        steps.map((step) => step.getAttribute("data-step"))), ["Base", "Lower bend", "Upper bend"]);
      await check(page);
    } finally {
      await page.close();
    }
  }

  await openVersion("v1", 12, async (page) => {
    await page.locator('.timeline [data-step="Base"]').press("Enter");
    const width = page.getByLabel("Width", { exact: true });
    assert.equal(await width.inputValue(), "12");
    await width.fill("13");
    await width.press("Enter");
    const update = page.getByRole("button", { name: "Update the part" });
    assert.equal(await update.isEnabled(), true, (await page.locator(".sketch .refusal").allTextContents()).join("\n"));
    await update.press("Enter");
    await page.getByLabel("Your name").fill("Test");
    await page.getByLabel("Why").fill("Widen the base");
    await page.getByRole("button", { name: "Save as next version" }).press("Enter");
    await page.locator(".sketch .saved").waitFor();
  });

  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  server = await start(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  await openVersion("v2", 13, async (page) => {
    const result = await page.request.get(new URL("api/designs", url).href);
    assert.ok(result.ok());
    const rows: { design: Design }[] = await result.json();
    const saved = rows.find(({ design }) => design.item === "Flanges" && design.version === "v2")?.design;
    assert.ok(saved);
    assert.deepEqual(saved.drawn, [{ ...baseStep, w: 13 }, ...bends]);
    const part = buildAround(saved).parts.find(({ where }) => where === "Base");
    assert.ok(part?.shape === "sheet" && part.sheetMetal);
    assert.equal(part.sheetMetal.flat.w, 13);
    assert.deepEqual(part.sheetMetal.flat.bends.map(({ edge }) => edge), ["bottom"]);
  });
  assert.deepEqual(fs.readFileSync(originalPath), original);
});

test("a live bend angle keeps folded and developed previews in sync through rollback, Undo and Save", async (t) => {
  const source = JSON.parse(fs.readFileSync(new URL("../../core/test/old-files/6-flanges.json", import.meta.url), "utf8"));
  const [base, lower, upper] = source.drawn;
  const item = "Live bend angle";
  const drawn = [{ ...base, w: 13 }, { ...lower, angle: "bend_angle" }, upper];
  const v1 = Buffer.from(JSON.stringify({ ...source, item, drawn, sizes: [{ name: "bend_angle", value: 90 }] }));
  const folder = path.join(data, "designs");
  fs.mkdirSync(folder, { recursive: true });
  const original = path.join(folder, `${item}.json`);
  fs.writeFileSync(original, v1);

  const serverUrl = new URL("../../server/src/server.ts", import.meta.url).href;
  const withServerProcess = async (run: (origin: string, pid: number) => Promise<void>) => {
    const child = spawn(process.execPath, [...process.execArgv, "--input-type=module", "--eval", `
      const { start } = await import(${JSON.stringify(serverUrl)});
      const testServer = await start(0);
      process.send(testServer.address().port);
      process.once("message", () => testServer.close(() => process.disconnect()));
    `], { stdio: ["ignore", "ignore", "inherit", "ipc"] });
    const exited = once(child, "exit");
    try {
      const port = await Promise.race([
        once(child, "message").then(([port]) => port),
        exited.then(([code]) => { throw new Error(`Bend test server stopped before listening (${code})`); }),
      ]);
      assert.ok(child.pid);
      await run(`http://127.0.0.1:${port}/`, child.pid);
    } finally {
      if (child.connected) child.send("stop");
      assert.equal((await exited)[0], 0);
    }
  };
  const foldedReply = (page: Page, angle: number) => page.waitForResponse((response) => {
    if (!response.url().endsWith("/api/solids") || response.status() !== 200) return false;
    const { design, marker } = response.request().postDataJSON();
    return design.item === item && (marker === undefined || marker >= 2) &&
      design.sizes?.some(({ name, value }: { name: string; value: number }) => name === "bend_angle" && value === angle);
  });
  const panel = (page: Page) => page.getByRole("region", { name: "Developed flat" });
  const showAngle = async (page: Page, response: Awaited<ReturnType<typeof foldedReply>>, angle: 60 | 90) => {
    const { solids } = await response.json() as SolidsAnswer;
    const mesh = solids.find(({ name }) => name === "Base")?.mesh;
    assert.ok(mesh);
    assert.equal(mesh.id, "d1");
    const box = meshBox(mesh);
    const expected = angle === 90 ? [0, 13, -1.4402, 0.0598, 0, 6] : [0, 13, -1.269138106, 0.0598, -0.75, 6];
    expected.forEach((value, i) => assert.ok(Math.abs(box[i]! - value) < 0.006, JSON.stringify(box)));
    const flat = panel(page);
    await flat.getByText(`Lower bend · up ${angle}°`, { exact: true }).waitFor();
    const [, , w, h] = (await flat.getByRole("img").getAttribute("viewBox"))!.split(" ").map(Number);
    assert.equal(w, 13);
    assert.ok(Math.abs(h! - (angle === 90 ? 7.392307068479269 : 7.4495691945960205)) < 1e-9);
    assert.equal(await flat.locator("[data-bend]").count(), 1);
    await page.locator('.timeline [data-step="Lower bend"][data-state="built"]').waitFor();
    await page.locator('.timeline [data-step="Upper bend"][data-state="off"]').waitFor();
    t.diagnostic(JSON.stringify({ angle, id: mesh.id, folded: box, flat: [w, h] }));
  };
  const open = async (page: Page, origin: string, version: "v1" | "v2") => {
    await page.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    await page.goto(origin);
    const ready = foldedReply(page, version === "v1" ? 90 : 60);
    await page.getByLabel("Design").selectOption({ label: `Synthetic fixture: ${item} ${version} (saved)` });
    await page.getByRole("button", { name: "Compare flat", exact: true }).press("Enter");
    return ready;
  };

  let originalPid: number | undefined;
  await withServerProcess(async (origin, pid) => {
    originalPid = pid;
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
    try {
      await showAngle(page, await open(page, origin, "v1"), 90);
      await page.getByRole("tab", { name: /^Parameters/ }).press("Enter");
      const angle = page.getByLabel("Value of bend_angle");
      const edit = async () => {
        const reply = foldedReply(page, 60);
        await angle.fill("60");
        await angle.press("Tab");
        return reply;
      };
      let release!: () => void;
      const hold = new Promise<void>((resolve) => { release = resolve; });
      await page.route("**/api/solids", async (route) => {
        await hold;
        await route.continue();
      }, { times: 1 });
      const edited = edit();
      try {
        await panel(page).getByText("Building comparison…", { exact: true }).waitFor();
        assert.equal(await panel(page).getByRole("img").count(), 0);
      } finally {
        release();
      }
      await showAngle(page, await edited, 60);
      const rollback = page.getByLabel("Roll back to");
      await rollback.selectOption({ label: "step 1: Base" });
      await page.locator('.timeline [data-step="Lower bend"][data-state="off"]').waitFor();
      await panel(page).getByText(/comparison unavailable/).waitFor();
      assert.equal(await panel(page).getByRole("img").count(), 0);
      const restored = foldedReply(page, 60);
      await rollback.selectOption({ label: "every step" });
      await showAngle(page, await restored, 60);

      const undone = foldedReply(page, 90);
      await page.getByRole("button", { name: "Undo changes", exact: true }).press("Enter");
      await showAngle(page, await undone, 90);
      assert.equal(await angle.inputValue(), "90");
      await showAngle(page, await edit(), 60);
      await page.getByLabel("Your name").fill("Test");
      await page.getByLabel("Why").fill("Edit the lower bend angle");
      const [response] = await Promise.all([
        page.waitForResponse((r) => r.url().endsWith("/api/save")),
        page.getByRole("button", { name: "Save as next version" }).press("Enter"),
      ]);
      assert.equal(response.status(), 200);
      const saved = await response.json();
      assert.equal(saved.version, "v2");
      assert.deepEqual(saved.design.drawn, drawn);
      assert.deepEqual(saved.design.sizes, [{ name: "bend_angle", value: 60 }]);
      assert.deepEqual(fs.readFileSync(original), v1);
    } finally {
      await page.close();
    }
  });
  await withServerProcess(async (origin, pid) => {
    assert.notEqual(pid, originalPid);
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
    try {
      await showAngle(page, await open(page, origin, "v2"), 60);
      await panel(page).getByText(/not calibrated/).waitFor();
      assert.deepEqual(fs.readFileSync(original), v1);
      t.diagnostic(JSON.stringify({ originalPid, reopenedPid: pid, v1Bytes: v1.length }));
    } finally {
      await page.close();
    }
  });
});

test("a named flange width refuses zero, saves its formula and rebuilds after server restart", async (t) => {
  const fixture = JSON.parse(fs.readFileSync(new URL("../../core/test/old-files/6-flanges.json", import.meta.url), "utf8")) as Design;
  assert.ok(fixture.drawn);
  const [base, ...bends] = fixture.drawn;
  assert.equal(base?.kind, "plate");
  const item = "Named flange width";
  const drawn = [{ ...base, w: "span" }, ...bends];
  const initial = { ...fixture, item, drawn, sizes: [{ name: "span", value: 12 }] };
  const original = Buffer.from(JSON.stringify(initial));
  const savedDir = path.join(data, "designs");
  const originalPath = path.join(savedDir, `${item}.json`);
  fs.mkdirSync(savedDir, { recursive: true });
  fs.writeFileSync(originalPath, original);

  const disk = () => fs.readdirSync(data, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile()).map((entry) => path.join(entry.parentPath, entry.name)).sort()
    .map((file) => [file, fs.readFileSync(file)] as const);
  const catalogue = async (page: Page) => {
    const response = await page.request.get(new URL("api/designs", page.url()).href);
    assert.ok(response.ok());
    return ((await response.json()) as { design: Design }[]).map(({ design }) => design).filter((d) => d.item === item);
  };
  const measure = (design: unknown, width: number) => {
    const part = buildDesign(design).parts.find(({ where }) => where === "Base");
    assert.ok(part?.shape === "sheet" && part.sheetMetal);
    const { geom, flat } = part.sheetMetal;
    const folded = foldedBox(geom).map((coordinate) => Math.abs(coordinate) < 1e-9 ? 0 : coordinate);
    assert.deepEqual(folded, [0, width, 0, 6, 0, 1.5]);
    assert.deepEqual([flat.w, Number(flat.h.toFixed(9))], [width, 7.392307068]);
    assert.deepEqual(flat.bends.map(({ edge, a, b, way, angle }) => [edge, a[0], b[0], way, angle]),
      [["bottom", 0, width, "up", 90]]);
    return { id: part.id, folded, flat: [flat.w, flat.h] };
  };
  const showWidth = async (page: Page, width: number) => {
    const timeline = page.locator(".timeline");
    await timeline.locator(`[data-step="Base"][data-state="built"][title*="${width} x 6"]`).waitFor();
    await timeline.locator('[data-step="Upper bend"][data-state="off"]').waitFor();
    assert.deepEqual(await timeline.locator("[data-step]").evaluateAll((steps) =>
      steps.map((step) => [step.getAttribute("data-step"), step.getAttribute("data-state")])),
    [["Base", "built"], ["Lower bend", "built"], ["Upper bend", "off"]]);
  };
  const open = async (page: Page, origin: string, version: string) => {
    await page.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    await page.goto(origin);
    await page.getByLabel("Design").selectOption({ label: `Synthetic fixture: ${item} ${version} (saved)` });
  };
  const resize = async (page: Page, value: string) => {
    const span = page.getByLabel("Value of span", { exact: true });
    await span.fill(value);
    await span.press("Tab");
  };

  const before = measure(initial, 12);
  const editing = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  try {
    await open(editing, url, "v1");
    await showWidth(editing, 12);
    await editing.getByRole("tab", { name: /^Parameters/ }).press("Enter");
    const save = editing.getByRole("button", { name: "Save as next version" });
    await editing.getByLabel("Your name").fill("Test");
    await editing.getByLabel("Why").fill("Widen the named flange base");
    const originalDisk = disk();
    await resize(editing, "0");
    await editing.locator('.timeline [data-step="Base"][data-state="broken"]').waitFor();
    const [rejected] = await Promise.all([
      editing.waitForResponse((response) => new URL(response.url()).pathname === "/api/save"),
      save.press("Enter"),
    ]);
    assert.equal(rejected.status(), 400);
    const refusal = editing.getByRole("alert").filter({ hasText: /^Not saved:.*width and height must be sizes above 0/ });
    await refusal.waitFor();
    t.diagnostic((await refusal.innerText()).trim());
    assert.deepEqual((await catalogue(editing)).map(({ version }) => version), ["v1"]);
    assert.deepEqual(disk(), originalDisk);

    await resize(editing, "13");
    await showWidth(editing, 13);
    const [accepted] = await Promise.all([
      editing.waitForResponse((response) => new URL(response.url()).pathname === "/api/save"),
      save.press("Enter"),
    ]);
    assert.equal(accepted.status(), 200);
    await editing.getByRole("status").filter({ hasText: /^Saved v2 / }).waitFor();
  } finally {
    await editing.close();
  }
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));

  const serverUrl = new URL("../../server/src/server.ts", import.meta.url).href;
  const restarted = spawn(process.execPath, [...process.execArgv, "--input-type=module", "--eval", `
    const { start } = await import(${JSON.stringify(serverUrl)});
    const server = await start(0);
    process.send(server.address().port);
    process.once("message", () => server.close(() => process.disconnect()));
  `], { stdio: ["ignore", "ignore", "inherit", "ipc"] });
  const exited = once(restarted, "exit");
  try {
    const port = await Promise.race([
      once(restarted, "message").then(([port]) => port),
      exited.then(([code]) => { throw new Error(`Restarted test server exited before listening (${code})`); }),
    ]);
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    try {
      await open(page, `http://127.0.0.1:${port}/`, "v2");
      await showWidth(page, 13);
      const saved = (await catalogue(page)).find(({ version }) => version === "v2");
      assert.ok(saved);
      assert.deepEqual(saved.drawn, drawn);
      assert.deepEqual(saved.sizes, [{ name: "span", value: 13 }]);
      const after = measure(saved, 13);
      assert.equal(after.id, before.id);
      t.diagnostic(JSON.stringify({ formula: "span", before, after }));

      await page.locator('.timeline [data-step="Base"]').press("Enter");
      assert.equal(await page.getByLabel("Width", { exact: true }).inputValue(), "span");
      await page.getByRole("tab", { name: /^Parameters/ }).press("Enter");
      await resize(page, "14");
      await showWidth(page, 14);
    } finally {
      await page.close();
    }
  } finally {
    if (restarted.connected) restarted.send("stop");
    await exited;
  }
  assert.deepEqual(fs.readFileSync(originalPath), original);
});
