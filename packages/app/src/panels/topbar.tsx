import { type Design } from "@gerarden-cad/core/design";
import { countSolids, solidsNotCheckedText, weightText, withWhy } from "@gerarden-cad/core/solids";
import { shownName } from "@gerarden-cad/core/catalogue";
import { Keys, Mark } from "../panels/chrome.tsx";
import type { Ctx } from "../state.tsx";
import { builtIn } from "../view-words.ts";

const WAITS = { font: "600 12.5px/1.3 var(--ui)", maxWidth: "200px" }; // CAD: two short lines in the header, so no button moves out of it

/** waits: what is half done in the new screen (step S3), said beside the way back to it. */
export function TopBar({ c, waits, tryNew }: { c: Ctx; waits: string; tryNew: () => void }) {
  const { bad, cut, dark, designs, keys, mayLeave, model, openErr, openFile, params, pick, saving, setDark, setFinding, setKeys, setPick, template, unchecked } = c;
  const left = unchecked.length ? solidsNotCheckedText(unchecked) : "", drawn = !!model && model.parts.length + c.solidRows.length > 0;
  return (
      <header>
        <h1 class="sr-only">Ivaldi CAD</h1>
        <span class="brand" title="Ivaldi CAD by Ergane Group">
          <Mark />
          <span class="word">Ivaldi <span class="cad">CAD</span></span>
          <span class="by">by Ergane Group</span>
        </span>
        <select aria-label="Design" disabled={saving} value={pick} onChange={(e) => {
          const el = e.target as HTMLSelectElement, i = Number(el.value);
          if (i !== pick && mayLeave()) setPick(i); else el.value = String(pick);
        }}>
          {designs.map((d, i) => <option value={i} disabled={"cannotOpen" in d}>{d.name}</option>)}
        </select>
        <label class="open" title="Open a design file from this computer">Open<input type="file" accept=".json,application/json" onChange={(e) => { const i = e.target as HTMLInputElement; void openFile(i.files?.[0]); i.value = ""; }} /></label>
        {openErr && <span class="opened-error" role="alert">{openErr}</span>}
        {template && <span class="kind" title="What this is sold as (gerardenfabrication.com and Etsy)">{shownName(template, params)}</span>}
        {model && cut && <span class="meta" title={`${weightText(cut.weightLb, cut.solids)}. A part you hide in the view is still counted and weighed.`}>{model.parts.length + countSolids(c.solidRows)} parts, {weightText(cut.weightLb, cut.solids, false)}{c.hiddenCount > 0 && `, ${c.hiddenCount} hidden but counted`}, {builtIn(model.ms)}</span>}
        {model && <span class={bad ? "badge bad" : drawn && !left ? "badge good" : "badge"} title={withWhy(unchecked, Object.fromEntries(c.notChecked)).join("; ") || undefined}>{bad ? `${bad} check${bad === 1 ? "" : "s"} failing${left && `, ${left}`}` : left ? left : drawn ? "every check passes" : "nothing to check yet"}</span>}
        <span class="spacer" />
        {waits && <span class="waits" role="status" style={WAITS}>{waits}</span>}
        <button class="icon try-new" aria-label="Try the new screen" title="Try the new screen. The design and unsaved work come along, and it opens by itself next time." onClick={tryNew}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 9h18M9 9v11" /></svg><span>Try the new screen</span></button>
        <button class={dark ? "icon on" : "icon"} aria-label="Dark" aria-pressed={dark} title="Dark look (D)" onClick={() => setDark(!dark)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z" /></svg></button>
        <button class="icon" aria-label="Find a tool" title="Find a tool (Ctrl+K)" onClick={() => setFinding(true)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></svg></button>
        <button class={keys ? "icon on" : "icon"} aria-label="Keys" aria-pressed={keys} title="Keys: the keyboard keys (?)" onClick={() => setKeys(!keys)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="6" width="19" height="12" rx="2" /><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10" /></svg></button>
      </header>
  );
}
