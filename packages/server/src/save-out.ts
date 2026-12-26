// Step 4.15: one part of a design as a STEP or an STL, one flat face of it as a DXF, or one sketch as a DXF. Every file is made by
// the writers the shop files are made by (tools/shop-files.ts), so a part saved alone is the same steel as in the whole set, in the
// same place, and a plate's DXF is the laser's own file. What cannot be saved right is refused by name. The design is only read.
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { activeBought, activeSolids, arcsNotAsTyped, buildDesign, checkSketch, cross, drawnAsTyped, fractionWithDecimal, intentOf, profileOf, Refusal, requireFoldedGeometry, safeName, sketchesOf, solidsNotChecked, solidsWith, stock, walk, worldBox, type Box, type Design, type DrawnSketch, type DrawnStep, type Part, type SolidPart, type Vec3 } from "@gerarden-cad/core";
import type { PartFace, Skin } from "@gerarden-cad/brep/faces";
import { failed, isSolid, runChecks, type Solid } from "@gerarden-cad/geom";
import { dxfText, laserPack, modelledOf, profile, shopSolids, solidName, stl, type Profile, type Shape, type ShopSolid } from "@gerarden-cad/shop";
import { boughtShapes, readAll } from "./bought.ts";
import { onlyIfBuilt, solidsOf } from "./solids.ts";

/** What is asked for. name: of the part or the sketch. face: which one, by its name or the side it looks to; without it, the outline the laser cuts. */
export type Ask = { what: "part"; name: string; as: "step" | "stl" } | { what: "face"; name: string; face?: string } | { what: "sketch"; name: string };
/** The file: what it is called unless someone says otherwise, and what is in it. lines: what to tell whoever asked. size: inches, X x Y x Z of a part, across x up of a DXF. */
export interface OneFile { file: string; kind: "step" | "stl" | "dxf"; bytes: Uint8Array; saved: string; size: number[]; lines: string[]; /** From where a DXF is seen. */ seen?: string }

const nothing = (why: string) => new Refusal(`${why} Nothing was written.`);
const quoted = (names: readonly string[], most = 12): string => // CAD: names in one message
  names.slice(0, most).map((n) => `"${n}"`).join(", ") + (names.length > most ? ` and ${names.length - most} more` : "");
const sizeText = (size: readonly number[]) => size.map(fractionWithDecimal).join(" x ");
const spans = (b: Box) => [0, 2, 4].map((i) => b[i + 1]! - b[i]!); // CAD: a box is x0 x1 y0 y1 z0 z1
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const bytesOf = (text: string) => new TextEncoder().encode(text);

// ---- which part

type Found = { part: Part; solid?: undefined } | { solid: SolidPart; part?: undefined };

/** A part by its name, its number and its role, as "ivaldi parts" gives them. */
const called = ({ part: p, solid }: Found) => (p ? `"${p.name}", number ${p.id} (${p.role})` : `"${solid.name}", number ${solid.id}`);

/**
 * The one part a word stands for. It is a name first: a part's own, or that of any drawn step, also one that is off, used up or
 * makes no part. Only a word that names nothing is a number or a role. One thing's name that is another's number is refused.
 */
function find(design: Design, parts: readonly Part[], solids: readonly SolidPart[], word: string): Found {
  const drawn = design.drawn ?? [], n = drawn.findIndex((s) => s.name === word), step = drawn[n], role = `drawn.${n + 1}`;
  const all: Found[] = [...parts.map((part) => ({ part })), ...solids.map((solid) => ({ solid }))];
  const named = all.filter(({ part: p, solid }) => (p ? p.name === word || p.role === role : solid.name === word));
  const numbered = all.filter((f) => !named.includes(f) && (f.part ? f.part.id === word || f.part.role === word : f.solid.id === word));
  const idle = step && !named.some((f) => (f.part ? f.part.role === role : true)) ? whyNot(step, drawn) : undefined;
  const hits = [...named, ...numbered], [hit] = hits;
  if (hit && hits.length === 1 && !idle) return hit;
  if (hit && (idle || numbered.length)) throw nothing(`"${word}" can mean more than one thing here, so none was saved. ${[...(idle ? [idle] : []), ...hits.map((f) => `It is ${named.includes(f) ? "a name" : "the number or role"} of the part ${called(f)}.`)].join(" ")} Say the one you want by a word only it has.`);
  if (hit) {
    const each = hits.map((h) => (h.part ? `${h.part.id} (${h.part.role})` : h.solid.id));
    throw nothing(`${hits.length} parts are called "${word}". Say which by its number: ${each.slice(0, 40).join(", ")}${each.length > 40 ? ` and ${each.length - 40} more` : ""}. ivaldi parts lists each with where it goes.`); // CAD: numbers in one message
  }
  throw nothing(idle ?? `There is no part called "${word}" in ${design.item} ${design.version}. ${parts.length + solids.length ? `Its parts: ${quoted([...new Set([...parts, ...solids].map((p) => p.name))])}.` : "It has no parts yet."}`);
}
/** Why a step of that name is no part to save. */
function whyNot(s: DrawnStep, drawn: readonly DrawnStep[]): string {
  if (s.off) return `"${s.name}" is turned off, so it makes no part. Turn it on first.`;
  if (s.kind === "sketch") return `"${s.name}" is a sketch, not a part. Save it as a sketch.`;
  const used = drawn.find((c) => c.kind === "combine" && !c.off && c.tool === s.name);
  if (used?.kind === "combine") return `"${s.name}" was used up in "${used.name}": it is part of "${used.into}" now. Save "${used.into}".`;
  const into = "into" in s ? s.into : s.kind === "flange" ? s.plate : undefined;
  return into === undefined ? `"${s.name}" is a step that makes no part.` : `"${s.name}" is a step of "${into}", not a part of its own. Save "${into}".`;
}

// ---- what may go out

/** The sketches parts are made from, at their typed sizes, or a refusal: as every command that makes a file asks first. */
async function sized(design: Design): Promise<void> {
  const drawn = design.drawn ?? [], used = sketchesOf(drawn).filter((k) => drawn.some((d) => !d.off && "sketch" in d && d.sketch === k.name));
  if (!used.length) return;
  await (await import("@gerarden-cad/solver")).checkSketchesSized(drawn);
  for (const k of used) asTyped(k);
}
function asTyped(k: DrawnSketch): void {
  const [old] = arcsNotAsTyped(k);
  if (old) throw nothing(`${old.words} Open the design, look at its Sketch tab, where the arc takes the typed size, and save the next version.`);
}

/** The shop files' own gate, for a part saved alone: every step built, and every check passed. */
async function passed(design: Design, parts: Part[]): Promise<SolidPart[]> {
  await onlyIfBuilt(design);
  const solids = solidsWith(parts), ours = solids.filter((s) => !s.bought), unchecked = solidsNotChecked(ours).why;
  const bad = [...failed(runChecks(parts, intentOf(design))).map((c) => `${c.rule} ${c.name} (${c.state})`),
    ...solids.flatMap((s) => { const why = Object.hasOwn(unchecked, s.name) ? unchecked[s.name] : s.check?.near && s.check.why; return why ? [`${s.name} is not checked: ${why}`] : []; })];
  if (bad.length) throw nothing([`${design.item} ${design.version} does not pass every house-rule check, and a skipped check counts as a failure, so no part of it goes out:`,
    ...bad.map((l) => `  ${l}`), "Fix the design (ivaldi check names what each rule measured and expected), or ask Dave."].join("\n"));
  return solids;
}

/** One modelled or bought part's exact shape, as the shop files take it: measured again, and refused when it is not what was checked. */
async function shapeOf(design: Design, line: SolidPart): Promise<ShopSolid> {
  let { drawn } = walk(design);
  // As the modeller has them (solids.ts): a hole or a shell sizes its sketches first.
  if (drawn.some((s) => (s.kind === "hole" || s.kind === "shell") && !s.off)) drawn = await (await import("@gerarden-cad/solver")).solveSolidPreviewSketches(drawn);
  const bought = new Map<string, Shape[]>(), step = activeBought(drawn).find((b) => b.name === line.name);
  if (step) try {
    const { shapes, bad } = boughtShapes(step, (await readAll([step])).get(step.name)!);
    if (bad) throw new Refusal(bad);
    bought.set(step.name, shapes);
  } catch (e) { if (!(e instanceof Refusal)) throw e; throw nothing(`"${line.name}": ${e.message.replace(/\.$/, "")}.`); }
  const [one] = shopSolids(drawn, [line], bought);
  if (!one) throw nothing(`"${line.name}" has no shape to save.`);
  return one;
}

// ---- a part in 3D

async function part3d(design: Design, found: Found, as: "step" | "stl"): Promise<Omit<OneFile, "file" | "saved">> {
  const brep = await import("@gerarden-cad/brep");
  await brep.initKernel();
  const p = found.part, name = (p ?? found.solid).name;
  if (p && !isSolid(p)) throw nothing(`"${name}" is a bought item with no shape in the design, so there is nothing to save.`);
  if (p) requireFoldedGeometry([p]);
  const solid = found.solid && await shapeOf(design, found.solid);
  const size = spans(p ? worldBox(p) : found.solid!.box!);
  const lines = [`${sizeText(size)} in (X x Y x Z), where it is in the design.`];
  if (as === "step") {
    const file = solid ? brep.stepOfBodies(solid.shapes.map((shape, i) => ({ name: `${solidName(solid)}${solid.shapes.length > 1 ? ` (${i + 1} of ${solid.shapes.length})` : ""}`, shape })))
      : brep.step(brep.solids([p as Solid]));
    return { kind: "step", bytes: new Uint8Array(await file.arrayBuffer()), size, lines: [...lines, "The file is drawn in inches and says so."] };
  }
  // The first 80 bytes of an STL are its title, which ends with its unit: a long name is cut, never the unit.
  let title = `Part ${name}`;
  while (bytesOf(title).length > 60) title = [...title].slice(0, -1).join(""); // CAD: letters that leave room for the unit
  return { kind: "stl", bytes: stl(p ? [p] : [], title, solid ? [solid] : []), size, lines: [...lines, "The file is in millimetres, as every STL of ours, and its title says so: 1 in is 25.4 of them."] };
}

// ---- a flat outline

/** From where a face that looks this way is seen, square on. */
function seenFrom(n: Vec3): string {
  const k = [0, 1, 2].reduce((m, i) => (Math.abs(n[i]!) > Math.abs(n[m]!) + 1e-6 ? i : m), 0); // CAD: level but for rounding, X before Y before Z
  return [["the left", "the right"], ["the front", "the back"], ["below", "above"]][k]![n[k]! > 0 ? 1 : 0]!;
}
const SIDES: Record<string, Vec3> = { top: [0, 0, 1], bottom: [0, 0, -1], front: [0, -1, 0], back: [0, 1, 0], left: [-1, 0, 0], right: [1, 0, 0] };
type FlatFace = Extract<PartFace, { kind: "flat" }>;
const looks = (f: FlatFace, side: Vec3) => dot(f.normal, side) > 1 - 1e-9; // CAD: square to the room but for rounding

/** The faces a word means: a side of the room first, and only the flat ones that look that way, else a face's own name. */
function meant(skin: Skin, word: string): PartFace[] {
  const side = Object.hasOwn(SIDES, word.toLowerCase()) ? SIDES[word.toLowerCase()] : undefined;
  return skin.faces.filter((f) => (side ? f.kind === "flat" && looks(f, side) : f.name === word));
}

/** The flat faces, each by a word that gives it when it is typed (its own name, or its side of the room where that name means another face), and from where it is seen. */
const listed = (skin: Skin) => {
  const flat = skin.faces.filter((f): f is FlatFace => f.kind === "flat"), most = 24; // CAD: faces in one message
  const words = flat.flatMap((f) => { const word = [f.name, ...Object.keys(SIDES)].find((w) => { const hits = meant(skin, w); return hits.length === 1 && hits[0] === f; }); return word ? [`"${word}" (seen from ${seenFrom(f.normal)})`] : []; });
  const more = flat.length - Math.min(words.length, most);
  return flat.length ? `Its flat faces: ${words.slice(0, most).join(", ")}${more ? `${words.length ? " and " : ""}${more} more` : ""}.` : "It has no flat face. Save the part as a STEP or an STL.";
};

/** The one flat face that is meant. */
function pick(skin: Skin, part: string, face: string): FlatFace {
  const side = Object.hasOwn(SIDES, face.toLowerCase()), hits = meant(skin, face), [hit] = hits;
  if (!hit) throw nothing(`"${part}" has no ${side ? `flat face at its ${face.toLowerCase()}` : `face called "${face}"`}. ${listed(skin)}`);
  if (hits.length > 1) throw nothing(`"${part}" has ${hits.length} faces ${side ? `that look to its ${face.toLowerCase()}` : `called "${face}"`}, so say which by its name. ${listed(skin)}`);
  if (hit.kind !== "flat") throw nothing(`The face "${hit.name}" of "${part}" is round or bent, so it has no flat outline to save as a DXF. Save the part as a STEP or an STL, or one of its flat faces. ${listed(skin)}`);
  return hit;
}

/** The true shape of a flat face, seen square on from outside the part: its edge and its holes, up being up in the room (or away from you, on a level face). */
function faceProfile(skin: Skin, face: FlatFace, part: string): Profile {
  const n = face.normal, up: Vec3 = Math.abs(n[2]) > 1 - 1e-9 ? [0, n[2], 0] : [-n[2] * n[0], -n[2] * n[1], 1 - n[2] * n[2]], long = Math.hypot(...up); // CAD: a level face, but for rounding
  const v: Vec3 = [up[0] / long, up[1] / long, up[2] / long], u = cross(v, n), o = face.at;
  const why = (s: string) => nothing(`The face "${face.name}" of "${part}" cannot be saved as a DXF: ${s}. Save the part as a STEP instead.`);
  if (skin.curves.some((c) => c.faces.includes(face.name))) throw why("its edge has a curve that is not part of a circle");
  const sk: DrawnSketch = { kind: "sketch", name: face.name, plane: "top", at: [0, 0, 0], points: {}, items: {} };
  let k = 0;
  const point = (p: Vec3) => { const d: Vec3 = [p[0] - o[0], p[1] - o[1], p[2] - o[2]], id = `p${++k}`; sk.points[id] = [dot(d, u), dot(d, v)]; return id; };
  for (const e of skin.edges) if (e.faces.includes(face.name)) {
    const i = Object.keys(sk.items).length + 1, { round: r, a, b } = e;
    if (!r) { sk.items[`l${i}`] = { line: [point(a), point(b)] }; continue; }
    const wide = 2 * Math.hypot(a[0] - r.centre[0], a[1] - r.centre[1], a[2] - r.centre[2]); // CAD: a diameter
    if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-9) sk.items[`o${i}`] = { circle: point(r.centre), d: wide }; // CAD: a whole circle ends where it starts
    else sk.items[`a${i}`] = { arc: dot(r.axis, n) > 0 ? [point(r.centre), point(a), point(b)] : [point(r.centre), point(b), point(a)] };
  }
  try {
    const { outline, holes } = profileOf(sk);
    return profile({ w: outline.w, h: outline.h, r: 0, notches: [], outline, holes });
  } catch (e) { throw why(`its outline could not be read (${(e as Error).message.replace(/\.$/, "")})`); }
}

/** The faces of a part, with the names the screen has. */
async function skinOf(design: Design, found: Found): Promise<Skin> {
  const { part: p, solid } = found;
  if (p) {
    if (!isSolid(p)) throw nothing(`"${p.name}" is a bought item with no shape in the design, so it has no face to save.`);
    if (p.shape === "sheet" && p.sheetMetal) throw nothing(`"${p.name}" is a bent plate. Leave the face out: its flat pattern is what the shop cuts, and that is what is saved.`);
    const { partFaces } = await import("@gerarden-cad/brep/faces"), step = walk(design).drawn[Number(/^drawn\.(\d+)$/.exec(p.role)?.[1] ?? 0) - 1];
    return partFaces(p, step?.kind === "plate" && "sketch" in step ? sketchesOf(design.drawn ?? []).find((k) => k.name === step.sketch) : undefined);
  }
  const s = (await solidsOf({ design, faces: true })).solids.find((x) => x.name === solid.name);
  if (!s?.faces) throw nothing(s?.noFaces ?? `The faces of "${solid.name}" could not be read.`);
  return { faces: s.faces, edges: s.edges ?? [], curves: s.curves ?? [], corners: [] };
}

async function outlineOf(design: Design, found: Found, face: string | undefined): Promise<Omit<OneFile, "saved" | "file"> & { file?: string }> {
  const p = found.part, name = (p ?? found.solid).name;
  if (face !== undefined) {
    const skin = await skinOf(design, found), one = pick(skin, name, face), pr = faceProfile(skin, one, name), seen = seenFrom(one.normal);
    return { kind: "dxf", seen, size: [pr.long, pr.short], bytes: bytesOf(dxfText(pr, `Ivaldi CAD. ${name}, face ${one.name}, seen from ${seen}. Inches, layer 0 is the outline.`)),
      lines: [`The face "${one.name}", ${sizeText([pr.long, pr.short])} in, true size, seen from ${seen}, square on and not mirrored. Its long side runs across.`, "It is the shape of that one face, not a laser file: nothing of what the laser can cut was looked at."] };
  }
  const refuse = async (why: string) => nothing(`"${name}" has no laser outline: ${why}. Say which face you want, or save the part as a STEP or an STL. ${listed(await skinOf(design, found))}`);
  let pack: ReturnType<typeof laserPack>, seen: string, more: string[] = [];
  if (p) {
    if (p.shape !== "sheet" || p.process !== "laser") throw await refuse("the laser does not cut it");
    pack = laserPack([{ design, parts: [p], qty: 1 }]);
    seen = seenFrom(cross(p.place.x, p.place.y));
    more = p.sheetMetal ? ["It is the flat pattern of a bent plate, as the laser cuts it, with its bend lines on layer BEND."] : p.formed ? ["It is the plate as the laser cuts it flat, before it is formed."] : [];
  } else {
    if (found.solid.bought) throw await refuse("it is bought, so we do not cut it");
    const { initKernel, volumeOf } = await import("@gerarden-cad/brep"), { measureArea } = await import("replicad");
    await initKernel();
    const s = await shapeOf(design, found.solid);
    if (!s.flat) throw await refuse(s.notFlat!);
    pack = laserPack([{ design, parts: [], qty: 1, solids: modelledOf([s]) }]);
    // The face the laser's outline is of is the one that, a sheet's thickness deep, holds all the steel.
    const [shape] = s.shapes, sheet = stock(s.flat.stock), t = sheet.kind === "sheet" ? sheet.t : 0;
    const cap = shape!.faces.find((f) => f.geomType === "PLANE" && Math.abs(measureArea(f) * t / volumeOf(shape!) - 1) < 1e-2); // CAD: the sheet's thickness is within that of the solid's
    if (!cap) throw nothing(`The side "${name}" is seen from could not be told, so it was not saved.`);
    const [x, y, z] = cap.normalAt().toTuple(), side = seenFrom([x, y, z]);
    seen = { "the left": "the right", "the back": "the front", below: "above" }[side] ?? side; // flatOf looks at it from the right, the front or above
  }
  const [one] = pack.files;
  if (!one) throw nothing(`"${name}" gave no laser outline.`);
  return { file: one.name, kind: "dxf", seen, size: [one.profile.long, one.profile.short], bytes: bytesOf(one.text),
    lines: [`The laser's own outline of it, ${sizeText([one.profile.long, one.profile.short])} in, true size, seen from ${seen}, square on and not mirrored. Its long side runs across.`, ...more] };
}

// ---- a sketch

function sketchOut(design: Design, name: string): Omit<OneFile, "saved"> {
  const all = sketchesOf(design.drawn ?? []), sk = all.find((k) => k.name === name);
  if (!sk) throw nothing(`There is no sketch called "${name}" in ${design.item} ${design.version}. ${all.length ? `Its sketches: ${quoted(all.map((k) => k.name))}.` : "It has none."}`);
  if (sk.off) throw nothing(`"${name}" is turned off. Turn it on first.`);
  checkSketch(JSON.stringify(name), { ...sk });
  asTyped(sk);
  if (!drawnAsTyped(sk)) throw nothing(`"${name}" is not drawn at the sizes typed in it. Open the design, mend the sketch and save the next version.`);
  const at = (id: string) => sk.points[id]!, deg = (c: readonly number[], p: readonly number[]) => (Math.atan2(p[1]! - c[1]!, p[0]! - c[0]!) * 180 / Math.PI + 360) % 360; // CAD: degrees
  const drawn = Object.values(sk.items).filter((it) => !it.construction), guides = Object.keys(sk.items).length - drawn.length;
  if (!drawn.length) throw nothing(`"${name}" has nothing drawn in it${guides ? " but guide lines, which are never cut" : ""}.`);
  const entities = drawn.map((it): Profile["entities"][number] => {
    if ("line" in it) return { kind: "line", a: at(it.line[0]), b: at(it.line[1]) };
    if ("circle" in it) return { kind: "circle", c: at(it.circle), r: it.d / 2 }; // CAD: a radius
    const [c, a, b] = it.arc.map(at) as [[number, number], [number, number], [number, number]];
    return { kind: "arc", c, r: Math.hypot(a[0] - c[0], a[1] - c[1]), a0: deg(c, a), a1: deg(c, b) };
  });
  const seen = { top: "above", front: "the front", side: "the right" }[sk.plane];
  let open = "", size: number[] = [];
  try { const { outline: { w, h } } = profileOf(sk); size = [w, h]; } catch (e) { if (!(e instanceof Refusal)) throw e; open = e.message.replace(/\.$/, ""); }
  const uncut = "It is not one closed outline, so nothing can be cut from it as it is"; // in the file too, which travels without the answer
  return {
    file: safeName(`${design.item} ${design.version} - ${name}`, ".dxf"), kind: "dxf", seen, size,
    bytes: bytesOf(dxfText({ entities, long: 0, short: 0, loops: [], ...(open && { note: `${uncut}.` }) }, `Ivaldi CAD. Sketch ${name}, seen from ${seen}. Inches, layer 0 is the sketch.`)),
    lines: [`The sketch "${name}", ${size.length ? `${sizeText(size)} in, ` : ""}${entities.length} line${entities.length === 1 ? "" : "s"}, arcs and circles, true size, seen from ${seen} and not mirrored. Its zero point is the sketch's own.`,
      ...(guides ? [`${guides} guide line${guides === 1 ? " is" : "s are"} left out.`] : []), ...(open ? [`${uncut}: ${open}.`] : [])],
  };
}

/** One part, face or sketch of a design as the bytes of a file. Nothing is written here, and the design is not changed. */
export async function oneFile(design: Design, ask: Ask): Promise<OneFile> {
  if (ask.what === "sketch") return { ...sketchOut(design, ask.name), saved: ask.name };
  await sized(design);
  const { parts, design: built } = buildDesign(design), found = find(built, parts, await passed(built, parts), ask.name), saved = (found.part ?? found.solid).name;
  const named = (end: string, ending: string) => safeName(`${built.item} ${built.version} - ${saved}${end}`, ending);
  const made = ask.what === "part" ? { file: named("", `.${ask.as}`), ...await part3d(built, found, ask.as) }
    : { file: named(ask.face === undefined ? "" : ` - ${ask.face}`, ".dxf"), ...await outlineOf(built, found, ask.face) };
  const like = parts.filter((p) => p.name === saved).length;
  return { ...made, saved, lines: [...(ask.name === saved ? [] : [`"${ask.name}" is the part "${saved}", number ${(found.part ?? found.solid).id}.`]), ...made.lines, ...(like > 1 ? [`${like} parts of the design have this name; the file is one of them.`] : [])] };
}

/**
 * Puts the file in its place: written whole beside it first, then given its name, so a write that stops leaves nothing under the
 * real name. A file that is there already is never written over.
 */
export function putFile(file: string, bytes: Uint8Array): void {
  const there = () => nothing(`"${file}" is there already, and a file is never written over. Give it another name.`);
  const folder = path.dirname(file), beside = path.join(folder, `${randomUUID()}.tmp`);
  if (!bytes.length) throw nothing(`"${path.basename(file)}" came out empty.`);
  try {
    if (fs.lstatSync(file, { throwIfNoEntry: false })) throw there();
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(beside, bytes, { flag: "wx", flush: true });
    // A link, not a rename: a rename would replace a file put there a moment ago.
    try { fs.linkSync(beside, file); } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "EEXIST") throw e;
      // A disk that has no links (a USB stick): written under its own name, and taken away again only while it is still this one.
      const own = fs.openSync(file, "wx");
      try { fs.writeFileSync(own, bytes, { flush: true }); } catch (w) {
        const made = fs.fstatSync(own, { bigint: true }), now = fs.lstatSync(file, { bigint: true, throwIfNoEntry: false });
        if (now?.dev === made.dev && now.ino === made.ino) fs.rmSync(file, { force: true });
        throw w;
      } finally { fs.closeSync(own); }
    }
  } catch (e) {
    if (e instanceof Refusal) throw e;
    const { code, message } = e as NodeJS.ErrnoException;
    if (code === "EEXIST") throw there();
    const why = { ENOSPC: "the disk is full", EACCES: "this computer does not let it be written there", EPERM: "this computer does not let it be written there", EROFS: "the disk can only be read", ENAMETOOLONG: "its name is too long", ENOTDIR: "a file stands where its folder should be" }[code ?? ""] ?? message;
    throw nothing(`"${file}" could not be written: ${why}.`);
  } finally { try { fs.rmSync(beside, { force: true }); } catch { /* a spare copy, never the file itself */ } }
}
