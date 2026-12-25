// Draw a plate (END-RESULT step 1, 12 Dec 2026; look A, the ribbon). A plate is drawn on the front, top or side: its
// outline with round corners, its holes and its slots, every size typed in inches or fractions and checked as it is
// typed by the same code the design file is checked with (core checkDrawn). "Make it a part" puts it in the piece; the
// save bar saves it as the next version with who and why, like a changed setting.
// WORKLIST D1 (12 Dec 2026): "Pick a face", then a click on a part in the 3D view, puts the plate on that face (core
// sketchOnFace): its plane, corner and thickness filled in, the panel saying which face of which part.
// QA 12 Dec 2026 (BUG-04): the plate being drawn and what was typed for it are the app's (boxes.tsx), so this panel can
// come and go with its tab and nothing is lost; the app asks before anything unfinished is dropped. So are the words
// saying which face the plate was put on, and why a face was refused (D1 review R6, 13 Dec 2026).
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { boltCircle, drawnOutline, type Drawn, type DrawnNotch, type PlateEdge, holeGrid, holeRow, type DrawnPlate } from "@gerarden-cad/core/drawn";
import { FINISH_WORDS, type Finish } from "@gerarden-cad/core/part";
import { segPoints } from "@gerarden-cad/core/outlines";
import { fraction } from "@gerarden-cad/core/units";
import { SaveBar, type SaveAnswer, type SaveFor, type SaveForm, type SetSaveForm } from "./params.tsx";
import { drawnInches, drop, HELD, howToFix, readTyped, refusals, SAVING, sizeBox, sizedStep, type Boxes, type Ed, type ResolveDrawing, type Update } from "./boxes.tsx";
import { biteWords, bitesInto, boxName, boxValue, cornerAfter, ENDS, GRAIN_ASK, GRAIN_WORDS, hidesRed, isChamfered, isWood as woodStock, keepPlace, moveRows, PLANES, plateProblem, prune, putOnFace, SAY, SHAPES, sheets, sitsOn, withBox, withCorners, withEnds, withGrain, withOutline, withStock, withToward, woods, type Pattern, type PickedOn, type PlateEd } from "./plate.ts";

export { inches } from "./boxes.tsx";
// What a plate is, takes and refuses is in plate.ts, which the new screen reads too (step S4).
export { newPlate, PATTERN, type PickedOn, type PlateEd } from "./plate.ts";

const fr = (x: number) => fraction(x);

export function Sketch({ plates, saved, ed, setEd, drawn, resolveDrawing, isNew, onOpen, onTakeOut, onCancel, onCommit, refused, elsewhere, onUndo, onSave, saving, saveFor, first, form, setForm, drawHeld, facing = false, pickFace }: {
  /** The plates as they are now (saved, with any unsaved change). */
  plates: DrawnPlate[];
  /** The plates the open version has, to tell an unsaved plate. */
  saved: DrawnPlate[];
  /** The plate being drawn, kept by the app; null when none is. */
  ed: PlateEd | null; setEd: Update<PlateEd>;
  /** The design's drawn steps in timeline order, including the original plate when editing. */
  drawn: Drawn[];
  resolveDrawing: ResolveDrawing;
  /** The plate being drawn is a new one (not one of the design's plates). */
  isNew: boolean;
  onOpen: (p: DrawnPlate | null) => void; onTakeOut: (p: DrawnPlate) => void; onCancel: () => void; onCommit: () => void;
  refused: string; elsewhere: number; onUndo: () => void;
  onSave: (by: string, why: string, as?: SaveFor) => Promise<SaveAnswer>; saving: boolean; saveFor?: { item: string } | undefined; first?: boolean | undefined;
  form: SaveForm; setForm: SetSaveForm;
  /** A new plate waits until the design just picked is built, so it starts clear of it (QA review R11). */
  drawHeld: boolean;
  /** Picking a face in the 3D view (WORKLIST D1): on while the next click on a part says where the plate goes. */
  facing?: boolean;
  /** Start picking a face, with what to do with the face picked; null stops. */
  pickFace?: (then: ((f: PickedOn) => void) | null) => void;
}) {
  // The plate as drawn, checked as the design file will be: alone, and beside the other drawn parts (names must differ).
  // While a version is being saved, nothing that changes the design's list is clicked (QA review R3): it would be lost
  // when the saved version opens.
  const plate = ed?.item ?? null;
  const original = ed?.orig;
  const sized = useMemo(() => plate && sizedStep(plate, resolveDrawing), [plate, resolveDrawing]);
  /** A face picked: the plate goes on it (or the refusal is said, and nothing moves), on the editor as it is then. */
  const picked = (f: PickedOn) => setEd((e) => {
    const current = sizedStep(e.item, resolveDrawing);
    return current ? putOnFace(e, f, current) : e;
  });
  const problem = useMemo(() => (plate ? plateProblem(plate, original!, drawn, resolveDrawing) : ""), [plate, original, drawn, resolveDrawing]);
  // The plate still on the face it was put on, and whether, as sized now, it runs into that part (D1 review R5).
  const faced = ed?.onFace;
  const sits = !!ed && sitsOn(ed, sized);
  const into = useMemo(() => !!ed && bitesInto(ed, sized), [sits, sized, faced]);
  const changes = JSON.stringify(plates) === JSON.stringify(saved) ? 0 : 1;

  if (!ed || !plate) {
    return (
      <div class="sketch">
        <p class="hint">Draw a plate on the front, top or side: its outline, holes and slots, sizes typed in inches or fractions. It goes to the cut list, the weight and the laser files like any part.</p>
        <button class="primary" data-panel-draw="plate" disabled={drawHeld} title={drawHeld ? HELD : undefined} onClick={() => onOpen(null)}>Draw a plate</button>
        {plates.length > 0 && <table class="list drawn"><thead><tr><th>Drawn</th><th>Size</th><th /></tr></thead><tbody>
          {plates.map((p) => {
            const shown = sizedStep(p, resolveDrawing) ?? p;
            return <tr>
              <td>{p.name}{!saved.some((s) => JSON.stringify(s) === JSON.stringify(p)) && <span class="unsaved"> (not saved)</span>}</td>
              <td>{drawnInches(shown.w)} x {drawnInches(shown.h)}, {sheets().find((s) => s.id === p.stock)?.label ?? p.stock}</td>
              <td class="acts"><button onClick={() => onOpen(p)}>Edit</button>
                <button disabled={saving} onClick={() => onTakeOut(p)}>Take out</button></td>
            </tr>;
          })}
        </tbody></table>}
        {refused && <p class="refusal" role="alert">{refused}</p>}
        <SaveBar count={changes + elsewhere} held={!!refused} onUndo={onUndo} onSave={onSave} saving={saving} saveFor={saveFor} first={first} form={form} setForm={setForm} />
      </div>
    );
  }

  // Every change to the plate drops the boxes it no longer shows, and a pattern's refusal (the plate is not that pattern).
  const put = (p: DrawnPlate, family?: RegExp) => setEd((e) => prune({ ...e, item: p }, family));
  const box = (key: string, now: number, set: (x: number) => void, label: string) => sizeBox(ed, setEd as Update<Boxes & PlateEd>, key, now, set, label,
    key === "w" || key === "h" ? (text) => {
      const next = { ...plate, [key]: text };
      resolveDrawing([next]); // Check the names now, keep the formula in the design.
      put(next);
    } : undefined);
  /** A box of the plate itself, not of its cut-outs (plate.ts). */
  const own = (key: string) => box(key, boxValue(plate, key), (x) => put(withBox(plate, key, x, resolveDrawing)), boxName(key));
  const pat = ed.pat;
  const badCount = (n: number) => !Number.isInteger(n) || n < 1;
  const setPat = (p: Pattern) => setEd((e) => {
    const next = prune({ ...e, pat: p });
    // A count refusal belongs to the proposed pattern. Picking a face clears it too.
    if (badCount(p.n) || (p.kind === "grid" && badCount(p.m))) next.bad.pattern = "Type a whole number of holes or rows, at least 1.";
    return next;
  });
  const said = refusals(ed);
  const holes = plate.holes ?? [], slots = plate.slots ?? [], notches = plate.notches ?? [];
  const isWood = woodStock(plate.stock);
  // A plate drawn corner by corner (END-RESULT B9): its width and height are how far its corners reach.
  const corners = plate.shape;
  const chamfered = isChamfered(plate);
  const ok = !problem && !ed.faceBad && said.length === 0;
  /** A row put in or taken out, and a choice that waits while it would take a red box away (plate.ts). */
  const move = (p: DrawnPlate, what: Parameters<typeof moveRows>[2], i: number, by: 1 | -1) => setEd((e) => moveRows(e, p, what, i, by));
  const holds = (next: DrawnPlate) => (hidesRed(ed, next) ? { disabled: true, title: SAY.red } : {});
  return (
    <div class="sketch">
      <div class="sketch-head">
        <b>{isNew ? "New plate" : `Editing ${ed.orig?.name ?? plate.name}`}</b>
        <span class="planes" role="group" aria-label="Sketch plane">
          {PLANES.map(([k, label, about]) => <button class={plate.plane === k ? "on" : ""} aria-pressed={plate.plane === k} title={about} onClick={() => put({ ...plate, plane: k })}>{label}</button>)}
        </span>
        {pickFace && <button class={facing ? "on" : ""} disabled={!sized && !facing} aria-pressed={facing} title={SAY.pickLine}
          onClick={() => pickFace(facing ? null : picked)}>{SAY.pick}</button>}
      </div>
      {facing && <p class="hint picking" data-picking role="status">{SAY.picking}</p>}
      {sits && <p class="on-face" data-on-face role="status">{faced!.words}</p>}
      {into && sized && <p class="warn" data-runs-into role="alert">{biteWords(sized, faced!.name)}</p>}
      {ed.faceBad && <><p class="refusal" role="alert">{ed.faceBad}</p><button title={SAY.stayLine} onClick={() => setEd(keepPlace)}>{SAY.stay}</button></>}
      {sized && <SketchView plate={sized} />}
      {said.map((t) => <p class="refusal" role="alert">{t}</p>)}
      {problem && <p class="refusal" role="alert">{howToFix(problem)}</p>}
      <table class="props"><tbody>
        <tr><th><label for="plate-name">Name</label></th><td><input id="plate-name" aria-label="Name" value={plate.name} onInput={(e) => put({ ...plate, name: (e.target as HTMLInputElement).value })} /></td></tr>
        <tr><th>Material</th><td><select aria-label="Material" value={plate.stock} onChange={(e) => put(withStock(plate, (e.target as HTMLSelectElement).value))}>
          <optgroup label="Steel">{sheets().map((s) => <option value={s.id}>{s.label}</option>)}</optgroup>
          <optgroup label="Wood" {...holds(withStock(plate, woods()[0]!.id))}>{woods().map((s) => <option value={s.id}>{s.label}</option>)}</optgroup></select></td></tr>
        {isWood && <tr><th>Grain</th><td><select aria-label="Grain" value={plate.grain ?? ""} onChange={(e) => put(withGrain(plate, (e.target as HTMLSelectElement).value))}>
          <option value="">{GRAIN_ASK}</option>
          {GRAIN_WORDS.map(([k, w]) => <option value={k}>{w}</option>)}</select></td></tr>}
        <tr><th>Finish</th><td><select aria-label="Finish" value={plate.finish ?? "raw"} onChange={(e) => put({ ...plate, finish: (e.target as HTMLSelectElement).value as Finish })}>
          {Object.entries(FINISH_WORDS).map(([k, w]) => <option value={k}>{w}</option>)}</select></td></tr>
        {!isWood && <tr><th>Shape</th><td><select aria-label="Shape" {...holds(withOutline(plate, plate.shape ? "rectangle" : "corners"))} value={plate.shape ? "corners" : "rectangle"} onChange={(e) => put(withOutline(plate, (e.target as HTMLSelectElement).value as keyof typeof SHAPES))}>{Object.entries(SHAPES).map(([k, w]) => <option value={k}>{w}</option>)}</select></td></tr>}
        {plate.shape
          ? <tr><th>Size</th><td class="row"><span data-size>{drawnInches(sized?.w ?? plate.w)} x {drawnInches(sized?.h ?? plate.h)}</span><span class="hint">{SAY.reach}</span></td></tr>
          : <tr><th>Size</th><td class="row">{own("w")}<span>x</span>{own("h")}
          {!isWood && <><span>corners</span>
          <select aria-label="Corners" {...holds(withEnds(plate, chamfered ? "round" : "chamfer"))} value={chamfered ? "chamfer" : "round"} onChange={(e) => put(withEnds(plate, (e.target as HTMLSelectElement).value as keyof typeof ENDS))}>{Object.entries(ENDS).map(([k, w]) => <option value={k}>{w}</option>)}</select>
          {own(chamfered ? "c" : "r")}</>}</td></tr>}
        <tr><th>Thickness</th><td><label class="check"><input type="checkbox" aria-label="Thickness toward you" checked={plate.toward === true}
          onChange={(e) => put(withToward(plate, (e.target as HTMLInputElement).checked))} />
          {SAY.toward}</label></td></tr>
        <tr><th title={SAY.corner}>Corner at</th><td class="row">
          {(["X", "Y", "Z"] as const).map((a, k) => <>{<span>{a}</span>}{own(`at${k}`)}</>)}
        </td></tr>
      </tbody></table>

      <div class="cutouts">
        {corners && <>
          <div class="cut-head"><b>Corners</b><span class="hint">{SAY.corners}</span>
            <button disabled={!sized} onClick={() => { if (sized?.shape) put(cornerAfter(plate, corners.length - 1, sized, resolveDrawing)); }}>Add a corner</button>
          </div>
          {corners.map((_, i) => {
            return (
              <div class="cut-row" data-corner={i + 1}>
                <span class="n">{i + 1}</span><span>x</span>{own(`cx${i}`)}
                <span>y</span>{own(`cy${i}`)}
                <span>radius</span>{own(`cr${i}`)}
                <button aria-label={`Add a corner after ${i + 1}`} title={SAY.after} disabled={!sized}
                  onClick={() => { if (sized?.shape) move(cornerAfter(plate, i, sized, resolveDrawing), "corner", i, 1); }}>+</button>
                <button aria-label={`Take out corner ${i + 1}`} disabled={corners.length <= 3} title={corners.length <= 3 ? SAY.three : undefined}
                  onClick={() => move(withCorners(plate, corners.filter((_, k) => k !== i), resolveDrawing), "corner", i, -1)}>x</button>
              </div>);
          })}
        </>}
        <div class="cut-head"><b>Holes</b><span class="hint">from the lower-left corner</span>
          <button disabled={!sized} onClick={() => { if (sized) put({ ...plate, holes: [...holes, { x: sized.w / 2, y: sized.h / 2, d: 0.375 }] }); }}>Add a hole</button>
          {holes.length === 1 && <button disabled={!sized} title="Copy the hole to the other three corners, the same distance in from each edge"
            onClick={() => {
              const centre = sized?.holes?.[0];
              if (!sized || !centre) return;
              const o = holes[0]!, x = sized.w - centre.x, y = sized.h - centre.y;
              put({ ...plate, holes: [o, { ...o, x }, { ...o, y }, { ...o, x, y }] });
            }}>Copy to four corners</button>}
        </div>
        {holes.length >= 1 && <div class="cut-row pattern" role="group" aria-label="Hole pattern">
          <span>pattern from hole 1</span>
          <select aria-label="Pattern" value={pat.kind} onChange={(e) => setPat({ ...pat, kind: (e.target as HTMLSelectElement).value as Pattern["kind"] })}>
            <option value="across">a row across</option><option value="up">a row up</option><option value="grid">a grid</option><option value="circle">a bolt circle</option>
          </select>
          <input aria-label="How many" aria-invalid={badCount(pat.n) || undefined} class="num" type="number" min={1} step={1} value={pat.n} onInput={(e) => setPat({ ...pat, n: Number((e.target as HTMLInputElement).value) })} />
          {pat.kind === "grid" && <><span>by</span><input aria-label="Rows" aria-invalid={badCount(pat.m) || undefined} class="num" type="number" min={1} step={1} value={pat.m} onInput={(e) => setPat({ ...pat, m: Number((e.target as HTMLInputElement).value) })} /></>}
          {pat.kind === "circle"
            ? <><span>on a</span>{box("pdia", pat.dia, (dia) => setPat({ ...pat, dia }), "Bolt circle diameter")}<span>circle</span></>
            : <><span>every</span>{box("ps", pat.s, (s) => setPat({ ...pat, s }), "Spacing")}</>}
          {pat.kind === "grid" && <><span>rows every</span>{box("pt", pat.t, (t) => setPat({ ...pat, t }), "Row spacing")}</>}
          {/* A box that could not be read holds the pattern too (QA CODE-02): it would be made from the old value. */}
          <button disabled={!sized || said.length > (ed.bad.pattern ? 1 : 0)} title="Put the holes in the pattern from hole 1 (a bolt circle is centred on it); the other holes are replaced" onClick={() => {
            const o = sized?.holes?.[0];
            if (!o) return;
            try {
              const made = pat.kind === "across" ? holeRow(o, pat.n, pat.s) : pat.kind === "up" ? holeRow(o, pat.n, 0, pat.s)
                : pat.kind === "grid" ? holeGrid(o, pat.n, pat.m, pat.s, pat.t) : boltCircle(o, pat.n, pat.dia);
              const seed = holes[0]!;
              put({ ...plate, holes: made.map((h, i) => i === 0 && pat.kind !== "circle" ? seed : { ...h, d: seed.d }) }, /^h[xyd]\d+$/);
            } catch (e) { const t = (e as Error).message; setEd((x) => ({ ...x, bad: { ...x.bad, pattern: t } })); }
          }}>Make the pattern</button>
        </div>}
        {holes.map((o, i) => (
          <div class="cut-row" data-hole={i + 1}>
            <span class="n">{i + 1}</span><span>x</span>{box(`hx${i}`, o.x, (x) => put({ ...plate, holes: holes.map((h, k) => k === i ? { ...h, x } : h) }), `Hole ${i + 1} x`)}
            <span>y</span>{box(`hy${i}`, o.y, (y) => put({ ...plate, holes: holes.map((h, k) => k === i ? { ...h, y } : h) }), `Hole ${i + 1} y`)}
            <span>size</span>{box(`hd${i}`, o.d, (d) => put({ ...plate, holes: holes.map((h, k) => k === i ? { ...h, d } : h) }), `Hole ${i + 1} size`)}
            <button aria-label={`Take out hole ${i + 1}`} onClick={() => move({ ...plate, holes: holes.filter((_, k) => k !== i) }, "hole", i, -1)}>x</button>
          </div>))}
        <div class="cut-head"><b>Slots</b><span class="hint">by their centre; round ends</span>
          <button disabled={!sized} onClick={() => { if (sized) put({ ...plate, slots: [...slots, { x: sized.w / 2, y: sized.h / 2, w: 1.5, h: 0.375, r: 0.1875 }] }); }}>Add a slot</button>
        </div>
        {slots.map((o, i) => {
          const set = (c: Partial<typeof o>) => {
            const next = { ...plate, slots: slots.map((s, k) => k === i ? { ...s, ...c } : s) };
            if (c.w !== undefined || c.h !== undefined) {
              const size = sizedStep(next, resolveDrawing)?.slots?.[i];
              if (size && typeof next.slots[i]?.r !== "string") next.slots[i] = { ...next.slots[i]!, r: Math.min(size.w, size.h) / 2 };
            }
            put(next);
          };
          return (
            <div class="cut-row" data-slot={i + 1}>
              <span class="n">{i + 1}</span><span>x</span>{box(`sx${i}`, o.x, (x) => set({ x }), `Slot ${i + 1} x`)}
              <span>y</span>{box(`sy${i}`, o.y, (y) => set({ y }), `Slot ${i + 1} y`)}
              <span>long</span>{box(`sw${i}`, o.w, (w) => set({ w }), `Slot ${i + 1} length`)}
              <span>wide</span>{box(`sh${i}`, o.h, (h) => set({ h }), `Slot ${i + 1} width`)}
              <button aria-label={`Take out slot ${i + 1}`} onClick={() => move({ ...plate, slots: slots.filter((_, k) => k !== i) }, "slot", i, -1)}>x</button>
            </div>);
        })}
        {!corners && <><div class="cut-head"><b>Notches</b><span class="hint">square, into an edge; placed by their middle from the lower-left corner</span>
          <button disabled={!sized} onClick={() => { if (sized) put({ ...plate, notches: [...notches, { edge: "top", at: sized.w / 2, w: 1, depth: 0.5 }] }); }}>Add a notch</button>
        </div>
        {notches.map((o, i) => {
          const set = (c: Partial<DrawnNotch>) => put({ ...plate, notches: notches.map((n, k) => k === i ? { ...n, ...c } : n) });
          return (
            <div class="cut-row" data-notch={i + 1}>
              <span class="n">{i + 1}</span>
              <select aria-label={`Notch ${i + 1} edge`} value={o.edge} onChange={(e) => set({ edge: (e.target as HTMLSelectElement).value as PlateEdge })}>
                {(["bottom", "right", "top", "left"] as const).map((k) => <option value={k}>{k}</option>)}</select>
              <span>at</span>{box(`na${i}`, o.at, (at) => set({ at }), `Notch ${i + 1} at`)}
              <span>wide</span>{box(`nw${i}`, o.w, (w) => set({ w }), `Notch ${i + 1} width`)}
              <span>deep</span>{box(`nd${i}`, o.depth, (depth) => set({ depth }), `Notch ${i + 1} depth`)}
              <button aria-label={`Take out notch ${i + 1}`} onClick={() => { const { notches: _n, ...rest } = plate; const left = notches.filter((_, k) => k !== i); move(left.length ? { ...rest, notches: left } : rest, "notch", i, -1); }}>x</button>
            </div>);
        })}</>}
      </div>

      <div class="savebar">
        <button onClick={onCancel}>Cancel</button>
        <span class="count">{saving ? SAVING : ok ? "Ready" : said.length ? "Fix the size in red first" : ed.faceBad ? "Pick another face, or keep where it was" : "Fix the problem above first"}</span>
        <button class="primary" disabled={!ok || saving} onPointerDown={readTyped} onClick={onCommit}>{isNew ? SAY.make : SAY.update}</button>
      </div>
    </div>
  );
}

/**
 * The sketch as drawn, to scale, with its overall sizes, the corner radius, each hole's size and place from the
 * nearest edges, and each slot's length and width: the sizes a person checks against what they meant.
 */
export function SketchView({ plate }: { plate: DrawnPlate }) {
  const { w, h } = plate, r = Math.min(plate.r ?? 0, w / 2, h / 2);
  const pad = Math.max(w, h) * 0.28 + 0.6;
  const vb = [-pad, -pad * 0.7, w + pad * 1.7, h + pad * 2];
  const Y = (y: number) => h - y; // the sketch's y runs up; the drawing's runs down
  // The text is set from the screen, not the plate: 12 screen px whatever the plate's size (QA A11Y-06). `px` is how
  // many screen px one inch of the sketch takes, measured from the box the sketch fills; the layout never goes
  // below the text's own size, so a small plate's labels still clear each other.
  const ref = useRef<SVGSVGElement>(null);
  const [px, setPx] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => { const b = el.getBoundingClientRect(); if (b.width > 0 && b.height > 0) setPx(Math.min(b.width / vb[2]!, b.height / vb[3]!)); };
    measure();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [vb[2], vb[3]]);
  const tu = px > 0 ? 12 / px : Math.max(w, h) / 16;
  const fs = Math.max(Math.max(w, h) / 16, tu);
  // A chamfered or notched plate (END-RESULT B9) is drawn from its exact outline, as the laser cuts it.
  let shaped: string | null = null;
  try { const o = drawnOutline(plate); if (o) shaped = `M${o.outer.flatMap((g) => segPoints(g, 96)).map((q) => `${q[0]},${Y(q[1])}`).join(" L")} Z`; } catch { shaped = null; }
  const outline = shaped ?? `M${r},${Y(0)} H${w - r} A${r},${r} 0 0 0 ${w},${Y(r)} V${Y(h - r)} A${r},${r} 0 0 0 ${w - r},${Y(h)} H${r} A${r},${r} 0 0 0 0,${Y(h - r)} V${Y(r)} A${r},${r} 0 0 0 ${r},${Y(0)} Z`;
  const holes = plate.holes ?? [], slots = plate.slots ?? [];
  const sizes = [...new Set(holes.map((o) => o.d))];
  return (
    <svg ref={ref} class="sketch-view" viewBox={vb.join(" ")} role="img" aria-label={`Sketch of ${plate.name}: ${fr(w)} by ${fr(h)}, ${holes.length} holes, ${slots.length} slots`}>
      <defs><marker id="arrow" viewBox="0 0 10 10" refX="10" refY="5" markerUnits="userSpaceOnUse" markerWidth={fs * 0.55} markerHeight={fs * 0.55} orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="sk-dim-ink" /></marker></defs>
      <path d={outline} class="sk-outline" />
      {holes.map((o) => <circle cx={o.x} cy={Y(o.y)} r={o.d / 2} class="sk-cut" />)}
      {(plate.shape ?? []).map((p, i) => <text x={p.x} y={Y(p.y)} dx={fs * 0.3} dy={-fs * 0.3} class="sk-dim-text small" font-size={tu} data-corner-mark={i + 1}>{i + 1}</text>)}
      {slots.map((o) => <rect x={o.x - o.w / 2} y={Y(o.y) - o.h / 2} width={o.w} height={o.h} rx={o.r} class="sk-cut" />)}
      {/* overall width, under the plate; height, to its right; thin extension lines from the plate to each */}
      <path d={`M0,${h + fs * 0.3} V${h + pad * 0.55} M${w},${h + fs * 0.3} V${h + pad * 0.55} M${w + fs * 0.3},0 H${w + pad * 0.55} M${w + fs * 0.3},${h} H${w + pad * 0.55}`} class="sk-dim ext" />
      <line x1={0} y1={h + pad * 0.45} x2={w} y2={h + pad * 0.45} class="sk-dim" marker-start="url(#arrow)" marker-end="url(#arrow)" />
      <text x={w / 2} y={h + pad * 0.45 - fs * 0.4} class="sk-dim-text" text-anchor="middle" font-size={tu}>{fr(w)}</text>
      <line x1={w + pad * 0.45} y1={0} x2={w + pad * 0.45} y2={h} class="sk-dim" marker-start="url(#arrow)" marker-end="url(#arrow)" />
      <text x={w + pad * 0.45 + fs * 0.4} y={h / 2} class="sk-dim-text" font-size={tu} dominant-baseline="middle">{fr(h)}</text>
      {r > 0 && <text x={w} y={-fs * 0.6} class="sk-dim-text" font-size={tu} text-anchor="end">R {fr(r)} corners</text>}
      {plate.grain && <text x={0} y={-fs * 0.6} class="sk-dim-text" font-size={tu} data-grain>grain {plate.grain}</text>}
      {(plate.chamfer ?? 0) > 0 && <text x={w} y={-fs * 0.6} class="sk-dim-text" font-size={tu} text-anchor="end">{fr(plate.chamfer!)} x 45 chamfers</text>}
      {sizes.map((d, k) => {
        const n = holes.filter((o) => o.d === d).length;
        return <text x={w / 2} y={h + pad * 0.45 + fs * (1.9 + k * 1.15)} class="sk-dim-text" font-size={tu} text-anchor="middle">{n > 1 ? `${n} x ` : ""}{fr(d)} hole{n > 1 ? "s" : ""}</text>;
      })}
      {slots.map((o) => <text x={o.x} y={Y(o.y) - o.h / 2 - fs * 0.4} class="sk-dim-text small" font-size={tu} text-anchor="middle">{fr(o.w)} x {fr(o.h)} slot</text>)}
    </svg>
  );
}
