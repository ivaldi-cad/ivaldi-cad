// What is on in the 3D view (step S4, piece B5): one line for each thing that is on, in a strip at the top of the view, each with
// its way off beside it, so nothing stays on in silence; the handle that pulls the slice; and the name at the mouse. All of it is
// the app's own state, the same the old screen has, and none of it touches the design.
import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { decimal } from "@gerarden-cad/core/units";
import type { Ctx } from "../state.tsx";
import { ACROSS, percent, SAY, tipWords, viewSaid, whole } from "../view-words.ts";
import { tooFine } from "../solids/rules.ts";
import type { Axis } from "../viewer.ts";
import { behind } from "./lists.tsx";
import { Line, path } from "./marks.tsx";
import { along, pixel, type Lens, type P2, type P3 } from "./page.ts";
import type { Screen } from "./screen.ts";
import { notSize, readSize, showSize } from "./size.ts";

const AXES = ACROSS.map(([a]) => a);
const FINE = 16, BIG = 16; // CAD: the slice moves a sixteenth of an inch at a time, or of a piece under an inch; with Shift that many of them
const OFF = { x: 14, y: 18, rim: 8 }; // CAD: pixels the name keeps from the pointer and from the edge of the window
const NOISE = 6e-5; // CAD: inches; an end is shown to four decimals, and typed so it is taken
const EDGE_ON = 40; // CAD: looked at so straight that the whole piece is shorter than this along the axis, in pixels, the handle goes by up and down
const FULL = 200; // CAD: pixels up or down that go through the whole piece then
const SQUARE = 0.99985; // CAD: the cosine of 1 degree, what a sketch takes as square to the room (sketch-face.ts)
const PERCENT = 0.01; // CAD: the slider that pulls it apart goes by one percent

/** Something else has the hands: a tool, a box or a sketch. */
const busy = (c: Ctx, s: Screen) => !!(s.doing || c.preview || c.plateEd || c.memberEd || c.frameEd || c.measuring);
/** Section waits for the face to slice along. */
export const asking = (c: Ctx, s: Screen) => c.facing && !busy(c, s);
const cut = (c: Ctx, s: Screen, axis: Axis) => { s.say(null); c.setFacing(false); if (!c.axis) c.setAt(0.5); c.setAxis(axis); }; // CAD: it starts in the middle
export function slice(c: Ctx, s: Screen): void {
  if (c.axis || asking(c, s)) { c.setFacing(false); c.setAxis(""); return s.say(null); }
  if (busy(c, s) || c.facing) return cut(c, s, "x");
  c.faceThen.current = ({ normal }) => {
    const i = normal.reduce((best, n, i) => (Math.abs(n) > Math.abs(normal[best]!) ? i : best), 0);
    cut(c, s, AXES[i]!);
    if (Math.abs(normal[i]!) < SQUARE) s.say(SAY.leans(ACROSS[i]![1]));
  };
  c.setFacing(true);
  s.say(SAY.pickSlice);
}
/** Only this group, or all of them; a part that goes out of sight is let go of. */
export function showOnly(c: Ctx, s: Screen, group: string): void {
  c.setOnly(group);
  if (group && c.selected && c.solids.find((p) => p.id === c.selected)?.assembly !== group) { c.setSelected(null); s.pick({}); }
}
const together = (c: Ctx) => { c.stopPlay(); c.setApart(c.apartRef.current = 0); };
/** Explode: takes it apart, stops it on the way, and puts back what is apart, however far. */
export function pull(c: Ctx): void { if (c.apart > 0 && c.apart < 0.5 && !c.playing) together(c); else c.play(); } // CAD: from half way on, playing it goes back
/** Takes one thing off, the slice first; false when nothing is on. */
export function stepBack(c: Ctx, s: Screen): boolean {
  if (c.axis || asking(c, s)) slice(c, s);
  else if (c.apart > 0) together(c);
  else if (c.only) showOnly(c, s, "");
  else if (c.quick) c.look(false);
  else return false;
  return true;
}
const allOff = (c: Ctx, s: Screen) => { together(c); c.setAxis(""); showOnly(c, s, ""); c.look(false); };

/** Where the slice stands, in the model's own inches: its axis, its two ends and its place. */
function sliceAt(c: Ctx) {
  const box = c.viewer.current?.bounds(), i = AXES.indexOf(c.axis as Axis);
  if (!box || i < 0) return null;
  const lo = box[2 * i]!, hi = box[2 * i + 1]!, span = hi - lo, step = Math.min(1, span) / FINE; // CAD: a box is x0 x1 y0 y1 z0 z1
  const go = (to: number) => c.setAt(span ? (Math.max(lo, Math.min(hi, to)) - lo) / span : 0.5); // CAD: the middle of nothing
  return { box, i, lo, hi, span, step, place: lo + c.at * span, go };
}

/** A place as it is, to the four decimals a size may have; a fraction only when it is one. */
const exact = (n: number) => { const d = Number(decimal(n)); return d * FINE === Math.round(d * FINE) ? showSize(d) : decimal(n); };

/** One line of the strip. Esc in it takes that one thing off, and the keyboard goes back to the view. */
function Row({ name, off, held, children }: { name: string; off: () => void; held?: (in_: boolean) => void; children: ComponentChildren }) {
  return <div class="vrow" role="group" aria-label={name} onFocusIn={() => held?.(true)} onFocusOut={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) held?.(false); }}
    onKeyDown={(e) => { if (e.key !== "Escape") return; e.preventDefault(); e.stopPropagation(); off(); document.querySelector<HTMLElement>(".view canvas")?.focus({ preventScroll: true }); }}><b>{name}</b>{children}</div>;
}

function Place({ c }: { c: Ctx }) {
  const [text, setText] = useState<string | undefined>(), at = sliceAt(c), [bad, setBad] = useState("");
  useLayoutEffect(() => { setText(undefined); setBad(""); }, [c.axis, c.at]);
  if (!at) return null;
  const keep = () => {
    if (text === undefined) return;
    const n = readSize(text), fine = tooFine(text);
    if (fine || n === null) return setBad(fine || notSize(text));
    if (n < at.lo - NOISE || n > at.hi + NOISE) return setBad(SAY.outside(exact(at.lo), exact(at.hi)));
    setText(undefined); setBad(""); at.go(Number(decimal(n)));
  };
  return <><label>at <input class="mono" aria-label="Where it is sliced, in inches" autocomplete="off" spellcheck={false} aria-invalid={!!bad || undefined} value={text ?? exact(at.place)} onFocus={(e) => e.currentTarget.select()}
    onInput={(e) => { setText(e.currentTarget.value); setBad(""); }} onBlur={keep}
    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); keep(); } else if (e.key === "Escape" && text !== undefined) { e.preventDefault(); e.stopPropagation(); setText(undefined); setBad(""); } }} /> in</label>
    {bad && <span class="warn" role="alert">{bad}</span>}</>;
}

function Strip({ c, s }: { c: Ctx; s: Screen }) {
  const ref = useRef<HTMLElement>(null), [held, setHeld] = useState(false), ask = asking(c, s), short = busy(c, s) || s.job, apart = c.apart > 0 || !!c.playing, said = viewSaid(c);
  const slider = apart || (held && !whole(c.plan));
  // Under a tool's own boxes and under the button of the closed parts list, wherever those reach.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const put = () => {
      el.style.marginTop = "";
      const r = el.getBoundingClientRect(), under = [...el.parentElement!.querySelectorAll(".opts.first, .treeback")].map((e) => e.getBoundingClientRect()).filter((b) => b.left < r.right && r.left < b.right && b.top < r.bottom && r.top < b.bottom);
      if (under.length) el.style.marginTop = `${Math.max(...under.map((b) => b.bottom)) - r.top + OFF.rim}px`;
    };
    put();
    const again = requestAnimationFrame(put); // a tool's boxes stand there one drawing later than the strip (over.tsx)
    return () => cancelAnimationFrame(again);
  });
  if (!said.length && !ask && !slider) return null;
  if (short) return <section class="ui views short" aria-label="On in the view" ref={ref}><span>{said.join(". ")}.</span><button onClick={() => allOff(c, s)}>Whole view</button></section>;
  return (
    <section class="ui views" aria-label="On in the view" ref={ref}>
      {(c.axis || ask) && <Row name="Section" off={() => slice(c, s)}>
        <span class="switch">{ACROSS.map(([a, word]) => <button aria-pressed={c.axis === a} aria-label={`Slice ${word}`} title={`Slice ${word}`} onClick={() => cut(c, s, a)}>{a.toUpperCase()}</button>)}</span>
        <Place c={c} /><button onClick={() => slice(c, s)}>{c.axis ? "Section off" : "Cancel"}</button></Row>}
      {c.only && <Row name="Only" off={() => showOnly(c, s, "")}>
        <select aria-label="The group that shows" value={c.only} onChange={(e) => showOnly(c, s, e.currentTarget.value)}>{c.assemblies.map((a) => <option value={a}>{a}</option>)}</select><span>shows</span>
        <button class="tog" aria-pressed={c.xray} title={SAY.glass} onClick={() => c.setXray(!c.xray)}>{c.xray ? "\u2713 " : ""}X-ray</button>
        <button onClick={() => showOnly(c, s, "")}>Show all</button></Row>}
      {slider && <Row name="Apart" off={() => together(c)} held={setHeld}>
        <input type="range" aria-label="How far apart" min={0} max={1} step={PERCENT} value={c.apart} aria-valuetext={percent(c.apart)} onInput={(e) => { c.stopPlay(); c.setApart(c.apartRef.current = Number(e.currentTarget.value)); }} />
        <span class="mono pct">{percent(c.apart)}</span><button onClick={() => pull(c)}>{c.playing ? "Stop" : c.apart > 0 ? "Put together" : "Explode"}</button></Row>}
      {c.quick && <Row name="Finished look" off={() => c.look(false)}><button onClick={() => c.look(false)}>Working view</button></Row>}
      {(c.axis || c.only || apart) && <p class="fine">{SAY.uncut}</p>}
    </section>);
}

/** The slice, outlined in the view, and the handle that pulls it: by the mouse, or by the arrow keys. */
function Handle({ c, s }: { c: Ctx; s: Screen }) {
  const [lens, setLens] = useState<Lens | null>(null), v = c.viewer.current!, held = useRef<{ was: number; stop: () => void } | null>(null);
  useLayoutEffect(() => v.follow((m) => setLens({ m, w: c.host.current!.clientWidth, h: c.host.current!.clientHeight })), [v]);
  useEffect(() => () => held.current?.stop(), []);
  const at = sliceAt(c);
  if (!lens || !at) return null;
  const { box, i, lo, hi, span, step, place, go } = at, [j, k] = [0, 1, 2].filter((n) => n !== i) as [number, number]; // CAD: the two other axes
  const corner = (a: 0 | 1, b: 0 | 1): P3 => { const p: P3 = [0, 0, 0]; p[i] = place; p[j] = box[2 * j + a]!; p[k] = box[2 * k + b]!; return p; }; // CAD: a box is x0 x1 y0 y1 z0 z1
  const ring = [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)], seen = ring.map((p) => pixel(lens, p));
  // It stands on the edge that is highest in the picture, so it is off the piece as far as it can be.
  const [edge] = ring.map((p, n): { p: P3; y: number } => { const q = ring[(n + 1) % ring.length]!, mid = p.map((x, m) => (x + q[m]!) / 2) as P3; return { p: mid, y: pixel(lens, mid)[1] }; }).sort((a, b) => a.y - b.y); // CAD: the middle of an edge
  const [x, y] = pixel(lens, edge!.p), says = `${exact(place)} in`;
  const down = (e: PointerEvent) => {
    if (e.button) return;
    const el = e.currentTarget as HTMLElement, r = c.host.current!.getBoundingClientRect(), dir = [0, 0, 0] as P3, end = [...edge!.p] as P3, here = (m: PointerEvent): P2 => [m.clientX - r.left, m.clientY - r.top];
    dir[i] = 1; end[i] = end[i]! + span;
    const far = pixel(lens, end), long = Math.hypot(far[0] - x, far[1] - y), from = here(e), zero = along(lens, edge!.p, dir, from), was = c.at;
    let to: P2 | null = null, raf = 0;
    const move = (m: PointerEvent) => {
      if (!m.buttons) return stop();
      to = here(m);
      raf ||= requestAnimationFrame(() => { raf = 0; const by = long < EDGE_ON ? (from[1] - to![1]) * span / FULL : along(lens, edge!.p, dir, to!) - zero; go(by ? Math.round((place + by) / step) * step : place); });
    };
    const stop = () => { cancelAnimationFrame(raf); el.removeEventListener("pointermove", move); el.removeEventListener("lostpointercapture", stop); if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId); held.current = null; };
    e.preventDefault(); el.focus({ preventScroll: true }); el.setPointerCapture(e.pointerId);
    el.addEventListener("pointermove", move); el.addEventListener("lostpointercapture", stop);
    held.current = { was, stop };
  };
  const key = (e: KeyboardEvent) => {
    const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
    if (e.key === "Escape") { const h = held.current; if (h) { h.stop(); c.setAt(h.was); } else { slice(c, s); document.querySelector<HTMLElement>(".view canvas")?.focus({ preventScroll: true }); } }
    else if (by) go((Math.round(place / step) + by * (e.shiftKey ? BIG : 1)) * step);
    else if (e.key === "Home") go(lo);
    else if (e.key === "End") go(hi);
    else return;
    e.preventDefault(); e.stopPropagation();
  };
  return <>
    <svg class="over" aria-hidden="true"><Line class="rim cutrim" d={path(seen, true)} /></svg>
    <div class="grab mono" role="slider" tabindex={0} aria-label={`Slice ${ACROSS[i]![1]}`} aria-valuemin={lo} aria-valuemax={hi} aria-valuenow={place} aria-valuetext={says} title={SAY.grab}
      style={`--x:${x.toFixed(1)}px;--y:${y.toFixed(1)}px`} onPointerDown={down} onKeyDown={key}>{says}</div></>;
}

/** The name, the group and the size of what the pointer is on, beside the pointer and never under it. */
function Tip({ c, s }: { c: Ctx; s: Screen }) {
  const ref = useRef<HTMLDivElement>(null), t = c.tip, p = t && (c.tipPart ?? c.solidRows.find((x) => x.id === t.id));
  useLayoutEffect(() => {
    const el = ref.current, root = el?.parentElement;
    if (!el || !root || !t) return;
    const put = (at: number, off: number, long: number, full: number) => Math.max(OFF.rim, at + off + long > full - OFF.rim ? at - off - long : at + off);
    el.style.left = `${put(t.x, OFF.x, el.offsetWidth, root.clientWidth)}px`;
    el.style.top = `${put(t.y, OFF.y, el.offsetHeight, root.clientHeight)}px`;
  });
  if (!p || c.menu || s.menu || busy(c, s)) return null;
  return <div class="tip" role="tooltip" ref={ref}><b>{p.name}</b><span>{tipWords(p)}</span></div>;
}

export function Views({ c, s }: { c: Ctx; s: Screen }) {
  // A group that is gone with a change of the design would leave the view empty with nothing to say why.
  const gone = !!c.only && !!c.model && !behind(c) && !c.assemblies.includes(c.only);
  useEffect(() => { if (gone) c.setOnly(""); }, [gone]);
  return <><Strip c={c} s={s} />{c.axis && !busy(c, s) && !s.job && c.viewer.current?.ok && <Handle key={c.axis} c={c} s={s} />}<Tip c={c} s={s} /></>;
}
