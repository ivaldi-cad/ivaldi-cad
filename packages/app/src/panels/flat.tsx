import type { FlatPattern } from "@gerarden-cad/core/flat";
import { bendWords, flatPath, flatSize } from "../flat-words.ts";

export function FlatView({ flat, name, note, bends }: {
  flat: FlatPattern;
  name: string;
  note: string;
  bends: readonly string[];
}) {
  const size = flatSize(flat);
  return <>
    <h2>Developed flat · {name}</h2>
    <p class="flat-size">{size}</p>
    <svg viewBox={`0 ${-flat.h} ${flat.w} ${flat.h}`} role="img" aria-label={`Developed flat of ${name}, ${size}`}>
      <g transform="scale(1 -1)">
        <path d={flatPath(flat)} fill-rule="evenodd" vector-effect="non-scaling-stroke" />
        {flat.bends.map(({ edge, a, b, way, angle }) =>
          <line key={edge} data-bend={edge} class={way} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} vector-effect="non-scaling-stroke">
            <title>{edge} bend {bendWords({ way, angle })}</title>
          </line>)}
      </g>
    </svg>
    <ul class="flat-bends">{flat.bends.map(({ edge, way, angle }, i) =>
      <li key={edge} class={way}>{bends[i] ?? edge} · {bendWords({ way, angle })}</li>)}</ul>
    <p class="hint">{note}</p>
  </>;
}
