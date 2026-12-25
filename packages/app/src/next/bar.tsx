// The top bar (step S3): the design and the workspaces in one row, the tools in the next. It folds to the first row.
import type { ComponentChildren } from "preact";
import type { Ctx } from "../state.tsx";
import { Icon, Mark } from "./icons.tsx";
import { ROWS } from "./keep.ts";
import { uncheckedNamed, useRuleTally, waiting } from "./lists.tsx";
import type { Screen } from "./screen.ts";
import { BAR, mark, pressTool, SPACES, tool, type Tool } from "./tools.tsx";

/** The kinds of tool always in sight; the rest open from More. */
export const MAIN = ["Sketch", "Solid", "Sheet metal"] as const;
export const isMain = (row: string) => (MAIN as readonly string[]).includes(row);

/** What a button is for, for the pointer that rests on it. The hover card of step K2 takes this place. */
export const says = (t: Tool, m = mark(t)) => `${t.name}${t.key ? ` (${t.key.split(" ")[0]})` : ""}. ${t.line}${m === "later" ? " Comes later." : m ? " Opens in the old screen." : ""}`;

function ToolButton({ id, c, s }: { id: string; c: Ctx; s: Screen }) {
  const t = tool(id), m = mark(t), on = t.on?.(c, s);
  return (
    <button class={`tool${on ? " on" : ""}${m ? ` ${m === "later" ? "soon" : "old"}` : ""}`} data-tool={id} aria-pressed={t.on && !!on} title={id === "rules" ? `${says(t)} ${uncheckedNamed(c)}`.trim() : says(t)} onClick={() => pressTool(t, c, s)}>
      {id === "rules" ? <RulesIcon c={c} icon={t.icon} /> : <Icon name={t.icon} />}
      <span>{t.short ?? t.name}</span>{m && <small>{m}</small>}
    </button>
  );
}

/** The icon of the shop rules with how they stand. */
function RulesIcon({ c, icon }: { c: Ctx; icon: Tool["icon"] }) {
  const tally = useRuleTally(c) ?? (c.solids.length ? null : { state: "", text: "\u25CB no rules" });
  return tally ? <span class="two"><Icon name={icon} /><span class={`st ${tally.state}`} aria-busy={waiting(c)}>{tally.text}</span></span> : <Icon name={icon} />;
}

/** A button at the top right: its icon over its word. One that is not here yet says so beside its icon. */
function End({ id, c, s, menu, children }: { id: string; c: Ctx; s: Screen; menu?: boolean; children?: ComponentChildren }) {
  const t = tool(id), later = mark(t) === "later", on = t.on?.(c, s);
  const why = t.held?.(c, s);
  return (
    <button disabled={!!why} aria-label={why ? `${t.name}. ${why}` : undefined} class={later ? "later8" : undefined} data-tool={id} title={why ?? says(t)} aria-haspopup={menu ? "menu" : undefined} aria-expanded={menu ? !!on : undefined} aria-pressed={!menu && t.on ? !!on : undefined} onClick={() => pressTool(t, c, s)}>
      {children ?? <><Icon name={t.icon} /><span class="lbl">{t.short ?? t.name}{later && <small>later</small>}</span></>}
    </button>
  );
}

export function Bar({ c, s }: { c: Ctx; s: Screen }) {
  const { kept, job } = s, sketch = s.doing?.kind === "sketch" ? s.doing : null, name = c.design.item ? `${c.design.item} ${c.firstSave ? "" : c.design.version ?? ""}`.trim() : "No design open";
  return (
    <header class="ui bar">
      <h1 class="sr">Ivaldi CAD</h1>
      <div class="title">
        <span class="logo"><Mark /></span>
        <button class="doc" data-tool="files" title="Open and save" aria-pressed={s.page === "files"} onClick={() => pressTool(tool("files"), c, s)}><b>{name}</b>{c.changes > 0 && <small>{c.changes} not saved</small>}</button>
        <nav class="ws" aria-label="Workspaces">
          <button aria-current="page">Design</button>
          {SPACES.map((w) => {
            const t = w.tool ? tool(w.tool) : undefined;
            return <button title={t?.line ?? w.line} onClick={() => (t ? pressTool(t, c, s) : s.say(`${w.name} comes later. ${w.line}`))}>{w.name}<small>{t ? mark(t) : "later"}</small></button>;
          })}
        </nav>
        <span class="gap" />
        <div class="switch" role="group" aria-label="View">
          <button aria-pressed={!job} onClick={() => s.setJob(false)}>Model</button>
          <button aria-pressed={job} data-tool="job" title={says(tool("job"))} onClick={() => { if (!job) pressTool(tool("job"), c, s); }}>Whole job</button>
        </div>
        <div class="ends">
          {["undo", "redo", "library", "find"].map((id) => <End id={id} c={c} s={s} />)}
          <End id="look" c={c} s={s} menu /><End id="panes" c={c} s={s} menu />
          {["ai", "help", "oldscreen"].map((id) => <End id={id} c={c} s={s} />)}
          <End id="fold" c={c} s={s}><Icon name={kept.folded ? "folddown" : "foldup"} /><span class="lbl">{kept.folded ? "Open" : "Fold"}</span></End>
        </div>
      </div>
      {!job && (!kept.folded || sketch) && <div class={sketch ? "tools drawing" : "tools"} role="toolbar" aria-label="Tools">
        <div class="groups" role="group" aria-label="Kinds of tool">
          {MAIN.map((g) => <button aria-pressed={kept.row === g} onClick={() => s.set({ row: g })}>{g}</button>)}
          <button data-tool="more" aria-haspopup="menu" aria-expanded={s.pop === "more"} aria-pressed={!isMain(kept.row)} onClick={() => s.setPop(s.pop === "more" ? null : "more")}>{isMain(kept.row) ? "More" : kept.row}<Icon name="down" /></button>
        </div>
        {BAR[kept.row].map((group) => <div class="grp">{group.filter((id) => !(sketch && id === "plane") && (s.roomy || id !== "section" || kept.row !== "Solid")).map((id) => <ToolButton id={id} c={c} s={s} />)}</div>)}
        {sketch && <><span class="gap" /><span class={sketch.dof === 0 ? "st pass" : "st loose"} role="status">{sketch.dof === 0 ? "Sizes set" : sketch.dof ? `${sketch.dof} size${sketch.dof === 1 ? "" : "s"} loose` : ""}</span><button class="go finish" data-tool="finish" onClick={() => pressTool(tool("finish"), c, s)}><Icon name="finish" />Finish sketch</button></>}
      </div>}
    </header>
  );
}

/** The kinds of tool that open from More. */
export const MORE = ROWS.filter((r) => !isMain(r));
