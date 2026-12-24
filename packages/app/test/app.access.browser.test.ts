// QA Round B (12 Dec QA report): the app must work for people who use it a different way than the shop's big screen:
// narrow windows and phones (RESP-01), and the later findings added here. In a real browser against a data folder
// of its own.
import { test, before, after, afterEach } from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { chromium, type Browser, type Page } from "playwright";
import { SCHEMA, sketchTools, tableLeg, type Design } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-app-access-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const server_ = await import("../../server/src/server.ts");
const { start, designs } = server_;
const { buildApp } = await import("../build.mjs");

let server: http.Server, browser: Browser, url = "";
before(async () => {
  await buildApp();
  server = await start(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
});
after(async () => { await browser?.close(); server?.close(); fs.rmSync(data, { recursive: true, force: true }); });
// A test that fails leaves no page open: each one keeps drawing 3D in software and would slow every test after it.
afterEach(async () => { for (const c of browser?.contexts() ?? []) for (const pg of c.pages()) await pg.close().catch(() => {}); });

async function open(width = 1400, height = 900): Promise<Page> {
  const p = await browser.newPage({ viewport: { width, height }, reducedMotion: "reduce" });
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  await p.goto(url);
  await p.waitForSelector(".badge");
  await p.waitForSelector(".meta", { state: "attached" });
  return p;
}

for (const [w, h] of [[375, 812], [683, 728]] as const) {
  test(`narrow windows: the side panel sits above the timeline and nothing scrolls sideways (${w} x ${h})`, async () => {
    const p = await open(w, h);
    const m = await p.evaluate(() => {
      const r = (s: string) => document.querySelector(s)!.getBoundingClientRect();
      return { asideBottom: r("aside").bottom, asideH: r("aside").height, timelineTop: r(".timeline").top, viewH: r(".view").height,
        scroll: document.documentElement.scrollWidth, inner: window.innerWidth, innerH: window.innerHeight };
    });
    assert.ok(m.asideBottom <= m.timelineTop + 0.5, `aside bottom ${m.asideBottom} is under the timeline top ${m.timelineTop}`);
    assert.ok(m.asideH >= 0.3 * m.innerH, `aside height ${m.asideH} of ${m.innerH}`);
    assert.ok(m.viewH >= 0.35 * m.innerH, `3D view height ${m.viewH} of ${m.innerH}`);
    assert.ok(m.scroll <= m.inner, `page scrolls sideways: ${m.scroll} > ${m.inner}`);
    await p.close();
  });
}

/** Count piece pixels (the background is a cool grey-blue gradient, the piece is warm) in the canvas's 2 px edge columns and rows. */
async function edgePixels(p: Page): Promise<number> {
  const shot = await (await p.$(".view canvas"))!.screenshot();
  return p.evaluate(async (b64) => {
    const bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const img = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    const c = new OffscreenCanvas(img.width, img.height), g = c.getContext("2d")!;
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, img.width, img.height).data;
    const at = (x: number, y: number) => { const i = (y * img.width + x) * 4; return [d[i], d[i + 1], d[i + 2]]; };
    let n = 0;
    for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
      if (x >= 2 && x < img.width - 2 && y >= 2 && y < img.height - 2) continue;
      const q = at(x, y);
      if (q[0]! - q[2]! > 5) n++; // the background is a cool grey-blue gradient; the piece is warm wood
    }
    return n;
  }, shot.toString("base64"));
}

for (const [w, h] of [[768, 1024], [960, 1000]] as const) {
  test(`Fit frames the whole piece in a narrow view (${w} x ${h})`, async () => {
    const p = await open(w, h);
    await p.getByRole("button", { name: "Fit", exact: true }).click();
    await p.waitForTimeout(300);
    assert.equal(await edgePixels(p), 0, "piece pixels touch the canvas edge after Fit");
    await p.close();
  });
}

test("the piece still fits after the window narrows, without touching the camera", async () => {
  const p = await open(1400, 900);
  await p.setViewportSize({ width: 768, height: 1024 });
  await p.waitForTimeout(500);
  assert.equal(await edgePixels(p), 0, "piece pixels touch the canvas edge after the resize");
  await p.close();
});

test("the style sheet has balanced braces, so rules added later cannot land inside a media query", () => {
  const css = fs.readFileSync(new URL("../src/style.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  let depth = 0;
  for (const ch of css) {
    if (ch === "{") depth++;
    if (ch === "}") { depth--; assert.ok(depth >= 0, "stray closing brace in style.css"); }
  }
  assert.equal(depth, 0, "unclosed brace in style.css");
});

// A11Y-01: focus goes into an editor when it opens and comes back out to the part (or the button) when it closes.
const active = (p: Page) => p.evaluate(() => {
  const a = document.activeElement as HTMLElement | null;
  const row = a?.closest("tr");
  return { tag: a?.tagName ?? "", label: a?.getAttribute("aria-label") ?? "", text: a?.textContent ?? "", draw: a?.hasAttribute("data-draw-plate") || a?.hasAttribute("data-draw-member") || false,
    rowText: row?.querySelector("td")?.textContent ?? "", panel: a?.getAttribute("data-panel-draw") ?? "", inAside: !!a?.closest("aside"),
    frame: a?.hasAttribute("data-draw-frame") ?? false };
});

test("Enter on Draw a plate puts focus in the plate's Name box; Make it a part moves it to that plate's Edit button", async () => {
  const p = await open();
  await p.locator("[data-draw-plate]").focus();
  await p.keyboard.press("Enter");
  await p.getByLabel("Name", { exact: true }).waitFor();
  assert.equal((await active(p)).label, "Name", "focus should be in the Name box");
  await p.getByLabel("Name", { exact: true }).fill("Focus Plate");
  await p.getByRole("button", { name: "Make it a part" }).focus();
  await p.keyboard.press("Enter");
  await p.locator(".sketch .drawn").waitFor();
  const a = await active(p);
  assert.equal(a.tag, "BUTTON", "focus fell to the page");
  assert.equal(a.text, "Edit");
  assert.match(a.rowText, /Focus Plate/);
  await p.close();
});

test("Enter on Draw a member puts focus in the member's Name box; Make it a part moves it to that member's Edit button", async () => {
  const p = await open();
  await p.locator("[data-draw-member]").focus();
  await p.keyboard.press("Enter");
  await p.getByLabel("Name", { exact: true }).waitFor();
  assert.equal((await active(p)).label, "Name", "focus should be in the Name box");
  await p.getByLabel("Name", { exact: true }).fill("Focus Rail");
  await p.getByRole("button", { name: "Make it a part" }).focus();
  await p.keyboard.press("Enter");
  await p.locator(".sketch .drawn").waitFor();
  const a = await active(p);
  assert.equal(a.tag, "BUTTON", "focus fell to the page");
  assert.equal(a.text, "Edit");
  assert.match(a.rowText, /Focus Rail/);
  await p.close();
});

// Final review fix 5: back to the panel's own Draw a plate (or Draw a member), where the editor was, not the toolbar's:
// from the toolbar a keyboard user walks some 40 Tabs back to the panel (the A11Y-01 complaint).
for (const kind of ["plate", "member"] as const) {
  test(`Cancel and Take out leave focus on the panel's Draw a ${kind}, not the toolbar's`, async () => {
    const p = await open();
    const list = kind === "plate" ? ".sketch .drawn" : ".members .drawn";
    await p.locator(`[data-draw-${kind}]`).click();
    await p.getByLabel("Name", { exact: true }).waitFor();
    await p.getByRole("button", { name: "Cancel" }).focus();
    await p.keyboard.press("Enter");
    await p.waitForFunction(() => !document.querySelector("#plate-name, #member-name"));
    let a = await active(p);
    assert.equal(a.panel, kind, `after Cancel focus is on ${a.tag} "${a.text}"`);
    assert.equal(a.inAside, true, "after Cancel focus is in the panel");
    await p.locator(`[data-draw-${kind}]`).click();
    await p.getByRole("button", { name: "Make it a part" }).click();
    await p.locator(list).waitFor();
    await p.locator(list).getByRole("button", { name: "Take out" }).focus();
    await p.keyboard.press("Enter");
    await p.waitForFunction((s) => !document.querySelector(s), list);
    a = await active(p);
    assert.equal(a.panel, kind, `after Take out focus is on ${a.tag} "${a.text}"`);
    assert.equal(a.inAside, true, "after Take out focus is in the panel");
    await p.close();
  });
}

// Final review fix 2: the frame form and New from scratch never drop focus to the page.
test("Draw a frame puts focus in Frame name; Cancel leaves it on Draw a frame; Make the frame moves it to the first new tube's Edit", async () => {
  const p = await open();
  await p.getByRole("tab", { name: /^Members/ }).click();
  await p.locator("[data-draw-frame]").focus();
  await p.keyboard.press("Enter");
  await p.getByLabel("Frame name", { exact: true }).waitFor();
  assert.equal((await active(p)).label, "Frame name", "focus should be in the Frame name box");
  await p.getByRole("group", { name: "Frame from a rectangle" }).getByRole("button", { name: "Cancel" }).focus();
  await p.keyboard.press("Enter");
  await p.waitForFunction(() => !document.querySelector(".frame-form"));
  let a = await active(p);
  assert.equal(a.frame, true, `after Cancel focus is on ${a.tag} "${a.text}"`);
  await p.locator("[data-draw-frame]").click();
  await p.getByLabel("Frame name", { exact: true }).fill("Focus Frame");
  await p.getByRole("button", { name: "Make the frame" }).focus();
  await p.keyboard.press("Enter");
  // The note clears itself after 4 s, so it is read in the same step that waits for it (CI run 49376624946, shard 1).
  await p.waitForFunction(() => document.querySelector("[role=status][data-news]")?.textContent === "Focus Frame is now 4 parts");
  await p.locator(".members .drawn").waitFor();
  a = await active(p);
  assert.equal(a.tag, "BUTTON", "focus fell to the page");
  assert.equal(a.text, "Edit");
  assert.match(a.rowText, /^Focus Frame Bottom/);
  await p.close();
});

test("New from scratch: Cancel puts focus on the panel's Draw a plate, never the page", async () => {
  const p = await open();
  await p.locator("[data-new-scratch]").click();
  await p.getByLabel("Customer").waitFor();
  await p.getByRole("form", { name: "New design from scratch" }).getByRole("button", { name: "Cancel" }).focus();
  await p.keyboard.press("Enter");
  await p.waitForFunction(() => !document.querySelector(".new-scratch"));
  const a = await active(p);
  assert.equal(a.panel, "plate", `after Cancel focus is on ${a.tag} "${a.text}"`);
  await p.close();
});

test("New from scratch: focus lands on Customer, and after Start drawing in the new plate's Name box", async () => {
  const p = await open();
  await p.locator("[data-new-scratch]").click();
  await p.getByLabel("Customer").waitFor();
  assert.equal(await p.evaluate(() => document.activeElement?.id), "new-customer");
  await p.getByLabel("Customer").fill("Shop Stock");
  await p.getByLabel("Job").fill("Focus");
  await p.getByLabel("Item").fill("Focus Bracket");
  await p.getByRole("button", { name: "Start drawing" }).click();
  await p.locator(".sketch-view").waitFor();
  assert.equal((await active(p)).label, "Name");
  await p.close();
});

// A11Y-02: the tabs, the headings, the errors and the news are announced, not only coloured.
test("the side-panel tabs are a tablist, and the open one is selected and underlined", async () => {
  const p = await open();
  const list = p.getByRole("tablist");
  assert.equal(await list.getByRole("tab").count(), 7);
  const names = (await list.getByRole("tab").allTextContents()).map((t) => t.replace(/ \(.*\)$/, ""));
  assert.deepEqual(names, ["Parameters", "Sketch", "Members", "Part", "Parts", "Cut list", "Checks"]);
  await p.getByRole("tab", { name: "Cut list" }).click();
  const sel = p.getByRole("tab", { selected: true });
  assert.equal(await sel.count(), 1);
  assert.equal(await sel.textContent(), "Cut list");
  const line = await sel.evaluate((el) => getComputedStyle(el).borderBottomStyle + " " + getComputedStyle(el).borderBottomWidth);
  assert.match(line, /^solid [2-9]px/, `the open tab needs an underline, got ${line}`);
  await p.close();
});

test("Measure says whether it is on", async () => {
  const p = await open();
  assert.equal(await p.getByRole("button", { name: "Measure", pressed: false }).count(), 1);
  await p.getByRole("button", { name: "Measure" }).click();
  assert.equal(await p.getByRole("button", { name: "Measure", pressed: true }).count(), 1);
  await p.close();
});

test("single-letter keys can be turned off in the Keys sheet, and the choice is remembered (A11Y-04)", async () => {
  const p = await open();
  const theme = () => p.evaluate(() => document.documentElement.dataset.theme);
  await p.getByRole("button", { name: "Keys" }).click();
  const sw = p.getByRole("checkbox", { name: "Single-letter keys" });
  assert.equal(await sw.isChecked(), true, "on by default");
  await sw.uncheck();
  await p.getByRole("button", { name: "Keys" }).click();
  const before = await theme();
  await p.getByRole("button", { name: "Measure" }).focus();
  await p.keyboard.press("d");
  assert.equal(await theme(), before, "d must do nothing while single-letter keys are off");
  await p.reload();
  await p.waitForSelector(".badge");
  await p.getByRole("button", { name: "Keys" }).click();
  assert.equal(await p.getByRole("checkbox", { name: "Single-letter keys" }).isChecked(), false, "the switch stays off after a reload");
  await p.getByRole("checkbox", { name: "Single-letter keys" }).check();
  await p.getByRole("button", { name: "Keys" }).click();
  await p.getByRole("button", { name: "Measure" }).focus();
  await p.keyboard.press("d");
  assert.notEqual(await theme(), before, "d works again once the switch is back on");
  await p.close();
});

test('"?" obeys the single-letter keys switch (Round B carry 1, WCAG 2.1.4)', async () => {
  const p = await open();
  await p.getByRole("button", { name: "Keys" }).click();
  await p.getByRole("checkbox", { name: "Single-letter keys" }).uncheck();
  await p.getByRole("button", { name: "Keys" }).click();
  await p.getByRole("button", { name: "Measure" }).focus();
  await p.keyboard.press("?");
  assert.equal(await p.getByRole("checkbox", { name: "Single-letter keys" }).count(), 0, "? must not open the keys list while the switch is off");
  await p.getByRole("button", { name: "Keys" }).click();
  assert.equal(await p.getByRole("checkbox", { name: "Single-letter keys" }).count(), 1, "the Keys button still opens it");
  await p.close();
});

test("the side panel's tabs move with the arrow keys, and only the open tab is in the Tab order (Round B carry 2)", async () => {
  const p = await open();
  const tabs = p.getByRole("tab");
  const names = await tabs.allTextContents();
  assert.ok(names.length >= 3);
  await p.getByRole("tab", { name: /^Checks/ }).click();
  const open_ = () => p.locator('[role="tab"][aria-selected="true"]').textContent();
  assert.match((await open_())!, /^Checks/);
  assert.equal(await p.locator('[role="tab"][tabindex="0"]').count(), 1);
  assert.equal(await p.locator('[role="tab"][tabindex="-1"]').count(), names.length - 1);
  await p.keyboard.press("ArrowLeft");
  assert.equal((await open_())!.replace(/ \(.*/, ""), "Cut list", "Left goes to the tab before");
  assert.equal(await p.evaluate(() => document.activeElement?.getAttribute("role")), "tab", "focus moves with it");
  await p.keyboard.press("Home");
  assert.match((await open_())!, /^Parameters/);
  await p.keyboard.press("End");
  assert.match((await open_())!, /^Checks/);
  await p.keyboard.press("ArrowRight");
  assert.match((await open_())!, /^Parameters/, "Right after the last tab wraps to the first");
  await p.close();
});

test("a template list that fails to load says so in plain words, with Try again (Round B carry 3)", async () => {
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  let fail = true;
  await p.route("**/api/templates", (r) => fail ? r.fulfill({ status: 500, body: "boom" }) : r.continue());
  await p.goto(url);
  await p.waitForSelector(".badge");
  const alert = p.getByRole("alert").filter({ hasText: "templates" });
  await alert.waitFor();
  assert.match((await alert.textContent())!, /could not be loaded/);
  fail = false;
  await alert.getByRole("button", { name: "Try again" }).click();
  await alert.waitFor({ state: "detached" });
  await p.close();
});

test("Ctrl+K, the header button or the spacebar in the 3D view finds a tool by name; Enter runs it, Escape closes (H0 search)", async () => {
  const p = await open();
  const dlg = p.getByRole("dialog", { name: "Find a tool" });
  await p.keyboard.press("Control+k");
  await dlg.waitFor();
  // The box has focus as soon as it shows (not a frame later), so a key typed at once is not lost.
  assert.equal(await dlg.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Find a tool");
  await p.keyboard.type("meas");
  assert.deepEqual(await dlg.getByRole("option").allTextContents(), ["Measure"], "filtered as you type");
  await p.keyboard.press("Enter");
  await dlg.waitFor({ state: "detached" });
  assert.equal(await p.getByRole("button", { name: "Measure", pressed: true }).count(), 1, "Enter turned Measure on");
  await p.getByRole("button", { name: "Find a tool" }).click();
  await dlg.waitFor();
  await p.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Find a tool"); // typed keys are lost until the box has focus
  assert.ok((await dlg.getByRole("option").count()) >= 8, "every tool is listed when the box is empty");
  await p.keyboard.type("zzz");
  assert.equal(await dlg.getByRole("option").count(), 0);
  assert.match((await dlg.textContent())!, /No tool called/);
  await p.keyboard.press("Escape");
  await dlg.waitFor({ state: "detached" });
  await p.locator("canvas").first().focus();
  await p.keyboard.press("Space");
  await dlg.waitFor();
  await p.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Find a tool"); // keys pressed before the box has focus are lost
  await p.keyboard.press("Escape");
  await dlg.waitFor({ state: "detached" }); // else the box can still be closing when the count below is read
  await p.getByRole("button", { name: "Keys" }).click();
  await p.getByRole("checkbox", { name: "Single-letter keys" }).uncheck();
  await p.getByRole("button", { name: "Keys" }).click();
  await p.locator("canvas").first().focus();
  await p.keyboard.press("Space");
  assert.equal(await dlg.count(), 0, "the spacebar obeys the letter-keys switch");
  await p.keyboard.press("Control+k");
  await dlg.waitFor();
  await p.close();
});

test("one h1 names the app and every panel has an h2", async () => {
  const p = await open();
  assert.equal(await p.getByRole("heading", { level: 1 }).count(), 1);
  assert.match((await p.getByRole("heading", { level: 1 }).textContent())!, /Ivaldi CAD/);
  for (const t of ["Parameters", "Sketch", "Members", "Part", "Parts", "Cut list", "Checks"]) {
    await p.getByRole("tab", { name: new RegExp(`^${t}( \\(|$)`) }).click();
    assert.equal(await p.locator("aside").getByRole("heading", { level: 2 }).count(), 1, `${t} panel has one h2`);
  }
  await p.close();
});

test("a build error is an alert", async () => {
  const p = await open();
  const f = path.join(data, "Broken coffee table.json");
  fs.writeFileSync(f, JSON.stringify({ schema: SCHEMA, customer: "Test", job: "Broken", item: "Coffee table", version: "v1", qty: 1, template: tableLeg.ID, params: { kind: "coffee", wings: 2 }, overrides: [] }));
  await p.locator("input[type=file]").setInputFiles(f);
  await p.locator("aside p.error").waitFor();
  const alert = p.locator("aside").getByRole("alert");
  assert.equal(await alert.count(), 1);
  assert.equal(await alert.textContent(), await p.locator("aside p.error").textContent());
  await p.close();
});

/**
 * Record every text the status line shows, as it is set. The line clears itself 4 s after it shows, and a page busy drawing 3D in software
 * can go over 4 s between two polls, so a wait on "the line says this now" missed it and timed out (CI test (3), 15 Dec 2026).
 * The observer runs right after each change, so the history cannot miss a text.
 */
const watchNews = (p: Page) => p.evaluate(() => {
  const el = document.querySelector("[role=status][data-news]")!, seen: string[] = [];
  (window as unknown as { __news: string[] }).__news = seen;
  new MutationObserver(() => { if (el.textContent) seen.push(el.textContent); }).observe(el, { childList: true, characterData: true, subtree: true });
});
/** Wait until the status line has said exactly this (it is in the history, whether or not it is still showing). */
const said = (p: Page, text: string) => p.waitForFunction((t) => (window as unknown as { __news?: string[] }).__news?.includes(t), text, { timeout: 30000 });

test("the news after Make it a part, Update the part and Take out is in one status line", async () => {
  const p = await open();
  await watchNews(p);
  await p.locator("[data-draw-plate]").click();
  await p.getByRole("button", { name: "Make it a part" }).click();
  await p.locator(".sketch .drawn").waitFor();
  await said(p, "Plate 1 is now a part");
  await p.locator(".sketch .drawn").getByRole("button", { name: "Edit" }).click();
  await p.getByRole("button", { name: "Update the part" }).click();
  await p.locator(".sketch .drawn").waitFor();
  await said(p, "Plate 1 updated");
  await p.locator(".sketch .drawn").getByRole("button", { name: "Take out" }).click();
  await p.waitForFunction(() => !document.querySelector(".sketch .drawn"));
  await said(p, "Plate 1 taken out");
  await p.close();
});

test("updating the same part twice says it twice (the line is cleared between)", async () => {
  const p = await open();
  const news = p.locator("[role=status][data-news]");
  await p.locator("[data-draw-plate]").click();
  await p.getByRole("button", { name: "Make it a part" }).click();
  await p.locator(".sketch .drawn").waitFor();
  await p.evaluate(() => {
    const w = window as unknown as { said: string[] };
    w.said = [];
    const el = document.querySelector("[data-news]")!;
    new MutationObserver(() => { w.said.push(el.textContent ?? ""); }).observe(el, { childList: true, characterData: true, subtree: true });
  });
  for (let k = 0; k < 2; k++) {
    await p.locator(".sketch .drawn").getByRole("button", { name: "Edit" }).click();
    await p.getByRole("button", { name: "Update the part" }).click();
    await news.filter({ hasText: "Plate 1 updated" }).waitFor();
    await p.locator(".sketch .drawn").waitFor();
    if (k === 0) await p.waitForTimeout(100);
  }
  const said = await p.evaluate(() => (window as unknown as { said: string[] }).said);
  assert.equal(said.filter((t) => t === "Plate 1 updated").length, 2, JSON.stringify(said));
  assert.ok(said.includes(""), "cleared between the two");
  await p.close();
});

/** WCAG contrast of every visible accent button and green tag, in both looks (A11Y-03). */
for (const look of ["light", "dark"] as const) {
  test(`every accent button and the PASS tag pass 4.5:1 in the ${look} look`, async () => {
    const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
    await p.addInitScript((l) => { localStorage.setItem("ivaldi.explodeUsed", "yes"); localStorage.setItem("ivaldi.theme", l); }, look);
    await p.goto(url);
    await p.waitForSelector(".badge");
    await p.getByRole("tab", { name: "Sketch" }).click();
    await p.locator("aside").getByRole("button", { name: "Draw a plate" }).click();
    const ratios = async () => p.evaluate(() => {
      const lum = (c: string) => {
        const [r, g, b] = (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
      };
      const out: { what: string; ratio: number }[] = [];
      for (const el of document.querySelectorAll("button.on, button.primary, .badge.good, .checks .pass .state")) {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        const cs = getComputedStyle(el), a = lum(cs.color), b = lum(cs.backgroundColor);
        out.push({ what: `${el.className} ${el.textContent}`.trim(), ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) });
      }
      return out;
    });
    const seen = [...await ratios()];
    await p.getByRole("tab", { name: "Checks" }).click();
    seen.push(...await ratios());
    assert.ok(seen.some((s) => /state/.test(s.what)), "the PASS tag was not found");
    assert.ok(seen.some((s) => /primary|on/.test(s.what)), "no accent button was found");
    for (const s of seen) assert.ok(s.ratio >= 4.5, `${look}: ${s.what} is ${s.ratio.toFixed(2)}:1`);
    await p.close();
  });
}

test("every parts-tree open arrow and eye is at least 24 x 24 px (A11Y-05)", async () => {
  const p = await open();
  const small = await p.evaluate(() => [...document.querySelectorAll(".browser .caret, .browser .eye")].map((e) => { const b = e.getBoundingClientRect(); return { cls: e.className, w: b.width, h: b.height }; }).filter((b) => b.w < 24 || b.h < 24));
  const n = await p.locator(".browser .caret, .browser .eye").count();
  assert.ok(n > 0, "the tree has arrows and eyes");
  assert.deepEqual(small, [], "targets under 24 x 24");
  await p.close();
});

for (const [w, h] of [[4, 4], [48, 4]] as const) {
  test(`sketch size labels render at 11 px or more on a ${w} x ${h} plate (A11Y-06)`, async () => {
    const p = await open();
    await p.locator("[data-draw-plate]").click();
    await p.locator(".sketch-view").waitFor();
    for (const [label, v] of [["Width", String(w)], ["Height", String(h)]] as const) { const i = p.getByLabel(label, { exact: true }); await i.fill(v); await i.press("Enter"); }
    await p.getByRole("button", { name: "Add a hole" }).click();
    await p.waitForTimeout(200);
    const sizes = await p.evaluate(() => [...document.querySelectorAll(".sketch-view text")].map((t) => ({ text: t.textContent, px: (t as SVGTextElement).getScreenCTM()!.a * parseFloat(t.getAttribute("font-size")!) })));
    assert.ok(sizes.length >= 3, "the sketch has size labels");
    const low = sizes.filter((s) => s.px < 11);
    assert.deepEqual(low, [], "labels under 11 px");
    await p.close();
  });
}

test("UX-05: the coffee table's settings are named in plain words, show the default in use, and fold their help behind More", async () => {
  const p = await open();
  await p.getByLabel("Design").selectOption(String(designs().findIndex((d) => /^Coffee table/.test(d.name))));
  await p.getByRole("tab", { name: "Parameters", exact: true }).click();
  await p.locator(".params .param").first().waitFor();
  const rows = await p.locator(".params .param").evaluateAll((els) => els.map((e) => ({
    name: (e as HTMLElement).dataset.name!, label: e.querySelector("label")!.textContent!, title: e.querySelector("label")!.getAttribute("title"),
  })));
  for (const r of rows) {
    assert.ok(/^[A-Z][^_]*$/.test(r.label), `${r.name} is shown as "${r.label}"`);
    assert.equal(r.title, r.name, `${r.name}: the code name is the tooltip`);
  }
  assert.equal(rows.find((r) => r.name === "L")!.label, "Length");
  const length = p.getByLabel("Length", { exact: true });
  assert.equal(await length.inputValue(), "", "nothing typed: the default is in use");
  assert.equal((await p.locator(".param[data-name=L] .in-use").textContent())?.trim(), "48 (coffee default)");
  for (const n of ["D", "H"]) assert.match((await p.locator(`.param[data-name=${n}] .in-use`).textContent()) ?? "", /^\d[\d-/. ]* \(coffee default\)$/);
  assert.match((await p.locator(".param[data-name=lower] option").first().textContent()) ?? "", /^default \(/);
  // Help: one short line, the rest behind More.
  const row = p.locator(".param[data-name=legs]");
  const short = (await row.locator(".about").textContent())!.trim();
  assert.ok(short.length > 0 && short.length <= 110 && !short.includes(";"), `short help: ${short}`);
  const more = row.getByRole("button", { name: "More", exact: true });
  assert.equal(await more.getAttribute("aria-expanded"), "false");
  const before = await row.locator(".about-more").count();
  assert.equal(before, 0);
  await more.click();
  assert.equal(await row.locator(".about-more").count(), 1);
  assert.equal(await row.getByRole("button", { name: "Less", exact: true }).getAttribute("aria-expanded"), "true");
  await p.close();
});

// UX-04 and UX-07 (QA Round B): a refusal says what to fix, and an empty design is not all green.
test("UX-04: Start drawing with the boxes empty says one thing and marks every empty box", async () => {
  const p = await open();
  await p.locator("[data-new-scratch]").click();
  const form = p.getByRole("form", { name: "New design from scratch" });
  await form.getByRole("button", { name: "Start drawing" }).click();
  const said = form.locator(".refusal");
  await said.waitFor();
  assert.equal(await said.textContent(), "Fill in Customer, Job and Item");
  for (const k of ["Customer", "Job", "Item"]) assert.equal(await form.getByLabel(k).getAttribute("aria-invalid"), "true", k);
  await form.getByLabel("Customer").fill("Fill Co");
  assert.equal(await form.getByLabel("Customer").getAttribute("aria-invalid"), null, "typing clears the mark");
  await p.close();
});

test("UX-04: a hole off the plate says how to fix it, and the bar points at the message", async () => {
  const p = await open();
  await p.locator("[data-draw-plate]").click();
  await p.getByRole("button", { name: "Add a hole" }).click();
  const x = p.getByLabel("Hole 1 x", { exact: true });
  await x.fill("100");
  await x.press("Enter");
  const said = p.locator(".sketch .refusal");
  await said.first().waitFor();
  assert.match((await said.allTextContents()).join(" "), /move hole 1 or make the plate bigger/i);
  assert.equal(await p.locator(".sketch .savebar .count").last().textContent(), "Fix the problem above first");
  await p.close();
});

// Final review fix 3: core writes the position with its decimal point ("at 4.5, 2"), which the how-to-fix line missed.
test("UX-04: a hole off the plate at a position with a decimal point says how to fix it", async () => {
  const p = await open();
  await p.locator("[data-draw-plate]").click();
  await p.getByRole("button", { name: "Add a hole" }).click();
  const x = p.getByLabel("Hole 1 x", { exact: true });
  await x.fill("4.5");
  await x.press("Enter");
  const said = p.locator(".sketch .refusal");
  await said.first().waitFor();
  const t = (await said.allTextContents()).join(" ");
  assert.match(t, /hole 1 at 4\.5, 2 runs off the plate\./, t);
  assert.match(t, /move hole 1 or make the plate bigger/i, t);
  await p.close();
});

test("UX-04: a slot off a shaped plate's edge says how to fix it", async () => {
  const p = await open();
  await p.locator("[data-draw-plate]").click();
  await p.getByLabel("Corners", { exact: true }).selectOption("chamfer");
  const c = p.getByLabel("Chamfer", { exact: true });
  await c.fill("1");
  await c.press("Enter");
  await p.getByRole("button", { name: "Add a slot" }).click();
  for (const [label, v] of [["Slot 1 x", "0.9"], ["Slot 1 y", "0.25"]] as const) { const i = p.getByLabel(label, { exact: true }); await i.fill(v); await i.press("Enter"); }
  const said = p.locator(".sketch .refusal");
  await said.first().waitFor();
  const t = (await said.allTextContents()).join(" ");
  assert.match(t, /slot 1 at 0\.9, 0\.25 runs off the plate's edge\./, t);
  assert.match(t, /move slot 1 or make the plate bigger/i, t);
  await p.close();
});

// Final review fix 4: a refusal names a setting by the words on its box, never by its code name ("top_t", "low_z", L).
const LEG_CODES = ["kind", "L", "D", "H", "legs", "top_wood", "top_t", "lower", "low_z", "stretcher_z", "finish", "color"];
const noSettingCodes = (t: string) => {
  for (const c of LEG_CODES) assert.ok(!t.includes(`"${c}"`), `"${c}" in: ${t}`);
  assert.ok(!/(^|[.:] )[LDH] /.test(t), `a one-letter setting in: ${t}`);
  assert.ok(!/top_t|low_z|stretcher_z|top_wood/.test(t), `a code name in: ${t}`);
};

test("UX-04: the Parameters panel's refusals name each setting as its box does", async () => {
  const p = await open();
  await p.getByLabel("Design").selectOption(String(designs().findIndex((d) => /^Coffee table/.test(d.name))));
  await p.getByRole("tab", { name: "Parameters", exact: true }).click();
  const said = p.locator(".params .refusal");
  for (const [label, v, want] of [
    ["Length", "20", /^Length is the long side/],
    ["Top thickness", "5", /^"Top thickness" is the top's thickness/],
    ["Low frame height", "40", /Lower "Low frame height", or make the table taller\.$/],
  ] as const) {
    const box = p.getByLabel(label, { exact: true });
    await box.fill(v);
    await box.press("Enter");
    // Wait for this box's own refusal: a bare waitFor met the previous box's message still on screen (CI, 15 Dec 2026).
    await said.filter({ hasText: want }).waitFor({ timeout: 10000 });
    const t = (await said.textContent())!;
    assert.match(t, want, t);
    noSettingCodes(t);
    await p.getByRole("button", { name: "Undo changes" }).click();
    await said.waitFor({ state: "detached" });
  }
  await p.close();
});

test("UX-04: a design file with a setting the template does not know lists its settings by their labels", async () => {
  const p = await open();
  const f = path.join(data, "Wings coffee table.json");
  fs.writeFileSync(f, JSON.stringify({ schema: SCHEMA, customer: "Test", job: "Wings", item: "Coffee table", version: "v1", qty: 1, template: tableLeg.ID, params: { kind: "coffee", wings: 2 }, overrides: [] }));
  await p.locator("input[type=file]").setInputFiles(f);
  const err = p.locator("aside p.error");
  await err.waitFor();
  await p.waitForFunction(() => /Its settings/.test(document.querySelector("aside p.error")?.textContent ?? ""));
  const t = (await err.textContent())!;
  assert.match(t, /no setting called "wings"\. Its settings: Kind of table, Length, Depth, Height, Legs, Top wood, Top thickness, /, t);
  noSettingCodes(t);
  await p.close();
});

test("UX-04: New from scratch names the box it refuses as the form does, and marks that box", async () => {
  const p = await open();
  await p.locator("[data-new-scratch]").click();
  const form = p.getByRole("form", { name: "New design from scratch" });
  await form.getByLabel("Customer").fill("Shop/Stock");
  await form.getByLabel("Job").fill("Slash");
  await form.getByLabel("Item").fill("Bracket");
  await form.getByRole("button", { name: "Start drawing" }).click();
  const said = form.locator(".refusal");
  await said.waitFor();
  const t = (await said.textContent())!;
  assert.match(t, /^"Customer" has a "\/"/, t);
  assert.ok(!/"(customer|job|item)"/.test(t), `code name in: ${t}`);
  assert.equal(await form.getByLabel("Customer").getAttribute("aria-invalid"), "true", "the refused box is marked");
  for (const k of ["Job", "Item"]) assert.equal(await form.getByLabel(k).getAttribute("aria-invalid"), null, `${k} is not marked`);
  await form.getByLabel("Customer").fill("Shop Stock");
  assert.equal(await form.getByLabel("Customer").getAttribute("aria-invalid"), null, "typing clears the mark");
  await form.getByLabel("Item").fill("Bracket.");
  await form.getByRole("button", { name: "Start drawing" }).click();
  await said.waitFor();
  const u = (await said.textContent())!;
  assert.match(u, /^"Item" must not start or end with a space or a dot/, u);
  assert.equal(await form.getByLabel("Item").getAttribute("aria-invalid"), "true");
  assert.equal(await form.getByLabel("Customer").getAttribute("aria-invalid"), null);
  await p.close();
});

test("UX-04: a house template saved for a customer the server refuses is named as the Who it is for box names it", async () => {
  const p = await open();
  await p.getByLabel("Design").selectOption(String(designs().findIndex((d) => /^Coffee table/.test(d.name))));
  await p.getByRole("tab", { name: "Parameters", exact: true }).click();
  await p.getByLabel("Length", { exact: true }).fill("50");
  await p.getByLabel("Length", { exact: true }).press("Enter");
  await p.getByLabel("Your name").fill("Tester");
  await p.getByLabel("Why", { exact: true }).fill("testing");
  const whom = p.getByRole("group", { name: "Who it is for" });
  await whom.getByLabel("Customer").fill("Shop/Stock");
  await whom.getByLabel("Job").fill("Slash");
  await whom.getByLabel("Item").fill("Table");
  await p.getByRole("button", { name: /^Save as/ }).click();
  const alert = p.locator(".refusal[role=alert]").filter({ hasText: "Save refused." });
  await alert.waitFor();
  const t = (await alert.textContent())!;
  assert.match(t, /"Customer" has a "\/"/, t);
  assert.ok(!/"(customer|job|item)"/.test(t), `code name in: ${t}`);
  await p.close();
});

test("UX-04: a box refused for its size is marked invalid and red, and the bar says to fix the size in red", async () => {
  const p = await open();
  await p.locator("[data-draw-plate]").click();
  const w = p.getByLabel("Width", { exact: true }).first();
  const plain = await w.evaluate((e) => getComputedStyle(e).borderColor);
  await w.fill("abc");
  await w.press("Enter");
  await p.waitForSelector('.sketch input[aria-invalid="true"]');
  assert.equal(await w.getAttribute("aria-invalid"), "true");
  assert.notEqual(await w.evaluate((e) => getComputedStyle(e).borderColor), plain);
  assert.equal(await p.locator(".sketch .savebar .count").last().textContent(), "Fix the size in red first");
  await p.close();
});

test("UX-04: Save, disabled, says what is missing", async () => {
  const p = await open();
  await p.locator("[data-draw-plate]").click();
  await p.getByLabel("Name", { exact: true }).fill("Hint Plate");
  await p.getByRole("button", { name: "Make it a part" }).click();
  await p.locator(".sketch .drawn").waitFor();
  const save = p.locator(".savebar .primary", { hasText: /^Save as/ });
  assert.equal(await save.isDisabled(), true);
  assert.equal(await save.getAttribute("title"), "Type your name and why to save");
  await p.getByLabel("Your name").fill("Pat");
  assert.equal(await save.getAttribute("title"), "Type why to save");
  await p.getByLabel("Your name").fill("");
  await p.getByLabel("Why").fill("a reason");
  assert.equal(await save.getAttribute("title"), "Type your name to save");
  await p.getByLabel("Your name").fill("Pat");
  assert.equal(await save.isDisabled(), false);
  assert.ok(!(await save.getAttribute("title")), "no hint once nothing is missing");
  await p.close();
});

test("UX-07: a design with no parts does not read every check passes", async () => {
  const p = await open();
  await p.locator("[data-new-scratch]").click();
  const form = p.getByRole("form", { name: "New design from scratch" });
  await form.getByLabel("Customer").fill("Empty Co");
  await form.getByLabel("Job").fill("Empty Job");
  await form.getByLabel("Item").fill("Empty Item");
  await form.getByRole("button", { name: "Start drawing" }).click();
  await p.locator(".sketch-view").waitFor();
  await p.getByRole("button", { name: "Cancel" }).click();
  await p.waitForSelector(".sketch .hint");
  await p.waitForFunction(() => /nothing to check yet/.test(document.querySelector(".badge")?.textContent ?? ""), null, { timeout: 5000 }).catch(() => {});
  assert.equal((await p.locator(".badge").textContent())?.trim(), "nothing to check yet");
  await p.close();
});

// M19 (QA Round B): errors are plain sentences that say what to do, never a code name like TypeError or SyntaxError.
const UNREACHABLE = "Ivaldi CAD cannot reach its server. Start it again; your unsaved changes are still on this page.";

/** A page whose /api/designs is answered by `answer` (abort, or a status and body), before the app loads. */
async function openWith(answer: "abort" | { status: number; body: string; type?: string }): Promise<Page> {
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  await p.route("**/api/designs", (r) => answer === "abort" ? r.abort() : r.fulfill({ status: answer.status, contentType: answer.type ?? "text/plain", body: answer.body }));
  await p.goto(url);
  return p;
}
const noCodeNames = (t: string) => assert.ok(!/TypeError|SyntaxError|Failed to fetch|Unexpected token/.test(t), `code name in: ${t}`);

test("M19: the design list cannot be fetched: a plain sentence, no TypeError", async () => {
  const p = await openWith("abort");
  const alert = p.locator("aside").getByRole("alert");
  await alert.waitFor();
  const t = (await alert.textContent())!;
  noCodeNames(t);
  assert.ok(t.includes(UNREACHABLE), t);
  await p.close();
});

test("M19: the server answers the design list with a 500 in its own words: those words are shown", async () => {
  const p = await openWith({ status: 500, body: "The design folder is full. Free some space." });
  const alert = p.locator("aside").getByRole("alert");
  await alert.waitFor();
  const t = (await alert.textContent())!;
  noCodeNames(t);
  assert.ok(t.includes("The design folder is full. Free some space."), t);
  await p.close();
});

test("M19: an empty design list says so, in a sentence", async () => {
  const p = await openWith({ status: 200, body: "[]", type: "application/json" });
  const note = p.locator("[data-empty-list]");
  await note.waitFor();
  assert.match((await note.textContent())!, /no designs yet/i);
  await p.close();
});

test("Save without a reply stays unconfirmed and leaves the changes available", async () => {
  const p = await open();
  await p.getByLabel("Design").selectOption(String(designs().findIndex((d) => /^Coffee table/.test(d.name))));
  await p.getByRole("tab", { name: "Parameters", exact: true }).click();
  await p.getByLabel("Length", { exact: true }).fill("50");
  await p.getByLabel("Length", { exact: true }).press("Enter");
  await p.getByLabel("Your name").fill("Tester");
  await p.getByLabel("Why", { exact: true }).fill("testing");
  await who(p);
  await p.route("**/api/save", (r) => r.abort());
  await p.getByRole("button", { name: /^Save as/ }).click();
  const alert = p.getByRole("region", { name: "Unconfirmed Save" }).getByRole("alert");
  await alert.waitFor();
  const t = (await alert.textContent())!;
  noCodeNames(t);
  assert.match(t, /Save unconfirmed.*duplicate version/, t);
  assert.equal(await p.getByLabel("Length", { exact: true }).inputValue(), "50");
  assert.equal(await p.getByLabel("Why", { exact: true }).inputValue(), "testing");
  await p.close();
});

test("compact unconfirmed Save can inspect the catalogue by keyboard", async (t) => {
  const { name, file } = savedTable();
  const original = fs.readFileSync(file);
  const p = await open(683, 728);
  const requests: string[] = [];
  p.on("request", (r) => {
    const pathname = new URL(r.url()).pathname;
    if (pathname === "/api/designs" || (pathname.startsWith("/api/") && r.method() !== "GET")) {
      requests.push(`${r.method()} ${pathname}`);
    }
  });
  await p.getByLabel("Design", { exact: true }).selectOption({ label: name });
  const params = p.getByRole("tab", { name: /^Parameters/ });
  await params.click();
  const length = p.getByLabel("Length", { exact: true });
  await length.fill("50");
  await length.press("Enter");
  await p.getByLabel("Your name").fill("Keyboard Tester");
  await p.getByLabel("Why", { exact: true }).fill("Inspect after interrupted Save");
  await p.route("**/api/save", (route) => route.abort("connectionreset"));
  await p.getByRole("button", { name: /^Save/ }).click();

  const panel = p.getByRole("region", { name: "Unconfirmed Save" });
  const alert = panel.getByRole("alert");
  await alert.waitFor();
  assert.match((await alert.textContent())!, /Save unconfirmed.*duplicate version/);
  const inspect = panel.getByRole("button", { name: "Inspect catalogue" });
  const status = panel.getByRole("status");
  assert.equal(await status.count(), 0);
  // Start at the selected side tab, then use the browser's normal Tab order.
  await params.click();
  await p.keyboard.press("Tab");
  assert.equal(await inspect.evaluate((el) => el === document.activeElement), true);
  const focusedBox = (selector: string) => p.locator(selector).evaluate((el) => {
    const box = el.getBoundingClientRect();
    const clip = el.closest("aside")!.getBoundingClientRect();
    const style = getComputedStyle(el);
    const margin = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
    return {
      active: el === document.activeElement,
      visible: el.matches(":focus-visible") && style.outlineStyle === "solid" &&
        box.top - margin >= clip.top && box.bottom + margin <= Math.min(innerHeight, clip.bottom) &&
        box.left - margin >= clip.left && box.right + margin <= Math.min(innerWidth, clip.right),
      x: box.x, y: box.y, top: clip.top, bottom: clip.bottom,
    };
  });
  const focus = await focusedBox(".save-unconfirmed button");
  t.diagnostic(JSON.stringify({ focus }));
  assert.ok(focus.active && focus.visible, JSON.stringify(focus));

  const saved = path.relative(data, file).split(path.sep).join("/");
  const longVersion = "v" + "9".repeat(125);
  const longPath = `designs/Panel Co/Panel Job/Panel Table ${longVersion}.json`;
  let resolve!: () => void;
  const release = new Promise<void>((done) => { resolve = done; });
  await p.route("**/api/designs", async (route) => {
    await release;
    const response = await route.fetch();
    const rows = await response.json();
    rows.push({ name: "Synthetic long version", saved: longPath,
      design: { customer: "Panel Co", job: "Panel Job", item: "Panel Table", version: longVersion } });
    await route.fulfill({ response, json: rows });
  });
  let retainedFocus = false;
  const nextAction = ".params tr:first-child .more";
  try {
    await p.keyboard.press("Enter");
    await status.waitFor();
    assert.match((await status.textContent())!, /Checking the catalogue/);
    retainedFocus = await inspect.evaluate((el) => el === document.activeElement);
    assert.equal(await inspect.isDisabled(), true);
    await p.keyboard.press("Enter");
    await p.keyboard.press("Tab");
    const next = await focusedBox(nextAction);
    assert.ok(next.active && next.visible, JSON.stringify(next));
  } finally {
    resolve();
  }
  await status.getByText("The catalogue cannot confirm whether this Save went through.").waitFor();
  assert.ok((await status.textContent())!.includes(saved));
  assert.ok((await status.textContent())!.includes(longPath));
  const layout = await status.evaluate((el) => {
    const aside = el.closest("aside")!;
    const range = document.createRange();
    range.selectNodeContents(el.querySelector("li:last-child")!);
    const right = Math.max(...Array.from(range.getClientRects(), (rect) => rect.right));
    return { right, asideRight: aside.getBoundingClientRect().right, asideScroll: aside.scrollWidth,
      asideWidth: aside.clientWidth, pageScroll: document.documentElement.scrollWidth, width: innerWidth };
  });
  const nextFocus = await focusedBox(nextAction);
  t.diagnostic(JSON.stringify({ retainedFocus, layout, nextFocus, requests }));

  assert.ok(layout.right <= layout.asideRight && layout.asideScroll <= layout.asideWidth &&
    layout.pageScroll <= layout.width, JSON.stringify(layout));
  assert.deepEqual(requests.filter((request) => !request.endsWith("/api/solve")), ["POST /api/save", "GET /api/designs"]);
  assert.equal(await length.inputValue(), "50");
  assert.equal(await p.getByLabel("Why", { exact: true }).inputValue(), "Inspect after interrupted Save");
  assert.deepEqual(fs.readdirSync(path.dirname(file)), [path.basename(file)]);
  assert.deepEqual(fs.readFileSync(file), original);
  assert.ok(retainedFocus, "keyboard activation loses focus during loading");
  assert.ok(nextFocus.active && nextFocus.visible, JSON.stringify(nextFocus));
  await p.close();
  fs.rmSync(file, { force: true });
});

test("Save with a plain-text failure stays unconfirmed", async () => {
  const p = await open();
  await p.getByLabel("Design").selectOption(String(designs().findIndex((d) => /^Coffee table/.test(d.name))));
  await p.getByRole("tab", { name: "Parameters", exact: true }).click();
  await p.getByLabel("Length", { exact: true }).fill("50");
  await p.getByLabel("Length", { exact: true }).press("Enter");
  await p.getByLabel("Your name").fill("Tester");
  await p.getByLabel("Why", { exact: true }).fill("testing");
  await who(p);
  await p.route("**/api/save", (r) => r.fulfill({ status: 500, contentType: "text/plain", body: "The job record is locked. Try again in a minute." }));
  await p.getByRole("button", { name: /^Save as/ }).click();
  const alert = p.getByRole("region", { name: "Unconfirmed Save" }).getByRole("alert");
  await alert.waitFor();
  const t = (await alert.textContent())!;
  noCodeNames(t);
  assert.match(t, /Save unconfirmed.*duplicate version/, t);
  await p.close();
});

test("Save displays a validated refusal in the server's words", async () => {
  const p = await open();
  await p.getByLabel("Design").selectOption(String(designs().findIndex((d) => /^Coffee table/.test(d.name))));
  await p.getByRole("tab", { name: "Parameters", exact: true }).click();
  await p.getByLabel("Length", { exact: true }).fill("50");
  await p.getByLabel("Length", { exact: true }).press("Enter");
  await p.getByLabel("Your name").fill("Tester");
  await p.getByLabel("Why", { exact: true }).fill("testing");
  await who(p);
  await p.route("**/api/save", (r) => r.fulfill({ status: 400, json: { ok: false, refusal: "The request was too large. Send fewer parts." } }));
  await p.getByRole("button", { name: /^Save as/ }).click();
  const alert = p.locator(".refusal[role=alert]").filter({ hasText: "Save refused." });
  await alert.waitFor();
  const t = (await alert.textContent())!;
  noCodeNames(t);
  assert.ok(t.includes("The request was too large. Send fewer parts."), t);
  assert.equal(await p.getByRole("region", { name: "Unconfirmed Save" }).count(), 0);
  await p.close();
});

test("a saved table's Shop results fit and are reachable by keyboard at 683 x 728", async (t) => {
  const { name, file } = savedTable();
  const p = await open(683, 728);
  try {
    const design = p.getByLabel("Design", { exact: true });
    await design.selectOption({ label: name });
    await p.getByLabel(/^3D view of Panel Table v1\./).waitFor();
    const make = p.getByRole("button", { name: "Make shop files" });
    await make.click();

    const panel = p.getByRole("region", { name: "Shop files" });
    assert.equal(await panel.locator("header span").textContent(), `Shop files for ${name}`);
    await panel.getByRole("button", { name: "Close", exact: true }).focus();
    await p.keyboard.press("Tab");
    assert.equal((await active(p)).label, "Your name");
    await p.keyboard.type("Panel Tester");
    await p.keyboard.press("Tab");
    assert.equal((await active(p)).label, "Why");
    await p.keyboard.type("Check compact Shop results");
    await p.keyboard.press("Tab");
    assert.equal((await active(p)).text, "Make them");
    const reply = p.waitForResponse((r) => new URL(r.url()).pathname === "/api/shop", { timeout: 120000 });
    await p.keyboard.press("Enter");
    const response = await reply;
    assert.equal(response.request().postDataJSON().saved, path.relative(data, file).split(path.sep).join("/"));
    const result = await response.json() as { ok: boolean; dir: string; files: string[]; refusal?: string };
    assert.equal(response.status(), 200, result.refusal);
    assert.equal(result.ok, true);
    assert.match(result.dir, /^shop\//);
    assert.ok(result.files.some((f) => /\.dxf$/.test(f)));
    assert.ok(result.files.some((f) => /Saw Cut List\.pdf$/.test(f)));
    assert.ok(fs.existsSync(path.join(data, result.dir)));

    const summary = panel.getByText("Made in the data folder, in", { exact: false });
    await summary.waitFor();
    assert.ok((await summary.textContent())?.includes(result.dir));
    const results = panel.getByRole("region", { name: "Shop results" });
    const files = results.locator("pre");
    assert.equal(await files.textContent(), result.files.join("\n"));
    assert.equal(await design.locator("option:checked").textContent(), name);

    await panel.getByRole("button", { name: "Make them", exact: true }).focus();
    await p.keyboard.press("Tab");
    assert.equal((await active(p)).label, "Shop results");
    const status = (await summary.boundingBox())!;
    const resultBox = (await results.boundingBox())!;
    assert.ok(status.y >= 0 && status.y + status.height <= resultBox.y + resultBox.height);
    await p.keyboard.press("End");
    await p.waitForFunction(() => {
      const results = document.activeElement!;
      return results.scrollTop > 0 && results.scrollTop + results.clientHeight >= results.scrollHeight - 1;
    }, undefined, { timeout: 3000 });
    const reach = await files.evaluate((list) => {
      const range = document.createRange();
      range.selectNodeContents(list);
      const last = Array.from(range.getClientRects()).at(-1)!;
      const panel = list.closest("section")!.getBoundingClientRect();
      const box = list.parentElement!.getBoundingClientRect();
      return { lastBottom: last.bottom, panelBottom: panel.bottom, resultBottom: box.bottom,
        height: innerHeight, width: innerWidth, dpr: devicePixelRatio, lastLeft: last.left, lastRight: last.right,
        pageWidth: document.documentElement.scrollWidth, resultScroll: list.parentElement!.scrollTop };
    });
    assert.ok(reach.lastBottom <= Math.min(reach.height, reach.panelBottom, reach.resultBottom) + 1, JSON.stringify(reach));
    assert.ok(reach.lastLeft >= 0 && reach.lastRight <= reach.width, JSON.stringify(reach));
    assert.ok(reach.pageWidth <= reach.width, JSON.stringify(reach));
    t.diagnostic(`${result.files.length} files, ${reach.width} x ${reach.height} at DPR ${reach.dpr}, results scrolled ${reach.resultScroll}px`);
  } finally {
    await p.close();
    fs.rmSync(file, { force: true });
  }
});

// Final review fix 1: the picture (the Render panel) and the Shop files panel fail in plain words too.
/** A saved version of the coffee table in this data folder, so Approval renders and Make shop files are on; its name in the list. */
function savedTable(): { name: string; file: string } {
  const coffee = designs().find((d) => /^Coffee table/.test(d.name))!.design as Record<string, unknown>;
  const dir = path.join(data, "designs", "Panel Co", "Panel Job");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "Panel Table v1.json");
  fs.writeFileSync(file, JSON.stringify({ ...coffee, customer: "Panel Co", job: "Panel Job", item: "Panel Table", version: "v1" }));
  return { name: "Panel Co: Panel Table v1 (saved)", file };
}
for (const [what, button, region, go, not] of [["render", "Approval renders", "Renders", "Render them", "Not rendered: "], ["shop", "Make shop files", "Shop files", "Make them", "Not made: "]] as const) {
  for (const answer of ["unreachable", "a 502 page"] as const) {
    test(`M19: the ${region} panel, its server ${answer}: a plain sentence, no TypeError or SyntaxError`, async () => {
      const t0 = savedTable();
      const p = await open();
      try {
        await p.getByLabel("Design").selectOption({ label: t0.name });
        await p.waitForFunction((b) => !(document.querySelector(`button[data-${b}]`) as HTMLButtonElement | null)?.disabled, what);
        await p.route(`**/api/${what}`, (r) => answer === "unreachable" ? r.abort()
          : r.fulfill({ status: 502, contentType: "text/html", body: "<html><head><title>502 Bad Gateway</title></head><body><h1>Bad Gateway</h1></body></html>" }));
        await p.getByRole("button", { name: button }).click();
        const panel = p.getByRole("region", { name: region });
        if (what === "shop") { await panel.getByLabel("Your name").fill("Tester"); await panel.getByLabel("Why").fill("testing"); }
        await panel.getByRole("button", { name: go }).click();
        const alert = panel.getByRole("alert");
        await alert.waitFor();
        const t = (await alert.textContent())!;
        noCodeNames(t);
        assert.ok(!/[<>]|Bad Gateway/.test(t), `markup in: ${t}`);
        assert.ok(t.startsWith(not), t);
        if (answer === "unreachable") assert.ok(t.includes(UNREACHABLE), t);
        else assert.match(t, /server had a problem and gave no reason/, t);
      } finally {
        await p.close();
        fs.rmSync(t0.file, { force: true });
      }
    });
  }
}

/** A house template is saved as someone's v1: say whose. */
async function who(p: Page): Promise<void> {
  for (const k of ["Customer", "Job", "Item"]) await p.getByRole("group", { name: "Who it is for" }).getByLabel(k).fill(`M19 ${k}`);
}

/** Count warm (piece) pixels anywhere in the 3D canvas; the background is a cool grey-blue gradient. */
async function piecePixels(p: Page): Promise<number> {
  const shot = await (await p.$(".view canvas"))!.screenshot();
  return p.evaluate(async (b64) => {
    const bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const img = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    const c = new OffscreenCanvas(img.width, img.height), g = c.getContext("2d")!;
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, img.width, img.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i]! - d[i + 2]! > 5) n++;
    return n;
  }, shot.toString("base64"));
}

test("M19: a design that fails to build, with nothing unsaved, does not leave the old piece on screen", async () => {
  const p = await open();
  await p.getByLabel("Design").selectOption(String(designs().findIndex((d) => /^Coffee table/.test(d.name))));
  await p.waitForTimeout(800);
  assert.ok(await piecePixels(p) > 500, "the piece is shown first");
  const f = path.join(data, "Broken again.json");
  fs.writeFileSync(f, JSON.stringify({ schema: SCHEMA, customer: "Test", job: "Broken", item: "Coffee table", version: "v1", qty: 1, template: tableLeg.ID, params: { kind: "coffee", wings: 2 }, overrides: [] }));
  await p.locator("input[type=file]").setInputFiles(f);
  await p.locator("aside p.error").waitFor();
  await p.waitForTimeout(500);
  assert.equal(await piecePixels(p), 0, "piece pixels are still on the canvas after the failed build");
  await p.close();
});

// UI critique, 13 Dec 2026 (findings 1, 3, 4): the header is one row on a wide screen, each panel has one way in (its
// side tab, not a toolbar button too), and the side tabs sit on one row.
test("on a wide screen the header is one row and the side tabs do not wrap", async () => {
  const p = await open(1440, 900);
  await p.evaluate(() => document.fonts.ready); // widths settle once the UI face loads (slow CI)
  const m = await p.evaluate(() => {
    const tops = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)]
      .filter((e) => e.offsetParent !== null).map((e) => Math.round(e.getBoundingClientRect().top));
    const list = document.querySelector('[role="tablist"]')!.getBoundingClientRect();
    const last = [...document.querySelectorAll('[role="tablist"] [role="tab"]')].at(-1)!.getBoundingClientRect();
    return { header: tops(".app > header > *:not(.sr-only):not(.spacer)"), tabs: tops('[role="tablist"] [role="tab"]'), cut: last.right - list.right };
  });
  assert.ok(Math.max(...m.header) - Math.min(...m.header) < 20, `header rows at ${m.header.join(", ")}`);
  assert.equal(new Set(m.tabs).size, 1, `side tabs sit on rows at ${[...new Set(m.tabs)].join(", ")}`);
  assert.ok(m.cut <= 0.5, `the last side tab is cut off by ${m.cut} px`);
  await p.close();
});

test("the toolbar does not repeat the side tabs: Parameters, Rule checks and Shop lists are tabs only", async () => {
  const p = await open(1440, 900);
  const bar = p.getByRole("toolbar", { name: "Tools" });
  for (const name of ["Parameters", "Rule checks", "Shop lists"]) {
    assert.equal(await bar.getByRole("button", { name, exact: true }).count(), 0, `${name} is still a toolbar button`);
  }
  assert.equal(await p.getByRole("tab", { name: "Parameters", exact: true }).count(), 1);
  assert.equal(await p.getByRole("tab", { name: "Checks", exact: true }).count(), 1);
  assert.equal(await p.getByRole("tab", { name: "Cut list", exact: true }).count(), 1);
  await p.close();
});

// H0 step 2 (look A: tokens, type and the header). The header is one row at the narrow window too, its Dark and Keys
// are icon buttons that keep their names, and words people read are in the UI face, figures in columns.
test("the header is one row at 683 x 728 as well", async () => {
  const p = await open(683, 728);
  const tops = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>(".app > header > *:not(.sr-only):not(.spacer)")]
    .filter((e) => e.offsetParent !== null).map((e) => Math.round(e.getBoundingClientRect().top)));
  assert.ok(Math.max(...tops) - Math.min(...tops) < 20, `header rows at ${tops.join(", ")}`);
  await p.close();
});

test("Dark and Keys are icon buttons that keep their names", async () => {
  const p = await open(1440, 900);
  for (const name of ["Dark", "Keys"]) {
    const b = p.locator(".app > header").getByRole("button", { name, exact: true });
    assert.equal(await b.count(), 1, `${name} button`);
    assert.equal(await b.locator("svg").count(), 1, `${name} has an icon`);
    const box = (await b.boundingBox())!;
    assert.ok(box.width >= 24 && box.width <= 44 && box.height >= 24, `${name} is ${box.width} x ${box.height}`);
    assert.ok((await b.getAttribute("title"))?.startsWith(name), `${name} says its name on hover`);
  }
  await p.close();
});

test("the header, tree and timeline read in the UI face, with figures in columns", async () => {
  const p = await open(1440, 900);
  const got = await p.evaluate(() => [".app > header .meta", ".brand .by", ".browser .count", ".timeline .step"].map((s) => {
    const e = document.querySelector(s);
    if (!e) return [s, "missing", ""];
    const cs = getComputedStyle(e);
    return [s, cs.fontFamily, cs.fontVariantNumeric];
  }));
  for (const [s, family, nums] of got) {
    assert.notEqual(family, "missing", `${s} is on the page`);
    assert.doesNotMatch(family!, /Mono|Consolas|monospace/i, `${s} is in ${family}`);
    if (s !== ".brand .by") assert.match(nums!, /tabular-nums/, `${s} figures: ${nums}`);
  }
  await p.close();
});

// H0 step 3 (look A, the ribbon): one row of tools, each with an icon over its word, at least 44 px wide.
test("the ribbon is one row, and each tool shows an icon over its word", async () => {
  const p = await open(1400, 900);
  await p.getByRole("button", { name: "Measure" }).click();
  const m = await p.evaluate(() => {
    const bar = document.querySelector('[role="toolbar"][aria-label="Tools"]')!;
    const groups = [...bar.querySelectorAll<HTMLElement>(".group")].map((g) => Math.round(g.getBoundingClientRect().top));
    const tools = [...bar.querySelectorAll<HTMLButtonElement>("button.tool")].map((b) => {
      const icon = b.querySelector("svg")?.getBoundingClientRect(), word = b.querySelector("span")?.getBoundingClientRect();
      return { name: b.textContent!.trim(), w: b.getBoundingClientRect().width, over: !!icon && !!word && icon.bottom <= word.top + 1 };
    });
    return { groups, tools, h: bar.getBoundingClientRect().height, over: bar.scrollWidth - bar.clientWidth };
  });
  assert.equal(new Set(m.groups).size, 1, `ribbon groups sit on rows at ${[...new Set(m.groups)].join(", ")}`);
  assert.ok(m.h <= 90, `the ribbon is ${m.h} px tall (Measure on)`);
  assert.ok(m.over <= 0, `the ribbon is ${m.over} px wider than the window at 1400`);
  const names = m.tools.map((t) => t.name);
  for (const n of ["X-ray", "Explode", "New from scratch", "Draw a plate", "Draw a member", "Fillet", "Chamfer", "Measure", "Sizes", "Make shop files", "Approval renders"])
    assert.ok(names.includes(n), `${n} is a ribbon tool (has ${names.join(", ")})`);
  for (const t of m.tools) {
    assert.ok(t.over, `${t.name} shows its icon over its word`);
    assert.ok(t.w >= 44, `${t.name} is ${t.w} px wide`);
  }
  await p.close();
});

// H0 (look A, feedback): the status line is also a note people see, over the view's bottom left, for about 4 s.
test("after Make it a part a note shows over the view, then goes after about 4 s", async () => {
  const p = await open(1400, 900);
  await p.locator("[data-draw-plate]").click();
  await p.getByRole("button", { name: "Make it a part" }).click();
  // The note clears itself after 4 s, so its size is read in the same step that sees its words (a busy runner can take 4 s between two steps).
  const shown = await (await p.waitForFunction(() => {
    const e = document.querySelector("[role=status][data-news]")!;
    if (!e.textContent?.includes("is now a part")) return null;
    const r = e.getBoundingClientRect(), v = document.querySelector(".view")!.getBoundingClientRect();
    return { w: r.width, h: r.height, inView: r.left >= v.left && r.bottom <= v.bottom && r.top >= v.top };
  }, undefined, { timeout: 30000 })).jsonValue() as { w: number; h: number; inView: boolean };
  assert.ok(shown.w > 40 && shown.h > 16, `the note is ${shown.w} x ${shown.h}`);
  assert.ok(shown.inView, "the note sits over the 3D view");
  await p.waitForFunction(() => !document.querySelector("[data-news]")!.textContent, undefined, { timeout: 20000 });
  await p.close();
});

// 14 Dec 2026, red on GitHub runners (four note tests in three runs waited 30 s for words that never showed): the timer
// that clears the note was set when the note was said, so on a computer busy for 4 s after the click the words were set
// and cleared together. The 4 s now start when the words show.
test("the note stays for its 4 s when the computer is busy for 4 s after the click (slow computers)", async () => {
  const p = await open(1400, 900);
  await p.locator("[data-draw-plate]").click();
  await p.evaluate(() => {
    ([...document.querySelectorAll("button")].find((b) => b.textContent === "Make it a part") as HTMLElement).click();
    const t = performance.now(); while (performance.now() - t < 4200) { /* a busy computer */ }
  });
  await p.waitForTimeout(1000);
  assert.match((await p.locator("[role=status][data-news]").textContent())!, /is now a part/, "the note went before anyone could read it");
  await p.waitForFunction(() => !document.querySelector("[data-news]")!.textContent, undefined, { timeout: 20000 });
  await p.close();
});

// Dave's PC (13 Dec 2026, PR 4 comment): on a slow computer the next frame comes late, and focus and the theme were set in
// effects that wait for it. They must follow the click before the next frame: checked here after microtasks only.
test("focus and the theme follow a click before the next frame (slow computers)", async () => {
  const p = await open();
  const got = await p.evaluate(async () => {
    const settle = async () => { for (let k = 0; k < 20; k++) await Promise.resolve(); };
    document.querySelector<HTMLButtonElement>("[data-draw-plate]")!.click();
    await settle();
    const focus = (document.activeElement as HTMLElement | null)?.getAttribute("aria-label") ?? "";
    const before = document.documentElement.dataset.theme;
    document.querySelector<HTMLButtonElement>('.app > header button[aria-label="Dark"]')!.click();
    await settle();
    return { focus, before, after: document.documentElement.dataset.theme };
  });
  assert.equal(got.focus, "Name", "focus is in the Name box before the next frame");
  assert.notEqual(got.after, got.before, "the theme changes before the next frame");
  await p.close();
});

// H0 step 5 (look A, the timeline): each step is a chip with its kind's icon, and big enough to hit (WCAG 2.5.8).
test("each timeline step carries an icon for its kind, and its buttons are at least 24 px tall", async () => {
  const p = await open(1400, 900);
  await p.locator("[data-draw-plate]").click();
  await p.getByRole("button", { name: "Make it a part" }).click();
  await p.locator(".timeline button.drawn").waitFor();
  const got = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>(".timeline .step")].map((e) => ({
    text: e.textContent!.trim(), icon: !!e.querySelector("svg.ico"), h: e.getBoundingClientRect().height, button: e.tagName === "BUTTON" })));
  assert.ok(got.length >= 3, `timeline steps: ${got.map((g) => g.text).join(" | ")}`);
  for (const g of got.filter((x) => !/^What changed$/.test(x.text))) assert.ok(g.icon, `"${g.text}" has no icon`);
  for (const g of got.filter((x) => x.button)) assert.ok(g.h >= 24, `"${g.text}" is ${g.h} px tall`);
  await p.close();
});

test("the Checks tab leads with one plain line, then the rules", async () => {
  const p = await open(1400, 900);
  await p.getByRole("tab", { name: /^Checks/ }).click();
  const line = p.locator(".checks-line");
  await line.waitFor();
  assert.match((await line.textContent())!, /^\d+ of \d+ rules pass/);
  const rows = await p.locator("table.checks tbody tr").count();
  assert.ok(rows >= 10, `${rows} rules listed under the line`);
  await p.close();
});

// Look A step 7 (13 Dec 2026): the view bar. Home and Fit carry an icon and are easy to hit, the named views are not
// tiny, and the cube's face names are big enough to read.
test("the view bar: Home and Fit have icons and 32 px targets, named views reach 24 px, cube names are at least 10 px", async () => {
  const p = await open();
  await p.locator(".cube svg .face").first().waitFor();
  for (const name of ["Home", "Fit"]) {
    const b = p.locator(".nav").getByRole("button", { name, exact: true });
    assert.equal(await b.locator("svg.ico").count(), 1, `${name} has an icon`);
    const box = (await b.boundingBox())!;
    assert.ok(box.height >= 32, `${name} is ${box.height} px tall`);
  }
  for (const btn of await p.locator(".views .named button").all()) {
    const box = (await btn.boundingBox())!;
    assert.ok(box.height >= 24 && box.width >= 24, "a named view button is at least 24 px");
  }
  const size = await p.locator(".cube .face text").first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
  assert.ok(size >= 10, `cube names are ${size} px`);
  await p.close();
});

// V1 item 5 (13 Dec 2026): a part can be opened up into its steps on the timeline. The server builds them (the exact-solid
// kernel is not in the page); the page shows each step in words with its state and lets a click roll back to a step.
test("Open up into steps: the part's steps show on the timeline, and a click on a step rolls back to it", async () => {
  const p = await open();
  const asked: unknown[] = [];
  const step = (words: string, status: string, message?: string) => ({ words, status, ...(message ? { message } : {}), volume: 2 });
  await p.route("**/api/timeline", async (route) => {
    const body = JSON.parse(route.request().postData()!) as { upTo?: number; part?: string; features?: unknown[] };
    asked.push(body);
    const features = body.features ?? [{ op: "extrude" }, { op: "hole" }, { op: "fillet" }];
    const upTo = body.upTo ?? 2;
    const steps = ["Push out 1 in", "Hole 0.25 in, through", "Round edges 0.5 in"].map((w, i) => i > upTo ? step(w, "rolled back") : i === 2 ? step(w, "broken", "That round is too big for the edge.") : step(w, "ok"));
    await route.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, part: body.part ?? "x", features, steps }) });
  });
  const tree = p.getByRole("tree", { name: "Parts tree" });
  await tree.getByRole("button", { name: /^Open / }).first().click();
  const name = tree.locator(".part button.name").first();
  const partName = (await name.textContent())!;
  await name.click({ button: "right" });
  await p.getByRole("menu").getByRole("menuitem", { name: "Open up into steps" }).click();
  const panel = p.getByRole("region", { name: `Steps of ${partName}` });
  await panel.waitFor();
  await panel.locator("li").nth(2).waitFor(); // the panel opens before the server's answer fills it
  assert.equal((asked[0] as { part: string }).part, partName, "it asked for this part");
  assert.deepEqual(await panel.locator("li .words").allTextContents(), ["Push out 1 in", "Hole 0.25 in, through", "Round edges 0.5 in"]);
  assert.match(await panel.locator("li").nth(2).innerText(), /broken.*That round is too big/is, "a broken step says why in words");
  assert.equal(await panel.locator("li").nth(0).getAttribute("data-status"), "ok");
  // Roll back to the hole: the list is asked again with the marker, and the last step shows as rolled back.
  await panel.getByRole("button", { name: /Hole 0\.25 in/ }).click();
  await panel.locator("li[data-status='rolled back']").waitFor();
  assert.equal((asked.at(-1) as { upTo: number }).upTo, 1);
  assert.equal(await panel.locator("li[data-status='rolled back']").count(), 1);
  await panel.getByRole("button", { name: "Close" }).click();
  assert.equal(await panel.count(), 0);
  await p.close();
});

test("Open up into steps on a real part: the server's steps are shown as built", async () => {
  const p = await open();
  const tree = p.getByRole("tree", { name: "Parts tree" });
  await tree.getByRole("button", { name: /^Open / }).first().click();
  const name = tree.locator(".part button.name").first();
  const partName = (await name.textContent())!;
  await name.click({ button: "right" });
  await p.getByRole("menu").getByRole("menuitem", { name: "Open up into steps" }).click();
  const panel = p.getByRole("region", { name: `Steps of ${partName}` });
  await panel.locator("li").first().waitFor({ timeout: 60000 });
  assert.equal(await panel.locator("li").first().getAttribute("data-status"), "ok");
  assert.ok((await panel.locator("li .words").first().textContent())!.length > 3);
  // E4 on screen: what the part measures, and a cut face at a height in its box
  const m = panel.locator(".measure");
  await m.waitFor();
  assert.match(await m.innerText(), /Volume [\d.]+ in3, area [\d.]+ in2, box/);
  await panel.getByLabel("Section height in inches").fill("9999"); await p.keyboard.press("Tab");
  await m.getByText("The cut misses the part.").waitFor({ timeout: 60000 }); // a cut face itself is checked in the server's timeline test
  await p.close();
});

// V1 item 3 (14 Dec 2026): the sketcher screen. A sketch of lines, arcs and circles is drawn to scale; the server's solver
// says what can still move; a point is dragged through the locks; each change counts as an unsaved change.
test("Sketcher: New sketch draws a rectangle, says what is loose, and counts as an unsaved change", async () => {
  const p = await open();
  await p.getByRole("tab", { name: /^Sketch/ }).click();
  const sk = p.getByRole("region", { name: "Sketches" });
  await sk.getByRole("button", { name: "New sketch" }).click();
  const view = sk.getByRole("img", { name: /Sketch 1/ });
  await view.waitFor();
  assert.equal(await view.locator("[data-point]").count(), 4);
  assert.equal(await view.locator("line.item").count(), 4);
  await sk.locator(".solved").filter({ hasText: "4 sizes to go: p1, p2, p3, p4 can still move" }).waitFor({ timeout: 60000 });
  assert.equal(await view.locator("[data-point].loose").count(), 4, "loose points are marked");
  assert.match(await p.locator(".timeline .step.draft").innerText(), /1 unsaved change/);
  assert.match(await p.locator(".timeline .sketch-step").innerText(), /Sketch: Sketch 1/, "the timeline shows the sketch as a step");
  await sk.getByRole("button", { name: "Take out" }).click();
  assert.equal(await sk.getByRole("img", { name: /Sketch 1/ }).count(), 0);
  assert.equal(await p.locator(".timeline .step.draft").count(), 0, "taken out again: nothing is unsaved");
  await p.close();
});

test("Sketcher: dragging a loose corner moves it through the solver", async () => {
  const p = await open();
  await p.getByRole("tab", { name: /^Sketch/ }).click();
  const sk = p.getByRole("region", { name: "Sketches" });
  await sk.getByRole("button", { name: "New sketch" }).click();
  const view = sk.getByRole("img", { name: /Sketch 1/ });
  await sk.locator(".solved").filter({ hasText: "sizes to go" }).waitFor({ timeout: 60000 });
  const corner = view.locator("[data-point=p3]");
  const before = [await corner.getAttribute("data-x"), await corner.getAttribute("data-y")];
  const b = (await corner.boundingBox())!;
  await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await p.mouse.down();
  await p.mouse.move(b.x + b.width / 2 + 30, b.y + b.height / 2 - 20, { steps: 4 });
  await p.mouse.up();
  await p.waitForFunction(([x, y]) => { const c = document.querySelector("[data-point=p3]"); return c && (c.getAttribute("data-x") !== x || c.getAttribute("data-y") !== y); }, before);
  assert.notDeepEqual([await corner.getAttribute("data-x"), await corner.getAttribute("data-y")], before);
  await p.close();
});

for (const [tool, id, value, dragPoint, freedoms, height] of [
  ["Line", "l1", 5.25, "p2", 3, undefined],
  ["Circle", "o1", 4.5, "p1", 2, undefined],
  ["Rectangle", "l1", 6, "p3", 2, 4],
] as const) test(`B5 a typed ${tool} size is locked through drag, Undo and catalogue reopen`, async () => {
  const item = `Typed ${tool}`;
  const sketch = sketchTools.newSketch("Profile", "front", [0, 0, 0]);
  const original = Buffer.from(JSON.stringify({
    schema: SCHEMA, customer: "Synthetic", job: "Sketches", item, version: "v1",
    qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [sketch],
  }));
  const savedDir = path.join(data, "designs");
  fs.mkdirSync(savedDir, { recursive: true });
  const file = path.join(savedDir, `${item}.json`);
  fs.writeFileSync(file, original);

  const selectVersion = async (p: Page, version: string) => {
    await p.getByLabel("Design", { exact: true }).selectOption({ label: `Synthetic: ${item} ${version} (saved)` });
    await p.getByRole("tab", { name: /^Sketch/ }).click();
  };
  const card = (p: Page) => p.locator('[data-source-sketch="Profile"]');
  const locks = (p: Page) => card(p).getByRole("list", { name: "Locks" });
  const sizeLock = (p: Page) => locks(p).getByText(`${id} is ${value}`, { exact: true });
  const heightLock = (p: Page) => locks(p).getByText(`l2 is ${height}`, { exact: true });
  const sizeText = height === undefined ? String(value) : `${value} ${height}`;
  const checkLength = (saved: typeof sketch, id: string, expected: number) => {
    const line = saved.items[id];
    assert.ok(line && "line" in line);
    const [a, b] = line.line.map((point) => saved.points[point]!);
    assert.ok(Math.abs(Math.hypot(b![0] - a![0], b![1] - a![1]) - expected) < 1e-6);
  };
  const checkSize = (saved: typeof sketch) => {
    const shape = saved.items[id];
    assert.ok(shape);
    if ("circle" in shape) {
      assert.ok(Math.abs(shape.d - value) < 1e-6);
    } else {
      checkLength(saved, id, value);
      if (height !== undefined) checkLength(saved, "l2", height);
    }
  };
  const p = await open();
  try {
    await selectVersion(p, "v1");
    const view = card(p).getByRole("img");
    const button = card(p).getByRole("button", { name: tool, exact: true });
    const shape = view.locator(`[data-sketch-item="${id}"]`);
    const size = card(p).getByLabel("Size while drawing");
    const location = async (x: number, y: number) => view.evaluate((el, [x, y]) => {
      const svg = el as SVGSVGElement;
      const { width, height } = svg.viewBox.baseVal;
      // The starter frame is centred at local (3, 2) until geometry is placed.
      const point = new DOMPoint(width / 2 + x! - 3, height / 2 + 2 - y!).matrixTransform(svg.getScreenCTM()!);
      return [point.x, point.y] as const;
    }, [x, y]);
    const begin = async () => {
      await button.click();
      await view.scrollIntoViewIfNeeded();
      await p.mouse.click(...await location(0.5, 1));
      await p.mouse.move(...await location(5, 3));
    };
    const typeSize = async (text: string) => {
      await size.fill(text);
      await size.press("Enter");
    };
    const undo = async () => {
      await p.getByRole("button", { name: "Undo changes" }).click();
      assert.equal(await shape.count(), 0);
      assert.equal(await locks(p).getByRole("listitem").count(), 0);
    };

    await begin();
    await typeSize(height === undefined ? "0" : "6 0");
    await card(p).getByRole("alert").filter({ hasText: /Type a size above 0/ }).waitFor();
    assert.equal(await shape.count(), 0);
    assert.equal(await sizeLock(p).count(), 0);
    await button.click();
    assert.equal(await size.count(), 0);
    assert.equal(await shape.count(), 0);
    await begin();
    await p.mouse.click(...await location(5, 3));
    await shape.waitFor({ state: "attached" });
    assert.equal(await locks(p).getByRole("listitem").count(), height === undefined ? 0 : 4);
    await button.click();
    await undo();

    await begin();
    await typeSize(sizeText);
    await shape.waitFor({ state: "attached" });
    assert.equal(await sizeLock(p).count(), 1, "typing a size must add its lock with the geometry");
    if (height !== undefined) assert.equal(await heightLock(p).count(), 1);
    if (tool === "Circle") assert.ok(Math.abs(Number(await shape.getAttribute("r")) - value / 2) < 1e-6);
    assert.match(await p.locator(".timeline .step.draft").innerText(), /1 unsaved change/);
    await button.click();
    await undo();

    await begin();
    await typeSize(sizeText);
    await sizeLock(p).waitFor();
    await card(p).locator(".solved").filter({ hasText: new RegExp(`^${freedoms} sizes to go`) }).waitFor();
    await button.click();
    const endpoint = view.locator(`[data-point="${dragPoint}"]`);
    const rect = await endpoint.boundingBox();
    assert.ok(rect);
    const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
    await p.mouse.move(x, y);
    await p.mouse.down();
    const [response] = await Promise.all([
      p.waitForResponse((r) => r.url().endsWith("/api/solve") && r.request().postDataJSON().drag?.point === dragPoint),
      p.mouse.move(x + 38, y - 24),
    ]);
    await p.mouse.up();
    const answer = await response.json();
    assert.equal(answer.status, "solved");
    checkSize(answer.sketch);
    const [newX, newY] = answer.sketch.points[dragPoint];
    const [oldX, oldY] = response.request().postDataJSON().sketch.points[dragPoint];
    assert.ok(Math.hypot(newX - oldX, newY - oldY) > 0.25, "the dragged point actually moved");
    const rendered = Math.round(newX * 1e4) / 1e4;
    await view.locator(`[data-point="${dragPoint}"][data-x="${rendered}"]`).waitFor();
    if (height !== undefined) {
      await card(p).getByLabel("Lock kind").selectOption("fixed");
      await card(p).getByLabel("Lock on").fill("p1");
      await card(p).getByRole("button", { name: "Add lock" }).click();
      await card(p).locator(".solved").filter({ hasText: /^Fully sized\.$/ }).waitFor();
    }

    await p.getByLabel("Your name").fill("Test operator");
    await p.getByLabel("Why").fill(`Keep the typed ${tool} size`);
    const [save] = await Promise.all([
      p.waitForResponse((r) => r.url().endsWith("/api/save")),
      p.getByRole("button", { name: /^Save as/ }).click(),
    ]);
    const saved = await save.json();
    assert.ok(save.ok() && saved.ok, saved.refusal);
    await p.locator(".sketch .saved").filter({ hasText: /Saved v2/ }).waitFor();
  } finally { await p.close(); }

  const fresh = await open();
  try {
    await selectVersion(fresh, "v2");
    await sizeLock(fresh).waitFor();
    if (height !== undefined) await heightLock(fresh).waitFor();
    const version = (designs() as { design: Design }[]).find(({ design }) => design.item === item && design.version === "v2");
    const persisted = version?.design.drawn?.[0] as unknown as typeof sketch | undefined;
    assert.ok(persisted);
    assert.deepEqual(persisted.locks, height === undefined ? { k1: { size: id, value } } : {
      k1: { horizontal: "l1" }, k2: { vertical: "l2" }, k3: { horizontal: "l3" }, k4: { vertical: "l4" },
      k5: { size: "l1", value }, k6: { size: "l2", value: height }, k7: { fixed: "p1" },
    });
    checkSize(persisted);
    assert.deepEqual(fs.readFileSync(file), original);
  } finally { await fresh.close(); }
});

// WORKLIST D3 on screen (14 Dec 2026): every lock is listed in words with a remove button, a lock can be added, and
// locks that fight are named in an alert; taking one off clears it.
test("Sketcher: locks are listed in words, added, named when they fight, and taken off", async () => {
  const p = await open();
  await p.getByRole("tab", { name: /^Sketch/ }).click();
  const sk = p.getByRole("region", { name: "Sketches" });
  await sk.getByRole("button", { name: "New sketch" }).click();
  const list = sk.getByRole("list", { name: "Locks" });
  await list.getByText("l1 is level").waitFor();
  assert.equal(await list.locator("li").count(), 4);
  const add = async (kind: string, on: string, value: string) => {
    await sk.getByLabel("Lock kind").selectOption(kind);
    await sk.getByLabel("Lock on").fill(on);
    await sk.getByLabel("Lock value").fill(value);
    await sk.getByRole("button", { name: "Add lock" }).click();
  };
  await add("size", "l1", "6");
  await list.getByText("l1 is 6").waitFor();
  await sk.locator(".solved").filter({ hasText: "3 sizes to go" }).waitFor({ timeout: 60000 });
  const view = sk.getByRole("img", { name: /^Sketch 1:/ });
  const geometry = () => view.locator("line.item").evaluateAll((lines) =>
    lines.map((line) => ["x1", "y1", "x2", "y2"].map((coordinate) => line.getAttribute(coordinate))));
  const original = await geometry();
  await add("size", "l1", "8");
  const alert = sk.getByRole("alert");
  const conflict = alert.filter({ hasText: "These locks fight" });
  await conflict.waitFor({ timeout: 60000 });
  assert.match(await conflict.innerText(), /k5/);
  assert.match(await conflict.innerText(), /k6/);
  assert.equal(await list.locator(".fights").count(), 2);
  assert.deepEqual(await view.locator(".fights").evaluateAll((items) =>
    items.map((item) => item.getAttribute("data-sketch-item"))), ["l1"]);
  assert.deepEqual(await geometry(), original);

  const highlight = view.locator('line.item[data-sketch-item="l1"]');
  const other = view.locator('line.item[data-sketch-item="l2"]');
  const stroke = () => highlight.evaluate((line) => getComputedStyle(line).stroke);
  const checkTheme = async () => {
    assert.equal(await stroke(), await conflict.evaluate((message) => getComputedStyle(message).color));
    assert.notEqual(await stroke(), await other.evaluate((line) => getComputedStyle(line).stroke));
  };
  await checkTheme();
  const lightStroke = await stroke();
  await p.getByRole("button", { name: "Dark", exact: true }).click();
  await p.locator('html[data-theme="dark"]').waitFor();
  await checkTheme();
  assert.notEqual(await stroke(), lightStroke);

  const size = sk.getByRole("button", { name: "Size", exact: true });
  await size.click();
  await view.locator('line.hit[data-item="l1"]').dispatchEvent("click");
  assert.equal(await sk.getByLabel("Size value").inputValue(), "6");
  await size.click();
  assert.equal(await sk.getByLabel("Size value").count(), 0);
  assert.equal(await view.locator(".fights").count(), 1);
  await add("size", "l9", "2");
  await sk.getByRole("alert").filter({ hasText: "no l9" }).waitFor();
  await list.getByRole("button", { name: "Remove lock k6" }).click();
  await sk.locator(".solved").filter({ hasText: "3 sizes to go" }).waitFor({ timeout: 60000 });
  assert.equal(await view.locator(".fights").count(), 0);
  assert.equal(await list.locator(".fights").count(), 0);
  assert.equal(await conflict.count(), 0);
  assert.deepEqual(await geometry(), original);
  assert.equal(await list.locator("li").count(), 5);
  await p.close();
});

test("Sketcher: an intrinsic arc conflict marks the arc and the points named by its locks", async () => {
  const arc = sketchTools.arc(sketchTools.newSketch("Arc conflict", "front", [0, 0, 0]), [0, 0], [2, 0], [0, 2]).sketch;
  const sketch = sketchTools.line(arc, [4, 3], [5, 3]).sketch;
  sketch.locks = { k1: { fixed: "p1" }, k2: { fixed: "p2" }, k3: { distance: ["p1", "p3"], value: 3 } };
  const p = await open();
  try {
    await p.locator("input[type=file]").setInputFiles({
      name: "Arc conflict.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({
        schema: SCHEMA, customer: "Synthetic", job: "Sketches", item: sketch.name, version: "v1",
        qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [sketch],
      })),
    });
    await p.getByRole("tab", { name: /^Sketch/ }).click();
    const card = p.locator('[data-source-sketch="Arc conflict"]');
    const alert = card.getByRole("alert").filter({ hasText: /These locks fight:.*\ba1\b/ });
    await alert.waitFor();
    const view = card.getByRole("img");
    assert.deepEqual(await view.locator(".fights").evaluateAll((marks) =>
      marks.map((mark) => mark.getAttribute("data-sketch-item") ?? mark.getAttribute("data-point"))),
    ["a1", "p1", "p2", "p3"]);
    await card.getByRole("button", { name: "Remove lock k3" }).click();
    await card.locator(".solved").filter({ hasText: /^5 sizes to go/ }).waitFor();
    assert.equal(await view.locator(".fights").count(), 0);
  } finally { await p.close(); }
});

// WORKLIST D4 (14 Dec 2026): one Size tool. Click a line and it offers the line's length; click two points and it offers their
// distance; type the value and press Enter, and a size lock is added.
test("Sketcher: the Size tool offers the likely size of what is clicked and locks it", async () => {
  const p = await open();
  await p.getByRole("tab", { name: /^Sketch/ }).click();
  const sk = p.getByRole("region", { name: "Sketches" });
  await sk.getByRole("button", { name: "New sketch" }).click();
  await sk.locator(".solved").filter({ hasText: "4 sizes to go" }).waitFor({ timeout: 60000 });
  await sk.getByRole("button", { name: "Size" }).click();
  await sk.locator("line.hit[data-item=l1]").dispatchEvent("click"); // a level line has no height, so Playwright cannot aim at it
  const box = sk.getByLabel("Size value");
  assert.equal(await box.inputValue(), "6", "a line offers its length");
  await box.fill("5");
  await box.press("Enter");
  await sk.getByRole("list", { name: "Locks" }).getByText("l1 is 5").waitFor();
  await sk.locator(".solved").filter({ hasText: "3 sizes to go" }).waitFor({ timeout: 60000 });
  await sk.locator("[data-point=p1]").click();
  await sk.locator("[data-point=p3]").click();
  assert.equal(await sk.getByLabel("Size value").inputValue(), "6.4031", "two points offer their distance, with the line pulled to its new size");
  await p.close();
});

test("Sketcher: the Line and Rectangle tools draw from two clicks", async () => {
  const p = await open();
  await p.getByRole("tab", { name: /^Sketch/ }).click();
  const sk = p.getByRole("region", { name: "Sketches" });
  await sk.getByRole("button", { name: "New sketch" }).click();
  await sk.locator(".solved").filter({ hasText: "4 sizes to go" }).waitFor({ timeout: 60000 });
  const view = sk.getByRole("img", { name: /^Sketch 1:/ });
  await sk.getByRole("button", { name: "Line", exact: true }).click();
  await sk.locator("[data-point=p1]").click();
  await sk.locator("[data-point=p3]").click();
  await view.and(p.getByLabel("Sketch 1: 4 points, 5 lines, arcs and circles")).waitFor();
  await sk.getByRole("button", { name: "Rectangle", exact: true }).click();
  await view.click({ position: { x: 8, y: 8 } });
  await view.click({ position: { x: 60, y: 50 } });
  await p.getByLabel("Sketch 1: 8 points, 9 lines, arcs and circles").waitFor();
  await sk.getByRole("button", { name: "Circle", exact: true }).click();
  await view.click({ position: { x: 20, y: 200 } });
  await view.click({ position: { x: 50, y: 200 } });
  await p.getByLabel("Sketch 1: 9 points, 10 lines, arcs and circles").waitFor();
  // A Size lock on the circle changes its stored diameter, though no point moves.
  await sk.getByRole("button", { name: "Size", exact: true }).click();
  await sk.locator("[data-item]").last().dispatchEvent("click");
  await sk.getByLabel("Size value").fill("3");
  await sk.getByLabel("Size value").press("Enter");
  await sk.locator("circle.round").waitFor();
  await p.waitForFunction(() => Number(document.querySelector("circle.round")?.getAttribute("r")) === 1.5);
  await sk.getByRole("button", { name: "Arc", exact: true }).click();
  await view.click({ position: { x: 100, y: 230 } });
  await view.click({ position: { x: 150, y: 228 } });
  await view.click({ position: { x: 200, y: 230 } });
  await p.getByLabel("Sketch 1: 12 points, 11 lines, arcs and circles").waitFor();
  // A nearly straight arc has a far-off centre; the view must still frame the sketch, not the centre.
  assert.ok(Number((await view.getAttribute("viewBox"))!.split(" ")[3]) < 30, "the view frames the arc, not its centre");
  // A Slot takes two end centres and a click for its width: 2 arcs, 2 lines, 6 points.
  await sk.getByRole("button", { name: "Slot", exact: true }).click();
  await view.click({ position: { x: 20, y: 120 } });
  await view.click({ position: { x: 120, y: 120 } });
  await view.click({ position: { x: 70, y: 140 } });
  await p.getByLabel("Sketch 1: 18 points, 15 lines, arcs and circles").waitFor();
  // Typing a size while drawing: a rectangle from one click, 2 wide and 1 high toward the pointer.
  await sk.getByRole("button", { name: "Rectangle", exact: true }).click();
  await view.click({ position: { x: 30, y: 30 } });
  await view.hover({ position: { x: 90, y: 90 } });
  await sk.getByLabel("Size while drawing").fill("2 1");
  await sk.getByLabel("Size while drawing").press("Enter");
  await p.getByLabel("Sketch 1: 22 points, 19 lines, arcs and circles").waitFor();
  await p.close();
});
