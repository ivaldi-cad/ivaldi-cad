// Bundle tools.tsx as the app does so tests see both lanes in screen order, including code from JSX files.
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const made = await build({ entryPoints: [fileURLToPath(new URL("../src/next/tools.tsx", import.meta.url))], bundle: true, write: false, format: "esm", platform: "browser", jsx: "automatic", jsxImportSource: "preact" });
export const { BAR, found, keyOf, mark, PICKS, SPACES, tool, TOOLS }: typeof import("../src/next/tools.tsx") = await import(`data:text/javascript;base64,${Buffer.from(made.outputFiles[0]!.contents).toString("base64")}`);
