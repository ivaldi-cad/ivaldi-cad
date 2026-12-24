// The box beside the part while a solid is made or changed (step S3): an extrude's arrow and size, a hole's place and size.
// Every number goes into the step at once and the real modeller answers for it; only what it built can be kept.
import { useEffect, useRef, useState } from "preact/hooks";
import type { Drawn, DrawnExtrude, DrawnHoleStep } from "@gerarden-cad/core/drawn";
import type { DrawnSketch } from "@gerarden-cad/core/sketch";
import type { Ctx } from "../state.tsx";
import { askSpot, drill, flat, HOLE, into, madeOf, moveHole, oneHole, others, outOf, sketchOf, snap, stop, touching, type Pull } from "./draw.tsx";
import { Icon } from "./icons.tsx";
import { At, Line, path, round, ruled, Size } from "./marks.tsx";
import { along, at3, pixel, type Lens, type P2, type P3 } from "./page.ts";
import { drag } from "./panes.tsx";
import type { Doing, Screen } from "./screen.ts";
import { outlines } from "./shapes.ts";
import { notSize, readSize, showSize, showThick } from "./size.ts";

const STEM = 72, HEAD = 10, BESIDE = 48, OVER = 28; // CAD: pixels: how long the arrow is, how wide its head, how far right of its size the choices stand, and how far past the arrow the size does
const GAUGE_HINT = "or a gauge, such as 11 ga"; // CAD: an example of how a thickness is written
const LEAST = 1 / 16; // CAD: the thinnest a dragged arrow leaves, in inches
const WAYS = [["new", "New part"], ["join", "Join"], ["cut", "Cut"]] as const;
const other = { toward: "away", away: "toward", both: "both" } as const;
const readDeep = (t: string): number | "through" | null => { if (/^(through|all|all the way)$/i.test(t.trim())) return "through"; const n = readSize(t); return n !== null && n > 0 ? n : null; };

/** What the step in hand does, in one line, from the step itself. */
export function toolWords(c: Ctx): { text: string; bad?: boolean } | null {
  const step = c.preview;
  if (step?.kind !== "extrude" && step?.kind !== "hole") return null;
  const { wrong } = madeOf(c, step);
  if (wrong) return { text: wrong, bad: true };
  if (step.kind === "hole") return { text: `Cuts ${step.into}, ${step.depth === "through" ? "right through" : `${showSize(step.depth)} deep`}.` };
  const op = step.op ?? "new", thick = showThick(step.distance);
  return { text: op === "new" ? `A new part, ${thick} thick.` : op === "join" ? `Adds to ${step.into}, ${thick} thick.` : `Cuts ${step.into}, ${thick} deep.` };
}

/** Keeps the step or lets go of it. Enter before the modeller has answered is kept until it does. */
function useKeep(c: Ctx, s: Screen, step: Pull) {
  const [want, setWant] = useState(false), made = madeOf(c, step);
  useEffect(() => {
    if (!want) return;
    if (made.wrong) return setWant(false);
    if (!made.ok) return;
    c.acceptSolid(made.next as Drawn[]);
    c.setPreview(null); c.setSelected(null); s.setDoing(null); s.say(null);
  });
  return { want, made, keep: () => setWant(true), wait: () => setWant(false), drop: () => stop(c, s) };
}
const OkNo = ({ held, busy, keep, drop }: { held: boolean; busy: boolean; keep: () => void; drop: () => void }) => <>
  <button class="go ok" aria-label="Keep it" title="Keep it (Enter)" aria-busy={busy} disabled={held} onClick={keep}><Icon name="finish" /></button><button class="no" aria-label="Let it go" title="Let it go (Esc)" onClick={drop}><Icon name="close" /></button></>;

export function SolidBox({ c, s, lens, step }: { c: Ctx; s: Screen; lens: Lens; step: Pull }) {
  const k = sketchOf(c, step.sketch), target = step.kind === "extrude" && (step.op ?? "new") === "new" ? step.name : step.into!;
  // The part being made or changed is the one that shows blue.
  const id = c.modelled.previewParts.find((p) => p.name === target)?.mesh.id;
  useEffect(() => { if (id) c.setSelected(id); }, [id]);
  if (!k) return null;
  return step.kind === "hole" ? <HoleBox c={c} s={s} lens={lens} step={step} /> : <PullBox c={c} s={s} lens={lens} step={step} k={k} />;
}

function PullBox({ c, s, lens, step, k }: { c: Ctx; s: Screen; lens: Lens; step: DrawnExtrude; k: DrawnSketch }) {
  const { want, made, keep, wait, drop } = useKeep(c, s, step), [text, setText] = useState<string>();
  /** The way a plain number goes; a minus sign goes the other way. */
  const plus = useRef(step.way ?? "away"), op = step.op ?? "new", rest = others(c, step);
  const n = text === undefined ? step.distance : readSize(text), bad = !n;
  const put = (d: number, more: Partial<DrawnExtrude> = {}) => { wait(); c.setPreview({ ...step, ...more, distance: Math.abs(d), way: d < 0 ? other[plus.current] : plus.current }); };
  const type = (t: string) => { setText(t); s.say(null); const d = readSize(t); if (d) put(d); else wait(); };
  const pickOp = (to: typeof op) => {
    if (plus.current !== "both") plus.current = to === "cut" ? into(k) : outOf(k);
    const { into: was, ...bare } = step, name = was ?? touching(c, k, rest);
    wait();
    c.setPreview(to === "new" ? { ...bare, op: to, way: plus.current } : { ...bare, op: to, way: plus.current, into: name! });
  };
  const page = flat(k), places = outlines(k).flatMap((o) => o.pts), mid = [0, 1].map((i) => (Math.min(...places.map((p) => p[i]!)) + Math.max(...places.map((p) => p[i]!))) / 2) as P2;
  const dir = page.n.map((x) => (step.way === "toward" || step.way === "both" ? x : -x)) as P3, from = at3(page, mid), reach = step.way === "both" ? step.distance / 2 : step.distance;
  const tip = from.map((x, i) => x + dir[i]! * reach) as P3, a = pixel(lens, tip), b = pixel(lens, tip.map((x, i) => x + dir[i]!) as P3), l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const u: P2 = l < 1 ? [0, -1] : [(b[0] - a[0]) / l, (b[1] - a[1]) / l], end = (n: number): P2 => [a[0] + u[0] * n, a[1] + u[1] * n], top = end(STEM), size = end(STEM + OVER);
  const pull = (e: PointerEvent) => {
    if (e.button) return;
    e.preventDefault(); e.stopPropagation();
    const r = c.host.current!.getBoundingClientRect(), at = (x: number, y: number): P2 => [x - r.left, y - r.top], was = along(lens, from, dir, at(e.clientX, e.clientY)), sign = step.way === plus.current ? 1 : -1;
    drag(e, e.currentTarget as unknown as HTMLElement, (dx, dy) => { const d = snap(step.distance + along(lens, from, dir, at(e.clientX + dx, e.clientY + dy)) - was) || LEAST; setText(undefined); put(d * sign); }, () => {});
  };
  return <>
    <svg class="over pull" aria-hidden="true"><path class="stem-case" d={path([a, top])} /><path class="stem" d={path([a, top])} /><circle cx={a[0]} cy={a[1]} r={HEAD - 2} />
      <path class="head" d={path([end(STEM + HEAD), [top[0] - u[1] * HEAD, top[1] + u[0] * HEAD], [top[0] + u[1] * HEAD, top[1] - u[0] * HEAD]], true)} /><path class="hold" d={path([a, end(STEM + HEAD)])} onPointerDown={pull} /></svg>
    <div class="floats" role="group" aria-label="Extrude">
      <At p={size} tag={op === "cut" ? "Deep" : "Thick"}><Size label={op === "cut" ? "Deep" : "Thick"} value={showThick(step.distance)} text={text} first bad={bad} onText={type} onKeep={() => (bad ? s.say(notSize(text), true) : keep())} /></At>
      <At p={[size[0] + BESIDE, size[1]]} class="opts">
        <span class="switch" role="group" aria-label="What it makes">{WAYS.map(([v, l]) => <button aria-pressed={op === v} disabled={v !== "new" && !rest.length} title={v !== "new" && !rest.length ? "There is no other solid yet" : undefined} onClick={() => pickOp(v)}>{l}</button>)}</span>
        {op !== "new" && rest.length > 1 && <select aria-label="Part" value={step.into} onChange={(e) => { wait(); c.setPreview({ ...step, into: e.currentTarget.value }); }}>{rest.map((name) => <option>{name}</option>)}</select>}
        <OkNo held={bad || !!made.wrong} busy={want} keep={keep} drop={drop} />
        <span class="hint">{GAUGE_HINT}</span>
      </At>
    </div>
  </>;
}

function HoleBox({ c, s, lens, step }: { c: Ctx; s: Screen; lens: Lens; step: DrawnHoleStep }) {
  const { want, made, keep, wait, drop } = useKeep(c, s, step), [text, setText] = useState<Record<string, string>>({}), h = oneHole(c, step);
  if (!h) return null;
  const at = h.k.points[h.at]!, d = (h.k.items[h.item] as { d: number }).d, page = flat(h.k), px = (p: P2) => pixel(lens, at3(page, p));
  const read = (f: string, t: string) => (f === "deep" ? readDeep(t) : readSize(t)), wrong = (f: string) => { const t = text[f]; if (t === undefined) return false; const n = read(f, t); return n === null || (f === "d" && (n as number) <= 0); };
  const why = Object.keys(text).find(wrong), flatOut = !h.k.toward;
  const type = (f: string) => (t: string) => {
    setText((now) => ({ ...now, [f]: t })); s.say(null); wait();
    const n = read(f, t);
    if (n === null || (f === "d" && (n as number) <= 0)) return;
    if (f === "deep") { if (n !== "through" && flatOut) return s.say("From this side a hole can only go all the way. Drill it from the other side to stop it part way.", true); c.setPreview({ ...step, depth: n }); } else moveHole(c, h, f === "x" ? [n as number, at[1]] : f === "y" ? [at[0], n as number] : at, f === "d" ? n as number : d);
  };
  const done = () => (why ? s.say(notSize(text[why], why === "deep" ? ", or through" : ""), true) : keep());
  const X = ruled(px, [0, 0], [at[0], 0], [0, at[1] < 0 ? 1 : -1]), Y = ruled(px, [0, 0], [0, at[1]], [at[0] < 0 ? 1 : -1, 0]), D = round(px, at, d / 2);
  return <>
    <svg class="over" aria-hidden="true"><Line class="guide" d={`${path([px(at), px([at[0], 0])])}${path([px(at), px([0, at[1]])])}`} />{X.art}{Y.art}{D.art}</svg>
    <div class="floats" role="group" aria-label="Hole">
      {([["x", "X", X.box, at[0]], ["y", "Y", Y.box, at[1]], ["d", "Size", D.box, d]] as const).map(([f, label, p, value], i) => <At p={p} tag={label}><Size label={label} value={value} text={text[f]} first={!i} bad={wrong(f)} onText={type(f)} onKeep={done} /></At>)}
      <At p={[D.box[0] + BESIDE, D.box[1]]} class="opts">
        <label>Deep <Size label="Deep" value={step.depth} text={text.deep} bad={wrong("deep")} onText={type("deep")} onKeep={done} /></label>
        <button class="tog" aria-pressed={step.depth === "through"} onClick={() => { setText(({ deep: _, ...t }) => t); wait(); c.setPreview({ ...step, depth: "through" }); }}>All the way</button>
        <OkNo held={!!why || !!made.wrong} busy={want} keep={done} drop={drop} />
      </At>
    </div>
  </>;
}

const HOW = "Point at a flat face to drill, or press Down to step through the faces.";
/** Before the click: the size and the depth the hole will have, under the bar. */
export function HoleSpot({ c, s }: { c: Ctx; s: Screen }) {
  const { size: d, deep, face } = s.doing as Extract<Doing, { kind: "spot" }>, put = (now: { size?: string; deep?: string }) => s.setDoing((was) => (was?.kind === "spot" ? { ...was, ...now } : was));
  const size = d === undefined ? HOLE : readSize(d), depth = deep === undefined ? "through" : readDeep(deep), bad = !size || size < 0 || !depth;
  useEffect(() => {
    if (!face) return;
    if (bad) s.say(notSize(!size || size < 0 ? d : deep), true);
    if (bad || !drill(c, s, face, size, depth)) askSpot(c, s);
  }, [face]);
  const point = () => s.say(HOW);
  /** Up and Down leave the size boxes for the faces, which the arrow keys then step through (over.tsx). */
  const faces = (e: KeyboardEvent) => {
    const all = e.key === "ArrowUp" || e.key === "ArrowDown" ? document.querySelectorAll<SVGElement>(".nx .face") : [];
    if (!all.length) return;
    e.preventDefault();
    all[e.key === "ArrowDown" ? 0 : all.length - 1]!.focus();
  };
  return <div class="floats" role="group" aria-label="Hole" onKeyDown={faces}><div class="opts first">
    <label>Size <Size label="Size" value={HOLE} text={d} first bad={!size || size < 0} onText={(size) => put({ size })} onKeep={point} /></label>
    <label>Deep <Size label="Deep" value="through" text={deep} bad={!depth} onText={(deep) => put({ deep })} onKeep={point} /></label>
    <button class="tog" aria-pressed={depth === "through"} onClick={() => put({ deep: undefined })}>All the way</button>
    <button class="no" aria-label="Let it go" title="Let it go (Esc)" onClick={() => stop(c, s)}><Icon name="close" /></button>
    <span class="hint">{HOW}</span>
  </div></div>;
}
