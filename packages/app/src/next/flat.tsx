// The flat of the bent part that is picked (step S4, piece B6), and the small cards of the timeline: a flange, a bought part, a
// part moved by hand. The flat is the very one the laser file is made from (flat-words.ts). One that is old, still being built
// or not to be had is never drawn: words stand there instead.
import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { DrawnStep } from "@gerarden-cad/core/drawn";
import { needs } from "@gerarden-cad/core/words/tools";
import { HELD } from "../editing.ts";
import { bendNames, bendWords, flatOf, flatPath, flatSize } from "../flat-words.ts";
import type { Ctx } from "../state.tsx";
import { CHANGED, flangeFacts, movedPart, noFile, WAITS_FILE } from "../timeline-words.ts";
import { edit } from "./draw.tsx";
import { waiting } from "./lists.tsx";
import { failsOf } from "./part.tsx";
import { useMedia, type Screen } from "./screen.ts";

const NARROW = "(max-width: 900px)"; // CAD: under this the window on the right leaves the 3D view no room beside it
const steps = (c: Ctx) => c.drawn as DrawnStep[];
type Flange = Extract<DrawnStep, { kind: "flange" }>;

/** The flat of what is picked. A flange on the timeline stands for the plate it bends. */
function flatNow(c: Ctx, s: Screen) {
  const on = steps(c).find((d) => d.name === s.step), plate = on?.kind === "flange" ? c.model?.parts.find((p) => p.where === on.plate) : undefined;
  return flatOf(plate ? { ...c, selected: plate.id } : c);
}
/** Why no flat is drawn. */
function whyNone(c: Ctx, { folded, target, part }: ReturnType<typeof flatOf>): string {
  if (c.outdated) return `${CHANGED}, then look at its flat pattern.`;
  const bends = steps(c).filter((d): d is Flange => d.kind === "flange");
  if (!bends.length) return "Nothing in this design is bent, so there is no flat pattern.";
  if (c.workerErr) return "No flat pattern: the builder has stopped, so nobody knows what it would be now.";
  if (c.buildError || c.refused) return `No flat pattern: the design is not possible as it is. ${c.buildError || c.refused}`;
  if (waiting(c)) return "The flat pattern is being built.";
  if (!target && (folded?.length ?? 0) > 1) return "Pick a bent part first: in the view, in the parts list, or its flange on the timeline.";
  const name = part?.where ?? c.solids.find((p) => p.id === target)?.name;
  const mine = target ? bends.filter((d) => d.plate === name) : bends;
  if (!mine.length) return `${name ?? "This part"} is not bent, so it has no flat pattern. Pick a bent part.`;
  const one = mine[0]!, i = steps(c).indexOf(one), st = c.currentSteps?.[i], who = target ? name : one.plate;
  if (c.rolled !== undefined && i >= c.rolled) return `${who} has no flat pattern here: the timeline is rolled back to before ${one.name}.`;
  if (mine.every((d) => d.off)) return `${who} has no flat pattern: ${one.name} is turned off.`;
  if (st && st.state !== "built") return `${who} has no flat pattern: ${one.name} is not built${st.why ? `: ${st.why}` : "."}`;
  return `${who} has no flat pattern: its folded shape could not be built. ${c.modelled.error}`;
}

export function Flat({ c, s }: { c: Ctx; s: Screen }) {
  const narrow = useMedia(NARROW), [away, setAway] = useState(false), [at, setAt] = useState(-1), now = flatNow(c, s), { part, sheet } = now;
  const side = narrow && <div class="switch" role="group" aria-label="Folded or flat" data-folded={away || undefined}>{([["Folded", true], ["Flat", false]] as const).map(([word, to]) => <button aria-pressed={away === to} onClick={() => setAway(to)}>{word}</button>)}</div>;
  if (narrow && away) return side;
  if (c.outdated || !sheet || !part) return <>{side}<p role="status">{whyNone(c, now)}</p></>;
  const { flat } = sheet, size = flatSize(flat), names = bendNames(flat, part.where, steps(c), c.currentSteps), lit = at >= 0 && at < names.length ? at : names.indexOf(s.step ?? "");
  const fails = failsOf(c, part.id);
  const over = (i: number) => ({ onPointerEnter: () => setAt(i), onPointerLeave: () => setAt(-1) });
  const pick = (i: number) => { if (steps(c).some((d) => d.name === names[i])) s.pick({ step: names[i]! }); };
  return <>{side}
    <div class="flat">
      <h3>{part.where}</h3><p class="mono size">{size}</p>
      {fails.length > 0 && <p class="warn">Do not cut it yet. This part fails: {fails.join("; ")}.</p>}
      {(c.preview || c.plateEd) && <p class="back">This is the flat without the change that is still open.</p>}
      <svg viewBox={`0 ${-flat.h} ${flat.w} ${flat.h}`} role="img" aria-label={`Flat pattern of ${part.where}, ${size}`}>
        <g transform="scale(1 -1)">
          <path d={flatPath(flat)} fill-rule="evenodd" vector-effect="non-scaling-stroke" />
          {flat.bends.map(({ edge, a, b, way }, i) => <g key={edge} class={`${way}${i === lit ? " lit" : ""}`} {...over(i)} onClick={() => pick(i)}>
            {["hit", "bend"].map((what) => <line class={what} data-bend={what === "bend" ? edge : undefined} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} vector-effect="non-scaling-stroke" />)}</g>)}
        </g>
      </svg>
      <ul class="bends" aria-label="Bend lines">{flat.bends.map((bend, i) => <li key={bend.edge}><button class={i === lit ? "lit" : ""} aria-pressed={names[i] === s.step} {...over(i)} onFocus={() => setAt(i)} onBlur={() => setAt(-1)} onClick={() => pick(i)}>
        <svg class={bend.way} viewBox="0 0 34 8" aria-hidden="true"><line class="bend" x1="1" y1="4" x2="33" y2="4" /></svg><b>{names[i]}</b><span class="mono">{bendWords(bend)}</span></button></li>)}</ul>
      <p class="fine">{sheet.bendNote}</p>
      {!c.shopFrom && <p class="fine">Not saved yet. The laser file is made from a saved version.</p>}
    </div></>;
}

/** Over the timeline. Its first button has the keyboard, and what had it before gets it back. Esc closes it (frame.tsx). */
function Card({ c, s, name, children }: { c: Ctx; s: Screen; name: string; children: ComponentChildren }) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!, root = el.parentElement!, back = document.activeElement as HTMLElement | null;
    el.querySelector<HTMLElement>("button:not(.x)")!.focus({ preventScroll: true });
    return () => { root.style.removeProperty("--card"); if (back?.isConnected && (document.activeElement === document.body || el.contains(document.activeElement))) back.focus({ preventScroll: true }); };
  }, []);
  // The line of words stands over the card, however high that is.
  useLayoutEffect(() => { const el = ref.current!; el.parentElement!.style.setProperty("--card", `${el.offsetHeight}px`); });
  return <section class="ui stepcard" role="dialog" aria-label={name} ref={ref}><h2>{name}</h2>{c.outdated && <p class="warn">{CHANGED}.</p>}{children}<div class="btns"><button onClick={() => s.setPop(null)}>Close</button></div></section>;
}

function FlangeCard({ c, s, d }: { c: Ctx; s: Screen; d: Flange }) {
  const built = c.currentSteps?.[steps(c).indexOf(d)], { bend, status } = flangeFacts(c, d, built?.state === "built" && !c.outdated), was = useRef("");
  if (bend) was.current = "";
  const held = c.saving ? needs.saving : c.outdated ? `${CHANGED}.` : c.drawHeld ? HELD : built?.state === "built" ? "" : built ? `It is not built, so it cannot be turned round${built.why ? `: ${built.why}` : "."}` : c.workerErr || c.refused || "It is being built.";
  return <Card c={c} s={s} name={d.name}>
    <p>{c.outdated ? `Bends ${d.plate}.` : bend ? <>Bends {d.plate} <b class="mono">{bendWords(bend)}</b>. {status}</> : `Bends ${d.plate}. ${held}`}</p>
    <div class="btns">
      <button class="go" aria-disabled={!!held || undefined} title={held || undefined} onClick={() => (held ? s.say(held) : c.reverseFlange(d))}>Bend it the other way</button>
      <button onClick={() => { s.setPop(null); edit(c, s, d.plate); }}>Change its plate</button>
    </div>
  </Card>;
}

/** What s.pop says is open: "step" is the picked one, "move 0" the first part moved by hand. One whose step is gone or let go of closes. */
export function Cards({ c, s }: { c: Ctx; s: Screen }) {
  const d = s.pop === "step" ? steps(c).find((x) => x.name === s.step) : undefined, move = s.pop?.startsWith("move ") ? c.design.overrides?.[Number(s.pop.slice("move ".length))] : undefined;
  const gone = (s.pop === "step" && d?.kind !== "flange" && d?.kind !== "bought") || (!!s.pop?.startsWith("move ") && !move);
  useEffect(() => { if (gone) s.setPop(null); }, [gone]);
  if (d?.kind === "flange") return <FlangeCard key={d.name} c={c} s={s} d={d} />;
  if (d?.kind === "bought") { const why = noFile(c.modelled.committed, d); return <Card key={d.name} c={c} s={s} name={d.name}><p>Bought, from the file <b>{d.file.name}</b>.</p>{why && <p class="warn">It is {WAITS_FILE}. {why}</p>}</Card>; }
  if (move) return <Card key={s.pop} c={c} s={s} name={`${move.part}, moved by hand`}><p>{movedPart(c, move.part)?.name ?? "This part"} does not stand where the template puts it. Why: {move.why}</p></Card>;
  return null;
}
