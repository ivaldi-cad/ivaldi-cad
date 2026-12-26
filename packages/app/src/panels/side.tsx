import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { type Design } from "@gerarden-cad/core/design";
import { Sketcher, nextSketchName, startSketch } from "../sketcher.tsx";
import { sketchesOf, type DrawnStep } from "@gerarden-cad/core/drawn";
import { type Drawn } from "@gerarden-cad/core/drawn";
import { newSketch } from "@gerarden-cad/core/sketch-tools";
import { withWhy } from "@gerarden-cad/core/solids";
import { hasFlanged } from "../part-facts.ts";
import { properties } from "../properties.ts";
import { SizesTable, type BadSizes } from "../sizes.tsx";
import { HeldText, Params } from "../params.tsx";
import { oldSaveWaits } from "../settings.ts";
import { Members, newFrame } from "../member.tsx";
import { Sketch, type PickedOn } from "../sketch.tsx";
import { editor } from "../boxes.tsx";
import { Checks, Cut, SolidProps, SolidRows } from "../panels/lists.tsx";
import type { Ctx } from "../state.tsx";
import { useHistoryHold } from "../next/history.ts";
import { FILL_IN } from "../state.tsx";
import { damagedKept, damagedOf, draftKept, dropDamaged, type Damaged } from "../rescue.ts";
import { catalogueVersions, RETRY_WARNING, type CatalogueVersion, type UnconfirmedSave } from "../save.ts";

function saveText(name: string, text: string): void {
  const href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  Object.assign(document.createElement("a"), { href, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(href), 60_000); // CAD: a minute for the browser to take the file
}

export function SaveUnconfirmed({ attempt }: { attempt: UnconfirmedSave }) {
  const [inspection, setInspection] = useState<{ attempt: UnconfirmedSave; result: "loading" | "error" | CatalogueVersion[] }>();
  const panel = useRef<HTMLElement>(null);
  const result = inspection?.attempt === attempt ? inspection.result : undefined;
  const { target, sourceVersion } = attempt;
  useLayoutEffect(() => {
    if (!result || result === "loading") return;
    const focused = document.activeElement;
    const section = panel.current;
    const aside = section?.closest("aside");
    if (!section || !aside || !(focused instanceof HTMLElement) || !aside.contains(focused) ||
        section.compareDocumentPosition(focused) !== Node.DOCUMENT_POSITION_FOLLOWING) return;
    // The result can push a control below the scrollport while the user is on it.
    const control = focused.getBoundingClientRect();
    const clip = aside.getBoundingClientRect();
    if (control.bottom + 3 > Math.min(clip.bottom, innerHeight)) { // CAD: 3 CSS px for the 2px focus-visible outline plus its 1px offset (style.css)
      focused.scrollIntoView({ block: "center", inline: "nearest" });
    }
  }, [result]);
  async function inspect() {
    if (!target || result === "loading") return;
    setInspection({ attempt, result: "loading" });
    let outcome: "error" | CatalogueVersion[];
    try {
      const response = await fetch("/api/designs", { cache: "no-store" });
      if (!response.ok) throw new Error("Catalogue unavailable");
      outcome = catalogueVersions(await response.json(), target);
    } catch { outcome = "error"; }
    setInspection((current) => current?.attempt === attempt ? { attempt, result: outcome } : current);
  }
  return <section ref={panel} class="save-unconfirmed" aria-label="Unconfirmed Save">
    <p role="alert">Save unconfirmed. The app did not receive a readable Save reply. Your edits and Save details were kept. {RETRY_WARNING}</p>
    {target ? <>
      <p>Submitted for {target.customer} / {target.job} / {target.item}.</p>
      <button type="button" aria-disabled={result === "loading" || undefined} onClick={inspect}>Inspect catalogue</button>
      {result === "loading" && <p role="status">Checking the catalogue…</p>}
      {result === "error" && <p role="status">The app could not read the catalogue. You can check again or decide whether to Save again.</p>}
      {Array.isArray(result) && <div role="status">
        {result.length ? <><p>Versions listed at the time of the check</p>
          <ul>{result.map(({ version, saved }) => <li key={saved}>{version} - {saved}</li>)}</ul>
        </> : <p>The catalogue listed no saved versions for this target.</p>}
        {sourceVersion && !result.some((entry) => entry.saved === sourceVersion.saved && entry.version === sourceVersion.version) &&
          <p>The open source version is missing from this response. The catalogue may be stale or incomplete.</p>}
        <p>The catalogue cannot confirm whether this Save went through.</p>
      </div>}
    </> : <p>Catalogue inspection is unavailable because the submitted target could not be identified.</p>}
  </section>;
}

/** Damaged work, by the name of its design, on both screens: it stays until the person lets it go. Saving it to a file keeps it: no page is told whether the file arrived. */
export function DamagedWork({ c: { changes, rescue } }: { c: Ctx }) {
  const [, looked] = useState(0);
  const damaged = damagedKept();
  const letGo = (d: Damaged) => void dropDamaged(d).catch(() => {}).then(() => looked((n) => n + 1)); // what could not be let go stays on screen
  return <>
    {damaged.map((d) => (
      <p key={d.copy} class="error" role="alert">Unsaved changes from before were damaged and cannot be opened. What is left of them ({damagedOf(d)}) is kept in this browser.{" "}
        <button onClick={() => saveText("Ivaldi damaged changes.txt", d.text)}>Save it to a file</button>{" "}
        <button onClick={() => letGo(d)}>Discard</button></p>
    ))}
    {rescue?.kind === "damaged" && changes === 0 && !damaged.some((d) => d.text === rescue.text) && (
      <p class="error" role="alert">Unsaved changes from before were damaged and cannot be opened. What is left of them is kept in this browser.{" "}
        <button onClick={() => saveText("Ivaldi damaged changes.txt", rescue.text)}>Save it to a file</button></p>
    )}
  </>;
}

export function Side({ c }: { c: Ctx }) {
  const { backTo, base, buildError, changes, commit, cutLine, draft, drawButton, drawHeld, drawnChanged, error, faceThen, facing, firstSave, focusLater, form, frameEd, frameMade, hover, info, isNewEd, loadTemplates, mayDrop, memberEd, memberOthers, members, membersChanged, model, openMember, openPlate, part, plateEd, plates, rescue, rescueKey, restoreRescue, discardRescue, durableDraft, draftUnavailable, draftCleanupError, rowOf, saveFor, saveVersion, savedDrawn, savedMembers, savedPlates, saving, selected, setDraft, setDrawnDraft, setFacing, setForm, setFrameEd, setMeasuring, setMemberEd, setPlateEd, setSelected, setSizesDraft, setStarting, setTab, shownDesign, sizesChanged, sketches, sketchesChanged, startFor, startScratch, starting, tab, tabs, takeOut, templatesErr, upFrame, upMember, upPlate, workerErr } = c;
  // The named size table unmounts on a tab change, but every tab saves the same design.
  const [badSizes, setBadSizes] = useState<BadSizes>({});
  useLayoutEffect(() => setBadSizes({}), [base]);
  const undoAll = () => { setBadSizes({}); c.undoAll(); };
  const badName = Object.keys(badSizes)[0];
  useHistoryHold(!!badName);
  const refused = badName ? `Fix or clear ${badName} in Sizes before saving.` : oldSaveWaits(c)?.words || c.refused;
  const pickFace = (then: ((f: PickedOn) => void) | null) => {
    faceThen.current = then;
    setFacing(!!then);
    if (then) setMeasuring(false);
  };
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
          {rescue?.kind === "unbound" && changes === 0 && (
            <p class="note" role="status">An older draft is available. Its source revision cannot be verified.{" "}
              <button onClick={restoreRescue}>Review older draft</button></p>
          )}
          {rescue?.kind === "verified" && changes === 0 && (
            <p class="note" role="status">Unsaved changes from before the app closed.{" "}
              <button onClick={restoreRescue}>Restore</button>{" "}
              <button onClick={discardRescue}>Discard</button></p>
          )}
          <DamagedWork c={c} />
          {durableDraft && <p role="status" data-draft-checkpoint={durableDraft}>Draft checkpoint saved in this browser.</p>}
          {draftUnavailable && <p role="status">Durable draft protection is unavailable in this browser.</p>}
          {draftUnavailable && !draftKept && <p class="error" role="alert">This browser cannot keep unsaved work right now. Save is the way to keep it.</p>}
          {draftCleanupError && <p class="error" role="alert">{draftCleanupError}</p>}
          {c.unconfirmedSave && <SaveUnconfirmed attempt={c.unconfirmedSave} />}
          {(error || buildError || workerErr) && <p class="error" role="alert">{error || workerErr || buildError}</p>}
          {templatesErr && <p class="error" role="alert">The list of templates could not be loaded, so settings are missing. <button onClick={loadTemplates}>Try again</button></p>}
          <HeldText c={c} />
          {base && tab === "params" && <Params info={info} params={base.params ?? {}}
            draft={draft} setDraft={setDraft} refused={refused} onSave={saveVersion} saving={saving} saveFor={saveFor} first={firstSave} form={form} setForm={setForm}
            others={(drawnChanged ? 1 : 0) + (membersChanged ? 1 : 0) + (sketchesChanged ? 1 : 0) + (sizesChanged ? 1 : 0)} onUndo={undoAll} />}
          {base && tab === "params" && shownDesign && <SizesTable bad={badSizes} setBad={setBadSizes} design={shownDesign as Design} onChange={(n) => { /* a rename rewrites settings too */ setDraft(Object.fromEntries(Object.entries(n.params).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(base.params?.[k])))); setSizesDraft(n.sizes ?? []); if (n.drawn !== shownDesign.drawn) setDrawnDraft((n.drawn ?? []) as Drawn[]); }} />}
          {tab === "sketch" && starting && <form class="sketch new-scratch" aria-label="New design from scratch" onSubmit={(e) => { e.preventDefault(); void startScratch(starting); }}>
            <p class="hint">A design with no template under it: every part is drawn. Who is it for, and what is it?</p>
            <table class="props"><tbody>
              {(["customer", "job", "item"] as const).map((k) => <tr><th><label for={`new-${k}`}>{k[0]!.toUpperCase() + k.slice(1)}</label></th>
                <td><input id={`new-${k}`} aria-invalid={(starting.refusal.startsWith(FILL_IN) && !starting[k].trim()) || (!!starting.refusal && starting.bad === k) ? "true" : undefined} value={starting[k]} onInput={(e) => setStarting({ ...starting, [k]: (e.target as HTMLInputElement).value, refusal: "", bad: undefined })} /></td></tr>)}
            </tbody></table>
            {starting.refusal && <p class="refusal" role="alert">{starting.refusal}</p>}
            <div class="savebar"><button type="button" onClick={() => { setStarting(null); focusLater(() => drawButton("plate")() ?? document.querySelector<HTMLElement>("[data-new-scratch]")); }}>Cancel</button><span class="count" /><button class="primary" type="submit">Start drawing</button></div>
          </form>}
          {base && tab === "sketch" && !starting && !plateEd && <Sketcher sketches={sketches} saved={sketchesOf(savedDrawn as DrawnStep[])} facing={facing} drawHeld={drawHeld || !!c.preview} pickFace={pickFace}
            viewportHost={c.host} escapeScope={rescueKey}
            onNew={(face) => setDrawnDraft((cur) => {
              const steps = cur ?? savedDrawn;
              const name = nextSketchName(sketchesOf(steps).map((sketch) => sketch.name));
              const sketch = face ? newSketch(name, face.plane, face.at, face.toward) : startSketch(name);
              return steps.toSpliced(c.rolled ?? steps.length, 0, sketch as unknown as Drawn);
            })}
            onPut={(was, now) => setDrawnDraft((cur) => ((cur ?? savedDrawn) as DrawnStep[]).map((d) => (d === was ? now : d)) as unknown as Drawn[])}
            onTakeOut={(k) => setDrawnDraft((cur) => (cur ?? savedDrawn).filter((d) => !((d as DrawnStep).kind === "sketch" && d.name === k.name)))} />}
          {base && tab === "sketch" && !starting && <Sketch plates={plates} saved={savedPlates} ed={plateEd} setEd={upPlate} drawn={c.drawn} resolveDrawing={c.resolveDrawing} isNew={isNewEd(plateEd)}
            onOpen={openPlate} onTakeOut={takeOut} onCancel={() => { if (mayDrop(plateEd, "plate", isNewEd(plateEd))) { setPlateEd(null); backTo(plateEd, "plate"); } }}
            onCommit={() => { if (plateEd) { commit(isNewEd(plateEd) ? null : plateEd.orig, [plateEd.item]); setPlateEd(null); focusLater(rowOf(plateEd.item.name)); } }}
            refused={refused} elsewhere={changes - (drawnChanged ? 1 : 0)} onUndo={undoAll} onSave={saveVersion} saving={saving} saveFor={saveFor} first={firstSave}
            form={form} setForm={setForm} drawHeld={drawHeld} facing={facing}
            pickFace={pickFace} />}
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
            refused={refused} elsewhere={changes - (membersChanged ? 1 : 0)} onUndo={undoAll} onSave={saveVersion} saving={saving} saveFor={saveFor} first={firstSave}
            form={form} setForm={setForm} drawHeld={drawHeld} />}
          {model && tab === "part" && (c.solidPicked ? <SolidProps c={c} /> : part ? (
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
              <SolidRows c={c} />
            </tbody></table>
          )}
          {c.cut && tab === "cut" && <Cut cut={c.cut} hover={hover} selected={selected} />}
          {model && tab === "checks" && <Checks checks={c.checks} solids={withWhy(c.unchecked, Object.fromEntries(c.notChecked))} hasFlangedPlate={hasFlanged(model.parts)} />}
        </aside>
  );
}
