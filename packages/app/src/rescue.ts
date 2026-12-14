// Autosave: unsaved changes kept in this browser's own storage (never sent anywhere), so a crash loses nothing.
// shortcut: only the settings, drawn parts and named sizes are kept, not a part still open in its editor; one slot per design version.
export type Work = { draft: Record<string, unknown>; drawn: unknown[] | null; sizes?: unknown[] | null };
const at = (key: string) => `ivaldi.rescue.${key}`;

/** Writes the work down when there is any; an empty state keeps what is there (Undo, Save and Discard call dropWork). */
export function keepWork(s: Storage, key: string, w: Work): void {
  if (Object.keys(w.draft).length === 0 && w.drawn === null && !w.sizes) return;
  try { s.setItem(at(key), JSON.stringify(w)); } catch { /* storage full or off: the app works as before */ }
}

export function findWork(s: Storage, key: string): Work | null {
  try {
    const w = JSON.parse(s.getItem(at(key)) ?? "null") as Work | null;
    return w && typeof w.draft === "object" && w.draft !== null ? w : null;
  } catch { return null; }
}

export function dropWork(s: Storage, key: string): void { try { s.removeItem(at(key)); } catch { /* nothing kept */ } }
