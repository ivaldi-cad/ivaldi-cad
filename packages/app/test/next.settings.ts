// What the browser tests of the new screen's settings and named sizes share (step S4, piece B2).
import type { Page } from "playwright";
import { frames, openFile, pane, server_ } from "./next.page.ts";
import { save as saveIt } from "./next.plate.ts";

export const list = (p: Page) => p.locator(".settings");
/** A box of the window, by its name. */
export const at = (p: Page, label: string) => list(p).getByLabel(label, { exact: true });
/** The line of a setting ("param:L") or of a named size ("size:span"). */
export const line = (p: Page, id: string) => (id.startsWith("size:") ? list(p).locator("[data-line]", { has: p.getByLabel(`Value of ${id.slice(5)}`, { exact: true }) }) : list(p).locator(`[data-line="${id}"]`));
export const alerts = async (p: Page) => { await frames(p); return (await list(p).getByRole("alert").allTextContents()).join(" "); };
export const foot = async (p: Page) => { await frames(p); return (await list(p).locator(".notyet span").allTextContents()).join(" "); };
export const focused = (p: Page) => p.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.textContent ?? "");
export const weight = async (p: Page) => (await pane(p, "tree").locator(".sum .mono").textContent())!;
/** The piece is built as it stands now. */
export async function settled(p: Page): Promise<void> {
  await frames(p);
  await p.waitForFunction(() => !document.querySelector('.app.next [aria-busy="true"]') && !/^(Building|Checking)/.test(document.querySelector(".nx .word")!.textContent!));
  await frames(p);
}
/** Until the piece weighs something else. */
export async function heavier(p: Page, was: string): Promise<string> {
  await p.waitForFunction((w) => { const e = document.querySelector('[data-pane="tree"] .sum .mono'); return e && e.textContent !== w; }, was);
  await settled(p);
  return weight(p);
}
/** Opens the settings by the keys, as Find does; or the named sizes. */
export async function show(p: Page, named = false): Promise<void> {
  if (!await list(p).count()) { await p.keyboard.press("Control+k"); await p.keyboard.type("Named sizes"); await p.keyboard.press("Enter"); await list(p).waitFor(); }
  const to = list(p).locator(".switch").getByRole("button", { name: named ? /^Named sizes/ : /^Settings/ });
  if (await to.count() && await to.getAttribute("aria-pressed") !== "true") await to.click();
  await frames(p);
}
/** Types into a box key by key, over what is there. */
export async function type(p: Page, label: string, text: string, then = "Enter"): Promise<void> {
  await at(p, label).focus();
  await p.keyboard.press("Control+a");
  if (text) await p.keyboard.type(text); else await p.keyboard.press("Delete");
  if (then) await p.keyboard.press(then);
  await frames(p);
}
/** Adds a named size, by the keys. */
export async function addSize(p: Page, name: string, value: string): Promise<void> {
  await list(p).locator("[data-add]").focus();
  await p.keyboard.press("Enter");
  await p.waitForFunction(() => /^Name of size/.test(document.activeElement?.getAttribute("aria-label") ?? ""));
  await p.keyboard.type(name); await p.keyboard.press("Tab");
  await p.waitForFunction((n) => document.activeElement?.getAttribute("aria-label") === `Value of ${n}`, name);
  await p.keyboard.press("Control+a"); await p.keyboard.type(value); await p.keyboard.press("Enter");
  await frames(p);
}
/** The settings and drawn parts of one of the app's own designs, as a customer's file, so that Save asks no more than who and why. */
export async function openLike(p: Page, item: string, like: RegExp, extra: object = {}): Promise<void> {
  const { template, params } = (server_.designs().find((d) => like.test(d.name))!.design) as { template: string; params: object };
  await openFile(p, item, [], { template, params, ...extra });
  await p.getByRole("button", { name: "Close Open and save" }).click();
  await settled(p);
}
/** Saves from whichever screen is open, and gives back the file. */
export async function save(p: Page): Promise<string> {
  if (await p.locator(".app.next").count() && !await p.locator(".savebar").count()) await p.locator(".doc").click();
  return saveIt(p);
}
export const saved = async (p: Page) => JSON.parse(await save(p)) as { params: Record<string, unknown>; sizes?: { name: string; value: number | string; note?: string }[]; drawn?: Record<string, unknown>[] };
/** How many designs this browser keeps typed text of. */
export const kept = (p: Page) => p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("ivaldi.typed.")).length);
/** Open and save, with who and why filled in: what it says, and whether Save can be pressed. */
export async function saveBar(p: Page): Promise<{ says: string; ready: boolean }> {
  if (!await p.locator(".savebar").count()) await p.locator(".doc").click();
  await p.getByLabel("Your name").last().fill("Test"); await p.getByLabel("Why").last().fill("A change");
  await frames(p);
  return { says: (await p.locator('[data-pane="panel"] p.warn').allTextContents()).join(" "), ready: await p.getByRole("button", { name: /^Save as/ }).last().isEnabled() };
}
