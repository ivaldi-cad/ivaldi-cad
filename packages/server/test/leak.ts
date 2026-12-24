// What a customer must never be shown, for the endpoint's tests (beds.test.ts, pieces.test.ts).
import assert from "node:assert/strict";

/** Everything of the shop's, as words. */
export const SHOP = /\$|\b(costs?|rates?|margins?|prices?|cut ?lists?|stock|gauge|ga|R\d+[a-z]?|weld\w*|laser|saw|strap\w*|ledger\w*|plates?|spine|bolts?|tapped|miter|permalac|sticks?|template|param\w*|gerarden|codey|kyle|brandon|dave|tone|fusion|golden)\b|\d+x\d+|(?<!\d-)\b3\/4\b|(^|[\s"'(])\/(home|usr|tmp|opt)\b|[a-z]:\\|node_modules|\.(ts|json|mjs)\b|bed\.(picket|platform)|case\.console|[a-z]+_[hz]\b/i;

export function noShop(what: string, text: string): void {
  const hit = SHOP.exec(text);
  assert.equal(hit, null, `${what} holds "${hit?.[0]}": ${text.slice(Math.max(0, (hit?.index ?? 0) - 60), (hit?.index ?? 0) + 60)}`);
}
