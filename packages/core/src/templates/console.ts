// The console (case.console@1; Dave, 8 Dec 2026: "Turn it on now"). A media or
// hall console is the case builder of case-goods.ts behind a design file: the
// carcass (5a), bays, doors and side panels (5b) and the interior (5d). Its
// parameters are the case builder's own (case-goods.ts CASE_PARAMS); drawers
// (5c) are refused in plain words until they are built.
//
// Sources: gfd-design-agent/furniture-types/consoles-and-media.md and
// case-goods-common.md, through case-goods.ts; golden: Client D's Mae media
// console v3 r7 (goldens/consoles/).
import type { Build, CustomerNotes, Override } from "../design.ts";
import { FINISH_WORDS, type Box, type Part } from "../part.ts";
import { isButcherBlock, stock, woodWords } from "../stock.ts";
import { v } from "../constants.ts";
import { EPS, fraction } from "../units.ts";
import { build as buildCase, CASE_PARAMS, frameOf, readCarcass, readCase, segmentShelves, segmentsOf, segmentWords, type BaySpec, type CarcassParams, type CaseParams, type DoorFill } from "./case-goods.ts";
import { an, boxesOf, boxOf, outside, said, shown } from "./geom.ts";

export const ID = "case.console@1";
/** Every setting a console takes, in the order the case builder reads them. */
export const PARAMS = CASE_PARAMS;

export function build(params: Record<string, unknown>, saved: readonly Override[] = []): Build {
  const c = buildCase(params, saved);
  return { parts: c.parts, notes: c.notes };
}

/**
 * The ends of each bay at its narrowest, front to back: between everything that stands at its two sides, and with `lined` the
 * liners and surround of what it holds too. An end bay on the room floor has no end stile at the front (case.bar@1): the one
 * at the back stands behind what the bay holds. x0 is past x1 where a moved part has closed the bay.
 */
export function openings(P: Pick<CaseParams, "bays" | "dividers">, parts: readonly Part[], lined = false): { x0: number; x1: number }[] {
  return P.bays.map((_, i) => {
    const at = (side: string | number, hand: string) => boxesOf(parts, new RegExp(`^((face\\.stile|${boxOf(parts, `face.stile.${side}`) ? "back\\.stile|" : ""}depth\\.rail|side\\.rail|sidepanel)\\.${side}|frame\\.leg\\.[FB]${side}|divider\\.${P.dividers.indexOf(Number(side)) + 1}`
      + `${lined ? `|appliance\\.${i + 1}\\.(liner|surround)\\.${hand}` : ""})(\\.|$)`));
    return { x0: Math.max(...at(i ? i + 1 : "L", "L").map((b) => b[1])), x1: Math.min(...at(i < P.bays.length - 1 ? i + 2 : "R", "R").map((b) => b[0])) };
  });
}

/** How far the top stands past the legs. One size reads 1" overhang; else each side is told. A side it is flush with by choice (at the ends, or at the wall) is told only when the sides differ. */
function overhang(C: CarcassParams, parts: readonly Part[]): string {
  const f = frameOf(C), [x0, x1, y0, y1] = boxOf(parts, "top.slab")!, legs = (at: string, past: (leg: Box) => number) => boxesOf(parts, new RegExp(`^frame\\.leg\\.${at}$`)).map(past);
  const sides: [string, number, number[]][] = [
    ["left", f.fx0, legs(".L", (b) => b[0] - x0)], ["right", C.W - f.fx1, legs(".R", (b) => x1 - b[1])],
    ["front", f.fy0, legs("F.", (b) => b[2] - y0)], ["back", C.D - f.fy1, legs("B.", (b) => y1 - b[3])], // CAD: a box's ends, by index
  ];
  const told = sides.map(([side, set, past]) => (!set && past.every((x) => Math.abs(x) < EPS) ? `flush ${side}` : said(past, (s) => `${s} ${side}`)));
  if (told.includes("as drawn")) return "overhang as drawn";
  const sizes = new Set(sides.flatMap(([, set, past]) => (set ? [said(past)] : [])));
  return sizes.size === 1 && sides.every(([side, set], k) => set || told[k] === `flush ${side}`) ? `${[...sizes][0]} overhang` : `overhang ${told.join(", ")}`;
}

/**
 * The customer's notes for the approval set (HANDOFF 4.5b), in the words and order of the shop's case-good approval
 * sets (Client E's coffee bar, 11/15/2026): the overall size, the top, the fronts, slides and handles, shelves, the sides
 * and back, the finish; then numbered confirms of what the customer chose. No gauges, cuts, brands or rule codes.
 * `held` names, by bay, what a bay holds that is not a door, drawers or open (the bar's "fridge", case.bar@1); such a bay is
 * not called open, and the template that holds it writes its own lines.
 * `parts`, the finished piece (build.ts hands them in, moved and drawn ones too), give every size but a thickness and a cut.
 */
export function customer(params: Record<string, unknown>, parts: readonly Part[] = build(params).parts, held: readonly (string | undefined)[] = []): CustomerNotes {
  const P = readCase(params);
  const C = readCarcass(P.carcass);
  const inch = (x: number) => `${fraction(x)}"`;
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const wood = stock(C.panel_wood), top = stock(C.top_wood);
  const species = wood.kind === "wood" ? woodWords(wood) : "wood"; // with its stain where the stain is part of the wood (Ebony-stained red oak)
  const thick = wood.kind === "wood" ? wood.t : 0.75;
  const topT = top.kind === "wood" ? top.t : 1.5;
  const stain = C.top_stain ? `, ${C.top_stain} stain` : "";
  const fill = (f: DoorFill) => (f === "mesh" ? "steel mesh panel" : f === "hrpo" ? "steel panel" : f === "glass" ? "glass panel" : f === "mirror" ? "mirror panel" : `${species} panel`);
  const sized = (role: RegExp) => { const [w, d, h] = outside(boxesOf(parts, role)); return `${inch(w)} W x ${inch(d)} D x ${inch(h)} H`; };
  const U = P.wall_unit, topWood = isButcherBlock(C.top_wood) ? top.label.toLowerCase() : `solid ${top.kind === "wood" ? top.species : "wood"}`;
  const size = sized(/./), caseSize = sized(/^(?!wall\.|hutch\.|drawn\.)/);
  let unit = "";
  if (U) {
    const nD = U.bays.filter((b) => b.door).length, nO = U.bays.length - nD, steel = U.bays.flatMap((b) => b.shelves).length, inTop = U.bays.flatMap((b) => b.wood_shelves).length;
    const sD = U.bays.filter((b) => b.shelves.length).length, sO = U.bays.filter((b) => b.wood_shelves.length).length; // how many doors and open bays have shelves
    const holds = [nD ? plural(nD, "mirror door", "mirror doors") : "", steel ? `${plural(steel, "steel shelf", "steel shelves")} behind ${nD === 1 ? "it" : sD < nD ? `${sD} of them` : "them"}` : "",
      inTop ? `${plural(inTop, `${topWood} shelf`, `${topWood} shelves`)} in ${sO < nO ? `${sO} of ` : ""}the ${nO === 1 ? "open bay" : `${nO} open bays`}` : nO ? plural(nO, "open bay", "open bays") : ""];
    unit = `Behind the ${caseSize} case, a wall unit ${sized(/^wall\.post\./)}${U.crown === "plain" ? ` with ${an(species)} crown` : ""}: ${holds.filter(Boolean).join(", ")}.`;
  } else if (P.hutch) {
    const [w, d] = outside(boxesOf(parts, /^hutch\.post\./)), n = P.hutch.shelves.length;
    unit = `On the ${caseSize} case, an open hutch ${inch(w)} W x ${inch(d)} D, its top ${said([boxOf(parts, "hutch.top")![5]], (s) => `${s} above the floor`)}${n ? `: ${plural(n, `${topWood} shelf`, `${topWood} shelves`)}` : ""}.`; // CAD: a box's ends, by index
  }

  const doors = P.bays.filter((b) => b.door), drawers = P.bays.filter((b) => b.drawers), open = P.bays.filter((b, i) => !b.door && !b.drawers && !held[i]);
  const nDoors = doors.reduce((n, b) => n + (b.door!.pair ? 2 : 1), 0); // a pair is two doors (R58)
  const nStack = drawers.reduce((n, b) => n + b.drawers!.faces.length, 0), nRow = P.drawer_row?.drawers ?? 0; // a drawer row across the top (Client A 7)
  const nDrawers = nStack + nRow;
  const nSteelFaces = drawers.filter((b) => b.drawers!.fill === "hrpo").reduce((n, b) => n + b.drawers!.faces.length, 0);
  // A door's boxes bottom to top: "a black walnut panel below a steel mesh panel".
  const doorWords = (b: BaySpec) => b.door!.boxes.map((x) => an(fill(x.fill))).join(" below ");
  const allSame = doors.every((b) => doorWords(b) === doorWords(doors[0]!));
  const bays = openings(P, parts), width = (b: BaySpec, words?: (size: string) => string, drawn?: string) => { const { x0, x1 } = bays[P.bays.indexOf(b)]!; return said([x1 - x0], words, drawn); };
  const between = open.length === 1 && P.bays.indexOf(open[0]!) > 0 && P.bays.indexOf(open[0]!) < P.bays.length - 1;
  const openBay = `open bay${between ? " between" : ""}`, openList = open.map((b) => width(b)).join(", ");
  const openWords = open.length === 1 ? an(width(open[0]!, (w) => `${w} ${openBay}`, `${openBay}, as drawn`)) : `${open.length} open bays (${openList})`;
  const fronts: string[] = [];
  if (doors.length) fronts.push(`${plural(nDoors, "door", "doors")}, ${allSame ? `${nDoors === 1 ? "" : "each "}${doorWords(doors[0]!)}` : `with ${(["wood", "mesh", "hrpo", "glass", "mirror"] as const).filter((k) => doors.some((b) => b.door!.boxes.some((x) => x.fill === k))).map((k) => fill(k).replace(/ panel$/, "")).join(" and ")} panels`}`);
  const rowWords = nRow && nStack ? `: ${nRow} across the top, ${nStack} in the ${drawers.length === 1 ? "middle bay" : "drawer bays"}` : "";
  if (nDrawers - nSteelFaces) fronts.push(`${plural(nDrawers - nSteelFaces, "drawer", "drawers")} with vertical ${inch(thick)} ${species} plank faces${nSteelFaces ? "" : rowWords}`);
  if (nSteelFaces) fronts.push(`${plural(nSteelFaces, "drawer", "drawers")} with steel panel faces`);
  // The top: a solid slab of the panel wood, the standard (Dave 2026-12-08), or butcher block by name.
  const topWords = isButcherBlock(C.top_wood) ? `${topWood} top` : `${topWood} slab top, straight edges eased ${fraction(v("TOP_EDGE_EASE"))}`;
  const spec = [`Overall ${size}.`, ...(unit ? [unit] : []), `${inch(topT)} ${topWords}, ${overhang(C, parts)}${stain}.`];
  if (fronts.length) fronts.forEach((f, i) => spec.push(`${f}${open.length && i === fronts.length - 1 ? `; ${openWords}` : ""}.`));
  else if (open.length) spec.push(`${cap(openWords)}.`);
  // How it stands: a hutch on its base (Client A 5), or a case that hangs on the wall (Client A's display).
  if (C.standing) spec.push("Stands on its base on four steel legs, pinned at the back and bolted at the front.");
  else if (C.hang) spec.push("Hangs on the wall.");
  else if (C.casters) spec.push("On four locking casters.");
  const handles = [...doors.map((b) => b.door!.handle), ...drawers.map((b) => b.drawers!.handle), ...(U?.bays ?? []).map((b) => b.door?.handle)].some((h) => h === "stainless");
  if (nDrawers) spec.push(`Soft-close full-extension slides${handles ? "; stainless bar handles" : ""}.`);
  else if (handles) spec.push("Stainless bar handles.");
  // One shelf a height in each compartment: bays with no divider between them share it (Dave 2026-12-10, Client A 4). Each is
  // told where it stands: the bays it reaches into, and its top above the floor. `set` is its height as given, by which a light
  // names it; `kept` is false once it has left the case or its place in it (under a stacked case's mid rail, or over it).
  const legs = boxesOf(parts, /^frame\.leg\./), under = boxOf(parts, "top.slab")![4], mid = P.stack?.mid ?? under; // CAD: a box's ends, by index
  const shelfAt = (key: string, set: number, lo: number, hi: number) => {
    const [x0, x1, y0, y1, , top] = boxOf(parts, `shelf.${key}`)!, over = bays.flatMap((b, i) => (x0 < b.x1 && x1 > b.x0 ? [i] : []));
    return { set, top, over, kept: over.length > 0 && top > lo && top <= hi && legs.some((b) => b[3] > y0) && legs.some((b) => b[2] < y1) }; // CAD: a box's ends, by index
  };
  const inside = segmentsOf(P).flatMap((seg, k) => segmentShelves(P, seg).map((h, j) => shelfAt(`${k + 1}.${j + 1}`, h, 0, mid))), shelves = inside.length;
  const shelfWord = P.shelf === "wood" ? `${species} shel` : "steel shel", shelfN = (n: number) => `${n} ${shelfWord}${n === 1 ? "f" : "ves"}`;
  const above = (P.stack?.shelves ?? []).map((h, j) => shelfAt(`open.${j + 1}`, h, mid, under));
  if (above.length) spec.push(`${shelves ? `${shelfN(shelves)} behind the doors; ` : ""}${above.length} open ${shelfWord}${above.length === 1 ? "f" : "ves"} above them.`.replace(/^./, (ch) => ch.toUpperCase()));
  else if (shelves) spec.push(`${shelfN(shelves)}.`);
  const cords = P.bays.filter((b) => b.cord_hole).length + (P.cord_holes?.length ?? 0), slots = P.slots ?? [];
  const slotWords = slots.length === 1 ? an(`${inch(slots[0]!.w)} x ${inch(slots[0]!.h)} cable slot`) : slots.length ? `${slots.length} cable slots` : "";
  const backCuts = [cords ? plural(cords, "cord hole", "cord holes") : "", slotWords].filter(Boolean).join(" and ");
  // A framed back (an island, Client B kitchen 8): the side panels' fill in a frame like the sides.
  const framedBack = P.side_panels === "hrpo" ? "steel panel back" : P.side_panels === "mesh" ? "steel mesh back" : `${species} plank back`;
  spec.push(`${P.side_panels === "hrpo" ? "Steel panel sides" : `${P.side_panels === "mesh" ? "Steel mesh" : cap(species) + " plank"} side panels`}; ${P.back === "open" ? "open back" : P.back === "framed" ? `${framedBack}, framed like the sides` : `steel back panel${backCuts ? ` with ${backCuts}` : ""}`}.`);
  // Lights, asked per job (R63; Client A 11): where the runs are, in plain words, and a confirm.
  const lit = P.lights;
  const anyShelf = P.shelves.length > 0 || P.bays.some((b) => b.shelves.length > 0) || (P.stack?.shelves.length ?? 0) > 0;
  const litTop = lit ? (lit.runs === "all" ? !P.drawer_row : lit.runs.includes("top")) : false;
  const litShelves = !lit ? [] : lit.runs === "all" ? null : lit.runs.filter((r): r is number => typeof r === "number");
  const tops = (list: typeof inside) => list.map((s) => s.top).sort((a, b) => a - b).map(inch);
  const litOnes = [...inside, ...above].filter((s) => litShelves?.some((h) => Math.abs(s.set - h) < 1e-4)); // CAD: tolerance
  const shelfLights = litShelves === null ? (anyShelf ? "every shelf" : "") : litOnes.length ? `the shel${litOnes.length === 1 ? "f" : "ves"} ${litOnes.every((s) => s.kept) ? `at ${[...new Set(tops(litOnes))].join(", ")}` : "as drawn"}` : "";
  const litWords = [litTop ? "the top" : "", shelfLights].filter(Boolean).join(" and ");
  if (lit) spec.push(`LED strip lights under ${litWords}, wired by our electrician; the switch hidden in the cabinet.`);
  spec.push(`Steel: ${FINISH_WORDS[C.finish]}. Wood: ${species}${stain}.`);

  const kind = (b: BaySpec, i: number) => held[i] ?? (b.door ? (b.door.pair ? "pair of doors" : "door") : b.drawers ? `${plural(b.drawers.faces.length, "drawer", "drawers")}` : "open");
  const confirm = [`Overall size (${size} shown).`];
  if (P.bays.length > 1) confirm.push(`Bays left to right ${shown(P.bays.map((b, i) => width(b, (w) => `${w} ${kind(b, i)}`, `${kind(b, i)} as drawn`)).join(", "))}${nRow ? `, under a row of ${plural(nRow, "drawer", "drawers")}` : ""}.`);
  if (open.length) confirm.push(`Open bay width${open.length === 1 ? "" : "s"} for your equipment ${shown(openList, " clear shown")}.`);
  const at = (list: typeof inside) => tops(list).join(", ");
  const place = (s: { over: number[] }) => segmentWords(s.over);
  if (![...inside, ...above].every((s) => s.kept)) confirm.push("Shelf heights (as drawn).");
  else if (shelves) {
    const where = P.shelves.length ? at(inside)
      : [...new Set(inside.sort((a, b) => a.over[0]! - b.over[0]!).map(place))].map((w) => `${w} at ${at(inside.filter((s) => place(s) === w))}`).join("; ");
    confirm.push(`Shelf heights (${where}${above.length ? ` behind the doors; ${at(above)} open above` : ""} shown).`);
  } else if (above.length) confirm.push(`Shelf heights (${at(above)} open above shown).`);
  if (P.cord_holes?.length || slots.length) confirm.push(`Cord holes${slots.length ? ` and the cable slot${slots.length === 1 ? "" : "s"}` : ""} where your equipment needs them (shown)?`);
  if (lit) confirm.push(`Lights under ${litWords}${litWords.endsWith("as drawn") ? "" : " (shown)"}, or none?`);
  confirm.push(`Finish: ${FINISH_WORDS[C.finish]}, or another colour?`);
  return { spec, confirm };
}
