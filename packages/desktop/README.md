# Ivaldi CAD on Windows

## The installer

Run `ivaldi-cad-windows-x64-setup.exe` on 64-bit Windows 10 version 22H2 (build 19045) or Windows 11. Setup refuses an older Windows, because the browser that came with it may not run the app, and a computer with no internet cannot get a newer one. Setup installs for your Windows user only, with no administrator rights, no internet connection and nothing else installed first. Then open **Ivaldi CAD** from the Start menu. The app opens in your default browser, within 30 seconds, also the first time and on a slow computer. If it takes longer than a few seconds, the black window says that it is still starting and what it waits for. Keep its black window open while you work, and close it when you are done.

The installer is not signed yet, so Windows may warn before it runs. It is for testing inside the company.

- **Your designs** are in `%LOCALAPPDATA%\Ivaldi CAD\data`. Installing again and uninstalling both leave that folder alone. Setup and the uninstaller only ever delete files that Setup itself put there, so a designs or backup folder inside the program folder is safe too. If anything of yours is left in the program folder after an uninstall, the uninstaller says so.
- **No backup is made** unless you ask for one: put `IVALDI_BACKUP=<folder>` in a file named `.env` in the program folder (`%LOCALAPPDATA%\Programs\Ivaldi CAD`). `IVALDI_DATA=<folder>` in the same file keeps the designs somewhere else.
- **Moving from the ZIP?** Your designs stay in the ZIP's own `data` folder, and the installed app does not show them until you point it there. Close Ivaldi CAD, put `IVALDI_DATA=<the ZIP folder>\data` in the `.env` file in the program folder, and open it again. Keep that folder: it is where your designs are.
- **Close the black window first** before you install again or uninstall (**Settings > Apps > Installed apps**). If it is still open, Setup asks you to close it.
- **Shop files** work with no internet: the cover picture of a drawing set is drawn with the Edge that Windows already has. Without Edge, or with one that does not start, stops half way or takes more than 3 minutes for one picture, no shop files are made, and Ivaldi says which drawing it could not make and why. Renders need Blender 4.5.
- **If a part of the program is missing**, taken by a virus scanner for example, the black window names it and its file, and says to run Setup again. Nothing else of the start is tried.

## An update, and one step back

Run the newer installer over the old one. Your designs and settings are not touched. The version you had stays on the computer, whole, and the shortcut opens the new one only once all of the new one is there: if an update is stopped halfway, the old one still opens.

If a new version is no good, open the Start menu, **Ivaldi CAD**, **Go back to the last version of Ivaldi CAD**. That is the one step. It needs no internet and nothing from the new version, so it also works when the new one does not start. Close the black window first if one is still open. To go forward again, run the newer installer again.

- **A version that is still open** is never deleted, also when Windows could not ask you to close it. It goes with a later update.
- **How far back:** one version. If the newest version never started, it does not count as one: after a second bad update you still go back to the last one that worked.
- **A design the newer version saved** opens in the older one, or is listed with why it does not open there. It is never changed.
- **No copy of your designs is made before an update**, because an update and a step back never write in the data folder.
- **If the shortcut file could not be replaced**, because a program had it open, Setup says so and the shortcut opens the version you had. Run Setup again. With nobody there to read it, Setup ends with code 9.
- **Inside the program folder** each version has its own folder, `v\<id>`. Your `.env` stays above them, so every version reads the same one. The version from before these folders (24 Dec 2026) stays on the disk until you uninstall, because it has no list of its files. So do the half-written `is-*.tmp` files of an update that was stopped, also after an uninstall.

## The test copy

`ivaldi-cad-test-windows-x64-setup.exe` installs **Ivaldi CAD Test** beside the real one. A new version goes there first. It has its own program folder (`%LOCALAPPDATA%\Programs\Ivaldi CAD Test`), designs (`%LOCALAPPDATA%\Ivaldi CAD Test\data`), settings, address (`http://127.0.0.1:5179`), shortcuts and entry in the list of installed programs. Both can be open at once, and taking one out leaves the other as it was. Its Setup refuses a program folder that has the real copy in it, or is inside or around it, and the real one's Setup does the same. A designs folder, backup folder or port set for the whole computer is the real copy's: the test copy only takes these from the `.env` in its own program folder, and does not start on the real copy's port. The screen, the browser tab and the black window all say it is the test copy. To try one of your real designs there, press **Open** in the test copy and pick its file from the real copy's `data\designs` folder: saving makes a new file in the test copy's own folder.

## Build it

On 64-bit Windows with Git, Node.js 22.18 or newer and internet access, from a committed checkout:

```powershell
node packages/desktop/package-windows.mjs
node packages/desktop/package-installer.mjs
```

The first makes `out/desktop/ivaldi-cad-windows.zip`, the second puts it, Node.js and an uninstaller in `out/desktop/ivaldi-cad-windows-x64-setup.exe` with its SHA-256 beside it. With `--test` the second also makes the test copy's installer. Node.js and Inno Setup are pinned and checked by SHA-256. npm packages are checked by the SHA-512 in `package-lock.json`. The build stops if any shipped npm package has no licence file; the texts for packages published without one are in `notices/`.

The build also writes the list of files Ivaldi reads or starts (`parts.mjs`): what `start.mjs` and `tools/shop-files.ts` import, and the threads, fonts, pages and engines those open. Every start looks that each is there and names what is missing. A file that nothing reads, such as a note or a type, is not on the list, so a copy without it starts. What builds and tests the program (`smoke-*`, `package-*` and so on) is not shipped; the build stops if a script of this folder is shipped and Ivaldi does not use it.

The **Windows desktop** job on GitHub builds the installer on every pull request, tries it as two new Windows users (`smoke-clean-profile.ps1`) and keeps it for 7 days as `ivaldi-cad-windows-x64-setup`. When the merge line passed all of it on a commit, the run on main does not do it again: its page gives the address of the merge run, which keeps the installers. The very first start of each user is timed, on two processors: from the double-click to the largest design on screen, 30 seconds at most. The log says how long it took (`COLD START`), and how much of that Ivaldi itself took and how much it stood in line behind other programs of the test machine (`smoke-watch.ps1`): only its own time can make the job red. During the test a firewall rule stops everything those users run from reaching past the computer itself. A second part of the job (`smoke-update.ps1`) starts from the installer people had before updates kept the old version, stops an update halfway and once more in the middle of replacing the shortcut file, updates, goes back, does the same with a version that cannot start, and runs the test copy beside the real one. It does all of that in a program folder with `&` and `%` in its name, with the designs and their backup inside it. It keeps the test copy's installer as `ivaldi-cad-test-windows-x64-setup`.

Both users of that part make shop files from the screen: of the platform bed that comes with Ivaldi, and of a drilled solid and a bent tray (`shop-designs.mjs`). The job hands them over as `shop-sets`, and a Linux job makes the same designs once more from the same commit and compares every file (`shop-set.mjs`). A file must be the same to the byte, but for the time in a STEP file and a zip and the numbers a STEP file gives its entries. A PDF must have the same sheets, sizes and words. Only the cover picture may be a little off, because another browser draws it; the log says by how much, and `COVER` in that file is the most. For one more design, add it to `shop-designs.mjs`, with the files its set must hold: one that is missing or empty is wrong, also when it is so on both sides. The installed program runs in UTC there, so the day on the papers is the same on both sides.

Each of the two users also sets Windows to another language, one to German and one to Japanese (`Set-Language` in `new-user.ps1`, which asks Windows for each and stops when one is not right): the regional settings, the country, the preferred language, the input language and the code page of the black window. Ivaldi's server and the program that makes the shop files each say which language they run in. Then each user draws a plate on screen, with a size typed as 1-1/2 and one as 1.5, saves it and makes its shop files. Those are compared with the ones made in English on Linux, like the others, so a decimal comma in a DXF or a CSV is found. The words of Windows itself stay in English there: they are a download. One user takes out one part of each kind of the installed program, the page, a font, the sketch solver, the 3D engine and Node.js, sees each one named, and lets Setup put them back.

## The ZIP and a source checkout

Both need Node.js 22.18 or newer. In a checkout, run `npm ci` once. In either, double-click `packages\desktop\Ivaldi CAD.cmd`. The extracted ZIP starts with no internet connection and keeps designs in the `data` folder beside `package.json`, so keep that folder when you replace the rest.

The app is at `http://127.0.0.1:5178`. Double-clicking again opens the copy that is already running. If another program has that port, set `PORT` in `.env`.
