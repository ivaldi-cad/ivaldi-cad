// Draw a member (END-RESULT step 2, WORKLIST C1, 12 Dec 2026): a tube, angle, channel or strap from one point to another,
// its sizes typed in inches or fractions and checked as typed by the code the design file is checked with (core
// checkDrawn). The line is the profile's middle, or an angle's heel; the profile stands upright and turns about the line
// a quarter at a time. Both ends square for now (mitres are WORKLIST C2). It saves with the plates as the next version.
import { useMemo } from "preact/hooks";
import { checkDrawn, isMemberStock, MEMBER_ENDS, memberFrame, snapEnd, type SnapTo, type Drawn, type DrawnMember, type MemberEnd, type RectFrame, type SketchPlane, type Turn } from "@gerarden-cad/core/drawn";
import { FINISH_WORDS, type Finish } from "@gerarden-cad/core/part";
import { fractionWithDecimal } from "@gerarden-cad/core/units";
import { STOCK } from "@gerarden-cad/core/stock";
import { SaveBar, type SaveAnswer, type SaveFor, type SaveForm, type SetSaveForm } from "./params.tsx";
import { drop, HELD, howToFix, readTyped, refusals, SAVING, sizeBox, sizedStep, type Ed, type ResolveDrawing, type Update } from "./boxes.tsx";

/** The profiles a member can be sawn from, by kind, as the stock list names them; the slide plate is not one (QA CODE-05). */
const PROFILES = (["tube", "angle", "channel", "strap"] as const).map((k) => [k, [...STOCK.values()].filter((s) => s.kind === k && isMemberStock(s)).map((s) => ({ id: s.id, label: s.label }))] as const);
const KIND_WORDS = { tube: "Tube", angle: "Angle", channel: "Channel", strap: "Strap" } as const;
/**
 * A length as said: to the sixteenth, with the exact decimal after it when it is off the sixteenths (a snapped or typed
 * 24.03 shows "24 [24.03]"), as the cut list says it (QA BUG-08); the boxes show sizes the same way (boxes.tsx).
 */
const said = (x: number) => fractionWithDecimal(x);
const END_WORDS: Record<MemberEnd, string> = {
  square: "square", "45 long top": "45, long point on top", "45 long bottom": "45, long point on the bottom",
  "45 long left": "45, long point on the left", "45 long right": "45, long point on the right",
};
const TUBES = [...STOCK.values()].filter((s) => s.kind === "tube").map((s) => ({ id: s.id, label: s.label }));

/** A new member beside the piece, 24 long along X, of 1x1 tube. */
export function newMember(n: number, right: number): DrawnMember {
  const x = Math.ceil(right) + 6;
  return { kind: "member", name: `Member ${n}`, stock: "tube 1x1 16ga", from: [x, 0.5, 0.5], to: [x + 24, 0.5, 0.5] };
}

/** A new frame beside the piece: a 24 x 24 rectangle on the front, of 1x1 tube. */
export function newFrame(n: number, right: number): RectFrame {
  return { name: `Frame ${n}`, stock: "tube 1x1 16ga", plane: "front", at: [Math.ceil(right) + 6, 0, 0], w: 24, h: 24 };
}

export function Members({ members, saved, ed, setEd, others, resolveDrawing, isNew, frame, setFrame, frameMade, onOpen, onTakeOut, onCancel, onCommit, onFrame, onFrameCancel, onFrameMake, refused, elsewhere, onUndo, onSave, saving, saveFor, first, form, setForm, drawHeld }: {
  members: DrawnMember[]; saved: DrawnMember[];
  /** The member being drawn, kept by the app; null when none is. */
  ed: Ed<DrawnMember> | null; setEd: Update<Ed<DrawnMember>>;
  /** The design's other drawn parts, plates and members, so a member's name is checked against theirs too. */
  others: Drawn[];
  resolveDrawing: ResolveDrawing;
  isNew: boolean;
  /** A frame from a rectangle (WORKLIST C4) being drawn, kept by the app, and the four tubes it makes (or why not). */
  frame: Ed<RectFrame> | null; setFrame: Update<Ed<RectFrame>>; frameMade: { ms: DrawnMember[]; why: string };
  onOpen: (m: DrawnMember | null) => void; onTakeOut: (m: DrawnMember) => void; onCancel: () => void; onCommit: () => void;
  onFrame: () => void; onFrameCancel: () => void; onFrameMake: () => void;
  refused: string; elsewhere: number; onUndo: () => void;
  onSave: (by: string, why: string, as?: SaveFor) => Promise<SaveAnswer>; saving: boolean; saveFor?: { item: string } | undefined; first?: boolean | undefined;
  form: SaveForm; setForm: SetSaveForm;
  /** A new member or frame waits until the design just picked is built (QA review R11). */
  drawHeld: boolean;
}) {
  const m = ed?.item ?? null;
  const problem = useMemo(() => {
    if (!m) return "";
    try { checkDrawn(resolveDrawing([...others, m])); return ""; } catch (e) { return (e as Error).message; }
  }, [m, others, resolveDrawing]);
  const changes = JSON.stringify(members) === JSON.stringify(saved) ? 0 : 1;
  const label = (id: string) => STOCK.get(id)?.label ?? id;
  const len = (x: DrawnMember) => { try { return said(memberFrame(resolveDrawing([x])[0]!).length); } catch { return "?"; } };

  if (!ed || !m) {
    const fb = (key: string, now: number, set: (x: number) => void, words: string) => sizeBox(frame!, setFrame, key, now, set, words);
    const putFrame = (f: RectFrame) => setFrame((e) => ({ ...e, item: f }));
    const fsaid = frame ? refusals(frame) : [];
    return (
      <div class="sketch members">
        <p class="hint">Draw a member: a tube, angle, channel or strap from one point to another. It goes to the saw list, the weight and the checks like any part.</p>
        <button class="primary" data-panel-draw="member" disabled={drawHeld} title={drawHeld ? HELD : undefined} onClick={() => onOpen(null)}>Draw a member</button>
        <button data-draw-frame disabled={drawHeld} title={drawHeld ? HELD : undefined} onClick={onFrame}>Draw a frame</button>
        {frame && <div class="frame-form" role="group" aria-label="Frame from a rectangle">
          <p class="hint">A rectangle drawn like a plate (its lower-left corner, its width and height), made into four tubes mitred at the corners, long points outside.</p>
          <table class="props"><tbody>
            <tr><th>Name</th><td><input aria-label="Frame name" value={frame.item.name} onInput={(e) => putFrame({ ...frame.item, name: (e.target as HTMLInputElement).value })} /></td></tr>
            <tr><th>Tube</th><td><select aria-label="Frame tube" value={frame.item.stock} onChange={(e) => putFrame({ ...frame.item, stock: (e.target as HTMLSelectElement).value })}>
              {TUBES.map((t) => <option value={t.id}>{t.label}</option>)}</select></td></tr>
            <tr><th>Drawn on</th><td><select aria-label="Frame plane" value={frame.item.plane} onChange={(e) => putFrame({ ...frame.item, plane: (e.target as HTMLSelectElement).value as SketchPlane })}>
              <option value="front">the front</option><option value="top">the top</option><option value="side">the side</option></select></td></tr>
            <tr><th>Size</th><td class="row">{fb("fw", frame.item.w, (w) => putFrame({ ...frame.item, w }), "Frame width")}<span>x</span>{fb("fh", frame.item.h, (h) => putFrame({ ...frame.item, h }), "Frame height")}</td></tr>
            <tr><th>Corner at</th><td class="row">{(["X", "Y", "Z"] as const).map((a, j) => <>{<span>{a}</span>}{fb(`fa${j}`, frame.item.at[j]!, (x) => { const at = [...frame.item.at] as [number, number, number]; at[j] = x; putFrame({ ...frame.item, at }); }, `Frame corner ${a}`)}</>)}</td></tr>
          </tbody></table>
          {fsaid.map((t) => <p class="refusal" role="alert">{t}</p>)}
          {frameMade.why && <p class="refusal" role="alert">{frameMade.why}</p>}
          <div class="savebar"><button onClick={onFrameCancel}>Cancel</button><span class="count" />
            <button class="primary" disabled={!frameMade.ms.length || fsaid.length > 0 || saving} title={saving ? SAVING : undefined} onPointerDown={readTyped} onClick={onFrameMake}>Make the frame</button></div>
        </div>}
        {members.length > 0 && <table class="list drawn"><thead><tr><th>Member</th><th>Length</th><th /></tr></thead><tbody>
          {members.map((x) => (
            <tr>
              <td>{x.name}{!saved.some((s) => JSON.stringify(s) === JSON.stringify(x)) && <span class="unsaved"> (not saved)</span>}</td>
              <td>{len(x)}, {label(x.stock)}</td>
              <td class="acts"><button onClick={() => onOpen(x)}>Edit</button>
                <button disabled={saving} onClick={() => onTakeOut(x)}>Take out</button></td>
            </tr>))}
        </tbody></table>}
        {refused && <p class="refusal" role="alert">{refused}</p>}
        <SaveBar count={changes + elsewhere} held={!!refused} onUndo={onUndo} onSave={onSave} saving={saving} saveFor={saveFor} first={first} form={form} setForm={setForm} />
      </div>
    );
  }

  const put = (x: DrawnMember) => setEd((e) => drop({ ...e, item: x }, (k) => k === "snap"));
  const box = (key: string, now: number, set: (x: number) => void, words: string) => sizeBox(ed, setEd, key, now, set, words);
  const bad = refusals(ed);
  const ok = !problem && bad.length === 0;
  // Snap this end (WORKLIST C3): onto another member's end, its real end (QA BUG-07, Dave 2026-12-12: mitred ends meet
  // long point to long point, otherwise it butts square against the other's side, flush with its end), or butted to its
  // nearest face.
  const targets = members.filter((x) => x !== ed.orig);
  const snap = (k: "from" | "to", choice: string) => {
    const [i, how] = choice.split(":");
    const target = targets[Number(i)];
    if (!target) return;
    let p: [number, number, number];
    try {
      const [current, other] = resolveDrawing([m, target]);
      p = snapEnd(current!, k, other!, how as SnapTo);
    } catch (e) { const t = (e as Error).message; setEd((x) => ({ ...x, bad: { ...x.bad, snap: t } })); return; }
    setEd((x) => drop({ ...x, item: { ...m, [k]: p } }, (key) => key === "snap" || key.startsWith(k)));
  };
  const end = (k: "from" | "to", word: string) => (
    <tr><th>{word}</th><td class="row">
      {(["X", "Y", "Z"] as const).map((a, j) => <>{<span>{a}</span>}{box(`${k}${j}`, m[k][j]!, (v) => { const p = [...m[k]] as [number, number, number]; p[j] = v; put({ ...m, [k]: p }); }, `${word} ${a}`)}</>)}
      {targets.length > 0 && <select aria-label={`Snap ${word.toLowerCase()} end`} value="" onChange={(e) => snap(k, (e.target as HTMLSelectElement).value)}>
        <option value="">snap to...</option>
        {targets.flatMap((o, i) => [<option value={`${i}:from`}>{o.name}: its from end (long point)</option>, <option value={`${i}:to`}>{o.name}: its to end (long point)</option>,
          <option value={`${i}:face`}>{o.name}: its nearest face</option>])}</select>}
    </td></tr>
  );
  return (
    <div class="sketch members">
      <div class="sketch-head"><b>{isNew ? "New member" : `Editing ${ed.orig?.name ?? m.name}`}</b>
        <span class="hint" data-length>{len(m)} long</span></div>
      {bad.map((t) => <p class="refusal" role="alert">{t}</p>)}
      {problem && <p class="refusal" role="alert">{howToFix(problem)}</p>}
      <table class="props"><tbody>
        <tr><th><label for="member-name">Name</label></th><td><input id="member-name" aria-label="Name" value={m.name} onInput={(e) => put({ ...m, name: (e.target as HTMLInputElement).value })} /></td></tr>
        <tr><th>Material</th><td><select aria-label="Material" value={m.stock} onChange={(e) => put({ ...m, stock: (e.target as HTMLSelectElement).value })}>
          {PROFILES.map(([k, list]) => <optgroup label={KIND_WORDS[k]}>{list.map((s) => <option value={s.id}>{s.label}</option>)}</optgroup>)}</select></td></tr>
        <tr><th>Finish</th><td><select aria-label="Finish" value={m.finish ?? "raw"} onChange={(e) => put({ ...m, finish: (e.target as HTMLSelectElement).value as Finish })}>
          {Object.entries(FINISH_WORDS).map(([k, w]) => <option value={k}>{w}</option>)}</select></td></tr>
        {end("from", "From")}
        {end("to", "To")}
        <tr><th title="The line is the profile's middle (an angle's heel); its height stands as near upright as the line allows">Turned</th><td>
          <select aria-label="Turned" value={String(m.turn ?? 0)} onChange={(e) => { const t = Number((e.target as HTMLSelectElement).value) as Turn; const { turn: _t, ...rest } = m; put(t ? { ...rest, turn: t } : rest); }}>
            {[0, 90, 180, 270].map((t) => <option value={String(t)}>{t === 0 ? "upright" : `a ${t === 90 ? "quarter" : t === 180 ? "half" : "three quarter"} turn`}</option>)}</select>
          <span class="hint"> about its line</span></td></tr>
        {(["From", "To"] as const).map((w, k) => <tr><th>{w} end</th><td>
          <select aria-label={`${w} end`} value={(m.ends ?? ["square", "square"])[k]} onChange={(e) => {
            const ends = [...(m.ends ?? ["square", "square"])] as [MemberEnd, MemberEnd]; ends[k] = (e.target as HTMLSelectElement).value as MemberEnd;
            const { ends: _e, ...rest } = m; put(ends.every((x) => x === "square") ? rest : { ...rest, ends });
          }}>{MEMBER_ENDS.map((x) => <option value={x}>{END_WORDS[x]}</option>)}</select></td></tr>)}
      </tbody></table>
      <div class="savebar">
        <button onClick={onCancel}>Cancel</button>
        <span class="count">{saving ? SAVING : ok ? "Ready" : bad.length ? "Fix the size in red first" : "Fix the problem above first"}</span>
        <button class="primary" disabled={!ok || saving} onPointerDown={readTyped} onClick={onCommit}>{isNew ? "Make it a part" : "Update the part"}</button>
      </div>
    </div>
  );
}
