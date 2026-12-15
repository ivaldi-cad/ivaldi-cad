import { render } from "preact";
import { type Design } from "@gerarden-cad/core/design";
import { fraction } from "@gerarden-cad/core/units";
import { Icon } from "../icons.tsx";
import { type Axis } from "../viewer.ts";
import { Sketch } from "../sketch.tsx";
import { HELD } from "../boxes.tsx";
import { ExtrudeTool } from "../solids/solids.tsx";
import type { Ctx } from "../state.tsx";

export function Toolbar({ c }: { c: Ctx }) {
  const { apart, apartRef, assemblies, at, axis, drawHeld, focusLater, fresh, look, measured, measuring, only, openMember, openPlate, play, playing, quick, setApart, setAt, setAxis, setChanged, setMeasuring, setOnly, setRendering, setShopping, setSizes, setStarting, setTab, setXray, shopFrom, shopWhy, sizes, stopPlay, xLabel, xTo, xray } = c;
  return (
      <div class="toolbar" role="toolbar" aria-label="Tools">
        <div class="group">
          <div class="items">
            <select aria-label="Show" value={only} onChange={(e) => setOnly((e.target as HTMLSelectElement).value)}>
              <option value="">Show everything</option>
              {assemblies.map((a) => <option value={a}>Only {a}</option>)}
            </select>
            <button class={xray ? "tool on" : "tool"} aria-pressed={xray} title="Show-only keeps the rest as glass (X)" onClick={() => setXray(!xray)}><Icon name="xray" /><span>X-ray</span></button>
            <button class={`tool xbtn${fresh ? " fresh" : ""}${playing ? " on" : ""}`} aria-pressed={!!playing}
              title={playing ? "Stop here (E)" : xTo ? "Take the piece apart (E)" : "Put the piece back together (E)"} onClick={play}><Icon name={playing ? "stop" : xTo ? "explode" : "assemble"} /><span>{xLabel}</span></button>
            <input type="range" aria-label="Explode amount" min={0} max={1} step={0.01} value={apart} aria-valuetext={`${Math.round(apart * 100)}%`}
              onInput={(e) => { stopPlay(); setApart(apartRef.current = Number((e.target as HTMLInputElement).value)); }} />
            <span class="xpct">{Math.round(apart * 100)}%</span>
          </div>
          <span class="label">Design</span>
        </div>
        <div class="group">
          <div class="items">
            <button class="tool" data-new-scratch title="A new design with no template under it: every part drawn" onClick={() => { setTab("sketch"); setStarting({ customer: "", job: "", item: "", refusal: "" }); focusLater(() => document.getElementById("new-customer")); }}><Icon name="scratch" /><span>New from scratch</span></button>
            <button class="tool" data-draw-plate disabled={drawHeld} title={drawHeld ? HELD : "Draw a plate on the front, top or side: outline, holes and slots, out to the laser"} onClick={() => openPlate(null)}><Icon name="plate" /><span>Draw a plate</span></button>
            <button class="tool" data-draw-member disabled={drawHeld} title={drawHeld ? HELD : "Draw a tube, angle, channel or strap from one point to another, out to the saw list"} onClick={() => openMember(null)}><Icon name="member" /><span>Draw a member</span></button>
            <ExtrudeTool c={c} />
            <ExtrudeTool c={c} kind="revolve" />
            <ExtrudeTool c={c} kind="hole" />
          </div>
          <span class="label">Sketch</span>
        </div>
        <div class="group">
          <div class="items">
            <button class={measuring ? "tool on" : "tool"} aria-pressed={measuring} onClick={() => setMeasuring(!measuring)}><Icon name="measure" /><span>Measure</span></button>
            <label>Section <select aria-label="Section" value={axis} onChange={(e) => setAxis((e.target as HTMLSelectElement).value as Axis | "")}>
              <option value="">off</option><option value="x">across X</option><option value="y">across Y</option><option value="z">across Z</option>
            </select></label>
            {axis && <input type="range" aria-label="Section position" min={0} max={1} step={0.005} value={at} onInput={(e) => setAt(Number((e.target as HTMLInputElement).value))} />}
            <button class={sizes ? "tool on" : "tool"} aria-pressed={sizes} title="Overall sizes on the model (S)" onClick={() => setSizes(!sizes)}><Icon name="sizes" /><span>Sizes</span></button>
          </div>
          <span class="label">Inspect</span>
        </div>
        <div class="group">
          <div class="items">
            <button class="tool" data-shop disabled={!shopFrom} title={shopWhy} onClick={() => { setChanged(null); setRendering(false); setShopping(true); }}><Icon name="shop" /><span>Make shop files</span></button>
          </div>
          <span class="label">Shop</span>
        </div>
        <div class="group">
          <div class="items">
            <span class="pair" role="group" aria-label="Look">
              <button class={quick ? "tool" : "tool on"} aria-pressed={!quick} onClick={() => look(false)}><Icon name="working" /><span>Working view</span></button>
              <button class={quick ? "tool on" : "tool"} aria-pressed={quick} onClick={() => look(true)}><Icon name="quick" /><span>Quick view</span></button>
            </span>
            <button class="tool" data-render disabled={!shopFrom} title={shopFrom ? "The approval set of four views, rendered in Blender on this computer" : shopWhy.replace("shop files are", "renders are")}
              onClick={() => { setChanged(null); setShopping(false); setRendering(true); }}><Icon name="render" /><span>Approval renders</span></button>
          </div>
          <span class="label">Render</span>
        </div>
        {measuring && <span class="readout">{measured === null ? "Click a first point" : measured === "first" ? "Click a second point"
          : `${fraction(measured.d)} (X ${fraction(measured.dx)}, Y ${fraction(measured.dy)}, Z ${fraction(measured.dz)}); ${measured.d.toFixed(4)}`}</span>}
      </div>
  );
}
