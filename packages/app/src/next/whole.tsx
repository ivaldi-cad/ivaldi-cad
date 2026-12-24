// The whole job side by side (step S3): the model, the checks and rules, the cut list, the drawings and the laser files.
// Every tile shows what the design really has today. A drawing or a laser file exists only once it is made from a saved
// version, so those tiles name the files that are made and offer to make them; one with nothing real says "Comes later".
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { weightText } from "@gerarden-cad/core/solids";
import { sheetLoops } from "@gerarden-cad/geom";
import type { Ctx } from "../state.tsx";
import { answerOf, UNREACHABLE } from "../words.ts";
import { path } from "./marks.tsx";
import { behind, Checks, Cut, Rules, ruleTally } from "./lists.tsx";
import type { P2 } from "./page.ts";
import type { Screen } from "./screen.ts";

const NO_SOLIDS = "Modelled solids are not in the shop files yet.";
type Made = { ok: true; dir: string; files: string[]; notes?: string[] };

const Tile = ({ id, name, note, busy, children }: { id: string; name: string; note?: ComponentChildren; busy?: true | undefined; children?: ComponentChildren }) =>
  <section class={`tile t-${id}`} aria-label={name}><div class="cap"><h2>{name}</h2><span class="note" aria-busy={busy}>{note}</span></div>{children}</section>;

/** One laser part, its real outline and holes, turned so that up is up. */
function Outline({ p }: { p: Parameters<typeof sheetLoops>[0] }) {
  const { outer, holes } = sheetLoops(p), xs = outer.map((q) => q[0]), ys = outer.map((q) => q[1]), x = Math.min(...xs), y = Math.max(...ys), w = Math.max(...xs) - x, h = y - Math.min(...ys), rim = Math.max(w, h) * RIM;
  const flip = (l: readonly (readonly [number, number])[]) => path(l.map((q): P2 => [(q[0] - x) * FINE, (y - q[1]) * FINE]), true);
  return <svg class="sheet" viewBox={[-rim, -rim, w + 2 * rim, h + 2 * rim].map((n) => n * FINE).join(" ")} aria-hidden="true"><path fill-rule="evenodd" d={[outer, ...holes].map(flip).join("")} /></svg>;
}
const RIM = 0.03, FINE = 100; // CAD: the room round a part's outline, and hundredths of an inch so that a small hole stays round

export function Whole({ c, s }: { c: Ctx; s: Screen }) {
  const { cut } = c, saved = c.shopFrom, [asked, setAsked] = useState<{ from: string; made?: Made; refusal?: string } | null>(null);
  // What was asked, and its answer, are about one saved version: with another one open, or changes since, neither shows.
  const now = asked && asked.from === saved && c.changes === 0 ? asked : null, files = now?.made, refusal = now?.refusal, asking = !!now && !files && !refusal;
  const laser = cut?.laser ?? [], sheets = new Map((c.model?.parts ?? []).filter((p) => p.shape === "sheet").map((p) => [p.id, p])), solids = c.solidRows.some((p) => !p.bought);
  const make = async (from: string) => {
    const answer = (a: Omit<NonNullable<typeof asked>, "from">) => setAsked((q) => (q?.from === from ? { from, ...a } : q));
    setAsked({ from });
    try {
      const a = await answerOf<Made>(await fetch("/api/shop", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ saved: from, by: c.form.by.trim(), why: "The whole job, from the new screen" }) }));
      answer(a.ok ? { made: a } : { refusal: a.refusal });
    } catch { answer({ refusal: UNREACHABLE }); }
  };
  const named = (kind: RegExp) => files?.files.filter((f) => kind.test(f)) ?? [];
  const list = (kind: RegExp) => { const l = named(kind); return l.length > 0 && <><ul class="names">{l.map((f) => <li class="mono">{f}</li>)}</ul><p class="fine">In {files!.dir}</p></>; };
  /** How the files are made: from a saved version, by name. Without one it says what is missing. */
  const offer = !files && <div class="offer">{!saved ? <p class="fine">{c.shopWhy}.</p> : !c.form.by.trim() ? <p class="fine">Type your name under Open and save first: it goes on the files.</p>
    : <button disabled={asking} onClick={() => void make(saved)}>{asking ? "Making the files" : "Make the shop files"}</button>}{refusal && <p class="warn" role="alert">{refusal}</p>}</div>;
  const tally = ruleTally(c), back = s.live.back, working = c.currentSteps === undefined || c.modelled.pending;
  return (
    <div class="whole" role="group" aria-label="Whole job">
      <Tile id="model" name="Model" note={c.solids.length ? "Pick a part to see its tools" : ""}>{back && <p class="back" role="status">The timeline is rolled back to step {back.at}. {working ? "Working out the whole design." : "This is the whole design."}</p>}</Tile>
      <Tile id="laser" name="Laser" busy={behind(c)} note={laser.length ? `${laser.reduce((n, x) => n + x.qty, 0)} cut from sheet` : ""}>
        <div class="scroll counted" aria-busy={behind(c)}>{laser.length > 0 && <ul class="sheets">{laser.map((x) => { const p = sheets.get(x.ids[0]!); return <li>{p && "w" in p && <Outline p={p as never} />}<b>{x.where}</b><span class="mono">{x.sizeText}</span><span>{x.material}{x.qty > 1 ? `, ${x.qty} off` : ""}</span></li>; })}</ul>}
          {!laser.length && <p class="fine">Nothing in this design is cut from sheet yet.</p>}{solids && <p class="fine">{NO_SOLIDS}</p>}{list(/\.dxf$/i)}{laser.length > 0 && offer}</div>
        <div class="end"><button class="soon" onClick={() => s.say("Sending to a machine comes later. The laser files are made here and carried over.")}>Send to the laser</button><span class="note">Comes later</span></div>
      </Tile>
      <Tile id="drawings" name="Drawings" note={named(/\.pdf$/i).length ? "Made from the saved version" : ""}>
        <div class="scroll">{list(/\.pdf$/i) || <p>{c.solids.length ? "The shop drawings are made with the shop files, from a saved version." : "The drawings come with the first part."}</p>}{offer}{solids && <p class="fine">{NO_SOLIDS}</p>}{files?.notes?.map((n) => <p class="fine">{n}</p>)}
          <p class="fine">Drawings that follow the model on this page come later.</p></div>
      </Tile>
      <Tile id="cuts" name="Cut list" busy={behind(c)} note={cut && c.solids.length ? weightText(cut.weightLb, cut.solids, false) : ""}><div class="scroll"><Cut c={c} /></div></Tile>
      <Tile id="rules" name="Shop rules" busy={behind(c)} note={tally && <span class={`st ${tally.state}`}>{tally.text}{tally.state === "pass" ? " pass" : ""}</span>}><div class="scroll"><Rules c={c} plain={!!tally} /><h3>Checks</h3><Checks c={c} /></div></Tile>
      <Tile id="strength" name="Strength" note="Comes later"><p class="fine">How a piece bends under a load. Nothing is worked out yet.</p></Tile>
    </div>
  );
}
