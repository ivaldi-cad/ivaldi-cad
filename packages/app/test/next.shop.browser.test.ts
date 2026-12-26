// Shop files, approval pictures and What changed on the new screen (step S4, piece B3): each line of the list by mouse in light
// and by keyboard in dark, at 1366 x 768; the same run and the same compare as on the old screen; and an answer that comes late,
// after another design was opened, is only ever about the version it was asked for (E48).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { Page, Route } from "playwright";
import { SCHEMA, sketchTools as T } from "@gerarden-cad/core";
import { contrast } from "./next.contrast.ts";
import { recordOf } from "./job-record.ts";
import { block, built, errors, frames, LOOKS, open, pane, person, plate, tidy, use, word } from "./next.page.ts";

const data = process.env.IVALDI_DATA!, shots = process.env.SHOTS;
// The tests' stand-in Blender: it writes a plain picture, in a render queue of this test's own.
process.env.BLENDER = path.resolve(import.meta.dirname, "../../render/test/stub-blender.mjs");
process.env.IVALDI_RENDER_QUEUE = path.join(data, "render-queue");
// The answers these tests take away or refuse are errors in the browser's own list, and nothing else may be.
after(() => assert.deepEqual(errors.filter((e) => !/status of (429|500|502)|net::ERR_FAILED/.test(e)), [], "nothing went wrong in any page"));

type Look = (typeof LOOKS)[number];
/** A plate and a block against it, fully sized: they pass every house rule, so shop files can be made of them. */
const withBlock = () => {
  const sketch = structuredClone(T.rectangle(T.newSketch("Pad outline", "front", [0, 0, 0]), [0, 0], [6, 4]).sketch);
  Object.assign(sketch.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 6 }, k7: { size: "l2", value: 4 } });
  return [plate("Shelf", [6, 0, 0.1196], 4, 4), sketch, { kind: "extrude", name: "Pad", sketch: "Pad outline", distance: 1 }];
};
/** A design saved in the data folder, as Save leaves it, and the name the list has for it. */
function put(job: string, item: string, drawn: object[] = [plate("Shelf", [0, 0, 0.1196], 24, 8)], version = "v1"): string {
  const file = path.join(data, "designs", "Synthetic", job, `${item} ${version}.json`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ schema: SCHEMA, customer: "Synthetic", job, item, version, qty: 1, template: "blank@1", params: {}, overrides: [], drawn }), { flag: "wx" });
  return `Synthetic: ${item} ${version}`;
}
const start = async (t: { after: (f: () => Promise<void>) => void }, look: Look = "light") => { const who = await person({ colorScheme: look, bypassCSP: true }); t.after(() => who.close()); return open(who); };
const panel = (p: Page) => pane(p, "panel");
/** Opens a design by its name. What is still said of another version may stay in the line of words. */
async function openDesign(p: Page, name: string): Promise<void> {
  if (!await p.getByLabel("Find a design").count()) await p.locator(".doc").click();
  await p.getByLabel("Find a design").fill(name);
  await p.locator(".line .show").first().click();
  await p.waitForFunction((n) => document.querySelector(".line.on .show")?.textContent?.startsWith(n), name);
  await built(p);
  await p.getByRole("button", { name: "Close Open and save" }).click();
}
const focused = (p: Page) => p.evaluate(() => { const e = document.activeElement as HTMLInputElement | null; return e?.labels?.[0]?.firstChild?.textContent ?? e?.textContent ?? ""; });
/** Opens a page of the window from the tools: by a click in Find, or by the keys alone. */
async function show(p: Page, name: string, look: Look = "light"): Promise<void> {
  if (await panel(p).locator("h2", { hasText: name === "Renders" ? "Approval pictures" : name }).count()) return; // the same tool again would close it
  await p.keyboard.press("Control+k");
  await p.keyboard.type(name);
  if (look === "light") await p.locator(".hit").first().click(); else await p.keyboard.press("Enter");
  await frames(p);
}
const shut = async (p: Page) => { await panel(p).locator(".x").click(); await frames(p); };
/** Holds back what the server answers a question, until let go. */
async function hold(p: Page, url: string, answer: (r: Route) => Promise<void>): Promise<{ asked: Promise<unknown>; go: () => Promise<void> }> {
  let go = () => {};
  const free = new Promise<void>((r) => { go = r; }), asked = p.waitForRequest(`**${url}`);
  await p.route(`**${url}`, async (r) => { await free; await answer(r); });
  return { asked, go: async () => { const back = p.waitForEvent("requestfinished", { predicate: (r) => r.url().endsWith(url) }).catch(() => {}); go(); await back; await frames(p); } };
}
const picture = async (p: Page, name: string) => { if (shots) await p.screenshot({ path: path.join(shots, `${name}.png`) }); };
/** The words and controls of the window as it stands: nothing covered, cut off, small or hard to see. */
const fine = async (p: Page, when: string) => { await tidy(p, when); await contrast(p, when, true); };
const inSight = (p: Page, name: string | RegExp) => panel(p).getByRole("button", { name }).evaluate((e) => { const r = e.getBoundingClientRect(), b = e.closest(".body")!.getBoundingClientRect(); return r.top >= b.top && r.bottom <= b.bottom; });
const runs = (job: string) => fs.readdirSync(path.join(data, "shop")).filter((f) => f.startsWith(`Synthetic ${job} - Run`));
const every = (dir: string) => (fs.readdirSync(dir, { recursive: true, withFileTypes: true })).filter((f) => f.isFile()).map((f) => path.relative(dir, path.join(f.parentPath, f.name)).split(path.sep).join("/")).sort();
const entries = (job: string) => fs.readFileSync(path.join(data, recordOf(data, `Synthetic ${job}`)), "utf8").trim().split("\n").map((l) => JSON.parse(l) as { kind: string; by: string; why: string; version: string; data: { files: { file: string }[] } });

for (const look of LOOKS) test(`shop files: which version, why, every file by its plain name, the folder and what to know (${look})`, { timeout: 120_000 }, async (t) => {
  const job = `Files ${look}`, name = put(job, `Foot ${look}`, withBlock()), p = await start(t, look), key = p.keyboard, box = (l: string) => panel(p).getByLabel(l, { exact: true });
  await openDesign(p, name);
  await show(p, "Shop files", look);
  assert.match((await panel(p).locator(".ask > p").first().textContent())!, new RegExp(`^For ${name}`), "one line says which version");
  assert.equal(await focused(p), "Your name", "the keyboard is in the first empty box");
  await panel(p).getByText("1 solid is not in the views of the whole piece, the saw list, the cover picture or the customer's approval set yet: Pad.").waitFor();
  await key.press("Enter");
  assert.equal(await panel(p).getByRole("alert").textContent(), "Type your name and why first: it goes in the job record.");
  await key.type("Tester");
  assert.equal(await panel(p).getByRole("alert").count(), 0, "gone as soon as it is typed");
  await key.press("Enter");
  assert.equal(await panel(p).getByRole("alert").textContent(), "Type why first: it goes in the job record.");
  assert.equal(await focused(p), "Why");
  await key.type("First batch");
  await fine(p, `${look}, before`);
  if (look === "light") await panel(p).getByRole("button", { name: "Make the shop files" }).click(); else { await box("Why").focus(); await key.press("Tab"); assert.equal(await focused(p), "Make the shop files"); await key.press("Enter"); }
  await panel(p).getByText("Being made. You can go on with the design.").waitFor();
  assert.equal(await focused(p), "Making them", "the keyboard stays where it was");
  await key.press("Enter"); // asks nothing twice
  const made = panel(p).getByRole("region", { name: "Shop results" });
  await made.or(panel(p).getByRole("alert")).first().waitFor({ timeout: 60_000 });
  assert.deepEqual(await panel(p).getByRole("alert").allTextContents(), []);
  const [dir] = runs(job), files = every(path.join(data, "shop", dir!));
  assert.equal(runs(job).length, 1);
  assert.match((await made.textContent())!, new RegExp(`Made in the data folder, in shop/${dir}\\.`));
  assert.deepEqual((await made.locator(".names .mono").allTextContents()).map((f) => f.replaceAll("\\", "/")).sort(), files, "every file that is there, and no other");
  assert.deepEqual(await made.locator("section h3").allTextContents(), ["Laser files", "Saw list and cut lists", "Steel and buy lists", "Drawings", "3D files", "Other files"]);
  for (const says of ["Saw list, to print", "Shop drawings", "STEP, for another CAD program", "GLB, to look at in 3D", "Steel to order", "Hardware and the rest to buy", "Each DXF is one part to cut"]) assert.ok((await made.textContent())!.includes(says), says);
  assert.match((await made.textContent())!, /What to know.*Pad: it is 1 in thick/s, "the run's own notes, with the solid by name");
  assert.doesNotMatch((await panel(p).textContent())!, /\$|price|cost/i);
  const last = entries(job).filter((e) => e.kind === "output");
  assert.deepEqual(last.map((e) => [e.by, e.why, e.version]), [["Tester", "First batch", "v1"]]);
  assert.ok(await inSight(p, "Make the shop files"), "the button is still there without a scroll");
  await fine(p, `${look}, made`);
  await picture(p, `b3-shop-files-${look}`);
  // All of the list is reached by the keys.
  await panel(p).getByRole("button", { name: "Make the shop files" }).focus(); await key.press("Tab");
  assert.ok(await made.evaluate((e) => e === document.activeElement), "the list is the next stop of the Tab key");
  await key.press("End");
  await p.waitForFunction(() => { const b = document.querySelector('[data-pane="panel"] .body')!; return b.scrollTop + b.clientHeight > b.scrollHeight - 20; });
  await fine(p, `${look}, the end of the list`);
});

test("the same shop run from both screens: the same files, letter for letter, and the same job record, but for the time", { timeout: 120_000 }, async (t) => {
  const name = put("Both", "Same"), p = await start(t);
  await openDesign(p, name);
  await use(p, "oldscreen"); await p.getByRole("button", { name: "Make shop files" }).click();
  const old = p.getByRole("region", { name: "Shop files" });
  await old.getByLabel("Your name").fill("Tester"); await old.getByLabel("Why").fill("Both ways"); await old.getByRole("button", { name: "Make them" }).click();
  await p.getByRole("region", { name: "Shop results" }).waitFor({ timeout: 60_000 });
  const listed = (await p.getByRole("region", { name: "Shop results" }).locator("pre").textContent())!.split("\n").sort();
  await p.getByRole("button", { name: "Try the new screen" }).click();
  await show(p, "Shop files");
  await panel(p).getByLabel("Your name", { exact: true }).fill("Tester"); await panel(p).getByLabel("Why", { exact: true }).fill("Both ways"); await p.keyboard.press("Enter");
  const made = panel(p).getByRole("region", { name: "Shop results" });
  await made.waitFor({ timeout: 60_000 });
  assert.deepEqual((await made.locator(".names .mono").allTextContents()).sort(), listed);
  const [one, two] = [1, 2].map((n) => path.join(data, "shop", `Synthetic Both - Run ${n}`)) as [string, string], files = every(one);
  assert.ok(files.length > 8);
  assert.deepEqual(every(two), files);
  const text = (dir: string, f: string) => fs.readFileSync(path.join(dir, f), "utf8").replace(/^FILE_NAME\(.*$/m, "");
  // A STEP file has the time in its FILE_NAME line; a PDF and a zip carry the time they were made in.
  for (const f of files.filter((f) => !/\.(pdf|zip)$/.test(f))) assert.equal(text(two, f), text(one, f), f);
  const [was, is] = entries("Both").filter((e) => e.kind === "output").map((e) => JSON.parse(JSON.stringify(e, (k, v) => (["at", "ts", "time", "prev", "hash", "n", "id", "chain"].includes(k) ? undefined : v)).replaceAll(/Run \d/g, "Run")) as { data: { files: { name: string; sha256?: string; bytes?: number }[] } });
  for (const e of [was!, is!]) for (const f of e.data.files) if (/\.(pdf|zip|step)$/.test(f.name)) { delete f.sha256; delete f.bytes; }
  assert.deepEqual(is, was);
});

test("Part of E48: asked for one version and answered after another design was opened: the answer is said by name, and shown only with its own version", { timeout: 120_000 }, async (t) => {
  const one = put("Late", "One"), two = put("Late", "Two"), p = await start(t);
  const FAULTS: [string, (r: Route) => Promise<void>, RegExp, string][] = [
    ["made", (r) => r.fulfill({ json: { ok: true, dir: "shop/Synthetic Late - Run 7", files: ["Laser/Late part - QTY 1.dxf"], notes: [] } }), / are made\. Open it and press Shop files to see them\.$/, "Late part - QTY 1"],
    ["refused", (r) => r.fulfill({ status: 400, json: { ok: false, refusal: '"Laser/One.dxf" could not be written: the disk is full. Nothing was kept.' } }), / were not made\. Open it and press Shop files to read why\.$/, "the disk is full"],
  ];
  await openDesign(p, one);
  await show(p, "Shop files");
  await panel(p).getByLabel("Your name", { exact: true }).fill("Tester");
  await panel(p).getByLabel("Why", { exact: true }).fill("For One alone");
  for (const [what, answer, says, inside] of FAULTS) {
    await p.unroute("**/api/shop");
    const late = await hold(p, "/api/shop", answer);
    await panel(p).getByRole("button", { name: "Make the shop files" }).click();
    await late.asked;
    await openDesign(p, two);
    await show(p, "Shop files");
    assert.equal(await panel(p).getByLabel("Why", { exact: true }).inputValue(), "", "the reason is the other version's");
    await panel(p).getByText(/^The shop files of Synthetic: One v1.* are being made\.$/).waitFor();
    assert.equal(await panel(p).getByRole("button", { name: "Make the shop files" }).getAttribute("aria-disabled"), "true", "one run at a time");
    await late.go();
    await p.waitForFunction(() => document.querySelector(".nx .word")?.textContent);
    assert.match((await word(p))!, says, what);
    assert.match((await word(p))!, /^The shop files of Synthetic: One v1/);
    assert.equal(await panel(p).getByText(inside).count(), 0, `${what}: never on another version`);
    assert.equal(await panel(p).getByText(says).count(), 1, "and it stays said in the panel until it was read");
    await shut(p);
    await openDesign(p, one);
    await show(p, "Shop files");
    await panel(p).getByText(inside).first().waitFor();
    if (what === "refused") assert.equal(await word(p), "", "read, so it is not said any more");
    assert.equal(await panel(p).getByLabel("Why", { exact: true }).inputValue(), "For One alone", "nothing typed is lost");
  }
  // Read, it is not said again over the other design.
  await openDesign(p, two);
  await show(p, "Shop files");
  assert.equal(await panel(p).getByText(/One v1/).count(), 0);
});

test("Part of E47: a server that is off, a page of markup and a refusal are said in words, stay when something else is looked at, and go with the next try", async (t) => {
  const name = put("Faults", "Off"), p = await start(t);
  await openDesign(p, name);
  await show(p, "Shop files");
  await panel(p).getByLabel("Your name", { exact: true }).fill("Tester");
  await panel(p).getByLabel("Why", { exact: true }).fill("Trying");
  const alert = panel(p).getByRole("alert"), make = panel(p).getByRole("button", { name: "Make the shop files" });
  let answer = (r: Route): Promise<void> => r.abort();
  await p.route("**/api/shop", (r) => answer(r));
  const FAULTS: [(r: Route) => Promise<void>, string][] = [
    [(r) => r.abort(), "Not made: Ivaldi CAD cannot reach its server. Start it again; your unsaved changes are still on this page."],
    [(r) => r.fulfill({ status: 502, contentType: "text/html", body: "<html><h1>Bad Gateway</h1></html>" }), "Not made: Ivaldi CAD's server had a problem and gave no reason. Try again; if it keeps happening, tell Dave."],
    [(r) => r.fulfill({ status: 429, json: { ok: false, refusal: "Shop files are already being made on this computer: wait for them to finish, then try again." } }), "Not made: Shop files are already being made on this computer: wait for them to finish, then try again."],
  ];
  for (const [f, says] of FAULTS) {
    answer = f;
    await make.click();
    await alert.getByText(says, { exact: true }).waitFor();
    assert.equal(await alert.count(), 1, "one at a time");
    await fine(p, says);
    await use(p, "cutlist"); await use(p, "rules"); await use(p, "oldscreen"); await p.getByRole("button", { name: "Try the new screen" }).click();
    await show(p, "Shop files");
    assert.equal(await alert.textContent(), says, "still there after a look elsewhere, the old screen too");
    assert.equal(await panel(p).getByLabel("Why", { exact: true }).inputValue(), "Trying");
  }
  // Changed since: it is still said of the version as it was saved, and why no files can be made now.
  await shut(p);
  await p.locator('.rule [data-step="Shelf"]').click(); await p.keyboard.press("Delete"); await p.locator(".doc small").waitFor();
  await show(p, "Shop files");
  assert.match((await panel(p).textContent())!, /as it was saved.*Save the unsaved changes first: shop files are made from a saved version/s);
  assert.equal(await alert.textContent(), FAULTS[2]![1]);
  assert.equal(await make.getAttribute("aria-disabled"), "true");
});

test("a long list of solids and of files never pushes the button out of sight, and what is not known says so", async (t) => {
  const many = Array.from({ length: 14 }, (_, i) => block(`Solid number ${i + 1} with a long name`, 2, 2, 1)).flat(), name = put("Long", "Many", [plate("Shelf"), ...many]), p = await start(t);
  await p.route("**/api/shop", (r) => r.fulfill({ json: { ok: true, dir: "shop/Synthetic Long - Run 1", files: Array.from({ length: 60 }, (_, i) => `Laser/Part ${i + 1} - QTY 1.dxf`), notes: ["One thing to know."] } }));
  await openDesign(p, name);
  await show(p, "Shop files");
  await panel(p).getByText("14 solids are not in").waitFor();
  assert.ok(await inSight(p, "Make the shop files"));
  await panel(p).getByLabel("Your name", { exact: true }).fill("Tester");
  await panel(p).getByLabel("Why", { exact: true }).fill("Many");
  await p.keyboard.press("Enter");
  await panel(p).getByText("Made: 60 files, in the list below.").waitFor();
  assert.ok(await inSight(p, "Make the shop files"));
  assert.equal(await panel(p).locator(".names li").count(), 60);
});

test("the Whole job page and the panel tell of one run: the reason typed there, the solids by name, and the same answer; rolled back, the solids are those of the whole piece", async (t) => {
  const name = put("Whole", "Whole foot", withBlock()), p = await start(t), sent: { why: string }[] = [];
  await p.route("**/api/shop", (r) => { sent.push(r.request().postDataJSON() as { why: string }); return r.fulfill({ status: 400, json: { ok: false, refusal: `Refused ${sent.length}.` } }); });
  await openDesign(p, name);
  for (const n of [2, 1]) { await p.locator(".marker").press("ArrowLeft"); await p.waitForFunction((n) => document.querySelector(".marker")?.getAttribute("aria-valuenow") === String(n), n); }
  await show(p, "Shop files");
  const says = "1 solid is not in the views of the whole piece, the saw list, the cover picture or the customer's approval set yet: Pad.";
  await panel(p).getByText(says).waitFor();
  await panel(p).getByLabel("Your name", { exact: true }).fill("Tester"); await panel(p).getByLabel("Why", { exact: true }).fill("Typed once");
  await use(p, "job");
  const drawings = p.getByRole("region", { name: "Drawings", exact: true });
  await drawings.getByText(says).waitFor();
  await drawings.getByRole("button", { name: "Make the shop files" }).click();
  await drawings.getByText("Refused 1.").waitFor();
  assert.deepEqual(sent.map((x) => x.why), ["Typed once"]);
  await p.getByRole("button", { name: "Model", exact: true }).click();
  assert.equal(await panel(p).getByRole("alert").textContent(), "Not made: Refused 1.");
  await panel(p).getByRole("button", { name: "Make the shop files" }).click();
  await panel(p).getByText("Not made: Refused 2.").waitFor();
  await use(p, "job");
  await drawings.getByText("Refused 2.").waitFor();
  assert.equal(await drawings.getByText("Refused 1.").count(), 0);
});

for (const look of LOOKS) test(`pictures: four of a saved version, that they take minutes, and one opens in a tab of its own (${look})`, { timeout: 120_000 }, async (t) => {
  const name = put(`Pictures ${look}`, `Seen ${look}`), p = await start(t, look);
  await openDesign(p, name);
  await show(p, "Renders", look);
  await panel(p).getByText(/takes a few minutes, and waits if another render is going/).waitFor();
  assert.equal(await focused(p), "Make the pictures");
  if (look === "light") await panel(p).getByRole("button", { name: "Make the pictures" }).click(); else await p.keyboard.press("Enter");
  await panel(p).getByText(/^Being made\. You can go on with the design\./).waitFor();
  // Something else is looked at meanwhile: it is said when they are there.
  await shut(p);
  await p.waitForFunction(() => /^The pictures of .* are made\. Press Renders to see them\.$/.test(document.querySelector(".nx .word")?.textContent ?? ""), undefined, { timeout: 60_000 });
  await show(p, "Renders", look);
  const all = panel(p).locator(".shots img");
  assert.deepEqual(await panel(p).locator(".shots span").allTextContents(), ["From the left", "Front", "From the right", "Back"]);
  await p.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>(".shots img")].every((i) => i.complete && i.naturalWidth > 0));
  assert.match((await all.first().getAttribute("alt"))!, new RegExp(`^${name}.*iso-left view$`));
  await fine(p, `${look}, the pictures`);
  await picture(p, `b3-pictures-${look}`);
  const tab = p.context().waitForEvent("page"), first = panel(p).locator(".shots a").first();
  if (look === "light") await first.click(); else { await first.focus(); await p.keyboard.press("Enter"); }
  assert.match((await tab).url(), /\/api\/picture\?f=renders/);
});

test("pictures that are refused say why, only with their own version", async (t) => {
  const one = put("Refused", "Alone"), here = put("Beside", "Beside it"), p = await start(t), make = panel(p).getByRole("button", { name: "Make the pictures" });
  const late = await hold(p, "/api/render", (r) => r.fulfill({ status: 400, json: { ok: false, refusal: "Blender is not on this computer." } }));
  await openDesign(p, one);
  await show(p, "Renders"); await make.click(); await late.asked;
  await openDesign(p, here);
  await show(p, "Renders");
  await late.go();
  assert.match((await word(p))!, /^The pictures of Synthetic: Alone v1.* were not made\. Open it and press Renders to read why\.$/);
  assert.equal(await panel(p).getByText("Blender is not on").count(), 0);
  await openDesign(p, one);
  await show(p, "Renders");
  assert.equal(await panel(p).getByRole("alert").textContent(), "Not made: Blender is not on this computer.");
});

test("Part of E48: two jobs with a piece of the same name and version: each shows its own pictures, and a press opens the picture that was shown, also after a render on the old screen", { timeout: 120_000 }, async (t) => {
  const north = put("Job north", "Twin name"), south = put("Job south", "Twin name", [plate("Other", [0, 0, 0.1196], 12, 6)]), p = await start(t), shots = panel(p).locator(".shots a");
  assert.equal(north, south, "two designs the list calls the same");
  const pick = async (n: number) => { await p.locator(".doc").click(); await p.getByLabel("Find a design").fill(north); await p.locator(".line .show").nth(n).click(); await p.locator(".line").nth(n).and(p.locator(".on")).waitFor(); await built(p); await p.getByRole("button", { name: "Close Open and save" }).click(); };
  const links = async () => { await shots.nth(3).waitFor({ timeout: 60_000 }); return shots.evaluateAll((all) => all.map((a) => [(a as HTMLAnchorElement).href, (a.querySelector("img") as HTMLImageElement).src])); };
  const opens = async (n: number) => { const tab = p.context().waitForEvent("page"); await shots.nth(n).click(); const q = await tab; await q.waitForLoadState(); const to = q.url(); await q.close(); return to; };
  await pick(0); await show(p, "Renders");
  await panel(p).getByRole("button", { name: "Make the pictures" }).click();
  const mine = await links();
  await pick(1);
  await use(p, "oldscreen"); await p.getByRole("button", { name: "Approval renders" }).click();
  await p.getByRole("region", { name: "Renders" }).getByRole("button", { name: "Render them" }).click();
  const theirs = p.getByRole("region", { name: "Renders" }).locator("figure a");
  await theirs.nth(3).waitFor({ timeout: 60_000 });
  const old = await theirs.evaluateAll((all) => all.map((a) => (a as HTMLAnchorElement).href));
  await p.getByRole("button", { name: "Try the new screen" }).click();
  await pick(0); await show(p, "Renders");
  assert.deepEqual(await links(), mine);
  for (const [i, [href, src]] of mine.entries()) { assert.equal(src, href); assert.ok(!old.includes(href!), "South's is another file"); if (!i) assert.equal(await opens(i), href); }
  // Taken away since: the press says so, and never opens another one.
  fs.rmSync(path.join(data, new URL(mine[1]![0]!).searchParams.get("f")!));
  const gone = p.context().waitForEvent("page"); await shots.nth(1).click(); const q = await gone; await q.waitForLoadState();
  assert.equal(await q.locator("body").textContent(), "That picture is not there any more. Open its version in Ivaldi and make the pictures again.");
});

/** Another program writes over a saved design. */
const replace = (job: string, item: string, w: number) => { const file = path.join(data, "designs", "Synthetic", job, `${item} v1.json`), d = JSON.parse(fs.readFileSync(file, "utf8")) as { drawn: object[] }; fs.writeFileSync(file, JSON.stringify({ ...d, drawn: [plate("Shelf", [0, 0, 0.1196], w, 8)] })); };
const HAS_CHANGED = "This file has changed since you opened it. Open it again, then ";

test("Part of E48: a file changed on the disk since it was opened: no files, pictures or compare of it on either screen until it is opened again, then of what it is now", { timeout: 120_000 }, async (t) => {
  const job = "Replaced", name = put(job, "Shelf"), v2 = put(job, "Shelf", [plate("Shelf", [0, 0, 0.1196], 30, 8)], "v2"), p = await start(t), alert = panel(p).getByRole("alert"), shopped = () => fs.existsSync(path.join(data, "shop")) ? runs(job) : [];
  await openDesign(p, name);
  await show(p, "Shop files");
  await panel(p).getByLabel("Your name", { exact: true }).fill("Tester"); await panel(p).getByLabel("Why", { exact: true }).fill("Of the 24");
  replace(job, "Shelf", 33);
  await panel(p).getByRole("button", { name: "Make the shop files" }).click();
  await alert.getByText(`Not made: ${HAS_CHANGED}make the files.`, { exact: true }).waitFor();
  await fine(p, "the file has changed");
  await picture(p, "b3-file-changed");
  await show(p, "Renders");
  await panel(p).getByRole("button", { name: "Make the pictures" }).click();
  await alert.getByText(`Not made: ${HAS_CHANGED}make the pictures.`, { exact: true }).waitFor();
  await show(p, "What changed");
  await panel(p).getByLabel("To", { exact: true }).selectOption({ label: "v2" });
  await alert.getByText(`The compare was refused: ${HAS_CHANGED}compare them.`, { exact: true }).waitFor();
  // The old screen says the same of the same page.
  await use(p, "oldscreen");
  await p.getByRole("button", { name: "Make shop files" }).click();
  const old = p.getByRole("region", { name: "Shop files" });
  await old.getByLabel("Your name").fill("Tester"); await old.getByLabel("Why").fill("Of the 24"); await old.getByRole("button", { name: "Make them" }).click();
  await old.getByRole("alert").getByText(`Not made: ${HAS_CHANGED}make the files.`, { exact: true }).waitFor();
  assert.deepEqual(shopped(), [], "nothing was made");
  await p.getByRole("button", { name: "Try the new screen" }).click();
  // Opened again: the same line of the list. What was said of the older one is gone, and the files are of what is on the screen.
  await openDesign(p, name);
  await show(p, "Shop files");
  assert.equal(await alert.count(), 0);
  assert.equal(await panel(p).getByLabel("Why", { exact: true }).inputValue(), "Of the 24", "the reason typed is still there");
  await panel(p).getByRole("button", { name: "Make the shop files" }).click();
  await panel(p).getByRole("region", { name: "Shop results" }).waitFor({ timeout: 60_000 });
  assert.match((await panel(p).locator(".made section").first().textContent())!, /33 x 8/);
  assert.equal(shopped().length, 1);
  // One that is not open is read again at once.
  replace(job, "Shelf", 40);
  await openDesign(p, v2); await show(p, "What changed");
  await p.waitForFunction(() => /40.*->.*30/.test(document.querySelector('[aria-label="The changes"]')?.textContent ?? ""));
});

test("a run whose answer got lost: the page asks what became of it and says which run it was; when nobody can say, neither does Ivaldi", { timeout: 120_000 }, async (t) => {
  const job = "Lost", name = put(job, "Lost one"), p = await start(t), UNSURE = "Ivaldi does not know whether the files were made. Look in the folder and the job record before you make them again.";
  await openDesign(p, name);
  await show(p, "Shop files");
  await panel(p).getByLabel("Your name", { exact: true }).fill("Tester"); await panel(p).getByLabel("Why", { exact: true }).fill("Lost");
  await p.route("**/api/shop", async (r) => { await r.fetch({ timeout: 60_000 }); await r.abort(); });
  await panel(p).getByRole("button", { name: "Make the shop files" }).click();
  await panel(p).getByRole("region", { name: "Shop results" }).getByText(`shop/Synthetic ${job} - Run 1`).waitFor({ timeout: 60_000 });
  assert.equal(await panel(p).getByRole("alert").count(), 0);
  assert.equal(runs(job).length, 1);
  // The server was started again just now (up 0: these answers can take under 10 ms together), or it does not come back.
  await p.unroute("**/api/shop"); await p.route("**/api/shop", (r) => r.abort());
  const LOST: ((r: Route) => Promise<void>)[] = [(r) => r.fulfill({ json: { ok: true, up: 0, state: "none" } }), (r) => r.abort()];
  for (const lost of LOST) {
    await p.unroute("**/api/shop-run?*"); await p.route("**/api/shop-run?*", lost);
    await panel(p).getByRole("button", { name: "Make the shop files" }).click();
    await panel(p).getByRole("alert").getByText(UNSURE, { exact: true }).waitFor({ timeout: 20_000 });
    await fine(p, "not known");
  }
  await use(p, "job");
  assert.equal(await p.getByRole("region", { name: "Drawings", exact: true }).getByRole("alert").textContent(), UNSURE);
  await p.getByRole("button", { name: "Model", exact: true }).click();
  await use(p, "oldscreen"); await p.getByRole("button", { name: "Make shop files" }).click();
  const old = p.getByRole("region", { name: "Shop files" });
  await old.getByLabel("Why").fill("Lost"); await old.getByRole("button", { name: "Make them" }).click();
  await old.getByRole("alert").getByText(UNSURE, { exact: true }).waitFor({ timeout: 20_000 });
});

for (const look of LOOKS) test(`the Whole job page asks who and why as Shop files does, and makes nothing without them (${look})`, async (t) => {
  const name = put(`Asked ${look}`, `Asked ${look}`), p = await start(t, look), sent: { by: string; why: string }[] = [], key = p.keyboard;
  await p.route("**/api/shop", (r) => { sent.push(r.request().postDataJSON() as (typeof sent)[number]); return r.fulfill({ status: 400, json: { ok: false, refusal: "Not in this test." } }); });
  await openDesign(p, name);
  await use(p, "job");
  const laser = p.getByRole("region", { name: "Laser", exact: true }), drawings = p.getByRole("region", { name: "Drawings", exact: true }), make = laser.getByRole("button", { name: "Make the shop files" });
  const press = async () => { if (look === "light") await make.click(); else { await make.focus(); await key.press("Enter"); } };
  await press();
  assert.equal(await laser.getByRole("alert").textContent(), "Type your name and why first: it goes in the job record.");
  assert.equal(await focused(p), "Your name");
  await key.type("Tester");
  for (const blank of ["   ", ""]) {
    await laser.getByLabel("Why", { exact: true }).fill(blank);
    await press();
    assert.equal(await laser.getByRole("alert").textContent(), "Type why first: it goes in the job record.");
  }
  const whole = (says: string) => laser.getByRole("alert").evaluate((e, says) => { const r = e.getBoundingClientRect(), b = e.closest(".scroll")!.getBoundingClientRect(); return e.textContent === says && r.top >= b.top - 1 && r.bottom <= b.bottom + 1; }, says);
  assert.ok(await whole("Type why first: it goes in the job record."), "in sight without a scroll");
  await fine(p, `${look}, what is still missing`);
  await picture(p, `b3-whole-job-why-${look}`);
  assert.deepEqual(sent, []);
  await laser.getByLabel("Why", { exact: true }).fill("For the shop");
  assert.equal(await drawings.getByLabel("Why", { exact: true }).inputValue(), "For the shop", "one reason, wherever it is typed");
  await press();
  await laser.getByText("Not made: Not in this test.").waitFor();
  assert.ok(await whole("Not made: Not in this test."), "in sight without a scroll");
  assert.deepEqual(sent.map(({ by, why }) => [by, why]), [["Tester", "For the shop"]]);
});

for (const look of LOOKS) test(`what changed: between any two saved versions, and to the work not saved yet, in the old screen's own words (${look})`, async (t) => {
  const job = `Changed ${look}`, name = put(job, "Tray");
  put(job, "Tray", [plate("Shelf", [0, 0, 0.1196], 30, 8)], "v2");
  const v3 = put(job, "Tray", [plate("Shelf", [0, 0, 0.1196], 30, 8), plate("Lip", [0, 0, 4], 30, 2)], "v3"), p = await start(t, look), region = panel(p).getByRole("region", { name: "The changes" });
  const ready = async () => { await p.waitForFunction(() => document.querySelector('[aria-label="The changes"]')?.getAttribute("aria-busy") === "false"); return (await region.locator("h3, li, p:not(.sr)").allTextContents()).map((l) => l.replace(/:$/, "")); };
  const from = panel(p).getByLabel("From", { exact: true }), to = panel(p).getByLabel("To", { exact: true });
  await openDesign(p, v3);
  await show(p, "What changed", look);
  assert.equal(await focused(p), "From");
  assert.deepEqual(await from.locator("option").allTextContents(), ["v1", "v2", "v3, open"]);
  const last = await ready();
  assert.ok(last.includes("What it did") && last.some((l) => /^Parts: 1 -> 2/.test(l)), last.join(" | "));
  assert.ok(!last.some((l) => /30/.test(l) && /24/.test(l)), "v2 to v3 only");
  await fine(p, `${look}, what changed`);
  await picture(p, `b3-what-changed-${look}`);
  // Any two: v1 to v3, by the keys on the dark run.
  if (look === "light") await from.selectOption({ label: "v1" }); else { await from.focus(); await p.keyboard.type("v1"); }
  await p.waitForFunction(() => /24.*->.*30/.test(document.querySelector('[aria-label="The changes"]')?.textContent ?? ""));
  assert.ok((await ready()).some((l) => /Parts: 1 -> 2/.test(l)));
  await use(p, "cutlist"); await show(p, "What changed", look);
  assert.equal(await from.locator("option:checked").textContent(), "v1", "the two that were picked stay picked");
  await to.selectOption({ label: "v1" });
  await panel(p).getByText("Pick two different versions.").waitFor();
  // The version before, word for word as the old screen has it.
  await openDesign(p, name); await openDesign(p, v3);
  await show(p, "What changed", look);
  await from.selectOption({ label: "v2" }); await to.selectOption({ label: "v3, open" });
  const mine = await ready();
  await use(p, "oldscreen"); await p.getByRole("button", { name: "What changed" }).click();
  const theirs = (await p.getByRole("region", { name: "What changed" }).locator("pre").textContent())!;
  assert.deepEqual(mine, theirs.split("\n").map((l) => l.trim().replace(/:$/, "")).filter(Boolean));
  await p.getByRole("button", { name: "Try the new screen" }).click();
  // And the work not saved yet, that follows what is done.
  await p.locator('.rule [data-step="Lip"]').click(); await p.keyboard.press("Delete"); await p.locator(".doc small").waitFor();
  await show(p, "What changed", look);
  await to.selectOption({ label: "Not saved yet" }); await from.selectOption({ label: "v3, open" });
  assert.ok((await ready()).some((l) => /^Parts: 2 -> 1/.test(l)));
  await use(p, "undo");
  await p.waitForFunction(() => !document.querySelector(".doc small"));
  await frames(p);
  assert.ok(!(await panel(p).textContent())!.includes("Parts: 2 -> 1"), "it does not stay when the change is taken back");
});

test("Part of E48: what changed: a late answer about other versions is not shown, and a refusal or a server that is off is said in words", async (t) => {
  const job = "Changed late", v1 = put(job, "Slow");
  const v2 = put(job, "Slow", [plate("Shelf", [0, 0, 0.1196], 30, 8)], "v2"), alone = put("Changed alone", "Alone too"), p = await start(t), changes = panel(p).getByRole("region", { name: "The changes" });
  await openDesign(p, v2);
  const late = await hold(p, "/api/compare", (r) => r.fulfill({ json: { ok: true, text: "Late: about v1 and v2." } }));
  await show(p, "What changed"); await late.asked;
  await openDesign(p, alone);
  await late.go();
  assert.equal(await p.getByText("Late: about").count(), 0);
  await show(p, "What changed");
  assert.match((await word(p))!, /There is no version before this one/);
  await p.unroute("**/api/compare");
  await p.route("**/api/compare", (r) => r.fulfill({ status: 400, json: { ok: false, refusal: "That version cannot be built." } }));
  await openDesign(p, v2); await show(p, "What changed");
  await changes.getByRole("alert").getByText("The compare was refused: That version cannot be built.").waitFor();
  await p.unroute("**/api/compare");
  await p.route("**/api/compare", (r) => r.abort());
  await panel(p).getByLabel("From", { exact: true }).selectOption({ label: "v2, open" }); await panel(p).getByLabel("To", { exact: true }).selectOption({ label: "v1" });
  await changes.getByRole("alert").getByText("The app could not get an answer from its server. Try again.").waitFor();
  assert.ok(v1);
});
