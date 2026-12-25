// What changed between two versions of a piece, in the words of both screens (step S4, B3). The server answers with
// "ivaldi compare"'s own words.
import type { AsOpened } from "./words.ts";

const NO_ANSWER = "The app could not get an answer from its server. Try again.";

/** file: the saved version it is, or was made on. */
export interface Version { name: string; design: unknown; file?: AsOpened | undefined }
/** What the work not saved yet is called beside the version it was made on. */
export const unsavedName = (name: string, changes: number) => `${name} with ${changes} unsaved change${changes === 1 ? "" : "s"}`;

export async function compareVersions(from: Version, to: Version): Promise<{ from: string; to: string; ok: boolean; text: string; changed?: true }> {
  const about = { from: from.name, to: to.name };
  try {
    const r = await fetch("/api/compare", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ a: from.design, b: to.design, names: [from.name, to.name], files: [from, to].map(({ file }) => (file?.saved ? { saved: file.saved, print: file.print } : null)) }) });
    const a = (await r.json()) as { ok: boolean; text?: string; refusal?: string; changed?: true };
    return { ...about, ...(a.changed ? { changed: true } : {}), ok: a.ok, text: a.ok ? a.text ?? "" : `The compare was refused: ${a.refusal}` };
  } catch {
    return { ...about, ok: false, text: NO_ANSWER };
  }
}

/** The answer in its own parts: a line that is not set in is the heading of those under it. */
export function parts(text: string): { head: string; lines: string[] }[] {
  const out: { head: string; lines: string[] }[] = [];
  for (const line of text.split("\n")) {
    if (/^\s/.test(line) && out.length) out.at(-1)!.lines.push(line.trim());
    else if (line.trim()) out.push({ head: line.trim(), lines: [] });
  }
  return out;
}
