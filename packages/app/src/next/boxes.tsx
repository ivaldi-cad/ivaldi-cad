// The boxes beside the part for the tools that work on solids that are there already (step S4, piece A5): round or cut off the
// edges of a box that run one way, hollow it out, and make one solid of two. What they compute, refuse and say is in
// solids/rules.ts, for both screens.
import { useEffect, useLayoutEffect, useRef } from "preact/hooks";
import type { DrawnCombine } from "@gerarden-cad/core/drawn";
import { FARTHEST } from "@gerarden-cad/core/drawn-common";
import type { FaceHit } from "../viewer.ts";
import { badBoxSize, COMBINES, comes, EDGE_AXES, orNamed, readAmount, type EdgeStep, type ReplayStep } from "../solids/rules.ts";
import type { Ctx } from "../state.tsx";
import { askFace, boxOf, plainBoxes, nameOf, NOT_PLAIN, openSide, snap, unseenPart } from "./draw.tsx";
import { At, Line, path, Size, tabRound } from "./marks.tsx";
import { along, farOff, pixel, type Lens, type P2, type P3 } from "./page.ts";
import { drag } from "./panes.tsx";
import { sideOf } from "./pickbar.tsx";
import type { Screen } from "./screen.ts";
import { exactSize, readSize } from "./size.ts";
import { Card, Choose, OkNo, useKeep, useSeen, useShown, useTyped } from "./tool.tsx";

type BoxStep = Exclude<ReplayStep, { sketch: string } | DrawnCombine>;
const LABEL = { fillet: "Radius", chamfer: "Distance", shell: "Wall" } as const;
const GRIP = 8, OUT = 52, LEAST = 1 / 16, NEAR = 0.01; // CAD: pixels of the grip, and of the size box off its edge; the least a pull leaves, and how much nearer to the eye another part must be to hide an edge, in inches
const amount = (step: BoxStep) => (step.kind === "fillet" ? step.r : step.kind === "chamfer" ? step.d : step.thickness);
const sized = (step: BoxStep, n: number): BoxStep => (step.kind === "fillet" ? { ...step, r: n } : step.kind === "chamfer" ? { ...step, d: n } : { ...step, thickness: n });
/** A gauge is read here too; all else as the old screen reads it. */
const read = (c: Ctx, t: string) => orNamed((/ga/i.test(t) ? readSize(t) : null) ?? readAmount(t), t, c.resolveDrawing);

/** One edge of a box: from where to where, and the two faces that meet there, each by its axis and end (0 the least, 1 the most). */
interface Edge { a: P3; b: P3; faces: [number, number][] }
const across = (i: number) => [(i + 1) % 3, (i + 2) % 3] as const; // CAD: the two other axes of X, Y and Z, in turning order
const at = (box: number[], ends: [number, number][]) => { const p: P3 = [0, 0, 0]; for (const [i, end] of ends) p[i] = box[2 * i + end]!; return p; };
const edgesOf = (box: number[], i: number): Edge[] => { const [j, k] = across(i); return [0, 1].flatMap((t) => [0, 1].map((u) => ({ a: at(box, [[i, 0], [j, t], [k, u]]), b: at(box, [[i, 1], [j, t], [k, u]]), faces: [[j, t], [k, u]] as [number, number][] }))); };
const faceOf = (box: number[], [i, end]: [number, number]) => { const [j, k] = across(i); return ([[0, 0], [1, 0], [1, 1], [0, 1]] as const).map(([t, u]) => at(box, [[i, end], [j, t], [k, u]])); };
/** Whether a face of the box looks toward the eye: its corners then go round the way they are written. */
function faces(lens: Lens, box: number[], face: [number, number]): boolean {
  const p = faceOf(box, face).map((q) => pixel(lens, q)), turn = p.reduce((n, a, i) => { const b = p[(i + 1) % p.length]!; return n + a[0] * b[1] - b[0] * a[1]; }, 0);
  return face[1] ? turn < 0 : turn > 0;
}
const middle = ({ a, b }: Edge) => a.map((x, i) => (x + b[i]!) / 2) as P3;
/** Into the box from one of its ends. */
const inward = ([i, end]: [number, number]) => { const d: P3 = [0, 0, 0]; d[i] = end ? -1 : 1; return d; };

/** Every click on a face goes to this tool while it is on: again right after each one, and once the app has let go of the click at the tool's start. */
function useFaces(c: Ctx, on: boolean, then: { current: (f: FaceHit) => void }): void {
  const ask = () => { if (on && !c.facing && !c.measuring) askFace(c, (f) => then.current(f)); };
  useLayoutEffect(ask);
  useEffect(ask);
}

/** Fillet, Chamfer and Shell: the group of edges or the open face is clicked, and the size is typed or pulled at one of its edges. */
export function BoxTool({ c, s, lens, step }: { c: Ctx; s: Screen; lens: Lens; step: BoxStep }) {
  const { want, made, keep, wait, drop } = useKeep(c, s, step), [{ size: text }, setTyped] = useTyped(c), shell = step.kind === "shell", label = LABEL[step.kind];
  const come = (n: number | null) => (n === null ? 0 : comes(n, c.resolveDrawing) ?? 0), fits = (n: number | null) => come(n) > 0 && come(n) <= FARTHEST;
  const typedIn = amount(step), value = come(typedIn), bad = !fits(text === undefined ? typedIn : read(c, text));
  const put = (now: BoxStep) => { wait(); if (!bad) s.say(null); c.setPreview(now); };
  const type = (t: string) => { const d = read(c, t); setTyped({ size: t }); s.say(null); wait(); if (fits(d)) c.setPreview(sized(step, d!)); };
  const names = plainBoxes(c, step).filter((name) => name === step.into || !unseenPart(c, name)), box = boxOf(c, step.into);
  useShown(c, step.into);
  useSeen(c, lens, [step.into], 1, step.into);
  /** After a click in the view the size is typed at once, or kept with Enter. */
  const ask = () => document.querySelector<HTMLElement>(".floats .sz")?.focus({ preventScroll: true });

  // Shell: any click on a face opens that side, until it is kept.
  const open = useRef<(f: FaceHit) => void>(() => {});
  open.current = (f) => {
    ask();
    const name = nameOf(c, f.id), side = names.includes(name) && openSide(c, name, f);
    if (!side) return s.say(names.includes(name) ? "Click a flat side of the box." : `${name} is not a plain box. ${NOT_PLAIN}`, true);
    if (shell) put({ ...step, into: name, open: side });
  };
  useFaces(c, shell, open);
  useEffect(() => () => c.setFacing(false), []);

  /** The nearest edge under the pointer that no other part stands before. */
  const take = (e: MouseEvent) => {
    if (shell) return;
    const r = c.host.current!.getBoundingClientRect(), to: P2 = [e.clientX - r.left, e.clientY - r.top], hit = c.viewer.current!.faceAt(e.clientX, e.clientY);
    const found = document.elementsFromPoint(e.clientX, e.clientY).flatMap((el) => {
      const { part, axis, nth } = (el as SVGElement).dataset ?? {}, of = part ? boxOf(c, part) : null, line = of && edgesOf(of, Number(axis))[Number(nth)];
      if (!line) return [];
      const i = Number(axis), dir = inward([i, 0]), far = farOff(lens, line.a.map((x, j) => x + dir[j]! * Math.max(0, Math.min(line.b[i]! - line.a[i]!, along(lens, line.a, dir, to)))) as P3);
      return hit && nameOf(c, hit.id) !== part && farOff(lens, [...hit.point] as P3) < far - NEAR ? [] : [{ part: part!, i, far }];
    }).sort((a, b) => a.far - b.far)[0];
    ask();
    if (found) put({ ...step, into: found.part, edges: { straightAxis: EDGE_AXES[found.i]! } } as EdgeStep);
  };

  const axis = shell ? EDGE_AXES.indexOf(step.open?.axis) : EDGE_AXES.indexOf(step.edges?.straightAxis), side: [number, number] = [axis, shell && step.open?.side === "max" ? 1 : 0];
  // Where the size is pulled: at the edge and along the face where that is seen best.
  const spots = !box || axis < 0 ? [] : (shell ? [0, 1, 2].filter((i) => i !== axis).flatMap((i) => edgesOf(box, i)).filter((e) => e.faces.some(([i, end]) => i === axis && end === side[1])) : edgesOf(box, axis)).flatMap((e) =>
    e.faces.flatMap((f, i) => {
      if (shell && f[0] !== axis) return [];
      const from = middle(e), dir = inward(e.faces[1 - i]!), a = pixel(lens, from), b = pixel(lens, from.map((x, j) => x + dir[j]!) as P3);
      return [{ from, dir, a, see: faces(lens, box, f), long: Math.hypot(b[0] - a[0], b[1] - a[1]) }];
    })).sort((a, b) => Number(b.see) - Number(a.see) || b.long - a.long);
  const spot = spots[0], grip = spot && pixel(lens, spot.from.map((x, i) => x + spot.dir[i]! * Math.max(value, 0)) as P3);
  const mid = box ? pixel(lens, [0, 1, 2].map((i) => (box[2 * i]! + box[2 * i + 1]!) / 2) as P3) : [lens.w / 2, lens.h / 2] as P2;
  const far = spot ? Math.hypot(spot.a[0] - mid[0], spot.a[1] - mid[1]) || 1 : 1, beside: P2 = spot ? [spot.a[0] + (spot.a[0] - mid[0]) / far * OUT, spot.a[1] + (spot.a[1] - mid[1]) / far * OUT] : mid;
  const pull = (e: PointerEvent) => {
    if (e.button || !spot) return;
    e.preventDefault(); e.stopPropagation();
    const r = c.host.current!.getBoundingClientRect(), to = (x: number, y: number) => along(lens, spot.from, spot.dir, [x - r.left, y - r.top]), was = to(e.clientX, e.clientY), start = Math.max(value, 0);
    drag(e, e.currentTarget as unknown as HTMLElement, (dx, dy) => { setTyped({}); wait(); s.say(null); c.setPreview(sized(step, Math.min(FARTHEST, Math.max(LEAST, snap(start + to(e.clientX + dx, e.clientY + dy) - was))))); }, () => {});
  };
  const line = (e: Edge) => path([pixel(lens, e.a), pixel(lens, e.b)]), done = () => (bad ? s.say(badBoxSize(step.kind, text ?? String(typedIn)), true) : keep());
  const sides = EDGE_AXES.flatMap((axis, i) => (["min", "max"] as const).map((end) => { const n = inward([i, end === "min" ? 1 : 0]); return { name: sideOf(n), open: { axis, side: end } }; }));
  return <>
    <svg class="over boxes" aria-hidden="true">
      {!shell && names.flatMap((name) => { const of = boxOf(c, name); return of ? EDGE_AXES.map((way, i) => ({ name, way, i, of, on: name === step.into && i === axis })) : []; }).sort((a, b) => Number(a.on) - Number(b.on)).map(({ name, way, i, of, on }) =>
        <g class={on ? "group on" : "group"} data-edges={`${name} ${way}`}>{edgesOf(of, i).map((e, nth) => <><Line class="edgeline" d={line(e)} />{e.faces.some((f) => faces(lens, of, f)) && <path class="hit" data-part={name} data-axis={i} data-nth={nth} d={line(e)} onClick={take} />}</>)}</g>)}
      {shell && box && axis >= 0 && <Line class="rim" d={path(faceOf(box, side).map((q) => pixel(lens, q)), true)} />}
      {spot && <><Line class="dimline" d={path([spot.a, grip!])} /><circle class="turngrip" cx={grip![0]} cy={grip![1]} r={GRIP} onPointerDown={pull} /></>}
    </svg>
    <div class="floats" role="group" aria-label={shell ? "Shell" : step.kind === "fillet" ? "Fillet" : "Chamfer"}>
      <At p={beside} tag={label} off={grip ? [grip, spot!.a] : []}><Size label={label} value={exactSize(typedIn)} text={text} first bad={bad || !!made.wrong} onText={type} onKeep={done} /></At>
      <Card p={beside}>
        {shell ? <label>Open side <select aria-label="Open side" value={sides.find(({ open }) => open.axis === step.open?.axis && open.side === step.open?.side)?.name ?? ""} onChange={(e) => put({ ...step, open: sides.find(({ name }) => name === e.currentTarget.value)!.open })}>{sides.map(({ name }) => <option value={name}>{name}</option>)}</select></label>
          : <><span>Edges along</span><span class="switch" role="group" aria-label="Edges along">{EDGE_AXES.map((way) => <button aria-pressed={step.edges?.straightAxis === way} onClick={() => put({ ...step, edges: { straightAxis: way } })}>{way}</button>)}</span></>}
        <Choose label="Part" value={step.into} all={names} pick={(into) => put({ ...step, into })} />
        <OkNo held={bad || !!made.wrong} busy={want} keep={done} drop={drop} />
        <span class="hint">{shell ? "Click the side to leave open. Pull the round grip for the wall." : "Click an edge: the four that run its way go together. One edge by itself comes with a later step."}</span>
      </Card>
    </div>
  </>;
}

/** Combine: the solid that is kept is clicked, then the one that is used up; the line under the view says what will happen (toolWords). */
export function CombineBox({ c, s, lens, step }: { c: Ctx; s: Screen; lens: Lens; step: DrawnCombine }) {
  const { want, made, keep, wait, drop } = useKeep(c, s, step), root = useRef<HTMLDivElement>(null), next = step.into === "" ? "into" : step.tool === "" ? "tool" : null;
  const all = c.modelled.combineChoices, names = all.filter((name) => name === step.into || name === step.tool || !unseenPart(c, name));
  const put = (now: DrawnCombine) => { wait(); s.say(null); c.setPreview(now); };
  /** The two are never the same: taking the other one's solid turns them round. */
  const pick = (which: "into" | "tool", name: string) => { const other = which === "into" ? "tool" : "into"; put({ ...step, [which]: name, ...(step[other] === name && { [other]: step[which] }) }); };
  useShown(c, step.into);
  useSeen(c, lens, names, 2, ""); // CAD: the two it takes
  const click = useRef<(f: FaceHit) => void>(() => {});
  click.current = (f) => {
    const name = nameOf(c, f.id);
    if (!all.includes(name)) return s.say(`${name} is not a solid that can be combined here.`, true);
    if (next === "tool" && name === step.into) return s.say(`${name} is the one that is kept. Click another solid.`, true);
    if (next) pick(next, name);
  };
  useFaces(c, !!next, click);
  useEffect(() => { root.current!.querySelector<HTMLElement>("select")!.focus({ preventScroll: true }); return () => c.setFacing(false); }, []);
  return <div class="floats" role="group" aria-label="Combine"><div class="opts first combine" ref={root} onKeyDown={tabRound}>
    <label>Kept <Choose always label="Kept" value={step.into} all={names} pick={(name) => pick("into", name)} /></label>
    <button class="tog" disabled={!!next} onClick={() => put({ ...step, into: step.tool, tool: step.into })}>Swap</button>
    <label>Used up <Choose always label="Used up" value={step.tool} all={names} pick={(name) => pick("tool", name)} /></label>
    <span class="switch" role="group" aria-label="What it makes">{COMBINES.map(([v, l]) => <button aria-pressed={step.op === v} onClick={() => put({ ...step, op: v })}>{l}</button>)}</span>
    <OkNo held={!!next || !!made.wrong} busy={want} keep={keep} drop={drop} />
  </div></div>;
}
