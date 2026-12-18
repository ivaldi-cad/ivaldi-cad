// QA 12 Dec 2026, round A: no work is lost or misplaced. The part being drawn and what was typed for it survive a tab
// change, a click on the piece and a menu jump; nothing unfinished or unsaved is dropped without asking first (a design
// switch, a timeline step, Edit sketch, Draw a plate on an open edit, Cancel, and closing the page); Undo never leaves a
// gap in the drawn list; a part keeps its own place in the view's tree; a name clash, a size that is not inches and a
// wood plate with a shape are said in the editor before the part is made; and a size off the sixteenths keeps its exact
// decimal when it is retyped. The adversarial review of this round (R1 to R11) is tested at the end: the part being drawn
// kept in sight, two open editors kept apart, a part made during a save kept, eyes and menus following a part by its name,
// Undo keeping an edit an edit, the save bar's words kept across tabs, plain words when the server is away, a red box red,
// one click after a fix, and a new part held until its design is built. In a real browser against a data folder of its own.
import { test, before, after } from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { SCHEMA, tableLeg, worldBox, type Design } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-app-keep-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const server_ = await import("../../server/src/server.ts");
const { start } = server_;
const designs = () => server_.designs() as { name: string; design: Design; saved?: string }[];
const { buildApp } = await import("../build.mjs");
const { buildModel } = await import("../src/model.ts");

let server: http.Server, browser: Browser, url = "";
const errors: string[] = [];
before(async () => {
  await buildApp();
  server = await start(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
});
after(async () => { await browser?.close(); server?.close(); fs.rmSync(data, { recursive: true, force: true }); });

const COFFEE = designs().findIndex((d) => /^Coffee table/.test(d.name));
const CONFERENCE = designs().findIndex((d) => /^Conference table, 10 ft/.test(d.name));
const END = designs().findIndex((d) => /^End table/.test(d.name));
const parts = async (p: Page) => Number((await p.locator(".meta").textContent())!.match(/^(\d+) parts/)![1]);

async function open(width = 1400, ctx?: BrowserContext): Promise<Page> {
  // ctx: one browser profile, so the browser's own storage is shared (a tab that comes back after a crash).
  const p = ctx ? await ctx.newPage() : await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  p.on("console", (m) => {
    if ((m.type() === "error" || m.type() === "warning") && !/GL Driver Message .*Performance/.test(m.text())
      && !/Blit feedback loop/.test(m.text()) && !/status of 400/.test(m.text())) errors.push(m.text());
  });
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto(url);
  await p.waitForSelector(".badge");
  await p.getByLabel("Design").selectOption(String(COFFEE));
  await p.waitForFunction((t) => document.querySelector(".meta")?.textContent?.startsWith(t), ((m) => `${m.parts.length} parts, ${m.cut.weightLb.toFixed(1)} lb`)(buildModel(designs()[COFFEE]!.design)));
  return p;
}
const type = async (p: Page, label: string, text: string) => { const i = p.getByLabel(label, { exact: true }); await i.fill(text); await i.press("Enter"); };
const value = (p: Page, label: string) => p.getByLabel(label, { exact: true }).inputValue();
const tab = (p: Page, name: RegExp) => p.locator("nav.tabs button", { hasText: name }).click();
/** Every question the page asks (window.confirm), answered No unless told otherwise. */
function questions(p: Page) {
  const said: string[] = [];
  let yes = false;
  p.on("dialog", (d) => { said.push(d.message()); void (yes ? d.accept() : d.dismiss()); });
  return { said, answer: (y: boolean) => { yes = y; } };
}
test("a late startup list keeps an early upload, its edits, unfinished plate and Save target", async () => {
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  const upload = { schema: SCHEMA, customer: "Synthetic", job: "Startup", item: "Uploaded A", version: "v1",
    qty: 1, template: tableLeg.ID, params: { kind: "coffee", lower: "shelf" }, overrides: [] };
  let release!: () => void;
  const gate = new Promise<void>((ok) => { release = ok; });
  await p.route("**/api/designs", async (r) => {
    await gate;
    await r.fulfill({ json: [{ name: "Listed B", design: { ...upload, item: "Listed B" } }] });
  });
  await p.route("**/api/save", (r) => r.fulfill({ json: { ok: false, refusal: "Test only" } }));
  try {
    await p.goto(url);
    await p.locator("input[type=file]").setInputFiles({ name: "A.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(upload)) });
    const selected = p.locator('select[aria-label="Design"] option:checked');
    await selected.filter({ hasText: "A.json (opened)" }).waitFor({ state: "attached" });
    await tab(p, /^Parameters/);
    await p.getByLabel("Lower level", { exact: true }).selectOption("stretcher");
    await p.getByRole("button", { name: "Draw a plate", exact: true }).click();
    await p.getByLabel("Name", { exact: true }).fill("Unfinished C");
    release();
    await p.locator('select[aria-label="Design"] option', { hasText: "Listed B" }).waitFor({ state: "attached" });
    assert.equal(await selected.textContent(), "A.json (opened)");
    assert.equal(await value(p, "Name"), "Unfinished C");
    assert.ok(await warns(p));
    await tab(p, /^Parameters/);
    assert.equal(await value(p, "Lower level"), "stretcher");
    await p.getByLabel("Your name").fill("Operator");
    await p.getByLabel("Why").fill("Change the lower level");
    const [request] = await Promise.all([p.waitForRequest("**/api/save"), p.getByRole("button", { name: "Save as next version" }).click()]);
    const body = request.postDataJSON();
    assert.equal(body.from.item, upload.item);
    assert.equal(body.params.lower, "stretcher");
  } finally { release(); await p.close(); }
});

/** Waits (up to 10 s) until the test's own condition holds: a question is answered outside the page. */
async function until(ok: () => boolean, what: string) {
  for (let t = Date.now(); !ok(); await new Promise((r) => setTimeout(r, 50))) if (Date.now() - t > 10000) assert.fail(`waited for ${what}`);
}
/** Whether the page asks before it is closed or reloaded (its beforeunload warning). */
const warns = (p: Page) => p.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
/**
 * The browser tree's Drawn assembly, opened. It is waited for: the timeline lists a part made at once, the tree once the
 * piece is rebuilt (looked for only once, it was sometimes not there yet and the group stayed shut).
 */
async function openDrawn(p: Page) {
  const tree = p.getByRole("tree", { name: "Parts tree" });
  const caret = tree.getByRole("button", { name: /^(Open|Close) Drawn$/ }).first();
  await caret.waitFor();
  if ((await caret.getAttribute("aria-label"))!.startsWith("Open")) await caret.click();
  return tree;
}

test("BUG-04: the plate being drawn and its typed sizes survive a tab change and a click on the piece; a member too", async () => {
  const p = await open();
  await p.locator("[data-draw-plate]").click();
  await type(p, "Name", "Keep Me");
  await type(p, "Width", "6");
  await p.getByLabel("Height", { exact: true }).fill("5-1/2");
  await tab(p, /^Cut list$/);
  await tab(p, /^Sketch/);
  assert.equal(await value(p, "Name"), "Keep Me");
  assert.equal(await value(p, "Width"), "6");
  assert.equal(await value(p, "Height"), "5-1/2");
  // One click on the piece in the 3D view shows that part (the Part tab); the plate is still there after.
  const view = p.getByRole("img", { name: /3D view/ });
  const box = (await view.boundingBox())!;
  let hit = false;
  for (let fy = 0.3; fy <= 0.7 && !hit; fy += 0.05) for (let fx = 0.3; fx <= 0.7 && !hit; fx += 0.05) {
    await p.mouse.move(box.x + box.width * fx, box.y + box.height * fy);
    if (await p.locator(".view").getAttribute("data-pointed")) { await p.mouse.click(box.x + box.width * fx, box.y + box.height * fy); hit = true; }
  }
  assert.ok(hit, "a part of the table under the pointer");
  await p.locator("nav.tabs button.on", { hasText: /^Part$/ }).waitFor();
  await tab(p, /^Sketch/);
  assert.equal(await value(p, "Name"), "Keep Me");
  assert.equal(await value(p, "Width"), "6");
  // A member being drawn is kept the same way.
  await p.locator("[data-draw-member]").click();
  await type(p, "Name", "Keep Member");
  await type(p, "To X", "100");
  await tab(p, /^Checks/);
  await tab(p, /^Members/);
  assert.equal(await value(p, "Name"), "Keep Member");
  assert.equal(await value(p, "To X"), "100");
  // And the plate is still there beside it.
  await tab(p, /^Sketch/);
  assert.equal(await value(p, "Name"), "Keep Me");
  assert.deepEqual(errors, []);
  await p.close();
});

test("BUG-04: an unfinished plate is never dropped without asking: a timeline step, Edit sketch, Draw a plate and Cancel ask first; the page warns before it closes", async () => {
  const p = await open();
  const q = questions(p);
  assert.equal(await warns(p), false, "nothing to lose yet");
  await p.locator("[data-draw-plate]").click();
  assert.equal(await warns(p), true, "a part is being drawn");
  await type(p, "Name", "First");
  await p.getByRole("button", { name: "Make it a part" }).click();
  await p.locator(".timeline .step.drawn").getByText("Plate: First").waitFor();
  await p.locator("[data-draw-plate]").click();
  await type(p, "Name", "Second");
  // A timeline step asks; No keeps the new plate.
  await p.locator(".timeline .step.drawn").getByText("Plate: First").click();
  assert.equal(q.said.length, 1, "asked once");
  assert.match(q.said[0]!, /^Leave without saving\? The plate "Second" is not a part yet/);
  assert.equal(await value(p, "Name"), "Second");
  assert.match((await p.locator(".sketch-head b").textContent())!, /New plate/);
  // So does Edit sketch from the part's menu.
  const tree = await openDrawn(p);
  await tree.locator(".part button.name", { hasText: /^First/ }).first().click({ button: "right" });
  await p.getByRole("menu").getByRole("menuitem", { name: "Edit sketch" }).click();
  assert.equal(q.said.length, 2);
  await tab(p, /^Sketch/);
  assert.equal(await value(p, "Name"), "Second");
  // Cancel asks too when something would be lost; Yes closes it.
  await p.locator(".sketch").getByRole("button", { name: "Cancel" }).click();
  assert.equal(q.said.length, 3);
  assert.equal(await value(p, "Name"), "Second");
  q.answer(true);
  await p.locator(".sketch").getByRole("button", { name: "Cancel" }).click();
  assert.equal(q.said.length, 4);
  await p.locator(".sketch .drawn").waitFor();
  q.answer(false);
  // An edit of a made plate: Draw a plate on the ribbon asks before it drops the edit.
  await p.locator(".timeline .step.drawn").getByText("Plate: First").click();
  assert.equal(q.said.length, 4, "nothing was open to lose");
  await type(p, "Width", "9");
  await p.locator("[data-draw-plate]").click();
  assert.equal(q.said.length, 5);
  assert.match(q.said[4]!, /^Leave without saving\? The changes to the plate "First" will be lost\./);
  assert.equal(await value(p, "Width"), "9");
  // Nothing changed: Cancel closes without asking.
  await type(p, "Width", "4");
  await p.locator(".sketch").getByRole("button", { name: "Cancel" }).click();
  assert.equal(q.said.length, 5, "nothing to lose, nothing asked");
  await p.locator(".sketch .drawn").waitFor();
  assert.equal(await warns(p), true, "the made plate is not saved yet");
  assert.deepEqual(errors, []);
  await p.close();
});

test("BUG-11: a design switch with unsaved work asks first, and No keeps it all: the Design list, Open and Start drawing", async () => {
  const p = await open();
  const q = questions(p);
  await p.locator("[data-draw-plate]").click();
  await type(p, "Name", "Made");
  await p.getByRole("button", { name: "Make it a part" }).click();
  await p.locator(".timeline .step.drawn").getByText("Plate: Made").waitFor();
  await p.getByLabel("Design", { exact: true }).selectOption(String(END));
  assert.equal(q.said.length, 1);
  assert.equal(q.said[0], "Leave without saving? 1 unsaved change will be lost.");
  assert.equal(await p.getByLabel("Design", { exact: true }).inputValue(), String(COFFEE), "still on the coffee table");
  assert.match((await p.locator(".timeline").textContent())!, /Plate: Made/);
  // Open a file: asked, and kept.
  const f = path.join(data, "Other v1.json");
  fs.writeFileSync(f, JSON.stringify(designs()[END]!.design));
  await p.locator("input[type=file]").setInputFiles(f);
  await until(() => q.said.length === 2, "the question on Open");
  assert.equal(await p.getByLabel("Design", { exact: true }).inputValue(), String(COFFEE));
  // Start drawing a new design from scratch: asked, and kept.
  await p.locator("[data-new-scratch]").click();
  const form = p.getByRole("form", { name: "New design from scratch" });
  await form.getByLabel("Customer").fill("Keep Co");
  await form.getByLabel("Job").fill("Keep Job");
  await form.getByLabel("Item").fill("Keep Item");
  await form.getByRole("button", { name: "Start drawing" }).click();
  await until(() => q.said.length === 3, "the question on Start drawing");
  assert.equal(await p.getByLabel("Design", { exact: true }).inputValue(), String(COFFEE));
  assert.match((await p.locator(".timeline").textContent())!, /Plate: Made/);
  // Yes leaves.
  q.answer(true);
  await p.getByLabel("Design", { exact: true }).selectOption(String(END));
  await p.waitForFunction(() => !/Plate: Made/.test(document.querySelector(".timeline")?.textContent ?? ""));
  assert.equal(q.said.length, 4);
  assert.equal(await warns(p), false);
  assert.deepEqual(errors, []);
  await p.close();
});

test("BUG-05: Undo changes with a new plate open keeps it a new plate, and making it a part leaves no gap", async () => {
  const p = await open();
  const before = await parts(p);
  await p.locator("[data-draw-plate]").click();
  await p.getByRole("button", { name: "Make it a part" }).click();
  await p.waitForFunction((n) => document.querySelector(".meta")?.textContent?.startsWith(`${n + 1} parts`), before);
  await p.locator("[data-draw-plate]").click();
  await tab(p, /^Members/);
  await p.getByRole("button", { name: "Undo changes" }).click();
  await p.waitForFunction((n) => document.querySelector(".meta")?.textContent?.startsWith(`${n} parts`), before);
  await tab(p, /^Sketch/);
  assert.match((await p.locator(".sketch-head b").textContent())!, /New plate/);
  await p.getByRole("button", { name: "Make it a part" }).click();
  await p.waitForFunction((n) => document.querySelector(".meta")?.textContent?.startsWith(`${n + 1} parts`), before);
  assert.equal(await p.locator(".sketch .refusal").count(), 0);
  assert.equal(await p.locator(".timeline .step.drawn").count(), 1);
  assert.deepEqual(errors, []);
  await p.close();
});

test("CODE-03: a hidden member stays hidden, and the new plate shows, when a plate is drawn after it", async () => {
  const p = await open();
  await p.locator("[data-draw-member]").click();
  await type(p, "Name", "Rail");
  await p.locator(".sketch.members").getByRole("button", { name: "Make it a part" }).click();
  await p.locator(".timeline .step.member").getByText("Member: Rail").waitFor();
  const tree = await openDrawn(p);
  const rail = tree.getByRole("button", { name: /^Visible: Rail/ });
  await rail.click();
  assert.equal(await rail.getAttribute("aria-pressed"), "false");
  await p.locator("[data-draw-plate]").click();
  await type(p, "Name", "Gusset");
  await p.getByRole("button", { name: "Make it a part" }).click();
  await p.locator(".timeline .step.drawn").getByText("Plate: Gusset").waitFor();
  const gusset = tree.getByRole("button", { name: /^Visible: Gusset/ });
  await gusset.waitFor();
  assert.equal(await rail.getAttribute("aria-pressed"), "false", "the rail is still hidden");
  assert.equal(await gusset.getAttribute("aria-pressed"), "true", "the new plate shows");
  // The timeline lists them in the order drawn.
  assert.deepEqual(await p.locator(".timeline .step.drawn").allTextContents(), ["Member: Rail", "Plate: Gusset"]);
  assert.deepEqual(errors, []);
  await p.close();
});

test("CODE-01: a plate named like a member is refused in the editor, before it is made", async () => {
  const p = await open();
  await p.locator("[data-draw-member]").click();
  await p.locator(".sketch.members").getByRole("button", { name: "Make it a part" }).click();
  await p.locator(".timeline .step.member").getByText("Member: Member 1").waitFor();
  await p.locator("[data-draw-plate]").click();
  await type(p, "Name", "Member 1");
  await p.locator(".sketch .refusal").getByText(/Two drawn parts are called "Member 1"/).waitFor();
  assert.ok(await p.getByRole("button", { name: "Make it a part" }).isDisabled());
  assert.deepEqual(errors, []);
  await p.close();
});

test("CODE-02: a box that is not inches keeps its text and its red message, and holds Make it a part, until it is fixed", async () => {
  const p = await open();
  await p.locator("[data-draw-plate]").click();
  await type(p, "Width", "abc");
  await p.locator(".sketch .refusal").getByText(/Width: "abc" is not inches/).waitFor();
  await type(p, "Height", "5");
  assert.equal(await p.locator(".sketch .refusal").getByText(/Width: "abc" is not inches/).count(), 1, "the width's message stays");
  assert.equal(await value(p, "Width"), "abc");
  assert.ok(await p.getByRole("button", { name: "Make it a part" }).isDisabled());
  // The pattern is held too.
  await p.getByRole("button", { name: "Add a hole" }).click();
  assert.ok(await p.getByRole("button", { name: "Make the pattern" }).isDisabled());
  await p.getByRole("button", { name: "Take out hole 1" }).click();
  await type(p, "Width", "6");
  assert.equal(await p.locator(".sketch .refusal").count(), 0);
  await p.getByRole("button", { name: "Make it a part" }).click();
  await p.waitForFunction(() => /: 6 x 5;/.test(document.querySelector(".timeline .step.drawn")?.getAttribute("title") ?? ""));
  // A member's boxes the same way.
  await p.locator("[data-draw-member]").click();
  await type(p, "From X", "abc");
  await type(p, "To X", "30");
  const panel = p.locator(".sketch.members");
  assert.equal(await panel.locator(".refusal").getByText(/From X: "abc" is not inches/).count(), 1);
  assert.ok(await panel.getByRole("button", { name: "Make it a part" }).isDisabled());
  assert.deepEqual(errors, []);
  await p.close();
});

test("CODE-04: a corner-by-corner plate turned to wood loses its shape with its round corners, and can be made", async () => {
  const p = await open();
  await p.locator("[data-draw-plate]").click();
  await p.getByLabel("Shape").selectOption("corners");
  await p.getByLabel("Material").selectOption("walnut 3/4");
  assert.equal(await p.locator(".sketch .refusal").getByText(/take out its shape/).count(), 0);
  assert.equal(await p.locator("[data-corner]").count(), 0, "no corner rows left with no way to take them out");
  await p.getByLabel("Grain").selectOption("lengthwise");
  assert.equal(await p.locator(".sketch .refusal").count(), 0);
  assert.ok(!(await p.getByRole("button", { name: "Make it a part" }).isDisabled()));
  assert.deepEqual(errors, []);
  await p.close();
});

test("BUG-08: a plate's size off the sixteenths shows its exact decimal and keeps it when retyped; a member's length too", async () => {
  const p = await open();
  await p.locator("[data-draw-plate]").click();
  await type(p, "Name", "Odd");
  await type(p, "Width", "4.03");
  assert.equal(await value(p, "Width"), "4 [4.03]");
  await type(p, "Width", await value(p, "Width"));
  assert.equal(await value(p, "Width"), "4 [4.03]");
  await p.getByRole("button", { name: "Make it a part" }).click();
  await p.locator(".timeline .step.drawn").getByText("Plate: Odd").click();
  assert.equal(await value(p, "Width"), "4 [4.03]");
  await p.locator(".sketch").getByRole("button", { name: "Cancel" }).click();
  await p.locator("[data-draw-member]").click();
  await type(p, "From X", "0");
  await type(p, "To X", "24.03");
  assert.equal(await p.locator(".sketch.members [data-length]").textContent(), "24 [24.03] long");
  assert.deepEqual(errors, []);
  await p.close();
});

test("UX-03: each new part starts 6 in past the right edge of every built part, drawn ones included, so default plates never overlap", async () => {
  const p = await open();
  const overlap = () => p.locator(".checks tr.fail", { hasText: /overlap/ }).count();
  // On the coffee table (48 long): the first plate at 54, the next 6 past it.
  await p.locator("[data-draw-plate]").click();
  assert.equal(await value(p, "Corner X"), "54");
  await p.getByRole("button", { name: "Make it a part" }).click();
  await p.locator("[data-draw-plate]").click();
  assert.equal(await value(p, "Corner X"), "64", "6 past the first plate's right edge at 58");
  await p.getByRole("button", { name: "Make it a part" }).click();
  await p.locator("[data-draw-member]").click();
  assert.equal(await value(p, "From X"), "74");
  await p.locator(".sketch.members").getByRole("button", { name: "Cancel" }).click();
  await p.locator(".timeline .step.drawn").nth(1).waitFor();
  await p.waitForFunction(() => /^\d+ parts/.test(document.querySelector(".meta")?.textContent ?? "") && !document.querySelector(".building"));
  await tab(p, /^Checks/);
  assert.equal(await overlap(), 0, "no two parts overlap");
  await p.close();
  // From scratch: the first at 6 (nothing built yet), the second at 16.
  const q = await open();
  await q.locator("[data-new-scratch]").click();
  const form = q.getByRole("form", { name: "New design from scratch" });
  await form.getByLabel("Customer").fill("Edge Co");
  await form.getByLabel("Job").fill("Edge Job");
  await form.getByLabel("Item").fill("Two Plates");
  await form.getByRole("button", { name: "Start drawing" }).click();
  await q.locator(".sketch-view").waitFor();
  assert.equal(await value(q, "Corner X"), "6");
  await q.getByRole("button", { name: "Make it a part" }).click();
  await q.locator("[data-draw-plate]").click();
  assert.equal(await value(q, "Corner X"), "16");
  await q.getByRole("button", { name: "Make it a part" }).click();
  await q.waitForFunction(() => document.querySelector(".meta")?.textContent?.startsWith("2 parts"));
  await tab(q, /^Checks/);
  assert.equal(await q.locator(".checks tr.fail", { hasText: /overlap/ }).count(), 0, "no two parts overlap");
  assert.deepEqual(errors, []);
  await q.close();
});

test("UX-01: the part being drawn shows in the view as a ghost, off the parts count and cut list; once made, the view brings it into sight", async () => {
  const p = await open();
  const before = await parts(p);
  const ghosts = (n: number) => p.waitForFunction((k) => document.querySelector(".view")?.getAttribute("data-ghosts") === String(k), n);
  await p.locator("[data-draw-member]").click();
  await type(p, "Name", "Long Rail");
  await type(p, "To X", "120");
  await ghosts(1);
  assert.equal(await parts(p), before, "not on the parts count");
  await tab(p, /^Cut list$/);
  assert.doesNotMatch((await p.locator("aside").textContent())!, /Long Rail/, "not on the cut list");
  await tab(p, /^Members/);
  await p.locator(".sketch.members").getByRole("button", { name: "Make it a part" }).click();
  await p.waitForFunction((n) => document.querySelector(".meta")?.textContent?.startsWith(`${n + 1} parts`), before);
  await ghosts(0);
  // Made, the whole of it is in sight: the view framed it, as it ran past the edge of what was shown.
  await p.waitForFunction(() => document.querySelector(".view")?.getAttribute("data-outside") === "0");
  // A plate being drawn shows as a ghost too, and goes with Cancel.
  await p.locator("[data-draw-plate]").click();
  await ghosts(1);
  await p.locator(".sketch").getByRole("button", { name: "Cancel" }).click();
  await ghosts(0);
  // A part made where the view already shows it leaves the user's view as it was. (While it is drawn, its ghost is kept in
  // sight: review R1. So the user's own view is taken once it sits inside the piece.)
  await p.locator("[data-draw-member]").click();
  for (const [k, v] of [["From X", "20"], ["From Y", "12"], ["From Z", "9"], ["To X", "28"], ["To Y", "12"], ["To Z", "9"]]) await type(p, k!, v!);
  await p.getByRole("button", { name: "Home", exact: true }).click();
  await p.getByRole("img", { name: /3D view/ }).press("+");
  const far = await p.locator(".view").getAttribute("data-far");
  await p.locator(".sketch.members").getByRole("button", { name: "Make it a part" }).click();
  await p.waitForFunction((n) => document.querySelector(".meta")?.textContent?.startsWith(`${n + 2} parts`), before);
  await p.waitForFunction(() => !document.querySelector(".building"));
  assert.equal(await p.locator(".view").getAttribute("data-far"), far, "the camera stayed where the user put it");
  assert.deepEqual(errors, []);
  await p.close();
});

// Dave, 12 Dec 2026: "yes new design starts at v1".
test("BUG-10: New from scratch refuses a customer, job and item that already has a version; a design from scratch is first saved as v1", async () => {
  const p = await open();
  const start = async (customer: string, job: string, item: string) => {
    await p.locator("[data-new-scratch]").click();
    const form = p.getByRole("form", { name: "New design from scratch" });
    await form.getByLabel("Customer").fill(customer);
    await form.getByLabel("Job").fill(job);
    await form.getByLabel("Item").fill(item);
    await form.getByRole("button", { name: "Start drawing" }).click();
    return form;
  };
  // The house coffee table already has a v1: refused in words, and nothing new is opened.
  const form = await start("House template", "Sample", "Coffee table");
  await form.locator(".refusal").getByText("Coffee table already has v1 for this job; open it, or give the new one its own item name.").waitFor();
  assert.equal(await p.getByLabel("Design", { exact: true }).inputValue(), String(COFFEE));
  await form.getByRole("button", { name: "Cancel" }).click();
  // A new one starts, and its first save is v1, not v2.
  await start("Keep Co", "Brackets", "Keep Bracket");
  await p.locator(".sketch-view").waitFor();
  await type(p, "Name", "Bracket");
  await p.getByRole("button", { name: "Make it a part" }).click();
  await p.waitForFunction(() => document.querySelector(".meta")?.textContent?.startsWith("1 parts"));
  await p.getByLabel("Your name").fill("Claude test");
  await p.getByLabel("Why").fill("a bracket from scratch");
  await p.getByRole("button", { name: "Save as v1" }).click();
  await p.locator(".sketch .saved").waitFor();
  assert.match((await p.locator(".sketch .saved").textContent())!, /^Saved v1 /);
  const v1 = path.join(data, "designs", "Keep Co", "Brackets", "Keep Bracket v1.json");
  assert.equal((JSON.parse(fs.readFileSync(v1, "utf8")) as Design).drawn!.length, 1, "v1 has the plate");
  assert.ok(!fs.existsSync(path.join(data, "designs", "Keep Co", "Brackets", "Keep Bracket v2.json")), "no v2");
  assert.match((await p.getByLabel("Design", { exact: true }).locator("option:checked").textContent())!, /Keep Bracket v1 \(saved\)/);
  // The job record still has it when the file is gone: the same names, in any case, are refused.
  fs.rmSync(v1);
  await p.goto(url);
  await p.waitForSelector(".badge");
  const again = await start("keep co", "BRACKETS", "keep bracket");
  await again.locator(".refusal").getByText(/^keep bracket already has v1 for this job/).waitFor();
  assert.deepEqual(errors, []);
  await p.close();
});

// The adversarial review of round A (12 Dec 2026): what it reproduced, each a test before its fix.

/** Waits until the page has built the piece and nothing is building. */
const idle = (p: Page) => p.waitForFunction(() => /^\d+ parts/.test(document.querySelector(".meta")?.textContent ?? "") && !document.querySelector(".building"));
/** Console errors the page logs for a request a test blocks on purpose; taken out of the errors list, the rest kept. */
function forget(from: number, ...said: RegExp[]) {
  const mine = errors.splice(from);
  errors.push(...mine.filter((e) => !said.some((r) => r.test(e))));
}

test("review R1: the part being drawn stays in sight while it is drawn, and Fit and Home frame it with the piece", async () => {
  const p = await open();
  const ghostsOut = (n: number) => p.waitForFunction((k) => document.querySelector(".view")?.getAttribute("data-ghosts-outside") === String(k), n);
  const someOut = () => p.waitForFunction(() => Number(document.querySelector(".view")?.getAttribute("data-ghosts-outside")) > 0);
  await p.locator("[data-draw-member]").click();
  await type(p, "Name", "Long Rail");
  await type(p, "To X", "120");
  await p.waitForFunction(() => document.querySelector(".view")?.getAttribute("data-ghosts") === "1");
  await ghostsOut(0);
  // Zoomed in past it, Fit brings it back with the piece; so does Home.
  const view = p.getByRole("img", { name: /3D view/ });
  for (let i = 0; i < 5; i++) await view.press("+");
  await someOut();
  await p.getByRole("button", { name: "Fit", exact: true }).click();
  await ghostsOut(0);
  for (let i = 0; i < 5; i++) await view.press("+");
  await someOut();
  await p.getByRole("button", { name: "Home", exact: true }).click();
  await ghostsOut(0);
  await p.close();
  // A narrow window (the 3D view is taller than it is wide): Home shows the whole table, and a new plate's ghost is in
  // sight from the start.
  const q = await open(960);
  await q.getByRole("button", { name: "Home", exact: true }).click();
  await q.waitForFunction(() => document.querySelector(".view")?.getAttribute("data-outside") === "0");
  await q.locator("[data-draw-plate]").click();
  await q.waitForFunction(() => document.querySelector(".view")?.getAttribute("data-ghosts") === "1");
  await q.waitForFunction(() => document.querySelector(".view")?.getAttribute("data-ghosts-outside") === "0");
  assert.deepEqual(errors, []);
  await q.close();
});

test("review R2: a part drawn while another is still open starts past it, so the two never overlap", async () => {
  const p = await open();
  const before = await parts(p);
  await p.locator("[data-draw-plate]").click();
  assert.equal(await value(p, "Corner X"), "54");
  await p.locator("[data-draw-member]").click();
  assert.equal(await value(p, "From X"), "64", "6 past the open plate's right edge at 58");
  await p.locator(".sketch.members").getByRole("button", { name: "Make it a part" }).click();
  await tab(p, /^Sketch/);
  assert.equal(await value(p, "Corner X"), "54");
  await p.getByRole("button", { name: "Make it a part" }).click();
  await p.waitForFunction((n) => document.querySelector(".meta")?.textContent?.startsWith(`${n + 2} parts`), before);
  await idle(p);
  await tab(p, /^Checks/);
  assert.equal(await p.locator(".checks tr.fail", { hasText: /overlap/ }).count(), 0, "no two parts overlap");
  // A frame left open, then a member: the member starts past the frame (94 + 24 = 118).
  await tab(p, /^Members/);
  await p.locator("[data-draw-frame]").click();
  assert.equal(await value(p, "Frame corner X"), "94", "6 past the member's end at 88");
  await p.locator("[data-draw-member]").click();
  assert.equal(await value(p, "From X"), "124");
  assert.deepEqual(errors, []);
  await p.close();
});

test("review R3: a part made while a save is under way is kept, as an unsaved change on the version saved", async () => {
  const p = await open();
  await p.locator("[data-new-scratch]").click();
  const form = p.getByRole("form", { name: "New design from scratch" });
  await form.getByLabel("Customer").fill("Race Co");
  await form.getByLabel("Job").fill("Race Job");
  await form.getByLabel("Item").fill("Race Item");
  await form.getByRole("button", { name: "Start drawing" }).click();
  await p.locator(".sketch-view").waitFor();
  await type(p, "Name", "First");
  await p.getByRole("button", { name: "Make it a part" }).click();
  await p.locator(".timeline .step.drawn").getByText("Plate: First").waitFor();
  await p.locator("[data-draw-plate]").click();
  await type(p, "Name", "Second");
  await tab(p, /^Members/);
  await p.getByLabel("Your name").fill("Claude test");
  await p.getByLabel("Why").fill("a slow save");
  // A slow save, as on a busy laptop: the answer is held back a second and a half.
  await p.route("**/api/save", async (r) => { await new Promise((x) => setTimeout(x, 1500)); await r.continue(); });
  await p.locator(".sketch.members .savebar button.primary").click();
  await tab(p, /^Sketch/);
  await p.getByRole("button", { name: "Make it a part" }).click();
  const v1 = path.join(data, "designs", "Race Co", "Race Job", "Race Item v1.json");
  await until(() => fs.existsSync(v1), "the save");
  await p.waitForFunction(() => /Race Item v1 \(saved\)/.test(document.querySelector("select[aria-label=Design] option:checked")?.textContent ?? ""));
  await p.locator(".timeline .step.drawn").getByText("Plate: Second").waitFor();
  await idle(p);
  assert.deepEqual(await p.locator(".timeline .step.drawn").allTextContents(), ["Plate: First", "Plate: Second"]);
  assert.equal(await p.locator(".timeline .step.draft").textContent(), "1 unsaved change");
  assert.deepEqual((JSON.parse(fs.readFileSync(v1, "utf8")) as Design).drawn!.map((d) => d.name), ["First"], "v1 is what was saved");
  assert.deepEqual(errors, []);
  await p.close();
});

test("review R4: taking out an earlier drawn part leaves each part hidden or shown as it was", async () => {
  const p = await open();
  for (const name of ["Alpha", "Bravo", "Charlie"]) {
    await p.locator("[data-draw-plate]").click();
    await type(p, "Name", name);
    await p.getByRole("button", { name: "Make it a part" }).click();
    await p.locator(".timeline .step.drawn").getByText(`Plate: ${name}`).waitFor();
  }
  await idle(p);
  const tree = await openDrawn(p);
  const eye = (name: string) => tree.getByRole("button", { name: new RegExp(`^Visible: ${name}`) });
  await eye("Charlie").waitFor();
  await eye("Bravo").click();
  assert.equal(await eye("Bravo").getAttribute("aria-pressed"), "false");
  await tab(p, /^Sketch/);
  await p.locator(".sketch .drawn tr", { hasText: "Alpha" }).getByRole("button", { name: "Take out" }).click();
  await p.waitForFunction(() => !/Plate: Alpha/.test(document.querySelector(".timeline")?.textContent ?? ""));
  await idle(p);
  await eye("Alpha").waitFor({ state: "detached" });
  assert.equal(await eye("Bravo").getAttribute("aria-pressed"), "false", "Bravo is still hidden");
  assert.equal(await eye("Charlie").getAttribute("aria-pressed"), "true", "Charlie still shows");
  assert.equal(await p.locator(".view").getAttribute("data-hidden"), "1");
  assert.deepEqual(errors, []);
  await p.close();
});

test("review R5: Edit sketch from a part's menu opens that plate, also while a change is refused; a plate taken out has none", async () => {
  const p = await open();
  for (const name of ["Alpha", "Bravo", "Charlie"]) {
    await p.locator("[data-draw-plate]").click();
    await type(p, "Name", name);
    await p.getByRole("button", { name: "Make it a part" }).click();
    await p.locator(".timeline .step.drawn").getByText(`Plate: ${name}`).waitFor();
  }
  await idle(p);
  await tab(p, /^Parameters/);
  await type(p, "Length", "2");
  await p.locator(".params .refusal").waitFor();
  await tab(p, /^Sketch/);
  await p.locator(".sketch .drawn tr", { hasText: "Alpha" }).getByRole("button", { name: "Take out" }).click();
  await p.waitForFunction(() => !/Plate: Alpha/.test(document.querySelector(".timeline")?.textContent ?? ""));
  await idle(p);
  const tree = await openDrawn(p);
  const menu = p.getByRole("menu");
  // The view keeps the last good piece, which still has Alpha: its menu has no Edit sketch, as Alpha is taken out.
  await tree.locator(".part button.name", { hasText: /^Alpha/ }).first().click({ button: "right" });
  await menu.waitFor();
  assert.equal(await menu.getByRole("menuitem", { name: "Edit sketch" }).count(), 0);
  await p.keyboard.press("Escape");
  await tree.locator(".part button.name", { hasText: /^Bravo/ }).first().click({ button: "right" });
  await menu.getByRole("menuitem", { name: "Edit sketch" }).click();
  assert.equal(await p.locator(".sketch-head b").textContent(), "Editing Bravo");
  assert.equal(await value(p, "Name"), "Bravo");
  assert.deepEqual(errors, []);
  await p.close();
});

test("review R6: Undo changes during an edit of a saved plate updated since keeps it the edit of that plate, never a second copy", async () => {
  const p = await open();
  await p.locator("[data-draw-plate]").click();
  await type(p, "Name", "P1");
  await p.getByRole("button", { name: "Make it a part" }).click();
  await p.locator(".timeline .step.drawn").getByText("Plate: P1").waitFor();
  const forWhom = p.getByRole("group", { name: "Who it is for" });
  await forWhom.getByLabel("Customer", { exact: true }).fill("Pat Doe");
  await forWhom.getByLabel("Job", { exact: true }).fill("Den");
  await p.getByLabel("Your name").fill("Claude test");
  await p.getByLabel("Why").fill("a plate");
  await p.getByRole("button", { name: "Save as v1" }).click();
  await p.locator(".sketch .saved").waitFor();
  await p.locator(".timeline .step.drawn").getByText("Plate: P1").click();
  await type(p, "Width", "9");
  await p.getByRole("button", { name: "Update the part" }).click();
  await p.waitForFunction(() => /: 9 x 4;/.test(document.querySelector(".timeline .step.drawn")?.getAttribute("title") ?? ""));
  await p.locator(".timeline .step.drawn").getByText("Plate: P1").click();
  await type(p, "Width", "10");
  await tab(p, /^Members/);
  await p.getByRole("button", { name: "Undo changes" }).click();
  await p.waitForFunction(() => /: 4 x 4;/.test(document.querySelector(".timeline .step.drawn")?.getAttribute("title") ?? ""));
  await tab(p, /^Sketch/);
  assert.equal(await p.locator(".sketch-head b").textContent(), "Editing P1");
  assert.equal(await value(p, "Width"), "10");
  assert.equal(await p.locator(".sketch .refusal").count(), 0);
  await p.getByRole("button", { name: "Update the part" }).click();
  await p.waitForFunction(() => /: 10 x 4;/.test(document.querySelector(".timeline .step.drawn")?.getAttribute("title") ?? ""));
  assert.equal(await p.locator(".timeline .step.drawn").count(), 1, "one P1, not two");
  assert.deepEqual(errors, []);
  await p.close();
});

test("review R7: who it is for, and why, stay typed when the tab changes", async () => {
  const p = await open();
  await tab(p, /^Parameters/);
  await type(p, "Depth", "22");
  await p.locator(".params .param.changed").waitFor();
  const forWhom = p.getByRole("group", { name: "Who it is for" });
  await forWhom.getByLabel("Customer", { exact: true }).fill("Pat Doe");
  await forWhom.getByLabel("Job", { exact: true }).fill("Living room");
  await p.getByLabel("Why").fill("a narrower top");
  await tab(p, /^Sketch/);
  assert.equal(await forWhom.getByLabel("Customer", { exact: true }).inputValue(), "Pat Doe");
  assert.equal(await forWhom.getByLabel("Job", { exact: true }).inputValue(), "Living room");
  assert.equal(await p.getByLabel("Why").inputValue(), "a narrower top");
  await tab(p, /^Parameters/);
  assert.equal(await forWhom.getByLabel("Customer", { exact: true }).inputValue(), "Pat Doe");
  assert.equal(await forWhom.getByLabel("Job", { exact: true }).inputValue(), "Living room");
  assert.equal(await forWhom.getByLabel("Item", { exact: true }).inputValue(), "Coffee table");
  assert.equal(await p.getByLabel("Why").inputValue(), "a narrower top");
  assert.deepEqual(errors, []);
  await p.close();
});

test("review R8: when the server cannot be reached or answers badly, the words are plain, with no code words", async () => {
  const p = await open();
  const from = errors.length;
  const start = async () => {
    await p.locator("[data-new-scratch]").click();
    const form = p.getByRole("form", { name: "New design from scratch" });
    await form.getByLabel("Customer").fill("Net Co");
    await form.getByLabel("Job").fill("Net Job");
    await form.getByLabel("Item").fill("Net Item");
    await form.getByRole("button", { name: "Start drawing" }).click();
    return form.locator(".refusal");
  };
  const plain = "The app could not check with its server which versions this item already has. Try again.";
  await p.route("**/api/versions*", (r) => r.abort());
  const said = await start();
  await said.waitFor();
  assert.equal(await said.textContent(), plain);
  await p.unroute("**/api/versions*");
  await p.route("**/api/versions*", (r) => r.fulfill({ status: 500, body: "oops" }));
  await p.getByRole("form", { name: "New design from scratch" }).getByRole("button", { name: "Start drawing" }).click();
  await p.waitForFunction(() => !!document.querySelector(".new-scratch .refusal"));
  assert.equal(await p.locator(".new-scratch .refusal").textContent(), plain);
  await p.getByRole("form", { name: "New design from scratch" }).getByRole("button", { name: "Cancel" }).click();
  // A save that cannot reach the server, or gets an error page back, says so in plain words; What changed too.
  // M19 reworded these: no connection says what to do; a page of markup says the server had a problem.
  const unreachable = "Ivaldi CAD cannot reach its server. Start it again; your unsaved changes are still on this page.";
  const problem = "Ivaldi CAD's server had a problem and gave no reason. Try again; if it keeps happening, tell Dave.";
  await tab(p, /^Parameters/);
  await type(p, "Depth", "22");
  await p.locator(".params .param.changed").waitFor();
  const forWhom = p.getByRole("group", { name: "Who it is for" });
  await forWhom.getByLabel("Customer", { exact: true }).fill("Net Co");
  await forWhom.getByLabel("Job", { exact: true }).fill("Net Job");
  await p.getByLabel("Your name").fill("Claude test");
  await p.getByLabel("Why").fill("no server");
  for (const [answer, words] of [[(r: import("playwright").Route) => r.abort(), unreachable], [(r: import("playwright").Route) => r.fulfill({ status: 502, body: "<html>Bad gateway</html>" }), problem]] as const) {
    await p.route("**/api/save", answer);
    await p.getByRole("button", { name: "Save as v1" }).click();
    const no = p.locator(".params .refusal", { hasText: /^Not saved/ });
    await no.waitFor();
    // The first answer's words are still on the page until the second one arrives: wait for the words, not the box.
    await p.waitForFunction((w) => document.querySelector(".params .refusal")?.textContent === w, `Not saved: ${words}`);
    assert.equal(await no.textContent(), `Not saved: ${words}`);
    await p.unroute("**/api/save");
  }
  await p.route("**/api/compare", (r) => r.abort());
  await p.getByRole("button", { name: "What changed" }).click();
  const changed = p.getByRole("region", { name: "What changed" }).locator("pre");
  await changed.waitFor();
  assert.equal(await changed.textContent(), `The app could not get an answer from its server. Try again.`);
  await p.close();
  // The design list itself.
  const q = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  await q.route("**/api/designs", (r) => r.fulfill({ status: 500, body: "oops" }));
  await q.goto(url);
  const err = q.locator("aside .error");
  await err.waitFor();
  assert.equal(await err.textContent(), "oops"); // M19: a plain-text 500 shows the server's own words
  await q.close();
  forget(from, /Failed to load resource/);
  assert.deepEqual(errors, []);
});

test("review R9: a box that is not inches is red, in the light look and the dark", async () => {
  const p = await open();
  await p.locator("[data-draw-plate]").click();
  await type(p, "Width", "6in");
  const look = (label: string) => p.getByLabel(label, { exact: true }).evaluate((e) => { const s = getComputedStyle(e); return [s.borderTopColor, s.backgroundColor]; });
  const bad = () => p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--bad").trim());
  const rgb = (hex: string) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ")})`;
  assert.equal((await look("Width"))[0], rgb(await bad()), "a red border");
  assert.notDeepEqual(await look("Width"), await look("Height"));
  await p.getByRole("button", { name: "Dark", exact: true }).click();
  await p.waitForFunction(() => document.documentElement.dataset.theme === "dark");
  assert.equal((await look("Width"))[0], rgb(await bad()), "a red border in the dark look too");
  assert.notDeepEqual(await look("Width"), await look("Height"));
  assert.deepEqual(errors, []);
  await p.close();
});

test("review R10: a red box corrected without Enter, then Make it a part: one click makes it", async () => {
  const p = await open();
  await p.locator("[data-draw-plate]").click();
  await type(p, "Name", "Fixme");
  await type(p, "Width", "abc");
  await p.locator(".sketch .refusal").getByText(/Width: "abc" is not inches/).waitFor();
  await p.getByLabel("Width", { exact: true }).fill("7");
  // Clicked with the mouse, as a person does: not waiting for the button to be free.
  const click = async (b: import("playwright").Locator) => { const r = (await b.boundingBox())!; await p.mouse.click(r.x + r.width / 2, r.y + r.height / 2); };
  await click(p.getByRole("button", { name: "Make it a part" }));
  await p.waitForFunction(() => /: 7 x 4;/.test(document.querySelector(".timeline .step.drawn")?.getAttribute("title") ?? ""), undefined, { timeout: 5000 });
  assert.equal(await p.locator(".timeline .step.drawn").allTextContents().then((t) => t.join()), "Plate: Fixme");
  // A member's box the same way.
  await p.locator("[data-draw-member]").click();
  await type(p, "Name", "Fixed Rail");
  await type(p, "To X", "abc");
  await p.getByLabel("To X", { exact: true }).fill("90");
  await click(p.locator(".sketch.members").getByRole("button", { name: "Make it a part" }));
  await p.locator(".timeline .step.member").getByText("Member: Fixed Rail").waitFor({ timeout: 5000 });
  assert.deepEqual(errors, []);
  await p.close();
});

test("review R11: Draw a plate right after a design is picked starts past that design, not inside it", async () => {
  const p = await open();
  const m = buildModel(designs()[CONFERENCE]!.design);
  const right = Math.max(...m.parts.filter((x) => x.shape !== "item").map((x) => worldBox(x as never)[1]));
  await p.getByLabel("Design", { exact: true }).selectOption(String(CONFERENCE));
  await p.locator("[data-draw-plate]").click();
  assert.equal(await value(p, "Corner X"), String(Math.ceil(right) + 6));
  assert.deepEqual(errors, []);
  await p.close();
});

// Autosave (pain points row 2, 14 Dec 2026): the page dies with unsaved changes; the next open offers them back.
test("a crashed tab loses nothing: the unsaved change comes back with Restore, and Discard drops it", async () => {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  const p = await open(1400, ctx);
  await p.locator("[data-draw-plate]").click();
  await type(p, "Name", "Kept");
  await p.getByRole("button", { name: "Make it a part" }).click();
  await p.locator(".timeline .step.drawn").getByText("Plate: Kept").waitFor();
  await p.waitForFunction(() => Object.keys(localStorage).some((k) => k.startsWith("ivaldi.rescue.")));
  const q = await open(1400, ctx);
  await p.close({ runBeforeUnload: false });
  assert.match(await q.locator("[role=status].note").first().textContent() ?? "", /Unsaved changes from before the app closed/);
  await q.getByRole("button", { name: "Restore" }).click();
  assert.equal(await q.locator(".timeline .step.draft").textContent(), "1 unsaved change");
  await q.locator(".timeline .step.drawn").getByText("Plate: Kept").waitFor();
  const r = await open(1400, ctx);
  await q.close({ runBeforeUnload: false });
  await r.getByRole("button", { name: "Discard" }).click();
  const t = await open(1400, ctx);
  await r.close({ runBeforeUnload: false });
  assert.equal(await t.getByRole("button", { name: "Restore" }).count(), 0);
  await ctx.close();
});
