# AI4 The shop rules window

- **State:** to do
- **Parent:** AI
- **Added:** 2026-12-24
- **When done:** You read your shop's rules in plain words, change one, and see the part that breaks it light up.
- **Proof:** Browser test by mouse and by keyboard: open a rule, change it, see a pass become a fail and the part light up. Gerarden's set is the first.
- **Size:** large
- **Waits for:** AI3, S3
- **Lane:** Screen
- **Files:** new `packages/app/src/next/rules.tsx`
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave, 24 Dec 2026
- **Jobs:**
  - [ ] The list of rules and check results in plain words
  - [ ] Click a check and the part lights up in 3D
  - [ ] Change a rule, approve it, and see the checks run again
  - [ ] A rule drafted from plain words, waiting for a person's yes
