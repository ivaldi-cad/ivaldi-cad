// Phase 0 brep spike: can replicad (OCCT in WASM) give us named STEP,
// hidden-line views and a hatched section view, fast enough, on real goldens?
// The goldens are bounding boxes only, so parts are rebuilt from their boxes.
// Two modes (env SPIKE_MODE):
//   named (default, for pictures): a tube is mitred at 45 only where its name
//     says so ("miter both ends", "miter at top"), long point on the outside;
//   worst (for timing): EVERY tube mitred at both ends.
// In both: tubes hollow at 16 ga; angles a true L
// (where a golden splits an angle into flange and leg bodies, each stays flat);
// straps (1/8 x 1-1/2) with 0.18 holes on 1" centres (R36 blanks); every
// sheet with 3/16 holes every 4" round its edge; everything else solid.
// This tests the kernel, not the templates.
// Usage: node spike.mjs <golden.json> <outDir> [step,front,side,back,section]
import fs from "node:fs";
import path from "node:path";
import opencascade from "replicad-opencascadejs";
import {
  setOC, makeBox, makeCylinder, makeCompound, exportSTEP, drawProjection,
  makePolygon, basicFaceExtrusion, Vector,
} from "replicad";

const HERE = import.meta.dirname;

const [, , goldenPath, outDir, taskArg] = process.argv;
const tasks = new Set((taskArg || "step,front,side,back,section").split(","));
fs.mkdirSync(outDir, { recursive: true });
const t0 = performance.now();
const lap = (label) => console.log(`${label}: ${((performance.now() - t0) / 1000).toFixed(2)} s`);
let peakRss = 0;
const sample = () => { peakRss = Math.max(peakRss, process.memoryUsage().rss); };
const timer = setInterval(sample, 50);

const wasmPath = path.join(HERE, "node_modules/replicad-opencascadejs/dist/replicad_single.wasm");
const OC = await opencascade({ locateFile: () => wasmPath });
setOC(OC);
lap("kernel loaded");

const rows = JSON.parse(fs.readFileSync(goldenPath, "utf8"));
const MODE = process.env.SPIKE_MODE === "worst" ? "worst" : "named";
// Middle of the whole piece: a mitre's long point goes on the side away from it.
const mid = [0, 2, 4].map((i) => (Math.min(...rows.map((r) => r.bb[i])) + Math.max(...rows.map((r) => r.bb[i + 1]))) / 2);
const WALL = 0.0598; // 16 ga, pinned in HANDOFF 4.1
const ANGLE_T = 0.125;

function kindOf(name) {
  const first = name.split(" ")[0];
  if (/^\d+(\.\d+)?x\d+(\.\d+)?x1\/8$/.test(first)) return "angle";
  if (/^\d+(\.\d+)?x\d+(\.\d+)?$/.test(first)) return "tube";
  if (/^(7ga|11ga|16ga)$/.test(first)) return "sheet";
  if (/^1\/8x1(\.5)?$/.test(first)) return "strap";
  return "solid";
}

function build(row) {
  const [x0, x1, y0, y1, z0, z1] = row.bb;
  const lo = [x0, y0, z0], hi = [x1, y1, z1];
  const size = [x1 - x0, y1 - y0, z1 - z0];
  const long = size.indexOf(Math.max(...size));
  const cross = [0, 1, 2].filter((a) => a !== long);
  const kind = kindOf(row.name);
  const outer = makeBox(lo, hi);
  // A point given as (long, c0, c1) coordinates.
  const P = (l, a, b, axes) => { const p = [0, 0, 0]; p[axes[0]] = l; p[axes[1]] = a; p[axes[2]] = b; return p; };
  const along = (axis, d) => { const v = [0, 0, 0]; v[axis] = d; return new Vector(v); };
  if (kind === "tube" && Math.min(size[cross[0]], size[cross[1]]) > 3 * WALL) {
    // c0: the cross axis the mitre turns about (in the frame's plane, so not Y
    // unless the tube runs along Y); c1: the other.
    const c0 = long === 1 ? cross[0] : cross.find((a) => a !== 1);
    const c1 = cross.find((a) => a !== c0);
    const w = size[c0];
    const ax = [long, c0, c1];
    const both = MODE === "worst" || /miter both ends/i.test(row.name);
    const top = /miter at top/i.test(row.name) && long === 2;
    const cutLo = (both && size[long] > 2 * w + 0.1);
    const cutHi = (both && size[long] > 2 * w + 0.1) || (top && size[long] > w + 0.1);
    // Long point on the outer face: the c0 side away from the middle.
    const outerHi = (lo[c0] + hi[c0]) / 2 > mid[c0];
    const oIn = outerHi ? lo[c0] : hi[c0], oOut = outerHi ? hi[c0] : lo[c0];
    // Side profile (outer face full length, inner face shortened by w at a
    // mitred end), pushed across the tube: no boolean.
    const prof = [
      P(lo[long], oOut, lo[c1], ax), P(hi[long], oOut, lo[c1], ax),
      P(hi[long] - (cutHi ? w : 0), oIn, lo[c1], ax), P(lo[long] + (cutLo ? w : 0), oIn, lo[c1], ax),
    ];
    const solid = basicFaceExtrusion(makePolygon(prof), along(c1, size[c1]));
    const ilo = [...lo], ihi = [...hi];
    for (const a of cross) { ilo[a] += WALL; ihi[a] -= WALL; }
    ilo[long] -= 1; ihi[long] += 1;
    return { kind, shape: solid.cut(makeBox(ilo, ihi)), mitres: (cutLo ? 1 : 0) + (cutHi ? 1 : 0) };
  }
  if (kind === "angle" && Math.min(size[cross[0]], size[cross[1]]) > 2 * ANGLE_T) {
    // A true L: the section pushed along its length, no boolean.
    const [a, b] = cross;
    const ax = [long, a, b];
    const T = ANGLE_T;
    const L = [P(lo[long], lo[a], lo[b], ax), P(lo[long], hi[a], lo[b], ax), P(lo[long], hi[a], lo[b] + T, ax),
      P(lo[long], lo[a] + T, lo[b] + T, ax), P(lo[long], lo[a] + T, hi[b], ax), P(lo[long], lo[a], hi[b], ax)];
    return { kind, shape: basicFaceExtrusion(makePolygon(L), along(long, size[long])) };
  }
  if (kind === "sheet" || kind === "strap") {
    const thin = size.indexOf(Math.min(...size));
    const [a, b] = [0, 1, 2].filter((i) => i !== thin).sort((i, j) => size[j] - size[i]);
    const dir = [0, 0, 0]; dir[thin] = 1;
    const centres = [];
    if (kind === "strap") { // one row down the middle, 1" from the ends, 1" centres
      for (let t = lo[a] + 1; t <= hi[a] - 1 + 1e-9; t += 1) centres.push([t, (lo[b] + hi[b]) / 2]);
    } else if (size[b] > 1) { // round the edge, 1/4 in, about every 4"
      const ring = (u0, u1, v) => { const n = Math.max(1, Math.round((u1 - u0) / 4)); for (let i = 0; i <= n; i++) centres.push([u0 + (i * (u1 - u0)) / n, v]); };
      ring(lo[a] + 0.25, hi[a] - 0.25, lo[b] + 0.25); ring(lo[a] + 0.25, hi[a] - 0.25, hi[b] - 0.25);
      const n = Math.max(1, Math.round((size[b] - 0.5) / 4));
      for (let i = 1; i < n; i++) { const v = lo[b] + 0.25 + (i * (size[b] - 0.5)) / n; centres.push([lo[a] + 0.25, v], [hi[a] - 0.25, v]); }
    }
    if (!centres.length) return { kind, shape: outer };
    const r = kind === "strap" ? 0.09 : 0.09375;
    const holes = makeCompound(centres.map(([u, v]) => { const p = [0, 0, 0]; p[a] = u; p[b] = v; p[thin] = lo[thin] - 0.5; return makeCylinder(r, size[thin] + 1, p, dir); }));
    return { kind, shape: outer.cut(holes), holes: centres.length };
  }
  return { kind, shape: outer };
}

const parts = rows.map((row) => ({ name: row.name, comp: row.comp, ...build(row) }));
const counts = {};
parts.forEach((p) => { counts[p.kind] = (counts[p.kind] || 0) + 1; });
counts.holes = parts.reduce((n, p) => n + (p.holes || 0), 0);
counts.mitredEnds = parts.reduce((n, p) => n + (p.mitres || 0), 0);
counts.mode = MODE;
console.log(`parts: ${parts.length}`, JSON.stringify(counts));
lap("solids built");

// STEP with one named product per part. Names are "<comp> / <part>".
if (tasks.has("step")) {
const step = exportSTEP(parts.map((p) => ({ shape: p.shape, name: `${p.comp} / ${p.name}` })), { unit: "inch", modelUnit: "inch" });
const stepPath = path.join(outDir, "model.step");
fs.writeFileSync(stepPath, Buffer.from(await step.arrayBuffer()));
lap("STEP written");
}

// OBJ mesh for a quick shaded preview (one object per part, material by stock).
if (tasks.has("mesh")) {
  const out = ["# Gerarden CAD spike preview, inches, Z up"];
  let base = 1;
  for (const p of parts) {
    const m = p.shape.mesh({ tolerance: 0.005, angularTolerance: 0.2 });
    out.push(`o ${`${p.comp} / ${p.name}`.replace(/\s+/g, "_")}`, `usemtl ${/^pine\b/i.test(p.name) ? "wood" : "steel"}`);
    for (let i = 0; i < m.vertices.length; i += 3) out.push(`v ${m.vertices[i]} ${m.vertices[i + 1]} ${m.vertices[i + 2]}`);
    for (let i = 0; i < m.triangles.length; i += 3) out.push(`f ${m.triangles[i] + base} ${m.triangles[i + 1] + base} ${m.triangles[i + 2] + base}`);
    base += m.vertices.length / 3;
  }
  fs.writeFileSync(path.join(outDir, "model.obj"), out.join("\n") + "\n");
  lap("OBJ written");
}

const all = makeCompound(parts.map((p) => p.shape.clone()));
const bb = all.boundingBox.bounds; // [[x0,y0,z0],[x1,y1,z1]]


// OCCT hands back the section outline as loose edges. Chain them end to end
// into closed loops so the hatch fill (even-odd) leaves tube hollows empty.
function closeLoops(d) {
  const segs = [];
  const re = /M\s*(-?[\d.e-]+)\s+(-?[\d.e-]+)|L\s*(-?[\d.e-]+)\s+(-?[\d.e-]+)|A\s*((?:-?[\d.e-]+\s+){5})(-?[\d.e-]+)\s+(-?[\d.e-]+)/g;
  let cur = null, m;
  while ((m = re.exec(d))) {
    if (m[1] !== undefined) cur = [+m[1], +m[2]];
    else if (m[3] !== undefined) { const nx = [+m[3], +m[4]]; segs.push({ a: cur, b: nx, cmd: (to) => `L ${to[0]} ${to[1]}`, arc: null }); cur = nx; }
    else { const nx = [+m[6], +m[7]]; const parts = m[5].trim().split(/\s+/); segs.push({ a: cur, b: nx, arc: parts }); cur = nx; }
  }
  const near = (p, q) => Math.abs(p[0] - q[0]) < 1e-5 && Math.abs(p[1] - q[1]) < 1e-5;
  const seg2 = (s, rev) => {
    const to = rev ? s.a : s.b;
    if (!s.arc) return `L ${to[0]} ${to[1]}`;
    const [rx, ry, rot, large, sweep] = s.arc;
    return `A ${rx} ${ry} ${rot} ${large} ${rev ? 1 - +sweep : sweep} ${to[0]} ${to[1]}`;
  };
  const used = new Array(segs.length).fill(false);
  let out = "";
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = true;
    const start = segs[i].a; let end = segs[i].b;
    out += `M ${start[0]} ${start[1]} ${seg2(segs[i], false)} `;
    for (let guard = 0; guard < segs.length && !near(end, start); guard++) {
      const j = segs.findIndex((s, k) => !used[k] && (near(s.a, end) || near(s.b, end)));
      if (j < 0) break;
      used[j] = true;
      const rev = !near(segs[j].a, end);
      out += seg2(segs[j], rev) + " ";
      end = rev ? segs[j].a : segs[j].b;
    }
    out += "Z ";
  }
  return out;
}

function svgDoc(viewBox, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="1600" style="background:white">${body}</svg>`;
}
function viewSvg(planeName) {
  const { visible, hidden } = drawProjection(all, planeName);
  const vb = visible.toSVGViewBox(2);
  const vis = visible.toSVGPaths().flat().map((d) => `<path d="${d}"/>`).join("");
  const hid = hidden.toSVGPaths().flat().map((d) => `<path d="${d}"/>`).join("");
  return svgDoc(vb,
    `<g fill="none" stroke="#999" stroke-width="0.04" stroke-dasharray="0.25 0.15">${hid}</g>` +
    `<g fill="none" stroke="black" stroke-width="0.06">${vis}</g>`);
}
// View name (where the viewer stands) -> replicad's name. replicad names a side
// view by the side it looks toward, so the view from the right is its "left"
// (pinned in tests/brep-view-orientation.test.mjs).
const VIEWS = { front: "front", side: "left", back: "back" };
for (const v of Object.keys(VIEWS).filter((v) => tasks.has(v))) {
  fs.writeFileSync(path.join(outDir, `view-${v === "side" ? "right-side" : v}.svg`), viewSvg(VIEWS[v]));
  lap(`view ${v}`);
}

if (tasks.has("section")) {
// Section A-A: cut at mid depth, keep the back half, look from the front.
// Cut faces lying on the plane are hatched; that drawing is ours, not OCCT's.
const ymid = (bb[0][1] + bb[1][1]) / 2;
const pad = 10;
const keepBack = makeBox([bb[0][0] - pad, ymid, bb[0][2] - pad], [bb[1][0] + pad, bb[1][1] + pad, bb[1][2] + pad]);
const cutParts = [];
const cutFaces = [];
for (const p of parts) {
  const pb = p.shape.boundingBox.bounds;
  if (pb[1][1] <= ymid) continue; // wholly in front of the plane: removed
  if (pb[0][1] >= ymid) { cutParts.push(p.shape.clone()); continue; } // wholly behind
  const kept = p.shape.clone().intersect(keepBack.clone());
  cutParts.push(kept);
  // The cut face, as a 0.002 thick slab: projecting it front-on gives the
  // closed outline of the section through this part, ready to hatch.
  cutFaces.push(p.shape.clone().intersect(makeBox([bb[0][0] - pad, ymid, bb[0][2] - pad], [bb[1][0] + pad, ymid + 0.002, bb[1][2] + pad])));
}
const sectionSolid = makeCompound(cutParts);
const sec = drawProjection(sectionSolid, "front");
const hatch = cutFaces.map((f) => drawProjection(f, "front").visible.toSVGPaths().flat().join(" ")).filter(Boolean).map(closeLoops);
const body =
  `<defs><pattern id="h" patternUnits="userSpaceOnUse" width="0.3" height="0.3" patternTransform="rotate(45)">` +
  `<line x1="0" y1="0" x2="0" y2="0.3" stroke="black" stroke-width="0.03"/></pattern></defs>` +
  `<g fill="#c4c4c4" fill-rule="evenodd" stroke="none">${hatch.map((d) => `<path d="${d}"/>`).join("")}</g>` +
  `<g fill="url(#h)" fill-rule="evenodd" stroke="none">${hatch.map((d) => `<path d="${d}"/>`).join("")}</g>` +
  `<g fill="none" stroke="black" stroke-width="0.06">${sec.visible.toSVGPaths().flat().map((d) => `<path d="${d}"/>`).join("")}</g>`;
fs.writeFileSync(path.join(outDir, "view-section-AA.svg"), svgDoc(sec.visible.toSVGViewBox(2), body));
lap(`section A-A at Y=${ymid.toFixed(3)} (${cutFaces.length} hatched faces)`);
}

sample();
clearInterval(timer);
const total = (performance.now() - t0) / 1000;
const result = { golden: path.basename(goldenPath), parts: parts.length, kinds: counts, seconds: +total.toFixed(2), peakRssMB: Math.round(peakRss / 1048576) };
fs.writeFileSync(path.join(outDir, `result-${[...tasks].join("+")}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result));
