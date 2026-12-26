// UI step 2 (PLAN.md, "UI direction: Fusion-familiar"; QA 2026-12-09, H9): open a design, change its settings in the
// Parameters panel with the piece rebuilt at once, and save it as the next version with who and why, by the same code
// "ivaldi set" runs. In a real browser (Playwright's Chromium, 3D in software), against a data folder of its own.
import { test, before, after } from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { chromium, type Browser, type Page } from "playwright";
import { SCHEMA, tableLeg } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-app-edit-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
// Render uses the tests' stand-in Blender here (it writes a plain picture), in a render queue of this test's own.
process.env.BLENDER = path.resolve(import.meta.dirname, "../../render/test/stub-blender.mjs");
process.env.IVALDI_RENDER_QUEUE = path.join(data, "render-queue");
const { start, designs } = await import("../../server/src/server.ts");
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

async function open(design = COFFEE): Promise<Page> {
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  await p.addInitScript(() => localStorage.setItem("ivaldi.explodeUsed", "yes"));
  p.on("console", (m) => {
    if ((m.type() === "error" || m.type() === "warning") && !/GL Driver Message .*Performance/.test(m.text())
      && !/Blit feedback loop/.test(m.text()) && !/status of 400/.test(m.text())) errors.push(m.text());
  });
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto(url);
  await p.waitForSelector(".badge");
  await p.getByLabel("Design").selectOption(String(design));
  await p.waitForFunction((t) => document.querySelector(".meta")?.textContent?.startsWith(t), ((m) => `${m.parts.length} parts, ${m.cut.weightLb.toFixed(1)} lb`)(buildModel(designs()[design]!.design)));
  await p.getByRole("tab", { name: "Parameters", exact: true }).click();
  return p;
}
const parts = async (p: Page) => Number((await p.locator(".meta").textContent())!.match(/^(\d+) parts/)![1]);

test("the Parameters panel lists every setting of the template with its value; a change rebuilds the piece at once and is marked", async () => {
  const p = await open();
  const names = await p.locator(".params .param").evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.name));
  assert.deepEqual(names, ["kind", "L", "D", "H", "legs", "top_wood", "top_t", "lower", "low_z", "stretcher_z", "finish", "color"]);
  assert.equal(await p.getByLabel("Kind of table", { exact: true }).inputValue(), "coffee");
  // No list offers two choices that read the same: the blank choice on "lower" once read "none" beside the real "none",
  // so picking "none" kept the kind's default shelf and changed nothing.
  const twins = await p.locator(".params select").evaluateAll((els) => els.flatMap((e) => {
    const said = [...(e as HTMLSelectElement).options].map((o) => o.textContent);
    return said.filter((t, i) => said.indexOf(t) !== i).map((t) => `${(e as HTMLSelectElement).getAttribute("aria-label")}: ${t}`);
  }));
  assert.deepEqual(twins, []);
  const before = await parts(p);
  // The coffee table's shelf taken out (its signed default is a shelf): fewer parts, at once, and the setting marked as changed.
  await p.getByLabel("Lower level", { exact: true }).selectOption("none");
  await p.waitForFunction((n) => !document.querySelector(".meta")?.textContent?.startsWith(`${n} parts`), before);
  assert.ok((await parts(p)) !== before);
  assert.equal(await p.locator(".params .param.changed").count(), 1);
  // Inches take fractions, as the shop writes them.
  await p.getByLabel("Length", { exact: true }).fill("50-1/2");
  await p.getByLabel("Length", { exact: true }).press("Enter");
  await p.locator(".params .param.changed[data-name=L]").waitFor();
  assert.match((await p.locator(".kind").textContent()) ?? "", /coffee/i);
  // Undo puts the design back as it was opened.
  await p.getByRole("button", { name: "Undo changes" }).click();
  await p.waitForFunction((n) => document.querySelector(".meta")?.textContent?.startsWith(`${n} parts`), before);
  assert.equal(await p.locator(".params .param.changed").count(), 0);
  assert.deepEqual(errors, []);
  await p.close();
});

test("a setting the template refuses is said in plain words, and the last good piece stays on screen", async () => {
  const p = await open();
  const before = await parts(p);
  await p.getByLabel("Height", { exact: true }).fill("2");
  await p.getByLabel("Height", { exact: true }).press("Enter");
  const said = p.locator(".params .refusal");
  await said.waitFor();
  assert.ok(((await said.textContent()) ?? "").length > 10, "the refusal in words");
  assert.equal(await parts(p), before, "the last good piece is still shown");
  assert.equal(await p.locator(".splash").count(), 0);
  // Save is held while a change is refused.
  assert.ok(await p.getByRole("button", { name: "Save as v1" }).isDisabled());
  assert.deepEqual(errors, []);
  await p.close();
});

// Found on Dave's PC, 13 Dec 2026: the Parameters panel cleared what was typed when it had just opened. Its "a new design
// clears what was being typed" step also ran once on opening, after the first frame was drawn; on a busy PC that frame is
// late, so a size typed in that moment was wiped and Enter then changed nothing. Here the frame never comes (the page has
// no animation frames), so the step runs on its fallback timer, after the typing, every time.
test("a setting typed the moment the Parameters panel opens is kept, and Enter makes the change", async () => {
  const p = await open();
  await p.getByRole("tab", { name: "Checks", exact: true }).click();
  await p.locator(".params").waitFor({ state: "detached" });
  await p.evaluate(async () => {
    window.requestAnimationFrame = () => 0;
    [...document.querySelectorAll<HTMLButtonElement>("nav.tabs button")].find((b) => b.textContent === "Parameters")!.click();
    for (let i = 0; i < 50 && !document.getElementById("param-D"); i++) await new Promise((ok) => setTimeout(ok, 0));
    const d = document.getElementById("param-D") as HTMLInputElement;
    d.focus();
    d.value = "22";
    d.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await p.waitForTimeout(400); // past the panel's fallback timer (100 ms)
  assert.equal(await p.getByLabel("Depth", { exact: true }).inputValue(), "22", "what was typed is still there");
  await p.getByLabel("Depth", { exact: true }).press("Enter");
  await p.locator(".params .param.changed[data-name=D]").waitFor({ timeout: 5000 });
  assert.deepEqual(errors, []);
  await p.close();
});

// A house template is never changed by a save (QA 12 Dec 2026, BUG-10; Dave the same day: a changed house template asks
// who it is for and starts that job at v1). From then on it is that job's design, and the next save is its v2.
test("Save on a house template asks who it is for and writes that job's v1; the next save is v2; both with who and why, and it opens each", async () => {
  const p = await open();
  await p.getByLabel("Lower level", { exact: true }).selectOption("stretcher");
  await p.locator(".params .param.changed").waitFor();
  await p.getByLabel("Your name").fill("Claude test");
  await p.getByLabel("Why").fill("Stretcher instead of a shelf");
  const save = p.getByRole("button", { name: "Save as v1" });
  const forWhom = p.getByRole("group", { name: "Who it is for" });
  assert.equal(await forWhom.getByLabel("Item", { exact: true }).inputValue(), "Coffee table", "the item to start from");
  assert.ok(await save.isDisabled(), "held until the customer and job are given");
  await forWhom.getByLabel("Customer", { exact: true }).fill("Pat Doe");
  await forWhom.getByLabel("Job", { exact: true }).fill("Living Room");
  await save.click();
  const done = p.locator(".params .saved");
  await done.waitFor({ timeout: 20000 });
  assert.match((await done.textContent())!, /^Saved v1 /);
  const v1 = path.join(data, "designs", "Pat Doe", "Living Room", "Coffee table v1.json");
  assert.ok(fs.existsSync(v1), "written in the data folder");
  const saved = JSON.parse(fs.readFileSync(v1, "utf8")) as { customer: string; job: string; version: string; params: Record<string, unknown> };
  assert.deepEqual([saved.customer, saved.job, saved.version, saved.params.lower], ["Pat Doe", "Living Room", "v1", "stretcher"]);
  assert.ok(!fs.existsSync(path.join(data, "designs", "House template")), "the house template is not changed");
  assert.match((await p.getByLabel("Design").locator("option:checked").textContent())!, /Pat Doe: Coffee table v1 \(saved\)/);
  assert.equal(await p.locator(".params .param.changed").count(), 0);
  // Now it is Pat Doe's: the next change saves as v2, with no question who it is for.
  await p.getByLabel("Lower level", { exact: true }).selectOption("shelf");
  await p.locator(".params .param.changed").waitFor();
  assert.equal(await forWhom.count(), 0);
  await p.getByLabel("Why").fill("A shelf after all");
  await p.getByRole("button", { name: "Save as next version" }).click();
  await p.locator(".params .saved").getByText(/^Saved v2 /).waitFor({ timeout: 20000 });
  const file = path.join(data, "designs", "Pat Doe", "Living Room", "Coffee table v2.json");
  assert.equal((JSON.parse(fs.readFileSync(file, "utf8")) as { params: Record<string, unknown> }).params.lower, "shelf");
  // The job record has both, with who and why: the one record file (.jsonl) in this test's own data folder, wherever the
  // server keeps it (the app package never names the job record's folder: tests/journal-rules.test.mjs).
  const records = (fs.readdirSync(data, { recursive: true }) as string[]).filter((f) => f.endsWith(".jsonl"));
  assert.equal(records.length, 1, `one job record: ${records.join(", ")}`);
  const record = fs.readFileSync(path.join(data, records[0]!), "utf8");
  assert.match(record, /Stretcher instead of a shelf/);
  assert.match(record, /A shelf after all/);
  assert.match(record, /Claude test/);
  // The app now shows the saved version, with nothing left to save, and the name is remembered on this computer.
  assert.match((await p.getByLabel("Design").locator("option:checked").textContent())!, /Pat Doe: Coffee table v2 \(saved\)/);
  assert.equal(await p.locator(".params .param.changed").count(), 0);
  assert.equal(await p.evaluate(() => localStorage.getItem("ivaldi.by")), "Claude test");
  // The same customer, job and item again from the house template: refused in words, nothing written.
  await p.getByLabel("Design").selectOption(String(COFFEE));
  await p.getByRole("tab", { name: "Parameters", exact: true }).click();
  await p.getByLabel("Lower level", { exact: true }).selectOption("steel");
  await p.locator(".params .param.changed").waitFor();
  await forWhom.getByLabel("Customer", { exact: true }).fill("pat doe");
  await forWhom.getByLabel("Job", { exact: true }).fill("Living Room");
  await p.getByLabel("Why").fill("again");
  await p.getByRole("button", { name: "Save as v1" }).click();
  await p.locator(".params .refusal").getByText(/Coffee table already has v1 and v2 for this job; open the latest/).waitFor();
  assert.equal((fs.readdirSync(path.join(data, "designs"), { recursive: true }) as string[]).filter((f) => f.endsWith(".json")).length, 2, "nothing written");
  assert.deepEqual(errors, []);
  await p.close();
});

test("Save is refused without who and why, and from any web page but this app", async () => {
  const p = await open();
  await p.getByLabel("Lower level", { exact: true }).selectOption("steel");
  await p.locator(".params .param.changed").waitFor();
  await p.evaluate(() => localStorage.removeItem("ivaldi.by"));
  await p.getByLabel("Your name").fill("");
  await p.getByLabel("Why").fill("");
  assert.ok(await p.getByRole("button", { name: "Save as v1" }).isDisabled(), "held until who and why are given");
  await p.close();
  const from = { schema: SCHEMA, customer: "Test", job: "Edit", item: "Table", version: "v1", qty: 1, template: tableLeg.ID, params: { kind: "end" }, overrides: [] };
  const post = (headers: Record<string, string>) => fetch(`${url}api/save`, { method: "POST", headers, body: JSON.stringify({ from, params: { lower: "shelf" }, by: "X", why: "Y" }) });
  assert.equal((await post({ "content-type": "application/json", origin: "http://evil.example" })).status, 403, "another site");
  assert.equal((await post({ "content-type": "text/plain" })).status, 403, "a plain form post");
  const noWhy = await fetch(`${url}api/save`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ from, params: { lower: "shelf" }, by: "X" }) });
  assert.equal(noWhy.status, 400);
  assert.match(((await noWhy.json()) as { refusal: string }).refusal, /who .* why/);
  const unknown = await fetch(`${url}api/save`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ from, params: { wings: 2 }, by: "X", why: "Y" }) });
  assert.equal(unknown.status, 400);
  assert.ok(!fs.existsSync(path.join(data, "designs", "Test")), "nothing written by a refused save");
});

test("Open reads a design file from this computer and shows it, with its own name", async () => {
  const p = await open();
  const f = path.join(data, "Opened end table v4.json");
  fs.writeFileSync(f, JSON.stringify({ schema: SCHEMA, customer: "Test", job: "Opened", item: "End table", version: "v4", qty: 1, template: tableLeg.ID, params: { kind: "end" }, overrides: [] }));
  await p.locator("input[type=file]").setInputFiles(f);
  await p.waitForFunction(() => /Opened end table v4\.json/.test(document.querySelector("select[aria-label=Design] option:checked")?.textContent ?? ""));
  assert.match((await p.locator(".kind").textContent())!, /end table/i);
  // A file that is not a design is said so, and the design on screen stays.
  const bad = path.join(data, "not a design.json");
  fs.writeFileSync(bad, "{\"hello\": 1}");
  await p.locator("input[type=file]").setInputFiles(bad);
  await p.locator("header .opened-error").waitFor();
  assert.match((await p.getByLabel("Design").locator("option:checked").textContent())!, /Opened end table v4/);
  assert.deepEqual(errors, []);
  await p.close();
});

// UI step 3: the timeline shows the piece's saved versions as steps (the job's versions of this item, in order); a click
// opens one, and "What changed" says what changed from the version before, word for word as "ivaldi compare" does.
test("the timeline lists the piece's versions; a click opens one, and What changed says what changed from the one before", async () => {
  const p = await open();
  const v2 = await p.getByLabel("Design").locator("option", { hasText: "Coffee table v2 (saved)" }).getAttribute("value");
  assert.ok(v2, "the save test left a v2");
  await p.getByLabel("Design").selectOption(v2!);
  const steps = p.getByRole("list", { name: "Versions" }).getByRole("button");
  await steps.first().waitFor();
  assert.deepEqual(await steps.allTextContents(), ["v1", "v2"]);
  assert.equal(await steps.nth(1).getAttribute("aria-current"), "step");
  await p.getByRole("button", { name: "What changed" }).click();
  const said = p.getByRole("region", { name: "What changed" });
  await said.locator("pre").waitFor();
  const text = (await said.locator("pre").textContent())!;
  assert.match(text, /What changed in the design file:/);
  assert.match(text, /lower/);
  assert.match(text, /stretcher/);
  assert.match(text, /shelf/);
  assert.match(text, /Parts: \d+ -> \d+/);
  await said.getByRole("button", { name: "Close" }).click();
  assert.equal(await said.count(), 0);
  // An unsaved change is compared too: from the open version to the piece as it is on screen.
  await p.getByRole("tab", { name: "Parameters", exact: true }).click();
  await p.getByLabel("Lower level", { exact: true }).selectOption("steel");
  await p.locator(".params .param.changed").waitFor();
  await p.getByRole("button", { name: "What changed" }).click();
  await said.locator("pre").waitFor();
  assert.match((await said.locator("pre").textContent())!, /stretcher.*steel|steel/s);
  assert.match((await said.locator("header").textContent())!, /unsaved/);
  await said.getByRole("button", { name: "Close" }).click();
  await p.getByRole("button", { name: "Undo changes" }).click();
  // v1 opens the version before: the job's own v1, not the house template it was started from.
  await steps.first().click();
  assert.match((await p.getByLabel("Design").locator("option:checked").textContent())!, /^Pat Doe: Coffee table v1 \(saved\)/);
  assert.equal(await steps.first().getAttribute("aria-current"), "step");
  assert.deepEqual(errors, []);
  await p.close();
});

// UI step 4: Shop makes a saved version's shop files, by the code "ivaldi shop" runs, with who and why; a piece that is
// not saved, or has unsaved changes, cannot have them (the button says why).
test("Make shop files: a saved version's shop files, with who and why; not for a piece that is not saved", async () => {
  const p = await open();
  const make = p.getByRole("button", { name: "Make shop files" });
  assert.equal(await make.isDisabled(), true, "the house template is not a saved version");
  assert.match((await make.getAttribute("title"))!, /Save/);
  const v2 = await p.getByLabel("Design").locator("option", { hasText: "Coffee table v2 (saved)" }).getAttribute("value");
  await p.getByLabel("Design").selectOption(v2!);
  await p.waitForFunction(() => !(document.querySelector("button[data-shop]") as HTMLButtonElement | null)?.disabled);
  await make.click();
  const panel = p.getByRole("region", { name: "Shop files" });
  await panel.getByLabel("Your name").fill("Claude test");
  await panel.getByLabel("Why").fill("Shop files from the app");
  await panel.getByRole("button", { name: "Make them" }).click();
  await panel.locator(".made").waitFor({ timeout: 120000 });
  const said = (await panel.textContent())!;
  assert.match(said, /shop\//);
  assert.match(said, /\.dxf/);
  assert.match(said, /Saw Cut List\.pdf/);
  await panel.getByRole("button", { name: "Close" }).click();
  // An unsaved change holds it: the files would not match the version on file.
  await p.getByRole("tab", { name: "Parameters", exact: true }).click();
  await p.getByLabel("Lower level", { exact: true }).selectOption("steel");
  await p.locator(".params .param.changed").waitFor();
  assert.equal(await make.isDisabled(), true);
  assert.match((await make.getAttribute("title"))!, /unsaved/);
  assert.deepEqual(errors, []);
  await p.close();
});

// UI step 4: Render makes a saved version's approval pictures (here by the stand-in Blender) and shows them in the app.
test("Approval renders: a saved version's pictures, shown in the app; not for a piece that is not saved", async () => {
  const p = await open();
  const go = p.getByRole("button", { name: "Approval renders" });
  assert.equal(await go.isDisabled(), true, "the house template is not a saved version");
  const v2 = await p.getByLabel("Design").locator("option", { hasText: "Coffee table v2 (saved)" }).getAttribute("value");
  await p.getByLabel("Design").selectOption(v2!);
  await p.waitForFunction(() => !(document.querySelector("button[data-render]") as HTMLButtonElement | null)?.disabled);
  await go.click();
  const panel = p.getByRole("region", { name: "Renders" });
  await panel.getByRole("button", { name: "Render them" }).click();
  await panel.locator("figure img").first().waitFor({ timeout: 120000 });
  assert.deepEqual(await panel.locator("figure figcaption").allTextContents(), ["iso-left", "front", "iso-right", "back"]);
  const loaded = await panel.locator("figure img").evaluateAll((imgs) => imgs.map((i) => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth > 0));
  assert.deepEqual(loaded, [true, true, true, true], "every picture loads");
  await panel.getByRole("button", { name: "Close" }).click();
  assert.deepEqual(errors, []);
  await p.close();
});

test("the Sizes table: a named size drives a template setting through a formula, and changing it rebuilds the piece (D5)", async () => {
  const p = await open();
  const weight = async () => (await p.locator(".meta").textContent())!.match(/([\d.]+) lb/)![1], w0 = await weight();
  await p.getByRole("button", { name: "Add a size" }).click();
  await p.getByLabel("Value of size1").fill("40");
  await p.getByLabel("Value of size1").press("Enter");
  await p.getByLabel("Length", { exact: true }).fill("size1 + 10");
  await p.getByLabel("Length", { exact: true }).press("Enter");
  await p.locator(".params .param.changed[data-name=L]").waitFor();
  await p.waitForFunction(() => document.querySelector(".sizes-table tr[data-name=size1] td:nth-child(5)")?.textContent === "1");
  await p.waitForFunction((w) => !document.querySelector(".meta")?.textContent?.includes(`${w} lb`), w0); // the weight is of the new length
  const w1 = await weight();
  await p.getByLabel("Value of size1").fill("45");
  await p.getByLabel("Value of size1").press("Enter");
  await p.waitForFunction((w) => !document.querySelector(".meta")?.textContent?.includes(`${w} lb`), w1).catch(async (e) => {
    throw new Error(`${e.message} meta=${await p.locator(".meta").textContent()} said=${await p.locator("[role=alert]").allTextContents()} comes=${await p.locator(".sizes-table td:nth-child(3)").allTextContents()}`);
  });
  // One that uses itself is refused in its box, and the size keeps the value it had (step 2.34a).
  const w2 = await weight();
  await p.getByLabel("Value of size1").fill("SIZE1 + 1");
  await p.getByLabel("Value of size1").press("Enter");
  assert.equal(await p.locator(".sizes-table .refusal").textContent(), "size1 uses itself in its own formula, so it has no value.");
  assert.deepEqual([await p.locator(".sizes-table tr[data-name=size1] td:nth-child(3)").textContent(), await weight()], ["45", w2]);
  assert.match((await p.locator(".params .refusal").textContent())!, /Fix or clear size1 in Sizes before saving/);
  await p.getByLabel("Value of size1").fill("45");
  await p.getByLabel("Value of size1").press("Enter");
  await p.locator(".sizes-table .refusal").waitFor({ state: "detached" });
  // Two that go round in a circle: said in one sentence, the piece stays as it was and Save waits, until either is put right.
  await p.getByRole("button", { name: "Add a size" }).click();
  for (const [name, value] of [["size2", "size1 / 3"], ["size1", "size2 * 3"]] as const) { await p.getByLabel(`Value of ${name}`).fill(value); await p.getByLabel(`Value of ${name}`).press("Enter"); }
  assert.equal(await p.locator(".sizes-table .refusal").textContent(), "size1 uses size2, and size2 uses size1, so neither has a value.");
  assert.equal(await weight(), w2);
  assert.equal(await p.getByRole("button", { name: /^Save as v/ }).isDisabled(), true);
  await p.getByLabel("Value of size1").fill("45");
  await p.getByLabel("Value of size1").press("Enter");
  await p.locator(".sizes-table .refusal").waitFor({ state: "detached" });
  await p.getByRole("button", { name: "Delete size2" }).click();
  // A size in use is not deleted: the table says what uses it.
  await p.getByRole("button", { name: "Delete size1" }).click();
  assert.match((await p.locator(".sizes-table .refusal").textContent()) ?? "", /used by setting L/);
  assert.deepEqual(errors, []);
  await p.close();
});

test("renaming a size that a template setting uses keeps the piece building, through Undo and Save (E16)", async () => {
  const p = await open(designs().findIndex((d) => /^Conference table/.test(d.name)));
  const meta = async () => (await p.locator(".meta").textContent())!.split(", built")[0]!; // the parts and the weight, not the build time
  const top = p.getByLabel("Custom top length", { exact: true });
  const rename = async (from: string, to: string) => { await p.getByLabel(`Name of ${from}`).fill(to); await p.getByLabel(`Name of ${from}`).press("Enter"); await p.locator(`.sizes-table tr[data-name=${to}]`).waitFor(); };
  const opened = await meta();
  const typeAndRename = async () => {
    await p.getByRole("button", { name: "Add a size" }).click();
    await p.getByLabel("Value of size1").fill("100"); // not 108: span + 12 would then be the size's own 120 and weigh the same
    await p.getByLabel("Value of size1").press("Enter");
    await rename("size1", "span");
    await top.fill("span + 12");
    await top.press("Enter");
    await p.waitForFunction(() => document.querySelector(".sizes-table tr[data-name=span] td:nth-child(5)")?.textContent === "1");
    await p.waitForFunction((m) => !document.querySelector(".meta")?.textContent?.startsWith(`${m}, built`), opened);
    const built = await meta();
    await rename("span", "reach");
    await p.waitForFunction(() => document.querySelector(".sizes-table tr[data-name=reach] td:nth-child(5)")?.textContent === "1");
    assert.equal(await top.inputValue(), "reach + 12");
    assert.equal(await meta(), built, "the same piece under the new name");
    assert.deepEqual(await p.locator("[role=alert]").allTextContents(), []);
  };
  await typeAndRename();
  await p.getByRole("button", { name: "Undo changes" }).click();
  await p.waitForFunction((m) => document.querySelector(".meta")?.textContent?.startsWith(`${m}, built`), opened);
  assert.equal(await p.locator(".sizes-table tr[data-name]").count(), 0);
  await typeAndRename();
  await p.getByLabel("Your name").fill("Claude test");
  await p.getByLabel("Why").fill("A top that follows a named size");
  const forWhom = p.getByRole("group", { name: "Who it is for" });
  await forWhom.getByLabel("Customer", { exact: true }).fill("Pat Doe");
  await forWhom.getByLabel("Job", { exact: true }).fill("Meeting Room");
  await p.getByRole("button", { name: "Save as v1" }).click();
  await p.locator(".params .saved").waitFor({ timeout: 20000 });
  const item = JSON.parse(fs.readFileSync(path.join(data, "designs", "Pat Doe", "Meeting Room", "Conference 10ft v1.json"), "utf8")) as { params: Record<string, unknown>; sizes: { name: string; value: number }[] };
  assert.deepEqual([item.params.top_l, item.sizes], ["reach + 12", [{ name: "reach", value: 100 }]]);
  assert.deepEqual(await p.locator("[role=alert]").allTextContents(), []);
  assert.deepEqual(errors, []);
  await p.close();
});
