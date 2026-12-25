// What the window on the right lists (step S3): the cut list, the shop rules, the checks, the sizes and the parts, all read
// from the real design. The short rules panel at the top right and the count on the bar read the same rows.
import type { VNode } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { activeRules } from "@gerarden-cad/core/rules/active";
import { CHECK_IDS } from "@gerarden-cad/core/rules/schema";
import { fraction } from "@gerarden-cad/core/units";
import { solidsNotCheckedNamed, solidsNotInText, weightText, withWhy } from "@gerarden-cad/core/solids";
import type { Check } from "@gerarden-cad/geom";
import { properties } from "../properties.ts";
import type { Ctx } from "../state.tsx";
import { failingFirst } from "../words.ts";
import type { Screen } from "./screen.ts";

/** The weights, sizes and counts on the screen are of the piece as last built (E48): a newer one, or a solid of it, is on its way, or the builder has stopped and none will come. Undefined when not. */
export const behind = (c: Ctx) => (!!c.model && (!!c.workerErr || c.building || c.modelled.pending || (!c.currentSteps && !c.refused))) || undefined;
/** No answer yet for the piece on the screen: it is behind, or its first build is still on the way. */
export const waiting = (c: Ctx) => (!!c.shownDesign && !c.buildError && (!!c.workerErr || c.building || c.modelled.pending || (!c.currentSteps && !c.refused))) || undefined;
/** The word for that, in place of a pass: one that stopped building will give no answer. */
const pending = (c: Ctx) => (waiting(c) ? (c.workerErr ? "not checked" : "checking") : undefined);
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
  const rows = only ?? rowsOf(c, rules), named = new Map(c.solids.map((p) => [p.name, p.id])), said = useGrace(c, pending(c));
  const word = (r: Check) => (said && r.state === "PASS" ? ["none", said] : STATES[r.state]);
  return (
    <ul class="rules">{rows.map((r) => (
      <li class="line" tabIndex={0} {...lights(c, (r.parts ?? []).flatMap((n) => named.get(n) ?? []))}>
        <div><b>{r.name}</b><span>{r.measured}{r.state === "FAIL" && r.expected ? `. It should be ${r.expected}` : ""}</span>{failed(r) && !!r.parts?.length && <span>{r.parts.join("; ")}</span>}</div>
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
  const { cut } = c;
  if (!cut || !c.model) return <p>The cut list comes with the design.</p>;
  interface Line { ids: string[]; qty: number; what: string; size: string; where: string }
  const steel = (l: (typeof cut)["steel"]): Line[] => l.map((x) => ({ ids: x.ids, qty: x.qty, what: x.member, size: `${x.lengthText}, ${x.cut}`, where: x.where }));
  const groups: [string, Line[]][] = [
    ["Steel, for the saw", steel(cut.steel)], ["Straps", steel(cut.straps)], ["Slide plates", steel(cut.slidePlates)],
    ["Laser", cut.laser.map((x) => ({ ids: x.ids, qty: x.qty, what: x.material, size: `${x.sizeText}${x.holes ? `, ${x.holes} hole${x.holes === 1 ? "" : "s"}` : ""}`, where: x.where }))],
    ["Mesh, cut by hand", cut.mesh.map((x) => ({ ids: x.ids, qty: x.qty, what: x.sheet, size: x.sizeText, where: x.where }))],
    ["Wood", cut.wood.map((x) => ({ ids: x.ids, qty: x.qty, what: x.part, size: x.sizeText, where: x.where }))],
    ["Drawer boxes, ordered", cut.drawerBoxes.map((x) => ({ ids: x.ids, qty: x.qty, what: x.line, size: x.orderedBy, where: x.where }))],
    ["Hardware, ordered", cut.hardware.map((x) => ({ ids: x.ids, qty: x.qty, what: x.item, size: x.orderedBy, where: x.where }))],
  ];
  const shown = groups.filter(([, lines]) => lines.length);
  const made = cut.solids?.filter((p) => !p.bought) ?? []; // a bought one is on the hardware line, to buy
  if (!shown.length && !made.length) return <p>No parts yet.</p>;
  return (
    <table class="cut">
      {shown.map(([title, lines]) => <tbody><tr><th colSpan={2} scope="rowgroup">{title}</th></tr>
        {lines.map((l) => <tr class={c.selected && l.ids.includes(c.selected) ? "on" : undefined} tabIndex={0} {...lights(c, l.ids)}><td><b>{l.what}</b> <span class="mono">{l.size}</span><small>{l.where}</small></td><td class="r mono">{l.qty}</td></tr>)}</tbody>)}
      {made.length > 0 && <tbody><tr><th colSpan={2} scope="rowgroup">Modelled solids, not in the shop files yet</th></tr>
        {made.map((p) => <tr class={p.id === c.selected ? "on" : undefined} tabIndex={0} {...lights(c, [p.id])}><td><b>{p.name}</b> <span class="mono">{p.sizeText}</span><small>{p.material}. Made: {p.made}</small></td><td class="r mono">{p.weightLb === null ? p.why : `${p.weightLb.toFixed(2)} lb`}</td></tr>)}</tbody>}
      <tfoot><tr><th>Total weight</th><td class="r mono">{weightText(cut.weightLb, cut.solids, false)}</td></tr></tfoot>
    </table>
  );
}

export function Sizes({ c, s }: { c: Ctx; s: Screen }) {
  const words = (v: unknown, inches = true) => (typeof v === "number" && inches ? fraction(v) : typeof v === "string" ? v : v === undefined ? "not set" : JSON.stringify(v));
  const named = (c.shownDesign as { sizes?: { name: string; value: number | string; note?: string }[] } | undefined)?.sizes ?? [], settings = c.info?.params ?? [];
  if (!named.length && !settings.length) return <p>This design has no settings and no named sizes yet.</p>;
  return <>
    {named.length > 0 && <><h3>Named sizes</h3><dl class="facts">{named.map((z) => <><dt>{z.name}</dt><dd>{words(z.value)}</dd></>)}</dl></>}
    {settings.length > 0 && <><h3>Settings</h3><dl class="facts">{settings.map((p) => <><dt>{p.label}</dt><dd>{words(c.params?.[p.name] ?? p.default, p.kind === "inches")}</dd></>)}</dl></>}
    <button onClick={() => s.go("old", { tab: "params" })}>Change them in the old screen</button>
  </>;
}

export const Parts = counted(PartList);
function PartList({ c }: { c: Ctx }) {
  if (!c.model?.parts.length && !c.solidRows.length) return <p>No parts yet.</p>;
  const line = (id: string, name: string, words: string, weight: string) => (
    <li class={id === c.selected ? "line on" : "line"} {...lights(c, [id])}><button class="show" onClick={() => c.setSelected(id)}><b>{name}</b><span>{words}</span></button><span class="st mono">{weight}</span></li>);
  return <ul class="rules">
    {c.solidRows.map((p) => line(p.id, p.name, `${p.sizeText}, ${p.material}`, p.weightLb === null ? "not weighed" : `${p.weightLb.toFixed(2)} lb`))}
    {c.model?.parts.map((p) => { const facts = new Map(properties(p)); return line(p.id, p.name, [facts.get("Stock"), facts.get("Length") ?? facts.get("Size")].filter(Boolean).join(", "), facts.get("Weight") ?? ""); })}
  </ul>;
}
