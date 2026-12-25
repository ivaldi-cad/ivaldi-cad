// A plate being drawn (step S4, piece A1): its width and height stand on it in the view, and one small panel holds the rest.
// The plate itself is the app's own (state.tsx, plateEd), the same one the old screen draws, and what it takes and refuses is
// in ../plate.ts; this file only shows it. Step 2.9e gives it a place with the mouse (draw.tsx, putPlate).
import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { FINISH_WORDS, type Finish } from "@gerarden-cad/core/part";
import type { DrawnPlate } from "@gerarden-cad/core/drawn";
import { drawnInches, howToFix, refusals, SAVING, sizedStep } from "../editing.ts";
import { biteWords, bitesInto, boxName, boxText, changed, cornerAfter, cutKeys, groupOf, isPat, losesWords, noRepeat, patText, takeOutCut, ENDS, GRAIN_ASK, GRAIN_WORDS, hidesRed, isChamfered, isWood, keepPlace, moveRows, PLANES, plateProblem, prune, SAY, SHAPES, settleAll, settleBox, sheets, sitsOn, travel, typeBox, withCorners, withEnds, withGrain, withOutline, withStock, withToward, woods, type Before, type PlateEd } from "../plate.ts";
import type { Ctx } from "../state.tsx";
import { CutPanel, CutView } from "./cuts.tsx";
import { askFace, flat, lookPlate, putPlate } from "./draw.tsx";
import "./make.css";
import { At, ruled, Size } from "./marks.tsx";
import { at3, pixel, type Lens, type P2 } from "./page.ts";
import { Pane } from "./panes.tsx";
import type { Screen } from "./screen.ts";

const APART = { x: 90, y: 40 }; // CAD: pixels: nearer than this the two size boxes would touch, as when the plate is seen on its edge
const CLEAR = 64; // CAD: pixels a plate keeps from the panels and the window's sides, so its sizes fit beside it
const MARK = 14; // CAD: pixels a corner's number stands off the corner
const FEWEST = 3; // CAD: the corners a plate cannot go under
const find = (what: string) => document.querySelector<HTMLElement>(what);
const PANEL = ".nx [data-pane=plate]";
const Row = ({ name, children }: { name: string; children: ComponentChildren }) => <div class="prow"><span>{name}</span>{children}</div>;

export function Plating({ c, s, lens, ed }: { c: Ctx; s: Screen; lens: Lens | null; ed: PlateEd }) {
  const { item: plate, orig } = ed, resolve = c.resolveDrawing, isNew = c.isNewEd(ed), wood = isWood(plate.stock);
  const sized = useMemo(() => sizedStep(plate, resolve), [plate, resolve]);
  const problem = useMemo(() => plateProblem(plate, orig, c.drawn, resolve), [plate, orig, c.drawn, resolve]);
  const into = useMemo(() => bitesInto(ed, sized), [ed.onFace, sized]);
  const [more, setMore] = useState(false), hand = useRef<Before | null>(null), said = refusals(ed);
  const act = (f: (e: PlateEd) => PlateEd, group?: string) => c.upPlate((e) => changed(f(e), e, group));
  const put = (p: DrawnPlate, group?: string) => act((e) => prune({ ...e, item: p }), group);
  /** Another material or shape. The cut-outs that would go with it are named first; a no leaves the plate, and the list (it was at now), as they were. */
  const turn = (p: DrawnPlate, list: HTMLSelectElement, now: string) => { const asks = losesWords(plate, p); if (!asks || window.confirm(`${asks} Undo brings back what goes.`)) put(p); else list.value = now; };

  const type = (key: string) => (text: string) => {
    if (hand.current?.key !== key) hand.current = { key, was: ed };
    const { was } = hand.current;
    c.upPlate((e) => changed(typeBox(e, key, text, was, resolve), e, groupOf(was, key)));
  };
  const leave = (key: string) => () => {
    const was = hand.current?.key === key ? hand.current.was : null;
    hand.current = null;
    if (was) c.upPlate((e) => { const next = settleBox(e, key, was, resolve), same = next.item === was.item && next.pat === was.pat && !(key in next.bad); return same ? { ...next, past: was.past, ahead: was.ahead, group: was.group } : { ...next, group: groupOf(was, key) === was.group ? was.group : undefined }; });
  };
  const away = () => { if (ed.looked) c.viewer.current?.view("iso"); };
  const cancel = () => {
    if (!c.mayDrop(ed, "plate", isNew)) return;
    away();
    c.setFacing(false); s.pick({}); c.setPlateEd(null); c.setTab("part");
    c.focusLater(() => (isNew ? null : find(`.nx [data-step=${JSON.stringify(orig!.name)}]`)) ?? find(".nx .bar [data-tool=plate]"));
  };
  const finish = () => {
    if (c.saving || c.drawHeld) return;
    const next = settleAll(ed, hand.current, resolve), wrong = !!next.repeat || !!next.faceBad || refusals(next).length > 0 || !!plateProblem(next.item, orig, c.drawn, resolve);
    hand.current = null;
    if (wrong) {
      c.upPlate(() => next);
      return c.focusLater(() => (next.repeat ? find(`${PANEL} [data-make-pattern]:enabled`) : next.faceBad ? find(`${PANEL} [data-keep-place]`) : null) ?? find(`.floats.free .err, ${PANEL} .err`) ?? (isWood(next.item.stock) && !next.item.grain ? find(`${PANEL} [aria-label=Grain]`) : find(`${PANEL} [aria-label=Name]`)));
    }
    c.setFacing(false); s.pick({}); // the face it was put on was picked for this plate alone
    away();
    c.commit(isNew ? null : orig, [next.item]);
    c.setPlateEd(null); c.setTab("part"); s.say(null);
    c.focusLater(() => find(`.nx [data-step=${JSON.stringify(next.item.name)}]`));
  };
  const add = (kind: string | undefined) => c.focusLater(() => find(`${PANEL} [data-add=${kind ?? "hole"}]`));
  /** The cut-out that is open is right: it closes, and the keyboard is back at the button that adds one. */
  const keep = () => {
    const next = settleAll(ed, hand.current, resolve), { on } = next;
    hand.current = null;
    if (!on || cutKeys(on.kind, on.i).some((k) => k in next.bad)) return c.upPlate(() => next);
    c.upPlate(() => ({ ...next, on: undefined, group: undefined })); add(on.kind);
  };
  /** Escape goes one step back: what is typed in the box goes first, then what is being placed, repeated or open, then the plate, and the app asks before that is lost. */
  const back = () => {
    const key = hand.current?.key ?? Object.keys(ed.typed).find((k) => document.activeElement?.getAttribute("aria-label") === boxName(k));
    if (key) { const was = hand.current?.was ?? ed; hand.current = null; return c.upPlate(() => prune(was, new RegExp(`^${key}$`))); }
    if (!ed.aim && !ed.repeat && !ed.on) return cancel();
    if (ed.aim) s.say(null);
    add(ed.aim ?? ed.on?.kind);
    c.upPlate((e) => (e.aim ? { ...e, aim: undefined } : e.repeat ? noRepeat(e) : { ...e, on: undefined, group: undefined }));
  };
  /** One change back or forward, whole: a hole with its sizes, never one key. */
  const go = (way: "past" | "ahead") => {
    hand.current = null;
    c.upPlate((e) => travel(e, way));
    c.focusLater(() => (document.activeElement === document.body || !document.activeElement ? find(`${PANEL} [data-add]`) : document.activeElement as HTMLElement));
  };
  const now = { c, s, lens, sized, ed, back, finish, keep, go, act }, latest = useRef(now);
  latest.current = now;
  // Before the frame's own keys: a menu, the search, a face being picked and the other panels keep theirs.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const { c, s, ed, back, finish, keep, go: travel, act } = latest.current, t = e.target as HTMLElement, pane = t.closest<HTMLElement>("[data-pane]")?.dataset.pane ?? "plate";
      if (e.isComposing || e.altKey || s.pop || s.menu || c.menu || s.finding || pane !== "plate") return;
      const way = e.ctrlKey || e.metaKey ? ({ z: e.shiftKey ? "ahead" : "past", y: "ahead" } as const)[e.key.toLowerCase()] : undefined, typing = /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName);
      if (way && !c.facing && ed[way]?.length) { e.preventDefault(); e.stopPropagation(); return travel(way); }
      if (e.ctrlKey || e.metaKey) return;
      if (e.key === "Delete" && ed.on && !typing) { e.preventDefault(); e.stopPropagation(); const { kind, i } = ed.on; return act((x) => takeOutCut(x, kind, i)); }
      if (e.key === "Enter" && t.closest(".cutcard, .cutsizes")) { e.preventDefault(); e.stopPropagation(); return keep(); }
      const go = e.key === "Escape" && !c.facing && !c.measuring ? back : e.key === "Enter" && !e.repeat && /^(INPUT|SELECT|CANVAS|BODY)$/.test(t.tagName) ? finish : null;
      if (!go) return;
      e.preventDefault(); e.stopPropagation();
      go();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, []);
  // The view frames the plate again when a new size or place brings it under a panel or against the window's side.
  useEffect(() => {
    const host = c.host.current!;
    let ask = 0;
    const o = new MutationObserver(() => {
      cancelAnimationFrame(ask);
      ask = requestAnimationFrame(() => { ask = requestAnimationFrame(() => { // the view says how it stands one frame after it moved
        const { c, lens, sized, ed } = latest.current;
        if (!lens || !sized) return;
        const page = flat(sized), r = host.getBoundingClientRect(), under = [...document.querySelectorAll(".nx > :is(.pane, .bar, .rule)")].map((e) => e.getBoundingClientRect());
        const hid = [[0, 0], [sized.w, 0], [sized.w, sized.h], [0, sized.h]].some((q) => { const [x, y] = pixel(lens, at3(page, q as P2)); return x < CLEAR || x > r.width - CLEAR || under.some((b) => x + r.left > b.left - CLEAR && x + r.left < b.right + CLEAR && y + r.top > b.top && y + r.top < b.bottom); });
        if (hid) { if (ed.looked) lookPlate(c, sized); else c.viewer.current?.fit(); }
      }); });
    });
    o.observe(host, { attributeFilter: ["data-ghosts"] });
    return () => { o.disconnect(); cancelAnimationFrame(ask); };
  }, []);
  // The keyboard goes to the first face while one is picked, then back to the width, or to the button when that face was refused.
  const facing = useRef(c.facing);
  useLayoutEffect(() => {
    if (facing.current === c.facing) return;
    facing.current = c.facing;
    (c.facing ? find(".nx .face") : (ed.aim ? find(`${PANEL} [data-middle]`) : ed.faceBad ? null : find(".floats.free .sz")) ?? find(`${PANEL} [data-pick-face]`))?.focus();
  }, [c.facing]);
  useLayoutEffect(() => { if (plate.shape) find(`${PANEL} [aria-label=Material]`)?.focus(); }, []);

  const box = (key: string, first?: boolean, onKeep = finish) => <Size label={boxName(key)} value={isPat(key) ? patText(ed.pat, key) : boxText(plate, key)} text={ed.typed[key]} first={first} bad={key in ed.bad} onText={type(key)} onKeep={onKeep} onLeave={leave(key)} />;
  const cut = { c, s, lens, ed, sized, box: (key: string, first?: boolean) => box(key, first, keep), act, settle: () => { const next = settleAll(ed, hand.current, resolve); hand.current = null; return next; } };
  const flatPage = sized && flat(sized), px = (q: P2) => pixel(lens!, at3(flatPage!, q));
  // While a face is picked the sizes step aside: they would stand between the hand and the part.
  const show = lens && sized && !sized.shape && !c.facing, W = show && ruled(px, [0, 0], [sized.w, 0], [0, -1]), H = show && ruled(px, [sized.w, 0], [sized.w, sized.h], [1, 0]);
  const near = W && H && Math.abs(W.box[0] - H.box[0]) < APART.x && Math.abs(W.box[1] - H.box[1]) < APART.y;
  const flatOut = !plate.shape && (!sized || (c.viewer.current && !c.viewer.current.ok)); // nowhere to stand in the view
  const chamfered = isChamfered(plate), corners = plate.shape, holds = (next: DrawnPlate) => (hidesRed(ed, next) ? { disabled: true, title: SAY.red } : {});
  const deep = Object.keys(ed.bad).some((k) => /^(at\d|[rc]|c[xyr]\d+)$/.test(k));
  return <>
    {lens && sized && !c.facing && <CutView {...cut} lens={lens} sized={sized} edge={wood && !plate.grain} sizes={W && H ? [W.box, near ? [W.box[0] + APART.x, H.box[1]] : H.box] : []} />}
    {lens && sized && <svg class="over" aria-hidden="true">{W && W.art}{H && H.art}
      {sized.shape?.map((q, i) => { const [x, y] = px([q.x, q.y]); return <text class="cornermark" x={x + MARK} y={y - MARK / 2}>{i + 1}</text>; })}</svg>}
    {W && H && !flatOut && <div class="floats free" role="group" aria-label="Plate"><At p={W.box} tag="Width">{box("w", true)}</At><At p={near ? [W.box[0] + APART.x, H.box[1]] : H.box} tag="Height">{box("h")}</At></div>}
    <Pane s={s} id="plate" name={isNew ? "New plate" : `Editing ${orig!.name}`} label="Plate" onClose={cancel}>
      <div class="body plating">
        {flatOut && <Row name="Size">{box("w", true)}<span>x</span>{box("h")}</Row>}
        <Row name="Name"><input aria-label="Name" value={plate.name} autocomplete="off" spellcheck={false} onInput={(e) => put({ ...plate, name: e.currentTarget.value }, "name")} /></Row>
        <Row name="Material"><select aria-label="Material" value={plate.stock} onChange={(e) => turn(withStock(plate, e.currentTarget.value), e.currentTarget, plate.stock)}>
          <optgroup label="Steel">{sheets().map((x) => <option value={x.id}>{x.label}</option>)}</optgroup><optgroup label="Wood" {...holds(withStock(plate, woods()[0]!.id))}>{woods().map((x) => <option value={x.id}>{x.label}</option>)}</optgroup></select></Row>
        {wood && <Row name="Grain"><select aria-label="Grain" value={plate.grain ?? ""} onChange={(e) => put(withGrain(plate, e.currentTarget.value))}><option value="">{GRAIN_ASK}</option>{GRAIN_WORDS.map(([k, w]) => <option value={k}>{w}</option>)}</select></Row>}
        <div class="prow"><span class="switch" role="group" aria-label="Sketch plane">{PLANES.map(([k, l, about]) => <button aria-pressed={plate.plane === k} title={about} onClick={() => { put({ ...plate, plane: k }); if (ed.looked && sized) lookPlate(c, { ...sized, plane: k }); }}>{l}</button>)}</span>
          <button data-pick-face class="tog" aria-pressed={c.facing} disabled={!sized && !c.facing} title={SAY.pickLine} onClick={() => { if (c.facing) c.setFacing(false); else askFace(c, (f) => putPlate(s.live.c, f)); }}>{SAY.pick}</button></div>
        {c.facing && <p class="fine" role="status" data-picking>{SAY.picking}</p>}
        {sitsOn(ed, sized) && <p class="fine" role="status" data-on-face>{ed.onFace!.words}</p>}
        <CutPanel {...cut} />
        <details open={more || deep} onToggle={(e) => setMore(e.currentTarget.open)}><summary>{wood ? "Finish and place" : "Corners, outline and place"}</summary>
          <Row name="Finish"><select aria-label="Finish" value={plate.finish ?? "raw"} onChange={(e) => put({ ...plate, finish: e.currentTarget.value as Finish })}>{Object.entries(FINISH_WORDS).map(([k, w]) => <option value={k}>{w}</option>)}</select></Row>
          {!wood && <Row name="Shape"><select aria-label="Shape" {...holds(withOutline(plate, corners ? "rectangle" : "corners"))} value={corners ? "corners" : "rectangle"} onChange={(e) => turn(withOutline(plate, e.currentTarget.value as keyof typeof SHAPES), e.currentTarget, corners ? "corners" : "rectangle")}>{Object.entries(SHAPES).map(([k, w]) => <option value={k}>{w}</option>)}</select></Row>}
          {!wood && !corners && <Row name="Corners"><select aria-label="Corners" {...holds(withEnds(plate, chamfered ? "round" : "chamfer"))} value={chamfered ? "chamfer" : "round"} onChange={(e) => put(withEnds(plate, e.currentTarget.value as keyof typeof ENDS))}>{Object.entries(ENDS).map(([k, w]) => <option value={k}>{w}</option>)}</select>{box(chamfered ? "c" : "r")}</Row>}
          {corners && <>
            <p class="fine"><span data-size>{drawnInches(sized?.w ?? plate.w)} x {drawnInches(sized?.h ?? plate.h)}</span>, {SAY.reach}. Corners go {SAY.corners}.</p>
            <div class="corners" role="group" aria-label="Corners"><i /><i>x</i><i>y</i><i>radius</i><i /><i />{corners.map((_, i) => <><b>{i + 1}</b>{["cx", "cy", "cr"].map((f) => box(f + i))}
              <button aria-label={`Add a corner after ${i + 1}`} title={SAY.after} disabled={!sized} onClick={() => { if (sized?.shape) { const next = cornerAfter(plate, i, sized, resolve); act((e) => moveRows(e, next, "corner", i, 1)); } }}>+</button>
              <button aria-label={`Take out corner ${i + 1}`} title={corners.length <= FEWEST ? SAY.three : undefined} disabled={corners.length <= FEWEST} onClick={() => act((e) => moveRows(e, withCorners(plate, corners.toSpliced(i, 1), resolve), "corner", i, -1))}>x</button></>)}</div></>}
          <label class="tick"><input type="checkbox" aria-label="Thickness toward you" checked={plate.toward === true} onChange={(e) => put(withToward(plate, e.currentTarget.checked))} /><span>Thickness {SAY.toward}</span></label>
          <p class="fine">{SAY.corner}</p>
          <div class="place">{["X", "Y", "Z"].map((a, k) => <label>{a} {box(`at${k}`)}</label>)}</div>
        </details>
      </div>
      <div class="pfoot">
        <div class="says">{[...(ed.faceBad ? [ed.faceBad] : []), ...(into && sized ? [biteWords(sized, ed.onFace!.name)] : []), ...said, ...(problem ? [howToFix(problem)] : []), ...(ed.repeat ? [SAY.waits] : [])].map((t) => <p class={t === SAY.waits ? "fine" : "refusal"} role={t === SAY.waits ? "status" : "alert"}>{t}</p>)}</div>
        {ed.faceBad && <button class="stay" data-keep-place title={SAY.stayLine} onClick={() => c.upPlate(keepPlace)}>{SAY.stay}</button>}
        {c.saving && <p class="fine" role="status">{SAVING}</p>}
        <div class="btns"><button class="go" disabled={!!problem || !!ed.repeat || !!ed.faceBad || said.length > 0 || c.saving || c.drawHeld} onClick={finish}>{isNew ? SAY.make : SAY.update}</button><button onClick={cancel}>Cancel</button></div>
      </div>
    </Pane>
  </>;
}
