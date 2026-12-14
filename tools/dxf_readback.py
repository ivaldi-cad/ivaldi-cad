# Reads DXF files back with ezdxf (a separate library from the writer, HANDOFF 4.5d)
# and prints what it found as JSON: version, units, audit errors and every entity
# in model space (polylines as their lines and arcs). The laser tests compare this
# with what was meant to be written.
# Usage: python tools/dxf_readback.py <file.dxf> [...]
import json
import sys

import ezdxf
from ezdxf import recover

out = []
for path in sys.argv[1:]:
    doc, auditor = recover.readfile(path)
    ents = []
    # A polyline (Fusion writes each outline as one) is read as the lines and arcs it is made of.
    flat = []
    for e in doc.modelspace():
        if e.dxftype() in ("LWPOLYLINE", "POLYLINE"):
            flat.extend((v, e.dxf.layer) for v in e.virtual_entities())
        else:
            flat.append((e, e.dxf.layer))
    for e, layer in flat:
        t = e.dxftype()
        d = {"type": t, "layer": layer}
        if t == "LINE":
            d["a"] = [e.dxf.start.x, e.dxf.start.y]
            d["b"] = [e.dxf.end.x, e.dxf.end.y]
        elif t == "ARC":
            d["c"] = [e.dxf.center.x, e.dxf.center.y]
            d["r"] = e.dxf.radius
            d["a0"] = e.dxf.start_angle
            d["a1"] = e.dxf.end_angle
        elif t == "CIRCLE":
            d["c"] = [e.dxf.center.x, e.dxf.center.y]
            d["r"] = e.dxf.radius
        ents.append(d)
    out.append({
        "file": path,
        "version": doc.dxfversion,
        "insunits": doc.header.get("$INSUNITS", None),
        "errors": [str(x.message) for x in auditor.errors],
        "entities": ents,
        "ezdxf": ezdxf.__version__,
    })
print(json.dumps(out))
