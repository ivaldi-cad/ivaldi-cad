// The sketch on the new screen (step S4, piece A6): an arc and a slot with three clicks, a point that is pulled, the size between
// two points, and the points for a hand on the keys. The locks have a file of their own, next.locks.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { Page } from "playwright";
import { SCHEMA, sketchTools as T } from "@gerarden-cad/core";
import type { DrawnSketch } from "@gerarden-cad/core/sketch";
import { done, errors, find, frames, LOOKS, near, open, openFile, person, size, tidy, use, word } from "./next.page.ts";
import { begin, save } from "./next.plate.ts";
import { focused, inSight, LONG, stepOf } from "./next.member.ts";
import { contrast } from "./next.contrast.ts";
import { click, at, edit, finish, opened, page, pick, place, PLATE, points, pulled, RECT, rest, SIZED, toMarks, watch, type P2 } from "./next.sketched.ts";
import { holds, keep, says, stand, tabTo, volumes } from "./next.solid.ts";

test("an arc and a slot by mouse, three clicks each, the shape on the pointer all the time; closed and pulled up they weigh what they should", async (t) => {
  const p = await opened(t, "Arc and slot", [SIZED]), got = volumes(p);
  await edit(p, "Mark");
  const to = await page(p);
  await use(p, "arc");
  await click(p, to, [0, 0], [2, 2]);
  await p.mouse.move(...to([4, 0])); await frames(p);
  assert.equal(await size(p, "Radius").inputValue(), "2", "the arc through the three places is shown before the third click");
  await p.mouse.click(...to([4, 0])); await rest(p);
  await use(p, "line");
  await click(p, to, [4, 0], [0, 0]); // both are points that are there: the line closes the arc
  await rest(p);
  assert.equal(await points(p), 4 + 3, "the line took the arc's own two ends");
  await use(p, "slot");
  await click(p, to, [0, 4]);
  await p.mouse.move(...to([4, 4])); await frames(p);
  assert.equal(await size(p, "Length").inputValue(), "4");
  await p.mouse.click(...to([4, 4]));
  await p.mouse.move(...to([4, 5])); await frames(p);
  assert.equal(await size(p, "Width").inputValue(), "2", "twice as far as the click is from the middle line");
  await p.mouse.click(...to([4, 5])); await rest(p);
  await finish(p); await done(p, 2);
  await find(p, "extrude"); await size(p, "Thick").fill("1"); await keep(p, 3);
  await holds(got, "Extrude 1", 14 * 10 - Math.PI * 2 ** 2 / 2 - 4 * 2 - Math.PI, "the frame without half a circle of 2 and the slot of 4 by 2, an inch thick");
  assert.deepEqual(errors, []);
});

test("an arc and a slot by keyboard alone: every place and size typed, and each one that is typed is set", async (t) => {
  const p = await opened(t, "By keys", []);
  await find(p, "arc");
  await p.keyboard.press("Enter"); // on the ground
  await p.locator(".floats .pair").waitFor();
  const type = async (...pairs: [string, string][]) => { for (const [name, text] of pairs) { await tabTo(p, name); await p.keyboard.type(text); } await p.keyboard.press("Enter"); await frames(p); };
  await p.keyboard.press("0"); // a number goes to the first box
  await type(["Start X", "0"], ["Start Y", "0"]);
  await type(["Along X", "1"], ["Along Y", "1"]);
  await type(["End X", "6"], ["End Y", "0"], ["Radius", "5"]);
  await rest(p);
  await find(p, "slot");
  await p.keyboard.press("1");
  await type(["Centre X", "0"], ["Centre Y", "-6"]);
  await type(["Length", "4"], ["Angle", "0"]);
  await type(["Width", "1 1/2"]);
  await rest(p);
  await finish(p); await done(p, 2);
  const k = stepOf(await save(p), "Sketch 1");
  assert.equal(k.items.a1.arc.length, 3);
  const [c, s, e] = k.items.a1.arc.map((id: string) => k.points[id]);
  near(Math.hypot(s[0] - c[0], s[1] - c[1]), 5, 1e-6, "the radius");
  near(c[1], -4, 1e-6, "the short way round, bent up as its place along says");
  assert.deepEqual([s, e].map((q: P2) => q.map((n) => Math.round(n * 1e6) / 1e6 + 0)).sort((a: number[], b: number[]) => a[0]! - b[0]!), [[0, 0], [6, 0]]);
  const locks = Object.values(k.locks) as Record<string, unknown>[];
  assert.ok(locks.some((l) => l.size === "a1" && l.value === 5) && locks.some((l) => l.size === "l1" && l.value === 4) && locks.some((l) => l.size === "a2" && l.value === 0.75), JSON.stringify(locks));
  assert.deepEqual(errors, []);
});

const SMALL = [{ fixed: "p1" }, { size: "l1", value: 6 }, { size: "l2", value: 7 }].reduce((s, lock) => T.addLock(s, lock).sketch, T.rectangle(T.newSketch("Mark", "top", [0, 0, 0]), [-1, -1], [5, 6]).sketch);
test("the same arc and slot drawn on both screens are the same sketch, but for the locks only the new one adds by itself", async (t) => {
  const p = await opened(t, "Both screens", [SMALL]);
  await edit(p, "Mark");
  const to = await page(p);
  await use(p, "arc"); await click(p, to, [0, 0], [2, 2], [4, 0]); await rest(p);
  await use(p, "slot"); await click(p, to, [0, 4], [4, 4], [4, 5]); await rest(p);
  await finish(p); await done(p, 2);
  const mine = stepOf(await save(p), "Mark"), o = watch(await open(await person(), ""));
  t.after(() => o.context().close());
  await o.locator("input[type=file]").setInputFiles({ name: "Old.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Old", item: "Old", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [PLATE, SMALL] })) });
  await o.getByRole("tab", { name: /^Sketch/ }).click();
  const card = o.locator('[data-source-sketch="Mark"]'), solved = () => card.locator(".solved").filter({ hasNotText: "Solving" }).waitFor();
  /** A click on a place of the old drawing, which fits itself anew to each tool and each shape; the page gives it whole pixels only. */
  const on = async (q: P2) => {
    await frames(o); await solved();
    const [A, B] = await Promise.all(["p1", "p3"].map((id) => card.locator(`[data-point="${id}"]`).evaluate((e) => { const r = e.getBoundingClientRect(), d = (e as SVGElement).dataset; return { q: [Number(d.x), Number(d.y)], at: [r.x + r.width / 2, r.y + r.height / 2] }; })));
    await o.mouse.click(...[0, 1].map((i) => A!.at[i]! + (q[i]! - A!.q[i]!) * (B!.at[i]! - A!.at[i]!) / (B!.q[i]! - A!.q[i]!) + 0.5) as P2);
  };
  const lock = async (kind: string, ids: string) => { await card.getByLabel("Lock kind").selectOption(kind); await card.getByLabel("Lock on").fill(ids); await card.getByRole("button", { name: "Add lock" }).click(); await frames(o); await solved(); };
  await card.getByRole("button", { name: "Arc", exact: true }).click();
  for (const q of [[0, 0], [2, 2], [4, 0]] as P2[]) await on(q);
  await card.getByRole("button", { name: "Arc", exact: true }).click();
  await lock("fixed", "p5");
  await card.getByRole("button", { name: "Slot", exact: true }).click();
  for (const q of [[0, 4], [4, 4], [4, 5]] as P2[]) await on(q);
  await card.getByRole("button", { name: "Slot", exact: true }).click();
  await lock("fixed", "p8"); await lock("horizontal", "l5");
  const theirs = stepOf(await save(o), "Mark"), even = (k: { points: Record<string, P2> }) => ({ ...k, points: Object.fromEntries(Object.entries(k.points).map(([id, q]) => [id, q.map((n) => Math.round(n * 1e6) / 1e6 + 0)])) });
  assert.deepEqual(even(mine), even(theirs));
  assert.deepEqual(errors, []);
});

test("a point that is pulled takes the sketch along as far as its locks let it, in one step of Undo; a fixed one stays and says so", async (t) => {
  const p = await opened(t, "Pull", [RECT]);
  await edit(p, "Loose");
  const to = await page(p);
  await pulled(p, to([6, 4]), to([8, 5]));
  await p.waitForFunction(() => document.querySelector<SVGElement>('[data-point="p3"]')?.dataset.x === "8");
  assert.deepEqual([await place(p, "p1"), await place(p, "p2"), await place(p, "p4")], [[0, 0], [8, 0], [0, 5]], "the level and plumb sides follow while the button is still down, and the fixed corner stays");
  await p.mouse.up(); await rest(p);
  await pulled(p, await at(p, "p1"), to([2, 2])); await p.mouse.up();
  await says(p, /p1 is held by its locks/);
  assert.deepEqual(await place(p, "p1"), [0, 0]);
  await finish(p); await done(p, 2);
  assert.match((await done(p, 2))[1]!, /8 x 5/);
  await use(p, "undo"); await p.waitForFunction(() => /6 x 4/.test(document.querySelector('.rule [data-step="Loose"]')!.textContent!));
  assert.equal(await p.locator('.bar [data-tool="undo"]').isDisabled(), true, "the whole pull was one step");
  assert.deepEqual(errors, []);
});

test("Part of E48 and E54: a pull asks one thing at a time and ends at the last place; a move with no button down lets go", async (t) => {
  const p = await opened(t, "Late pull", [RECT]);
  await edit(p, "Loose");
  const to = await page(p);
  let out = 0, most = 0, asked = 0;
  await p.route("**/api/solve", async (r) => { asked++; most = Math.max(most, ++out); await new Promise((f) => setTimeout(f, 60)); const a = await r.fetch(); out--; await r.fulfill({ response: a }); });
  await pulled(p, to([6, 4]), to([9, 6]), 25);
  await p.mouse.up();
  await p.waitForFunction(() => { const d = document.querySelector<SVGElement>('[data-point="p3"]')!.dataset; return d.x === "9" && d.y === "6"; });
  assert.equal(most, 1, "one question at a time");
  assert.ok(asked < 25, `${asked} questions for 25 moves`);
  await rest(p);
  await p.mouse.move(...to([9, 6])); await p.mouse.down(); await p.mouse.move(...to([8, 5]), { steps: 3 });
  await p.locator(".view").evaluate((e, [x, y]) => e.querySelector("canvas")!.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: x, clientY: y, buttons: 0 })), to([7, 4]));
  await p.mouse.move(...to([3, 3]), { steps: 3 }); await p.mouse.up(); await rest(p);
  near((await place(p, "p3"))[0], 8, 0.3, "it stays where it was let go of");
  assert.deepEqual(errors, []);
});

test("two points and how far apart they are: by mouse and by keyboard, as typed or as they stand; and a point goes to a typed place", async (t) => {
  const p = await opened(t, "Apart", [T.line(T.newSketch("Line", "top", [0, 0, 0]), [0, 0], [6, 4]).sketch, RECT]);
  await edit(p, "Loose");
  const to = await page(p);
  await click(p, to, [0, 0], [6, 4]);
  await size(p, "Distance").waitFor();
  assert.equal(await focused(p), "Distance");
  await p.keyboard.type("5"); await p.keyboard.press("Enter"); await rest(p);
  const [x, y] = await place(p, "p3");
  near(Math.hypot(x, y), 5, 1e-3, "the two corners are 5 apart");
  assert.equal(await size(p, "Distance").inputValue(), "5");
  await size(p, "Distance").fill("7"); await p.keyboard.press("Enter"); await rest(p);
  assert.equal(await size(p, "Distance").inputValue(), "7", "the same lock takes the new size");
  // The other diagonal by keys alone, as it stands.
  await toMarks(p); await pick(p, /^Point p2/); await toMarks(p); await pick(p, /^Point p4/);
  assert.equal(await focused(p), "Distance");
  await p.keyboard.press("Enter"); await rest(p);
  await finish(p); await done(p, 3);
  const k = stepOf(await save(p), "Loose"), apart = Object.values(k.locks as Record<string, { distance?: string[]; value?: number }>).filter((l) => l.distance);
  assert.deepEqual(apart.map((l) => l.distance), [["p1", "p3"], ["p2", "p4"]].slice(0, apart.length));
  assert.equal(apart[0]!.value, 7);
  await edit(p, "Line");
  await toMarks(p); await pick(p, /^Point p2/);
  await tabTo(p, "Point X"); await p.keyboard.type("3 1/2"); await p.keyboard.press("Enter"); await rest(p);
  near((await place(p, "p2"))[0], 3.5, 1e-3, "the point is where it was typed");
  near((await place(p, "p2"))[1], 4, 1e-3, "and as far up as it was");
  assert.deepEqual(errors, []);
});

test("a point that is there can be drawn from with the keyboard: a slot between two points, and a line on from a third", async (t) => {
  const p = await opened(t, "From a point", [RECT]);
  await edit(p, "Loose");
  await use(p, "line");
  await toMarks(p); await pick(p, /^Point p1/);
  await toMarks(p); await pick(p, /^Point p3/); await rest(p);
  await use(p, "slot");
  await toMarks(p); await pick(p, /^Point p2/);
  await toMarks(p); await pick(p, /^Point p4/);
  await tabTo(p, "Width"); await p.keyboard.type("1"); await p.keyboard.press("Enter"); await rest(p);
  await finish(p); await done(p, 2);
  const k = stepOf(await save(p), "Loose");
  assert.deepEqual(k.items.l5, { line: ["p1", "p3"] });
  const locks = Object.values(k.locks as Record<string, { coincident?: string[] }>).flatMap((l) => (l.coincident ? [l.coincident[0]] : []));
  assert.deepEqual(locks, ["p2", "p4"], "the slot's middles are held on the points they were put on");
  assert.deepEqual(errors, []);
});

test("Part of E40: a size box of a sketch says by its name what is wrong, and changes nothing", async (t) => {
  const p = await opened(t, "Sizes that cannot be", [SIZED]);
  await edit(p, "Mark");
  const to = await page(p), before = await points(p), wrong: string[] = [];
  const BAD = ["0", "-1", "", "0.0000001", "100000", "1/0", "abc", LONG];
  /** Draws up to a stage, types each bad size in a box, and presses Enter: nothing may be made or lost without a word. */
  const sweep = async (tool: "arc" | "slot", first: P2[], label: string, fine: RegExp) => {
    for (const text of BAD) {
      if (fine.test(text)) continue;
      await p.keyboard.press("Escape"); await p.keyboard.press("Escape"); await use(p, tool); await click(p, to, ...first);
      await p.mouse.move(...to([3.5, 1.5])); await frames(p);
      const box = size(p, label); await box.fill(text); await p.keyboard.press("Enter"); await rest(p);
      const said = await word(p);
      if (await points(p) !== before) { wrong.push(`${label} "${text}" was made`); await p.keyboard.press("Delete"); await rest(p); }
      if (!said || !new RegExp(`^${label}|"Mark"|far|radius|size|place`, "i").test(said)) wrong.push(`${label} "${text}": ${said}`);
    }
  };
  await sweep("arc", [[0, 0], [1, 1]], "Radius", /^$/);
  await sweep("arc", [[0, 0], [1, 1]], "End X", /^(0|-1||0\.0000001)$/);
  await sweep("arc", [[0, 0]], "Along X", /^(0|-1||0\.0000001|100000)$/);
  await sweep("slot", [[0, 0]], "Length", /^(100000)$/);
  await sweep("slot", [[0, 0], [3, 0]], "Width", /^$/);
  assert.deepEqual(wrong, []);
  assert.deepEqual(errors, []);
});

for (const look of LOOKS) test(`every stage of an arc and a slot stands clear in the window and can be read (${look})`, async (t) => {
  const p = await opened(t, "Looks", [SIZED], { colorScheme: look, bypassCSP: true });
  await edit(p, "Mark");
  const to = await page(p);
  for (const tool of ["arc", "slot"] as const) {
    const all: P2[] = tool === "arc" ? [[0, 0], [2, 2], [4, 0]] : [[0, 4], [4, 4], [4, 5]];
    await use(p, tool);
    for (const [i, q] of all.entries()) {
      await p.mouse.move(...to(q)); await frames(p);
      await tidy(p, `${tool} ${i}`);
      await contrast(p, `${tool} ${i}`);
      await p.mouse.click(...to(q)); await frames(p);
    }
    await rest(p);
    await p.keyboard.press("Escape"); await frames(p); await tidy(p, `${tool} made`);
  }
  await click(p, to, [0, 0], [4, 0]);
  await size(p, "Distance").waitFor(); await inSight(p, "two points");
  assert.deepEqual(errors, []);
});

/** The boxes that stand in the drawing, by name. */
const boxes = (p: Page) => p.locator(".floats .sz").evaluateAll((all) => all.map((e) => e.getAttribute("aria-label")));
test("a number half typed takes no box away and leaves the hand where it is: every box of every shape, letter by letter; an arc typed 1 then 2 has a radius of 12", async (t) => {
  const p = await opened(t, "Half typed", [SIZED]), wrong: string[] = [];
  await edit(p, "Mark");
  const type = async (...pairs: [string, string][]) => { for (const [name, text] of pairs) { await tabTo(p, name); await p.keyboard.type(text); } await p.keyboard.press("Enter"); await frames(p); };
  const stages: [string, [string, string][][]][] = [
    ["line", [[["Start X", "0"], ["Start Y", "0"]]]], ["rect", [[["Start X", "0"], ["Start Y", "0"]]]], ["circle", [[["Centre X", "0"], ["Centre Y", "0"]]]],
    ["arc", [[["Start X", "0"], ["Start Y", "0"]], [["Along X", "3"], ["Along Y", "1"]]]], ["slot", [[["Centre X", "0"], ["Centre Y", "0"]], [["Length", "4"], ["Angle", "0"]]]],
  ];
  for (const [tool, steps] of stages) {
    await use(p, tool);
    for (let done = 0; done <= steps.length; done++) {
      if (done) await type(...steps[done - 1]!); else await p.locator(".floats .pair").waitFor();
      const all = await boxes(p);
      for (const name of all) for (const text of ["12", "-3", "0", "6", "1/2", "abc"]) {
        await tabTo(p, name!); await p.keyboard.press("Control+a");
        for (const letter of text) {
          await p.keyboard.type(letter); await frames(p);
          const now = await boxes(p), at = await focused(p);
          if (JSON.stringify(now) !== JSON.stringify(all) || at !== name) wrong.push(`${tool} ${done}, ${name} "${text}": ${now} with the hand in ${at}`);
        }
      }
      await p.keyboard.press("Escape"); await frames(p);
      for (const before of steps.slice(0, done)) await type(...before);
    }
    await p.keyboard.press("Escape"); await p.keyboard.press("Escape"); await frames(p);
  }
  assert.deepEqual(wrong.slice(0, 5), []);
  await use(p, "arc");
  await type(["Start X", "0"], ["Start Y", "0"]); await type(["Along X", "3"], ["Along Y", "1"]);
  await type(["End X", "6"], ["End Y", "0"], ["Radius", "1"]);
  await says(p, /^Radius: that does not reach .* It takes 3 or more/);
  assert.equal(await points(p), 4, "and nothing was made");
  await size(p, "Radius").fill(""); await type(["Radius", "12"]); await rest(p);
  await finish(p); await done(p, 2);
  const k = stepOf(await save(p), "Mark"), [c, s, e] = k.items.a1.arc.map((id: string) => k.points[id]);
  near(Math.hypot(s[0] - c[0], s[1] - c[1]), 12, 1e-6, "the radius");
  assert.ok([s, e].some((q: P2) => Math.hypot(q[0] - 6, q[1]) < 1e-6), `it ends at 6, 0: ${JSON.stringify([s, e])}`);
  assert.deepEqual(errors, []);
});

/** Waits until the timeline says this of a step. */
const reads = (p: Page, name: string, what: RegExp) => p.waitForFunction(([n, w]) => new RegExp(w!).test(document.querySelector(`.rule [data-step="${n}"]`)!.textContent!), [name, what.source]);
test("Part of E48: a size typed while a pull is still on its way comes after it: both are kept, each its own step of Undo", async (t) => {
  const p = await opened(t, "Pull, then type", [RECT]);
  await edit(p, "Loose"); await rest(p);
  const to = await page(p);
  let slow = true;
  await p.route("**/api/solve", async (r) => { const a = await r.fetch(); if (slow) await new Promise((f) => setTimeout(f, 900)); await r.fulfill({ response: a }).catch(() => {}); });
  await pulled(p, to([6, 4]), to([9, 5]), 1); await p.mouse.up();
  await size(p, "Width").fill("8"); await p.keyboard.press("Enter");
  await rest(p); slow = false;
  assert.deepEqual([await place(p, "p1"), (await place(p, "p3")).map((n) => Math.round(n * 1e4) / 1e4)], [[0, 0], [8, 5]]);
  await finish(p); await done(p, 2); await reads(p, "Loose", /8 x 5/);
  await use(p, "undo"); await reads(p, "Loose", /9 x 5/); await rest(p);
  await use(p, "undo"); await reads(p, "Loose", /6 x 4/);
  assert.equal(await p.locator('.bar [data-tool="undo"]').isDisabled(), true, "two steps, no more");
  await use(p, "redo"); await reads(p, "Loose", /9 x 5/); await use(p, "redo"); await reads(p, "Loose", /8 x 5/);
  assert.deepEqual(errors, []);
});

test("Part of E48: two pulls and Finish before the first answer: both pulls are kept, each its own step of Undo", async (t) => {
  const p = await opened(t, "Pull twice", [RECT]);
  await edit(p, "Loose"); await rest(p);
  const to = await page(p);
  await p.route("**/api/solve", async (r) => { const a = await r.fetch(); await new Promise((f) => setTimeout(f, 700)); await r.fulfill({ response: a }).catch(() => {}); });
  await pulled(p, to([6, 4]), to([9, 5]), 1); await p.mouse.up();
  await pulled(p, to([0, 5]), to([0, 7]), 1); await p.mouse.up(); // the other corner of the top, where it shows already
  await finish(p); await rest(p); await reads(p, "Loose", /9 x 7/);
  await use(p, "undo"); await reads(p, "Loose", /9 x 5/); await rest(p); await use(p, "undo"); await reads(p, "Loose", /6 x 4/);
  await use(p, "redo"); await use(p, "redo"); await rest(p); await reads(p, "Loose", /9 x 7/);
  assert.deepEqual(errors, []);
});

test("Escape while a point is pulled lets go of it, and the sketch is as it was before the pull", async (t) => {
  const p = await opened(t, "Let go", [RECT]);
  await edit(p, "Loose"); await rest(p);
  const to = await page(p);
  for (const slow of [0, 500]) {
    await p.unrouteAll(); await p.route("**/api/solve", async (r) => { const a = await r.fetch(); await new Promise((f) => setTimeout(f, slow)); await r.fulfill({ response: a }).catch(() => {}); });
    await pulled(p, to([6, 4]), to([8, 5]));
    if (!slow) await p.waitForFunction(() => document.querySelector<SVGElement>('[data-point="p3"]')?.dataset.x === "8");
    await p.keyboard.press("Escape"); await frames(p);
    await p.mouse.move(...to([9, 6]), { steps: 3 }); await rest(p);
    assert.deepEqual(await place(p, "p3"), [6, 4], "it does not follow any more");
    await p.mouse.up(); await rest(p);
    assert.deepEqual(await place(p, "p3"), [6, 4], "nor when the button is let go of");
    assert.ok(await p.locator(".tools.drawing").count(), "the sketch is still open");
  }
  await finish(p); await done(p, 2);
  assert.equal(await p.locator('.bar [data-tool="undo"]').isDisabled(), true, "and there is nothing to undo");
  assert.deepEqual(errors, []);
});

test("what was said of a size that could not be read goes when that size is right: a slot on a face, a rectangle and a point", async (t) => {
  const p = await opened(t, "Said and put right", [...stand("Block"), RECT]), quiet = async (what: string) => assert.doesNotMatch((await word(p)) ?? "", /abc/, what);
  await find(p, "slot");
  await p.getByRole("button", { name: "Top of Block" }).press("Enter");
  await p.locator(".floats .pair").waitFor();
  const type = async (...pairs: [string, string][]) => { for (const [name, text] of pairs) { await tabTo(p, name); await p.keyboard.press("Control+a"); await p.keyboard.type(text); } await p.keyboard.press("Enter"); await frames(p); };
  await type(["Centre X", "abc"], ["Centre Y", "2"]); await says(p, /abc/); await type(["Centre X", "2"]); await quiet("the start");
  await type(["Length", "abc"]); await says(p, /^Length: "abc"/); await type(["Length", "3"], ["Angle", "0"]); await quiet("the length");
  await type(["Width", "abc"]); await says(p, /^Width: "abc"/); await type(["Width", "1"]); await rest(p); await quiet("the width");
  await use(p, "rect"); await type(["Start X", "1"], ["Start Y", "0.25"]);
  await type(["Width", "abc"], ["Height", "1/2"]); await says(p, /^Width: "abc"/); await type(["Width", "1/2"]); await rest(p); await quiet("the rectangle");
  await finish(p); await quiet("after Finish");
  await edit(p, "Loose"); await toMarks(p); await pick(p, /^Point p3/);
  await type(["Point X", "abc"]); await says(p, /abc/); await type(["Point X", "7"]); await rest(p); await quiet("the point");
  assert.deepEqual(errors, []);
});

/** Every point of the open sketch that something else stands on, so that a press there would not reach it. */
const covered = (p: Page) => p.locator(".over .node").evaluateAll((all) => all.flatMap((e) => { const r = e.getBoundingClientRect(), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return top && !top.closest(".nx .ui, .nx .floats, .nx .cube") ? [] : [`${(e as SVGElement).dataset.point} under ${top?.closest("[data-tag], .pair, .ui")?.textContent || top?.getAttribute("aria-label") || top?.className}`]; }));
const FEW: DrawnSketch[] = [
  RECT, SIZED, T.line(T.newSketch("Line", "top", [0, 0, 0]), [0, 0], [6, 4]).sketch, T.circle(T.newSketch("Round", "top", [0, 0, 0]), [0, 0], [2, 0]).sketch,
  T.slot(T.arcThrough(T.newSketch("Arc and slot", "top", [0, 0, 0]), [0, 0], [2, 2], [4, 0]).sketch, [0, 4], [4, 5], 1).sketch,
  [0, 1, 2, 3, 4, 5].reduce((s, i) => T.rectangle(s, [i % 3 * 3, i % 2 * 3], [i % 3 * 3 + 2, i % 2 * 3 + 2]).sketch, T.newSketch("Six", "top", [0, 0, 0])),
];
for (const viewport of [{ width: 1366, height: 768 }, { width: 1600, height: 900 }]) test(`no box stands on a point that can be pressed, with nothing, a point, a line or two points picked, and with a tool in the hand (${viewport.width} x ${viewport.height})`, async (t) => {
  const p = await opened(t, "On top", FEW, { viewport }), wrong: string[] = [];
  for (const k of FEW) {
    await edit(p, k.name); await rest(p);
    const look = async (when: string) => { await frames(p); for (const on of await covered(p)) wrong.push(`${k.name}, ${when}: ${on}`); }, all = Object.keys(k.points);
    await look("opened");
    for (const id of all) { await p.mouse.click(...await at(p, id)); await look(`${id} picked`); await p.keyboard.press("Escape"); await frames(p); }
    for (const id of all.slice(1, 4)) { await p.mouse.click(...await at(p, all[0]!)); await p.mouse.click(...await at(p, id)); await look(`${all[0]} and ${id}`); await p.keyboard.press("Escape"); await frames(p); }
    for (const [id, i] of Object.entries(k.items)) { await toMarks(p); await pick(p, new RegExp(`^(Line|Arc|Circle) ${id}\\b`)); await look(`${id} picked${"line" in i ? "" : ", round"}`); }
    for (const tool of ["line", "slot"]) { await use(p, tool); await look(`${tool} in the hand`); }
    await p.keyboard.press("Escape"); await finish(p); await frames(p);
  }
  assert.deepEqual(wrong, []);
  assert.deepEqual(errors, []);
});

test("a slot that was deleted comes back whole with Undo and goes again with Redo; the middle of an arc can be pulled", async (t) => {
  const slot = T.slot(T.newSketch("Slot", "top", [0, 0, 0]), [0, 0], [4, 0], 1).sketch, arc = T.arcThrough(T.newSketch("Arc", "top", [0, 0, 0]), [0, 0], [2, 2], [4, 0]).sketch;
  const both = { ...SIZED }, p = await opened(t, "Back and forth", [slot, arc, both]);
  await edit(p, "Mark"); const to = await page(p);
  await use(p, "slot"); await click(p, to, [0, 4], [4, 4], [4, 5]); await rest(p); await p.keyboard.press("Escape"); await frames(p);
  await finish(p); await done(p, 4);
  const made = stepOf(await save(p), "Mark");
  await edit(p, "Mark"); await toMarks(p); await pick(p, /^Line l5/); await p.keyboard.press("Escape"); await p.keyboard.press("Delete"); await rest(p);
  assert.equal(await points(p), 4, "it took its points along");
  await finish(p); await done(p, 4);
  await use(p, "undo"); await frames(p); await edit(p, "Mark"); await rest(p); assert.equal(await points(p), Object.keys(made.points).length); await finish(p);
  await use(p, "redo"); await frames(p); await edit(p, "Mark"); await rest(p); assert.equal(await points(p), 4); await finish(p);
  await use(p, "undo"); await frames(p); await rest(p);
  assert.deepEqual(await p.locator(".doc small").count(), 0, "the same design as was saved");
  await edit(p, "Arc"); await rest(p);
  const mid = arc.items.a1 as { arc: string[] }, m = mid.arc[0]!, was = await at(p, m);
  await pulled(p, was, [was[0], was[1] + 60]); await p.mouse.up(); await rest(p);
  const [c, s, e] = await Promise.all(mid.arc.map((id) => place(p, id))) as [P2, P2, P2];
  assert.ok(c[1] < arc.points[m]![1] - 0.1, `the middle went down: ${c}`);
  near(Math.hypot(s[0] - c[0], s[1] - c[1]), Math.hypot(e[0] - c[0], e[1] - c[1]), 1e-4, "both ends as far from it");
  assert.deepEqual(errors, []);
});

test("a named size in a box of a sketch is refused in words that say what it takes", async (t) => {
  const p = watch(await open(await person())); t.after(() => p.context().close());
  await begin(p, "By name", [PLATE, SIZED], { sizes: [{ name: "reach", value: 4 }] });
  await edit(p, "Mark"); const to = await page(p);
  await use(p, "slot"); await click(p, to, [0, 0]);
  await size(p, "Length").fill("reach"); await p.keyboard.press("Enter");
  await says(p, /^Length: "reach" is not a size here\. A sketch takes no named sizes yet\. Write 4, 4\.5, 4-1\/2, 3\/8 or 11 ga\.$/);
  assert.equal(await points(p), 4);
  assert.deepEqual(errors, []);
});

/** A sketch with a change to save, the window to save it from open, and its upper right corner held by the mouse, pulled to 9, 5. */
async function pulling(t: Parameters<typeof opened>[0], item: string, solver = 0) {
  const p = await opened(t, item, [RECT]);
  await edit(p, "Loose"); await size(p, "Width").fill("7"); await p.keyboard.press("Enter"); await rest(p);
  await toMarks(p); await pick(p, /^Point p3/); await p.keyboard.press("Escape"); await frames(p);
  await use(p, "locks"); await p.getByRole("button", { name: /^Take off: l\d is 7/ }).click(); await rest(p); await use(p, "size");
  await p.locator(".doc").click(); await p.getByLabel("Your name").fill("Test"); await p.getByLabel("Why").last().fill("While it is pulled");
  await frames(p);
  const to = await page(p);
  await pulled(p, to([7, 4]), to([9, 5]), 3);
  await rest(p); assert.deepEqual(await place(p, "p3"), [9, 5]);
  if (solver) await p.route("**/api/solve", async (r) => { const a = await r.fetch(); await new Promise((f) => setTimeout(f, solver)); await r.fulfill({ response: a }).catch(() => {}); });
  return { p, to, press: () => p.getByRole("button", { name: /^Save as/ }).last().press("Enter"), corner: (text: string) => stepOf(text, "Loose").points.p3 };
}
const onDisk = (saved: string) => fs.readFileSync(path.join(process.env.IVALDI_DATA!, saved), "utf8");
const unsaved = (p: Page) => p.locator(".doc small").count();

test("saved with the button still down on a pull: the file has the sketch from before it, and the pull is an unsaved change once it is let go of", async (t) => {
  const { p, to, press, corner } = await pulling(t, "Save in a pull");
  const [r] = await Promise.all([p.waitForResponse("**/api/save"), press()]), { saved } = await r.json() as { saved: string };
  await p.waitForFunction(() => !document.querySelector(".doc small")); // the saved version is open
  assert.deepEqual(corner(onDisk(saved)), [7, 4], "a whole sketch, as it was before the pull");
  await p.mouse.move(...to([9, 6]), { steps: 3 }); await rest(p);
  await p.mouse.up(); await rest(p);
  assert.deepEqual([await place(p, "p3"), await unsaved(p)], [[9, 6], 1], `the pull goes on, and counts as not saved: ${await word(p)}`);
  await finish(p); await done(p, 2);
  assert.deepEqual(corner(await save(p)), [9, 6], "and the next version has it");
  assert.deepEqual(errors, []);
});

for (const solver of [0, 600]) test(`a pull let go of while the save is under way is an unsaved change after it${solver ? ", its answer still on its way too" : ""}`, async (t) => {
  const { p, to, press, corner } = await pulling(t, `Let go in a save ${solver}`, solver);
  let go = () => {}; const free = new Promise<void>((r) => { go = r; }); let met = () => {}; const held = new Promise<void>((r) => { met = r; });
  await p.route("**/api/save", async (r) => { const a = await r.fetch(); met(); await free; await r.fulfill({ response: a }); });
  const answer = p.waitForResponse("**/api/save");
  await press(); await held;
  await p.mouse.move(...to([9, 6]), { steps: 2 }); await p.mouse.up(); await frames(p);
  go();
  const { saved } = await (await answer).json() as { saved: string };
  await p.getByRole("button", { name: /^Save as/ }).last().waitFor(); await rest(p);
  assert.deepEqual(corner(onDisk(saved)), [7, 4]);
  await p.waitForFunction(() => { const d = document.querySelector<SVGElement>('.over [data-point="p3"]')?.dataset; return d?.x === "9" && d.y === "6"; });
  assert.equal(await unsaved(p), 1, "it counts as not saved");
  assert.match((await p.locator(".app").textContent())!, /Newer unsaved changes are still on the source design/);
  await p.unrouteAll();
  await finish(p); await done(p, 2);
  assert.deepEqual(corner(await save(p)), [9, 6]);
  assert.deepEqual(errors, []);
});

for (const early of [false, true]) test(`another design with a sketch of the same name and sizes, opened with the button down on a pull, is not changed by it, and it is said that the pull was not kept${early ? "; so too for a pull that still waited for a typed size" : ""}`, async (t) => {
  const p = await opened(t, "First of two", [RECT]);
  p.on("dialog", (d) => void d.accept());
  await edit(p, "Loose"); await rest(p); await p.locator(".doc").click(); await frames(p);
  const to = await page(p);
  let go = () => {}; const free = new Promise<void>((r) => { go = r; });
  if (early) {
    await p.route("**/api/solve", async (r) => { const a = await r.fetch(); await free; await r.fulfill({ response: a }).catch(() => {}); });
    await size(p, "Width").fill("6 1/2"); await p.keyboard.press("Enter"); await frames(p);
  }
  await pulled(p, to([6, 4]), to([9, 5]), 3); if (!early) await rest(p);
  await openFile(p, "Second of two", [PLATE, RECT]);
  const said = await word(p);
  go(); await p.mouse.move(...to([8, 6]), { steps: 2 }); await p.mouse.up(); await rest(p); await p.waitForTimeout(300);
  assert.equal(await unsaved(p), 0, "nothing of it is in the other design");
  assert.match(said ?? "", /^The pull of p3 in Loose was not kept/);
  await edit(p, "Loose"); await rest(p);
  assert.deepEqual(await place(p, "p3"), [6, 4]);
  assert.deepEqual(errors, []);
});
