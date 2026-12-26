// What is drawn over the 3D view (step S3): it follows the camera, so it is all worked out again from the one answer the view
// gives (page.ts). Only one thing is in the hands at a time; each has a file of its own. With nothing to show the view is not
// followed at all, so turning a big piece costs nothing here.
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import type { DrawnSketch } from "@gerarden-cad/core/sketch";
import { isSolid } from "../solids/rules.ts";
import type { Ctx } from "../state.tsx";
import { BoxTool, CombineBox } from "./boxes.tsx";
import { flat, nameOf, nearer, onFace, PLANES, planeSpan, putPlate, startSketch, usersOf } from "./draw.tsx";
import { behind } from "./lists.tsx";
import { Line, path } from "./marks.tsx";
import { at3, band, pixel, type Lens } from "./page.ts";
import { Framing, Membering } from "./member.tsx";
import { Plating } from "./plate.tsx";
import { corners, PickBar, sideOf } from "./pickbar.tsx";
import type { Screen } from "./screen.ts";
import type { FaceHit } from "../viewer.ts";
import { outlines } from "./shapes.ts";
import { Sketching } from "./sketch.tsx";
import { HoleSpot, SolidBox } from "./tool.tsx";

const WORD_AT = 0.71; // CAD: how far along a plane its word stands
const LABEL = { letter: 8.5, more: 10, high: 21, drop: 5 }; // CAD: pixels of the box round a plane's word

/** Arrow keys step round the planes and faces that can be taken, Enter or Space takes the one in hand. */
function ring(e: KeyboardEvent, take: () => void) {
  const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key], el = e.currentTarget as SVGElement;
  if (by) { const all = [...el.closest("svg")!.querySelectorAll<SVGElement>(".plane, .face")]; all[(all.indexOf(el) + by + all.length) % all.length]!.focus(); }
  else if (e.key === "Enter" || e.key === " ") take();
  else return;
  e.preventDefault(); e.stopPropagation();
}
/** The part whose faces the keys step through: the picked one, else the last one made, of those that can be seen. */
const faced = (c: Ctx, all: { id: string }[]) => { const parts = all.filter((p) => c.viewer.current!.sees(p.id)); return (parts.find((p) => p.id === c.selected) ?? parts.at(-1))?.id; };
/** That part's flat faces, for a hand on the keys: only the one in hand shows, outlined on the model and named. */
function Faces({ c, s, lens, id, take }: { c: Ctx; s: Screen; lens: Lens; id: string | undefined; take: (f: FaceHit) => void }) {
  const faces = id ? c.viewer.current!.facesOf(id) : [], sides = faces.map((f) => sideOf(f.normal));
  return <>{faces.map((f, i) => {
    const many = sides.filter((x) => x === sides[i]).length, name = `${sides[i]} of ${nameOf(c, id!)}${many > 1 ? `, ${sides.slice(0, i + 1).filter((x) => x === sides[i]).length} of ${many}` : ""}`;
    const ring_ = band(corners(f.seen ?? f.box).map((q) => pixel(lens, q))), [x, y] = pixel(lens, [...f.point]), wide = name.length * LABEL.letter + LABEL.more;
    return <g class="face" role="button" tabindex={0} aria-label={name} onFocus={() => s.say(`${name}. Enter takes it.`)} onKeyDown={(e) => ring(e, () => take(f))}>
      <path class="lit" d={path(ring_, true)} /><Line class="rim" d={path(ring_, true)} />
      <g class="lab"><rect x={x - wide / 2} y={y - LABEL.high / 2} width={wide} height={LABEL.high} /><text x={x} y={y + LABEL.drop}>{name}</text></g></g>;
  })}</>;
}
/**
 * The three planes to draw on, standing before the piece as the approved page has them. Arrow keys step through them. A flat
 * face seen through a plane is the one that is taken, and lights up; the plane's own word always takes the plane.
 */
function Planes({ c, s, lens }: { c: Ctx; s: Screen; lens: Lens }) {
  const root = useRef<SVGSVGElement>(null), [hot, setHot] = useState<number | null>(null), v = c.viewer.current!, big = planeSpan(c), way = nearer(c), shape = s.doing?.kind === "plane" ? s.doing.shape : null;
  useLayoutEffect(() => { root.current!.querySelector<SVGElement>("g")!.focus(); return () => c.hover([]); }, []);
  const take = (i: number) => { c.setFacing(false); startSketch(c, s, PLANES[i]!.on, shape); };
  const point = (e: MouseEvent, i: number) => { const f = v.faceAt(e.clientX, e.clientY); c.hover(f ? [f.id] : []); setHot(f ? null : i); };
  return (
    <svg class="over" ref={root} role="group" aria-label="Where to draw" onPointerLeave={() => { setHot(null); c.hover([]); }}>
      {PLANES.map(({ name, on }, i) => {
        const at = (x: number, y: number) => pixel(lens, at3(flat(on), [x * way * big, y * (on.plane === "top" ? way : 1) * big])), [x, y] = at(WORD_AT, WORD_AT), wide = name.length * LABEL.letter + LABEL.more;
        return <g class={hot === i ? "plane hot" : "plane"} role="button" tabindex={0} aria-label={`Draw on the ${name.toLowerCase()} plane`} onKeyDown={(e) => ring(e, () => take(i))}>
          <path d={path([at(0, 0), at(1, 0), at(1, 1), at(0, 1)], true)} onPointerMove={(e) => point(e, i)} onClick={(e) => { const f = v.faceAt(e.clientX, e.clientY); if (f) { c.setFacing(false); onFace(c, s, f, shape); } else take(i); }} />
          <g class="lab" onPointerMove={() => { c.hover([]); setHot(i); }} onClick={() => take(i)}><rect x={x - wide / 2} y={y - LABEL.high / 2} width={wide} height={LABEL.high} /><text x={x} y={y + LABEL.drop}>{name}</text></g></g>;
      })}
      <Faces c={c} s={s} lens={lens} id={faced(c, c.solids)} take={(f) => { c.setFacing(false); onFace(c, s, f, shape); }} />
    </svg>);
}
/** The sketches nothing is made from yet, and the one that is picked: they have no part to show them. */
const bare = (c: Ctx, s: Screen): DrawnSketch[] => c.sketches.filter((k) => !k.off && (k.name === s.step || !usersOf(c, k.name).length));

export function Over({ c, s }: { c: Ctx; s: Screen }) {
  const [lens, setLens] = useState<Lens | null>(null), v = c.viewer.current;
  const solid = c.preview, sketches = s.doing?.kind === "sketch" || s.job ? [] : bare(c, s);
  // What is being drawn: one shows, and the others wait, as all of it does while another tool is in the hand. Of a member and a plate it is the one opened last, by the tab the app has.
  const free = !!c.base && !s.doing && !solid && !s.job, last = c.tab === "members" && (c.memberEd || c.frameEd), drawn = free && !last ? c.plateEd : null;
  const member = free && !drawn ? c.memberEd : null, frame = free && !drawn && !member ? c.frameEd : null, making = drawn || member || frame;
  const picks = !s.doing && !solid && !s.job && !making && !c.menu && !s.menu && !c.measuring && !!(s.step || c.selected), busy = !s.job && !!(s.doing || solid || sketches.length || picks || making);
  useLayoutEffect(() => {
    if (!v?.ok || !busy) return setLens(null);
    v.watch((m) => setLens({ m, w: c.host.current!.clientWidth, h: c.host.current!.clientHeight }));
    return () => v.watch(null);
  }, [v, busy]);
  // "Undo changes" takes a Combine out of the hand by itself (state.tsx).
  useLayoutEffect(() => { if (s.doing?.kind === "solid" && !solid) s.setDoing(null); }, [solid]);
  // The overall sizes drawn on the view are the last build's as long as the numbers beside it are (E48); the view carries the mark for them.
  const old = behind(c);
  useLayoutEffect(() => {
    const view = c.host.current!;
    view.ariaBusy = old ? "true" : null;
    return () => { view.ariaBusy = null; };
  }, [old]);
  return <>{lens && busy && <>
    {sketches.length > 0 && <svg class="over" aria-hidden="true">{sketches.flatMap((k) => outlines(k).map((o) => <Line class={k.name === s.step ? "shape on" : "shape"} d={path(o.pts.map((p) => pixel(lens, at3(flat(k), p))), o.closed)} />))}</svg>}
    {s.doing?.kind === "plane" && <Planes c={c} s={s} lens={lens} />}
    {s.doing?.kind === "sketch" && <Sketching key={s.doing.name} c={c} s={s} lens={lens} />}
    {s.doing?.kind === "spot" && <>
      <svg class="over" role="group" aria-label="Faces to drill"><Faces c={c} s={s} lens={lens} id={faced(c, c.solidRows)} take={(f) => { c.setFacing(false); s.setDoing((d) => (d?.kind === "spot" ? { ...d, face: f } : d)); }} /></svg>
      <HoleSpot c={c} s={s} /></>}
    {solid && (isSolid(solid) ? <SolidBox key={c.solidDialogKey} c={c} s={s} lens={lens} step={solid} /> : solid.kind === "combine" ? <CombineBox key={c.solidDialogKey} c={c} s={s} lens={lens} step={solid} /> : <BoxTool key={c.solidDialogKey} c={c} s={s} lens={lens} step={solid} />)}
    {picks && <PickBar c={c} s={s} lens={lens} />}
    {drawn && c.facing && <svg class="over" role="group" aria-label="Faces to sit on"><Faces c={c} s={s} lens={lens} id={faced(c, c.solids.filter((p) => nameOf(c, p.id) !== drawn.orig?.name))} take={(f) => putPlate(c, f)} /></svg>}
  </>}
    {drawn && <Plating key={drawn.orig?.name ?? "new"} c={c} s={s} lens={lens} ed={drawn} />}
    {member && <Membering key={member.orig?.name ?? "new"} c={c} s={s} lens={lens} ed={member} />}
    {frame && <Framing c={c} s={s} lens={lens} ed={frame} />}</>;
}
