// Laser DXFs (HANDOFF 4.5d). One inch DXF per laser part: closed profiles of
// exact LINE, ARC and CIRCLE entities, all on layer 0, no etch geometry. Many
// short segments standing in for a curve trip alarms P00036 and P00153 on the
// laser, so no curve is ever broken into lines here.
//
// The writer is adapted from Gorilla Tables (src/engine/core.js dxfText): R12
// (AC1009), $INSUNITS 1 (inches), entities only. Kyle nests those files today.
// Parts are laid out the way the Fusion exports are: centred on the origin,
// long side along X.
import { decimal, MIN_WEB, profile, SHARPEST_POINT, thinnestWeb, type Entity, type FlatPattern, type Loop, type Mark, type P2, type Profile, type Web } from "@gerarden-cad/core";

export type { P2, Entity, Loop, Profile, Mark, Web };
export { profile, thinnestWeb, MIN_WEB, SHARPEST_POINT };

/**
 * The laser profile of a flat pattern (F3) with its bend lines (F4): the outline is cut as any outline is, and each bend is a
 * mark on its own layer reading "UP 90" or "DOWN 45", centred and turned with the plate so it stays on its bend.
 */
export function flatProfile(f: FlatPattern, note: string): Profile {
  const pr = profile({ w: f.w, h: f.h, r: 0, holes: [], notches: [], outline: f.outline });
  const g = pr.plate!;
  const map = (p: P2): P2 => { const x = p[0] - g.w / 2, y = p[1] - g.h / 2; return g.turned ? [-y, x] : [x, y]; };
  return { ...pr, note, marks: f.bends.map((b) => ({ a: map(b.a), b: map(b.b), label: `${b.way.toUpperCase()} ${decimal(b.angle)}` })) };
}


const f = (v: number) => (Math.abs(v) < 5e-7 ? 0 : v).toFixed(6);

/** R12 DXF text, inches, every entity on layer 0. */
export function dxfText(pr: Profile, comment: string): string {
  const xs = pr.entities.flatMap((e) => e.kind === "line" ? [e.a[0], e.b[0]] : [e.c[0] - e.r, e.c[0] + e.r]);
  const ys = pr.entities.flatMap((e) => e.kind === "line" ? [e.a[1], e.b[1]] : [e.c[1] - e.r, e.c[1] + e.r]);
  const o = ["999", (pr.note ? `${comment} ${pr.note}` : comment).replace(/[\u0000-\u001f\u007f]+/g, " "), "0", "SECTION", "2", "HEADER", "9", "$ACADVER", "1", "AC1009", "9", "$INSUNITS", "70", "1",
    "9", "$EXTMIN", "10", f(Math.min(...xs)), "20", f(Math.min(...ys)), "30", f(0),
    "9", "$EXTMAX", "10", f(Math.max(...xs)), "20", f(Math.max(...ys)), "30", f(0),
    "0", "ENDSEC", "0", "SECTION", "2", "ENTITIES"];
  for (const e of pr.entities) {
    if (e.kind === "line") o.push("0", "LINE", "8", "0", "10", f(e.a[0]), "20", f(e.a[1]), "30", f(0), "11", f(e.b[0]), "21", f(e.b[1]), "31", f(0));
    else if (e.kind === "arc") o.push("0", "ARC", "8", "0", "10", f(e.c[0]), "20", f(e.c[1]), "30", f(0), "40", f(e.r), "50", f(e.a0), "51", f(e.a1));
    else o.push("0", "CIRCLE", "8", "0", "10", f(e.c[0]), "20", f(e.c[1]), "30", f(0), "40", f(e.r));
  }
  // Bend lines are layer BEND, apart from the cut on layer 0, so the laser never cuts them (F4). TEXT sits at each line's middle.
  for (const m of pr.marks ?? []) {
    o.push("0", "LINE", "8", "BEND", "10", f(m.a[0]), "20", f(m.a[1]), "30", f(0), "11", f(m.b[0]), "21", f(m.b[1]), "31", f(0));
    o.push("0", "TEXT", "8", "BEND", "10", f((m.a[0] + m.b[0]) / 2), "20", f((m.a[1] + m.b[1]) / 2 + 0.1), "30", f(0), "40", f(0.15), "1", m.label.replace(/[\u0000-\u001f\u007f]+/g, " ")); // CAD: bend line label height and lift on the drawing, not a shop number
  }
  o.push("0", "ENDSEC", "0", "EOF");
  return o.join("\r\n") + "\r\n";
}
