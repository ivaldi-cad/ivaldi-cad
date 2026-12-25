// What the browser tests of the solid tools in the new screen share (step S4, pieces A4 and A5).
import assert from "node:assert/strict";
import type { Locator, Page } from "playwright";
import { sketchTools as T } from "@gerarden-cad/core";
import { done, frames, near, open, person, plate } from "./next.page.ts";
import { begin } from "./next.plate.ts";
import { focused } from "./next.member.ts";

/** A rectangle with every size set. */
export const rect = (name: string, plane: "top" | "front", at: [number, number, number], [x, y]: [number, number], w: number, h: number) => { const k = T.rectangle(T.newSketch(name, plane, at), [x, y], [x + w, y + h]).sketch; return { ...k, locks: { ...k.locks, k5: { fixed: "p1" }, k6: { size: "l1", value: w }, k7: { size: "l2", value: h } } }; };
/** A rectangle in the front plane, 1 to 3 out from the up axis and 1 to 4 up. */
export const half = (name = "Half", x = 1) => rect(name, "front", [0, 0, 0], [x, 1], 2, 3);
/** A block 8 by 4 by 2 that stands on the ground, its left side this far along. */
export const stand = (name: string, x = 0) => [rect(`${name} outline`, "top", [x, 0, 0], [0, 0], 8, 4), { kind: "extrude", name, sketch: `${name} outline`, distance: 2, way: "toward" }];
export const BLOCK = stand("Block");
/** Round holes to drill, on the top of the block. */
export const spot = (name: string, ...at: [number, number][]) => ({ kind: "sketch", name, plane: "top", at: [0, 0, 2] as number[], toward: true,
  points: Object.fromEntries(at.map((q, i) => [`p${i + 1}`, q])), items: Object.fromEntries(at.map((_, i) => [`o${i + 1}`, { circle: `p${i + 1}`, d: 0.5 }])),
  locks: Object.fromEntries(at.flatMap((_, i) => [[`k${2 * i + 1}`, { fixed: `p${i + 1}` }], [`k${2 * i + 2}`, { size: `o${i + 1}`, value: 0.5 }]])) });
export const HOLE = { name: "Hole 1", sketch: "Spot", kind: "hole", into: "Block", depth: "through" };
export const RING = { name: "Ring", sketch: "Half", kind: "revolve", axis: "y" };
export const BORE = Math.PI * 0.25 ** 2 * 2, MARK = plate("Mark", [5, -3, 0], 1, 1);

export const opened = async (t: { after: (f: () => Promise<void>) => void }, item: string, drawn: object[], o = {}): Promise<Page> => {
  const p = await open(await person(o));
  t.after(() => p.context().close());
  await begin(p, item, drawn);
  return p;
};
/** Waits until what stands in the hand is built and can be kept. */
export const ready = (p: Page) => p.locator(".floats .ok:not([disabled])").waitFor().then(() => frames(p));
export const says = (p: Page, what: RegExp) => p.locator(".nx .word").filter({ hasText: what }).waitFor();
export const press = (p: Page, name: string) => p.locator(".floats").getByRole("button", { name, exact: true }).click();
export const choose = (p: Page, label: string, value: string) => p.locator(".floats").getByLabel(label, { exact: true }).selectOption(value);
/** Goes to a box, button or list by Tab alone. */
export const tabTo = async (p: Page, name: string) => { for (let i = 0; i < 20 && await focused(p) !== name; i++) await p.keyboard.press("Tab"); assert.equal(await focused(p), name); };
export const keep = async (p: Page, n: number) => { await ready(p); await p.keyboard.press("Enter"); return done(p, n); };
/** The volume of a part as the modeller gives it for the design as it stands, by its name. */
export const volumes = (p: Page) => { const got: Record<string, number> = {}; p.on("response", (r) => { if (r.url().endsWith("/api/solids") && r.ok()) void r.json().then((a: { solids?: { name: string; volume: number }[] }) => { for (const s of a.solids ?? []) got[s.name] = s.volume; }).catch(() => {}); }); return got; };
export const holds = async (got: Record<string, number>, name: string, want: number, what: string) => { for (let i = 0; i < 100 && !(Math.abs((got[name] ?? 0) - want) < 1e-4); i++) await new Promise((r) => setTimeout(r, 50)); near(got[name] ?? 0, want, 1e-4, what); };
/** A place on a drawn line, that far along it. */
export const along = (line: Locator, share: number) => line.last().evaluate((e, share) => { const p = e as unknown as SVGPathElement, q = p.getPointAtLength(p.getTotalLength() * share), m = p.getScreenCTM()!; return { x: q.x * m.a + m.e, y: q.y * m.d + m.f }; }, share);
/** The middle of something in the view, once the view stands still: it moves by itself to bring a new part into sight. */
export const centre = async (what: Locator) => {
  let b = (await what.boundingBox())!;
  for (let same = 0, i = 0; same < 5 && i < 200; i++) { await frames(what.page()); const now = (await what.boundingBox())!; same = Math.hypot(now.x - b.x, now.y - b.y) < 0.01 ? same + 1 : 0; b = now; }
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
/** The boxes of the tool in hand cover nothing of each other, and none of them is outside the window. */
export const clear = async (p: Page, when: string) => {
  await frames(p);
  assert.deepEqual(await p.evaluate(() => { const all = [...document.querySelectorAll(".floats .spot")].map((e) => [e.querySelector("input")?.getAttribute("aria-label"), e.getBoundingClientRect()] as const); return all.flatMap(([a, r], i) => [...(r.left < 0 || r.right > innerWidth || r.bottom > innerHeight ? [`${a} is outside`] : []), ...all.slice(i + 1).filter(([, q]) => Math.min(r.right, q.right) - Math.max(r.left, q.left) > 1 && Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 1).map(([b]) => `${a} and ${b}`)]); }), [], when);
};
export const kept = (p: Page) => p.getByRole("button", { name: "Keep it" }).isEnabled();
export const unsaved = async (p: Page) => await p.locator(".doc small").count() > 0;
export const old = (p: Page) => p.locator(".solid-dialog");
