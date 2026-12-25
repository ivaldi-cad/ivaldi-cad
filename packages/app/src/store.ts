/** Said once a page, whatever was set and on whichever screen (E58). */
export const NOT_KEPT = "This browser did not keep that setting. It holds until you close the page.";
const held = new Map<string, string>(); // what the browser did not keep, until the page closes
let told = false, tell = () => {};
export const onNotKept = (say: () => void) => { tell = say; };

/**
 * Kept on this computer only (the browser's own storage); never sent anywhere. A new way of working is off until the person turns it on (step 4.6, E58): read it as store(...) === "on", never as !== "off".
 * The first setting the browser does not keep (storage full or turned off) answers null and is said, once. quiet: not something the person set, so nothing is said.
 */
export function store(key: string, value?: string, quiet = false): string | null {
  let kept: string | null = null;
  try { if (value !== undefined) localStorage.setItem(key, value); kept = localStorage.getItem(key); } catch { /* full, or turned off */ }
  if (value === undefined) return held.get(key) ?? kept;
  if (kept === value) { held.delete(key); return value; }
  held.set(key, value);
  if (told || quiet) return value;
  told = true;
  tell();
  return null;
}
