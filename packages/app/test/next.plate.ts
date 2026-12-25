// What the browser tests of the new screen's plate panel share (step S4, piece A1).
import fs from "node:fs";
import path from "node:path";
import type { Page } from "playwright";
import { box, frames, openFile, pane, size, word } from "./next.page.ts";

export const panel = (p: Page) => p.locator('[data-pane="plate"]');
/** A box or a choice of the panel, by its name. */
export const field = (p: Page, label: string) => panel(p).getByLabel(label, { exact: true });
export const button = (p: Page, name: string) => panel(p).getByRole("button", { name, exact: true });
/** Opens what comes after the size: the finish, the corners, the outline and the exact place. */
export const more = async (p: Page) => { if (!await panel(p).locator("details[open]").count()) await panel(p).locator("summary").click(); await field(p, "Finish").waitFor(); };
/** What the panel says is wrong, or worth knowing. */
export const says = async (p: Page) => { await frames(p); return (await panel(p).locator("[role=alert], [role=status]").allTextContents()).join(" "); };
/** Opens a design, with the window that opened it closed again. */
export async function begin(p: Page, item: string, drawn: object[], extra: object = {}): Promise<void> {
  await openFile(p, item, drawn, extra);
  if (await pane(p, "panel").count()) await p.getByRole("button", { name: "Close Open and save" }).click();
}
/** The Plate tool, from its row of the bar. */
export async function startPlate(p: Page): Promise<void> {
  await p.locator(".groups").getByRole("button", { name: "Sheet metal", exact: true }).click();
  await p.locator('.bar [data-tool="plate"]').click();
  await panel(p).waitFor();
}
/** Types a size into its box, on the plate or in the panel, and leaves the box. */
export async function put(p: Page, label: string, text: string): Promise<void> {
  const b = /^(Width|Height)$/.test(label) ? size(p, label) : field(p, label);
  await b.fill(text);
  await b.blur();
  await frames(p);
}
/** The corner boxes, as they are shown. */
export const corner = async (p: Page) => { await more(p); return Promise.all(["X", "Y", "Z"].map((a) => field(p, `Corner ${a}`).inputValue())); };
/** The steps of the design as they stand now, unsaved work included: what the browser keeps for a crash. */
export const wordNow = word;
/** Saves the open design, whichever screen is open, and gives back its file, letter for letter. */
export async function save(p: Page): Promise<string> {
  const isNew = await p.locator(".app.next").count();
  if (isNew) { if (!await pane(p, "panel").count()) await p.locator(".doc").click(); }
  await p.locator(isNew ? '[data-pane="panel"]' : "aside").getByLabel("Your name").fill("Test");
  await p.getByLabel("Why").last().fill("The same plate");
  const answer = p.waitForResponse((r) => /\/api\/save/.test(r.url()));
  await p.getByRole("button", { name: /^Save as/ }).last().click();
  const { saved } = await (await answer).json() as { saved: string };
  return fs.readFileSync(path.join(process.env.IVALDI_DATA!, saved), "utf8");
}
/** The middle of a part as it stands in the picture: a click there lands on it. */
export const centre = async (p: Page) => { const v = await box(p, ".view canvas"); return { x: v.x + v.width / 2, y: v.y + v.height / 2 }; };
