# Ivaldi CAD on Windows

## Internal-test installer

Run `ivaldi-cad-windows-x64-setup.exe` on Windows 10 version 1809 or newer. Open **Ivaldi CAD** from the Start menu. The app opens in your default browser. Keep the console window open while you work and close it when you are done. Setup includes Node.js and the prebuilt app and runs for your Windows user without administrator rights or an internet connection. This installer is unsigned and intended for internal testing.

Installed designs and job records default to `%LOCALAPPDATA%\Ivaldi CAD\data`. The installer and uninstaller leave this folder in place. To use designs from the ZIP, close the ZIP app and copy its `data` folder to the new location, or set `IVALDI_DATA` to the existing data folder. Close the console before updating or uninstalling through **Settings > Apps > Installed apps**.

### Build and verify

Use an x64 Windows builder with Git, Node.js 22.18 or newer, npm and internet access. From a committed checkout run:

```powershell
node packages/desktop/package-windows.mjs
node packages/desktop/package-installer.mjs
Get-FileHash out/desktop/ivaldi-cad-windows-x64-setup.exe -Algorithm SHA256
```

The build reads the ZIP from this checkout and writes the setup EXE and its `.sha256` sidecar to `out/desktop`. Compare the measured hash with that sidecar before transferring the installer. The build uses pinned downloads with SHA-256 verification. It stages Inno Setup in portable mode and packages the official Node executable with its license and notices. The installed app uses its private copy of Node.

The Windows desktop workflow runs an automated smoke test under a new standard-user profile on its disposable Windows runner. It records the CI-built EXE hash and source commit, checks that the profile cannot discover external Node, and uses the bundled runtime and Edge to save and reopen a design. It checks that uninstall removes the program and Start menu shortcut and keeps the saved design. The workflow attempts per-program outbound firewall blocks and records whether the bundled runtime passed the blocked TCP probe. The full-machine offline check is separate.

For the full offline check, copy the EXE into a clean x64 Windows VM or Windows Sandbox with networking disabled and no Node installed. Verify `where.exe node.exe` finds nothing. Install, open Ivaldi CAD from the Start menu, and check that the default browser loads the app at `http://127.0.0.1:5178`. Save a sample design and find it under `%LOCALAPPDATA%\Ivaldi CAD\data`. Close the console, uninstall, and check that the Start menu entry and program files are removed and the saved design remains.

## ZIP and source checkout

Install Node.js 22.18 or newer and have a default browser set in Windows. In a source checkout, run `npm ci` once from the repository folder. Double-click `packages\desktop\Ivaldi CAD.cmd` and keep its window open while you work.

To build a ZIP for local testing, run `node packages/desktop/package-windows.mjs` on Windows from a committed checkout. The script uses Git, npm and Windows tar. It installs the locked dependencies while building `out\desktop\ivaldi-cad-windows.zip`.

Extract the entire ZIP to a writable folder and double-click the same CMD. The extracted app uses the prebuilt browser files and included dependencies. Starting it requires no internet connection and runs no installer. Move the whole folder if you need to move the app. Designs default to the `data` folder next to `package.json`. Keep that folder when updating, or set `IVALDI_DATA` in a `.env` file beside `package.json`.

The launcher listens on `127.0.0.1:5178` by default. A second launch reopens a running copy. If a different program owns that port, set `PORT` in `.env` to a free port.

The ZIP and EXE are for internal testing. Signing and public distribution require release approval. Blender renders and browser-based drawing covers use their existing local prerequisites.
