// What the browser tests of members and frames in the new screen share (step S4, piece A3).
import assert from "node:assert/strict";
import type { Page } from "playwright";
import { built, frames, tidy, use } from "./next.page.ts";
import { panel } from "./next.plate.ts";

export type P3 = [number, number, number];
export const post = (name: string, x: number, y = 2, stock = "tube 2x2 11ga") => ({ kind: "member", name, stock, from: [x, y, 0], to: [x, y, 30] });
/** Two posts 38 apart, and a shelf between them. */
export const SCENE = [post("Post A", 2), post("Post B", 40), { kind: "plate", name: "Shelf", stock: "sheet 11ga", plane: "top", at: [14, 12, 20], w: 12, h: 8 }];
export const start = async (p: Page, tool: "member" | "frame" = "member") => { await p.locator(".groups").getByRole("button", { name: "Solid", exact: true }).click(); await use(p, tool); await panel(p).waitFor(); await p.locator(".view:not([data-ghosts='0'])[data-ghosts]").waitFor(); await frames(p); await built(p); };
export const step = (p: Page, name: string) => p.locator(`.rule [data-step="${name}"]`);
export const focused = (p: Page) => p.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.textContent ?? "");
export const boxed = (p: Page, label: string) => p.locator(".nx").getByLabel(label, { exact: true });
/** Types in a box the way a person does: all of it picked, then one key at a time. */
export async function keys(p: Page, label: string, text: string, root = p.locator(".nx")): Promise<void> {
  await root.getByLabel(label, { exact: true }).click();
  await p.keyboard.press("Control+a");
  for (const k of text) { await p.keyboard.press(k === " " ? "Space" : k); await frames(p); }
  await p.keyboard.press("Tab"); await frames(p);
}
/** Opens the sizes of an end, if they are not open yet. */
export async function openEnd(p: Page, k: "from" | "to"): Promise<void> {
  const line = panel(p).locator(`[data-end=${k}]`);
  if (await line.getAttribute("aria-expanded") !== "true") await line.click();
  await boxed(p, `${k === "from" ? "From" : "To"} X`).waitFor();
}
export async function setEnd(p: Page, k: "from" | "to", at: (number | string)[]): Promise<void> {
  await openEnd(p, k);
  for (const [i, a] of ["X", "Y", "Z"].entries()) { const b = boxed(p, `${k === "from" ? "From" : "To"} ${a}`); await b.fill(String(at[i])); await b.blur(); await frames(p); }
}
const mark = (p: Page, k: "from" | "to") => p.locator(`[data-mark=${k}]`).evaluate((e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] as [number, number]; });
/** Where an end of the member being drawn stands in the window. */
export const markAt = async (p: Page, k: "from" | "to") => { await frames(p); return mark(p, k); };

/**
 * Where any place in the model stands in the window, worked out from six places the screen itself shows: the ends of a member that
 * is typed there and then let go of. The view stays as it is as long as what is drawn is in sight.
 */
export async function lens(p: Page): Promise<(q: P3) => [number, number]> {
  await start(p);
  const seen: { q: P3; at: [number, number] }[] = [], stands = () => p.locator(".view").evaluate((e) => `${e.dataset.far} ${e.dataset.eye}`), first = await stands();
  for (const [a, b] of [[[20, 2, 0], [34, 2, 0]], [[34, 14, 0], [20, 14, 12]], [[24, 10, 24], [34, 3, 20]]] as [P3, P3][]) {
    await setEnd(p, "to", b); await setEnd(p, "from", a); // the far end first: the new member stands near the side of the window, and the view would make room for it
    await frames(p); await built(p);
    for (const [k, q] of [["from", a], ["to", b]] as const) seen.push({ q, at: await mark(p, k) });
  }
  assert.equal(await stands(), first, "the view stood still");
  p.once("dialog", (d) => void d.accept());
  await panel(p).getByRole("button", { name: "Cancel", exact: true }).click();
  await panel(p).waitFor({ state: "detached" });
  // Eleven numbers of a picture taken from one eye, the twelfth is 1: two sums for each place, put together and solved.
  const rows = seen.flatMap(({ q: [x, y, z], at: [u, v] }) => [[x, y, z, 1, 0, 0, 0, 0, -u * x, -u * y, -u * z, u], [0, 0, 0, 0, x, y, z, 1, -v * x, -v * y, -v * z, v]]);
  const m = Array.from({ length: 11 }, (_, i) => Array.from({ length: 12 }, (_, j) => rows.reduce((n, r) => n + r[i]! * r[j]!, 0)));
  for (let i = 0; i < 11; i++) {
    const best = m.slice(i).reduce((b, r, k) => (Math.abs(r[i]!) > Math.abs(m[b]![i]!) ? k + i : b), i);
    [m[i], m[best]] = [m[best]!, m[i]!];
    for (let k = 0; k < 11; k++) if (k !== i) { const f = m[k]![i]! / m[i]![i]!; for (let j = i; j < 12; j++) m[k]![j]! -= f * m[i]![j]!; }
  }
  const s = m.map((r, i) => r[11]! / r[i]!);
  return ([x, y, z]) => { const d = s[8]! * x + s[9]! * y + s[10]! * z + 1; return [(s[0]! * x + s[1]! * y + s[2]! * z + s[3]!) / d, (s[4]! * x + s[5]! * y + s[6]! * z + s[7]!) / d]; };
}
/** What is typed in every box that stands in the view keeps it in the window, off the other boxes, and off the marks that are clicked. */
export async function inSight(p: Page, when: string): Promise<void> {
  await frames(p); await tidy(p, when);
  assert.deepEqual(await p.evaluate(() => {
    const out: string[] = [], name = (e: Element) => e.getAttribute("aria-label") ?? "", boxes = [...document.querySelectorAll<HTMLElement>(".nx .floats .spot")].map((e) => ({ e, r: e.getBoundingClientRect() }));
    for (const { e, r } of boxes) if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) out.push(`${e.dataset.tag ?? name(e)} runs out of the window`);
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => { if (a.r.left < b.r.right && b.r.left < a.r.right && a.r.top < b.r.bottom && b.r.top < a.r.bottom) out.push(`${a.e.dataset.tag ?? name(a.e)} lies over ${b.e.dataset.tag ?? name(b.e)}`); }));
    for (const e of document.querySelectorAll<HTMLElement>(".nx .floats :is(input, select), .nx :is([data-mark], [data-cutout], .turngrip, .hold)")) { const r = e.getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); if (at && at !== e && !e.contains(at)) out.push(`${e.dataset.mark ?? e.dataset.cutout ?? (name(e) || e.getAttribute("class"))} is covered by ${at?.getAttribute("aria-label") ?? at?.getAttribute("class") ?? at?.tagName}`); }
    return out;
  }), [], when);
}
export const LONG = "this is far too long to be a size of any kind";
export const hover = async (p: Page, q: [number, number]) => { await p.mouse.move(q[0] + 1, q[1]); await p.mouse.move(...q); await frames(p); };
export const press = async (p: Page, q: [number, number]) => { await hover(p, q); await p.mouse.click(...q); await frames(p); };
/** The sizes in a line of words, as numbers: a pointer is only as fine as a pixel, so a test reads where it came and holds the screen to that. */
export const sizesIn = (words: string) => [...words.matchAll(/-?\d+(?:-\d+\/\d+|\/\d+)?/g)].map(([t]) => { const sign = t.startsWith("-") ? -1 : 1, [a, b] = t.replace(/^-/, "").split("-"), of = (x: string) => { const [n, d] = x.split("/").map(Number); return n! / (d ?? 1); }; return sign * (of(a!) + (b ? of(b) : 0)); });
export const lands = (p: Page) => p.locator("[data-lands]").textContent();
export const make = async (p: Page, name: string) => { await p.locator(".pfoot .go").click(); await panel(p).waitFor({ state: "detached" }); await step(p, name).waitFor(); await built(p); };
/** A step of a saved design, from its file. */
export const stepOf = (file: string, name: string) => JSON.parse(file).drawn.find((d: { name: string }) => d.name === name);
