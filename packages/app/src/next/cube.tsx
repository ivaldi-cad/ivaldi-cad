// The view cube (step S3): it turns with the view, a click on a side looks from there, and dragging it turns the view.
import { useEffect, useRef, useState } from "preact/hooks";
import type { Viewer } from "../viewer.ts";

type V3 = readonly [number, number, number];
/** Each side: the way it faces, then which way its word runs and which way is up on it. */
const SIDES: [string, V3, V3, V3][] = [
  ["top", [0, 0, 1], [1, 0, 0], [0, 1, 0]], ["bottom", [0, 0, -1], [-1, 0, 0], [0, 1, 0]], ["front", [0, -1, 0], [1, 0, 0], [0, 0, 1]],
  ["back", [0, 1, 0], [-1, 0, 0], [0, 0, 1]], ["left", [-1, 0, 0], [0, -1, 0], [0, 0, 1]], ["right", [1, 0, 0], [0, 1, 0], [0, 0, 1]],
];
const MID = 48, HALF = 27; // CAD: the middle and half a side of the cube, in its own 96 pixel picture
const MARK_AT = 0.8, MARK_LONG = 0.42; // CAD: where each corner mark sits on a side and how long its arms are, a side being 1 from its middle
const EDGE_ON = 0.06; // CAD: a side turned further away than this is not drawn
const PER_PIXEL = 0.01; // CAD: radians the view turns for each pixel the cube is dragged
const RIGHT = 0, UP = 3, BACK = 6; // CAD: where each row starts in the view's rotation, a 3 by 3 written out in one line
const SHAKE = 3; // CAD: pixels a click may move

/** How the view is turned, remembered whichever screen is open, so the cube is right the moment it shows. */
export function useTurn(viewer: { current: Viewer | null }) {
  const turn = useRef<{ now: number[] | null; tell: (r: number[]) => void }>({ now: null, tell: () => {} }).current;
  useEffect(() => {
    const v = viewer.current, was = v?.onCamera;
    if (v) v.onCamera = (r) => { was!(r); turn.now = r; turn.tell(r); };
  }, [viewer.current]);
  return turn;
}

export function Cube({ viewer, turn }: { viewer: { current: Viewer | null }; turn: ReturnType<typeof useTurn> }) {
  const [rot, setRot] = useState(turn.now), moved = useRef(false);
  useEffect(() => { turn.tell = setRot; setRot(turn.now); return () => { turn.tell = () => {}; }; }, []);
  const look = (side: string) => {
    const v = viewer.current;
    if (side !== "bottom") return v?.view(side as "top");
    v?.orbit(0, Math.PI); // straight down and past it is stopped at the bottom
    v?.fit();
  };
  const drag = (e: PointerEvent) => {
    const el = e.currentTarget as SVGElement, from = { x: e.clientX, y: e.clientY };
    let last = from;
    moved.current = false;
    const on = (m: PointerEvent) => {
      if (!m.buttons) return stop();
      if (!moved.current && Math.hypot(m.clientX - from.x, m.clientY - from.y) < SHAKE) return;
      if (!moved.current) { moved.current = true; el.setPointerCapture(e.pointerId); }
      viewer.current?.orbit((last.x - m.clientX) * PER_PIXEL, (last.y - m.clientY) * PER_PIXEL);
      last = { x: m.clientX, y: m.clientY };
    };
    const stop = () => { removeEventListener("pointermove", on); removeEventListener("pointerup", stop); };
    addEventListener("pointermove", on);
    addEventListener("pointerup", stop);
  };
  if (!rot) return <div class="cube" />;
  const dot = (p: V3, row: number) => rot[row]! * p[0] + rot[row + 1]! * p[1] + rot[row + 2]! * p[2];
  const at = (n: V3, u: V3, v: V3, x: number, y: number) => { const p = [0, 1, 2].map((i) => n[i]! + u[i]! * x + v[i]! * y) as unknown as V3; return `${MID + dot(p, RIGHT) * HALF} ${MID - dot(p, UP) * HALF}`; };
  const corner = (n: V3, u: V3, v: V3, sx: number, sy: number) => { const x = sx * MARK_AT, y = sy * MARK_AT; return `M${at(n, u, v, x - sx * MARK_LONG, y)}L${at(n, u, v, x, y)}L${at(n, u, v, x, y - sy * MARK_LONG)}`; };
  return (
    <div class="cube">
      <svg viewBox="0 0 96 96" role="group" aria-label="View cube" onPointerDown={drag}>
        {SIDES.filter(([, n]) => dot(n, BACK) >= EDGE_ON).map(([side, n, u, v]) => (
          <g role="button" tabindex={0} /* small letters: in a drawing the browser knows no other */ aria-label={`Look from the ${side}`} data-side={side} onClick={() => { if (!moved.current) look(side); }}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); look(side); } }}>
            <path class="cf" d={`M${[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => at(n, u, v, x!, y!)).join("L")}Z`} />
            <path class="cm" d={[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => corner(n, u, v, x!, y!)).join("")} />
            <text transform={`matrix(${[dot(u, RIGHT), -dot(u, UP), -dot(v, RIGHT), dot(v, UP)].join()},${at(n, u, v, 0, 0).replace(" ", ",")})`} dy="0.33em">{side[0]!.toUpperCase()}{side.slice(1)}</text>
          </g>))}
      </svg>
    </div>
  );
}
