// What must never be wrong or lost on the new screen (step S4, piece B1): a solid nobody could check, damaged work, a save
// nobody confirmed, a backup that was missed, and a job record that could not be confirmed. Light by mouse, dark by
// keyboard, at 1366 x 768. Each first reads the old screen's own words, so the two can never say something else.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { BrowserContext, Locator, Page, Route } from "playwright";
import { SCHEMA, sketchTools as T } from "@gerarden-cad/core";
import { contrast } from "./next.contrast.ts";
import { block, built, errors, frames, LOOKS, open, openDesign, openFile, pane, person, plate, size, tidy, use } from "./next.page.ts";

// The answers these tests take away are errors in the browser's own list, and nothing else may be.
after(() => assert.deepEqual(errors.filter((e) => !/status of (429|500)|net::ERR_(FAILED|CONNECTION_RESET)/.test(e)), [], "nothing went wrong in any page"));
const data = process.env.IVALDI_DATA!;

/** Presses it by mouse, or, on the dark run, by Tab and Enter alone. */
async function press(p: Page, what: Locator, look: (typeof LOOKS)[number]): Promise<void> {
  if (look === "light") return what.click();
  await what.waitFor();
  for (let n = 0; n < 150 && !await what.evaluate((e) => e === document.activeElement); n++) await p.keyboard.press("Tab");
  assert.ok(await what.evaluate((e) => e === document.activeElement && e.matches(":focus-visible")), "Tab reaches it, and it shows");
  await p.keyboard.press("Enter");
}
/** All of it can be read, and nothing covers it or anything else. */
async function seen(p: Page, what: Locator, when: string): Promise<void> {
  await tidy(p, when);
  await contrast(p, when);
  assert.ok(await what.evaluate((e) => {
    const r = e.getBoundingClientRect();
    return [[r.left + 2, r.top + 2], [r.right - 2, r.top + 2], [r.left + r.width / 2, r.top + r.height / 2], [r.left + 2, r.bottom - 2], [r.right - 2, r.bottom - 2]].every(([x, y]) => { const t = document.elementFromPoint(x!, y!); return !!t && (e.contains(t) || t.contains(e)); });
  }), `${when}: nothing covers it`);
}
const start = async (look: (typeof LOOKS)[number]) => { const who = await person({ colorScheme: look, bypassCSP: true, acceptDownloads: true }); return { who, p: await open(who) }; };
const card = (p: Page) => p.getByRole("status", { name: "Work that was not saved" });
/** A design saved in the data folder, as Save leaves it. */
function savedPlate(item: string, job = "Never lost"): { name: string; file: string } {
  const file = path.join(data, "designs", "Synthetic", job, `${item} v1.json`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ schema: SCHEMA, customer: "Synthetic", job, item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [plate("Shelf", [0, 0, 0.1196], 24, 8)] }), { flag: "wx" });
  return { name: `Synthetic: ${item} v1`, file };
}

// The plate is the page's own to build and check, so its checks pass while nobody has looked at the solids.
const TWO = [plate("Ground", [0, 6, 0.1196]), ...block("Left", 4, 3, 1), T.rectangle(T.newSketch("Right outline", "top", [10, 0, 0]), [0, 0], [4, 3]).sketch, { kind: "extrude", name: "Right", sketch: "Right outline", distance: 1 }];
const FAULTS: [string, (r: Route) => Promise<void>][] = [
  ["the check fails", (r) => r.fulfill({ status: 500, json: { ok: false, refusal: "The solids could not be built on this computer." } })],
  ["the server goes away", (r) => r.abort("connectionreset")],
  ["the modeller stays busy", (r) => r.fulfill({ status: 429, json: { ok: false, refusal: "The solids are already being built on this computer." } })],
];
for (const look of LOOKS) test(`a solid that could not be checked: the bar is never green, says how many and which, and a click shows them (${look})`, async () => {
  for (const [what, fault] of FAULTS.slice(0, look === "light" ? 3 : 1)) {
    const { who, p } = await start(look);
    let go = () => {};
    const free = new Promise<void>((r) => { go = r; });
    await p.route("**/api/solids", async (r) => { await free; await fault(r); });
    await openFile(p, "Two blocks", TWO);
    await p.getByRole("button", { name: "Close Open and save" }).click();
    const tool = p.locator('.bar [data-tool="rules"]'), st = tool.locator(".st");
    const says = (words: string) => p.waitForFunction((w) => document.querySelector('.bar [data-tool="rules"] .st')?.textContent === w, words, { timeout: 30_000 });
    // Still running: how many are being checked, which is not a pass and does not look like one.
    await says("checking 2");
    assert.equal(await st.getAttribute("class"), "st ");
    assert.match((await tool.getAttribute("title"))!, /2 solids not checked yet \(Left: .*; Right: /);
    go();
    await says("2 not checked");
    assert.equal(await st.getAttribute("class"), "st ", `${what}: not green`);
    assert.match((await tool.getAttribute("title"))!, /2 solids not checked yet \(Left: .*; Right: /);
    await press(p, tool, look);
    const panel = pane(p, "panel"), named = panel.locator(".warn");
    assert.match((await named.textContent())!, /^2 solids are not in the checks yet: Left: .*, Right: /);
    assert.equal(await panel.getByRole("status").textContent(), "2 not checked", "the page counts no green pass either");
    await seen(p, named, `${look}, ${what}`);
    await p.locator(".tabrow button").getByText("Checks", { exact: true }).click();
    assert.equal(await panel.locator(".tally .pass").count(), 0);
    assert.match((await named.textContent())!, /Left: .*, Right: /);
    await use(p, "job");
    assert.equal(await p.locator(".t-rules .note .st").textContent(), "2 not checked");
    await use(p, "oldscreen");
    assert.equal(await p.locator(".badge").textContent(), "2 solids not checked yet", "as the old screen says it");
    await who.close();
  }
});

for (const look of LOOKS) test(`damaged work is named, with where it is kept, stays while you go on, and is saved to a file or let go (${look})`, async () => {
  const { who, p } = await start(look), before = (await p.locator(".doc b").textContent())!;
  // Two cuts at once: the record cut short, and a whole record round work cut short.
  const slot = await p.evaluate(async () => {
    const design = (await (await fetch("/api/designs")).json() as { name: string }[])[0]!;
    return `${design.name}|`;
  });
  const left = `{"draft":{"half":`;
  await p.evaluate(([slot, left]) => localStorage.setItem(`ivaldi.rescue.${slot}`, left!), [slot, left]);
  await p.reload();
  await built(p);
  const said = card(p).getByRole("alert").filter({ hasText: "Unsaved changes from before were damaged and cannot be opened." });
  await said.waitFor();
  const words = (await said.textContent())!;
  assert.match(words, /What is left of them \(.+\) is kept in this browser\./);
  assert.ok(words.includes(slot.slice(0, -1)), `it names the design: ${words}`);
  assert.equal(await p.locator(".doc b").textContent(), before, "the design itself opens");
  await seen(p, said, `${look}, damaged work`);
  // A hole's own boxes stand at the top as well, and the two never meet.
  await use(p, "oldscreen");
  assert.equal(await p.locator("aside").getByRole("alert").filter({ hasText: "were damaged" }).textContent(), words, "word for word as the old screen says it");
  await p.locator(".try-new").click();
  // New work: the damaged work stays on the screen and in the browser, beside it.
  await openFile(p, "Go on", block("Slab", 6, 4, 1));
  await p.locator('.rule [data-step="Slab"]').dblclick();
  await size(p, "Thick").fill("2");
  await p.keyboard.press("Enter");
  await p.locator(".doc small").waitFor();
  await said.waitFor();
  assert.ok(await p.evaluate((left) => Object.keys(localStorage).some((k) => localStorage.getItem(k) === left), left), "nothing is written over it");
  if (look === "light") {
    const [file] = await Promise.all([p.waitForEvent("download"), press(p, said.getByRole("button", { name: "Save it to a file" }), look)]);
    assert.equal(fs.readFileSync(await file.path(), "utf8"), left, "every letter that was left");
    // The page is never told whether the file arrived: a download can be blocked. So only Discard lets go.
    await frames(p);
    assert.ok(await said.isVisible(), "still said after it was saved to a file");
    assert.ok(await p.evaluate((left) => Object.keys(localStorage).some((k) => localStorage.getItem(k) === left), left), "and still kept");
  }
  await press(p, said.getByRole("button", { name: "Discard" }), look);
  await card(p).waitFor({ state: "hidden" });
  await who.close();
});

test("a design file that is damaged is on the list by name, says why, cannot be picked and is never written over", async () => {
  const file = path.join(data, "designs", "Synthetic", "Never lost", "Cut short v3.json"), half = '{"schema":"gerarden-cad/des';
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, half, { flag: "wx" });
  try {
    const { who, p } = await start("light");
    await p.locator(".doc").click();
    await p.getByLabel("Find a design").fill("Cut short");
    const row = p.locator(".line", { hasText: "Cut short v3" });
    assert.match((await row.textContent())!, /Synthetic: Cut short v3 \(cannot be opened here: the file is damaged.*Cannot open/);
    assert.ok(await row.getByRole("button").isDisabled());
    await seen(p, row, "a damaged design file");
    assert.equal(fs.readFileSync(file, "utf8"), half);
    await who.close();
  } finally { fs.rmSync(file); }
});

for (const look of LOOKS) test(`a save nobody confirmed is said to be not certain, with the versions to look at, and never as saved (${look})`, async () => {
  const { name, file } = savedPlate(`Uncertain ${look}`), { who, p } = await start(look), asked: string[] = [];
  await openDesign(p, name);
  await p.locator('.rule [data-step="Shelf"]').click();
  await p.keyboard.press("Delete");
  await p.locator(".doc small").waitFor();
  await p.keyboard.press("Control+s");
  const panel = pane(p, "panel");
  await panel.getByLabel("Your name", { exact: true }).fill("Tester");
  await panel.getByLabel("Why", { exact: true }).fill("The answer is lost");
  // The server does save it, and its answer never comes: only looking can tell.
  await p.route("**/api/save", async (r) => { if (look === "light") await r.fetch(); await r.abort("connectionreset"); });
  p.on("dialog", (d) => { asked.push(d.message()); void d.dismiss(); });
  const save = panel.getByRole("button", { name: "Save as next version" });
  await press(p, save, look);
  const said = card(p).getByRole("region", { name: "Unconfirmed Save" });
  await said.getByRole("alert").getByText(/^Save unconfirmed\. .*Your edits and Save details were kept\. Saving again may create a duplicate version/).waitFor();
  await panel.getByText("The last save is not certain.", { exact: true }).waitFor();
  assert.doesNotMatch((await panel.textContent())!, /Saved\.|Saved v/);
  assert.equal(await panel.getByLabel("Why", { exact: true }).inputValue(), "The answer is lost", "what was typed is still there");
  await seen(p, said, `${look}, a save not confirmed`);
  await press(p, said.getByRole("button", { name: "Inspect catalogue" }), look);
  await said.getByText("The catalogue cannot confirm whether this Save went through.").waitFor();
  assert.deepEqual(await said.locator("li").allTextContents(), ["v1", ...(look === "light" ? ["v2"] : [])].map((v) => `${v} - ${path.relative(data, file).split(path.sep).join("/").replace("v1", v)}`));
  await seen(p, said, `${look}, the versions that are there`);
  await press(p, save, look);
  assert.deepEqual(asked, ["Saving again may create a duplicate version if the earlier Save went through. Save again?"], "it asks before a second save");
  // Every change taken back leaves the version from before, and still no word that the last save worked.
  await panel.getByRole("button", { name: "Undo changes" }).click();
  await p.locator(".doc small").waitFor({ state: "detached" });
  assert.doesNotMatch((await panel.textContent())!, /Saved\.|Saved v/);
  await use(p, "oldscreen");
  await p.locator("aside").getByRole("region", { name: "Unconfirmed Save" }).waitFor();
  await who.close();
});

/** Takes the shelf out and fills in the save form. */
async function change(p: Page, why: string): Promise<Locator> {
  await p.locator('.rule [data-step="Shelf"]').click();
  await p.keyboard.press("Delete");
  await p.locator(".doc small").waitFor();
  const panel = pane(p, "panel");
  if (!await panel.getByLabel("Why", { exact: true }).count()) await p.keyboard.press("Control+s");
  await panel.getByLabel("Your name", { exact: true }).fill("Tester");
  await panel.getByLabel("Why", { exact: true }).fill(why);
  return panel.getByRole("button", { name: "Save as next version" });
}
/** Leaves the page as it is, and opens the app again in the same browser. */
async function again(who: BrowserContext, p: Page, address?: string): Promise<Page> {
  const q = await open(who, address);
  await p.close({ runBeforeUnload: false });
  return q;
}

for (const [how, lose] of [["its answer was lost", true], ["the page was closed while it waited", false]] as const) test(`a save nobody confirmed is still not certain after the page is opened again, on both screens, until a save is confirmed: ${how}`, async () => {
  const item = lose ? "Reopened lost" : "Reopened waiting", { name } = savedPlate(item), other = savedPlate(`${item} beside`), { who, p } = await start("light"), asked: string[] = [];
  await openDesign(p, name);
  const save = await change(p, "The answer is lost");
  const sent = p.waitForRequest("**/api/save");
  await p.route("**/api/save", (r) => (lose ? r.abort("connectionreset") : undefined));
  await save.click();
  await sent;
  const lost = (q: Page) => q.getByRole("region", { name: "Unconfirmed Save" });
  if (lose) await lost(p).waitFor(); else await frames(p);

  let q = await again(who, p);
  q.on("dialog", (d) => { asked.push(d.message()); void d.dismiss(); });
  await openDesign(q, other.name);
  await frames(q);
  assert.equal(await lost(q).count(), 0, "never on another design");
  await openDesign(q, name);
  await lost(q).getByText(/Submitted for Synthetic \/ Never lost \//).waitFor();
  await lost(q).getByRole("button", { name: "Inspect catalogue" }).click();
  await lost(q).locator("li").getByText(/^v1 - /).waitFor();
  // With nothing left to save it is said just the same, and again after one more opening.
  await card(q).getByRole("button", { name: "Throw them away" }).click();
  await frames(q);
  q = await again(who, q);
  q.on("dialog", (d) => { asked.push(d.message()); void (asked.length > 1 ? d.accept() : d.dismiss()); });
  await openDesign(q, name);
  await lost(q).waitFor();
  assert.equal(await card(q).getByRole("button", { name: "Bring them back" }).count(), 0);
  await use(q, "oldscreen");
  await q.locator("aside").getByRole("region", { name: "Unconfirmed Save" }).waitFor();
  await q.locator(".try-new").click();

  const next = await change(q, "Once more");
  await pane(q, "panel").getByText("The last save is not certain.", { exact: true }).waitFor();
  await next.click();
  assert.deepEqual(asked, ["Saving again may create a duplicate version if the earlier Save went through. Save again?"], "it asks before a second save");
  assert.equal(await pane(q, "panel").getByText(/^Saved v/).count(), 0);
  await next.click();
  await pane(q, "panel").getByText(/^Saved v2 as /).waitFor();
  q = await again(who, q);
  await openDesign(q, name);
  await frames(q);
  assert.equal(await lost(q).count(), 0, "settled, and it stays settled");
  await who.close();
});

test("a save the server refused leaves no word of a save that is not certain", async () => {
  const { name } = savedPlate("Refused"), { who, p } = await start("light");
  await openDesign(p, name);
  await p.route("**/api/save", (r) => r.fulfill({ status: 400, json: { ok: false, refusal: "Not this one." } }));
  await (await change(p, "Refused")).click();
  await pane(p, "panel").getByText("Not this one.").waitFor();
  const q = await again(who, p);
  await openDesign(q, name);
  await card(q).getByRole("button", { name: "Bring them back" }).waitFor();
  assert.equal(await q.getByRole("region", { name: "Unconfirmed Save" }).count(), 0);
  await who.close();
});

/** Opens a saved plate on the Whole job page, with a name and a reason typed for the files. */
async function toJob(p: Page, name: string): Promise<{ make: Locator; drawings: Locator }> {
  await openDesign(p, name);
  await p.keyboard.press("Control+s");
  await pane(p, "panel").getByLabel("Your name", { exact: true }).fill("Tester");
  await use(p, "job");
  const drawings = p.getByRole("region", { name: "Drawings", exact: true });
  await drawings.getByLabel("Why", { exact: true }).fill("For the shop");
  return { make: drawings.getByRole("button", { name: "Make the shop files" }), drawings };
}

for (const look of LOOKS) test(`a backup that was missed is said, after a save and after a shop run, with what to do (${look})`, async () => {
  const { name } = savedPlate(`Missed ${look}`), { who, p } = await start(look);
  // A file stands where the backup folder should be, so the real copy is really missed. Its long name makes the notice longer than the panel has room for.
  const wall = path.join(data, `no backup ${look}${", a folder with a long name".repeat(5)}`);
  fs.writeFileSync(wall, "");
  process.env.IVALDI_BACKUP = wall;
  const TODO = /could not reach the backup folder .*kept on this computer.*next save or shop run of this job.*tell Dave/i;
  try {
    const { make, drawings } = await toJob(p, name);
    await press(p, make, look);
    const said = drawings.getByRole("alert");
    await said.waitFor({ timeout: 120_000 });
    assert.match((await said.textContent())!, TODO);
    assert.ok(await drawings.locator(".names li").count() > 0, "the files are there all the same");
    await seen(p, said, `${look}, a shop run whose backup was missed`);
    await p.getByRole("button", { name: "Model", exact: true }).click();
    await p.locator('.rule [data-step="Shelf"]').click();
    await p.keyboard.press("Delete");
    await p.locator(".doc small").waitFor();
    const panel = pane(p, "panel"); // still open from the name
    await panel.getByLabel("Why", { exact: true }).fill("Take the shelf out");
    await press(p, panel.getByRole("button", { name: "Save as next version" }), look);
    await panel.getByText(/^Saved v2 as /).waitFor();
    const after = panel.getByRole("alert");
    assert.match((await after.textContent())!, TODO);
    await seen(p, after, `${look}, a save whose backup was missed`);
  } finally { process.env.IVALDI_BACKUP = "off"; }
  await who.close();
});

for (const look of LOOKS) test(`a job record that could not be confirmed is said with the folder, also after a look at the model, and the files can be made again (${look})`, async () => {
  const { name } = savedPlate(`Record ${look}`), { who, p } = await start(look);
  let go = () => {};
  const free = new Promise<void>((r) => { go = r; });
  // What the server says of it for real is proven in app.steps.browser.test.ts.
  await p.route("**/api/shop", async (r) => { await free; await r.fulfill({ status: 500, json: { ok: false, recordingFailedIn: "shop/Synthetic Never lost - Run 7" } }); });
  const { make, drawings } = await toJob(p, name);
  await press(p, make, look);
  await drawings.getByRole("button", { name: "Making them" }).waitFor();
  await p.getByRole("button", { name: "Model", exact: true }).click();
  await Promise.all([p.waitForResponse("**/api/shop"), go()]);
  await frames(p);
  await use(p, "job");
  const said = drawings.getByRole("alert");
  assert.equal((await said.textContent())!.replace(/ I have looked$/, ""), "Shop files were written to shop/Synthetic Never lost - Run 7. The job history entry could not be confirmed. Retrying creates a new run.");
  assert.ok(await make.isEnabled(), "it can be made again");
  await seen(p, said, `${look}, a job record not confirmed`);

  // It is about this version and that folder, and it stays until somebody has looked.
  const other = savedPlate(`Record beside ${look}`), q = await again(who, p), panel = pane(q, "panel"), page = q.getByRole("region", { name: "Drawings", exact: true });
  const show = async (name: string) => { await openDesign(q, name); await q.keyboard.press("Control+s"); await panel.getByLabel("Find a design").waitFor(); };
  await show(other.name);
  assert.equal(await panel.getByText(/job history entry/).count(), 0, "never on another version");
  await q.getByRole("button", { name: "Close Open and save" }).click();
  await show(name);
  const kept = panel.getByRole("alert").filter({ hasText: "Run 7" });
  await kept.waitFor();
  await seen(q, kept, `${look}, a job record not confirmed, after the page was opened again`);
  await use(q, "job");
  const there = page.getByRole("alert").filter({ hasText: "Run 7" });
  await press(q, there.getByRole("button", { name: "I have looked" }), look);
  await there.waitFor({ state: "detached" });
  await q.getByRole("button", { name: "Model", exact: true }).click();
  await panel.getByLabel("Find a design").waitFor();
  assert.equal(await kept.count(), 0, "gone from both places at once");
  const r = await again(who, q);
  await openDesign(r, name);
  await use(r, "job");
  assert.equal(await r.getByText(/job history entry/).count(), 0);
  await who.close();
});

test("a missed backup belongs to its job: not on another job, still there after the panel is closed and the page opened again, until a save says its backup is made", async () => {
  const job = "Backup kept", first = savedPlate("One", job), beside = savedPlate("Two", job), third = savedPlate("Three", job), other = savedPlate("Elsewhere", "Another job"), { who, p } = await start("light");
  const wall = path.join(data, "no backup kept");
  fs.writeFileSync(wall, "");
  const missed = (q: Page) => pane(q, "panel").getByRole("alert").filter({ hasText: "Backup missed:" });
  const show = async (q: Page, name: string) => { await openDesign(q, name); await q.keyboard.press("Control+s"); await pane(q, "panel").getByLabel("Find a design").waitFor(); };
  try {
    process.env.IVALDI_BACKUP = wall;
    await openDesign(p, first.name);
    await (await change(p, "Its backup is missed")).click();
    await missed(p).waitFor();
    const pick = async (name: string) => { await p.getByLabel("Find a design").fill(name); await p.locator(".line .show").first().click(); await p.locator(".line.on .show").getByText(name).waitFor(); await built(p); };
    await pick(other.name);
    assert.equal(await missed(p).count(), 0, "never on another job, with the panel still open");
    await pick(beside.name);
    await p.getByRole("button", { name: "Close Open and save" }).click();
    await p.keyboard.press("Control+s");
    await missed(p).waitFor();
    await p.getByRole("button", { name: "Close Open and save" }).click();
    await show(p, other.name);
    assert.equal(await missed(p).count(), 0, "never on another job");
    const q = await again(who, p);
    await show(q, beside.name);
    await missed(q).waitFor(); // another piece of the same job: its record is the one that was not copied
    await use(q, "job");
    await q.getByRole("region", { name: "Drawings", exact: true }).getByRole("alert").filter({ hasText: "Backup missed:" }).waitFor();
    await q.getByRole("button", { name: "Model", exact: true }).click();
    // With no backup folder at all nothing was copied, so that settles nothing.
    process.env.IVALDI_BACKUP = "off";
    await (await change(q, "No backup folder")).click();
    await pane(q, "panel").getByText(/^Saved v2 as /).waitFor();
    assert.equal(await missed(q).count(), 1, "nothing was copied yet");
    process.env.IVALDI_BACKUP = path.join(data, "backup that works");
    await q.getByRole("button", { name: "Close Open and save" }).click();
    await use(q, "job");
    await q.getByRole("region", { name: "Drawings", exact: true }).getByRole("alert").filter({ hasText: "Backup missed:" }).waitFor();
    await q.getByRole("button", { name: "Model", exact: true }).click();
    // The same save again finds its version there and writes nothing, so nothing is copied and nothing is settled.
    await show(q, first.name);
    await (await change(q, "The very same change")).click();
    await pane(q, "panel").getByText(/^v2 was saved already/).waitFor();
    assert.equal(await missed(q).count(), 1, "still nothing copied");
    await q.getByRole("button", { name: "Close Open and save" }).click();
    await show(q, third.name);
    await (await change(q, "The backup is back")).click();
    await missed(q).waitFor({ state: "detached" });
  } finally { process.env.IVALDI_BACKUP = "off"; }
  await who.close();
});
