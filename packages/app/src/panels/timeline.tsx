import { useMemo, useState } from "preact/hooks";
import { isFromSketch, type DrawnStep } from "@gerarden-cad/core/drawn";
import { shownName } from "@gerarden-cad/core/catalogue";
import { decimal } from "@gerarden-cad/core/units";
import { Icon } from "../icons.tsx";
import { ShopPanel } from "../shop.tsx";
import { RenderPanel } from "../renders.tsx";
import { drawnInches, sizedStep, type ResolveDrawing } from "../boxes.tsx";
import { StepsPanel } from "../panels/steps.tsx";
import { isReplayStep, solidLabel, solidResult, solidTitle } from "../solids/solids.tsx";
import type { Ctx } from "../state.tsx";

function drawnTitle(step: Extract<DrawnStep, { kind: "plate" | "member" }>, resolve: ResolveDrawing): string {
  if (isFromSketch(step)) return `Made from ${step.sketch}; click to edit its sketch`;
  const shown = sizedStep(step, resolve) ?? step;
  return shown.kind === "plate"
    ? `Drawn on the ${shown.plane}: ${drawnInches(shown.w)} x ${drawnInches(shown.h)}; click to edit`
    : `${shown.stock} from ${shown.from.map(drawnInches).join(", ")} to ${shown.to.map(drawnInches).join(", ")}; click to edit`;
}

export function Timeline({ c }: { c: Ctx }) {
  const { askSteps, canCompare, changed, changes, design, designs, draft, drawHeld, drawn, mayLeave, model, openMember, openPlate, openSolid, params, pick, rendering, resolveDrawing, rolled, setChanged, setMarker, setPick, setRendering, setShopping, setSteps, shopFrom, shopping, steps, template, versions, whatChanged } = c;
  const rows: DrawnStep[] = drawn;
  const titles = useMemo(() => rows.map((step) =>
    step.kind === "plate" || step.kind === "member" ? drawnTitle(step, resolveDrawing) : ""), [drawn, resolveDrawing]);
  const activePrefix = (rolled === undefined ? rows : rows.slice(0, rolled))
    .filter((_, i) => c.currentSteps?.[i]?.state === "built");
  const { committed, unverified } = c.modelled;
  // Kept by name, so the same step stays picked after it moves.
  const [stepPick, setStepPick] = useState("");
  const picked = drawn.find((d) => d.name === stepPick) ?? drawn[0];
  const stepHeld = drawHeld || c.saving || !!c.preview;
  return (
      <footer class="timeline" aria-label="Timeline">
        <ol>
          {template && <li class="step template" title={`${template}: ${JSON.stringify(params ?? {})}`}><Icon name="template" />Template: {shownName(template, params)}</li>}
          {(design.overrides ?? []).map((o, i) => <li class="step move" title={o.why}><Icon name="move" />Move {i + 1}: {o.part}</li>)}
          {rows.map((d, i) => {
            // What became of this step (core steps.ts): broken ones are red with the reason, waiting ones say what they wait on, off ones are struck through.
            const solid = isReplayStep(d), later = rolled !== undefined && i >= rolled;
            const st = solid ? c.currentSteps?.[i] : model?.steps.find((x) => x.name === d.name);
            const needsReplay = solid && !later && !d.off && (!st || st.state === "built");
            const result = needsReplay && committed ? solidResult(activePrefix, committed.parts, d) : undefined;
            const state = solid && (later || d.off) ? "off"
              : !needsReplay ? st?.state ?? "built"
              : committed?.error || unverified ? "unavailable"
              : !c.currentSteps ? "pending"
              : result?.status === "ok" ? "built"
              : result?.status === "broken" ? "broken"
              : result?.status === "skipped" ? "waits"
              : committed ? "unavailable" : "pending";
            const mark = { "data-step": d.name, "data-state": state } as const;
            const why = state === "pending" ? "Checking this solid. "
              : state === "unavailable" ? committed?.error ? `Could not confirm this solid. ${committed.error} `
                : unverified ? "No build result for this revision. " : "No build result for this solid. "
              : result?.message ? `${result.message} ` : st?.why ? `${st.why}. ` : state === "off" ? "Turned off. " : "";
            const solidText = solid ? `${solidLabel[d.kind]}: ${d.name}${state === "pending" ? " (checking)" : state === "unavailable" ? " (result unavailable)" : ""}` : "";
            const solidClass = `step drawn extrude-step ${state}${later ? " later" : ""}`;
            const currentFlange = d.kind === "flange" && c.currentSteps?.[i]?.state === "built" ? d : undefined;
            const sheet = currentFlange && model?.parts.find((part) => part.where === currentFlange.plate);
            const bend = sheet?.shape === "sheet" ? sheet.sheetMetal?.flat.bends.find(({ edge }) => edge === currentFlange?.edge) : undefined;
            const folded = sheet && c.modelled.folded?.some((part) => part.mesh.id === sheet.id);
            const bendNote = sheet?.shape === "sheet" ? sheet.sheetMetal?.bendNote : undefined;
            const noFile = d.kind === "bought" && !d.off && committed?.parts.find((p) => p.name === d.name)?.unbuilt;
            const foldStatus = folded ? `Folded preview. ${bendNote ?? ""}`
              : c.modelled.pending ? "Building folded preview."
              : "The folded shape is unavailable in the preview. Use the timeline marker to inspect the part before the bend.";
            return d.kind === "sketch"
              ? <li {...mark} class={`step drawn sketch-step ${state}${later ? " later" : ""}`} title={`${why}Sketch on the ${d.plane}: ${Object.keys(d.points).length} points; open the Sketch tab to edit`}><Icon name="sketch" />Sketch: {d.name}</li>
              : d.kind === "bought"
              ? <li {...mark} class={`step drawn ${state}${later ? " later" : ""}`} title={`${why}Bought, from the file ${d.file.name}${noFile ? `: ${noFile}` : ""}`}><Icon name="plate" />Bought: {d.name}{noFile ? " (waiting for its file)" : ""}</li>
              : solid
              ? <li><button {...mark} class={solidClass} disabled={drawHeld || d.off} title={`${why}${solidTitle(d)}; click to edit`} onClick={() => { setMarker(null); openSolid(d); }}><Icon name="plate" />{solidText}</button></li>
              : d.kind === "plate"
              ? <li><button {...mark} class={`step drawn ${state}${later ? " later" : ""}`} title={why + titles[i]} onClick={() => openPlate(d)}><Icon name="plate" />Plate: {d.name}</button></li>
              : d.kind === "flange"
              ? <li {...mark} class={`step drawn ${state}${later ? " later" : ""}`} title={`${why}Bends ${d.plate}.${state === "built" ? ` ${foldStatus}` : ""}`}>
                  <Icon name="plate" />Flange: {d.name}{bend ? ` · ${bend.way} ${decimal(bend.angle)}°` : ""}
                  {!d.off && !later && <button aria-label={`Reverse ${d.name}`} title="Reverse the bend direction"
                    disabled={drawHeld || c.saving || state !== "built"} onClick={() => c.reverseFlange(d)}>Reverse</button>}
                </li>
              : <li><button {...mark} class={`step drawn member ${state}${later ? " later" : ""}`} title={why + titles[i]} onClick={() => openMember(d)}><Icon name="member" />Member: {d.name}</button></li>;
          })}
          {drawn.length > 0 && <li class="rollback"><label>Show the piece after <select aria-label="Roll back to" value={rolled ?? drawn.length} onChange={(e) => { const n = Number((e.target as HTMLSelectElement).value); setMarker(n >= drawn.length ? null : n); }}>
            <option value={drawn.length}>every step</option>
            {drawn.slice(0, -1).map((d, i) => <option value={i + 1}>step {i + 1}: {d.name}</option>)}
          </select></label>{rolled !== undefined && <span class="rolled-note"> Steps after it are out of the view; saving keeps every step.</span>}</li>}
          {picked && <li class="step-actions" role="group" aria-label="Change a step"><label>Step <select aria-label="Step to change" value={picked.name} onChange={(e) => setStepPick(e.currentTarget.value)}>
            {drawn.map((d) => <option value={d.name}>{d.name}</option>)}
          </select></label>
            <button class="step" disabled={stepHeld} onClick={() => c.changeStep(picked, "earlier")}><Icon name="move" />Move earlier</button>
            <button class="step" disabled={stepHeld} onClick={() => c.changeStep(picked, "later")}><Icon name="move" />Move later</button>
            <button class="step" disabled={stepHeld} onClick={() => c.changeStep(picked, "off")}><Icon name="move" />{picked.off ? "Turn on" : "Turn off"}</button></li>}
          {versions.length > 0 && <li class="versions"><ol aria-label="Versions">
            {versions.map((v) => <li><button class={v.i === pick ? "step version on" : "step version"} aria-current={v.i === pick ? "step" : undefined}
              title={`Open ${designs[v.i]!.name}`} onClick={() => { if ((v.i !== pick || c.outdated) && mayLeave()) setPick(v.i); }}><Icon name="version" />{v.version}</button></li>)}
          </ol></li>}
          {changes > 0 && <li class="step draft" title={Object.entries(draft).map(([k, v]) => `${k} ${JSON.stringify(v)}`).join("; ")}><Icon name="draft" />{changes} unsaved change{changes === 1 ? "" : "s"}</li>}
          <li><button class="step compare" disabled={!canCompare} onClick={() => { setShopping(false); setRendering(false); void whatChanged(); }}
            title={canCompare ? "What changed from the version before, and what it did" : "There is no version before this one and nothing changed yet"}>What changed</button></li>
        </ol>
        {rendering && shopFrom && <RenderPanel key={designs[pick]!.print} file={designs[pick]!} heard={c.heard} name={designs[pick]!.name} onClose={() => setRendering(false)} />}
        {shopping && shopFrom && <ShopPanel key={designs[pick]!.print} file={designs[pick]!} heard={c.heard} job={c.base} name={designs[pick]!.name} solids={c.shopSolids} onClose={() => setShopping(false)} />}
        {steps && <StepsPanel s={steps} onRollBack={(i) => void askSteps(steps.part, { features: steps.features, upTo: i })} onSection={(at) => void askSteps(steps.part, { features: steps.features, ...(steps.upTo !== undefined ? { upTo: steps.upTo } : {}), section: { plane: "XY", at } })} onClose={() => setSteps(null)} />}
        {changed && <section class="changes" aria-label="What changed">
          <header><span>From {changed.from} to {changed.to}</span><button onClick={() => setChanged(null)}>Close</button></header>
          <pre>{changed.text}</pre>
        </section>}
      </footer>
  );
}
