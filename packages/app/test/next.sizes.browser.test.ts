// Named sizes in the new screen (step S4, piece B2): each line of docs/new-screen-list.md that is a named size's, by mouse and
// by keyboard, typed key by key as a person does. The settings have a file of their own beside this one.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import type { Page } from "playwright";
import { errors, frames, LOOKS, open, openDesign, pane, person, tidy, use } from "./next.page.ts";
import { contrast } from "./next.contrast.ts";
import { addSize, alerts, at, focused, foot, heavier, line, list, openLike, save, saveBar, saved, settled, show, type, weight } from "./next.settings.ts";
import { working } from "./working.ts";

after(() => assert.deepEqual(errors, []));
const COFFEE = /^Coffee table/;
const plate = (name: string, w: number | string, x: number | string) => ({ kind: "plate", name, stock: "sheet 11ga", finish: "raw", plane: "top", at: [0, 0, 20], w, h: 10, holes: [{ x, y: 5, d: 0.5 }] });
async function start(t: { after: (f: () => Promise<void>) => void }, item: string, extra: object = {}, like = COFFEE): Promise<Page> {
  const p = await open(await person());
  t.after(() => p.context().close());
  await openLike(p, item, like, extra);
  await show(p, true);
  return p;
}
const text = async (p: Page, name: string) => (await line(p, `size:${name}`).textContent())!;

test("by mouse: add, name, a value or a formula, what it comes to, a note, what uses it, rename and delete", async (t) => {
  const p = await start(t, "Mouse sizes", { params: { kind: "coffee", H: 18 } });
  assert.match((await list(p).textContent())!, /type a number, a fraction or a formula such as width - 2 \* leg/);
  await list(p).getByRole("button", { name: "Add a size" }).click();
  await p.keyboard.type("span"); await p.keyboard.press("Enter");
  await at(p, "Value of span").click(); await p.keyboard.press("Control+a"); await p.keyboard.type("50-1/2");
  await list(p).getByRole("button", { name: "Add a size" }).click();
  await p.keyboard.type("third"); await p.keyboard.press("Enter");
  await at(p, "Value of third").click(); await p.keyboard.press("Control+a"); await p.keyboard.type("span / 3"); await p.keyboard.press("Enter");
  await settled(p);
  assert.match(await text(p, "third"), /= 16-13\/16.*Comes to 16-13\/16.*exactly 16\.8333/s);
  assert.match(await text(p, "third"), /Nothing uses it yet/);
  await at(p, "Note on third").click(); await p.keyboard.type("a third of the span"); await at(p, "Value of span").click(); await frames(p);
  assert.match(await text(p, "span"), /Used by 1: .*third/);
  assert.equal(await at(p, "Value of span").inputValue(), "50-1/2");
  // A setting that is a formula follows, and stays a formula.
  const lb = await weight(p);
  await show(p); await type(p, "Length", "span"); const long = await heavier(p, lb);
  await show(p, true); await at(p, "Value of span").click(); await p.keyboard.press("Control+a"); await p.keyboard.type("60"); await p.keyboard.press("Enter");
  await heavier(p, long);
  assert.match(await text(p, "span"), /Used by 2: .*Length/);
  // Renamed, all that uses it follows.
  await at(p, "Name of span").click(); await p.keyboard.press("Control+a"); await p.keyboard.type("reach"); await p.keyboard.press("Enter"); await settled(p);
  assert.equal(await at(p, "Value of third").inputValue(), "reach / 3");
  await show(p); assert.equal(await at(p, "Length").inputValue(), "reach"); await show(p, true);
  // In use, it is not deleted, and what uses it is named; one nothing uses goes.
  await at(p, "Value of reach").click(); await list(p).getByRole("button", { name: "Delete reach" }).click();
  assert.match(await alerts(p), /reach.*(third|Length)/);
  await at(p, "Value of third").click(); await list(p).getByRole("button", { name: "Delete third" }).click(); await frames(p);
  assert.equal(await line(p, "size:third").count(), 0);
  // The template's own are beside them.
  assert.match((await list(p).locator(".facts").textContent())!, /HHeight18/);
  const file = await saved(p);
  assert.deepEqual([file.sizes, file.params.L], [[{ name: "reach", value: 60 }], "reach"]);
});

test("by keyboard alone: two sizes, one of the other, renamed and deleted, and the keyboard always stands somewhere", async (t) => {
  const p = await start(t, "Key sizes"), key = p.keyboard;
  await addSize(p, "span", "45"); await addSize(p, "half", "span / 2");
  await key.press("Tab");
  assert.equal(await focused(p), "Note on half");
  await key.type("half of it"); await key.press("Tab");
  assert.equal(await focused(p), "Delete half");
  assert.match(await text(p, "half"), /= 22-1\/2/);
  await key.press("Enter"); await frames(p);
  assert.equal(await line(p, "size:half").count(), 0);
  assert.equal(await focused(p), "Name of span", "Delete gives the keyboard to its neighbour");
  // Undo is one change, not one key, and the line comes back with its note.
  await use(p, "undo"); await settled(p);
  await at(p, "Value of half").focus(); await frames(p);
  assert.equal(await at(p, "Note on half").inputValue(), "half of it");
  await type(p, "Name of span", "reach");
  assert.equal(await focused(p), "Name of reach", "the box keeps the keyboard through the new name");
  assert.equal(await at(p, "Value of half").inputValue(), "reach / 2");
  await key.press("Control+z"); await settled(p);
  assert.equal(await at(p, "Value of half").inputValue(), "span / 2");
  // Undo takes the line itself from under the keyboard.
  await at(p, "Name of half").focus();
  for (let i = 0; i < 6 && await line(p, "size:half").count(); i++) { await key.press("Control+z"); await settled(p); }
  assert.equal(await line(p, "size:half").count(), 0);
  assert.notEqual(await p.evaluate(() => document.activeElement!.tagName), "BODY");
  // Escape drops what is typed, then closes.
  if (!await line(p, "size:span").count()) await addSize(p, "span", "45");
  await at(p, "Value of span").focus(); await key.press("Control+a"); await key.type("9"); await key.press("Escape");
  assert.equal(await at(p, "Value of span").inputValue(), "45");
  await key.press("Escape"); await list(p).waitFor({ state: "detached" });
});

test("a named size that cannot be is refused in words, what was typed stays, and two that need each other are put right together", async (t) => {
  const p = await start(t, "Refused sizes", { sizes: [{ name: "aa", value: 10 }, { name: "bb", value: "aa * 2" }], params: { kind: "coffee", L: "bb + 30" } });
  const lb = await weight(p);
  for (const [bad, why] of [["1/0", /bb|size/], ["abc", /abc/], ["aa +", /aa \+|size/]] as [string, RegExp][]) {
    await type(p, "Value of bb", bad); await settled(p);
    assert.match(await alerts(p), why, bad);
    assert.equal(await at(p, "Value of bb").inputValue(), bad);
    assert.equal(await weight(p), lb);
  }
  await type(p, "Value of bb", "aa * 2"); await settled(p);
  assert.equal(await alerts(p), "");
  // A name that is taken, or is no name.
  for (const bad of ["aa", "2 x", ""]) { await type(p, "Name of bb", bad); assert.ok((await alerts(p)).length > 10, `the name ${bad}`); assert.equal(await at(p, "Name of bb").inputValue(), bad); await p.keyboard.press("Escape"); }
  // Each needs the other: refused, said, and put right by the second of the two.
  await type(p, "Value of aa", "bb / 2"); await settled(p);
  assert.match(await alerts(p) + await foot(p), /aa|bb/);
  assert.equal(await weight(p), lb);
  await type(p, "Value of bb", "24"); await settled(p);
  assert.deepEqual([await alerts(p), await foot(p)], ["", ""]);
  assert.match(await text(p, "aa"), /= 12/);
  assert.deepEqual((await saved(p)).sizes, [{ name: "aa", value: "bb / 2" }, { name: "bb", value: 24 }]);
});

test("a size that uses itself is refused in its own box and keeps the value it had, and one a switched off flange holds is not deleted (step 2.34a)", async (t) => {
  const p = await start(t, "Itself", { sizes: [{ name: "span", value: 40 }, { name: "lip", value: 1 }], params: { kind: "coffee", L: "span" },
    drawn: [plate("Tray", 10, 5), { kind: "flange", name: "Lip", plate: "Tray", edge: "bottom", height: "lip", angle: 90, way: "up", off: true }] });
  const lb = await weight(p);
  await type(p, "Value of span", "Span + 1"); await settled(p);
  assert.equal(await alerts(p), "span uses itself in its own formula, so it has no value.");
  assert.equal(await at(p, "Value of span").inputValue(), "Span + 1", "what was typed stays in its box");
  assert.equal(await weight(p), lb);
  await p.keyboard.press("Escape"); await settled(p);
  assert.deepEqual([await at(p, "Value of span").inputValue(), await alerts(p)], ["40", ""], "the size has the value it had");
  await at(p, "Value of lip").click(); await list(p).getByRole("button", { name: "Delete lip" }).click();
  assert.equal(await alerts(p), "lip is used by Lip height; change those first.");
  assert.equal(await line(p, "size:lip").count(), 1);
});

test("a rename while something typed is still in another box: both are kept, and the typed text follows the name", async (t) => {
  const p = await start(t, "Rename", { sizes: [{ name: "span", value: 40 }, { name: "gap", value: 2 }], params: { kind: "coffee", L: "span" } });
  await type(p, "Value of gap", "span +", "Tab");
  await type(p, "Name of span", "reach"); await settled(p);
  assert.equal(await at(p, "Value of reach").inputValue(), "40");
  assert.match(await at(p, "Value of gap").inputValue(), /^reach \+$/, "the text is still there, with the new name in it");
  await type(p, "Value of gap", "reach / 8"); await settled(p);
  assert.equal(await alerts(p), "");
  await show(p); assert.equal(await at(p, "Length").inputValue(), "reach");
  // Text in the box of the very size that is renamed goes with it.
  await show(p, true);
  await type(p, "Value of reach", "1/0", "Tab"); await type(p, "Name of reach", "span");
  assert.equal(await at(p, "Value of span").inputValue(), "1/0");
});

for (const bad of ["1/0", "1.23456"]) test(`the refused ${bad} of a renamed size goes with the size through Undo and Redo, and Save waits all the time`, async (t) => {
  const p = await start(t, `Held ${bad.replace("/", " over ")}`, { sizes: [{ name: "span", value: 40 }, { name: "gap", value: 2 }], params: { kind: "coffee", L: "span + 10" } });
  const holds = async (name: string, when: string) => {
    await show(p, true); await at(p, `Value of ${name}`).focus(); await frames(p);
    assert.equal(await at(p, `Value of ${name}`).inputValue(), bad, when);
    assert.ok((await line(p, `size:${name}`).getByRole("alert").textContent())!.length > 15, `${when}: said in words`);
    assert.match(await foot(p), new RegExp(`To put right: ${name}\\.`), when);
    const { says, ready } = await saveBar(p);
    assert.match(says, new RegExp(`Save waits: ${name} holds "${bad}"`), when);
    assert.equal(ready, false, when);
  };
  await type(p, "Value of gap", "3"); await settled(p); // a change to save, whatever becomes of the rename
  await type(p, "Value of span", bad, "Tab"); await type(p, "Name of span", "reach"); await settled(p); await holds("reach", "renamed");
  await use(p, "undo"); await settled(p); await holds("span", "after Undo");
  await use(p, "redo"); await settled(p); await holds("reach", "after Redo");
  // Another size takes the old name: the text is not its.
  await show(p, true); await addSize(p, "span", "7"); await settled(p); await holds("reach", "with a new span");
  assert.equal((await show(p, true), await at(p, "Value of span").inputValue()), "7");
  await use(p, "undo"); await use(p, "undo"); await use(p, "undo"); await use(p, "undo"); await settled(p); await holds("span", "after more Undo");
});

test("opened again after a rename, the text is with the same size, by its new name", async (t) => {
  const who = await person(); t.after(() => who.close());
  let p = await open(who);
  await openDesign(p, "Coffee"); await show(p, true);
  await addSize(p, "span", "40"); await settled(p);
  await type(p, "Value of span", "1/0", "Tab"); await type(p, "Name of span", "reach"); await settled(p);
  await p.close({ runBeforeUnload: false });
  p = await open(who);
  await openDesign(p, "Coffee");
  await p.getByRole("button", { name: "Bring them back" }).click(); await settled(p);
  await show(p, true);
  assert.equal(await at(p, "Value of reach").inputValue(), "1/0");
  assert.match(await foot(p), /To put right: reach\./);
});

test("a refused formula follows the name in it, and so do its words, through Undo and Redo", async (t) => {
  const p = await start(t, "Held formula", { sizes: [{ name: "span", value: 40 }, { name: "gap", value: 2 }], params: { kind: "coffee", L: "span + 10" } });
  await type(p, "Value of gap", "span + 0.12345", "Tab");
  const holds = async (name: string, not: string, when: string) => {
    await at(p, "Value of gap").focus(); await frames(p);
    assert.equal(await at(p, "Value of gap").inputValue(), `${name} + 0.12345`, when);
    const said = await alerts(p);
    assert.ok(said.includes(name) || !said.includes(not), `${when}: ${said}`);
    assert.ok(said.length > 15 && !said.includes(not), `${when}: ${said}`);
    assert.equal((await saveBar(p)).ready, false, when); await show(p, true);
  };
  await type(p, "Name of span", "reach"); await settled(p); await holds("reach", "span", "renamed");
  await use(p, "undo"); await settled(p); await holds("span", "reach", "after Undo");
  await use(p, "redo"); await settled(p); await holds("reach", "span", "after Redo");
});

test("E16: one size drives a plate's width, the place of its hole and the length of a leg, and one that is not used leaves them alone", async (t) => {
  const drawn = [plate("deck", "W", "W / 4"), { kind: "member", name: "rail", stock: "tube 1x1 16ga", from: [0, 0, 30], to: ["W - 2", 0, 30], finish: "raw" }];
  const p = await start(t, "One size", { sizes: [{ name: "W", value: 24 }, { name: "spare", value: 1 }], drawn });
  const at24 = await weight(p);
  await type(p, "Value of W", "30"); const at30 = await heavier(p, at24);
  assert.notEqual(at30, at24);
  const file = JSON.parse(await save(p));
  assert.equal(file.sizes[0].value, 30);
  assert.deepEqual([file.drawn[0].w, file.drawn[0].holes[0].x, file.drawn[1].to[0]], ["W", "W / 4", "W - 2"], "the formulas stay formulas");
  await show(p, true); await p.locator(".tabrow").getByRole("button", { name: "Cut list" }).click(); await frames(p);
  assert.match((await pane(p, "panel").textContent())!, /1x1 tube 28, 90\/90/, "the cut list has the rail at its new length");
  await show(p, true);
  await type(p, "Value of spare", "7"); await settled(p);
  assert.equal(await weight(p), at30);
  await type(p, "Value of W", "24"); assert.equal(await heavier(p, at30), at24);
});

test("E21: a size that takes the plate from under its hole breaks that step, which is said by name, and put back it is all there again", async (t) => {
  const p = await start(t, "Early change", { sizes: [{ name: "W", value: 24 }], drawn: [plate("deck", "W", 20)] }), lb = await weight(p);
  await type(p, "Value of W", "12"); await settled(p);
  assert.match(await foot(p), /deck is broken: .*hole/);
  assert.equal(await at(p, "Value of W").inputValue(), "12");
  await type(p, "Value of W", "24"); await settled(p);
  assert.deepEqual([await alerts(p), await foot(p), await weight(p)], ["", "", lb]);
});

test("the same named sizes on both screens are the same design file", async (t) => {
  const files: string[] = [];
  for (const isNew of [false, true]) {
    const p = await open(await person());
    t.after(() => p.context().close());
    await openLike(p, `Twice ${isNew ? "new" : "old"}`, COFFEE);
    if (isNew) { await show(p, true); await addSize(p, "span", "50-1/2"); await addSize(p, "half", "span / 2"); await type(p, "Name of span", "reach"); await at(p, "Value of half").focus(); await type(p, "Note on half", "half of it"); await show(p); await type(p, "Length", "half * 2 + 1"); await settled(p); } else {
      await use(p, "oldscreen"); await p.getByRole("tab", { name: "Parameters" }).click();
      const add = p.getByRole("button", { name: "Add a size" });
      const put = async (label: string, to: string) => { const b = p.getByLabel(label, { exact: true }); await b.fill(to); await b.press("Enter"); };
      await add.click(); await put("Name of size1", "span"); await put("Value of span", "50-1/2");
      await add.click(); await put("Name of size2", "half"); await put("Value of half", "span / 2");
      await put("Name of span", "reach"); await put("Note on half", "half of it"); await put("Length", "half * 2 + 1");
    }
    files.push(await save(p));
  }
  const plain = (f: string) => f.replaceAll(/Twice (new|old)/g, "Twice").replaceAll(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, "then");
  assert.equal(plain(files[1]!), plain(files[0]!));
  assert.match(files[1]!, /half \* 2 \+ 1/);
});

test("a design with 40 named sizes stays quick to type in", async (t) => {
  const sizes = Array.from({ length: 40 }, (_, i) => ({ name: `s${i}`, value: i ? `s${i - 1} + 1/8` : 2 }));
  const p = await start(t, "Forty", { sizes, params: { kind: "coffee", L: "s39 + 40" } });
  await at(p, "Value of s20").focus(); await p.keyboard.press("Control+a");
  const typed = "s19 + 1/4 + 1/8 + 1/16 + 1/8";
  const { screen } = await working(p, async () => { for (const k of typed) await p.keyboard.press(k === " " ? "Space" : k); await frames(p); });
  const longest = Math.max(...screen), each = screen.reduce((a, b) => a + b, 0) / typed.length;
  assert.equal(await at(p, "Value of s20").inputValue(), typed);
  assert.ok(longest < 50 && each < 50, `a key took ${each.toFixed(0)} ms, the longest task ${longest.toFixed(0)} ms`); // CAD: ms of the computer's own work, half of what a hand begins to feel
  await p.keyboard.press("Enter"); await settled(p);
  assert.match(await text(p, "s39"), /=/);
});

for (const look of LOOKS) test(`1366 x 768, ${look}: many refusals, and nothing is covered, cut off or pale`, async (t) => {
  const who = await person({ colorScheme: look, bypassCSP: true });
  t.after(() => who.close());
  const p = await open(who);
  await openLike(p, `Full ${look}`, COFFEE, { sizes: Array.from({ length: 12 }, (_, i) => ({ name: `size_with_a_long_name_${i}`, value: "10 / 3" })) });
  await show(p);
  for (const l of ["Length", "Depth", "Height", "Top thickness", "Low frame height", "Stretcher height"]) await type(p, l, "1/0", "Tab");
  assert.match(await foot(p), /To put right: Length, Depth, Height and 3 more\./);
  await tidy(p, `settings ${look}`); await contrast(p, `settings ${look}`);
  // The one that was refused last is whole in sight without scrolling, box and words, above the foot.
  await type(p, "Stretcher height", "2/0", ""); await p.keyboard.press("Enter"); await frames(p);
  const seen = await p.evaluate(() => {
    const r = (e: Element) => e.getBoundingClientRect(), body = r(document.querySelector(".settings")!.closest(".body")!), foot = r(document.querySelector(".notyet")!), say = r(document.querySelector(".settings .refusal")!), box = r(document.activeElement!);
    return [box.top >= body.top - 1, say.bottom <= foot.top + 1, box.bottom <= foot.top + 1, foot.bottom <= body.bottom + 1];
  });
  assert.deepEqual(seen, [true, true, true, true]);
  await p.screenshot({ path: `out/b2-refused-${look}.png` });
  await list(p).getByRole("button", { name: "Go to it" }).click(); await frames(p);
  assert.equal(await focused(p), "Length");
  await show(p, true);
  await at(p, "Value of size_with_a_long_name_3").focus(); await frames(p);
  await tidy(p, `sizes ${look}`); await contrast(p, `sizes ${look}`);
  assert.equal(await pane(p, "tree").count(), 1);
  // What a formula comes to is as strong as any word, on the open line and on the others.
  const inks = await list(p).locator(".comes").evaluateAll((all) => all.map((e) => getComputedStyle(e).color === getComputedStyle(document.querySelector(".app.next")!).color));
  assert.deepEqual(inks, inks.map(() => true)); assert.equal(inks.length, 12);
});
