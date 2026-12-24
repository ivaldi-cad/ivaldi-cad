// Step 2.4a: the kept copy of each file from outside that a design names (core from-file.ts): "files" in the data folder, under
// the fingerprint of its bytes. So the design opens after the first file is gone, and a copy that was changed, or is not there,
// is known: it is refused by name, and the rest of the design is as it was.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Refusal, type FromFile } from "@gerarden-cad/core";
import { backupDir, dataDir, type Backup } from "./journal.ts";

export type FileKind = "step" | "dxf";
export const fingerprint = (bytes: Uint8Array): string => crypto.createHash("sha256").update(bytes).digest("hex");
const nameOf = (sha256: string, kind: FileKind) => `${sha256}.${kind}`;
export const keptAt = (sha256: string, kind: FileKind, dir = dataDir()): string => path.join(dir, "files", nameOf(sha256, kind));

/**
 * One copy in a folder: written under a new name, then moved in place, so there is never half a copy. The right one is left as
 * it is; one that was changed is moved aside, never written over. True when it was put there now.
 */
function place(file: string, bytes: Uint8Array): boolean {
  if (fs.existsSync(file)) {
    if (fingerprint(fs.readFileSync(file)) === fingerprint(bytes)) return false;
    fs.renameSync(file, `${file}.changed-${crypto.randomBytes(4).toString("hex")}`); // CAD: enough letters to be its own name
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`; // CAD: enough letters to be its own name
  try {
    fs.writeFileSync(tmp, bytes, { flag: "wx" });
    fs.renameSync(tmp, file);
  } finally { fs.rmSync(tmp, { force: true }); }
  return true;
}

/** Keeps a copy of a file and says where. undo takes it away again if the save it was for is refused; a copy that was there stays. */
export function keep(bytes: Uint8Array, kind: FileKind, dir = dataDir()): { file: string; undo: () => void } {
  const file = keptAt(fingerprint(bytes), kind, dir), made = place(file, bytes);
  return { file, undo: () => { if (made) fs.rmSync(file, { force: true }); } };
}

/** The kept copies in a data folder. A changed one that was moved aside is not one. */
export const keptIn = (dir = dataDir()): string[] => {
  const folder = path.join(dir, "files");
  return fs.existsSync(folder) ? fs.readdirSync(folder).filter((n) => /^[0-9a-f]{64}\.(step|dxf)$/.test(n)).sort().map((n) => path.join(folder, n)) : []; // CAD: the letters in a fingerprint
};

/** Copies a kept copy to the backup folder, as the job record is: once, and never over another. A miss loses nothing here. */
export function backUpKept(file: string, backup = backupDir(path.dirname(path.dirname(file)))): Backup {
  if (!backup) return { ok: true, message: "There is no backup folder, so it is kept on this computer only." };
  const copy = path.join(backup, "files", path.basename(file));
  try {
    const bytes = fs.readFileSync(file);
    if (fingerprint(bytes) !== path.parse(file).name) return { ok: false, message: `The kept file ${path.basename(file)} was changed after it was kept, so it was not copied to the backup folder.` };
    place(copy, bytes);
    return { ok: true, message: `Backed up to ${copy}.` };
  } catch (e) {
    return { ok: false, message: `It is kept on this computer, but could not be copied to the backup folder ${backup} (${(e as Error).message}).` };
  }
}

/** The kept copy a design names, its fingerprint checked. One that is missing or was changed is refused by the file's name; the words go after the part's. */
export function readKept(from: FromFile, kind: FileKind, dir = dataDir()): Uint8Array {
  const file = keptAt(from.sha256, kind, dir), refuse = (why: string) =>
    new Refusal(`the kept copy of "${from.name}" ${why}. Copy ${nameOf(from.sha256, kind)} into ${path.dirname(file)} from the computer the design came from, or open "${from.name}" again`);
  let bytes;
  try { bytes = new Uint8Array(fs.readFileSync(file)); } catch (e) { throw refuse((e as NodeJS.ErrnoException).code === "ENOENT" ? "is not on this computer" : `could not be read (${(e as Error).message})`); }
  if (fingerprint(bytes) !== from.sha256) throw refuse("was changed after it was kept, so it is not used");
  return bytes;
}
