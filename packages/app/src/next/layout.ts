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

/** Puts the panels, the cube and the middle of the view in place, and says how much of each edge is covered. */
export function layOut(root: HTMLElement, kept: Kept, held: Screen["held"]["current"]): NonNullable<Viewer["cover"]> {
  const W = root.clientWidth, H = root.clientHeight, m = px(root, "--m"), gap = px(root, "--gap");
  const bar = root.querySelector<HTMLElement>(".bar")!, rule = root.querySelector<HTMLElement>(".rule"), model = root.querySelector<HTMLElement>(".t-model"), view = root.parentElement!;
  const top = bar.offsetTop + bar.offsetHeight + gap, foot = rule ? H - rule.offsetTop + gap : m;
  root.style.setProperty("--top", `${top}px`);
  const cover = { left: 0, top, right: 0, bottom: foot };
  let beside = 0; // what stands beside the cube; the short rules panel hangs under it
  for (const el of root.querySelectorAll<HTMLElement>("[data-pane]")) {
    const id = el.dataset.pane as PaneId, moved = held?.id === id ? held.place : kept.at[id];
    const drop = id === "glance" && !moved ? px(root, "--under-cube") : 0;
    el.style.maxHeight = `${Math.max(px(root, "--least"), H - top - foot - drop)}px`;
    const home = { x: id === "tree" ? m : W - m - el.offsetWidth, y: top + drop }, p = inside(root, el, moved ?? home);
    el.style.left = `${p.x}px`;
    el.style.top = `${p.y}px`;
    if (moved) continue;
    if (id === "tree") { cover.left = m + el.offsetWidth; continue; }
    cover.right = Math.max(cover.right, m + el.offsetWidth);
    if (id !== "glance") beside = m + el.offsetWidth;
  }
  if (model) {
    // The whole job: the model's tile is a window onto the same live view, and the cube stands inside it.
    const o = root.getBoundingClientRect(), b = model.getBoundingClientRect(), head = model.firstElementChild!.getBoundingClientRect().height;
    Object.assign(cover, { left: b.left - o.left, top: b.top - o.top, right: o.right - b.right, bottom: o.bottom - b.bottom });
    view.style.setProperty("--window", `${cover.top}px ${cover.right}px ${cover.bottom}px ${cover.left}px`);
    cover.top += head;
    beside = cover.right;
  }
  root.style.setProperty("--cube", `${cover.top}px`);
  root.style.setProperty("--right", `${beside}px`);
  root.style.setProperty("--foot", `${cover.bottom}px`);
  root.style.setProperty("--room", `${W - cover.left - cover.right}px`);
  view.style.setProperty("--cx", `${(cover.left + W - cover.right) / 2}px`);
  view.style.setProperty("--cy", `${(cover.top + H - cover.bottom) / 2}px`);
  return cover;
}
