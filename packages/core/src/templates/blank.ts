// END-RESULT B7: a design from scratch. The blank template builds no parts of its own: everything in the piece is
// drawn (the design file's "drawn" list), so a bracket, a plate or a one-off part can be designed without a furniture
// template under it. It takes no settings.
import { Refusal, type Build } from "../design.ts";

export const ID = "blank@1";

export function build(params: Record<string, unknown>): Build {
  const extra = Object.keys(params ?? {});
  if (extra.length) throw new Refusal(`A design from scratch takes no settings; it was given ${extra.join(", ")}. Draw its parts instead.`);
  return { parts: [], notes: ["Drawn from scratch: every part is drawn in the sketch."] };
}
