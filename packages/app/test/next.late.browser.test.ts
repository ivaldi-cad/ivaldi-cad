// Answers that come late in the new screen (step S3, the review of pull request 187): what was asked before a newer size, an
// undo or another choice changes nothing any more, and the same size typed again is no new question.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import type { Page, Request } from "playwright";
import { block, built, done, errors, frames, middle, open, openDesign, openFile, pane, person, size, use, word } from "./next.page.ts";

after(() => assert.deepEqual(errors, [], "nothing went wrong in any page"));
const step = (p: Page, name: string) => p.locator(`.rule [data-step="${name}"]`);
/** A round hole through a slab an inch thick, as this screen's own tool makes it. */
const hole = (into: string, x: number, y: number) => [
  { kind: "sketch", name: "Hole spot", plane: "top", at: [0, 0, 1], toward: true, points: { p1: [x, y] }, items: { o1: { circle: "p1", d: 0.375 } }, locks: { k1: { fixed: "p1" }, k2: { size: "o1", value: 0.375 } } },
  { kind: "hole", name: "Hole 1", sketch: "Hole spot", into, depth: "through" }];
const unsaved = (p: Page) => p.locator(".doc small").count();
const loose = (p: Page) => p.locator(".tools .st");
const type = async (p: Page, box: string, text: string) => { await size(p, box).fill(text); await p.keyboard.press("Enter"); };
const undo = (p: Page) => pane(p, "panel").getByRole("button", { name: "Undo changes" }).click(); // Open and save stays open from the file

/** Holds back the next answer that `match` is about; `late` lets it come, and waits until the page has had it, or has dropped the question before that. */
async function hold(p: Page, where: string, match = /^/, answer?: object) {
  let go = () => {}, met = () => {}, asked: Request | undefined;
  const held = new Promise<void>((r, no) => { met = r; setTimeout(() => no(new Error(`${where} was not asked`)), 10_000).unref(); }), free = new Promise<void>((r) => { go = r; setTimeout(r, 30_000).unref(); }); // a test that stops half way lets it go too
  await p.route((u) => u.pathname === where, async (r) => {
    if (asked || !match.test(r.request().postData() ?? "")) return r.fallback();
    asked = r.request();
    const a = answer ? { status: 400, json: answer } : { response: await r.fetch() };
    met(); await free;
    await r.fulfill(a).catch(() => {});
  });
  return { held, late: async () => { go(); await (await asked!.response())?.finished(); await p.waitForTimeout(300); await frames(p); } };
}

test("a late answer to Fix sizes changes nothing once another size was typed", async () => {
  const who = await person(), p = await open(who);
  await openFile(p, "Late sizes", block("Plate", 6, 4, 1));
  await step(p, "Plate outline").dblclick();
  await loose(p).filter({ hasText: /loose/ }).waitFor();
  await use(p, "lock");
  await loose(p).getByText("Sizes set").waitFor();
  const old = await hold(p, "/api/solve");
  await use(p, "lock");
  await old.held;
  await type(p, "Width", "5");
  await step(p, "Plate outline").locator(".mono").getByText("5 x 4").waitFor();
  await old.late();
  assert.equal(await step(p, "Plate outline").locator(".mono").textContent(), "5 x 4", "the newer size stays");
  assert.equal(await size(p, "Width").inputValue(), "5");
  assert.equal(await unsaved(p), 1, "it still counts as not saved");
  assert.doesNotMatch((await word(p))!, /size is set/i);
  await who.close();
});

test("a late answer never brings back what Undo changes took away, nor does a tool that was still in hand", async () => {
  const who = await person(), p = await open(who);
  await openFile(p, "Late undo", block("Plate", 6, 4, 1));
  const says = () => step(p, "Plate outline").locator(".mono").textContent();

  // The solver's answer comes after the undo.
  await step(p, "Plate outline").dblclick();
  await loose(p).filter({ hasText: /loose/ }).waitFor();
  const free = await loose(p).textContent(), old = await hold(p, "/api/solve", /"value":5\b/);
  await type(p, "Width", "5");
  await old.held;
  await undo(p);
  await p.waitForFunction(() => !document.querySelector(".doc small"));
  await old.late();
  assert.equal(await says(), "6 x 4", "the solver's late answer is dropped");
  assert.equal(await unsaved(p), 0);
  assert.equal(await loose(p).textContent(), free, "and what is loose is counted for the sketch as it is now");
  await use(p, "finish");

  // A sketch being started asks for a face; what it was asked over is undone before the click.
  await step(p, "Plate outline").dblclick();
  await type(p, "Width", "5");
  await step(p, "Plate outline").locator(".mono").getByText("5 x 4").waitFor();
  await use(p, "finish");
  await done(p, 2);
  await p.keyboard.press("Escape");
  await use(p, "plane");
  await p.locator(".plane").first().waitFor();
  await undo(p);
  await p.waitForFunction(() => !document.querySelector(".doc small"));
  const top = await middle(p);
  await p.mouse.click(top.x - 49, top.y + 1); // the top of the plate, beside the planes that stand before it
  await p.locator(".tools.drawing").waitFor();
  assert.equal(await says(), "6 x 4", "the new sketch goes into the design as it is now");
  await use(p, "finish");
  assert.deepEqual(await done(p, 2), ["Plate outline 6 x 4", "Plate 1 thick"]);

  // A hole was moved and is moved again; after the undo, letting go of it puts nothing back.
  await openFile(p, "Late hole", [...block("Slab", 6, 4, 1), ...hole("Slab", 1, 1)]);
  await step(p, "Hole 1").dblclick();
  await type(p, "X", "2");
  assert.deepEqual((await done(p, 4)).slice(2), ["Hole spot 3/8 across", "Hole 1 3/8 at 2, 1"]);
  await step(p, "Hole 1").dblclick();
  await size(p, "X").fill("3");
  await undo(p);
  await p.waitForFunction(() => !document.querySelector(".doc small"));
  await p.keyboard.press("Escape");
  await p.keyboard.press("Escape");
  assert.deepEqual((await done(p, 4)).slice(2), ["Hole spot 3/8 across", "Hole 1 3/8 at 1, 1"]);
  assert.equal(await unsaved(p), 0);
  await who.close();
});

test("a late refusal of the shop files is not said over work that came back since", async () => {
  const who = await person(), p = await open(who), refused = "Late: these files were not made.";
  await openFile(p, "Late files", block("Plate", 6, 4, 1));
  await step(p, "Plate outline").dblclick();
  await loose(p).filter({ hasText: /loose/ }).waitFor();
  await use(p, "lock");
  await loose(p).getByText("Sizes set").waitFor();
  await use(p, "finish");
  await done(p, 2);
  await pane(p, "panel").getByLabel("Your name").fill("Dave");
  await pane(p, "panel").getByLabel("Why").fill("To make files from");
  await pane(p, "panel").getByRole("button", { name: /^Save as/ }).click();
  await p.locator(".doc b").getByText(/Late files v\d/).waitFor();
  await pane(p, "panel").getByText("Saved.", { exact: true }).waitFor();
  const name = (await p.locator(".line.on b").textContent())!;
  await step(p, "Plate outline").dblclick();
  await type(p, "Width", "5");
  await step(p, "Plate outline").locator(".mono").getByText("5 x 4").waitFor();
  p.on("dialog", (d) => void d.accept());
  await p.reload();
  await built(p);
  await openDesign(p, name);
  await p.getByRole("button", { name: "Bring them back" }).waitFor();
  await use(p, "job");
  const make = p.getByRole("button", { name: "Make the shop files" }).first();
  const old = await hold(p, "/api/shop", /^/, { ok: false, refusal: refused });
  await p.getByLabel("Why", { exact: true }).first().fill("Late");
  await make.click();
  await old.held;
  await p.getByRole("button", { name: "Bring them back" }).click();
  await p.locator(".doc small").waitFor();
  await old.late();
  assert.equal(await p.getByText(refused).count(), 0, "it was about the saved version, not about this");
  await who.close();
});

test("the same size typed again asks nothing: Keep it stays on, and Enter keeps", async () => {
  const who = await person(), p = await open(who);
  await openFile(p, "Same again", [...block("Slab", 6, 4, 1), ...hole("Slab", 1, 1)]);
  const keep = p.getByRole("button", { name: "Keep it" });
  await step(p, "Hole 1").dblclick();
  await p.waitForFunction(() => document.querySelector(".nx .word")?.textContent === "Cuts Slab, right through.");
  for (const [box, same] of [["Size", "3/8"], ["Size", "0.375"], ["X", "1"], ["Y", "1"]] as const) {
    await size(p, box).fill(same);
    await p.waitForTimeout(500);
    assert.ok(await keep.isEnabled(), `${box} ${same}`);
    assert.equal(await word(p), "Cuts Slab, right through.");
  }
  await p.keyboard.press("Enter");
  assert.deepEqual((await done(p, 4)).slice(2), ["Hole spot 3/8 across", "Hole 1 3/8 at 1, 1"]);
  await step(p, "Slab").dblclick();
  await size(p, "Thick").fill("1");
  await p.waitForTimeout(500);
  assert.ok(await keep.isEnabled(), "a thickness");
  await p.keyboard.press("Enter");
  await done(p, 4);

  // A new hole, not kept yet.
  await p.keyboard.press("Escape");
  await p.keyboard.press("h");
  const top = await middle(p);
  await p.mouse.click(top.x, top.y);
  await size(p, "X").waitFor();
  await p.waitForFunction(() => document.querySelector(".nx .word")?.textContent === "Cuts Slab, right through.");
  await size(p, "Size").fill("3/8");
  await p.waitForTimeout(500);
  assert.ok(await keep.isEnabled(), "a new hole");
  assert.equal(await word(p), "Cuts Slab, right through.");
  await p.keyboard.press("Enter");
  await done(p, 6);
  await who.close();
});

for (const screen of ["new", "old"]) test(`a new design opens when its names are free, and not once it was let go of or named anew while the server was asked, in the ${screen} screen`, async () => {
  const who = await person(), p = await open(who, `?screen=${screen}`), asks = "/api/versions", isNew = screen === "new";
  const title = () => p.evaluate((isNew) => (isNew ? document.querySelector(".doc b")!.textContent : document.querySelector<HTMLSelectElement>('select[aria-label="Design"]')!.selectedOptions[0]!.textContent)!, isNew);
  const form = p.getByRole("form", { name: /^New design/ });
  const start = async (item: string) => {
    if (isNew) await p.keyboard.press("Control+n"); else await p.locator("[data-new-scratch]").first().click();
    for (const [k, v] of [["Customer", "Shop Stock"], ["Job", "Late form"], ["Item", item]]) await form.getByLabel(k!, { exact: true }).fill(v!);
    const a = await hold(p, asks);
    await form.getByRole("button", { name: "Start drawing" }).click();
    await a.held;
    return a;
  };
  const was = await title();

  let answer = await start("Not wanted");
  await form.getByRole("button", { name: isNew ? "Not now" : "Cancel" }).click();
  await answer.late();
  assert.equal(await title(), was, "the button that lets go of it does");

  answer = await start("Window closed");
  if (isNew) await p.getByRole("button", { name: "Close Open and save" }).click(); else await p.locator("[data-draw-plate]").click();
  await answer.late();
  assert.equal(await title(), was, "so does closing the window, and in the old screen the plate that takes its place");
  if (!isNew) await p.keyboard.press("Escape");

  answer = await start("First name");
  await form.getByLabel("Item", { exact: true }).fill("Second name");
  await answer.late();
  assert.equal(await title(), was, "the names are other ones now");
  assert.match((await form.getByRole("alert").textContent())!, /names changed.*Press Start drawing/i, "and it says so, for nothing opened");
  assert.equal(await form.getByLabel("Item", { exact: true }).inputValue(), "Second name");

  // The names are what counts, not what the form said meanwhile: changed and changed back, they are the ones asked about.
  answer = await start("Wanted");
  await form.getByLabel("Item", { exact: true }).fill("Wante");
  await form.getByLabel("Item", { exact: true }).fill("Wanted");
  await answer.late();
  assert.match(await title(), /Wanted/, "the design that was asked for opens");
  assert.equal(await form.count(), 0);
  await who.close();
});
