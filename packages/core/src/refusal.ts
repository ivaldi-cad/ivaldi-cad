// The plain-words refusal, in a module of its own so code that only refuses (the rule set
// loader) imports no design code: design.ts re-exports it, so every importer is unchanged.

/** A plain-words refusal, for the person changing the parameters. */
export class Refusal extends Error {
  override name = "Refusal";
}

/** A word from outside as a refusal says it back: whole, or its start when it is very long. */
export const shortened = (word: string): string => (word.length > 60 ? `${[...word].slice(0, 60).join("")}...` : word); // CAD: a count of letters

/** A step an older program took and the finished-flat check now refuses: the design still opens and saves with it broken. */
export class KeptRefusal extends Refusal {}
