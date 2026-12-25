// Members and frames in the new screen (step S4, piece A3): each line of docs/new-screen-list.md that is one of them, by mouse and
// by keyboard, and the same member and frame from both screens as the same design file and the same cut list.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import type { Page } from "playwright";
import { cutList } from "@gerarden-cad/core";
import { cutListCSV } from "@gerarden-cad/shop";
import { buildModel } from "../src/model.ts";
import { built, errors, find, frames, holdBuilder, letGo, LOOKS, near, open, person, SIZES, tidy, use, word } from "./next.page.ts";
import { begin, button, field, panel, save, says, startPlate } from "./next.plate.ts";
import { boxed, focused, hover, inSight, keys, lands, lens, LONG, make, markAt, openEnd, post, press, SCENE, setEnd, sizesIn, start, step, stepOf, type P3 } from "./next.member.ts";
import { contrast } from "./next.contrast.ts";

after(() => assert.deepEqual(errors, []));
const RAIL = { kind: "member", name: "Rail", stock: "tube 1x1 16ga", from: [3, 2, 20], to: [39, 2, 20] };
const opened = async (t: { after: (f: () => Promise<void>) => void }, item: string, drawn: object[] = SCENE, extra: object = {}, o = {}): Promise<Page> => {
  const p = await open(await person(o));
  t.after(() => p.context().close());
  await begin(p, item, drawn, extra);
  return p;
};
const long = (p: Page) => panel(p).locator("[data-length]").textContent();

test("by mouse: a click on the ground starts a member, it shows at its true size along an axis before the second click, and its length is typed right there", async (t) => {
  const p = await opened(t, "Ground");
  let at = await lens(p);
  await start(p);
  assert.match(await says(p), /Click where it starts/);
  await hover(p, at([10, -8, 0]));
  assert.match((await lands(p))!, /, .* on the ground$/);
  const [x, y] = sizesIn((await lands(p))!) as [number, number];
  near(x, 10, 0.3, "X"); near(y, -8, 0.3, "Y");
  assert.equal(await p.locator("[data-would]").count(), 1, "it shows before the click");
  await press(p, at([10, -8, 0]));
  assert.match(await says(p), /Click where it ends/);
  await hover(p, at([30, y + 0.4, 0]));
  assert.match((await lands(p))!, / along X$/, "near an axis it runs along it");
  near(sizesIn((await lands(p))!)[0]!, 20, 0.5, "along X");
  assert.equal(`${await boxed(p, "Length").inputValue()} along X`, await lands(p), "the length box says what the pointer shows");
  await press(p, at([30, y + 0.4, 0]));
  assert.equal(await focused(p), "Length", "the first key types its length");
  for (const k of "22-1/2") await p.keyboard.press(k);
  assert.equal(await long(p), "22-1/2 long", "while it is typed");
  await p.keyboard.press("Enter");
  await step(p, "Member 3").waitFor(); await built(p);
  assert.equal(await panel(p).count(), 0);
  // Up from the ground: it stands on it, and the length that is typed goes the way the pointer shows.
  at = await lens(p);
  await start(p);
  await press(p, at([36, -8, 0]));
  await hover(p, at([36, -8, 18]));
  assert.match((await lands(p))!, / along Z$/);
  for (const k of "14") await p.keyboard.press(k);
  await p.keyboard.press("Enter");
  await step(p, "Member 4").waitFor(); await built(p);
  const file = await save(p), up = stepOf(file, "Member 4");
  // By hand: a 1 x 1 tube that lies on the ground has its middle 1/2 above it; one that stands starts on it.
  assert.deepEqual([stepOf(file, "Member 3").from, stepOf(file, "Member 3").to], [[x, y, 0.5], [x + 22.5, y, 0.5]]);
  assert.deepEqual([up.from[2], up.to], [0, [up.from[0], up.from[1], 14]]);
});

test("by mouse: a rail butts between two posts, an end meets another member's end, and a corner of a part is taken as it is; each says so before the click", async (t) => {
  const p = await opened(t, "Butts"), at = await lens(p);
  await start(p);
  await hover(p, at([39, 2.1, 20]));
  assert.equal(await lands(p), "butts against Post B");
  await press(p, at([39, 2.1, 20]));
  await hover(p, at([2, 1, 20]));
  assert.equal(await lands(p), "butts against Post A");
  assert.ok(await p.locator(".over .shape.on").count(), "the post it lands on is lit");
  await press(p, at([2, 1, 20]));
  assert.equal(await long(p), "36 long", "38 between the posts' middles, less a half of each");
  await make(p, "Member 3");
  await start(p);
  await hover(p, at([14, 12, 20]));
  assert.equal(await lands(p), "a corner of Shelf");
  await press(p, at([14, 12, 20]));
  await hover(p, at([2, 2, 30]));
  assert.equal(await lands(p), "Post A, its to end");
  await press(p, at([2, 2, 30]));
  const shown = await panel(p).locator("[data-end=to]").textContent();
  await make(p, "Member 4");
  // The same end by keyboard, from the list: the same place.
  await start(p);
  await setEnd(p, "from", [14, 12, 20]); await setEnd(p, "to", [2, 2, 30]);
  await openEnd(p, "to");
  await boxed(p, "Snap to end").selectOption({ label: "Post A: its to end (long point)" });
  assert.equal(await panel(p).locator("[data-end=to]").textContent(), shown);
  await make(p, "Member 5");
  const file = await save(p), rail = stepOf(file, "Member 3");
  for (const [k, want] of [["from", [39, 2]], ["to", [3, 2]]] as const) assert.deepEqual(rail[k].slice(0, 2), want, k);
  assert.equal(rail.from[2], rail.to[2], "level");
  assert.deepEqual(stepOf(file, "Member 4").from.slice(0, 2), [14, 12]);
});

/** Presses these keys one after another. */
const type = async (p: Page, text: string) => { for (const k of text) { await p.keyboard.press(k === " " ? "Space" : k); await frames(p); } };
/** Tab until a control is in the hand. */
const to = async (p: Page, name: string | RegExp) => { for (let i = 0; i < 60; i++) { const now = await focused(p); if (typeof name === "string" ? now === name : name.test(now)) return; await p.keyboard.press("Tab"); await frames(p); } assert.fail(`Tab never reaches ${name}`); };
const over = async (p: Page, text: string) => { await p.keyboard.press("Control+a"); await type(p, text); };

test("by keyboard alone: a member and a frame from Find to the timeline, every list and every size of an end", async (t) => {
  const p = await opened(t, "Keys");
  await p.keyboard.press("Control+k"); await type(p, "Tube and angle"); await p.keyboard.press("Enter");
  await panel(p).waitFor(); await frames(p);
  assert.equal(await focused(p), "Length");
  await type(p, "30");
  await to(p, "Name"); await over(p, "Leg");
  await to(p, "Material"); await type(p, "1.5x1.5x1/8"); // a list goes to what is typed, as every list of the browser does
  await to(p, "Finish"); await type(p, "g");
  await to(p, "Turned"); await p.keyboard.press("ArrowDown");
  await to(p, /^From /); await p.keyboard.press("Enter"); await frames(p);
  assert.equal(await focused(p), "From X");
  for (const v of ["4", "5", "6"]) { await over(p, v); await p.keyboard.press("Tab"); await frames(p); }
  assert.equal(await focused(p), "Snap from end");
  await p.keyboard.press("Tab");
  assert.equal(await focused(p), "From end"); await p.keyboard.press("ArrowDown"); await frames(p);
  await p.keyboard.press("Enter"); await frames(p);
  assert.equal(await focused(p), "Length", "Enter closes the end, and the next one makes the member");
  assert.equal(await p.locator(".endcard").count(), 0);
  await over(p, "24"); await p.keyboard.press("Enter");
  await step(p, "Leg").waitFor(); await built(p);
  assert.equal(await p.evaluate(() => (document.activeElement as HTMLElement).dataset.step), "Leg", "the keyboard is on the new step");

  await p.keyboard.press("Control+k"); await type(p, "Draw a frame"); await p.keyboard.press("Enter");
  await panel(p).waitFor(); await frames(p);
  assert.equal(await focused(p), "Frame width");
  await over(p, "20"); await p.keyboard.press("Tab"); await over(p, "12");
  await to(p, "Frame name"); await over(p, "Door");
  await to(p, "Frame plane"); await p.keyboard.press("ArrowDown"); await frames(p);
  await to(p, "Frame corner X");
  for (const v of ["1", "2", "3"]) { await over(p, v); await p.keyboard.press("Tab"); await frames(p); }
  await field(p, "Frame corner Z").focus(); await p.keyboard.press("Enter");
  await step(p, "Door Bottom").waitFor(); await built(p);
  const file = await save(p), leg = stepOf(file, "Leg");
  assert.deepEqual([leg.stock, leg.finish, leg.turn, leg.ends, leg.from.slice(1)], ["angle 1.5x1.5x1/8", "gold-satin", 90, ["45 long top", "square"], [5, 6]]);
  assert.deepEqual(JSON.parse(file).drawn.slice(-4).map((d: { name: string }) => d.name), ["Door Bottom", "Door Top", "Door Left", "Door Right"]);
});

test("what is typed and refused stays in its box in red, Make waits, and nothing that is picked next loses it", async (t) => {
  const p = await opened(t, "Red"), go = () => p.locator(".pfoot .go").isDisabled();
  await start(p);
  await setEnd(p, "from", [0, 10, 0]); await setEnd(p, "to", [20, 10, 0]);
  await keys(p, "To X", "0");
  assert.match(await says(p), /its two ends are in the same place/);
  assert.deepEqual([await boxed(p, "To X").inputValue(), await boxed(p, "To X").getAttribute("aria-invalid"), await go(), await long(p)], ["0", "true", true, "20 long"], "the member stays as it was");
  await openEnd(p, "from");
  assert.match(await panel(p).locator(".cutline.red").textContent() ?? "", /^To/, "its line is red while it is closed");
  await field(p, "Material").selectOption("strap 1/8x1.5");
  await field(p, "Turned").selectOption("180");
  await openEnd(p, "to");
  assert.equal(await boxed(p, "To X").inputValue(), "0", "it is still there");
  // Two that are only right together: moved to stand up, the X that was refused is taken with the new Z.
  await keys(p, "To Z", "18");
  assert.deepEqual([await go(), await long(p)], [false, "18 long"]);
  await keys(p, "Length", "300");
  assert.match(await says(p), /longer than .* comes/, "no stick is that long: the shop file would refuse it");
  assert.ok(await go());
  await keys(p, "Length", "not a size");
  assert.match(await says(p), /Length: "not a size" is not inches/);
  await keys(p, "Length", "18");
  await field(p, "Name").fill("Post A");
  assert.match(await says(p), /Post A/); assert.ok(await go(), "a name that is used");
  await field(p, "Name").fill("Brace");
  await keys(p, "Length", "4 - 1/2 + 1/16"); assert.equal(await boxed(p, "Length").inputValue(), "3-9/16", "a sum, as in every size box");
  await keys(p, "Length", "12.0313"); assert.equal(await boxed(p, "Length").inputValue(), "12-1/16 [12.0313]"); assert.equal(await long(p), "12-1/16 [12.0313] long");
  // Too short for its mitres.
  await field(p, "Material").selectOption("tube 2x2 11ga");
  await openEnd(p, "from"); await boxed(p, "From end").selectOption("45 long top");
  await openEnd(p, "to"); await boxed(p, "To end").selectOption("45 long bottom");
  await keys(p, "Length", "4");
  assert.match(await says(p), /too short for its mitres/);
  // Every box red at once: the form and its buttons stay in sight.
  for (const [k, w] of [["from", "From"], ["to", "To"]] as const) { await openEnd(p, k); for (const a of ["X", "Y", "Z"]) await keys(p, `${w} ${a}`, "this is far too long to be a size of any kind"); }
  await tidy(p, "seven sizes refused");
  const foot = (await p.locator(".pfoot .btns").boundingBox())!, rule = (await p.locator(".rule").boundingBox())!;
  assert.ok(foot.y + foot.height <= rule.y, "the buttons stand above the timeline");
  await p.keyboard.press("Escape");
  await p.locator(".cutcard").waitFor({ state: "detached" });
  await p.locator(".rule").click({ position: { x: 5, y: 5 } });
  // Enter opens the end that is wrong.
  await boxed(p, "Length").focus(); await p.keyboard.press("Enter"); await frames(p);
  assert.match(await focused(p), /^(Length|From X)$/);
});

test("a slanted member is cut to the length that was typed, and a length under nothing is refused, not turned round", async (t) => {
  const p = await opened(t, "Slant");
  await start(p);
  await setEnd(p, "from", [0, 0, 0]); await setEnd(p, "to", [2, 3, 0]);
  await field(p, "Name").fill("Slant");
  await keys(p, "Length", "10.0938");
  assert.equal(await long(p), "10-1/8 [10.0938] long");
  const was = await panel(p).locator("[data-end=to]").textContent();
  await keys(p, "Length", "-10");
  assert.match(await says(p), /Length: "-10" is no length/);
  assert.deepEqual([await boxed(p, "Length").inputValue(), await panel(p).locator("[data-end=to]").textContent(), await p.locator(".pfoot .go").isDisabled()], ["-10", was, true]);
  await keys(p, "Length", "10.0938");
  await make(p, "Slant");
  const line = cutList(buildModel(JSON.parse(await save(p))).parts).steel.find((l) => l.where.includes("Slant"))!;
  assert.equal(line.lengthText, "10-1/8 [10.0938]", "what the saw is set to is what was typed");
});

for (const tool of ["member", "frame"] as const) test(`what is hidden is not offered to a ${tool}: no end of it, no corner and no name, also when it is hidden while the tool is open`, async (t) => {
  const p = await opened(t, `Hidden ${tool}`), eye = p.getByRole("button", { name: "Show Post A", exact: true }), says = async (q: [number, number]) => { await hover(p, q); return await p.locator("[data-lands]").count() ? await lands(p) ?? "" : ""; };
  const A: P3 = [2, 2, 30], B: P3 = [40, 2, 30], cancel = async () => { p.once("dialog", (d) => void d.accept()); await button(p, "Cancel").click(); await panel(p).waitFor({ state: "detached" }); };
  let at: (q: P3) => [number, number];
  if (tool === "member") { at = await lens(p); await start(p); }
  else {
    // Its view makes room for the new frame, so where the posts end is read off the frame itself: its size line starts at its corner.
    await start(p, "frame");
    const seen = new Map<P3, [number, number]>();
    for (const q of [A, B]) { for (const [i, a] of ["X", "Y", "Z"].entries()) { await field(p, `Frame corner ${a}`).fill(String(q[i])); await field(p, `Frame corner ${a}`).blur(); } await built(p); await frames(p); seen.set(q, await p.locator(".over .ext").first().evaluate((e) => { const r = e.closest("svg")!.getBoundingClientRect(), [x, y] = e.getAttribute("d")!.slice(1).split(/[ L]/).map(Number); return [x! + r.left, y! + r.top] as [number, number]; })); }
    at = (q) => seen.get(q)!;
    const click = panel(p).locator("[data-place=corner]"); if (await click.getAttribute("aria-pressed") !== "true") await click.click();
  }
  assert.match(await says(at(A)), /Post A/, "seen, it is offered");
  await eye.click(); assert.doesNotMatch(await says(at(A)), /Post A/, "hidden while the tool is open");
  assert.match(await says(at(B)), /Post B/, "the one that is seen still is");
  if (tool === "member") { await openEnd(p, "from"); assert.deepEqual([...new Set((await boxed(p, "Snap from end").locator("option").allTextContents()).map((x) => x.split(":")[0]))], ["snap to...", "Post B"]); await panel(p).locator("[data-place=from]").click(); }
  await eye.click(); assert.match(await says(at(A)), /Post A/, "seen again");
  if (tool === "frame") return;
  await eye.click(); await cancel(); await start(p); assert.doesNotMatch(await says(at(A)), /Post A/, "hidden before the tool");
});

for (const look of LOOKS) test(`${look} at 1366 x 768: what is refused in a box covers no mark and stays in the window, with one box red and with all seven`, async (t) => {
  const p = await opened(t, `Refused ${look}`, SCENE, {}, { viewport: SIZES[0], colorScheme: look });
  for (const [what, from, to] of [["as it starts", null, null], ["flat", [6, -8, 1], [20, -8, 1]], ["toward the back", [30, -10, 1], [30, 8, 1]], ["upright", [50, 0, 0], [50, 0, 20]], ["slanted", [20, 0, 2], [32, 0, 9]]] as [string, P3 | null, P3 | null][]) {
    await start(p);
    if (from) { await setEnd(p, "to", to!); await setEnd(p, "from", from); }
    await field(p, "Name").fill("Slat"); await p.keyboard.press("Escape"); await built(p); await frames(p);
    await inSight(p, `${what}, nothing red`);
    await boxed(p, "Length").fill(LONG); await boxed(p, "Length").blur(); assert.equal(await boxed(p, "Length").inputValue(), LONG, "all of it is still there"); await inSight(p, `${what}, its length red`);
    for (const k of ["from", "to"] as const) { await setEnd(p, k, [LONG, LONG, LONG]); await inSight(p, `${what}, ${k} red`); }
    p.once("dialog", (d) => void d.accept());
    await button(p, "Cancel").click(); await panel(p).waitFor({ state: "detached" });
  }
  await start(p, "frame");
  for (const x of ["Frame width", "Frame height"]) await keys(p, x, LONG);
  await inSight(p, "a frame's two sides red");
});

test("Undo takes back one change, whole: a click, a size, a name, a snap, and what the old screen did; Redo brings each back", async (t) => {
  const p = await opened(t, "Back"), at = await lens(p), line = (k: "from" | "to") => panel(p).locator(`[data-end=${k}] span`).textContent();
  await start(p);
  const fresh = [await line("from"), await line("to")];
  await press(p, at([10, -8, 0])); const one = [await line("from"), await line("to")];
  await press(p, at([30, -8, 0])); const two = [await line("from"), await line("to")];
  await keys(p, "Length", "17");
  const three = await line("to");
  await field(p, "Name").click(); await over(p, "Runner");
  await p.keyboard.press("Control+z"); await frames(p);
  assert.equal(await field(p, "Name").inputValue(), "Member 3", "the name whole, not a letter");
  await p.keyboard.press("Control+z"); await frames(p);
  assert.deepEqual([await line("from"), await line("to")], two, "the length");
  await p.keyboard.press("Control+z"); await p.mouse.move(700, 740); await frames(p);
  assert.deepEqual([await line("from"), await line("to")], one, "the second click");
  assert.match(await says(p), /Click where it ends/, "and it waits for that click again");
  await p.keyboard.press("Control+z"); await frames(p);
  assert.deepEqual([await line("from"), await line("to")], fresh, "the first click");
  for (let i = 0; i < 4; i++) { await p.keyboard.press("Control+y"); await frames(p); }
  assert.deepEqual([await line("to"), await field(p, "Name").inputValue()], [three, "Runner"], "all of it again");
  // On the old screen, and back.
  await use(p, "oldscreen"); await p.locator(".sketch.members").waitFor();
  const old = p.locator(".sketch.members");
  await old.getByLabel("Name", { exact: true }).fill("Old name");
  await old.getByLabel("Turned", { exact: true }).selectOption("90");
  await p.goBack(); await panel(p).waitFor(); await frames(p);
  assert.deepEqual([await field(p, "Name").inputValue(), await field(p, "Turned").inputValue()], ["Old name", "90"], "it waited");
  await boxed(p, "Length").focus();
  await p.keyboard.press("Control+z"); await frames(p);
  assert.deepEqual([await field(p, "Name").inputValue(), await field(p, "Turned").inputValue()], ["Old name", "0"], "the old screen's last change alone");
  await p.keyboard.press("Control+z"); await frames(p);
  assert.equal(await field(p, "Name").inputValue(), "Runner");
  await openEnd(p, "to"); const free = await line("to");
  await boxed(p, "Snap to end").selectOption({ label: "Post B: its nearest face" }); await frames(p);
  assert.notEqual(await line("to"), free);
  await p.keyboard.press("Control+z"); await frames(p);
  assert.equal(await line("to"), free, "a snap");
});

test("the same members and frames made on both screens are the same design file but for name and time, and the same cut list, measured by hand", async (t) => {
  const files: string[] = [];
  for (const isNew of [false, true]) {
    const p = await opened(t, isNew ? "Same new" : "Same old");
    if (!isNew) { await use(p, "oldscreen"); await p.locator("[data-draw-member]").waitFor(); }
    const root = p.locator(isNew ? ".nx" : ".sketch.members"), label = (l: string) => root.getByLabel(l, { exact: true });
    const end = async (k: "From" | "To", at: string[] | null, cut?: string, snap?: string) => {
      if (isNew) await openEnd(p, k.toLowerCase() as "from");
      if (at) for (const [i, a] of ["X", "Y", "Z"].entries()) await keys(p, `${k} ${a}`, at[i]!, root);
      if (cut) await label(`${k} end`).selectOption(cut);
      if (snap) await label(`Snap ${k.toLowerCase()} end`).selectOption({ label: snap });
      await frames(p);
    };
    const member = async (name: string, stock: string, a: Parameters<typeof end>, b: Parameters<typeof end>, more: { turn?: string; finish?: string; last?: Parameters<typeof end> } = {}) => {
      if (isNew) await start(p); else { await p.locator("[data-draw-member]").click(); await label("Name").waitFor(); }
      await label("Name").fill(name);
      await label("Material").selectOption(stock);
      if (more.finish) await label("Finish").selectOption(more.finish);
      if (more.turn) await label("Turned").selectOption(more.turn);
      await end(...b); await end(...a); if (more.last) await end(...more.last);
      await root.getByRole("button", { name: "Make it a part" }).click();
      if (isNew) await step(p, name).waitFor(); else await p.locator(".timeline .step.member").getByText(`Member: ${name}`, { exact: true }).waitFor();
      await built(p);
    };
    await member("Rail", "tube 1x1 16ga", ["From", ["5", "2", "20"], undefined, "Post A: its nearest face"], ["To", ["36", "2", "20"]], { last: ["To", null, undefined, "Post B: its nearest face"] });
    await member("Heel", "angle 1.5x1.5x1/8", ["From", ["0", "20", "0"]], ["To", ["0", "20", "12.0313"]], { turn: "270", finish: "gold-satin" });
    await member("Mitre one", "tube 1x1 16ga", ["From", ["50", "0", "0.5"], "45 long top"], ["To", ["74", "0", "0.5"], "45 long top"]);
    await member("Mitre two", "tube 1x1 16ga", ["From", ["50", "0", "20"]], ["To", ["50", "0", "4"], "45 long bottom", "Mitre one: its from end (long point)"]);
    await member("Slope", "strap 1/8x1.5", ["From", ["0", "30", "0"]], ["To", ["9", "30", "12"]]);
    for (const [name, plane, w, h] of [["Door", "front", "20", "12"], ["Top", "top", "18-1/2", "10"], ["Side", "side", "16", "30"]] as const) {
      if (isNew) await start(p, "frame"); else { await p.locator("aside").getByRole("tab", { name: /Members/ }).click().catch(() => undefined); await p.locator("[data-draw-frame]").click(); }
      await label("Frame name").fill(name); await label("Frame plane").selectOption(plane); await label("Frame tube").selectOption(name === "Side" ? "tube 2x1 11ga" : "tube 1x1 16ga").catch(() => undefined);
      await keys(p, "Frame width", w, root); await keys(p, "Frame height", h, root);
      for (const [i, a] of ["X", "Y", "Z"].entries()) await keys(p, `Frame corner ${a}`, ["80", "4", "3"][i]!, root);
      await root.getByRole("button", { name: "Make the frame" }).click();
      if (isNew) await step(p, `${name} Right`).waitFor(); else await p.locator(".timeline .step.member").getByText(`Member: ${name} Right`, { exact: true }).waitFor();
      await built(p);
    }
    files.push(await save(p));
  }
  const plain = (f: string) => f.replaceAll(/Same (new|old)/g, "Same").replaceAll(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, "then");
  assert.equal(plain(files[1]!), plain(files[0]!));
  const lists = files.map((f) => cutListCSV(cutList(buildModel(JSON.parse(f)).parts)));
  assert.equal(lists[1], lists[0]);
  // By hand. The rail: 38 between the middles of two 2 in posts, less an inch each. The slope: a 9, 12, 15 triangle. A frame's tubes
  // are as long as its sides over the long points, and both their ends are mitred.
  const parts = buildModel(JSON.parse(files[1]!)).parts as unknown as { where?: string; length: number; ends: { angle: number }[] }[], of = (name: string) => parts.find((x) => x.where === name)!;
  for (const [name, long] of [["Rail", 36], ["Heel", 12.0313], ["Mitre one", 24], ["Slope", 15], ["Door Bottom", 20], ["Door Top", 20], ["Door Left", 12], ["Door Right", 12], ["Top Bottom", 18.5], ["Side Left", 30], ["Side Top", 16]] as const) near(of(name).length, long, 1e-9, name);
  assert.deepEqual(of("Door Left").ends.map((e) => e.angle), [45, 45]);
  const door = ["Bottom", "Top", "Left", "Right"].map((n) => stepOf(files[1]!, `Door ${n}`)).map((d) => [d.from, d.to].map((q: P3) => q.join()).sort());
  // On the front at 80, 4, 3: the line of each 1 in tube runs 1/2 in from the outside, and 1/2 behind the face; its ends are at the long points.
  assert.deepEqual(door, [["100,4.5,3.5", "80,4.5,3.5"], ["100,4.5,14.5", "80,4.5,14.5"], ["80.5,4.5,15", "80.5,4.5,3"], ["99.5,4.5,15", "99.5,4.5,3"]].map((x) => x.sort()));
});

test("a frame by mouse: a click on a corner, a pull across, its four tubes show before it is let go, the width typed on it; a pull too small is refused", async (t) => {
  const p = await opened(t, "Pull"), at = await lens(p);
  /** How far the nearest corner of the tubes that show stands from a place in the window: what is drawn is what is under the pointer. */
  const apart = (q: [number, number]) => p.evaluate(([x, y]) => { const r = document.querySelector(".view")!.getBoundingClientRect(); return Math.min(...[...document.querySelectorAll("[data-would] path")].flatMap((e) => [...e.getAttribute("d")!.matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g)].map((m) => Math.hypot(+m[1]! + r.left - x!, +m[2]! + r.top - y!)))); }, q);
  await start(p, "frame");
  assert.match(await says(p), /lower left corner/);
  await hover(p, at([10, -8, 0]));
  assert.equal(await p.locator("[data-would] .copy").count(), 4 * 6, "four tubes, six lines each");
  const from = at([10, -8, 0]), small = at([10.8, -8, 0.8]), to = at([30, -8, 16]);
  await hover(p, from); await p.mouse.down(); await p.mouse.up(); await frames(p);
  await press(p, small);
  assert.match((await word(p))!, /too small/); assert.match(await says(p), /across from it/, "it waits for another place");
  await p.keyboard.press("Control+z"); await frames(p);
  assert.equal(await p.locator(".word").count() ? (await word(p)) ?? "" : "", "", "what was refused is taken back with it");
  await p.mouse.move(...from); await p.mouse.down(); await p.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2); await p.mouse.move(...to); await frames(p);
  const words = sizesIn((await lands(p))!);
  assert.equal(words.length, 2); assert.ok(await apart(to) < 2, "its far corner is at the pointer"); assert.ok(await apart(from) < 2, "and its near one where the button went down");
  assert.equal(await boxed(p, "Frame height").inputValue(), (await lands(p))!.split(" x ")[1]);
  assert.equal(await boxed(p, "Frame width").inputValue(), (await lands(p))!.split(" x ")[0]);
  await p.mouse.up(); await frames(p);
  assert.equal(await focused(p), "Frame width");
  await type(p, "24");
  await p.keyboard.press("Tab"); await type(p, "18"); await p.keyboard.press("Enter");
  await step(p, "Frame 3 Bottom").waitFor(); await built(p);
  assert.equal(await p.locator('.rule [data-step^="Frame 3"]').count(), 4);
  const file = await save(p), bottom = stepOf(file, "Frame 3 Bottom"), left = stepOf(file, "Frame 3 Left");
  assert.equal(Math.abs(bottom.to[0] - bottom.from[0]), 24); assert.equal(Math.abs(left.to[2] - left.from[2]), 18);
  assert.equal(Math.min(left.to[2], left.from[2]), 0, "it stands on the ground it was clicked on");
});

test("a frame that cannot be made says why, its red text stays, and Cancel asks before it is lost", async (t) => {
  const p = await opened(t, "No frame");
  await start(p, "frame");
  await keys(p, "Frame width", "1");
  assert.match(await says(p), /too small for/); assert.ok(await p.locator(".pfoot .go").isDisabled());
  assert.equal(await boxed(p, "Frame width").inputValue(), "1");
  await field(p, "Frame tube").selectOption({ index: 2 });
  assert.equal(await boxed(p, "Frame width").inputValue(), "1", "another tube keeps it");
  await keys(p, "Frame width", "300");
  assert.match(await says(p), /longer than .* comes/);
  await keys(p, "Frame width", "24");
  await field(p, "Frame name").fill("Post A");
  await field(p, "Frame name").fill("");
  assert.ok(await p.locator(".pfoot .go").isDisabled());
  await field(p, "Frame name").fill("Door");
  const asked: string[] = [];
  p.once("dialog", (d) => { asked.push(d.message()); void d.dismiss(); });
  await button(p, "Cancel").click(); await frames(p);
  assert.match(asked[0]!, /The frame "Door" is not a part yet/); assert.equal(await field(p, "Frame name").inputValue(), "Door", "a no keeps it");
  // A member is held off while... and the frame waits under one.
  await use(p, "member"); await boxed(p, "Length").waitFor();
  assert.equal(await panel(p).getByLabel("Frame name").count(), 0);
  await use(p, "frame"); assert.match((await word(p))!, /Finish or cancel/);
  await boxed(p, "Length").focus(); await p.keyboard.press("Escape"); await frames(p);
  assert.equal(await field(p, "Frame name").inputValue(), "Door", "it waited under the member");
  p.once("dialog", (d) => void d.accept());
  await button(p, "Cancel").click(); await panel(p).waitFor({ state: "detached" });
  assert.equal(await p.locator('.rule [data-step^="Door"]').count(), 0);
});

test("a member opens again from its step and by a right click, where it was put also after its neighbour moved; a frame's tube is a member like any other", async (t) => {
  const p = await opened(t, "Again", [...SCENE, RAIL]);
  await step(p, "Rail").dblclick();
  await panel(p).waitFor(); await frames(p);
  assert.equal(await p.locator(".app.next").count(), 1, "it opens here");
  assert.match(await panel(p).textContent() ?? "", /Editing Rail/);
  assert.equal(await p.locator("[data-aiming]").count(), 0, "nothing waits for a click");
  await openEnd(p, "from"); await openEnd(p, "to");
  await p.keyboard.press("Escape"); await p.keyboard.press("Escape");
  await panel(p).waitFor({ state: "detached" });
  // The post beside it moves.
  await step(p, "Post B").dblclick(); await panel(p).waitFor();
  await setEnd(p, "from", [44, 2, 0]); await setEnd(p, "to", [44, 2, 30]);
  await button(p, "Update the part").click(); await panel(p).waitFor({ state: "detached" }); await built(p);
  await step(p, "Rail").click({ button: "right" });
  await p.getByRole("menuitem", { name: /^Edit/ }).first().click();
  await panel(p).waitFor();
  assert.equal(await long(p), "36 long", "it stays where it was put, and says so");
  await openEnd(p, "to");
  await boxed(p, "Snap to end").selectOption({ label: "Post B: its nearest face" }); await frames(p);
  assert.equal(await long(p), "40 long", "and goes to the post where that stands now");
  await button(p, "Update the part").click(); await panel(p).waitFor({ state: "detached" }); await built(p);
  assert.deepEqual(await p.locator(".rule [data-step]").evaluateAll((all) => all.map((e) => (e as HTMLElement).dataset.step)), ["Post A", "Post B", "Shelf", "Rail"], "in their places");
  assert.deepEqual(stepOf(await save(p), "Rail"), { ...RAIL, to: [43, 2, 20] });
});

test("an end that is a named size keeps it, beside every other change; its length is the size's, and follows it", async (t) => {
  const named = { ...RAIL, name: "Live", from: [3, 2, "Deck"], to: ["Span + 1", 2, "Deck"] };
  const p = await opened(t, "Named", [...SCENE, named], { sizes: [{ name: "Span", value: 38 }, { name: "Deck", value: 20 }] });
  await step(p, "Live").dblclick(); await panel(p).waitFor(); await frames(p);
  assert.equal(await long(p), "36 long");
  await p.locator(".view[data-ghosts='1']").waitFor(); // it shows, though its ends are words
  await openEnd(p, "to");
  assert.equal(await boxed(p, "To X").inputValue(), "Span + 1");
  await boxed(p, "To X").focus(); await p.keyboard.press("End"); await p.keyboard.press("Tab"); await frames(p);
  await field(p, "Turned").selectOption("180");
  await openEnd(p, "from"); await keys(p, "From X", "4");
  assert.equal(await long(p), "35 long");
  await button(p, "Update the part").click(); await panel(p).waitFor({ state: "detached" }); await built(p);
  const first = await save(p);
  assert.deepEqual(stepOf(first, "Live"), { ...named, from: [4, 2, "Deck"], turn: 180 });
  // Another length: what does not have to move keeps its name.
  await step(p, "Live").dblclick(); await panel(p).waitFor(); await keys(p, "Length", "30");
  await button(p, "Update the part").click(); await panel(p).waitFor({ state: "detached" }); await built(p);
  assert.deepEqual(stepOf(await save(p), "Live").to, [34, 2, "Deck"]);
  // A frame can be made in a design with named sizes.
  await start(p, "frame"); assert.ok(await p.locator(".pfoot .go").isEnabled(), await says(p));
});

test("an old design with a member opened and one thing changed is the same letter for letter otherwise", async (t) => {
  const old = { ...RAIL, name: "Old", stock: "channel 2x1x1/8", ends: ["45 long top", "square"], turn: 90, finish: "powder-coat", color: "red", assembly: "Base", off: undefined };
  const files: string[] = [];
  for (const change of [false, true]) {
    const p = await opened(t, "Letter", [...SCENE, old, RAIL]);
    if (change) {
      await step(p, "Old").dblclick(); await panel(p).waitFor();
      await openEnd(p, "from"); await openEnd(p, "to"); await keys(p, "To Z", "20");
      await button(p, "Update the part").click(); await panel(p).waitFor({ state: "detached" }); await built(p);
      await step(p, "Rail").dblclick(); await panel(p).waitFor(); await field(p, "Name").fill("Rail two");
      await button(p, "Update the part").click(); await panel(p).waitFor({ state: "detached" }); await built(p);
    } else { await step(p, "Rail").dblclick(); await panel(p).waitFor(); await field(p, "Name").fill("Rail 2"); await button(p, "Update the part").click(); await panel(p).waitFor({ state: "detached" }); await built(p); }
    files.push(await save(p));
  }
  const plain = (f: string) => f.replaceAll(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, "then").replace("Rail two", "Rail 2").replaceAll(/"version": "v\d+"/g, "v");
  assert.equal(plain(files[1]!), plain(files[0]!));
});

test("nothing picked for one member is used for the next, a half drawn one waits under another tool, and a plate and a member wait for each other", async (t) => {
  const p = await opened(t, "Next");
  await start(p);
  await field(p, "Material").selectOption("tube 2x2 11ga"); await field(p, "Turned").selectOption("90"); await field(p, "Finish").selectOption("gold-satin");
  await openEnd(p, "to"); await boxed(p, "To end").selectOption("45 long top");
  await make(p, "Member 3");
  await start(p);
  assert.deepEqual([await field(p, "Material").inputValue(), await field(p, "Turned").inputValue(), await field(p, "Finish").inputValue()], ["tube 1x1 16ga", "0", "raw"]);
  assert.equal(await p.locator(".cutcard").count(), 0);
  await openEnd(p, "to"); assert.equal(await boxed(p, "To end").inputValue(), "square");
  await keys(p, "To Y", "no size");
  await startPlate(p);
  assert.match(await panel(p).textContent() ?? "", /New plate/);
  await start(p);
  assert.match(await panel(p).textContent() ?? "", /New member/);
  assert.equal(await boxed(p, "To Y").inputValue(), "no size", "the red text waited");
  await use(p, "plane"); await panel(p).waitFor({ state: "detached" });
  await p.keyboard.press("Escape"); await panel(p).waitFor();
  await start(p); assert.equal(await boxed(p, "To Y").inputValue(), "no size");
});

test("a member and a frame wait for the design just picked, and say so; a new one stands 6 clear of everything there", async (t) => {
  const p = await opened(t, "Held");
  await start(p); await openEnd(p, "from");
  assert.equal(await boxed(p, "From X").inputValue(), "47", "6 past the post, which ends at 41");
  await p.keyboard.press("Escape"); await p.keyboard.press("Escape"); await panel(p).waitFor({ state: "detached" });
  await holdBuilder(p);
  await p.locator(".doc").click();
  await p.getByLabel("Find a design").fill("");
  await p.locator(".line:not(.on) .show").first().click();
  await p.getByRole("button", { name: "Close Open and save" }).click();
  await p.locator(".groups").getByRole("button", { name: "Solid", exact: true }).click();
  for (const id of ["member", "frame"]) { await use(p, id); assert.match((await word(p))!, /Wait a moment: the design just picked is being built/); assert.equal(await panel(p).count(), 0); }
  await letGo(p);
});

test("E48: a ghost of a member that comes late, after another size or after Cancel, never shows", async (t) => {
  const p = await opened(t, "Late"), ghosts = () => p.locator(".view").getAttribute("data-ghosts");
  await start(p);
  await holdBuilder(p);
  await keys(p, "Length", "29");
  p.once("dialog", (d) => void d.accept());
  await button(p, "Cancel").click(); await panel(p).waitFor({ state: "detached" });
  await letGo(p); await built(p); await p.waitForTimeout(300);
  assert.equal(await ghosts(), "0");
});

for (const look of LOOKS) test(`${look} at 1366 x 768: nothing covers a box, the member or the frame, and every word is seen`, async (t) => {
  const p = await opened(t, `Look ${look}`, SCENE, {}, { viewport: SIZES[0], colorScheme: look, bypassCSP: true });
  const free = async (when: string) => {
    await p.evaluate(() => document.fonts.ready); await frames(p); await tidy(p, when);
    const under = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>(".nx .floats :is(input, select), [data-pane=plate] :is(input, select, button)")].filter((e) => { const r = e.getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !(at && (at === e || e.contains(at))); }).map((e) => e.getAttribute("aria-label") ?? e.textContent));
    assert.deepEqual(under, [], when);
  };
  const at = await lens(p);
  await start(p); await free("a new member"); await contrast(p, "a new member");
  await press(p, at([16, -8, 0])); await hover(p, at([32, -8, 0])); await contrast(p, "before the second click");
  await press(p, at([32, -8, 0]));
  for (const k of ["from", "to"] as const) {
    await openEnd(p, k); await p.waitForTimeout(100); await free(`its ${k} end`); await contrast(p, `its ${k} end`);
    for (const e of ["from", "to"] as const) { const [x, y] = await markAt(p, e); assert.ok(await p.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.matches("[data-mark]"), [x, y]), `the ${e} mark is free while ${k} is open`); }
  }
  await button(p, "Make it a part").click(); await panel(p).waitFor({ state: "detached" }); await built(p);
  await start(p, "frame"); await free("a new frame"); await contrast(p, "a new frame");
  await p.keyboard.press("Escape");
});

for (const viewport of SIZES) test(`at ${viewport.width} x ${viewport.height} the row of tools holds the frame and nothing runs out`, async (t) => {
  const p = await opened(t, `Bar ${viewport.width}`, SCENE, {}, { viewport });
  await p.locator(".groups").getByRole("button", { name: "Solid", exact: true }).click();
  await p.locator('.bar [data-tool="frame"]').waitFor(); await tidy(p, "the row");
});
