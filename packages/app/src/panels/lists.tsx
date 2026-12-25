import { useEffect } from "preact/hooks";
import { madeText, solidsNotInText, weightLine } from "@gerarden-cad/core/solids";
import type { CutList } from "@gerarden-cad/core/cutlist";
import type { Check } from "@gerarden-cad/geom";
import { foldedNote, materialsFor, onCutList, SLIDE_PLATES, solidChecked, solidFacts, solidWeight, STRAPS } from "../part-facts.ts";
import { checkLine, failingFirst } from "../words.ts";
import type { Ctx } from "../state.tsx";

export { onCutList };

export function Cut({ cut, hover, selected }: { cut: CutList; hover: (ids: string[]) => void; selected: string | null }) {
  // The clicked part's line is marked and scrolled to (the cut list and the part linked both ways).
  useEffect(() => { document.querySelector(".list tr.sel")?.scrollIntoView({ block: "center" }); }, [selected]);
  const row = (ids: string[], cells: (string | number)[]) => (
    <tr class={selected && ids.includes(selected) ? "sel" : ""} tabIndex={0} onMouseEnter={() => hover(ids)} onMouseLeave={() => hover([])}
      onFocus={() => hover(ids)} onBlur={() => hover([])}>{cells.map((c) => <td>{c}</td>)}</tr>
  );
  const steel = (title: string, lines: CutList["steel"]) => lines.length > 0 && (
    <table class="list"><caption>{title}</caption><thead><tr><th>Qty</th><th>Member</th><th>Length</th><th>Cut</th><th>Where</th></tr></thead>
      <tbody>{lines.map((l) => row(l.ids, [l.qty, l.member, l.lengthText, l.cut, l.where]))}</tbody></table>
  );
  return (
    <div>
      {steel("Steel (saw)", cut.steel)}
      {steel(STRAPS, cut.straps)}
      {steel(SLIDE_PLATES, cut.slidePlates)}
      {cut.laser.length > 0 && <table class="list"><caption>Laser</caption><thead><tr><th>Qty</th><th>Material</th><th>Size</th><th>Holes</th><th>Where</th></tr></thead>
        <tbody>{cut.laser.map((l) => row(l.ids, [l.qty, l.material, l.sizeText, l.holes, l.where]))}</tbody></table>}
      {cut.mesh.length > 0 && <table class="list"><caption>Mesh</caption><thead><tr><th>Qty</th><th>Sheet</th><th>Size</th><th>Where</th></tr></thead>
        <tbody>{cut.mesh.map((l) => row(l.ids, [l.qty, l.sheet, l.sizeText, l.where]))}</tbody></table>}
      {cut.wood.length > 0 && <table class="list"><caption>Wood</caption><thead><tr><th>Qty</th><th>Part</th><th>Size</th><th>Where</th></tr></thead>
        <tbody>{cut.wood.map((l) => row(l.ids, [l.qty, l.part, l.sizeText, l.where]))}</tbody></table>}
      {cut.drawerBoxes.length > 0 && <table class="list"><caption>Drawer boxes (W x D x H)</caption><thead><tr><th>Box</th><th>Ordered by</th><th>Where</th></tr></thead>
        <tbody>{cut.drawerBoxes.map((l) => row(l.ids, [l.line, l.orderedBy, l.where]))}</tbody></table>}
      {cut.hardware.length > 0 && <table class="list"><caption>Hardware</caption><thead><tr><th>Qty</th><th>Item</th><th>Ordered by</th><th>Where</th></tr></thead>
        <tbody>{cut.hardware.map((l) => row([], [l.qty, l.item, l.orderedBy, l.where]))}</tbody></table>}
      {cut.solids?.some((s) => !s.bought) && <table class="list"><caption>Modelled solids</caption><thead><tr><th>Part</th><th>Size</th><th>Material</th><th>Weight</th><th>How it is made</th></tr></thead>
        <tbody>{cut.solids.filter((s) => !s.bought).map((s) => row([s.id], [s.name, s.sizeText, s.material, s.weightLb === null ? s.why! : `${s.weightLb.toFixed(2)} lb`, madeText(s.made)]))}</tbody></table>}
      <p class="hint">{weightLine(cut.weightLb, cut.solids)}. Point at a line to see its parts.</p>
    </div>
  );
}

/** The solids' rows of the Parts tab. */
export function SolidRows({ c }: { c: Ctx }) {
  const pick = (id: string) => { c.setSelected(id); c.setTab("part"); };
  return <>{c.solidRows.map((s) => (
    <tr class={s.id === c.selected ? "sel" : ""} onMouseEnter={() => c.hover([s.id])} onMouseLeave={() => c.hover([])} onClick={() => pick(s.id)}>
      <td><button class="pick" onFocus={() => c.hover([s.id])} onBlur={() => c.hover([])} onClick={(e) => { e.stopPropagation(); pick(s.id); }}>{s.name}</button></td><td>{s.assembly}</td>
    </tr>))}</>;
}

/** The Part tab for a solid: what it is, and the material it is made of. */
export function SolidProps({ c }: { c: Ctx }) {
  const s = c.solidPicked!;
  return <table class="props"><tbody>
    {solidFacts(s).map(([k, v]) => <tr><th>{k}</th><td>{v}</td></tr>)}
    <tr><th><label for="solid-material">Material</label></th><td><select id="solid-material" value={s.material} disabled={c.drawHeld || c.saving || !!c.preview}
      onChange={(e) => { if (!c.setMaterial(s.name, e.currentTarget.value)) e.currentTarget.value = s.material; }}>{materialsFor(s).map(({ m, label }) => <option value={m}>{label}</option>)}</select></td></tr>
    <tr><th>Weight</th><td data-solid-weight>{solidWeight(s)}</td></tr>
    <tr><th>Made</th><td>{madeText(s.made)}</td></tr>
    <tr><th>Checks</th><td>{solidChecked(s, c.notChecked)}</td></tr>
  </tbody></table>;
}

export function Checks({ checks, hasFlangedPlate, solids }: { checks: Check[]; hasFlangedPlate: boolean; solids: string[] }) {
  const nBad = checks.filter((c) => c.state === "FAIL" || c.state === "SKIP").length;
  return (<>
    <p class={nBad ? "checks-line bad" : "checks-line"} style={!nBad && solids.length ? "background: var(--nabg); color: inherit" : undefined}>{checkLine(checks)}</p>
    {solids.length > 0 && <p>{solidsNotInText(solids, "the checks")}</p>}
    <table class="list checks"><thead><tr><th></th><th>Rule</th><th>Measured</th><th>Expected</th></tr></thead><tbody>
      {failingFirst(checks).map((c) => (
        <tr class={c.state.toLowerCase().replace("/", "")}>
          <td><span class="state">{c.state}</span></td>
          <td><b>{c.rule}</b> {c.name}</td>
          <td>{c.measured}
            {foldedNote(c.rule, hasFlangedPlate) && <div class="hint">{foldedNote(c.rule, hasFlangedPlate)}</div>}
            {c.parts && c.parts.length > 0 && <div class="parts">{c.parts.join("; ")}</div>}</td>
          <td>{c.expected}</td>
        </tr>))}
    </tbody></table>
  </>);
}
