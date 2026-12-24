# GP3a A change to documents only skips the heavy tests

- **State:** done
- **Parent:** GP3
- **Added:** 2026-12-24
- **Finished:** 2026-12-24
- **When done:** A change to the plan lands in minutes, and code never lands without every test.
- **Proof:** One documents only and one code pull request, with the jobs each ran. A documents only change that breaks a document test fails. A test covers the part that decides, and anything it does not know runs everything.
- **Size:** small
- **Waits for:** nothing
- **Lane:** Commands
- **Files:** `.github/workflows/test.yml`, a new small file in `tools/` and its test
- **Builds:** Worker
- **Checks:** Tester
- **From:** Dave's helper, 24 Dec 2026: about 60 test jobs were queued, many of them for documents
