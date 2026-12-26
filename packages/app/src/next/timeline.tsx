// The timeline (step S3): every step of the design in order, by name and size, along the bottom of the view. The blue marker
// shows how far the design is built: drag it, or step it with the arrow keys, to see the piece as it stood then.
import { isFromSketch, type DrawnStep } from "@gerarden-cad/core/drawn";
import { shownName } from "@gerarden-cad/core/catalogue";
import { drawnInches } from "../boxes.tsx";
import { bendWords } from "../flat-words.ts";
import { isReplayStep, solidResult } from "../solids/solids.tsx";
import type { Ctx } from "../state.tsx";
import { CHANGED, flangeFacts, movedName, movedPart, noFile, openVersion, WAITS_FILE } from "../timeline-words.ts";
import { says } from "./bar.tsx";
import { edit, finish, leave, madeOf, nameOf, oneHole, rollTo, stop, thickOf } from "./draw.tsx";
import { Icon, type IconName } from "./icons.tsx";
import { waiting } from "./lists.tsx";
import { drag } from "./panes.tsx";
import { halfDrawn, type Screen } from "./screen.ts";
import { sketchWords } from "./shapes.ts";
import { showSize } from "./size.ts";
import { pressTool, tool } from "./tools.tsx";

const ICONS: Partial<Record<DrawnStep["kind"], IconName>> = { sketch: "plane", plate: "plate", member: "member", extrude: "extrude", revolve: "revolve", hole: "hole", fillet: "fillet", chamfer: "chamfer", shell: "shell", combine: "combine", flange: "bend" };

/** A step's size, as short as it can be said. */
export function stepSize(c: Ctx, d: DrawnStep): string {
  if (d.kind === "plate") return isFromSketch(d) ? d.sketch : `${drawnInches(d.w)} x ${drawnInches(d.h)}`;
  if (d.kind === "member") return d.stock;
  if (d.kind === "extrude") return `${thickOf(c, d)} ${d.op === "cut" ? "deep" : "thick"}`;
  if (d.kind === "hole") { const h = oneHole(c, d), i = h?.k.items[h.item]; return i && "circle" in i ? `${showSize(i.d)} at ${h!.k.points[h!.at]!.map(showSize).join(", ")}` : d.depth === "through" ? "through" : `${drawnInches(d.depth)} deep`; }
  if (d.kind === "fillet") return drawnInches(d.r);
  if (d.kind === "chamfer") return drawnInches(d.d);
  if (d.kind === "shell") return drawnInches(d.thickness);
  if (d.kind === "sketch") return sketchWords(d);
  if (d.kind === "bought") return d.file.name;
  return d.kind === "combine" ? d.op : "";
}

/**
 * What became of each step, asked as the old screen's timeline asks it: a solid is only built once the modeller has said so, and no
 * step is built, broken or waiting by the piece as it was: until the new one is in, it is pending. A refused change leaves the last good piece, and its marks.
 */
function statesOf(c: Ctx): { state: string; why: string; later: boolean }[] {
  const rows = c.drawn as DrawnStep[], { committed, unverified } = c.modelled, open = waiting(c) && !c.workerErr ? "pending" : "unknown", was = c.refused && !c.building ? c.model?.steps : undefined;
  const built = (c.rolled === undefined ? rows : rows.slice(0, c.rolled)).filter((_, i) => c.currentSteps?.[i]?.state === "built");
  return rows.map((d, i) => {
    const later = c.rolled !== undefined && i >= c.rolled;
    if (c.outdated) return { state: "unknown", why: `${CHANGED}.`, later }; // the file says something else by now
    const solid = isReplayStep(d), st = c.currentSteps?.[i] ?? (solid ? undefined : was?.find((x) => x.name === d.name));
    if (d.off || later) return { state: solid && !d.off ? "built" : "off", why: "", later };
    if (st && (!solid || st.state !== "built")) return { state: st.state, why: st.why ?? "", later };
    const lost = committed?.error || unverified;
    if (!solid || (!st && !lost)) return { state: open, why: "", later };
    const got = committed ? solidResult(built, committed.parts, d) : undefined;
    const state = lost ? "unknown" : got ? ({ ok: "built", broken: "broken", skipped: "waits" } as Record<string, string>)[got.status] ?? "unknown" : committed ? "unknown" : "pending";
    return { state, why: got?.message ?? committed?.error ?? "", later };
  });
}
const SAYS: Record<string, string> = { broken: "\u2717 broken", off: "off", waits: "waits", unknown: "not confirmed" };

/** Before a shape half drawn is let go of. */
const mayDrop = (s: Screen) => !halfDrawn(s.live) || window.confirm("Leave without keeping it? The half drawn shape is not in the design yet; it will be lost.");

export function Timeline({ c, s }: { c: Ctx; s: Screen }) {
  const steps = c.drawn as DrawnStep[], template = c.template && c.template !== "blank@1" ? shownName(c.template, c.params) : null, states = statesOf(c), at = c.rolled ?? steps.length;
  const hand = c.preview?.name ?? (s.doing?.kind === "sketch" ? s.doing.name : s.step), made = c.selected && !s.step ? nameOf(c, c.selected) : null;
  // The step being made stands lit where it will go, before it is one of the design's.
  const making = c.preview && !steps.some((d) => d.name === c.preview!.name) ? c.preview : null, goes = making ? madeOf(c, making as never).next.findIndex((d) => d.name === making.name) : -1;
  const coming = making && <span key="coming" class="step on" data-making={making.name}><Icon name={ICONS[making.kind] ?? "part"} /><b>{making.name}</b><span class="mono">{stepSize(c, making)}</span></span>;
  const press = (d: DrawnStep, then?: () => void) => mayDrop(s) && leave(c, s, (c, s) => {
    finish(c, s); stop(c, s);
    const part = "into" in d && d.into ? d.into : d.name;
    c.setSelected(c.solids.find((p) => nameOf(c, p.id) === part)?.id ?? null);
    s.pick({ step: d.name });
    then?.();
  });
  const pressMoved = (part: string, i: number) => mayDrop(s) && leave(c, s, (c, s) => {
    finish(c, s); stop(c, s);
    c.setSelected(movedPart(c, part)?.id ?? null);
    s.pick({}); s.setPop(`move ${i}`);
  });
  const menu = (d: DrawnStep, x: number, y: number) => press(d, () => s.setMenu({ step: d.name, x, y }));
  const roll = (e: PointerEvent) => {
    if (e.button) return;
    e.preventDefault();
    const el = e.currentTarget as HTMLElement, marks = [...el.closest(".track")!.querySelectorAll<HTMLElement>("[data-step]")].map((b) => { const r = b.getBoundingClientRect(); return (r.left + r.right) / 2; });
    let to = at;
    drag(e, el, (dx) => { el.style.transform = `translateX(${dx}px)`; to = marks.filter((x) => x < e.clientX + dx).length; }, () => { el.style.transform = ""; if (to !== at && mayDrop(s)) rollTo(c, s, to); });
  };
  const step = (e: KeyboardEvent) => {
    const to = ({ ArrowLeft: at - 1, ArrowRight: at + 1, Home: 1, End: steps.length } as Record<string, number>)[e.key];
    if (to === undefined) return;
    e.preventDefault(); e.stopPropagation();
    if (mayDrop(s)) rollTo(c, s, to);
  };
  const marker = steps.length > 0 && <span key="marker" class="marker" role="slider" tabIndex={0} aria-label="Built up to here" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={at} aria-valuetext={at === steps.length ? "Every step" : `After ${steps[at - 1]!.name}`}
    title="Drag it back to see the piece as it stood then" onPointerDown={roll} onKeyDown={step} />;
  return (
    <footer class="ui rule" aria-label="Timeline">
      <b>Timeline</b>
      <div class="track">
        {template && <span class="step" key="template"><Icon name="library" /><b>{template}</b><span class="mono">template</span></span>}
        {(c.design.overrides ?? []).map((o, i) => <button key={movedName(i)} class="step" data-moved={i} title={o.why} aria-expanded={s.pop === `move ${i}`} onClick={() => pressMoved(o.part, i)}><Icon name="move" /><b>{movedName(i)}</b><span class="mono">{o.part}</span></button>)}
        {steps.flatMap((d, i) => {
          const { state, why, later } = states[i]!, { bend, status } = flangeFacts(c, d, c.currentSteps?.[i]?.state === "built" && !c.outdated), waits = noFile(c.modelled.committed, d);
          return [i === goes && coming, i === at && marker, <button key={d.name} class={`step ${state}${later ? " later" : ""}${hand === d.name ? " on" : made === d.name ? " made" : ""}`} data-step={d.name} data-state={state} aria-pressed={hand === d.name} title={why || waits || (bend && status) || undefined} aria-busy={state === "pending" || undefined}
            onClick={() => press(d)} onDblClick={() => mayDrop(s) && edit(c, s, d.name)} onContextMenu={(e) => { e.preventDefault(); menu(d, e.clientX, e.clientY); }}
            onKeyDown={(e) => { if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) { e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); menu(d, r.left, r.top); } }}>
            <Icon name={ICONS[d.kind] ?? "part"} /><b>{d.name}</b><span class="mono">{(waits && WAITS_FILE) || (bend && !later && bendWords(bend)) || (SAYS[state] ?? (hand === d.name && s.doing?.kind === "sketch" && s.doing.shape ? "drawing" : stepSize(c, d)))}</span></button>];
        })}
        {goes === steps.length && coming}{at === steps.length && marker}
        {!template && !steps.length && <span class="void">Each step you make lands here, by name and size.</span>}
      </div>
      {c.versions.length > 1 && <div class="versions" role="group" aria-label="Versions">{c.versions.map((v) => <button class="step" aria-current={v.i === c.pick ? "true" : undefined} title={v.i === c.pick ? c.outdated ? `${CHANGED}.` : "This one is open" : `Open ${c.designs[v.i]!.name}`} onClick={() => openVersion(c, v.i)}>{v.version}{v.i === c.pick && c.outdated && <span class="mono">file changed</span>}</button>)}</div>}
      {c.changes > 0 && <button class="step unsaved" title="Shows what is not saved yet" onClick={() => { if (s.page !== "changed") pressTool(tool("changed"), c, s); }}><Icon name="edit" />{c.changes} not saved</button>}
      <button class="prompt" data-tool="typed" title={says(tool("typed"))} onClick={() => pressTool(tool("typed"), c, s)}>Type a command <small>later</small></button>
    </footer>
  );
}
