// END-RESULT step 1, draw a plate, in look A (the ribbon): Draw a plate on the ribbon opens the sketch; sizes typed in
// inches or fractions; holes copied to four corners; a slot; the sketch drawn to scale with its sizes; a size that
// cannot be cut refused as it is typed; "Make it a part" puts the plate in the piece, the cut list and the timeline;
// Save writes it in the next version's design file with who and why. In a real browser against a data folder of its own.
import { test, before, after } from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { chromium, type Browser, type Page } from "playwright";
import { fraction, isFromSketch, parseInches, SCHEMA, worldBox, type Design, type Part } from "@gerarden-cad/core";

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
