// What the browser tests of a sketch on the new screen share (step S4, piece A6): a sketch to draw in, where its places are in
// the window, and a hand that clicks, pulls and steps through it.
import assert from "node:assert/strict";
import type { Page } from "playwright";
import { sketchTools as T } from "@gerarden-cad/core";
import { frames, plate } from "./next.page.ts";
import { focused, step } from "./next.member.ts";
import { opened as opens } from "./next.solid.ts";

export type P2 = [number, number];
/** A plate out of the way, so that there is a piece to build and to look at. */
export const PLATE = plate("Plate", [11.5, 0, 0], 1, 1), opened = (t: Parameters<typeof opens>[0], item: string, drawn: object[], o = {}) => opens(t, item, [PLATE, ...drawn], o).then(watch);
/** A frame of 14 by 10 that cannot move, to draw in: the page is measured by it. */
export const SIZED = [{ fixed: "p1" }, { size: "l1", value: 14 }, { size: "l2", value: 10 }].reduce((s, lock) => T.addLock(s, lock).sketch, T.rectangle(T.newSketch("Mark", "top", [0, 0, 0]), [-4, -3], [10, 7]).sketch);
export const RECT = T.addLock(T.rectangle(T.newSketch("Loose", "top", [0, 0, 0]), [0, 0], [6, 4]).sketch, { fixed: "p1" }).sketch;
export const node = (p: Page, id: string) => p.locator(`.over [data-point="${id}"]`);
export const at = async (p: Page, id: string): Promise<P2> => { const b = (await node(p, id).boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2]; };
export const place = (p: Page, id: string) => node(p, id).evaluate((e) => [Number((e as SVGElement).dataset.x), Number((e as SVGElement).dataset.y)] as P2);
/** Where a place of the open sketch is in the window, by two of its points; the view looks straight at it. */
export async function page(p: Page, [a, b]: [string, string] = ["p1", "p3"]): Promise<(q: P2) => P2> {
  await frames(p);
  const [A, B, u, v] = [await place(p, a), await place(p, b), await at(p, a), await at(p, b)];
  return (q) => [0, 1].map((i) => u[i]! + (q[i]! - A[i]!) * (v[i]! - u[i]!) / (B[i]! - A[i]!)) as P2;
}
export const edit = async (p: Page, name: string) => { await step(p, name).dblclick(); await p.locator(".tools.drawing").waitFor(); await p.waitForFunction(() => document.querySelector(".tools.drawing .st")?.textContent !== "" || !!document.querySelector(".nx .word.bad")); await frames(p); };
export const finish = (p: Page) => p.locator(".bar .finish").click();
/** Clicks these places, one after another. */
export const click = async (p: Page, to: (q: P2) => P2, ...all: P2[]) => { for (const q of all) { await p.mouse.move(...to(q)); await p.mouse.click(...to(q)); await frames(p); } };
export const pulled = async (p: Page, from: P2, to: P2, steps = 6) => { await p.mouse.move(...from); await p.mouse.down(); await p.mouse.move(...to, { steps }); };
/** The questions to the solver that have no answer yet, by page. */
const asked = new WeakMap<Page, { n: number }>();
export const watch = (p: Page): Page => {
  const open = { n: 0 }, isIt = (r: { url: () => string }) => r.url().endsWith("/api/solve");
  asked.set(p, open);
  p.on("request", (r) => { if (isIt(r)) open.n++; });
  for (const over of ["requestfinished", "requestfailed"] as const) p.on(over as "requestfinished", (r) => { if (isIt(r)) open.n--; });
  return p;
};
/** Waits until the solver has answered for all that was asked, and the page shows it. */
export const rest = async (p: Page) => { for (let still = 0; still < 2; still = asked.get(p)!.n ? 0 : still + 1) await frames(p); };
export const points = (p: Page) => p.locator(".over .node").count();
export const pick = async (p: Page, name: RegExp) => { for (let i = 0; i < 30 && !name.test(await focused(p)); i++) await p.keyboard.press("ArrowRight"); assert.match(await focused(p), name); await p.keyboard.press("Enter"); await frames(p); };
/** Goes to the marks on the drawing by Tab alone. */
export const toMarks = async (p: Page) => { for (let i = 0; i < 20 && !/^(Point|Line|Arc|Circle) \w\d/.test(await focused(p)); i++) await p.keyboard.press("Tab"); };
