"""Planches de contrôle : toutes les pages du PDF en vignettes numérotées.
Usage : python montage.py [dossier_des_pages]"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "docs" / "sources" / "preview-all"
OUT = ROOT / "docs" / "sources"
pages = sorted(SRC.glob("page-*.png"))
print(f"{len(pages)} pages")

font = ImageFont.truetype(r"C:\Windows\Fonts\arialbd.ttf", 18)
COLS, THUMB_W = 4, 250
PER_SHEET = 20

for sheet in range(0, len(pages), PER_SHEET):
    chunk = pages[sheet:sheet + PER_SHEET]
    rows = (len(chunk) + COLS - 1) // COLS
    sample = Image.open(chunk[0])
    thumb_h = round(sample.height * THUMB_W / sample.width)
    pad, label_h = 12, 24
    W = COLS * (THUMB_W + pad) + pad
    H = rows * (thumb_h + label_h + pad) + pad
    sheet_img = Image.new("RGB", (W, H), (245, 246, 248))
    draw = ImageDraw.Draw(sheet_img)
    for i, p in enumerate(chunk):
        r, c = divmod(i, COLS)
        x = pad + c * (THUMB_W + pad)
        y = pad + r * (thumb_h + label_h + pad)
        thumb = Image.open(p).convert("RGB").resize((THUMB_W, thumb_h), Image.LANCZOS)
        sheet_img.paste(thumb, (x, y))
        draw.rectangle([x - 1, y - 1, x + THUMB_W, y + thumb_h], outline=(190, 195, 200))
        num = int(p.stem.split("-")[1])
        draw.text((x + 2, y + thumb_h + 2), f"page {num}", font=font, fill=(30, 40, 55))
    out = OUT / f"planche-{sheet // PER_SHEET + 1}.png"
    sheet_img.save(out)
    print("planche", out.name, sheet_img.size)
