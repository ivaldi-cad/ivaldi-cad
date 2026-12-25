// The parts list (step S3): the design's real parts. A part made by hand has a line of its own; the many parts of a
// template share a line for each assembly, which opens to show them. The eye hides them in the view, never in the weight.
import { countSolids, weightText } from "@gerarden-cad/core/solids";
import { partCount, totalCovers } from "../part-facts.ts";
import type { Ctx } from "../state.tsx";
import { builtIn } from "../view-words.ts";
import { Icon } from "./icons.tsx";
import { behind } from "./lists.tsx";
import { Pane } from "./panes.tsx";
import { useInSight } from "./part.tsx";
import type { Screen } from "./screen.ts";
import { showOnly } from "./views.tsx";

const byHand = (p: Ctx["solids"][number]) => !("role" in p) || p.role.startsWith("drawn.");

export function Tree({ c, s }: { c: Ctx; s: Screen }) {
  const { solids, hidden, selected, opened } = c, ref = useInSight<HTMLUListElement>(c), covers = totalCovers(c.model?.parts ?? [], c.cut?.solids);
  const row = (key: string, name: string, ids: string[], press: () => void, open?: boolean) => {
    const shown = ids.some((id) => !hidden.has(id)), on = open === undefined && ids.includes(selected ?? "");
    return (
      <div class={`row${on ? " on" : ""}`} key={key}>
        <button class="pick" aria-pressed={open === undefined ? on : undefined} aria-expanded={open} onClick={press}
          onMouseEnter={() => c.hover(ids)} onMouseLeave={() => c.hover([])} onFocus={() => c.hover(ids)} onBlur={() => c.hover([])}
          onContextMenu={(e) => { e.preventDefault(); if (open === undefined) c.setMenu({ id: ids[0]!, x: e.clientX, y: e.clientY }); }}
          onKeyDown={(e) => { if (open === undefined && (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey))) { e.preventDefault(); c.menuAt(ids[0]!, e.currentTarget); } }}>
          <Icon name={/^(tube|member|leg|rail)/i.test(name) ? "member" : "part"} /><span>{name}</span><em class="mono">{ids.length}</em>
        </button>
        {open !== undefined && c.assemblies.length > 1 && <button class="eye" aria-pressed={c.only === key} aria-label={`Show only ${name}`} title={c.only === key ? "Show all" : `Show only ${name}`} onClick={() => showOnly(c, s, c.only === key ? "" : key)}><Icon name="xray" /></button>}
        <button class="eye" aria-pressed={shown} aria-label={`Show ${name}`} title={shown ? `Hide ${name}` : `Show ${name}`} onClick={() => c.setHidden(c.toggle(hidden, ids, shown))}><Icon name={shown ? "eye" : "hide"} /></button>
      </div>);
  };
  const part = (p: Ctx["solids"][number]) => row(p.id, "where" in p && byHand(p) ? p.where : p.name, [p.id], () => { s.pick({}); c.setSelected(p.id); });
  const groups = [...new Set(solids.filter((p) => !byHand(p)).map((p) => p.assembly))];
  return (
    <Pane s={s} id="tree" name="Parts" onClose={() => s.set({ tree: false })} sum={c.cut && solids.length > 0 && <span class="sum" aria-busy={behind(c)} title={`${weightText(c.cut.weightLb, c.cut.solids)}${covers}. A hidden part is still counted and weighed.`}>{(c.cut.solids ?? []).some((p) => p.weightLb === null) ? "not all weighed" : <><span class="mono">{weightText(c.cut.weightLb)}</span> total</>}</span>}>
      {c.model && solids.length > 0 && <p class="fine counted" aria-busy={behind(c)}>{partCount(c.model.parts.length + countSolids(c.solidRows), c.hiddenCount)}</p>}
      {c.model && solids.length > 0 && <p class="fine counted" aria-busy={behind(c)}>{builtIn(c.model.ms)}</p>}
      {covers && !(c.cut?.solids ?? []).some((p) => p.weightLb === null) && <p class="fine counted" aria-busy={behind(c)}>The weight is {covers.slice(2)}</p>}
      {solids.length ? <ul class="scroll counted" ref={ref} aria-busy={behind(c)}>
        {solids.filter(byHand).map((p) => <li>{part(p)}</li>)}
        {groups.map((a) => {
          const of = solids.filter((p) => !byHand(p) && p.assembly === a), open = opened.has(a);
          return <li>{row(a, a, of.map((p) => p.id), () => c.setOpened(c.toggle(opened, [a], !open)), open)}{open && <ul>{of.map((p) => <li>{part(p)}</li>)}</ul>}</li>;
        })}
      </ul> : <p class="fine">{c.model ? "None yet. A closed sketch, pulled up, makes the first one." : "Opening the design."}</p>}
    </Pane>
  );
}
