import { fraction } from "@gerarden-cad/core/units";

export interface StepOut { words: string; status: string; message?: string; volume?: number }
/** What the server measured of a part as built to the marker (brep measure.ts): inches, box as [x0, x1, y0, y1, z0, z1]. */
export interface SolidMeasure { volume: number; area: number; box: number[] }
const STEP_STATE: Record<string, string> = { ok: "built", broken: "broken", skipped: "not built", "rolled back": "rolled back" };

/** A part's steps along the timeline: each in words with its state; a click on a step rolls the part back to it. */
export function StepsPanel({ s, onRollBack, onSection, onClose }: { s: { part: string; steps: StepOut[]; upTo?: number; error?: string; measure?: SolidMeasure | null; section?: { area: number } | null }; onRollBack: (i: number) => void; onSection: (at: number) => void; onClose: () => void }) {
  return (
    <section class="changes steps" aria-label={`Steps of ${s.part}`}>
      <header><span>Steps of {s.part}</span><button onClick={onClose}>Close</button></header>
      {s.error ? <p class="error" role="alert">{s.error}</p> : s.steps.length === 0 ? <p class="hint" role="status">Building the steps...</p> :
        <ol>{s.steps.map((t, i) => (
          <li data-status={t.status}>
            <button class="step" aria-current={s.upTo === i || (s.upTo === undefined && i === s.steps.length - 1) ? "step" : undefined} title="Roll the part back to this step" onClick={() => onRollBack(i)}>
              <span class="num">{i + 1}</span><span class="words">{t.words}</span><span class="state">{STEP_STATE[t.status] ?? t.status}</span>
            </button>
            {t.message && <span class="why">{t.message}</span>}
          </li>))}
        </ol>}
      {s.measure && (
        <p class="measure" role="status">
          Volume {s.measure.volume.toFixed(2)} in3, area {s.measure.area.toFixed(2)} in2, box {[0, 1, 2].map((a) => fraction((s.measure!.box[2 * a + 1] ?? 0) - (s.measure!.box[2 * a] ?? 0))).join(" x ")}
          <label> Cut at height <input type="number" step="0.0625" aria-label="Section height in inches" onChange={(e) => { const v = Number(e.currentTarget.value); if (e.currentTarget.value !== "" && Number.isFinite(v)) onSection(v); }} /></label>
          {s.section !== undefined && (s.section === null ? " The cut misses the part." : ` Cut face ${s.section.area.toFixed(2)} in2.`)}
        </p>)}
    </section>
  );
}
