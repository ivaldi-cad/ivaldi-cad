# Prints each PDF's pages, page sizes, title, text and fonts as JSON, read with
# pypdf (a separate library from the writer). Usage: python tools/pdf_text.py <file.pdf> [...]
import json
import sys

from pypdf import PdfReader


def fonts_of(resources, found, seen):
    """Every font a page uses, in its own resources and in the forms it draws."""
    if resources is None or id(resources) in seen:
        return
    seen.add(id(resources))
    resources = resources.get_object()
    for font in (resources.get("/Font") or {}).values():
        f = font.get_object()
        found.add((str(f.get("/BaseFont", "")), str(f.get("/Subtype", ""))))
    for x in (resources.get("/XObject") or {}).values():
        x = x.get_object()
        if x.get("/Subtype") == "/Form":
            fonts_of(x.get("/Resources"), found, seen)


out = []
for path in sys.argv[1:]:
    r = PdfReader(path)
    found = set()
    for p in r.pages:
        fonts_of(p.get("/Resources"), found, set())
    out.append({
        "file": path,
        "title": str(r.metadata.title) if r.metadata and r.metadata.title else None,
        "sizes": [[float(p.mediabox.width), float(p.mediabox.height)] for p in r.pages],
        "pages": [p.extract_text() for p in r.pages],
        "fonts": [{"name": n, "subtype": t} for n, t in sorted(found)],
    })
sys.stdout.reconfigure(encoding="utf-8")
print(json.dumps(out))
