// What is out of sight in the view is not worked on (the Tester's review of step S4, piece B5): a picked place that a slice, one
// group alone or a hidden part takes away is let go of, the faces the keys offer are the ones that can be seen, and the place of a slice is
// said as it is.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import type { Page } from "playwright";
import { initKernel } from "@gerarden-cad/brep";
import { block as shape, stepBytes } from "../../brep/test/outside-files.ts";
import { fingerprint, keep } from "../../server/src/kept.ts";
import { block, box, errors, find, frames, middle, open, openFile, pane, person, plate, use, word } from "./next.page.ts";

after(() => assert.deepEqual(errors, [], "nothing went wrong in any page"));
const start = async (t: { after: (f: () => Promise<void>) => void }) => { const who = await person(); t.after(() => who.close()); return open(who); };
const bar = (p: Page) => p.locator(".nx .pickbar"), row = (p: Page, name: string) => p.locator(".nx .views").getByRole("group", { name, exact: true });
/** What is picked is let go of one drawing after it went out of sight. */
const gone = (p: Page) => bar(p).waitFor({ state: "detached" });
const where = (p: Page) => row(p, "Section").getByLabel("Where it is sliced, in inches"), grab = (p: Page) => p.locator(".nx .grab");
const names = (p: Page) => p.locator(".rule [data-step]").evaluateAll((all) => all.map((e) => (e as HTMLElement).dataset.step));
const ready = async (p: Page, n: number) => { await p.getByRole("button", { name: "Close Open and save" }).click(); await p.waitForFunction((n) => document.querySelectorAll('.rule [data-step][data-state="built"]').length === n && !document.querySelector(".app.next [aria-busy=true]"), n); await frames(p); };
const side = async (p: Page, name: string) => { await p.locator(`.cube [data-side="${name}"]`).focus(); await p.keyboard.press("Enter"); await frames(p); };
const slice = async (p: Page, axis: string, at: string) => { await find(p, "section"); await row(p, "Section").getByRole("button", { name: `Slice across ${axis}` }).click(); await where(p).fill(at); await p.keyboard.press("Enter"); await frames(p); };
/** A block w x d x h with its corner at x, on the ground. */
const at = (name: string, x: number, w = 8, d = 4, h = 2) => { const [k, e] = block(name, w, d, h) as [{ at: number[] }, object]; k.at = [x, 0, 0]; return [k, e]; };
/** Shows the group of that line of the parts list alone. */
const group = async (p: Page, name: string) => { await pane(p, "tree").locator(".pick", { hasText: name }).click({ button: "right" }); await p.getByRole("menuitem", { name: /^Show only its group/ }).click(); await frames(p); };
/** From the top: a click picks the top face of Right, near its right end or near its left one. */
async function pickRight(p: Page, end: "right" | "left" = "right"): Promise<void> {
  await side(p, "top");
  const mid = await middle(p);
  for (let i = 0; i < 11 && !/Right/.test(await bar(p).count() ? await bar(p).locator(".who").innerText() : ""); i++) { await p.mouse.click(mid.x + (end === "right" ? 400 - 34 * i : 60 + 34 * i), mid.y); await frames(p); }
  assert.equal(await bar(p).locator(".who").innerText(), "Top of Right");
}

const WAYS: [string, (p: Page) => Promise<void>, (p: Page) => Promise<void>][] = [
  ["a slice", (p) => slice(p, "X", "9"), async (p) => { await find(p, "section"); }],
  ["a slice that is moved there", async (p) => { await slice(p, "X", "14"); await gone(p); await slice0(p); }, async (p) => { await find(p, "section"); }],
  ["a hidden part", async (p) => { await pane(p, "tree").getByRole("button", { name: "Show Right" }).click(); await frames(p); }, async (p) => { await pane(p, "tree").getByRole("button", { name: "Show Right" }).click(); }],
];
/** Pulls the slice back to the left end by the keys, past the picked part. */
const slice0 = async (p: Page) => { await grab(p).focus(); await p.keyboard.press("Home"); await frames(p); };

for (const [what, away, back] of WAYS) test(`a face that ${what} takes out of sight is let go of, and no tool drills it, draws on it or puts a plate on it`, { timeout: 120_000 }, async (t) => {
  const p = await start(t);
  await openFile(p, `Away ${what}`, [...at("Left", 0), ...at("Right", 10)]); await ready(p, 4);
  const was = await names(p);
  if (what.includes("moved")) { await slice(p, "X", "18"); await find(p, "section"); }
  for (const [key, id] of [["h", "hole"], ["", "plane"], ["", "plate"]] as const) {
    await pickRight(p);
    await away(p);
    await gone(p); // its toolbar went with it
    assert.match((await word(p))!, /out of sight/, "in words");
    await p.locator(".view canvas").focus();
    if (key) await p.keyboard.press(key); else await find(p, id);
    await frames(p);
    if (id === "hole") { assert.deepEqual(await names(p), was, "nothing is drilled"); assert.equal(await p.getByRole("group", { name: "Hole" }).count(), 1, "it asks for a face"); }
    if (id === "plane") assert.equal(await p.getByRole("group", { name: "Where to draw" }).count(), 1, "it asks where to draw");
    if (id === "plate") assert.doesNotMatch(await p.locator('[data-pane="plate"]').innerText(), /Right/);
    await p.keyboard.press("Escape"); await frames(p); if (id === "plate" && await p.locator('[data-pane="plate"]').count()) await p.getByRole("button", { name: "Close Plate" }).or(p.locator('[data-pane="plate"] .x')).first().click();
    await back(p); await frames(p);
    assert.deepEqual(await names(p), was);
  }
});

test("one group alone lets go of a face of another group, and a slice beside the picked place leaves it picked", { timeout: 120_000 }, async (t) => {
  const p = await start(t);
  await openFile(p, "Beside", [...at("Left", 0), ...at("Right", 10), plate("Shelf", [8.5, 0, 0.1196], 1, 4)]); await ready(p, 5);
  await slice(p, "X", "17.9");
  await pickRight(p, "left");
  await where(p).fill("17.5"); await p.keyboard.press("Enter"); await frames(p); await frames(p);
  assert.equal(await bar(p).locator(".who").innerText(), "Top of Right", "the place is still there");
  await find(p, "section");
  await group(p, "Shelf");
  await gone(p);
  await p.locator(".view canvas").focus(); await p.keyboard.press("h"); await p.keyboard.press("ArrowDown"); await frames(p);
  assert.equal(await p.locator(".nx .face").count(), 0, "no face of a solid out of sight is offered");
});

test("by the keys the faces are the ones that can be seen, lit as far as the slice leaves them, and the hole goes where it can be seen", { timeout: 120_000 }, async (t) => {
  const p = await start(t);
  await openFile(p, "Rest", [...at("Block", 0), ...at("Gone", 20)]); await ready(p, 4);
  await slice(p, "X", "1");
  await p.locator(".view canvas").focus();
  await p.keyboard.press("h"); await p.keyboard.press("ArrowDown"); await frames(p);
  const faces = await p.locator(".nx .face").evaluateAll((all) => all.map((e) => e.getAttribute("aria-label")));
  assert.deepEqual(faces, ["Top of Block", "Front of Block", "Left of Block", "Back of Block", "Bottom of Block"], "of the part that shows, less the side that is cut away");
  await side(p, "top"); await p.locator(".nx .face").first().focus(); await frames(p);
  const lit = (await p.locator(".nx .face .lit").first().boundingBox())!;
  assert.ok(lit.width < lit.height / 2, `1 in of the 8 is lit: ${lit.width} x ${lit.height}`);
  await p.keyboard.press("Enter"); await frames(p); await p.keyboard.press("Enter");
  await p.waitForFunction(() => document.querySelectorAll('.rule [data-step][data-state="built"]').length === 6);
  assert.match(await p.locator(".rule [data-step]").last().innerText(), /3\/8 at 1\/2, 2$/, "in the middle of what shows");
  // A click a hair beside the slice: the nearest sixteenth is in what is cut away, so the place itself is taken.
  p.on("dialog", (d) => void d.accept());
  await openFile(p, "Hair", [...at("Small", 0, 2, 2, 1)]); await ready(p, 2);
  await side(p, "top"); await slice(p, "X", "1.06");
  const cut = await p.locator(".nx .grab").evaluate((e) => parseFloat((e as HTMLElement).style.getPropertyValue("--x"))), mid = await middle(p);
  await p.locator(".view canvas").focus(); await p.keyboard.press("h"); await frames(p); await frames(p);
  const [strip, opts] = [await box(p, ".nx .views"), await box(p, ".nx .opts.first")];
  assert.ok(strip.y >= opts.y + opts.height || strip.x + strip.width <= opts.x, `the strip stands clear of the tool's boxes: ${JSON.stringify([strip, opts])}`);
  await p.mouse.click(cut - 2, mid.y); await frames(p); // CAD: pixels
  await p.keyboard.press("Enter");
  await p.waitForFunction(() => document.querySelectorAll(".rule [data-step]").length === 4);
  const x = Number(/at ([\d.]+),/.exec(await p.locator(".rule [data-step]").last().innerText())?.[1]);
  assert.ok(x > 1.03 && x <= 1.06, `the hole stands at ${await p.locator(".rule [data-step]").last().innerText()}`);
});

test("turning the view does not work the faces out again; what the view shows does", { timeout: 120_000 }, async (t) => {
  const p = await start(t);
  await openFile(p, "Turned", [...at("Block", 0)]); await ready(p, 2);
  await slice(p, "X", "1");
  await p.locator(".view canvas").focus(); await p.keyboard.press("h"); await frames(p); await frames(p);
  const worked = async () => Number(await p.locator(".view").getAttribute("data-faces")), drawn = () => p.locator(".nx .face .lit").evaluateAll((all) => all.map((e) => e.getAttribute("d")).join());
  const was = await worked(), looked = await drawn(), mid = await middle(p);
  assert.ok(was > 0, "they were worked out"); assert.equal(await p.locator(".nx .face").count(), 5, "less the side that is cut away");
  await p.mouse.move(mid.x + 200, mid.y + 100); await p.mouse.down({ button: "middle" });
  for (let i = 1; i <= 10; i++) { await p.mouse.move(mid.x + 200 - 6 * i, mid.y + 100 - 2 * i); await frames(p); }
  await p.mouse.up({ button: "middle" }); await frames(p);
  assert.notEqual(await drawn(), looked, "the view turned and they went along");
  assert.equal(await worked(), was, "not once more in ten moves");
  await p.locator(".nx .views").getByRole("button", { name: "Whole view" }).click();
  await p.waitForFunction(() => document.querySelectorAll(".nx .face").length === 6);
  assert.ok(await worked() > was, "all six again without the slice");
});

test("Bought shows the bought part alone and Modelled leaves it out, in the tree, the tool and the menu, on both screens", { timeout: 120_000 }, async (t) => {
  await initKernel();
  const bytes = await stepBytes([{ shape: shape(0, 0, 0, 3, 3, 3) }]); keep(bytes, "step");
  const p = await start(t);
  await openFile(p, "Groups", [...at("Block", 0), { kind: "bought", name: "Caster", file: { name: "caster.step", sha256: fingerprint(bytes) }, at: [12, 0, 0] }]); await ready(p, 3);
  /** The parts that can be pointed at, anywhere in the view. */
  const seen = async (dy = 53, dx = 60) => {
    const out = new Set<string>(), b = await box(p, ".view canvas"), mid = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    for (let y = mid.y - 160; y <= mid.y + 160; y += dy) for (let x = mid.x - 300; x <= mid.x + 300; x += dx) { await p.mouse.move(x, y); await frames(p); const id = await p.locator(".view").getAttribute("data-pointed"); if (id) out.add(id.replace("solid:", "")); }
    return [...out].sort();
  };
  assert.deepEqual(await seen(), ["Block", "Caster"]);
  await group(p, "Caster"); assert.deepEqual(await seen(), ["Caster"], "from the menu of the parts list");
  await row(p, "Only").getByRole("button", { name: "Show all" }).click(); await frames(p);
  await find(p, "xray"); await p.getByRole("menuitemradio", { name: "Modelled" }).click(); await frames(p); assert.deepEqual(await seen(), ["Block"], "from the tool");
  await row(p, "Only").getByRole("button", { name: "X-ray" }).click();
  await p.locator(".view canvas").focus(); await p.keyboard.press("h"); await p.keyboard.press("ArrowDown"); await frames(p);
  assert.ok((await p.locator(".nx .face").evaluateAll((all) => all.map((e) => e.getAttribute("aria-label")))).every((x) => /of Block$/.test(x!)), "no face of the glass bought part is offered");
  assert.ok(await p.locator(".nx .face").count() > 0);
  await p.keyboard.press("Escape"); await frames(p);
  await row(p, "Only").getByRole("button", { name: "Show all" }).click();
  await use(p, "oldscreen"); await p.locator(".app:not(.next)").waitFor();
  for (const [g, name] of [["Bought", "Caster"], ["Modelled", "Block"]] as const) { await p.getByLabel("Show", { exact: true }).selectOption(g); await frames(p); assert.deepEqual(await seen(40, 50), [name], `the old screen, ${g}`); }
});

test("the first point of a measure that goes out of sight is let go of, so no distance is taken from it", { timeout: 120_000 }, async (t) => {
  const p = await start(t);
  await openFile(p, "Far apart", [...at("Left", 0), ...at("Right", 10)]); await ready(p, 4);
  await side(p, "top");
  await find(p, "measure");
  const mid = await middle(p), readout = () => word(p);
  let x = mid.x + 60;
  for (; x < mid.x + 400 && !/second point/.test((await readout())!); x += 40) { await p.mouse.click(x, mid.y); await frames(p); }
  assert.match((await readout())!, /Click a second point/);
  await pane(p, "tree").getByRole("button", { name: "Show Right" }).click(); await frames(p); await frames(p);
  assert.match((await readout())!, /out of sight/);
  await p.waitForFunction(() => /Click a first point/.test(document.querySelector(".nx .word")!.textContent!), undefined, { timeout: 9000 });
  for (x = mid.x - 60; x > mid.x - 400 && !/second point/.test((await readout())!); x -= 40) { await p.mouse.click(x, mid.y); await frames(p); }
  assert.match((await readout())!, /Click a second point/, "the next click is the first point again");
});

test("a face that leans says that a slice goes straight across X, Y or Z, and which one was taken", { timeout: 120_000 }, async (t) => {
  const p = await start(t);
  await openFile(p, "Leans", [{ kind: "member", name: "Brace", stock: "tube 2x2 11ga", from: [0, 0, 1], to: [10, 0, 11] }]); await ready(p, 1);
  await side(p, "top");
  const mid = await middle(p);
  await find(p, "section"); await p.mouse.click(mid.x, mid.y); await frames(p);
  assert.equal(await row(p, "Section").getByRole("button", { pressed: true }).count(), 1);
  assert.match((await word(p))!, /That face leans\. A slice goes straight across X, Y or Z, so the nearest was taken: across Z\./);
  await find(p, "section");
  await openFile(p, "Square", [...at("Block", 0)]); await ready(p, 2);
  await side(p, "top"); await find(p, "section"); const m = await middle(p); await p.mouse.click(m.x, m.y); await frames(p);
  assert.doesNotMatch((await word(p))!, /leans/);
});

test("Part of E40: the place of the slice is said as it is, to four decimals; more is refused in words; and leaving the box takes what was typed", { timeout: 120_000 }, async (t) => {
  const p = await start(t);
  await openFile(p, "Place", [...at("Block", 0)]); await ready(p, 2);
  await slice(p, "X", "1");
  const type = async (v: string, then = "Enter") => { await where(p).fill(v); await p.keyboard.press(then); await frames(p); };
  const both = async () => [await where(p).inputValue(), await grab(p).innerText()];
  assert.deepEqual(await both(), ["1", "1 in"]);
  await type("1.0001"); assert.deepEqual(await both(), ["1.0001", "1.0001 in"]);
  await type("0.0000001");
  assert.match(await row(p, "Section").getByRole("alert").innerText(), /0\.0000001 has too many decimal places\. Type at most four/);
  assert.equal(await grab(p).innerText(), "1.0001 in", "it stays where it was");
  await p.keyboard.press("Escape"); await frames(p); assert.equal(await where(p).inputValue(), "1.0001");
  await type("5", "Tab"); assert.deepEqual(await both(), ["5", "5 in"], "Tab takes it");
  await where(p).fill("6"); await p.locator('[data-pane="tree"] h2').click(); await p.locator(".view canvas").focus(); await frames(p); assert.deepEqual(await both(), ["6", "6 in"], "and so does a click elsewhere");
  await type("900", "Tab");
  assert.match(await row(p, "Section").getByRole("alert").innerText(), /The piece runs from 0 to 8 here/);
  assert.equal(await grab(p).innerText(), "6 in");
  await where(p).focus(); await p.keyboard.press("Escape"); await frames(p); assert.deepEqual(await both(), ["6", "6 in"]);
});
