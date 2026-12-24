import { useEffect } from "preact/hooks";
import { SOLID_MATERIALS, solidsNotInText, weightText } from "@gerarden-cad/core/solids";
import type { CutList } from "@gerarden-cad/core/cutlist";
import type { Check } from "@gerarden-cad/geom";
import { checkLine, failingFirst } from "../words.ts";
import type { Ctx } from "../state.tsx";

/** Where a part sits on the cut list, in words ("Steel (saw): 2x2 Leg 34-1/2"), or null for a part on no line. */
export function onCutList(cut: CutList, id: string): string | null {
  for (const l of [...cut.steel, ...cut.straps, ...cut.slidePlates]) if (l.ids.includes(id)) return `${l.member} ${l.lengthText}`;
  for (const l of cut.laser) if (l.ids.includes(id)) return `Laser: ${l.material} ${l.sizeText}`;
  for (const l of cut.wood) if (l.ids.includes(id)) return `Wood: ${l.part} ${l.sizeText}`;
  for (const l of cut.mesh) if (l.ids.includes(id)) return `Mesh: ${l.sheet} ${l.sizeText}`;
  for (const l of cut.drawerBoxes) if (l.ids.includes(id)) return `Drawer box ${l.line}`;
  return null;
}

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
      {steel("Straps (58 blanks)", cut.straps)}
      {steel("Slide plates (one to a Blum mount blank)", cut.slidePlates)}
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
      {cut.solids?.some((s) => !s.bought) && <table class="list"><caption>Modelled solids (not in the shop files yet)</caption><thead><tr><th>Part</th><th>Size</th><th>Material</th><th>Weight</th><th>How it is made</th></tr></thead>
        <tbody>{cut.solids.filter((s) => !s.bought).map((s) => row([s.id], [s.name, s.sizeText, s.material, s.weightLb === null ? s.why! : `${s.weightLb.toFixed(2)} lb`, s.made]))}</tbody></table>}
      <p class="hint">Weight {weightText(cut.weightLb, cut.solids)}. Point at a line to see its parts.</p>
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
  const materials = [...new Set([...SOLID_MATERIALS.keys(), s.material])];
  return <table class="props"><tbody>
    {[["Name", s.name], ["Assembly", s.assembly], ["Size", s.sizeText || s.why], ["Volume", s.volume === null ? s.why : `${s.volume.toFixed(2)} cu in`]].map(([k, v]) => <tr><th>{k}</th><td>{v}</td></tr>)}
    <tr><th><label for="solid-material">Material</label></th><td><select id="solid-material" value={s.material} disabled={c.drawHeld || c.saving || !!c.preview}
      onChange={(e) => { if (!c.setMaterial(s.name, e.currentTarget.value)) e.currentTarget.value = s.material; }}>{materials.map((m) => <option value={m}>{m}{(SOLID_MATERIALS.get(m) ?? null) === null ? " (no weight known)" : ""}</option>)}</select></td></tr>
    <tr><th>Weight</th><td data-solid-weight>{s.weightLb === null ? `Not known: ${s.why}` : `${s.weightLb.toFixed(2)} lb`}</td></tr>
    <tr><th>Made</th><td>{s.made}</td></tr>
    <tr><th>Checks</th><td>{c.notChecked.has(s.name) ? `Not checked yet: ${c.notChecked.get(s.name)}` : "Checked with the other parts"}.{s.bought ? "" : " Not in the shop files yet."}</td></tr>
  </tbody></table>;
}

const FLANGED_ENVELOPE_NOTE = "R83 reports overall rule-check bounds in rounded inch fractions. For flanged plates, those bounds are the folded shape.";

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
            {hasFlangedPlate && c.rule === "R83" && <div class="hint">{FLANGED_ENVELOPE_NOTE}</div>}
            {c.parts && c.parts.length > 0 && <div class="parts">{c.parts.join("; ")}</div>}</td>
          <td>{c.expected}</td>
        </tr>))}
    </tbody></table>
  </>);
}
