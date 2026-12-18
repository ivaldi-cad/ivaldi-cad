import { type Design } from "@gerarden-cad/core/design";
import type { NamedSize } from "@gerarden-cad/core/sizes";
import { Sketcher, nextSketchName, startSketch } from "../sketcher.tsx";
import { sketchesOf, type DrawnStep } from "@gerarden-cad/core/drawn";
import { type Drawn } from "@gerarden-cad/core/drawn";
import { properties } from "../properties.ts";
import { SizesTable } from "../sizes.tsx";
import { Params, type Draft } from "../params.tsx";
import { Members, newFrame } from "../member.tsx";
import { Sketch } from "../sketch.tsx";
import { editor } from "../boxes.tsx";
import { dropWork } from "../rescue.ts";
import { Checks, Cut } from "../panels/lists.tsx";
import type { Ctx } from "../state.tsx";
import { FILL_IN } from "../state.tsx";

export function Side({ c }: { c: Ctx }) {
  const { backTo, base, buildError, changes, commit, cutLine, draft, drawButton, drawHeld, drawnChanged, error, faceThen, facing, firstSave, focusLater, form, frameEd, frameMade, hover, info, isNewEd, loadTemplates, mayDrop, memberEd, memberOthers, members, membersChanged, model, openMember, openPlate, part, plateEd, plateOthers, plates, refused, rescue, rescueKey, rowOf, saveFor, saveVersion, savedDrawn, savedMembers, savedPlates, saving, selected, setDraft, setDrawnDraft, setFacing, setForm, setFrameEd, setMeasuring, setMemberEd, setPlateEd, setRescue, setSelected, setSizesDraft, setStarting, setTab, shownDesign, sizesChanged, sketches, sketchesChanged, startFor, startScratch, starting, tab, tabs, takeOut, templatesErr, undoAll, upFrame, upMember, upPlate, workerErr } = c;
  return (
        <aside>
          <nav class="tabs" role="tablist" aria-label="Side panel" onKeyDown={(e) => {
            // WAI-ARIA tabs: Left and Right (wrapping), Home and End move between tabs; only the open tab is in the Tab order.
            const i = tabs.findIndex(([t]) => t === tab), n = tabs.length;
            const to = e.key === "ArrowRight" ? (i + 1) % n : e.key === "ArrowLeft" ? (i + n - 1) % n : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : -1;
            if (to < 0) return;
            e.preventDefault(); setTab(tabs[to]![0]);
            (e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[to])?.focus();
          }}>{tabs.map(([t, label]) => <button role="tab" aria-selected={tab === t} tabIndex={tab === t ? 0 : -1} class={tab === t ? "on" : ""} onClick={() => setTab(t)}>{label}</button>)}</nav>
          <h2 class="sr-only">{tabs.find(([t]) => t === tab)![1].replace(/ \(.*\)$/, "")}</h2>
          {rescue && changes === 0 && (
            <p class="note" role="status">Unsaved changes from before the app closed.{" "}
              <button onClick={() => { setDraft(rescue.draft as Draft); setDrawnDraft(rescue.drawn as Drawn[] | null); setSizesDraft((rescue.sizes ?? null) as NamedSize[] | null); setRescue(null); }}>Restore</button>{" "}
              <button onClick={() => { dropWork(localStorage, rescueKey); setRescue(null); }}>Discard</button></p>
          )}
          {(error || buildError || workerErr) && <p class="error" role="alert">{error || workerErr || buildError}</p>}
          {templatesErr && <p class="error" role="alert">The list of templates could not be loaded, so settings are missing. <button onClick={loadTemplates}>Try again</button></p>}
          {base && tab === "params" && <Params info={info} params={base.params ?? {}}
            draft={draft} setDraft={setDraft} refused={refused} onSave={saveVersion} saving={saving} saveFor={saveFor} first={firstSave} form={form} setForm={setForm}
            others={(drawnChanged ? 1 : 0) + (membersChanged ? 1 : 0) + (sketchesChanged ? 1 : 0) + (sizesChanged ? 1 : 0)} onUndo={undoAll} />}
          {base && tab === "params" && shownDesign && <SizesTable design={shownDesign as Design} onChange={(n) => { setSizesDraft(n.sizes ?? []); if (n.drawn !== shownDesign.drawn) setDrawnDraft((n.drawn ?? []) as Drawn[]); }} />}
          {tab === "sketch" && starting && <form class="sketch new-scratch" aria-label="New design from scratch" onSubmit={(e) => { e.preventDefault(); void startScratch(starting); }}>
            <p class="hint">A design with no template under it: every part is drawn. Who is it for, and what is it?</p>
            <table class="props"><tbody>
              {(["customer", "job", "item"] as const).map((k) => <tr><th><label for={`new-${k}`}>{k[0]!.toUpperCase() + k.slice(1)}</label></th>
                <td><input id={`new-${k}`} aria-invalid={(starting.refusal.startsWith(FILL_IN) && !starting[k].trim()) || (!!starting.refusal && starting.bad === k) ? "true" : undefined} value={starting[k]} onInput={(e) => setStarting({ ...starting, [k]: (e.target as HTMLInputElement).value, refusal: "", bad: undefined })} /></td></tr>)}
            </tbody></table>
            {starting.refusal && <p class="refusal" role="alert">{starting.refusal}</p>}
            <div class="savebar"><button type="button" onClick={() => { setStarting(null); focusLater(() => drawButton("plate")() ?? document.querySelector<HTMLElement>("[data-new-scratch]")); }}>Cancel</button><span class="count" /><button class="primary" type="submit">Start drawing</button></div>
          </form>}
          {base && tab === "sketch" && !starting && !plateEd && <Sketcher sketches={sketches}
            onNew={() => setDrawnDraft((cur) => { const l = cur ?? savedDrawn; return [...l, startSketch(nextSketchName(sketchesOf(l).map((k) => k.name)))] as unknown as Drawn[]; })}
            onPut={(was, now) => setDrawnDraft((cur) => ((cur ?? savedDrawn) as DrawnStep[]).map((d) => (d.kind === "sketch" && d.name === was.name ? now : d)) as unknown as Drawn[])}
            onTakeOut={(k) => setDrawnDraft((cur) => (cur ?? savedDrawn).filter((d) => !((d as DrawnStep).kind === "sketch" && d.name === k.name)))} />}
          {base && tab === "sketch" && !starting && <Sketch plates={plates} saved={savedPlates} ed={plateEd} setEd={upPlate} others={plateOthers} resolveDrawing={c.resolveDrawing} isNew={isNewEd(plateEd)}
            onOpen={openPlate} onTakeOut={takeOut} onCancel={() => { if (mayDrop(plateEd, "plate", isNewEd(plateEd))) { setPlateEd(null); backTo(plateEd, "plate"); } }}
            onCommit={() => { if (plateEd) { commit(isNewEd(plateEd) ? null : plateEd.orig, [plateEd.item]); setPlateEd(null); focusLater(rowOf(plateEd.item.name)); } }}
            refused={refused} elsewhere={Object.keys(draft).length + (membersChanged ? 1 : 0) + (sketchesChanged ? 1 : 0)} onUndo={undoAll} onSave={saveVersion} saving={saving} saveFor={saveFor} first={firstSave}
            form={form} setForm={setForm} drawHeld={drawHeld} facing={facing}
            pickFace={(then) => { faceThen.current = then; setFacing(!!then); if (then) setMeasuring(false); }} />}
          {base && tab === "members" && <Members members={members} saved={savedMembers} ed={memberEd} setEd={upMember} others={memberOthers} resolveDrawing={c.resolveDrawing} isNew={isNewEd(memberEd)}
            frame={frameEd} setFrame={upFrame} frameMade={frameMade}
            onOpen={openMember} onTakeOut={takeOut} onCancel={() => { if (mayDrop(memberEd, "member", isNewEd(memberEd))) { setMemberEd(null); backTo(memberEd, "member"); } }}
            onCommit={() => { if (memberEd) { commit(isNewEd(memberEd) ? null : memberEd.orig, [memberEd.item]); setMemberEd(null); focusLater(rowOf(memberEd.item.name)); } }}
            onFrame={() => { if (!frameEd) setFrameEd(editor(null, () => newFrame(members.length + 1, startFor("frame")))); focusLater(() => document.querySelector<HTMLElement>('aside input[aria-label="Frame name"]')); }}
            onFrameCancel={() => { if (mayDrop(frameEd, "frame", true)) { setFrameEd(null); focusLater(() => document.querySelector<HTMLElement>("aside [data-draw-frame]")); } }}
            onFrameMake={() => {
              if (!frameEd || !frameMade.ms.length) return;
              commit(null, frameMade.ms, `${frameEd.item.name} is now ${frameMade.ms.length} parts`); setFrameEd(null); focusLater(rowOf(frameMade.ms[0]!.name));
            }}
            refused={refused} elsewhere={Object.keys(draft).length + (drawnChanged ? 1 : 0)} onUndo={undoAll} onSave={saveVersion} saving={saving} saveFor={saveFor} first={firstSave}
            form={form} setForm={setForm} drawHeld={drawHeld} />}
          {model && tab === "part" && (part ? (
            <div>
              <table class="props"><tbody>{properties(part).map(([k, v]) => <tr><th>{k}</th><td>{v}</td></tr>)}
                {cutLine && <tr><th>On the cut list</th><td>{cutLine} <button class="link" onClick={() => setTab("cut")}>Show in cut list</button></td></tr>}
              </tbody></table>
            </div>
          ) : <p class="hint">Click a part in the view or the part list to see what it is.</p>)}
          {model && tab === "parts" && (
            <table class="list"><thead><tr><th>Part</th><th>Assembly</th></tr></thead><tbody>
              {model.parts.map((p) => (
                <tr class={p.id === selected ? "sel" : ""} onMouseEnter={() => hover([p.id])} onMouseLeave={() => hover([])}
                  onClick={() => { if (p.shape !== "item") setSelected(p.id); setTab("part"); }}>
                  <td><button class="pick" onFocus={() => hover([p.id])} onBlur={() => hover([])}
                    onClick={(e) => { e.stopPropagation(); if (p.shape !== "item") setSelected(p.id); setTab("part"); }}>{p.name}</button></td><td>{p.assembly}</td>
                </tr>))}
            </tbody></table>
          )}
          {model && tab === "cut" && <Cut cut={model.cut} hover={hover} selected={selected} />}
          {model && tab === "checks" && <Checks checks={model.checks} />}
        </aside>
  );
}
