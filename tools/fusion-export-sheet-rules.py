"""Dump the sheet metal rules Fusion uses (library and this design) to a chart Ivaldi CAD loads.

Steps (about one minute, in Fusion with any design open):
  1. Press Shift+S (or Utilities > Add-Ins > Scripts and Add-Ins).
  2. On the Scripts tab click the green "+" and choose "Script or add-in from device".
  3. Pick the folder holding this file (tools/), then select "fusion-export-sheet-rules" in the list and click Run.
  4. Save fusion-sheet-rules.json when asked and put it in the repo at data/fusion-sheet-rules.json.
It writes fusion-sheet-rules.json next to the file you save from the dialog, in inches, in the shape
bendTableFromChart (packages/core/src/bend.ts) takes: { name, date, source, rows: [{ material, t, inside_r, k }] }.
Fusion's unfold type here is Linear (a K factor), the same formula Ivaldi uses, so equal K and radius give equal flats.
"""
import json
import datetime
import adsk.core
import adsk.fusion

CM_PER_IN = 2.54  # Fusion's API lengths are centimeters


def rows_of(collection, where):
    out = []
    for i in range(collection.count):
        r = collection.item(i)
        t = r.thickness.value / CM_PER_IN
        out.append({
            "material": getattr(r, "material", None) or r.name,  # the rule's material label, else its name
            "t": round(t, 6),
            "inside_r": round(r.bendRadius.value / CM_PER_IN, 6),
            "k": r.kFactor,
            "rule": r.name,
            "where": where,
        })
    return out


def run(context):
    ui = adsk.core.Application.get().userInterface
    design = adsk.fusion.Design.cast(adsk.core.Application.get().activeProduct)
    rows = rows_of(design.librarySheetMetalRules, "library")
    try:
        rows += rows_of(design.designSheetMetalRules, "design")
    except RuntimeError:
        pass  # a design with no sheet metal has no design rules yet
    dlg = ui.createFileDialog()
    dlg.title = "Save the sheet metal rules"
    dlg.filter = "JSON (*.json)"
    dlg.initialFilename = "fusion-sheet-rules.json"
    if dlg.showSave() != adsk.core.DialogResults.DialogOK:
        return
    chart = {"name": "Fusion sheet metal rules", "date": datetime.date.today().isoformat(), "source": "exported from Fusion by tools/fusion-export-sheet-rules.py", "rows": rows}
    with open(dlg.filename, "w") as f:
        json.dump(chart, f, indent=2)
    ui.messageBox("Saved %d rules to %s" % (len(rows), dlg.filename))
