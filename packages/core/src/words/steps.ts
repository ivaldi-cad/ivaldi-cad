// A step can wait on one the list left out, or on one only the solid modeller knows did not build.
import type { StepState } from "../steps.ts";

export const stepWords = {
  off: "turned off",
  waits: "waiting",
  broken: "broken",
  checkName: (name: string) => `Step "${name}"`,
  expected: "the step builds",
  unfinished: "NOT FINISHED",
};

export const waitsWords = (need: string, state: StepState): string =>
  `waits on ${need}, which is ${state === "off" ? stepWords.off : state === "waits" ? stepWords.waits : stepWords.broken}`;
