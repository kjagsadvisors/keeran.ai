#!/usr/bin/env python3
"""Build complaint PDFs for the account-appeal skill.

  build    statement.md + exhibits/ -> statement PDF (text pages, then one page per exhibit)
  combine  state form PDF + statement PDF -> one complaint PDF
  append   signed complaint PDF + signed supplement PDF -> one PDF (drops stray highlight marks)

Exhibits: image files in a folder, named "<Letter> - <caption>.<png|jpg>", e.g.
  "A - Account Status showing the restriction (Nov 15, 2026).png"
They are added in letter order, one per page, captioned "Exhibit A: <caption>".

statement.md: plain text with light Markdown. "# " = title, "## " = section heading, "- " = bullet,
"1. " = numbered line, blank line = new paragraph, a line starting "____" = signature line.

Needs: pip install reportlab pypdf pillow
"""
from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path


def _need(mod):
    try:
        return __import__(mod)
    except ImportError:
        sys.exit(f"Missing Python package '{mod}'. Run: pip install reportlab pypdf pillow")


def build(statement: Path, exhibits: Path | None, out: Path, footer: str):
    _need("reportlab"); _need("PIL")
    from reportlab.lib.pagesizes import letter
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.lib.units import inch
    from reportlab.platypus import Image, PageBreak, Paragraph, SimpleDocTemplate, Spacer
    from xml.sax.saxutils import escape
    from PIL import Image as PILImage

    ss = getSampleStyleSheet()
    body = ParagraphStyle("b", parent=ss["Normal"], fontName="Helvetica", fontSize=10.5, leading=14.5, spaceAfter=6)
    bullet = ParagraphStyle("bl", parent=body, leftIndent=14, bulletIndent=2)
    h1 = ParagraphStyle("h1", parent=body, fontName="Helvetica-Bold", fontSize=14, leading=18, spaceAfter=6)
    h2 = ParagraphStyle("h2", parent=body, fontName="Helvetica-Bold", fontSize=11.5, leading=15, spaceBefore=8, spaceAfter=4)

    def inline(t):
        t = escape(t)
        return re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", t)

    story, para = [], []

    def flush():
        if para:
            story.append(Paragraph(inline(" ".join(para)), body))
            para.clear()

    for raw in statement.read_text().splitlines():
        line = raw.rstrip()
        if not line.strip():
            flush(); continue
        if line.startswith("# "):
            flush(); story.append(Paragraph(inline(line[2:]), h1))
        elif line.startswith("## "):
            flush(); story.append(Paragraph(inline(line[3:]), h2))
        elif re.match(r"^\s*[-•] ", line):
            flush(); story.append(Paragraph(inline(re.sub(r"^\s*[-•] ", "", line)), bullet, bulletText="•"))
        elif re.match(r"^\s*\d+\. ", line):
            flush(); story.append(Paragraph(inline(line.strip()), bullet))
        elif line.startswith("____"):
            flush(); story += [Spacer(1, 30), Paragraph(inline(line), body)]
        else:
            para.append(line.strip())
    flush()

    if exhibits:
        files = sorted(p for p in exhibits.iterdir() if p.suffix.lower() in {".png", ".jpg", ".jpeg"})
        for p in files:
            m = re.match(r"^([A-Z]{1,2})\s*-\s*(.+)$", p.stem)
            label = f"Exhibit {m.group(1)}: {m.group(2)}" if m else f"Exhibit: {p.stem}"
            w, h = PILImage.open(p).size
            sc = min(8.6 * inch / h, 6.5 * inch / w)
            story += [PageBreak(), Paragraph(inline(label), h2), Image(str(p), w * sc, h * sc)]

    def foot(c, d):
        c.saveState(); c.setFont("Helvetica", 8)
        c.drawString(0.75 * inch, 0.5 * inch, footer)
        c.drawRightString(7.75 * inch, 0.5 * inch, f"Page {d.page}")
        c.restoreState()

    SimpleDocTemplate(str(out), pagesize=letter, leftMargin=0.75 * inch, rightMargin=0.75 * inch,
                      topMargin=0.7 * inch, bottomMargin=0.8 * inch).build(story, onFirstPage=foot, onLaterPages=foot)
    print(f"wrote {out}")


def merge(first: Path, second: Path, out: Path, strip_highlights: bool):
    _need("pypdf")
    from pypdf import PdfReader, PdfWriter
    from pypdf.generic import ArrayObject, NameObject
    w = PdfWriter()
    w.append(PdfReader(str(first)))
    n = len(w.pages)
    w.append(PdfReader(str(second)))
    removed = 0
    if strip_highlights:
        for p in w.pages[n:]:
            if "/Annots" in p:
                keep = [a for a in p["/Annots"] if a.get_object().get("/Subtype") != "/Highlight"]
                removed += len(p["/Annots"]) - len(keep)
                p[NameObject("/Annots")] = ArrayObject(keep)
    w.write(str(out))
    print(f"wrote {out} ({n} + {len(w.pages) - n} pages" + (f", removed {removed} highlight marks" if removed else "") + ")")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    b = sub.add_parser("build"); b.add_argument("statement", type=Path); b.add_argument("--exhibits", type=Path)
    b.add_argument("--out", type=Path, required=True); b.add_argument("--footer", default="Statement of complaint")
    c = sub.add_parser("combine"); c.add_argument("form", type=Path); c.add_argument("statement_pdf", type=Path)
    c.add_argument("--out", type=Path, required=True)
    a = sub.add_parser("append"); a.add_argument("complaint", type=Path); a.add_argument("supplement", type=Path)
    a.add_argument("--out", type=Path, required=True)
    a.add_argument("--keep-highlights", action="store_true", help="keep highlight marks added while signing")
    args = ap.parse_args()
    if args.cmd == "build":
        build(args.statement, args.exhibits, args.out, args.footer)
    elif args.cmd == "combine":
        merge(args.form, args.statement_pdf, args.out, strip_highlights=False)
    else:
        merge(args.complaint, args.supplement, args.out, strip_highlights=not args.keep_highlights)


if __name__ == "__main__":
    main()
