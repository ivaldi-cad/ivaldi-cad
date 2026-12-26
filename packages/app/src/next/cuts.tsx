// The holes, slots and notches of a plate being drawn, and hole 1 repeated (step S4, piece A2): a click puts one on the plate,
// its sizes stand in a small card beside the plate, and the panel has one line for each. What each is, takes and refuses is
// in ../plate.ts, for both screens; this file only shows it.
import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { drawnOutline, type DrawnPlate, type PlateEdge } from "@gerarden-cad/core/drawn";
import { pointInPolygon, segPoints } from "@gerarden-cad/core/outlines";
import { howToFix } from "../editing.ts";
import { addCut, boxName, cutKeys, cutName, cutsOf, cutWords, DRAWN, EDGES, fourCorners, HOLE_KEYS, isWood, noRepeat, patKeys, patterned, patternHeld, PATTERNS, plateAlone, prune, redIn, SAY, takeOutCut, type Cut, type Pattern, type PlateEd } from "../plate.ts";
import type { Ctx } from "../state.tsx";
import { aimCut, flat, snap } from "./draw.tsx";
import { Line, path, ruled } from "./marks.tsx";
import { at3, band, beside, onFlat, pixel, type Box, type Lens, type P2 } from "./page.ts";
import type { Screen } from "./screen.ts";

const ROUND = 8; // CAD: straight pieces a quarter circle is drawn with
const NEAR = 16; // CAD: pixels past the plate's edge that a click for a notch still counts as on it
const TAG = { letter: 8.5, high: 17, off: [5, 26, 47, 68, 100, 140], box: { w: 90, h: 36 }, seen: 200 }; // CAD: pixels: a size's words on the drawing, how far they stand off, a size box they keep clear of, and how many cut-outs they are kept clear of
const BESIDE = 4; // CAD: the first four places for a size's words touch its cut-out; the rest need a line to it
const KINDS: Cut[] = ["hole", "slot", "notch"];
const words = { hole: "Hole", slot: "Slot", notch: "Notch" };

/** What the panel and the view both need of the plate (plate.tsx): act is one change that Undo takes back whole, settle reads the box in the hand. */
interface Hand { c: Ctx; s: Screen; ed: PlateEd; sized: DrawnPlate | undefined; box: (key: string, first?: boolean) => ComponentChildren; act: (f: (e: PlateEd) => PlateEd, group?: string) => void; settle: () => PlateEd }

/** A box with round corners, as points on the plate's page. With half its size as radius it is a circle. */
function rounded(x: number, y: number, w: number, h: number, r: number): P2[] {
  const centres: P2[] = [[x + w - r, y + r], [x + w - r, y + h - r], [x + r, y + h - r], [x + r, y + r]];
  return centres.flatMap(([a, b], q) => Array.from({ length: r > 0 ? ROUND + 1 : 1 }, (_, i): P2 => { const t = (q - 1 + i / ROUND) * Math.PI / 2; return [a + r * Math.cos(t), b + r * Math.sin(t)]; }));
}
/** The plate's own edge; the plain box while its corners or notches cannot be cut. */
function edgeOf(p: DrawnPlate): P2[] {
  try { const o = drawnOutline(p); if (o) return o.outer.flatMap((g) => segPoints(g).map((q): P2 => [q[0], q[1]])); } catch { /* said in the panel */ }
  return rounded(0, 0, p.w, p.h, p.r ?? 0);
}
/** A cut-out as points on the page. */
function cutShape(p: DrawnPlate, kind: Cut, i: number): P2[] {
  if (kind === "hole") { const o = p.holes![i]!; return rounded(o.x - o.d / 2, o.y - o.d / 2, o.d, o.d, o.d / 2); }
  if (kind === "slot") { const o = p.slots![i]!; return rounded(o.x - o.w / 2, o.y - o.h / 2, o.w, o.h, o.r); }
  const o = p.notches![i]!, a = o.at - o.w / 2;
  const [x, y, w, h] = { bottom: [a, 0, o.w, o.depth], top: [a, p.h - o.depth, o.w, o.depth], left: [0, a, o.depth, o.w], right: [p.w - o.depth, a, o.depth, o.w] }[o.edge] as [number, number, number, number];
  return rounded(x, y, w, h, 0);
}
const all = (p: DrawnPlate) => KINDS.flatMap((kind) => cutsOf(p, kind).map((_, i) => ({ kind, i })));
/** Opens one cut-out: its sizes stand beside the plate. */
const pick = ({ c, s, ed }: Hand, kind: Cut, i: number) => { const held = patternHeld(ed); if (held) s.say(held, true); else c.upPlate((e) => ({ ...noRepeat(e), on: { kind, i }, aim: undefined, group: undefined })); };
const place = ({ act }: Hand, kind: Cut, i: number, item: (e: PlateEd) => DrawnPlate) => act((e) => ({ ...e, item: item(e), on: { kind, i }, aim: undefined }), `new ${kind} ${i}`);
/** The holes a pattern would make, and what is wrong with them. */
function copies(ed: PlateEd, sized: DrawnPlate | undefined, resolve: Ctx["resolveDrawing"]): { made?: DrawnPlate; bad: string } {
  if (!ed.repeat || !sized?.holes?.length) return { bad: "" };
  try { const made = patterned(sized, sized, ed.pat); return { made, bad: howToFix(plateAlone(made, resolve)) }; } catch (e) { return { bad: (e as Error).message }; }
}
/** The sizes of the cut-out that is open. */
function Sizes({ ed, box, act, first }: Pick<Hand, "ed" | "box" | "act"> & { first: boolean }) {
  const { kind, i } = ed.on!, keys = cutKeys(kind, i), said = (key: string) => boxName(key).split(" ").at(-1)!;
  return <>
    {keys.map((key, n) => <label><span>{SAY.sizes[said(key)] ?? said(key)}</span>{box(key, first && !n)}</label>)}
    {kind === "notch" && <label><span>Edge</span><select aria-label={`${cutName(kind, i)} edge`} value={ed.item.notches![i]!.edge} onChange={(e) => { const edge = e.currentTarget.value as PlateEdge; act((x) => ({ ...x, item: { ...x.item, notches: x.item.notches!.map((o, k) => (k === i ? { ...o, edge } : o)) } }), ed.group?.startsWith("new ") ? ed.group : undefined); }}>{EDGES.map((k) => <option value={k}>{k}</option>)}</select></label>}
  </>;
}

/** The panel's part: a button to add each, one line for each there is, and hole 1 repeated. */
export function CutPanel(h: Hand & { lens: Lens | null }) {
  const { c, s, ed, sized, box, act, lens } = h, { item: plate, on, aim, pat } = ed, holes = plate.holes ?? [], wood = isWood(plate.stock), list = useMemo(() => all(plate), [plate]);
  const root = useRef<HTMLDivElement>(null), draft = useMemo(() => copies(ed, sized, c.resolveDrawing), [ed.repeat, pat, sized, c.resolveDrawing]);
  useLayoutEffect(() => { if (aim) root.current!.querySelector<HTMLElement>("[data-middle]")!.focus(); }, [aim]);
  useLayoutEffect(() => { if (ed.repeat) root.current!.querySelector<HTMLElement>("[aria-label=Pattern]")!.focus(); }, [ed.repeat]);
  useLayoutEffect(() => { root.current?.querySelector(".cutline.on")?.scrollIntoView({ block: "nearest" }); }, [on?.kind, on?.i]);
  if (wood && !list.length) return null; // the wood shop cuts plain panels
  const set = (next: Partial<Pattern>) => act((e) => prune({ ...e, pat: { ...e.pat, ...next } }));
  const red = redIn(ed, "hole"), redPat = redIn(ed, "pattern");
  /** Hole 1 as it is typed, copied: the box in the hand is read first, and a size in red keeps its box and holds the copy. */
  const copy = (to: (e: PlateEd) => PlateEd | null) => {
    const next = h.settle(), made = redIn(next, "hole").length || patternHeld(next) ? null : to(next);
    if (!made) return c.upPlate(() => next);
    act(() => noRepeat(made));
    c.focusLater(() => root.current!.querySelector<HTMLElement>("[data-add=hole]"));
  };
  const take = (e: PlateEd) => { const { made, bad } = copies(e, sized, c.resolveDrawing); return made && !bad ? prune({ ...e, item: patterned(e.item, sized!, e.pat), on: undefined }, HOLE_KEYS) : null; };
  return <div class="cuts" role="group" aria-label="Holes, slots and notches" ref={root}>
    {!wood && <div class="prow adds">{KINDS.filter((k) => k !== "notch" || !plate.shape).map((k) => <button data-add={k} class="tog" aria-label={SAY[k]} title={`${SAY[k]}, ${SAY[`${k}${k === "notch" ? "es" : "s"}` as "holes"]}`} aria-pressed={aim === k} disabled={!sized} onClick={() => { if (aim === k) c.upPlate((e) => ({ ...e, aim: undefined })); else aimCut(c, s, k); }}>{words[k]}</button>)}</div>}
    {aim && <><p class="fine" role="status" data-aiming>{lens && `${SAY.aim[aim]} `}{SAY.aimKeys}</p>
      <button data-middle disabled={!sized} onClick={() => { if (sized) place(h, aim, cutsOf(plate, aim).length, (e) => addCut(e.item, aim, sized)); }}>{SAY.middle}</button></>}
    {list.length > 0 && !ed.repeat && <div class="cutlist">{list.map(({ kind, i }) => {
      const open = on?.kind === kind && on.i === i, red = cutKeys(kind, i).some((k) => k in ed.bad);
      return <div class={`cutline${open ? " on" : ""}${red ? " red" : ""}`} key={`${kind}${i}`}><button aria-expanded={open} data-cut={`${kind}${i + 1}`} onClick={() => (open ? c.upPlate((e) => ({ ...e, on: undefined, group: undefined })) : pick(h, kind, i))}><b>{cutName(kind, i)}</b> <span>{cutWords(plate, kind, i, sized)}</span></button>
        {(open || wood) && <button aria-label={`Take out ${kind} ${i + 1}`} title={`Take out ${kind} ${i + 1}`} onClick={() => { act((e) => takeOutCut(e, kind, i)); c.focusLater(() => root.current?.querySelector<HTMLElement>(`[data-add=${kind}], .cutline button`) ?? null); }}>x</button>}
        {open && !lens && <div class="cutsizes"><Sizes ed={ed} box={box} act={act} first /></div>}</div>;
    })}</div>}
    {!wood && holes.length > 0 && <div class="prow">
      {holes.length === 1 && <button class="tog" title={SAY.fourLine} disabled={!sized || red.length > 0 || !!patternHeld(ed)} onClick={() => copy((e) => ({ ...e, item: fourCorners(e.item, sized!), on: undefined }))}>{SAY.four}</button>}
      <button class="tog" data-repeat aria-pressed={!!ed.repeat} disabled={!sized || (!ed.repeat && red.length > 0)} onClick={() => { const next = h.settle(); c.upPlate(() => (next.repeat ? noRepeat(next) : redIn(next, "hole").length ? next : { ...next, repeat: true, on: undefined, aim: undefined, group: undefined })); }}>{SAY.repeat}</button></div>}
    {!wood && (red.length > 0 || (redPat.length > 0 && !ed.repeat)) && <p class="fine" role="status" data-waits>{red.length ? SAY.redHole(red) : SAY.redPattern(redPat)}</p>}
    {ed.repeat && holes.length > 0 && <div class="repeat" role="group" aria-label="Hole pattern">
      <select aria-label="Pattern" value={pat.kind} disabled={redPat.length > 0} title={redPat.length ? SAY.red : undefined} onChange={(e) => set({ kind: e.currentTarget.value as Pattern["kind"] })}>{PATTERNS.map(([k, w]) => <option value={k}>{w}</option>)}</select>
      {patKeys(pat.kind).map((k) => <label><span>{boxName(k)}</span>{box(k)}</label>)}
      {draft.bad && <p class="refusal" role="alert">{draft.bad}</p>}
      {holes.length > 1 && <p class="fine">{SAY.patternLine}.</p>}
      <button data-make-pattern title={SAY.patternLine} disabled={!draft.made || !!draft.bad || red.length + redPat.length > 0} onClick={() => copy(take)}>{SAY.pattern}</button></div>}
  </div>;
}

/** The view's part: the plate and its cut-outs at their true size, the one being placed under the pointer, and the open one's sizes. */
export function CutView(h: Hand & { lens: Lens; sized: DrawnPlate; edge: boolean; sizes: P2[] }) {
  const { c, s, lens, ed, sized, box, act } = h, { on, aim } = ed, page = flat(sized), px = (q: P2) => pixel(lens, at3(page, q)), [tip, setTip] = useState<P2 | null>(null);
  const list = useMemo(() => all(sized), [sized]), rim = useMemo(() => edgeOf(sized), [sized]), shapes = useMemo(() => list.map(({ kind, i }) => cutShape(sized, kind, i)), [list, sized]);
  const draft = useMemo(() => copies(ed, sized, c.resolveDrawing), [ed.repeat, ed.pat, sized, c.resolveDrawing]);
  /** What a click there would add, on the nearest sixteenth; null off the plate. */
  const spot = (at: P2): DrawnPlate | null => {
    let [x, y] = onFlat(lens, page, at);
    if (!Number.isFinite(x + y)) return null;
    if (aim === "notch") {
      const held: P2 = [Math.max(0, Math.min(sized.w, x)), Math.max(0, Math.min(sized.h, y))], q = px(held);
      if (Math.hypot(q[0] - at[0], q[1] - at[1]) > NEAR) return null;
      [x, y] = held;
    } else if (!pointInPolygon(rim, x, y)) return null;
    const off = [y, sized.w - x, sized.h - y, x]; // as EDGES has them
    return addCut(sized, aim!, sized, [snap(x), snap(y)], EDGES[off.indexOf(Math.min(...off))]!);
  };
  const latest = useRef({ move: (_: P2) => {}, press: (_: P2) => {} });
  latest.current = {
    move: setTip,
    press: (at) => {
      const next = spot(at), i = cutsOf(ed.item, aim!).length;
      if (!next) return s.say(SAY.off, true);
      s.say(null); setTip(null);
      const made = cutsOf(next, aim!).at(-1), list = ({ hole: "holes", slot: "slots", notch: "notches" } as const)[aim!];
      place(h, aim!, i, (e) => ({ ...e.item, [list]: [...cutsOf(e.item, aim!), made] }) as DrawnPlate);
    },
  };
  // While one is being placed the left button is its own; the others still move the view.
  useEffect(() => {
    if (!aim) return setTip(null);
    const view = c.host.current!, at = (e: PointerEvent): P2 => { const r = view.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const press = (e: PointerEvent) => { if (e.button) return; e.stopPropagation(); latest.current.press(at(e)); }, move = (e: PointerEvent) => { if (e.buttons & ~1) return; e.stopPropagation(); latest.current.move(at(e)); };
    const lift = (e: PointerEvent) => { if (!e.button) e.stopPropagation(); }, keep = (e: MouseEvent) => { if (!e.button) e.preventDefault(); };
    const on = [["pointerdown", press], ["pointermove", move], ["pointerup", lift], ["mousedown", keep]] as [string, EventListener][];
    for (const [name, f] of on) view.addEventListener(name, f, true);
    return () => { for (const [name, f] of on) view.removeEventListener(name, f, true); };
  }, [aim]);

  const seen = useMemo(() => shapes.map((q) => q.map(px)), [shapes, lens]), would = aim && tip ? spot(tip) : null, ghost = would && cutShape(would, aim!, cutsOf(would, aim!).length - 1);
  const k = on ? list.findIndex((x) => x.kind === on.kind && x.i === on.i) : -1, middle = k >= 0 ? shapes[k]!.reduce(([a, b], q, _, { length }): P2 => [a + q[0] / length, b + q[1] / length], [0, 0]) : null;
  const o = on && k >= 0 ? cutsOf(sized, on.kind)[on.i] as { x: number; y: number; at: number; edge: PlateEdge } : null;
  const across = o && on!.kind === "notch" ? o.edge === "top" || o.edge === "bottom" : true;
  const rulers = o && middle ? (on!.kind === "notch" ? [across ? ruled(px, [0, middle[1]], [o.at, middle[1]], [0, 0]) : ruled(px, [middle[0], 0], [middle[0], o.at], [0, 0])] : [ruled(px, [0, o.y], [o.x, o.y], [0, 0]), ruled(px, [o.x, 0], [o.x, o.y], [0, 0])]) : [];
  return <>
    <svg class={aim ? "over cutview aiming" : "over cutview"} aria-hidden="true">
      <Line class={h.edge ? "shape loose" : "shape"} d={path(rim.map(px), true)} />
      {seen.map((q, i) => <path class={i === k ? "cutout on" : "cutout"} data-cutout={`${list[i]!.kind}${list[i]!.i + 1}`} d={path(q, true)} onClick={() => { if (!aim) pick(h, list[i]!.kind, list[i]!.i); }} />)}
      {draft.made?.holes!.map((_, i) => <Line class={draft.bad ? "copy bad" : "copy"} d={path(cutShape(draft.made!, "hole", i).map(px), true)} />)}
      {ghost && <g data-would><Line class="copy" d={path(ghost.map(px), true)} /></g>}
      {rulers.map((r) => r.art)}
      {!ed.repeat && tags(sized, list, seen, rim.map(px), px, k, h.sizes).map((t) => <>{t.lead && <path class="ext" d={path(t.lead)} />}<text class="cuttag" x={t.x + t.w / 2} y={t.y + TAG.high - TAG.off[0]!}>{t.text}</text></>)}
    </svg>
    {on && k >= 0 && middle && <Card key={`${on.kind}${on.i}`} name={cutName(on.kind, on.i)} plate={band(rim.map(px))}><Sizes ed={ed} box={box} act={act} first /></Card>}
  </>;
}
/** The words of each size on the drawing, once for all that are alike, beside the first of them and off the others and the plate's edge; further off, on a line, where there is no room. */
function tags(p: DrawnPlate, list: { kind: Cut; i: number }[], seen: P2[][], rim: P2[], px: (q: P2) => P2, open: number, sizes: P2[]): (Box & { text: string; lead?: P2[] })[] {
  const boxes = seen.slice(0, TAG.seen).map((q): Box => { const xs = q.map((a) => a[0]), ys = q.map((a) => a[1]), x = Math.min(...xs), y = Math.min(...ys); return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }; });
  const held = sizes.map(([x, y]): Box => ({ x: x - TAG.box.w / 2, y: y - TAG.box.h / 2, ...TAG.box })), out: (Box & { text: string; lead?: P2[] })[] = [], alike = new Map<string, { n: number; at: number }>();
  list.forEach(({ kind, i }, at) => { const o = cutsOf(p, kind)[i] as Record<string, number>, key = kind === "hole" ? `hole ${o.d}` : `${kind} ${o.w} ${o.h ?? o.depth} ${at}`, was = alike.get(key); if (was) was.n++; else alike.set(key, { n: 1, at }); });
  const edge = rim.flatMap((a, i) => { const b = rim[(i + 1) % rim.length]!, n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / TAG.high) || 1; return Array.from({ length: n }, (_, k): Box => ({ x: a[0] + (b[0] - a[0]) * k / n, y: a[1] + (b[1] - a[1]) * k / n, w: 1, h: 1 })); });
  const corner = (p.r ?? 0) > 0 ? DRAWN.radius(p.r!) : (p.chamfer ?? 0) > 0 ? DRAWN.chamfer(p.chamfer!) : "";
  if (corner) { const [x, y] = px([p.w, p.h]), w = corner.length * TAG.letter; out.push({ text: corner, x: x - w, y: y - TAG.high - TAG.off[0]!, w, h: TAG.high }); }
  for (const { n, at } of alike.values()) {
    const b = boxes[at], { kind, i } = list[at]!;
    if (!b || at === open) continue;
    const text = kind === "hole" ? DRAWN.holes(n, p.holes![i]!.d) : kind === "slot" ? DRAWN.slot(p.slots![i]!) : DRAWN.notch(p.notches![i]!.w, p.notches![i]!.depth);
    const w = text.length * TAG.letter, x = b.x + (b.w - w) / 2, y = b.y + (b.h - TAG.high) / 2, h = TAG.high, full = [...boxes, ...held, ...edge, ...out];
    const spots = TAG.off.flatMap((off): Box[] => [{ x, y: b.y - h - off, w, h }, { x, y: b.y + b.h + off, w, h }, { x: b.x + b.w + off, y, w, h }, { x: b.x - w - off, y, w, h }]);
    const free = spots.findIndex((t) => !full.some((q) => t.x < q.x + q.w && q.x < t.x + t.w && t.y < q.y + q.h && q.y < t.y + t.h)), t = spots[Math.max(free, 0)]!;
    out.push({ text, ...t, ...(free >= BESIDE ? { lead: [[b.x + b.w / 2, b.y + b.h / 2], [t.x + w / 2, t.y + h / 2]] as P2[] } : {}) });
  }
  return out;
}
/** The small card with the open one's sizes: beside the plate, off the panels and the plate's own boxes. */
function Card({ name, plate, children }: { name: string; plate: P2[]; children: ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null), [at, setAt] = useState<{ x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current!, root = el.closest<HTMLElement>(".nx")!, r = root.getBoundingClientRect(), of = (q: string): Box[] => [...root.querySelectorAll<HTMLElement>(q)].map((e) => { const b = e.getBoundingClientRect(); return { x: b.left - r.left, y: b.top - r.top, w: b.width, h: b.height }; });
    const [bar] = of(".bar"), [rule] = of(".rule"), m = bar!.x, top = bar!.y + bar!.h + m;
    const { x, y } = beside({ w: el.offsetWidth, h: el.offsetHeight }, plate, plate, { x: m, y: top, w: r.width - 2 * m, h: rule!.y - m - top }, of(".pane, .cube, .word, .treeback, .views, .floats.free:not(.cuts-card) .spot, .over .dimline, .cuttag"));
    if (x !== at?.x || y !== at?.y) setAt({ x, y });
  }); // its own size changes with what is typed in it
  return <div class="floats free cuts-card"><div class="spot cutcard" role="group" aria-label={name} ref={ref} style={at ? { left: `${at.x}px`, top: `${at.y}px` } : {}}><b>{name}</b>{children}</div></div>;
}
