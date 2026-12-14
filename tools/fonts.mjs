// The house fonts our printed sheets use, Barlow and Saira Extra Condensed,
// loaded from tools/fonts rather than from whatever this computer has
// installed. A sheet then comes out the same on Dave's PC and in a cloud
// session, and its text can be read back from the PDF (a font the browser
// falls back to can be drawn as pictures, which loses the text).
// Both are SIL Open Font License 1.1 (tools/fonts/*-OFL.txt, THIRD_PARTY.md).
import path from "node:path";
import { pathToFileURL } from "node:url";

export const FONT_DIR = path.join(import.meta.dirname, "fonts");

const FACES = [
  ["Barlow", 400, "Barlow-Regular.ttf"],
  ["Barlow", 600, "Barlow-SemiBold.ttf"],
  ["Barlow", 700, "Barlow-Bold.ttf"],
  ["Saira Extra Condensed", 700, "SairaExtraCondensed-Bold.ttf"],
  ["Saira Extra Condensed", 800, "SairaExtraCondensed-ExtraBold.ttf"],
];

/**
 * fi and fl as letters on every element. Set on each one, and as !important,
 * because every "font:" shorthand turns ligatures back on for its element.
 */
export const NO_LIGATURES = "*{font-variant-ligatures:none!important}";

/**
 * The @font-face rules for the house fonts, pointing at the files in dir
 * (tools/fonts), and fi and fl printed as letters: a joined fi glyph reads back
 * from the PDF as another character, so a search for "file" would miss it.
 */
export function houseFontFaces(dir = FONT_DIR) {
  return FACES.map(([family, weight, file]) =>
    `@font-face{font-family:"${family}";font-weight:${weight};font-style:normal;src:url("${pathToFileURL(path.join(dir, file)).href}") format("truetype")}`,
  ).concat(NO_LIGATURES).join("\n");
}

/**
 * Loads every house face in the page and gives their names ("Barlow 400");
 * refuses, naming them, if any did not load from the repo. A computer with
 * Barlow installed would otherwise hide a broken @font-face.
 */
export async function loadHouseFonts(page) {
  const want = FACES.map(([family, weight]) => `${family} ${weight}`);
  const loaded = await page.evaluate(async () => {
    const faces = [...document.fonts];
    await Promise.all(faces.map((f) => f.load().catch(() => {})));
    return faces.filter((f) => f.status === "loaded").map((f) => `${f.family.replace(/^"|"$/g, "")} ${f.weight}`);
  });
  const missing = want.filter((w) => !loaded.includes(w));
  if (missing.length) throw new Error(`The house fonts did not load from tools/fonts: ${missing.join(", ")}`);
  return want;
}
