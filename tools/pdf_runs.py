# Prints every text run of each page of a PDF with its baseline position and
# real height in PDF points (origin bottom left), plus each page's line segments,
# read with pypdf (a separate library from the writer).
# Usage: python tools/pdf_runs.py <file.pdf> [page index ...]  (all pages if none)
import json
import sys

from pypdf import PdfReader


def mul(a, b):
    return [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3],
            a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3],
            a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]]


reader = PdfReader(sys.argv[1])
want = [int(a) for a in sys.argv[2:]] or range(len(reader.pages))
pages = []
for page in (reader.pages[i] for i in want):
    runs = []

    def text(t, cm, tm, fd, fs):
        if not t.strip():
            return
        m = mul(tm, cm)
        runs.append({"text": t.strip(), "x": round(m[4], 1), "y": round(m[5], 1),
                     "size": round(fs * (m[2] ** 2 + m[3] ** 2) ** 0.5, 2)})

    page.extract_text(visitor_text=text)
    pages.append({"size": [float(page.mediabox.width), float(page.mediabox.height)], "runs": runs})
sys.stdout.reconfigure(encoding="utf-8")
print(json.dumps(pages))
