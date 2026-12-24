# Ivaldi CAD on Windows

## The installer

Run `ivaldi-cad-windows-x64-setup.exe` on 64-bit Windows 10 version 22H2 (build 19045) or Windows 11. Setup refuses an older Windows, because the browser that came with it may not run the app, and a computer with no internet cannot get a newer one. Setup installs for your Windows user only, with no administrator rights, no internet connection and nothing else installed first. Then open **Ivaldi CAD** from the Start menu. The app opens in your default browser. Keep its black window open while you work, and close it when you are done.

The installer is not signed yet, so Windows may warn before it runs. It is for testing inside the company.

- **Your designs** are in `%LOCALAPPDATA%\Ivaldi CAD\data`. Installing again and uninstalling both leave that folder alone.
- **No backup is made** unless you ask for one: put `IVALDI_BACKUP=<folder>` in a file named `.env` in the program folder (`%LOCALAPPDATA%\Programs\Ivaldi CAD`). `IVALDI_DATA=<folder>` in the same file keeps the designs somewhere else.
- **Moving from the ZIP?** Your designs stay in the ZIP's own `data` folder, and the installed app does not show them until you point it there. Close Ivaldi CAD, put `IVALDI_DATA=<the ZIP folder>\data` in the `.env` file in the program folder, and open it again. Keep that folder: it is where your designs are.
- **Close the black window first** before you install again or uninstall (**Settings > Apps > Installed apps**). If it is still open, Setup asks you to close it.
- **Shop files** work with no internet: the cover picture of a drawing set is drawn with the Edge that Windows already has. Renders need Blender 4.5.

## An update, and one step back

Run the newer installer over the old one. Your designs and settings are not touched. The version you had stays on the computer, whole, and the shortcut opens the new one only once all of the new one is there: if an update is stopped halfway, the old one still opens.

If a new version is no good, open the Start menu, **Ivaldi CAD**, **Go back to the last version of Ivaldi CAD**. That is the one step. It needs no internet and nothing from the new version, so it also works when the new one does not start. Close the black window first if one is still open. To go forward again, run the newer installer again.

- **How far back:** one version. If the newest version never started, it does not count as one: after a second bad update you still go back to the last one that worked.
- **A design the newer version saved** opens in the older one, or is listed with why it does not open there. It is never changed.
- **No copy of your designs is made before an update**, because an update and a step back never write in the data folder.
- **Inside the program folder** each version has its own folder, `v\<id>`. Your `.env` stays above them, so every version reads the same one.

## The test copy

`ivaldi-cad-test-windows-x64-setup.exe` installs **Ivaldi CAD Test** beside the real one. A new version goes there first. It has its own program folder (`%LOCALAPPDATA%\Programs\Ivaldi CAD Test`), designs (`%LOCALAPPDATA%\Ivaldi CAD Test\data`), settings, address (`http://127.0.0.1:5179`), shortcuts and entry in the list of installed programs. Both can be open at once, and taking one out leaves the other as it was. The screen, the browser tab and the black window all say it is the test copy. To try one of your real designs there, press **Open** in the test copy and pick its file from the real copy's `data\designs` folder: saving makes a new file in the test copy's own folder.

## Build it

On 64-bit Windows with Git, Node.js 22.18 or newer and internet access, from a committed checkout:

```powershell
node packages/desktop/package-windows.mjs
node packages/desktop/package-installer.mjs
```

The first makes `out/desktop/ivaldi-cad-windows.zip`, the second puts it, Node.js and an uninstaller in `out/desktop/ivaldi-cad-windows-x64-setup.exe` with its SHA-256 beside it. With `--test` the second also makes the test copy's installer. Node.js and Inno Setup are pinned and checked by SHA-256. npm packages are checked by the SHA-512 in `package-lock.json`. The build stops if any shipped npm package has no licence file; the texts for packages published without one are in `notices/`.

The **Windows desktop** job on GitHub builds the installer on every pull request, tries it as two new Windows users (`smoke-clean-profile.ps1`) and keeps it for 7 days as `ivaldi-cad-windows-x64-setup`. During the test a firewall rule stops everything those users run from reaching past the computer itself. A second part of the job (`smoke-update.ps1`) starts from the installer people had before updates kept the old version, stops an update halfway, updates, goes back, does the same with a version that cannot start, and runs the test copy beside the real one. It keeps the test copy's installer as `ivaldi-cad-test-windows-x64-setup`.

## The ZIP and a source checkout

Both need Node.js 22.18 or newer. In a checkout, run `npm ci` once. In either, double-click `packages\desktop\Ivaldi CAD.cmd`. The extracted ZIP starts with no internet connection and keeps designs in the `data` folder beside `package.json`, so keep that folder when you replace the rest.

The app is at `http://127.0.0.1:5178`. Double-clicking again opens the copy that is already running. If another program has that port, set `PORT` in `.env`.
