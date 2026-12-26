// Where everything floats (step S3): each panel in its own place against the window's edge, or where it was moved to, always
// inside the window. A place kept in a big window is not changed by a small one, so it is there again when the window grows.
import type { Viewer } from "../viewer.ts";
import type { Kept, PaneId, Place } from "./keep.ts";
import type { Screen } from "./screen.ts";

/** A length set in next.css, so the sizes of the layout are written once. */
export const px = (root: HTMLElement, name: string) => parseFloat(getComputedStyle(root).getPropertyValue(name));
const within = (lo: number, x: number, hi: number) => Math.max(lo, Math.min(hi, x));

export function inside(root: HTMLElement, el: HTMLElement, p: Place): Place {
  const rim = px(root, "--rim");
  return { x: Math.round(within(rim, p.x, root.clientWidth - el.offsetWidth - rim)), y: Math.round(within(rim, p.y, root.clientHeight - el.offsetHeight - rim)) };
}

/** Every element inherits these, so each write makes the browser work out the style of all of them again: only what is new is written. */
const write = (el: HTMLElement, name: string, value: string) => { if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value); };

/**
 * Puts the panels, the cube and the middle of the view in place, and says how much of each edge is covered. use: what reads the
 * page with that answer; it comes before the last writes, or all of the page's style is worked out once more for it (step S13a).
 */
export function layOut(root: HTMLElement, kept: Kept, held: Screen["held"]["current"], use: (cover: NonNullable<Viewer["cover"]>) => void): void {
  const W = root.clientWidth, H = root.clientHeight, m = px(root, "--m"), gap = px(root, "--gap");
  const bar = root.querySelector<HTMLElement>(".bar")!, model = root.querySelector<HTMLElement>(".t-model"), view = root.parentElement!;
  const rule = model ? null : root.querySelector<HTMLElement>(".rule"); // beside the whole job it is hidden, and so is the parts list
  const top = bar.offsetTop + bar.offsetHeight + gap, foot = rule ? H - rule.offsetTop + gap : m;
  if (model) write(root, "--top", `${top}px`); // its place, read below, hangs on it
  const cover = { left: 0, top, right: 0, bottom: foot };
  const tree = model ? null : root.querySelector<HTMLElement>("[data-pane=tree]"), back = root.querySelector<HTMLElement>(".treeback");
  let beside = 0; // what stands beside the cube; the short rules panel hangs under it
  for (const el of root.querySelectorAll<HTMLElement>("[data-pane]")) {
    if (model && el.dataset.pane === "tree") continue;
    const id = el.dataset.pane as PaneId, moved = held?.id === id ? held.place : kept.at[id];
    const drop = moved ? 0 : id === "glance" ? px(root, "--under-cube") : id === "plate" && back ? back.offsetHeight + gap : 0;
    el.style.maxHeight = `${Math.max(px(root, "--least"), H - top - foot - drop)}px`;
    // The plate's panel stands beside the parts list while that is in its place, and under its button when it is closed. In a narrow window it stands over it.
    const by = id === "plate" && tree && !kept.at.tree && held?.id !== "tree" ? m + tree.offsetWidth + gap : m, fits = W - by - el.offsetWidth >= el.offsetWidth;
    const home = { x: id === "tree" ? m : id === "plate" ? (fits ? by : m) : W - m - el.offsetWidth, y: top + drop }, p = inside(root, el, moved ?? home);
    el.style.left = `${p.x}px`;
    el.style.top = `${p.y}px`;
    if (moved) continue;
    if (id === "tree" || id === "plate") { cover.left = Math.max(cover.left, home.x + el.offsetWidth); continue; }
    if (el.querySelector("[data-folded]")) { cover.top = top + el.offsetHeight + gap; continue; } // only a switch over the view, in a narrow window (flat.tsx)
    cover.right = Math.max(cover.right, m + el.offsetWidth);
    if (id !== "glance") beside = m + el.offsetWidth;
  }
  if (model) {
    // The whole job: the model's tile is a window onto the same live view, and the cube stands inside it.
    const o = root.getBoundingClientRect(), b = model.getBoundingClientRect(), head = model.firstElementChild!.getBoundingClientRect().height;
    Object.assign(cover, { left: b.left - o.left, top: b.top - o.top, right: o.right - b.right, bottom: o.bottom - b.bottom });
    write(view, "--window", `${cover.top}px ${cover.right}px ${cover.bottom}px ${cover.left}px`);
    cover.top += head;
    beside = cover.right;
  }
  use(cover);
  write(root, "--top", `${top}px`);
  write(root, "--cube", `${cover.top}px`);
  write(root, "--left", `${cover.left}px`);
  write(root, "--right", `${beside}px`);
  write(root, "--foot", `${cover.bottom}px`);
  write(root, "--room", `${W - cover.left - cover.right}px`);
  write(view, "--cx", `${(cover.left + W - cover.right) / 2}px`);
  write(view, "--cy", `${(cover.top + H - cover.bottom) / 2}px`);
}
