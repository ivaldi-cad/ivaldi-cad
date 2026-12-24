// The Whole job while the timeline is rolled back (step S3, the review of pull request 187, point 3): it shows the whole
// design and says so, and the marker is where it was on leaving. The cut list beside a rolled back piece says which it counts.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import type { Page } from "playwright";
import { block, done, errors, open, openFile, person, plate, tidy, use } from "./next.page.ts";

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
