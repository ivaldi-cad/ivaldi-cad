# Writes one page of a PDF as SVG: its stroked and filled paths and its text,
# read with pypdf (a separate library from the writer), so a drawing can be
# looked at or compared line by line. Images are drawn as grey boxes.
# Usage: python tools/pdf_svg.py <file.pdf> <page index> <out.svg>
#    or: python tools/pdf_svg.py <file.pdf> <page index> -   prints the stroked
#        straight segments as JSON [[x0, y0, x1, y1, width], ...] (PDF points,
#        y up; curves as their chords) for tests.
import sys
from xml.sax.saxutils import escape

from pypdf import PdfReader
from pypdf.generic import ContentStream


def mul(a, b):
    return [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3],
            a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3],
            a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]]


def pt(m, x, y):
    return (m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5])


reader = PdfReader(sys.argv[1])
page = reader.pages[int(sys.argv[2])]
W, H = float(page.mediabox.width), float(page.mediabox.height)
out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">',
       f'<rect width="{W}" height="{H}" fill="white"/>', f'<g transform="matrix(1 0 0 -1 0 {H})">']
m = [1, 0, 0, 1, 0, 0]
stack = []
lw = 1.0
path = []
cur = (0, 0)
segs = []
pen = None
start = None
stroke, fill = "#000", "#000"


def scale(m):
    return (abs(m[0] * m[3] - m[1] * m[2])) ** 0.5


def flush(op):
    global path
    if path and op in ("S", "s", "B", "B*", "b", "b*"):
        w = lw * scale(m)
        for a, b in pending:
            segs.append([round(a[0], 2), round(a[1], 2), round(b[0], 2), round(b[1], 2), round(w, 2)])
    pending.clear()
    if path:
        d = " ".join(path)
        w = max(lw * scale(m), 0.25)
        if op in ("S", "s"):
            out.append(f'<path d="{d}" fill="none" stroke="{stroke}" stroke-width="{w:.2f}"/>')
        elif op in ("f", "F", "f*"):
            out.append(f'<path d="{d}" fill="{fill}"/>')
        elif op in ("B", "B*", "b", "b*"):
            out.append(f'<path d="{d}" fill="{fill}" stroke="{stroke}" stroke-width="{w:.2f}"/>')
    path = []


def rgb(vals):
    v = [float(x) for x in vals]
    if len(v) == 1:
        v = v * 3
    if len(v) == 4:
        c, mm, y, k = v
        v = [(1 - c) * (1 - k), (1 - mm) * (1 - k), (1 - y) * (1 - k)]
    return "#%02x%02x%02x" % tuple(int(255 * min(max(x, 0), 1)) for x in v[:3])


pending = []
xobjs = page["/Resources"].get("/XObject", {}) if "/Resources" in page else {}
for ops, op in ContentStream(page.get_contents(), reader).operations:
    op = op.decode("latin1") if isinstance(op, bytes) else op
    if op == "q":
        stack.append((m[:], lw, stroke, fill))
    elif op == "Q":
        m, lw, stroke, fill = stack.pop()
    elif op == "cm":
        m = mul([float(x) for x in ops], m)
    elif op == "w":
        lw = float(ops[0])
    elif op in ("RG", "G", "K") or (op in ("SC", "SCN") and len(ops) in (1, 3, 4)):
        stroke = rgb(ops)
    elif op in ("rg", "g", "k") or (op in ("sc", "scn") and len(ops) in (1, 3, 4)):
        fill = rgb(ops)
    elif op == "m":
        x, y = pt(m, float(ops[0]), float(ops[1])); path.append(f"M{x:.2f} {y:.2f}")
        pen = start = (x, y)
    elif op == "l":
        x, y = pt(m, float(ops[0]), float(ops[1])); path.append(f"L{x:.2f} {y:.2f}")
        pending.append((pen, (x, y))); pen = (x, y)
    elif op == "c":
        a = [pt(m, float(ops[i]), float(ops[i + 1])) for i in (0, 2, 4)]
        path.append("C" + " ".join(f"{x:.2f} {y:.2f}" for x, y in a))
        pending.append((pen, a[2])); pen = a[2]
    elif op in ("v", "y"):
        a = [pt(m, float(ops[i]), float(ops[i + 1])) for i in (0, 2)]
        path.append("L" + f"{a[1][0]:.2f} {a[1][1]:.2f}")
    elif op == "h":
        path.append("Z")
        if pen and start and pen != start:
            pending.append((pen, start))
        pen = start
    elif op == "re":
        x, y, w, h = (float(v) for v in ops)
        c = [pt(m, x, y), pt(m, x + w, y), pt(m, x + w, y + h), pt(m, x, y + h)]
        pending.extend((c[i], c[(i + 1) % 4]) for i in range(4))
        path.append("M" + " L".join(f"{a:.2f} {b:.2f}" for a, b in c) + " Z")
    elif op in ("S", "s", "f", "F", "f*", "B", "B*", "b", "b*"):
        flush(op)
    elif op == "n":
        path = []
        pending.clear()
    elif op == "Do":
        c = [pt(m, 0, 0), pt(m, 1, 0), pt(m, 1, 1), pt(m, 0, 1)]
        out.append('<path d="M' + " L".join(f"{a:.2f} {b:.2f}" for a, b in c) + ' Z" fill="#ddd" stroke="#999"/>')
out.append("</g>")


def text(t, cm, tm, fd, fs):
    if not t.strip():
        return
    k = mul(tm, cm)
    size = fs * (k[2] ** 2 + k[3] ** 2) ** 0.5
    # Text squeezed sideways to fit its box (the Tz operator, as the title block uses) keeps its squeeze.
    sx = squeeze[0]
    tf = f' transform="translate({k[4]:.2f} 0) scale({sx:.4f} 1) translate({-k[4]:.2f} 0)"' if abs(sx - 1) > 0.005 else ""
    out.append(f'<text x="{k[4]:.2f}" y="{H - k[5]:.2f}" font-family="Arial" font-size="{size:.2f}" fill="#c00"{tf}>{escape(t.strip())}</text>')


squeeze = [1.0]  # the current horizontal scale, saved by q and restored by Q like the rest of the state


def operator(op, args, cm, tm):
    if op == b"Tz" and args:
        squeeze[0] = float(args[0]) / 100
    elif op == b"q":
        squeeze.append(squeeze[0])
    elif op == b"Q" and len(squeeze) > 1:
        squeeze[0] = squeeze.pop()



if sys.argv[3] == "-":
    import json
    print(json.dumps(segs))
else:
    page.extract_text(visitor_text=text, visitor_operand_before=operator)
    out.append("</svg>")
    open(sys.argv[3], "w", encoding="utf-8").write("\n".join(out))
