import { Icon } from "../icons.tsx";
import { properties } from "../properties.ts";
import { type View } from "../viewer.ts";
import { Search } from "../search.tsx";
import { Keys, Splash, ViewCube } from "../panels/chrome.tsx";
import { store } from "../store.ts";
import type { Ctx } from "../state.tsx";

export function View({ c }: { c: Ctx }) {
  const { buildError, building, designs, error, finding, host, keys, letters, listed, measuring, menu, model, modelled, news, preview, setFinding, setLetters, tip, tipPart, viewer, views, workerErr } = c;
  return (
        <div class="view" ref={host}>
          <span class={news ? "said on" : "said"} role="status" data-news>{news}</span>
          {modelled.parts.length > 0 && <div class="solid-readout" data-modelled>{modelled.parts.map((p) => <div key={p.name}>{p.name}: {p.volume.toFixed(2)} cu in, {p.weightLb.toFixed(2)} lb steel</div>)}</div>}
          {!preview && modelled.error && <p class="note" role="alert">{modelled.error}</p>}
          <div class="views">
            <ViewCube viewer={viewer} />
            <div class="named">{views.map(([v, label]) => <button onClick={() => viewer.current?.view(v)}>{label}</button>)}</div>
          </div>
          <div class="nav" role="group" aria-label="Navigation">
            <button title="Back to the iso view (I)" onClick={() => viewer.current?.view("iso")}><Icon name="home" /><span>Home</span></button>
            <button title="Frame the whole piece, and any part being drawn, from here" onClick={() => viewer.current?.fit()}><Icon name="fit" /><span>Fit</span></button>
          </div>
          {viewer.current && !viewer.current.ok && <p class="note">This browser cannot draw 3D (WebGL is off).</p>}
          {listed && designs.length === 0 && !error && <p class="note" data-empty-list role="status">There are no designs yet. Start one with New from scratch, or open a design file.</p>}
          {!model && !error && !buildError && !workerErr && !(listed && designs.length === 0) && <Splash listed={listed} />}
          {building && model && <div class="building" role="status">Building the piece...</div>}
          {tipPart && !measuring && !menu && <div class="tip" role="tooltip" style={{ left: `${tip!.x + 14}px`, top: `${tip!.y + 14}px` }}>
            <b>{tipPart.name}</b><span>{tipPart.assembly}; {properties(tipPart).filter(([k]) => /Size|Length|Stock/.test(k)).map(([k, v]) => `${k.toLowerCase()} ${v}`).join("; ")}</span>
          </div>}
          {finding && <Search onClose={() => setFinding(false)} />}
          {keys && <Keys letters={letters} onLetters={(on) => { setLetters(on); store("ivaldi.letterKeys", on ? "on" : "off"); }} />}
        </div>
  );
}
