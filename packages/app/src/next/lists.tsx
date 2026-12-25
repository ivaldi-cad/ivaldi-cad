// What the window on the right lists (step S3): the cut list, the shop rules, the checks, the sizes and the parts, all read
// from the real design. The short rules panel at the top right and the count on the bar read the same rows.
import type { VNode } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { activeRules } from "@gerarden-cad/core/rules/active";
import { CHECK_IDS } from "@gerarden-cad/core/rules/schema";
import { madeText, solidsNotCheckedNamed, solidsNotInText, weightText, withWhy } from "@gerarden-cad/core/solids";
import type { Check } from "@gerarden-cad/geom";
import { firstFew, foldedNote, hasFlanged, partFacts, SLIDE_PLATES, STRAPS, totalCovers } from "../part-facts.ts";
import type { Ctx } from "../state.tsx";
import { failingFirst } from "../words.ts";
import { About, useInSight } from "./part.tsx";
import type { Screen } from "./screen.ts";

/** The weights, sizes and counts on the screen are of the piece as last built (E48): a newer one, or a solid of it, is on its way, or the builder has stopped and none will come. Undefined when not. */
export const behind = (c: Ctx) => (!!c.model && (!!c.workerErr || c.building || c.modelled.pending || (!c.currentSteps && !c.refused))) || undefined;
/** No answer yet for the piece on the screen: it is behind, or its first build is still on the way. */
export const waiting = (c: Ctx) => (!!c.shownDesign && !c.buildError && (!!c.workerErr || c.building || c.modelled.pending || (!c.currentSteps && !c.refused))) || undefined;
/** The word for that, in place of a pass: one that stopped building will give no answer, and a pass of a file that has changed since is no pass of the file. */
const pending = (c: Ctx) => (c.outdated ? "file changed" : waiting(c) ? (c.workerErr ? "not checked" : "checking") : undefined);
/** What stands in place of a pass, in words: how many solids are being checked, or could not be. Checking is not clean. */
const open = (c: Ctx) => { const word = pending(c), n = c.unchecked.length; return !n ? word : word === "checking" ? `checking ${n}` : `${n} not checked`; };
/** Which solids those are, and why, for the pointer that rests on the bar. Empty when every one is checked. */
export const uncheckedNamed = (c: Ctx) => (c.unchecked.length ? `${solidsNotCheckedNamed(c.unchecked, Object.fromEntries(c.notChecked))}.` : "");
/** `now`; but for the first 0.4 s of a wait, what stood for this design before it, so that a quick build does not flash (E48). Another design's is never kept. */
function useGrace<T>(c: Ctx, now: T): T {
  const on = !!waiting(c) && !c.workerErr, held = useRef<{ pick: number; value: T } | null>(null), [late, setLate] = useState(false);
  if (!waiting(c)) held.current = { pick: c.pick, value: now };
  useEffect(() => { if (!on) return setLate(false); const t = setTimeout(() => setLate(true), GRACE); return () => clearTimeout(t); }, [on]);
  return on && !late && held.current?.pick === c.pick ? held.current.value : now;
}
const GRACE = 400; // CAD: milliseconds, the wait of the underline in next.css
/** Those solids on a page, red once no answer is on its way any more. */
function Unchecked({ c }: { c: Ctx }) {
  const said = useGrace(c, c.unchecked.length ? solidsNotInText(withWhy(c.unchecked, Object.fromEntries(c.notChecked)), "the checks") : "");
  return said ? <p class={pending(c) === "checking" ? "fine" : "warn"}>{said}</p> : null;
}
/** A list read from the built piece, marked while it is behind. */
const counted = <P extends { c: Ctx }>(List: (p: P) => VNode) => (p: P) => <div class="counted" aria-busy={behind(p.c)}><List {...p} /></div>;
const failed = (r: Check) => r.state === "FAIL" || r.state === "SKIP";
/** The codes of the shop rules: what the rules in use list, less what they call the two checks every design gets for its parts. */
function ruleCodes(): Set<string | undefined> {
  const code = (id: string) => activeRules().rule(id)?.code, everyDesign = [code("parts.overlap"), code("parts.float")];
  return new Set(CHECK_IDS.map(code).filter((x) => x && !everyDesign.includes(x)));
}
/** The checks, and every step that did not build: the modeller's even where its other rows are not taken (state.tsx), and also with no part built. */
function allRows(c: Ctx): Check[] {
  const stuck = (r: Check) => r.rule === "STEP" && failed(r);
  const missed = c.modelled.committed?.checks?.filter((r) => stuck(r) && !c.checks.some((x) => x.name === r.name)) ?? [];
  const rows = [...c.checks, ...missed];
  return failingFirst(c.solids.length ? rows : rows.filter(stuck));
}
const rowsOf = (c: Ctx, rules: boolean) => { const theirs = ruleCodes(); return allRows(c).filter((r) => theirs.has(r.rule) === rules); };
/** What the count on the bar and the short panel speak for: the shop rules, and whatever else fails. */
const spokenFor = (c: Ctx) => { const theirs = ruleCodes(); return allRows(c).filter((r) => theirs.has(r.rule) || failed(r)); };
const STATES: Record<Check["state"], [string, string]> = { PASS: ["pass", "\u2713 Pass"], FAIL: ["fail", "\u2717 Fail"], SKIP: ["fail", "\u2717 Not checked"], "N/A": ["none", "\u25CB Does not apply"] };

/** The checks in a word for the bar: how many fail, or how many shop rules pass. No pass is given while an answer is not in, or a solid is not checked. */
export function ruleTally(c: Ctx): { state: string; text: string } | null {
  const rows = spokenFor(c), bad = rows.filter(failed).length;
  const pass = rows.filter((r) => r.state === "PASS").length, said = open(c);
  return bad ? { state: "fail", text: `\u2717 ${bad} fail` } : said ? { state: "", text: said } : pass ? { state: "pass", text: `\u2713 ${pass}` } : null;
}
export const useRuleTally = (c: Ctx) => useGrace(c, ruleTally(c));
function Tally({ c, rows }: { c: Ctx; rows: Check[] }) {
  const n = (state: Check["state"]) => rows.filter((r) => r.state === state).length, said = useGrace(c, open(c));
  return <p class="tally" role="status">{said ? <span class="st">{said}</span> : n("PASS") > 0 && <span class="st pass">{"\u2713"} {n("PASS")} pass</span>}{rows.some(failed) && <span class="st fail">{"\u2717"} {rows.filter(failed).length} fail</span>}{!said && n("N/A") > 0 && <span class="st">{"\u25CB"} {n("N/A")} do not apply</span>}</p>;
}
/** Point at a row and the parts it names light up in the view. */
const lights = (c: Ctx, ids: string[]) => ({ onMouseEnter: () => c.hover(ids), onMouseLeave: () => c.hover([]), onFocus: () => c.hover(ids), onBlur: () => c.hover([]) });

function Rows({ c, rules, only }: { c: Ctx; rules: boolean; only?: Check[] }) {
  const rows = only ?? rowsOf(c, rules), folded = !only && hasFlanged(c.model?.parts ?? []), named = new Map(c.solids.map((p) => [p.name, p.id])), said = useGrace(c, pending(c));
  const word = (r: Check) => (said && r.state === "PASS" ? ["none", said] : STATES[r.state]);
  return (
    <ul class="rules">{rows.map((r) => (
      <li class="line" tabIndex={0} {...lights(c, (r.parts ?? []).flatMap((n) => named.get(n) ?? []))}>
        <div><b>{r.name}</b><span>{r.measured}{r.state === "FAIL" && r.expected ? `. It should be ${r.expected}` : ""}</span>{(r.state === "PASS" || r.state === "SKIP") && r.expected && <span>Expected: {r.expected}</span>}{foldedNote(r.rule, folded) && <span>{foldedNote(r.rule, folded)}</span>}{failed(r) && !!r.parts?.length && <span>{r.parts.join("; ")}</span>}</div>
        <span class={`st ${word(r)[0]}`} title={r.rule}>{word(r)[1]}</span>
      </li>))}</ul>
  );
}
export const Rules = counted(RuleList);
function RuleList({ c, plain }: { c: Ctx; plain?: boolean }) {
  const rows = rowsOf(c, true);
  return <>{!plain && <Unchecked c={c} />}{rows.length ? <>{!plain && <Tally c={c} rows={rows} />}<Rows c={c} rules /></> : <p>No shop rule covers this design yet.</p>}</>;
}
export const Checks = counted(CheckList);
function CheckList({ c }: { c: Ctx }) {
  const rows = rowsOf(c, false);
  return <>{rows.length ? <><Tally c={c} rows={rows} /><Rows c={c} rules={false} /></> : <p>Nothing to check yet.</p>}
    <Unchecked c={c} /><p class="fine">A pass covers only the line it is on.</p></>;
}
/** The short rules panel beside the part: how it stands, and the first few that fail. */
export function Glance({ c, s }: { c: Ctx; s: Screen }) {
  const rows = useGrace(c, spokenFor(c)), few = rows.filter(failed).slice(0, 2);
  return <div class="body counted" aria-busy={waiting(c)}><Tally c={c} rows={rows} />{few.length > 0 && <Rows c={c} rules only={few} />}<button onClick={() => s.toggle("rules")}>See every rule</button></div>;
}
export const hasRules = (c: Ctx) => spokenFor(c).length > 0 || c.unchecked.length > 0;

export const Cut = counted(CutTable);
function CutTable({ c }: { c: Ctx }) {
  const { cut } = c, ref = useInSight<HTMLTableElement>(c);
  if (!cut || !c.model) return <p>The cut list comes with the design.</p>;
  interface Line { ids: string[]; qty: number; what: string; size: string; where: string }
  const steel = (l: (typeof cut)["steel"]): Line[] => l.map((x) => ({ ids: x.ids, qty: x.qty, what: x.member, size: `${x.lengthText}, ${x.cut}`, where: x.where }));
  const groups: [string, Line[]][] = [
    ["Steel, for the saw", steel(cut.steel)], [STRAPS, steel(cut.straps)], [SLIDE_PLATES, steel(cut.slidePlates)],
    ["Laser", cut.laser.map((x) => ({ ids: x.ids, qty: x.qty, what: x.material, size: `${x.sizeText}${x.holes ? `, ${x.holes} hole${x.holes === 1 ? "" : "s"}` : ""}`, where: x.where }))],
    ["Mesh, cut by hand", cut.mesh.map((x) => ({ ids: x.ids, qty: x.qty, what: x.sheet, size: x.sizeText, where: x.where }))],
    ["Wood", cut.wood.map((x) => ({ ids: x.ids, qty: x.qty, what: x.part, size: x.sizeText, where: x.where }))],
    ["Drawer boxes, ordered", cut.drawerBoxes.map((x) => ({ ids: x.ids, qty: x.qty, what: x.line, size: x.orderedBy, where: x.where }))],
    ["Hardware, ordered", cut.hardware.map((x) => ({ ids: x.ids, qty: x.qty, what: x.item, size: x.orderedBy, where: x.where }))],
  ];
  const shown = groups.filter(([, lines]) => lines.length);
  const made = cut.solids?.filter((p) => !p.bought) ?? []; // a bought one is on the hardware line, to buy
  if (!shown.length && !made.length) return <p>No parts yet.</p>;
  // A line may stand for several parts alike: pressed, it picks the first, unless one of them is picked already.
  const row = (ids: string[], what: string, size: string, more: string, right: string | number | undefined) => {
    const on = !!c.selected && ids.includes(c.selected), pick = () => { if (!on && ids.length) c.setSelected(ids[0]!); };
    return <><tr class={on ? "on" : undefined} {...lights(c, ids)} onClick={pick}><td><button class="show" aria-pressed={on} onClick={pick}><b>{what}</b> <span class="mono">{size}</span><small title={more}>{firstFew(more)}</small></button></td><td class="r mono">{right}</td></tr>
      {on && <tr><td colSpan={2}><About c={c} busy={pending(c)} /></td></tr>}</>;
  };
  return (
    <table class="cut" ref={ref}>
      {shown.map(([title, lines]) => <tbody><tr><th colSpan={2} scope="rowgroup">{title}</th></tr>
        {lines.map((l) => row(l.ids, l.what, l.size, l.where, l.qty))}</tbody>)}
      {made.length > 0 && <tbody><tr><th colSpan={2} scope="rowgroup">Modelled solids</th></tr>
        {made.map((p) => row([p.id], p.name, p.sizeText, `${p.material}. Made: ${pending(c) ?? madeText(p.made)}`, p.weightLb === null ? p.why : `${p.weightLb.toFixed(2)} lb`))}</tbody>}
      <tfoot><tr><th>Total weight{totalCovers(c.model.parts, cut.solids)}</th><td class="r mono">{weightText(cut.weightLb, cut.solids, false)}</td></tr></tfoot>
    </table>
  );
}

export { Settings as Sizes } from "./settings.tsx";

export const Parts = counted(PartList);
function PartList({ c, s }: { c: Ctx; s: Screen }) {
  const ref = useInSight<HTMLUListElement>(c);
  if (!c.model?.parts.length && !c.solidRows.length) return <p>No parts yet.</p>;
  const line = (id: string, name: string, words: string, weight: string) => (
    <li class={id === c.selected ? "line on" : "line"} {...lights(c, [id])}><button class="show" aria-pressed={id === c.selected} onClick={() => c.setSelected(id)}><b>{name}</b><span>{words}</span></button><span class="st mono">{weight}</span>{id === c.selected && <About c={c} s={s} busy={pending(c)} />}</li>);
  return <ul class="rules" ref={ref}>
    {c.solidRows.map((p) => line(p.id, p.name, [p.sizeText, p.material, p.volume !== null && `${p.volume.toFixed(2)} cu in`].filter(Boolean).join(", "), p.weightLb === null ? "not weighed" : `${p.weightLb.toFixed(2)} lb`))}
    {c.model?.parts.map((p) => { const facts = new Map(partFacts(p)); return line(p.id, p.name, [facts.get("Stock"), facts.get("Length") ?? facts.get("Size")].filter(Boolean).join(", "), p.shape === "item" ? "not weighed" : facts.get("Weight")!); })}
  </ul>;
}
