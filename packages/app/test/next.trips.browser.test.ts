// Going between the two screens (step S3, the review of pull request 187): what is half done waits and is there again, the
// screen follows the address, back and forward too, and a setting that is not one of the allowed words starts afresh.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import type { Page } from "playwright";
import { block, built, done, errors, middle, near, open, openFile, pane, person, size, url, use, word } from "./next.page.ts";

after(() => assert.deepEqual(errors, [], "nothing went wrong in any page"));
const isNew = (p: Page) => p.locator(".app.next").count().then((n) => n > 0);
const tryNew = (p: Page) => p.getByRole("button", { name: "Try the new screen" }).click();
const step = (p: Page, name: string) => p.locator(`.rule [data-step="${name}"]`);
const old = async (p: Page) => { await use(p, "oldscreen"); await p.locator(".app:not(.next)").waitFor(); };
/** The line in the old screen that says what waits in the new one. */
const waits = (p: Page) => p.locator("header .waits");
/** Starts a sketch on the ground and takes a shape's tool. */
const draw = async (p: Page, key: string) => {
  await use(p, "plane");
  await p.getByRole("button", { name: "Draw on the ground plane" }).press("Enter");
  await p.locator(".tools.drawing").waitFor();
  await p.keyboard.press(key);
};

test("a shape half drawn waits while the old screen is open, which says so, and goes on where it was, over Save too", async () => {
  const who = await person(), p = await open(who), { x, y } = await middle(p);
  await openFile(p, "Half drawn", block("Plate", 6, 4, 1));
  await p.getByRole("button", { name: "Close Open and save" }).click();
  await old(p);
  assert.equal(await waits(p).count(), 0, "nothing waits yet");
  await tryNew(p);

  // The report's own case: the first corner clicked, both sizes typed.
  await draw(p, "r");
  await p.mouse.move(x, y); await p.mouse.click(x, y);
  await p.locator('.floats[data-stage="ends"]').waitFor();
  await p.mouse.move(x - 120, y - 90);
  await size(p, "Width").fill("6-1/8");
  await size(p, "Height").fill("4-1/16");
  const seen = () => p.evaluate(() => ({ boxes: [...document.querySelectorAll<HTMLInputElement>(".floats .sz")].map((e) => `${e.getAttribute("aria-label")} ${e.value}`), drawn: document.querySelector(".shape.loose")!.getAttribute("d")!.match(/-?\d+/g)!.map(Number) }));
  const was = await seen();
  for (const back of ["the button", "the browser's Back button"]) {
    if (back === "the button") { await old(p); assert.match((await waits(p).textContent())!, /rectangle.*half drawn.*new screen.*waits/i); await tryNew(p); }
    else { await old(p); await p.goBack(); }
    await p.locator('.floats[data-stage="ends"]').waitFor();
    const now = await seen();
    assert.deepEqual(now.boxes, was.boxes, `by ${back}`);
    now.drawn.forEach((n, i) => near(n, was.drawn[i]!, 2, `drawn where it was, by ${back}`));
  }

  await size(p, "Height").focus();
  await p.keyboard.press("Enter");
  await p.locator('.floats[data-stage="starts"]').waitFor(); // the rectangle is in, and the tool waits for the next one
  await use(p, "finish");
  assert.equal((await done(p, 3)).at(-1), "Sketch 1 6-1/8 x 4-1/16");
  await old(p);
  assert.equal(await waits(p).count(), 0, "done, nothing waits");
  await tryNew(p);

  // A line that goes on from a corner, a start only typed, and a save in the old screen while a circle waits.
  await step(p, "Plate outline").dblclick();
  await p.locator(".tools .st").getByText(/loose/).waitFor();
  await use(p, "lock"); // a sketch is saved with all its sizes set
  await p.locator(".tools .st").getByText("Sizes set").waitFor();
  await use(p, "finish");
  await step(p, "Sketch 1").dblclick();
  await size(p, "Width").waitFor();
  await use(p, "line");
  await size(p, "Start X").fill("10"); await size(p, "Start Y").fill("1");
  await old(p);
  assert.match((await waits(p).textContent())!, /line.*half drawn/i);
  await tryNew(p);
  assert.deepEqual([await size(p, "Start X").inputValue(), await size(p, "Start Y").inputValue()], ["10", "1"]);
  await size(p, "Start Y").press("Enter");
  await p.locator('.floats[data-stage="ends"]').waitFor();
  await size(p, "Length").fill("2"); await size(p, "Angle").fill("0"); await p.keyboard.press("Enter");
  await old(p);
  assert.match((await waits(p).textContent())!, /line.*half drawn/i, "it goes on from the corner");
  await tryNew(p);
  await size(p, "Length").fill("3"); await size(p, "Angle").fill("90"); await p.keyboard.press("Enter");
  await p.keyboard.press("Escape"); await use(p, "circle");
  await size(p, "Centre X").fill("20"); await size(p, "Centre Y").fill("2"); await p.keyboard.press("Enter");
  await size(p, "Across").fill("1-1/2");
  await use(p, "lock");
  await p.locator(".tools .st").getByText("Sizes set").waitFor();
  assert.equal(await size(p, "Across").inputValue(), "1-1/2");
  await old(p);
  assert.match((await waits(p).textContent())!, /circle.*half drawn/i);
  await p.getByRole("tab", { name: /^Parameters/ }).click();
  await p.getByLabel("Your name").fill("Dave");
  await p.getByLabel("Why").fill("Half way");
  const [saved] = await Promise.all([p.waitForResponse("**/api/save"), p.getByRole("button", { name: /^Save as/ }).click()]);
  const answer = (await saved.json()) as { ok: boolean; refusal?: string };
  assert.ok(answer.ok, answer.refusal);
  await p.getByText("No changes").first().waitFor();
  assert.match((await waits(p).textContent())!, /circle.*half drawn/i, "a save is the same design");
  await tryNew(p);
  assert.equal(await size(p, "Across").inputValue(), "1-1/2");
  await size(p, "Across").press("Enter");
  await use(p, "finish");
  assert.equal(await p.locator(".over .shape").count() > 0, true);
  await who.close();
});

test("a hole half placed waits as well; what the old screen has half made waits there, and the new one says so", async () => {
  const who = await person(), p = await open(who);
  await openFile(p, "Half placed", block("Slab", 6, 4, 1));
  await p.getByRole("button", { name: "Close Open and save" }).click();
  await p.keyboard.press("h");
  await size(p, "Size").fill("1/2");
  await old(p);
  assert.match((await waits(p).textContent())!, /hole.*half placed.*new screen.*waits/i);
  const { x, y } = { x: 640, y: 420 };
  await p.mouse.click(x, y); // a click in the old screen's view is the old screen's own
  assert.equal(await p.locator(".timeline [data-step]").count(), 2, "it drills nothing");
  await tryNew(p);
  assert.equal(await size(p, "Size").inputValue(), "1/2");
  const top = await middle(p);
  await p.mouse.click(top.x, top.y);
  await size(p, "X").fill("2");
  await p.waitForFunction(() => document.querySelector(".nx .word")?.textContent === "Cuts Slab, right through.");
  // In hand it is shared: the old screen shows its own box for it, and here it goes on.
  await old(p);
  await p.locator(".solid-dialog").waitFor();
  await tryNew(p);
  assert.equal(await size(p, "X").inputValue(), "2");
  await size(p, "X").press("Enter");
  assert.match((await done(p, 4)).at(-1)!, /^Hole 1 1\/2 at 2, /);

  await old(p);
  await p.locator("[data-fillet]").click();
  const box = p.locator(".solid-dialog");
  await box.waitFor();
  await box.getByLabel("Radius").fill("1/4");
  await tryNew(p);
  await p.locator(".nx .word").getByText(/Fillet 1 is half made in the old screen.*waits there/).waitFor();
  assert.equal((await done(p, 4)).length, 4, "and it is not in the design here");
  await old(p);
  await box.waitFor();
  assert.equal(await box.getByLabel("Radius").inputValue(), "0.25", "its box again, with the size that was typed");
  await who.close();
});

test("another design leaves nothing half done behind, and a sketch taken out meanwhile takes its half shape along, in words", async () => {
  const who = await person(), p = await open(who), { x, y } = await middle(p);
  await openFile(p, "First of two", block("Plate", 6, 4, 1));
  await draw(p, "r");
  await p.mouse.move(x - 100, y); await p.mouse.click(x - 100, y);
  await size(p, "Width").fill("5");
  await old(p);
  await p.getByRole("tab", { name: /^Parameters/ }).click();
  await p.getByRole("button", { name: "Undo changes" }).click();
  await tryNew(p);
  await p.locator(".nx .word").getByText(/Sketch 1 is not in the design any more.*rectangle/).waitFor();
  assert.equal(await p.locator(".floats").count(), 0);
  assert.deepEqual(await done(p, 2), ["Plate outline 6 x 4", "Plate 1 thick"]);

  await draw(p, "r");
  await p.mouse.move(x - 100, y); await p.mouse.click(x - 100, y);
  await old(p);
  p.once("dialog", (d) => void d.accept());
  const list = p.getByLabel("Design", { exact: true });
  await list.selectOption({ index: 1 });
  await built(p);
  assert.equal(await waits(p).count(), 0);
  await tryNew(p);
  assert.equal(await p.locator(".floats").count(), 0);
  assert.equal(await p.locator(".tools.drawing").count(), 0);
  await who.close();
});

test("the screen follows the address: Back to a plain address shows what it showed, Forward too, and a new page opens the one chosen last", async () => {
  const who = await person(), p = await open(who, "");
  const at = async () => [await isNew(p) ? "new" : "old", new URL(p.url()).search];
  assert.deepEqual(await at(), ["old", ""]);
  await tryNew(p);
  assert.deepEqual(await at(), ["new", "?screen=new"]);
  await p.goBack();
  assert.deepEqual(await at(), ["old", ""], "back at the plain address");
  await p.goForward();
  assert.deepEqual(await at(), ["new", "?screen=new"]);
  await old(p);
  assert.deepEqual(await at(), ["old", "?screen=old"]);
  await p.goBack();
  assert.deepEqual(await at(), ["new", "?screen=new"]);
  await p.goBack();
  assert.deepEqual(await at(), ["old", ""]);
  await p.reload();
  await built(p);
  assert.deepEqual(await at(), ["old", ""], "loaded again it is the same page still");
  await p.goForward();
  assert.deepEqual(await at(), ["new", "?screen=new"]);
  await p.close();
  // Chosen last was the old one.
  let q = await open(who, "");
  assert.equal(await isNew(q), false);
  await tryNew(q);
  await q.close();
  q = await open(who, "");
  assert.equal(await isNew(q), true, "and a plain address opens what was chosen last");
  await old(q);
  await q.goBack();
  assert.deepEqual([await isNew(q), new URL(q.url()).search], [true, ""], "Back to it is the new one here");
  await who.close();
});

test("every kept setting is checked for its kind and its allowed words, and starts afresh when it is neither", async () => {
  const who = await person(), p = await open(who);
  const start = { look: "light", row: "Solid", folded: 0, tree: 1, help: 0, page: "" };
  const now = async (kept: unknown) => {
    await p.evaluate((k) => localStorage.setItem("ivaldi.next", JSON.stringify(k)), kept);
    await p.reload();
    await built(p);
    return p.evaluate(() => ({
      look: document.querySelector<HTMLElement>(".app.next")!.dataset.look, row: document.querySelector('.groups [aria-pressed="true"]')!.textContent!.trim(),
      folded: document.querySelectorAll(".nx.folded").length, tree: document.querySelectorAll('[data-pane="tree"]').length, help: document.querySelectorAll('[data-pane="help"]').length,
      page: document.querySelector('[data-pane="panel"] h2')?.textContent ?? "",
    }));
  };
  const wrong: [string, unknown][] = [
    ...[["cut"], "constructor", "toString", "Cut", "", 3, true, {}, null].map((v): [string, unknown] => ["page", v]),
    ...[["dark"], "constructor", "Dark", 1, null].map((v): [string, unknown] => ["look", v]),
    ...[["Sketch"], "sketch", 0, null].map((v): [string, unknown] => ["row", v]),
    ...(["folded", "tree", "glance", "help"] as const).flatMap((k) => ["true", 1, [true], null].map((v): [string, unknown] => [k, v])),
  ];
  assert.deepEqual(await now(Object.fromEntries(wrong.filter(([, v]) => Array.isArray(v)))), start, "lists where words belong");
  // Each on its own, read by the page's own reader: the page is loaded for the worst of them only.
  for (const all of [["text"], "text", 7, null]) assert.deepEqual(await now(all), start, JSON.stringify(all));
  const { readKept, START } = await import("../src/next/keep.ts");
  const store = new Map<string, string>();
  Object.assign(globalThis, { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) } });
  const read = (kept: unknown) => { store.set("ivaldi.next", JSON.stringify(kept)); return readKept(); };
  for (const [k, v] of wrong) assert.deepEqual(read({ [k]: v }), START, `${k}: ${JSON.stringify(v)}`);
  for (const wide of ["400", [400], true, -5, 0, null, {}]) assert.equal(read({ wide }).wide, null, `wide: ${JSON.stringify(wide)}`);
  for (const at of [[1, 2], "tree", { tree: [1, 2] }, { tree: { x: "1", y: 2 } }, { tree: { x: [1], y: 2 } }, { tree: null }, { other: { x: 1, y: 2 } }]) assert.deepEqual(read({ at }).at, {}, `at: ${JSON.stringify(at)}`);
  const good = { look: "dark", folded: true, row: "Mesh", tree: false, glance: false, help: true, page: "files", wide: 400, at: { panel: { x: 5, y: 6 } } };
  assert.deepEqual(read(good), good, "what is right is kept");
  await who.close();
});

test("Enter in the same moment as a half drawn circle is back keeps it, and the page goes on (step S12)", async () => {
  const who = await person(), p = await open(who);
  await openFile(p, "Enter at once", block("Plate", 6, 4, 1));
  await p.getByRole("button", { name: "Close Open and save" }).click();
  await draw(p, "c");
  await size(p, "Centre X").fill("20"); await size(p, "Centre Y").fill("2"); await p.keyboard.press("Enter");
  await size(p, "Across").fill("1-1/2");
  await old(p);
  // The redraw that brings the box back brings the key with it, before anything that waits for a frame: a slow computer does the same.
  const pressed = p.evaluate(() => new Promise<void>((done) => {
    const see = new MutationObserver(() => {
      const box = document.querySelector('.floats [aria-label="Across"]');
      if (!box) return;
      see.disconnect();
      box.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
      done();
    });
    see.observe(document.body, { childList: true, subtree: true });
    document.querySelector<HTMLElement>('[aria-label="Try the new screen"]')!.click();
  }));
  // A page that redraws without end answers nothing, not even that it is stuck.
  const page = await Promise.race([
    pressed.then(() => p.locator('.floats[data-stage="starts"]').waitFor()).then(() => "goes on"),
    new Promise((ok) => setTimeout(() => ok("stands still"), 5000)),
  ]);
  assert.equal(page, "goes on");
  await use(p, "finish");
  assert.equal((await done(p, 3)).at(-1), "Sketch 1 1-1/2 across");
  await who.close();
});
