// END-RESULT B5: drawn plates on the shop drawing set. Each plate is drawn flat, as its laser file cuts it (looking at
// its sketch face, the lower left corner at 0, 0), so the sheet, the sketch and the DXF agree whichever plane it was
// drawn on. Sizes: the plate's width and height; where each hole and slot sits, measured from the lower left corner
// (each position once); a callout per hole size and slot size; the corner radius (a round plate or slot by its
// diameter). Up to three plates a sheet.
import type PDFDocument from "pdfkit";
import { drawnName, drawnOutline, FINISH_WORDS, fraction, Refusal, segPoints, STOCK, type DrawnPlate } from "@gerarden-cad/core";
import { PAGE_H } from "./sheet.ts";
import { DIM, type Dim, type Leader } from "./dims.ts";
import { VIEW_AREA, type ViewSheet } from "./beds.ts";
import { at, ptPerInch, SCALES, type Box2, type Placed, type ViewLines } from "./views.ts";

export const PLATES_PER_SHEET = 3;

const f = (n: number) => +n.toFixed(5);
/** An arc as a fine polyline (chords of 0.02 in at most), in SVG's y-down: v is written as -v. */
function arc(cx: number, cy: number, r: number, a0: number, a1: number, move: boolean): string {
  const n = Math.max(8, Math.ceil(Math.abs(a1 - a0) * r / 0.02));
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + (a1 - a0) * i / n;
    return `${i === 0 && move ? "M" : "L"} ${f(cx + r * Math.cos(a))} ${f(-(cy + r * Math.sin(a)))}`;
  }).join(" ");
}
/** A rectangle with round corners (radius r, 0 for square), lower left at (x, y). */
function rounded(x: number, y: number, w: number, h: number, r: number): string {
  if (r <= 1e-9) return `M ${f(x)} ${f(-y)} L ${f(x + w)} ${f(-y)} L ${f(x + w)} ${f(-(y + h))} L ${f(x)} ${f(-(y + h))} Z`;
  const q = Math.PI / 2;
  return [arc(x + w - r, y + r, r, -q, 0, true), arc(x + w - r, y + h - r, r, 0, q, false),
    arc(x + r, y + h - r, r, q, 2 * q, false), arc(x + r, y + r, r, 2 * q, 3 * q, false), "Z"].join(" ");
}

/** The plate's lines, flat, in its own inches. */
export function plateLines(d: DrawnPlate): ViewLines {
  // A chamfered or notched plate (END-RESULT B9) is drawn from its outline, as its laser file is cut.
  const o = drawnOutline(d);
  const edge = o ? `M ${o.outer.flatMap((g) => segPoints(g, 96)).map((q) => `${f(q[0])} ${f(-q[1])}`).join(" L ")} Z` : "";
  const paths = [o ? edge : rounded(0, 0, d.w, d.h, d.r ?? 0)];
  for (const o of d.holes ?? []) paths.push(arc(o.x, o.y, o.d / 2, 0, 2 * Math.PI, true));
  for (const s of d.slots ?? []) paths.push(rounded(s.x - s.w / 2, s.y - s.h / 2, s.w, s.h, s.r));
  return { dir: "front", paths, box: { u0: 0, v0: 0, u1: d.w, v1: d.h } };
}

/**
 * Is a w x h rectangle with round corners r a circle (a round foot pad, a round slot)? The shop reads it as a disc or a
 * hole of diameter w, and the solid and the laser file cut it as one (QA NEW-01, the same test as the solid's).
 */
const isRound = (w: number, h: number, r: number) => Math.abs(w - h) < 1e-6 && r >= Math.min(w, h) / 2 - 1e-6;

/** How many of each: "4 x" before a callout when there is more than one. */
const times = (n: number) => (n > 1 ? `${n} x ` : "");

const once = (xs: number[]) => [...new Set(xs.map((x) => +x.toFixed(4)))].filter((x) => x > 1e-6).sort((a, b) => a - b);

/**
 * The positions a plate's sheet sizes, from its lower left corner: each hole, slot, notch centre and corner of a free
 * outline, across (below the plate) and up (on its right), each once; its own width and height are sized already.
 */
function positions(d: DrawnPlate): { across: number[]; up: number[] } {
  const cuts = [...(d.holes ?? []).map((o) => [o.x, o.y]), ...(d.slots ?? []).map((s) => [s.x, s.y])] as [number, number][];
  // A notch's centre: along the bottom or top it is an across position, along a side an up one.
  const ns = d.notches ?? [], corners = d.shape ?? [];
  const across = [...cuts.map((c) => c[0]), ...ns.filter((n) => n.edge === "bottom" || n.edge === "top").map((n) => n.at), ...corners.map((p) => p.x)];
  const up = [...cuts.map((c) => c[1]), ...ns.filter((n) => n.edge === "left" || n.edge === "right").map((n) => n.at), ...corners.map((p) => p.y)];
  return { across: once(across).filter((u) => u !== +d.w.toFixed(4)), up: once(up).filter((v) => v !== +d.h.toFixed(4)) };
}

/**
 * The plates side by side at the largest scale that fits, each with room for its sizes: its height on the left, its
 * up positions on the right, so one plate's sizes never run into the next plate's.
 */
function placePlates(boxes: Box2[], pads: [number, number][], names: string[]): { n: number; places: Placed[] } {
  const W = VIEW_AREA.x1 - VIEW_AREA.x0, H = VIEW_AREA.y1 - VIEW_AREA.y0;
  const padW = pads.reduce((t, p) => t + p[0] + p[1], 0);
  const h = Math.max(...boxes.map((b) => b.v1 - b.v0));
  const n = SCALES.find((k) => boxes.reduce((t, b) => t + (b.u1 - b.u0) * ptPerInch(k), 0) + padW <= 0.9 * W && h * ptPerInch(k) <= 0.75 * H);
  // QA BUG-03: said in plain words, naming the plates, so the shop files are refused rather than failing on the server.
  if (n === undefined) {
    const list = names.map((x) => `"${x}"`), many = list.length > 1;
    throw new Refusal(`${many ? `${list.slice(0, -1).join(", ")} and ${list.at(-1)} do` : `${list[0]} does`} not fit a drawing sheet at any standard scale, even 1:${SCALES.at(-1)}; draw ${many ? "them" : "it"} in smaller pieces.`);
  }
  const s = ptPerInch(n);
  const space = (W - boxes.reduce((t, b) => t + s * (b.u1 - b.u0), 0) - padW) / (boxes.length + 1);
  const floor = (VIEW_AREA.y0 + VIEW_AREA.y1) / 2 - h * s / 2;
  let x = VIEW_AREA.x0 + space;
  const places = boxes.map((b, i) => {
    x += pads[i]![0];
    const p = { x: x - s * b.u0, y: floor - s * b.v0, s };
    x += s * (b.u1 - b.u0) + pads[i]![1] + space;
    return p;
  });
  return { n, places };
}

/** One sheet of drawn plates (at most PLATES_PER_SHEET), side by side at one scale. */
export function plateSheet(plates: DrawnPlate[]): ViewSheet & { labels: { at: [number, number]; text: string }[] } {
  const lines = plates.map(plateLines);
  const pos = plates.map(positions);
  // Room for the height on the left (one row of sizes and its text) and the up positions on the right.
  const { n, places } = placePlates(lines.map((l) => l.box), pos.map((q) => [DIM.off + DIM.size * 2, DIM.off * q.up.length + DIM.size * 2]), plates.map((d) => d.name));
  const dims: Dim[] = [], leaders: Leader[] = [], labels: { at: [number, number]; text: string }[] = [];
  plates.forEach((d, i) => {
    const P = places[i]!, pt = (u: number, v: number) => at(P, u, v), b: Box2 = lines[i]!.box;
    // The plate's size: its width above, its height on the left.
    dims.push({ a: pt(0, d.h), b: pt(d.w, d.h), axis: "h", at: pt(0, d.h)[1] + DIM.off, value: d.w });
    dims.push({ a: pt(0, 0), b: pt(0, d.h), axis: "v", at: pt(0, 0)[0] - DIM.off, value: d.h });
    // Where the holes, slots, notches and corners sit, from the lower left corner: each across position once below,
    // each up position once on the right, nearest first.
    const { across: acrossDims, up: upDims } = pos[i]!;
    const ns = d.notches ?? [], corners = d.shape ?? [];
    acrossDims.forEach((u, k) => dims.push({ a: pt(0, 0), b: pt(u, 0), axis: "h", at: pt(0, 0)[1] - DIM.off * (k + 1), value: u }));
    upDims.forEach((v, k) => dims.push({ a: pt(b.u1, 0), b: pt(b.u1, v), axis: "v", at: pt(b.u1, 0)[0] + DIM.off * (k + 1), value: v }));
    // A callout for each hole size and each slot size.
    const sizes = new Map<string, { n: number; from: [number, number] }>();
    // From the highest of each size (then the leftmost), so the line up to its callout crosses nothing of the plate.
    const high = <T extends { x: number; y: number }>(xs: T[]) => [...xs].sort((p, q) => q.y - p.y || p.x - q.x);
    // A round slot is a hole to the shop: called by its diameter, and counted with the holes of its size.
    const round = (d.slots ?? []).filter((o) => isRound(o.w, o.h, o.r));
    for (const o of high([...(d.holes ?? []), ...round.map((sl) => ({ x: sl.x, y: sl.y, d: sl.w }))])) {
      const k = `Ø${fraction(o.d)}`;
      const s = sizes.get(k) ?? { n: 0, from: pt(o.x + o.d / 2 * Math.SQRT1_2, o.y + o.d / 2 * Math.SQRT1_2) };
      s.n++; sizes.set(k, s);
    }
    for (const o of high((d.slots ?? []).filter((sl) => !round.includes(sl)))) {
      const k = `${fraction(o.w)} x ${fraction(o.h)} SLOT`;
      const s = sizes.get(k) ?? { n: 0, from: pt(o.x + o.w / 2 - o.r + o.r * Math.SQRT1_2, o.y + o.r * Math.SQRT1_2) };
      s.n++; sizes.set(k, s);
    }
    for (const n of ns) {
      // From the middle of the notch's floor.
      const mid: [number, number] = n.edge === "bottom" ? [n.at, n.depth] : n.edge === "top" ? [n.at, d.h - n.depth] : n.edge === "left" ? [n.depth, n.at] : [d.w - n.depth, n.at];
      const k = `${fraction(n.w)} x ${fraction(n.depth)} DEEP NOTCH`;
      const s = sizes.get(k) ?? { n: 0, from: pt(...mid) };
      s.n++; sizes.set(k, s);
    }
    // The corners, from the top left one: a chamfer from its middle, a radius from its arc's middle.
    const r = d.r ?? 0, ch = d.chamfer ?? 0;
    if (ch > 1e-9) sizes.set(`${fraction(ch)} x 45° CHAMFER TYP`, { n: 1, from: pt(ch / 2, d.h - ch / 2) });
    // A round plate (a foot pad) is a disc to the shop: its diameter, not its corner radius.
    else if (r > 1e-9) sizes.set(isRound(d.w, d.h, r) ? `Ø${fraction(d.w)}` : `R ${fraction(r)} TYP`, { n: 1, from: pt(r - r * Math.SQRT1_2, d.h - r + r * Math.SQRT1_2) });
    // Each rounded corner of a free outline, from its arc's middle, one callout per radius.
    const o = corners.length ? drawnOutline(d) : undefined;
    // From the highest arc of each radius (then the leftmost), as for holes, so its line crosses the least of the plate.
    const arcs = (o?.outer ?? []).flatMap((g) => {
      if (g.kind !== "arc") return [];
      const rr = Math.hypot(g.a[0] - g.c[0], g.a[1] - g.c[1]);
      const m = [(g.a[0] + g.b[0]) / 2 - g.c[0], (g.a[1] + g.b[1]) / 2 - g.c[1]], ml = Math.hypot(m[0]!, m[1]!) || 1;
      return [{ rr, x: g.c[0] + m[0]! / ml * rr, y: g.c[1] + m[1]! / ml * rr }];
    });
    // A free outline that is all one circle (a round pad's four corners, each rounded half its width: QA R2-06) is the same
    // disc to the laser as a pad drawn with r, so it is called the same way, by its diameter, from its highest arc.
    // A closed loop of arcs alone, all about one centre at one radius, is the whole circle.
    const loop = (o?.outer ?? []).filter((g) => g.kind === "arc" || Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]) > 1e-6);
    const c0 = loop[0]?.kind === "arc" ? loop[0].c : undefined;
    const disc = c0 !== undefined && arcs.every((g) => Math.abs(g.rr - arcs[0]!.rr) < 1e-6)
      && loop.every((g) => g.kind === "arc" && Math.hypot(g.c[0] - c0[0], g.c[1] - c0[1]) < 1e-6);
    if (disc) { const g = high(arcs)[0]!; sizes.set(`Ø${fraction(2 * g.rr)}`, { n: 1, from: pt(g.x, g.y) }); }
    else for (const g of high(arcs)) {
      const k = `R ${fraction(g.rr)}`, s = sizes.get(k) ?? { n: 0, from: pt(g.x, g.y) };
      s.n++; sizes.set(k, s);
    }
    // The callouts stand above the plate, past its width, so no text crosses a line of the plate.
    let up = 0;
    const above = pt(0, d.h)[1] + DIM.off * 1.8;
    // The rightmost start takes the lowest row: each line then stays left of the callouts below it.
    for (const [k, s] of [...sizes].sort((p, q) => q[1].from[0] - p[1].from[0])) leaders.push({ from: s.from, to: [s.from[0] + 14, above + 16 * up++], text: `${times(s.n)}${k}` });
    // The plate's name under it, below its position sizes.
    const below = acrossDims.length;
    labels.push({ at: [pt(d.w / 2, 0)[0], pt(0, 0)[1] - DIM.off * (below + 1) - 6], text: drawnName(d) });
  });
  return { views: lines.map((l, i) => ({ lines: l, place: places[i]! })), dims, leaders, labels, scale: `1:${n}` };
}

/** The sheet's notes: each plate, what it is cut from and its finish, then how the sizes are given. */
export function plateNotes(plates: DrawnPlate[], qty: number, per: string): string[] {
  // A wood panel (END-RESULT B6) says its wood, its finish and which way its grain runs; the wood shop cuts it.
  const wood = (d: DrawnPlate) => STOCK.get(d.stock)?.kind === "wood";
  const what = (d: DrawnPlate) => wood(d)
    ? `${STOCK.get(d.stock)!.label}, ${FINISH_WORDS[d.finish ?? "stain per job"]}, grain ${d.grain}`
    : `${d.stock.replace(/^sheet /, "")}, ${d.finish ?? "raw"}`;
  const cut = plates.some(wood) ? (plates.every(wood) ? "as the wood shop cuts them" : "as the laser and the wood shop cut them") : "as the laser cuts them";
  return [
    ...plates.map((d) => `${drawnName(d)}: ${what(d)}. QTY 1 PER ${per}, BUILD ${qty}.`),
    `Drawn plates are drawn flat, ${cut}. Sizes from the lower left corner.`,
  ];
}

/** The drawn plates in sheets of PLATES_PER_SHEET. */
export const plateGroups = (plates: DrawnPlate[]): DrawnPlate[][] =>
  Array.from({ length: Math.ceil(plates.length / PLATES_PER_SHEET) }, (_, i) => plates.slice(i * PLATES_PER_SHEET, (i + 1) * PLATES_PER_SHEET));

/** Each plate's name, centred under it. */
export function drawPlateLabels(doc: InstanceType<typeof PDFDocument>, labels: { at: [number, number]; text: string }[]): void {
  doc.save().fillColor("#000000").font("Helvetica-Bold").fontSize(DIM.size);
  for (const l of labels) doc.text(l.text, l.at[0] - doc.widthOfString(l.text) / 2, PAGE_H - l.at[1], { lineBreak: false });
  doc.restore();
}
