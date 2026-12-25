// Step 3.1a: a flange (a bent up edge) by command and by AI. drawn-commands.ts adds, changes and takes it out as it does a plate;
// this file only reads the flange's own values and says what the plate is cut from. What a flange may be, its flat and its
// refusals are core's (sheet.ts, flat.ts): there is no rule here.
import { buildAround, checkKept, decimal, EDGES, fractionWithDecimal, Refusal, weight, type Design, type SheetPart } from "@gerarden-cad/core";
import { size } from "./drawn-commands.ts";
import type { Answer } from "./index.ts";
import { oneOf, put, same, text, type Takes } from "./solid-commands.ts";

type Fields = Record<string, unknown>;
const FLANGE: Takes = {
  reads: { plate: (b, t) => text(b, t), edge: (b, t) => oneOf(b, t, same(...EDGES)), height: size, angle: size, way: (b, t) => oneOf(b, t, same("up", "down")), from: size, to: size },
  need: { plate: 'plate="Base"', edge: "edge=bottom", height: "height=2" }, // CAD: an example line
};
/** What is asked for and has no box, on screen or in a design file: where it comes from instead. */
const NOT_TYPED: [RegExp, string][] = [
  [/^(r|radius|inside_?r(adius)?|k)$/, "the inside radius and the K factor are the bend table's row for the plate's steel, and the answer says them."],
  [/^(reliefs?|corners?|gap)$/, "core cuts the reliefs, one thickness wide, and rounds a corner where two flanges meet. To hold a flange short of an end, use from= and to=."],
];

/** The step with what was typed in it. A new one is kept in one order, so the same flange is the same letters however it was typed. */
export function flangeStep(step: Fields, words: [string, string][], adding: boolean): void {
  for (const [key] of words) for (const [is, why] of NOT_TYPED) if (is.test(key)) throw new Refusal(`"${String(step.name)}": ${key}= is not typed: ${why}`);
  put("flange", step, words, adding, FLANGE);
  for (const end of ["from", "to"]) if (step[end] === 0) delete step[end]; // the whole edge, as when it was never said
  if (!adding) return;
  const { kind, name, ...rest } = step;
  for (const key of Object.keys(rest)) delete step[key];
  for (const key of Object.keys(FLANGE.reads)) if (rest[key] !== undefined) step[key] = rest[key];
}

/** What a plate is cut from, as the cut list and the laser file have it: nothing when the plate makes no part. */
function flatOf(d: Design, plate: string) {
  const role = `drawn.${d.drawn!.findIndex((s) => s.name === plate) + 1}`;
  const part = buildAround(checkKept(d)).parts.find((p): p is SheetPart => p.role === role && p.shape === "sheet");
  if (!part) return undefined;
  const bent = part.sheetMetal, { w, h } = bent?.flat ?? part;
  return {
    plate, w, h, sizeText: `${fractionWithDecimal(w)} x ${fractionWithDecimal(h)}`, weightLb: weight(part),
    ...(bent ? { insideRadius: bent.geom.row.inside_r, k: bent.geom.row.k } : {}), folds: bent?.flat.bends ?? [], ...(bent ? { note: bent.bendNote } : {}),
  };
}

/** The answer of a save, with the flat of each plate the flange is or was on, before and after. name: the flange as it is called now, or none when it was taken out. */
export function withFlats(answer: Answer, old: Design, plates: string[], name: string | undefined): Answer {
  const next = answer.json.design as Design, flats = (d: Design) => [...new Set(plates)].flatMap((p) => flatOf(d, p) ?? []);
  const before = flats(old), after = flats(next), at = (p: readonly [number, number]) => p.map((n) => decimal(n)).join(", ");
  const says = (f: (typeof after)[number]) => `${f.sizeText}, ${f.weightLb.toFixed(2)} lb`;
  const said = after.flatMap((f) => {
    const was = before.find((b) => b.plate === f.plate);
    return [`  ${f.plate}, cut flat: ${says(f)}${was ? ` (was ${says(was)})` : ""}${f.k === undefined ? "" : `, inside radius ${decimal(f.insideRadius!)}, K ${decimal(f.k)}`}`,
      ...f.folds.map((b) => `    fold line of the ${b.edge} flange: ${b.way} ${decimal(b.angle)} degrees, from ${at(b.a)} to ${at(b.b)} from the flat's lower left`), ...(f.note ? [`    ${f.note}`] : [])];
  });
  if (next.drawn?.find((s) => s.name === name)?.off) said.push(`  "${name}" is turned off, so it is not in the flat. Turn it on with ivaldi step ... on "${name}".`);
  const lines = answer.text.split("\n");
  lines.splice(lines.findIndex((l) => /^ {2}\d+ parts, /.test(l)), 0, ...said);
  return { ...answer, text: lines.join("\n"), json: { ...answer.json, flats: after, before: { flats: before } } };
}
