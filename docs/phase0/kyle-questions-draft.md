# Draft for Dave to send to Kyle (and Dennis for question 6)

Not sent. Dave sends it, or asks in person, and the answers go into DECISIONS.md with the date.

---

Kyle,

We're building a new design program that will write the laser files you nest. Before it writes any, I'd like your answers on a few things so the files come out the way you want them:

1. **Material name.** In ProNest, our steel shows up as "MS" with class "O2 Assist". Is that the name the parts list should use for HRPO sheet?
2. **Parts list file.** Gorilla Tables sends a ProNest_Part_List.csv with each pack (part name, file, quantity, material, thickness, customer, order, size). Do you want that with our furniture packs too, or just the DXFs?
3. **Thickness.** Should a 16 ga file say 0.060 (the ProNest row) or 0.0598 (the gauge)? We think ProNest picks the closest row without going over, so 0.0598 could land on the 0.048 row.
4. **Smallest features you trust,** for 16 ga, 11 ga, 7 ga and 1/4:
   - smallest hole
   - hole to edge
   - narrowest web between two cuts (Gorilla Tables uses 0.06 in one place and 1/16 in another)
5. **The ETCH layer.** The ProNest setup we have on file maps ETCH to scribe. Is it safe to send etch lines now, or should our files have no etch at all?
6. **For you and Dennis: the RazorGage file.** What format does the saw want for a cut list (a sample file would be perfect)?
7. **Blum slide plate blanks.** The standards say an R0.18 corner radius on the 18" blank; Tone caught 0.125 back in October. Which is right?
8. **Bending (added 13 Dec 2026).** For each gauge and plate you bend on the brake: the inside radius your tooling gives, the bend deduction (or K-factor) you use, the shortest flange you can hold, and the longest bend the brake takes. A photo of a chart you already use is perfect.
9. **Sharpest point.** The narrowest point the laser cuts cleanly (a needle tip on a gusset). We use 20 degrees for now.
10. **Sheets and sticks you buy.** The sheet size for each gauge, and whether 1x1 16 ga tube and 1x1x1/8 angle come in 20 ft or 24 ft sticks (the invoices say 20, our notes say 24).

Thanks,
Dave
