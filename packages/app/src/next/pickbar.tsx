// The small toolbar beside what is picked (step S3): its name, its main size and the tools for it, off the part when there is
// room, joined to it by a line. Which tools stand here is in tools.tsx, like every other list of tools.
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import type { DrawnStep } from "@gerarden-cad/core/drawn";
import type { Ctx } from "../state.tsx";
import { edit, flat, nameOf, oneHole, sketchOf } from "./draw.tsx";
import { Icon, type IconName } from "./icons.tsx";
import { Line, path } from "./marks.tsx";
import { at3, band, beside, pixel, type Box, type Lens, type P3 } from "./page.ts";
import type { Screen } from "./screen.ts";
import { outlines } from "./shapes.ts";
import { showSize, showThick } from "./size.ts";
import { mark, pickedStep, PICKS, pressTool, tool } from "./tools.tsx";

const SIDES = [["Right", "Left"], ["Back", "Front"], ["Top", "Bottom"]] as const;
/** The face's own side in the room's words; a leaning one is only a face. */
export const sideOf = (n: readonly number[]) => { const i = n.findIndex((x) => Math.abs(x) > SQUARE); return i < 0 ? "Face" : SIDES[i]![n[i]! > 0 ? 0 : 1]; };
const DOT = 5; // CAD: the dot where the line leaves what is picked, in pixels
const SQUARE = 0.99; // CAD: how nearly a face must look one way to be called by it

/** The size that matters most for what is picked, and the step it is typed in. */
function mainSize(c: Ctx, d: DrawnStep | undefined): { word: string; says: string } | null {
  if (d?.kind === "extrude") return { word: d.op === "cut" ? "Deep" : "Thick", says: showThick(d.distance) };
  const h = d && oneHole(c, d), i = h?.k.items[h.item];
  return i && "circle" in i ? { word: "Size", says: showSize(i.d) } : null;
}
export const corners = (b: ArrayLike<number>): P3[] => [0, 1].flatMap((x) => [0, 1].flatMap((y) => [0, 1].map((z): P3 => [b[x]!, b[2 + y]!, b[2 * 2 + z]!])));

export function PickBar({ c, s, lens }: { c: Ctx; s: Screen; lens: Lens }) {
  const ref = useRef<HTMLDivElement>(null), [at, setAt] = useState<ReturnType<typeof beside> | null>(null), v = c.viewer.current!;
  const d = pickedStep(c, s), k = s.step ? sketchOf(c, s.step) : undefined, kind = s.face ? "face" : k ? "sketch" : s.step ? "step" : "part", size = mainSize(c, d);
  const name = s.face ? `${sideOf(s.face.normal)} of ${nameOf(c, s.face.id)}` : s.step ?? nameOf(c, c.selected!);
  const icon: IconName = s.face ? "pickface" : k ? "plane" : d?.kind === "hole" ? "pickhole" : "part";
  const box = s.face ? s.face.seen ?? s.face.box : c.selected ? v.bounds(c.selected) : v.bounds(), all = v.bounds();
  const seen = (p: P3[]) => band(p.map((q) => pixel(lens, q))), picked = k ? seen(outlines(k).flatMap((o) => o.pts).map((q) => at3(flat(k), q))) : box ? seen(corners(box)) : [];
  const key = JSON.stringify([picked, name, size, lens.w, lens.h, s.kept, s.page, s.word?.text]);
  useLayoutEffect(() => {
    const el = ref.current!, root = el.closest<HTMLElement>(".nx")!, r = root.getBoundingClientRect(), of = (q: string): Box[] => [...root.querySelectorAll<HTMLElement>(q)].map((e) => { const b = e.getBoundingClientRect(); return { x: b.left - r.left, y: b.top - r.top, w: b.width, h: b.height }; });
    if (!picked.length) return setAt(null);
    const [bar] = of(".bar"), [rule] = of(".rule"), m = bar!.x, top = bar!.y + bar!.h + m, blocks = of(".pane, .cube, .word, .treeback, .views");
    setAt(beside({ w: el.offsetWidth, h: el.offsetHeight }, picked, all ? seen(corners(all)) : picked, { x: m, y: top, w: r.width - 2 * m, h: rule!.y - m - top }, blocks));
  }, [key]);
  const more = (e: MouseEvent) => { const b = (e.currentTarget as HTMLElement).getBoundingClientRect(), p = { x: b.left, y: b.bottom }; if (s.step) s.setMenu({ step: s.step, ...p }); else c.setMenu({ id: c.selected!, ...p }); };
  return <>
    {s.face && <svg class="over" aria-hidden="true"><Line class="rim" d={path(picked, true)} /></svg>}
    {at && <svg class="over tie" aria-hidden="true"><Line class="string" d={path([at.from, at.to])} /><circle cx={at.from[0]} cy={at.from[1]} r={DOT} /></svg>}
    <div class="ui pickbar" role="toolbar" aria-label={`Tools for ${name}`} ref={ref} style={at ? { left: `${at.x}px`, top: `${at.y}px` } : { visibility: "hidden" }}>
      <span class="who"><Icon name={icon} /><b>{name}</b></span>
      {size && <span class="main">{size.word}<button class="num mono" aria-label={`${size.word}, ${size.says}. Change it`} onClick={() => edit(c, s, d!.name)}>{size.says}</button></span>}
      {PICKS[kind].map((id) => { const t = tool(id), m = mark(t); return <button class={m ? "act soon" : "act"} data-tool={id} title={`${t.line}${m === "later" ? " Comes later." : m ? " Opens in the old screen." : ""}`} onClick={() => pressTool(t, c, s)}><Icon name={t.icon} />{id === "off" && d?.off ? "Turn on" : t.short ?? t.name}{m && <small>{m}</small>}</button>; })}
      <button class="act dots" aria-label="More for this" onClick={more}><Icon name="more" /></button>
    </div>
  </>;
}

