// The laser pack for a job (HANDOFF 4.5d): one DXF per distinct laser part,
// named the way Kyle receives them ("<part> <size> - <gauge> - QTY n.dxf"),
// a ProNest_Part_List.csv with the Gorilla Tables columns, and a zip of it all.
// Nothing is written if any part has a web of steel too thin to cut.
import { decimal, nearestStep, Refusal, safeName, stock, type Design, type Part, type SheetPart } from "@gerarden-cad/core";
import { dxfText, flatProfile, MIN_WEB, profile, thinnestWeb, type Profile, type Web } from "./dxf.ts";
import { csvCell } from "./csvcell.ts";
import type { ShopSolid } from "./solids.ts";

export interface JobPiece { design: Design; parts: Part[]; qty?: number; /** Its modelled solids: a flat one is cut here (step 2.8d). */ solids?: readonly ShopSolid[] }
export interface LaserFile { name: string; part: string; qty: number; stock: string; t: number; profile: Profile; text: string; /** The shop's own size for a standard part's file name. */ fileSize?: string }
export interface LaserPack { folder: string; files: LaserFile[]; csv: string }

/**
 * Material name for the ProNest CSV. Gorilla Tables writes this; Kyle has not
 * yet said what ProNest's Process Parameters sheet calls it (STATUS, waiting on Kyle).
 */
export const PRONEST_MATERIAL = "Mild steel HRPO";

export function gaugeText(stockId: string): string {
  const s = stock(stockId);
  if (s.kind !== "sheet") throw new Error(`${stockId} is not sheet stock`);
  return s.gauge ?? `${decimal(s.t)}in`;
}

const sig = (p: Profile) => JSON.stringify(p.entities, (_k, v) => typeof v === "number" ? nearestStep(v, 1e5) / 1e5 : v);



/** A size in a file name: the model decimal, kept to 1/32 where it is one (Fusion's "Floor End Bay 15.21875 x 13.875"), else 4 places. */
const nameSize = (x: number) => Math.abs(x * 32 - Math.round(x * 32)) < 1e-9 ? String(Math.round(x * 32) / 32) : decimal(x);

/** Steel too thin to cut, in plain words (QA R-09): what, how thin, where on the plate from its lower left corner, and what to do. */
function thinText(name: string, w: Web): string {
  const at = w.at ? `${decimal(w.at[0])}, ${decimal(w.at[1])}` : "";
  const none = "No laser files were written.";
  if (w.off) return `${name}: ${w.between} at ${at} is off the plate, outside its edge, so the laser would cut it in the air. ${none} Move it onto the plate.`;
  const where = w.at ? ` ${w.point !== undefined ? "The point" : "It"} is at ${at} from the plate's lower left corner${w.point !== undefined ? ` and is ${w.point} degrees` : ""}: ${w.fix}` : "";
  if (w.point !== undefined) return `${name}: the steel at ${w.between} narrows to 0", under the ${MIN_WEB}" the laser can cut. ${none}${where}`;
  // A hair under the limit reads as the limit at four places ("0.0625, under the 0.0625"): said to five then.
  const thin = decimal(w.web) === decimal(MIN_WEB) ? w.web.toFixed(5) : decimal(w.web);
  return `${name}: the steel between ${w.between} is ${thin}", under the ${MIN_WEB}" the laser can cut. ${none}${where}`;
}

export function laserPack(pieces: JobPiece[], folder?: string): LaserPack {
  if (pieces.length === 0) throw new Refusal("A laser pack needs at least one piece.");
  const first = pieces[0]!.design;
  const name = folder ?? `${first.customer} ${first.job}`;
  const groups = new Map<string, LaserFile>();
  for (const piece of pieces) {
    const n = piece.qty ?? piece.design.qty;
    for (const p of piece.parts.filter((x): x is SheetPart => x.shape === "sheet" && x.process === "laser")) {
      // The laser name starts the file name: a slash would make a folder ("archway 10/12 ft", timed run 9 Dec) and Windows refuses the rest.
      if (/[\\/:*?"<>|]/.test(p.laser)) {
        throw new Refusal(`The laser name "${p.laser}" (${p.name}) has a character a file name cannot hold (a slash, backslash, colon, ?, *, <, >, | or quote): give it a name without one. No laser files were written.`);
      }
      const bent = p.sheetMetal;
      const pr = bent ? flatProfile(bent.flat, bent.bendNote) : profile(p);
      const web = thinnestWeb(pr);
      if (web.web < MIN_WEB - 1e-9) throw new Refusal(thinText(p.name, web));
      const bendKey = bent ? JSON.stringify([
        bent.flat.bends.map((b, i) => JSON.stringify([pr.marks![i], b.angle])).sort(),
        bent.bendNote, bent.geom.row,
      ]) : "";
      const key = JSON.stringify([p.laser, p.stock, sig(pr), bendKey]);
      const g = groups.get(key);
      if (g) { g.qty += n; continue; }
      const s = stock(p.stock);
      groups.set(key, { name: "", part: p.laser, qty: n, stock: p.stock, t: s.kind === "sheet" ? s.t : 0, profile: pr, text: "", ...(p.outline?.fileSize ? { fileSize: p.outline.fileSize } : {}) });
    }
    for (const { line, flat } of piece.solids ?? []) {
      if (!flat) continue;
      const key = JSON.stringify([line.name, flat.stock, sig(flat.profile), ""]), g = groups.get(key), s = stock(flat.stock);
      if (g) g.qty += n;
      else groups.set(key, { name: "", part: line.name, qty: n, stock: flat.stock, t: s.kind === "sheet" ? s.t : 0, profile: flat.profile, text: "" });
    }
  }
  const files = [...groups.values()];
  // One line, whatever the names hold: a line break in a name could otherwise write DXF sections of its own (QA 2026-12-09, H3).
  const comment = `Ivaldi CAD. ${first.customer}, ${first.job}. Inches, layer 0 is cut.`.replace(/[\u0000-\u001f\u007f]+/g, " ");
  const stems = new Map<string, boolean>();
  for (const g of files) {
    // A shop standard part keeps the size its own file is named with (the gusset's "3.72 x 1"); the CSV keeps the true size.
    const size = ` ${g.fileSize ?? `${nameSize(g.profile.long)} x ${nameSize(g.profile.short)}`} - ${gaugeText(g.stock)}`, stem = g.part + size;
    const key = stem.toLowerCase();
    const bent = g.profile.marks !== undefined;
    // A different quantity cannot distinguish two bend instructions for the same named blank.
    if (stems.has(key) && (bent || stems.get(key))) throw new Refusal(`Two different laser parts would both be called "${stem}": give one of them its own name.`);
    stems.set(key, bent);
    g.name = safeName(g.part, `${size} - QTY ${g.qty}.dxf`);
    g.text = dxfText(g.profile, comment);
  }
  const names = new Set<string>();
  for (const g of files) {
    if (names.has(g.name.toLowerCase())) throw new Refusal(`Two different laser parts would both be called "${g.name}": give one of them its own name.`);
    names.add(g.name.toLowerCase());
  }
  files.sort((a, b) => a.name.localeCompare(b.name));
  const header = ["Part Name", "File", "Quantity", "Material", "Thickness (in)", "Thickness (mm)", "Customer", "Order", "Etch Layer", "Width (in)", "Length (in)"];
  const rows = files.map((g) => [g.part, g.name, g.qty, PRONEST_MATERIAL, g.t.toFixed(4), (g.t * 25.4).toFixed(2),
    first.customer, `${first.job} ${first.version}`, "", g.profile.short.toFixed(3), g.profile.long.toFixed(3)]);
  const csv = [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
  return { folder: name, files, csv };
}
