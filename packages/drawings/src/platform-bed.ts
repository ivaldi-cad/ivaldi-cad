// The view sheets of the platform bed (bed.platform@1, step 5.3), in the picket bed's page style, scales and size rules:
//   sheet 2: the whole bed from the side and from above, as it goes together: overall length and width, both boards'
//            heights, the clear height under the side rails, the room between the side rails, where the center spine
//            runs, the length between the boards, and how the slats are spaced;
//   sheets 3 and 4: the headboard and the footboard, one weldment each, from the side its panels show on, and from the
//            end with the near leg off, which shows the rails' heights, the open slot and how far back the panels sit;
//   sheet 5: a side rail and the center spine, each with an end view with its near plate off;
//   sheet 6: the laser cut plates, flat, as large as the sheet takes.
// The cut list follows. Every size is read off the parts' exact solids; nothing here decides construction. The tapped
// holes are not cut in the solids, so no view shows them: the notes place them, worked out from the parts.
// Seen from the right end (+X): side R is nearer, and side rail L shows the side its ledger is on.
import { bedPicket, bedPlatform, cutList, dimensionSize, EPS, fractionWithDecimal, toWorld, type Design, type ItemPart, type LinearPart, type Part, type SheetPart } from "@gerarden-cad/core";
import type { Built } from "@gerarden-cad/brep";
import { clearNumbers } from "./clear.ts";
import { DIM, numberSpan, sides } from "./dims.ts";
import { VIEW_AREA, bedNotes, one, seen, type Seen, type ViewSheet } from "./beds.ts";
import { pick, reach, toDim, type Rel } from "./cases.ts";
import { plateSheet } from "./plates.ts";
import { SCALES, at, noScale, project, ptPerInch, type Box2, type Placed, type ViewDir, type ViewLines } from "./views.ts";
import { floorOf, isSolidRole, whole } from "./whole.ts";

type Pt = [number, number];
/** One view with the sizes on it. second: it takes the sheet's second scale, which its name then says. */
interface View { lines: ViewLines; sizes: Rel[]; name: string; second?: true }

const across = (a: Pt, b: Pt, line: Rel["at"], clear: Rel["clear"] = 1): Rel => ({ axis: "h", a, b, at: line, clear });
const upright = (a: Pt, b: Pt, line: Rel["at"], clear: Rel["clear"] = 1): Rel => ({ axis: "v", a, b, at: line, clear });
/** From one row of upright sizes to the next, points: two numbers with fractions stand side by side. */
const ROW = 32; // CAD: space on the sheet
// Where a size's line runs: so many rows out from a view.
const above = (b: Box2, rows: number) => (P: Placed) => at(P, 0, b.v1)[1] + rows * DIM.off;
const below = (b: Box2, rows: number) => (P: Placed) => at(P, 0, b.v0)[1] - rows * DIM.off;
const left = (b: Box2, rows: number) => (P: Placed) => at(P, b.u0, 0)[0] - DIM.off - (rows - 1) * ROW;
const right = (b: Box2, rows: number) => (P: Placed) => at(P, b.u1, 0)[0] + DIM.off + (rows - 1) * ROW;

const starts = (...pre: string[]) => (role: string) => pre.some((p) => role.startsWith(p));
/** Side L's part and side R's, the one on the view's left first. */
const both = (ps: Seen[], pre: string) => [one(ps, `${pre}L`), one(ps, `${pre}R`)].sort((a, b) => a.box.u0 - b.box.u0) as [Seen, Seen];
const only = (built: Built[], test: (role: string) => boolean) => built.filter((b) => test(b.part.role));
const view = (built: Built[], dir: ViewDir) => ({ lines: project(built.map((b) => b.shape), dir), ps: seen(built, dir) });

/** Least clear space round the views and their sizes, and the room a view's name takes under its sizes, points. */
const CLEAR = 14, NAME = 2 * DIM.size; // CAD: space on the sheet
/** A bold letter's width over its height, on the wide side (Helvetica's widest small letters and capitals). */
const LETTER = 0.62; // CAD: letter shape

/**
 * Views in rows and columns, each row on one middle level, at the largest scales at which they and their sizes fit: first
 * the smaller of the two scales as large as it goes, then the other.
 */
function arrange(what: string, asked: View[][]): ViewSheet {
  // Every size runs from its low end to its high one: two parts that touch, or that a move by hand has put past each other, have none between them.
  const rows = asked.map((row) => row.map((v) => ({ ...v, sizes: v.sizes.filter(({ axis, a, b }) => (axis === "h" ? b[0] - a[0] : b[1] - a[1]) > EPS) })));
  const W = VIEW_AREA.x1 - VIEW_AREA.x0, H = VIEW_AREA.y1 - VIEW_AREA.y0;
  const sum = (xs: number[]) => xs.reduce((t, x) => t + x, 0);
  const two = rows.flat().some((v) => v.second);
  const pairs = SCALES.flatMap((n) => (two ? SCALES : [n]).map((m) => [n, m] as const)).sort((a, b) => Math.max(...a) - Math.max(...b) || Math.min(...a) - Math.min(...b));
  for (const [n, m] of pairs) {
    const cells = rows.map((row) => row.map((v) => {
      const s = ptPerInch(v.second ? m : n), b = v.lines.box, w = s * (b.u1 - b.u0), h = s * (b.v1 - b.v0);
      const name = v.second ? `${v.name} (1:${m})` : v.name, over = (name.length * LETTER * DIM.size - w) / 2;
      const [l, r, d, u] = reach({ x: -s * b.u0, y: -s * b.v0, s }, b, v.sizes);
      return { v, s, b, name, l: w / 2 + Math.max(l, over), r: w / 2 + Math.max(r, over), d: h / 2 + d + NAME, u: h / 2 + u, h };
    }));
    // From the middle of each column and row: how far it reaches left and right, down and up.
    const cols = cells[0]!.map((_, c) => ({ l: Math.max(...cells.map((row) => row[c]!.l)), r: Math.max(...cells.map((row) => row[c]!.r)) }));
    const lines = cells.map((row) => ({ d: Math.max(...row.map((x) => x.d)), u: Math.max(...row.map((x) => x.u)) }));
    const gapX = (W - sum(cols.map((c) => c.l + c.r))) / (cols.length + 1), gapY = (H - sum(lines.map((r) => r.d + r.u))) / (lines.length + 1);
    if (gapX < CLEAR || gapY < CLEAR) continue;
    const views: ViewSheet["views"] = [], dims: ViewSheet["dims"] = [], labels: ViewSheet["labels"] = [];
    let y = VIEW_AREA.y1;
    cells.forEach((row, i) => {
      y -= gapY + lines[i]!.u;
      let x = VIEW_AREA.x0;
      row.forEach(({ v, s, b, name, d }, c) => {
        x += gapX + cols[c]!.l;
        const P: Placed = { x: x - s * (b.u0 + b.u1) / 2, y: y - s * (b.v0 + b.v1) / 2, s };
        views.push({ lines: v.lines, place: P });
        dims.push(...v.sizes.map((z) => toDim(P, z)));
        labels.push({ at: [x, y - d + DIM.size], text: name });
        x += cols[c]!.r;
      });
      y -= lines[i]!.d;
    });
    const sheet = clearNumbers({ views, dims, labels, scale: `1:${n}` }, VIEW_AREA);
    if (sheet) return sheet;
  }
  throw noScale(`${what} does`);
}

/** The slats seen from above, from the head end. */
function slatsOf(built: Built[]): Box2[] {
  const slats = seen(only(built, starts("slat.")), "top").map((q) => q.box).sort((a, b) => b.v1 - a.v1);
  if (slats.length < 2) throw new Error("the drawing found no two slats");
  return slats;
}

/** Sheet 2: the whole bed from the side, headboard on the left, and from above, headboard at the top. */
function wholeSheet(built: Built[], floor: number): ViewSheet {
  const side = whole(built, "right"), ps = seen(built, "right"), plan = whole(built, "top"), pt = seen(built, "top");
  const head = pick(ps, starts("headboard."), "headboard"), foot = pick(ps, starts("footboard."), "footboard"), clear = bedPicket.clearUnder(built.map((q) => q.part));
  const [cl, cr] = both(pt, "headboard.end-cap."), spine = one(pt, "spine").box;
  const [l, r] = both(pt, "side-rail."), hb = pick(pt, starts("headboard."), "headboard"), fb = pick(pt, starts("footboard."), "footboard");
  const slats = slatsOf(built), k = Math.min(2, slats.length - 2);
  const room = upright([slats[1]!.u1, slats[1]!.v1], [slats[0]!.u1, slats[0]!.v0], right(plan.box, 1), 1);
  // Past the room's own exact size in brackets where the two numbers stand on one level.
  const next = upright([slats[k + 1]!.u1, slats[k + 1]!.v1], [slats[k]!.u1, slats[k]!.v1], (P) => {
    const at = right(plan.box, 2)(P), [a, b] = [toDim(P, room), toDim(P, { ...next, at: () => at })], [lo, hi] = numberSpan(a), [from, to] = numberSpan(b);
    return lo < to && from < hi ? Math.max(at, a.at + sides(a.value)[1] + sides(b.value)[0] + DIM.gap) : at;
  }, -1);
  return arrange("The whole bed", [[
    { lines: side, name: "From the side", sizes: [
      across([side.own.u0, floor], [side.own.u1, floor], below(side.box, 2)),
      upright([head.u0, floor], [head.u0, head.v1], left(side.box, 1)),
      upright([foot.u1, floor], [foot.u1, foot.v1], right(side.box, 1)),
      ...(clear > EPS && clear < Infinity ? [upright([foot.u0, floor], [foot.u0, floor + clear], left(foot, 1), -1)] : []),
    ] },
    { lines: plan, name: "From above", second: true, sizes: [
      across([cl.box.u0, cl.box.v1], [cr.box.u1, cr.box.v1], above(plan.box, 1)),
      across([l.box.u1, fb.v0], [spine.u0, fb.v0], below(plan.box, 1)),
      across([spine.u1, fb.v0], [r.box.u0, fb.v0], below(plan.box, 1)),
      across([l.box.u1, fb.v0], [r.box.u0, fb.v0], below(plan.box, 2)),
      upright([cl.box.u0, fb.v1], [cl.box.u0, hb.v0], left(plan.box, 1)),
      // The room between two slats, then from one slat's edge to the next one's.
      room, next,
    ] },
  ]]);
}

/** Sheets 3 and 4: one board from the side its panels show on, and from the end with the near leg and end cap off. */
function boardSheet(built: Built[], b: "headboard" | "footboard", floor: number): ViewSheet {
  const all = only(built, starts(`${b}.`)), open = only(all, (r) => r !== `${b}.leg.R` && r !== `${b}.end-cap.R`);
  const { lines: face, ps } = view(all, "back"), { lines: end, ps: pe } = view(open, "right");
  const [cl, cr] = both(ps, `${b}.end-cap.`), [l, r] = both(ps, `${b}.leg.`);
  const board = pick(ps, starts(`${b}.`), b), frames = ["L", "R"].map((s) => pick(ps, starts(`${b}.frame.${s}.`), `${b} panel frame ${s}`)).sort((p, q) => p.u0 - q.u0), f = frames[0]!;
  const rails = (b === "headboard" ? ["bottom", "mid", "top"] : ["bottom", "top"]).map((r) => one(pe, `${b}.rail.${r}`).box), top = rails.at(-1)!;
  const frame = pick(pe, starts(`${b}.frame.`), `${b} panel frame`), mid = (frame.v0 + frame.v1) / 2;
  const Board = b === "headboard" ? "Headboard" : "Footboard";
  return arrange(`The ${b}`, [[
    { lines: face, name: `${Board}, ${b === "headboard" ? "from the bed side" : "from the foot of the bed"}`, sizes: [
      across([cl.box.u0, cl.box.v1], [cr.box.u1, cr.box.v1], above(face.box, 2)),
      ...frames.map((o) => across([o.u0, o.v1], [o.u1, o.v1], above(face.box, 1))),
      across([l.box.u0, floor], [r.box.u1, floor], below(face.box, 1)),
      upright([f.u0, f.v0], [f.u0, f.v1], left(face.box, 1), -1),
      // The other panel frame, where a part moved by hand has made it another height.
      ...frames.slice(1).filter((o) => dimensionSize(o.v1 - o.v0) !== dimensionSize(f.v1 - f.v0)).map((o) => upright([o.u1, o.v0], [o.u1, o.v1], right(face.box, 1), -1)),
      upright([cl.box.u0, floor], [cl.box.u0, board.v1], left(face.box, 2)),
    ] },
    { lines: end, name: "End, near leg off", sizes: [
      ...rails.map((q, i) => upright([q.u1, floor], [q.u1, q.v0], right(end.box, i + 1), -1)),
      upright([top.u0, top.v1], [top.u0, one(pe, `${b}.cap`).box.v0], left(end.box, 1), 1),
      across([frame.u1, mid], [top.u1, frame.v0], (P) => at(P, 0, mid)[1], 1),
    ] },
  ]]);
}

/** Sheet 5: the left side rail from the bed side and the center spine from its side, each with its end, near plate off. */
function railSheet(built: Built[]): ViewSheet {
  const row = (parts: Built[], tube: string, plates: string, name: string, end: (tube: Box2, plate: Box2, ps: Seen[], box: Box2) => Rel[]): View[] => {
    const { lines: long, ps } = view(parts, "right"), { lines: near, ps: pe } = view(only(parts, (r) => r !== `${plates}.head`), "front");
    const t = one(ps, tube).box, [h, f] = [one(ps, `${plates}.head`).box, one(ps, `${plates}.foot`).box];
    return [
      { lines: long, name, sizes: [
        across([h.u0, h.v1], [f.u1, f.v1], above(long.box, 1)),
        across([t.u0, t.v0], [t.u1, t.v0], below(long.box, 1)),
      ] },
      { lines: near, name: "End, near plate off", second: true, sizes: end(one(pe, tube).box, one(pe, `${plates}.foot`).box, pe, near.box) },
    ];
  };
  return { ...arrange("The side rail", [
    row(only(built, starts("side-rail.L", "side-plate.L.", "ledger.L")), "side-rail.L", "side-plate.L", "Side rail L, from the bed side (R is its mirror)", (t, p, ps, box) => {
      const ledger = one(ps, "ledger.L").box;
      return [upright([p.u0, p.v0], [p.u0, t.v0], left(box, 1)), upright([p.u0, p.v0], [p.u0, p.v1], left(box, 2)), upright([ledger.u1, ledger.v1], [t.u1, t.v1], right(box, 1))];
    }),
    row(only(built, starts("spine")), "spine", "spine-plate", "Center spine, from its side", (t, p, _ps, box) => [
      across([p.u0, p.v0], [t.u0, t.v0], below(box, 1)), across([p.u0, p.v1], [p.u1, p.v1], above(box, 1)),
    ]),
  ]), shop: true };
}

/** One of each laser cut plate of the template, with its count, in the order they come. */
function platesOfBed(parts: Part[]): { p: SheetPart; n: number }[] {
  const out = new Map<string, { p: SheetPart; n: number }>();
  for (const p of parts) if (p.shape === "sheet" && !p.role.startsWith("drawn.")) {
    const e = out.get(p.laser);
    if (e) e.n++; else out.set(p.laser, { p, n: 1 });
  }
  return [...out.values()];
}

/** Sheet 6: the plates flat, sized and called out as a drawn plate's sheet does, their lines from the exact solids. */
function flatSheet(built: Built[], plates: SheetPart[]): ViewSheet {
  const s = plateSheet(plates.map((p) => ({ kind: "plate", name: p.laser, stock: p.stock, plane: "front", at: [0, 0, 0], w: p.w, h: p.h, r: p.r, holes: p.holes })));
  const views = s.views.map(({ place }, i) => {
    // A plate stands up, its width across the bed or along it.
    const p = plates[i]!, lines = project([built.find((b) => b.part.id === p.id)!.shape], p.place.x[0] ? "front" : "right");
    return { lines, place: { ...place, x: place.x - place.s * lines.box.u0, y: place.y - place.s * lines.box.v0 } };
  });
  return { ...s, views, dims: s.dims.map((d) => ({ ...d, clear: 1 })), shop: true };
}

const listed = (xs: number[]) => xs.map((x) => `${fractionWithDecimal(x)}"`).join(" and ");
const once = (xs: number[]) => [...new Map(xs.map((x) => [fractionWithDecimal(x), x])).values()].sort((a, b) => a - b);

/** Where one board's tapped holes are, from the parts: they take the side rails' and the spine's plates. */
function tappedNote(parts: Part[], b: string, floor: number): string {
  const holes = (role: string) => {
    const p = parts.find((q): q is LinearPart => q.shape === "linear" && q.role === role);
    if (!p) throw new Error(`no part with role ${role}`);
    const at = p.features.flatMap((f) => (f.kind === "tapped hole" ? [{ thread: f.thread, w: toWorld(p.place, f.face.endsWith("y") ? [f.at, 0, f.across] : [f.at, f.across, 0]) }] : []));
    const o = p.place.o, end = toWorld(p.place, [p.length, 0, 0]);
    return { at, o, mid: (o[0] + end[0]) / 2 };
  };
  const leg = holes(`${b}.leg.L`), rail = holes(`${b}.rail.bottom`), [up, other] = [leg, holes(`${b}.leg.R`)].map((q) => listed(once(q.at.map((h) => h.w[2] - floor))));
  return `Tapped ${leg.at[0]!.thread} on the bed side: ${leg.at.length} in each leg, ${up === other ? `${up} off the floor` : "their heights as drawn"}, ${listed(once(leg.at.map((h) => h.w[0] - leg.o[0])))} from its outside; `
    + `${rail.at.length} in the bottom rail, ${listed(once(rail.at.map((h) => Math.abs(h.w[0] - rail.mid))))} each side of its middle, ${listed(once(rail.at.map((h) => h.w[2] - rail.o[2])))} up from its underside.`;
}

/** The platform bed's sheets and the notes on each; no size and no count in a note is typed. */
export function platformBedSheets(design: Design, parts: Part[], notes: string[], built: Built[]): { sheets: ViewSheet[]; notes: string[][] } {
  const say = (n: number) => `${n} PER BED, BUILD ${n * design.qty}`;
  const of = (re: RegExp) => notes.filter((n) => re.test(n));
  const first = bedNotes(design.item, design.qty, built, [])[0]!;
  const plates = platesOfBed(parts), laser = cutList(parts).laser, rails = parts.filter((p) => p.role.startsWith("side-rail.")).length;
  const slats = slatsOf(built), floor = floorOf(built.filter((b) => !isSolidRole(b.part.role)));
  // The sheets first: they name a part that is gone.
  const sheets = [wholeSheet(built, floor), boardSheet(built, "headboard", floor), boardSheet(built, "footboard", floor), railSheet(built), flatSheet(built, plates.map((q) => q.p))];
  const gaps = bedPlatform.slatRooms(parts);
  const even = gaps.every((g) => Math.abs(g - gaps[0]!) < 1e-4); // CAD: the last place a size is printed to
  const bolts = parts.find((p): p is ItemPart => p.role === "bolts");
  const boards = (["headboard", "footboard"] as const).map((b) => [
    `${b === "headboard" ? "Headboard" : "Footboard"} weldment: ${say(1)}.`, ...of(new RegExp(`^${b}:`, "i")), tappedNote(parts, b, floor),
  ]);
  return {
    sheets,
    notes: [
      [first, ...notes.filter((n) => !/^(Headboard|Footboard):/.test(n)),
        gaps.some((g) => g <= 0) ? "Room between the slats as drawn." : even ? `Slats evenly spaced: ${dimensionSize(gaps[0]!)} between two, ${fractionWithDecimal(slats[0]!.v1 - slats[1]!.v1)} from one's edge to the next one's.` : `Room between the slats, from the head: ${gaps.map(dimensionSize).join(", ")}.`,
        `Comes apart for shipping: headboard, footboard, ${rails} side rails, center spine, ${slats.length} loose slats. ${bolts ? `${bolts.qty} x ${bolts.name} join them.` : ""}`],
      ...boards,
      [`Side rail: ${say(rails)}, one left and one right. Center spine: ${say(1)}.`, ...of(/^Side rails/)],
      [...plates.map(({ p, n }) => `${p.laser} ${fractionWithDecimal(p.w)} x ${fractionWithDecimal(p.h)}: ${laser.find((l) => l.ids.includes(p.id))!.material}, ${p.finish}. QTY ${say(n)}.`),
        ...once(plates.flatMap(({ p }) => p.notches.map((n) => n.r))).map((r) => `The half round notches, R ${fractionWithDecimal(r)}, are where the tube's edges go.`),
        "Drawn flat, as the laser cuts them. Sizes from the lower left corner."],
    ],
  };
}
