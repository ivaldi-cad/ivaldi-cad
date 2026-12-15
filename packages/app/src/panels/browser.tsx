import { type Design } from "@gerarden-cad/core/design";
import { Eye } from "../panels/chrome.tsx";
import type { Ctx } from "../state.tsx";

export function Browser({ c }: { c: Ctx }) {
  const { assemblies, design, hidden, hover, menuAt, model, opened, selected, setHidden, setMenu, setOpened, setSelected, setTab, solids, toggle } = c;
  return (
        <nav class="browser" aria-label="Browser">
          <div class="head">Browser</div>
          {model && <ul role="tree" aria-label="Parts tree">
            <li role="treeitem" aria-expanded="true">
              <div class="row root"><span class="name">{design.item ?? "Design"} {design.version ?? ""}</span></div>
              <ul role="group">
                {assemblies.map((a) => {
                  const ids = solids.filter((p) => p.assembly === a).map((p) => p.id);
                  const open = opened.has(a), shown = ids.some((id) => !hidden.has(id));
                  return (
                    <li role="treeitem" class="assembly" aria-expanded={open}>
                      <div class="row">
                        <button class="caret" aria-label={`${open ? "Close" : "Open"} ${a}`} onClick={() => setOpened(toggle(opened, [a], !open))}>{open ? "\u25BE" : "\u25B8"}</button>
                        <button class={`eye${shown ? "" : " off"}`} aria-label={`Visible: ${a}`} aria-pressed={shown} title={shown ? `Hide ${a} in the view` : `Bring ${a} back`}
                          onClick={() => setHidden(toggle(hidden, ids, shown))}><Eye open={shown} /></button>
                        <button class="name" onMouseEnter={() => hover(ids)} onMouseLeave={() => hover([])} onFocus={() => hover(ids)} onBlur={() => hover([])}
                          onClick={() => setOpened(toggle(opened, [a], !open))}>{a}</button>
                        <span class="count">{ids.length}</span>
                      </div>
                      {open && <ul role="group">{solids.filter((p) => p.assembly === a).map((p) => (
                        <li role="treeitem" class={`part${p.id === selected ? " sel" : ""}`}>
                          <div class="row">
                            <button class={`eye${hidden.has(p.id) ? " off" : ""}`} aria-label={`Visible: ${p.name}`} aria-pressed={!hidden.has(p.id)}
                              onClick={() => setHidden(toggle(hidden, [p.id], !hidden.has(p.id)))}><Eye open={!hidden.has(p.id)} /></button>
                            <button class="name" onMouseEnter={() => hover([p.id])} onMouseLeave={() => hover([])} onFocus={() => hover([p.id])} onBlur={() => hover([])}
                              onClick={() => { setSelected(p.id); setTab("part"); }} onContextMenu={(e) => { e.preventDefault(); setMenu({ id: p.id, x: e.clientX, y: e.clientY }); }}
                              onKeyDown={(e) => { if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) { e.preventDefault(); menuAt(p.id, e.currentTarget as HTMLElement); } }}>{p.name}</button>
                          </div>
                        </li>))}</ul>}
                    </li>
                  );
                })}
              </ul>
            </li>
          </ul>}
        </nav>
  );
}
