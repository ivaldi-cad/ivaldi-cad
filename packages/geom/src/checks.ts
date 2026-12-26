// Rule checks on every build (HANDOFF 4.3). Each reports PASS, FAIL, SKIP or
// N/A with the number it measured and the number it expected, named by its
// R-number. SKIP means a check that should run could not: it fails a release.
// N/A means the piece has nothing the rule is about (a bed has no wood top for
// R31), and says why.
//
// Under another shop's rules (step AI3) a check that is no rule of theirs, or is turned off, is N/A, and one whose number
// they have not given yet is SKIP. Both start "not covered:" and say whose rule it is, so neither reads as a pass.
//
// Not here yet, by design: laser cuttability (needs Kyle's minimum hole and
// hole-to-edge per gauge; Phase 3 with the laser files) and R78 (drawings,
// Phase 3). The interior of chunk 5d (R42 floor, dividers and shelves, R57
// backer), the drawers of chunk 5c (R9 faces, R16 slide plates, R53 boxes, R37,
// R38 drawer handles, the strap under each box) and R68 door swing and drawer
// travel (chunk 5e, travel.ts) are real. The shelf ledgers are SKIP while they
// are "to come" (Dave, 2026-12-08).
// The carcass rules of chunk 5a (R6, the back frame recess, R17, R31, the R32
// toe) and the fronts and sides of chunk 5b (R8, R9, R10, R58, R52, R3, R59,
// R13, R38, R12, R34, R36 strap edges, R48a boards, mesh diamonds tall) are real.
// A wall panel (wall.*) has its own two (the angle frame 1 behind the face, the
// keyhole plates 16 o.c. with their pads); the carcass rules are N/A on it.
import { bendClearanceNotes } from "@gerarden-cad/core/flange-part";
import { cutCode, toWorld, worldBox, type Box, type ItemBody, type ItemPart, type Part, type PanelPart, type SheetPart, type Vec3 } from "@gerarden-cad/core/part";
import { stepWords } from "@gerarden-cad/core/words/steps";
import { decimal, feet, fraction as fmtInches, IN_PER_FT } from "@gerarden-cad/core/units";
import type { StepInfo } from "@gerarden-cad/core/steps";
import { SLIDE_BLANKS } from "@gerarden-cad/core/constants";
import { activeRules } from "@gerarden-cad/core/rules/active";
import { GERARDEN, type GerardenKey } from "@gerarden-cad/core/rules/gerarden";
import { Waiting, type RuleSet } from "@gerarden-cad/core/rules/load";
import { CHECK_IDS } from "@gerarden-cad/core/rules/schema";
import { asSize } from "@gerarden-cad/core/rules/words";
import { ruleName } from "@gerarden-cad/core/words/sizes-checks";
import { templateKind } from "@gerarden-cad/core/kind";
import { solidsNotChecked, solidsNotCheckedNamed, solidsWith, type SolidPart } from "@gerarden-cad/core/solids";
import { stickLength, stock } from "@gerarden-cad/core/stock";
import { analyse, OVERLAP_IN3, PENETRATION_IN, standing } from "./interference.ts";
import { isSolid, type Solid } from "./shape.ts";
import { aboutZ, travel, type Mover } from "./travel.ts";

export type State = "PASS" | "FAIL" | "SKIP" | "N/A";
export interface Check { rule: string; name: string; state: State; measured: string; expected: string; parts?: string[] }
/** The same row, with the ids of the parts it is about: parts is for a person, and can say more than a name, or less. */
export interface AboutCheck extends Check { about?: string[] }
/** What the checks are told about the piece: core's intentOf(design) gives it, the same for every caller. expects: role prefixes of parts the design must have (M13). */
/** choices: the client's choices that leave a house rule (Intent in core: "top_flush_ends", "no_toe", "on_floor:<bay>", "enclosure:<bay>"). */
/** kitchen: a kitchen base or upper, whose door handles sit near the door's top or bottom (R38; Dave 2026-12-10). */
export interface Subject { template: string; wallHung?: boolean; expects?: string[]; choices?: string[]; kitchen?: "base" | "upper" }

const n3 = (x: number) => x.toFixed(3);
/** The numbers asked for since the last row that the shop has not given yet: that row is no answer. */
let missing = new Set<string>();
/** Which parts each text of a row is about, by their ids, since the run began. */
let told = new Map<string, string[]>();
type Named = { id: string; name: string } | { name: string; made: Solid[] };
const idsOf = (p: Named | { id: string }) => ("id" in p ? [p.id] : p.made.map((t) => t.id));
/** A text of a row that is more than a part's bare name, kept with the parts it is about. */
function tell(about: readonly (Named | { id: string })[], text: string): string {
  told.set(text, [...(told.get(text) ?? []), ...about.flatMap(idsOf)]);
  return text;
}
/** The same for a text with the parts themselves in it: each is written as its name. */
function say(text: TemplateStringsArray, ...put: (string | number | Named)[]): string {
  return tell(put.filter((x) => typeof x === "object"), String.raw({ raw: text }, ...put.map((x) => (typeof x === "object" ? x.name : x))));
}
/** Something worked out from the rules that are on, or undefined, noted as missing, when a number it needs is waiting. */
function ask<T>(make: () => T): T | undefined {
  try { return make(); } catch (e) { if (!(e instanceof Waiting)) throw e; missing.add(e.key); return undefined; }
}
/** A shop number. One that is waiting is noted, and the built-in one stands in only so the row can be made and then marked not covered. */
const v = (k: GerardenKey): number => ask(() => activeRules().num(k)) ?? GERARDEN.num(k);
/** The rows made since the last call, marked not covered when a number they were made with is waiting. */
function judged(rows: Check[]): Check[] {
  const keys = [...missing];
  missing = new Set();
  return keys.length ? rows.map((c) => ({ rule: c.rule, name: c.name, state: "SKIP", measured: `${NOT_COVERED} ${activeRules().name} has not given ${keys.join(", ")} yet`, expected: "" })) : rows;
}
const NOT_COVERED = "not covered:";
/** One answer in three words for every row: what is not covered says why in measured, and only SKIP holds up a release. */
export const verdict = (c: Check): "pass" | "fail" | "not covered" => c.state === "PASS" ? "pass" : c.state === "FAIL" ? "fail" : "not covered";

const isBed = (p: Subject) => templateKind(p.template) === "bed";
const isWall = (p: Subject) => templateKind(p.template) === "wall";
const isTable = (p: Subject) => templateKind(p.template) === "table";
/** A coffee, end or sofa table on legs (table.leg@1, DECISIONS 2026-12-11): a top on a frame on legs, gussets, a lower level. */
const isLegTable = (p: Subject) => p.template.startsWith("table.leg@");
/** A piece with none of the case-goods parts (doors, drawers, carcass): what it is, for the N/A words. */
const notCase = (p: Subject) => (isBed(p) ? "bed" : isTable(p) ? "table" : null);
const seg = (role: string) => role.split(".");
const SLIDE_PLATE = "slide plate 1/8x1-5/8";

/** solids: the design's modelled solids with what the solid modeller found of each, which has to be asked first (server solidsLeftOut). */
export function runChecks(parts: Part[], piece: Subject, solids?: readonly SolidPart[]): Check[] {
  return checksAbout(parts, piece, solids).map(({ about, ...c }) => c); // what the command, the connector and the job record write out
}
/** The same rows for the screen, each with the parts it is about. */
export function checksAbout(parts: Part[], piece: Subject, solids: readonly SolidPart[] = solidsWith(parts)): AboutCheck[] {
  missing = new Set(); told = new Map(); // a check that stopped part way leaves nothing for this one
  const made = templateKind(piece.template) === "blank" ? scratchChecks(parts, piece, solids) : pieceChecks(parts, piece, solids);
  const every = [...parts, ...solids], bare = (text: string) => every.filter((p) => p.name === text || p.id === text).map((p) => p.id);
  const rows = made.map((c): AboutCheck => (c.parts?.length ? { ...c, about: [...new Set(c.parts.flatMap((text) => [...(told.get(text) ?? []), ...bare(text)]))] } : c));
  const set = activeRules();
  return set === GERARDEN ? rows : rows.map((c) => asShopSays(c, set, piece));
}

/** Which check a row is. The rows are written with the built-in code and name; a leg table's top and gussets are checks of their own. */
export function checkOf(c: Check, piece: Subject): string | undefined {
  const id = CHECK_BY_NAME.get(`${c.rule} ${c.name}`);
  return isLegTable(piece) ? { "top.overhang": "legtable.overhang", "top.gussets": "legtable.gussets" }[id ?? ""] ?? id : id;
}
const CHECK_BY_NAME: ReadonlyMap<string, string> = new Map([["R43 Panel = angle OD - 5/8", "panel.fit"], // the short name it has with no framed panel
  ...CHECK_IDS.filter((id) => !id.startsWith("legtable.o") && id !== "legtable.gussets").map((id): [string, string] => { const r = GERARDEN.rule(id)!; return [`${r.code} ${r.name}`, id]; })]);

/** A row under another shop's rules: their code and name for it, or why it is not covered. */
function asShopSays(c: Check, set: RuleSet, piece: Subject): Check {
  const id = checkOf(c, piece);
  if (!id) return c; // the solid modeller's own check, which is no shop's rule
  const r = set.rule(id);
  if (!r) return { rule: id, name: c.name, state: "N/A", measured: `${NOT_COVERED} this is not one of ${set.name}'s rules`, expected: "" };
  const name = ruleName(r, set);
  if (!r.on) return { rule: r.code, name, state: "N/A", measured: `${NOT_COVERED} ${set.name} has this rule turned off`, expected: "" };
  return { ...c, rule: r.code, name, ...(c.state === "SKIP" || c.state === "N/A" ? { expected: "" } : {}) }; // nothing was measured, so no number to expect
}

/**
 * A design from scratch (blank@1, END-RESULT B7): every part drawn, no furniture template. The general rules run as on
 * any piece (Z up, nothing floats, nothing runs into anything, names carry sizes, the laser can cut it). A furniture rule
 * with nothing of its kind to check (legs, a face frame, a top's overhang, gussets) does not apply, and says so instead of
 * skipping; R67 (sheet parts 1/2 off the floor) is about sheets inside floor-standing furniture, not a part on its own.
 * With nothing drawn yet there is nothing to check (Claude's call, DECISIONS 2026-12-12).
 * Only the furniture rules named in SCRATCH_NA turn N/A, each one a case's legs, face frame, back frame or top that a design
 * from scratch has none of; any other check that could not run stays SKIP and fails a release, as on any piece (QA CODE-09).
 */
function scratchChecks(parts: Part[], piece: Subject, modelled: readonly SolidPart[]): Check[] {
  if (!parts.some(isSolid) && !modelled.some((s) => s.box)) return [{ rule: "R83", name: "Z up, base at Z = 0", state: "N/A", measured: modelled.length ? "no solid is measured yet" : "nothing is drawn yet", expected: "base at z 0.000" }];
  const why = "drawn from scratch: there is no furniture of this kind to check";
  return pieceChecks(parts, piece, modelled).map((c) => c.rule === "R67" ? { ...c, state: "N/A", measured: "drawn from scratch: a part on its own, not a sheet inside floor-standing furniture", expected: "" }
    : c.state === "SKIP" && !c.measured.startsWith(NOT_COVERED) && SCRATCH_NA.has(`${c.rule} ${c.name}`) ? { ...c, state: "N/A", measured: why, expected: "" } : c);
}
/** The furniture rules a design from scratch has nothing to check for, by rule and name: a case's legs, face frame, back frame and top. */
const SCRATCH_NA: ReadonlySet<string> = new Set(["R32 Legs to the floor", "R6 Face frame recessed 1 behind the legs", "CG 1 Back frame recessed 1 in from the back legs",
  "R32 Toe 2: bottom face-frame rail 2 off the floor", "R31 Top overhang 1 each side", "R17 Top gussets"]);

function pieceChecks(parts: Part[], piece: Subject, modelled: readonly SolidPart[]): Check[] {
  const solids = parts.filter(isSolid);
  const out: Check[] = [];
  const add = (...cs: Check[]) => out.push(...judged(cs));

  // R83: Z up, base at Z = 0.
  // A piece standing on bought feet (the conference table's threaded hex feet) has its floor where the feet are; so has a case on
  // casters (R56), where the casters are.
  const footBodies = parts.flatMap((p) => (p.shape === "item" ? (p.bodies ?? []).filter((b) => b.what === "foot") : []));
  const casterBodies = parts.flatMap((p) => (p.shape === "item" ? (p.bodies ?? []).filter((b) => b.what === "caster").map((b) => ({ item: p, b })) : []));
  const boxes = [...solids.map((p) => worldBox(p)), ...footBodies.map((b) => b.box), ...casterBodies.map((c) => c.b.box), ...modelled.flatMap((s) => (s.box ? [s.box] : []))];
  const base = Math.min(...boxes.map((b) => b[4]));
  const size = [0, 2, 4].map((i) => Math.max(...boxes.map((b) => b[i + 1]!)) - Math.min(...boxes.map((b) => b[i]!)));
  add({ rule: "R83", name: "Z up, base at Z = 0", state: Math.abs(base) < 0.0005 ? "PASS" : "FAIL",
    measured: `base at z ${n3(base)}; overall ${size.map((x) => fmtInches(x)).join(" x ")} (X x Y x Z)`, expected: "base at z 0.000" });

  // R32: legs run to the floor.
  // A hutch's posts stand on the top, not the floor: they are not legs (R42a, Client E coffee bar v1).
  // A hung case's legs stand on welded 1/8 end caps (roles frame.leg.XX.cap; R32, Dave 2026-12-11): a cap is not a leg.
  const legCaps = solids.filter((p) => seg(p.role)[1] === "leg" && seg(p.role)[3] === "cap");
  const legs = solids.filter((p) => ["leg", "post"].includes(seg(p.role)[1] ?? "") && seg(p.role)[0] !== "hutch" && seg(p.role)[3] !== "cap");
  if (legs.length === 0 && footBodies.length) {
    const off = footBodies.filter((b) => Math.abs(b.box[4]) > 0.0005);
    add({ rule: "R32", name: "Legs to the floor", state: off.length ? "FAIL" : "PASS",
      measured: `${footBodies.length - off.length} of ${footBodies.length} feet at z 0 (bought feet under the pedestals)`, expected: "every foot at z 0.000", parts: off.map((b) => tell(parts.filter((p) => p.shape === "item" && p.bodies?.includes(b)), b.name)) });
  } else if (legs.length === 0 && isWall(piece)) add({ rule: "R32", name: "Legs to the floor", state: "N/A", measured: "a wall panel hangs on the wall; it has no legs", expected: "" });
  else if (legs.length === 0) add({ rule: "R32", name: "Legs to the floor", state: "SKIP", measured: "no part with the role leg or post", expected: "every leg at z 0" });
  else {
    const capUnder = (p: Solid) => { const b = worldBox(p); return legCaps.find((c) => { const q = worldBox(c); return Math.abs(q[4]) <= 0.0005 && Math.abs(q[5] - b[4]) <= 0.0005 && q[0] <= b[0] + 0.0005 && q[1] >= b[1] - 0.0005 && q[2] <= b[2] + 0.0005 && q[3] >= b[3] - 0.0005; }); };
    // On casters (R56, Client B kitchen 9): a leg on its caster plate, a caster under the plate down to the floor.
    const onCasters = (piece.choices ?? []).includes("casters") || casterBodies.length > 0;
    const casterUnder = (p: Solid) => { const pl = casterPlateUnder(p, solids); return pl && casterBodyUnder(pl, casterBodies) && Math.abs(casterBodyUnder(pl, casterBodies)!.b.box[4]) <= 0.0005 ? pl : undefined; };
    const off = legs.filter((p) => Math.abs(worldBox(p)[4]) > 0.0005 && !capUnder(p) && !casterUnder(p));
    const onCap = legs.filter((p) => Math.abs(worldBox(p)[4]) > 0.0005 && capUnder(p)).length;
    const onCaster = legs.filter((p) => Math.abs(worldBox(p)[4]) > 0.0005 && casterUnder(p)).length;
    add({ rule: "R32", name: "Legs to the floor", state: off.length ? "FAIL" : "PASS",
      measured: onCasters ? `${legs.length - off.length} of ${legs.length} legs reach the floor, ${onCaster} on a ${asSize(v("CASTER_PLATE_T"))} caster plate on a caster (R56)`
        : legCaps.length || onCap ? `${legs.length - off.length} of ${legs.length} legs reach the floor, ${onCap} on a welded ${(piece.choices ?? []).includes("standing") ? "bottom plate (it stands on a base, Client A 5)" : "end cap (it hangs, R32)"}`
        : `${legs.length - off.length} of ${legs.length} legs at z 0; lowest point off the floor ${n3(Math.max(...legs.map((p) => Math.abs(worldBox(p)[4]))))}`,
      expected: onCasters ? `every leg on a ${asSize(v("CASTER_PLATE_T"))} caster plate with a caster under it to the floor (R56; no toe on casters, Client B kitchen 9)`
        : "every leg at z 0.000, or on a 1/8 end cap welded on its bottom at z 0 where the case hangs (R32, Dave 2026-12-11)",
      parts: off.map((p) => onCasters ? say`${p}: ${n3(worldBox(p)[4])} off the floor with no caster under it` : legCaps.length ? say`${p}: ${n3(worldBox(p)[4])} off the floor with no end cap under it` : p.name) });
    // R56 (team): "Casters: locking on all four, plate mount, on 1/4" steel mount plates (R57)". On a piece with casters only.
    if (onCasters) add(casterCheck(legs, solids, casterBodies));
  }

  // R50: every part named with its size and its length (to the long point on a mitre).
  const unnamed: string[] = [];
  for (const p of parts) {
    if (!p.name.trim()) { unnamed.push(p.id); continue; }
    if (!isSolid(p)) continue;
    const nums = (p.name.match(/\d+(\.\d+)?(-\d+\/\d+)?/g) ?? []).map((t) => {
      const [w, f] = t.split("-");
      const [a, b] = (f ?? "0/1").split("/").map(Number);
      return Number(w) + a! / b!;
    });
    const has = (x: number) => nums.some((m) => Math.abs(m - x) < 1 / 32);
    const sizes = p.shape === "linear" || p.shape === "board" ? [p.length] : [p.w, p.h];
    if (!sizes.every(has)) unnamed.push(p.name);
    if (p.shape === "linear" && cutCode(p) !== "90/90" && !/LP|miter/i.test(p.name)) unnamed.push(p.name);
  }
  const roles = new Set(parts.map((p) => p.role));
  add({ rule: "R50", name: "Every part named with its size and length", state: unnamed.length || roles.size !== parts.length ? "FAIL" : "PASS",
    measured: `${parts.length - unnamed.length} of ${parts.length} parts; ${roles.size} distinct roles`,
    expected: `${parts.length} of ${parts.length}; one role per part`, parts: unnamed });

  // R82: every part carries a material and a finish.
  const bare = parts.filter((p) => !p.stock || !p.finish);
  add({ rule: "R82", name: "Every part has a material and finish", state: bare.length ? "FAIL" : "PASS",
    measured: `${parts.length - bare.length} of ${parts.length}`, expected: `${parts.length} of ${parts.length}`, parts: bare.map((p) => p.name) });

  // R16: nothing longer than its stock; cut lengths read to 1/16. A slide plate is cut from the Blum mount blank of the slide it
  // carries (R16 table; QA 2026-12-09, M15), found by its drawer's slides (drawer.<k>.plate.* beside drawer.<k>.slides).
  const long: string[] = [], blanks = ask(() => ({ ...SLIDE_BLANKS })) ?? {};
  let worst = 0, worstName = "";
  for (const p of solids) {
    if (p.shape !== "linear" && p.shape !== "board") continue;
    const s = stock(p.stock);
    if (s.id === SLIDE_PLATE) {
      const slide = parts.find((q) => q.shape === "item" && q.role === `drawer.${seg(p.role)[1]}.slides`);
      const size = slide ? Number(slide.stock.replace(/^slide /, "")) : NaN;
      const blank = blanks[size];
      if (blank === undefined) long.push(say`${p} (no Blum slide beside it, so no blank to cut it from)`);
      else if (p.length > blank + 1e-9) long.push(say`${p} (${fmtInches(p.length)} > ${fmtInches(blank)}, its ${size}in Blum mount blank)`);
    } else {
      const max = ask(() => stickLength(s)) ?? Infinity;
      if (p.length > max) long.push(say`${p} (${fmtInches(p.length)} > ${fmtInches(max)})`);
    }
    const r = Math.abs(p.length - Math.round(p.length * 16) / 16);
    if (r > worst) { worst = r; worstName = `${p.name} cut at ${fmtInches(p.length)}`; }
  }
  add({ rule: "R16", name: "No part longer than its stock", state: long.length ? "FAIL" : "PASS",
    measured: long.length ? long.join("; ") : "all within their stock", expected: `steel within ${fmtInches(v("STICK_LENGTH"))} (${feet(v("STICK_LENGTH"))} ft), channel within its 20 ft stick, straps within their ${fmtInches(v("STRAP_BLANK"))} blank, slide plates within their Blum mount blank (${Object.values(blanks).map(fmtInches).join(", ").replace(/, (?=[^,]*$)/, " or ")})`, parts: long });
  // Reported, not judged: rounding to 1/16 moves a length at most 1/32, so the
  // number shows how far the cut list is from the model (a question for Dave).
  add({ rule: "R64", name: "Cut list lengths to 1/16 (rounding from the model)", state: worst <= 1 / 32 + 1e-9 ? "PASS" : "FAIL",
    measured: worst ? `largest rounding ${worst.toFixed(4)} (${worstName})` : "every length a whole 1/16",
    expected: "under 1/32 between the model and the cut list" });

  // R67: sheet parts 1/2 off the floor, except on wall-hung pieces.
  // A leg's end cap or bottom plate is the leg's foot, not a sheet inside the cabinet (R32): R67 is not about it.
  const sheets = solids.filter((p) => p.shape === "sheet" && !(seg(p.role)[1] === "leg" && seg(p.role)[3] === "cap"));
  if (piece.wallHung) add({ rule: "R67", name: "Sheet parts 1/2 off the floor", state: "N/A", measured: "wall-hung piece", expected: "applies to floor-standing pieces" });
  else if (!sheets.length) add({ rule: "R67", name: "Sheet parts 1/2 off the floor", state: "N/A", measured: "no sheet parts", expected: "every sheet 0.500 up" });
  else {
    const low = Math.min(...sheets.map((p) => worldBox(p)[4]));
    const bad = sheets.filter((p) => worldBox(p)[4] < v("SHEET_OFF_FLOOR") - 0.0005);
    add({ rule: "R67", name: "Sheet parts 1/2 off the floor", state: bad.length ? "FAIL" : "PASS",
      measured: `lowest sheet at z ${n3(low)}`, expected: `${n3(v("SHEET_OFF_FLOOR"))} or more`, parts: bad.map((p) => p.name) });
  }

  // R48 and R20: every wood part has its grain; bed panels diagonal or chevron, mirrored left and right.
  const panels = solids.filter((p): p is PanelPart => p.shape === "panel");
  if (panels.length) {
    // Beds: diagonal or chevron (R48, R20). Case goods: tops along their length, every other panel vertical (R48, R48a), never chevron (R20).
    // A hutch's shelves and top are boards like the case's top (R42a): grain along their length; so are a wall unit's crown boards
    // and its open cubbies' shelves (Client E master vanity wall v2, as drawn).
    // A case's wood shelves and plank floor (the client's choice, R42) are boards too (Client A's display and tower).
    const isTop = (p: PanelPart) => ["top", "hutch", "shelf", "floor"].includes(seg(p.role)[0]!) || (seg(p.role)[0] === "wall" && ["crown", "woodshelf"].includes(seg(p.role)[1]!));
    const wrong = isBed(piece) ? panels.filter((p) => p.grain === "vertical")
      : panels.filter((p) => isTop(p) ? !(p.grain === "lengthwise" && p.w >= p.h) : p.grain !== "vertical");
    const pairs = new Map<string, PanelPart[]>();
    for (const p of panels) { const k = p.role.replace(/\.(L|R)$/, "").replace(/\.(L|R)\./, "."); pairs.set(k, [...(pairs.get(k) ?? []), p]); }
    // A left and right pair with a hand to its grain (a bed's diagonals, R20) is mirrored; vertical and lengthwise grain has no hand.
    const unmirrored = [...pairs.values()].filter((ps) => ps.length === 2 && ps[0]!.grain !== "vertical" && ps[0]!.grain !== "lengthwise" && ps[0]!.mirrored === ps[1]!.mirrored);
    add({ rule: "R48", name: "Grain on every wood panel", state: wrong.length || unmirrored.length ? "FAIL" : "PASS",
      measured: `${panels.map((p) => `${p.grain}${p.mirrored ? " mirrored" : ""}`).filter((x, i, a) => a.indexOf(x) === i).join(", ")} on ${panels.length} panels`,
      expected: isBed(piece) ? "bed panels diagonal or chevron, left and right mirrored (R20)" : "tops along their length; door, side, back and drawer-face panels vertical",
      parts: [...wrong, ...unmirrored.flat()].map((p) => p.name) });
  } else add({ rule: "R48", name: "Grain on every wood panel", state: "N/A", measured: "no wood panels", expected: "grain set on every panel" });

  // R43 and R36: panel (wood boards, mesh or HRPO; Brandon 2026-12-01; glass, R61 and DECISIONS 2026-12-08) = angle OD - 5/8 each
  // way; a wood or HRPO panel has two straps, OD - 3/8; mesh (R49b) and glass (taped and glued, R61) have none. Framed panels only:
  // a bed panel "<where>.panel.<side>", a case good's boards "<frame>.plank.<n>", mesh "<frame>.mesh", an HRPO sheet "<frame>.hrpo"
  // or a bought lite of glass "<frame>.glass" (measured from its body); a top is not framed.
  const groups = framedGroups(solids, parts.filter((p): p is ItemPart => p.shape === "item"));
  if (groups.length) {
    const bad: string[] = [];
    let worstFit = 0;
    for (const g of groups) {
      if (g.frame.length !== 4) { bad.push(say`${g}: ${g.frame.length} frame members, expected 4`); continue; }
      const od = extentAlong(g.frame, g.axes), fill = extentOf([...g.fill.map((p) => worldBox(p)), ...g.boxes], g.axes);
      const fit = [Math.abs(fill[0] - (od[0] - v("PANEL_UNDER"))), Math.abs(fill[1] - (od[1] - v("PANEL_UNDER")))];
      worstFit = Math.max(worstFit, ...fit);
      if (Math.max(...fit) > 1 / 64) bad.push(say`${g}: ${fmtInches(fill[0])} x ${fmtInches(fill[1])} in a ${fmtInches(od[0])} x ${fmtInches(od[1])} frame`);
      const wantStraps = g.kind === "mesh" || g.kind === "glass" ? 0 : 2;
      if (g.straps.length !== wantStraps) bad.push(say`${g}: ${g.straps.length} straps, expected ${wantStraps}`);
      for (const st of g.straps) if (st.shape === "linear" && Math.abs(st.length - (od[0] - v("STRAP_UNDER"))) > 1 / 64) bad.push(say`${st}: expected ${fmtInches(od[0] - v("STRAP_UNDER"))}`);
    }
    add({ rule: "R43", name: "Panel = angle OD - 5/8; straps = OD - 3/8, two per panel (R36)", state: bad.length ? "FAIL" : "PASS",
      measured: `${groups.length} panels; largest fit error ${worstFit.toFixed(4)}`, expected: "under 1/64", parts: bad });
    // R36 (Dave, 2026-11-08): one strap at the top edge and one at the bottom edge of every wood (and HRPO) panel, flush with its edge.
    const wood = groups.filter((g) => (g.kind === "wood" || g.kind === "hrpo") && g.frame.length === 4);
    const nHrpo = wood.filter((g) => g.kind === "hrpo").length;
    const strapped = nHrpo ? `${wood.length} panels (${wood.length - nHrpo} wood, ${nHrpo} HRPO)` : `${wood.length} wood panels`;
    const off: string[] = [];
    let worstEdge = 0;
    for (const g of wood) {
      const [lo, hi] = rangeAlong(g.fill, g.axes[1]);
      const ss = g.straps.map((st) => rangeAlong([st], g.axes[1]));
      const dLo = ss.length ? Math.min(...ss.map((r) => Math.abs(r[0] - lo))) : Infinity;
      const dHi = ss.length ? Math.min(...ss.map((r) => Math.abs(r[1] - hi))) : Infinity;
      worstEdge = Math.max(worstEdge, dLo, dHi);
      if (dLo > TOL) off.push(say`${g}: no strap flush with the panel's bottom edge (nearest ${Number.isFinite(dLo) ? n3(dLo) : "none"} off)`);
      if (dHi > TOL) off.push(say`${g}: no strap flush with the panel's top edge (nearest ${Number.isFinite(dHi) ? n3(dHi) : "none"} off)`);
    }
    if (wood.length) add({ rule: "R36", name: "Straps flush with the panel's top and bottom edges", state: off.length ? "FAIL" : "PASS",
      measured: `${strapped}; largest strap ${Number.isFinite(worstEdge) ? n3(worstEdge) : "missing"} off its edge`, expected: "0.000 at the top and at the bottom of every panel", parts: off });
    else add({ rule: "R36", name: "Straps flush with the panel's top and bottom edges", state: "N/A", measured: "no wood panels", expected: "" });
    // R48a (Dave, 2026-11-08): boards = floor(width / 5), full 5" boards centred, equal fillers at both edges, each board its own body.
    const boarded = groups.filter((g) => g.boards);
    if (boarded.length) {
      const wrong: string[] = [];
      for (const g of boarded) {
        const rs = g.fill.map((p) => rangeAlong([p], g.axes[0])).sort((a, b) => a[0] - b[0]);
        const W = rs[rs.length - 1]![1] - rs[0]![0];
        const B = v("BOARD_W"), n = Math.floor(W / B + 1e-9), fl = (W - B * n) / 2;
        const want = [...(fl > 1e-6 ? [fl] : []), ...Array.from({ length: n }, () => B), ...(fl > 1e-6 ? [fl] : [])];
        const got = rs.map((r) => r[1] - r[0]);
        const gaps = rs.slice(1).some((r, i) => Math.abs(r[0] - rs[i]![1]) > TOL);
        if (gaps || got.length !== want.length || got.some((w, i) => Math.abs(w - want[i]!) > TOL)) {
          wrong.push(say`${g}: ${got.map(fmtInches).join(" + ")}${gaps ? " (gaps)" : ""}, R48a gives ${want.map(fmtInches).join(" + ")}`);
        }
      }
      add({ rule: "R48a", name: "Panel boards: full 5\" boards centred, equal fillers", state: wrong.length ? "FAIL" : "PASS",
        measured: `${boarded.length - wrong.length} of ${boarded.length} panels laid out by R48a`, expected: `floor(width / ${asSize(v("BOARD_W"))}) boards of ${asSize(v("BOARD_W"))}, the rest split equally at both edges`, parts: wrong });
    } else add({ rule: "R48a", name: "Panel boards: full 5\" boards centred, equal fillers", state: "N/A", measured: "no panels modelled as boards", expected: "" });
  } else {
    add({ rule: "R43", name: "Panel = angle OD - 5/8", state: "N/A", measured: "no framed panels", expected: "" });
    add({ rule: "R36", name: "Straps flush with the panel's top and bottom edges", state: "N/A", measured: "no framed panels", expected: "" });
    add({ rule: "R48a", name: "Panel boards: full 5\" boards centred, equal fillers", state: "N/A", measured: "no framed panels", expected: "" });
  }

  // Interference and nothing floats.
  const r = analyse(parts, modelled);
  const named = new Map([...parts, ...modelled].map((p) => [p.id, p])), name = (id: string) => named.get(id)!.name;
  const solidIds = new Set(modelled.map((s) => s.id)), left = solidsNotChecked(modelled).names;
  const in3 = (x: number) => `${x.toFixed(5)} in3`, shares = (c: { a: string; volume: number }) => (solidIds.has(c.a) ? ` (they share ${in3(c.volume)})` : "");
  const but = left.length ? `; ${solidsNotCheckedNamed(left)}` : ""; // a row that passes says what it does not cover
  add({ rule: "4.3", name: "No two parts overlap", state: r.clashes.length ? "FAIL" : "PASS",
    measured: (r.worst ? `largest overlap ${in3(r.worst.volume)}, ${r.worst.depth.toFixed(4)} deep (${name(r.worst.a)} x ${name(r.worst.b)})` : "no overlap anywhere")
      + (r.bought ? `; ${r.bought} bought items' bodies included` : "") + but,
    expected: `under ${OVERLAP_IN3} in3 and ${PENETRATION_IN} deep`, parts: r.clashes.map((c) => say`${named.get(c.a)!} x ${named.get(c.b)!}${shares(c)}`) });
  // A steel part screwed to a bought item rides with it: the strap under a drawer box is screwed to the box (case-goods-common
  // section 3), and the box rides on its slides. Such a group is held when every part in it touches the item's bodies.
  const items = parts.filter((p): p is ItemPart => p.shape === "item"), bodies = items.flatMap((p) => p.bodies ?? []), itemIds = new Set(items.map((p) => p.id));
  const touches = (b: Box, c: Box) => [0, 2, 4].every((i) => b[i]! <= c[i + 1]! + 0.002 && c[i]! <= b[i + 1]! + 0.002);
  const heldBy = (ids: string[]) => ids.every((id) => {
    if (solidIds.has(id)) return modelled.some((s) => s.id === id && s.check!.meets.some((m) => m.touch && itemIds.has(m.b)));
    const p = parts.find((q) => q.id === id)!;
    return isSolid(p) && bodies.some((b) => touches(worldBox(p), b.box));
  });
  // A group of solids that are not wholly checked may touch what could not be worked out: they are named as not checked, not as floating.
  const unsure = new Set(modelled.filter((s) => s.check?.why !== undefined).map((s) => s.id));
  // What stands lowest is what the rest has to be joined to. A group that is held, or is not wholly checked, is not taken for it.
  const known = r.islands.filter((g) => !heldBy(g) && !g.every((id) => unsure.has(id))), lowest = standing(known.length ? known : r.islands, parts, modelled);
  const rest = r.islands.filter((g) => g !== lowest), held = rest.filter(heldBy).length;
  const loose = rest.filter((g) => !heldBy(g) && !g.every((id) => unsure.has(id)));
  const islands = r.islands.length - held;
  add({ rule: "4.3", name: "Nothing floats", state: loose.length === 0 ? "PASS" : "FAIL",
    measured: `${islands} connected group${islands === 1 ? "" : "s"}, ${r.joints.length} joints${held ? `; ${held} held by a bought item (a strap screwed to a drawer box)` : ""}${but}`, expected: "1 group",
    parts: loose.flat().map(name) });
  const looked = modelled.filter((s) => s.check), bad = looked.filter((s) => s.check!.bad !== undefined);
  if (looked.length) add({ rule: "4.3", name: "Every solid is sound", state: bad.length ? "FAIL" : "PASS",
    measured: `${looked.length - bad.length} of ${looked.length} modelled solids are one closed, sound solid${but}`, expected: "every one", parts: bad.map((s) => say`${s}: ${s.check!.bad!}`) });

  // Case-goods carcass rules (chunk 5a): nothing on a bed to check. A leg table has a top on legs (R31) and gussets (R17), its own way.
  if (isLegTable(piece)) {
    for (const [rule, nm, what] of [["R6", "Face frame recessed 1 behind the legs", "face frame"], ["CG 1", "Back frame recessed 1 in from the back legs", "back frame"],
      ["R32", "Toe 2: bottom face-frame rail 2 off the floor", "face frame"]] as const) add({ rule, name: nm, state: "N/A", measured: `a table on legs has no ${what}`, expected: "" });
    add(...legTableTop(solids, piece));
  } else if (notCase(piece) || isWall(piece)) {
    for (const [rule, nm, what] of [["R6", "Face frame recessed 1 behind the legs", "face frame"], ["CG 1", "Back frame recessed 1 in from the back legs", "back frame"],
      ["R32", "Toe 2: bottom face-frame rail 2 off the floor", "face frame"], ["R31", "Top overhang 1 each side", "top"], ["R17", "Top gussets", "top"]] as const) {
      add({ rule, name: nm, state: "N/A", measured: `a ${isWall(piece) ? "wall panel" : notCase(piece)} has no ${what === "top" ? "case top on legs" : what}`, expected: "" });
    }
  } else add(...carcassChecks(solids, parts.flatMap((p) => (p.role.startsWith("sink.") && p.shape === "item" ? (p.bodies ?? []).map(({ box: [a, b] }) => (a + b) / 2) : [])), piece.choices ?? [], hungAs(piece)));
  // The wall panel's own rules (case-goods-common, wall-hung framed panel, Dave 2026-12-07).
  if (isWall(piece)) add(...wallPanelChecks(solids));

  // Fronts and sides (chunk 5b): doors, hinges, catches, side panels, mesh.
  if (notCase(piece)) {
    for (const [rule, nm, what] of [["R8", "Doors flush with the legs (full overlay)", "door"], ["R9", "Doors overlap their opening 1/4 on every side", "door"],
      ["R10", "Reveal 1-3/4 from the leg to the door edge", "door"], ["R58", "No single door wider than 30", "door"], ["R52", "Hinges: 2 a door (3 over 60), 2-1/2 from the ends", "door"],
      ["R3", "Hinges only on a 2x1 stile", "door"], ["R59", "A catch on every door", "door"], ["R13", "No handle on a mesh door", "door"],
      ["R38", "Handle on the latch tube at mid-height, vertical", "door"],
      ["R34", "Side panels: one angle frame, 1 in from the legs", "side panel"], ["R12", "No mesh on drawer faces or shelves", "mesh"], ["4.3", "Mesh diamonds tall", "mesh"]] as const) {
      add({ rule, name: nm, state: "N/A", measured: `a ${notCase(piece)} has no ${what}`, expected: "" });
    }
  } else add(...frontChecks(solids, items, piece.kitchen));

  // Drawers (chunk 5c): slide plates, boxes, faces, handles, the strap under each box.
  const DRAWER_RULES = [["R9", "Drawer faces overlap their opening 1/4 on every side"], ["R16", "Slide plates: 1/8 x 1-5/8, the face-frame depth - 1/2, on the rails"],
    ["R53", "Drawer boxes: plate opening - 13/32 by the opening - 1; box and slide inside the carcass"], ["R37", "Drawer faces graduated, the top 6-1/2 to 7-1/2"],
    ["R38", "Drawer handles centred on the face at mid-height, horizontal"], ["CG 3", "A 1-1/2 strap under every drawer box"]] as const;
  if (notCase(piece)) for (const [rule, nm] of DRAWER_RULES) add({ rule, name: nm, state: "N/A", measured: `a ${notCase(piece)} has no case drawers`, expected: "" });
  else add(...drawerChecks(solids, items, DRAWER_RULES));

  // The interior (chunk 5d): floor, dividers, backer. A leg table's lower shelf and its ledgers are measured on their own (R42).
  if (isLegTable(piece)) {
    add({ rule: "R42", name: "Floor and dividers fit the case", state: "N/A", measured: "a table on legs has no floor or dividers", expected: "" });
    add(...legTableShelf(solids, piece.expects ?? []));
    add({ rule: "R57", name: "Backer laps 3/4", state: "N/A", measured: "a table on legs has no backer", expected: "" });
  } else if (notCase(piece)) {
    const k = notCase(piece);
    add({ rule: "R42", name: "Floor and dividers fit the case", state: "N/A", measured: `a ${k} has no floor or dividers`, expected: "" });
    add({ rule: "R42", name: "Shelves fit the case", state: "N/A", measured: `a ${k} has no shelves`, expected: "" });
    add({ rule: "R42", name: "Shelf ledgers", state: "N/A", measured: `a ${k} has no shelves`, expected: "" });
    add({ rule: "R57", name: "Backer laps 3/4", state: "N/A", measured: `a ${k} has no backer`, expected: "" });
  } else add(...interiorChecks(solids, piece.expects ?? [], piece.choices ?? [], hungAs(piece)));

  // R68 (chunk 5e): every door through its swing, every drawer through its travel.
  if (notCase(piece)) add({ rule: "R68", name: "Doors and drawers clear their travel", state: "N/A", measured: `a ${notCase(piece)} has no door or drawer`, expected: "" });
  else add(travelCheck(parts, solids, items));

  // R63 (Dave 2026-11-20; DECISIONS 2026-12-10, Client A 11): on a lit piece only, since lights are asked per job.
  if ((piece.choices ?? []).includes("lights") || parts.some((p) => seg(p.role)[0] === "light")) add(lightCheck(parts));
  out.push(...bendClearanceNotes(parts));
  return out;
}

/** R56's locking plate casters, by stock, as the check names them. */
const LOCKING_CASTERS: Readonly<Record<string, string>> = { "caster weibida 3": "WBD WEIBIDA 3in" };
type CasterBody = { item: ItemPart; b: ItemBody };
/** The caster mount plate (caster.plate.*) welded on a leg's foot: its top at the leg's bottom, covering the leg. */
function casterPlateUnder(leg: Solid, solids: Solid[]): Solid | undefined {
  const b = worldBox(leg);
  return solids.find((p) => {
    if (!p.role.startsWith("caster.plate.")) return false;
    const q = worldBox(p);
    return Math.abs(q[5] - b[4]) <= TOL && q[0] <= b[0] + TOL && q[1] >= b[1] - TOL && q[2] <= b[2] + TOL && q[3] >= b[3] - TOL;
  });
}
/** The caster under a mount plate: a caster body whose top is at the plate's underside, its centre under the plate. */
function casterBodyUnder(plate: Solid, casters: CasterBody[]): CasterBody | undefined {
  const q = worldBox(plate);
  return casters.find(({ b }) => {
    const cx = (b.box[0] + b.box[1]) / 2, cy = (b.box[2] + b.box[3]) / 2;
    return Math.abs(b.box[5] - q[4]) <= TOL && cx >= q[0] - TOL && cx <= q[1] + TOL && cy >= q[2] - TOL && cy <= q[3] + TOL;
  });
}
/**
 * R56 (team): "Casters: locking on all four, plate mount, on 1/4" steel mount plates (R57)". Every leg on a 1/4 plate welded on its
 * foot, a locking plate caster under each plate, reaching the floor (Client B's island v5; Client B kitchen 9).
 */
function casterCheck(legs: Solid[], solids: Solid[], casters: CasterBody[]): Check {
  const bad: string[] = [];
  let names = "";
  for (const leg of legs) {
    const pl = casterPlateUnder(leg, solids);
    if (!pl) { bad.push(say`${leg}: no ${asSize(v("CASTER_PLATE_T"))} mount plate on its foot`); continue; }
    const s = stock(pl.stock);
    if (s.kind !== "sheet" || Math.abs(s.t - v("CASTER_PLATE_T")) > 1e-9) { bad.push(say`${pl}: ${s.label}, R56 wants ${fmtInches(v("CASTER_PLATE_T"))}`); continue; }
    const c = casterBodyUnder(pl, casters);
    if (!c) { bad.push(say`${leg}: no caster under its plate`); continue; }
    if (Math.abs(c.b.box[4]) > TOL) { bad.push(say`${leg}: its caster stops ${n3(c.b.box[4])} off the floor`); continue; }
    const kind = LOCKING_CASTERS[c.item.stock];
    if (!kind) { bad.push(say`${c.item} under ${leg}: not a locking plate caster of R56`); continue; }
    if (!names.includes(kind)) names = names ? `${names}, ${kind}` : kind;
  }
  return { rule: "R56", name: "Casters: locking on all four, on 1/4 mount plates", state: bad.length ? "FAIL" : "PASS",
    measured: bad.length ? `${legs.length - bad.length} of ${legs.length} legs on a ${asSize(v("CASTER_PLATE_T"))} plate with a locking caster under it to the floor`
      : `${legs.length} casters, each a locking plate caster (${names}) under a ${asSize(v("CASTER_PLATE_T"))} plate welded on a leg's foot, to the floor`,
    expected: `every leg on a ${asSize(v("CASTER_PLATE_T"))} mount plate welded on its foot, a locking plate caster under each, reaching the floor (R56, R57)`, parts: bad };
}

/**
 * R63: "LED strip in an aluminum channel, a 24 V Class 2 driver and the switch hidden under or inside the piece, and 1/2" grommeted
 * wire holes along the route". Every run (light.run.*) a strip inside its channel; one driver and one switch; and as many 1/2
 * holes as the job lists grommets (light.grommet.*), each part named with its grommet holes having that many (sheet holes of 1/2,
 * a tube's grommet-hole features).
 */
function lightCheck(parts: Part[]): Check {
  const items = parts.filter((p): p is ItemPart => p.shape === "item");
  const runs = items.filter((p) => p.role.startsWith("light.run."));
  const bad: string[] = [];
  const inside = (a: Box, b: Box) => [0, 2, 4].every((i) => a[i]! >= b[i]! - TOL && a[i + 1]! <= b[i + 1]! + TOL);
  for (const r of runs) {
    const ch = r.bodies?.find((b) => b.what === "channel"), st = r.bodies?.find((b) => b.what === "strip");
    if (!ch || !st || !inside(st.box, ch.box)) bad.push(say`${r}: no strip in its channel`);
  }
  const unlit = bad.length;
  if (!runs.length) bad.push("no LED run");
  const driver = items.filter((p) => p.role === "light.driver"), drivers = driver.length, toggles = items.filter((p) => p.role === "light.switch"), switches = toggles.length;
  if (drivers !== 1) bad.push(drivers ? tell(driver, `${drivers} drivers`) : "no 24 V Class 2 driver");
  if (switches !== 1) bad.push(switches ? tell(toggles, `${switches} switches`) : "no switch");
  let holes = 0;
  const hole = asSize(v("GROMMET_HOLE_D"));
  for (const p of parts) {
    const said = p.name.match(/\((\d+) x ([\d./-]+) grommet holes?\)/), named = said?.[2] === hole ? said : null;
    const has = p.shape === "linear" ? p.features.filter((f) => f.kind === "grommet hole").length
      : p.shape === "sheet" && named ? p.holes.filter((h) => Math.abs(h.d - v("GROMMET_HOLE_D")) < 1e-9).length : 0;
    if (named && Number(named[1]) !== has) bad.push(say`${p}: named with ${named[1]!} grommet hole${named[1] === "1" ? "" : "s"}, has ${has}`);
    holes += has;
  }
  const grommets = items.filter((p) => p.role.startsWith("light.grommet.")).length;
  const count = `${grommets} grommet${grommets === 1 ? "" : "s"}, ${holes} grommet hole${holes === 1 ? "" : "s"}`;
  if (grommets !== holes) bad.push(count);
  return { rule: "R63", name: "Lights: a strip in a channel on every run, a driver and a switch, a 1/2 hole for every grommet", state: bad.length ? "FAIL" : "PASS",
    measured: `${unlit ? `${runs.length - unlit} of ${runs.length} runs a strip in its channel` : `${runs.length} run${runs.length === 1 ? "" : "s"}, each a strip in its channel`}; ${drivers} driver${drivers === 1 ? "" : "s"}, ${switches} switch${switches === 1 ? "" : "es"}; ${count}`,
    expected: `every run a strip inside its channel; one 24 V Class 2 driver and one switch; a ${hole} hole for each grommet the job lists (R63)`, parts: bad };
}

/**
 * The wall-hung framed panel (case-goods-common.md, Dave 2026-12-07), found by role (frame.tube.*,
 * panel.frame.*, hang.plate.*, hang.pad.*): one mitred angle frame filling the tube frame's opening with
 * its flange 1 behind the face (R34 for a wall panel), and the keyhole plates on the back of the top tube
 * 16 apart on studs, each with a pad under it on the bottom tube.
 */
function wallPanelChecks(solids: Solid[]): Check[] {
  const out: Check[] = [];
  const by = (pre: string) => solids.filter((p) => p.role.startsWith(pre));
  const tubes = by("frame.tube."), angles = by("panel.frame."), plates = by("hang.plate."), pads = by("hang.pad.");
  const ANG = "Wall panel: one angle frame fills the opening, its flange 1 behind the face (R34)";
  const HANG = "Wall panel: Keyhole plates on studs 16 o.c. on the top tube, a pad under each";
  if (tubes.length !== 4 || angles.length !== 4) {
    out.push({ rule: "R34", name: ANG, state: "SKIP", measured: `${tubes.length} frame tubes and ${angles.length} angles found (roles frame.tube.*, panel.frame.*)`, expected: "4 and 4" });
  } else {
    const f = union(tubes.map((p) => worldBox(p))), a = union(angles.map((p) => worldBox(p)));
    const T = 2;
    const errs = [Math.abs(a[0] - (f[0] + T)), Math.abs(a[1] - (f[1] - T)), Math.abs(a[4] - (f[4] + T)), Math.abs(a[5] - (f[5] - T))];
    const recess = a[2] - f[2];
    const bad = Math.max(...errs) > TOL || Math.abs(recess - 1) > TOL;
    out.push({ rule: "R34", name: ANG, state: bad ? "FAIL" : "PASS",
      measured: `angle frame ${fmtInches(a[1] - a[0])} x ${fmtInches(a[5] - a[4])} in an opening ${fmtInches(f[1] - f[0] - 2 * T)} x ${fmtInches(f[5] - f[4] - 2 * T)}; flange ${n3(recess)} behind the face`,
      expected: "the opening's size; flange 1.000 behind the face", parts: bad ? angles.map((p) => p.name) : [] });
  }
  const top = tubes.find((p) => p.role === "frame.tube.top"), bottom = tubes.find((p) => p.role === "frame.tube.bottom");
  if (!top || !bottom || !plates.length) {
    out.push({ rule: "CG wall", name: HANG, state: "SKIP", measured: `no ${!plates.length ? "keyhole plates" : "top or bottom tube"} found (roles hang.plate.*, frame.tube.top, frame.tube.bottom)`, expected: "" });
    return out;
  }
  const tb = worldBox(top), bb = worldBox(bottom);
  const cx = (b: Box) => (b[0] + b[1]) / 2;
  const pb = plates.map((p) => worldBox(p)).sort((m, n) => m[0] - n[0]);
  const xs = pb.map(cx);
  const gaps = xs.slice(1).map((x, i) => x - xs[i]!);
  const onTop = pb.every((b) => Math.abs(b[2] - tb[3]) < TOL && b[4] >= tb[4] - TOL && b[5] <= tb[5] + TOL && b[0] >= tb[0] + 2 - TOL && b[1] <= tb[1] - 2 + TOL);
  const under = pb.every((b) => pads.some((q) => { const d = worldBox(q); return Math.abs(cx(d) - cx(b)) < TOL && Math.abs(d[2] - bb[3]) < TOL && d[4] >= bb[4] - TOL && d[5] <= bb[5] + TOL; }));
  const centred = Math.abs((xs[0]! + xs[xs.length - 1]!) / 2 - cx(tb)) < TOL;
  const bad = plates.length < 2 || gaps.some((g) => Math.abs(g - v("STUD_OC")) > TOL) || !onTop || !under || !centred || pads.length !== plates.length;
  out.push({ rule: "CG wall", name: HANG, state: bad ? "FAIL" : "PASS",
    measured: `${plates.length} plates on ${onTop ? "the top tube" : "not all on the top tube's back"} at x ${xs.map((x) => fmtInches(x - tb[0])).join(" and ")} (${gaps.map((g) => fmtInches(g)).join(", ")} apart${centred ? "" : ", not centred"}); ${pads.length} pads on the bottom tube${under ? " under them" : ", not all under a plate"}`,
    expected: `2 or more plates ${fmtInches(v("STUD_OC"))} apart, centred, on the back of the top tube clear of the corners; a pad under each on the bottom tube`,
    parts: bad ? [...plates, ...pads].map((p) => p.name) : [] });
  return out;
}

const union = (bs: Box[]): Box => [Math.min(...bs.map((b) => b[0])), Math.max(...bs.map((b) => b[1])), Math.min(...bs.map((b) => b[2])),
  Math.max(...bs.map((b) => b[3])), Math.min(...bs.map((b) => b[4])), Math.max(...bs.map((b) => b[5]))];
const dot3 = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
/** Model tolerance: the carcass is placed exactly, so 0.0005 is far inside a sixteenth and far above float noise. */
const TOL = 0.0005;

/**
 * The carcass rules (case-goods-common sections 1 and 7): R6 face frame 1
 * behind the legs, the back frame 1 in from the back legs, the R32 toe, R31
 * top overhang, R17 gussets. Parts are found by role (frame.leg.FL, face.*,
 * back.*, top.slab, top.gusset.*), never by name (LOG 4 Dec: names repeat).
 * A part a rule needs and cannot find is SKIP: the check could not run.
 */
/** sinks: each sink's centre along x (a bought item, not a solid): a front gusset may stand on the side rail beside one (R17, Dave 9 Dec). */
/** A case on the wall, named as the checks say it: a kitchen upper, or a case that hangs by the client's choice (Client A's display). */
const hungAs = (piece: Subject): string => piece.kitchen === "upper" ? "a kitchen upper" : (piece.choices ?? []).includes("hang") ? "a case that hangs" : "";

/** upper: how a case that hangs is named, or "" (Dave 2026-12-10, in popups): no toe, its top flush at the back, its 2x2 hanging rail flush with the back legs. */
function carcassChecks(solids: Solid[], sinks: number[] = [], choices: string[] = [], upper = ""): Check[] {
  const out: Check[] = [];
  const role = (p: Solid) => seg(p.role);
  const legs = solids.filter((p) => role(p)[0] === "frame" && role(p)[1] === "leg");
  const front = legs.filter((p) => role(p)[2]?.startsWith("F")), back = legs.filter((p) => role(p)[2]?.startsWith("B"));
  // The back frame is its tube members; the backer (back.backer, a sheet on its outside face) is checked with the interior (R57).
  const face = solids.filter((p) => role(p)[0] === "face"), backFrame = solids.filter((p) => role(p)[0] === "back" && p.shape === "linear");
  const names = (ps: Solid[]) => ps.map((p) => p.name);

  // R6: every face-frame member's front face exactly 1 behind the front plane of the legs.
  if (!face.length || !front.length) out.push({ rule: "R6", name: "Face frame recessed 1 behind the legs", state: "SKIP", measured: `no ${face.length ? "front legs" : "face frame"} found (roles face.* and frame.leg.F*)`, expected: "1.000" });
  else {
    const legY = Math.min(...front.map((p) => worldBox(p)[2]));
    const rec = face.map((p) => worldBox(p)[2] - legY);
    const bad = face.filter((_, i) => Math.abs(rec[i]! - v("FACE_RECESS")) > TOL);
    out.push({ rule: "R6", name: "Face frame recessed 1 behind the legs", state: bad.length ? "FAIL" : "PASS",
      measured: `${face.length - bad.length} of ${face.length} face-frame members at ${[...new Set(rec.map(n3))].join(", ")} behind the leg face`, expected: `every member ${n3(v("FACE_RECESS"))}`, parts: names(bad) });
  }
  // Back frame: 1 in from the back face of the back legs (case-goods-common section 1; DECISIONS 8 Dec, Client C v8 the house way).
  if (!backFrame.length || !back.length) out.push({ rule: "CG 1", name: "Back frame recessed 1 in from the back legs", state: "SKIP", measured: `no ${backFrame.length ? "back legs" : "back frame"} found (roles back.* and frame.leg.B*)`, expected: "1.000" });
  else {
    const legY = Math.max(...back.map((p) => worldBox(p)[3]));
    // A kitchen upper's 2x2 hanging rail (back.rail.top) is flush with the back legs' backs (Dave 2026-12-10); the rest 1 in.
    const hanging = (p: Solid) => upper && p.role === "back.rail.top";
    const rec = backFrame.map((p) => legY - worldBox(p)[3]);
    const bad = backFrame.filter((p, i) => Math.abs(rec[i]! - (hanging(p) ? 0 : v("BACK_RECESS"))) > TOL);
    const rest = backFrame.filter((p) => !hanging(p)).map((p) => legY - worldBox(p)[3]);
    out.push({ rule: "CG 1", name: "Back frame recessed 1 in from the back legs", state: bad.length ? "FAIL" : "PASS",
      measured: `${backFrame.length - bad.length} of ${backFrame.length} back-frame members at ${[...new Set((upper ? rest : rec).map(n3))].join(", ")} in from the leg face`
        + (upper ? `, the 2x2 hanging rail flush with the back legs (${upper})` : ""),
      expected: upper ? `every member ${n3(v("BACK_RECESS"))}, the hanging rail 0.000 (${upper}, Dave 2026-12-10)` : `every member ${n3(v("BACK_RECESS"))}`, parts: names(bad) });
  }
  // R32: the bottom face-frame rail starts 2 above the floor; on the floor when the client chose no toe (Client C v8, Dave
  // 2026-12-10). Over bays whose appliance stands on the room floor the front rails are split, one a run of the other bays.
  const standing = choices.includes("standing"), noToe = choices.includes("no_toe") || upper || standing, toe = () => noToe ? 0 : v("TOE");
  // On casters (Client B kitchen 9: "No toe on casters (R56 lifts it)"): the bottom rails start at the legs' foot, on the caster plates.
  const casters = choices.includes("casters"), legFoot = legs.length ? Math.min(...legs.map((p) => worldBox(p)[4])) : NaN;
  const bottom = face.filter((p) => /^face\.rail\.bottom(\.\d+)?$/.test(p.role));
  if (!bottom.length) out.push({ rule: "R32", name: "Toe 2: bottom face-frame rail 2 off the floor", state: "SKIP", measured: "no bottom face-frame rail found (role face.rail.bottom)", expected: "2.000" });
  else {
    const z = bottom.map((p) => worldBox(p)[4]);
    const bad = bottom.filter((_, i) => Math.abs(z[i]! - (casters ? legFoot : toe())) > TOL);
    out.push({ rule: "R32", name: "Toe 2: bottom face-frame rail 2 off the floor", state: bad.length ? "FAIL" : "PASS",
      measured: `bottom rail${bottom.length === 1 ? "" : "s"} at z ${[...new Set(z.map(n3))].join(", ")}${casters ? " (on casters: no toe, the casters lift it, Client B kitchen 9)" : upper ? ` (${upper}: no toe)` : standing ? " (a hutch standing on a base: no toe)" : noToe ? " (the client's choice: no toe)" : ""}`,
      expected: casters ? `${n3(legFoot)}, at the legs' foot on the caster plates (no toe on casters, Client B kitchen 9, Dave 2026-12-10)` : upper ? `0.000, at the legs' foot (${upper}, Dave 2026-12-10)` : noToe ? `0.000, on the floor (the client's choice; R32 is ${asSize(v("TOE"))})` : n3(v("TOE")), parts: names(bad) });
  }

  // R31: the top 1 past the outside face of the legs on all four sides, sitting on the legs. A top in
  // several slabs is measured as one top (LOG 4 Dec).
  const tops = solids.filter((p): p is PanelPart => p.shape === "panel" && role(p)[0] === "top");
  if (!tops.length || !legs.length) out.push({ rule: "R31", name: "Top overhang 1 each side", state: "SKIP", measured: `no ${tops.length ? "legs" : "top"} found (roles top.* and frame.leg.*)`, expected: "1.000 on all four sides" });
  else {
    const t = union(tops.map((p) => worldBox(p))), l = union(legs.map((p) => worldBox(p)));
    const oh = { left: l[0] - t[0], right: t[1] - l[1], front: l[2] - t[2], back: t[3] - l[3] };
    // Flush at the ends when the client chose it (Client C v8, Dave 2026-12-10); 1 at the front and back still.
    const flush = choices.includes("top_flush_ends");
    // A kitchen upper's top is flush at the back (it hangs against the wall; Dave 2026-12-10).
    const want: Record<string, number> = { left: flush ? 0 : v("TOP_OVERHANG"), right: flush ? 0 : v("TOP_OVERHANG"), front: v("TOP_OVERHANG"), back: upper ? 0 : v("TOP_OVERHANG") };
    const off = Object.entries(oh).filter(([k, x]) => Math.abs(x - want[k]!) > TOL).map(([k]) => k);
    const seat = t[4] - l[5];
    out.push({ rule: "R31", name: "Top overhang 1 each side", state: off.length || Math.abs(seat) > TOL ? "FAIL" : "PASS",
      measured: `left ${n3(oh.left)}, right ${n3(oh.right)}, front ${n3(oh.front)}, back ${n3(oh.back)}; top ${n3(seat)} above the leg tops${flush ? " (the client's choice: flush at the ends)" : ""}${upper ? ` (${upper}: flush at the back)` : ""}`,
      expected: flush ? `0.000 at the ends (the client's choice; R31 is ${asSize(v("TOP_OVERHANG"))}), ${n3(v("TOP_OVERHANG"))} front and back; top on the legs (0.000)` : `${n3(v("TOP_OVERHANG"))} on all four sides; top on the legs (0.000)`, parts: [...off.map((k) => tell(tops, `${k} overhang`)), ...(Math.abs(seat) > TOL ? [tell(tops, "top not on the legs")] : [])] });
  }

  // R17: the shop's gusset, 3 per long rail up to 60" plus one per rail for each full 16" beyond (DECISIONS 8 Dec),
  // long edge on the inside face of a long top rail, flush under the top, slot across the top's grain. The long
  // rails run with the top's grain: front and back on a wide top, the side top rails on a top deeper than wide
  // (DECISIONS 8 Dec), and the count goes by the top's length along its grain.
  const gussets = solids.filter((p): p is SheetPart => p.shape === "sheet" && role(p)[1] === "gusset");
  const sideTop = (s: string) => solids.filter((p) => p.role === `side.rail.${s}.top`);
  const grainY = tops.length > 0 && Math.abs((tops[0]!.grain === "lengthwise" ? tops[0]!.place.x : tops[0]!.place.y)[1]) > 0.5;
  // [name, rails, the rail's inside face, axis the rail runs along (0 x, 2 y in a box)]
  const railSets: [string, Solid[], (b: Box) => [number, number], number][] = grainY
    ? [["left", sideTop("L"), (b) => [0, b[1]], 2], ["right", sideTop("R"), (b) => [0, b[0]], 2]]
    : [
      // Over bays on the room floor the front top rail is split, one rail a run of the other bays, each counted on its own (Dave 2026-12-10).
      ...face.filter((p) => /^face\.rail\.top(\.\d+)?$/.test(p.role)).sort((a, b) => worldBox(a)[0] - worldBox(b)[0])
        .map((p, i, all): [string, Solid[], (b: Box) => [number, number], number] => [all.length === 1 ? "front" : `front ${i + 1}`, [p], (b) => [1, b[3]], 0]),
      ["back", backFrame.filter((p) => p.role === "back.rail.top"), (b) => [1, b[2]], 0]];
  if (!grainY && !railSets.some(([k]) => k.startsWith("front"))) railSets.unshift(["front", [], (b) => [1, b[3]], 0]);
  if (!tops.length || railSets.some(([, r]) => !r.length)) {
    out.push({ rule: "R17", name: "Top gussets", state: "SKIP", measured: `no ${tops.length ? `${railSets.map(([k]) => k).join(" and ")} top rails` : "top"} found (roles top.*, face.rail.top, back.rail.top, side.rail.*.top)`, expected: "" });
  } else {
    const t = union(tops.map((p) => worldBox(p)));
    const L = grainY ? t[3] - t[2] : t[1] - t[0];
    // Counted on the rail's own length, not the top's (DECISIONS 2026-12-08; QA 2026-12-09, H6).
    const lenOf = ([, rs, , ax]: (typeof railSets)[number]) => { const rb = worldBox(rs[0]!); return rb[ax + 1]! - rb[ax]!; };
    const wantOf = (R: number) => v("GUSSET_PER_RAIL") + Math.max(0, Math.floor((R - v("GUSSET_BASE_W")) / v("GUSSET_STEP_W") + 1e-9));
    const R = lenOf(railSets[railSets.length - 1]!), want = wantOf(R);
    const onFloor = choices.some((c) => c.startsWith("on_floor:"));
    const depthTop = solids.filter((p) => /^depth\.rail\.\d+\.top$/.test(p.role));
    let besideFloor = 0;
    const grain = tops[0]!.grain === "lengthwise" ? tops[0]!.place.x : tops[0]!.place.y;
    const bad: string[] = [];
    const count: Record<string, number> = Object.fromEntries(railSets.map(([k]) => [k, 0]));
    let movedBySink = 0;
    // The rail decides which rule a gusset on it takes (step 2.31). The front rail stops short of an appliance on the room
    // floor, so a side rail no run of it reaches stands beside one.
    const fronts = railSets.filter(([k]) => k.startsWith("front"));
    const besideAppliance = (["L", "R"] as const).flatMap((s) => sideTop(s).filter((r) => !fronts.some(([, [run]]) => {
      const f = worldBox(run!), rb = worldBox(r);
      return s === "L" ? f[0] <= rb[1] + TOL : f[1] >= rb[0] - TOL; // CAD: the boxes' x ends
    })));
    // A side rail is beside a sink when no bay stile stands between them: the sink of its end bay, or of the only bay.
    const stiles = solids.filter((p) => /^face\.stile\.\d+$/.test(p.role)).map((p) => { const [a, b] = worldBox(p); return (a + b) / 2; });
    const sinkBeside = (s: "L" | "R") => sinks.some((x) => stiles.every((at) => (s === "L" ? at > x : at < x)));
    for (const g of gussets) {
      const b = worldBox(g);
      if (g.stock !== "sheet 11ga" || g.outline?.id !== "top gusset") bad.push(say`${g}: not the shop's 11 ga gusset`);
      if (Math.abs(b[5] - t[4]) > TOL) bad.push(say`${g}: top face ${n3(t[4] - b[5])} below the top`);
      const withGrain = Math.abs(dot3(g.place.y, grain)) > 1e-9;
      // The long edge (local y = h) lies on a rail's inside face, within the rail's length.
      const edge = toWorld(g.place, [g.w / 2, g.h, 0]);
      const on = railSets.find(([, rs, faceOf, ax]) => rs.some((r) => {
        const rb = worldBox(r);
        const [i, faceAt] = faceOf(rb);
        return Math.abs(edge[i]! - faceAt) < TOL && b[ax]! >= rb[ax]! - TOL && b[ax + 1]! <= rb[ax + 1]! + TOL && b[5] <= rb[5] + TOL && b[4] >= rb[4] - TOL;
      }));
      if (on) { count[on[0]]!++; if (withGrain) bad.push(say`${g}: slot runs with the grain`); continue; }
      // Over an appliance on the room floor (the client's choice, Client C v8), a gusset on the side or depth top rail beside the
      // bay holds the top's front, turned as she drew it; it counts on no long rail.
      const onRail = (r: Solid) => { const rb = worldBox(r); return (Math.abs(edge[0]! - rb[1]) < TOL || Math.abs(edge[0]! - rb[0]) < TOL) && b[2] >= rb[2] - TOL && b[3] <= rb[3] + TOL && b[5] <= rb[5] + TOL && b[4] >= rb[4] - TOL; };
      if (onFloor && !grainY && [...besideAppliance, ...depthTop].some(onRail)) {
        besideFloor++;
        if (Math.abs((b[2] + b[3]) / 2 - t[2] - v("ON_FLOOR_GUSSET_Y")) > TOL) bad.push(say`${g}: centred ${n3((b[2] + b[3]) / 2 - t[2])} back from the top's front edge, wanted ${n3(v("ON_FLOOR_GUSSET_Y"))}`);
        continue;
      }
      // Dave, 9 Dec (Client E's vanity v2): on a wide top, a front gusset that would run into a sink moves onto the side top rail
      // beside it, and counts with the front rail's. Without a sink in the piece a gusset there is a fault.
      const beside = !grainY && (["L", "R"] as const).find((s) => sideTop(s).some((r) => {
        const rb = worldBox(r);
        return Math.abs(edge[0]! - (s === "L" ? rb[1] : rb[0])) < TOL && b[2] >= rb[2] - TOL && b[3] <= rb[3] + TOL && b[5] <= rb[5] + TOL && b[4] >= rb[4] - TOL;
      }));
      // Turned onto the side rail as the shop drew it, its slot runs with the grain: it holds the top's front line (Dave, 9 Dec: "as drawn").
      // It counts with the run of the front rail on its side, and only there beside the sink it stands clear of.
      if (beside && sinkBeside(beside)) { count[fronts[beside === "L" ? 0 : fronts.length - 1]![0]]!++; movedBySink++; } // CAD: the first or last run
      else {
        if (withGrain) bad.push(say`${g}: slot runs with the grain`);
        bad.push(beside ? say`${g}: on a side rail with no sink ${sinks.length ? "beside it" : "in the piece"} (a gusset moves there only to clear a sink)` : say`${g}: long edge not on the inside face of a long top rail`);
      }
    }
    for (const set of railSets) { const w = wantOf(lenOf(set)); if (count[set[0]] !== w) bad.push(tell(set[1], `${count[set[0]]} on the ${set[0]} rail, ${w} wanted`)); }
    const split = new Set(railSets.map((set) => lenOf(set).toFixed(3))).size > 1;
    out.push({ rule: "R17", name: "Top gussets", state: bad.length ? "FAIL" : "PASS",
      measured: `${railSets.map((set) => `${set[0]} ${count[set[0]]}${split ? ` on ${fmtInches(lenOf(set))}` : ""}${set[0] === "front" && movedBySink ? ` (${movedBySink} moved onto the side rails beside the sinks, their slots with the grain as drawn)` : ""}`).join(", ")}${split ? "" : ` on ${fmtInches(R)} rails`} (a ${fmtInches(L)} top)${besideFloor ? `; ${besideFloor} on the side and depth rails beside the appliances on the room floor (the client's choice)` : ""}; ${gussets.length} gussets, all 11 ga shop gussets flush under the top with the slot across the grain${bad.length ? " except as listed" : ""}`,
      expected: `${want} on each long rail (${v("GUSSET_PER_RAIL")} up to a ${asSize(v("GUSSET_BASE_W"))}" rail, plus one per rail for each ${asSize(v("GUSSET_STEP_W"))}" beyond)`, parts: bad });
  }
  return out;
}

/**
 * A leg table's top, frame and gussets (DECISIONS 2026-12-11, Leg tables 2 and 3), found by role: legs frame.leg.*, the top
 * frame frame.rail.front/back/left/right, cross rails frame.cross.*, the top top.*, gussets top.gusset.<rail>.<n>.
 * R31: the top 1 past the legs' outer faces all round, the frame's outer faces flush with the legs', the top on the frame.
 * R17: the shop's 11 ga gusset, long edge on a frame rail's inside face, flush under the top; coffee and end tables 3 on each
 * long rail and 2 on each short; a sofa table one per 2 ft of each open span between its cross rails, rounded up, and 2 on each
 * short rail. The slots on the long rails run across the top's grain; on the short rails the same part runs with it (as a
 * case's gusset moved onto a side rail, Dave 9 Dec). Leg tables 2: no open span along the frame over 60.
 */
function legTableTop(solids: Solid[], piece: Subject): Check[] {
  const out: Check[] = [];
  const legs = solids.filter((p) => seg(p.role)[0] === "frame" && seg(p.role)[1] === "leg" && seg(p.role)[3] !== "cap"); // a leg-top cap is not a leg (Dave 2026-12-11)
  const rail = (k: string) => solids.find((p) => p.role === `frame.rail.${k}`);
  const sides = ["front", "back", "left", "right"] as const;
  const rails = sides.map(rail);
  const tops = solids.filter((p): p is PanelPart => p.shape === "panel" && seg(p.role)[0] === "top");
  const kind = (piece.choices ?? []).find((c) => c.startsWith("kind:"))?.slice(5);
  const OVER = "Top overhang 1 each side", GUS = "Top gussets", SPAN = "Open spans along the frame 60 or under";
  if (!tops.length || !legs.length || rails.some((r) => !r)) {
    const what = `no ${!tops.length ? "top" : !legs.length ? "legs" : "top frame"} found (roles top.*, frame.leg.*, frame.rail.front/back/left/right)`;
    for (const name of [OVER, GUS, SPAN]) out.push({ rule: name === SPAN ? "LT 2" : name === OVER ? "R31" : "R17", name, state: "SKIP", measured: what, expected: "" });
    return out;
  }
  const t = union(tops.map((p) => worldBox(p))), l = union(legs.map((p) => worldBox(p))), fr = union(rails.map((r) => worldBox(r!)));
  // R31: 1 past the legs on all four sides; the frame's outside on the legs' outside; the top on the frame.
  const oh = { left: l[0] - t[0], right: t[1] - l[1], front: l[2] - t[2], back: t[3] - l[3] };
  const off = Object.entries(oh).filter(([, x]) => Math.abs(x - v("TOP_OVERHANG")) > TOL).map(([k]) => tell(tops, `${k} overhang`));
  const flush = [0, 1, 2, 3].every((i) => Math.abs(fr[i]! - l[i]!) <= TOL);
  const seat = t[4] - fr[5];
  out.push({ rule: "R31", name: OVER, state: off.length || !flush || Math.abs(seat) > TOL ? "FAIL" : "PASS",
    measured: `left ${n3(oh.left)}, right ${n3(oh.right)}, front ${n3(oh.front)}, back ${n3(oh.back)}; the frame ${flush ? "flush with" : "not flush with"} the legs' outer faces; top ${n3(seat)} above the frame`,
    expected: `${n3(v("TOP_OVERHANG"))} on all four sides; the frame's outer faces on the legs'; the top on the frame (0.000)`,
    parts: [...off, ...(flush ? [] : [tell(rails.map((r) => r!), "frame not flush with the legs")]), ...(Math.abs(seat) > TOL ? [tell(tops, "top not on the frame")] : [])] });

  // The open spans along the frame: between the short rails' inside faces, split by the cross rails.
  const [, , left, right] = rails.map((r) => worldBox(r!));
  const cross = solids.filter((p) => /^frame\.cross\.\d+$/.test(p.role)).map((p) => worldBox(p)).sort((a, b) => a[0] - b[0]);
  const edges = [left![1], ...cross.flatMap((b) => [b[0], b[1]]), right![0]];
  const spans: [number, number][] = [];
  for (let i = 0; i < edges.length; i += 2) spans.push([edges[i]!, edges[i + 1]!]);
  const wide = spans.filter(([a, b]) => b - a > v("LT_MAX_SPAN") + TOL);
  out.push({ rule: "LT 2", name: SPAN, state: wide.length ? "FAIL" : "PASS",
    measured: `${spans.length} open span${spans.length === 1 ? "" : "s"} of ${[...new Set(spans.map(([a, b]) => fmtInches(b - a)))].join(", ")}${cross.length ? ` between ${cross.length} cross rail${cross.length === 1 ? "" : "s"}` : ""}`,
    expected: `every span ${fmtInches(v("LT_MAX_SPAN"))} or under (Leg tables 2: a sofa table's cross rails, as an earlier one)`, parts: wide.map(([a, b]) => tell([rail("front")!, rail("back")!], `a ${fmtInches(b - a)} span`)) });

  // R17.
  if (!kind || !["coffee", "end", "sofa"].includes(kind)) {
    out.push({ rule: "R17", name: GUS, state: "SKIP", measured: "the table's kind (coffee, end or sofa) was not given, so its gusset count is not known", expected: "" });
    return out;
  }
  const gussets = solids.filter((p): p is SheetPart => p.shape === "sheet" && seg(p.role)[1] === "gusset");
  const grain = tops[0]!.grain === "lengthwise" ? tops[0]!.place.x : tops[0]!.place.y;
  // [the rail, the axis of its inside face (0 x, 1 y), where that face is, the axis it runs along]
  const faces: Record<(typeof sides)[number], [Box, number, number, number]> = {
    front: [worldBox(rail("front")!), 1, worldBox(rail("front")!)[3], 0], back: [worldBox(rail("back")!), 1, worldBox(rail("back")!)[2], 0],
    left: [worldBox(rail("left")!), 0, worldBox(rail("left")!)[1], 1], right: [worldBox(rail("right")!), 0, worldBox(rail("right")!)[0], 1],
  };
  const per = (s: (typeof sides)[number]) => s === "left" || s === "right" ? 2
    : kind === "sofa" ? spans.reduce((n, [a, b]) => n + Math.ceil((b - a) / v("LT_GUSSET_PITCH") - 1e-9), 0) : 3;
  const count: Record<string, number> = { front: 0, back: 0, left: 0, right: 0 };
  const bad: string[] = [];
  for (const g of gussets) {
    const b = worldBox(g);
    if (g.stock !== "sheet 11ga" || g.outline?.id !== "top gusset") bad.push(say`${g}: not the shop's 11 ga gusset`);
    if (Math.abs(b[5] - t[4]) > TOL) bad.push(say`${g}: top face ${n3(t[4] - b[5])} below the top`);
    const edge = toWorld(g.place, [g.w / 2, g.h, 0]);
    const on = sides.find((s) => {
      const [rb, i, at, ax] = faces[s];
      return Math.abs(edge[i]! - at) < TOL && b[2 * ax]! >= rb[2 * ax]! - TOL && b[2 * ax + 1]! <= rb[2 * ax + 1]! + TOL && b[5] <= rb[5] + TOL && b[4] >= rb[4] - TOL;
    });
    if (!on) { bad.push(say`${g}: long edge not on the inside face of a frame rail`); continue; }
    count[on]!++;
    const across = Math.abs(dot3(g.place.y, grain)) < 1e-9;
    if ((on === "front" || on === "back") && !across) bad.push(say`${g}: slot runs with the grain on a long rail`);
  }
  for (const s of sides) if (count[s] !== per(s)) bad.push(tell([rail(s)!], `${count[s]} on the ${s} rail, ${per(s)} wanted`));
  out.push({ rule: "R17", name: GUS, state: bad.length ? "FAIL" : "PASS",
    measured: `${sides.map((s) => `${s} ${count[s]}`).join(", ")} (a ${kind} table, ${fmtInches(t[1] - t[0])} x ${fmtInches(t[3] - t[2])}); ${gussets.length} gussets, all 11 ga shop gussets flush under the top, slots across the grain on the long rails${bad.length ? " except as listed" : ""}`,
    expected: kind === "sofa" ? `on each long rail one per ${fmtInches(v("LT_GUSSET_PITCH") / IN_PER_FT)} ft of each open span, rounded up (${per("front")}); 2 on each short rail (Leg tables 3)` : "3 on each long rail, 2 on each short rail (Leg tables 3)", parts: bad });
  return out;
}

/**
 * A leg table's lower shelf (R42, Brandon's fit rules of 18 Nov; Leg tables 4 and 5), found by role: shelf.low, its ledgers
 * ledger.low.F/B/L/R, the low frame low.rail.*, the legs frame.leg.*. The shelf lies wholly between the legs, so it is never
 * notched (R42a): 1/4 off the legs at each end, 1/8 under the depth between them. A wood shelf sits on the ledgers, their tops
 * flush with the low frame's top; a 16 ga shelf's top is flush with the low frame's, the ledgers under it. The ledgers: one under
 * each end, the depth between the legs less 2, centred; one along the front and the back, 2 short of the space between the legs
 * (R42's MUST), each against a low rail's inside face, each top at the shelf's underside.
 */
function legTableShelf(solids: Solid[], expects: string[]): Check[] {
  const FIT = "Lower shelf fits between the legs, never notched", LED = "Lower shelf ledgers";
  const shelf = solids.find((p) => p.role === "shelf.low");
  if (!shelf) {
    if (expects.includes("shelf.low")) return [FIT, LED].map((name) => ({ rule: "R42", name, state: "FAIL" as const, measured: "no lower shelf (no part with the role shelf.low)", expected: "the shelf the table's lower level asks for" }));
    return [FIT, LED].map((name) => ({ rule: "R42", name, state: "N/A" as const, measured: "no lower shelf on this table (its lower level is none or a stretcher)", expected: "" }));
  }
  const legs = solids.filter((p) => seg(p.role)[0] === "frame" && seg(p.role)[1] === "leg" && seg(p.role)[3] !== "cap").map((p) => worldBox(p));
  const low = solids.filter((p) => seg(p.role)[0] === "low" && seg(p.role)[1] === "rail");
  if (legs.length !== 4 || !low.length) {
    const what = `${legs.length} legs and ${low.length} low frame rails found (roles frame.leg.*, low.rail.*)`;
    return [FIT, LED].map((name) => ({ rule: "R42", name, state: "SKIP" as const, measured: what, expected: "4 legs and the low frame" }));
  }
  const xm = (Math.min(...legs.map((b) => b[0])) + Math.max(...legs.map((b) => b[1]))) / 2, ym = (Math.min(...legs.map((b) => b[2])) + Math.max(...legs.map((b) => b[3]))) / 2;
  const wl = Math.max(...legs.filter((b) => b[1] < xm).map((b) => b[1])), wr = Math.min(...legs.filter((b) => b[0] > xm).map((b) => b[0]));
  const yf = Math.max(...legs.filter((b) => b[3] < ym).map((b) => b[3])), yb = Math.min(...legs.filter((b) => b[2] > ym).map((b) => b[2]));
  const lowTop = Math.max(...low.map((p) => worldBox(p)[5]));
  const sb = worldBox(shelf);
  const wood = shelf.shape === "panel";
  const fit: string[] = [];
  const want = { left: wl + v("FLOOR_END_PLAY"), right: wr - v("FLOOR_END_PLAY"), depth: yb - yf - v("FLOOR_DEPTH_UNDER") };
  if (Math.abs(sb[0] - want.left) > TOL || Math.abs(sb[1] - want.right) > TOL) fit.push(tell([shelf], `ends ${n3(sb[0] - wl)} and ${n3(wr - sb[1])} off the legs, wanted ${n3(v("FLOOR_END_PLAY"))}`));
  if (Math.abs(sb[3] - sb[2] - want.depth) > TOL) fit.push(tell([shelf], `${fmtInches(sb[3] - sb[2])} deep, wanted ${fmtInches(want.depth)} (${asSize(v("FLOOR_DEPTH_UNDER"))} under the ${fmtInches(yb - yf)} between the legs)`));
  if (sb[2] < yf - TOL || sb[3] > yb + TOL) fit.push(tell([shelf], "runs past the legs front or back (it would need a notch, R42a)"));
  const seat = wood ? sb[4] - lowTop : sb[5] - lowTop;
  if (Math.abs(seat) > TOL) fit.push(tell([shelf], wood ? `its underside ${n3(seat)} off the low frame's top` : `its top ${n3(seat)} off the low frame's top`));
  const out: Check[] = [{ rule: "R42", name: FIT, state: fit.length ? "FAIL" : "PASS",
    measured: `${wood ? "wood" : "16 ga"} shelf ${fmtInches(sb[1] - sb[0])} x ${fmtInches(sb[3] - sb[2])} between legs ${fmtInches(wr - wl)} x ${fmtInches(yb - yf)} apart inside, ${wood ? "on the ledgers at" : "its top flush with"} the low frame's top`,
    expected: `${asSize(v("FLOOR_END_PLAY"))} off the legs at each end, ${asSize(v("FLOOR_DEPTH_UNDER"))} under the depth between them, wholly between the legs (R42, R42a)`, parts: fit }];
  const lg = (k: string) => solids.find((p) => p.role === `ledger.low.${k}`);
  const ledgers = ["F", "B", "L", "R"].map(lg);
  const lbad: string[] = [];
  if (ledgers.some((x) => !x)) lbad.push(tell([shelf], `${ledgers.filter(Boolean).length} of 4 ledgers (ledger.low.F, B, L, R)`));
  else {
    const [F, B, Lt, R] = ledgers.map((p) => worldBox(p!));
    const longWant = wr - wl - v("LEDGER_LONG_SHORT"), endWant = yb - yf - v("LEDGER_UNDER"), long = v("LEDGER_LONG_SHORT") / 2, end = v("LEDGER_UNDER") / 2;
    for (const [at, [k, b, len, a0, a1, i]] of ([["front", F!, longWant, wl + long, wr - long, 0], ["back", B!, longWant, wl + long, wr - long, 0], ["left", Lt!, endWant, yf + end, yb - end, 2], ["right", R!, endWant, yf + end, yb - end, 2]] as const).entries()) {
      if (Math.abs(b[i + 1]! - b[i]! - len) > TOL || Math.abs(b[i]! - a0) > TOL || Math.abs(b[i + 1]! - a1) > TOL) lbad.push(tell([ledgers[at]!], `${k} ledger ${fmtInches(b[i + 1]! - b[i]!)}, wanted ${fmtInches(len)}, ${asSize(i ? end : long)} short of each end`));
      if (Math.abs(b[5] - sb[4]) > TOL) lbad.push(tell([ledgers[at]!], `${k} ledger's top ${n3(b[5] - sb[4])} off the shelf's underside`));
    }
    if (Math.abs(F![2] - yf) > TOL || Math.abs(B![3] - yb) > TOL || Math.abs(Lt![0] - wl) > TOL || Math.abs(R![1] - wr) > TOL) lbad.push(tell(ledgers.map((p) => p!), "a ledger not against its low rail's inside face"));
  }
  out.push({ rule: "R42", name: LED, state: lbad.length ? "FAIL" : "PASS",
    measured: `${ledgers.filter(Boolean).length} ledgers: ${fmtInches(wr - wl - v("LEDGER_LONG_SHORT"))} front and back, ${fmtInches(yb - yf - v("LEDGER_UNDER"))} at the ends, under the shelf`,
    expected: `1x1x1/8 angle: the front and back ${asSize(v("LEDGER_LONG_SHORT"))} short of the space between the legs, the ends the depth less ${asSize(v("LEDGER_UNDER"))}, each against a low rail, its top at the shelf's underside (R42)`, parts: lbad });
  return out;
}

/**
 * The interior of chunk 5d, found by role (floor.*, divider.*, back.backer) and measured against the frame it sits in
 * (face.*, back.* frame members, side.rail.*): R42 and R57 (Brandon's fit rules of 18 Nov). Floor panels 1/8 under the
 * depth ID between the face frame and the back frame, 1/4 off the inside of the side rails at the ends, split under each
 * divider with 1/16 between panels; dividers 1/16 under the depth ID, on a bay stile's centre line, top at the stile top,
 * 1 up off the floor. Backer on the outside of the back frame, the frame opening plus 3/4 on every side, R0.25 corners,
 * 3/16 screw holes 1/4 in from its edges and along any back mid rail, at most 16 apart (more only up the back stiles), 2 cord holes.
 */
/** upper: how a case that hangs is named, or "": its backer stops under its 2x2 hanging rail (Dave 2026-12-10). */
function interiorChecks(solids: Solid[], expects: string[], choices: string[] = [], upper = ""): Check[] {
  const out: Check[] = [];
  const role = (p: { role: string }) => seg(p.role);
  const sheets = solids.filter((p): p is SheetPart & Solid => p.shape === "sheet");
  // A floor is 16 ga, or a 3/4 plank of the panel wood when the client asks (R42, R57; a board, 1/16 under the depth ID).
  const floors = solids.filter((p) => role(p)[0] === "floor" && (p.shape === "sheet" || p.shape === "panel")), dividers = sheets.filter((p) => role(p)[0] === "divider");
  /** How far under the depth ID a floor or shelf is cut (R42): steel 1/8; a plank floor 1/16, a wood shelf 5/16. */
  const under = (p: Solid, floor: boolean): [number, string] => p.shape !== "panel" ? [v("FLOOR_DEPTH_UNDER"), ""]
    : floor ? [v("PLANK_FLOOR_UNDER"), ` (a plank floor, ${asSize(v("PLANK_FLOOR_UNDER"))} under)`] : [v("PLANK_SHELF_UNDER"), ` (a wood shelf, ${asSize(v("PLANK_SHELF_UNDER"))} under)`];
  const frontFrame = solids.filter((p) => role(p)[0] === "face"), backFrame = solids.filter((p) => role(p)[0] === "back" && p.shape === "linear");
  const sideRails = solids.filter((p) => role(p)[0] === "side" && role(p)[1] === "rail");
  const box = (p: Solid) => worldBox(p);
  const nm = "Floor and dividers fit the case";
  const drawers = drawerFaces(solids);
  // A drawer stands over a floor or shelf panel when it overlaps it across the case and no face-frame rail runs between them:
  // a drawer row's 2x1 rail (Client A 3) closes the bays below it, so their floors and shelves are not under its drawers.
  const faceRails = frontFrame.filter((p) => role(p)[1] === "rail").map(box);
  const overPanel = (d: DrawerFace, b: Box) => b[0] < d.box[1] - TOL && d.box[0] < b[1] - TOL
    && !faceRails.some((r) => r[4] >= b[5] - TOL && r[5] <= d.box[4] + 0.25 + TOL && r[0] < Math.min(b[1], d.box[1]) - TOL && Math.max(b[0], d.box[0]) < r[1] - TOL);
  // A part the design must have that is not built fails, never N/A (QA 2026-12-09, M13).
  if (!floors.length && expects.includes("floor")) out.push({ rule: "R42", name: nm, state: "FAIL", measured: "no floor (no part with the role floor.*)", expected: "a 16 ga floor under every bay that does not hold drawers" });
  else if (!floors.length && !dividers.length && !drawers.length) out.push({ rule: "R42", name: nm, state: "N/A", measured: "no floor or dividers", expected: "" });
  else if (!frontFrame.length || !backFrame.length || !sideRails.some((p) => role(p)[2] === "L") || !sideRails.some((p) => role(p)[2] === "R")) {
    out.push({ rule: "R42", name: nm, state: "SKIP", measured: "no face frame, back frame or side rails found (roles face.*, back.*, side.rail.L.*, side.rail.R.*)", expected: "" });
  } else {
    const bad: string[] = [];
    const y0 = Math.max(...frontFrame.map((p) => box(p)[3])), y1 = Math.min(...backFrame.map((p) => box(p)[2])), id = y1 - y0;
    const x0 = Math.max(...sideRails.filter((p) => role(p)[2] === "L").map((p) => box(p)[1])), x1 = Math.min(...sideRails.filter((p) => role(p)[2] === "R").map((p) => box(p)[0]));
    const fl = floors.map((p) => ({ p, b: box(p) })).sort((a, b) => a.b[0] - b.b[0]);
    const dv = dividers.map((p) => ({ p, b: box(p), c: (box(p)[0] + box(p)[1]) / 2 })).sort((a, b) => a.c - b.c);
    for (const { p, b } of fl) {
      const [u, why] = under(p, true);
      if (Math.abs(b[3] - b[2] - (id - u)) > TOL || b[2] < y0 - TOL || b[3] > y1 + TOL) bad.push(say`${p}: ${fmtInches(b[3] - b[2])} deep in a ${fmtInches(id)} depth ID, wanted ${fmtInches(id - u)} inside it${why}`);
    }
    // The bays between the dividers (one with none); no floor under drawers (R42), so a bay with drawers has no panel.
    for (const { p, b } of fl) {
      const d = drawers.find((q) => overPanel(q, b));
      if (d) bad.push(say`${p}: under the drawers in ${d} (R42: no floor under drawers)`);
    }
    const segs = layout(x0, x1, dv);
    // A bay whose appliance stands on the room floor has no floor (the client's choice, Client C v8; Dave 2026-12-10).
    const onFloor = new Set(choices.filter((c) => c.startsWith("on_floor:")).map((c) => +c.slice(9) - 1));
    // A compartment holds drawers when a drawer stands over its floor line (the bottom rail's top) with no face rail between.
    const zFloor = Math.min(...faceRails.map((r) => r[5]));
    const have = segs.map((g, i) => !drawers.some((d) => d.cx > g.a && d.cx < g.b && overPanel(d, [g.a, g.b, 0, 0, zFloor, zFloor])) && !(segs.length === dv.length + 1 && onFloor.has(i)));
    if (fl.length !== have.filter(Boolean).length) bad.push(tell(fl.map((f) => f.p), `${fl.length} floor panels with ${dv.length} dividers: one panel a bay between dividers, one panel with none${drawers.length ? ", none under drawers" : ""}`));
    else bad.push(...rowFit(fl, segs, have, x0, x1));
    const stiles = frontFrame.filter((p) => role(p)[1] === "stile" && /^\d+$/.test(role(p)[2] ?? ""));
    const floorTop = fl.length ? Math.max(...fl.map((f) => f.b[5])) : NaN;
    // Beside an end bay in its enclosure (Client B's fridge, the client's choice) the divider stands 1/2 off the floor (R67).
    const enclosed = new Set(choices.filter((c) => c.startsWith("enclosure:")).map((c) => +c.slice(10) - 1));
    const nb = segs.length === dv.length + 1 ? segs.length : 0;
    const besideEnclosure = (k: number) => nb > 0 && ((k === 0 && enclosed.has(0)) || (k === dv.length - 1 && enclosed.has(nb - 1)));
    for (const [k, { p, b, c }] of dv.entries()) {
      const st = stiles.find((s) => Math.abs((box(s)[0] + box(s)[1]) / 2 - c) <= TOL);
      if (!st) { bad.push(say`${p}: not behind a bay stile`); continue; }
      if (Math.abs(b[3] - b[2] - (id - v("DIVIDER_DEPTH_UNDER"))) > TOL || b[2] < y0 - TOL || b[3] > y1 + TOL) bad.push(say`${p}: ${fmtInches(b[3] - b[2])} deep, wanted ${fmtInches(id - v("DIVIDER_DEPTH_UNDER"))} inside the ${fmtInches(id)} depth ID`);
      // Beside a bay on the room floor the stile runs to the top; the divider stops under the depth rail tied to it, as at the stile top.
      const dr = solids.find((q) => /^depth\.rail\.\d+\.top$/.test(q.role) && Math.abs((box(q)[0] + box(q)[1]) / 2 - c) <= TOL);
      // Beside an enclosure there is no depth rail: the divider stops under the back top rail, as every divider's top is at the top rails.
      const btr = solids.find((q) => q.role === "back.rail.top");
      const stTop = dr ? box(dr)[4] : besideEnclosure(k) && btr ? box(btr)[4] : box(st)[5];
      if (Math.abs(b[5] - stTop) > TOL) bad.push(say`${p}: top ${n3(b[5] - stTop)} from the stile top`);
      if (besideEnclosure(k)) { if (Math.abs(b[4] - v("SHEET_OFF_FLOOR")) > TOL) bad.push(say`${p}: ${n3(b[4])} off the room floor beside an enclosure, wanted ${n3(v("SHEET_OFF_FLOOR"))}`); }
      else if (Number.isFinite(floorTop) && Math.abs(b[4] - floorTop - v("DIVIDER_UP")) > TOL) bad.push(say`${p}: ${n3(b[4] - floorTop)} up off the floor, wanted ${n3(v("DIVIDER_UP"))}`);
    }
    // The appliance each enclosure holds, as its liner names it ("16ga HRPO Fridge Liner L ...").
    const enclosedKinds = solids.filter((q) => /^appliance\.\d+\.liner\.L$/.test(q.role)).map((q) => (/HRPO (\w+) Liner/.exec(q.name)?.[1] ?? "appliance").toLowerCase());
    const beside = dv.some((_, k) => besideEnclosure(k)) ? `; the divider beside the ${enclosedKinds.join(" and ")}'s enclosure ${asSize(v("SHEET_OFF_FLOOR"))} off the floor (the client's choice)` : "";
    out.push({ rule: "R42", name: nm, state: bad.length ? "FAIL" : "PASS",
      measured: `${fl.length} floor panel${fl.length === 1 ? "" : "s"}, ${dv.length} divider${dv.length === 1 ? "" : "s"} in a ${fmtInches(id)} depth ID${bad.length ? "" : "; every one fits"}${drawers.length ? `; none under the ${drawers.length} drawer${drawers.length === 1 ? "" : "s"}` : ""}${beside}`,
      expected: `floor ${asSize(v("FLOOR_DEPTH_UNDER"))} under the depth ID, ${asSize(v("FLOOR_END_PLAY"))} off each side, ${asSize(v("FLOOR_SPLIT_GAP"))} apart under each divider; dividers ${asSize(v("DIVIDER_DEPTH_UNDER"))} under, top at the stile top, ${asSize(v("DIVIDER_UP"))} up off the floor`, parts: bad });
  }

  // Shelves (R42; Dave, 2026-12-08): each a 16 ga panel 1/8 under the depth ID behind the face frame, laid out across like the floor
  // at its own height (1/4 off a side, 1/16 apart straddling a divider, 1/4 off a divider with nothing beyond), never under drawers.
  // Its ledgers: since 10 Dec (Dave), measured below.
  // Steel shelves, or wood ones when the job asks (R42; Client A 9).
  const shelves = solids.filter((p) => role(p)[0] === "shelf" && (p.shape === "sheet" || p.shape === "panel"));
  const sn = "Shelves fit the case", ln = "Shelf ledgers";
  // A wall unit's shelves (Client E master vanity wall v2) wait on the same ledgers: steel behind its doors, wood in its open cubbies.
  const wallShelves = solids.filter((p) => role(p)[0] === "wall" && (role(p)[1] === "shelf" || role(p)[1] === "woodshelf"));
  // Each on two welded angle ledgers (Dave, 2026-12-10: "All shelves get welded in place"), under its ends, the top at its underside,
  // against a divider or the side posts.
  // Since 2026-12-11 (Dave, in a popup: "Yes, every shelf") one along its front and one along its back too, as every case shelf:
  // in the inch the end ledgers leave at the front and back between the posts, 1 short of each wall (side post or divider), 2 short
  // of the space (R42's MUST; Dave 2026-12-11, "2 short, as R42").
  if (wallShelves.length) {
    const allW = solids.filter((p) => role(p)[0] === "wall" && (role(p)[1] === "ledger" || role(p)[1] === "woodledger")).map((p) => ({ p, b: box(p), s: role(p)[4] }));
    const wl = allW.filter((l) => l.s === "L" || l.s === "R"), wEdge = allW.filter((l) => l.s === "F" || l.s === "B");
    const faces = solids.filter((p) => role(p)[0] === "wall" && (role(p)[1] === "divider" || role(p)[1] === "post")).flatMap((p) => [box(p)[0], box(p)[1]]);
    // Front to back between the posts: the front posts' back face, the back posts' front face.
    const fPost = solids.find((p) => p.role === "wall.post.FL"), bPost = solids.find((p) => p.role === "wall.post.BL");
    const iy0 = fPost ? box(fPost)[3] : NaN, iy1 = bPost ? box(bPost)[2] : NaN;
    const wbad: string[] = [];
    for (const p of wallShelves) {
      const b = box(p);
      const xl = Math.max(...faces.filter((x) => x <= b[0] + TOL)), xr = Math.min(...faces.filter((x) => x >= b[1] - TOL));
      for (const [edge, s] of [["front", "F"], ["back", "B"]] as const) {
        const under = wEdge.filter((l) => l.s === s && l.b[0] < b[1] && l.b[1] > b[0] && l.b[5] <= b[4] + TOL && l.b[5] > b[4] - 2);
        if (!under.length) { wbad.push(say`${p}: no ledger along its ${edge} edge`); continue; }
        const l = under.sort((m, n) => n.b[5] - m.b[5])[0]!, nm = l.p, len = l.p.shape === "linear" ? l.p.length : l.b[1] - l.b[0];
        if (Math.abs(l.b[5] - b[4]) > TOL) wbad.push(say`${nm}: its top ${(b[4] - l.b[5]).toFixed(3)} below the shelf`);
        const short = v("LEDGER_LONG_SHORT");
        if (Math.abs(len - (xr - xl - short)) > TOL) wbad.push(say`${nm}: ${fmtInches(len)} long, wanted ${fmtInches(xr - xl - short)} (${fmtInches(short)} short of the space, R42)`);
        else if (Math.abs(l.b[0] - (xl + short / 2)) > TOL) wbad.push(say`${nm}: ${(l.b[0] - xl).toFixed(3)} off its left wall, wanted ${fmtInches(short / 2)} short at each end`);
        const off = s === "F" ? l.b[2] - iy0 : iy1 - l.b[3];
        if (!(Math.abs(off) <= TOL)) wbad.push(say`${nm}: ${Math.abs(off).toFixed(3)} off the depth ID's ${edge}`);
      }
      for (const [end, xe] of [["left", b[0]], ["right", b[1]]] as const) {
        const under = wl.filter((l) => l.b[0] <= xe + TOL && l.b[1] >= xe - TOL && l.b[2] < b[3] && l.b[3] > b[2] && l.b[5] <= b[4] + TOL && l.b[5] > b[4] - 2);
        if (!under.length) { wbad.push(say`${p}: no ledger under its ${end} end`); continue; }
        const l = under.sort((m, n) => n.b[5] - m.b[5])[0]!;
        if (Math.abs(l.b[5] - b[4]) > TOL) wbad.push(say`${l.p}: its top ${(b[4] - l.b[5]).toFixed(3)} below the shelf`);
        const gap = Math.min(...faces.map((x) => Math.min(Math.abs(l.b[0] - x), Math.abs(l.b[1] - x))));
        if (gap > TOL) wbad.push(say`${l.p}: ${gap.toFixed(3)} off the divider or side it welds to`);
      }
    }
    out.push({ rule: "R42", name: "Wall unit shelf ledgers", state: wbad.length ? "FAIL" : "PASS",
      measured: `${wallShelves.length} wall unit shel${wallShelves.length === 1 ? "f" : "ves"}${wbad.length ? "" : `, each on 4 ledgers: one under each end against a divider or side, and one along its front and back, ${asSize(v("LEDGER_LONG_SHORT"))} short of the space`}`,
      expected: `a welded angle ledger under each end of every shelf, its top at the shelf's underside, against a divider or side (R42); and one along its front and back, ${asSize(v("LEDGER_LONG_SHORT") / 2)} short at each end (R42), at the edges of the depth between the posts (Dave 2026-12-11)`, parts: [...new Set(wbad)] });
  }
  // A plank floor stands on the same four ledgers as a shelf (Dave 2026-12-11, "As Client A's, on ledgers").
  const planks = floors.filter((p) => p.shape === "panel");
  if (!shelves.length && !planks.length) {
    out.push({ rule: "R42", name: sn, state: "N/A", measured: "no shelves", expected: "" });
    out.push({ rule: "R42", name: ln, state: "N/A", measured: "no shelves", expected: "" });
  } else if (!frontFrame.length || !backFrame.length || !sideRails.some((p) => role(p)[2] === "L") || !sideRails.some((p) => role(p)[2] === "R")) {
    out.push({ rule: "R42", name: sn, state: "SKIP", measured: "no face frame, back frame or side rails found (roles face.*, back.*, side.rail.L.*, side.rail.R.*)", expected: "" });
    out.push({ rule: "R42", name: ln, state: "SKIP", measured: `${shelves.length} shelves; their ledgers are not built yet`, expected: "" });
  } else {
    const bad: string[] = [];
    const y0 = Math.max(...frontFrame.map((p) => box(p)[3])), y1 = Math.min(...backFrame.map((p) => box(p)[2])), id = y1 - y0;
    const x0 = Math.max(...sideRails.filter((p) => role(p)[2] === "L").map((p) => box(p)[1])), x1 = Math.min(...sideRails.filter((p) => role(p)[2] === "R").map((p) => box(p)[0]));
    const dv = dividers.map((p) => ({ p, b: box(p), c: (box(p)[0] + box(p)[1]) / 2 })).sort((a, b) => a.c - b.c);
    const segs = layout(x0, x1, dv);
    const sh = shelves.map((p) => ({ p, b: box(p) }));
    for (const { p, b } of sh) {
      const [u, why] = under(p, false);
      if (Math.abs(b[3] - b[2] - (id - u)) > TOL || b[2] < y0 - TOL || b[3] > y1 + TOL) bad.push(say`${p}: ${fmtInches(b[3] - b[2])} deep in a ${fmtInches(id)} depth ID, wanted ${fmtInches(id - u)} inside it${why}`);
      const d = drawers.find((q) => overPanel(q, b));
      if (d) bad.push(say`${p}: under the drawers in ${d} (R42: no shelf under drawers)`);
    }
    // One row a height: the panels at the same top, left to right.
    const heights = [...new Set(sh.map((x) => Number(x.b[5].toFixed(4))))].sort((a, b) => a - b);
    for (const h of heights) {
      const row = sh.filter((x) => Math.abs(x.b[5] - h) < TOL).sort((a, b) => a.b[0] - b.b[0]);
      const have = segs.map((g) => row.some((x) => (x.b[0] + x.b[1]) / 2 > g.a && (x.b[0] + x.b[1]) / 2 < g.b));
      if (row.length !== have.filter(Boolean).length) bad.push(tell(row.map((f) => f.p), `${row.length} shelves at ${fmtInches(h)}: one panel a bay between dividers`));
      else bad.push(...rowFit(row, segs, have, x0, x1));
    }
    if (!shelves.length) out.push({ rule: "R42", name: sn, state: "N/A", measured: "no shelves", expected: "" });
    else out.push({ rule: "R42", name: sn, state: bad.length ? "FAIL" : "PASS",
      measured: `${shelves.length} shel${shelves.length === 1 ? "f" : "ves"} in a ${fmtInches(id)} depth ID${bad.length ? "" : "; every one fits"}`,
      expected: `16 ga ${asSize(v("FLOOR_DEPTH_UNDER"))} under the depth ID, or wood ${asSize(v("PLANK_SHELF_UNDER"))} under (R42, a per-job choice); behind the face frame, ${asSize(v("FLOOR_END_PLAY"))} off each side, ${asSize(v("FLOOR_SPLIT_GAP"))} apart under a divider or ${asSize(v("FLOOR_END_PLAY"))} off it with nothing beyond, none under drawers`, parts: bad });
    // Ledgers (Dave, 2026-12-10, prep question 8: copy the earlier builds): under each end of every shelf a 1x1x1/8 angle, front to
    // back, the depth ID less 2, centred, its top at the shelf's underside, against the divider or side it welds to.
    // The end ledgers (.L, .R) and, since 11 Dec (Dave: "Add front and back ledgers"), one along the front (.F) and back (.B), 2 short of the space (R42).
    const allLedgers = solids.filter((p) => role(p)[0] === "ledger").map((p) => ({ p, b: box(p), s: role(p)[3] }));
    const ledgers = allLedgers.filter((l) => l.s === "L" || l.s === "R");
    const edgeLedgers = allLedgers.filter((l) => l.s === "F" || l.s === "B");
    const walls = [x0, x1, ...dv.flatMap((d) => [d.b[0], d.b[1]])];
    const want = id - v("LEDGER_UNDER");
    const lbad: string[] = [];
    for (const { p, b } of [...sh, ...planks.map((q) => ({ p: q, b: box(q) }))]) {
      for (const [end, xe] of [["left", b[0]], ["right", b[1]]] as const) {
        const under = ledgers.filter((l) => l.b[0] <= xe + TOL && l.b[1] >= xe - TOL && l.b[2] < b[3] && l.b[3] > b[2] && l.b[5] <= b[4] + TOL && l.b[5] > b[4] - 2);
        if (!under.length) { lbad.push(say`${p}: no ledger under its ${end} end`); continue; }
        const l = under.sort((m, n) => n.b[5] - m.b[5])[0]!, nm = l.p, len = l.b[3] - l.b[2];
        if (Math.abs(l.b[5] - b[4]) > TOL) lbad.push(say`${nm}: its top ${(b[4] - l.b[5]).toFixed(3)} below the shelf`);
        if (Math.abs(len - want) > TOL) lbad.push(say`${nm}: ${fmtInches(len)} long, wanted ${fmtInches(want)} (the depth ID less ${asSize(v("LEDGER_UNDER"))})`);
        else if (Math.abs((l.b[2] + l.b[3]) / 2 - (y0 + y1) / 2) > TOL) lbad.push(say`${nm}: not centred front to back`);
        const gap = Math.min(...walls.map((x) => Math.min(Math.abs(l.b[0] - x), Math.abs(l.b[1] - x))));
        if (gap > TOL) lbad.push(say`${nm}: ${gap.toFixed(3)} off the divider or side it welds to`);
      }
      const wl = Math.max(...walls.filter((x) => x <= b[0] + TOL)), wr = Math.min(...walls.filter((x) => x >= b[1] - TOL));
      // A shelf past a side has no wall on that side to run its front and back ledgers to (found 10 Dec: it broke the check).
      if (!Number.isFinite(wl) || !Number.isFinite(wr)) { lbad.push(say`${p}: its ${Number.isFinite(wl) ? "right" : "left"} end past the side, with no wall to weld to`); continue; }
      for (const [edge, s] of [["front", "F"], ["back", "B"]] as const) {
        const under = edgeLedgers.filter((l) => l.s === s && l.b[0] < b[1] && l.b[1] > b[0] && l.b[5] <= b[4] + TOL && l.b[5] > b[4] - 2);
        if (!under.length) { lbad.push(say`${p}: no ledger along its ${edge} edge`); continue; }
        const l = under.sort((m, n) => n.b[5] - m.b[5])[0]!, nm = l.p, len = l.p.shape === "linear" ? l.p.length : l.b[1] - l.b[0];
        if (Math.abs(l.b[5] - b[4]) > TOL) lbad.push(say`${nm}: its top ${(b[4] - l.b[5]).toFixed(3)} below the shelf`);
        // R42's MUST: 2 short of the space between its walls, 1 short at each end (Dave 2026-12-11, "2 short, as R42").
        const short = v("LEDGER_LONG_SHORT");
        if (Math.abs(len - (wr - wl - short)) > TOL) lbad.push(say`${nm}: ${fmtInches(len)} long, wanted ${fmtInches(wr - wl - short)} (${fmtInches(short)} short of the space, R42)`);
        else if (Math.abs(l.b[0] - (wl + short / 2)) > TOL) lbad.push(say`${nm}: ${(l.b[0] - wl).toFixed(3)} off its left wall, wanted ${fmtInches(short / 2)} short at each end`);
        const off = s === "F" ? l.b[2] - y0 : y1 - l.b[3];
        if (Math.abs(off) > TOL) lbad.push(say`${nm}: ${Math.abs(off).toFixed(3)} off the depth ID's ${edge}`);
      }
    }
    out.push({ rule: "R42", name: ln, state: lbad.length ? "FAIL" : "PASS",
      measured: `${shelves.length} shel${shelves.length === 1 ? "f" : "ves"}${planks.length ? ` and ${planks.length} plank floor${planks.length === 1 ? "" : "s"}` : ""}${lbad.length ? "" : `, each on 4 ledgers: one under each end, ${fmtInches(want)} long, against a divider or side, and one along its front and back, ${asSize(v("LEDGER_LONG_SHORT"))} short of the space`}`,
      expected: `1x1x1/8 angle under each end of every shelf, front to back, the depth ID less ${asSize(v("LEDGER_UNDER"))}, centred, its top at the shelf's underside, against the divider or side (R42); and one along its front and back, ${asSize(v("LEDGER_LONG_SHORT") / 2)} short at each end (R42), at the depth ID's edges (Dave 2026-12-11)`, parts: [...new Set(lbad)] });
  }

  const backers = sheets.filter((p) => p.role === "back.backer");
  if (!backers.length && expects.includes("back.backer")) out.push({ rule: "R57", name: "Backer laps 3/4", state: "FAIL", measured: "no backer (no part with the role back.backer)", expected: "a closed back has a 16 ga backer on the outside of the back frame" });
  else if (!backers.length) out.push({ rule: "R57", name: "Backer laps 3/4", state: "N/A",
    measured: choices.includes("back_framed") ? "no backer: the back is framed panels like the sides (Client B kitchen 8)" : "no backer (the back is open)", expected: "" });
  else {
    const bad: string[] = [];
    const st = (k: string) => backFrame.find((p) => p.role === k);
    const [sl, sr, rb, rt] = ["back.stile.L", "back.stile.R", "back.rail.bottom", "back.rail.top"].map(st);
    if (!sl || !sr || !rb || !rt) out.push({ rule: "R57", name: "Backer laps 3/4", state: "SKIP", measured: "no back frame found (back.stile.L, back.stile.R, back.rail.bottom, back.rail.top)", expected: "" });
    else {
      // A kitchen upper's backer stops under its 2x2 hanging rail (lap 0 at the top); the rail, flush with the legs, is not the back frame's outside.
      const open = [box(sl)[1], box(sr)[0], box(rb)[5], box(rt)[4]], outside = Math.max(...backFrame.filter((p) => !(upper && p === rt)).map((p) => box(p)[3]));
      const L = v("BACKER_LAP"), e = v("BACKER_HOLE_EDGE");
      // The back bay stiles and the drawer row's stiles (back.stile.2, back.stile.row1).
      const innerStiles = backFrame.filter((p) => role(p)[1] === "stile" && /^(\d+|row\d+)$/.test(role(p)[2] ?? ""));
      // A cord hole is 2 (R62), or a size the job lists by position (Client A 15; intentOf's "cord_hole_d:" choices).
      const cordDs = [v("CORD_HOLE_D"), ...choices.filter((c) => c.startsWith("cord_hole_d:")).map((c) => Number(c.slice(12)))].filter((d, k, a) => a.indexOf(d) === k).sort((a, b) => a - b);
      const isCord = (h: { d: number }) => cordDs.some((d) => Math.abs(h.d - d) < 1e-9);
      for (const p of backers) {
        const b = box(p);
        const laps = [open[0]! - b[0], b[1] - open[1]!, open[2]! - b[4], b[5] - open[3]!];
        if (laps.some((x, k) => Math.abs(x - (upper && k === 3 ? 0 : L)) > TOL)) bad.push(say`${p}: laps ${laps.map(n3).join(", ")} (left, right, bottom, top), wanted ${n3(v("BACKER_LAP"))}${upper ? ", 0.000 at the top under the hanging rail" : ""}`);
        if (Math.abs(b[2] - outside) > TOL) bad.push(say`${p}: not on the outside of the back frame`);
        if (stock(p.stock).id !== "sheet 16ga") bad.push(say`${p}: ${stock(p.stock).label}, not 16 ga`);
        if (Math.abs(p.r - v("BACKER_R")) > 1e-9) bad.push(say`${p}: R${p.r} corners, wanted R${v("BACKER_R")}`);
        const screws = p.holes.filter((h) => Math.abs(h.d - v("BACKER_HOLE_D")) < 1e-9), cords = p.holes.filter(isCord);
        const other = p.holes.filter((h) => !screws.includes(h) && !cords.includes(h));
        if (other.length) bad.push(say`${p}: ${other.length} holes neither ${asSize(v("BACKER_HOLE_D"))} screw holes nor ${cordDs.map((d) => fmtInches(d)).join(" or ")} cord holes`);
        bad.push(...backerCuts(p, screws, cords, backFrame));
        // Every edge: holes 1/4 in, one at each corner, at most 16 apart; and a row the same along every back mid rail, on its centre
        // line (R57: "plus any back mid rail"; the drawer row's back rail, a stacked case's back mid rail). Any other screw hole sits up a back stile.
        const midRails = backFrame.filter((q) => role(q)[1] === "rail" && role(q)[2] !== "top" && role(q)[2] !== "bottom" && box(q)[4] > b[4] && box(q)[5] < b[5]);
        type Line = [string, (h: { x: number; y: number }) => boolean, (h: { x: number; y: number }) => number, number];
        const lines: Line[] = [
          ["bottom edge", (h) => Math.abs(h.y - e) < 1e-6, (h) => h.x, p.w], ["top edge", (h) => Math.abs(h.y - (p.h - e)) < 1e-6, (h) => h.x, p.w],
          ["left edge", (h) => Math.abs(h.x - e) < 1e-6, (h) => h.y, p.h], ["right edge", (h) => Math.abs(h.x - (p.w - e)) < 1e-6, (h) => h.y, p.h],
          ...midRails.map((q): Line => { const y = (box(q)[4] + box(q)[5]) / 2 - b[4]; return [`${q.name}`, (h) => Math.abs(h.y - y) < 1e-6, (h) => h.x, p.w]; })];
        for (const [edge, on, along, len] of lines) {
          const at = screws.filter(on).map(along).sort((a, b) => a - b);
          const gaps = at.slice(1).map((x, k) => x - at[k]!);
          if (at.length < 2 || Math.abs(at[0]! - e) > 1e-6 || Math.abs(at[at.length - 1]! - (len - e)) > 1e-6 || gaps.some((g) => g > v("BACKER_HOLE_MAX") + 1e-6)) {
            bad.push(say`${p}: ${edge} holes at ${at.map(n3).join(", ") || "none"}, wanted ${asSize(e)} in from each corner and at most ${asSize(v("BACKER_HOLE_MAX"))} apart`);
          }
        }
        const stileX = innerStiles.map((s) => (box(s)[0] + box(s)[1]) / 2 - b[0]);
        const loose = screws.filter((h) => !lines.some(([, on]) => on(h)) && !stileX.some((x) => Math.abs(h.x - x) < 1e-6));
        if (loose.length) bad.push(say`${p}: ${loose.length} screw holes off the edges and the back stiles`);
      }
      const p0 = backers[0]!;
      out.push({ rule: "R57", name: "Backer laps 3/4", state: bad.length ? "FAIL" : "PASS",
        measured: `${backers.length} backer, ${fmtInches(p0.w)} x ${fmtInches(p0.h)} on a ${fmtInches(open[1]! - open[0]!)} x ${fmtInches(open[3]! - open[2]!)} opening; ${p0.holes.filter((h) => Math.abs(h.d - v("BACKER_HOLE_D")) < 1e-9).length} screw holes, ${p0.holes.filter(isCord).length} cord holes${p0.slots?.length ? `, ${p0.slots.length} slot${p0.slots.length === 1 ? "" : "s"}` : ""}${upper ? ", stopping under the hanging rail (a kitchen upper)" : ""}`,
        expected: `opening + ${asSize(L)} every side, outside the back frame, 16 ga, R${v("BACKER_R")} corners, ${asSize(v("BACKER_HOLE_D"))} holes ${asSize(e)} in at most ${asSize(v("BACKER_HOLE_MAX"))} apart; `
          + "each cord hole and slot wholly on the backer, clear of the screw holes and each other, not cutting into the back frame (touching it is allowed)", parts: bad });
    }
  }
  return out;
}

/**
 * R57, R62 (Client A 15): the backer's cord holes and slots, each wholly on the backer, clear of its screw holes and of each other,
 * and not cutting into a back frame member, touching one allowed (Client A's tower holes at x 6 and 36 touch its stiles). Each is
 * a rectangle in world x and z (a hole's is its centre) grown by its radius; two meet when their rectangles are closer than
 * their radii added. Named by world x and z, as the job gives them. Off the backer first, then into each other, then the frame.
 */
function backerCuts(p: SheetPart, screws: SheetPart["holes"], cords: SheetPart["holes"], backFrame: Solid[]): string[] {
  type Cut = { what: string; x0: number; x1: number; z0: number; z1: number; r: number };
  const world = (x: number, y: number) => { const w = toWorld(p.place, [x, y, 0]); return [w[0], w[2]] as const; };
  const cut = (what: (x: number, z: number) => string, x: number, y: number, a: number, b: number, r: number): Cut => {
    const [p0, p1] = [world(x - a, y - b), world(x + a, y + b)], [cx, cz] = world(x, y);
    return { what: what(cx, cz), x0: Math.min(p0[0], p1[0]), x1: Math.max(p0[0], p1[0]), z0: Math.min(p0[1], p1[1]), z1: Math.max(p0[1], p1[1]), r };
  };
  const at = (x: number, z: number) => `x ${decimal(x)}, z ${decimal(z)}`;
  const apart = (s: Omit<Cut, "what" | "r">, q: Omit<Cut, "what" | "r">) => Math.hypot(Math.max(0, s.x0 - q.x1, q.x0 - s.x1), Math.max(0, s.z0 - q.z1, q.z0 - s.z1));
  const cuts = [
    ...cords.map((h) => cut((x, z) => `the ${fmtInches(h.d)}" cord hole at ${at(x, z)}`, h.x, h.y, 0, 0, h.d / 2)),
    ...(p.slots ?? []).map((s) => cut((x, z) => `the ${decimal(s.w)}x${decimal(s.h)} slot at ${at(x, z)}`, s.x, s.y, s.w / 2 - s.r, s.h / 2 - s.r, s.r)),
  ];
  const sheet = cut(() => "", p.w / 2, p.h / 2, p.w / 2, p.h / 2, 0);
  const out: string[] = [];
  for (const c of cuts) if (c.x0 - c.r < sheet.x0 + 1e-6 || c.x1 + c.r > sheet.x1 - 1e-6 || c.z0 - c.r < sheet.z0 + 1e-6 || c.z1 + c.r > sheet.z1 - 1e-6) out.push(say`${p}: ${c.what} is not wholly on the backer`);
  const screwCuts = screws.map((h) => cut((x, z) => `a ${asSize(v("BACKER_HOLE_D"))} screw hole at ${at(x, z)}`, h.x, h.y, 0, 0, h.d / 2));
  cuts.forEach((c, i) => {
    for (const s of screwCuts) if (apart(c, s) < c.r + s.r + 1e-6) out.push(say`${p}: ${c.what} runs into ${s.what}`);
    for (const q of cuts.slice(i + 1)) if (apart(c, q) < c.r + q.r + 1e-6) out.push(say`${p}: ${c.what} and ${q.what} run into each other`);
  });
  for (const c of cuts) {
    for (const m of backFrame) {
      const b = worldBox(m);
      if (apart(c, { x0: b[0], x1: b[1], z0: b[4], z1: b[5] }) < c.r - 1e-6) out.push(say`${p}: ${c.what} cuts into ${m}`);
    }
  }
  return out;
}

/**
 * R68: each door turned about its hinge pins (the bushings' centre line), its latch side coming out to the front, every 5 degrees
 * to 90; each drawer (face, its strap and the box's bodies; the slide plates stay) run straight out every 1/2 in to its slide's
 * length. Found by role: door.<d>.* less the tab welded to the stile, door.<d>.hinge.* for the pins; drawer.<k>.* less the plates.
 */
function travelCheck(parts: Part[], solids: Solid[], items: ItemPart[]): Check {
  const nm = "Doors and drawers clear their travel";
  const role = (p: { role: string }) => seg(p.role);
  const movers: Mover[] = [];
  const problems: string[] = [];
  const doorIds = [...new Set(solids.filter((p) => role(p)[0] === "door" && role(p)[2] === "tube").map((p) => role(p)[1]!))];
  const drawers = drawerFaces(solids);
  if (!doorIds.length && !drawers.length) return { rule: "R68", name: nm, state: "N/A", measured: "no doors or drawers", expected: "" };
  const swing = v("DOOR_SWING"), step = v("SWING_STEP");
  for (const d of doorIds) {
    const own = solids.filter((p) => p.role.startsWith(`door.${d}.`) && p.role !== `door.${d}.tab`);
    const tube = own.filter((p) => p.role.startsWith(`door.${d}.tube.`));
    const name = tube[0]?.name.match(/ - (Door(?: \S+)?) (Bottom|Top|Left|Right) /)?.[1] ?? `door ${d}`;
    const pins = items.filter((i) => i.role.startsWith(`door.${d}.hinge.`)).flatMap((i) => i.bodies ?? []).filter((b) => b.what === "bushing");
    if (!pins.length) { problems.push(tell(tube, `${name}: no hinges, so no swing`)); continue; }
    const px = pins.reduce((n, b) => n + (b.box[0] + b.box[1]) / 2, 0) / pins.length, py = pins.reduce((n, b) => n + (b.box[2] + b.box[3]) / 2, 0) / pins.length;
    const tb = union(tube.map((p) => worldBox(p)));
    // The latch side comes out toward -Y: a door hinged on its left turns clockwise seen from above.
    const sign = (tb[0] + tb[1]) / 2 > px ? -1 : 1;
    const samples = upTo(swing, step);
    // The door's bought bodies swing with it (M17): its glass, handle and magnet. Its own hinges are the pivot it turns on, neither
    // moving nor in the way: their bodies are boxes standing in for 0.51 round barrels, whose corners a turn about the pin grazes
    // (0.004 into the stile at 40 degrees on Client D's door), where the round barrels clear; where a hinge sits is R52's and R3's to check.
    // Every other door's hinges, and every other bought body, stand in the way like any part.
    const pivots = items.filter((i) => i.role.startsWith(`door.${d}.hinge.`)).map((i) => i.id);
    const bodies = movingBodies(items, `door.${d}.`, (i) => !pivots.includes(i.id));
    movers.push({ name, solids: own, bodies, pivots, samples, at: (t) => `at ${t} degrees`, move: (t) => aboutZ(px, py, sign * t).move, turn: (t) => aboutZ(px, py, sign * t).turn });
  }
  for (const dr of drawers) {
    const own = solids.filter((p) => p.role.startsWith(`drawer.${dr.key}.`) && !p.role.startsWith(`drawer.${dr.key}.plate.`));
    const slide = items.find((i) => i.role === `drawer.${dr.key}.slides`);
    const len = slide ? Number(slide.stock.replace(/^slide /, "")) : NaN;
    if (!Number.isFinite(len)) { problems.push(say`${dr}: no slides, so no travel`); continue; }
    const samples = upTo(len, v("TRAVEL_STEP"));
    // Its box and its handle run out with it (M17); the slides have no body.
    movers.push({ name: dr.name, solids: own, bodies: movingBodies(items, `drawer.${dr.key}.`, () => true), samples,
      at: (t) => `${fmtNum(t)} in out`, move: (t) => (p) => [p[0], p[1] - t, p[2]], turn: () => (q) => q });
  }
  const clashes = travel(parts, movers);
  const bad = [...problems, ...clashes.map((c) => tell(c.about.map((id) => ({ id })), `${c.mover} ${c.at}: ${c.what}into ${c.other} (${c.volume.toFixed(4)} in3, ${c.depth.toFixed(3)} deep)`))];
  return { rule: "R68", name: nm, state: bad.length ? "FAIL" : "PASS",
    measured: `${doorIds.length} door${doorIds.length === 1 ? "" : "s"} to ${swing} degrees, ${drawers.length} drawer${drawers.length === 1 ? "" : "s"} out the length of their slides; ${bad.length ? `${bad.length} in the way` : "nothing in the way"}`,
    expected: `every door to ${swing} degrees every ${step}, every drawer to its slide's length every ${fmtNum(v("TRAVEL_STEP"))} in, clear of every part that stays put`, parts: bad };
}
/** Every step from 0, and always the end itself, also when a shop's step does not divide it. */
const upTo = (end: number, st: number): number[] => [...Array.from({ length: Math.floor(end / st + 1e-9) + 1 }, (_, k) => k * st), ...(Math.abs(end / st - Math.round(end / st)) > 1e-9 ? [end] : [])];
const fmtNum = (x: number) => String(Number(x.toFixed(3)));
/** What a bought body is called in an R68 clash, by its item's stock. */
const bodyWord = (stockId: string) => stockId === "drawer box" ? "box " : stockId.startsWith("hinge") ? "hinge " : stockId.startsWith("handle") ? "handle "
  : stockId.startsWith("glass") ? "glass " : stockId.startsWith("magnet") ? "magnet " : "bought part ";
/** The bought bodies of the items under a role prefix that move with a door or drawer (QA 2026-12-09, M17). */
function movingBodies(items: ItemPart[], prefix: string, moves: (i: ItemPart, b: ItemBody) => boolean): Mover["bodies"] {
  return items.filter((i) => i.role.startsWith(prefix))
    .flatMap((i) => (i.bodies ?? []).filter((b) => moves(i, b)).map((b) => ({ name: b.name, box: b.box, item: i.id, what: bodyWord(i.stock) })));
}

/** The segments panels are laid out in across the case: between the sides and the dividers' centre lines, with each divider's thickness. */
interface Seg { a: number; b: number; k: number; ta: number; tb: number }
function layout(x0: number, x1: number, dv: { b: Box; c: number }[]): Seg[] {
  const cuts = [{ c: x0, t: 0 }, ...dv.map((d) => ({ c: d.c, t: d.b[1] - d.b[0] })), { c: x1, t: 0 }];
  return cuts.slice(1).map((e, k) => ({ a: cuts[k]!.c, b: e.c, k, ta: cuts[k]!.t, tb: e.t }));
}
/**
 * One row of panels (the floor, or the shelves at one height) across the segments that have one, left to right (R42; Dave,
 * 2026-12-08): 1/4 off a side; two panels 1/16 apart straddling a divider; 1/4 off a divider's face with nothing beyond it.
 */
function rowFit(row: { p: Solid; b: Box }[], segs: Seg[], have: boolean[], x0: number, x1: number): string[] {
  const bad: string[] = [];
  const play = v("FLOOR_END_PLAY"), gap = v("FLOOR_SPLIT_GAP");
  const want = segs.filter((g) => have[g.k]);
  row.forEach(({ p, b }, k) => {
    const g = want[k]!;
    if (g.k === 0) { if (Math.abs(b[0] - (x0 + play)) > TOL) bad.push(say`${p}: ${n3(b[0] - x0)} off the left side, wanted ${n3(play)}`); }
    else if (have[g.k - 1]) {
      const q = row[k - 1]!, d = b[0] - q.b[1], mid = (b[0] + q.b[1]) / 2;
      if (Math.abs(d - gap) > TOL || Math.abs(mid - g.a) > TOL) bad.push(say`${q.p} and ${p}: ${n3(d)} apart at ${n3(mid)}, wanted ${n3(gap)} under the divider at ${n3(g.a)}`);
    } else if (Math.abs(b[0] - (g.a + g.ta / 2) - play) > TOL) bad.push(say`${p}: ${n3(b[0] - (g.a + g.ta / 2))} off the divider at ${n3(g.a)}, wanted ${n3(play)} (nothing beyond it)`);
    if (g.k === segs.length - 1) { if (Math.abs(x1 - b[1] - play) > TOL) bad.push(say`${p}: ${n3(x1 - b[1])} off the right side, wanted ${n3(play)}`); }
    else if (!have[g.k + 1] && Math.abs(g.b - g.tb / 2 - b[1] - play) > TOL) bad.push(say`${p}: ${n3(g.b - g.tb / 2 - b[1])} off the divider at ${n3(g.b)}, wanted ${n3(play)} (nothing beyond it)`);
  });
  return bad;
}

/** Each drawer's face, found by role (drawer.<bay>-<row>.face.frame.*), named as its frame is ("Drawer Top"). */
interface DrawerFace { key: string; bay: string; name: string; made: Solid[]; box: Box; cx: number; cz: number }
function drawerFaces(solids: Solid[]): DrawerFace[] {
  const keys = [...new Set(solids.filter((p) => seg(p.role)[0] === "drawer" && seg(p.role)[2] === "face" && seg(p.role)[3] === "frame").map((p) => seg(p.role)[1]!))];
  return keys.map((key) => {
    const frame = solids.filter((p) => p.role.startsWith(`drawer.${key}.face.frame.`));
    const b = union(frame.map((p) => worldBox(p)));
    const name = frame[0]!.name.match(/ - (Drawer.*) (Bottom|Top|Left|Right) [\d.]+ LP$/)?.[1] ?? `drawer ${key}`;
    return { key, bay: key.split("-")[0]!, name, made: frame, box: b, cx: (b[0] + b[1]) / 2, cz: (b[4] + b[5]) / 2 };
  });
}

/**
 * The drawers of chunk 5c (case-goods-common section 3), found by role (drawer.<bay>-<row>.face.frame.*, .plate.L/R, .box,
 * .slides, .handle, .boxstrap; face.drawerrail.*, back.drawerrail.*) and measured against the face frame around each face:
 * R9 the face overlaps its opening 1/4 every side; R16 two 1/8 x 1-5/8 plates on the rail, against the stiles, the face-frame
 * depth - 1/2 long; R53 the box the plate opening - 13/32 wide, the opening - 1 tall, 1/2 above the rail, 12/15/18/21 deep on a
 * slide of its own length, behind the face frame and inside the back frame, its slide 1/2 longer from the face frame's front,
 * and the deepest that fits (Dave, 2026-12-08, 5c Q1); R37 faces graduated, the top 6-1/2 to 7-1/2; R38 the handle centred and
 * horizontal at the face's mid-height; section 3 a 1-1/2 strap under every box.
 */
function drawerChecks(solids: Solid[], items: ItemPart[], rules: readonly (readonly [string, string])[]): Check[] {
  const out: Check[] = [];
  const nm = (rule: string) => rules.find(([r]) => r === rule)![1];
  const faces = drawerFaces(solids);
  if (!faces.length) return rules.map(([rule, name]) => ({ rule, name, state: "N/A", measured: "no drawers", expected: "" }));
  const role = (p: { role: string }) => seg(p.role);
  const face = solids.filter((p) => role(p)[0] === "face" && p.shape === "linear");
  const back = solids.filter((p) => role(p)[0] === "back" && p.shape === "linear");
  if (!face.length || !back.length) return rules.map(([rule, name]) => ({ rule, name, state: "SKIP", measured: "no face frame or back frame found (roles face.*, back.*)", expected: "" }));
  const stiles = face.filter((p) => role(p)[1] === "stile"), rails = face.filter((p) => role(p)[1] === "rail" || role(p)[1] === "drawerrail");
  const faceFront = Math.min(...face.map((p) => worldBox(p)[2])), faceBack = Math.max(...face.map((p) => worldBox(p)[3]));
  const backOut = Math.max(...back.map((p) => worldBox(p)[3]));
  const depth = backOut - faceFront;
  const overlaps = (a: Box, b: Box, i: number) => a[i]! < b[i + 1]! - TOL && b[i]! < a[i + 1]! - TOL;
  // The opening the face frame leaves around each face: stiles left and right, rails below and above.
  const opening = (d: DrawerFace): Box | undefined => {
    const left = stiles.filter((p) => worldBox(p)[1] <= d.cx && overlaps(worldBox(p), d.box, 4)).map((p) => worldBox(p)[1]).sort((a, b) => b - a)[0];
    const right = stiles.filter((p) => worldBox(p)[0] >= d.cx && overlaps(worldBox(p), d.box, 4)).map((p) => worldBox(p)[0]).sort((a, b) => a - b)[0];
    const below = rails.filter((p) => worldBox(p)[5] <= d.cz && overlaps(worldBox(p), d.box, 0)).map((p) => worldBox(p)[5]).sort((a, b) => b - a)[0];
    const above = rails.filter((p) => worldBox(p)[4] >= d.cz && overlaps(worldBox(p), d.box, 0)).map((p) => worldBox(p)[4]).sort((a, b) => a - b)[0];
    return left === undefined || right === undefined || below === undefined || above === undefined ? undefined : [left, right, faceFront, faceBack, below, above];
  };

  // R9: the face overlaps its opening 1/4 on every side.
  const r9: string[] = [];
  for (const d of faces) {
    const o = opening(d);
    if (!o) { r9.push(say`${d}: no face-frame opening around it`); continue; }
    const ov = [o[0] - d.box[0], d.box[1] - o[1], o[4] - d.box[4], d.box[5] - o[5]];
    if (ov.some((x) => Math.abs(x - v("DOOR_OVERLAP")) > TOL)) r9.push(say`${d}: left ${n3(ov[0]!)}, right ${n3(ov[1]!)}, bottom ${n3(ov[2]!)}, top ${n3(ov[3]!)}`);
  }
  out.push({ rule: "R9", name: nm("R9"), state: r9.length ? "FAIL" : "PASS", measured: `${faces.length - r9.length} of ${faces.length} drawer faces`, expected: `${n3(v("DOOR_OVERLAP"))} on every side`, parts: r9 });

  // R16: two plates a drawer, 1/8 x 1-5/8, on the rail under the opening, against each stile, the face-frame depth - 1/2, 1/4 in from each face.
  const r16: string[] = [];
  let nPlates = 0;
  const wantLen = depth - v("SLIDE_PLATE_SHORT");
  for (const d of faces) {
    const o = opening(d);
    for (const s of ["L", "R"]) {
      const p = solids.find((q) => q.role === `drawer.${d.key}.plate.${s}`);
      if (!p) { r16.push(say`${d}: no ${s === "L" ? "left" : "right"} slide plate`); continue; }
      nPlates++;
      const b = worldBox(p), len = b[3] - b[2];
      if (stock(p.stock).id !== "slide plate 1/8x1-5/8" || Math.abs(b[1] - b[0] - v("SLIDE_PLATE_T")) > TOL || Math.abs(b[5] - b[4] - v("SLIDE_PLATE_H")) > TOL) r16.push(say`${p}: not a 1/8 x 1-5/8 plate standing on edge`);
      if (Math.abs(len - wantLen) > TOL || Math.abs(b[2] - faceFront - v("SLIDE_PLATE_SHORT") / 2) > TOL) r16.push(say`${p}: ${fmtInches(len)} long, wanted ${fmtInches(wantLen)} (the ${fmtInches(depth)} face-frame depth - ${asSize(v("SLIDE_PLATE_SHORT"))})`);
      if (!o) continue;
      if (Math.abs(b[4] - o[4]) > TOL) r16.push(say`${p}: ${n3(b[4] - o[4])} above its rail`);
      const off = s === "L" ? b[0] - o[0] : o[1] - b[1];
      if (Math.abs(off) > TOL) r16.push(say`${p}: ${n3(off)} off its stile`);
    }
  }
  out.push({ rule: "R16", name: nm("R16"), state: r16.length ? "FAIL" : "PASS",
    measured: `${nPlates} slide plates, ${fmtInches(wantLen)} long on a ${fmtInches(depth)} face-frame depth${r16.length ? "" : "; every one on its rail and against its stile"}`,
    expected: `2 a drawer, the face-frame depth - ${asSize(v("SLIDE_PLATE_SHORT"))}, on the rail, against the stile`, parts: r16 });

  // R53: the box from the plates and the opening; its depth one Brandon orders, on a slide of the same length, the deepest that fits.
  const r53: string[] = [];
  const sizes: string[] = [];
  const DEPTHS = Object.keys(ask(() => ({ ...SLIDE_BLANKS })) ?? {}).map(Number);
  for (const d of faces) {
    const box = items.find((i) => i.role === `drawer.${d.key}.box`), slide = items.find((i) => i.role === `drawer.${d.key}.slides`);
    const pl = solids.find((q) => q.role === `drawer.${d.key}.plate.L`), pr = solids.find((q) => q.role === `drawer.${d.key}.plate.R`);
    const o = opening(d);
    if (!box?.bodies?.length) { r53.push(say`${d}: no drawer box`); continue; }
    if (!pl || !pr || !o) { r53.push(say`${box}: no plates or opening to size it from`); continue; }
    const bb = union(box.bodies.map((b) => b.box));
    const between = worldBox(pr)[0] - worldBox(pl)[1], bw = bb[1] - bb[0], bh = bb[5] - bb[4], bd = bb[3] - bb[2];
    const wantW = between - v("BOX_W_UNDER"), wantH = o[5] - o[4] - v("BOX_H_UNDER");
    sizes.push(`${n3(bw)} wide on a ${n3(between)} plate opening, ${fmtInches(bd)} deep on ${slide?.stock.replace(/^slide /, "") ?? "no"} slides`);
    if (Math.abs(bw - wantW) > TOL || Math.abs((bb[0] + bb[1]) / 2 - (worldBox(pl)[1] + worldBox(pr)[0]) / 2) > TOL) r53.push(say`${box}: ${n3(bw)} wide, wanted ${n3(wantW)} (the ${n3(between)} between the plates - ${asSize(v("BOX_W_UNDER"))})`);
    if (Math.abs(bh - wantH) > TOL) r53.push(say`${box}: ${fmtInches(bh)} tall, wanted ${fmtInches(wantH)} (the ${fmtInches(o[5] - o[4])} opening - ${asSize(v("BOX_H_UNDER"))})`);
    if (Math.abs(bb[4] - o[4] - v("BOX_UP")) > TOL) r53.push(say`${box}: ${n3(bb[4] - o[4])} above its rail, wanted ${n3(v("BOX_UP"))}`);
    const sl = slide ? Number(slide.stock.replace(/^slide /, "")) : NaN;
    if (!DEPTHS.some((x) => Math.abs(x - bd) <= TOL)) r53.push(say`${box}: ${fmtInches(bd)} deep; boxes are 12, 15, 18 or 21`);
    if (!(Math.abs(sl - bd) <= TOL)) r53.push(say`${box}: ${fmtInches(bd)} deep on a ${Number.isFinite(sl) ? sl : "missing"} slide`);
    if (bb[2] < faceBack - TOL || bb[3] > backOut + TOL) r53.push(say`${box}: not between the back of the face frame and the back of the back frame`);
    if (bd + v("SLIDE_OVER_BOX") > depth + TOL) r53.push(say`${box}: its slide (${fmtInches(bd + v("SLIDE_OVER_BOX"))}) stands past the back of the ${fmtInches(depth)} frame`);
    const fits = DEPTHS.filter((x) => x <= backOut - faceBack + TOL && x + v("SLIDE_OVER_BOX") <= depth + TOL);
    const best = fits.length ? Math.max(...fits) : NaN;
    if (best > bd + TOL) r53.push(say`${box}: ${fmtInches(bd)} deep, but a ${best} box and its slide fit`);
  }
  const uniq = [...new Set(sizes)];
  out.push({ rule: "R53", name: nm("R53"), state: r53.length ? "FAIL" : "PASS", measured: `${faces.length} boxes: ${uniq.join("; ")}`,
    expected: `plate opening - ${asSize(v("BOX_W_UNDER"))} by the opening - ${asSize(v("BOX_H_UNDER"))}, ${asSize(v("BOX_UP"))} above the rail; the deepest of 12, 15, 18, 21 whose box and slide fit`, parts: r53 });

  // R37: per bay, faces graduated (none shorter than the one above it), the top 6-1/2 to 7-1/2.
  const r37: string[] = [];
  const stacks: string[] = [];
  // A drawer row across the top (Client A 3, roles drawer.row-*) is the top drawer of every column under it.
  const rowFaces = faces.filter((d) => d.bay === "row");
  const rowH = rowFaces.length ? rowFaces[0]!.box[5] - rowFaces[0]!.box[4] : undefined, rowBottom = rowFaces.length ? Math.min(...rowFaces.map((d) => d.box[4])) : Infinity;
  for (const bay of [...new Set(faces.map((d) => d.bay))].filter((b) => b !== "row")) {
    const col = faces.filter((d) => d.bay === bay).sort((a, b) => b.cz - a.cz);
    const under = rowH !== undefined && col[0]!.box[5] <= rowBottom + v("DRAWER_ROW_SLACK") + TOL;
    const hs = [...(under ? [rowH!] : []), ...col.map((d) => d.box[5] - d.box[4])];
    const list = `bay ${bay}: ${hs.map((h, k) => `${fmtInches(h)}${under && k === 0 ? " (the drawer row)" : ""}`).join(", ")} top to bottom`;
    stacks.push(list);
    if (hs.some((h, k) => k > 0 && h < hs[k - 1]! - TOL)) r37.push(tell(col, `${list}, not graduated (shortest on top)`));
    if (hs[0]! < v("DRAWER_TOP_MIN") - TOL || hs[0]! > v("DRAWER_TOP_MAX") + TOL) r37.push(tell(under ? rowFaces : [col[0]!], `bay ${bay}: top drawer ${fmtInches(hs[0]!)}, wanted ${asSize(v("DRAWER_TOP_MIN"))} to ${asSize(v("DRAWER_TOP_MAX"))}`));
  }
  if (rowFaces.length) {
    const hs = rowFaces.sort((a, b) => a.cx - b.cx).map((d) => d.box[5] - d.box[4]);
    stacks.push(`the drawer row: ${hs.map(fmtInches).join(", ")}`);
    if (hs.some((h) => h < v("DRAWER_TOP_MIN") - TOL || h > v("DRAWER_TOP_MAX") + TOL)) r37.push(tell(rowFaces, `the drawer row: ${hs.map(fmtInches).join(", ")}, wanted ${asSize(v("DRAWER_TOP_MIN"))} to ${asSize(v("DRAWER_TOP_MAX"))} (the top drawers)`));
  }
  out.push({ rule: "R37", name: nm("R37"), state: r37.length ? "FAIL" : "PASS", measured: stacks.join("; "), expected: `shortest on top, the top ${asSize(v("DRAWER_TOP_MIN"))} to ${asSize(v("DRAWER_TOP_MAX"))}`, parts: r37 });

  // R38: a drawer's handle centred on its face, the bar horizontal, at the face's mid-height, the posts on the face. A face wider
  // than 30 has two, each a quarter of the opening in from its side (Dave 2026-12-11, "Two handles over 30"; Client A's long drawers).
  const r38: string[] = [];
  let nh = 0;
  for (const d of faces) {
    const hds = items.filter((i) => i.role === `drawer.${d.key}.handle` || i.role.startsWith(`drawer.${d.key}.handle.`)).sort((a, b) => a.role.localeCompare(b.role));
    if (!hds.length) continue;
    const fw = d.box[1] - d.box[0], two = fw > v("DRAWER_TWO_HANDLES_OVER") + 1e-9, q = (fw - 2 * v("DOOR_OVERLAP")) / 4;
    const want = two ? [d.cx - q, d.cx + q] : [d.cx];
    nh += hds.length;
    if (hds.length !== want.length) { r38.push(say`${d}: ${hds.length} handle${hds.length === 1 ? "" : "s"} on a ${fmtInches(fw)} face, wanted ${two ? `two at the quarter points (over ${asSize(v("DRAWER_TWO_HANDLES_OVER"))})` : "one centred"}`); continue; }
    const bars = hds.map((hd) => ({ hd, bar: hd.bodies?.find((b) => b.what === "bar"), posts: hd.bodies?.filter((b) => b.what === "post") ?? [] }))
      .sort((a, b) => (a.bar ? a.bar.box[0] : 0) - (b.bar ? b.bar.box[0] : 0));
    bars.forEach(({ hd, bar, posts }, k) => {
      const who = two ? `${d.name} (${k ? "right" : "left"} handle)` : d.name;
      if (!bar || posts.length !== 2) { r38.push(tell([d, hd], `${who}: handle not placed`)); return; }
      const ext = [bar.box[1] - bar.box[0], bar.box[3] - bar.box[2], bar.box[5] - bar.box[4]];
      if (!(ext[0]! > ext[1]! && ext[0]! > ext[2]!)) r38.push(tell([d, hd], `${who}: handle not horizontal`));
      const dx = (bar.box[0] + bar.box[1]) / 2 - want[k]!, dz = (bar.box[4] + bar.box[5]) / 2 - d.cz;
      if (Math.abs(dx) > TOL) r38.push(tell([d, hd], `${who}: handle ${n3(dx)} off the face's ${two ? "quarter point" : "centre line"}`));
      if (Math.abs(dz) > TOL) r38.push(tell([d, hd], `${who}: handle ${n3(dz)} off the face's mid-height`));
      if (posts.some((b) => Math.abs(b.box[3] - d.box[2]) > TOL)) r38.push(tell([d, hd], `${who}: handle posts not on the face`));
    });
  }
  out.push(nh ? { rule: "R38", name: nm("R38"), state: r38.length ? "FAIL" : "PASS", measured: `${nh - new Set(r38.map((x) => x.split(":")[0])).size} of ${nh} drawer handles centred on the face (two at its quarter points over ${asSize(v("DRAWER_TWO_HANDLES_OVER"))}) at mid-height, horizontal`, expected: "every drawer handle", parts: r38 }
    : { rule: "R38", name: nm("R38"), state: "N/A", measured: "no drawer handles", expected: "" });

  // Section 3: a 1-1/2 strap under the box, on its centre line, the box's depth, tight to its underside.
  const cg3: string[] = [];
  for (const d of faces) {
    const box = items.find((i) => i.role === `drawer.${d.key}.box`), st = solids.find((q) => q.role === `drawer.${d.key}.boxstrap`);
    if (!st) { cg3.push(say`${d}: no strap under the box`); continue; }
    if (!box?.bodies?.length) continue;
    const bb = union(box.bodies.map((b) => b.box)), sb = worldBox(st);
    if (stock(st.stock).id !== "strap 1/8x1.5" || Math.abs(sb[5] - bb[4]) > TOL || Math.abs((sb[0] + sb[1]) / 2 - (bb[0] + bb[1]) / 2) > TOL || Math.abs(sb[2] - bb[2]) > TOL || Math.abs(sb[3] - bb[3]) > TOL) {
      cg3.push(say`${st}: not a 1/8 x 1-1/2 strap tight under the box on its centre line, the box's depth`);
    }
  }
  out.push({ rule: "CG 3", name: nm("CG 3"), state: cg3.length ? "FAIL" : "PASS", measured: `${faces.length - cg3.length} of ${faces.length} boxes with the strap under them`, expected: "every box", parts: cg3 });
  return out;
}

/**
 * A framed panel: its fill (one bed panel, a case good's boards, a mesh or HRPO sheet; or a bought lite of glass, whose body boxes
 * are in boxes), its frame and its straps.
 */
interface Framed { name: string; readonly made: Solid[]; kind: "wood" | "mesh" | "hrpo" | "glass"; boards: boolean; fill: Solid[]; boxes: Box[]; frame: Solid[]; straps: Solid[]; axes: [readonly number[], readonly number[]] }

function framedGroups(solids: Solid[], items: ItemPart[] = []): Framed[] {
  const out = new Map<string, Framed>();
  const panelPlane = (p: Solid): [readonly number[], readonly number[]] => [p.place.x, p.place.y];
  for (const p of solids) {
    const r = p.role;
    let prefix: string, framePre: string, strapPre: string, kind: "wood" | "mesh" | "hrpo" | "glass", boards = false;
    const plank = r.match(/^(.*)\.plank\.\d+$/), mesh = r.match(/^(.*)\.mesh$/), hrpo = r.match(/^(.*)\.hrpo$/);
    if (p.shape === "panel" && seg(r)[1] === "panel") { prefix = r; framePre = r.replace(/\.panel\./, ".frame.") + "."; strapPre = r.replace(/\.panel\./, ".strap.") + "."; kind = "wood"; }
    else if (p.shape === "panel" && plank) { prefix = plank[1]!; framePre = `${prefix}.frame.`; strapPre = `${prefix}.strap.`; kind = "wood"; boards = true; }
    else if (p.shape === "sheet" && mesh) { prefix = mesh[1]!; framePre = `${prefix}.frame.`; strapPre = `${prefix}.strap.`; kind = "mesh"; }
    else if (p.shape === "sheet" && hrpo) { prefix = hrpo[1]!; framePre = `${prefix}.frame.`; strapPre = `${prefix}.strap.`; kind = "hrpo"; }
    else continue;
    const g = out.get(prefix);
    if (g) { g.fill.push(p); continue; }
    out.set(prefix, { name: prefix, get made() { return [...this.frame, ...this.fill, ...this.straps]; }, kind, boards, fill: [p], boxes: [], axes: panelPlane(p),
      frame: solids.filter((q) => q.role.startsWith(framePre)), straps: solids.filter((q) => q.role.startsWith(strapPre)) });
  }
  // Glass is a bought item with no placement of its own: it is measured across its frame (a level member's length runs that way)
  // and up, from its body.
  for (const it of items) {
    if (!it.role.endsWith(".glass") || !it.bodies?.length) continue;
    const prefix = it.role.slice(0, -".glass".length);
    if (out.has(prefix)) continue;
    const frame = solids.filter((q) => q.role.startsWith(`${prefix}.frame.`));
    const level = frame.find((q) => Math.abs(q.place.x[2]) < 1e-9);
    const axes: [readonly number[], readonly number[]] = [level ? level.place.x.map(Math.abs) : [1, 0, 0], [0, 0, 1]];
    out.set(prefix, { name: prefix, get made() { return this.frame; }, kind: "glass", boards: false, fill: [], boxes: it.bodies.map((b) => b.box), axes,
      frame, straps: solids.filter((q) => q.role.startsWith(`${prefix}.strap.`)) });
  }
  return [...out.values()];
}

/** The [min, max] of parts' world boxes measured along a world direction. */
function rangeAlong(ps: Solid[], u: readonly number[]): [number, number] {
  const vals = ps.flatMap((f) => { const b = worldBox(f); const c: number[] = [];
    for (const x of [b[0], b[1]]) for (const y of [b[2], b[3]]) for (const z of [b[4], b[5]]) c.push(x * u[0]! + y * u[1]! + z * u[2]!); return c; });
  return [Math.min(...vals), Math.max(...vals)];
}
const extentAlong = (ps: Solid[], axes: [readonly number[], readonly number[]]): [number, number] => extentOf(ps.map((p) => worldBox(p)), axes);
/** The [min, max] of world boxes measured along a world direction. */
function boxRange(bs: Box[], u: readonly number[]): [number, number] {
  const vals = bs.flatMap((b) => { const c: number[] = [];
    for (const x of [b[0], b[1]]) for (const y of [b[2], b[3]]) for (const z of [b[4], b[5]]) c.push(x * u[0]! + y * u[1]! + z * u[2]!); return c; });
  return [Math.min(...vals), Math.max(...vals)];
}
const extentOf = (bs: Box[], axes: [readonly number[], readonly number[]]): [number, number] =>
  [boxRange(bs, axes[0])[1] - boxRange(bs, axes[0])[0], boxRange(bs, axes[1])[1] - boxRange(bs, axes[1])[0]];

/**
 * The fronts and sides of chunk 5b, found by role (door.<d>.tube.*, door.<d>.hinge.*, door.<d>.magnet,
 * door.<d>.tab, door.<d>.handle, door.<d>.box<k>.*, sidepanel.<s>.*), measured from the geometry, never
 * taken from the template's numbers: R8 doors flush with the legs, R9 overlap 1/4 on every side of the
 * opening the face frame leaves, R10 reveal 1-3/4 from the leg, R58 width, R52 hinge count and
 * spacing, R3 hinges on a 2x1 stile, R59 a catch on every door, R13 no handle on a mesh door, R34
 * side panels, R12 mesh only where it may go, and mesh diamonds tall.
 */
function frontChecks(solids: Solid[], items: ItemPart[], kitchen?: "base" | "upper"): Check[] {
  const out: Check[] = [];
  const role = (p: { role: string }) => seg(p.role);
  const legs = solids.filter((p) => role(p)[0] === "frame" && role(p)[1] === "leg");
  const front = legs.filter((p) => role(p)[2]?.startsWith("F"));
  const face = solids.filter((p) => role(p)[0] === "face");
  // A pair's centre tube (face.centre.*) stands in the opening like a stile: each door of the pair is 1/4 over it (R58, R9; Dave 2026-12-10).
  const stiles = face.filter((p) => role(p)[1] === "stile" || role(p)[1] === "centre"), rails = face.filter((p) => role(p)[1] === "rail");
  const ids = [...new Set(solids.filter((p) => role(p)[0] === "door" && role(p)[2] === "tube").map((p) => role(p)[1]!))];
  const doors = ids.map((d) => {
    const tube = solids.filter((p) => p.role.startsWith(`door.${d}.tube.`));
    const name = (tube[0]?.name.match(/ - (Door(?: \S+)?) (Bottom|Top|Left|Right) /)?.[1]) ?? `door ${d}`;
    return { d, name, made: tube, tube, box: union(tube.map((p) => worldBox(p))), hinges: items.filter((i) => i.role.startsWith(`door.${d}.hinge.`)) };
  });
  const none = (rule: string, nm: string, what: string) => out.push({ rule, name: nm, state: "N/A", measured: `no ${what}`, expected: "" });
  const overlaps = (a: Box, b: Box, i: number) => a[i]! < b[i + 1]! - TOL && b[i]! < a[i + 1]! - TOL;

  if (!doors.length) {
    for (const [rule, nm] of [["R8", "Doors flush with the legs (full overlay)"], ["R9", "Doors overlap their opening 1/4 on every side"], ["R10", "Reveal 1-3/4 from the leg to the door edge"],
      ["R58", "No single door wider than 30"], ["R52", "Hinges: 2 a door (3 over 60), 2-1/2 from the ends"], ["R3", "Hinges only on a 2x1 stile"], ["R59", "A catch on every door"],
      ["R13", "No handle on a mesh door"], ["R38", "Handle on the latch tube at mid-height, vertical"]] as const) none(rule, nm, "doors");
  } else {
    // R8: the door's front face on the front plane of the legs, its 1" frame filling the 1" recess to the face frame.
    if (!front.length) out.push({ rule: "R8", name: "Doors flush with the legs (full overlay)", state: "SKIP", measured: "no front legs found (role frame.leg.F*)", expected: "" });
    else {
      const legY = Math.min(...front.map((p) => worldBox(p)[2]));
      const faceY = face.length ? Math.min(...face.map((p) => worldBox(p)[2])) : NaN;
      const bad = doors.filter((d) => Math.abs(d.box[2] - legY) > TOL || Math.abs(d.box[3] - faceY) > TOL);
      out.push({ rule: "R8", name: "Doors flush with the legs (full overlay)", state: bad.length ? "FAIL" : "PASS",
        measured: `${doors.length - bad.length} of ${doors.length} doors with the face on the legs' front plane and the back on the face frame`, expected: "every door", parts: bad.map((d) => say`${d}: y ${n3(d.box[2])} to ${n3(d.box[3])}`) });
    }
    // R9: the opening is what the face frame leaves around the door's centre. A pair with no centre member (DECISIONS 2026-12-10
    // Client A 8, 2026-12-11) has another door between this one and the stile on its meeting side: there the two meet 1/8 apart
    // at the opening's centre, and a flange on one door's back laps behind the other, from 1/4 over the opening's bottom to 3/4
    // under its top, in place of the 1/4 overlap.
    const r9: string[] = [], r10: string[] = [];
    const bad9 = new Set<string>();
    let besideLeg = 0, meetings = 0;
    const meas: string[] = [], gaps: string[] = [];
    const flanges = solids.filter((p) => role(p)[0] === "door" && role(p)[2] === "flange" && role(p).length === 3);
    for (const d of doors) {
      const cx = (d.box[0] + d.box[1]) / 2, cz = (d.box[4] + d.box[5]) / 2;
      const left = stiles.filter((p) => worldBox(p)[1] <= cx && overlaps(worldBox(p), d.box, 4)).sort((a, b) => worldBox(b)[1] - worldBox(a)[1])[0];
      const right = stiles.filter((p) => worldBox(p)[0] >= cx && overlaps(worldBox(p), d.box, 4)).sort((a, b) => worldBox(a)[0] - worldBox(b)[0])[0];
      const below = rails.filter((p) => worldBox(p)[5] <= cz && overlaps(worldBox(p), d.box, 0)).sort((a, b) => worldBox(b)[5] - worldBox(a)[5])[0];
      const above = rails.filter((p) => worldBox(p)[4] >= cz && overlaps(worldBox(p), d.box, 0)).sort((a, b) => worldBox(a)[4] - worldBox(b)[4])[0];
      if (!left || !right || !below || !above) { r9.push(say`${d}: no face-frame opening around it`); bad9.add(d.name); continue; }
      const beside = (o: typeof d) => o !== d && overlaps(o.box, d.box, 4) && overlaps(o.box, d.box, 2);
      const meetL = doors.find((o) => beside(o) && o.box[1] <= d.box[0] + TOL && o.box[1] > worldBox(left)[1]);
      const meetR = doors.find((o) => beside(o) && o.box[0] >= d.box[1] - TOL && o.box[0] < worldBox(right)[0]);
      const ov = [meetL ? NaN : worldBox(left)[1] - d.box[0], meetR ? NaN : d.box[1] - worldBox(right)[0], worldBox(below)[5] - d.box[4], d.box[5] - worldBox(above)[4]];
      meas.push(...ov.filter((o) => !Number.isNaN(o)).map(n3));
      if (ov.some((o) => !Number.isNaN(o) && Math.abs(o - v("DOOR_OVERLAP")) > TOL)) {
        r9.push(say`${d}: ${ov.map((o, k) => `${["left", "right", "bottom", "top"][k]} ${Number.isNaN(o) ? "meets the other door" : n3(o)}`).join(", ")}`);
        bad9.add(d.name);
      }
      if (meetR) {
        meetings++;
        const o = meetR, gap = o.box[0] - d.box[1], meet = (d.box[1] + o.box[0]) / 2;
        const lo = worldBox(below)[5] + v("PAIR_FLANGE_BOTTOM"), hi = worldBox(above)[4] - v("PAIR_FLANGE_TOP");
        const pairWrong = (why: string) => { r9.push(why); bad9.add(d.name); bad9.add(o.name); };
        gaps.push(n3(gap));
        if (Math.abs(gap - v("DOOR_PAIR_GAP")) > TOL || Math.abs(meet - (worldBox(left)[1] + worldBox(right)[0]) / 2) > TOL) {
          pairWrong(say`${d} and ${o}: meet ${n3(gap)} apart, ${n3(meet - (worldBox(left)[1] + worldBox(right)[0]) / 2)} off the opening's centre; wanted ${n3(v("DOOR_PAIR_GAP"))} apart, centred`);
        }
        const fl = flanges.filter((p) => { const b = worldBox(p); return b[0] < meet - TOL && b[1] > meet + TOL && overlaps(b, d.box, 4); });
        if (!fl.length) pairWrong(say`${d} and ${o}: meet ${n3(gap)} apart with no centre member and no flange behind them`);
        for (const p of fl) {
          const b = worldBox(p), own = role(p)[1] === d.d ? d : role(p)[1] === o.d ? o : undefined, other = own === d ? o : d;
          // A full 1/2 laps the other door (DECISIONS 2026-12-11, "Lap a full 1/2"); the rest is welded on its own door's back.
          const on = own ? Math.min(b[1], own.box[1]) - Math.max(b[0], own.box[0]) : NaN, laps = Math.min(b[1], other.box[1]) - Math.max(b[0], other.box[0]);
          if (!own || !(on > TOL) || Math.abs(b[2] - d.box[3]) > TOL || Math.abs(b[4] - lo) > TOL || Math.abs(b[5] - hi) > TOL) {
            pairWrong(say`${p}: z ${n3(b[4])} to ${n3(b[5])}; wanted ${n3(lo)} to ${n3(hi)} (${asSize(v("PAIR_FLANGE_BOTTOM"))} over the opening's bottom, ${asSize(v("PAIR_FLANGE_TOP"))} under its top), on one door's back and lapping the other a full ${n3(v("PAIR_FLANGE_LAP"))}`);
          } else if (Math.abs(laps - v("PAIR_FLANGE_LAP")) > TOL) {
            pairWrong(say`${p}: laps the other door ${n3(laps)}; wanted ${n3(v("PAIR_FLANGE_LAP"))} (DECISIONS 2026-12-11)`);
          }
        }
      }
      // R10: beside an end stile, the door edge is 1-3/4 from the inside face of the leg (the 2" stile less the 1/4 overlap).
      for (const [st, edge, leg] of [[left, d.box[0], front.filter((p) => worldBox(p)[1] <= worldBox(left)[0] + TOL).sort((a, b) => worldBox(b)[1] - worldBox(a)[1])[0]],
        [right, d.box[1], front.filter((p) => worldBox(p)[0] >= worldBox(right)[1] - TOL).sort((a, b) => worldBox(a)[0] - worldBox(b)[0])[0]]] as const) {
        if (!/^face\.stile\.[LR]$/.test(st.role) || !leg || (st === left && meetL) || (st === right && meetR)) continue;
        besideLeg++;
        const lb = worldBox(leg), rv = edge < lb[0] ? lb[0] - edge : edge - lb[1];
        if (Math.abs(rv - v("DOOR_REVEAL")) > TOL) r10.push(say`${d}: ${n3(rv)} from the leg`);
      }
    }
    out.push({ rule: "R9", name: "Doors overlap their opening 1/4 on every side", state: r9.length ? "FAIL" : "PASS",
      measured: `${doors.length - bad9.size} of ${doors.length} doors; overlaps ${[...new Set(meas)].join(", ") || "none measured"}`
        + `${meetings ? `; ${meetings} pair${meetings === 1 ? "" : "s"} meeting ${[...new Set(gaps)].join(", ")} apart${r9.some((x) => /no flange/.test(x)) ? "" : " with a flange behind them"}` : ""}`,
      expected: `${n3(v("DOOR_OVERLAP"))} on every side${meetings ? `; a pair with no centre member meets ${n3(v("DOOR_PAIR_GAP"))} apart at the opening's centre, a flange on one door's back lapping the other` : ""}`, parts: r9 });
    if (besideLeg) out.push({ rule: "R10", name: "Reveal 1-3/4 from the leg to the door edge", state: r10.length ? "FAIL" : "PASS",
      measured: `${besideLeg - r10.length} of ${besideLeg} door edges beside a leg at ${n3(v("DOOR_REVEAL"))}`, expected: n3(v("DOOR_REVEAL")), parts: r10 });
    else none("R10", "Reveal 1-3/4 from the leg to the door edge", "door beside a leg");
    // R58: the widest single door is 30.
    const wide = doors.filter((d) => d.box[1] - d.box[0] > v("DOOR_MAX_W") + TOL);
    out.push({ rule: "R58", name: "No single door wider than 30", state: wide.length ? "FAIL" : "PASS",
      measured: `widest ${fmtInches(Math.max(...doors.map((d) => d.box[1] - d.box[0])))}`, expected: `${asSize(v("DOOR_MAX_W"))} or less`, parts: wide.map((d) => say`${d}: ${fmtInches(d.box[1] - d.box[0])}`) });
    // R52: 2 hinges a door, 3 when taller than 60; joints 2-1/2 from the door's top and bottom, a third centred.
    const r52: string[] = [];
    for (const d of doors) {
      const h = d.box[5] - d.box[4];
      const want = [d.box[4] + v("HINGE_FROM_END"), ...(h > v("HINGE_THIRD_OVER") ? [(d.box[4] + d.box[5]) / 2] : []), d.box[5] - v("HINGE_FROM_END")];
      const got = d.hinges.map((i) => i.bodies?.find((b) => b.what === "bushing")).map((b) => b ? (b.box[4] + b.box[5]) / 2 : NaN).sort((a, b) => a - b);
      if (got.length !== want.length || got.some((z, k) => !(Math.abs(z - want[k]!) <= TOL))) {
        r52.push(say`${d}: ${got.length} hinges at ${got.map((z) => n3(z - d.box[4])).join(", ")} up the door; wanted ${want.map((z) => n3(z - d.box[4])).join(", ")}`);
      }
    }
    out.push({ rule: "R52", name: "Hinges: 2 a door (3 over 60), 2-1/2 from the ends", state: r52.length ? "FAIL" : "PASS",
      measured: `${doors.length - r52.length} of ${doors.length} doors; ${doors.reduce((n, d) => n + d.hinges.length, 0)} hinges`, expected: `joints ${n3(v("HINGE_FROM_END"))} from the top and bottom, a third centred over ${asSize(v("HINGE_THIRD_OVER"))}`, parts: r52 });
    // R3: each hinge's frame half sits on the front face of a 2x1 stile, its door half on the door's edge.
    const r3: string[] = [];
    let nh = 0;
    for (const d of doors) for (const h of d.hinges) {
      nh++;
      const fh = h.bodies?.find((b) => b.what === "frame half"), dh = h.bodies?.find((b) => b.what === "door half");
      if (!fh || !dh) { r3.push(tell([h], `${h.role}: hinge bodies missing`)); continue; }
      const on = stiles.find((p) => { const b = worldBox(p); return Math.abs(fh.box[3] - b[2]) <= TOL && fh.box[0] >= b[0] - TOL && fh.box[1] <= b[1] + TOL && fh.box[4] >= b[4] - TOL && fh.box[5] <= b[5] + TOL; });
      if (!on) r3.push(tell([h], `${h.role}: frame half not on the face of a face-frame stile`));
      else if (!stock(on.stock).id.startsWith("tube 2x1")) r3.push(tell([h, on], `${h.role}: on ${on.name}, not a 2x1 stile`));
      if (!(Math.abs(dh.box[1] - d.box[0]) <= TOL || Math.abs(dh.box[0] - d.box[1]) <= TOL)) r3.push(tell([h], `${h.role}: door half not on the door's edge`));
    }
    out.push({ rule: "R3", name: "Hinges only on a 2x1 stile", state: r3.length ? "FAIL" : "PASS",
      measured: `${nh - r3.length} of ${nh} hinges on a 2x1 stile and the door's edge`, expected: "every hinge", parts: r3 });
    // R59: a magnet in the door, closing on a tab welded to the frame, or, with a steel shelf behind the door, on the shelf's front
    // edge at its height (section 6), the bolt run out to it.
    const r59: string[] = [];
    const shelvesIn = solids.filter((p) => role(p)[0] === "shelf");
    for (const d of doors) {
      const mag = items.find((i) => i.role === `door.${d.d}.magnet`)?.bodies?.find((b) => b.what === "magnet");
      // A flange pair's two magnets close on one tab welded under the rail (door.<a>-<b>.tab; Client A's tower, DECISIONS 2026-12-11).
      const shared = solids.find((p) => role(p)[0] === "door" && role(p)[2] === "tab" && role(p).length === 3 && role(p)[1]!.split("-").length === 2 && role(p)[1]!.split("-").includes(d.d));
      const tab = solids.find((p) => p.role === `door.${d.d}.tab`) ?? shared;
      if (!mag) { r59.push(say`${d}: no magnet`); continue; }
      const onShelf = shelvesIn.find((p) => { const b = worldBox(p); return Math.abs(b[2] - mag.box[3]) <= TOL && overlaps(b, mag.box, 0) && overlaps(b, mag.box, 4); });
      if ((!onShelf && Math.abs(mag.box[2] - d.box[3]) > TOL) || mag.box[2] < d.box[3] - TOL || mag.box[0] < d.box[0] - TOL || mag.box[1] > d.box[1] + TOL || mag.box[4] < d.box[4] - TOL || mag.box[5] > d.box[5] + TOL) r59.push(say`${d}: magnet not on the back of the door`);
      if (onShelf) {
        const sb = worldBox(onShelf);
        if (Math.abs((mag.box[4] + mag.box[5]) / 2 - (sb[4] + sb[5]) / 2) > TOL) r59.push(say`${d}: magnet not at the shelf's height`);
        continue;
      }
      if (!tab) { r59.push(say`${d}: nothing for the magnet to close on`); continue; }
      const tb = worldBox(tab);
      if (Math.abs(tb[2] - mag.box[3]) > TOL || !overlaps(tb, mag.box, 0) || !overlaps(tb, mag.box, 4)) r59.push(say`${d}: tab not behind the magnet`);
      if (tab === shared) {
        if (!rails.some((p) => { const b = worldBox(p); return Math.abs(tb[5] - b[4]) <= TOL && overlaps(tb, b, 0) && overlaps(tb, b, 2); })) r59.push(say`${d}: the pair's tab not welded under a rail`);
      } else if (!stiles.some((p) => { const b = worldBox(p); return (Math.abs(tb[1] - b[0]) <= TOL || Math.abs(tb[0] - b[1]) <= TOL) && overlaps(tb, b, 4) && overlaps(tb, b, 2); })) r59.push(say`${d}: tab not welded to a stile`);
    }
    out.push({ rule: "R59", name: "A catch on every door", state: r59.length ? "FAIL" : "PASS",
      measured: `${doors.length - r59.length} of ${doors.length} doors with a magnet closing on a tab or a shelf`, expected: "every door", parts: r59 });
    // R38 (Dave, 2026-12-08: "Latch side, mid-height"): a door's handle stands vertical on the latch tube's centre line, at the
    // door's mid-height, its posts on the door's face. The latch side is the side away from the hinges.
    const r38: string[] = [];
    let nHandles = 0;
    for (const d of doors) {
      const hd = items.find((i) => i.role === `door.${d.d}.handle`);
      if (!hd) continue;
      nHandles++;
      const bar = hd.bodies?.find((b) => b.what === "bar"), posts = hd.bodies?.filter((b) => b.what === "post") ?? [];
      if (!bar || posts.length !== 2) { r38.push(say`${d}: handle not placed`); continue; }
      const hingeX = d.hinges.flatMap((h) => h.bodies ?? []).map((b) => (b.box[0] + b.box[1]) / 2);
      const hingeLeft = hingeX.length ? hingeX.reduce((a, b) => a + b, 0) / hingeX.length < (d.box[0] + d.box[1]) / 2 : undefined;
      const latch = hingeLeft === undefined ? undefined : solids.find((p) => p.role === `door.${d.d}.tube.${hingeLeft ? "right" : "left"}`);
      if (!latch) { r38.push(say`${d}: no hinges, so no latch side`); continue; }
      const lb = worldBox(latch), cx = (lb[0] + lb[1]) / 2;
      const ext = [bar.box[1] - bar.box[0], bar.box[3] - bar.box[2], bar.box[5] - bar.box[4]];
      if (!(ext[2]! > ext[0]! && ext[2]! > ext[1]!)) r38.push(say`${d}: handle not vertical`);
      if (Math.abs((bar.box[0] + bar.box[1]) / 2 - cx) > TOL) r38.push(say`${d}: handle ${n3((bar.box[0] + bar.box[1]) / 2 - cx)} off the latch tube's centre line`);
      // A kitchen's (R38; Dave 2026-12-10, Client B kitchen question 5): the bar's end 1-3/4 from the door's top on a base, from its bottom on an upper.
      if (kitchen === "base") {
        const gap = d.box[5] - bar.box[5];
        if (Math.abs(gap - v("HANDLE_KITCHEN_END")) > TOL) r38.push(say`${d}: handle bar's top ${n3(gap)} below the door's top, wanted ${n3(v("HANDLE_KITCHEN_END"))} (a kitchen base)`);
      } else if (kitchen === "upper") {
        const gap = bar.box[4] - d.box[4];
        if (Math.abs(gap - v("HANDLE_KITCHEN_END")) > TOL) r38.push(say`${d}: handle bar's bottom ${n3(gap)} above the door's bottom, wanted ${n3(v("HANDLE_KITCHEN_END"))} (a kitchen upper)`);
      } else if (Math.abs((bar.box[4] + bar.box[5]) / 2 - (d.box[4] + d.box[5]) / 2) > TOL) r38.push(say`${d}: handle ${n3((bar.box[4] + bar.box[5]) / 2 - (d.box[4] + d.box[5]) / 2)} off the door's mid-height`);
      if (posts.some((b) => Math.abs(b.box[3] - d.box[2]) > TOL || b.box[0] < lb[0] - TOL || b.box[1] > lb[1] + TOL)) r38.push(say`${d}: handle posts not on the latch tube's face`);
    }
    if (nHandles) out.push({ rule: "R38", name: "Handle on the latch tube at mid-height, vertical", state: r38.length ? "FAIL" : "PASS",
      measured: `${nHandles - new Set(r38.map((x) => x.split(":")[0])).size} of ${nHandles} handles on the latch tube's centre line${kitchen ? `, the bar's end ${n3(v("HANDLE_KITCHEN_END"))} from the door's ${kitchen === "base" ? "top" : "bottom"} (a kitchen ${kitchen})` : " at the door's mid-height"}`, expected: "every handle", parts: r38 });
    else none("R38", "Handle on the latch tube at mid-height, vertical", "handles");

    // R13: a door whose panels are all mesh gets no handle (glass, a bought item, is not mesh: R61).
    const r13 = doors.filter((d) => {
      const fills = [...solids, ...items].filter((p) => new RegExp(`^door\\.${d.d}\\.box\\d+\\.(mesh|hrpo|glass|plank\\.\\d+)$`).test(p.role));
      return fills.length > 0 && fills.every((p) => p.role.endsWith(".mesh")) && items.some((i) => i.role === `door.${d.d}.handle`);
    });
    out.push({ rule: "R13", name: "No handle on a mesh door", state: r13.length ? "FAIL" : "PASS",
      measured: `${r13.length} all-mesh doors with a handle`, expected: "none", parts: r13.map((d) => d.name) });
  }

  // R34: each side panel is one mitred angle frame (no tube) filling the opening between the legs and side rails, its flange 1 in from the leg face.
  const sides = [...new Set(solids.filter((p) => role(p)[0] === "sidepanel").map((p) => role(p)[1]!))];
  if (!sides.length) none("R34", "Side panels: one angle frame, 1 in from the legs", "side panels");
  else {
    const r34: string[] = [];
    // A split side (tall dressers, side_split) is two side panels, below and above the side's 2x2 mid rail, each one angle frame.
    for (const s of sides) {
      const all = solids.filter((p) => p.role.startsWith(`sidepanel.${s}.`));
      if (all.some((p) => stock(p.stock).kind === "tube")) r34.push(tell(all, `side ${s}: a tube frame`));
      const split = all.some((p) => p.role.startsWith(`sidepanel.${s}.lower.`) || p.role.startsWith(`sidepanel.${s}.upper.`));
      const mid = solids.find((p) => p.role === `side.rail.${s}.mid`);
      if (split && !mid) { r34.push(tell(all, `side ${s}: split, but no mid rail between its panels`)); continue; }
      const halves: [string, string, string][] = split ? [[`sidepanel.${s}.lower.frame.`, "bottom", "mid"], [`sidepanel.${s}.upper.frame.`, "mid", "top"]] : [[`sidepanel.${s}.frame.`, "bottom", "top"]];
      for (const [pre, under, over] of halves) {
        const fr = all.filter((p) => p.role.startsWith(pre));
        if (fr.length !== 4 || fr.some((p) => stock(p.stock).kind !== "angle")) { r34.push(tell(all, `side ${s}: ${fr.length} frame members, not 4 angles`)); continue; }
        const b = union(fr.map((p) => worldBox(p)));
        const sideLegs = legs.filter((p) => (s === "L" ? worldBox(p)[0] <= b[0] : worldBox(p)[1] >= b[1]));
        const bot = solids.find((p) => p.role === `side.rail.${s}.${under}`), top = solids.find((p) => p.role === `side.rail.${s}.${over}`);
        if (!sideLegs.length || !bot || !top) { r34.push(tell(all, `side ${s}: legs or side rails not found`)); continue; }
        const lb = union(sideLegs.map((p) => worldBox(p)));
        const rec = s === "L" ? b[0] - lb[0] : lb[1] - b[1];
        const fronts = sideLegs.filter((p) => role(p)[2]?.startsWith("F")), backs = sideLegs.filter((p) => role(p)[2]?.startsWith("B"));
        const fills = [b[2] - union(fronts.map((p) => worldBox(p)))[3], union(backs.map((p) => worldBox(p)))[2] - b[3], b[4] - worldBox(bot)[5], worldBox(top)[4] - b[5]];
        if (Math.abs(rec - v("SIDE_RECESS")) > TOL) r34.push(tell(all, `side ${s}: flange ${n3(rec)} in from the leg face`));
        if (fills.some((x) => Math.abs(x) > TOL)) r34.push(tell(all, `side ${s}: frame does not fill the opening (${fills.map(n3).join(", ")})`));
      }
    }
    out.push({ rule: "R34", name: "Side panels: one angle frame, 1 in from the legs", state: r34.length ? "FAIL" : "PASS",
      measured: `${sides.length - new Set(r34.map((x) => x.split(":")[0])).size} of ${sides.length} side panels`, expected: `4 mitred angles filling the opening, flange ${n3(v("SIDE_RECESS"))} in, no tube`, parts: r34 });
  }

  // R12 and the diamonds (HANDOFF 4.1, R49b): mesh only on doors, hatches and side panels, never drawer faces or shelves; the long way of the diamonds vertical.
  const mesh = solids.filter((p): p is SheetPart => p.shape === "sheet" && (() => { const s = stock(p.stock); return s.kind === "sheet" && s.handCut === true; })());
  if (!mesh.length) { none("R12", "No mesh on drawer faces or shelves", "mesh"); none("4.3", "Mesh diamonds tall", "mesh"); }
  else {
    const where = mesh.filter((p) => ["drawer", "shelf"].includes(role(p)[0]!));
    out.push({ rule: "R12", name: "No mesh on drawer faces or shelves", state: where.length ? "FAIL" : "PASS",
      measured: `${mesh.length - where.length} of ${mesh.length} mesh sheets on doors, hatches or side panels`, expected: "every one", parts: where.map((p) => p.name) });
    const flat = mesh.filter((p) => { const ax: Vec3 | undefined = p.diamonds === "x" ? p.place.x : p.diamonds === "y" ? p.place.y : undefined; return !ax || Math.abs(Math.abs(ax[2]) - 1) > 1e-9; });
    out.push({ rule: "4.3", name: "Mesh diamonds tall", state: flat.length ? "FAIL" : "PASS",
      measured: `${mesh.length - flat.length} of ${mesh.length} mesh sheets with the long way of the diamonds vertical`, expected: "every sheet", parts: flat.map((p) => say`${p}${p.diamonds ? "" : " (diamond direction not set)"}`) });
  }
  return out;
}

export const failed = (cs: Check[]) => cs.filter((c) => c.state === "FAIL" || c.state === "SKIP");
/** What failed, and under a shop's own rules what could not be checked, which is no fail: it holds the piece up and says so. */
export const fails = (cs: Check[]): { bad: Check[]; notCovered?: Check[] } => activeRules() === GERARDEN ? { bad: failed(cs) }
  : { bad: cs.filter((c) => c.state === "FAIL"), notCovered: cs.filter((c) => c.state === "SKIP") };

/**
 * One checks row for each step that did not build (D6): a broken or waiting step FAILS and says why, a turned-off one is
 * N/A (it is on the list so nobody wonders where the part went; it is not a fault).
 */
export function stepChecks(steps: readonly StepInfo[]): Check[] {
  return steps.filter((s) => s.state !== "built").map((s) => s.state === "off"
    ? { rule: "STEP", name: stepWords.checkName(s.name), state: "N/A", measured: stepWords.off, expected: "" }
    : { rule: "STEP", name: stepWords.checkName(s.name), state: "FAIL", measured: s.state === "broken" ? s.why! : `${s.why}`, expected: stepWords.expected });
}
