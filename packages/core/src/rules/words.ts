// Shop numbers as the words of a check, a refusal or a help line say them, so no words keep another shop's number.
import { v } from "../constants.ts";
import { decimal, fraction, IN_PER_FT } from "../units.ts";

/** A size as its rule says it: a fraction to 1/32, else its decimal, never rounded to another size. */
export const asSize = (x: number): string => Number.isInteger(x * 16) ? fraction(x) : Number.isInteger(x * 32) && x < 1 ? `${x * 32}/32` : decimal(x); // CAD: how a size is written
/** The stick everything is cut from: "24 ft stick". */
export const stickWords = (): string => `${decimal(v("STICK_LENGTH") / IN_PER_FT)} ft stick`;
