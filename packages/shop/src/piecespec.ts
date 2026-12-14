// Reads one piece from a command line: file[:qty[:tag]]. A Windows drive
// letter ("C:\" or "C:/") belongs to the file, not to the quantity.
import { Refusal } from "@gerarden-cad/core";

export interface PieceSpec { file: string; qty?: number; tag?: string }

export function pieceSpec(arg: string): PieceSpec {
  const drive = /^[A-Za-z]:[\\/]/.test(arg) ? arg.slice(0, 2) : "";
  const [rest = "", qty, tag] = arg.slice(drive.length).split(":");
  const out: PieceSpec = { file: drive + rest };
  if (qty !== undefined && qty !== "") {
    if (!/^\d+$/.test(qty) || Number(qty) < 1) throw new Refusal(`"${qty}" is not a quantity: give a whole number, 1 or more, after the file name (file:qty:tag).`);
    out.qty = Number(qty);
  }
  if (tag !== undefined && tag !== "") out.tag = tag;
  return out;
}
