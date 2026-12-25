// Step 2.18's rows of known CAD errors, tried on the second half of the new screen (step S3): its tools, its timeline and what
// a late answer, a half done change, closing and a big design do to them. The first half's rows are in next.errors.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import type { Page } from "playwright";
import { block, built, crash, done, errors, find, frames, holdBuilder, letGo, open, openFile, pane, person, plate, size, url, use, word } from "./next.page.ts";
import { working } from "./working.ts";

after(() => assert.deepEqual(errors, [], "nothing went wrong in any page"));
const step = (p: Page, name: string) => p.locator(`.rule [data-step="${name}"]`);
const states = (p: Page) => p.locator(".rule [data-step]").evaluateAll((all) => all.map((e) => `${(e as HTMLElement).dataset.step}: ${(e as HTMLElement).dataset.state}`));
/** The design is the saved one, letter for letter: that is what the app itself asks before it says something is not saved. */
const asSaved = async (p: Page, when: string) => { await frames(p); assert.equal(await p.locator(".doc small").count(), 0, when); };
/** A round hole of this size at this place, on a face looking up at this height, through the solid named. */
const drilled = (into: string, at: [number, number], d: number, z: number) => [
  { kind: "sketch", name: "Spot", plane: "top", at: [0, 0, z], toward: true, points: { p1: at }, items: { o1: { circle: "p1", d } }, locks: { k1: { fixed: "p1" }, k2: { size: "o1", value: d } } },
  { kind: "hole", name: "Hole 1", sketch: "Spot", into, depth: "through" }];
/** Rolls the design back or forward to this many steps, by key. */
const roll = async (p: Page, n: number) => {
  const marker = p.getByRole("slider", { name: "Built up to here" });
  for (let at = Number(await marker.getAttribute("aria-valuenow")); at !== n; at += at < n ? 1 : -1) await marker.press(at < n ? "ArrowRight" : "ArrowLeft");
};
const plates = (n: number) => Array.from({ length: n }, (_, i) => ({ ...plate(`P${i + 1}`, [(i % 20) * 3, 0, Math.floor(i / 20) * 3], 2, 2, "front") }));

test("Part of E24: a step opened, changed and let go of is letter for letter as it was, a sketch and an extrude and a hole, and a bent flange taken out comes back with Undo changes (no step-by-step undo or redo: step 2.16)", async () => {
  const who = await person(), p = await open(who);
  await openFile(p, "Let go", [...block("Block", 6, 4, 1), ...drilled("Block", [1, 1], 0.375, 1)]);
  await done(p, 4);
  await step(p, "Block").dblclick();
  await size(p, "Thick").fill("2-1/2");
  await p.getByRole("button", { name: "Join" }).isDisabled();
  await p.keyboard.press("Escape");
  await p.locator(".floats").waitFor({ state: "detached" });
  await asSaved(p, "the extrude");
  await step(p, "Hole 1").dblclick();
  for (const [box, v] of [["X", "3"], ["Y", "2-1/4"], ["Size", "3/4"]]) await size(p, box!).fill(v!);
  await p.waitForFunction(() => document.querySelector('[data-step="Hole 1"] .mono')?.textContent === "3/4 at 3, 2-1/4");
  assert.equal(await p.locator(".doc small").count(), 1, "the change was really in the design");
  await p.keyboard.press("Escape");
  await p.locator(".floats").waitFor({ state: "detached" });
  await asSaved(p, "the hole and the sketch it is drawn in");
  await p.keyboard.press("h"); // a new hole, let go of before it is kept
  await size(p, "Size").waitFor();
  await p.keyboard.press("Escape");
  await asSaved(p, "a hole never placed");
  await step(p, "Block outline").dblclick(); // a sketch with a change that is refused
  await size(p, "Width").fill("0");
  await p.keyboard.press("Enter");
  assert.match((await word(p))!, /\S/, "it says why not");
  await use(p, "finish");
  await asSaved(p, "the sketch");
  assert.deepEqual(await done(p, 4), ["Block outline 6 x 4", "Block 1 thick", "Spot 3/8 across", "Hole 1 3/8 at 1, 1"]);

  await openFile(p, "Bent", [plate("Tray", [0, 0, 1], 12, 6), { kind: "flange", name: "Lip", plate: "Tray", edge: "bottom", height: 1.5, angle: 90, way: "up" }]);
  await done(p, 2);
  const weight = () => pane(p, "tree").locator(".sum").textContent(), was = await weight();
  await step(p, "Tray").click();
  await p.keyboard.press("Delete");
  assert.match((await word(p))!, /Lip is made from Tray/, "nothing falls by one press");
  await step(p, "Lip").click();
  await p.keyboard.press("Delete");
  await done(p, 1);
  assert.notEqual(await weight(), was);
  await p.getByRole("button", { name: "Undo changes" }).click(); // Open and save is still open from the file
  await done(p, 2);
  assert.equal(await weight(), was, "the flange is back, with its weight");
  await asSaved(p, "after Undo changes");
  await who.close();
});

test("Part of E48: the modeller's and the solver's answers held back while the size is changed again, the step is let go of, another design is opened and a sketch is started there land on nothing, and the newest size wins (the new screen in one window, not a design closed)", async () => {
  const who = await person(), p = await open(who), writes: string[] = [];
  p.on("request", (r) => { const { pathname } = new URL(r.url()); if (r.method() !== "GET" && !["/api/timeline", "/api/solve", "/api/solids"].includes(pathname)) writes.push(pathname); });
  // The page gives up on an old question to the modeller; it is kept open here, so its answer really does arrive late.
  await p.evaluate(() => { const send = window.fetch.bind(window); window.fetch = (to, o) => (to === "/api/solids" ? send(to, { ...o, signal: undefined }) : send(to, o)); });
  const gate = () => { let go = () => {}, met = () => {}; const held = new Promise<void>((r) => { met = r; }), free = new Promise<void>((r) => { go = r; }); return { go, met, held, free }; };
  const solids = gate(), solver = gate();
  await p.route("**/api/solids", async (r) => { if (r.request().postDataJSON().design.drawn.find((d: { name: string }) => d.name === "First")?.distance !== 4) return r.continue(); const a = await r.fetch(); solids.met(); await solids.free; await r.fulfill({ response: a }).catch(() => {}); });
  let slow = true;
  await p.route("**/api/solve", async (r) => { if (!slow || !/"value":5\b/.test(r.request().postData()!)) return r.continue(); slow = false; const a = await r.fetch(); solver.met(); await solver.free; await r.fulfill({ response: a }).catch(() => {}); });
  try {
    await openFile(p, "First design", block("First", 2, 3, 1.5));
    await done(p, 2);
    // The solver's answer for 5 comes after 3 was typed: 3 stays.
    await step(p, "First outline").dblclick();
    await size(p, "Width").fill("5");
    await p.keyboard.press("Enter");
    await solver.held;
    await size(p, "Width").fill("3");
    await p.keyboard.press("Enter");
    await step(p, "First outline").locator(".mono").getByText("3 x 3").waitFor();
    const late = p.waitForEvent("requestfinished", (r) => r.url().endsWith("/api/solve") && /"value":5\b/.test(r.postData()!));
    solver.go();
    await late;
    await p.waitForTimeout(400);
    assert.equal(await step(p, "First outline").locator(".mono").textContent(), "3 x 3", "the newest size wins");
    await use(p, "finish");
    // The modeller's answer for 4 thick comes when another design is open and a sketch is being drawn on it.
    await step(p, "First").dblclick();
    await size(p, "Thick").fill("4");
    await solids.held;
    await size(p, "Thick").fill("3");
    await p.keyboard.press("Escape");
    p.once("dialog", (d) => void d.accept());
    await openFile(p, "Second design", block("Second", 4, 4, 2));
    await done(p, 2);
    await use(p, "plane");
    await p.getByRole("button", { name: "Draw on the ground plane" }).press("Enter");
    await p.locator(".tools.drawing").waitFor();
    await pane(p, "tree").locator(".sum").getByText(/ lb/).waitFor();
    const screen = () => p.evaluate(() => ({ steps: document.querySelector(".rule")!.textContent, parts: document.querySelector('[data-pane="tree"]')!.textContent, word: document.querySelector(".nx .word")?.textContent, shown: document.querySelector<HTMLElement>(".view")!.dataset.shown, floats: document.querySelectorAll(".floats").length }));
    const was = await screen(), came = p.waitForEvent("requestfinished", (r) => r.url().endsWith("/api/solids") && /"distance":4\b/.test(r.postData()!));
    assert.match(was.parts!, /Second/);
    solids.go();
    await came;
    await p.waitForTimeout(500);
    assert.deepEqual(await screen(), was, "nothing on the screen changed");
    assert.deepEqual(writes, [], "nothing was written");
  } finally { solids.go(); solver.go(); await who.close(); }
});

test("Part of E49: closed with a tool open and work not saved it asks once, Cancel keeps the tool and the work, leaving ends it within 5 s; closed right after a save or while the modeller works it asks nothing it should not, and the last save opens (a page in the browser, not the program's own window)", async () => {
  const who = await person();
  let asked: string[] = [];
  const close = async (p: Page, leave: boolean) => {
    asked = [];
    const answer = (d: import("playwright").Dialog) => { asked.push(d.type()); void (leave ? d.accept() : d.dismiss()); };
    p.on("dialog", answer);
    await p.goto("about:blank", { timeout: 5000 }).catch(() => {});
    p.off("dialog", answer);
    return p.url() === "about:blank";
  };
  let p = await open(who);
  await p.keyboard.press("Control+n");
  for (const [k, v] of [["Customer", "Shop Stock"], ["Job", "Close"], ["Item", "Close block"]]) await p.getByLabel(k!, { exact: true }).fill(v!);
  await p.keyboard.press("Enter");
  await p.locator(".doc b").getByText("Close block", { exact: true }).waitFor();
  await use(p, "plane");
  await p.getByRole("button", { name: "Draw on the ground plane" }).press("Enter");
  await p.keyboard.press("r");
  for (const pair of [["0", "0"], ["2", "3"]]) { await p.keyboard.type(pair[0]!); await p.keyboard.press("Tab"); await p.keyboard.type(pair[1]!); await p.keyboard.press("Enter"); }
  await step(p, "Sketch 1").locator(".mono").getByText(/2 x 3|drawing/).waitFor();
  await p.keyboard.press("e");
  await size(p, "Thick").fill("1-1/2");
  assert.equal(await close(p, false), false, "Cancel brings you back");
  assert.deepEqual(asked, ["beforeunload"], "asked once");
  assert.equal(await size(p, "Thick").inputValue(), "1-1/2", "with the tool still open");
  await p.keyboard.press("Enter");
  assert.deepEqual(await done(p, 2), ["Sketch 1 2 x 3", "Extrude 1 1-1/2 thick"]);
  await use(p, "files");
  await p.getByLabel("Your name").fill("Test");
  await p.getByLabel("Why").fill("Close after this");
  const [saved] = await Promise.all([p.waitForResponse("**/api/save"), p.getByRole("button", { name: "Save as v1" }).click()]);
  assert.ok(((await saved.json()) as { ok: boolean }).ok);
  assert.ok(await close(p, true), "closed right after a save");
  await p.close();

  const mine = ((await (await fetch(`${url}api/designs`)).json()) as { name: string }[]).find((d) => /Close block/.test(d.name))!;
  /** Opens the design just saved from the list, which may still be open from before. */
  const pickMine = async (p: Page) => { if (!await p.getByLabel("Find a design").count()) await p.locator(".doc").click(); await p.getByLabel("Find a design").fill(mine.name); await p.locator(".line .show").first().click(); };
  p = await open(who);
  await pickMine(p); // the close falls in its rebuild
  assert.ok(await close(p, true), "closed while the modeller works");
  assert.deepEqual(asked, [], "nothing unsaved, nothing asked");
  await p.close();

  p = await open(who);
  await pickMine(p);
  assert.deepEqual(await done(p, 2), ["Sketch 1 2 x 3", "Extrude 1 1-1/2 thick"], "the last save opens");
  await step(p, "Extrude 1").dblclick();
  await size(p, "Thick").fill("2");
  await p.keyboard.press("Enter");
  await done(p, 2);
  assert.ok(await close(p, true), "leaving closes within 5 s");
  assert.deepEqual(asked, ["beforeunload"]);
  await who.close();
});

test("Part of E55: 200 plates open with under 5 s of work, and opening them, picking one, hiding it, rolling back one step, the whole job side by side and back each hold the screen for no more than 0.2 s at a time, by the page's own working time (not select all, a changed size, a dragged corner, a sketch of 200 locks or a printed drawing)", async () => {
  const who = await person(), p = await open(who);
  await p.waitForTimeout(1500); // the page's own start is not what is timed
  const calm = async (what: string, limit: number, does: () => Promise<unknown>) => {
    const spent = await working(p, async () => { await does(); await p.waitForTimeout(500); }), total = [...spent.screen, ...spent.worker].reduce((t, x) => t + x, 0), longest = Math.max(...spent.screen);
    assert.ok(total > 5, `${what}: the trace saw the screen at work, ${total.toFixed(0)} ms`);
    assert.ok(total < limit, `${what} took ${total.toFixed(0)} ms of work`);
    assert.ok(longest <= 200, `${what} held the screen for ${longest.toFixed(0)} ms`);
  };
  await calm("opening", 5000, async () => { await openFile(p, "200 plates", plates(200)); await p.locator('.view[data-shown="200"]').waitFor(); await p.waitForFunction(() => document.querySelectorAll(".rule [data-step]").length === 200); });
  await calm("picking", 5000, async () => { await step(p, "P200").click(); await p.locator(".pickbar").getByText("P200").waitFor(); });
  await calm("hiding", 5000, () => pane(p, "tree").getByRole("button", { name: "Show P7", exact: true }).click());
  await calm("rolling back", 5000, async () => { await p.getByRole("slider", { name: "Built up to here" }).press("ArrowLeft"); await p.locator('.view[data-shown="199"]').waitFor(); });
  await calm("the whole job", 5000, async () => { await use(p, "job"); await p.getByRole("region", { name: "Laser" }).locator("li").first().waitFor(); });
  await calm("back to the model", 5000, async () => { await p.getByRole("button", { name: "Model", exact: true }).click(); await p.locator(".tools").first().waitFor(); });
  await who.close();
});

test("Part of E56: a hole whose block shrinks away from under it is marked in the timeline, the parts list and the checks and all three marks go at once when the block is put back, and a hole changed from 1/2 to 3/8 and then to 1/4 reads the same in its box, the small toolbar and the timeline each time", async () => {
  const who = await person(), p = await open(who);
  const [outline, pulled] = block("Block", 6, 4, 1) as [{ locks: object }, object];
  await openFile(p, "Marks", [{ ...outline, locks: { ...outline.locks, k9: { fixed: "p1" } } }, pulled, ...drilled("Block", [5, 1], 0.5, 1)]);
  await done(p, 4);
  const wide = async (w: string) => { await step(p, "Block outline").dblclick(); await size(p, "Width").fill(w); await p.keyboard.press("Enter"); await step(p, "Block outline").locator(".mono").getByText(`${w} x 4`).waitFor(); await use(p, "finish"); };
  await use(p, "rules");
  await p.locator(".tabrow button").getByText("Checks").click();
  const checks = pane(p, "panel"), tree = async () => (await pane(p, "tree").textContent())!.replace(/built in \d+ ms/, ""); // how long the build took is another each time
  assert.equal(await checks.locator(".warn").count(), 0);
  const calm = await tree();
  await wide("3");
  await step(p, "Hole 1").and(p.locator('[data-state="broken"]')).waitFor();
  assert.match((await step(p, "Hole 1").textContent())!, /broken/, "in words, not colour alone");
  await checks.locator(".warn").getByText(/Hole 1 does not build/).waitFor();
  assert.match((await tree())!, /not all weighed/);
  await wide("6");
  assert.deepEqual(await done(p, 4), ["Block outline 6 x 4", "Block 1 thick", "Spot 1/2 across", "Hole 1 1/2 at 5, 1"]);
  assert.equal(await checks.locator(".warn").count(), 0, "the checks are clean in the same moment");
  assert.equal(await tree(), calm, "and the parts list has its weight again");
  for (const d of ["3/8", "1/4"]) {
    await step(p, "Hole 1").dblclick();
    await size(p, "Size").fill(d);
    await p.keyboard.press("Enter");
    assert.deepEqual((await done(p, 4)).slice(2), [`Spot ${d} across`, `Hole 1 ${d} at 5, 1`]);
    await step(p, "Hole 1").click();
    await p.locator(".pickbar .num").getByText(d, { exact: true }).waitFor();
    await step(p, "Hole 1").dblclick();
    assert.equal(await size(p, "Size").inputValue(), d);
    await p.keyboard.press("Escape");
  }
  await who.close();
});

test("Part of E62: a part hidden before the design is rolled back past it is still hidden when it comes back, one shown again on the way stays shown, and nothing is left hidden when it is taken out (not fading or a detail view)", async () => {
  const who = await person(), p = await open(who), rail = (name: string, y: number) => plate(name, [0, y, 0.1196]);
  await openFile(p, "Roll", [rail("A", 0), rail("B", 6), rail("C", 12)]);
  const eye = (name: string) => pane(p, "tree").getByRole("button", { name: `Show ${name}`, exact: true }), hidden = () => p.locator(".view").getAttribute("data-hidden");
  await eye("C").click();
  await eye("B").click();
  await frames(p);
  assert.equal(await hidden(), "2");
  await roll(p, 1);
  await p.locator('.view[data-shown="1"]').waitFor();
  await roll(p, 2);
  await p.locator('.view[data-shown="2"]').waitFor();
  await frames(p);
  assert.equal(await eye("B").getAttribute("aria-pressed"), "false", "B came back hidden");
  await eye("B").click();
  await roll(p, 3);
  await p.locator('.view[data-shown="3"]').waitFor();
  await built(p);
  assert.deepEqual([await eye("B").getAttribute("aria-pressed"), await eye("C").getAttribute("aria-pressed"), await hidden()], ["true", "false", "1"]);
  await step(p, "C").click();
  await p.keyboard.press("Delete");
  await p.locator('.view[data-shown="2"]').waitFor();
  await frames(p);
  assert.equal(await hidden(), "0");
  assert.deepEqual(await states(p), ["A: built", "B: built"]);
  await who.close();
});

test("Part of E48: while the piece is being built again, the last one's weight, cut list and counts are marked as being worked out, and nothing jumps", async () => {
  const who = await person(), p = await open(who);
  await openFile(p, "Behind", [plate("Tray", [0, 0, 1], 12, 6), { kind: "flange", name: "Lip", plate: "Tray", edge: "bottom", height: 1.5, angle: 90, way: "up" }]);
  await done(p, 2);
  const sum = pane(p, "tree").locator(".sum"), was = await sum.textContent();
  await step(p, "Lip").click();
  await p.keyboard.press("Delete");
  await done(p, 1);
  const less = await sum.textContent(), at = await sum.boundingBox();
  assert.notEqual(less, was);
  // The page's own builder is asked late, so the answer for the flange put back is not there yet.
  await holdBuilder(p);
  await p.getByRole("button", { name: "Undo changes" }).click();
  await p.waitForFunction(() => document.querySelectorAll(".rule [data-step]").length === 2);
  await frames(p);
  const marked = async (what: string, where: string) => assert.equal(await p.locator(where).first().getAttribute("aria-busy"), "true", what);
  assert.equal(await sum.textContent(), less, "the last one's weight still stands there");
  await marked("the total weight", '[data-pane="tree"] .sum');
  await marked("the parts list's counts", '[data-pane="tree"] ul.scroll');
  await marked("the rules count on the bar", '.bar [data-tool="rules"] .st');
  assert.equal(await sum.evaluate((e) => getComputedStyle(e).textDecorationStyle), "dotted", "seen without colour");
  assert.deepEqual(await sum.boundingBox(), at, "and nothing moved");
  for (const [tool, tab] of [["cutlist", "Cut list"], ["cutlist", "Parts"], ["cutlist", "Checks"], ["cutlist", "Shop rules"]] as const) {
    if (tab === "Cut list") await use(p, tool);
    else await p.locator(".tabrow button").getByText(tab, { exact: true }).click();
    await marked(tab, '[data-pane="panel"] .counted');
  }
  await use(p, "job");
  for (const tile of ["laser", "cuts", "rules"]) await marked(`the whole job's ${tile} tile`, `.t-${tile} .note`);
  await marked("the whole job's laser parts", ".t-laser .scroll");
  await marked("the whole job's cut list", ".t-cuts .counted");
  await letGo(p);
  await p.locator('.app.next [aria-busy="true"]').first().waitFor({ state: "detached" });
  await p.getByRole("button", { name: "Model", exact: true }).click();
  await done(p, 2);
  assert.equal(await sum.textContent(), was, "the flange is back, with its weight");
  assert.equal(await p.locator('.app.next [aria-busy="true"]').count(), 0, "and nothing is marked any more");
  await who.close();
});

test("Part of E48: while the piece is being built again, no sketch, plate or flange on the timeline reads as built, or as waiting, from the piece as it was, nor after the builder has stopped (step 2.50)", async () => {
  const who = await person(), p = await open(who), [outline] = block("Spare", 2, 2, 1);
  await openFile(p, "Marks", [outline!, plate("Tray", [0, 0, 1], 12, 6), { kind: "flange", name: "Lip", plate: "Tray", edge: "bottom", height: 1.5, angle: 90, way: "up" }]);
  await done(p, 3);
  const turn = async (way: string) => { await step(p, "Tray").click({ button: "right" }); await p.getByRole("menuitem", { name: way }).click(); await frames(p); };
  await holdBuilder(p);
  await turn("Turn off");
  assert.deepEqual(await states(p), ["Spare outline: pending", "Tray: off", "Lip: pending"], "nothing reads as built");
  await letGo(p);
  await step(p, "Lip").and(p.locator('[data-state="waits"]')).waitFor();
  assert.deepEqual(await states(p), ["Spare outline: built", "Tray: off", "Lip: waits"]);
  await holdBuilder(p);
  await turn("Turn on");
  assert.deepEqual(await states(p), ["Spare outline: pending", "Tray: pending", "Lip: pending"], "nor as waiting");
  await letGo(p);
  await done(p, 3);
  await holdBuilder(p);
  await turn("Turn off");
  await crash(p);
  await p.locator(".nx .word").getByText(/Reload the page/).waitFor();
  assert.deepEqual(await states(p), ["Spare outline: unknown", "Tray: off", "Lip: unknown"], "no answer will come");
  await who.close();
});

/** Two 4 x 4 plates 10 in apart, so the piece is 14 wide, and 4 once the outer one is gone. */
const pair = async (p: Page) => { await openFile(p, "Pair", [plate("A", [0, 0, 0.1196], 4, 4), plate("B", [10, 0, 0.1196], 4, 4)]); await done(p, 2); };
const takeOut = async (p: Page, name: string) => { await step(p, name).click(); await p.keyboard.press("Delete"); await step(p, name).waitFor({ state: "detached" }); };

test("Part of E48: the underline of an old number waits 0.4 s, so a quick build does not flash, with less motion too", async () => {
  for (const reducedMotion of ["reduce", "no-preference"] as const) {
    const who = await person({ reducedMotion }), p = await open(who), sum = pane(p, "tree").locator(".sum");
    await pair(p);
    await holdBuilder(p);
    await takeOut(p, "B");
    assert.equal(await sum.getAttribute("aria-busy"), "true", `${reducedMotion}: said at once`);
    const seen = await sum.evaluate((e) => {
      // Marked afresh here: on a slow machine the 0.4 s are over before this looks, and a wait that has ended is not in the list.
      e.removeAttribute("aria-busy"); e.getAnimations(); e.setAttribute("aria-busy", "true");
      const all = e.getAnimations(), at = (ms: number) => { for (const a of all) { a.pause(); a.currentTime = ms; } const s = getComputedStyle(e); return s.textDecorationColor === s.color; };
      return { delays: all.map((a) => a.effect!.getTiming().delay), early: at(399), late: at(400) };
    });
    assert.deepEqual(seen, { delays: [400], early: false, late: true }, `${reducedMotion}: seen only when the wait lasts`);
    await letGo(p);
    await done(p, 1);
    assert.equal(await sum.evaluate((e) => getComputedStyle(e).textDecorationLine), "none", `${reducedMotion}: taken off at once`);
    await who.close();
  }
});

test("Part of E48: the overall sizes drawn on the view are marked while they are the last build's", async () => {
  const who = await person(), p = await open(who), view = p.locator(".view"), widest = p.locator(".view .dim").first();
  await pair(p);
  await find(p, "overall");
  assert.equal(await widest.textContent(), '14"');
  await holdBuilder(p);
  await takeOut(p, "B");
  assert.deepEqual([await widest.textContent(), await view.getAttribute("aria-busy")], ['14"', "true"]);
  assert.equal(await widest.evaluate((e) => `${getComputedStyle(e).textDecorationLine} ${getComputedStyle(e).textDecorationStyle}`), "underline dotted");
  await use(p, "oldscreen");
  await p.locator(".app:not(.next)").waitFor();
  assert.equal(await view.getAttribute("aria-busy"), null, "the old screen is not left marked");
  await p.getByRole("button", { name: "Try the new screen" }).click();
  await p.locator('.view[aria-busy="true"]').waitFor();
  await letGo(p);
  await done(p, 1);
  assert.deepEqual([await widest.textContent(), await view.getAttribute("aria-busy")], ['4"', null]);
  await who.close();
});

test("Part of E48: while only the modelled solids are being worked out, the checks and the weight stay marked", async () => {
  const who = await person(), p = await open(who);
  await openFile(p, "Solid behind", [...block("Block", 4, 4, 1), plate("Stay", [5, 0, 0.1196], 4, 4), plate("Lone", [10, 0, 0.1196], 4, 4)]);
  await done(p, 4);
  await use(p, "cutlist");
  await p.locator(".tabrow button").getByText("Checks", { exact: true }).click();
  let go = () => {};
  const free = new Promise<void>((r) => { go = r; });
  await p.route("**/api/solids", async (r) => { await free; await r.continue().catch(() => {}); });
  try {
    await takeOut(p, "Lone");
    await pane(p, "tree").getByText("Lone", { exact: true }).waitFor({ state: "detached" }); // the page's own builder has answered
    await frames(p);
    assert.equal(await pane(p, "tree").locator(".sum").getAttribute("aria-busy"), "true", "the weight");
    await pane(p, "panel").locator('.counted[aria-busy="true"] .line', { hasText: "No two parts overlap" }).waitFor({ timeout: 2000 });
    go();
    await done(p, 3);
    assert.equal(await p.locator('.app.next [aria-busy="true"]').count(), 0);
  } finally { go(); await who.close(); }
});

test("Part of E48: after the builder has stopped, the weight it last gave stays marked", async () => {
  const who = await person(), p = await open(who), sum = pane(p, "tree").locator(".sum");
  await pair(p);
  const was = await sum.textContent();
  await holdBuilder(p);
  await takeOut(p, "B");
  await crash(p);
  await p.locator(".nx .word").getByText(/Reload the page/).waitFor();
  await frames(p);
  assert.deepEqual([await sum.textContent(), await sum.getAttribute("aria-busy")], [was, "true"]);
  await who.close();
});
