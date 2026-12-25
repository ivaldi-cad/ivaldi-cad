// Draw a member (END-RESULT step 2, WORKLIST C1, 12 Dec 2026): a tube, angle, channel or strap from one point to another,
// its sizes typed in inches or fractions and checked as typed by the code the design file is checked with (core
// checkDrawn). The line is the profile's middle, or an angle's heel; the profile stands upright and turns about the line
// a quarter at a time. Both ends square for now (mitres are WORKLIST C2). It saves with the plates as the next version.
import { useMemo } from "preact/hooks";
import { MEMBER_ENDS, type Drawn, type DrawnMember, type MemberEnd, type RectFrame, type SketchPlane, type SnapTo, type Turn } from "@gerarden-cad/core/drawn";
import { FINISH_WORDS, type Finish } from "@gerarden-cad/core/part";
import { STOCK } from "@gerarden-cad/core/stock";
import { SaveBar, type SaveAnswer, type SaveFor, type SaveForm, type SetSaveForm } from "./params.tsx";
import { drop, HELD, howToFix, readTyped, refusals, SAVING, sizeBox, type Ed, type ResolveDrawing, type Update } from "./boxes.tsx";
import { END_WORDS, endsOf, FRAME_PLANES, KIND_WORDS, lengthSaid, memberProblem, profiles, SNAP_WORDS, snapped, stepped, tubes, TURN_WORDS, withCut, withTurn } from "./member.ts";
export { newFrame, newMember } from "./member.ts";

export function Members({ members, saved, ed, setEd: upMember, others, resolveDrawing, isNew, frame, setFrame: upFrame, frameMade, onOpen, onTakeOut, onCancel, onCommit, onFrame, onFrameCancel, onFrameMake, refused, elsewhere, onUndo, onSave, saving, saveFor, first, form, setForm, drawHeld }: {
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
  // Each change here is one step of the Undo the new screen has while a part is open.
  const setEd = (f: (e: Ed<DrawnMember>) => Ed<DrawnMember>, group?: string) => upMember((e) => stepped(f(e), e, group)), setFrame = (f: (e: Ed<RectFrame>) => Ed<RectFrame>, group?: string) => upFrame((e) => stepped(f(e), e, group));
  const problem = useMemo(() => (m ? memberProblem(m, others, resolveDrawing) : ""), [m, others, resolveDrawing]);
  const changes = JSON.stringify(members) === JSON.stringify(saved) ? 0 : 1;
  const label = (id: string) => STOCK.get(id)?.label ?? id;
  const len = (x: DrawnMember) => lengthSaid(x, resolveDrawing);

  if (!ed || !m) {
    const fb = (key: string, now: number, set: (x: number) => void, words: string) => sizeBox(frame!, setFrame, key, now, set, words);
    const putFrame = (f: RectFrame, group?: string) => setFrame((e) => ({ ...e, item: f }), group);
    const fsaid = frame ? refusals(frame) : [];
    return (
      <div class="sketch members">
        <p class="hint">Draw a member: a tube, angle, channel or strap from one point to another. It goes to the saw list, the weight and the checks like any part.</p>
        <button class="primary" data-panel-draw="member" disabled={drawHeld} title={drawHeld ? HELD : undefined} onClick={() => onOpen(null)}>Draw a member</button>
        <button data-draw-frame disabled={drawHeld} title={drawHeld ? HELD : undefined} onClick={onFrame}>Draw a frame</button>
        {frame && <div class="frame-form" role="group" aria-label="Frame from a rectangle">
          <p class="hint">A rectangle drawn like a plate (its lower-left corner, its width and height), made into four tubes mitred at the corners, long points outside.</p>
          <table class="props"><tbody>
            <tr><th>Name</th><td><input aria-label="Frame name" value={frame.item.name} onInput={(e) => putFrame({ ...frame.item, name: (e.target as HTMLInputElement).value }, "name")} /></td></tr>
            <tr><th>Tube</th><td><select aria-label="Frame tube" value={frame.item.stock} onChange={(e) => putFrame({ ...frame.item, stock: (e.target as HTMLSelectElement).value })}>
              {tubes().map((t) => <option value={t.id}>{t.label}</option>)}</select></td></tr>
            <tr><th>Drawn on</th><td><select aria-label="Frame plane" value={frame.item.plane} onChange={(e) => putFrame({ ...frame.item, plane: (e.target as HTMLSelectElement).value as SketchPlane })}>
              {FRAME_PLANES.map(([k, w]) => <option value={k}>{w}</option>)}</select></td></tr>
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

  const put = (x: DrawnMember, group?: string) => setEd((e) => drop({ ...e, item: x }, (k) => k === "snap"), group);
  const box = (key: string, now: number, set: (x: number) => void, words: string) => sizeBox(ed, setEd, key, now, set, words);
  const bad = refusals(ed);
  const ok = !problem && bad.length === 0;
  const targets = members.filter((x) => x !== ed.orig);
  const snap = (k: "from" | "to", choice: string) => {
    const [i, how] = choice.split(":");
    const target = targets[Number(i)];
    if (!target) return;
    let next: DrawnMember;
    try { next = snapped(m, k, target, how as SnapTo, resolveDrawing); } catch (e) { const t = (e as Error).message; setEd((x) => ({ ...x, bad: { ...x.bad, snap: t } })); return; }
    setEd((x) => drop({ ...x, item: next }, (key) => key === "snap" || key.startsWith(k)));
  };
  const end = (k: "from" | "to", word: string) => (
    <tr><th>{word}</th><td class="row">
      {(["X", "Y", "Z"] as const).map((a, j) => <>{<span>{a}</span>}{box(`${k}${j}`, m[k][j]!, (v) => { const p = [...m[k]] as [number, number, number]; p[j] = v; put({ ...m, [k]: p }); }, `${word} ${a}`)}</>)}
      {targets.length > 0 && <select aria-label={`Snap ${word.toLowerCase()} end`} value="" onChange={(e) => snap(k, (e.target as HTMLSelectElement).value)}>
        <option value="">snap to...</option>
        {targets.flatMap((o, i) => SNAP_WORDS.map(([how, words]) => <option value={`${i}:${how}`}>{o.name}: {words}</option>))}</select>}
    </td></tr>
  );
  return (
    <div class="sketch members">
      <div class="sketch-head"><b>{isNew ? "New member" : `Editing ${ed.orig?.name ?? m.name}`}</b>
        <span class="hint" data-length>{len(m)} long</span></div>
      {bad.map((t) => <p class="refusal" role="alert">{t}</p>)}
      {problem && <p class="refusal" role="alert">{howToFix(problem)}</p>}
      <table class="props"><tbody>
        <tr><th><label for="member-name">Name</label></th><td><input id="member-name" aria-label="Name" value={m.name} onInput={(e) => put({ ...m, name: (e.target as HTMLInputElement).value }, "name")} /></td></tr>
        <tr><th>Material</th><td><select aria-label="Material" value={m.stock} onChange={(e) => put({ ...m, stock: (e.target as HTMLSelectElement).value })}>
          {profiles().map(([k, list]) => <optgroup label={KIND_WORDS[k]}>{list.map((s) => <option value={s.id}>{s.label}</option>)}</optgroup>)}</select></td></tr>
        <tr><th>Finish</th><td><select aria-label="Finish" value={m.finish ?? "raw"} onChange={(e) => put({ ...m, finish: (e.target as HTMLSelectElement).value as Finish })}>
          {Object.entries(FINISH_WORDS).map(([k, w]) => <option value={k}>{w}</option>)}</select></td></tr>
        {end("from", "From")}
        {end("to", "To")}
        <tr><th title="The line is the profile's middle (an angle's heel); its height stands as near upright as the line allows">Turned</th><td>
          <select aria-label="Turned" value={String(m.turn ?? 0)} onChange={(e) => put(withTurn(m, Number((e.target as HTMLSelectElement).value) as Turn))}>
            {TURN_WORDS.map(([t, w]) => <option value={String(t)}>{w}</option>)}</select>
          <span class="hint"> about its line</span></td></tr>
        {(["From", "To"] as const).map((w, k) => <tr><th>{w} end</th><td>
          <select aria-label={`${w} end`} value={endsOf(m)[k]} onChange={(e) => put(withCut(m, k, (e.target as HTMLSelectElement).value as MemberEnd))}>{MEMBER_ENDS.map((x) => <option value={x}>{END_WORDS[x]}</option>)}</select></td></tr>)}
      </tbody></table>
      <div class="savebar">
        <button onClick={onCancel}>Cancel</button>
        <span class="count">{saving ? SAVING : ok ? "Ready" : bad.length ? "Fix the size in red first" : "Fix the problem above first"}</span>
        <button class="primary" disabled={!ok || saving} onPointerDown={readTyped} onClick={onCommit}>{isNew ? "Make it a part" : "Update the part"}</button>
      </div>
    </div>
  );
}
