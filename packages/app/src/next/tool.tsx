// The box beside the part while a solid is made or changed (step S3): an extrude's arrow and size, a hole's place and size.
// Every number goes into the step at once and the real modeller answers for it; only what it built can be kept.
import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { Drawn, DrawnExtrude, DrawnHoleStep, DrawnRevolve } from "@gerarden-cad/core/drawn";
import type { DrawnSketch } from "@gerarden-cad/core/sketch";
import { decimal } from "@gerarden-cad/core/units";
import { angleOf, AXES, badAngle, badCount, badTop, combineWords, comes, DIAGONAL, MAX_ROW, MIRROR_AXES, mirrorFields, newTop, orNamed, partName, readAmount, readTop, rowDirections, rowFields, topBox, topOf, TOPS, topSizes, topWords, WAYS as SIDES, withMirror, withRow, withTop, heldBy, whyNot, tooFine, type SolidStep } from "../solids/rules.ts";
import { sizedStep } from "../editing.ts";
import type { Ctx } from "../state.tsx";
import { askSpot, circlesOf, drill, flat, FROM_BELOW, HOLE, into, madeOf, moveHole, nameOf, oneHole, onSketch, others, outOf, profiles, repeat, sketchOf, snap, spanOn, steps, stop, thickOf, touching, under, usersOf, type Pull } from "./draw.tsx";
import { Icon } from "./icons.tsx";
import { At, Line, path, round, ruled, Size, tabRound } from "./marks.tsx";
import { along, at3, farOff, onFlat, pixel, type Flat, type Lens, type P2, type P3 } from "./page.ts";
import { drag } from "./panes.tsx";
import { sideOf } from "./pickbar.tsx";
import type { Doing, Screen } from "./screen.ts";
import { outlines } from "./shapes.ts";
import { exactSize, notSize, readSize, showSize } from "./size.ts";

const STEM = 72, HEAD = 10, BESIDE = 48, OVER = 28, EDGE = 8, GRIP = 8; // CAD: pixels: how long the arrow is, how wide its head, how far right of its size the choices stand, how far past the arrow the size does, what is left clear round a card, and the grip of a turn
const SIDE_COUNT = 4; // CAD: a card stands on one of four sides, or in a lower corner
const PAST = 0.75, WHOLE = 360, HALF = 180, STEPS = 48; // CAD: inches an axis runs past the sketch; degrees of a whole turn and of half a turn; the straight pieces a drawn turn has
const GAUGE_HINT = "or a gauge, such as 11 ga"; // CAD: an example of how a thickness is written
const LEAST = 1 / 16; // CAD: the thinnest a dragged arrow leaves, in inches
const WAYS = [["new", "New part"], ["join", "Join"], ["cut", "Cut"]] as const;
const other = { toward: "away", away: "toward", both: "both" } as const;
/** A size of the design that is called "all" wins from the word. A number is kept to four places, as by command. */
const readDeep = (c: Ctx, t: string): number | "through" | null => {
  if (/^(through|all|all the way)$/i.test(t.trim()) && (/^through$/i.test(t.trim()) || comes(t.trim(), c.resolveDrawing) === null)) return "through";
  const n = orNamed(readSize(t), t, c.resolveDrawing);
  return typeof n !== "number" ? n : n > 0 ? Number(decimal(n)) : null;
};
/** What is said of a depth that cannot be read. */
const notDeep = (c: Ctx, t: string | undefined) => whyNot(t ?? "", c.resolveDrawing) || notSize(t, ", or through");

/** The angle as its box shows it: a formula as typed. */
const degrees = (step: DrawnRevolve): string => { const a: number | string = angleOf(step); return typeof a === "string" ? a : decimal(a); };
/** What the step in hand does, in one line, and that keeping it lets go of the name that held its size. */
export function toolWords(c: Ctx): { text: string; bad?: boolean } | null {
  const does = doing(c), name = c.preview && heldBy(steps(c).find((d) => d.name === c.preview!.name), c.preview);
  return does && !does.bad && name ? { text: `${does.text} Keeping it puts a plain size in the place of ${name}; Esc leaves ${name}.` } : does;
}
function doing(c: Ctx): { text: string; bad?: boolean } | null {
  const held = c.preview;
  if (!held) return null;
  const step = sizedStep(held, c.resolveDrawing) ?? held; // a named size is said as what it comes to
  if (step.kind === "combine" && (step.into === "" || step.tool === "")) return { text: step.into === "" ? "Click the solid that is kept." : `${step.into} is kept. Now click the solid that is used up.` };
  const { wrong } = madeOf(c, held);
  if (wrong) return { text: wrong, bad: true };
  if (step.kind === "hole") {
    const k = sketchOf(c, step.sketch), many = k ? circlesOf(k).length : 0, row = step.copies && rowFields(step);
    return { text: `Cuts ${step.into}, ${step.depth === "through" ? "right through" : `${showSize(step.depth)} deep`}${row ? `, ${row.count} in a row, ${showSize(Number(row.spacing))} apart` : step.mirror ? ", and the same on the other side of the line" : many > 1 ? `, ${many} holes` : ""}${topWords(step, showSize)}.` };
  }
  if (step.kind === "combine") return { text: combineWords(step) };
  if (step.kind === "shell") return { text: `Hollows ${step.into}, open at the ${sideOf([0, 1, 2].map((i) => ("XYZ"[i] === step.open.axis ? (step.open.side === "max" ? 1 : -1) : 0))).toLowerCase()}, with a wall of ${exactSize(step.thickness)}.` }; // CAD: X, Y and Z
  if (step.kind === "fillet" || step.kind === "chamfer") return { text: `${step.kind === "fillet" ? "Rounds" : "Cuts off"} the four edges of ${step.into} that run along ${step.edges.straightAxis}, ${step.kind === "fillet" ? `${exactSize(step.r)} in radius` : `${exactSize(step.d)} from each side`}.` };
  const op = step.op ?? "new", far = step.kind === "revolve" ? `turned ${degrees(step)} degrees about ${AXES.find(([v]) => v === step.axis)?.[1].toLowerCase()}` : `${thickOf(c, step)} ${op === "cut" ? "deep" : "thick"}${step.way === "both" ? ", half each way" : ""}`;
  return { text: op === "new" ? `A new part, ${far}.` : `${op === "join" ? "Adds to" : "Cuts"} ${step.into}, ${far}.` };
}

/** Keeps the step or lets go of it. Enter before the modeller has answered is kept until it does, and so is what was started after it (draw.tsx, leave). */
export function useKeep(c: Ctx, s: Screen, step: Pull) {
  const [want, setWant] = useState(false), made = madeOf(c, step), { live } = s;
  useEffect(() => {
    if (!want) return;
    if (made.wrong) { if (live.keep?.next) s.say(null); live.keep = null; return setWant(false); }
    if (!made.ok) return;
    const next = live.keep?.next;
    live.keep = null;
    c.acceptSolid(made.next as Drawn[]);
    c.setPreview(null); c.setSelected(null); s.setDoing(null); s.say(null);
    if (next) void Promise.resolve().then(() => next(live.c, live.s!)); // the screen is drawn with the kept step by then
  });
  return { want, made, keep: () => { live.keep ??= {}; setWant(true); }, wait: () => { live.keep = null; setWant(false); }, drop: () => stop(c, s) };
}
/** What is typed in the boxes of the tool in hand, by box. */
export function useTyped(c: Ctx) {
  const { typed } = c.modelled, [text, set] = useState(typed.current);
  return [text, (now: Record<string, string>) => set(typed.current = now)] as const;
}
export const OkNo = ({ held, busy, keep, drop }: { held: boolean; busy: boolean; keep: () => void; drop: () => void }) => <span class="oks">
  <button class="go ok" aria-label="Keep it" title="Keep it (Enter)" aria-busy={busy} disabled={held} onClick={keep}><Icon name="finish" /></button><button class="no" aria-label="Let it go" title="Let it go (Esc)" onClick={drop}><Icon name="close" /></button></span>;

const meet = (a: DOMRect | { left: number; top: number; right: number; bottom: number }, b: DOMRect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
/**
 * The choices of a tool, beside the size they belong to: on its right, else left, under or over it, where they cover no size box
 * and nothing that is pulled, and no panel while there is room. The side they stand on is kept while it still does.
 */
export function Card({ p, children }: { p: P2; children: ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null), side = useRef(0);
  useLayoutEffect(() => {
    const el = ref.current!, root = el.closest<HTMLElement>(".nx")!, o = el.parentElement!.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight, of = (q: string) => [...root.querySelectorAll(q)].filter((e) => e !== el).map((e) => e.getBoundingClientRect()).filter((r) => r.width);
    const top = of(".bar")[0]!.bottom - o.top + EDGE, low = of(".rule")[0]!.top - o.top - EDGE - h, hold = (lo: number, v: number, hi: number) => Math.max(lo, Math.min(hi, v));
    const sizes = of(".floats .spot"), rest = [...of(".word, .pane, .cube"), ...of(".over :is(.copy, .turngrip, .head, .take, .hit)")];
    const all = [[p[0] + BESIDE, p[1] - h / 2], [p[0] - BESIDE - w, p[1] - h / 2], [p[0] - w / 2, p[1] + OVER], [p[0] - w / 2, p[1] - OVER - h], [EDGE, low], [o.width, low]].map(([x, y], i) => { // CAD: the 4 sides, then the two lower corners
      const left = hold(EDGE, x!, o.width - EDGE - w), y0 = hold(top, y!, low), r = { left: left + o.left, top: y0 + o.top, right: left + o.left + w, bottom: y0 + o.top + h }, hit = (l: DOMRect[]) => l.filter((b) => meet(r, b)).length;
      return { i, left, y0, cost: [hit(sizes), hit(rest), i === side.current && i < SIDE_COUNT ? 0 : 1 + i] };
    }).sort((a, b) => a.cost[0]! - b.cost[0]! || a.cost[1]! - b.cost[1]! || a.cost.at(-1)! - b.cost.at(-1)!);
    side.current = all[0]!.i;
    Object.assign(el.style, { left: `${all[0]!.left}px`, top: `${all[0]!.y0}px` });
  });
  return <div class="spot opts card" ref={ref} onKeyDown={tabRound}>{children}</div>;
}
/** A new part, or a join or cut, and of which part. */
const Makes = ({ op, rest, into, pick, part }: { op: "new" | "join" | "cut"; rest: string[]; into: string | undefined; pick: (op: "new" | "join" | "cut") => void; part: (name: string) => void }) => <>
  <span class="switch" role="group" aria-label="What it makes">{WAYS.map(([v, l]) => <button aria-pressed={op === v} disabled={v !== "new" && !rest.length} title={v !== "new" && !rest.length ? "There is no other solid yet" : undefined} onClick={() => pick(v)}>{l}</button>)}</span>
  {op !== "new" && <Choose label="Part" value={into} all={rest} pick={part} />}</>;
/** One of these names, when there is more than one to choose from. */
export const Choose = ({ label, value, all, pick, always }: { label: string; value: string | undefined; all: string[]; pick: (name: string) => void; always?: boolean }) => !always && all.length < 2 && all[0] === value ? null : <select aria-label={label} value={value} onChange={(e) => pick(e.currentTarget.value)}>{!all.includes(value!) && <option value={value} disabled>{value === "" ? "Pick one" : `${partName(value)} (unavailable)`}</option>}{all.map((name) => <option value={name}>{name}</option>)}</select>;
/** The other sketches it could be made from, to click in the view: those nothing is made from yet, so that none hides behind its own part. */
const Others = ({ c, lens, step, pick }: { c: Ctx; lens: Lens; step: DrawnExtrude | DrawnRevolve; pick: (k: DrawnSketch) => void }) => <svg class="over" aria-hidden="true">
  {profiles(c, step).filter((k) => k.name !== step.sketch && !usersOf(c, k.name).length).map((k) => <g class="take" data-take={k.name} onClick={() => pick(k)}>{outlines(k).map((o) => <Line class="shape closed" d={path(o.pts.map((p) => pixel(lens, at3(flat(k), p))), o.closed)} />)}</g>)}</svg>;

/** The part being made or changed is the one that shows blue. */
export function useShown(c: Ctx, name: string): void {
  const id = c.modelled.previewParts.find((p) => p.name === name)?.mesh.id ?? c.solidRows.find((p) => p.name === name)?.id ?? null;
  useEffect(() => c.setSelected(id), [id]);
}
/** The parts a tool works on are brought into sight when the middle of fewer than it needs can be seen, out from under the bars, once the view has them: a view that was moved close to one stays. */
export function useSeen(c: Ctx, lens: Lens, names: string[], need: number, when: string): void {
  const now = useRef(lens);
  now.current = lens;
  const ids = names.flatMap((name) => c.solids.find((p) => nameOf(c, p.id) === name)?.id ?? []);
  useEffect(() => {
    let next = 0;
    const look = () => {
      const v = c.viewer.current, all = ids.map((id) => v?.bounds(id));
      if (!v || all.some((b) => !b)) { next = requestAnimationFrame(look); return; }
      const seen = all.filter((b) => {
        const mid = [0, 1, 2].map((i) => (b![2 * i]! + b![2 * i + 1]!) / 2) as P3, [x, y] = pixel(now.current, mid), r = c.host.current!.getBoundingClientRect(), top = document.elementFromPoint(x + r.left, y + r.top);
        return farOff(now.current, mid) > 0 && !!top && (c.host.current!.contains(top) || !!top.closest(".over, .floats"));
      });
      if (seen.length < need) v.fit();
    };
    look();
    return () => cancelAnimationFrame(next);
  }, [when]);
}
export function SolidBox({ c, s, lens, step }: { c: Ctx; s: Screen; lens: Lens; step: SolidStep }) {
  const k = sketchOf(c, step.sketch), target = step.kind !== "hole" && (step.op ?? "new") === "new" ? step.name : step.into!;
  const id = c.modelled.previewParts.find((p) => p.name === target)?.mesh.id;
  useEffect(() => {
    if (!id) return;
    c.setSelected(id);
    // A part that was not there yet is brought into sight, once the view has it.
    if (target !== step.name || c.drawn.some((d) => d.name === target)) return;
    let next = 0;
    const look = () => { const v = c.viewer.current; if (v?.bounds(id)) v.keepInSight([id]); else next = requestAnimationFrame(look); };
    look();
    return () => cancelAnimationFrame(next);
  }, [id]);
  if (!k || (step.kind === "hole" && !circlesOf(k).length)) return null; // comeBack sends it to the old screen (draw.tsx)
  const all = { c, s, lens, k };
  return step.kind === "hole" ? <HoleBox {...all} step={step} /> : step.kind === "revolve" ? <TurnBox {...all} step={step} /> : <PullBox c={c} s={s} lens={lens} step={step} k={k} />;
}

function PullBox({ c, s, lens, step, k }: { c: Ctx; s: Screen; lens: Lens; step: DrawnExtrude; k: DrawnSketch }) {
  const { want, made, keep, wait, drop } = useKeep(c, s, step), [{ size: text }, setTyped] = useTyped(c), setText = (size?: string) => setTyped(size === undefined ? {} : { size });
  const op = step.op ?? "new", rest = others(c, step), usual = (op: string) => (op === "cut" ? into(k) : outOf(k));
  /** The way a plain number goes; a minus sign goes the other way. back: the way it went before both. */
  const plus = useRef(step.way === "both" ? usual(op) : step.way ?? "away"), back = useRef(plus.current), wayOf = (minus: boolean) => (minus ? other[plus.current] : plus.current);
  const read = (t: string) => orNamed(readSize(t), t, c.resolveDrawing), n = text === undefined ? step.distance : read(text), bad = !n, long = comes(step.distance, c.resolveDrawing) ?? 1;
  const put = (d: number, more: Partial<DrawnExtrude> = {}) => { wait(); c.setPreview({ ...step, ...more, distance: typeof d === "string" ? d : Math.abs(d), way: step.way === "both" ? "both" : wayOf(d < 0) }); };
  const type = (t: string) => { setText(t); s.say(null); const d = read(t); if (d) put(d); else wait(); };
  const pickOp = (to: typeof op) => {
    if (to === op) return;
    plus.current = back.current = usual(to);
    const { into: was, ...bare } = step, name = was ?? touching(c, k, rest), way = step.way === "both" ? "both" : plus.current;
    wait();
    if (n && n < 0) setText(); // it goes the usual way of what it makes now, so its box says no minus
    c.setPreview(to === "new" ? { ...bare, op: to, way } : { ...bare, op: to, way, into: name! });
  };
  const remake = (name: string) => { const to = sketchOf(c, name)!; wait(); if (outOf(to) !== outOf(k)) { plus.current = other[plus.current]; back.current = other[back.current]; } c.setPreview(onSketch(c, step, to)); };
  const both = () => {
    wait();
    if (step.way !== "both") back.current = step.way ?? "away";
    c.setPreview({ ...step, way: step.way !== "both" ? "both" : text !== undefined && n ? wayOf(n < 0) : back.current });
  };
  const page = flat(k), places = outlines(k).flatMap((o) => o.pts), mid = [0, 1].map((i) => (Math.min(...places.map((p) => p[i]!)) + Math.max(...places.map((p) => p[i]!))) / 2) as P2;
  const dir = page.n.map((x) => (step.way === "toward" || step.way === "both" ? x : -x)) as P3, from = at3(page, mid), reach = step.way === "both" ? long / 2 : long;
  const tip = from.map((x, i) => x + dir[i]! * reach) as P3, a = pixel(lens, tip), b = pixel(lens, tip.map((x, i) => x + dir[i]!) as P3), l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const u: P2 = l < 1 ? [0, -1] : [(b[0] - a[0]) / l, (b[1] - a[1]) / l], end = (n: number): P2 => [a[0] + u[0] * n, a[1] + u[1] * n], top = end(STEM), size = end(STEM + OVER);
  const pull = (e: PointerEvent) => {
    if (e.button) return;
    e.preventDefault(); e.stopPropagation();
    const r = c.host.current!.getBoundingClientRect(), at = (x: number, y: number): P2 => [x - r.left, y - r.top], was = along(lens, from, dir, at(e.clientX, e.clientY)), sign = step.way === plus.current ? 1 : -1, ends = step.way === "both" ? 2 : 1; // CAD: half of it goes each way
    drag(e, e.currentTarget as unknown as HTMLElement, (dx, dy) => { const d = snap(long + (along(lens, from, dir, at(e.clientX + dx, e.clientY + dy)) - was) * ends) || LEAST; setText(); put(d * sign); }, () => {});
  };
  return <>
    <Others c={c} lens={lens} step={step} pick={(to) => remake(to.name)} />
    <svg class="over pull" aria-hidden="true"><path class="stem-case" d={path([a, top])} /><path class="stem" d={path([a, top])} /><circle cx={a[0]} cy={a[1]} r={HEAD - 2} />
      <path class="head" d={path([end(STEM + HEAD), [top[0] - u[1] * HEAD, top[1] + u[0] * HEAD], [top[0] + u[1] * HEAD, top[1] - u[0] * HEAD]], true)} /><path class="hold" d={path([a, end(STEM + HEAD)])} onPointerDown={pull} /></svg>
    <div class="floats" role="group" aria-label="Extrude">
      <At p={size} tag={op === "cut" ? "Deep" : "Thick"} off={[a, end(STEM / 2), top]}><Size label={op === "cut" ? "Deep" : "Thick"} value={typeof step.distance === "string" ? step.distance : thickOf(c, step)} text={text} first bad={bad} onText={type} onKeep={() => (bad ? s.say(whyNot(text ?? "", c.resolveDrawing) || notSize(text), true) : keep())} /></At>
      <Card p={size}>
        <Makes op={op} rest={rest} into={step.into} pick={pickOp} part={(into) => { wait(); c.setPreview({ ...step, into }); }} />
        <button class="tog" aria-pressed={step.way === "both"} title="Half of it goes to each side of the sketch" onClick={both}>{SIDES.find(([v]) => v === "both")![1]}</button>
        <Choose label="Profile" value={step.sketch} all={profiles(c, step).map((x) => x.name)} pick={remake} />
        <OkNo held={bad || !!made.wrong} busy={want} keep={keep} drop={drop} />
        <span class="hint">{GAUGE_HINT}</span>
      </Card>
    </div>
  </>;
}

/** A place that far round a turn: its page starts at the outline's far side and turns the way the modeller does. */
const around = (r: number, deg: number): P2 => [r * Math.cos(deg * Math.PI / HALF), r * Math.sin(deg * Math.PI / HALF)];

function TurnBox({ c, s, lens, step, k }: { c: Ctx; s: Screen; lens: Lens; step: DrawnRevolve; k: DrawnSketch }) {
  const { want, made, keep, wait, drop } = useKeep(c, s, step), [{ size: text }, setTyped] = useTyped(c), setText = (size?: string) => setTyped(size === undefined ? {} : { size }), op = step.op ?? "new", rest = others(c, step), angle = comes(angleOf(step), c.resolveDrawing) ?? WHOLE;
  const read = (t: string) => orNamed(readAmount(t, true), t, c.resolveDrawing, true), bad = text !== undefined && read(text) === null, put = (now: DrawnRevolve) => { wait(); s.say(null); c.setPreview(now); };
  const type = (t: string) => { setText(t); s.say(null); const angle = read(t); if (angle) put({ ...step, angle }); else wait(); };
  const pickOp = (to: typeof op) => { const { into: was, ...bare } = step, name = was ?? touching(c, k, rest); put(to === "new" ? { ...bare, op: to } : { ...bare, op: to, into: name! }); };
  const pickAxis = (axis: DrawnRevolve["axis"]) => put({ ...step, axis });
  const page = flat(k), places = [[0, 0] as P2, ...outlines(k).flatMap((o) => o.pts)], span = (i: number) => [Math.min(...places.map((p) => p[i]!)), Math.max(...places.map((p) => p[i]!))] as P2;
  // Across the axis is the way out to the far side of the outline; along it is its middle.
  const run = step.axis === "x" ? 0 : 1, [lo, hi] = span(1 - run), far = Math.abs(lo) > hi ? lo : hi, r = Math.abs(far) || 1, drawn = places.slice(1).map((p) => p[run]!), mid = (Math.min(...drawn) + Math.max(...drawn)) / 2;
  const dir = run ? page.v : page.u, out = (run ? page.u : page.v).map((x) => (far < 0 ? -x : x)) as P3, turn: Flat = { o: at3(page, run ? [0, mid] : [mid, 0]), u: out, v: [dir[1] * out[2] - dir[2] * out[1], dir[2] * out[0] - dir[0] * out[2], dir[0] * out[1] - dir[1] * out[0]] };
  const px = (deg: number, more = 0) => pixel(lens, at3(turn, around(r + more, deg))), end = px(angle), hub = pixel(lens, turn.o), l = Math.hypot(end[0] - hub[0], end[1] - hub[1]) || 1, box: P2 = [end[0] + (end[0] - hub[0]) / l * BESIDE, end[1] + (end[1] - hub[1]) / l * BESIDE];
  const pull = (e: PointerEvent) => {
    if (e.button) return;
    e.preventDefault(); e.stopPropagation();
    const b = c.host.current!.getBoundingClientRect(), at = (x: number, y: number) => { const [a, d] = onFlat(lens, turn, [x - b.left, y - b.top]); return Math.atan2(d, a) * HALF / Math.PI; };
    let was = at(e.clientX, e.clientY), sum = angle;
    drag(e, e.currentTarget as unknown as HTMLElement, (dx, dy) => { const now = at(e.clientX + dx, e.clientY + dy); sum += ((now - was + WHOLE + HALF) % WHOLE) - HALF; was = now; setText(); put({ ...step, angle: Math.max(1, Math.min(WHOLE, Math.round(sum))) }); }, () => {});
  };
  return <>
    <Others c={c} lens={lens} step={step} pick={(to) => put(onSketch(c, step, to))} />
    <svg class="over turn" aria-hidden="true">
      {AXES.map(([v]) => { const i = v === "x" ? 0 : 1, [a, b] = span(i), at = (n: number) => pixel(lens, at3(page, i ? [0, n] : [n, 0])), d = path([at(a - PAST), at(b + PAST)]); return <g class={step.axis === v ? "axis on" : "axis"} data-axis={v} onClick={() => pickAxis(v)}><Line class="axisline" d={d} /><path class="hit" d={d} /></g>; })}
      <Line class="dimline" d={path(Array.from({ length: STEPS + 1 }, (_, i) => px(angle * i / STEPS)))} /><Line class="guide" d={`${path([hub, px(0)])}${path([hub, end])}`} />
      <circle class="turngrip" cx={end[0]} cy={end[1]} r={GRIP} onPointerDown={pull} /></svg>
    <div class="floats" role="group" aria-label="Revolve">
      <At p={box} tag="Angle" off={[end]}><Size label="Angle" value={degrees(step)} text={text} first bad={bad} onText={type} onKeep={() => (bad ? s.say(whyNot(text ?? "", c.resolveDrawing, true) || badAngle(text), true) : keep())} /></At>
      <Card p={box}>
        <span class="switch" role="group" aria-label="Axis">{AXES.map(([v, l]) => <button aria-pressed={step.axis === v} onClick={() => pickAxis(v)}>{l}</button>)}</span>
        <Makes op={op} rest={rest} into={step.into} pick={pickOp} part={(into) => put({ ...step, into })} />
        <Choose label="Profile" value={step.sketch} all={profiles(c, step).map((x) => x.name)} pick={(name) => put(onSketch(c, step, sketchOf(c, name)!))} />
        <OkNo held={bad || !!made.wrong} busy={want} keep={keep} drop={drop} />
        <span class="hint">degrees, or pull the round grip</span>
      </Card>
    </div>
  </>;
}

const COPIES = [["once", "Once"], ["row", "Row"], ["mirror", "Mirror"]] as const;
function HoleBox({ c, s, lens, step, k }: { c: Ctx; s: Screen; lens: Lens; step: DrawnHoleStep; k: DrawnSketch }) {
  const { want, made, keep, wait, drop } = useKeep(c, s, step), [text, setText] = useTyped(c), h = oneHole(c, step), all = circlesOf(k), { at, d } = all[0]!, page = flat(k), px = (p: P2) => pixel(lens, at3(page, p));
  const row = step.copies ? rowFields(step) : null, axes = rowDirections[k.plane], fields = mirrorFields(step), mirror = step.mirror, how = row ? "row" : mirror ? "mirror" : "once";
  // Drilled up from below: its sketch looks into the part, so it can only go all the way.
  const { current: mine } = c.modelled.before, flatOut = !k.toward && mine?.step === step.name && mine.fresh;
  const top = topOf(step), sizes = topSizes(step);
  /** What is typed in one of the two boxes of a wider top, read as every size here; null for what is none. */
  const inTop = (f: "across" | "more", t: string): number | null => {
    if (tooFine(t)) return null;
    const which = f === "across" ? 0 : 1, plain = which && top === "countersink" ? null : readSize(t), n = top ? readTop(top, which, plain === null ? t : decimal(plain)) : null;
    return n !== null && (comes(n, c.resolveDrawing) ?? 0) > 0 ? n : null;
  };
  /** The step with what is typed in a box of the row or the mirror; what is wrong with that is said in the old screen's own words. */
  const inRow = (patch: Partial<NonNullable<typeof row>>) => withRow(step, row!, patch, axes, step), inMirror = (patch: Partial<typeof fields>) => withMirror(step, fields, patch);
  const fault = (f: string, t: string): string => {
    if (f === "count" || f === "spacing") return row ? inRow({ [f]: t }).bad : "";
    if (f === "offset") return mirror ? inMirror({ offset: t }).bad : "";
    if (f === "across" || f === "more") return top && inTop(f, t) === null ? whyNot(t, c.resolveDrawing, f === "more" && top === "countersink") || badTop(top, f === "across" ? 0 : 1, t) : "";
    const n = f === "deep" ? readDeep(c, t) : readSize(t);
    if (f === "deep" && n !== null && n !== "through" && flatOut) return FROM_BELOW;
    return n === null || (f === "d" && (n as number) <= 0) ? (f === "deep" ? notDeep(c, t) : notSize(t)) : "";
  };
  const wrong = (f: string) => text[f] !== undefined && !!fault(f, text[f]!), why = Object.keys(text).find(wrong);
  /** Of what is still typed, the first that is refused is said, so that the reason a hole cannot be kept is always there to read. */
  const tell = (now: Record<string, string>) => { const f = Object.keys(now).find((f) => fault(f, now[f]!)); s.say(f ? fault(f, now[f]!) : null, !!f); };
  // What was typed for a row or a mirror goes with it.
  const had = useRef(how);
  useLayoutEffect(() => { if (had.current === how) return; had.current = how; const { count: _, spacing: __, offset: ___, ...rest } = text; setText(rest); tell(rest); }, [how]);
  const put = (now: DrawnHoleStep) => { wait(); c.setPreview(now); };
  const type = (f: string) => (t: string) => {
    const { [f]: _, ...rest } = text, bad = fault(f, t);
    setText({ ...rest, [f]: t }); wait();
    if (bad === FROM_BELOW) s.say(bad, true); else tell(rest);
    if (bad) return;
    if (f === "count" || f === "spacing") return put(inRow({ [f]: t }).step);
    if (f === "offset") return put(inMirror({ offset: t }).step);
    if (f === "across" || f === "more") return put(withTop(step, top!, f === "across" ? 0 : 1, inTop(f, t)!));
    const n = f === "deep" ? readDeep(c, t) : readSize(t);
    if (f === "deep") c.setPreview({ ...step, depth: n! }); else moveHole(c, h!, f === "x" ? [n as number, at[1]] : f === "y" ? [at[0], n as number] : at, f === "d" ? n as number : d);
  };
  const done = () => (why ? s.say(fault(why, text[why]!), true) : keep()), box = (f: string, label: string, value: number | string) => <Size label={label} value={value} text={text[f]} bad={wrong(f)} onText={type(f)} onKeep={done} />;
  const X = ruled(px, [0, 0], [at[0], 0], [0, at[1] < 0 ? 1 : -1]), Y = ruled(px, [0, 0], [0, at[1]], [at[0] < 0 ? 1 : -1, 0]), D = round(px, at, d / 2);
  // The copies as they will be cut: each is the first one moved, or turned over about the line.
  const way = (step.copies?.row?.step ?? [0, 0, 0]) as P3, rings = outlines(k).filter((o) => o.items.some((id) => "circle" in k.items[id]!)).map((o) => o.pts), over = (p: P2): P2 => (mirror?.axis === "x" ? [2 * mirror.at - p[0], p[1]] : [p[0], 2 * mirror!.at - p[1]]); // CAD: as far past the line as it is before it
  const copies = row ? Array.from({ length: row.diagonal || !badCount(row.count) ? Math.min(Number(row.count), MAX_ROW) - 1 : 0 }, (_, i) => rings[0]!.map((p) => pixel(lens, at3(page, p).map((x, j) => x + way[j]! * (i + 1)) as P3))) : mirror ? [rings[0]!.map((p) => px(over(p)))] : [];
  const span = mirror && spanOn(c, k, step.into), line = span && (mirror.axis === "x" ? [[mirror.at, span[1][0] - PAST], [mirror.at, span[1][1] + PAST]] : [[span[0][0] - PAST, mirror.at], [span[0][1] + PAST, mirror.at]]) as P2[];
  /** Pulls the copies apart, or the line they are turned about: i is the copy in the hand, 0 the line. */
  const pull = (i: number) => (e: PointerEvent) => {
    if (e.button || row?.diagonal) return;
    e.preventDefault(); e.stopPropagation();
    const b = c.host.current!.getBoundingClientRect(), m = mirror?.axis === "x" ? 0 : 1, long = Number(row?.spacing) || 1, dir = way.map((x) => x / long) as P3, share = row ? i : i ? 2 : 1; // CAD: a turned copy goes twice as far as its line
    const to = (x: number, y: number) => { const p: P2 = [x - b.left, y - b.top]; return (row ? along(lens, at3(page, at), dir, p) : under(lens, k, p)[m]) / share; }, was = to(e.clientX, e.clientY);
    drag(e, e.currentTarget as unknown as HTMLElement, (dx, dy) => {
      const by = to(e.clientX + dx, e.clientY + dy) - was;
      const { spacing: _, offset: __, ...rest } = text;
      setText(rest); tell(rest);
      put(row ? inRow({ spacing: String(Math.max(LEAST, snap(long + by))) }).step : inMirror({ offset: String(snap(mirror!.at + by)) }).step);
    }, () => {});
  };
  return <>
    <svg class="over holes" aria-hidden="true">{h ? <><Line class="guide" d={`${path([px(at), px([at[0], 0])])}${path([px(at), px([0, at[1]])])}`} />{X.art}{Y.art}{D.art}</> : rings.map((pts) => <Line class="shape on" d={path(pts.map(px), true)} />)}
      {line && <g class="axis on" onPointerDown={pull(0)}><Line class="axisline" d={path(line.map(px))} /><path class="hit" d={path(line.map(px))} /></g>}
      {copies.map((pts, i) => <g class={row?.diagonal ? "still" : ""} data-copy={i + 1} onPointerDown={pull(i + 1)}><Line class={made.wrong ? "copy bad" : "copy"} d={path(pts, true)} /></g>)}</svg>
    <div class="floats" role="group" aria-label="Hole">
      {h && ([["x", "X", X.box, at[0]], ["y", "Y", Y.box, at[1]], ["d", "Size", D.box, d]] as const).map(([f, label, p, value], i) => <At p={p} tag={label} off={[]}><Size label={label} value={value} text={text[f]} first={!i} bad={wrong(f)} onText={type(f)} onKeep={done} /></At>)}
      <Card p={D.box}>
        <label>Deep <Size label="Deep" value={step.depth} text={text.deep} first={!h} bad={wrong("deep")} onText={type("deep")} onKeep={done} /></label>
        <button class="tog" aria-pressed={step.depth === "through"} onClick={() => { const { deep: _, ...rest } = text; setText(rest); tell(rest); put({ ...step, depth: "through" }); }}>All the way</button>
        <Choose label="Part" value={step.into} all={others(c, step)} pick={(into) => put({ ...step, into })} />
        <select aria-label="Top" value={top ?? "plain"} onChange={(e) => { const { across: _, more: __, ...rest } = text; setText(rest); tell(rest); put(newTop(step, e.currentTarget.value as typeof TOPS[number][0], k)); }}>{TOPS.map(([v, l]) => <option value={v}>{l}</option>)}</select>
        {top && <><label>Across {box("across", "Across", sizes[0])}</label><label>{topBox[top]} {box("more", topBox[top], sizes[1])}</label></>}
        <span class="switch" role="group" aria-label="How many">{COPIES.map(([v, l]) => <button aria-pressed={how === v} onClick={() => { if (v !== how) { wait(); repeat(c, step, v); } }}>{l}</button>)}</span>
        {row?.diagonal ? <span class="hint" data-kept>{DIAGONAL} {row.count} holes, {showSize(Number(row.spacing))} apart.</span> : row && <>
          <label>Count {box("count", "Count", row.count)}</label><label>Spacing {box("spacing", "Spacing", Number(row.spacing))}</label>
          <select aria-label="Direction" value={row.direction} onChange={(e) => put(inRow({ direction: e.currentTarget.value }).step)}>{axes.map((a) => <option value={a}>{a}</option>)}</select></>}
        {mirror && <><select aria-label="Sketch axis" value={mirror.axis} onChange={(e) => put(inMirror({ axis: e.currentTarget.value as "x" | "y" }).step)}>{MIRROR_AXES.map(([v, l]) => <option value={v}>{l}</option>)}</select>
          <label>Offset {box("offset", "Offset", mirror.at ?? "")}</label></>}
        <OkNo held={!!why || !!made.wrong} busy={want} keep={done} drop={drop} />
      </Card>
    </div>
  </>;
}

const HOW = "Point at a flat face to drill, or press Down to step through the faces.";
/** Before the click: the size and the depth the hole will have, under the bar. */
export function HoleSpot({ c, s }: { c: Ctx; s: Screen }) {
  const { size: d, deep, face } = s.doing as Extract<Doing, { kind: "spot" }>, put = (now: { size?: string; deep?: string }) => s.setDoing((was) => (was?.kind === "spot" ? { ...was, ...now } : was));
  const size = d === undefined ? HOLE : readSize(d), depth = deep === undefined ? "through" : readDeep(c, deep), bad = !size || size < 0 || !depth;
  useEffect(() => {
    if (!face) return;
    if (bad) s.say(!size || size < 0 ? notSize(d) : notDeep(c, deep), true);
    if (bad || !drill(c, s, face, size, depth)) askSpot(c, s);
  }, [face]);
  const point = () => s.say(HOW);
  /** Up and Down leave the size boxes for the faces, which the arrow keys then step through (over.tsx). */
  const faces = (e: KeyboardEvent) => {
    tabRound(e);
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
