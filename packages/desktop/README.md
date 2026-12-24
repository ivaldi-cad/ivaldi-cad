# Ivaldi CAD on Windows

## The installer

Run `ivaldi-cad-windows-x64-setup.exe` on 64-bit Windows 10 version 22H2 (build 19045) or Windows 11. Setup refuses an older Windows, because the browser that came with it may not run the app, and a computer with no internet cannot get a newer one. Setup installs for your Windows user only, with no administrator rights, no internet connection and nothing else installed first. Then open **Ivaldi CAD** from the Start menu. The app opens in your default browser. Keep its black window open while you work, and close it when you are done.

The installer is not signed yet, so Windows may warn before it runs. It is for testing inside the company.

- **Your designs** are in `%LOCALAPPDATA%\Ivaldi CAD\data`. Installing again and uninstalling both leave that folder alone.
- **No backup is made** unless you ask for one: put `IVALDI_BACKUP=<folder>` in a file named `.env` in the program folder (`%LOCALAPPDATA%\Programs\Ivaldi CAD`). `IVALDI_DATA=<folder>` in the same file keeps the designs somewhere else.
- **Moving from the ZIP?** Your designs stay in the ZIP's own `data` folder, and the installed app does not show them until you point it there. Close Ivaldi CAD, put `IVALDI_DATA=<the ZIP folder>\data` in the `.env` file in the program folder, and open it again. Keep that folder: it is where your designs are.
- **Close the black window first** before you install again or uninstall (**Settings > Apps > Installed apps**).
- **Shop files do not work in the installed app yet.** The cover picture of a drawing set needs a browser from Playwright that is not in the installer. Renders need Blender 4.5.

## Build it

On 64-bit Windows with Git, Node.js 22.18 or newer and internet access, from a committed checkout:

```powershell
node packages/desktop/package-windows.mjs
node packages/desktop/package-installer.mjs
```

The first makes `out/desktop/ivaldi-cad-windows.zip`, the second puts it, Node.js and an uninstaller in `out/desktop/ivaldi-cad-windows-x64-setup.exe` with its SHA-256 beside it. Node.js and Inno Setup are pinned and checked by SHA-256. npm packages are checked by the SHA-512 in `package-lock.json`. The build stops if any shipped npm package has no licence file; the texts for packages published without one are in `notices/`.

The **Windows desktop** job on GitHub builds the installer on every pull request, tries it as two new Windows users (`smoke-clean-profile.ps1`) and keeps it for 7 days as `ivaldi-cad-windows-x64-setup`. During the test a firewall rule stops everything those users run from reaching past the computer itself.

## The ZIP and a source checkout

Both need Node.js 22.18 or newer. In a checkout, run `npm ci` once. In either, double-click `packages\desktop\Ivaldi CAD.cmd`. The extracted ZIP starts with no internet connection and keeps designs in the `data` folder beside `package.json`, so keep that folder when you replace the rest.

The app is at `http://127.0.0.1:5178`. Double-clicking again opens the copy that is already running. If another program has that port, set `PORT` in `.env`.
