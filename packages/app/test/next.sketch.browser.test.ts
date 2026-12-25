// The sketch on the new screen (step S4, piece A6): an arc and a slot with three clicks, a point that is pulled, the size between
// two points, and the points for a hand on the keys. The locks have a file of their own, next.locks.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SCHEMA, sketchTools as T } from "@gerarden-cad/core";
import { done, errors, find, frames, LOOKS, near, open, person, size, tidy, use, word } from "./next.page.ts";
import { save } from "./next.plate.ts";
import { focused, inSight, LONG, stepOf } from "./next.member.ts";
import { contrast } from "./next.contrast.ts";
import { click, at, edit, finish, opened, page, pick, place, PLATE, points, pulled, RECT, rest, SIZED, toMarks, watch, type P2 } from "./next.sketched.ts";
import { holds, keep, says, tabTo, volumes } from "./next.solid.ts";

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
