// UI step 4: a part's menu, opened by right-click on the part in the 3D view or the browser tree, or by the menu key or
// Shift+F10 on its name (as Windows does). The arrow keys move through it, Enter picks, Esc or a click elsewhere closes
// it and gives the keyboard back to where it was.
import { useLayoutEffect, useRef } from "preact/hooks";

export interface MenuItem { label: string; run: () => void }

export function PartMenu({ title, x, y, items, onClose }: { title: string; x: number; y: number; items: MenuItem[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLElement | null>(null);
  // As it opens, not after the next frame: on a busy PC that frame is late, and an Esc pressed before it went to the part
  // and left the menu open (found on Dave's PC, 13 Dec 2026).
  useLayoutEffect(() => {
    back.current = document.activeElement as HTMLElement | null;
    (ref.current?.querySelector("[role=menuitem]") as HTMLElement | null)?.focus();
    const away = (e: Event) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    document.addEventListener("pointerdown", away, true);
    return () => { document.removeEventListener("pointerdown", away, true); if (back.current?.isConnected) back.current.focus(); };
  }, []);
  const key = (e: KeyboardEvent) => {
    const all = [...(ref.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];
    const at = all.indexOf(document.activeElement as HTMLElement);
    const go = (i: number) => { e.preventDefault(); all[(i + all.length) % all.length]?.focus(); };
    if (e.key === "ArrowDown") go(at + 1);
    else if (e.key === "ArrowUp") go(at - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(all.length - 1);
    else if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); e.stopPropagation(); onClose(); }
    else return;
    e.stopPropagation();
  };
  // Kept inside the window: a menu opened near the right or bottom edge opens toward the middle.
  const left = Math.min(x, window.innerWidth - 230), top = Math.min(y, window.innerHeight - 40 - items.length * 30);
  return (
    <div class="menu" role="menu" aria-label={title} ref={ref} style={{ left: `${Math.max(4, left)}px`, top: `${Math.max(4, top)}px` }} onKeyDown={key}>
      <div class="menu-title" aria-hidden="true">{title}</div>
      {items.map((it) => <button role="menuitem" tabIndex={-1} onClick={() => { onClose(); it.run(); }}>{it.label}</button>)}
    </div>
  );
}
