// One CSV cell, for every CSV the shop gets (ProNest, cut lists, saw list,
// steel and buy lists). A text that starts with = + - @, a tab or a carriage
// return would run as a formula when the file is opened in a spreadsheet, so
// it gets a ' in front (QA 2026-12-09, M7). Numbers go as they are.
export function csvCell(c: string | number): string {
  let s = String(c);
  if (typeof c === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
