# Ivaldi CAD on Windows

Install Node.js 22.18 or newer and have a default browser set in Windows. In a source checkout, run `npm ci` once from the repository folder. Double-click `packages\desktop\Ivaldi CAD.cmd` and keep its window open while you work.

To build a ZIP for local testing, run `node packages/desktop/package-windows.mjs` on Windows from a committed checkout. The script uses Git, npm and Windows tar. It installs the locked dependencies while building `out\desktop\ivaldi-cad-windows.zip`.

Extract the entire ZIP to a writable folder and double-click the same CMD. The extracted app uses the prebuilt browser files and included dependencies. Starting it requires no internet connection and runs no installer. Move the whole folder if you need to move the app. Designs default to the `data` folder next to `package.json`. Keep that folder when updating, or set `IVALDI_DATA` in a `.env` file beside `package.json`.

The launcher listens on `127.0.0.1:5178` by default. A second launch reopens a running copy. If a different program owns that port, set `PORT` in `.env` to a free port.

This ZIP is for local testing. An EXE, a bundled Node runtime, signing and public distribution require release approval. Blender renders and browser-based drawing covers use their existing local prerequisites.
