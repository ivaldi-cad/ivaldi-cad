// What changed between two versions of a piece, in the words of both screens (step S4, B3). The server answers with
// "ivaldi compare"'s own words.
const NO_ANSWER = "The app could not get an answer from its server. Try again.";

export interface Version { name: string; design: unknown }
/** What the work not saved yet is called beside the version it was made on. */
export const unsavedName = (name: string, changes: number) => `${name} with ${changes} unsaved change${changes === 1 ? "" : "s"}`;

export async function compareVersions(from: Version, to: Version): Promise<{ from: string; to: string; ok: boolean; text: string }> {
  const about = { from: from.name, to: to.name };
  try {
    const r = await fetch("/api/compare", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ a: from.design, b: to.design, names: [from.name, to.name] }) });
    const a = (await r.json()) as { ok: boolean; text?: string; refusal?: string };
    return { ...about, ok: a.ok, text: a.ok ? a.text ?? "" : `The compare was refused: ${a.refusal}` };
  } catch {
    return { ...about, ok: false, text: NO_ANSWER };
  }
}
