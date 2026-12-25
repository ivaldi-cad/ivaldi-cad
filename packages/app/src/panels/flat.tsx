import type { FlatPattern } from "@gerarden-cad/core/flat";
import { sweep, type Seg } from "@gerarden-cad/core/outlines";
import { decimal } from "@gerarden-cad/core/units";

function pathOf(loop: readonly Seg[]): string {
  const start = loop[0];
  if (!start) return "";
  return [`M ${start.a.join(" ")}`, ...loop.map((segment) => {
    const end = segment.b.join(" ");
    if (segment.kind === "line") return `L ${end}`;
    const radius = Math.hypot(segment.a[0] - segment.c[0], segment.a[1] - segment.c[1]);
    return `A ${radius} ${radius} 0 ${Number(Math.abs(sweep(segment)) > Math.PI)} ${Number(segment.ccw)} ${end}`;
  }), "Z"].join(" ");
}

export function FlatView({ flat, name, note, bends }: {
  flat: FlatPattern;
  name: string;
  note: string;
  bends: readonly string[];
}) {
  const size = `${+flat.w.toFixed(3)} × ${+flat.h.toFixed(3)} in`; // CAD: displayed precision only; SVG uses the original dimensions
  return <>
    <h2>Developed flat · {name}</h2>
    <p class="flat-size">{size}</p>
    <svg viewBox={`0 ${-flat.h} ${flat.w} ${flat.h}`} role="img" aria-label={`Developed flat of ${name}, ${size}`}>
      <g transform="scale(1 -1)">
        <path d={[flat.outline.outer, ...flat.outline.holes].map(pathOf).join(" ")} fill-rule="evenodd" vector-effect="non-scaling-stroke" />
        {flat.bends.map(({ edge, a, b, way, angle }) =>
          <line key={edge} data-bend={edge} class={way} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} vector-effect="non-scaling-stroke">
            <title>{edge} bend {way} {decimal(angle)}°</title>
          </line>)}
      </g>
    </svg>
    <ul class="flat-bends">{flat.bends.map(({ edge, way, angle }, i) =>
      <li key={edge} class={way}>{bends[i] ?? edge} · {way} {decimal(angle)}°</li>)}</ul>
    <p class="hint">{note}</p>
  </>;
}
