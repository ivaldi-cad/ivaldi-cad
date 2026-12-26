// V1 item 5 (docs/V1.md): what the timeline screen asks of the exact-solid kernel. OpenCascade runs here, on this
// computer, not in the page, so the page sends a design and a part (to open it up into features) or a feature list
// (to replay it) and gets each step's status and its plain words back. Nothing is read from or written to disk.
// Step 2.37a: in the server this runs on threads beside the program (modeller.ts), so nobody waits behind a long build.
import { buildDesign, checkDesign, COUNTERSINK, decimal, Refusal, type DrawnHoleStep } from "@gerarden-cad/core";
import { isSolid } from "@gerarden-cad/geom";
import { askBeside, beside } from "./modeller.ts";

type Feature = import("@gerarden-cad/brep").Feature;
export interface StepOut { words: string; status: string; message?: string; volume?: number }
type Measure = import("@gerarden-cad/brep").Measure;
type Section = { area: number; box: Measure["box"] } | null;
/** `measure` is the part as built to the marker (null when no step built); `section` is there only when one was asked for. */
export interface TimelineAnswer { part?: string; features: Feature[]; steps: StepOut[]; measure: Measure | null; section?: Section }

/** Most steps one list may have: a part is a handful, so a list this long is a mistake or an attack. */
export const MOST_STEPS = 200;

const inches = (n: number) => `${Math.round(n * 10000) / 10000} in`;
/** A hole's wider top in words, after the hole's own. */
const top = (bore?: { d: number; depth: number }, sink?: { d: number; angle?: number }) =>
  bore ? `, counterbore ${inches(bore.d)} x ${inches(bore.depth)} deep` : sink ? `, countersink ${inches(sink.d)} at ${decimal(sink.angle ?? COUNTERSINK.angle)} degrees` : "";
/** One step in plain words, for its chip on the timeline. A drawn hole's wider top comes with its step (brep extrudeFeatures). */
export function stepWords(f: Feature & Pick<DrawnHoleStep, "counterbore" | "countersink">): string {
  switch (f.op) {
    case "extrude": return f.mode === "cut" ? `Cut ${inches(f.depth)} deep` : f.mode === "join" ? `Add ${inches(f.depth)}` : f.mode === "intersect" ? `Keep only the overlap, ${inches(f.depth)}` : `Push out ${inches(f.depth)}`;
    case "revolve": return f.mode === "cut" ? "Cut by turning" : "Turn into a solid";
    case "hole": return `Hole ${inches(f.d)}${f.depth === "through" ? ", through" : `, ${inches(f.depth)} deep`}${top(f.bore, f.sink)}`;
    case "drill": {
      const wider = top(f.counterbore, f.countersink);
      if (f.mirror) return `Drill 2 holes through (mirror at ${f.mirror.axis} = ${inches(f.mirror.at)})${wider}`;
      if (f.copies) return `Drill ${f.copies.row.n} holes through (row)${wider}`;
      const count = f.circles.length;
      return `Drill ${count} ${count === 1 ? "hole" : "holes"}${f.depth === "through" ? " through" : ` ${inches(f.depth)} deep`}${wider}`;
    }
    case "loft": return "Loft between sections";
    case "sweep": return "Sweep along a path";
    case "combine": return f.mode === "cut" ? `Cut away ${f.tool}` : f.mode === "intersect" ? `Keep the overlap with ${f.tool}` : `Join ${f.tool}`;
    case "fillet": return `Round edges ${inches(f.r)}`;
    case "chamfer": return `Chamfer edges ${inches(f.d)}`;
    case "shell": return `Hollow out, wall ${inches(f.thickness)}`;
  }
}

/** `checkFeature` is the engine's reader of one step, so a step is refused here in the same words as everywhere. */
function checkList(list: unknown, checkFeature: (step: unknown, i: number) => void): Feature[] {
  if (!Array.isArray(list)) throw new Refusal("Give a list of steps to build.");
  if (list.length > MOST_STEPS) throw new Refusal(`That list has ${list.length} steps; the most this builds is ${MOST_STEPS}.`);
  const steps = Array.from(list); // an empty place too, which forEach alone would step over
  steps.forEach(checkFeature);
  return steps as Feature[];
}

type Asked = { design?: unknown; part?: unknown; features?: unknown; upTo?: unknown; section?: unknown };
/** Opens a part of a design up into its steps, or replays a list given; `upTo` is the roll-back marker. gone: the one who asks has stopped waiting. */
export const timeline = async (o: Asked, gone?: AbortSignal): Promise<TimelineAnswer> => (beside() ? askBeside("timeline", o, gone) : built(o));

/** The build itself, in whichever program or thread asks. stop: asked before each step, and throws when nobody waits for the answer any more. */
export async function built(o: Asked, stop: () => void = () => {}): Promise<TimelineAnswer> {
  const brep = await import("@gerarden-cad/brep");
  let part: string | undefined, list: Feature[];
  if (o.features !== undefined) list = checkList(o.features, brep.checkFeature);
  else if (o.design && typeof o.part === "string" && o.part) {
    const found = buildDesign(checkDesign(o.design)).parts.filter(isSolid).find((p) => p.name === o.part);
    if (!found) throw new Refusal(`There is no part called ${o.part} in this design.`);
    part = found.name;
    list = brep.openUp(found);
  } else throw new Refusal("Give a design and a part to open up, or a list of steps to build.");
  if (list.length === 0) throw new Refusal("A list of steps needs at least one step.");
  const upTo = o.upTo;
  if (upTo !== undefined && typeof upTo !== "number") throw new Refusal(`The roll-back marker, upTo, is ${JSON.stringify(upTo)}. Give the number of the step to stop at, from 0 for the first.`);
  if (upTo !== undefined && (!Number.isInteger(upTo) || upTo < 0 || upTo >= list.length)) throw new Refusal(`There is no step ${upTo + 1} in this list of ${list.length}.`);
  const cut = o.section as { plane?: unknown; at?: unknown } | undefined;
  if (cut !== undefined && (!cut || !["XY", "XZ", "YZ"].includes(cut.plane as string) || typeof cut.at !== "number" || !Number.isFinite(cut.at))) throw new Refusal("A section needs a plane (XY, XZ or YZ) and a position in inches.");
  await brep.initKernel();
  // brep's replay(), with a look before each step at whether anyone still waits.
  const r: import("@gerarden-cad/brep").Replay = { steps: [], body: null };
  for (const [i, feature] of list.entries()) {
    stop();
    if (upTo !== undefined && i > upTo) r.steps.push({ feature, status: "rolled back" });
    else brep.replayStep(r, feature);
  }
  const section = cut && r.body ? brep.sectionAt(r.body, cut.plane as "XY" | "XZ" | "YZ", cut.at as number) : undefined;
  return { ...(part ? { part } : {}), features: list, measure: r.body ? brep.measure(r.body) : null, ...(section !== undefined ? { section } : {}), steps: r.steps.map((s) => ({ words: stepWords(s.feature), status: s.status, ...(s.message ? { message: s.message } : {}), ...(s.volume !== undefined ? { volume: s.volume } : {}) })) };
}
