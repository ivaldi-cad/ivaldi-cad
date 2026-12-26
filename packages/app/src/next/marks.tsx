// The marks drawn over the 3D view (step S3): lines, size lines and the boxes sizes are typed in. Each takes places in the
// picture, in pixels; where those are comes from page.ts.
import type { ComponentChildren } from "preact";
import { useLayoutEffect, useRef } from "preact/hooks";
import type { P2 } from "./page.ts";
import { showSize } from "./size.ts";

const OFF = 36, HEAD = 8, LEAD = 30, ASIDE = 24; // CAD: pixels: how far a size stands off what it measures, its arrow, a circle's leader, and how much longer that is out of the side of an arc, as a box is wider than high
const WIDE = { least: 5, more: 3, most: 22 }; // CAD: how wide a size box is, in letters: at most 100-15/16 [100.9375], longer text runs on inside it
const FREE = 10; // CAD: pixels a box keeps from the middle of a mark that is clicked

export const pt = (p: P2) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
export const path = (pts: P2[], shut = false) => `M${pts.map(pt).join("L")}${shut ? "Z" : ""}`;
/** A line drawn twice: once wide in the ground's own colour, so it reads on any part behind it. That one is named in one word, so no style of the line itself reaches it. */
export const Line = ({ d, class: name }: { d: string; class: string }) => <><path class={`case ${name.replaceAll(" ", "-")}-case`} d={d} /><path class={name} d={d} /></>;
/**
 * Something that sits at a place in the picture; the style sheets keep it inside the clear part of the window, by half its own width
 * (--half). tag: its box's name, shown where the window is too small for it to stand at its place. off: marks it moves up or down from, and with them the boxes that stand before it.
 */
export function At({ p, class: name, tag, off, children }: { p: P2; class?: string; tag?: string; off?: P2[]; children: ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!, w = el.offsetWidth / 2, h = el.offsetHeight / 2 + FREE;
    el.style.setProperty("--half", `${w}px`);
    if (!off) return;
    const stands = getComputedStyle(el), x = parseFloat(stands.left), before = [...el.parentElement!.querySelectorAll<HTMLElement>(":scope > .spot[data-tag]")];
    const boxes = before.slice(0, before.indexOf(el)).map((e) => { const its = getComputedStyle(e); return { x: parseFloat(its.left), y: parseFloat(its.top), w: e.offsetWidth / 2, h: e.offsetHeight / 2 - FREE / 2 }; });
    const near = [...off.map(([x, y]) => ({ x, y, w: 0, h: 0 })), ...boxes].filter((m) => Math.abs(m.x - x) < w + m.w + FREE), put = (y: number) => el.style.setProperty("--y", `${y}px`);
    // Tried where it would stand: near the window's side the style sheet moves it back.
    const free = [p[1], ...near.flatMap((m) => [m.y - m.h - h - 1, m.y + m.h + h + 1])].sort((a, b) => Math.abs(a - p[1]) - Math.abs(b - p[1])).some((y) => { put(y); return near.every((m) => Math.abs(m.y - parseFloat(stands.top)) > h + m.h); });
    if (!free) put(p[1]);
  }); // its own width changes with what is typed in it
  return <div ref={ref} class={`spot ${name ?? ""}`} data-tag={tag} style={`--x:${p[0].toFixed(1)}px;--y:${p[1].toFixed(1)}px`}>{children}</div>;
}

/** What a size line needs: its two ends in the model's page, which way it stands off, and how that page is seen. */
type See = (p: P2) => P2;
export function ruled(px: See, a: P2, b: P2, out: P2) {
  const A = px(a), B = px(b), mid: P2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], M = px(mid), N = px([mid[0] + out[0], mid[1] + out[1]]), l = Math.hypot(N[0] - M[0], N[1] - M[1]) || 1, n: P2 = [(N[0] - M[0]) / l * OFF, (N[1] - M[1]) / l * OFF];
  const P: P2 = [A[0] + n[0], A[1] + n[1]], Q: P2 = [B[0] + n[0], B[1] + n[1]], long = Math.hypot(Q[0] - P[0], Q[1] - P[1]) || 1, u: P2 = [(Q[0] - P[0]) / long, (Q[1] - P[1]) / long];
  const head = (p: P2, g: 1 | -1) => path([p, [p[0] + g * u[0] * HEAD - u[1] * HEAD / 2, p[1] + g * u[1] * HEAD + u[0] * HEAD / 2], [p[0] + g * u[0] * HEAD + u[1] * HEAD / 2, p[1] + g * u[1] * HEAD - u[0] * HEAD / 2]], true);
  return { box: [(P[0] + Q[0]) / 2, (P[1] + Q[1]) / 2] as P2, art: <><Line class="ext" d={`${path([A, P])}${path([B, Q])}`} /><Line class="dimline" d={path([P, Q])} /><path class="arrow" d={`${head(P, 1)}${head(Q, -1)}`} /></> };
}
/** A circle's size, on a line out of it, or out of the middle of an arc (on). */
export function round(px: See, m: P2, r: number, on?: P2) {
  const a = px(m), e = px(on ?? [m[0] + r * Math.SQRT1_2, m[1] + r * Math.SQRT1_2]), l = Math.hypot(e[0] - a[0], e[1] - a[1]) || 1, lead = LEAD + (on ? Math.abs(e[0] - a[0]) / l * ASIDE : 0), b: P2 = [e[0] + (e[0] - a[0]) / l * lead, e[1] + (e[1] - a[1]) / l * lead];
  return { box: b, art: <Line class="dimline" d={path([e, b])} /> };
}

/** Tab goes round the boxes, buttons and lists that are open together, in the order they are seen; those that belong to a panel (free) go on to it. */
export function tabRound(e: KeyboardEvent): void {
  const at = e.target as HTMLElement, set = e.key === "Tab" && !e.ctrlKey && !e.altKey && at.closest(".floats:not(.free)");
  if (!set) return;
  const all = [...set.querySelectorAll<HTMLElement>(":is(input, button, select):enabled")];
  e.preventDefault(); e.stopPropagation();
  all[(all.indexOf(at) + (e.shiftKey ? all.length - 1 : 1)) % all.length]!.focus();
}
/**
 * A size box. Until something is typed it follows what the hand does, all of it picked, so the first key takes its place.
 * Enter keeps it.
 */
export function Size({ label, value, text, first, bad, onText, onKeep, onLeave }: { label: string; value: number | string; text: string | undefined; first?: boolean | undefined; bad?: boolean | undefined; onText: (t: string) => void; onKeep: () => void; onLeave?: () => void }) {
  const ref = useRef<HTMLInputElement>(null), shown = text ?? (typeof value === "number" ? showSize(value) : value);
  useLayoutEffect(() => { if (first) ref.current!.focus({ preventScroll: true }); }, [first]);
  useLayoutEffect(() => { if (text === undefined && document.activeElement === ref.current) ref.current!.select(); });
  return <input ref={ref} class={`sz${text === undefined ? "" : " typed"}${bad ? " err" : ""}`} aria-label={label} aria-invalid={bad || undefined} autocomplete="off" spellcheck={false} value={shown} style={{ width: `${Math.min(WIDE.most, Math.max(WIDE.least, shown.length + WIDE.more))}ch` }}
    onFocus={(e) => e.currentTarget.select()} onInput={(e) => onText(e.currentTarget.value)} onBlur={onLeave}
    onKeyDown={(e) => {
      if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); onKeep(); }
      tabRound(e);
    }} />;
}
