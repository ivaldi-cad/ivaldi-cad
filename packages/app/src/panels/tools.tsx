import type { ComponentChild } from "preact";
import { fraction } from "@gerarden-cad/core/units";
import { Icon } from "../icons.tsx";
import { type Axis } from "../viewer.ts";
import { HELD } from "../boxes.tsx";
import type { Ctx } from "../state.tsx";
import { pictureWhy } from "../pictures.ts";
import { SolidTool } from "../solids/solids.tsx";

/** The toolbar's groups, left to right. A tool names one of these; the group label sits under its tools. */
export const GROUPS = ["Design", "Sketch", "Inspect", "Shop", "Render"] as const;
export type Group = (typeof GROUPS)[number];

export type ToolDef = { id: string; group: Group; view: (c: Ctx) => ComponentChild };

/** Why Explode is switched off: nothing in the piece comes off. */
export const NOT_APART = "This piece does not come apart yet";
const whole = (plan: Ctx["plan"]) => plan?.moves.size === 0;

/** The tool registry: one entry per control, in toolbar order. Add a tool by adding one entry here; no panel is edited. */
export const TOOLS: ToolDef[] = [
  { id: "show", group: "Design", view: ({ only, setOnly, assemblies }) => (
    <select aria-label="Show" value={only} onChange={(e) => setOnly((e.target as HTMLSelectElement).value)}>
      <option value="">Show everything</option>
      {assemblies.map((a) => <option value={a}>Only {a}</option>)}
    </select>) },
  { id: "xray", group: "Design", view: ({ xray, setXray }) => (
    <button class={xray ? "tool on" : "tool"} aria-pressed={xray} title="Show-only keeps the rest as glass (X)" onClick={() => setXray(!xray)}><Icon name="xray" /><span>X-ray</span></button>) },
  { id: "explode", group: "Design", view: ({ fresh, playing, xTo, play, xLabel, plan }) => (
    <button class={`tool xbtn${fresh && !whole(plan) ? " fresh" : ""}${playing ? " on" : ""}`} aria-pressed={!!playing} disabled={whole(plan)}
      title={whole(plan) ? NOT_APART : playing ? "Stop here (E)" : xTo ? "Take the piece apart (E)" : "Put the piece back together (E)"} onClick={play}><Icon name={playing ? "stop" : xTo ? "explode" : "assemble"} /><span>{xLabel}</span></button>) },
  { id: "explode-amount", group: "Design", view: ({ apart, apartRef, setApart, stopPlay, plan }) => (
    <input type="range" aria-label="Explode amount" disabled={whole(plan)} title={whole(plan) ? NOT_APART : undefined} min={0} max={1} step={0.01} value={apart} aria-valuetext={`${Math.round(apart * 100)}%`}
      onInput={(e) => { stopPlay(); setApart(apartRef.current = Number((e.target as HTMLInputElement).value)); }} />) },
  { id: "explode-percent", group: "Design", view: ({ apart }) => <span class="xpct">{Math.round(apart * 100)}%</span> },

  { id: "new-scratch", group: "Sketch", view: ({ setTab, setStarting, focusLater }) => (
    <button class="tool" data-new-scratch title="A new design with no template under it: every part drawn" onClick={() => { setTab("sketch"); setStarting({ customer: "", job: "", item: "", refusal: "" }); focusLater(() => document.getElementById("new-customer")); }}><Icon name="scratch" /><span>New from scratch</span></button>) },
  { id: "draw-plate", group: "Sketch", view: ({ drawHeld, openPlate }) => (
    <button class="tool" data-draw-plate disabled={drawHeld} title={drawHeld ? HELD : "Draw a plate on the front, top or side: outline, holes and slots, out to the laser"} onClick={() => openPlate(null)}><Icon name="plate" /><span>Draw a plate</span></button>) },
  { id: "draw-member", group: "Sketch", view: ({ drawHeld, openMember }) => (
    <button class="tool" data-draw-member disabled={drawHeld} title={drawHeld ? HELD : "Draw a tube, angle, channel or strap from one point to another, out to the saw list"} onClick={() => openMember(null)}><Icon name="member" /><span>Draw a member</span></button>) },
  { id: "extrude", group: "Sketch", view: (c) => <SolidTool c={c} kind="extrude" /> },
  { id: "revolve", group: "Sketch", view: (c) => <SolidTool c={c} kind="revolve" /> },
  { id: "hole", group: "Sketch", view: (c) => <SolidTool c={c} kind="hole" /> },
  { id: "fillet", group: "Sketch", view: (c) => <SolidTool c={c} kind="fillet" /> },
  { id: "combine", group: "Sketch", view: (c) => <SolidTool c={c} kind="combine" /> },
  { id: "chamfer", group: "Sketch", view: (c) => <SolidTool c={c} kind="chamfer" /> },
  { id: "shell", group: "Sketch", view: (c) => <SolidTool c={c} kind="shell" /> },

  { id: "measure", group: "Inspect", view: ({ measuring, setMeasuring }) => (
    <button class={measuring ? "tool on" : "tool"} aria-pressed={measuring} onClick={() => setMeasuring(!measuring)}><Icon name="measure" /><span>Measure</span></button>) },
  { id: "section", group: "Inspect", view: ({ axis, setAxis }) => (
    <label>Section <select aria-label="Section" value={axis} onChange={(e) => setAxis((e.target as HTMLSelectElement).value as Axis | "")}>
      <option value="">off</option><option value="x">across X</option><option value="y">across Y</option><option value="z">across Z</option>
    </select></label>) },
  { id: "section-position", group: "Inspect", view: ({ axis, at, setAt }) => axis && (
    <input type="range" aria-label="Section position" min={0} max={1} step={0.005} value={at} onInput={(e) => setAt(Number((e.target as HTMLInputElement).value))} />) },
  { id: "sizes", group: "Inspect", view: ({ sizes, setSizes }) => (
    <button class={sizes ? "tool on" : "tool"} aria-pressed={sizes} title="Overall sizes on the model (S)" onClick={() => setSizes(!sizes)}><Icon name="sizes" /><span>Sizes</span></button>) },

  { id: "shop-files", group: "Shop", view: ({ shopFrom, shopWhy, setChanged, setRendering, setShopping }) => (
    <button class="tool" data-shop disabled={!shopFrom} title={shopWhy} onClick={() => { setChanged(null); setRendering(false); setShopping(true); }}><Icon name="shop" /><span>Make shop files</span></button>) },

  { id: "look", group: "Render", view: ({ quick, look }) => (
    <span class="pair" role="group" aria-label="Look">
      <button class={quick ? "tool" : "tool on"} aria-pressed={!quick} onClick={() => look(false)}><Icon name="working" /><span>Working view</span></button>
      <button class={quick ? "tool on" : "tool"} aria-pressed={quick} onClick={() => look(true)}><Icon name="quick" /><span>Quick view</span></button>
    </span>) },
  { id: "approval-renders", group: "Render", view: ({ shopFrom, shopWhy, setChanged, setShopping, setRendering }) => (
    <button class="tool" data-render disabled={!shopFrom} title={shopFrom ? "The approval set of four views, rendered in Blender on this computer" : pictureWhy(shopWhy)}
      onClick={() => { setChanged(null); setShopping(false); setRendering(true); }}><Icon name="render" /><span>Approval renders</span></button>) },
];

/** The readout over the view: the measure while measuring, else what stays together while the piece is apart. */
export function readout({ measuring, measured, apart, plan }: Ctx): ComponentChild {
  if (!measuring && apart > 0 && plan?.held.length) return <span class="readout">Stays together: {plan.held.join(", ")}</span>;
  return measuring && <span class="readout">{measured === null ? "Click a first point" : measured === "first" ? "Click a second point"
    : `${fraction(measured.d)} (X ${fraction(measured.dx)}, Y ${fraction(measured.dy)}, Z ${fraction(measured.dz)}); ${measured.d.toFixed(4)}`}</span>;
}
