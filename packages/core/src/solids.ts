// PLAN.md step 2.8a: the solids a design has (made with Extrude or Revolve) that its parts, weight, cut list, checks and
// shop files do not cover yet, and the one set of words every screen, command and file says so with.
import type { DrawnStep } from "./drawn.ts";
import { Refusal } from "./refusal.ts";

/**
 * The names of the solids in a drawn list as a build takes it (a step that is off, or rolled back, is off there): each new
 * extrude and revolve, less those a Combine uses up. A Combine is taken to work here; only the kernel knows when it does
 * not (server solids.ts solidsLeftOut).
 */
export function activeSolids(drawn: readonly DrawnStep[] = []): string[] {
  const on = drawn.filter((s) => !s.off);
  const used = new Set(on.flatMap((s) => (s.kind === "combine" ? [s.tool] : [])));
  return on.filter((s) => (s.kind === "extrude" || s.kind === "revolve") && (s.op ?? "new") === "new" && !used.has(s.name)).map((s) => s.name);
}

/** "1 solid not checked yet". */
export const solidsNotCheckedText = (names: readonly string[]) => `${names.length} solid${names.length === 1 ? "" : "s"} not checked yet`;
/** "1 solid not checked yet (Extrude 1)". */
export const solidsNotCheckedNamed = (names: readonly string[]) => `${solidsNotCheckedText(names)} (${names.join(", ")})`;
/** "1 solid is not in the cut list yet: Extrude 1." */
export const solidsNotInText = (names: readonly string[], where: string) =>
  `${names.length} ${names.length === 1 ? "solid is" : "solids are"} not in ${where} yet: ${names.join(", ")}.`;
/** Why nothing can be made from a design with no parts: nothing is drawn, or only solids are. */
export const nothingToMake = (item: string, solids: readonly string[], what: string) => new Refusal(solids.length
  ? `${item} has only solids (${solids.join(", ")}), and its ${what} cannot be made from solids yet.`
  : `${item} has nothing drawn yet: draw its parts, then make its ${what}.`);
