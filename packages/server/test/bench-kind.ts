// A made-up third kind for pieces.test.ts, nowhere else (step P7): a bench, as a template and a list. The endpoint does
// not know it. It is built as a design from scratch ("blank."), so the checks ask it only what they ask any piece.
import { decimal, fraction, Refusal, TEMPLATES, type Part } from "@gerarden-cad/core";
import { boxFrame } from "../../core/src/templates/geom.ts";
import type { Kind } from "../src/kinds.ts";

const TEMPLATE = "blank.bench@3";

TEMPLATES[TEMPLATE] = (p) => {
  const L = p.long as number, H = p.tall as number;
  if (!(L >= 12 && L <= 72)) throw new Refusal("The bench is 12 to 72 long.");
  if (!(H >= 10 && H <= 30)) throw new Refusal("The bench is 10 to 30 tall.");
  const top = H - 0.75, steel = { finish: "black-matte" as const, orderedBy: "Kyle or Tone" as const };
  const leg = (role: string, x: number): Part => ({
    id: role, shape: "linear", role: `leg.${role}`, assembly: "Frame", name: `2x2 Leg ${role} ${decimal(top)}`, stock: "tube 2x2 16ga", process: "saw", where: "Leg", ...steel,
    length: top, place: boxFrame([x, x + 2, 0, 2, 0, top], [0, 0, 1], [1, 0, 0]), ends: [{ angle: 90 }, { angle: 90 }], features: [],
  });
  const seat: Part = {
    id: "seat", shape: "panel", role: "seat", assembly: "Top", name: `3/4 Walnut Seat ${fraction(L)} x 2`, stock: "walnut 3/4", process: "saw", where: "Seat", finish: "stain per job", orderedBy: "Kyle or Tone",
    w: L, h: 2, grain: "vertical", mirrored: false, place: boxFrame([0, L, 0, 2, top, H], [1, 0, 0], [0, 1, 0]),
  };
  return { parts: [leg("L", 0), leg("R", L - 2), seat], notes: [] };
};

export const BENCH: Kind = {
  name: "bench", label: "Bench", noun: "bench", about: "A plank on two steel legs.", template: TEMPLATE, long: "deep",
  covers: "The steel and the wood.", seen: /./,
  start: () => ({ long: 48, tall: 18 }),
  picks: [],
  amounts: [
    { setting: "length", param: "long", label: "Length", unit: "inches", low: "That is too short to stand.", high: "That is longer than we can make a bench." },
    { setting: "height", param: "tall", label: "Height", unit: "inches", low: "That is too low to sit on.", high: "That is too high to sit on." },
  ],
};
