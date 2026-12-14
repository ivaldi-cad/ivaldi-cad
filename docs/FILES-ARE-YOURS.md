# Your files are yours (draft promise, 14 Dec 2026)

Pain points rows 7 and 11 (`docs/PAIN-POINTS.md`). Claude's draft under the standing rule to decide and log: it is a policy for how Ivaldi treats a person's work, to be tightened by Dave before it is shown to anyone outside the company. Today's facts are marked "true now"; the rest are promises the tests must come to hold.

1. **Open format.** A design is one text file (JSON). Anyone can read it, keep it in git, and compare two of them. True now.
2. **Works offline.** Opening, saving and every export run on the person's own computer with no account and no sign-in. True now for the app and the command line; the Windows .exe and Pages preview (V1 item 9) keep it true.
3. **Old files keep opening.** A new version of Ivaldi opens every design an earlier version wrote. Enforced now by `packages/core/test/old-files.test.ts`: a format change fails it until a migration exists.
4. **Nothing is taken away.** A feature a person has is not removed or moved behind a payment later. A feature may be replaced by a better one that opens the same files. Not tested; a promise.
5. **Open ways out.** STEP, DXF, PDF, CSV and GLB leave the program in standard forms, so leaving is always possible. True now for those formats.
6. **Nothing is lost to a crash.** Unsaved changes are kept as they are made and offered back (autosave, PR 19). A saved version is never changed; the next save is a new version.
7. **No silent failure.** A step that cannot build says why in plain words, and shop files refuse a broken step instead of leaving a hole in the set.

Open: who may see a person's designs once Ivaldi is hosted (I1), pricing (I4). Both are Dave's, later.
