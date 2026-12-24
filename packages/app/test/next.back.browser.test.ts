// The review of pull request 187, points 3 and 6 (step S3). The Whole job while the timeline is rolled back shows the whole
// design and says so, and the marker is where it was on leaving. In a small window nothing lies over a box that is typed in.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import type { Locator, Page } from "playwright";
import { block, done, drag, errors, open, openFile, pane, person, plate, size, tidy, use } from "./next.page.ts";

after(() => assert.deepEqual(errors, [], "nothing went wrong in any page"));
const marker = (p: Page) => p.getByRole("slider", { name: "Built up to here" });
const tile = (p: Page, name: string) => p.getByRole("region", { name, exact: true });
const line = (p: Page) => p.locator(".nx .back");

test("Whole job shows the whole design while the timeline is rolled back, says so, and puts the marker back", async () => {
  const who = await person(), p = await open(who);
  await openFile(p, "Rolled back", [...block("Plate", 6, 4, 1), plate("Gusset", [0, 0, 1])]);
  await p.getByRole("button", { name: "Close Open and save" }).click();
  await done(p, 3);
  await use(p, "cutlist");
  const panel = p.locator('[data-pane="panel"]'), total = async () => (await panel.locator("tfoot td").textContent())!;
  await panel.locator("tfoot td").filter({ hasText: / lb$/ }).waitFor();
  const whole = await total();
  assert.equal(await line(p).count(), 0, "nothing is said when the timeline is at its end");

  await marker(p).press("ArrowLeft");
  await panel.locator(".back").getByText(/rolled back to step 2.*not the whole design/i).waitFor();
  await p.waitForFunction((w) => { const t = document.querySelector('[data-pane="panel"] tfoot td')?.textContent; return !!t && t !== w && / lb$/.test(t); }, whole);
  const part = await total();

  await use(p, "job");
  await tile(p, "Model").getByText(/rolled back to step 2.*whole design/i).waitFor();
  await tile(p, "Cut list").locator("tfoot td").getByText(whole, { exact: true }).waitFor();
  assert.equal(await tile(p, "Laser").locator(".sheets li").count(), 1, "the laser tile has the gusset");
  await tidy(p, "the whole job of a rolled back design");

  // Leaving by Esc, and by the old screen, finds the marker where it was.
  await p.keyboard.press("Escape");
  await p.waitForFunction(() => document.querySelector(".marker")?.getAttribute("aria-valuenow") === "2");
  await panel.locator("tfoot td").getByText(part, { exact: true }).waitFor();
  await use(p, "job");
  await tile(p, "Cut list").locator("tfoot td").getByText(whole, { exact: true }).waitFor();
  await use(p, "oldscreen");
  await p.locator(".app:not(.next)").waitFor();
  await p.waitForFunction(() => document.querySelector<HTMLSelectElement>('[aria-label="Roll back to"]')?.value === "2");
  await p.getByRole("button", { name: "Try the new screen" }).click();
  await p.waitForFunction(() => document.querySelector(".marker")?.getAttribute("aria-valuenow") === "2");

  // A tool pressed by its key leaves the whole job, and works on the piece as it stood.
  await use(p, "job");
  await p.keyboard.press("r");
  await p.locator(".plane").first().waitFor();
  assert.equal(await marker(p).getAttribute("aria-valuenow"), "2");
  await who.close();
});

/** Whether a press at its middle lands on it, scrolled to first when it has to be. */
const uncovered = (what: Locator) => what.evaluate((e) => {
  e.scrollIntoView({ block: "nearest" });
  const r = e.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
  return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth && !!hit && (e === hit || e.contains(hit));
});

test("at 900 x 560 with text at 200 percent nothing lies over a box that is typed in, or over its choices", async () => {
  // Text at 200 percent in a 900 x 560 window: the page has half as many pixels to lay itself out in.
  const who = await person({ viewport: { width: 450, height: 280 }, deviceScaleFactor: 2 }), p = await open(who);
  await openFile(p, "Small", block("Plate", 6, 4, 1));
  const item = pane(p, "panel").getByLabel("Find a design");
  await item.focus();
  assert.ok(await uncovered(item), "a box typed in a window on the right");
  await p.getByRole("button", { name: "Close Open and save" }).click();
  await done(p, 2);
  const all = async (names: string[]) => { for (const n of names) assert.ok(await uncovered(p.locator(".floats").getByRole(n === "Thick" || n === "X" || n === "Y" || n === "Size" || n === "Deep" ? "textbox" : "button", { name: n, exact: true })), `${n} is in sight or scrolled to`); };
  await p.locator('.rule [data-step="Plate"]').dblclick();
  await size(p, "Thick").waitFor();
  assert.equal(await size(p, "Thick").evaluate((e) => e === document.activeElement), true);
  await all(["Thick", "New part", "Join", "Cut", "Keep it", "Let it go"]);
  await p.keyboard.press("Escape");
  await p.keyboard.press("h");
  await size(p, "Size").waitFor();
  await all(["Size", "Deep", "All the way", "Let it go"]);
  await p.keyboard.press("ArrowDown");
  await p.keyboard.press("Enter");
  await size(p, "X").waitFor();
  await all(["X", "Y", "Size", "Deep", "All the way", "Keep it", "Let it go"]);
  await who.close();
});

test("a panel moved over the box beside the part lies under it", async () => {
  const who = await person({ viewport: { width: 900, height: 560 } }), p = await open(who);
  await openFile(p, "Panel over", block("Plate", 6, 4, 1));
  await p.getByRole("button", { name: "Close Open and save" }).click();
  await done(p, 2);
  await p.locator('.rule [data-step="Plate"]').dblclick();
  await size(p, "Thick").waitFor();
  // The parts list is taken off its edge, which moves the view and the box over, and then dragged by its heading to the box.
  const to = async (x: number, y: number) => { const head = (await pane(p, "tree").locator(".head h2").boundingBox())!, was = (await pane(p, "tree").boundingBox())!; await drag(p, { x: head.x + 5, y: head.y + 5 }, x - was.x, y - was.y); };
  await to(200, 250);
  const at = (await size(p, "Thick").boundingBox())!;
  await to(at.x - 40, at.y - 40);
  const [tree, thick] = [(await pane(p, "tree").boundingBox())!, (await size(p, "Thick").boundingBox())!];
  assert.ok(tree.x < thick.x && tree.y < thick.y && tree.x + tree.width > thick.x + thick.width, "the panel stands where the box is");
  assert.ok(await uncovered(size(p, "Thick")));
  await who.close();
});

// Main brought bought parts (step 2.4a): they are on the buy list, so they are not among the solids that miss the shop files.
test("a bought part is listed to buy, and is not called a solid that the shop files leave out", async () => {
  const who = await person(), p = await open(who);
  const caster = { kind: "bought", name: "Caster", file: { name: "caster.step", sha256: "8".repeat(64) }, at: [10, 0, 0], weight: 2.5 };
  await openFile(p, "Bought", [...block("Plate", 6, 4, 1), caster]);
  await p.getByRole("button", { name: "Close Open and save" }).click();
  await use(p, "cutlist");
  const list = pane(p, "panel").locator("table");
  await list.locator("tfoot td").filter({ hasText: / lb$/ }).waitFor();
  const rows = (title: RegExp) => list.locator("tbody").filter({ has: p.locator("th", { hasText: title }) });
  assert.match((await rows(/^Hardware/).textContent())!, /caster\.step/);
  assert.doesNotMatch((await rows(/^Modelled solids/).textContent())!, /Caster/);
  assert.match((await rows(/^Modelled solids/).textContent())!, /Plate/);
  await who.close();
});
