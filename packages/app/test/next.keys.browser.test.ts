// The first job by keys only, from a new design to a saved one (step S3, the review of pull request 187, point 5): the flat
// faces of a part are stepped through with the arrow keys, each shown on the model and named in words, and Enter takes one.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import type { Page } from "playwright";
import { done, errors, open, person, size, url } from "./next.page.ts";

after(() => assert.deepEqual(errors, [], "nothing went wrong in any page"));
/** Tab, or Shift and Tab, until the keyboard is on the thing. */
async function tabTo(p: Page, what: string): Promise<void> {
  for (let i = 0; i < 150; i++) {
    if (await p.evaluate((q) => !!document.activeElement?.matches(q), what)) return;
    await p.keyboard.press("Tab");
  }
  assert.fail(`Tab never reaches ${what}`);
}
const focused = (p: Page) => p.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? "");
/** Waits until the keyboard is on the thing of that name: it may land a picture after the thing shows. */
const has = (p: Page, name: string) => p.waitForFunction((n) => document.activeElement?.getAttribute("aria-label") === n, name);
/** Steps round with the arrows until the face of that name has the keyboard. */
async function arrowTo(p: Page, name: string, key = "ArrowRight"): Promise<void> {
  const seen: string[] = [];
  for (let i = 0; i < 20; i++) {
    const at = await focused(p);
    if (at === name) return;
    seen.push(at);
    await p.keyboard.press(key);
  }
  assert.fail(`the arrows never reach "${name}": ${seen.join("; ")}`);
}
/** The face in hand is seen on the model: its outline and its name are drawn, and the line at the bottom says it. */
async function shown(p: Page, name: string): Promise<void> {
  const face = p.locator(".over .face:focus");
  assert.equal(await face.evaluate((e) => getComputedStyle(e).opacity), "1", `${name} is in sight`);
  assert.equal(await face.locator(".lab text").textContent(), name);
  const r = (await face.locator(".rim").boundingBox())!;
  assert.ok(r.width > 20 && r.height > 5, `${name} is outlined`);
  await p.locator(".nx .word").filter({ hasText: `${name}. Enter takes it.` }).waitFor();
}
const type = async (p: Page, ...sizes: string[]) => { for (const [i, t] of sizes.entries()) { if (i) await p.keyboard.press("Tab"); await p.keyboard.type(t); } };
async function rectangle(p: Page, at: [string, string], sizes: [string, string]): Promise<void> {
  await type(p, ...at);
  await p.keyboard.press("Enter");
  await p.locator('.floats[data-stage="ends"]').waitFor();
  await type(p, ...sizes);
  await p.keyboard.press("Enter");
  await p.locator('.floats[data-stage="starts"]').waitFor();
}

test("the first job by keys only, from a new design to a saved one, with faces picked by the arrows", async () => {
  const who = await person(), p = await open(who), item = "By keys";
  await p.keyboard.press("Control+n");
  await p.getByRole("form", { name: "New design" }).waitFor();
  await type(p, "Shop Stock", "First job", item);
  await p.keyboard.press("Enter");
  await p.locator(".doc b").getByText(item, { exact: true }).waitFor();

  // The plate on the ground: the first shape of an empty design needs no face.
  await p.keyboard.press("r");
  await p.locator(".tools.drawing").waitFor();
  await rectangle(p, ["0", "0"], ["4", "4"]);
  await p.keyboard.press("e");
  await size(p, "Thick").waitFor();
  await p.keyboard.type("11 ga");
  await p.waitForFunction(() => document.querySelector(".nx .word")?.textContent === "A new part, 11 ga thick.");
  await p.keyboard.press("Enter");
  await done(p, 2);

  // The next sketch goes on the plate's top: past the three planes, the arrows go on through its flat faces.
  await p.keyboard.press("r");
  await has(p, "Draw on the ground plane");
  const round: string[] = [];
  for (let i = 0; i < 9; i++) { round.push(await focused(p)); await p.keyboard.press("ArrowRight"); }
  assert.deepEqual(round, ["Draw on the ground plane", "Draw on the front plane", "Draw on the right plane", ...["Top", "Front", "Right", "Left", "Back", "Bottom"].map((f) => `${f} of Extrude 1`)]);
  await arrowTo(p, "Bottom of Extrude 1", "ArrowLeft");
  await arrowTo(p, "Top of Extrude 1", "ArrowDown");
  await shown(p, "Top of Extrude 1");
  await p.keyboard.press("Enter");
  await p.locator(".tools.drawing").waitFor();
  await rectangle(p, ["-1", "0"], ["6", "4"]);
  await p.keyboard.press("e");
  await size(p, "Thick").waitFor();
  await p.keyboard.press("Enter");
  await done(p, 4);

  // The hole: Down leaves the size boxes for the faces, the size typed goes along, and Enter drills the face in hand.
  await p.keyboard.press("h");
  await size(p, "Size").waitFor();
  await p.keyboard.type("1/2");
  await p.locator(".over .face").first().waitFor({ state: "attached" });
  await p.keyboard.press("ArrowDown");
  assert.equal(await focused(p), "Top of Extrude 2", "the part made last, when none is picked");
  await p.keyboard.press("ArrowRight");
  await shown(p, "Front of Extrude 2");
  await p.keyboard.press("ArrowUp");
  await p.keyboard.press("Enter");
  await size(p, "X").waitFor();
  await type(p, "1", "1");
  await p.locator(".rule .step.on .mono").getByText("1/2 at 1, 1").waitFor();
  await p.keyboard.press("Enter");
  assert.deepEqual((await done(p, 6)).slice(4), ["Sketch 3 1/2 across", "Hole 1 1/2 at 1, 1"]);

  // An early sketch opened again from the timeline, and its width changed.
  await tabTo(p, '.rule [data-step="Sketch 2"]');
  await p.keyboard.press("Enter");
  await p.locator(".pickbar").waitFor();
  await p.keyboard.press("d");
  await size(p, "Width").waitFor();
  await tabTo(p, '.floats [aria-label="Width"]');
  await p.keyboard.press("Control+a");
  await p.keyboard.type("5");
  await p.keyboard.press("Enter");
  await p.locator('.rule [data-step="Sketch 2"] .mono').getByText("5 x 4").waitFor();
  await p.keyboard.press("Control+k"); // Tab goes round the sketch's own boxes, so Find finishes it
  await has(p, "Find a tool");
  await p.keyboard.type("Finish sketch");
  await p.keyboard.press("Enter");
  await done(p, 6);

  // Saved.
  await p.keyboard.press("Control+s");
  await tabTo(p, '.savebar label input:not(.why input)');
  await p.keyboard.type("Dave");
  await tabTo(p, ".savebar label.why input");
  await p.keyboard.type("The first job");
  await tabTo(p, ".savebar .primary");
  await p.keyboard.press("Enter");
  await p.waitForFunction(() => !document.querySelector(".doc small"));
  await done(p, 6); // and every step is still confirmed after the save
  const mine = ((await (await fetch(`${url}api/designs`)).json()) as { design: { item: string; drawn: Record<string, any>[] } }[]).find((d) => d.design?.item === item)!.design.drawn;
  assert.deepEqual(mine.map((d) => d.kind), ["sketch", "extrude", "sketch", "extrude", "sketch", "hole"]);
  assert.deepEqual([mine[2]!.at[2], mine[4]!.at[2], mine[5]!.into], [0.1196, 1.1196, "Extrude 2"]);
  await who.close();
});
