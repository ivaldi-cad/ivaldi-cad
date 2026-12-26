// The plain-words refusal, in a module of its own so code that only refuses (the rule set
// loader) imports no design code: design.ts re-exports it, so every importer is unchanged.

/** A plain-words refusal, for the person changing the parameters. */
export class Refusal extends Error {
  override name = "Refusal";
}

/** A word in what a reader sees as one character each: an accent stays on its letter, a joined emoji whole. */
export const letters = (word: string): string[] => Array.from(new Intl.Segmenter().segment(word), (s) => s.segment);
/** A word from outside as a refusal says it back: whole, or its start when it is very long. */
export function shortened(word: string): string {
  if (word.length <= 60) return word; // CAD: a count of letters
  const start = letters(word.slice(0, 1000)).slice(0, 60).join(""); // CAD: counts of letters; 60 of the longest emoji are 900, so only letters under heaps of accents reach the 1000
  return start.length < word.length ? `${start}...` : start;
}

/** A step an older program took and the finished-flat check now refuses: the design still opens and saves with it broken. */
export class KeptRefusal extends Refusal {}
