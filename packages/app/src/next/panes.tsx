// A floating panel (step S3): a heading to drag it by, a grip for the arrow keys, and a way to close it. Where it stands is
// worked out in layout.ts; this file only says where a hand put it.
import type { ComponentChildren } from "preact";
import { Icon } from "./icons.tsx";
import type { PaneId, Place } from "./keep.ts";
import { inside, px } from "./layout.ts";
import type { Screen } from "./screen.ts";

export const FAR = 5; // CAD: pixels a hand may shake before a press becomes a drag
const NUDGE = 16; // CAD: pixels one arrow key moves a panel
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-NUDGE, 0], ArrowRight: [NUDGE, 0], ArrowUp: [0, -NUDGE], ArrowDown: [0, NUDGE] };

/** One press, its moves and its end. The pointer is kept until it is let go, outside the window too; and a move with no button down ends it (E54). */
export function drag(e: PointerEvent, el: HTMLElement, move: (dx: number, dy: number) => void, end: () => void) {
  const from = { x: e.clientX, y: e.clientY };
  el.setPointerCapture(e.pointerId);
  const on = (m: PointerEvent) => (m.buttons ? move(m.clientX - from.x, m.clientY - from.y) : stop());
  const stop = () => { el.removeEventListener("pointermove", on); el.removeEventListener("lostpointercapture", stop); if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId); end(); };
  el.addEventListener("pointermove", on);
  el.addEventListener("lostpointercapture", stop);
}

export function Pane({ s, id, name, label = name, sum, onClose, children }: { s: Screen; id: PaneId; name: string; label?: string; sum?: ComponentChildren; onClose: () => void; children: ComponentChildren }) {
  const { kept, set, held } = s;
  const paneAt = (at: EventTarget | null) => (at as HTMLElement).closest<HTMLElement>("[data-pane]")!;
  const put = (el: HTMLElement, p: Place) => { el.style.left = `${p.x}px`; el.style.top = `${p.y}px`; };
  const move = (e: PointerEvent) => {
    if (e.button !== 0 || ((e.target as HTMLElement).closest("button") && !(e.target as HTMLElement).closest(".grip"))) return;
    const el = paneAt(e.target), root = el.parentElement!, from = { x: el.offsetLeft, y: el.offsetTop };
    drag(e, el, (dx, dy) => {
      if (!held.current && Math.hypot(dx, dy) < FAR) return;
      held.current = { id, place: inside(root, el, { x: from.x + dx, y: from.y + dy }) };
      put(el, held.current.place);
    }, () => { const to = held.current; held.current = null; if (to) set({ at: { ...kept.at, [id]: to.place } }); });
  };
  const nudge = (e: KeyboardEvent) => {
    const by = ARROWS[e.key], el = paneAt(e.target);
    if (!by) return;
    e.preventDefault(); e.stopPropagation();
    set({ at: { ...kept.at, [id]: inside(el.parentElement!, el, { x: el.offsetLeft + by[0], y: el.offsetTop + by[1] }) } });
  };
  /** The window on the right takes the width its left edge is dragged to; its right edge stays where it is. */
  const widen = (el: HTMLElement, right: number, w: number) => {
    const root = el.parentElement!, wide = Math.round(Math.max(px(root, "--narrow"), Math.min(px(root, "--wide"), root.clientWidth - 2 * px(root, "--m"), w)));
    el.style.width = `${wide}px`;
    const place = { x: right - wide, y: el.offsetTop };
    put(el, place);
    return { wide, ...(kept.at[id] ? { at: { ...kept.at, [id]: place } } : {}) };
  };
  const pull = (e: PointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const el = paneAt(e.target), w = el.offsetWidth, right = el.offsetLeft + w;
    let to: ReturnType<typeof widen> | null = null;
    drag(e, el, (dx) => { to = widen(el, right, w - dx); }, () => { if (to) set(to); });
  };
  const step = (e: KeyboardEvent) => {
    const by = ARROWS[e.key]?.[0], el = paneAt(e.target);
    if (!by) return;
    e.preventDefault(); e.stopPropagation();
    set(widen(el, el.offsetLeft + el.offsetWidth, el.offsetWidth - by));
  };
  return (
    <aside class="ui pane" data-pane={id} aria-label={label} style={id === "panel" && kept.wide ? { width: `${kept.wide}px` } : { width: "" }}>
      {id === "panel" && <div class="edge" role="separator" aria-orientation="vertical" aria-label="Width of the window" tabIndex={0} onPointerDown={pull} onKeyDown={step} />}
      <div class="head" onPointerDown={move}>
        <button class="grip" aria-label={`Move ${name}. Use the arrow keys.`} onKeyDown={nudge}><Icon name="grip" /></button>
        <h2>{name}</h2>{sum}
        <button class="x" aria-label={`Close ${name}`} onClick={onClose}><Icon name="close" /></button>
      </div>
      {children}
    </aside>
  );
}
