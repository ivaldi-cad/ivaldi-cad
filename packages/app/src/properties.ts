// The properties panel's rows. Kept apart from model.ts so the page carries none of the build code or the meshing.
import { cutCode, weight, type Part } from "@gerarden-cad/core/part";
import { stock } from "@gerarden-cad/core/stock";
import { fraction } from "@gerarden-cad/core/units";

/** The properties panel for one part, as label and value pairs. */
export function properties(p: Part): [string, string][] {
  const rows: [string, string][] = [["Name", p.name], ["Assembly", p.assembly], ["Stock", stock(p.stock).label]];
  if (p.shape === "linear") rows.push(["Length", `${fraction(p.length)}${cutCode(p) === "90/90" ? "" : " LP"}`], ["Cut", cutCode(p)]);
  if (p.shape === "board") rows.push(["Length", fraction(p.length)]);
  if (p.shape === "sheet") rows.push(["Size", `${fraction(p.w)} x ${fraction(p.h)}`], ["Holes", String(p.holes.length)], ...(p.slots?.length ? [["Slots", String(p.slots.length)] as [string, string]] : []));
  if (p.shape === "panel") rows.push(["Size", `${fraction(p.w)} x ${fraction(p.h)}`], ["Grain", `${p.grain}${p.mirrored ? ", mirrored" : ""}`]);
  if (p.shape === "item") rows.push(["Quantity", String(p.qty)]);
  rows.push(["Finish", p.finish], ["Process", p.process], ["Ordered by", p.orderedBy]);
  if (p.shape !== "item") rows.push(["Weight", `${weight(p).toFixed(2)} lb`]);
  return rows;
}
