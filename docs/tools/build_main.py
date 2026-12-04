"""Assemblage du guide : mode 'parts' (mesure) et mode 'final' (document complet paginé)."""
import json
import sys
from pathlib import Path

from docx import Document
from docx.shared import Cm

import build_doc as B
import content2 as C
from docx_kit import header_footer, setup_styles

ROOT = B.ROOT
PARTS = B.PARTS
PAGECOUNTS = ROOT / "docs" / "sources" / "pagecounts.json"

CHAPTER_FUNCS = {
    "ch1": B.ch1, "ch2": B.ch2, "ch3": C.ch3, "ch4": C.ch4,
    "ch5": C.ch5, "ch6": C.ch6, "ch7": C.ch7,
}


def new_document():
    doc = Document()
    setup_styles(doc)
    sec = doc.sections[0]
    sec.page_width = Cm(21)
    sec.page_height = Cm(29.7)
    sec.top_margin = Cm(2.3)
    sec.bottom_margin = Cm(2.0)
    sec.left_margin = Cm(2.2)
    sec.right_margin = Cm(2.2)
    header_footer(sec, B.APP, B.VERSION)
    return doc


def build(keys, pages=None, out=None):
    doc = new_document()
    for key in keys:
        if key == "cover":
            B.cover(doc)
        elif key == "toc":
            B.toc(doc, pages)
        else:
            CHAPTER_FUNCS[key](doc)
    doc.save(str(out))
    return out


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "final"

    if mode == "parts":
        PARTS.mkdir(parents=True, exist_ok=True)
        B.PAGED = False          # pas de saut de page en tête de partie
        for key in ["cover", "toc"] + [k for k, _, _ in B.CHAPTERS]:
            out = PARTS / f"{key}.docx"
            build([key], pages=None, out=out)
            print(f"partie ecrite : {out.name}")
        return

    # mode final
    counts = json.loads(PAGECOUNTS.read_text(encoding="utf-8-sig"))
    cover_pages = counts["cover"]
    toc_pages = counts["toc"]
    pages = {}
    cursor = cover_pages + toc_pages + 1   # première page du chapitre 1
    for key, _, _ in B.CHAPTERS:
        pages[key] = cursor
        cursor += counts[key]
    total = cursor - 1

    B.PAGED = True
    B.FIG["n"] = 0
    out = build(["cover", "toc"] + [k for k, _, _ in B.CHAPTERS], pages=pages, out=B.OUT_DOCX)

    (ROOT / "docs" / "sources" / "pagination.json").write_text(
        json.dumps({"startPages": pages, "expectedTotal": total, "counts": counts}, indent=2), encoding="utf-8")
    print("pages de depart :", pages)
    print("total attendu  :", total)
    print("document       :", out)


if __name__ == "__main__":
    main()
