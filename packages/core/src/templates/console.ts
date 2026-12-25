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
import { FINISH_WORDS, worldBox, type Part } from "../part.ts";
import { isButcherBlock, stock, woodWords } from "../stock.ts";
import { v } from "../constants.ts";
import { fraction } from "../units.ts";
import { build as buildCase, CASE_PARAMS, readCarcass, readCase, segmentShelves, segmentsOf, segmentWords, type BaySpec, type DoorFill } from "./case-goods.ts";

export const ID = "case.console@1";
/** Every setting a console takes, in the order the case builder reads them. */
export const PARAMS = CASE_PARAMS;

export function build(params: Record<string, unknown>, saved: readonly Override[] = []): Build {
  const c = buildCase(params, saved);
  return { parts: c.parts, notes: c.notes };
}

/**
 * The customer's notes for the approval set (HANDOFF 4.5b), in the words and order of the shop's case-good approval
 * sets (Client E's coffee bar, 11/15/2026): the overall size, the top, the fronts, slides and handles, shelves, the sides
 * and back, the finish; then numbered confirms of what the customer chose. No gauges, cuts, brands or rule codes.
 * `held` names, by bay, what a bay holds that is not a door, drawers or open (the bar's "fridge", case.bar@1); such a bay is
 * not called open, and the template that holds it writes its own lines.
 * `parts`, the finished piece (build.ts hands them in, moved and drawn ones too), give the overall size, the case's own and its
 * wall unit's or hutch's, as the drawing gives them.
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
  const sized = ([w, d, h]: [number, number, number]) => `${inch(w)} W x ${inch(d)} D x ${inch(h)} H`;
  const U = P.wall_unit, topWood = isButcherBlock(C.top_wood) ? top.label.toLowerCase() : `solid ${top.kind === "wood" ? top.species : "wood"}`;
  /** Outside to outside of the parts with these roles, the height off the floor. */
  const outside = (role: RegExp): [number, number, number] => {
    const bs = parts.flatMap((p) => (p.shape !== "item" && role.test(p.role) ? [worldBox(p)] : []));
    const lo = (k: number) => Math.min(...bs.map((b) => b[k]!)), hi = (k: number) => Math.max(...bs.map((b) => b[k]!));
    return [hi(1) - lo(0), hi(3) - lo(2), hi(5)]; // CAD: a box's ends, by index
  };
  const size = sized(outside(/./)), caseSize = sized(outside(/^(?!wall\.|hutch\.|drawn\.)/));
  let unit = "";
  if (U) {
    const nD = U.bays.filter((b) => b.door).length, nO = U.bays.length - nD, steel = U.bays.flatMap((b) => b.shelves).length, inTop = U.bays.flatMap((b) => b.wood_shelves).length;
    const sD = U.bays.filter((b) => b.shelves.length).length, sO = U.bays.filter((b) => b.wood_shelves.length).length; // how many doors and open bays have shelves
    const holds = [nD ? plural(nD, "mirror door", "mirror doors") : "", steel ? `${plural(steel, "steel shelf", "steel shelves")} behind ${nD === 1 ? "it" : sD < nD ? `${sD} of them` : "them"}` : "",
      inTop ? `${plural(inTop, `${topWood} shelf`, `${topWood} shelves`)} in ${sO < nO ? `${sO} of ` : ""}the ${nO === 1 ? "open bay" : `${nO} open bays`}` : nO ? plural(nO, "open bay", "open bays") : ""];
    unit = `Behind the ${caseSize} case, a wall unit ${sized(outside(/^wall\.post\./))}${U.crown === "plain" ? ` with a ${species} crown` : ""}: ${holds.filter(Boolean).join(", ")}.`;
  } else if (P.hutch) {
    const [w, d] = outside(/^hutch\.post\./), n = P.hutch.shelves.length;
    unit = `On the ${caseSize} case, an open hutch ${inch(w)} W x ${inch(d)} D, its top ${inch(outside(/^hutch\./)[2])} above the floor${n ? `: ${plural(n, `${topWood} shelf`, `${topWood} shelves`)}` : ""}.`;
  }

  const doors = P.bays.filter((b) => b.door), drawers = P.bays.filter((b) => b.drawers), open = P.bays.filter((b, i) => !b.door && !b.drawers && !held[i]);
  const nDoors = doors.reduce((n, b) => n + (b.door!.pair ? 2 : 1), 0); // a pair is two doors (R58)
  const nStack = drawers.reduce((n, b) => n + b.drawers!.faces.length, 0), nRow = P.drawer_row?.drawers ?? 0; // a drawer row across the top (Client A 7)
  const nDrawers = nStack + nRow;
  const nSteelFaces = drawers.filter((b) => b.drawers!.fill === "hrpo").reduce((n, b) => n + b.drawers!.faces.length, 0);
  // A door's boxes bottom to top: "a black walnut panel below a steel mesh panel".
  const doorWords = (b: BaySpec) => b.door!.boxes.map((x) => `${/^[aeiou]/i.test(fill(x.fill)) ? "an" : "a"} ${fill(x.fill)}`).join(" below ");
  const allSame = doors.every((b) => doorWords(b) === doorWords(doors[0]!));
  const between = open.length === 1 && P.bays.indexOf(open[0]!) > 0 && P.bays.indexOf(open[0]!) < P.bays.length - 1;
  const openWords = open.length === 1 ? `an ${inch(open[0]!.w)} open bay${between ? " between" : ""}` : `${open.length} open bays (${open.map((b) => inch(b.w)).join(", ")})`;
  const fronts: string[] = [];
  if (doors.length) fronts.push(`${plural(nDoors, "door", "doors")}, ${allSame ? `${nDoors === 1 ? "" : "each "}${doorWords(doors[0]!)}` : `with ${(["wood", "mesh", "hrpo", "glass", "mirror"] as const).filter((k) => doors.some((b) => b.door!.boxes.some((x) => x.fill === k))).map((k) => fill(k).replace(/ panel$/, "")).join(" and ")} panels`}`);
  const rowWords = nRow && nStack ? `: ${nRow} across the top, ${nStack} in the ${drawers.length === 1 ? "middle bay" : "drawer bays"}` : "";
  if (nDrawers - nSteelFaces) fronts.push(`${plural(nDrawers - nSteelFaces, "drawer", "drawers")} with vertical ${inch(thick)} ${species} plank faces${nSteelFaces ? "" : rowWords}`);
  if (nSteelFaces) fronts.push(`${plural(nSteelFaces, "drawer", "drawers")} with steel panel faces`);
  // The top: a solid slab of the panel wood, the standard (Dave 2026-12-08), or butcher block by name.
  const topWords = isButcherBlock(C.top_wood) ? `${topWood} top` : `${topWood} slab top, straight edges eased ${fraction(v("TOP_EDGE_EASE"))}`;
  const spec = [`Overall ${size}.`, ...(unit ? [unit] : []), `${inch(topT)} ${topWords}, 1" overhang${stain}.`];
  if (fronts.length) fronts.forEach((f, i) => spec.push(`${f}${open.length && i === fronts.length - 1 ? `; ${openWords}` : ""}.`));
  else if (open.length) spec.push(`${cap(openWords)}.`);
  // How it stands: a hutch on its base (Client A 5), or a case that hangs on the wall (Client A's display).
  if (C.standing) spec.push("Stands on its base on four steel legs, pinned at the back and bolted at the front.");
  else if (C.hang) spec.push("Hangs on the wall.");
  else if (C.casters) spec.push("On four locking casters.");
  const handles = [...doors.map((b) => b.door!.handle), ...drawers.map((b) => b.drawers!.handle), ...(U?.bays ?? []).map((b) => b.door?.handle)].some((h) => h === "stainless");
  if (nDrawers) spec.push(`Soft-close full-extension slides${handles ? "; stainless bar handles" : ""}.`);
  else if (handles) spec.push("Stainless bar handles.");
  // One shelf a height in each compartment: bays with no divider between them share it (Dave 2026-12-10, Client A 4).
  const compartments = segmentsOf(P).filter((seg) => segmentShelves(P, seg).length);
  const shelves = compartments.reduce((n, seg) => n + segmentShelves(P, seg).length, 0);
  const shelfWord = P.shelf === "wood" ? `${species} shel` : "steel shel", shelfN = (n: number) => `${n} ${shelfWord}${n === 1 ? "f" : "ves"}`;
  const above = P.stack?.shelves ?? [];
  if (above.length) spec.push(`${shelves ? `${shelfN(shelves)} behind the doors; ` : ""}${above.length} open ${shelfWord}${above.length === 1 ? "f" : "ves"} above them.`.replace(/^./, (ch) => ch.toUpperCase()));
  else if (shelves) spec.push(`${shelfN(shelves)}.`);
  const cords = P.bays.filter((b) => b.cord_hole).length + (P.cord_holes?.length ?? 0), slots = P.slots ?? [];
  const slotWords = slots.length === 1 ? `a ${inch(slots[0]!.w)} x ${inch(slots[0]!.h)} cable slot` : slots.length ? `${slots.length} cable slots` : "";
  const backCuts = [cords ? plural(cords, "cord hole", "cord holes") : "", slotWords].filter(Boolean).join(" and ");
  // A framed back (an island, Client B kitchen 8): the side panels' fill in a frame like the sides.
  const framedBack = P.side_panels === "hrpo" ? "steel panel back" : P.side_panels === "mesh" ? "steel mesh back" : `${species} plank back`;
  spec.push(`${P.side_panels === "hrpo" ? "Steel panel sides" : `${P.side_panels === "mesh" ? "Steel mesh" : cap(species) + " plank"} side panels`}; ${P.back === "open" ? "open back" : P.back === "framed" ? `${framedBack}, framed like the sides` : `steel back panel${backCuts ? ` with ${backCuts}` : ""}`}.`);
  // Lights, asked per job (R63; Client A 11): where the runs are, in plain words, and a confirm.
  const lit = P.lights;
  const anyShelf = P.shelves.length > 0 || P.bays.some((b) => b.shelves.length > 0) || (P.stack?.shelves.length ?? 0) > 0;
  const litTop = lit ? (lit.runs === "all" ? !P.drawer_row : lit.runs.includes("top")) : false;
  const litShelves = !lit ? [] : lit.runs === "all" ? null : lit.runs.filter((r): r is number => typeof r === "number");
  const shelfLights = litShelves === null ? (anyShelf ? "every shelf" : "") : litShelves.length ? `the shel${litShelves.length === 1 ? "f" : "ves"} at ${litShelves.map(inch).join(", ")}` : "";
  const litWords = [litTop ? "the top" : "", shelfLights].filter(Boolean).join(" and ");
  if (lit) spec.push(`LED strip lights under ${litWords}, wired by our electrician; the switch hidden in the cabinet.`);
  spec.push(`Steel: ${FINISH_WORDS[C.finish]}. Wood: ${species}${stain}.`);

  const kind = (b: BaySpec, i: number) => held[i] ?? (b.door ? (b.door.pair ? "pair of doors" : "door") : b.drawers ? `${plural(b.drawers.faces.length, "drawer", "drawers")}` : "open");
  const confirm = [`Overall size (${size} shown).`];
  if (P.bays.length > 1) confirm.push(`Bays left to right (${P.bays.map((b, i) => `${inch(b.w)} ${kind(b, i)}`).join(", ")} shown)${nRow ? `, under a row of ${plural(nRow, "drawer", "drawers")}` : ""}.`);
  if (open.length) confirm.push(`Open bay width${open.length === 1 ? "" : "s"} for your equipment (${open.map((b) => inch(b.w)).join(", ")} clear shown).`);
  const at = (zs: readonly number[]) => zs.map(inch).join(", ");
  if (shelves) {
    const where = P.shelves.length ? at(P.shelves) : compartments.map((seg) => `${segmentWords(seg)} at ${at(segmentShelves(P, seg))}`).join("; ");
    confirm.push(`Shelf heights (${where}${above.length ? ` behind the doors; ${at(above)} open above` : ""} shown).`);
  } else if (above.length) confirm.push(`Shelf heights (${at(above)} open above shown).`);
  if (P.cord_holes?.length || slots.length) confirm.push(`Cord holes${slots.length ? ` and the cable slot${slots.length === 1 ? "" : "s"}` : ""} where your equipment needs them (shown)?`);
  if (lit) confirm.push(`Lights under ${litWords} (shown), or none?`);
  confirm.push(`Finish: ${FINISH_WORDS[C.finish]}, or another colour?`);
  return { spec, confirm };
}
