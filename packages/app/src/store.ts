/** Kept on this computer only (the browser's own storage); never sent anywhere. */
export function store(key: string, value?: string): string | null {
  try { if (value !== undefined) localStorage.setItem(key, value); return localStorage.getItem(key); } catch { return null; }
}
