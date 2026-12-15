import { useEffect, useState } from "preact/hooks";
import type { Viewer, View } from "../viewer.ts";

/** The brand B mark: the letter I drawn as a dimension, inside a sheet's corner marks (docs/brand/ivaldi-cad-icon.svg). */
export function Mark() {
  return (
    <svg class="mark" viewBox="0 0 100 100" aria-hidden="true">
      <path class="ink" d="M8 26V8h18M74 8h18v18M92 74v18H74M26 92H8V74" fill="none" stroke="#1F2933" stroke-width="4.5" stroke-linecap="square" />
      <path class="ink" d="M33 23H67M33 77H67" stroke="#1F2933" stroke-width="3" />
      <path d="M50 36V64" stroke="#15B0DE" stroke-width="5" />
      <path d="M50 24.5L41 39H59Z M50 75.5L41 61H59Z" fill="#15B0DE" />
    </svg>
  );
}

/** The browser tree's eye: open when the part shows, shut when it is hidden. */
export function Eye({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" width="14" height="14">
      <path d="M1 8C3 4.5 5.5 3 8 3s5 1.5 7 5c-2 3.5-4.5 5-7 5S3 11.5 1 8Z" fill="none" stroke="currentColor" stroke-width="1.4" />
      {open ? <circle cx="8" cy="8" r="2.2" fill="currentColor" /> : <path d="M2 14L14 2" stroke="currentColor" stroke-width="1.4" />}
    </svg>
  );
}

/** The faces of the view cube: where each one faces, its corners and its name (Z up, Y = 0 the front). */
const FACES: { f: View | "bottom"; n: number[]; c: number[][]; label: string }[] = [
  { f: "top", n: [0, 0, 1], c: [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], label: "TOP" },
  { f: "bottom", n: [0, 0, -1], c: [[-1, -1, -1], [-1, 1, -1], [1, 1, -1], [1, -1, -1]], label: "BOTTOM" },
  { f: "front", n: [0, -1, 0], c: [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]], label: "FRONT" },
  { f: "back", n: [0, 1, 0], c: [[1, 1, -1], [-1, 1, -1], [-1, 1, 1], [1, 1, 1]], label: "BACK" },
  { f: "right", n: [1, 0, 0], c: [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]], label: "RIGHT" },
  { f: "left", n: [-1, 0, 0], c: [[-1, 1, -1], [-1, -1, -1], [-1, -1, 1], [-1, 1, 1]], label: "LEFT" },
];

/** The view cube: turns with the camera; click a face to look straight at it. Drawn flat from the camera's rotation, only the faces toward it. */
export function ViewCube({ viewer }: { viewer: { current: Viewer | null } }) {
  const [rot, setRot] = useState<number[] | null>(null);
  useEffect(() => { const v = viewer.current; if (v) v.onCamera = setRot; return () => { if (v) v.onCamera = () => {}; }; }, [viewer.current]);
  if (!rot) return <div class="cube" />;
  const at = (p: number[]) => [rot[0]! * p[0]! + rot[1]! * p[1]! + rot[2]! * p[2]!, rot[3]! * p[0]! + rot[4]! * p[1]! + rot[5]! * p[2]!, rot[6]! * p[0]! + rot[7]! * p[1]! + rot[8]! * p[2]!];
  const S = 25, C = 46;
  const xy = (p: number[]) => { const q = at(p); return [C + S * q[0]!, C - S * q[1]!]; };
  const faces = FACES.map((f) => ({ ...f, z: at(f.n)[2]! })).filter((f) => f.z > 0.02);
  return (
    <div class="cube">
      <svg viewBox="0 0 92 92" width="92" height="92" aria-label="View cube">
        {faces.map((f) => {
          const pts = f.c.map(xy), mid = xy(f.n.map((x) => x * 1));
          const click = f.f === "bottom" ? undefined : () => viewer.current?.view(f.f as View);
          return (
            <g class="face" data-face={f.f} onClick={click} style={{ opacity: 0.55 + 0.45 * f.z }}>
              <title>{f.f === "bottom" ? "Bottom" : `Look from the ${f.f}`}</title>
              <polygon points={pts.map((p) => p.join(",")).join(" ")} />
              {f.z > 0.25 && <text x={mid[0]} y={mid[1]! + 3} text-anchor="middle">{f.label}</text>}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** Shown in the middle of the view while the design list loads and the first design builds; clicks pass through it. */
export function Splash({ listed }: { listed: boolean }) {
  return (
    <div class="splash" role="status" aria-live="polite">
      <Mark />
      <span class="word">Ivaldi <span class="cad">CAD</span></span>
      <span class="by">by Ergane Group</span>
      <span class="ruler" aria-hidden="true"><i /></span>
      <p class="line">{listed ? "Building the design and checking every house rule" : "Opening the designs"}</p>
    </div>
  );
}

/** The keys for every tool ("?" or the Keys button). */
export function Keys({ letters, onLetters }: { letters: boolean; onLetters: (on: boolean) => void }) {
  const rows: [string, string][] = [["E", "Explode or assemble (again to stop)"], ["Q", "Quick view or working view"], ["X", "X-ray: show-only keeps the rest as glass"],
    ["S", "Overall sizes on the model"], ["M", "Measure"], ["I F B L R T", "Iso, front, back, left, right, top"], ["D", "Dark look"], ["Ctrl K", "Find a tool (the spacebar in the 3D view too)"], ["?", "These keys"], ["Esc", "Close this, stop measuring"]];
  return (
    <div class="keys" role="dialog" aria-label="Keyboard keys">
      <h2>Keys</h2>
      <table><tbody>{rows.map(([k, w]) => <tr><td>{k.split(" ").map((x) => <kbd>{x}</kbd>)}</td><td>{w}</td></tr>)}</tbody></table>
      <label><input type="checkbox" checked={letters} onChange={(e) => onLetters((e.currentTarget as HTMLInputElement).checked)} /> Single-letter keys</label>
    </div>
  );
}
