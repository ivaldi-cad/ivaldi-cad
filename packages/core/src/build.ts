// Design file in, parts out. Overrides are applied after the template and are
// listed as edits; the rule checks (Phase 2) still run on the result.
import { checkDesign, Refusal, type Build, type CustomerNotes, type Design, type Override } from "./design.ts";
import type { Part } from "./part.ts";
import { resolveSizes } from "./sizes.ts";
import { templateKind } from "./kind.ts";
import { drawnParts } from "./drawn.ts";
import { standing } from "./sketch-face.ts";
import { keepSolids } from "./solids.ts";
import { walk, type StepInfo } from "./steps.ts";
import { oneReading } from "./templates/geom.ts";
import * as picket from "./templates/bed-picket.ts";
import * as platform from "./templates/bed-platform.ts";
import * as consoleCase from "./templates/console.ts";
import * as cabinet from "./templates/cabinet.ts";
import * as bar from "./templates/bar.ts";
import * as conference from "./templates/table-conference.ts";
import * as legTable from "./templates/table-leg.ts";
import * as blank from "./templates/blank.ts";

export const TEMPLATES: Record<string, (params: Record<string, unknown>, saved?: readonly Override[]) => Build> = {
  [picket.ID]: picket.build,
  [platform.ID]: platform.build,
  [consoleCase.ID]: consoleCase.build,
  [cabinet.ID]: cabinet.build,
  // Switched on 12 Dec 2026: Client C's v8 rebuilds and her shop drawing set checks out (DECISIONS 2026-12-10, Client C bar 2).
  [bar.ID]: bar.build,
  [conference.ID]: conference.build,
  [legTable.ID]: legTable.build,
  // END-RESULT B7: a design from scratch, every part drawn.
  [blank.ID]: blank.build,
};

/** The customer's lines. The customer signs the sizes in them, so they are written from the finished parts, moved and drawn ones too. */
const LINES: Record<string, (params: Record<string, unknown>, parts: readonly Part[]) => CustomerNotes> = {
  [picket.ID]: picket.customer, [consoleCase.ID]: consoleCase.customer, [cabinet.ID]: cabinet.customer, [bar.ID]: bar.customer,
};

export function buildDesign(input: unknown): Build & { design: Design } {
  const { design } = resolveSizes(checkDesign(input)); // it has refused one that lost its face
  const drawn = design.drawn && standing(design.drawn).drawn;
  return buildFrom(drawn === design.drawn ? design : { ...design, drawn });
}

/**
 * Builds a design that may have broken or turned-off steps: every step that builds is in the piece, with the role of its
 * place in the list, and `steps` says what became of each (steps.ts). For the screen only; shop files use buildDesign,
 * which refuses a broken step.
 */
export function buildAround(input: unknown): Build & { design: Design; steps: StepInfo[] } {
  const design = checkDesign(input, true);
  const { infos, drawn } = walk(design);
  const { params } = resolveSizes({ ...design, drawn: [] }).design; // a setting typed as a formula
  return Object.assign(buildFrom({ ...design, params, ...(design.drawn ? { drawn } : {}) }), { steps: infos });
}

function buildFrom(design: Design): Build & { design: Design } {
  const t = TEMPLATES[design.template];
  if (!t) throw new Refusal(`There is no template called "${design.template}". Known: ${Object.keys(TEMPLATES).join(", ")}.`);
  const out = t(design.params, design.overrides);
  for (const ov of design.overrides) applyOverride(out.parts, ov.part, ov.move);
  if (design.drawn?.length) {
    out.parts.push(...drawnParts(design.drawn, out.parts.length + 1));
    keepSolids(out.parts, design.drawn);
  }
  const lines = LINES[design.template], c = design.drawing?.customer;
  if (lines || c?.spec || c?.confirm) {
    // Written at their first read, as the shop's notes are (withNotes): only the papers read them, and a check builds a design three times (step 2.12).
    const made = out.customer;
    let kept: CustomerNotes | undefined;
    const written = (): CustomerNotes => {
      const base = (lines ? oneReading(() => lines(design.params, out.parts)) : made) ?? { spec: [], confirm: [] };
      return c?.spec || c?.confirm ? { spec: c.spec ?? base.spec, confirm: c.confirm ?? base.confirm } : base;
    };
    Object.defineProperty(out, "customer", { get: () => (kept ??= written()), enumerable: true, configurable: true });
  }
  return Object.assign(out, { design }); // not a copy: that would write the notes for every trial build, read or not
}

function applyOverride(parts: Part[], key: string, move: [number, number, number]): void {
  let hits = parts.filter((p) => p.role === key);
  if (hits.length === 0) hits = parts.filter((p) => p.name === key);
  if (hits.length === 0) throw new Refusal(`The override names "${key}", but no part has that name.`);
  if (hits.length > 1) throw new Refusal(`The override names "${key}", which fits ${hits.length} parts; use the part's role instead.`);
  const p = hits[0]!;
  if (p.shape === "item") throw new Refusal(`"${key}" is a bought item and has no position to move.`);
  const o = p.place.o;
  p.place = { ...p.place, o: [o[0] + move[0], o[1] + move[1], o[2] + move[2]] };
}

/**
 * What a design means to have, for the house-rule checks (QA 2026-12-09, M13
 * and M14), read from its template and parameters in this one place so every
 * caller (the app, the command, the job record, shop) tells the checks the
 * same: whether the piece hangs on a wall (R67 is then N/A), and the parts it
 * must have, by role prefix. A part it must have that is not built fails its
 * check instead of reading as N/A.
 */
/**
 * choices: a client's choices that leave a house rule, so the checks measure the choice and say so (Client C v8,
 * Dave 2026-12-10): "top_flush_ends" (R31), "no_toe" (R32), "on_floor:<bay>" for each bay whose appliance stands on
 * the room floor (bay counted from 1; R42 and R17).
 */
/** kitchen: a kitchen base or upper (the case's "kitchen"): its door handles sit near the door's top or bottom (R38; Dave 2026-12-10). */
export interface Intent { template: string; wallHung: boolean; expects: string[]; choices: string[]; kitchen?: "base" | "upper" }
export function intentOf(d: Pick<Design, "template" | "params">): Intent {
  const expects: string[] = [];
  if (templateKind(d.template) === "case") {
    const p = d.params as { back?: unknown; bays?: unknown };
    // A closed back is a 16 ga backer (R57). Drawers and appliances standing on the room floor have no floor panel (R42).
    if (p.back === "closed") expects.push("back.backer");
    const bays = Array.isArray(p.bays) ? (p.bays as { drawers?: unknown; appliance?: { on_floor?: unknown } }[]) : [];
    if (bays.some((b) => b?.drawers === undefined && b?.appliance?.on_floor !== true)) expects.push("floor");
  }
  const choices: string[] = [];
  if (templateKind(d.template) === "case") {
    const p = d.params as { top_flush_ends?: unknown; no_toe?: unknown; bays?: unknown };
    if (p.top_flush_ends === true) choices.push("top_flush_ends");
    if (p.no_toe === true) choices.push("no_toe");
    // A case that hangs without being a kitchen's (Client A's wall display, 2026-12-11).
    if ((p as { hang?: unknown }).hang === true) choices.push("hang");
    // A hutch standing on a base (Client A 5): no toe, its legs on plates on the base's top.
    if ((p as { standing?: unknown }).standing === true) choices.push("standing");
    // On casters (R56; Client B kitchen 9): no toe, the legs on their caster plates; R56's own check runs.
    if ((p as { casters?: unknown }).casters !== undefined) choices.push("casters");
    // A framed back where the back is seen (Client B kitchen 8): no backer.
    if ((p as { back?: unknown }).back === "framed") choices.push("back_framed");
    // Lights, asked per job (R63; Client A 11): R63's check runs on a lit case, even one whose light parts were taken away.
    if ((p as { lights?: unknown }).lights !== undefined) choices.push("lights");
    const bays = Array.isArray(p.bays) ? (p.bays as { appliance?: { on_floor?: unknown; enclosure?: unknown } }[]) : [];
    bays.forEach((b, i) => { if (b?.appliance?.on_floor === true) choices.push(`on_floor:${i + 1}`); });
    // Client B's fridge enclosure (Dave 2026-12-10): its divider stands 1/2 off the floor.
    bays.forEach((b, i) => { if (b?.appliance?.on_floor === true && b.appliance.enclosure === true) choices.push(`enclosure:${i + 1}`); });
    // Cord holes by position (Client A 15): each size the job lists besides the 2 of R62, so the backer check knows them.
    const holes = (p as { cord_holes?: unknown }).cord_holes;
    for (const h of Array.isArray(holes) ? holes as { d?: unknown }[] : []) {
      if (typeof h?.d === "number" && Number.isFinite(h.d) && !choices.includes(`cord_hole_d:${h.d}`)) choices.push(`cord_hole_d:${h.d}`);
    }
  }
  // A leg table (DECISIONS 2026-12-11, Leg tables 1 to 7): its kind sets its gusset count (R17), and its lower level what it must have.
  if (d.template === legTable.ID) {
    const { kind, lower } = legTable.lowerOf(d.params);
    choices.push(`kind:${kind}`);
    if (lower === "shelf" || lower === "steel") expects.push("shelf.low");
    if (lower === "stretcher") expects.push("stretcher.spine");
  }
  const intent: Intent = { template: d.template, wallHung: templateKind(d.template) === "wall", expects, choices };
  const k = (d.params as { kitchen?: unknown }).kitchen;
  if (templateKind(d.template) === "case" && (k === "base" || k === "upper")) intent.kitchen = k;
  // A kitchen upper hangs on the wall (Dave 2026-12-10): R67 (sheets 1/2 off the floor) does not apply.
  if (intent.kitchen === "upper" || choices.includes("hang")) intent.wallHung = true;
  return intent;
}
