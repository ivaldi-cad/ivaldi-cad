/** Kept on this computer only (the browser's own storage); never sent anywhere. A new way of working is off until the person turns it on (step 4.6, E58): read it as store(...) === "on", never as !== "off". */
export function store(key: string, value?: string): string | null {
  try { if (value !== undefined) localStorage.setItem(key, value); return localStorage.getItem(key); } catch { return null; }
}
