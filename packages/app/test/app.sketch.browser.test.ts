// END-RESULT step 1, draw a plate, in look A (the ribbon): Draw a plate on the ribbon opens the sketch; sizes typed in
// inches or fractions; holes copied to four corners; a slot; the sketch drawn to scale with its sizes; a size that
// cannot be cut refused as it is typed; "Make it a part" puts the plate in the piece, the cut list and the timeline;
// Save writes it in the next version's design file with who and why. In a real browser against a data folder of its own.
import { test, before, after } from "node:test";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { chromium, type Browser, type ConsoleMessage, type Page } from "playwright";
import { fraction, isFromSketch, parseInches, SCHEMA, sketchTools as T, worldBox, type Design, type Part } from "@gerarden-cad/core";
import { planeFrame } from "@gerarden-cad/core/drawn-common";
import { toWorld } from "@gerarden-cad/core/part";
import type { DrawnSketch } from "@gerarden-cad/core/sketch";
import { recordOf } from "./job-record.ts";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-app-sketch-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const server_ = await import("../../server/src/server.ts");
const { start } = server_;
// The server hands designs back untyped; these tests read saved ones as designs.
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
const parts = async (p: Page) => Number((await p.locator(".meta").textContent())!.match(/^(\d+) parts/)![1]);

async function open(): Promise<Page> {
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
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

test("draw a 4 x 4 plate with four 3/8 holes and a slot, make it a part, and save it for a customer as their v1", async () => {
  const p = await open();
  const before = await parts(p);
  await p.locator("[data-draw-plate]").click();
  await p.locator(".sketch-view").waitFor();
  // The mock-up's plate: 4 x 4, 11 ga, a 1/4 corner; one 3/8 hole 1/2 in from the corner, copied to the four corners.
  await type(p, "Name", "Mounting Plate");
  await type(p, "Width", "4");
  await type(p, "Height", "3-1/2 + 1/2");
  assert.equal(await p.getByLabel("Height", { exact: true }).inputValue(), "4");
  await p.getByRole("button", { name: "Add a hole" }).click();
  await type(p, "Hole 1 x", "1/2");
  await type(p, "Hole 1 y", "1/2");
  await type(p, "Hole 1 size", "3/8");
  await p.getByRole("button", { name: "Copy to four corners" }).click();
  assert.equal(await p.locator(".cut-row[data-hole]").count(), 4);
  await p.getByRole("button", { name: "Add a slot" }).click();
  assert.equal(await p.locator(".sketch-view circle.sk-cut").count(), 4);
  assert.equal(await p.locator(".sketch-view rect.sk-cut").count(), 1);
  // The sketch says its sizes, as the shop writes them.
  const said = await p.locator(".sketch-view").textContent();
  assert.match(said!, /4 x 3\/8 holes/);
  assert.match(said!, /1-1\/2 x 3\/8 slot/);
  assert.match(said!, /R 1\/4/);
  // A hole that runs off the plate is refused as it is typed, in plain words, and the part cannot be made.
  await type(p, "Hole 1 x", "1/16");
  await p.locator(".sketch .refusal").getByText(/hole 1 .* runs off the plate/).waitFor();
  assert.ok(await p.getByRole("button", { name: "Make it a part" }).isDisabled());
  await type(p, "Hole 1 x", "1/2");
  // Not inches: said so.
  await type(p, "Width", "four");
  await p.locator(".sketch .refusal").getByText(/is not inches/).waitFor();
  await type(p, "Width", "4");
  await p.getByRole("button", { name: "Make it a part" }).click();
  // The piece has one part more, the plate is a step on the timeline, and it is on the cut list's laser lines.
  await p.waitForFunction((n) => document.querySelector(".meta")?.textContent?.startsWith(`${n + 1} parts`), before);
  await p.locator(".timeline .step.drawn").getByText("Plate: Mounting Plate").waitFor();
  assert.match((await p.locator(".sketch .drawn").textContent())!, /Mounting Plate.*not saved/);
  // Save it with who and why. The coffee table is a house template: it is saved for the customer it is for, as their v1.
  await p.getByLabel("Your name").fill("Claude test");
  await p.getByLabel("Why").fill("a mounting plate");
  const forWhom = p.getByRole("group", { name: "Who it is for" });
  await forWhom.getByLabel("Customer", { exact: true }).fill("Shop Test");
  await forWhom.getByLabel("Job", { exact: true }).fill("Plates");
  await p.getByRole("button", { name: "Save as v1" }).click();
  await p.locator(".sketch .saved").waitFor();
  const saved = designs().find((d) => d.saved && d.design.drawn?.length);
  assert.ok(saved, "a saved version with the plate");
  assert.deepEqual([saved.design.customer, saved.design.job, saved.design.item, saved.design.version], ["Shop Test", "Plates", "Coffee table", "v1"]);
  const plate = saved.design.drawn![0]!;
  assert.ok(plate.kind === "plate" && !isFromSketch(plate), "saved as a plate drawn by the form");
  assert.equal(plate.name, "Mounting Plate");
  assert.deepEqual([plate.w, plate.h, plate.stock, plate.plane], [4, 4, "sheet 11ga", "front"]);
  assert.equal(plate.holes!.length, 4);
  assert.deepEqual(plate.slots, [{ x: 2, y: 2, w: 1.5, h: 0.375, r: 0.1875 }]);
  // The saved version is open, with the plate in it and nothing unsaved.
  await p.waitForFunction(() => /Mounting Plate/.test(document.querySelector(".timeline")?.textContent ?? "") && !/unsaved/.test(document.querySelector(".timeline")?.textContent ?? ""));
  await p.getByRole("tab", { name: "Cut list", exact: true }).click();
  await p.getByRole("table", { name: "Laser", exact: true }).getByRole("row").filter({ hasText: /Mounting Plate/ }).waitFor();
  assert.match((await p.locator("aside").textContent())!, /Mounting Plate/);
  assert.deepEqual(errors, []);
  await p.close();
});

// END-RESULT B4: pick a drawn plate in the 3D view and edit it from there. Right-click on the plate, "Edit sketch",
// and the sketch opens on that plate; a change made there is the plate's, the timeline says so. In the parts tree too.
test("right-click a drawn plate in the 3D view: Edit sketch opens its sketch, and the change is that plate's", async () => {
  const p = await open();
  await p.locator("[data-draw-plate]").click();
  await type(p, "Name", "Bracket Plate");
  await type(p, "Width", "6");
  await type(p, "Height", "6");
  await p.getByRole("button", { name: "Make it a part" }).click();
  await p.locator(".timeline .step.drawn").getByText("Plate: Bracket Plate").waitFor();
  // Show only the drawn parts, so the plate is the one thing in the view, and find it under the pointer.
  const tree = p.getByRole("tree", { name: "Parts tree" });
  const menu = p.getByRole("menu");
  const row = tree.locator(".part button.name", { hasText: /^Bracket Plate/ });
  const opener = tree.getByRole("button", { name: /^Open .*Drawn/ });
  if (await opener.count()) await opener.first().click();
  else while (!(await row.count()) && await tree.getByRole("button", { name: /^Open / }).count()) await tree.getByRole("button", { name: /^Open / }).first().click();
  await row.first().click({ button: "right" });
  assert.equal((await menu.getByRole("menuitem").allTextContents())[0], "Edit sketch", "a drawn plate's menu starts with Edit sketch");
  await menu.getByRole("menuitem", { name: "Show only its assembly" }).click();
  await p.getByRole("button", { name: "Fit" }).click();
  const view = p.getByRole("img", { name: /3D view/ });
  const box = (await view.boundingBox())!;
  let at: [number, number] | null = null;
  // The view marks the part under the pointer (data-pointed); only the plate is shown, so anything pointed at is it.
  for (let fy = 0.05; fy <= 0.95 && !at; fy += 0.03) for (let fx = 0.05; fx <= 0.95 && !at; fx += 0.03) {
    await p.mouse.move(box.x + box.width * fx, box.y + box.height * fy);
    if (await p.locator(".view").getAttribute("data-pointed")) at = [box.x + box.width * fx, box.y + box.height * fy];
  }
  assert.ok(at, "the plate is under the pointer somewhere in the view");
  await p.mouse.click(...at!, { button: "right" });
  await menu.waitFor();
  assert.match((await menu.getAttribute("aria-label"))!, /Bracket Plate/);
  await menu.getByRole("menuitem", { name: "Edit sketch" }).click();
  // The sketch is open on that plate: its name and sizes are in the boxes.
  await p.locator(".sketch-view").waitFor();
  assert.equal(await p.getByLabel("Name", { exact: true }).inputValue(), "Bracket Plate");
  assert.equal(await p.getByLabel("Width", { exact: true }).inputValue(), "6");
  await type(p, "Width", "5");
  await p.getByRole("button", { name: "Update the part" }).click();
  await p.waitForFunction(() => { const s = document.querySelector(".timeline .step.drawn"); return /Bracket Plate/.test(s?.textContent ?? "") && /: 5 x 6;/.test(s?.getAttribute("title") ?? ""); });
  // A part that is not drawn has no Edit sketch.
  const closed = tree.getByRole("button", { name: /^Open / }).filter({ hasNotText: /Drawn/ });
  if (await closed.count()) await closed.first().click();
  const other = tree.locator(".part button.name").filter({ hasNotText: /^Bracket Plate/ }).first();
  await other.click({ button: "right" });
  assert.ok(!(await menu.getByRole("menuitem").allTextContents()).includes("Edit sketch"));
  await p.keyboard.press("Escape");
  assert.deepEqual(errors, []);
  await p.close();
});

// END-RESULT B8: hole patterns from hole 1: a grid, then a bolt circle round it; a pattern that runs off the plate is refused.
test("hole patterns from hole 1: a 3 x 2 grid, a bolt circle of six, and one that runs off the plate refused", async () => {
  const p = await open();
  await p.locator("[data-draw-plate]").click();
  await type(p, "Name", "Pattern Plate");
  await type(p, "Width", "8");
  await type(p, "Height", "6");
  await p.getByRole("button", { name: "Add a hole" }).click();
  await type(p, "Hole 1 x", "1");
  await type(p, "Hole 1 y", "1");
  await type(p, "Hole 1 size", "1/4");
  const pattern = p.getByRole("group", { name: "Hole pattern" });
  await pattern.getByLabel("Pattern").selectOption("grid");
  await pattern.getByLabel("How many").fill("3");
  await pattern.getByLabel("Rows").fill("2");
  await type(p, "Spacing", "3");
  await type(p, "Row spacing", "4");
  await pattern.getByRole("button", { name: "Make the pattern" }).click();
  assert.equal(await p.locator(".cut-row[data-hole]").count(), 6);
  assert.equal(await p.getByLabel("Hole 6 x", { exact: true }).inputValue(), "7");
  assert.equal(await p.getByLabel("Hole 6 y", { exact: true }).inputValue(), "5");
  assert.equal(await p.locator(".sketch-view circle.sk-cut").count(), 6);
  // A bolt circle of six on a 3 in circle, round a hole in the middle.
  for (let i = 6; i > 1; i--) await p.getByRole("button", { name: `Take out hole ${i}` }).click();
  await type(p, "Hole 1 x", "4");
  await type(p, "Hole 1 y", "3");
  await pattern.getByLabel("Pattern").selectOption("circle");
  await pattern.getByLabel("How many").fill("6");
  await type(p, "Bolt circle diameter", "3");
  await pattern.getByRole("button", { name: "Make the pattern" }).click();
  assert.equal(await p.locator(".cut-row[data-hole]").count(), 6);
  assert.equal(await p.getByLabel("Hole 1 x", { exact: true }).inputValue(), "4");
  assert.equal(await p.getByLabel("Hole 1 y", { exact: true }).inputValue(), "4-1/2", "the first straight up");
  assert.ok(!(await p.getByRole("button", { name: "Make it a part" }).isDisabled()));
  // Ten holes across every inch from x = 4 runs off the plate: refused in plain words, and the part cannot be made.
  for (let i = 6; i > 1; i--) await p.getByRole("button", { name: `Take out hole ${i}` }).click();
  await pattern.getByLabel("Pattern").selectOption("across");
  await pattern.getByLabel("How many").fill("10");
  await type(p, "Spacing", "1");
  await pattern.getByRole("button", { name: "Make the pattern" }).click();
  await p.locator(".sketch .refusal").getByText(/runs off the plate/).waitFor();
  assert.ok(await p.getByRole("button", { name: "Make it a part" }).isDisabled());
  assert.deepEqual(errors, []);
  await p.close();
});

// END-RESULT B9: chamfered corners and a square notch, drawn as the laser cuts them; a notch into a corner refused.
test("a plate with chamfered corners and a notch: drawn true in the sketch, refused into a corner, made a part", async () => {
  const p = await open();
  const before = await parts(p);
  await p.locator("[data-draw-plate]").click();
  await type(p, "Name", "Notch Bracket");
  await type(p, "Width", "6");
  await type(p, "Height", "4");
  await p.getByLabel("Corners").selectOption("chamfer");
  await type(p, "Chamfer", "1/2");
  await p.getByRole("button", { name: "Add a notch" }).click();
  await type(p, "Notch 1 at", "3");
  await type(p, "Notch 1 width", "2");
  await type(p, "Notch 1 depth", "1");
  // The outline is the true shape: four chamfers and the notch's three sides, as straight lines (no round corners).
  const d = (await p.locator(".sketch-view path.sk-outline").getAttribute("d"))!;
  assert.ok(!/A/.test(d), "no arcs");
  assert.ok(d.split("L").length >= 12, d);
  assert.match((await p.locator(".sketch-view").textContent())!, /1\/2 x 45 chamfers/);
  // Into a corner: refused as it is typed.
  await type(p, "Notch 1 at", "1/2");
  await p.locator(".sketch .refusal").getByText(/notch 1 runs into a corner/).waitFor();
  assert.ok(await p.getByRole("button", { name: "Make it a part" }).isDisabled());
  await type(p, "Notch 1 at", "3");
  await p.getByRole("button", { name: "Make it a part" }).click();
  await p.waitForFunction((n) => document.querySelector(".meta")?.textContent?.startsWith(`${n + 1} parts`), before);
  await p.locator(".timeline .step.drawn").getByText("Plate: Notch Bracket").waitFor();
  assert.deepEqual(errors, []);
  await p.close();
});

// END-RESULT B9: a free outline, corner by corner: an L bracket with its inside corner rounded; a rounding too big refused.
test("an L bracket drawn corner by corner: corners added in order, the inside corner rounded, a rounding too big refused", async () => {
  const p = await open();
  const before = await parts(p);
  await p.locator("[data-draw-plate]").click();
  await type(p, "Name", "L Bracket");
  await type(p, "Width", "6");
  await type(p, "Height", "4");
  await p.getByLabel("Shape").selectOption("corners");
  assert.equal(await p.locator("[data-corner]").count(), 4, "the rectangle's four corners");
  await type(p, "Corner 3 y", "1-1/2");
  await p.getByRole("button", { name: "Add a corner after 3" }).click();
  await type(p, "Corner 4 x", "1-1/2");
  await type(p, "Corner 4 y", "1-1/2");
  await type(p, "Corner 4 radius", "1/2");
  await p.getByRole("button", { name: "Add a corner after 4" }).click();
  await type(p, "Corner 5 x", "1-1/2");
  await type(p, "Corner 5 y", "4");
  assert.equal(await p.locator("[data-corner]").count(), 6);
  assert.equal((await p.locator("[data-size]").textContent())!.replace(/\s+/g, " "), "6 x 4");
  assert.equal(await p.locator(".sketch .refusal").count(), 0, "the L is a good plate");
  // Drawn true: the six corners' straight edges and the inside rounding's points.
  const d = (await p.locator(".sketch-view path.sk-outline").getAttribute("d"))!;
  assert.ok(d.split("L").length > 10, d);
  assert.equal(await p.locator("[data-corner-mark]").count(), 6, "each corner numbered in the sketch");
  // A rounding bigger than its edge: refused as it is typed.
  await type(p, "Corner 4 radius", "3");
  await p.locator(".sketch .refusal").getByText(/roundings of corners 4 and 5 need/).waitFor();
  assert.ok(await p.getByRole("button", { name: "Make it a part" }).isDisabled());
  await type(p, "Corner 4 radius", "1/2");
  await p.getByRole("button", { name: "Make it a part" }).click();
  await p.waitForFunction((n) => document.querySelector(".meta")?.textContent?.startsWith(`${n + 1} parts`), before);
  await p.locator(".timeline .step.drawn").getByText("Plate: L Bracket").waitFor();
  assert.deepEqual(errors, []);
  await p.close();
});

// END-RESULT B6: a wood panel drawn the same way: walnut from the Material list, the grain asked before it can be made.
test("a walnut panel: wood offered with the steel, the grain asked before it is a part, round corners and holes not offered", async () => {
  const p = await open();
  const before = await parts(p);
  await p.locator("[data-draw-plate]").click();
  await type(p, "Name", "Shelf Back");
  await type(p, "Width", "24");
  await type(p, "Height", "12");
  await p.getByLabel("Material").selectOption("walnut 3/4");
  await p.locator(".sketch .refusal").getByText(/which way does the grain run/).waitFor();
  assert.ok(await p.getByRole("button", { name: "Make it a part" }).isDisabled());
  assert.equal(await p.getByLabel("Corners").count(), 0, "a wood panel is a plain rectangle");
  assert.equal(await p.getByLabel("Shape").count(), 0);
  assert.equal(await p.getByLabel("Finish").inputValue(), "stain per job");
  await p.getByLabel("Grain").selectOption("lengthwise");
  assert.equal(await p.locator(".sketch .refusal").count(), 0);
  assert.match((await p.locator("[data-grain]").textContent())!, /grain lengthwise/);
  // A side past 1000 in is refused as it is typed, on wood too (step 2.46g, E40).
  await type(p, "Width", "100000");
  await p.locator(".sketch .refusal").getByText(/its width is 100000 in; it must be at most 1000 in/).waitFor();
  assert.ok(await p.getByRole("button", { name: "Make it a part" }).isDisabled());
  await type(p, "Width", "24");
  assert.equal(await p.locator(".sketch .refusal").count(), 0);
  // A hole is refused on wood for now: the wood shop cuts it.
  await p.getByRole("button", { name: "Add a hole" }).click();
  await p.locator(".sketch .refusal").getByText(/a wood panel is drawn as a plain rectangle for now/).waitFor();
  await p.getByRole("button", { name: "Take out hole 1" }).click();
  await p.getByRole("button", { name: "Make it a part" }).click();
  await p.waitForFunction((n) => document.querySelector(".meta")?.textContent?.startsWith(`${n + 1} parts`), before);
  await p.locator(".timeline .step.drawn").getByText("Plate: Shelf Back").waitFor();
  assert.deepEqual(errors, []);
  await p.close();
});

// Step 2.46g, E40: a design saved with two panels past 1000 in, before there was a limit, is worked on like any other.
test("two old panels 1200 in long: one is put right, and a plate, a member and a frame are drawn, with the other left as it is", async () => {
  const p = await open(), f = path.join(data, "Two Panels.json");
  const old = (name: string, z: number) => ({ kind: "plate", name, stock: "walnut 3/4", grain: "lengthwise", plane: "top", at: [0, 0, z], w: 1200, h: 20 });
  fs.writeFileSync(f, JSON.stringify({ schema: SCHEMA, customer: "Test", job: "Far", item: "Two Panels", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [old("Panel 1", 0), old("Panel 2", 10)] }));
  await p.locator("input[type=file]").setInputFiles(f);
  const count = (n: number) => p.waitForFunction((n) => document.querySelector(".meta")?.textContent?.startsWith(`${n} parts`), n);
  await count(2);
  const said = p.locator(".sketch .refusal");
  await p.locator(".timeline .step.drawn").getByText("Plate: Panel 1").click();
  await type(p, "Width", "1200.5");
  await said.getByText('"Panel 1": its width is 1200.5 in; it must be at most 1000 in, the farthest anything here may be.').waitFor();
  assert.ok(await p.getByRole("button", { name: "Update the part" }).isDisabled());
  await type(p, "Width", "48");
  assert.equal(await said.count(), 0);
  await p.getByRole("button", { name: "Update the part" }).click();
  await p.locator("[data-draw-plate]").click();
  await type(p, "Name", "Shelf");
  await type(p, "Corner X", "0"); // a new part starts to the right of the others, which here is past 1000 in from the origin
  await type(p, "Width", "24");
  await type(p, "Height", "12");
  await p.getByRole("button", { name: "Make it a part" }).click();
  await count(3);
  await p.locator("[data-draw-member]").click();
  await type(p, "Name", "Rail");
  for (const [k, v] of [["From X", "0"], ["To X", "24"]]) await type(p, k!, v!);
  await p.getByRole("button", { name: "Make it a part" }).click();
  await count(4);
  await p.locator("[data-draw-frame]").click();
  await type(p, "Frame corner X", "0");
  await p.getByRole("group", { name: "Frame from a rectangle" }).getByRole("button", { name: "Make the frame" }).click();
  await count(8);
  assert.deepEqual(errors, []);
  await p.close();
});

// END-RESULT B7: a design from scratch: who it is for and what it is, the first plate drawn, every check passing, saved.
test("New from scratch: a design with no template, its first plate drawn, every check passing, saved as a version", async () => {
  const p = await open();
  await p.locator("[data-new-scratch]").click();
  const form = p.getByRole("form", { name: "New design from scratch" });
  await form.getByRole("button", { name: "Start drawing" }).click();
  await form.locator(".refusal").waitFor();
  await form.getByLabel("Customer").fill("Shop Stock");
  await form.getByLabel("Job").fill("Brackets");
  await form.getByLabel("Item").fill("Wall Bracket");
  await form.getByRole("button", { name: "Start drawing" }).click();
  // It opens on its first plate.
  await p.locator(".sketch-view").waitFor();
  assert.match((await p.locator(".sketch-head b").textContent())!, /New plate/);
  await type(p, "Name", "Wall Bracket");
  await type(p, "Width", "6");
  await type(p, "Height", "4");
  await p.getByRole("button", { name: "Add a hole" }).click();
  await p.getByRole("button", { name: "Make it a part" }).click();
  await p.waitForFunction(() => document.querySelector(".meta")?.textContent?.startsWith("1 parts"));
  assert.equal(await p.textContent(".badge"), "every check passes");
  assert.match((await p.locator(".timeline").textContent())!, /Template: From scratch/);
  await p.getByLabel("Your name").fill("Claude test");
  await p.getByLabel("Why").fill("a wall bracket from scratch");
  await p.getByRole("button", { name: "Save as v1" }).click();
  await p.locator(".sketch .saved").waitFor();
  const saved = designs().find((d) => d.saved && d.design.template === "blank@1");
  assert.ok(saved, "saved from scratch");
  assert.equal(saved.design.version, "v1", "a new design starts at v1 (Dave, 12 Dec 2026)");
  assert.equal(saved.design.drawn![0]!.name, "Wall Bracket");
  assert.equal(saved.design.customer, "Shop Stock");
  assert.deepEqual(errors, []);
  await p.close();
});

// END-RESULT step 2 (WORKLIST C1): a member drawn between two points beside a drawn plate; both saved; the member edited again.
test("Draw a member: a tube from one point to another, its length shown, turned, refused when its ends meet, saved with the plate", async () => {
  const p = await open();
  await p.locator("[data-new-scratch]").click();
  const form = p.getByRole("form", { name: "New design from scratch" });
  await form.getByLabel("Customer").fill("Shop Stock");
  await form.getByLabel("Job").fill("Frames");
  await form.getByLabel("Item").fill("Rail And Plate");
  await form.getByRole("button", { name: "Start drawing" }).click();
  await p.locator(".sketch-view").waitFor();
  await type(p, "Name", "Base Plate");
  await p.getByRole("button", { name: "Make it a part" }).click();
  await p.waitForFunction(() => document.querySelector(".meta")?.textContent?.startsWith("1 parts"));
  await p.locator("[data-draw-member]").click();
  const panel = p.locator(".sketch.members");
  assert.match((await panel.locator(".sketch-head b").textContent())!, /New member/);
  await type(p, "Name", "Top Rail");
  await p.getByLabel("Material").selectOption("tube 1x1 16ga");
  for (const [k, v] of [["From X", "0"], ["From Y", "1/2"], ["From Z", "4-1/2"], ["To X", "36"], ["To Y", "1/2"], ["To Z", "4-1/2"]]) await type(p, k!, v!);
  assert.equal(await panel.locator("[data-length]").textContent(), "36 long");
  await p.getByLabel("Turned").selectOption("90");
  // Its two ends in one place: refused as typed.
  await type(p, "To X", "0");
  await panel.locator(".refusal").getByText(/its two ends are in the same place/).waitFor();
  assert.ok(await panel.getByRole("button", { name: "Make it a part" }).isDisabled());
  await type(p, "To X", "36");
  await panel.getByRole("button", { name: "Make it a part" }).click();
  await p.waitForFunction(() => document.querySelector(".meta")?.textContent?.startsWith("2 parts"));
  await p.locator(".timeline .step.member").getByText("Member: Top Rail").waitFor();
  // On the saw list.
  await p.getByRole("tab", { name: "Cut list", exact: true }).click();
  await p.locator("aside").getByText(/Top Rail/).first().waitFor();
  // Saved with the plate as the next version.
  await p.locator(".timeline .step.member").getByText("Member: Top Rail").click();
  await panel.getByRole("button", { name: "Cancel" }).click();
  await panel.getByLabel("Your name").fill("Claude test");
  await panel.getByLabel("Why").fill("a rail over the plate");
  await panel.getByRole("button", { name: "Save as v1" }).click();
  await panel.locator(".saved").waitFor();
  const saved = designs().find((d) => d.saved && d.design.item === "Rail And Plate");
  assert.ok(saved, "saved");
  assert.equal(saved.design.version, "v1");
  assert.deepEqual(saved.design.drawn!.map((d) => `${d.kind} ${d.name}`), ["plate Base Plate", "member Top Rail"]);
  assert.deepEqual((saved.design.drawn![1] as { turn?: number }).turn, 90);
  assert.deepEqual(errors, []);
  await p.close();
});

// WORKLIST C2 and C4: a frame drawn as a rectangle: four tubes mitred at the corners; each end's cut shown and changed.
test("Draw a frame: a rectangle made into four mitred tubes, 45/45 on the saw list; an end's cut changed to square", async () => {
  const p = await open();
  const before = await parts(p);
  await p.getByRole("tab", { name: /^Members/ }).click();
  await p.locator("[data-draw-frame]").click();
  const form = p.getByRole("group", { name: "Frame from a rectangle" });
  await form.getByLabel("Frame name").fill("Door");
  await type(p, "Frame width", "25-1/2");
  await type(p, "Frame height", "36");
  await type(p, "Frame width", "1");
  await form.locator(".refusal").getByText(/too small for 1x1 tube mitred at the corners/).waitFor();
  assert.ok(await form.getByRole("button", { name: "Make the frame" }).isDisabled());
  await type(p, "Frame width", "25-1/2");
  await form.getByRole("button", { name: "Make the frame" }).click();
  await p.waitForFunction((n) => document.querySelector(".meta")?.textContent?.startsWith(`${n + 4} parts`), before);
  for (const s of ["Bottom", "Top", "Left", "Right"]) await p.locator(".timeline .step.member").getByText(`Member: Door ${s}`).waitFor();
  // Each mitred, its long points outside: shown on the member.
  await p.locator(".timeline .step.member").getByText("Member: Door Left").click();
  assert.equal(await p.getByLabel("From end", { exact: true }).inputValue(), "45 long bottom");
  assert.equal(await p.getByLabel("To end", { exact: true }).inputValue(), "45 long bottom");
  assert.equal(await p.locator(".sketch.members [data-length]").textContent(), "36 long");
  await p.getByLabel("To end", { exact: true }).selectOption("square");
  await p.getByRole("button", { name: "Update the part" }).click();
  await p.getByRole("tab", { name: "Cut list", exact: true }).click();
  // The piece is rebuilt off the page (UI step 5), so the cut list changes once that is done: waited for, not read at once
  // (on Dave's PC, 13 Dec 2026, it was read while the old list still showed).
  await p.waitForFunction(() => /45\/90/.test(document.querySelector("aside")?.textContent ?? ""), undefined, { timeout: 10000 });
  const cut = (await p.locator("aside").textContent())!;
  assert.match(cut, /45\/45/);
  assert.match(cut, /45\/90/);
  assert.deepEqual(errors, []);
  await p.close();
});

// WORKLIST C3: a post's end snapped to a rail: onto its end, or butted to its nearest face, so the length comes out right.
test("Snap a member's end: a post butted to the rail's face is 9-1/2 long; snapped to the rail's end it lands there", async () => {
  const p = await open();
  await p.locator("[data-new-scratch]").click();
  const form = p.getByRole("form", { name: "New design from scratch" });
  await form.getByLabel("Customer").fill("Shop Stock");
  await form.getByLabel("Job").fill("Frames");
  await form.getByLabel("Item").fill("Snap Test");
  await form.getByRole("button", { name: "Start drawing" }).click();
  await p.locator(".sketch-view").waitFor();
  await p.getByRole("tab", { name: /^Members/ }).click();
  const panel = p.locator(".sketch.members");
  await p.locator("[data-draw-member]").click();
  // No other member yet: nothing to snap to.
  assert.equal(await panel.getByLabel("Snap to end").count(), 0);
  await type(p, "Name", "Rail");
  for (const [k, v] of [["From X", "0"], ["From Y", "1/2"], ["From Z", "10"], ["To X", "24"], ["To Y", "1/2"], ["To Z", "10"]]) await type(p, k!, v!);
  await panel.getByRole("button", { name: "Make it a part" }).click();
  await p.locator(".timeline .step.member").getByText("Member: Rail").waitFor();
  await p.locator("[data-draw-member]").click();
  await type(p, "Name", "Post");
  for (const [k, v] of [["From X", "5"], ["From Y", "1/2"], ["From Z", "0"], ["To X", "5"], ["To Y", "1/2"], ["To Z", "8"]]) await type(p, k!, v!);
  assert.equal(await panel.locator("[data-length]").textContent(), "8 long");
  await panel.getByLabel("Snap to end").selectOption({ label: "Rail: its nearest face" });
  assert.equal(await panel.locator("[data-length]").textContent(), "9-1/2 long");
  assert.equal(await p.getByLabel("To Z", { exact: true }).inputValue(), "9-1/2");
  // Onto the rail's end instead (QA BUG-07, Dave 2026-12-12): the post leans to it, its top butted square under the rail
  // and flush with the rail's end, so its top's corner just touches the underside; and it is put back. Off the sixteenths,
  // each shows its exact decimal too, so retyping it keeps it (QA BUG-08).
  await panel.getByLabel("Snap to end").selectOption({ label: "Rail: its from end (long point)" });
  assert.equal(await p.getByLabel("To X", { exact: true }).inputValue(), "7/16 [0.4489]");
  assert.equal(await p.getByLabel("To Z", { exact: true }).inputValue(), "9-1/4 [9.2798]");
  await type(p, "To X", "5");
  await type(p, "To Z", "8");
  await panel.getByLabel("Snap to end").selectOption({ label: "Rail: its nearest face" });
  await panel.getByRole("button", { name: "Make it a part" }).click();
  await p.locator(".timeline .step.member").getByText("Member: Post").waitFor();
  await p.getByRole("tab", { name: "Cut list", exact: true }).click();
  await p.locator("aside").getByText(/Post/).first().waitFor();
  assert.match((await p.locator("aside").textContent())!, /1x1 tube9-1\/290\/90Post/);
  // Joined to the rail: one group, nothing overlapping, nothing failing.
  await p.getByRole("tab", { name: /^Checks/ }).click();
  const checks = (await p.locator("aside").textContent())!;
  assert.match(checks, /1 connected group, 1 joints/);
  assert.match(checks, /no overlap anywhere/);
  assert.doesNotMatch(checks, /FAIL/);
  assert.deepEqual(errors, []);
  await p.close();
});

// A fault found making the step 2 pictures: a design from scratch starts with nothing in it, and the view's camera went to
// NaN (0 / 0 in the explode's zoom), so the 3D view and the view cube stayed blank even after parts were drawn. And the
// first plate started beside the design open before.
test("From scratch: the empty view stays sound, the first plate starts at the origin, and the first part drawn is framed", async () => {
  const p = await open();
  await p.locator("[data-new-scratch]").click();
  const form = p.getByRole("form", { name: "New design from scratch" });
  await form.getByLabel("Customer").fill("Shop Stock");
  await form.getByLabel("Job").fill("Frames");
  await form.getByLabel("Item").fill("Empty View");
  await form.getByRole("button", { name: "Start drawing" }).click();
  await p.locator(".sketch-view").waitFor();
  const view = p.locator("canvas").locator("..");
  const sound = async () => {
    await p.getByRole("button", { name: "Fit", exact: true }).click();
    const eye = (await view.getAttribute("data-eye"))!, far = Number(await view.getAttribute("data-far"));
    assert.doesNotMatch(eye, /NaN/);
    assert.ok(Number.isFinite(far) && far > 0, `camera ${far} off`);
    return far;
  };
  await sound();
  // The first plate starts at the origin of the new design, not beside the design open before it (it said X 86 after a bed).
  assert.equal(await p.getByLabel("Corner X", { exact: true }).inputValue(), "6");
  await p.locator(".sketch").getByRole("button", { name: "Cancel" }).click();
  await p.getByRole("tab", { name: /^Members/ }).click();
  await p.locator("[data-draw-member]").click();
  for (const [k, v] of [["From X", "0"], ["From Y", "1/2"], ["From Z", "10"], ["To X", "24"], ["To Y", "1/2"], ["To Z", "10"]]) await type(p, k!, v!);
  await p.locator(".sketch.members").getByRole("button", { name: "Make it a part" }).click();
  await p.locator(".timeline .step.member").getByText("Member: Member 1").waitFor();
  // The timeline lists the part at once; the piece with it is built off the page, so the view can frame it only then (on
  // Dave's PC, 13 Dec 2026, Fit ran on the empty piece still shown).
  await p.waitForFunction(() => /^1 parts,/.test(document.querySelector(".meta")?.textContent ?? "") && !document.querySelector(".building"));
  // Framed on the 24 rail, not left where the last design stood.
  const far = await sound();
  assert.ok(far < 60, `the rail is framed from ${far} away`);
  assert.equal((await p.locator(".cube svg").count()), 1, "the view cube is drawn");
  assert.deepEqual(errors, []);
  await p.close();
});

test("B7 a circle on an offset face keeps its sketch coordinates after edit, Save and catalogue reopen", async () => {
  const item = "Face circle";
  const fixture = { schema: SCHEMA, customer: "Synthetic", job: "Faces", item, version: "v1", qty: 1,
    template: "blank@1", params: {}, overrides: [], drawn: [
      { kind: "plate", name: "Support", stock: "sheet 16ga", plane: "top", at: [7, 11, 3], w: 8, h: 6 },
    ] };
  const dir = path.join(data, "designs");
  fs.mkdirSync(dir, { recursive: true });
  const originalPath = path.join(dir, `${item}.json`);
  const original = Buffer.from(JSON.stringify(fixture));
  fs.writeFileSync(originalPath, original);

  const openVersion = async (p: Page, version: string) => {
    await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    await p.goto(url);
    await p.getByLabel("Design").selectOption({ label: `Synthetic: ${item} ${version} (saved)` });
    await p.locator('.view[data-shown="1"]').waitFor();
    await p.getByRole("tab", { name: /^Sketch/ }).click();
  };
  const card = (p: Page) => p.locator('[data-source-sketch="Sketch 1"]');
  const checkCircle = async (p: Page, radius: string) => {
    await card(p).locator(`circle.item[r="${radius}"]`).waitFor();
    assert.equal(await card(p).locator("circle.item").count(), 1);
    assert.equal(await card(p).locator(".plane").innerText(), "on the top");
    await card(p).locator('[data-point="p1"][data-x="2"][data-y="2"]').waitFor();
  };
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  try {
    await openVersion(p, "v1");
    await p.locator(".views .named").getByRole("button", { name: "Top", exact: true }).click();
    const pick = p.getByRole("button", { name: "Sketch on face", exact: true });
    await pick.click();
    await p.keyboard.press("Escape");
    assert.equal(await pick.getAttribute("aria-pressed"), "false");
    assert.equal(await card(p).count(), 0);
    await pick.click();
    const view = await p.getByRole("img", { name: /3D view/ }).boundingBox();
    assert.ok(view);
    await p.mouse.click(view.x + view.width / 2, view.y + view.height / 2);
    await card(p).getByRole("button", { name: "Circle", exact: true }).click();
    const canvas = card(p).getByRole("img");
    // The empty drawing spans 6 by 4 with equal padding. Its midpoint is local (3, 2).
    const [centre, edge] = await canvas.evaluate((el) => {
      const svg = el as SVGSVGElement;
      const { width, height } = svg.viewBox.baseVal;
      return [1, 0.5].map((left) => {
        const point = new DOMPoint(width / 2 - left, height / 2).matrixTransform(svg.getScreenCTM()!);
        // Match the integer client coordinates used by the sketch click handler.
        return [Math.round(point.x), Math.round(point.y)] as const;
      });
    });
    await p.mouse.click(...centre!);
    await p.mouse.click(...edge!);
    await checkCircle(p, "0.5");
    await card(p).getByRole("button", { name: "Circle", exact: true }).click();
    await card(p).getByLabel("Lock kind").selectOption("size");
    await card(p).getByLabel("Lock on").fill("o1");
    await card(p).getByLabel("Lock value").fill("2");
    await card(p).getByRole("button", { name: "Add lock" }).click();
    await checkCircle(p, "1");

    const circle = card(p).getByRole("button", { name: "Circle", exact: true });
    const pending = card(p).getByLabel("Size while drawing");
    const centrePoint = canvas.locator('[data-point="p1"]');
    const viewport = p.getByRole("img", { name: /^3D view/ });
    const viewportFocused = () => viewport.evaluate((el) => el === document.activeElement);
    const changes = await p.locator(".timeline .step.draft").innerText();
    const selectedVersion = await p.getByLabel("Design", { exact: true }).inputValue();
    const writes: string[] = [];
    p.on("request", (r) => {
      if (/\/api\/(save|create)$/.test(r.url())) writes.push(r.url());
    });
    await circle.click();
    await centrePoint.click();
    await pending.waitFor();
    await p.keyboard.press("Escape");
    assert.equal(await circle.getAttribute("aria-pressed"), "false");
    assert.equal(await pending.count(), 0);
    await checkCircle(p, "1");
    assert.equal(await canvas.locator("[data-point]").count(), 1);
    assert.equal(await card(p).getByRole("list", { name: "Locks" }).getByText("o1 is 2", { exact: true }).count(), 1);
    const lockTarget = card(p).getByLabel("Lock on");
    await lockTarget.focus();
    await p.keyboard.press("Escape");
    assert.equal(await lockTarget.evaluate((el) => el === document.activeElement), true);
    assert.equal(await viewportFocused(), false);

    await circle.click();
    assert.equal(await pending.count(), 0);
    await centrePoint.click();
    await pending.fill("3");
    await pending.focus();
    await p.keyboard.down("Escape");
    assert.equal(await circle.getAttribute("aria-pressed"), "false");
    assert.equal(await pending.count(), 0);
    assert.equal(await viewportFocused(), false);
    await p.keyboard.down("Escape"); // A held key is still the first Escape.
    assert.equal(await viewportFocused(), false);
    await p.keyboard.up("Escape");
    await p.keyboard.press("Escape");
    assert.equal(await viewportFocused(), true);
    const eye = p.locator("[data-eye]");
    const beforeOrbit = await eye.getAttribute("data-eye");
    await p.keyboard.press("ArrowLeft");
    await p.waitForFunction((before) => document.querySelector("[data-eye]")?.getAttribute("data-eye") !== before, beforeOrbit);

    await circle.click();
    await centrePoint.click();
    await pending.waitFor();
    await p.keyboard.press("Escape");
    await p.keyboard.press("Shift+Escape");
    await p.keyboard.press("Escape");
    assert.equal(await viewportFocused(), false);

    await circle.click();
    await centrePoint.click();
    await pending.waitFor();
    await p.keyboard.press("Escape");
    await viewport.evaluate((el) => { (el as HTMLCanvasElement).hidden = true; });
    await p.keyboard.press("Escape");
    await p.locator(".view canvas[hidden]").evaluate((el) => { (el as HTMLCanvasElement).hidden = false; });
    await p.keyboard.press("Escape");
    assert.equal(await viewportFocused(), false);

    assert.deepEqual(writes, []);
    assert.equal(await p.locator(".timeline .step.draft").innerText(), changes);
    assert.equal(await p.getByLabel("Design", { exact: true }).inputValue(), selectedVersion);
    await checkCircle(p, "1");

    await p.getByLabel("Your name").fill("Test operator");
    await p.getByLabel("Why").fill("Size the face circle");
    const [response] = await Promise.all([
      p.waitForResponse((r) => r.url().endsWith("/api/save")),
      p.getByRole("button", { name: /^Save as/ }).click(),
    ]);
    const saved = await response.json();
    assert.ok(response.ok() && saved.ok, saved.refusal);
    await p.locator(".sketch .saved").filter({ hasText: /Saved v2/ }).waitFor();
  } finally { await p.close(); }

  const fresh = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  try {
    await openVersion(fresh, "v2");
    await checkCircle(fresh, "1");
    const catalogue = await fresh.request.get(new URL("api/designs", url).href);
    assert.ok(catalogue.ok());
    const entry = (await catalogue.json() as ReturnType<typeof designs>)
      .find(({ design }) => design.item === item && design.version === "v2");
    assert.ok(entry);
    const [support, sketch] = entry.design.drawn as unknown as [unknown, DrawnSketch];
    assert.deepEqual(support, fixture.drawn[0]);
    const [x, y] = sketch.points.p1!;
    assert.deepEqual(sketch, {
      kind: "sketch", name: "Sketch 1", plane: "top", at: [7, 11, 3], toward: true,
      points: { p1: [2, 2] }, items: { o1: { circle: "p1", d: 2 } }, locks: { k1: { size: "o1", value: 2 } },
    });
    assert.deepEqual(toWorld(planeFrame(sketch.plane, sketch.at, 0, sketch.toward), [x, y, 0]), [9, 13, 3]);
    assert.deepEqual(fs.readFileSync(originalPath), original);
  } finally { await fresh.close(); }
});

test("B7 a Slot drawn on an offset vertical face survives Save and catalogue reopen", async () => {
  const item = "Face Slot";
  const fixture: Design = { schema: SCHEMA, customer: "Synthetic", job: "Faces", item, version: "v1", qty: 1,
    template: "blank@1", params: {}, overrides: [], drawn: [
      { kind: "plate", name: "Support", stock: "sheet 16ga", plane: "front", at: [7, 11, 3], w: 10, h: 8 },
    ] };
  const dir = path.join(data, "designs");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${item}.json`);
  const original = Buffer.from(JSON.stringify(fixture));
  fs.writeFileSync(file, original);
  const card = (p: Page) => p.locator('[data-source-sketch="Sketch 1"]');
  const openVersion = async (p: Page, version: string) => {
    await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    await p.goto(url);
    await p.getByLabel("Design", { exact: true }).selectOption({ label: `Synthetic: ${item} ${version} (saved)` });
    await p.locator('.view[data-shown="1"]').waitFor();
  };
  const checkSlot = (sketch: DrawnSketch) => {
    assert.equal(sketch.plane, "front");
    assert.deepEqual(sketch.at, [7, 11, 3]);
    assert.equal(sketch.toward, true);
    assert.deepEqual(sketch.items, {
      l1: { line: ["p3", "p4"] }, a1: { arc: ["p2", "p4", "p5"] },
      l2: { line: ["p5", "p6"] }, a2: { arc: ["p1", "p6", "p3"] },
    });
    assert.deepEqual(sketch.locks, {
      k1: { tangent: ["l1", "a1"] }, k2: { tangent: ["l2", "a1"] },
      k3: { tangent: ["l2", "a2"] }, k4: { tangent: ["l1", "a2"] }, k5: { equal: ["a1", "a2"] },
    });
    assert.deepEqual(sketch.points, {
      p1: [1, 2], p2: [5, 2], p3: [1, 1.5], p4: [5, 1.5], p5: [5, 2.5], p6: [1, 2.5],
    });
    const delta = (from: string, to: string) => {
      const a = sketch.points[from]!, b = sketch.points[to]!;
      return [b[0] - a[0], b[1] - a[1]] as const;
    };
    for (const [centre, start, end, incoming, outgoing, sign] of [
      ["p2", "p4", "p5", delta("p3", "p4"), delta("p5", "p6"), 1],
      ["p1", "p6", "p3", delta("p5", "p6"), delta("p3", "p4"), -1],
    ] as const) {
      const a = delta(centre, start), b = delta(centre, end);
      assert.equal(Math.hypot(...a), 0.5);
      assert.equal(Math.hypot(...b), 0.5);
      assert.equal(incoming[0] * a[0] + incoming[1] * a[1], 0);
      assert.equal(outgoing[0] * b[0] + outgoing[1] * b[1], 0);
      assert.equal(a[0] * incoming[1] - a[1] * incoming[0], 2);
      assert.equal(b[0] * outgoing[1] - b[1] * outgoing[0], 2);
      const sweep = (Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]) + 2 * Math.PI) % (2 * Math.PI);
      assert.equal(sweep, Math.PI);
      assert.equal(-a[1], sign * 0.5, "the CCW cap midpoint lies outside the straight sides");
    }
    const frame = planeFrame(sketch.plane, sketch.at, 0, sketch.toward);
    assert.deepEqual(Object.values(sketch.points).map(([x, y]) => toWorld(frame, [x, y, 0])), [
      [8, 11, 5], [12, 11, 5], [8, 11, 4.5], [12, 11, 4.5], [12, 11, 5.5], [8, 11, 5.5],
    ]);
  };
  const viewport = { width: 1400, height: 900 };
  const p = await browser.newPage({ viewport, reducedMotion: "reduce" });
  try {
    await openVersion(p, "v1");
    await p.getByRole("tab", { name: /^Sketch/ }).click();
    await p.locator(".views .named").getByRole("button", { name: "Front", exact: true }).click();
    await p.getByRole("button", { name: "Sketch on face", exact: true }).click();
    const box = await p.getByRole("img", { name: /^3D view/ }).boundingBox();
    assert.ok(box);
    await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await card(p).getByRole("button", { name: "Slot", exact: true }).click();
    const drawing = card(p).getByRole("img");
    await drawing.scrollIntoViewIfNeeded();
    const points = await drawing.evaluate((el, local) => {
      const svg = el as SVGSVGElement;
      const { width, height } = svg.viewBox.baseVal;
      // The blank sketch frame has its midpoint at local (3, 2).
      return local.map(([x, y]) => {
        const pt = new DOMPoint(width / 2 + x! - 3, height / 2 + 2 - y!).matrixTransform(svg.getScreenCTM()!);
        return [Math.round(pt.x), Math.round(pt.y)] as const;
      });
    }, [[1, 2], [5, 2], [3, 2.5]]);
    await p.mouse.click(...points[0]!);
    await p.mouse.click(...points[1]!);
    const [solved] = await Promise.all([
      p.waitForResponse((r) => r.url().endsWith("/api/solve") && r.request().postDataJSON().sketch?.items?.a2),
      p.mouse.click(...points[2]!),
    ]);
    const answer = await solved.json();
    assert.ok(solved.ok() && answer.ok, answer.refusal);
    assert.equal(answer.status, "solved");
    assert.deepEqual(answer.fights, []);
    assert.deepEqual(answer.redundant, []);
    checkSlot(answer.sketch);
    await p.getByLabel("Your name").fill("Test operator");
    await p.getByLabel("Why").fill("Draw a Slot on the front face");
    const [response] = await Promise.all([
      p.waitForResponse((r) => r.url().endsWith("/api/save")),
      p.getByRole("button", { name: /^Save as/ }).click(),
    ]);
    const saved = await response.json();
    assert.ok(response.ok() && saved.ok, saved.refusal);
    await p.locator(".sketch .saved").filter({ hasText: /Saved v2/ }).waitFor();
  } finally { await p.close(); }

  const fresh = await browser.newPage({ viewport, reducedMotion: "reduce" });
  try {
    await openVersion(fresh, "v2");
    await fresh.getByRole("tab", { name: /^Sketch/ }).click();
    await card(fresh).locator(".solved").filter({ hasText: /^5 sizes to go/ }).waitFor();
    assert.equal(await card(fresh).locator("path.item.arc").count(), 2);
    const catalogue = await fresh.request.get(new URL("api/designs", url).href);
    assert.ok(catalogue.ok());
    const entry = (await catalogue.json() as ReturnType<typeof designs>)
      .find(({ design }) => design.item === item && design.version === "v2");
    assert.ok(entry?.saved);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(data, entry.saved), "utf8")), entry.design);
    assert.deepEqual(buildModel(entry.design).parts, buildModel(fixture).parts);
    checkSlot(entry.design.drawn?.[1] as unknown as DrawnSketch);
    assert.deepEqual(fs.readFileSync(file), original);
  } finally { await fresh.close(); }
});

test("opening the sketch of an old design says its arc moves to the typed radius before it does, and never changes the file", async () => {
  // As a save before 24 Dec 2026 left it: arc a1 at 1/2 in, its typed size 1.
  const sketch = T.fillet(T.rectangle(T.newSketch("Sketch 1", "front", [0, 0, 0]), [0, 0], [6, 4]).sketch, "p3", 0.5).sketch;
  for (const k of Object.values(sketch.locks!)) if (k.size === "a1") k.value = 1;
  Object.assign(sketch.locks!, { k20: { fixed: "p1" }, k21: { size: "l1", value: 6 }, k22: { size: "l4", value: 4 } });
  const file = path.join(data, "designs", "Old arc.json");
  const bytes = JSON.stringify({ schema: SCHEMA, customer: "Synthetic", job: "Arcs", item: "Old arc", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [],
    drawn: [sketch, { kind: "plate", name: "Base", stock: "sheet 11ga", sketch: "Sketch 1" }] });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, bytes);
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  try {
    await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    let release = () => {};
    const held = new Promise<void>((r) => { release = r; });
    await p.route("**/api/solve", async (route) => { await held; await route.continue(); });
    await p.goto(url);
    await p.getByLabel("Design", { exact: true }).selectOption({ label: "Synthetic: Old arc v1 (saved)" });
    await p.locator('.view[data-shown="1"]').waitFor();
    await p.getByRole("tab", { name: /^Sketch/ }).click();
    const card = p.locator('[data-source-sketch="Sketch 1"]'), notice = card.locator("[data-old-arc]");
    const says = /"Sketch 1" was saved with arc a1 at a radius of 0\.5, but the size typed for it is 1\..*Saving keeps the typed radius, 1\./;
    await notice.waitFor();
    assert.match((await notice.textContent())!, says);
    const radius = () => card.locator("path.item.arc").getAttribute("d").then((d) => Number(d!.match(/ A([\d.]+),/)![1]));
    assert.equal(await radius(), 0.5, "said before the arc moves");
    release();
    await card.locator(".solved").filter({ hasText: "Fully sized." }).waitFor();
    await p.waitForFunction(() => / A(1|1\.0000\d*|0\.9999\d*),/.test(document.querySelector("[data-source-sketch] path.item.arc")!.getAttribute("d")!));
    assert.match((await notice.textContent())!, says, "still said once the arc has moved");
    // Another tab and back: the draft has moved already, and the notice is still there.
    await p.getByRole("tab", { name: /^Members/ }).click();
    await p.getByRole("tab", { name: /^Sketch/ }).click();
    await notice.waitFor();
    assert.equal(fs.readFileSync(file, "utf8"), bytes, "looking changes no file");
  } finally { await p.close(); }
});

test("B7 typed Rectangle width and height keep their axes on a picked back face", async () => {
  const item = "Face Rectangle";
  const fixture: Design = { schema: SCHEMA, customer: "Synthetic", job: "Faces", item, version: "v1", qty: 1,
    template: "blank@1", params: {}, overrides: [], drawn: [
      { kind: "plate", name: "Support", stock: "sheet 16ga", plane: "front", at: [7, 11, 3], toward: true, w: 10, h: 8 },
    ] };
  const dir = path.join(data, "designs");
  fs.mkdirSync(dir, { recursive: true });
  const originalPath = path.join(dir, `${item}.json`);
  const original = Buffer.from(JSON.stringify(fixture));
  fs.writeFileSync(originalPath, original);

  const card = (p: Page) => p.locator('[data-source-sketch="Sketch 1"]');
  const openVersion = async (p: Page, version: string) => {
    p.setDefaultTimeout(8000);
    await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    await p.goto(url);
    await p.getByLabel("Design", { exact: true }).selectOption({ label: `Synthetic: ${item} ${version} (saved)` });
    await p.locator('.view[data-shown="1"]').waitFor();
    await p.getByRole("tab", { name: /^Sketch/ }).click();
  };
  const checkRectangle = (sketch: DrawnSketch) => {
    assert.deepEqual([sketch.plane, sketch.at, sketch.toward ?? false], ["front", [7, 11, 3], false]);
    assert.deepEqual(sketch.items, {
      l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p3"] },
      l3: { line: ["p3", "p4"] }, l4: { line: ["p4", "p1"] },
    });
    assert.deepEqual(sketch.locks, {
      k1: { horizontal: "l1" }, k2: { vertical: "l2" }, k3: { horizontal: "l3" }, k4: { vertical: "l4" },
      k5: { size: "l1", value: 6.25 }, k6: { size: "l2", value: 3.5 },
    });
    assert.deepEqual(sketch.points, { p1: [1, 1.5], p2: [7.25, 1.5], p3: [7.25, 5], p4: [1, 5] });
    const frame = planeFrame(sketch.plane, sketch.at, 0, sketch.toward);
    // At the back face's y=11, local width is world X and local height is world Z.
    assert.deepEqual(Object.values(sketch.points).map(([x, y]) => toWorld(frame, [x, y, 0])), [
      [8, 11, 4.5], [14.25, 11, 4.5], [14.25, 11, 8], [8, 11, 8],
    ]);
  };
  const viewport = { width: 1400, height: 900 };
  const p = await browser.newPage({ viewport, reducedMotion: "reduce" });
  try {
    await openVersion(p, "v1");
    await p.locator(".views .named").getByRole("button", { name: "Back", exact: true }).click();
    await p.getByRole("button", { name: "Sketch on face", exact: true }).click();
    const box = await p.getByRole("img", { name: /^3D view/ }).boundingBox();
    assert.ok(box);
    await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);

    const sketch = card(p), drawing = sketch.getByRole("img");
    await sketch.getByRole("button", { name: "Rectangle", exact: true }).click();
    await drawing.scrollIntoViewIfNeeded();
    const [corner, pointer] = await drawing.evaluate((el) => {
      const svg = el as SVGSVGElement, { width, height } = svg.viewBox.baseVal;
      // The blank sketch frame has its midpoint at local (3, 2).
      return [[1, 1.5], [4, 3]].map(([x, y]) => {
        const pt = new DOMPoint(width / 2 + x! - 3, height / 2 + 2 - y!).matrixTransform(svg.getScreenCTM()!);
        return [Math.round(pt.x), Math.round(pt.y)] as const;
      });
    });
    await p.mouse.click(...corner!);
    await p.mouse.move(...pointer!);
    const size = sketch.getByLabel("Size while drawing");
    await size.fill("6.25 3.5");
    const [solved] = await Promise.all([
      p.waitForResponse((r) => r.url().endsWith("/api/solve") && r.request().postDataJSON().sketch?.items?.l4),
      size.press("Enter"),
    ]);
    const answer = await solved.json();
    assert.ok(solved.ok() && answer.ok, answer.refusal);
    assert.equal(answer.status, "solved");
    assert.equal(answer.dof, 2);
    checkRectangle(answer.sketch);
    await p.getByLabel("Your name").fill("Test operator");
    await p.getByLabel("Why").fill("Size a Rectangle on the back face");
    const [response] = await Promise.all([
      p.waitForResponse((r) => r.url().endsWith("/api/save")),
      p.getByRole("button", { name: /^Save as/ }).click(),
    ]);
    const saved = await response.json();
    assert.ok(response.ok() && saved.ok, saved.refusal);
    await p.locator(".sketch .saved").filter({ hasText: /Saved v2/ }).waitFor();
  } finally { await p.close(); }

  const fresh = await browser.newPage({ viewport, reducedMotion: "reduce" });
  try {
    await openVersion(fresh, "v2");
    await card(fresh).locator(".solved").filter({ hasText: /^2 sizes to go/ }).waitFor();
    assert.equal(await card(fresh).locator("line.item").count(), 4);
    const entry = designs().find(({ design }) => design.item === item && design.version === "v2");
    assert.ok(entry?.saved);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(data, entry.saved), "utf8")), entry.design);
    assert.deepEqual(entry.design.drawn?.[0], fixture.drawn?.[0]);
    const [support] = buildModel(fixture).parts;
    assert.ok(support?.shape === "sheet");
    assert.equal(worldBox(support)[3], 11);
    assert.deepEqual(buildModel(entry.design).parts, [support]);
    const sketch = entry.design.drawn?.[1];
    assert.ok(sketch?.kind === "sketch");
    checkRectangle(sketch);
    assert.deepEqual(fs.readFileSync(originalPath), original);
  } finally { await fresh.close(); }
});

test("B7 a typed Line keeps its length through a drag on a picked underside", async () => {
  const item = "Underside Line";
  const fixture: Design = { schema: SCHEMA, customer: "Synthetic", job: "Faces", item, version: "v1", qty: 1,
    template: "blank@1", params: {}, overrides: [], drawn: [
      { kind: "plate", name: "Support", stock: "sheet 16ga", plane: "top", at: [6, 9, 4], toward: true, w: 10, h: 8 },
    ] };
  const dir = path.join(data, "designs");
  fs.mkdirSync(dir, { recursive: true });
  const originalPath = path.join(dir, `${item}.json`);
  const original = Buffer.from(JSON.stringify(fixture));
  fs.writeFileSync(originalPath, original);

  const card = (p: Page) => p.locator('[data-source-sketch="Sketch 1"]');
  const openVersion = async (p: Page, version: string) => {
    p.setDefaultTimeout(8000);
    await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    await p.goto(url);
    await p.getByLabel("Design", { exact: true }).selectOption({ label: `Synthetic: ${item} ${version} (saved)` });
    await p.locator('.view[data-shown="1"]').waitFor();
    await p.getByRole("tab", { name: /^Sketch/ }).click();
  };
  const checkLine = (sketch: DrawnSketch) => {
    assert.deepEqual([sketch.plane, sketch.at, sketch.toward ?? false], ["top", [6, 9, 4], false]);
    assert.deepEqual(sketch.items, { l1: { line: ["p1", "p2"] } });
    assert.deepEqual(sketch.locks, { k1: { size: "l1", value: 5 } });
    const [a, b] = [sketch.points.p1!, sketch.points.p2!];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    assert.ok(Math.abs(dx) > 0.25 && Math.abs(dy) > 0.25, "the line is oblique");
    assert.ok(Math.abs(Math.hypot(dx, dy) - 5) < 1e-6, "the measured length is five inches");
    const frame = planeFrame(sketch.plane, sketch.at, 0, sketch.toward);
    for (const [x, y] of [a, b]) assert.deepEqual(toWorld(frame, [x, y, 0]), [6 + x, 9 + y, 4]);
  };
  const viewport = { width: 1400, height: 900 };
  const p = await browser.newPage({ viewport, reducedMotion: "reduce" });
  let dragged: DrawnSketch;
  try {
    await openVersion(p, "v1");
    await p.locator(".views .named").getByRole("button", { name: "Front", exact: true }).click();
    const view = p.getByRole("img", { name: /^3D view/ });
    // The viewer has no named Bottom action. Orbit down from level using its ordinary keyboard controls.
    for (let i = 0; i < 6; i++) await view.press("ArrowDown");
    assert.ok(Number((await p.locator("[data-eye]").getAttribute("data-eye"))?.split(",")[2]) < -0.99);
    await p.getByRole("button", { name: "Sketch on face", exact: true }).click();
    const box = await view.boundingBox();
    assert.ok(box);
    await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);

    const sketch = card(p), drawing = sketch.getByRole("img");
    const line = sketch.getByRole("button", { name: "Line", exact: true });
    await line.click();
    await drawing.scrollIntoViewIfNeeded();
    const [start, pointer] = await drawing.evaluate((el) => {
      const svg = el as SVGSVGElement, { width, height } = svg.viewBox.baseVal;
      // The blank sketch frame has its midpoint at local (3, 2).
      return [[1, 1], [5, 3]].map(([x, y]) => {
        const pt = new DOMPoint(width / 2 + x! - 3, height / 2 + 2 - y!).matrixTransform(svg.getScreenCTM()!);
        return [Math.round(pt.x), Math.round(pt.y)] as const;
      });
    });
    await p.mouse.click(...start!);
    await p.mouse.move(...pointer!);
    const size = sketch.getByLabel("Size while drawing");
    await size.fill("5");
    const [placed] = await Promise.all([
      p.waitForResponse((r) => r.url().endsWith("/api/solve") && r.request().postDataJSON().sketch?.items?.l1),
      size.press("Enter"),
    ]);
    const placement = await placed.json();
    assert.ok(placed.ok() && placement.ok, placement.refusal);
    assert.equal(placement.status, "solved");
    checkLine(placement.sketch);
    assert.deepEqual(placement.sketch.points.p1, [1, 1]);

    await line.click();
    const endpoint = drawing.locator('[data-point="p2"]');
    const rect = await endpoint.boundingBox();
    assert.ok(rect);
    const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
    await p.mouse.move(x, y);
    await p.mouse.down();
    const [response] = await Promise.all([
      p.waitForResponse((r) => r.url().endsWith("/api/solve") && r.request().postDataJSON().drag?.point === "p2"),
      p.mouse.move(x + 38, y - 24),
    ]);
    await p.mouse.up();
    const moved = await response.json();
    assert.ok(response.ok() && moved.ok, moved.refusal);
    assert.equal(moved.status, "solved");
    dragged = moved.sketch;
    checkLine(dragged);
    const [beforeX, beforeY] = response.request().postDataJSON().sketch.points.p2;
    const [afterX, afterY] = dragged.points.p2!;
    assert.ok(Math.hypot(afterX - beforeX, afterY - beforeY) > 0.25, "the endpoint actually moved");
    const renderedX = Math.round(afterX * 1e4) / 1e4, renderedY = Math.round(afterY * 1e4) / 1e4;
    await drawing.locator(`[data-point="p2"][data-x="${renderedX}"][data-y="${renderedY}"]`).waitFor();

    await p.getByLabel("Your name").fill("Test operator");
    await p.getByLabel("Why").fill("Size a Line on the underside");
    const [save] = await Promise.all([
      p.waitForResponse((r) => r.url().endsWith("/api/save")),
      p.getByRole("button", { name: /^Save as/ }).click(),
    ]);
    const saved = await save.json();
    assert.ok(save.ok() && saved.ok, saved.refusal);
    await p.locator(".sketch .saved").filter({ hasText: /Saved v2/ }).waitFor();
  } finally { await p.close(); }

  const fresh = await browser.newPage({ viewport, reducedMotion: "reduce" });
  try {
    await openVersion(fresh, "v2");
    await card(fresh).locator(".solved").filter({ hasText: /^3 sizes to go/ }).waitFor();
    const entry = designs().find(({ design }) => design.item === item && design.version === "v2");
    assert.ok(entry?.saved);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(data, entry.saved), "utf8")), entry.design);
    assert.deepEqual(entry.design.drawn?.[0], fixture.drawn?.[0]);
    const [support] = buildModel(fixture).parts;
    assert.ok(support?.shape === "sheet");
    assert.equal(worldBox(support)[4], 4);
    assert.deepEqual(buildModel(entry.design).parts, [support]);
    const sketch = entry.design.drawn?.[1];
    assert.ok(sketch?.kind === "sketch");
    checkLine(sketch);
    assert.deepEqual(sketch.points, dragged.points);
    assert.deepEqual(fs.readFileSync(originalPath), original);
  } finally { await fresh.close(); }
});

async function savedDraftKey(page: Page, label: string) {
  const rows = (await (await page.request.get(new URL("/api/designs", page.url()).href)).json()) as { name: string; saved?: string; design: unknown }[];
  const row = rows.find((entry) => entry.name === label);
  assert.ok(row?.saved);
  const { draftScope } = await import("../src/rescue.ts");
  return "ivaldi.rescue." + (await draftScope(row)).slot;
}

async function waitForDraftTombstone(page: Page, key: string) {
  // Save can be visible before the strict draft transaction finishes.
  const slot = key.slice("ivaldi.rescue.".length);
  await page.waitForFunction(({ key, slot }) => {
    const raw = localStorage.getItem(key);
    if (raw === null) return false;
    const record = JSON.parse(raw);
    return record?.slot === slot && typeof record.id === "string" && record.id.length > 0 && record.bytes === null;
  }, { key, slot });
}

const a4DeadlineMs = 8000;
const a4SampleLimit = 18;
const a4Prefix = "a4-action-sample ";

// Run in the page. Only the exact local control and option are inspected; no DOM data is emitted.
function sampleA4Action({ label, prefix, limit, deadline }: {
  label: string | null; prefix: string; limit: number; deadline: number;
}) {
  const started = performance.now();
  const find = () => label !== null
    ? document.querySelector<HTMLSelectElement>('select[aria-label="Design"]')
    : Array.from(document.querySelectorAll<HTMLButtonElement>('nav.tabs button[role="tab"]'))
      .find((button) => /^Sketch/.test(button.textContent ?? ""));
  let frames = 0, longestFrameGap = 0, previousFrame = started, frame = 0;
  let longTasks = 0, longestTask = 0, dispatched = false, count = 0;
  const tasks = PerformanceObserver.supportedEntryTypes.includes("longtask")
    ? new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        longTasks++;
        longestTask = Math.max(longestTask, entry.duration);
      }
    }) : null;
  const onFrame = (now: number) => {
    longestFrameGap = Math.max(longestFrameGap, now - previousFrame);
    previousFrame = now;
    frames++;
    frame = requestAnimationFrame(onFrame);
  };
  const bounded = (n: number) => Math.min(60000, Math.max(0, Math.round(n)));
  const emit = () => {
    if (count >= limit) return;
    const control = find();
    const select = control instanceof HTMLSelectElement ? control : null;
    const options = select ? Array.from(select.options) : [];
    const option = options.find((o) => o.label === label);
    const box = control?.getBoundingClientRect();
    const visible = control && box && box.width > 0 && box.height > 0
      && getComputedStyle(control).visibility === "visible";
    count++;
    console.debug(prefix + JSON.stringify([
      bounded(performance.now() - started), !!control, !!visible,
      !!control && !control.matches(':disabled, [aria-disabled="true"]'),
      select ? options.length > 0 : null, select ? !!option : null,
      select ? !!option && !option.matches(":disabled") : null,
      select ? !!option?.selected : null, dispatched,
      bounded(frames), bounded(Math.max(longestFrameGap, performance.now() - previousFrame)),
      tasks ? bounded(longTasks) : null, tasks ? bounded(longestTask) : null,
    ]));
  };
  const event = label !== null ? "change" : "click";
  const onAction = (e: Event) => {
    const control = find();
    if (!control || !(e.target instanceof Node) || !control.contains(e.target)) return;
    if (control instanceof HTMLSelectElement && control.selectedOptions[0]?.label !== label) return;
    dispatched = true;
    setTimeout(emit, 0);
  };
  tasks?.observe({ type: "longtask", buffered: true });
  frame = requestAnimationFrame(onFrame);
  document.addEventListener(event, onAction, true);
  emit();
  const timer = setInterval(emit, 500);
  setTimeout(() => {
    clearInterval(timer);
    cancelAnimationFrame(frame);
    tasks?.disconnect();
    document.removeEventListener(event, onAction, true);
  }, deadline);
}

function projectA4Sample(value: unknown, design: boolean) {
  if (!Array.isArray(value) || value.length !== 13) return null;
  const [ms, present, visible, enabled, catalogue, option, optionEnabled, selected, dispatch,
    frames, frameGap, longTasks, longestTask] = value as unknown[];
  const count = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 60000;
  if (!count(ms) || !count(frames) || !count(frameGap)
    || !(longTasks === null ? longestTask === null : count(longTasks) && count(longestTask))
    || [present, visible, enabled, dispatch].some((b) => typeof b !== "boolean")
    || [catalogue, option, optionEnabled, selected].some((b) => design && present ? typeof b !== "boolean" : b !== null)) return null;
  return { ms, present, visible, enabled, catalogue, option, optionEnabled, selected, dispatch, frames, frameGap, longTasks, longestTask };
}

function a4DriverPhase(error: unknown, design: boolean) {
  if (!(error instanceof Error)) return "missing";
  // Playwright 1.65.2 supplies compressed call-log lines on the original error.
  const own = Object.getOwnPropertyDescriptor(error, "log");
  const undim = (text: string) => text.startsWith("\x1b[2m") && text.endsWith("\x1b[22m") ? text.slice(4, -5) : text;
  let log: unknown;
  if (own) {
    if (!("value" in own)) return "missing";
    log = own.value;
  } else {
    const message = Object.getOwnPropertyDescriptor(error, "message")?.value;
    if (typeof message !== "string" || message.length > 16384) return "missing";
    const marker = "\nCall log:\n";
    const at = message.indexOf(marker);
    if (at < 0) return "missing";
    log = undim(message.slice(at + marker.length).replace(/\r\n/g, "\n").replace(/\n$/, "")).split("\n");
  }
  if (!Array.isArray(log) || log.length > 128) return "missing";
  const action = design ? "select option" : "click";
  const locator = design ? "waiting for getByLabel('Design', { exact: true })" : "waiting for getByRole('tab', { name: /^Sketch/ })";
  const phases = ["missing", "locator", "resolved", "attempt", "actionability", "options-missing"] as const;
  let phase = 0, size = 0;
  for (let index = 0; index < log.length; index++) {
    const line = Object.getOwnPropertyDescriptor(log, String(index))?.value;
    if (typeof line !== "string" || line.length > 2048 || (size += line.length) > 16384) return "missing";
    const token = /^ {2,24}(?:- |(?:[2-9]|[1-9][0-9]{1,3}) × )([^\x00-\x1f\x7f]+)$/.exec(undim(line))?.[1];
    if (!token) return "missing";
    if (token === locator) phase = Math.max(phase, 1);
    else if ((design ? /^locator resolved to (?:[1-9][0-9]* elements\. Proceeding with the first one: )?<select[ >]/ :
      /^locator resolved to (?:[1-9][0-9]* elements\. Proceeding with the first one: )?<button[ >]/).test(token)) phase = Math.max(phase, 2);
    else if (token === `attempting ${action} action` || token === `retrying ${action} action`) phase = Math.max(phase, 3);
    else if (token === (design ? "waiting for element to be visible and enabled" : "waiting for element to be visible, enabled and stable")) phase = Math.max(phase, 4);
    else if (design && token === "did not find some options") phase = 5;
  }
  return phases[phase]!;
}

async function observeA4Action(p: Page, ordinal: 1 | 2 | 3, label: string | null, action: () => Promise<unknown>) {
  const started = performance.now();
  const elapsed = () => Math.round(performance.now() - started);
  let ticks = 0, tickGap = 0, previousTick = 0, received = -1, samples = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  const report = (row: object) => {
    try { console.log("a4-action " + JSON.stringify({ action: label === null ? "sketch" : "design", ordinal, ...row })); }
    catch { /* The diagnostic must not change the original result. */ }
  };
  const receive = (message: ConsoleMessage) => {
    try {
      if (samples >= a4SampleLimit || message.type() !== "debug") return;
      const raw = message.text();
      if (!raw.startsWith(a4Prefix) || raw.length > 200) return;
      const sample = projectA4Sample(JSON.parse(raw.slice(a4Prefix.length)), label !== null);
      if (!sample) return;
      received = elapsed();
      samples++;
      report({ received, ticks, sample });
    } catch { /* Ignore unavailable or invalid samples. */ }
  };
  const finish = (result: "returned" | "rejected", error?: unknown) => {
    const ms = elapsed();
    clearInterval(timer);
    try { p.off("console", receive); } catch { /* Best effort. */ }
    let driver = "missing";
    try { if (result === "rejected") driver = a4DriverPhase(error, label !== null); } catch { /* Best effort. */ }
    report({ result, ms, deadline: a4DeadlineMs, ticks, tickGap: Math.max(tickGap, ms - previousTick),
      sampleState: received < 0 ? "missing" : ms - received > 1000 ? "stale" : "recent", driver });
  };
  try {
    const pending = action();
    try {
      report({ result: "started", deadline: a4DeadlineMs });
      p.on("console", receive);
      timer = setInterval(() => {
        const ms = elapsed();
        ticks++;
        tickGap = Math.max(tickGap, ms - previousTick);
        previousTick = ms;
        if (ticks % 20 === 0 && ticks <= 80) report({ heartbeat: ms, ticks, tickGap, lastSampleAt: received < 0 ? null : received });
      }, 100);
      timer.unref();
      void p.evaluate(sampleA4Action, { label, prefix: a4Prefix, limit: a4SampleLimit, deadline: a4DeadlineMs }).catch(() => {});
    } catch { /* The action is already in flight. */ }
    await pending;
  } catch (error) {
    try { finish("rejected", error); } catch { /* Preserve the original error object. */ }
    throw error;
  }
  try { finish("returned"); } catch { /* Preserve the original result. */ }
}

async function a4PreservingCleanup(work: () => Promise<void>, cleanup: () => void | Promise<void>) {
  try {
    await work();
  } catch (error) {
    try { await cleanup(); } catch { /* The original failure takes precedence. */ }
    throw error;
  }
  await cleanup();
}

test("A4 discarding one typed sketch draft keeps the other across profile restart", async () => {
  const dir = path.join(data, "designs");
  fs.mkdirSync(dir, { recursive: true });
  const fixtures = ([
    { item: "Draft Alpha", saved: 2, length: 5 },
    { item: "Draft Beta", saved: 3, length: 7 },
  ] as const).map((fixture) => {
    const { item, saved } = fixture;
    const sketch: DrawnSketch = { kind: "sketch", name: "Profile", plane: "top", at: [0, 0, 0],
      points: { p1: [0, 0], p2: [saved, 0] }, items: { l1: { line: ["p1", "p2"] } }, locks: { k1: { size: "l1", value: saved } } };
    const design: Design = { schema: SCHEMA, customer: "Synthetic", job: "Drafts", item, version: "v1", qty: 1,
      template: "blank@1", params: {}, overrides: [], drawn: [sketch] };
    const file = path.join(dir, `${item}.json`), bytes = Buffer.from(JSON.stringify(design));
    fs.writeFileSync(file, bytes);
    return { ...fixture, file, bytes };
  });
  const [alpha, beta] = [fixtures[0]!, fixtures[1]!];
  type Fixture = typeof alpha;
  const files = () => fs.readdirSync(data, { recursive: true }).map(String).sort();
  const initialFiles = files(), writes: string[] = [];
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-typed-draft-profile-"));
  const card = (p: Page) => p.locator('[data-source-sketch="Profile"]');
  const prompt = (p: Page) => p.getByRole("button", { name: "Restore", exact: true });
  const withProfile = async (work: (openDraft: (fixture: Fixture) => Promise<Page>) => Promise<void>) => {
    const context = await chromium.launchPersistentContext(profile, {
      viewport: { width: 1400, height: 900 }, reducedMotion: "reduce",
      args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
    });
    context.setDefaultTimeout(8000);
    context.on("request", (r) => { if (/\/api\/(save|create)$/.test(r.url())) writes.push(r.url()); });
    await a4PreservingCleanup(async () => {
      await work(async ({ item }) => {
        const p = await context.newPage();
        await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
        await p.goto(url);
        const label = `Synthetic: ${item} v1 (saved)`;
        await observeA4Action(p, item === alpha.item ? 1 : 2, label,
          () => p.getByLabel("Design", { exact: true }).selectOption({ label }));
        await p.getByRole("tab", { name: /^Sketch/ }).click();
        return p;
      });
    }, () => context.close());
  };
  const keys = (p: Page) => p.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("ivaldi.rescue.") && JSON.parse(localStorage.getItem(key)!).bytes !== null));
  const checkSaved = async (p: Page, fixture: Fixture) => {
    await card(p).locator(`[data-point="p2"][data-x="${fixture.saved}"][data-y="0"]`).waitFor();
    await card(p).getByRole("list", { name: "Locks" }).getByText(`l1 is ${fixture.saved}`, { exact: true }).waitFor();
    assert.equal(await card(p).locator("[data-sketch-item]").count(), 1);
    assert.equal(await p.locator(".timeline .step.draft").count(), 0);
    assert.equal(await p.getByLabel("Design", { exact: true }).locator("option:checked").textContent(),
      `Synthetic: ${fixture.item} v1 (saved)`);
  };
  const readPoints = (p: Page) => card(p).locator("[data-point]").evaluateAll((pts) => Object.fromEntries(
    pts.map((pt) => [pt.getAttribute("data-point"), [Number(pt.getAttribute("data-x")), Number(pt.getAttribute("data-y"))]])));
  let betaPoints: Awaited<ReturnType<typeof readPoints>> | undefined;
  await a4PreservingCleanup(async () => {
    await withProfile(async (openDraft) => {
      for (const fixture of fixtures) {
        const p = await openDraft(fixture);
        await checkSaved(p, fixture);
        const sketch = card(p);
        await sketch.getByRole("button", { name: "Line", exact: true }).click();
        const start = sketch.locator('[data-point="p1"]');
        await start.click();
        const pointer = await start.evaluate((el) => {
          const point = el as SVGCircleElement;
          const at = new DOMPoint(point.cx.baseVal.value + 2, point.cy.baseVal.value - 2).matrixTransform(point.getScreenCTM()!);
          return [Math.round(at.x), Math.round(at.y)] as const;
        });
        await p.mouse.move(...pointer);
        const size = sketch.getByLabel("Size while drawing");
        await size.fill(String(fixture.length));
        await size.press("Enter");
        await sketch.getByRole("list", { name: "Locks" }).getByText(`l2 is ${fixture.length}`, { exact: true }).waitFor();
        await sketch.locator(".solved").filter({ hasText: /^4 sizes to go/ }).waitFor();
        await p.waitForFunction((item) => Object.keys(localStorage).some((key) => key.startsWith("ivaldi.rescue.") && key.includes(item)), fixture.item);
        const points = await readPoints(p);
        assert.ok(Math.abs(Math.hypot(...points.p3!) - fixture.length) < 0.001);
        if (fixture === beta) betaPoints = points;
        await p.close();
      }
    });
    await withProfile(async (openDraft) => {
      const p = await openDraft(alpha);
      await checkSaved(p, alpha);
      await prompt(p).waitFor();
      assert.equal((await keys(p)).length, 2);
      await p.getByRole("button", { name: "Discard", exact: true }).click();
      await prompt(p).waitFor({ state: "hidden" });
      await p.waitForFunction((item) => !Object.keys(localStorage).some((key) => key.startsWith("ivaldi.rescue.") && key.includes(item) && JSON.parse(localStorage.getItem(key)!).bytes !== null), alpha.item);
      assert.deepEqual((await keys(p)).map((key) => key.includes(beta.item)), [true]);
    });
    await withProfile(async (openDraft) => {
      const p = await openDraft(alpha);
      await checkSaved(p, alpha);
      assert.equal(await prompt(p).count(), 0);
      await p.close();
      const other = await openDraft(beta);
      await checkSaved(other, beta);
      await prompt(other).click();
      await card(other).getByRole("button", { name: "Remove lock k2" }).waitFor();
      const locks = card(other).getByRole("list", { name: "Locks" });
      assert.deepEqual(await locks.getByRole("listitem").evaluateAll((rows) => rows.map((row) =>
        [row.querySelector("button")?.getAttribute("aria-label"), row.querySelector("span")?.textContent])),
        [["Remove lock k1", "l1 is 3"], ["Remove lock k2", "l2 is 7"]]);
      assert.deepEqual(await readPoints(other), betaPoints);
      assert.deepEqual(await card(other).locator("[data-sketch-item]").evaluateAll((items) =>
        items.map((item) => item.getAttribute("data-sketch-item"))), ["l1", "l2"]);
      await other.locator(".timeline .step.draft").filter({ hasText: "1 unsaved change" }).waitFor();
      assert.equal(await other.getByLabel("Design", { exact: true }).locator("option:checked").textContent(), "Synthetic: Draft Beta v1 (saved)");
      const catalogue = await other.request.get(new URL("api/designs", url).href);
      assert.ok(catalogue.ok());
      const entries = (await catalogue.json() as ReturnType<typeof designs>).filter(({ design }) => fixtures.some(({ item }) => item === design.item));
      assert.deepEqual(entries.map(({ design }) => [design.item, design.version]).sort(), [[alpha.item, "v1"], [beta.item, "v1"]]);
    });

    await withProfile(async (openDraft) => {
      const p = await openDraft(beta);
      await prompt(p).waitFor();
      assert.equal(await p.locator("[data-draft-checkpoint]").count(), 0, "an offered draft is not a receipt for current edits");
      await p.evaluate(() => {
        const put = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function (...args: Parameters<IDBObjectStore["put"]>) {
          const request = Reflect.apply(put, this, args) as IDBRequest<IDBValidKey>;
          if (this.name === "drafts" && this.transaction.db.name === "ivaldi-rescue") this.transaction.abort();
          return request;
        };
      });
      await prompt(p).click();
      await p.getByText("Durable draft protection is unavailable in this browser.", { exact: true }).waitFor();
      assert.equal(await p.locator("[data-draft-checkpoint]").count(), 0, "an aborted transaction cannot acknowledge a restored edit");
      assert.deepEqual(await readPoints(p), betaPoints);
    });
    assert.deepEqual(writes, []);
    assert.deepEqual(files(), initialFiles);
    for (const { file, bytes } of fixtures) assert.deepEqual(fs.readFileSync(file), bytes);
  }, () => fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }));
});

test("A4 a typed v1 draft stays separate from saved v2 across profile relaunch", async () => {
  const snapshot = () => fs.readdirSync(data, { recursive: true, withFileTypes: true })
    .map((entry) => {
      const name = path.join(entry.parentPath, entry.name);
      return [path.relative(data, name), entry.isDirectory() ? null : fs.readFileSync(name)] as const;
    }).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
  const prior = new Map(snapshot());
  const item = "Revision recovery";
  const fixture: Design = { schema: SCHEMA, customer: "Synthetic", job: "Revision recovery", item, version: "v1", qty: 1,
    template: "blank@1", params: {}, overrides: [], drawn: [
      { kind: "sketch", name: "Profile", plane: "top", at: [0, 0, 0], points: {}, items: {} },
    ] };
  const dir = path.join(data, "designs");
  fs.mkdirSync(dir, { recursive: true });
  const original = Buffer.from(JSON.stringify(fixture));
  const file = path.join(dir, "Revision recovery.json");
  fs.writeFileSync(file, original, { flag: "wx" });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-revision-draft-profile-"));
  const launch = () => chromium.launchPersistentContext(profile, {
    viewport: { width: 1400, height: 900 }, reducedMotion: "reduce",
    args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
  });
  const catalogue = async (p: Page) => {
    const response = await p.request.get(new URL("api/designs", url).href);
    assert.ok(response.ok());
    return response.body();
  };
  const card = (p: Page) => p.locator('[data-source-sketch="Profile"]');
  const design = (p: Page) => p.getByLabel("Design", { exact: true });
  const label = (v: "v1" | "v2") => `Synthetic: ${item} ${v} (saved)`;
  const select = async (p: Page, version: "v1" | "v2") => {
    await design(p).selectOption({ label: label(version) });
    await p.getByRole("tab", { name: /^Sketch/ }).click();
    assert.equal(await design(p).locator("option:checked").textContent(), label(version));
  };
  const typeLine = async (p: Page, length: number) => {
    const sketch = card(p), drawing = sketch.getByRole("img");
    const tool = sketch.getByRole("button", { name: "Line", exact: true });
    if (await tool.getAttribute("aria-pressed") !== "true") await tool.click();
    assert.equal(await tool.getAttribute("aria-pressed"), "true");
    await drawing.scrollIntoViewIfNeeded();
    const [start, pointer] = await drawing.evaluate((el) => {
      const svg = el as SVGSVGElement, { width, height } = svg.viewBox.baseVal;
      // The blank frame has its midpoint at local (3, 2).
      return [[1, 1], [5, 3]].map(([x, y]) => {
        const point = new DOMPoint(width / 2 + x! - 3, height / 2 + 2 - y!).matrixTransform(svg.getScreenCTM()!);
        return [Math.round(point.x), Math.round(point.y)] as const;
      });
    });
    await p.mouse.click(...start!);
    await p.mouse.move(...pointer!);
    const size = sketch.getByLabel("Size while drawing");
    await size.fill(String(length));
    await size.press("Enter");
    await sketch.locator(".solved").filter({ hasText: /^3 sizes to go/ }).waitFor();
  };
  const readLine = async (p: Page, length: number) => {
    const sketch = card(p);
    await sketch.locator(".solved").filter({ hasText: /^3 sizes to go/ }).waitFor();
    await sketch.getByRole("button", { name: "Remove lock k1" }).waitFor();
    const locks = sketch.getByRole("list", { name: "Locks" });
    await locks.getByText(`l1 is ${length}`, { exact: true }).waitFor();
    assert.equal(await locks.getByRole("listitem").count(), 1);
    assert.equal(await sketch.locator('[data-sketch-item="l1"]').count(), 1);
    const points = await sketch.locator("[data-point]").evaluateAll((nodes) => Object.fromEntries(nodes.map((pt) =>
      [pt.getAttribute("data-point"), [Number(pt.getAttribute("data-x")), Number(pt.getAttribute("data-y"))]])));
    assert.deepEqual(Object.keys(points).sort(), ["p1", "p2"]);
    const [a, b] = [points.p1!, points.p2!];
    assert.ok(Math.abs(Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!) - length) < 0.001);
    return points;
  };
  const writes: string[] = [];
  const track = (p: Page) => p.on("request", (r) => { if (/\/api\/(save|create)$/.test(r.url())) writes.push(r.url()); });
  let baseline: ReturnType<typeof snapshot> | undefined, beforeCatalogue: Buffer | undefined;
  let savedPoints: Awaited<ReturnType<typeof readLine>>, draftPoints: Awaited<ReturnType<typeof readLine>>;
  let rescue: { key: string; value: string };
  try {
    const setup = await launch();
    try {
      const p = setup.pages()[0] ?? await setup.newPage();
      p.setDefaultTimeout(8000);
      await p.goto(url);
      await select(p, "v1");
      await typeLine(p, 7);
      savedPoints = await readLine(p, 7);
      await p.getByLabel("Your name").fill("Test operator");
      await p.getByLabel("Why").fill("Save distinct revision for recovery isolation");
      const [response] = await Promise.all([
        p.waitForResponse((r) => r.url().endsWith("/api/save")),
        p.getByRole("button", { name: /^Save as/ }).click(),
      ]);
      const saved = await response.json();
      assert.ok(response.ok() && saved.ok, saved.refusal);
      assert.equal(saved.design.version, "v2");
      await p.locator(".sketch .saved").filter({ hasText: /Saved v2/ }).waitFor();
      assert.deepEqual(fs.readFileSync(file), original);
      baseline = snapshot();
      const addedFiles = [path.relative(data, file), path.normalize(saved.saved),
        recordOf(data, "Synthetic Revision recovery")];
      const expected = new Set(prior.keys());
      for (const name of addedFiles) {
        assert.ok(!prior.has(name), `expected a new file: ${name}`);
        expected.add(name);
        for (let parent = path.dirname(name); parent !== "."; parent = path.dirname(parent)) expected.add(parent);
      }
      assert.deepEqual(baseline.map(([name]) => name), [...expected].sort());
      const afterSave = new Map(baseline);
      for (const [name, bytes] of prior) assert.deepEqual(afterSave.get(name), bytes, `prior entry changed: ${name}`);
      for (const name of addedFiles) assert.ok(Buffer.isBuffer(afterSave.get(name)), `expected file: ${name}`);
      beforeCatalogue = await catalogue(p);

      track(p);
      await select(p, "v1");
      await card(p).getByRole("img").waitFor();
      assert.equal(await card(p).locator("[data-sketch-item]").count(), 0);
      await typeLine(p, 5);
      draftPoints = await readLine(p, 5);
      const record = await p.waitForFunction((key) => {
        const value = JSON.parse(localStorage.getItem(key) ?? "null")?.bytes as string | null;
        return key && value ? { key, value } : null;
      }, await savedDraftKey(p, label("v1")));
      const observed = await record.jsonValue();
      assert.ok(observed);
      rescue = observed;
      assert.deepEqual(JSON.parse(rescue.value).drawn[0].locks, { k1: { size: "l1", value: 5 } });
    } finally { await setup.close(); }

    const relaunch = await launch();
    try {
      const p = relaunch.pages()[0] ?? await relaunch.newPage();
      track(p);
      p.setDefaultTimeout(8000);
      await p.goto(url);
      const prompt = p.getByRole("button", { name: "Restore", exact: true });
      await select(p, "v2");
      assert.deepEqual(await readLine(p, 7), savedPoints);
      assert.equal(await prompt.count(), 0);
      assert.equal(await p.locator(".timeline .step.draft").count(), 0);
      assert.equal(await p.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "null")?.bytes, rescue.key), rescue.value);

      await select(p, "v1");
      assert.equal(await card(p).locator("[data-sketch-item]").count(), 0);
      await prompt.click();
      assert.deepEqual(await readLine(p, 5), draftPoints);
      await p.locator(".timeline .step.draft").filter({ hasText: "1 unsaved change" }).waitFor();
      assert.equal(await design(p).locator("option:checked").textContent(), label("v1"));
      assert.deepEqual(await catalogue(p), beforeCatalogue);
    } finally { await relaunch.close(); }
  } finally {
    try {
      assert.deepEqual(writes, []);
      if (baseline) assert.deepEqual(snapshot(), baseline);
      assert.deepEqual(fs.readFileSync(file), original);
    } finally { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); }
  }
});

test("A4 a restored typed draft survives a blocked Save and can be saved after relaunch", async () => {
  const item = "Retry draft", control = "Other draft";
  const dir = path.join(data, "designs");
  fs.mkdirSync(dir, { recursive: true });
  const originals = [item, control].map((name) => {
    const design: Design = { schema: SCHEMA, customer: "Synthetic", job: "Recovery retry", item: name, version: "v1",
      qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [
        { kind: "sketch", name: "Profile", plane: "top", at: [0, 0, 0], points: {}, items: {} },
      ] };
    const file = path.join(dir, `${name}.json`), bytes = Buffer.from(JSON.stringify(design));
    fs.writeFileSync(file, bytes);
    return { file, bytes };
  });
  const inventory = () => fs.readdirSync(data, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
    .map((entry) => path.relative(data, path.join(entry.parentPath, entry.name))).sort();
  const initial = inventory();
  const checkOriginals = () => {
    for (const { file, bytes } of originals) assert.deepEqual(fs.readFileSync(file), bytes);
  };
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-retry-draft-profile-"));
  const saveUrl = new URL("api/save", url).href;
  const writes: string[] = [];
  const withProfile = async (work: (open: (name: string, version: "v1" | "v2") => Promise<Page>) => Promise<void>) => {
    const ctx = await chromium.launchPersistentContext(profile, {
      viewport: { width: 1400, height: 900 }, reducedMotion: "reduce",
      args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
    });
    ctx.setDefaultTimeout(8000);
    ctx.on("request", (r) => { if (/\/api\/(save|create)$/.test(r.url())) writes.push(r.url()); });
    await a4PreservingCleanup(async () => {
      await work(async (name, version) => {
        const p = await ctx.newPage();
        await p.goto(url);
        await p.getByLabel("Design", { exact: true }).selectOption({ label: label(name, version) });
        await observeA4Action(p, name === control ? 3 : version === "v1" ? 1 : 2, null,
          () => p.getByRole("tab", { name: /^Sketch/ }).click());
        await card(p).getByRole("img").waitFor();
        return p;
      });
    }, () => ctx.close());
  };
  const label = (name: string, version: string) => `Synthetic: ${name} ${version} (saved)`;
  const card = (p: Page) => p.locator('[data-source-sketch="Profile"]');
  const version = (p: Page) => p.getByLabel("Design", { exact: true }).locator("option:checked");
  const restore = (p: Page) => p.getByRole("button", { name: "Restore", exact: true });
  const checkLine = async (p: Page, expected: DrawnSketch) => {
    const s = card(p);
    await s.locator(".solved").filter({ hasText: /^3 sizes to go/ }).waitFor();
    await s.getByRole("button", { name: "Remove lock k1" }).waitFor();
    const locks = s.getByRole("list", { name: "Locks" });
    await locks.getByText("l1 is 5", { exact: true }).waitFor();
    assert.equal(await locks.getByRole("listitem").count(), 1);
    assert.equal(await s.locator('[data-sketch-item="l1"]').count(), 1);
    const actual = await s.locator("[data-point]").evaluateAll((points) => Object.fromEntries(points.map((pt) =>
      [pt.getAttribute("data-point"), [Number(pt.getAttribute("data-x")), Number(pt.getAttribute("data-y"))]])));
    assert.deepEqual(actual, Object.fromEntries(Object.entries(expected.points).map(([id, pt]) =>
      [id, pt.map((n) => Math.round(n * 1e4) / 1e4)])));
  };
  const catalogue = async (p: Page) => {
    const response = await p.request.get(new URL("api/designs", url).href);
    assert.ok(response.ok());
    return response.body();
  };
  const details = async (p: Page) => {
    await p.getByLabel("Your name").fill("Test operator");
    await p.getByLabel("Why").fill("Save the recovered typed draft");
    return p.getByRole("button", { name: "Save as next version", exact: true });
  };
  const record = async (p: Page, name: string, length: number) => {
    const found = await p.waitForFunction(({ key, length }) => {
      const value = JSON.parse(localStorage.getItem(key) ?? "null")?.bytes as string | null;
      return key && value && JSON.parse(value).drawn?.[0]?.locks?.k1?.value === length ? { key, value } : null;
    }, { key: await savedDraftKey(p, label(name, "v1")), length });
    const result = await found.jsonValue();
    assert.ok(result);
    return result;
  };
  const stored = (p: Page, key: string) => p.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "null")?.bytes ?? null, key);
  let target: Awaited<ReturnType<typeof record>>, other: Awaited<ReturnType<typeof record>>;
  let originalCatalogue: Buffer;
  await a4PreservingCleanup(async () => {
    await withProfile(async (open) => {
      for (const [name, length] of [[item, 5], [control, 3]] as const) {
        const p = await open(name, "v1");
        assert.equal(await restore(p).count(), 0);
        assert.equal(await card(p).locator("[data-sketch-item], .locks li").count(), 0);
        const drawing = card(p).getByRole("img");
        await card(p).getByRole("button", { name: "Line", exact: true }).click();
        await drawing.scrollIntoViewIfNeeded();
        const points = await drawing.evaluate((el) => {
          const svg = el as SVGSVGElement, { width, height } = svg.viewBox.baseVal;
          // The blank frame is centred at local (3, 2).
          return [[1, 1], [5, 3]].map(([x, y]) => {
            const pt = new DOMPoint(width / 2 + x! - 3, height / 2 + 2 - y!).matrixTransform(svg.getScreenCTM()!);
            return [Math.round(pt.x), Math.round(pt.y)] as const;
          });
        });
        await p.mouse.click(...points[0]!);
        await p.mouse.move(...points[1]!);
        const size = card(p).getByLabel("Size while drawing");
        await size.fill(String(length));
        await size.press("Enter");
        await card(p).locator(".solved").filter({ hasText: /^3 sizes to go/ }).waitFor();
        if (name === item) {
          target = await record(p, name, length);
          originalCatalogue = await catalogue(p);
        } else other = await record(p, name, length);
        await p.close();
      }
    });
    assert.ok(target! && other! && originalCatalogue!);
    const sketch: DrawnSketch = JSON.parse(target.value).drawn[0];
    assert.deepEqual(sketch.items, { l1: { line: ["p1", "p2"] } });
    assert.deepEqual(sketch.locks, { k1: { size: "l1", value: 5 } });
    assert.deepEqual(sketch.points.p1, [1, 1]);
    const [x, y] = sketch.points.p2!;
    assert.ok(Math.abs(Math.hypot(x - 1, y - 1) - 5) < 1e-6);
    const reapply = async (p: Page) => {
      assert.equal(await version(p).textContent(), label(item, "v1"));
      assert.equal(await card(p).locator("[data-sketch-item]").count(), 0);
      assert.equal(await stored(p, target.key), target.value);
      await restore(p).click();
      await checkLine(p, sketch);
      await p.locator(".timeline .step.draft").filter({ hasText: "1 unsaved change" }).waitFor();
    };

    await withProfile(async (open) => {
      const p = await open(item, "v1");
      await reapply(p);
      await p.route(saveUrl, (route) => route.abort("failed"), { times: 1 });
      const save = await details(p);
      const [blocked] = await Promise.all([
        p.waitForEvent("requestfailed", (r) => r.url() === saveUrl && r.method() === "POST"),
        save.click(),
      ]);
      assert.equal(blocked.postDataJSON().from.item, item);
      assert.equal(blocked.postDataJSON().from.version, "v1");
      assert.deepEqual(blocked.postDataJSON().drawn, [sketch]);
      await p.getByRole("region", { name: "Unconfirmed Save" }).getByRole("alert").filter({
        hasText: "Save unconfirmed. The app did not receive a readable Save reply. Your edits and Save details were kept. Saving again may create a duplicate version if the earlier Save went through.",
      }).waitFor();
      assert.ok(await save.isEnabled());
      assert.equal(await version(p).textContent(), label(item, "v1"));
      await checkLine(p, sketch);
      assert.equal(await stored(p, target.key), target.value);
      assert.equal(await stored(p, other.key), other.value);
      assert.deepEqual(writes, [saveUrl]);
      assert.deepEqual(inventory(), initial);
      assert.deepEqual(await catalogue(p), originalCatalogue);
      checkOriginals();
    });

    await withProfile(async (open) => {
      const p = await open(item, "v1");
      await p.evaluate(() => {
        const put = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function (...args: Parameters<IDBObjectStore["put"]>) {
          const request = Reflect.apply(put, this, args) as IDBRequest<IDBValidKey>;
          if (this.name === "drafts" && this.transaction.db.name === "ivaldi-rescue" && args[0]?.bytes !== null) this.transaction.abort();
          return request;
        };
      });
      await reapply(p);
      await p.getByText("Durable draft protection is unavailable in this browser.", { exact: true }).waitFor();
      assert.equal(await p.locator("[data-draft-checkpoint]").count(), 0);
      const save = await details(p);
      // The save that was never answered is still not certain after the relaunch, so it asks first.
      await p.getByRole("region", { name: "Unconfirmed Save" }).waitFor();
      const asked: string[] = [];
      p.once("dialog", (d) => { asked.push(d.message()); void d.accept(); });
      const [response] = await Promise.all([p.waitForResponse((r) => r.url() === saveUrl), save.click()]);
      assert.match(asked.join(), /duplicate version/);
      const answer = await response.json();
      assert.ok(response.ok() && answer.ok, answer.refusal);
      assert.deepEqual(response.request().postDataJSON().drawn, [sketch]);
      assert.deepEqual([answer.design.item, answer.design.version, answer.design.drawn], [item, "v2", [sketch]]);
      await p.locator(".sketch .saved").filter({ hasText: /Saved v2/ }).waitFor();
      await waitForDraftTombstone(p, target.key);
      assert.equal(await stored(p, other.key), other.value);
      const journal = recordOf(data, "Synthetic Recovery retry");
      assert.deepEqual(inventory(), [...initial, path.normalize(answer.saved), journal].sort());
      const entries = fs.readFileSync(path.join(data, journal), "utf8").trim().split("\n").map((line) => JSON.parse(line));
      assert.deepEqual(entries.map(({ kind, item, version }) => ({ kind, item, version })), [
        { kind: "design", item, version: "v1" },
        { kind: "design", item, version: "v2" },
        { kind: "check", item, version: "v2" },
      ]);
      assert.equal(entries[1].data.from.version, "v1");
      assert.deepEqual(entries[1].data.design, answer.design);
      assert.equal(entries[2].data.sha256, entries[1].data.sha256);
      assert.deepEqual(JSON.parse(fs.readFileSync(path.join(data, answer.saved), "utf8")), answer.design);
      checkOriginals();

      const old = await open(item, "v1");
      assert.equal(await restore(old).count(), 0);
      assert.equal(await card(old).locator("[data-sketch-item]").count(), 0);
      const fresh = await open(item, "v2");
      await checkLine(fresh, sketch);
      assert.equal(await restore(fresh).count(), 0);
      const rows = JSON.parse((await catalogue(fresh)).toString("utf8")) as ReturnType<typeof designs>;
      assert.deepEqual(rows.filter(({ design }) => design.item === item || design.item === control)
        .map(({ design }) => [design.item, design.version]).sort(), [[control, "v1"], [item, "v1"], [item, "v2"]]);
      assert.deepEqual(writes, [saveUrl, saveUrl]);
    });
  }, () => fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }));
});

test("a committed Save with a lost reply keeps its exact retry guard across a catalogue refresh", async () => {
  const job = "Save recovery refresh";
  const fixture = JSON.parse(fs.readFileSync(new URL("../../core/test/old-files/6-flanges.json", import.meta.url), "utf8")) as Design;
  const base = (item: string) => ({
    ...fixture, item, job, drawn: [{ ...fixture.drawn![0], w: "span" }, ...fixture.drawn!.slice(1)],
    sizes: [{ name: "span", value: 12 }],
  });
  const alpha = base("Alpha");
  const beta = base("Beta");
  const label = (item: string, version = "v1") => `${fixture.customer}: ${item} ${version} (saved)`;
  const changedLabel = label("Alpha") + " with replaced content";
  const dir = path.join(data, "designs");
  fs.mkdirSync(dir, { recursive: true });
  const originals = [alpha, beta].map((design) => {
    const file = path.join(dir, design.item + ".json");
    const bytes = Buffer.from(JSON.stringify(design) + "\n");
    fs.writeFileSync(file, bytes, { flag: "wx" });
    return { file, bytes };
  });
  const inventory = () => fs.readdirSync(data, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name)).sort()
    .map((file) => [path.relative(data, file), fs.readFileSync(file)] as const);
  const entries = () => {
    const text = fs.readFileSync(path.join(data, recordOf(data, "Synthetic fixture Save recovery refresh")), "utf8");
    assert.ok(text.endsWith("\n"));
    const lines = text.slice(0, -1).split("\n");
    return lines.map((line, index) => {
      const entry = JSON.parse(line);
      assert.equal(entry.job, `${fixture.customer} ${job}`);
      assert.equal(entry.prev, createHash("sha256").update(lines[index - 1] ?? "").digest("hex"));
      return [entry.kind, entry.item, entry.version];
    });
  };
  const sequence = (item: string) => [["design", item, "v1"], ["design", item, "v2"], ["check", item, "v2"]];
  const successor = (design: typeof alpha, value: number) => {
    const row = designs().find((entry) => entry.name === label(design.item, "v2"));
    assert.ok(row?.saved);
    assert.deepEqual(row.design, { ...design, version: "v2", sizes: [{ name: "span", value }] });
    assert.equal(fs.readFileSync(path.join(data, row.saved), "utf8"), JSON.stringify(row.design, null, 2) + "\n");
  };

  const p = await browser.newPage({ viewport: { width: 1440, height: 960 }, reducedMotion: "reduce" });
  p.setDefaultTimeout(8000);
  const writes = /\/api\/(save|create)(?:\?|$)/;
  const browserPosts: string[] = [];
  const serverPosts: string[] = [];
  let failWrite!: (error: Error) => void;
  const unexpected = new Promise<Error>((resolve) => { failWrite = resolve; });
  const recordServerPost = (req: http.IncomingMessage) => {
    if (req.method === "POST" && writes.test(req.url ?? "")) serverPosts.push(req.url!);
  };
  server.prependListener("request", recordServerPost);
  p.on("request", (req) => {
    if (req.method() === "POST" && writes.test(req.url())) browserPosts.push(new URL(req.url()).pathname);
  });
  let next: "Alpha" | "Beta" | undefined;
  let refresh = false;
  let routeError: Error | undefined;
  try {
    await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
    await p.route(writes, async (route) => {
      const req = route.request();
      try {
        assert.ok(next && req.method() === "POST" && new URL(req.url()).pathname === "/api/save", `Unexpected write: ${req.method()} ${req.url()}`);
        const item = next;
        next = undefined;
        const { from, sizes } = req.postDataJSON();
        assert.deepEqual(from, item === "Alpha" ? alpha : beta);
        assert.deepEqual(sizes, [{ name: "span", value: item === "Alpha" ? 13 : 15 }]);
        if (item === "Beta") {
          await route.continue();
          return;
        }
        const reply = await route.fetch({ maxRetries: 0, maxRedirects: 0 });
        try {
          assert.equal(reply.status(), 200);
          successor(alpha, 13);
          assert.deepEqual(entries(), sequence("Alpha"));
        } finally { await reply.dispose(); }
        await route.abort("failed");
      } catch (error) {
        routeError = error as Error;
        failWrite(routeError);
        await route.abort("failed");
      }
    });
    await p.route("**/api/designs", async (route) => {
      if (!refresh) return route.continue();
      refresh = false;
      const reply = await route.fetch();
      try {
        const rows = await reply.json() as ReturnType<typeof designs>;
        const original = rows.find((row) => row.name === label("Alpha"));
        assert.equal(original?.saved, "designs/Alpha.json");
        // Add a same-path replacement to the real refreshed rows for the isolation check in this session.
        await route.fulfill({ response: reply, json: [...rows, {
          ...original, name: changedLabel, design: { ...alpha, sizes: [{ name: "span", value: 14 }] },
        }] });
      } catch (error) {
        routeError = error as Error;
        failWrite(routeError);
        await route.abort("failed");
      } finally { await reply.dispose(); }
    });

    const select = p.getByLabel("Design", { exact: true });
    const span = p.getByLabel("Value of span", { exact: true });
    const warning = p.getByRole("region", { name: "Unconfirmed Save" });
    const restore = p.getByRole("button", { name: "Restore", exact: true });
    const save = p.getByRole("button", { name: "Save as next version", exact: true });
    const reason = p.getByLabel("Why");
    const choose = async (name: string) => {
      await select.selectOption({ label: name });
      await p.getByRole("tab", { name: /^Parameters/ }).press("Enter");
    };
    const geometry = async (value: number) => {
      await p.locator(`.timeline [data-step="Base"][data-state="built"][title*="${value} x 6"]`).waitFor();
      assert.equal(await span.inputValue(), String(value));
    };
    const checkpoint = async (key: string) => p.evaluate(async (key) => {
      const slot = key.slice("ivaldi.rescue.".length);
      const at = <T>(req: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const db = await at(indexedDB.open("ivaldi-rescue", 1));
      try {
        const idb = await at(db.transaction("drafts").objectStore("drafts").get(slot));
        return { idb, mirror: JSON.parse(localStorage.getItem(key) ?? "null") };
      } finally { db.close(); }
    }, key);

    await p.goto(url);
    await choose(label("Alpha"));
    const alphaKey = await savedDraftKey(p, label("Alpha"));
    const checkDraft = async (value: number) => {
      await geometry(value);
      await p.locator("[data-draft-checkpoint]").waitFor();
      const { idb, mirror } = await checkpoint(alphaKey);
      assert.deepEqual(idb, mirror);
      assert.equal(idb.slot, alphaKey.slice("ivaldi.rescue.".length));
      assert.deepEqual(JSON.parse(idb.bytes), { draft: {}, drawn: null, sizes: [{ name: "span", value }] });
      return idb;
    };
    const edit = async (value: number) => {
      await span.fill(String(value));
      await span.press("Tab");
      await geometry(value);
      await p.locator("[data-draft-checkpoint]").waitFor();
    };
    const fill = async (why: string) => {
      await p.getByLabel("Your name").fill("Recovery QA");
      await reason.fill(why);
    };

    await edit(13);
    const alphaDraft = await checkDraft(13);
    await fill("Alpha committed before reply was dropped");
    next = "Alpha";
    await Promise.all([p.waitForEvent("requestfailed", (req) => writes.test(req.url())), save.click()]);
    assert.ifError(routeError);
    const submitted = warning.getByText(`Submitted for ${fixture.customer} / ${job} / Alpha.`, { exact: true });
    await submitted.waitFor();
    const warningText = await warning.innerText();
    assert.match(warningText, /Saving again may create a duplicate version/);
    assert.deepEqual(await checkDraft(13), alphaDraft);

    const leaving = p.waitForEvent("dialog").then(async (dialog) => {
      await dialog.accept();
      assert.match(dialog.message(), /^Leave without saving\?/);
    });
    await Promise.all([leaving, choose(label("Beta"))]);
    await geometry(12);
    assert.equal(await warning.count(), 0);
    await edit(15);
    await fill("Ordinary acknowledged Beta Save");
    refresh = true;
    next = "Beta";
    const [reply, catalogue] = await Promise.all([
      p.waitForResponse((response) => new URL(response.url()).pathname === "/api/save"),
      p.waitForResponse((response) => new URL(response.url()).pathname === "/api/designs"),
      save.click(),
    ]);
    assert.equal(reply.status(), 200);
    assert.equal(catalogue.status(), 200);
    await select.locator("option:checked").filter({ hasText: label("Beta", "v2") }).waitFor({ state: "attached" });
    successor(beta, 15);
    assert.deepEqual(entries(), [...sequence("Alpha"), ...sequence("Beta")]);
    assert.equal(await warning.count(), 0);
    const afterBeta = inventory();

    await choose(label("Alpha", "v2"));
    await geometry(13);
    assert.equal(await warning.count(), 0);
    assert.equal(await restore.count(), 0);
    await choose(changedLabel);
    await geometry(14);
    assert.equal(await warning.count(), 0);
    assert.equal(await restore.count(), 0);

    await choose(label("Alpha"));
    await geometry(12);
    await restore.click();
    assert.equal((await checkDraft(13)).bytes, alphaDraft.bytes);
    const restoredCheckpoint = await checkpoint(alphaKey);
    await fill("Retry only as far as the confirmation");
    assert.ok(await save.isEnabled());

    // Both allowed writes have been consumed. The route aborts any further write and the race fails on the attempt.
    assert.equal(next, undefined);
    const cancelled = p.waitForEvent("dialog").then(async (dialog) => {
      const result = { type: dialog.type(), message: dialog.message() };
      await dialog.dismiss();
      return result;
    });
    const [confirmation] = await Promise.race([
      Promise.all([cancelled, save.click()]),
      unexpected.then((error) => { throw error; }),
    ]);
    assert.deepEqual(confirmation, {
      type: "confirm",
      message: "Saving again may create a duplicate version if the earlier Save went through. Save again?",
    });
    assert.equal(await warning.innerText(), warningText);
    assert.equal(await reason.inputValue(), "Retry only as far as the confirmation");
    assert.ok(await save.isEnabled());
    await checkDraft(13);
    assert.deepEqual(await checkpoint(alphaKey), restoredCheckpoint);
    assert.ifError(routeError);
    assert.deepEqual(browserPosts, ["/api/save", "/api/save"]);
    assert.deepEqual(serverPosts, ["/api/save", "/api/save"]);
    assert.deepEqual(inventory(), afterBeta);
    for (const { file, bytes } of originals) assert.deepEqual(fs.readFileSync(file), bytes);
  } finally {
    server.off("request", recordServerPost);
    await p.close();
  }
});


test("A4 saving restored v1 preserves the same design's independent v2 draft", async () => {
  const item = "Sibling draft";
  const fixture: Design = { schema: SCHEMA, customer: "Synthetic", job: "Sibling recovery", item, version: "v1", qty: 1,
    template: "blank@1", params: {}, overrides: [], drawn: [
      { kind: "sketch", name: "Profile", plane: "top", at: [0, 0, 0], points: {}, items: {} },
    ] };
  const dir = path.join(data, "designs");
  fs.mkdirSync(dir, { recursive: true });
  const v1File = path.join(dir, "Sibling draft.json"), v1Bytes = Buffer.from(JSON.stringify(fixture));
  fs.writeFileSync(v1File, v1Bytes);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-sibling-draft-profile-"));
  const writes: string[] = [];
  const saveUrl = new URL("api/save", url).href;
  const label = (version: string) => `Synthetic: ${item} ${version} (saved)`;
  const card = (p: Page) => p.locator('[data-source-sketch="Profile"]');
  const picker = (p: Page) => p.getByLabel("Design", { exact: true });
  const active = (p: Page) => picker(p).locator("option:checked").textContent();
  const prompt = (p: Page) => p.getByRole("button", { name: "Restore", exact: true });
  const inventory = () => fs.readdirSync(data, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
    .map((entry) => path.relative(data, path.join(entry.parentPath, entry.name))).sort();
  const withProfile = async (work: (open: (version: "v1" | "v2" | "v3") => Promise<Page>) => Promise<void>) => {
    const ctx = await chromium.launchPersistentContext(profile, {
      viewport: { width: 1400, height: 900 }, reducedMotion: "reduce",
      args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
    });
    ctx.setDefaultTimeout(8000);
    ctx.on("request", (r) => { if (/\/api\/(save|create)$/.test(r.url())) writes.push(r.url()); });
    try {
      await work(async (version) => {
        const p = await ctx.newPage();
        await p.goto(url);
        await picker(p).selectOption({ label: label(version) });
        await p.getByRole("tab", { name: /^Sketch/ }).click();
        await card(p).getByRole("img").waitFor();
        assert.equal(await active(p), label(version));
        return p;
      });
    } finally { await ctx.close(); }
  };
  const typeLine = async (p: Page, length: number, snap: boolean) => {
    const s = card(p), drawing = s.getByRole("img");
    const tool = s.getByRole("button", { name: "Line", exact: true });
    if (await tool.getAttribute("aria-pressed") !== "true") await tool.click();
    await drawing.scrollIntoViewIfNeeded();
    if (snap) {
      const start = drawing.locator('[data-point="p1"]');
      await start.click();
      const pointer = await start.evaluate((el) => {
        const point = el as SVGCircleElement;
        const pt = new DOMPoint(point.cx.baseVal.value + 2, point.cy.baseVal.value - 2).matrixTransform(point.getScreenCTM()!);
        return [Math.round(pt.x), Math.round(pt.y)] as const;
      });
      await p.mouse.move(...pointer);
    } else {
      const [start, pointer] = await drawing.evaluate((el) => {
        const svg = el as SVGSVGElement, { width, height } = svg.viewBox.baseVal;
        // The blank frame has its midpoint at local (3, 2).
        return [[1, 1], [5, 3]].map(([x, y]) => {
          const pt = new DOMPoint(width / 2 + x! - 3, height / 2 + 2 - y!).matrixTransform(svg.getScreenCTM()!);
          return [Math.round(pt.x), Math.round(pt.y)] as const;
        });
      });
      await p.mouse.click(...start!);
      await p.mouse.move(...pointer!);
    }
    const size = s.getByLabel("Size while drawing");
    await size.fill(String(length));
    await size.press("Enter");
    await s.locator(".solved").filter({ hasText: snap ? /^4 sizes to go/ : /^3 sizes to go/ }).waitFor();
  };
  const record = async (p: Page, version: string, id: string, length: number) => {
    const handle = await p.waitForFunction(({ key, id, length }) => {
      const value = JSON.parse(localStorage.getItem(key) ?? "null")?.bytes as string | null;
      return key && value && JSON.parse(value).drawn?.[0]?.locks?.[id]?.value === length ? { key, value } : null;
    }, { key: await savedDraftKey(p, label(version)), id, length });
    const result = await handle.jsonValue();
    assert.ok(result);
    return { ...result, sketch: JSON.parse(result.value).drawn[0] as DrawnSketch };
  };
  const stored = (p: Page, key: string) => p.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "null")?.bytes ?? null, key);
  const checkSketch = async (p: Page, sketch: DrawnSketch) => {
    const s = card(p);
    for (const [id, lock] of Object.entries(sketch.locks ?? {})) {
      await s.getByRole("button", { name: `Remove lock ${id}` }).waitFor();
      await s.getByRole("list", { name: "Locks" }).getByText(`${lock.size} is ${lock.value}`, { exact: true }).waitFor();
    }
    assert.equal(await s.locator(".locks li").count(), Object.keys(sketch.locks ?? {}).length);
    assert.deepEqual(await s.locator("[data-sketch-item]").evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("data-sketch-item")).sort()), Object.keys(sketch.items).sort());
    const actual = await s.locator("[data-point]").evaluateAll((nodes) => Object.fromEntries(nodes.map((pt) =>
      [pt.getAttribute("data-point"), [Number(pt.getAttribute("data-x")), Number(pt.getAttribute("data-y"))]])));
    assert.deepEqual(actual, Object.fromEntries(Object.entries(sketch.points).map(([id, pt]) =>
      [id, pt.map((n) => Math.round(n * 1e4) / 1e4)])));
  };
  const save = async (p: Page) => {
    await p.getByLabel("Your name").fill("Test operator");
    await p.getByLabel("Why").fill("Save from the selected source revision");
    const [response] = await Promise.all([
      p.waitForResponse((r) => r.url() === saveUrl),
      p.getByRole("button", { name: "Save as next version", exact: true }).click(),
    ]);
    const answer = await response.json();
    assert.ok(response.ok() && answer.ok, answer.refusal);
    await p.locator(".sketch .saved").filter({ hasText: `Saved ${answer.design.version}` }).waitFor();
    return { answer, sent: response.request().postDataJSON() };
  };
  let old: Awaited<ReturnType<typeof record>>, newer: Awaited<ReturnType<typeof record>>;
  let v2File: string, v2Bytes: Buffer, v2Sketch: DrawnSketch;
  let journal: string, beforeSave: string[], journalBefore: Buffer;
  let journalAfter: Buffer, successor: string;
  try {
    await withProfile(async (open) => {
      const setup = await open("v1");
      await typeLine(setup, 7, false);
      const { answer } = await save(setup);
      assert.equal(answer.design.version, "v2");
      v2Sketch = answer.design.drawn[0];
      v2File = path.join(data, answer.saved);
      v2Bytes = fs.readFileSync(v2File);
      await setup.close();
      beforeSave = inventory();
      journal = recordOf(data, "Synthetic Sibling recovery");
      journalBefore = fs.readFileSync(path.join(data, journal));
      const sibling = await open("v2");
      await checkSketch(sibling, v2Sketch);
      await typeLine(sibling, 3, true);
      newer = await record(sibling, "v2", "k2", 3);
      assert.deepEqual(newer.sketch.items, { l1: { line: ["p1", "p2"] }, l2: { line: ["p1", "p3"] } });
      assert.deepEqual(newer.sketch.locks, { k1: { size: "l1", value: 7 }, k2: { size: "l2", value: 3 } });
      await sibling.close();
      const source = await open("v1");
      assert.equal(await card(source).locator("[data-sketch-item]").count(), 0);
      await typeLine(source, 5, false);
      old = await record(source, "v1", "k1", 5);
      assert.deepEqual(old.sketch.items, { l1: { line: ["p1", "p2"] } });
      assert.deepEqual(old.sketch.locks, { k1: { size: "l1", value: 5 } });
      assert.notEqual(old.key, newer.key);
    });
    assert.deepEqual(writes, [saveUrl]);
    await withProfile(async (open) => {
      const source = await open("v1");
      assert.equal(await stored(source, old.key), old.value);
      assert.equal(await stored(source, newer.key), newer.value);
      await prompt(source).click();
      await checkSketch(source, old.sketch);
      assert.equal(await active(source), label("v1"));
      const { answer, sent } = await save(source);
      assert.deepEqual([sent.from.item, sent.from.version, sent.drawn], [item, "v1", [old.sketch]]);
      assert.deepEqual([answer.from, answer.intervening, answer.design.version, answer.design.drawn],
        ["v1", "v2", "v3", [old.sketch]]);
      await source.locator(".sketch .saved").filter({ hasText: /This version is based on v1\. Changes from v2 were not merged\./ }).waitFor();
      await waitForDraftTombstone(source, old.key);
      assert.equal(await stored(source, newer.key), newer.value);
      successor = path.normalize(answer.saved);
      assert.deepEqual(inventory(), [...beforeSave, successor].sort());
      assert.deepEqual(fs.readFileSync(v1File), v1Bytes);
      assert.deepEqual(fs.readFileSync(v2File), v2Bytes);
      journalAfter = fs.readFileSync(path.join(data, journal));
      assert.deepEqual(journalAfter.subarray(0, journalBefore.length), journalBefore);
      const added = journalAfter.subarray(journalBefore.length).toString("utf8").trim().split("\n").map((line) => JSON.parse(line));
      assert.deepEqual(added.map(({ kind, item, version }) => [kind, item, version]), [["design", item, "v3"], ["check", item, "v3"]]);
      // Verify the saved JSON protocol independently of the server journal implementation.
      const sortedJSON = (value: unknown): string => {
        if (Array.isArray(value)) return "[" + value.map(sortedJSON).join(",") + "]";
        if (value !== null && typeof value === "object") {
          return "{" + Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
            .map(([key, field]) => JSON.stringify(key) + ":" + sortedJSON(field)).join(",") + "}";
        }
        return JSON.stringify(value);
      };
      const savedHash = (bytes: Buffer) => createHash("sha256").update(sortedJSON(JSON.parse(bytes.toString("utf8")))).digest("hex");
      assert.deepEqual(added[0].data.from, { version: "v1", sha256: savedHash(v1Bytes) });
      assert.notEqual(added[0].data.from.sha256, savedHash(v2Bytes));
      assert.deepEqual(added[0].data.design, answer.design);
      const v3Bytes = fs.readFileSync(path.join(data, answer.saved));
      assert.deepEqual(JSON.parse(v3Bytes.toString("utf8")), answer.design);
      assert.equal(added[0].data.sha256, savedHash(v3Bytes));
    });
    await withProfile(async (open) => {
      const sibling = await open("v2");
      await checkSketch(sibling, v2Sketch);
      assert.equal(await stored(sibling, newer.key), newer.value);
      await prompt(sibling).click();
      await checkSketch(sibling, newer.sketch);
      await sibling.locator(".timeline .step.draft").filter({ hasText: "1 unsaved change" }).waitFor();
      assert.equal(await active(sibling), label("v2"));
      assert.equal(await stored(sibling, old.key), null);
      const catalogue = await sibling.request.get(new URL("api/designs", url).href);
      assert.ok(catalogue.ok());
      const entries = (await catalogue.json() as ReturnType<typeof designs>).filter(({ design }) => design.item === item);
      assert.deepEqual(entries.map(({ design }) => design.version).sort(), ["v1", "v2", "v3"]);
      assert.deepEqual(writes, [saveUrl, saveUrl]);
      assert.deepEqual(inventory(), [...beforeSave, successor].sort());
      assert.deepEqual(fs.readFileSync(path.join(data, journal)), journalAfter);
      assert.deepEqual(fs.readFileSync(v1File), v1Bytes);
      assert.deepEqual(fs.readFileSync(v2File), v2Bytes);
    });
  } finally { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); }
});

// WORKLIST D1: sketch on a face of a part. "Pick a face", then a click on the coffee table's walnut top in the 3D view:
// the plane, the corner and the thickness fill themselves, the panel says which face of which part, and the plate made
// sits on that face, as saved in the design file. Escape stops picking and changes nothing.
test("Pick a face: a click on the table's top fills the plane and corner, and the plate made sits on the top", async () => {
  const p = await open();
  const top = buildModel(designs()[COFFEE]!.design).parts.find((x) => x.role === "top.slab") as Exclude<Part, { shape: "item" }>;
  const [x0, , y0, , , z1] = worldBox(top);
  await p.locator("[data-draw-plate]").click();
  await p.locator(".sketch-view").waitFor();
  await type(p, "Name", "Lamp Plate");
  const pick = p.locator(".sketch").getByRole("button", { name: "Pick a face" });
  // Escape stops picking; nothing changes.
  await pick.click();
  await p.locator(".sketch [data-picking]").waitFor();
  assert.equal(await pick.getAttribute("aria-pressed"), "true");
  await p.keyboard.press("Escape");
  await p.locator(".sketch [data-picking]").waitFor({ state: "detached" });
  assert.equal(await p.getByLabel("Corner Z", { exact: true }).inputValue(), "0");
  // Seen from above, the middle of the view is the walnut top.
  await pick.click();
  await p.locator(".views .named").getByRole("button", { name: "Top", exact: true }).click();
  const box = (await p.getByRole("img", { name: /3D view/ }).boundingBox())!;
  await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await p.locator(".sketch [data-on-face]").getByText(`On the top of ${top.name}`).waitFor();
  await p.locator(".sketch [data-picking]").waitFor({ state: "detached" });
  // The sketch stays open on the plate (a click while picking is not a part pick).
  assert.equal(await p.getByLabel("Name", { exact: true }).inputValue(), "Lamp Plate");
  assert.equal(await p.getByRole("group", { name: "Sketch plane" }).getByRole("button", { name: "Top" }).getAttribute("aria-pressed"), "true");
  assert.deepEqual([await p.getByLabel("Corner X", { exact: true }).inputValue(), await p.getByLabel("Corner Y", { exact: true }).inputValue(), await p.getByLabel("Corner Z", { exact: true }).inputValue()],
    [fraction(x0), fraction(y0), fraction(z1)]);
  assert.ok(await p.getByLabel("Thickness toward you").isChecked(), "the thickness goes up, out of the top");
  // Made a part and saved: the plate's underside is the top's top, its corner the top's corner.
  await p.getByRole("button", { name: "Make it a part" }).click();
  await p.locator(".timeline .step.drawn").getByText("Plate: Lamp Plate").waitFor();
  await p.getByLabel("Your name").fill("Claude test");
  await p.getByLabel("Why").fill("a plate on the top, picked");
  // The coffee table is a house template: it is saved for the customer it is for, as their v1 (QA BUG-10).
  const forWhom = p.getByRole("group", { name: "Who it is for" });
  await forWhom.getByLabel("Customer", { exact: true }).fill("Shop Test");
  await forWhom.getByLabel("Job", { exact: true }).fill("Picked faces");
  await p.getByRole("button", { name: "Save as v1" }).click();
  await p.locator(".sketch .saved").waitFor();
  const saved = designs().find((d) => d.saved && d.design.drawn?.some((x) => x.name === "Lamp Plate"));
  assert.ok(saved, "saved with the plate");
  const plate = buildModel(saved.design).parts.find((x) => x.where === "Lamp Plate") as Exclude<Part, { shape: "item" }>;
  const b = worldBox(plate);
  assert.ok(Math.abs(b[4] - z1) < 1e-9, `the plate's underside ${b[4]} is on the top at ${z1}`);
  assert.ok(Math.abs(b[0] - x0) < 1e-9 && Math.abs(b[2] - y0) < 1e-9, "its corner is the top's corner");
  assert.deepEqual(errors, []);
  await p.close();
});

// WORKLIST D1: a face that is not square to the room (a mitred end) is refused in the panel, in plain words; nothing changes.
test("Pick a face: a mitred end is refused in plain words, and the plate stays where it was", async () => {
  const p = await open();
  const f = path.join(data, "Mitre face.json");
  fs.writeFileSync(f, JSON.stringify({ schema: SCHEMA, customer: "Test", job: "Faces", item: "Mitre", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [],
    drawn: [{ kind: "member", name: "Tab", stock: "strap 1/8x1.5", from: [0, 0.75, 0.0625], to: [4, 0.75, 0.0625], ends: ["square", "45 long left"] }] }));
  await p.locator("input[type=file]").setInputFiles(f);
  await p.waitForFunction(() => document.querySelector(".meta")?.textContent?.startsWith("1 parts"));
  await p.locator("[data-draw-plate]").click();
  await p.locator(".sketch-view").waitFor();
  const corner = async () => Promise.all(["X", "Y", "Z"].map((a) => p.getByLabel(`Corner ${a}`, { exact: true }).inputValue()));
  // The plate being drawn shows as a ghost and the view frames it with the piece (QA UX-01): a small plate at the strap's
  // start keeps the strap's mitred end in the middle of the view from the right.
  for (const [label, v] of [["Corner X", "0"], ["Corner Y", "0"], ["Corner Z", "0"], ["Width", "1"], ["Height", "1/8"]] as const) await type(p, label, v);
  const was = await corner();
  await p.locator(".sketch").getByRole("button", { name: "Pick a face" }).click();
  // From the right, the middle of the view is the strap's mitred end (solid steel, where a tube's end is open), leaning 45 degrees.
  await p.locator(".views .named").getByRole("button", { name: "Right", exact: true }).click();
  const box = (await p.getByRole("img", { name: /3D view/ }).boundingBox())!;
  await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await p.locator(".sketch .refusal").getByText(/^That face of Tab 4 LP leans 45 degrees off square; for now a sketch goes only on a face square to the room/).waitFor();
  assert.deepEqual(await corner(), was, "the corner is as it was");
  assert.equal(await p.getByRole("group", { name: "Sketch plane" }).getByRole("button", { name: "Front" }).getAttribute("aria-pressed"), "true");
  assert.equal(await p.locator(".sketch [data-on-face]").count(), 0);
  // The refusal stays with the plate through a trip to another tab (D1 review R6).
  await p.locator("nav.tabs").getByRole("tab", { name: /^Parts/ }).click();
  await p.locator("nav.tabs").getByRole("tab", { name: /^Sketch/ }).click();
  await p.locator(".sketch .refusal").getByText(/^That face of Tab 4 LP leans 45 degrees off square/).waitFor({ timeout: 5000 });
  assert.deepEqual(errors, []);
  await p.close();
});

// WORKLIST D1 review (13 Dec 2026), R1 to R8: picking a face, found wanting in a probe of the merged work.
const coffeeTop = () => buildModel(designs()[COFFEE]!.design).parts.find((x) => x.role === "top.slab") as Exclude<Part, { shape: "item" }>;
const corner = (p: Page) => Promise.all(["X", "Y", "Z"].map((a) => p.getByLabel(`Corner ${a}`, { exact: true }).inputValue()));
/** The middle of the 3D view, seen from above. */
async function middleFromTop(p: Page): Promise<[number, number]> {
  await p.locator(".views .named").getByRole("button", { name: "Top", exact: true }).click();
  const box = (await p.getByRole("img", { name: /3D view/ }).boundingBox())!;
  return [box.x + box.width / 2, box.y + box.height / 2];
}
/** Pick a face: the button, then a click in the middle of the view from above. */
async function pickFromTop(p: Page) {
  await p.locator(".sketch").getByRole("button", { name: "Pick a face" }).click();
  await p.mouse.click(...await middleFromTop(p));
}
/** Open a design file of one drawn member, and a plate's sketch beside it, small and inside the member's plan. */
async function oneMember(p: Page, file: string, member: object, plateAt: [string, string, string]) {
  const f = path.join(data, file);
  fs.writeFileSync(f, JSON.stringify({ schema: SCHEMA, customer: "Test", job: "Faces", item: file.replace(/\.json$/, ""), version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [{ kind: "member", ...member }] }));
  await p.locator("input[type=file]").setInputFiles(f);
  await p.waitForFunction(() => document.querySelector(".meta")?.textContent?.startsWith("1 parts"));
  await p.locator("[data-draw-plate]").click();
  await p.locator(".sketch-view").waitFor();
  for (const [label, v] of [["Corner X", plateAt[0]], ["Corner Y", plateAt[1]], ["Corner Z", plateAt[2]], ["Width", "1"], ["Height", "1"]] as const) await type(p, label, v);
}

test("D1 review R6: the words saying which face the plate is on outlast a trip to another tab", async () => {
  const p = await open();
  const top = coffeeTop(), z1 = worldBox(top)[5];
  await p.locator("[data-draw-plate]").click();
  await p.locator(".sketch-view").waitFor();
  await pickFromTop(p);
  const words = p.locator(".sketch [data-on-face]");
  await words.getByText(`On the top of ${top.name}`).waitFor();
  await p.locator("nav.tabs").getByRole("tab", { name: /^Parameters/ }).click();
  await p.locator("nav.tabs").getByRole("tab", { name: /^Sketch/ }).click();
  await p.locator(".sketch-view").waitFor();
  assert.equal((await corner(p))[2], fraction(z1), "the plate is still on the top");
  assert.equal(await words.count(), 1, "and the panel still says so");
  assert.equal(await words.textContent(), `On the top of ${top.name}`);
  assert.deepEqual(errors, []);
  await p.close();
});

test("D1 review R3: picking stops when New from scratch covers the sketch or another plate's sketch opens; it never carries over", async () => {
  const p = await open();
  const pick = p.locator(".sketch").getByRole("button", { name: "Pick a face" });
  const picking = async (what: string) => {
    assert.equal(await pick.getAttribute("aria-pressed"), "false", `${what}: Pick a face is not on`);
    assert.equal(await p.locator(".sketch [data-picking]").count(), 0, `${what}: no picking hint`);
  };
  // A plate made, to open later from the timeline.
  await p.locator("[data-draw-plate]").click();
  await type(p, "Name", "Shelf Plate");
  await p.getByRole("button", { name: "Make it a part" }).click();
  await p.locator(".timeline .step.drawn").getByText("Plate: Shelf Plate").waitFor();
  // (a) Picking, then another plate's sketch opened from the timeline: picking is not on for that plate.
  await p.locator("[data-draw-plate]").click();
  await p.locator(".sketch-view").waitFor();
  await pick.click();
  await p.locator(".timeline .step.drawn").getByText("Plate: Shelf Plate").click();
  await p.locator(".sketch-head b").getByText("Editing Shelf Plate").waitFor();
  await picking("on the other plate");
  // (b) Picking, then New from scratch: a click in the view while the sketch is covered does not move the plate.
  const was = await corner(p);
  await pick.click();
  await p.locator("[data-new-scratch]").click();
  await p.mouse.click(...await middleFromTop(p));
  await p.locator("nav.tabs").getByRole("tab", { name: /^Sketch/ }).click();
  await p.getByRole("form", { name: "New design from scratch" }).getByRole("button", { name: "Cancel" }).click();
  await p.locator(".sketch-view").waitFor();
  assert.deepEqual(await corner(p), was, "the plate did not move while its sketch was covered");
  assert.equal(await p.locator(".sketch [data-on-face]").count(), 0);
  await picking("after New from scratch was cancelled");
  // (c) Picking, then a new design from scratch started: its first plate opens with picking off.
  await pick.click();
  await p.locator("[data-new-scratch]").click();
  const form = p.getByRole("form", { name: "New design from scratch" });
  await form.getByLabel("Customer").fill("Shop Stock");
  await form.getByLabel("Job").fill("Picking");
  await form.getByLabel("Item").fill("Carried Over");
  // Shelf Plate is not saved: leaving the design is asked first.
  p.once("dialog", (d) => void d.accept());
  await form.getByRole("button", { name: "Start drawing" }).click();
  await p.locator(".sketch-head b").getByText("New plate").waitFor();
  await picking("in the new design");
  assert.deepEqual(errors, []);
  await p.close();
});

test("D1 review R1: editing a plate that sits on a face, a pick through the plate's own saved copy goes to the face under it", async () => {
  const p = await open();
  const top = coffeeTop(), z1 = worldBox(top)[5];
  await p.locator("[data-draw-plate]").click();
  await p.locator(".sketch-view").waitFor();
  await type(p, "Name", "Lamp Plate");
  await type(p, "Width", "30");
  await type(p, "Height", "20");
  await pickFromTop(p);
  await p.locator(".sketch [data-on-face]").getByText(`On the top of ${top.name}`).waitFor();
  assert.equal((await corner(p))[2], fraction(z1));
  await p.getByRole("button", { name: "Make it a part" }).click();
  await p.locator(".timeline .step.drawn").getByText("Plate: Lamp Plate").click();
  await p.locator(".sketch-head b").getByText("Editing Lamp Plate").waitFor();
  // The middle of the view from above is now the plate as made; the pick goes through it to the top.
  await pickFromTop(p);
  await p.locator(".sketch [data-on-face]").waitFor();
  assert.equal(await p.locator(".sketch [data-on-face]").textContent(), `On the top of ${top.name}`);
  assert.equal((await corner(p))[2], fraction(z1), "on the top, not one thickness up on its own copy");
  assert.deepEqual(errors, []);
  await p.close();
});

test("D1 review R2: a diagonal brace's top does not reach its box's corner, so the plate goes where the face was clicked, on the brace", async () => {
  const p = await open();
  // The brace runs corner to corner of a 20 x 20 square: its top is level, but the corner of its box is off it.
  await oneMember(p, "Diagonal brace.json", { name: "Brace", stock: "tube 2x2 11ga", from: [0, 20, 0], to: [20, 0, 0] }, ["8", "8", "5"]);
  await pickFromTop(p);
  const words = p.locator(".sketch [data-on-face]");
  await words.waitFor();
  assert.match((await words.textContent())!, /^On the top of Brace.*, its corner where you clicked/);
  const [x, y, z] = (await corner(p)).map((t) => parseInches(t));
  assert.equal(z, 1, "on the brace's top");
  // The middle of the view is the brace's middle, 10, 10: not the box's corner, -0.7071.
  assert.ok(Math.abs(x! - 10) < 1 && Math.abs(y! - 10) < 1, `the plate's corner ${x}, ${y} is where the brace was clicked`);
  assert.ok(Math.abs(x! + y! - 20) < Math.SQRT2, "and that is on the brace");
  assert.deepEqual(errors, []);
  await p.close();
});

test("D1 review R5: a plate wider than a channel's inside is said to run into the channel, and the words go once it fits", async () => {
  const p = await open();
  await oneMember(p, "Channel.json", { name: "Channel", stock: "channel 2x1x1/8", from: [0, 1, 0.5], to: [12, 1, 0.5] }, ["4", "1/2", "3"]);
  await pickFromTop(p);
  await p.locator(".sketch [data-on-face]").waitFor();
  assert.deepEqual(await corner(p), ["0", "1/8", "1/8"], "on the web's inside, its corner where the web starts");
  const into = p.locator(".sketch [data-runs-into]");
  assert.equal(await into.count(), 0, "1 x 1 fits between the flanges");
  await type(p, "Height", "4");
  await into.waitFor({ timeout: 5000 });
  assert.match((await into.textContent())!, /runs into Channel/);
  await type(p, "Height", "1-1/2");
  await into.waitFor({ state: "detached", timeout: 5000 });
  assert.deepEqual(errors, []);
  await p.close();
});

test("D1 review R4: a double-click on a face puts the plate there, and the second click does not leave the sketch", async () => {
  const p = await open();
  const top = coffeeTop();
  await p.locator("[data-draw-plate]").click();
  await p.locator(".sketch-view").waitFor();
  await p.locator(".sketch").getByRole("button", { name: "Pick a face" }).click();
  const at = await middleFromTop(p);
  await p.mouse.click(...at);
  await p.waitForTimeout(150);
  await p.mouse.click(...at);
  await p.waitForTimeout(150);
  assert.equal(await p.locator(".sketch-view").count(), 1, "the sketch is still open");
  assert.match((await p.locator("nav.tabs button.on").textContent())!, /^Sketch/);
  assert.equal(await p.locator(".sketch [data-on-face]").textContent(), `On the top of ${top.name}`);
  assert.deepEqual(errors, []);
  await p.close();
});

test("D1 review R7: a face picked clears what was typed in the corner boxes and their refusals, and a pattern's refusal", async () => {
  const p = await open();
  const top = coffeeTop(), [x0, , y0, , , z1] = worldBox(top);
  await p.locator("[data-draw-plate]").click();
  await p.locator(".sketch-view").waitFor();
  const make = p.getByRole("button", { name: "Make it a part" });
  // A pattern that cannot be made (a row of no holes), refused.
  await p.getByRole("button", { name: "Add a hole" }).click();
  const pattern = p.getByRole("group", { name: "Hole pattern" });
  await pattern.getByLabel("Pattern").selectOption("across");
  await pattern.getByLabel("How many").fill("0");
  await pattern.getByRole("button", { name: "Make the pattern" }).click();
  await p.locator(".sketch .refusal").getByText(/a row is a whole number of holes/).waitFor();
  // A corner that is not inches, refused and held; another typed and not read yet.
  await type(p, "Corner X", "abc");
  await p.locator(".sketch .refusal").getByText(/Corner X: "abc" is not inches/).waitFor();
  assert.ok(await make.isDisabled());
  await p.getByLabel("Corner Y", { exact: true }).fill("7");
  await pickFromTop(p);
  await p.locator(".sketch [data-on-face]").getByText(`On the top of ${top.name}`).waitFor();
  assert.deepEqual(await corner(p), [fraction(x0), fraction(y0), fraction(z1)], "the boxes show the face's corner");
  assert.equal(await p.locator(".sketch .refusal").count(), 0, "no refusal is left");
  assert.equal(await p.getByLabel("Corner X", { exact: true }).getAttribute("aria-invalid"), null);
  assert.ok(!(await make.isDisabled()), "Make it a part is free");
  assert.deepEqual(errors, []);
  await p.close();
});

test("D1 review R8: Escape stops picking a face also with the cursor in a size box", async () => {
  const p = await open();
  await p.locator("[data-draw-plate]").click();
  await p.locator(".sketch-view").waitFor();
  const pick = p.locator(".sketch").getByRole("button", { name: "Pick a face" });
  await pick.click();
  await p.locator(".sketch [data-picking]").waitFor();
  await p.getByLabel("Width", { exact: true }).click();
  await p.getByLabel("Width", { exact: true }).press("Escape");
  await p.locator(".sketch [data-picking]").waitFor({ state: "detached", timeout: 5000 });
  assert.equal(await pick.getAttribute("aria-pressed"), "false");
  assert.equal(await p.getByLabel("Width", { exact: true }).inputValue(), "4", "the box is as it was");
  assert.deepEqual(errors, []);
  await p.close();
});

test("a late catalogue inspection leaves the active design and both drafts intact", async () => {
  const fixture = JSON.parse(fs.readFileSync(new URL("../../core/test/old-files/6-flanges.json", import.meta.url), "utf8")) as Design;
  const job = "Late catalogue inspection";
  const rows = ["Alpha", "Beta"].map((item) => {
    const design = { ...fixture, customer: "Inspection QA", job, item,
      drawn: [{ ...fixture.drawn![0], w: "span" }, ...fixture.drawn!.slice(1)],
      sizes: [{ name: "span", value: 12 }] };
    const saved = `designs/Late Inspection ${item}.json`;
    return { name: `${design.customer}: ${item} v1 (saved)`, design, saved };
  });
  const [alpha, beta] = rows as [typeof rows[number], typeof rows[number]];
  fs.mkdirSync(path.join(data, "designs"), { recursive: true });
  for (const row of rows) fs.writeFileSync(path.join(data, row.saved), JSON.stringify(row.design), { flag: "wx" });
  const inventory = () => fs.readdirSync(data, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile()).map((entry) => path.join(entry.parentPath, entry.name)).sort()
    .map((file) => [path.relative(data, file), fs.readFileSync(file)] as const);
  const originals = inventory();

  const p = await browser.newPage({ viewport: { width: 1440, height: 960 }, reducedMotion: "reduce" });
  p.setDefaultTimeout(8000);
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  const requests: string[] = [];
  const readOnlyPosts = ["/api/timeline", "/api/solve", "/api/solids"];
  const serverWrites: string[] = [];
  const recordServerRequest = (req: http.IncomingMessage) => {
    if (req.method !== "GET" && !readOnlyPosts.includes(req.url ?? "")) {
      serverWrites.push(`${req.method} ${req.url}`);
    }
  };
  server.prependListener("request", recordServerRequest);
  try {
    await p.addInitScript(() => {
      const fetchOriginal = window.fetch;
      window.fetch = async (...args) => {
        const response = await fetchOriginal(...args);
        if (response.headers.get("x-inspection-test") === "alpha") {
          const json = response.json.bind(response);
          response.json = async () => {
            const body = await json();
            // Allow the inspection continuation and its render to run before reading Beta.
            requestAnimationFrame(() => requestAnimationFrame(() => { document.body.dataset.inspectionConsumed = "alpha"; }));
            return body;
          };
        }
        return response;
      };
    });
    const api = (name: string) => new URL("api/" + name, url).href;
    p.on("request", (request) => {
      const { pathname } = new URL(request.url());
      if (pathname === "/api/designs" || (request.method() !== "GET" && !readOnlyPosts.includes(pathname))) {
        requests.push(`${request.method()} ${pathname}`);
      }
    });
    await p.route(api("save"), (route) => route.abort("connectionreset"));
    await p.goto(url);
    const select = p.getByLabel("Design", { exact: true });
    const picked = select.locator("option:checked");
    const span = p.getByLabel("Value of span", { exact: true });
    const why = p.getByLabel("Why", { exact: true });
    const warning = p.getByRole("region", { name: "Unconfirmed Save" });
    const checkpoint = p.locator("[data-draft-checkpoint]");
    const choose = async (name: string) => {
      await select.selectOption({ label: name });
      assert.equal(await picked.textContent(), name);
      await p.getByRole("tab", { name: /^Parameters/ }).click();
    };
    const geometry = async (value: number) => {
      await p.locator(`.timeline [data-step="Base"][data-state="built"][title*="${value} x 6"]`).waitFor();
      assert.equal(await span.inputValue(), String(value));
    };
    const edit = async (value: number) => {
      await span.fill(String(value));
      await span.press("Tab");
      await geometry(value);
      await checkpoint.waitFor();
    };
    const { draftScope } = await import("../src/rescue.ts");
    const draftKeys = await Promise.all(rows.map(async (row) => "ivaldi.rescue." + (await draftScope(row)).slot));
    const drafts = () => p.evaluate(async (keys) => {
      const read = <T>(req: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const db = await read(indexedDB.open("ivaldi-rescue", 1));
      try {
        const store = db.transaction("drafts").objectStore("drafts");
        return await Promise.all(keys.map(async (key) => ({
          idb: await read(store.get(key.slice("ivaldi.rescue.".length))),
          mirror: JSON.parse(localStorage.getItem(key) ?? "null"),
        })));
      } finally { db.close(); }
    }, draftKeys);

    await choose(alpha.name);
    await geometry(12);
    await edit(13);
    await p.getByLabel("Your name").fill("Inspection QA");
    const reason = "Alpha needs a wider base";
    await why.fill(reason);
    const save = p.getByRole("button", { name: "Save as next version", exact: true });
    const [submission] = await Promise.all([p.waitForRequest(api("save")), save.click()]);
    assert.equal(submission.method(), "POST");
    const payload = submission.postDataJSON();
    assert.deepEqual(payload.from, alpha.design);
    assert.deepEqual(payload.sizes, [{ name: "span", value: 13 }]);
    assert.equal(payload.why, reason);
    await warning.getByRole("alert").waitFor();
    const warningText = await warning.innerText();
    assert.match(warningText, /Saving again may create a duplicate version/);
    assert.ok(warningText.includes(`Submitted for Inspection QA / ${job} / Alpha.`));
    const [alphaDraft] = await drafts();
    assert.deepEqual(alphaDraft!.idb, alphaDraft!.mirror);
    assert.deepEqual(JSON.parse(alphaDraft!.idb.bytes), { draft: {}, drawn: null, sizes: [{ name: "span", value: 13 }] });

    // Startup has settled. Only the exact GET initiated by Inspect uses this route.
    await p.route(api("designs"), async (route) => {
      await held;
      const response = await route.fetch({ maxRetries: 0, maxRedirects: 0 });
      try {
        await route.fulfill({ response, headers: { ...response.headers(), "x-inspection-test": "alpha" } });
      } finally { await response.dispose(); }
    }, { times: 1 });
    const [inspection] = await Promise.all([
      p.waitForRequest((request) => request.url() === api("designs")),
      warning.getByRole("button", { name: "Inspect catalogue" }).click(),
    ]);
    assert.equal(inspection.method(), "GET");
    await warning.getByRole("status").getByText(/Checking the catalogue/).waitFor();
    const leave = p.waitForEvent("dialog").then(async (dialog) => {
      await dialog.accept();
      assert.equal(dialog.message(), "Leave without saving? 1 unsaved change will be lost.");
    });
    await Promise.all([leave, choose(beta.name)]);
    await geometry(12);
    await edit(15);
    const before = await drafts();
    assert.deepEqual(before[0], alphaDraft);
    assert.deepEqual(before[1]!.idb, before[1]!.mirror);
    assert.deepEqual(JSON.parse(before[1]!.idb.bytes), { draft: {}, drawn: null, sizes: [{ name: "span", value: 15 }] });
    const betaPanel = await p.locator("aside").innerText();
    const betaCheckpoint = await checkpoint.getAttribute("data-draft-checkpoint");
    assert.equal(await warning.count(), 0);

    const received = p.waitForResponse((response) => response.request() === inspection);
    release();
    const response = await received;
    assert.ok(response.ok());
    const catalogue: ReturnType<typeof designs> = await response.json();
    assert.ok(catalogue.some((row) => row.saved === alpha.saved));
    await p.locator('body[data-inspection-consumed="alpha"]').waitFor({ state: "attached" });
    assert.equal(await picked.textContent(), beta.name);
    await geometry(15);
    assert.equal(await p.locator("aside").innerText(), betaPanel);
    assert.equal(await checkpoint.getAttribute("data-draft-checkpoint"), betaCheckpoint);
    assert.equal(await warning.count(), 0);
    assert.deepEqual(await drafts(), before);

    const returnToAlpha = p.waitForEvent("dialog").then(async (dialog) => {
      await dialog.accept();
      assert.equal(dialog.message(), "Leave without saving? 1 unsaved change will be lost.");
    });
    await Promise.all([returnToAlpha, choose(alpha.name)]);
    await geometry(12);
    assert.equal(await warning.innerText(), warningText);
    await p.getByRole("button", { name: "Restore", exact: true }).click();
    await geometry(13);
    await checkpoint.waitFor();
    const restored = await drafts();
    assert.equal(restored[0]!.idb.bytes, alphaDraft!.idb.bytes);
    assert.deepEqual(restored[0]!.idb, restored[0]!.mirror);
    assert.deepEqual(restored[1], before[1]);
    assert.equal(await why.inputValue(), reason);
    assert.equal(await picked.textContent(), alpha.name);
    assert.deepEqual(requests, ["GET /api/designs", "POST /api/save", "GET /api/designs"]);
    assert.deepEqual(serverWrites, []);
    assert.deepEqual(inventory(), originals);
  } finally {
    release();
    server.removeListener("request", recordServerRequest);
    await p.close();
    for (const row of rows) fs.unlinkSync(path.join(data, row.saved));
  }
});
