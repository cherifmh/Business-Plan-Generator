"""Boîte à outils de mise en page DOCX (identité graphique du guide)."""
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_TAB_ALIGNMENT, WD_TAB_LEADER
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

NAVY = RGBColor(0x16, 0x32, 0x4F)
GOLD = RGBColor(0xC8, 0x95, 0x2B)
GREY = RGBColor(0x5B, 0x60, 0x66)
DARK = RGBColor(0x1F, 0x29, 0x37)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
NAVY_HEX = "16324F"
GOLD_HEX = "C8952B"
LIGHT_HEX = "F4F6F8"

BODY_FONT = "Calibri"


# ─────────────────────────── bas niveau ───────────────────────────
def _el(tag, **attrs):
    e = OxmlElement(tag)
    for k, v in attrs.items():
        e.set(qn(k), str(v))
    return e


def shade(element, hex_color):
    """Applique une couleur de fond à une cellule ou un paragraphe."""
    pr = element._tc.get_or_add_tcPr() if hasattr(element, "_tc") else element._p.get_or_add_pPr()
    shd = _el("w:shd", **{"w:val": "clear", "w:color": "auto", "w:fill": hex_color})
    pr.append(shd)


def para_border(paragraph, color_hex=GOLD_HEX, size=12, side="bottom", space=4):
    pPr = paragraph._p.get_or_add_pPr()
    bdr = pPr.find(qn("w:pBdr"))
    if bdr is None:
        bdr = _el("w:pBdr")
        pPr.append(bdr)
    bdr.append(_el(f"w:{side}", **{"w:val": "single", "w:sz": size, "w:space": space, "w:color": color_hex}))


def cell_borders(cell, color_hex="D6DBE0", size=4, sides=("top", "bottom", "left", "right")):
    tcPr = cell._tc.get_or_add_tcPr()
    borders = tcPr.find(qn("w:tcBorders"))
    if borders is None:
        borders = _el("w:tcBorders")
        tcPr.append(borders)
    for s in sides:
        borders.append(_el(f"w:{s}", **{"w:val": "single", "w:sz": size, "w:space": "0", "w:color": color_hex}))


def cell_margins(cell, top=90, bottom=90, left=140, right=140):
    tcPr = cell._tc.get_or_add_tcPr()
    mar = _el("w:tcMar")
    for name, val in (("top", top), ("bottom", bottom), ("start", left), ("end", right)):
        mar.append(_el(f"w:{name}", **{"w:w": val, "w:type": "dxa"}))
    tcPr.append(mar)


def no_borders(table):
    tbl = table._tbl
    tblPr = tbl.tblPr
    borders = _el("w:tblBorders")
    for s in ("top", "bottom", "left", "right", "insideH", "insideV"):
        borders.append(_el(f"w:{s}", **{"w:val": "none", "w:sz": "0", "w:space": "0", "w:color": "auto"}))
    tblPr.append(borders)


def keep_with_next(paragraph):
    paragraph.paragraph_format.keep_with_next = True


def add_field(paragraph, instruction, placeholder=""):
    run = paragraph.add_run()
    begin = _el("w:fldChar", **{"w:fldCharType": "begin"})
    instr = _el("w:instrText", **{"xml:space": "preserve"})
    instr.text = f" {instruction} "
    sep = _el("w:fldChar", **{"w:fldCharType": "separate"})
    txt = _el("w:t")
    txt.text = placeholder
    end = _el("w:fldChar", **{"w:fldCharType": "end"})
    for e in (begin, instr, sep, txt, end):
        run._r.append(e)
    return run


# ─────────────────────────── styles ───────────────────────────
def setup_styles(doc):
    styles = doc.styles

    normal = styles["Normal"]
    normal.font.name = BODY_FONT
    normal.font.size = Pt(10.5)
    normal.font.color.rgb = DARK
    normal.paragraph_format.space_after = Pt(4)
    normal.paragraph_format.line_spacing = 1.12
    rpr = normal.element.get_or_add_rPr()
    rfonts = rpr.find(qn("w:rFonts"))
    if rfonts is None:
        rfonts = _el("w:rFonts")
        rpr.append(rfonts)
    for a in ("w:ascii", "w:hAnsi", "w:cs", "w:eastAsia"):
        rfonts.set(qn(a), BODY_FONT)

    h1 = styles["Heading 1"]
    h1.font.name = BODY_FONT
    h1.font.size = Pt(21)
    h1.font.bold = True
    h1.font.color.rgb = NAVY
    h1.paragraph_format.space_before = Pt(2)
    h1.paragraph_format.space_after = Pt(2)
    h1.paragraph_format.keep_with_next = True

    h2 = styles["Heading 2"]
    h2.font.name = BODY_FONT
    h2.font.size = Pt(13.5)
    h2.font.bold = True
    h2.font.color.rgb = NAVY
    h2.paragraph_format.space_before = Pt(14)
    h2.paragraph_format.space_after = Pt(4)
    h2.paragraph_format.keep_with_next = True

    h3 = styles["Heading 3"]
    h3.font.name = BODY_FONT
    h3.font.size = Pt(11)
    h3.font.bold = True
    h3.font.color.rgb = GOLD
    h3.paragraph_format.space_before = Pt(10)
    h3.paragraph_format.space_after = Pt(3)
    h3.paragraph_format.keep_with_next = True

    from docx.enum.style import WD_STYLE_TYPE
    for name, size, italic, color in (
        ("Legende", 8.5, False, GREY),
        ("Chapô", 11, True, GREY),
    ):
        if name not in [s.name for s in styles]:
            st = styles.add_style(name, WD_STYLE_TYPE.PARAGRAPH)
            st.base_style = styles["Normal"]
            st.font.name = BODY_FONT
            st.font.size = Pt(size)
            st.font.italic = italic
            st.font.color.rgb = color
    styles["Legende"].paragraph_format.space_after = Pt(2)
    styles["Chapô"].paragraph_format.space_after = Pt(8)


def header_footer(section, app_name, version):
    section.different_first_page_header_footer = True
    header = section.header
    p = header.paragraphs[0]
    p.text = ""
    p.paragraph_format.tab_stops.add_tab_stop(Cm(16.6), WD_TAB_ALIGNMENT.RIGHT)
    r = p.add_run(f"{app_name}  ·  Guide utilisateur")
    r.font.size = Pt(8)
    r.font.color.rgb = GREY
    r = p.add_run("\t" + f"Version {version}")
    r.font.size = Pt(8)
    r.font.color.rgb = GREY
    para_border(p, GOLD_HEX, size=6, space=2)

    footer = section.footer
    fp = footer.paragraphs[0]
    fp.text = ""
    fp.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = fp.add_run("Page ")
    r.font.size = Pt(8.5)
    r.font.color.rgb = GREY
    f1 = add_field(fp, "PAGE", "1")
    f1.font.size = Pt(8.5)
    f1.font.color.rgb = NAVY
    r = fp.add_run(" sur ")
    r.font.size = Pt(8.5)
    r.font.color.rgb = GREY
    f2 = add_field(fp, "NUMPAGES", "1")
    f2.font.size = Pt(8.5)
    f2.font.color.rgb = NAVY
