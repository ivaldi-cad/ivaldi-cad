// The second half of the new screen, piece by piece (step S3): drawing by hand and by typed sizes, the boxes beside the part,
// the timeline and its menu, the small toolbar, unsaved work brought back, and the whole job with files that are really made.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { Page } from "playwright";
import { SCHEMA } from "@gerarden-cad/core";
import { dxfIn } from "../../brep/src/index.ts";
import { readSize } from "../src/next/size.ts";
import { block, box, done, drag, errors, frames, middle, near, open, openFile, pane, person, plate, sides, size, SIZES, tidy, url, use, word } from "./next.page.ts";

after(() => assert.deepEqual(errors, [], "nothing went wrong in any page"));
const step = (p: Page, name: string) => p.locator(`.rule [data-step="${name}"]`);
const says = (p: Page, what: RegExp) => p.locator(".nx .word").filter({ hasText: what }).waitFor();
const small = (p: Page) => p.locator(".pickbar");
/** The design that is asked about just now, as the modeller gets it. */
const asked = (p: Page): { last: Record<string, any>[] } => { const got = { last: [] as Record<string, any>[] }; p.on("request", (r) => { if (r.url().endsWith("/api/solids")) got.last = r.postDataJSON().design.drawn; }); return got; };
/** Opens a file of these steps and puts the window it was opened from away, so that the piece stands in the middle. */
async function start(p: Page, item: string, drawn: object[]): Promise<void> {
  await openFile(p, item, drawn);
  await p.getByRole("button", { name: "Close Open and save" }).click();
  await done(p, drawn.length);
}
/** A block that stands on the ground, its left front corner held so that a changed width moves the other side. */
const held = (name: string, w: number, d: number, h: number) => { const [outline, pulled] = block(name, w, d, h) as [{ locks?: object }, object]; return [{ ...outline, locks: { ...outline.locks, k9: { fixed: "p1" } } }, { ...pulled, way: "toward" }]; };

test("a sketch is drawn by hand on the page it is seen on: a line that goes on until it closes, a circle, each to the nearest sixteenth; loose sizes are counted, fixed at once, changed by typing, and a shape is placed and taken out", async () => {
  const who = await person(), p = await open(who), sent = asked(p);
  await start(p, "By hand", [...held("Block", 6, 4, 1)]);
  await use(p, "plane");
  // A flat face seen through the planes is the one that is taken; a plane's own word takes the plane.
  const m = await middle(p);
  await p.mouse.move(m.x + 20, m.y + 15);
  assert.equal(await p.locator(".plane.hot").count(), 0, "the face lights up, not the plane before it");
  await p.mouse.click(m.x + 20, m.y + 15);
  await p.locator(".tools.drawing").waitFor();
  assert.equal(await sides(p), "top", "seen from straight above");
  await p.keyboard.press("l");
  const at: [number, number][] = [[-60, 40], [40, 38], [40, -50]]; // the second is a little off level, and is drawn level
  for (const [x, y] of at) { await p.mouse.move(m.x + x, m.y + y); await p.mouse.click(m.x + x, m.y + y); }
  await p.mouse.click(m.x + at[0]![0], m.y + at[0]![1]);
  await p.locator('.floats[data-stage="starts"]').waitFor();
  assert.equal(await p.locator(".over .shape.closed").count(), 1, "three lines, closed where they began");
  await p.keyboard.press("Escape");
  const loose = p.locator(".tools [role=status]");
  await loose.getByText(/\d+ sizes? loose/).waitFor();
  await use(p, "lock");
  await loose.getByText("Sizes set").waitFor();
  await p.keyboard.press("c");
  await p.mouse.click(m.x + 130, m.y - 20);
  await p.mouse.click(m.x + 150, m.y - 20); // where its size box stands: the click still ends the circle
  await p.keyboard.press("Escape");
  await size(p, "Across").waitFor();
  const across = await size(p, "Across").inputValue();
  assert.match(across, /^(\d+-)?\d+\/(2|4|8|16)$|^\d+$/, `${across} is to the sixteenth`);
  await size(p, "Across").fill("3/4");
  await p.keyboard.press("Enter");
  await size(p, "Place X").fill("4.5");
  await p.keyboard.press("Enter");
  await p.waitForFunction(() => document.querySelector<HTMLInputElement>('.floats [aria-label="Place X"]')?.value === "4-1/2");
  // A size that cannot be read is said and changes nothing.
  await size(p, "Across").fill("about 2");
  await p.keyboard.press("Enter");
  await says(p, /"about 2" is not a size here/);
  assert.equal(await size(p, "Across").getAttribute("aria-invalid"), "true");
  await size(p, "Across").fill("3/4");
  await p.keyboard.press("Enter");
  await use(p, "finish");
  await done(p, 3);
  const sketch = sent.last.at(-1)!, items = Object.values(sketch.items as Record<string, any>);
  assert.equal(items.filter((i) => i.line).length, 3);
  assert.equal(items.find((i) => i.circle).d, 0.75);
  assert.deepEqual([sketch.plane, sketch.at[2]], ["top", 1], "on the face that was clicked");
  for (const [x, y] of Object.values(sketch.points as Record<string, [number, number]>)) for (const n of [x, y]) near(n * 16, Math.round(n * 16), 1e-6, "every point is on a sixteenth");

  // The circle is taken out by clicking it and pressing Delete; the lines stay. In its size box Delete is only for the number,
  // and a number half typed is let go of by Esc before the box is.
  await step(p, "Sketch 1").dblclick();
  await size(p, "Across").waitFor();
  const [lines, rim] = await p.locator(".over .shape.closed").evaluateAll((all) => all.map((e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }));
  await p.mouse.click(lines!.x + lines!.w / 2, lines!.y + lines!.h);
  await size(p, "Width").waitFor();
  await p.mouse.click(rim!.x + rim!.w, rim!.y + rim!.h / 2);
  await size(p, "Across").waitFor();
  await p.keyboard.type("9");
  await p.keyboard.press("Escape");
  assert.equal(await size(p, "Across").inputValue(), "3/4");
  await p.keyboard.press("Delete");
  assert.equal(await p.locator(".over .shape.closed").count(), 2);
  await p.keyboard.press("Escape");
  assert.equal(await size(p, "Across").inputValue(), "3/4");
  await p.keyboard.press("Escape");
  await p.keyboard.press("Delete");
  await size(p, "Across").waitFor({ state: "detached" });
  assert.equal(await p.locator(".over .shape.closed").count(), 1);
  await who.close();
});

test("two sizes that fight each other: the last one is refused in words, and everything is as it was", async () => {
  const who = await person(), p = await open(who);
  const [outline, pulled] = held("Block", 6, 4, 1) as [{ locks: object }, object];
  await start(p, "Fight", [{ ...outline, locks: { ...outline.locks, k10: { size: "l1", value: 6 }, k11: { size: "l3", value: 6 } } }, pulled]);
  await step(p, "Block outline").dblclick();
  await size(p, "Width").first().fill("5"); // front and back are both set to 6
  await p.keyboard.press("Enter");
  await says(p, /^Width 5 does not fit the others, so it was taken back\. These locks fight/);
  assert.equal(await size(p, "Width").first().inputValue(), "6");
  assert.match((await step(p, "Block outline").textContent())!, /6 x 4/);
  assert.equal(await p.locator(".doc small").count(), 0, "nothing to save");
  await who.close();
});

test("the box beside the part: a gauge, a fraction and a minus sign, join and cut, the arrow pulled by the mouse, and a hole that stops part way; what cannot be done says why and keeps nothing", async () => {
  const who = await person(), p = await open(who), sent = asked(p);
  await start(p, "Boxes", [...held("Block", 6, 4, 1), { ...(block("Peg", 2, 2, 1)[0] as object), name: "Spare", at: [0, 0, 1], toward: true }]);
  await p.keyboard.press("e");
  await size(p, "Thick").waitFor();
  await says(p, /^A new part, 1 thick\.$/);
  await p.keyboard.type("nothing");
  assert.ok(await p.getByRole("button", { name: "Keep it" }).isDisabled(), "it cannot be kept");
  await p.keyboard.press("Enter");
  await says(p, /^"nothing" is not a named size or a setting\./);
  await size(p, "Thick").fill("1/2");
  await p.getByRole("button", { name: "Join" }).click();
  await says(p, /^Adds to Block, 1\/2 thick\.$/);
  await p.getByRole("button", { name: "Cut", exact: true }).click();
  await says(p, /^Cuts Block, 1\/2 deep\.$/);
  const goes = async (op: string, distance: number) => { for (let i = 0; i < 80 && (sent.last.at(-1)?.op !== op || sent.last.at(-1)?.distance !== distance); i++) await p.waitForTimeout(50); const { op: o, distance: d, way } = sent.last.at(-1)!; assert.deepEqual([o, d], [op, distance]); return way; };
  assert.equal(await goes("cut", 0.5), "away", "a cut goes into the part");
  assert.equal(sent.last.at(-1)!.into, "Block");
  await p.getByRole("button", { name: "New part" }).click();
  assert.equal(await goes("new", 0.5), "toward", "a new part stands on the page");
  await size(p, "Thick").fill("-1/4");
  assert.equal(await goes("new", 0.25), "away", "a minus sign turns it round");
  await size(p, "Thick").fill("1");
  assert.equal(await goes("new", 1), "toward");
  // The arrow, pulled: the size follows the hand, to the sixteenth.
  const hold = p.locator(".over.pull .hold"), b = (await hold.boundingBox())!;
  await drag(p, { x: b.x + b.width / 2, y: b.y + b.height / 2 }, 0, -40);
  const pulled = await size(p, "Thick").inputValue();
  assert.ok(readSize(pulled)! > 1, `${pulled}: pulled up is thicker`);
  assert.equal(await goes("new", readSize(pulled)!), "toward", "and still up");
  assert.match(pulled, /^(\d+-)?\d+\/(2|4|8|16)$|^\d+$/, `${pulled} is to the sixteenth`);
  await size(p, "Thick").fill("3/4");
  await p.keyboard.press("Enter");
  assert.equal((await done(p, 4)).at(-1), "Extrude 1 3/4 thick");

  await p.keyboard.press("e");
  await says(p, /Every closed sketch is used already/);
  await p.keyboard.press("h");
  await size(p, "Deep").fill("1/4");
  const m = await middle(p);
  await p.mouse.click(20, m.y + 200); // beside the part: nothing there to drill
  assert.equal(await p.getByRole("group", { name: "Hole" }).count(), 1);
  await p.mouse.click(m.x - 20, m.y);
  await size(p, "X").waitFor();
  await says(p, /1\/4 deep/);
  await size(p, "Size").fill("0");
  assert.ok(await p.getByRole("button", { name: "Keep it" }).isDisabled());
  await size(p, "Size").fill("1/2");
  await p.keyboard.press("Enter");
  await done(p, 6);
  assert.deepEqual([sent.last.at(-1)!.kind, sent.last.at(-1)!.depth, sent.last.at(-2)!.kind], ["hole", 0.25, "sketch"]);
  await who.close();
});

test("the part stays in sight and the view where you left it while the modeller works on a typed size", async () => {
  const who = await person(), p = await open(who);
  await start(p, "Still", held("Block", 6, 4, 1));
  await p.locator(".view canvas").first().focus();
  for (let i = 0; i < 4; i++) await p.keyboard.press("ArrowRight"); // turned by the person
  await step(p, "Block").dblclick();
  await size(p, "Thick").waitFor();
  await p.waitForTimeout(400);
  const watch = p.evaluate(async () => {
    const saw = new Set<string>(), t0 = performance.now(), v = document.querySelector<HTMLElement>(".view")!;
    while (performance.now() - t0 < 2000) { saw.add(`${v.dataset.shown} ${document.querySelector(".nx .cube path")!.getAttribute("d")!.replace(/\d+\.\d+/g, (n) => Number(n).toFixed(1))}`); await new Promise((d) => requestAnimationFrame(d)); }
    return [...saw];
  });
  await size(p, "Thick").fill("1-1/2");
  await p.waitForTimeout(700);
  await size(p, "Thick").fill("2");
  const saw = await watch;
  assert.equal(saw.length, 1, `one part and one view all along: ${saw.map((x) => x.slice(0, 40)).join(" / ")}`);
  assert.match(saw[0]!, /^1 /);
  await who.close();
});

test("the timeline: the marker by mouse and by key, a step opened by a double click or its menu, turned off and on, moved, refused a delete that something stands on, and a step this screen does not know opens in the old one", async () => {
  const who = await person(), p = await open(who), shown = (n: number) => p.locator(`.view[data-shown="${n}"]`).waitFor();
  await start(p, "Steps", [{ kind: "member", name: "Floor", stock: "tube 1x1 16ga", from: [0, 0, 0], to: [8, 0, 0] }, ...held("Block", 6, 4, 1), plate("Lid", [0, 0, 4])]);
  await shown(3);
  const marker = p.getByRole("slider", { name: "Built up to here" }), at = () => marker.getAttribute("aria-valuenow");
  const from = (await marker.boundingBox())!, to = (await step(p, "Floor").boundingBox())!;
  await drag(p, { x: from.x + from.width / 2, y: from.y + from.height / 2 }, to.x + to.width + 4 - (from.x + from.width / 2), 0);
  assert.equal(await at(), "1");
  await shown(1);
  assert.ok(await step(p, "Lid").evaluate((e) => e.classList.contains("later")), "what comes after stands back");
  await marker.press("End");
  assert.equal(await at(), "4");
  await shown(3);

  const menu = async (name: string, item: string) => { await step(p, name).click({ button: "right" }); await p.getByRole("menu", { name }).getByRole("menuitem", { name: item }).click(); };
  await menu("Block", "Turn off");
  await step(p, "Block").getByText("off").waitFor();
  await shown(2);
  await step(p, "Block").dblclick();
  await says(p, /Block is turned off\. Turn it on first/);
  await menu("Block", "Turn on");
  await shown(3);
  await menu("Lid", "Move earlier");
  assert.deepEqual((await done(p, 4)).map((x) => x.split(" ")[0]), ["Floor", "Block", "Lid", "Block"], "Lid stands before the block now");
  await menu("Block outline", "Delete");
  await says(p, /Block is made from Block outline\. Delete that first, or turn Block outline off\./);
  assert.equal(await p.locator(".rule [data-step]").count(), 4);
  await menu("Lid", "Rename");
  await says(p, /Rename comes later/);
  await menu("Floor", "Roll to here");
  await shown(1);
  await menu("Floor", "Roll to the end");
  await shown(3);
  await step(p, "Lid").press("Shift+F10");
  await p.getByRole("menu", { name: "Lid" }).waitFor();
  await p.keyboard.press("Escape");
  await step(p, "Lid").click();
  await p.keyboard.press("Delete");
  await shown(2);
  await menu("Floor", "Edit");
  await p.locator("[data-pane=plate]").getByText("Editing Floor").waitFor();
  assert.equal(await p.locator(".app.next").count(), 1, "it opens here (step S4, piece A3)");
  assert.equal(await p.getByLabel("Name", { exact: true }).inputValue(), "Floor");
  await who.close();
});

for (const view of SIZES) test(`the small toolbar at ${view.width} x ${view.height}: for a face, a part, a step and a sketch, with its size and only the tools for it, inside the window and clear of every panel`, async () => {
  const who = await person({ viewport: view }), p = await open(who);
  await start(p, "Pick", [...held("Block", 6, 4, 1), { ...(block("Peg", 2, 2, 1)[0] as object), name: "Spare", at: [0, 0, 1], toward: true }]);
  const has = async (name: string, tools: string[], big?: string) => {
    await small(p).getByText(name, { exact: true }).waitFor();
    assert.deepEqual(await small(p).locator("[data-tool]").evaluateAll((all) => all.map((e) => (e as HTMLElement).dataset.tool)), tools, name);
    if (big) assert.equal(await small(p).locator(".num").textContent(), big);
    await tidy(p, name);
  };
  const m = await middle(p);
  await p.mouse.click(m.x + 60, m.y - view.height / 16); // the top of a block stands above the middle of the piece
  await has("Top of Block", ["plane", "hole", "extrude", "pull", "shell"], "1");
  await pane(p, "tree").locator(".row .pick").first().click();
  await has("Block", ["edit", "pattern", "combine", "hide"], "1");
  await step(p, "Spare").click();
  await has("Spare", ["edit", "extrude", "off", "del"]);
  await step(p, "Block").click();
  await has("Block", ["edit", "pattern", "off", "del"], "1");
  await small(p).locator(".num").click();
  await size(p, "Thick").waitFor();
  await p.keyboard.press("Escape");
  await p.keyboard.press("Escape");
  await small(p).waitFor({ state: "detached" });
  await who.close();
});

test("a tool that works here and cannot be used yet says what it needs", async () => {
  const who = await person(), p = await open(who);
  await start(p, "Nothing yet", [plate("Floor")]);
  for (const [key, what] of [["e", /This needs a closed sketch first/], ["h", /This needs a solid first/], ["Delete", /Pick a part or a step of the timeline first/], ["f", /This needs a solid first/]] as const) {
    await p.keyboard.press("Escape"); // what was said before is gone
    await p.locator(".nx .word").getByText(/first/).waitFor({ state: "detached" });
    await p.keyboard.press(key);
    await says(p, what);
  }
  await who.close();
});

test("work that was not saved is offered back in the new screen, with the sketch and the part made here", async () => {
  const who = await person();
  let p = await open(who);
  const before = await p.locator(".doc b").textContent(), n = await p.locator(".rule [data-step]").count();
  await use(p, "plane");
  await p.getByRole("button", { name: "Draw on the ground plane" }).waitFor();
  await p.keyboard.press("Enter");
  await p.locator(".tools.drawing").waitFor();
  await p.keyboard.press("r");
  await p.keyboard.type("0"); await p.keyboard.press("Tab"); await p.keyboard.type("0"); await p.keyboard.press("Enter");
  // The start is still there to change while the sizes are typed.
  await p.keyboard.type("5"); await p.keyboard.press("Tab"); await p.keyboard.type("3"); await p.keyboard.press("Tab"); await p.keyboard.type("-1"); await p.keyboard.press("Enter");
  await p.locator('.floats[data-stage="starts"]').waitFor();
  await p.keyboard.press("e");
  await size(p, "Thick").fill("2");
  await p.keyboard.press("Enter");
  await done(p, n + 2);
  await p.locator(".doc small").waitFor();
  await p.waitForTimeout(500); // the browser writes it down a moment later
  await p.close({ runBeforeUnload: false });
  p = await open(who);
  assert.equal(await p.locator(".doc b").textContent(), before);
  assert.equal(await p.locator(".rule [data-step]").count(), n, "as it was saved, until you say so");
  const offer = p.getByRole("status", { name: "Work that was not saved" });
  await offer.getByText(/not saved/).waitFor();
  await tidy(p, "work offered back");
  await offer.getByRole("button", { name: "Bring them back" }).click();
  assert.deepEqual((await done(p, n + 2)).slice(-2), ["Sketch 1 5 x 3", "Extrude 1 2 thick"]);
  await step(p, "Sketch 1").dblclick();
  await size(p, "Place X").waitFor();
  assert.deepEqual([await size(p, "Place X").inputValue(), await size(p, "Place Y").inputValue()], ["-1", "0"]);
  await offer.waitFor({ state: "detached" });
  await who.close();
});

for (const view of SIZES) test(`the whole job at ${view.width} x ${view.height}: a real piece's laser parts, cut list and rules side by side, and the shop files really made from the saved version`, async () => {
  const who = await person({ viewport: view }), p = await open(who), item = `Shelf ${view.width}`;
  await start(p, item, [plate("Shelf", [0, 0, 0.1196], 24, 8), plate("Back", [0, 8, 0], 24, 6, "front"), plate("Spare", [0, 0, 9])]);
  await step(p, "Spare").click();
  await p.keyboard.press("Delete");
  await done(p, 2);
  await use(p, "job");
  const tile = (name: string) => p.getByRole("region", { name, exact: true });
  assert.equal(await tile("Laser").locator("li").count(), 2);
  assert.equal(await tile("Laser").locator("li svg").count(), 2, "each with its own outline");
  assert.match((await tile("Drawings").textContent())!, /[Ss]ave/, "a design that is not saved has no files yet");
  await tidy(p, "the whole job");
  const tiles = await p.locator(".whole .tile").evaluateAll((all) => all.map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }));
  tiles.forEach((a, i) => tiles.slice(i + 1).forEach((b) => assert.ok(Math.min(a[2]!, b[2]!) <= Math.max(a[0]!, b[0]!) || Math.min(a[3]!, b[3]!) <= Math.max(a[1]!, b[1]!), "no tile lies over another")));
  await tile("Laser").getByRole("button", { name: "Send to the laser" }).click();
  await says(p, /Sending to a machine comes later/);
  const model = await box(p, ".t-model");
  for (const what of [".nx .cube", ".nx .word"]) { const r = await box(p, what); assert.ok(r.x >= model.x && r.y >= model.y && r.x + r.width <= model.x + model.width + 1 && r.y + r.height <= model.y + model.height + 1, `${what} stands on the model, off the tiles`); }
  await use(p, "files");
  await p.getByLabel("Your name").fill("Test");
  await p.getByLabel("Why").fill("Files for the shop");
  await p.getByRole("button", { name: /^Save as/ }).click();
  await p.waitForFunction(() => !document.querySelector(".doc small"));
  if (!await p.locator(".whole").count()) await use(p, "job");
  await tile("Laser").getByLabel("Why", { exact: true }).fill("Files for the shop");
  await tile("Laser").getByRole("button", { name: "Make the shop files" }).click();
  await tile("Drawings").locator(".names li").first().waitFor({ timeout: 120_000 }); // the server starts a browser of its own to print the drawings
  const dxf = await tile("Laser").locator(".names li").allTextContents(), pdf = await tile("Drawings").locator(".names li").allTextContents();
  assert.ok(dxf.length >= 2 && dxf.every((f) => /\.dxf$/i.test(f)), dxf.join());
  assert.ok(pdf.length >= 1 && pdf.every((f) => /\.pdf$/i.test(f)), pdf.join());
  const dir = (await tile("Laser").locator(".names + .fine").textContent())!.replace(/^In /, "");
  for (const f of [...dxf, ...pdf]) assert.ok(fs.statSync(path.join(process.env.IVALDI_DATA!, dir, f)).size > 0, f);
  await p.getByRole("button", { name: "Model", exact: true }).click();
  await p.locator(".tools").first().waitFor();
  await who.close();
});

test("a size that is refused says why until something else is said, also when the answer to the size before it comes later (step S12)", async () => {
  const who = await person(), p = await open(who), about = /"about 2" is not a size here/;
  await start(p, "Quick sizes", block("Plate", 6, 4, 1));
  await use(p, "plane");
  await p.getByRole("button", { name: "Draw on the ground plane" }).press("Enter");
  await p.locator(".tools.drawing").waitFor();
  await p.keyboard.press("c");
  await size(p, "Centre X").fill("20"); await size(p, "Centre Y").fill("2"); await p.keyboard.press("Enter");
  await size(p, "Across").fill("3/4"); await p.keyboard.press("Enter");
  await p.keyboard.press("Escape");
  await size(p, "Place X").waitFor();
  /** One size is kept, the next is refused, and only then the solver answers the first: as it would, or with this. */
  const late = async (x: string, answer?: object) => {
    let go!: () => void; const seen = new Promise<void>((r) => { go = r; });
    await p.route("**/api/solve", async (r) => { const got = await r.fetch(); await seen; await r.fulfill(answer ? { json: answer } : { response: got }); }, { times: 1 });
    const answered = p.waitForResponse("**/api/solve");
    await size(p, "Place X").fill(x); await p.keyboard.press("Enter");
    await size(p, "Across").fill("about 2"); await p.keyboard.press("Enter");
    await says(p, about);
    go();
    await (await answered).finished();
    await frames(p);
  };
  await late("4.5");
  assert.match((await word(p))!, about, "the answer wipes nothing that was said since");
  assert.equal(await size(p, "Place X").inputValue(), "4-1/2");
  // The solver refuses the first one: both are said, so neither size is changed back or left red without a word.
  await late("7", { ok: false, refusal: "It cannot be there." });
  assert.match((await word(p))!, /"about 2" is not a size here.*It cannot be there\./);
  assert.equal(await size(p, "Place X").inputValue(), "4-1/2", "taken back");
  await size(p, "Across").fill("1/2"); await p.keyboard.press("Enter");
  await p.locator(".nx .word").filter({ hasNotText: about }).waitFor();
  await who.close();
});

test("a size undone before the solver has answered stays undone when the answer comes, and Redo gives it again, in whatever order they come (step S12)", async () => {
  const who = await person(), p = await open(who), A = "Block outline", B = "Slab outline";
  await start(p, "Quick undo", [...held("Block", 6, 4, 1), ...held("Slab", 3, 2, 1)]);
  let gate = Promise.resolve(), asks = 0, refused = false;
  await p.route("**/api/solve", async (r) => {
    asks++;
    const wait = gate, got = await r.fetch();
    await wait;
    await r.fulfill(refused ? { json: { ok: false, refusal: "It cannot be there." } } : { response: got }).catch(() => {});
  });
  const edit = async (name: string) => { await step(p, name).dblclick(); await size(p, "Width").waitFor(); await p.locator(".tools.drawing").waitFor(); };
  const sketch = async (name: string, words: RegExp | string) => { await step(p, name).locator(".mono").filter({ hasText: words }).waitFor(); await done(p, 4); };
  /** These sizes are typed and the sketch is left, all before the solver answers. Gives back what lets the answers come. */
  const typed = async (...sizes: [string, string][]) => {
    await edit(A);
    await p.locator(".tools [role=status]").getByText(/loose|Sizes set/).waitFor(); // it has answered for the sketch as it was
    let go!: () => void;
    gate = new Promise((r) => { go = r; });
    for (const [label, n] of sizes) { await size(p, label).fill(n); await p.keyboard.press("Enter"); }
    await use(p, "finish");
    return async () => { const last = asks; go(); gate = Promise.resolve(); await p.waitForLoadState("networkidle"); await frames(p); return asks - last; };
  };
  const undone = () => p.locator('[data-tool="undo"]').isDisabled();

  let answer = await typed(["Width", "7"]);
  await use(p, "undo");
  await sketch(A, "6 x 4");
  assert.equal(await answer(), 0, "nothing goes round");
  await sketch(A, "6 x 4");
  assert.match((await word(p))!, /^Undid/, "the answer wipes nothing that was said since");
  await use(p, "redo");
  await sketch(A, "7 x 4");
  await use(p, "undo");
  await sketch(A, "6 x 4");
  assert.ok(await undone(), "the size and its answer are one change");

  answer = await typed(["Width", "8"]);
  await use(p, "undo"); await use(p, "redo");
  await answer();
  await sketch(A, "8 x 4");
  await use(p, "undo");

  answer = await typed(["Width", "9"], ["Height", "5"]);
  await use(p, "undo");
  await answer();
  await sketch(A, "9 x 4");
  await use(p, "redo");
  await sketch(A, "9 x 5");
  await use(p, "undo"); await use(p, "undo");

  answer = await typed(["Width", "10"]);
  await edit(B);
  await answer();
  await use(p, "finish");
  await sketch(A, "10 x 4");
  await use(p, "undo");

  answer = await typed(["Width", "11"]);
  await use(p, "oldscreen");
  await p.keyboard.press("Control+z"); await p.keyboard.press("Control+y");
  await answer();
  await p.getByRole("button", { name: "Try the new screen" }).click();
  await sketch(A, "11 x 4");
  await use(p, "undo");

  // Redo gives a size that the solver then refuses: it is taken back and said, as when it was typed.
  answer = await typed(["Width", "12"]);
  await use(p, "undo");
  await answer();
  refused = true;
  await use(p, "redo");
  await says(p, /It cannot be there\./);
  await sketch(A, "6 x 4");
  assert.ok(await undone());
  await who.close();
});

/** A sketch 4 deep that nothing is made from, both its sides set to 4, open with its answers held back until "go". */
async function heldSketch(p: Page, item: string, wide = 6) {
  const outline = block("Spare", wide, 4, 1)[0] as { locks: object };
  await start(p, item, [plate("Shelf"), { ...outline, at: [10, 0, 0], locks: { ...outline.locks, k8: { size: "l2", value: 4 }, k9: { size: "l4", value: 4 } } }]);
  const S = "Spare outline", shut: (() => void)[] = [];
  let gate: Promise<void> | undefined, holds = 0, answer: object | undefined;
  await p.route("**/api/solve", async (r) => {
    const a = answer, wait = gate, got = await r.fetch();
    if (wait) { holds++; await wait; holds--; }
    await r.fulfill(a ? { json: a } : { response: got }).catch(() => {});
  });
  const go = async () => { gate = undefined; for (const ok of shut.splice(0)) ok(); await p.waitForLoadState("networkidle"); await frames(p); };
  return { S, go,
    /** Types these before any answer comes, which is this one for all of them when it is given. */
    type: async (sizes: [string, string][], say?: object) => {
      if (!await p.locator(".tools.drawing").count()) await step(p, S).dblclick();
      await p.locator(".tools [role=status]").getByText(/loose|Sizes set/).waitFor();
      gate ??= new Promise((ok) => shut.push(ok)); answer = say;
      for (const [label, n] of sizes) { await size(p, label).first().fill(n); await p.keyboard.press("Enter"); }
    },
    answers: (a?: object) => { answer = a; },
    /** From now on answers come at once; those held back stay held. */
    free: () => { gate = undefined; answer = undefined; },
    /** Waits until a question that was asked is really held back. */
    met: async () => { while (!holds) await p.waitForTimeout(20); },
    is: async (words: string) => { await step(p, S).locator(".mono").filter({ hasText: words }).waitFor(); },
  };
}
const off = (p: Page, id: string) => p.locator(`[data-tool="${id}"]`).isDisabled();

test("sizes typed quickly are worked out in the order they were typed: an impossible one falls out alone, and each good one is one Undo (step S12a)", async () => {
  const who = await person(), p = await open(who), { S, go, type, is } = await heldSketch(p, "In order");
  // Good, impossible, good; then impossible first.
  for (const [sizes, stops] of [
    [[["Width", "7"], ["Height", "5"], ["Width", "8"]], ["8 x 4", "7 x 4", "6 x 4"]],
    [[["Height", "5"], ["Width", "9"]], ["9 x 4", "6 x 4"]],
  ] as [[string, string][], string[]][]) {
    await type(sizes);
    await go();
    await is(stops[0]!);
    assert.match((await word(p))!, /^Height 5 does not fit the others, so it was taken back\. These locks fight: [^.]*\. Take one off\.$/);
    assert.equal(await size(p, "Width").first().inputValue(), stops[0]!.split(" ")[0]);
    assert.equal(await size(p, "Height").first().inputValue(), "4");
    await use(p, "finish");
    for (const stop of stops.slice(1)) { await use(p, "undo"); await is(stop); }
    assert.ok(await off(p, "undo"), "one Undo for each good size");
    for (const stop of stops.toReversed().slice(1)) { await use(p, "redo"); await is(stop); }
    assert.ok(await off(p, "redo"));
    for (const _ of stops.slice(1)) await use(p, "undo");
    await is("6 x 4");
  }
  assert.equal(await step(p, S).count(), 1);
  await who.close();
});

test("a size typed again before the solver has answered takes the place of the one before it at once: refused, it goes back to the last sketch that was right, and Undo lands on the one before, which is asked then, on the old screen too (step S12a)", async () => {
  const who = await person(), p = await open(who), { go, type, free, met, is } = await heldSketch(p, "Typed again"), asked: string[] = [];
  const width = (body: string) => String((Object.values(JSON.parse(body).sketch.locks) as { size?: string; value?: number }[]).find((l) => l.size === "l1")?.value ?? "none");
  p.on("request", (r) => { if (r.url().endsWith("/api/solve")) asked.push(width(r.postData()!)); });
  await p.route("**/api/solve", (r) => (width(r.request().postData()!) === "99" ? r.fulfill({ json: { ok: false, refusal: "It cannot be there." } }) : r.fallback()));
  const box = (label: string) => size(p, label).first(), put = async (label: string, n: string) => { await box(label).fill(n); await p.keyboard.press("Enter"); };

  // The answer for 7 is held back, and the next one is refused.
  await type([["Width", "7"]]);
  await met(); free();
  await put("Width", "99");
  await says(p, /^Width 99 was taken back\. The sketch was refused: It cannot be there\.$/);
  await is("6 x 4");
  assert.equal(await box("Width").inputValue(), "6");
  await use(p, "finish");
  assert.ok(await off(p, "undo"), "nothing is left of either");
  assert.equal(await p.locator(".doc small").count(), 0, "nothing is left to save");
  await go();
  await is("6 x 4");

  // The next one is good. Undo gives 7, which is asked now and drawn at its size, and Redo is still there.
  await type([["Width", "7"]]);
  await met(); free();
  await put("Width", "9");
  await is("9 x 4");
  await go();
  await is("9 x 4");
  await use(p, "finish");
  await use(p, "undo"); await is("7 x 4");
  await use(p, "redo"); await is("9 x 4");
  await use(p, "undo"); await is("7 x 4");
  await use(p, "undo"); await is("6 x 4");
  assert.ok(await off(p, "undo"));

  // The same on the old screen, which has no screen of ours to ask for it.
  await type([["Width", "7"], ["Width", "9"]]);
  await go();
  await is("9 x 4");
  await use(p, "finish"); await use(p, "oldscreen");
  asked.length = 0;
  await p.keyboard.press("Control+z");
  await p.waitForLoadState("networkidle");
  assert.deepEqual(asked, ["7"]);
  await p.getByRole("button", { name: "Try the new screen" }).click();
  await is("7 x 4");
  assert.deepEqual(asked, ["7"], "it is right already");
  await use(p, "undo"); await is("6 x 4");
  await who.close();
});

test("sizes of other boxes between the two keep going in order, each by itself, and a save meanwhile holds the newest (step S12a)", async () => {
  const who = await person(), p = await open(who), { S, go, type, is } = await heldSketch(p, "Boxes between"), panel = pane(p, "panel"), asked: string[] = [];
  const width = (body: string) => String((Object.values(JSON.parse(body).sketch.locks) as { size?: string; value?: number }[]).find((l) => l.size === "l1")?.value ?? "none");
  p.on("request", (r) => { if (r.url().endsWith("/api/solve")) asked.push(width(r.postData()!)); });
  await p.route("**/api/solve", (r) => (width(r.request().postData()!) === "99" ? r.fulfill({ json: { ok: false, refusal: "It cannot be there." } }) : r.fallback()));
  /** What the boxes say when the sketch is opened again. A corner that is not held moves with the width, so then it is only not at 12. */
  const reads = async (...want: string[]) => { await step(p, S).dblclick(); for (const [i, label] of ["Width", "Place X", "Place Y"].entries()) await p.waitForFunction(([l, v]) => (document.querySelector(`.sz[aria-label="${l}"]`) as HTMLInputElement | null)?.value.match(`^(${v})$`), [label, want[i]!]); await use(p, "finish"); };

  // 7 is asked, then typed again: the place is asked without it, and 9 with the place.
  await type([]); await go(); asked.length = 0;
  await type([["Width", "7"], ["Place X", "12"], ["Width", "9"]]);
  await go();
  await is("9 x 4");
  assert.deepEqual(asked, ["7", "none", "9"]);
  await use(p, "finish"); await reads("9", "12", "0");
  await use(p, "undo"); await is("7 x 4"); await reads("7", "12", "0");
  await use(p, "undo"); await is("7 x 4"); await reads("7", "-.*", "0");
  await use(p, "redo"); await use(p, "redo"); await is("9 x 4"); await reads("9", "12", "0");
  for (const _ of "123") await use(p, "undo");
  await is("6 x 4");
  assert.ok(await off(p, "undo"));

  // Refused, it takes the one it took the place of along, and leaves the other box alone.
  await type([["Width", "7"], ["Place X", "12"], ["Width", "99"]]);
  await go();
  await says(p, /^Width 99 was taken back/);
  await use(p, "finish");
  await is("6 x 4"); await reads("6", "12", "0");
  await use(p, "undo"); await reads("6", "0", "0");
  assert.ok(await off(p, "undo"), "one Undo for the place");

  // Both boxes of the place in one go, because the first was no size, then one of them: the other one stays as typed. Undone before
  // the answers come, with two that still wait below, Redo is there.
  await type([["Width", "7"], ["Place X", "there"], ["Place Y", "3"], ["Place X", "12"], ["Place X", "13"]]);
  await use(p, "finish"); await use(p, "undo");
  await go();
  await reads("7", "12", "3");
  await use(p, "redo"); await reads("7", "13", "3");
  for (const _ of "123") await use(p, "undo");
  await reads("6", "0", "0");

  await type([["Width", "7"], ["Width", "8"]]);
  await use(p, "finish"); await use(p, "files");
  await panel.getByLabel("Your name").fill("Test"); await panel.getByLabel("Why").fill("Quick");
  await panel.getByRole("button", { name: /^Save as/ }).click();
  await p.locator(".doc b", { hasText: "v2" }).waitFor();
  await panel.getByText("Saved.", { exact: true }).waitFor();
  await go();
  await is("8 x 4");
  assert.equal(await p.locator(".doc small").count(), 0, "nothing is left to save");
  const file = (fs.readdirSync(process.env.IVALDI_DATA!, { recursive: true }) as string[]).find((f) => /Boxes between v2\.json$/.test(f))!;
  const { p1, p2 } = JSON.parse(fs.readFileSync(path.join(process.env.IVALDI_DATA!, file), "utf8")).drawn.find((d: { name: string }) => d.name === S).points;
  near(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), 8, 1e-6, "on the disk");
  await who.close();
});

test("each refusal is a sentence of its own with the name of its size, the last two of them, until that size is typed again (step S12a)", async () => {
  const who = await person(), p = await open(who), { go, type, answers } = await heldSketch(p, "Refusals"), no = { ok: false, refusal: "It cannot be there." };
  await type([["Width", "7"], ["Height", "bananas"]], no);
  assert.match((await word(p))!, /^Height: "bananas" is not a size here\. [^"]*$/);
  await go();
  const height = /^Height: "bananas" is not a size here\. Write [^"]*\. /, width = /Width 7 was taken back\. The sketch was refused: It cannot be there\.$/;
  await says(p, width);
  assert.match((await word(p))!, height, "the newest stands last");
  // A third one: the last two stay.
  await size(p, "Place X").fill("there"); await p.keyboard.press("Enter");
  await says(p, /^Width 7 was taken back\. The sketch was refused: It cannot be there\. Corner X: "there" is not a size here\. /);
  answers();
  await size(p, "Place X").fill("11"); await p.keyboard.press("Enter");
  await says(p, /^Width 7 was taken back\. The sketch was refused: It cannot be there\.$/);
  await size(p, "Width").first().fill("6"); await p.keyboard.press("Enter");
  await p.locator(".nx .word").filter({ hasNotText: "Width 7" }).waitFor();
  await who.close();
});

test("Save while the solver still has to answer: the file holds the sketch at its sizes, the screen shows that file, and an impossible size is not saved (step S12a)", async () => {
  const who = await person(), p = await open(who), { S, go, type, is } = await heldSketch(p, "Quick save"), panel = pane(p, "panel");
  const saved = () => (fs.readdirSync(process.env.IVALDI_DATA!, { recursive: true }) as string[]).filter((f) => /Quick save v\d+\.json$/.test(f)).sort();
  const across = () => { const { p1, p2 } = JSON.parse(fs.readFileSync(path.join(process.env.IVALDI_DATA!, saved().at(-1)!), "utf8")).drawn.find((d: { name: string }) => d.name === S).points; return Math.hypot(p2[0] - p1[0], p2[1] - p1[1]); };
  const save = async () => {
    if (!await panel.getByLabel("Why").count()) await use(p, "files");
    await panel.getByLabel("Your name").fill("Test"); await panel.getByLabel("Why").fill("Quick");
    await panel.getByRole("button", { name: /^Save as/ }).click();
  };
  const unsaved = () => p.locator(".doc small").count(), kept = async (n: number) => {
    await p.locator(".doc b", { hasText: `v${n}` }).waitFor();
    await panel.getByText("Saved.", { exact: true }).waitFor();
  };
  // The answer comes after the save.
  await type([["Width", "7"]]);
  await use(p, "finish");
  await save();
  await kept(2);
  near(across(), 7, 1e-6, "on the disk");
  await is("7 x 4");
  await go();
  await is("7 x 4");
  assert.equal(await unsaved(), 0);

  // The answer comes in the middle of the save.
  let write!: () => void;
  const wait = new Promise<void>((r) => { write = r; });
  await p.route("**/api/save", async (r) => { await wait; await r.continue(); }, { times: 1 });
  await type([["Width", "8"]]);
  await use(p, "finish");
  await save();
  await go();
  write();
  await kept(3);
  near(across(), 8, 1e-6, "on the disk");
  await is("8 x 4");
  assert.equal(await unsaved(), 0, "nothing is left to save");
  assert.doesNotMatch(await p.locator(".nx").innerText(), /Newer unsaved changes/);

  // An impossible one: the save says so, nothing is written, and the size is taken back when the answer comes.
  const files = saved();
  await type([["Height", "5"]]);
  await use(p, "finish");
  await save();
  await panel.getByText(/"Spare outline" cannot be drawn at its sizes: These locks fight.*Nothing was written\./).waitFor();
  assert.deepEqual(saved(), files);
  assert.equal(await unsaved(), 1);
  await go();
  await says(p, /^Height 5 does not fit the others, so it was taken back\./);
  await is("8 x 4");
  assert.equal(await unsaved(), 0);
  assert.ok(await off(p, "undo"));
  await who.close();
});

test("an answer that never comes holds up nothing: not another design with a sketch of the same name, not the next size, and after 20 seconds it is no answer (step S12a)", async () => {
  const who = await person(), p = await open(who), a = await heldSketch(p, "Never A");
  p.on("dialog", (d) => void d.accept()); // leave without saving
  await a.type([["Width", "7"]]);
  await use(p, "finish");
  const b = await heldSketch(p, "Never B", 10);
  await b.type([]);
  b.free();
  await size(p, "Width").first().fill("11"); await p.keyboard.press("Enter");
  await b.is("11 x 4");

  // The size it was about is undone, and another one is typed.
  await b.type([["Width", "12"]]);
  await use(p, "finish"); await use(p, "undo");
  await b.is("11 x 4");
  b.free();
  await step(p, b.S).dblclick();
  await size(p, "Width").first().fill("9"); await p.keyboard.press("Enter");
  await b.is("9 x 4");
  await a.go(); await b.go();
  await b.is("9 x 4");
  assert.equal(await p.locator(".tools [role=status]").textContent().then((t) => /loose|Sizes set/.test(t!)), true);

  await p.clock.install();
  await b.type([["Width", "8"], ["Height", "4.5"], ["Width", "13"]]);
  await p.clock.runFor(10_000); // the page's clock runs on while the sizes are typed, so half of the 20 seconds is left for a slow computer
  assert.equal(await word(p), "Click a line to see its sizes, or two points to size between them. Drag a point to move it. Finish sketch goes back to the model.", "it still waits");
  b.free();
  await p.clock.runFor(10_500);
  await says(p, /^Height 4-1\/2 was taken back\. The app could not get an answer from its server\. Try again\.$/); // 8 was typed again, so nobody waits for it
  await b.is("13 x 4");
  await who.close();
});

test("a refusal nobody has read outlives Finish: it goes when that size is typed again, or another sketch or design is opened (step S12a)", async () => {
  const who = await person(), p = await open(who), { S, go, type, free } = await heldSketch(p, "Unread"), no = { ok: false, refusal: "It cannot be there." };
  p.on("dialog", (d) => void d.accept());
  const both = /^Height: "bananas" is not a size here\. .*Width 7 was taken back\. The sketch was refused: It cannot be there\.$/, none = () => p.waitForFunction(() => !/bananas|Width 7/.test(document.querySelector(".nx .word")!.textContent!));
  const refused = async () => { await type([["Width", "7"], ["Height", "bananas"]], no); await go(); await says(p, both); free(); };
  await refused();
  await use(p, "finish");
  await says(p, both);
  await step(p, S).dblclick();
  await size(p, "Height").first().waitFor();
  await says(p, both);
  await size(p, "Height").first().fill("4"); await p.keyboard.press("Enter");
  await says(p, /^Width 7 was taken back\. The sketch was refused: It cannot be there\.$/);
  await use(p, "finish");
  await says(p, /^Width 7 was taken back/);
  await use(p, "plane"); await p.keyboard.press("Enter"); // the first plane is in hand
  await p.locator(".tools.drawing").waitFor();
  await none();
  await use(p, "finish");

  await refused();
  await p.route("**/api/solids", (r) => r.fulfill({ json: { ok: false, refusal: "It cannot be made." } }));
  await use(p, "finish");
  await use(p, "extrude");
  await says(p, /^Height: "bananas" .*Width 7 was taken back.*It cannot be made\./);
  await p.keyboard.press("Escape");
  await openFile(p, "Another", [plate("Shelf")]);
  await none();
  await who.close();
});

test("a 6 x 4 rectangle opened from a DXF on the ground and pushed 1 in stands from 0 to 1 high, not under the ground", async () => {
  const text = [0, "SECTION", 2, "HEADER", 9, "$INSUNITS", 70, 1, 0, "ENDSEC", 0, "SECTION", 2, "ENTITIES", 0, "LWPOLYLINE", 8, 0, 90, 4, 70, 1, 10, 0, 20, 0, 10, 6, 20, 0, 10, 6, 20, 4, 10, 0, 20, 4, 0, "ENDSEC", 0, "EOF"].join("\n"); // CAD: a 6 x 4 closed polyline in inches
  const { sketch } = dxfIn(new Uint8Array(Buffer.from(text, "latin1")), "outline.dxf", { name: "Outline", plane: "top" });
  const who = await person(), p = await open(who), sent = asked(p);
  await openFile(p, "From a DXF", [plate("Shelf", [10, 0, 0.1196]), sketch]);
  await p.getByRole("button", { name: "Close Open and save" }).click();
  await use(p, "extrude");
  await size(p, "Thick").fill("1"); await p.keyboard.press("Enter");
  await done(p, 3);
  const made = sent.last.find((d) => d.kind === "extrude")!;
  assert.deepEqual([made.sketch, made.distance, made.way], ["Outline", 1, "toward"]);
  const { solids } = await (await p.request.post(`${url}api/solids`, { data: { design: { schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: sent.last } } })).json();
  const { box: b } = solids.find((s: { name: string }) => s.name === made.name);
  near(b[4], 0, 1e-6, "its bottom"); near(b[5], 1, 1e-6, "its top"); // CAD: a box is x0 x1 y0 y1 z0 z1
  await who.close();
});
