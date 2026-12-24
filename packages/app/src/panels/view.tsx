import { useState } from "preact/hooks";
import type { DrawnStep } from "@gerarden-cad/core/drawn";
import { Icon } from "../icons.tsx";
import { properties } from "../properties.ts";
import { type View } from "../viewer.ts";
import { Search } from "../search.tsx";
import { Keys, Splash, ViewCube } from "../panels/chrome.tsx";
import { store } from "../store.ts";
import { FlatView } from "./flat.tsx";
import { readout } from "./tools.tsx";
import type { Ctx } from "../state.tsx";

export function View({ c }: { c: Ctx }) {
  const { buildError, building, designs, error, finding, host, keys, letters, listed, measuring, menu, model, modelled, news, preview, setFinding, setLetters, tip, tipPart, viewer, views, workerErr } = c;
  const [compare, setCompare] = useState(false);
  const [narrowFlat, setNarrowFlat] = useState(true);
  const drawn = c.drawn as DrawnStep[];
  const canCompareFlat = drawn.some((step) => step.kind === "flange");
  const folded = c.currentSteps ? modelled.folded : undefined;
  const target = c.selected ?? (folded?.length === 1 ? folded[0]!.mesh.id : undefined);
  const part = model?.parts.find((item) => item.id === target);
  const sheet = part?.shape === "sheet" && folded?.some((item) => item.mesh.id === part.id && item.name === part.where)
    ? part.sheetMetal : undefined;
  return (
    <div class="view-layout">
      {(canCompareFlat || compare) && <div class="flat-tools">
        <button aria-pressed={compare} onClick={() => { setCompare(!compare); setNarrowFlat(true); }}>Compare flat</button>
        {compare && <div class="flat-switch" role="group" aria-label="Comparison view">
          <button aria-pressed={!narrowFlat} onClick={() => setNarrowFlat(false)}>Folded</button>
          <button aria-pressed={narrowFlat} onClick={() => setNarrowFlat(true)}>Developed flat</button>
        </div>}
      </div>}
      <div class="view-columns" data-narrow-flat={compare && narrowFlat}>
        <div class="view" ref={host}>
          <span class={news ? "said on" : "said"} role="status" data-news>{news}</span>
          {modelled.parts.length > 0 && <div class="solid-readout" data-modelled>{modelled.parts.map((p) => <div key={p.name}>{p.name}: {p.volume.toFixed(2)} cu in, {p.unbuilt ? `not weighed: ${p.unbuilt}` : p.weightLb === null ? p.why : `${p.weightLb.toFixed(2)} lb ${p.material}`}</div>)}</div>}
          {readout(c)}
          {!preview && modelled.error && <p class="note" role="alert">{modelled.error}</p>}
          <div class="views">
            <ViewCube viewer={viewer} />
            <div class="named">{views.map(([v, label]) => <button onClick={() => viewer.current?.view(v)}>{label}</button>)}</div>
          </div>
          <div class="nav" role="group" aria-label="Navigation">
            <button title="Back to the iso view (I)" onClick={() => viewer.current?.view("iso")}><Icon name="home" /><span>Home</span></button>
            <button title="Frame the whole piece, and any part being drawn, from here" onClick={() => viewer.current?.fit()}><Icon name="fit" /><span>Fit</span></button>
          </div>
          {viewer.current && !viewer.current.ok && <p class="note">This browser cannot draw 3D (WebGL is off).</p>}
          {listed && designs.length === 0 && !error && <p class="note" data-empty-list role="status">There are no designs yet. Start one with New from scratch, or open a design file.</p>}
          {!model && !error && !buildError && !workerErr && !(listed && designs.length === 0) && <Splash listed={listed} />}
          {building && model && <div class="building" role="status">Building the piece...</div>}
          {tipPart && !measuring && !menu && <div class="tip" role="tooltip" style={{ left: `${tip!.x + 14}px`, top: `${tip!.y + 14}px` }}>
            <b>{tipPart.name}</b><span>{tipPart.assembly}; {properties(tipPart).filter(([k]) => /Size|Length|Stock/.test(k)).map(([k, v]) => `${k.toLowerCase()} ${v}`).join("; ")}</span>
          </div>}
          {finding && <Search onClose={() => setFinding(false)} />}
          {keys && <Keys letters={letters} onLetters={(on) => { setLetters(on); store("ivaldi.letterKeys", on ? "on" : "off"); }} />}
        </div>
        {compare && <section class={narrowFlat ? "flat-panel" : "flat-panel narrow-hidden"} aria-label="Developed flat">
          {sheet && part ? <FlatView flat={sheet.flat} name={part.where} note={sheet.bendNote}
            bends={sheet.flat.bends.map(({ edge }) => drawn.find((step, i) =>
              step.kind === "flange" && step.plate === part.where && step.edge === edge &&
              c.currentSteps?.[i]?.state === "built")?.name ?? edge)} />
            : <p role="status">{modelled.pending || building ? "Building comparison…"
              : !target && (folded?.length ?? 0) > 1 ? "Select a folded part to compare."
              : "Folded and flat comparison unavailable for this selection or timeline position."}</p>}
        </section>}
      </div>
    </div>
  );
}
