// Small menus (step S3): from a button of the bar, or where the right button was pressed. Arrow keys move, Enter picks,
// Esc or a click elsewhere closes and gives the keyboard back to where it was.
import { useLayoutEffect, useRef } from "preact/hooks";
import type { Ctx } from "../state.tsx";
import { MORE } from "./bar.tsx";
import { LOOKS, TABS, type Look } from "./keep.ts";
import { px } from "./layout.ts";
import type { Screen } from "./screen.ts";
import { rollTo } from "./draw.tsx";
import { BAR, mark, pressTool, tool } from "./tools.tsx";
import { showPart } from "./tools-read.tsx";
import { showOnly } from "./views.tsx";

/** checked: shown with a tick (a choice of one is a radio); null is a line between items. */
export interface Item { label: string; more?: string; checked?: boolean; radio?: boolean; run: () => void }

export function Menu({ title, items, under, at, onClose }: { title: string; items: (Item | null)[]; under?: string; at?: { x: number; y: number }; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!, root = el.parentElement!, back = document.activeElement as HTMLElement | null, m = px(root, "--gap");
    const button = under ? root.querySelector<HTMLElement>(`[data-tool="${under}"]`) : null, b = button?.getBoundingClientRect();
    const x = b ? b.left : at?.x ?? m, y = b ? b.bottom + m : at?.y ?? m;
    el.style.left = `${Math.max(m, Math.min(root.clientWidth - el.offsetWidth - m, x))}px`;
    el.style.top = `${Math.max(m, Math.min(root.clientHeight - el.offsetHeight - m, y))}px`;
    (el.querySelector<HTMLElement>('[aria-checked="true"]') ?? el.querySelector("button"))?.focus({ preventScroll: true });
    // The button that opened it closes it by its own click, so a press there is not "elsewhere".
    const away = (e: Event) => { if (!el.contains(e.target as Node) && !button?.contains(e.target as Node)) onClose(); };
    document.addEventListener("pointerdown", away, true);
    return () => { document.removeEventListener("pointerdown", away, true); if (back?.isConnected) back.focus({ preventScroll: true }); };
  }, []);
  const key = (e: KeyboardEvent) => {
    const all = [...ref.current!.querySelectorAll("button")], i = all.indexOf(e.target as HTMLButtonElement), n = all.length;
    const to = ({ ArrowDown: (i + 1) % n, ArrowUp: (i + n - 1) % n, Home: 0, End: n - 1 } as Record<string, number>)[e.key];
    if (to !== undefined) all[to]!.focus();
    else if (e.key === "Escape" || e.key === "Tab") onClose();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  return (
    <div class="ui menu" role="menu" aria-label={title} ref={ref} onKeyDown={key}>
      <div class="top" aria-hidden="true">{title}</div>
      {items.map((it) => it === null ? <hr /> : (
        <button role={it.checked === undefined ? "menuitem" : it.radio ? "menuitemradio" : "menuitemcheckbox"} aria-checked={it.checked} onClick={() => { onClose(); it.run(); }}>
          <i class="tickmark" aria-hidden="true">{it.checked ? "\u2713" : ""}</i><span>{it.label}{it.more && <small>{it.more}</small>}</span>
        </button>))}
    </div>
  );
}

/** The menus of the bar, by the button they open from. */
export function BarMenu({ c, s }: { c: Ctx; s: Screen }) {
  const { kept, set } = s, close = () => s.setPop(null);
  if (s.pop === "look") return <Menu key="look" title="Light or dark" under="look" onClose={close} items={(Object.keys(LOOKS) as Look[]).map((k) => ({ label: LOOKS[k], more: k === "auto" ? `It is ${s.dark ? "dark" : "light"} now` : undefined, checked: kept.look === k, radio: true, run: () => set({ look: k }) }))} />;
  if (s.pop === "more") return <Menu key="more" title="Tools for" under="more" onClose={close} items={MORE.map((r) => ({ label: r, more: BAR[r].flat().every((id) => id === "plane" || id === "extrude" || mark(tool(id)) === "later") ? "Comes later" : undefined, checked: kept.row === r, radio: true, run: () => set({ row: r }) }))} />;
  if (s.pop === "only") {
    const nx = document.querySelector<HTMLElement>(".nx")!, gap = px(nx, "--gap");
    return <Menu key="only" title="Show one group" under="xray" at={{ x: px(nx, "--left") + gap, y: px(nx, "--top") }} onClose={close} items={c.assemblies.map((a) => ({ label: a, checked: false, radio: true, run: () => showOnly(c, s, a) }))} />;
  }
  if (s.pop === "panes") return <Menu key="panes" title="Panels" under="panes" onClose={close} items={[
    { label: "Parts list", checked: kept.tree, run: () => set({ tree: !kept.tree }) },
    ...(s.roomy ? [{ label: "Shop rules, short", checked: kept.glance, run: () => set({ glance: !kept.glance }) }] : []),
    ...(Object.keys(TABS) as (keyof typeof TABS)[]).filter((k) => k !== "parts").map((k) => ({ label: TABS[k], checked: s.page === k, run: () => s.toggle(k) })),
    null,
    { label: "Help", checked: kept.help, run: () => set({ help: !kept.help }) },
    null,
    { label: "Put panels back", run: s.putBack },
    { label: "Fold the top bar", checked: kept.folded, run: () => set({ folded: !kept.folded }) },
    { label: "Old screen", more: "With the design as it is", run: () => s.go("old") },
  ]} />;
  // A step of the timeline, by the right button or the small toolbar.
  const d = s.menu && c.drawn.find((x) => x.name === s.menu!.step), i = d ? c.drawn.indexOf(d) : -1, does = (id: string) => () => pressTool(tool(id), c, s);
  if (d && s.menu) return <Menu key={`step ${d.name}`} title={d.name} at={s.menu} onClose={() => s.setMenu(null)} items={[
    { label: "Edit", run: does("edit") },
    { label: "Rename", more: "Comes later", run: () => s.say("Rename comes later. A step keeps the name it was made with.") },
    { label: d.off ? "Turn on" : "Turn off", run: does("off") },
    { label: "Delete", run: does("del") },
    null,
    { label: "Move earlier", run: () => c.changeStep(d, "earlier") },
    { label: "Move later", run: () => c.changeStep(d, "later") },
    null,
    c.rolled === i + 1 ? { label: "Roll to the end", run: () => rollTo(c, s, c.drawn.length) } : { label: "Roll to here", run: () => rollTo(c, s, i + 1) },
  ]} />;
  // A part, by the right button in the view or the parts list.
  const m = c.menu, p = m && c.solids.find((x) => x.id === m.id);
  if (!p || !m) return null;
  return <Menu key={`part ${p.id}`} title={p.name} at={m} onClose={() => c.setMenu(null)} items={[
    { label: "What is it", run: () => { c.setSelected(p.id); s.setJob(false); showPart(c, s); } },
    { label: "Show in the cut list", run: () => { c.setSelected(p.id); if (s.page !== "cut") s.toggle("cut"); } },
    { label: "Hide it", run: () => c.setHidden(c.toggle(c.hidden, [p.id], true)) },
    ...(c.assemblies.length > 1 ? [{ label: "Show only its group", more: p.assembly, run: () => showOnly(c, s, p.assembly) }] : []),
    { label: "Show everything", run: () => { c.setOnly(""); c.setHidden(new Set()); } },
  ]} />;
}
