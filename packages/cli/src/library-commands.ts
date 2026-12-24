// Step L1: the design library by command and by AI. "ivaldi library" lists and searches the designs in every folder of
// the person's list, and changes that list. This file only reads what was typed: packages/server library.ts does the work.
import path from "node:path";
import { Refusal } from "@gerarden-cad/core";
import { addFolder, find, folders, markForNew, removeFolder, scan, SORTS, turnFolder, type Folder, type FolderState, type Listed, type Sort } from "@gerarden-cad/server/src/library.ts";
import type { Answer } from "./index.ts";

export interface LibraryArgs { pos: string[]; opt: Record<string, string>; flag: Record<string, boolean> }

export const LIBRARY_USAGE = 'ivaldi library [folders | add|remove|on|off|new "<folder>"] [--search "letters"] [--sort name|customer|job|item|version|changed|folder] [--reverse] [--folder "<folder>"]';
const usage = `Usage: ${LIBRARY_USAGE}`;

const CHANGES: Record<string, { run: (folder: string) => Folder[]; said: (folder: string) => string }> = {
  add: { run: (f) => addFolder(f), said: (f) => `Added ${f}.` },
  remove: { run: (f) => removeFolder(f), said: (f) => `Took ${f} out of the list. The folder and its files are as they were.` },
  on: { run: (f) => turnFolder(f, true), said: (f) => `Turned on ${f}.` },
  off: { run: (f) => turnFolder(f, false), said: (f) => `Turned off ${f}. Its files are as they were.` },
  new: { run: (f) => markForNew(f), said: (f) => `${f} is now the folder for new designs.` },
};

/** ivaldi library ... */
export async function libraryCommand(a: LibraryArgs): Promise<Answer> {
  const [action, folder, ...more] = a.pos;
  const listing = Object.keys(a.opt).length > 0 || Object.keys(a.flag).length > 0;
  if (action === undefined) return designs(a);
  if (listing) throw new Refusal(`--search, --sort, --reverse and --folder go with "ivaldi library" alone.\n${usage}`);
  if (action === "folders" && folder === undefined) return listFolders();
  const change = Object.hasOwn(CHANGES, action) ? CHANGES[action] : undefined;
  if (!change || folder === undefined || more.length) throw new Refusal(usage);
  const list = change.run(folder);
  const none = list.some((f) => f.forNew) ? [] : ['No folder is marked for new designs now. Mark one: ivaldi library new "<folder>"'];
  return { json: { folders: list }, text: [change.said(path.resolve(folder)), ...list.map(line), ...none].join("\n") };
}

const line = (f: Folder) => `  ${f.path}${f.on ? "" : " (off)"}${f.forNew ? " (new designs go here)" : ""}`;
const many = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;
const withNotes = (f: FolderState) => [`${line(f)}${f.on && f.there ? `: ${f.designs === undefined ? "still being read" : many(f.designs, "file")}` : ""}`, ...f.notes.map((n) => `    ${n}`)];

async function listFolders(): Promise<Answer> {
  const { folders: list, note } = await scan();
  return { json: { folders: list, ...(note ? { note } : {}) }, text: list.length ? [...list.flatMap(withNotes), ...(note ? [note] : [])].join("\n") : 'There are no folders in the list. Add one: ivaldi library add "<folder>"' };
}

/** A file's name can hold anything on Linux; a control character in it never reaches the person's window. */
const shown = (s: string) => s.replace(/\p{Cc}/gu, "?");
const full = (d: Listed) => path.join(d.folder, d.file);
/** This computer's own time, to the minute. */
const when = (ms: number) => { const d = new Date(ms); return new Date(ms - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16).replace("T", " "); }; // CAD: milliseconds in a minute

async function designs(a: LibraryArgs): Promise<Answer> {
  const sort = a.opt["--sort"] ?? "name", from = a.opt["--folder"], search = a.opt["--search"];
  if (!(SORTS as readonly string[]).includes(sort)) throw new Refusal(`--sort is one of ${SORTS.join(", ")}, not "${sort}".`);
  // A folder that is not in the list is refused, never shown as an empty one.
  if (from !== undefined && !folders().some((f) => path.relative(f.path, path.resolve(from)) === "")) throw new Refusal(`"${from}" is not in the list of library folders. See: ivaldi library folders`);
  const library = await scan();
  const rows = find(library.designs, { sort: sort as Sort, reverse: a.flag["--reverse"] === true, ...(search === undefined ? {} : { search }), ...(from === undefined ? {} : { folder: from }) });
  const good = rows.filter((d) => !d.cannotOpen && !d.reading), unread = rows.filter((d) => d.reading), bad = rows.filter((d) => d.cannotOpen);
  const table = [["Customer", "Job", "Item", "Version", "Changed", "File"], ...good.map((d) => [d.customer, d.job, d.item, d.version, when(d.mtimeMs), full(d)].map(shown))];
  const wide = table[0]!.map((_, i) => table.reduce((w, r) => Math.max(w, r[i]!.length), 0));
  const noted = library.folders.filter((f) => f.notes.length);
  return {
    json: {
      designs: rows.map((d) => ({ name: d.name, customer: d.customer, job: d.job, item: d.item, version: d.version, changed: d.changed, folder: d.folder, file: d.file, path: full(d), ...(d.cannotOpen ? { cannotOpen: d.cannotOpen } : d.reading ? { reading: true } : { sha256: d.sha256 }) })),
      folders: library.folders, ...(library.note ? { note: library.note } : {}),
    },
    text: [
      `${many(good.length, "design")}${search === undefined ? "" : ` with "${search}"`}${library.folders.some((f) => f.looking) ? " so far" : ""}.`,
      ...(good.length ? table.map((r) => `  ${r.map((c, i) => (i === r.length - 1 ? c : c.padEnd(wide[i]!))).join("  ")}`) : []),
      ...(bad.length ? [`${many(bad.length, "file")} cannot be opened:`, ...bad.map((d) => `  ${shown(full(d))}: ${shown(d.cannotOpen!)}`)] : []),
      ...(unread.length ? [`${many(unread.length, "file")} found and not read yet:`, ...unread.map((d) => `  ${shown(full(d))}`)] : []),
      ...(library.note ? [library.note] : []),
      ...(noted.length ? ["About the folders:", ...noted.flatMap(withNotes)] : []),
    ].join("\n"),
  };
}
