// Plates in the new screen (step S4, piece A1): each line of docs/new-screen-list.md that is a plate's, by mouse and by
// keyboard, and the same plate from both screens as the same design file. A place given with the mouse is step 2.9e.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import type { Page } from "playwright";
import { buildModel } from "../src/model.ts";
import { dxfText, profile } from "../../shop/src/dxf.ts";
import { block, box, built, errors, find, frames, holdBuilder, letGo, LOOKS, middle, open, person, plate, size, SIZES, tidy, use, word } from "./next.page.ts";
import { begin, button, corner, field, more, panel, put, save, says, startPlate } from "./next.plate.ts";
import { contrast } from "./next.contrast.ts";

after(() => assert.deepEqual(errors, []));
const step = (p: Page, name: string) => p.locator(`.rule [data-step="${name}"]`);
const steps = (p: Page) => p.locator(".rule [data-step] b").allTextContents();
const focused = (p: Page) => p.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.textContent ?? "");
const ghosts = (p: Page) => p.waitForFunction(() => document.querySelector<HTMLElement>(".view")!.dataset.ghosts === "1");
const make = async (p: Page, name: string) => { await button(p, "Make it a part").click(); await panel(p).waitFor({ state: "detached" }); await step(p, name).waitFor(); };
const WALNUT = /walnut/i;
const wood = async (p: Page) => { const id = await panel(p).locator('optgroup[label="Wood"] option').first().getAttribute("value"); await field(p, "Material").selectOption(id!); };

test("by mouse: a plate shows at once, 6 in past the piece, takes its sizes where it is, and one Undo takes all of it", async (t) => {
  const p = await open(await person());
  t.after(() => p.context().close());
  await begin(p, "Mouse", [plate("Floor", [0, 0, 0.1196], 24, 12)]);
  await startPlate(p);
  await ghosts(p);
  assert.deepEqual([await size(p, "Width").inputValue(), await size(p, "Height").inputValue()], ["4", "4"]);
  assert.equal(await focused(p), "Width", "the first key types the width");
  assert.deepEqual(await corner(p), ["30", "0", "0"]);
  assert.equal(await field(p, "Name").inputValue(), "Plate 2");
  assert.deepEqual(await panel(p).locator("optgroup").evaluateAll((all) => all.map((g) => (g as HTMLOptGroupElement).label)), ["Steel", "Wood"]);
  await put(p, "Width", "12-1/2");
  await put(p, "Height", "4-1/2 + 1/16");
  assert.equal(await size(p, "Height").inputValue(), "4-9/16", "a sum is worked out");
  await field(p, "Name").fill("Shelf");
  await panel(p).getByRole("group", { name: "Sketch plane" }).getByRole("button", { name: "Top" }).click();
  await field(p, "Finish").selectOption("black-matte");
  await field(p, "Corner radius").fill("1/2"); await field(p, "Corner radius").blur();
  await field(p, "Thickness toward you").check();
  await put(p, "Corner Y", "2");
  await make(p, "Shelf");
  assert.deepEqual(await steps(p), ["Floor", "Shelf"]);
  assert.match((await p.locator(".doc small").textContent())!, /1 not saved/);
  await built(p);
  // Edit opens the same panel, and Cancel leaves the plate as it was.
  await step(p, "Shelf").click();
  await p.locator('.pickbar [data-tool="edit"]').click();
  await panel(p).getByRole("heading", { name: "Editing Shelf" }).waitFor();
  assert.deepEqual([await size(p, "Width").inputValue(), await size(p, "Height").inputValue(), ...await corner(p)], ["12-1/2", "4-9/16", "30", "2", "0"]);
  assert.equal(await field(p, "Finish").inputValue(), "black-matte");
  assert.equal(await field(p, "Thickness toward you").isChecked(), true);
  await put(p, "Width", "10");
  p.once("dialog", (d) => void d.accept());
  await button(p, "Cancel").click();
  await panel(p).waitFor({ state: "detached" });
  assert.match((await step(p, "Shelf").textContent())!, /12-1\/2/);
  // An update is one more Undo; then the plate goes with one.
  await p.locator('.rule [data-step="Shelf"]').click();
  await p.locator('.pickbar [data-tool="edit"]').click();
  await put(p, "Width", "10");
  await button(p, "Update the part").click();
  await p.waitForFunction(() => /10 x/.test(document.querySelector('.rule [data-step="Shelf"]')!.textContent!));
  await use(p, "undo");
  await p.waitForFunction(() => /12-1\/2/.test(document.querySelector('.rule [data-step="Shelf"]')!.textContent!));
  await use(p, "undo");
  await p.waitForFunction(() => document.querySelectorAll(".rule [data-step]").length === 1);
  await use(p, "redo");
  await step(p, "Shelf").waitFor();
});

test("by keyboard alone: start, sizes, material, grain, make, edit, one step back at a time", async (t) => {
  const p = await open(await person()), key = p.keyboard;
  t.after(() => p.context().close());
  await begin(p, "Keys", [plate("Floor", [0, 0, 0.1196], 24, 12)]);
  await key.press("Control+k"); await key.type("Plate"); await key.press("Enter");
  await panel(p).waitFor(); await size(p, "Width").waitFor();
  assert.equal(await focused(p), "Width");
  await key.type("18"); await key.press("Tab");
  assert.equal(await focused(p), "Height");
  await key.type("10"); await key.press("Tab");
  const seen: string[] = [];
  for (let i = 0; i < 12; i++) { seen.push(await focused(p)); await key.press("Tab"); }
  assert.deepEqual(seen.slice(2), ["Name", "Material", "Front", "Top", "Side", "Pick a face", "Add a hole", "Add a slot", "Add a notch", "Corners, outline and place"], "every control is reached, in order");
  // Letters typed in a box are its own: none of them starts a tool.
  await field(p, "Name").focus(); await key.press("Control+a"); await key.type("Seat ERLBM?");
  assert.equal(await field(p, "Name").inputValue(), "Seat ERLBM?");
  await key.press("Control+a"); await key.type("Seat");
  await key.press("Tab"); await key.type("Walnut");
  const chosen = await field(p, "Material").evaluate((e) => (e as HTMLSelectElement).selectedOptions[0]!.textContent!);
  if (!WALNUT.test(chosen)) await wood(p);
  // Enter makes nothing while the grain is not said, and goes to the box that asks.
  await key.press("Enter");
  assert.equal(await panel(p).count(), 1);
  assert.equal(await focused(p), "Grain");
  assert.match(await says(p), /which way does the grain run/);
  await key.type("vertical"); await key.press("Enter");
  await panel(p).waitFor({ state: "detached" });
  assert.deepEqual(await steps(p), ["Floor", "Seat"]);
  await p.waitForFunction(() => (document.activeElement as HTMLElement).dataset.step === "Seat");
  await built(p);
  await key.press("Enter"); // picks the step the keyboard is on
  await p.locator('.pickbar [data-tool="edit"]').focus(); await key.press("Enter");
  await size(p, "Width").waitFor();
  assert.equal(await field(p, "Grain").inputValue(), "vertical");
  // Escape: first the size half typed, then the plate that is open. The finished plate stays.
  await size(p, "Width").focus(); await key.press("Control+a"); await key.type("7"); await key.press("Escape");
  assert.equal(await size(p, "Width").inputValue(), "18");
  assert.equal(await panel(p).count(), 1);
  await key.press("Escape");
  await panel(p).waitFor({ state: "detached" });
  assert.deepEqual(await steps(p), ["Floor", "Seat"]);
});

test("a size that cannot be cut stays in its box, red, with the words, and the last good plate stays (E40)", async (t) => {
  const p = await open(await person());
  t.after(() => p.context().close());
  await begin(p, "Refused", [plate("Floor", [0, 0, 0.1196], 24, 12)]);
  await startPlate(p);
  await put(p, "Width", "9"); await put(p, "Height", "6");
  await more(p);
  const bad = { Width: ["0", "-1", "", "0.0000001", "100000", "1/0", "abc"], Height: ["0", "-1", "", "0.0000001", "100000", "1/0", "abc"],
    "Corner radius": ["-1", "", "0.0000001", "100", "1/0", "abc"], "Corner X": ["", "0.0000001", "1/0", "abc"], "Corner Y": ["", "1/0"], "Corner Z": ["", "abc"] };
  for (const [label, texts] of Object.entries(bad)) for (const text of texts) {
    const b = /^(Width|Height)$/.test(label) ? size(p, label) : field(p, label), was = await b.inputValue();
    await put(p, label, text);
    assert.equal(await b.inputValue(), text, `${label} "${text}" stays`);
    assert.equal(await b.getAttribute("aria-invalid"), "true", `${label} "${text}" is red`);
    assert.ok((await says(p)).length > 12, `${label} "${text}" is said`);
    assert.ok(await button(p, "Make it a part").isDisabled(), `${label} "${text}" makes nothing`);
    await b.focus(); await p.keyboard.press("Escape");
    assert.equal(await b.inputValue(), was, `${label}: the last good size after "${text}"`);
    assert.equal(await panel(p).count(), 1);
    assert.equal(await says(p), "");
  }
  // Off the sixteenths: the exact decimal is shown and typing it back keeps it (BUG-08).
  await put(p, "Width", "12.0313");
  const shown = await size(p, "Width").inputValue();
  assert.match(shown, /12\.0313/);
  await put(p, "Width", "3"); await put(p, "Width", "12.0313");
  assert.equal(await size(p, "Width").inputValue(), shown);
  // A click on the button right after typing reads the box first.
  await size(p, "Width").fill("8");
  await make(p, "Plate 2");
  assert.match((await step(p, "Plate 2").textContent())!, /8 x 6/);
});

test("a name that is used is refused, a formula is kept and followed, and wood takes off what the wood list has no place for", async (t) => {
  const p = await open(await person());
  t.after(() => p.context().close());
  await begin(p, "Rules", [plate("Floor", [0, 0, 0.1196], 24, 12)], { sizes: [{ name: "wide", value: 10 }] });
  await startPlate(p);
  await field(p, "Name").fill("floor");
  assert.match(await says(p), /Two drawn parts are called/);
  assert.ok(await button(p, "Make it a part").isDisabled());
  await field(p, "Name").fill("");
  assert.match(await says(p), /needs a name/);
  await field(p, "Name").fill("Lid");
  await put(p, "Width", "wide / 2");
  assert.equal(await size(p, "Width").inputValue(), "wide / 2");
  await make(p, "Lid");
  assert.match((await step(p, "Lid").textContent())!, /wide \/ 2 x 4/);
  await built(p);
  await startPlate(p);
  await more(p);
  await field(p, "Shape").selectOption("corners");
  assert.equal(await panel(p).getByRole("textbox", { name: /^Corner \d/ }).count(), 12);
  await wood(p);
  for (const gone of ["Shape", "Corners", "Corner radius"]) assert.equal(await field(p, gone).count(), 0, `${gone} is not asked of wood`);
  assert.equal(await field(p, "Finish").inputValue(), "stain per job");
  assert.ok(await button(p, "Make it a part").isDisabled(), "nothing is made without a grain");
  await field(p, "Grain").selectOption("lengthwise");
  await make(p, "Plate 3");
});

test("drawn corner by corner: a corner in, one out, never under three, and two that need each other", async (t) => {
  const p = await open(await person());
  t.after(() => p.context().close());
  await begin(p, "Corners", [plate("Floor", [0, 0, 0.1196], 24, 12)]);
  await startPlate(p);
  await put(p, "Width", "8"); await put(p, "Height", "6");
  await more(p);
  // A radius too big for the plate waits, red, and is taken as soon as the plate is big enough for it.
  await put(p, "Corner radius", "4");
  assert.equal(await field(p, "Corner radius").getAttribute("aria-invalid"), "true");
  await put(p, "Height", "8");
  assert.equal(await says(p), "");
  assert.equal(await field(p, "Corner radius").inputValue(), "4");
  await put(p, "Corner radius", "0"); await put(p, "Height", "6");
  await field(p, "Shape").selectOption("corners");
  assert.equal(await size(p, "Width").count(), 0, "its size is how far its corners reach");
  await button(p, "Add a corner after 2").click();
  assert.deepEqual([await field(p, "Corner 3 x").inputValue(), await field(p, "Corner 3 y").inputValue()], ["8", "3"]);
  await put(p, "Corner 3 x", "10");
  assert.equal(await panel(p).locator("[data-size]").textContent(), "10 x 6");
  assert.deepEqual(await p.locator(".cornermark").allTextContents(), ["1", "2", "3", "4", "5"]);
  await put(p, "Corner 3 radius", "20");
  assert.equal(await field(p, "Corner 3 radius").getAttribute("aria-invalid"), "true");
  await put(p, "Corner 3 radius", "1/2");
  assert.equal(await says(p), "");
  await button(p, "Take out corner 3").click();
  await button(p, "Take out corner 3").click();
  assert.ok(await button(p, "Take out corner 1").isDisabled());
  await make(p, "Plate 2");
});

const TURN = { from: [0, 20, 0], to: [20, 0, 0] };
/** Asks for a face, looks straight at the piece from one side, and clicks the middle of what the panels leave clear. */
async function pick(p: Page, side: string): Promise<void> {
  await panel(p).getByRole("button", { name: "Pick a face" }).click();
  await panel(p).locator("[data-picking]").waitFor();
  assert.equal(await p.locator(".floats .sz").count(), 0, "no size box stands between the hand and a face");
  // The arrow keys turn the view until the cube shows that side.
  for (let i = 0; i < 8 && !await p.locator(`.nx .cube [data-side="${side}"]`).count(); i++) { await p.locator(".view canvas").focus(); await p.keyboard.press("ArrowRight"); await frames(p); }
  await p.locator(`.nx .cube [data-side="${side}"]`).first().click();
  await frames(p); await p.waitForTimeout(300);
  const bar = await box(p, ".bar"), rule = await box(p, ".rule"), own = await box(p, '[data-pane="plate"]');
  await p.mouse.click((own.x + own.width + bar.x + bar.width) / 2, (bar.y + bar.height + rule.y) / 2);
}

test("on a face: of a block, by keys", async (t) => {
  const p = await open(await person());
  t.after(() => p.context().close());
  await begin(p, "Block", block("Block", 6, 4, 1));
  await startPlate(p);
  await panel(p).getByRole("button", { name: "Pick a face" }).click();
  await p.locator('.over .face[aria-label^="Top of"]').focus();
  assert.match(await focused(p), /^Top of Block/);
  await p.keyboard.press("Enter");
  await panel(p).locator("[data-on-face]").waitFor();
  assert.match((await panel(p).locator("[data-on-face]").textContent())!, /On the top of Block/);
  assert.equal(await focused(p), "Width");
  assert.deepEqual(await corner(p), ["0", "0", "0"]); // the block goes down from its sketch at 0
  await put(p, "Width", "5"); await put(p, "Height", "3");
  await make(p, "Plate 1");
});
test("a face that is picked already is where the new plate goes", async (t) => {
  const p = await open(await person());
  t.after(() => p.context().close());
  await begin(p, "First", [plate("Floor", [0, 0, 0.1196], 24, 12)]);
  await p.locator('.nx .cube [data-side="top"]').click();
  await frames(p); await p.waitForTimeout(300);
  const v = await middle(p);
  await p.mouse.click(v.x, v.y);
  await p.locator(".pickbar").getByText("Top of Floor").waitFor();
  await startPlate(p);
  await panel(p).locator("[data-on-face]").waitFor();
  assert.match((await panel(p).locator("[data-on-face]").textContent())!, /On the top of Floor/);
});

test("on a face: of a slanted brace, by mouse", async (t) => {
  const p = await open(await person());
  t.after(() => p.context().close());
  await begin(p, "Brace", [{ kind: "member", name: "Brace", stock: "tube 2x2 11ga", ...TURN }]);
  await startPlate(p);
  // A small plate at the middle of the brace leaves the brace in the middle of the view.
  await more(p);
  for (const [label, v] of [["Corner radius", "0"], ["Width", "1/2"], ["Height", "1/2"], ["Corner X", "10"], ["Corner Y", "10"]] as const) await put(p, label, v);
  await pick(p, "top");
  await panel(p).locator("[data-on-face]").waitFor();
  assert.match((await panel(p).locator("[data-on-face]").textContent())!, /On the top of Brace.*its corner where you clicked/);
  await make(p, "Plate 1");
  assert.deepEqual(await steps(p), ["Brace", "Plate 1"]);
});

test("a face that leans is refused in words, the plate stays, and Escape stops picking", async (t) => {
  const p = await open(await person());
  t.after(() => p.context().close());
  await begin(p, "Mitre", [{ kind: "member", name: "Tab", stock: "strap 1/8x1.5", from: [0, 0.75, 0.0625], to: [4, 0.75, 0.0625], ends: ["45 long left", "square"] }]);
  await startPlate(p);
  await more(p);
  for (const [label, v] of [["Corner X", "0"], ["Width", "1"], ["Height", "1/8"], ["Corner radius", "0"]] as const) await put(p, label, v);
  const was = await corner(p);
  await panel(p).getByRole("button", { name: "Pick a face" }).click();
  await p.keyboard.press("Escape");
  await panel(p).locator("[data-picking]").waitFor({ state: "detached" });
  assert.equal(await panel(p).count(), 1, "Escape stopped the picking alone");
  await pick(p, "left");
  await p.waitForFunction(() => /leans 45 degrees off square/.test(document.querySelector('[data-pane="plate"] [role=alert]')?.textContent ?? ""));
  assert.deepEqual(await corner(p), was);
  assert.equal(await panel(p).locator("[data-on-face]").count(), 0);
});

test("a plate bigger than the face it sits on is told so, and is never made smaller for you", async (t) => {
  const p = await open(await person());
  t.after(() => p.context().close());
  // The inside face of an angle's foot: a plate wider than it runs into the leg that stands on it.
  await begin(p, "Bigger", [{ kind: "member", name: "Foot", stock: "angle 1.5x1.5x1/8", from: [0, 1, 1], to: [20, 1, 1] }]);
  await startPlate(p);
  await panel(p).getByRole("button", { name: "Pick a face" }).click();
  const faces = p.locator(".over .face"), names = await faces.evaluateAll((e) => e.map((x) => x.getAttribute("aria-label")!));
  let told = false;
  for (let i = 0; i < names.length && !told; i++) {
    if (!await panel(p).locator("[data-picking]").count()) await panel(p).getByRole("button", { name: "Pick a face" }).click();
    await faces.nth(i).focus(); await p.keyboard.press("Enter");
    await panel(p).locator("[data-picking]").waitFor({ state: "detached" });
    await put(p, "Width", "12"); await put(p, "Height", "12");
    told = /As drawn, 12 x 12, it runs into Foot.*bigger than the face it sits on/.test(await says(p));
  }
  assert.ok(told, `one of ${names.join()} is too small for it`);
  assert.deepEqual([await size(p, "Width").inputValue(), await size(p, "Height").inputValue()], ["12", "12"]);
  assert.ok(await button(p, "Make it a part").isEnabled(), "it warns; the choice is the person's");
});

/** One plate made by hand, the same on either screen. */
type Fill = [label: string, value: string, select?: boolean][];
const SAME: Record<string, Fill> = {
  Plain: [["Name", "Plain"], ["Width", "12-1/2"], ["Height", "6.0313"], ["Corner Y", "-2"]],
  Wood: [["Name", "Wood"], ["Material", "wood", true], ["Grain", "vertical", true], ["Width", "20"], ["Height", "11 + 1/4"]],
  Cut: [["Name", "Cut"], ["Corners", "chamfer", true], ["Chamfer", "1/2"], ["Finish", "gold-satin", true], ["Width", "9"]],
  Odd: [["Name", "Odd"], ["Width", "8"], ["Shape", "corners", true], ["Corner 2 x", "10"], ["Corner 3 radius", "1"]],
};
async function made(p: Page, isNew: boolean, fill: Fill): Promise<void> {
  const root = isNew ? p.locator(".nx") : p.locator(".sketch");
  if (isNew) { await startPlate(p); await more(p); } else { await p.locator("[data-draw-plate]").click(); await p.locator(".sketch-view").waitFor(); }
  for (const [label, value, select] of fill) {
    const b = root.getByLabel(label, { exact: true });
    if (select) await b.selectOption(value === "wood" ? (await root.locator('optgroup[label="Wood"] option').first().getAttribute("value"))! : value);
    else { await b.fill(value); await b.blur(); }
    await frames(p);
  }
  await root.getByRole("button", { name: "Make it a part" }).click();
  await built(p);
}
test("the same plates made in the old screen and in the new one are the same design file", async (t) => {
  const files: string[] = [];
  for (const isNew of [false, true]) {
    const p = await open(await person());
    t.after(() => p.context().close());
    await begin(p, isNew ? "Same new" : "Same old", [plate("Floor", [0, 0, 0.1196], 24, 12)]);
    if (!isNew) { await use(p, "oldscreen"); await p.locator("[data-draw-plate]").waitFor(); }
    for (const fill of Object.values(SAME)) await made(p, isNew, fill);
    files.push(await save(p));
  }
  const plain = (f: string) => f.replaceAll(/Same (new|old)/g, "Same").replaceAll(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, "then");
  assert.equal(plain(files[1]!), plain(files[0]!));
  assert.match(files[1]!, /"Odd"/);
});

test("half drawn: it waits through another tool and the old screen, and through a design that is still being built", async (t) => {
  const p = await open(await person());
  t.after(() => p.context().close());
  await begin(p, "Waits", block("Block", 6, 4, 1));
  await startPlate(p);
  await put(p, "Width", "7");
  await find(p, "plane");
  await panel(p).waitFor({ state: "detached" });
  await p.keyboard.press("Escape");
  await panel(p).waitFor();
  assert.equal(await size(p, "Width").inputValue(), "7");
  await use(p, "undo").catch(() => {});
  assert.equal(await size(p, "Width").inputValue(), "7");
  await use(p, "oldscreen");
  await p.locator(".sketch-view").waitFor();
  assert.equal(await p.locator(".sketch").getByLabel("Width", { exact: true }).inputValue(), "7");
  await p.goBack();
  await panel(p).waitFor();
  assert.equal(await size(p, "Width").inputValue(), "7");
  await make(p, "Plate 1");
});

test("light and dark at 1366 x 768: every word reads, nothing lies over anything, and no panel stands on the plate", async (t) => {
  for (const look of LOOKS) {
    const p = await open(await person({ viewport: SIZES[0], colorScheme: look, bypassCSP: true }));
    t.after(() => p.context().close());
    await begin(p, `Look ${look}`, [plate("Floor", [0, 0, 0.1196], 24, 12)]);
    await startPlate(p);
    await ghosts(p);
    const clear = async (when: string) => {
      await p.waitForTimeout(300); await frames(p);
      const over = await p.evaluate(() => {
        const r = (e: Element) => e.getBoundingClientRect(), out: string[] = [], hits = (a: DOMRect, b: DOMRect) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
        const panes = [...document.querySelectorAll(".nx > .ui")], boxes = [...document.querySelectorAll(".floats.free .sz")], lines = [...document.querySelectorAll(".over .dimline")];
        for (const b of [...boxes, ...lines]) { for (const q of panes) if (hits(r(b), r(q))) out.push(`${b.getAttribute("aria-label") ?? "a size line"} under ${q.className}`); if (r(b).right > innerWidth || r(b).left < 0) out.push("a size runs out of the window"); }
        if (boxes.length === 2 && hits(r(boxes[0]!), r(boxes[1]!))) out.push("the two size boxes");
        return out;
      });
      assert.deepEqual(over, [], when);
      await tidy(p, when);
      assert.ok(await contrast(p, when) > 20);
    };
    await clear(`${look}, a new plate`);
    await put(p, "Width", "60"); await put(p, "Height", "48");
    await clear(`${look}, a big plate`);
    await put(p, "Width", "1/0");
    await clear(`${look}, a refused size`);
    await size(p, "Width").focus(); await p.keyboard.press("Escape");
    await more(p); await field(p, "Shape").selectOption("corners");
    await clear(`${look}, corner by corner`);
    await wood(p);
    await clear(`${look}, wood with no grain`);
  }
});

test("the panel stands beside the parts list, takes its place when that is closed, and fits a smaller window", async (t) => {
  const p = await open(await person());
  t.after(() => p.context().close());
  await begin(p, "Room", [plate("Floor", [0, 0, 0.1196], 24, 12)]);
  await startPlate(p);
  await more(p);
  for (const [width, height] of [[1366, 768], [1024, 700], [1920, 1080]] as const) {
    await p.setViewportSize({ width, height });
    await tidy(p, `${width} x ${height}`);
  }
  await p.setViewportSize(SIZES[0]!);
  await p.getByRole("button", { name: "Close Parts" }).click();
  await tidy(p, "without the parts list");
  assert.ok((await box(p, '[data-pane="plate"]')).x < 20);
});

test("a plate opens again from its step and from its menu, one made from a sketch opens that sketch, and the face button stops what it started", async (t) => {
  const p = await open(await person());
  t.after(() => p.context().close());
  const [outline] = block("Base", 6, 4, 1);
  await begin(p, "Again", [plate("Floor", [0, 0, 0.1196], 24, 12), outline!, { kind: "plate", name: "Base", stock: "sheet 11ga", sketch: "Base outline" }]);
  await step(p, "Floor").dblclick();
  await panel(p).getByRole("heading", { name: "Editing Floor" }).waitFor();
  const face = panel(p).getByRole("button", { name: "Pick a face" });
  await face.click();
  assert.equal(await face.getAttribute("aria-pressed"), "true");
  assert.ok(await p.locator(".over .face").count() > 0, "another part's faces, not its own");
  assert.equal(await p.locator('.over .face[aria-label$="of Floor"]').count(), 0);
  await face.click();
  assert.equal(await face.getAttribute("aria-pressed"), "false");
  await button(p, "Cancel").click();
  await panel(p).waitFor({ state: "detached" });
  assert.equal(await p.evaluate(() => (document.activeElement as HTMLElement).dataset.step), "Floor", "the keyboard is back where it was");
  await step(p, "Floor").click({ button: "right" });
  await p.getByRole("menuitem", { name: /^Edit/ }).click();
  await panel(p).getByRole("heading", { name: "Editing Floor" }).waitFor();
  await button(p, "Cancel").click();
  await step(p, "Base").dblclick();
  await p.locator(".tools.drawing").waitFor();
  assert.equal(await panel(p).count(), 0);
});

test("a plate waits for the design just picked, and says so", async (t) => {
  const p = await open(await person());
  t.after(() => p.context().close());
  await begin(p, "Held", [plate("Floor", [0, 0, 0.1196], 24, 12)]);
  await holdBuilder(p);
  await p.locator(".doc").click();
  await p.getByLabel("Find a design").fill("");
  await p.locator(".line:not(.on) .show").first().click();
  await p.getByRole("button", { name: "Close Open and save" }).click();
  await p.locator(".groups").getByRole("button", { name: "Sheet metal", exact: true }).click();
  await p.locator('.bar [data-tool="plate"]').click();
  assert.match((await word(p))!, /Wait a moment: the design just picked is being built/);
  assert.equal(await panel(p).count(), 0);
  await letGo(p);
});

/** Types in a box the way a person does: all of it picked, then one key at a time. */
async function keys(p: Page, label: string, text: string, root = p.locator(".nx")): Promise<void> {
  await root.getByLabel(label, { exact: true }).click();
  await p.keyboard.press("Control+a");
  for (const k of text) { await p.keyboard.press(k); await frames(p); }
}
/** The laser's file of a part of a saved design. */
function laser(file: string, name: string): string {
  const part = buildModel(JSON.parse(file)).parts.find((x) => "where" in x && x.where === name)!;
  return dxfText(profile(part as never), "test");
}
const count = (dxf: string, what: string) => dxf.split(/\r?\n/).filter((l) => l === what).length;

test("the corners stay the kind that was picked while a size is typed key by key, and the laser cuts eight lines, the same from both screens", async (t) => {
  const cuts: string[] = [];
  for (const isNew of [true, false]) {
    const p = await open(await person());
    t.after(() => p.context().close());
    await begin(p, isNew ? "Bevel new" : "Bevel old", [plate("Floor", [0, 0, 0.1196], 24, 12)]);
    if (isNew) { await startPlate(p); await more(p); } else { await use(p, "oldscreen"); await p.locator("[data-draw-plate]").click(); await p.locator(".sketch-view").waitFor(); }
    const root = p.locator(isNew ? ".nx" : ".sketch"), box = root.getByLabel("Chamfer", { exact: true });
    await root.getByLabel("Corners", { exact: true }).selectOption("chamfer");
    // Nothing at all, and nought, are on the way to a size: neither is another kind of corner.
    for (const text of ["", "0"]) {
      await keys(p, "Chamfer", text || "1", root); if (!text) await p.keyboard.press("Backspace");
      await p.keyboard.press("Tab"); await frames(p);
      assert.equal(await box.inputValue(), text);
      assert.equal(await root.getByLabel("Corners", { exact: true }).inputValue(), "chamfer", `after "${text}"`);
    }
    // Another material leaves them the kind they are too.
    const sheet = root.getByLabel("Material", { exact: true }), was = await sheet.inputValue();
    await sheet.selectOption({ index: 0 }); await sheet.selectOption(was);
    assert.equal(await box.count(), 1, "another sheet");
    await keys(p, "Chamfer", "0.5", root);
    assert.equal(await box.inputValue(), "0.5");
    await p.keyboard.press("Enter");
    if (!isNew) await root.getByRole("button", { name: "Make it a part" }).click();
    await built(p);
    cuts.push(laser(await save(p), "Plate 2"));
  }
  assert.deepEqual([count(cuts[0]!, "LINE"), count(cuts[0]!, "ARC")], [8, 0]);
  assert.equal(cuts[0], cuts[1]);
});

test("a face that was picked belongs to its own plate: the next one starts beside the piece, after Make, Cancel and Escape", async (t) => {
  const p = await open(await person());
  t.after(() => p.context().close());
  await begin(p, "Again", [plate("Floor", [0, 0, 0.1196], 24, 12)]);
  const fresh = async (when: string) => {
    await startPlate(p);
    assert.equal(await panel(p).locator("[data-on-face]").count(), 0, when);
    assert.deepEqual(await corner(p), ["30", "0", "0"], when);
    assert.equal(await panel(p).getByRole("button", { name: "Front", exact: true }).getAttribute("aria-pressed"), "true", when);
  };
  for (const how of ["Escape", "Cancel", "Make"]) {
    await fresh(`before ${how}`);
    await put(p, "Corner X", "8");
    await pick(p, "top");
    await panel(p).locator("[data-on-face]").waitFor();
    // A click on a part while the plate is open is for that plate's sake too.
    const v = await middle(p); await p.mouse.click(v.x, v.y); await frames(p);
    await put(p, "Corner X", "8");
    if (how === "Make") { await make(p, "Plate 2"); break; }
    p.once("dialog", (d) => void d.accept());
    if (how === "Cancel") await button(p, "Cancel").click(); else { await field(p, "Name").focus(); await p.keyboard.press("Escape"); }
    await panel(p).waitFor({ state: "detached" });
  }
  await built(p);
  await fresh("after Make");
});

test("while a face is refused nothing is made, until another is picked or the old place is kept on purpose, in both screens", async (t) => {
  const p = await open(await person());
  t.after(() => p.context().close());
  await begin(p, "Lean", [{ kind: "member", name: "Tab", stock: "strap 1/8x1.5", from: [0, 0.75, 0.0625], to: [4, 0.75, 0.0625], ends: ["45 long left", "square"] }]);
  await startPlate(p);
  await more(p);
  for (const [label, v] of [["Corner X", "0"], ["Width", "1"], ["Height", "1/8"], ["Corner radius", "0"]] as const) await put(p, label, v);
  await pick(p, "left");
  const go = button(p, "Make it a part"), leans = panel(p).getByText(/leans 45 degrees off square/);
  await leans.waitFor();
  assert.ok(await go.isDisabled());
  await field(p, "Name").focus(); await p.keyboard.press("Enter"); await frames(p);
  assert.equal(await panel(p).count(), 1, "Enter makes nothing either");
  assert.equal(await focused(p), "Keep where it was");
  // To start picking and stop again answers nothing.
  await panel(p).getByRole("button", { name: "Pick a face" }).click(); await p.keyboard.press("Escape"); await frames(p);
  assert.ok(await go.isDisabled(), "after picking was stopped");
  await use(p, "oldscreen");
  await p.locator(".sketch-view").waitFor();
  assert.ok(await p.locator(".sketch").getByRole("button", { name: "Make it a part" }).isDisabled(), "the old screen");
  await p.locator(".sketch").getByRole("button", { name: "Keep where it was" }).waitFor();
  await p.goBack();
  await leans.waitFor();
  await button(p, "Keep where it was").click();
  assert.equal(await leans.count(), 0);
  assert.equal(await button(p, "Keep where it was").count(), 0);
  await make(p, "Plate 1");
});

test("what was refused stays in its box, red, through a change anywhere else, and moves with its corner", async (t) => {
  const p = await open(await person());
  t.after(() => p.context().close());
  await begin(p, "Stays", [{ ...plate("Bevel", [0, 0, 0.1196], 8, 6), chamfer: "edge" }], { sizes: [{ name: "edge", value: 0.5 }] });
  const red = async (label: string, text: string, root = panel(p)) => {
    const b = root.getByLabel(label, { exact: true });
    assert.deepEqual([await b.inputValue(), await b.getAttribute("aria-invalid")], [text, "true"], label);
    assert.ok(await root.getByRole("button", { name: /^(Make it a|Update the) part$/ }).isDisabled(), label);
  };
  // A chamfer that is a named size.
  await step(p, "Bevel").dblclick();
  await more(p);
  assert.equal(await field(p, "Corners").inputValue(), "chamfer");
  await keys(p, "Chamfer", "abc"); await p.keyboard.press("Tab");
  await field(p, "Finish").selectOption("black-matte");
  await red("Chamfer", "abc");
  // What would take the box away waits for it.
  for (const label of ["Shape", "Corners"]) assert.ok(await field(p, label).isDisabled(), label);
  await field(p, "Chamfer").focus(); await p.keyboard.press("Escape");
  assert.equal(await field(p, "Chamfer").inputValue(), "edge");
  assert.ok(await field(p, "Shape").isEnabled(), "let go on purpose");
  p.once("dialog", (d) => void d.accept()); // the finish was changed
  await button(p, "Cancel").click();
  await panel(p).waitFor({ state: "detached" });
  // Corner by corner.
  await startPlate(p);
  await more(p);
  await field(p, "Shape").selectOption("corners");
  await keys(p, "Corner 2 x", "4.12345"); await p.keyboard.press("Tab");
  await keys(p, "Corner 3 y", "abc"); await p.keyboard.press("Tab");
  await button(p, "Add a corner after 3").click();
  await red("Corner 2 x", "4.12345"); await red("Corner 3 y", "abc");
  await button(p, "Add a corner after 1").click();
  await red("Corner 3 x", "4.12345"); await red("Corner 4 y", "abc");
  assert.match(await says(p), /Corner 4 y: "abc"/, "the words name the corner it is now");
  assert.equal(await field(p, "Corner 2 x").getAttribute("aria-invalid"), null);
  await button(p, "Take out corner 1").click();
  await red("Corner 2 x", "4.12345"); await red("Corner 3 y", "abc");
  await button(p, "Take out corner 3").click();
  assert.doesNotMatch(await says(p), /abc/, "a corner taken out takes its own with it");
  await keys(p, "Corner 2 x", "4.125"); await p.keyboard.press("Tab");
  assert.equal(await says(p), "");
  assert.ok(await button(p, "Make it a part").isEnabled());
  // The rows of the old screen keep theirs the same way.
  await use(p, "oldscreen");
  await p.locator(".sketch-view").waitFor();
  const old = p.locator(".sketch");
  for (let i = 0; i < 2; i++) await old.getByRole("button", { name: "Add a hole" }).click();
  await keys(p, "Hole 2 x", "abc", old); await p.keyboard.press("Tab");
  await old.getByRole("button", { name: "Take out hole 1" }).click();
  await red("Hole 1 x", "abc", old);
  await old.locator(".refusal").getByText(/^Hole 1 x: "abc"/).waitFor();
});

test("many refusals scroll in a place of their own, and the form and the buttons stay in sight at 1366 x 768, light and dark", async (t) => {
  for (const look of LOOKS) {
    const p = await open(await person({ viewport: SIZES[0], colorScheme: look, bypassCSP: true }));
    t.after(() => p.context().close());
    await begin(p, `Many ${look}`, [plate("Floor", [0, 0, 0.1196], 24, 12)]);
    await startPlate(p);
    await more(p);
    await field(p, "Shape").selectOption("corners");
    for (let i = 1; i <= 4; i++) for (const a of ["x", "y"]) { await keys(p, `Corner ${i} ${a}`, "1/0"); await p.keyboard.press("Tab"); }
    assert.equal(await panel(p).getByRole("alert").count(), 8);
    const form = await box(p, '[data-pane="plate"] .body');
    assert.ok(form.height >= 240, `${look}: the form is ${form.height} high`);
    /** What a click at the middle of it would land on. */
    const there = (what: ReturnType<typeof field>) => what.evaluate((e) => { const r = e.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return hit === e || e.contains(hit); });
    for (const name of ["Cancel", "Make it a part"]) assert.ok(await there(button(p, name)), `${look}: ${name}`);
    for (const label of ["Name", "Corner 1 x", "Corner 4 y"]) { await field(p, label).scrollIntoViewIfNeeded(); assert.ok(await there(field(p, label)), `${look}: ${label}`); }
    for (const which of ["first", "last"] as const) { const m = panel(p).getByRole("alert")[which](); await m.scrollIntoViewIfNeeded(); assert.ok(await there(m), `${look}: the ${which} message`); }
    await tidy(p, look);
    assert.ok(await contrast(p, look) > 20);
    // Each can be put right where it stands.
    for (const [i, x, y] of [[1, "0", "0"], [2, "4", "0"], [3, "4", "4"], [4, "0", "4"]] as const) { await keys(p, `Corner ${i} x`, x); await p.keyboard.press("Tab"); await keys(p, `Corner ${i} y`, y); await p.keyboard.press("Tab"); }
    assert.equal(await says(p), "");
    assert.ok(await button(p, "Make it a part").isEnabled());
  }
});
