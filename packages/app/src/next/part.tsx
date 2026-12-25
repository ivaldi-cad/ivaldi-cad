// All about the part or the solid that is picked (step S4, piece B4): one card, under its line in the parts list and in the cut
// list. It is drawn from what is picked now, so it never speaks for what was picked before (E48).
import { useEffect, useRef, useState } from "preact/hooks";
import type { DrawnStep } from "@gerarden-cad/core/drawn";
import { madeText, type SolidPart } from "@gerarden-cad/core/solids";
import { needs } from "@gerarden-cad/core/words/tools";
import { HELD } from "../editing.ts";
import { materialRefused, materialsFor, onCutList, partFacts, solidChecked, solidFacts, solidWeight } from "../part-facts.ts";
import type { Ctx } from "../state.tsx";
import type { Screen } from "./screen.ts";

/** Brings the picked line and its card into sight when something else is picked, when what is picked is built, and when the list opens. One in sight stays where it is. */
export function useInSight<E extends HTMLElement>(c: Ctx) {
  const ref = useRef<E>(null);
  useEffect(() => { for (const what of [".about", ".on"]) ref.current?.querySelector(what)?.scrollIntoView({ block: "nearest" }); }, [c.selected, !!(c.part ?? c.solidPicked)]);
  return ref;
}

/** What it is made of. A material that a Join refuses is said here until another is picked, and the list goes back to what it was. */
function Material({ c, solid }: { c: Ctx; solid: SolidPart }) {
  const [refused, setRefused] = useState(""), held = c.saving ? needs.saving : c.drawHeld ? HELD : c.preview ? needs.finish : "";
  const pick = (e: { currentTarget: HTMLSelectElement }) => {
    const to = e.currentTarget.value, why = materialRefused(c.drawn as DrawnStep[], c.solidRows.map((s) => s.name), solid.name, to) ?? "";
    setRefused(why);
    if (why || !c.setMaterial(solid.name, to)) e.currentTarget.value = solid.material;
  };
  return <><dt><label for="nx-material">Material</label></dt><dd><select id="nx-material" value={solid.material} disabled={!!held} title={held} onChange={pick}>{materialsFor(solid).map(({ m, label }) => <option value={m}>{label}</option>)}</select>
    {refused && <p class="warn" role="alert">{refused}</p>}</dd></>;
}

/** The checks that fail about a part or solid, by its id: what a row says for a person can be more than a name. */
export const failsOf = (c: Ctx, id: string) => c.checks.filter((r) => r.state === "FAIL" && r.about?.includes(id)).map((r) => r.name);
/** busy: the word for a check whose answer is not in. s: where the way to the cut list can lead; left out in the cut list itself. */
export function About({ c, s, busy }: { c: Ctx; s?: Screen; busy: string | undefined }) {
  const { part, solidPicked: solid, cut } = c, it = part ?? solid;
  if (!it || !cut) return null;
  const line = onCutList(cut, it.id), fails = failsOf(c, it.id);
  const go = () => { c.focusLater(() => document.querySelector<HTMLElement>('[data-pane="panel"] .cut .on .show')); s!.toggle("cut"); };
  const rows = (all: readonly (readonly [string, string | undefined])[]) => all.map(([k, v]) => <><dt>{k}</dt><dd>{v}</dd></>);
  return (
    <section class="about" aria-label={`About ${it.name}`} key={it.id}>
      <dl class="facts words">
        {part ? rows(partFacts(part)) : <>
          {rows(solidFacts(solid!))}
          <Material c={c} solid={solid!} />
          {rows([["Weight", solidWeight(solid!).replace("Not known: weight not known", "Not known")], ["Made", busy ?? madeText(solid!.made)], ["Checks", busy ? `${busy[0]!.toUpperCase()}${busy.slice(1)}.` : solidChecked(solid!, c.notChecked)]])}</>}
        {fails.length > 0 && rows([["Fails", fails.join("; ")]])}
        <dt>On the cut list</dt><dd>{line ?? "On no line"}{line && s && <button onClick={go}>Show in the cut list</button>}</dd>
      </dl>
    </section>
  );
}
