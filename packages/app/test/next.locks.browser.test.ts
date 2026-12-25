// The locks of a sketch on the new screen (step S4, piece A6): one of every kind added and taken off, locks that fight, and an old
// arc that says where it goes before it does.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Page } from "playwright";
import { SCHEMA, sketchTools as T } from "@gerarden-cad/core";
import { done, errors, find, frames, LOOKS, near, open, person, size, tidy, use, word } from "./next.page.ts";
import { save } from "./next.plate.ts";
import { focused, stepOf } from "./next.member.ts";
import { contrast } from "./next.contrast.ts";
import { says, tabTo, unsaved } from "./next.solid.ts";
import { at, edit, finish, opened, pick, place, PLATE, pulled, rest, watch, type P2 } from "./next.sketched.ts";

type S = ReturnType<typeof T.newSketch>;
const card = (p: Page) => p.locator('[data-pane="plate"]');
const listed = (p: Page) => card(p).locator(".locklist li > span").allTextContents();
const red = (p: Page) => p.locator(".over .bad").evaluateAll((all) => [...new Set(all.map((e) => (e as SVGElement).dataset.item ?? (e as SVGElement).dataset.point!))].sort());
/** Lines, circles and arcs that are not in line, level or locked yet. */
const ODD = [
  (s: S) => T.line(s, [0, 0], [4, 0.5]).sketch, (s: S) => T.line(s, [6, 0], [6.5, 3]).sketch, (s: S) => T.line(s, [0, 3], [4, 4]).sketch,
  (s: S) => T.circle(s, [9, 1], [9.5, 1]).sketch, (s: S) => T.circle(s, [9, 4], [10, 4]).sketch, (s: S) => T.line(s, [0, 6], [3, 6]).sketch, (s: S) => T.arcThrough(s, "p10", [4, 6.7], [4.2, 8]).sketch,
].reduce((s, add) => add(s), T.newSketch("Odd", "top", [0, 0, 0]));
/** Where a click takes this: a point, or a place on a line, an arc or a circle that no point is near. */
async function clickOn(p: Page, id: string): Promise<void> {
  const to = await (async (): Promise<P2> => {
    if (id.startsWith("p")) return at(p, id);
    const k = ODD.items[id]!;
    if ("line" in k) { const [a, b] = [await at(p, k.line[0]), await at(p, k.line[1])]; return [a[0] + (b[0] - a[0]) * 0.4, a[1] + (b[1] - a[1]) * 0.4]; }
    if ("arc" in k) return onArc(p, k.arc);
    await toMark(p, id);
    const box = (await p.locator(".floats .mark").boundingBox())!;
    return [box.x + box.width / 2, box.y + box.height / 2 + 30];
  })();
  await p.mouse.move(...to); await p.mouse.click(...to); await frames(p);
}
const toMark = async (p: Page, id: string) => { await p.locator(".floats .mark button").focus(); for (let i = 0; i < 40 && !(await focused(p)).includes(` ${id}`); i++) await p.keyboard.press("ArrowRight"); await frames(p); };
const quiet = async (p: Page) => assert.doesNotMatch((await word(p)) ?? "", /fight|taken back|cannot/);

const EVERY: [kind: string, on: string[], says: string, value?: string][] = [
  ["Level", ["l1"], "l1 is level"], ["Plumb", ["l2"], "l2 is plumb"], ["Fixed", ["p1"], "p1 is fixed"], ["Together", ["p2", "p3"], "p2 and p3 are together"],
  ["On", ["o1", "p4"], "p4 is on o1"], ["Parallel", ["l1", "l3"], "l1 and l3 are parallel"], ["Square", ["l1", "l2"], "l1 is square to l2"], ["Equal", ["o1", "o2"], "o1 and o2 are equal"],
  ["Tangent", ["a1", "l4"], "a1 and l4 are tangent"], ["Symmetric", ["l2", "p1", "p7"], "p1 and p7 mirror each other about l2"], ["Middle", ["l3", "p4"], "p4 is the middle of l3"],
  ["Size", ["o2"], "o2 is 2.5", "2 1/2"], ["Distance", ["p1", "p3"], "p1 is 5 from p3", "5"], ["Across", ["p5", "p6"], "p6 is 4.25 across from p5", "4.25"], ["Up", ["p1", "p5"], "p5 is 3.5 up from p1", "3 1/2"], ["Angle", ["l1", "l2"], "l1 is at 60 degrees to l2", "60"],
];
test("one lock of every kind: picked in the drawing first, offered only where it fits, said in the old list's words, and taken off again", async (t) => {
  const p = await opened(t, "Every kind", [ODD]);
  await edit(p, "Odd");
  await use(p, "locks"); await card(p).waitFor();
  assert.deepEqual(await listed(p), []);
  for (const [kind, on, words, value] of EVERY) {
    for (const id of on) await clickOn(p, id);
    assert.match((await card(p).locator("[data-picked]").textContent())!, new RegExp(`Picked: ${on.join(", ")}$`), kind);
    await card(p).getByRole("group", { name: "Kinds of lock" }).getByRole("button", { name: kind, exact: true }).click();
    if (value) { const b = card(p).getByLabel(`${kind} of the lock`); await b.waitFor(); await p.keyboard.type(value); await p.keyboard.press("Enter"); }
    await rest(p); await quiet(p);
    assert.deepEqual(await listed(p), [words], kind);
    await card(p).getByRole("button", { name: `Take off: ${words}` }).click(); await rest(p);
    assert.deepEqual(await listed(p), [], `${kind} is off`);
    await p.keyboard.press("Escape"); await frames(p); // lets go of what is picked, and the card stays
    assert.match((await card(p).locator("[data-picked]").textContent())!, /^Pick what/);
  }
  // Only what fits is offered.
  for (const [on, kinds] of [[["o1"], "Size"], [["p1"], "Fixed"], [["l1"], "Level,Plumb,Size"], [["l1", "o1"], ""], [["l1", "l2"], "Parallel,Square,Equal,Angle"], [["p1", "p2"], "Distance,Across,Up"], [["p1", "l2"], "On,Middle,Distance"]] as [string[], string][]) {
    for (const id of on) await clickOn(p, id);
    assert.equal((await card(p).locator(".kinds button").allTextContents()).join(), kinds, on.join());
    await p.keyboard.press("Escape"); await frames(p);
  }
  await p.keyboard.press("Escape"); await card(p).waitFor({ state: "detached" });
  assert.equal(await p.locator(".tools.drawing").count(), 1, "still in the sketch");
  assert.deepEqual(errors, []);
});

test("by keyboard alone: a line is found, locked level, sized, looked at in the list and let go of", async (t) => {
  const p = await opened(t, "Lock keys", [ODD]);
  await edit(p, "Odd");
  await find(p, "locks"); await card(p).waitFor(); await frames(p);
  assert.match(await focused(p), /^Point p1/, "the hand is on the drawing at once");
  await pick(p, /^Line l1/);
  await tabTo(p, "Level"); await p.keyboard.press("Enter"); await rest(p);
  assert.deepEqual(await listed(p), ["l1 is level"]);
  near((await place(p, "p1"))[1], (await place(p, "p2"))[1], 1e-3, "it is level now");
  await tabTo(p, "Size"); await p.keyboard.press("Enter"); await frames(p);
  assert.equal(await focused(p), "Size of the lock");
  await p.keyboard.type("5"); await p.keyboard.press("Enter"); await rest(p);
  assert.deepEqual(await listed(p), ["l1 is level", "l1 is 5"]);
  await tabTo(p, "Take off: l1 is level");
  assert.equal(await p.locator('.over .taken.hot[data-item="l1"]').count(), 1, "what it holds lights up");
  await p.keyboard.press("Enter"); await rest(p);
  assert.deepEqual(await listed(p), ["l1 is 5"]);
  assert.equal(await focused(p), "Take off: l1 is 5", "the hand stays in the list");
  await finish(p); await done(p, 2);
  assert.deepEqual(Object.values(stepOf(await save(p), "Odd").locks), [{ size: "l1", value: 5 }]);
  assert.deepEqual(errors, []);
});

const FIXED = [{ fixed: "p1" }, { size: "l1", value: 6 }, { size: "l2", value: 4 }].reduce((s, lock) => T.addLock(s, lock).sketch, T.rectangle(T.newSketch("Box", "top", [0, 0, 0]), [0, 0], [6, 4]).sketch);
test("Size puts the card of the locks away and shows the sizes again, and only the one in use is lit", async (t) => {
  const p = await opened(t, "Size after locks", [FIXED]), lit = () => p.locator(".tools.drawing :is([data-tool=size], [data-tool=locks])[aria-pressed=true]").evaluateAll((all) => all.map((e) => (e as HTMLElement).dataset.tool));
  await edit(p, "Box");
  assert.deepEqual(await lit(), ["size"]);
  await use(p, "locks"); await card(p).waitFor();
  assert.deepEqual(await lit(), ["locks"]);
  await use(p, "size"); await frames(p);
  assert.equal(await card(p).count(), 0);
  assert.deepEqual(await lit(), ["size"]);
  assert.equal(await size(p, "Width").inputValue(), "6");
  assert.deepEqual(errors, []);
});

test("a lock that fights the others is taken back in words, with those it fights marked red until the next change", async (t) => {
  const p = await opened(t, "One too many", [FIXED]);
  await edit(p, "Box"); await use(p, "locks");
  const [a, b] = [await at(p, "p3"), await at(p, "p4")];
  await p.mouse.click((a[0] + b[0]) / 2, a[1]); await frames(p); // l3, across from l1
  await card(p).getByRole("button", { name: "Size", exact: true }).click(); await p.keyboard.type("5"); await p.keyboard.press("Enter"); await rest(p);
  await says(p, /does not fit the others, so it was taken back.*fight/);
  assert.equal((await listed(p)).some((l) => /is 5/.test(l)), false);
  assert.ok((await red(p)).includes("l3") && (await red(p)).includes("l1"), `red: ${await red(p)}`);
  await p.keyboard.press("Escape"); await frames(p);
  assert.ok((await card(p).locator(".locklist .fights").count()) > 1, "the locks it fights stand first in the list, by name");
  assert.match((await listed(p))[0]!, / fights$/);
  await pulled(p, await at(p, "p3"), [a[0] + 60, a[1] - 40]); await p.mouse.up(); await rest(p); // nothing gives
  assert.deepEqual(await place(p, "p3"), [6, 4]);
  assert.equal(await unsaved(p), false, "nothing of it is left in the design");
  assert.deepEqual(errors, []);
});

test("a sketch that was saved with locks that fight opens with them named and red, and taking one off puts it right", async (t) => {
  const fight = { ...FIXED, locks: { ...FIXED.locks, k20: { size: "l3", value: 5 } } };
  const p = await opened(t, "Fight", [fight]);
  await edit(p, "Box");
  await says(p, /fight/); await card(p).waitFor();
  assert.ok((await red(p)).includes("l3"), "red on the drawing");
  await card(p).locator('[data-lock="k20"].fights').waitFor();
  assert.equal(await unsaved(p), false, "opening it changes nothing");
  await card(p).getByRole("button", { name: "Take off: l3 is 5" }).click(); await rest(p);
  assert.deepEqual(await red(p), []);
  assert.equal(await card(p).locator(".fights").count(), 0);
  assert.equal(await p.locator(".tools.drawing .st").textContent(), "Sizes set");
  await finish(p); await done(p, 2);
  await use(p, "undo"); await p.waitForFunction(() => !document.querySelector(".doc small"));
  assert.deepEqual(errors, []);
});

test("an old arc says where it goes before anything moves; closed again the sketch is the same letter for letter, and the first change takes it there", async (t) => {
  const old = T.fillet(T.rectangle(T.newSketch("Sketch 1", "top", [0, 0, 0]), [0, 0], [6, 4]).sketch, "p3", 0.5).sketch;
  for (const k of Object.values(old.locks!)) if (k.size === "a1") k.value = 1;
  Object.assign(old.locks!, { k20: { fixed: "p1" }, k21: { size: "l1", value: 6 }, k22: { size: "l4", value: 4 } });
  const p = await opened(t, "Old arc", [old]), arc = old.items.a1 as { arc: string[] };
  const radius = async () => { const [c, s] = [await place(p, arc.arc[0]!), await place(p, arc.arc[1]!)]; return Math.hypot(c[0] - s[0], c[1] - s[1]); };
  await edit(p, "Sketch 1");
  const note = card(p).locator("[data-old-arc]");
  assert.match((await note.textContent())!, /was saved with arc a1 at a radius of 0\.5, but the size typed for it is 1\..*Saving keeps the typed radius, 1\./);
  await rest(p);
  near(await radius(), 0.5, 1e-6, "nothing moved by itself");
  await finish(p); await done(p, 2);
  assert.equal(await unsaved(p), false, "opened and closed, and nothing to save");
  await edit(p, "Sketch 1"); await note.waitFor();
  await card(p).getByRole("button", { name: "Close Locks of Sketch 1" }).click(); await frames(p);
  await p.mouse.click(...await onArc(p, arc.arc)); await frames(p);
  assert.equal(await size(p, "Radius").inputValue(), "1", "the size that was typed");
  await size(p, "Radius").fill("1/2"); await p.keyboard.press("Enter"); await rest(p);
  near(await radius(), 0.5, 1e-6, "typed anew it stays where it was drawn");
  await use(p, "locks"); await frames(p);
  assert.equal(await note.count(), 0, "and nothing more is said of it");
  assert.deepEqual(errors, []);
});
/** The middle of a short arc in the window. */
async function onArc(p: Page, [c, a, b]: string[]): Promise<P2> {
  const [m, s, e] = [await at(p, c!), await at(p, a!), await at(p, b!)], r = Math.hypot(s[0] - m[0], s[1] - m[1]), way = [(s[0] + e[0]) / 2 - m[0], (s[1] + e[1]) / 2 - m[1]], l = Math.hypot(...way);
  return [m[0] + way[0]! / l * r, m[1] + way[1]! / l * r];
}

test("the same locks added on both screens give the same sketch", async (t) => {
  const p = await opened(t, "Both locks", [ODD]);
  await edit(p, "Odd"); await use(p, "locks");
  const ADD = EVERY.filter(([kind]) => /^(Level|Fixed|Parallel|Size|Tangent|Up)$/.test(kind));
  for (const [kind, on, , value] of ADD) {
    for (const id of on) await clickOn(p, id);
    await card(p).getByRole("button", { name: kind, exact: true }).click();
    if (value) { await p.keyboard.type(value); await p.keyboard.press("Enter"); }
    await rest(p); await quiet(p); await p.keyboard.press("Escape"); await frames(p);
  }
  await finish(p); await done(p, 2);
  const mine = stepOf(await save(p), "Odd"), o = watch(await open(await person(), ""));
  t.after(() => o.context().close());
  await o.locator("input[type=file]").setInputFiles({ name: "Old.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ schema: SCHEMA, customer: "Shop Stock", job: "Old", item: "Old", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [PLATE, ODD] })) });
  await o.getByRole("tab", { name: /^Sketch/ }).click();
  const its = o.locator('[data-source-sketch="Odd"]');
  for (const lock of Object.values(mine.locks as Record<string, Record<string, string | string[] | number>>)) {
    const [kind, on] = Object.entries(lock).find(([x]) => x !== "value")!;
    await its.getByLabel("Lock kind").selectOption(kind); await its.getByLabel("Lock on").fill([on].flat().join(" ")); await its.getByLabel("Lock value").fill(lock.value === undefined ? "" : String(lock.value));
    await its.getByRole("button", { name: "Add lock" }).click(); await frames(o); await its.locator(".solved").filter({ hasNotText: "Solving" }).waitFor(); await rest(o);
  }
  const theirs = stepOf(await save(o), "Odd"), even = (k: { points: Record<string, P2> }) => ({ ...k, points: Object.fromEntries(Object.entries(k.points).map(([id, q]) => [id, q.map((n) => Math.round(n * 1e4) / 1e4 + 0)])) });
  assert.deepEqual(even(theirs), even(mine));
  assert.deepEqual(errors, []);
});

test("Part of E40: the size of a lock says by its name what is wrong, and no lock is made", async (t) => {
  const p = await opened(t, "Lock sizes", [ODD]), wrong: string[] = [];
  await edit(p, "Odd"); await use(p, "locks");
  for (const [kind, on] of EVERY.filter((e) => e[3])) {
    for (const id of on) await clickOn(p, id);
    assert.match((await card(p).locator("[data-picked]").textContent())!, new RegExp(`Picked: ${on.join(", ")}$`), `${kind}, after ${wrong}`);
    await card(p).getByRole("button", { name: kind, exact: true }).click();
    const b = card(p).getByLabel(`${kind} of the lock`);
    for (const text of ["0", "-1", "", "0.0000001", "100000", "1/0", "abc"]) {
      if (/^(Across|Up)$/.test(kind) && /^(0|-1|0\.0000001)$/.test(text)) continue; // a place beside or level with the other one
      await b.fill(text); await p.keyboard.press("Enter"); await rest(p);
      const said = (await word(p)) ?? "", now = await listed(p);
      if (now.length) { wrong.push(`${kind} "${text}" was made: ${now}`); await card(p).locator(".locklist button").first().click(); await rest(p); }
      if (!said) wrong.push(`${kind} "${text}": no word`);
      if (!await b.count()) await card(p).getByRole("button", { name: kind, exact: true }).click();
    }
    await p.keyboard.press("Escape"); await p.keyboard.press("Escape"); await frames(p);
    if (!await card(p).count()) await use(p, "locks");
  }
  assert.deepEqual(wrong, []);
  assert.deepEqual(errors, []);
});

for (const look of LOOKS) test(`the card of the locks covers nothing and can be read, with a long list and with locks that fight (${look})`, async (t) => {
  const many = Array.from({ length: 6 }, (_, i) => i).reduce((s, i) => T.rectangle(s, [i * 3, 6], [i * 3 + 2, 8]).sketch, { ...FIXED, locks: { ...FIXED.locks, k5: { size: "l3", value: 5 } } } as typeof FIXED);
  const p = await opened(t, "Long list", [many], { colorScheme: look, bypassCSP: true });
  await edit(p, "Box"); await says(p, /fight/); await card(p).waitFor();
  await tidy(p, "fight"); await contrast(p, "fight");
  const l = await at(p, "p1"), r = await at(p, "p2"); await p.mouse.click((l[0] + r[0]) / 2, l[1]); await frames(p);
  await card(p).getByRole("button", { name: "Size", exact: true }).click(); await frames(p);
  await tidy(p, "picked"); await contrast(p, "picked");
  assert.deepEqual(await covered(p), []);
  assert.deepEqual(errors, []);
});
/** What a hand cannot reach on the card or beside the drawing, because something else lies over it. */
const covered = (p: Page) => p.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-pane="plate"] :is(button, input), .floats .spot:not(.mark) input')].flatMap((e) => {
  const r = e.getBoundingClientRect(), list = e.closest(".locklist")?.getBoundingClientRect(), y = r.top + r.height / 2;
  if (list && (y < list.top || y > list.bottom)) return []; // scrolled out of its own list
  const top = document.elementFromPoint(r.left + r.width / 2, y);
  return top && (top === e || e.contains(top)) ? [] : [`${e.getAttribute("aria-label") ?? e.textContent} under ${top?.className}`];
}));

