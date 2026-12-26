// How well every word, icon, edge and focus ring of the new screen is seen (step S3), from real pixels, the way the approved
// page was checked: each one's own colour is read from the page, the words are hidden, and the colour is set against what the
// picture then shows behind it, the 3D view included. A word needs 4.5 to 1, an icon, an edge or a ring 3 to 1.
import assert from "node:assert/strict";
import type { Page } from "playwright";
import { frames } from "./next.page.ts";

type Rgba = [number, number, number, number];
interface Seen { kind: "word" | "icon" | "line" | "edge" | "ring" | "no ring"; what: string; c: Rgba; fill: Rgba | null; pts: [number, number][] }

const HIDE = `.app.next *, .app.next *::before, .app.next *::after, .app.next *::placeholder, .app.next *::selection { color: transparent !important; caret-color: transparent !important; transition: none !important; outline-color: transparent !important; }
.app.next .ic *, .app.next .cube path { stroke: transparent !important; } .app.next .cube text { fill: transparent !important; } .app.next kbd { color: transparent !important; }
.app.next .over :is(path, rect, circle):not([class$="-case"]) { stroke: transparent !important; } .app.next .over :is(text, .arrow) { fill: transparent !important; }`;

/** Every word, icon and control edge on the screen now, with its own colour and where it is. */
const collect = (p: Page) => p.evaluate(() => {
  const out: Seen[] = [];
  const rgba = (c: string): Rgba | null => { const n = c.match(/[\d.]+/g)?.map(Number); return !n || n.length < 3 ? null : c.startsWith("color(srgb") ? [n[0]! * 255, n[1]! * 255, n[2]! * 255, n[3] ?? 1] : [n[0]!, n[1]!, n[2]!, n[3] ?? 1]; };
  const fade = (e: Element | null) => { let o = 1; for (; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity); return o; };
  const inWindow = (x: number, y: number) => x > 0 && y > 0 && x < innerWidth && y < innerHeight;
  /** Really there to see: in the window, not scrolled away, and not under another panel. */
  const on = (x: number, y: number, e: Element) => {
    if (!inWindow(x, y)) return false;
    const t = document.elementFromPoint(x, y);
    if (e.closest(".dim")) return !!t && !!t.closest(".view");
    for (let q = e.parentElement; q && q !== document.body; q = q.parentElement) {
      if (q.closest("svg") || getComputedStyle(q).overflowY === "visible") continue;
      const r = q.getBoundingClientRect();
      if (x < r.left || x >= r.right || y < r.top || y >= r.bottom) return false;
    }
    return !!t && (t === e || e.contains(t) || t.contains(e)) && t.closest(".ui, .cube") === e.closest(".ui, .cube");
  };
  const grid = (r: { left: number; top: number; width: number; height: number }, e: Element) => {
    const pts: [number, number][] = [];
    for (let i = 0; i < 9; i++) for (let j = 0; j < 3; j++) { const x = r.left + r.width * (i + 0.5) / 9, y = r.top + r.height * (j + 0.5) / 3; if (on(x, y, e)) pts.push([x, y]); }
    return pts;
  };
  const add = (kind: Seen["kind"], what: string, colour: string, e: Element, pts: [number, number][], fill?: string) => {
    const c = rgba(colour), two = fill ? rgba(fill) : null;
    if (!c || !pts.length) return;
    c[3] *= fade(e);
    if (c[3] > 0.02) out.push({ kind, what: what.trim().slice(0, 40), c, fill: two && two[3] > 0.9 ? two : null, pts });
  };
  const root = document.querySelector(".app.next")!, named = (e: Element) => e.getAttribute("aria-label") ?? (e as HTMLElement).innerText ?? "";
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const e = n.parentElement!, s = getComputedStyle(e);
    if (!n.textContent!.trim() || e.closest(".sr, option") || s.visibility === "hidden") continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    for (const r of range.getClientRects()) if (r.width > 1 && r.height > 1) add("word", n.textContent!, e.closest("svg") ? s.fill : s.color, e, grid(r, e));
  }
  for (const e of root.querySelectorAll<HTMLInputElement>(".nx input")) {
    const r = e.getBoundingClientRect();
    // A slider draws no words: its value is said beside it.
    if (!r.width || ["checkbox", "file", "range"].includes(e.type)) continue;
    // The number in the box that has the keyboard is picked, and a picked one has a colour of its own.
    const hint = !e.value && e.placeholder, picked = document.activeElement === e && e.selectionStart !== e.selectionEnd, w = picked ? Math.min(r.width - 12, e.value.length * 6) : r.width - 12;
    add("word", hint || e.value || "an empty box", getComputedStyle(e, hint ? "::placeholder" : picked ? "::selection" : null).color, e, grid({ left: r.left + (r.width - w) / 2, top: r.top + (picked ? r.height / 2 - 4 : 6), width: w, height: picked ? 8 : r.height - 12 }, e));
  }
  for (const e of root.querySelectorAll<SVGGraphicsElement>(".nx .ic path, .nx .cube path")) {
    const r = e.getBoundingClientRect(), s = getComputedStyle(e), svg = e.closest("svg")!, b = e.closest("button, [role=button]");
    if ((r.width || r.height) && s.stroke !== "none") add("icon", `icon of ${b ? named(b) : named(svg) || svg.parentElement!.className}`, s.stroke, e, grid({ left: r.left, top: r.top, width: Math.max(1, r.width), height: Math.max(1, r.height) }, svg));
  }
  // The lines drawn over the part, along their length: a line that has a case round it is seen against that.
  for (const e of root.querySelectorAll<SVGGeometryElement>(".nx .over :is(path, rect, circle)")) {
    const s = getComputedStyle(e), name = e.getAttribute("class") ?? "";
    if (s.stroke === "none" || parseFloat(s.strokeWidth) < 1 || /-case$|^hold$/.test(name) || e.closest(".grid")) continue;
    const long = e.getTotalLength(), box = e.ownerSVGElement!.getBoundingClientRect(), pts = Array.from({ length: 25 }, (_, i) => { const q = e.getPointAtLength(long * (i + 0.5) / 25); return [q.x + box.left, q.y + box.top] as [number, number]; });
    const boxes = [...root.querySelectorAll(".floats .spot > *, .floats .sz")].map((b) => b.getBoundingClientRect()), under = (x: number, y: number) => boxes.some((r) => x > r.left - 5 && x < r.right + 5 && y > r.top - 5 && y < r.bottom + 5); // a box and its ring
    add("line", `line of ${name || e.parentElement!.getAttribute("class") || e.tagName}`, s.stroke, e, pts.filter(([x, y]) => inWindow(x, y) && !under(x, y) && !document.elementFromPoint(x, y)?.closest(".ui, .cube, .opts")), s.fill);
  }
  for (const e of root.querySelectorAll<HTMLElement>(".nx button, .nx input, .nx .btn, .nx .switch, .nx .groups")) {
    const r = e.getBoundingClientRect(), s = getComputedStyle(e), c = rgba(s.borderTopColor), x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (!r.width || ["checkbox", "file"].includes((e as HTMLInputElement).type) || !parseFloat(s.borderTopWidth) || !c || c[3] < 0.05 || !on(x, y, e)) continue;
    add("edge", `edge of ${named(e) || (e as HTMLInputElement).value}`, s.borderTopColor, e, ([[x, r.top - 3], [x, r.bottom + 3], [r.left - 3, y], [r.right + 3, y]] as [number, number][]).filter(([a, b]) => inWindow(a, b)), s.backgroundColor);
  }
  return out;
});
/** Every control the keyboard reaches, focused in turn, and its ring's colour. */
const rings = (p: Page) => p.evaluate(() => {
  const out: Seen[] = [];
  for (const e of document.querySelectorAll<HTMLElement>(".nx :is(button, input, [tabindex='0'])")) {
    const r = e.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!r.width || (e as HTMLButtonElement).disabled || (e as HTMLInputElement).type === "file" || !t || !(t === e || e.contains(t))) continue;
    e.focus({ preventScroll: true });
    const side = e.querySelector(".cf"), s = getComputedStyle(side ?? e), wide = parseFloat(side ? s.strokeWidth : s.outlineWidth), out_ = side ? 0 : parseFloat(s.outlineOffset), d = out_ < 0 ? out_ - 2 : out_ + wide + 2;
    const n = (side ? s.stroke : s.outlineColor).match(/[\d.]+/g)!.map(Number), x = r.left + r.width / 2, y = r.top + r.height / 2;
    out.push({ kind: wide < 2 || (!side && s.outlineStyle === "none") ? "no ring" : "ring", what: `ring round ${(e.getAttribute("aria-label") ?? e.innerText ?? "").trim().slice(0, 40)}`, c: [n[0]!, n[1]!, n[2]!, n[3] ?? 1], fill: null,
      pts: ([[x, r.top - d], [x, r.bottom + d], [r.left - d, y], [r.right + d, y]] as [number, number][]).filter(([a, b]) => a > 0 && b > 0 && a < innerWidth && b < innerHeight) });
  }
  (document.activeElement as HTMLElement | null)?.blur();
  return out;
});
const judge = (p: Page, png: string, items: Seen[]) => p.evaluate(async ({ png, items }) => {
  const im = new Image();
  im.src = `data:image/png;base64,${png}`;
  await im.decode();
  const c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true })!;
  c.width = im.width; c.height = im.height;
  g.drawImage(im, 0, 0);
  const d = g.getImageData(0, 0, im.width, im.height).data;
  const lum = (q: number[]) => { const [r, gr, b] = q.map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r! + 0.7152 * gr! + 0.0722 * b!; };
  const ratio = (a: number[], b: number[]) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  return items.map((t) => {
    const all = t.pts.map(([x, y]) => {
      const i = (Math.min(im.height - 1, Math.round(y)) * im.width + Math.min(im.width - 1, Math.round(x))) * 4, back = [d[i]!, d[i + 1]!, d[i + 2]!], a = t.c[3];
      const own = back.map((v, k) => t.c[k]! * a + v * (1 - a));
      // A box is seen by its edge, or by its own colour, against what is round it.
      return { got: Math.max(ratio(own, back), t.fill ? ratio(t.fill, back) : 0, t.fill ? ratio(own, t.fill) : 0), back };
    }).sort((a, b) => a.got - b.got);
    // Not the lowest spot of all, so one speck of a neighbour does not decide: the lowest tenth, and for an edge the middle.
    // A line drawn over the part is crossed by others, so it too goes by the middle.
    const at = all[Math.floor(all.length * (["edge", "ring", "line"].includes(t.kind) ? 0.5 : 0.1))]!;
    return { kind: t.kind, what: t.what, got: Math.round(at.got * 100) / 100, c: t.c.map((v) => Math.round(v * 100) / 100).join(), back: at.back.join() };
  });
}, { png, items });

/** The words and icons that are the same in a picture of the page as it is and in one with all of them hidden: that picture was not painted anew, so it says nothing of what is behind them. */
const still = (p: Page, shown: string, hidden: string, items: Seen[]) => p.evaluate(async ({ pngs, items }) => {
  const [a, b] = await Promise.all(pngs.map(async (png) => {
    const im = new Image();
    im.src = `data:image/png;base64,${png}`;
    await im.decode();
    const c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true })!;
    c.width = im.width; c.height = im.height;
    g.drawImage(im, 0, 0);
    return g.getImageData(0, 0, im.width, im.height);
  })) as [ImageData, ImageData];
  return items.filter((t) => {
    if ((t.kind !== "word" && t.kind !== "icon") || t.what === "an empty box" || t.pts.length < 14) return false; // less than half in sight can be all paper and no ink
    const xs = t.pts.map((q) => q[0]), ys = t.pts.map((q) => q[1]), x1 = Math.min(a.width - 1, Math.max(...xs) + 2), y1 = Math.min(a.height - 1, Math.max(...ys) + 2);
    for (let y = Math.max(0, Math.floor(Math.min(...ys) - 2)); y <= y1; y++) for (let x = Math.max(0, Math.floor(Math.min(...xs) - 2)); x <= x1; x++) {
      const i = (y * a.width + x) * 4;
      if (a.data[i] !== b.data[i] || a.data[i + 1] !== b.data[i + 1] || a.data[i + 2] !== b.data[i + 2]) return false;
    }
    return true;
  }).map((t) => t.what);
}, { pngs: [shown, hidden], items });

/** Measures all of it on the page as it stands. The page is opened with bypassCSP, so the words can be hidden. Says how many were measured. */
export async function contrast(p: Page, when: string, withRings = false): Promise<number> {
  await frames(p);
  let items: Seen[] = [], png = "", left: string[] = [];
  // Only a page at rest is measured: nothing moved while the picture was taken, and every word was gone from it. On Linux the
  // browser can keep an old picture of a whole panel; asked again, each panel gets a layer of its own, which is painted anew.
  for (let tries = 0, rest = false; !rest; tries++) {
    assert.ok(tries < 8, `${when}: the page never comes to rest${left.length ? `, still there with every word hidden: ${left.slice(0, 12).join(", ")}` : ""}`);
    if (left.length) console.log(`${when}: still in the picture with every word hidden, asked again: ${left.slice(0, 12).join(", ")}`);
    items = await collect(p);
    const was = JSON.stringify(items);
    if (withRings) { await p.keyboard.press("Shift"); items.push(...await rings(p)); }
    const shown = (await p.screenshot()).toString("base64"), style = await p.addStyleTag({ content: tries % 2 ? `${HIDE} .app.next .nx > * { will-change: transform; }` : HIDE });
    await frames(p);
    if (tries) await p.waitForTimeout(150 * tries);
    png = (await p.screenshot()).toString("base64");
    await style.evaluate((e) => (e as Element).remove());
    await frames(p);
    left = await still(p, shown, png, items);
    rest = !left.length && was === JSON.stringify(await collect(p));
  }
  const all = await judge(p, png, items), low = all.filter((t) => t.kind === "no ring" || t.got < (t.kind === "word" ? 4.5 : 3));
  assert.deepEqual([...new Set(low.map((t) => `${t.kind} "${t.what}" ${t.got} to 1, ${t.c} on ${t.back}`))].slice(0, 12), [], `${when}: ${low.length} of ${all.length} are hard to see`);
  assert.ok(all.length > 60, `${when}: only ${all.length} were measured`);
  return all.length;
}
