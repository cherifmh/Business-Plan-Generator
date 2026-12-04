"""Annotation et mise au format des captures d'écran pour le guide.

- fusionne les relevés de coordonnées (geometry*.json)
- dessine un cadre + une pastille numérotée sur chaque élément repéré
- masque les zones sensibles (identifiants personnels)
- redimensionne à 1600 px de large et exporte en JPEG
- écrit docs/captures/annotations.json (ordre des légendes)
"""
import json
import os
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
CAP = ROOT / "docs" / "captures"
ORIG = CAP / "originals"
ANN = CAP / "annotees"
ANN.mkdir(parents=True, exist_ok=True)

NAVY = (22, 50, 79)
GOLD = (200, 149, 43)
MASK = (222, 222, 222)
WHITE = (255, 255, 255)

FONT_BOLD = None
for cand in (r"C:\Windows\Fonts\segoeuib.ttf", r"C:\Windows\Fonts\arialbd.ttf", r"C:\Windows\Fonts\seguisb.ttf"):
    if os.path.exists(cand):
        FONT_BOLD = cand
        break

# ── fusion des relevés ───────────────────────────────────────────────
merged = {}
# geometry.json (relevé de base) d'abord, puis les relevés de rattrapage qui le complètent
order = ["geometry.json"] + sorted(p.name for p in CAP.glob("geometry*.json") if p.name != "geometry.json")
for fname in order:
    f = CAP / fname
    if not f.exists():
        continue
    data = json.loads(f.read_text(encoding="utf-8"))
    for shot in data.get("shots", []):
        name = shot["name"]
        prev = merged.get(name, {})
        merged[name] = {
            "name": name,
            "file": shot.get("file") or prev.get("file"),
            "mode": shot.get("mode", prev.get("mode", "viewport")),
            "scale": shot.get("scale", 2),
            "marks": shot.get("marks") or prev.get("marks", []),
            "masks": shot.get("masks") or prev.get("masks", []),
        }

manifest = []
for name in sorted(merged):
    shot = merged[name]
    src = ORIG / f"{name}.png"
    if not src.exists():
        print(f"!! image manquante : {src}")
        continue
    img = Image.open(src).convert("RGB")
    s = shot["scale"]
    draw = ImageDraw.Draw(img, "RGBA")

    # 1. masques (identifiants personnels)
    for m in shot["masks"]:
        box = [m["x"] * s, m["y"] * s, (m["x"] + m["w"]) * s, (m["y"] + m["h"]) * s]
        draw.rounded_rectangle(box, radius=6 * s, fill=MASK + (255,), outline=(200, 200, 200, 255), width=1)
        if FONT_BOLD:
            f = ImageFont.truetype(FONT_BOLD, 11 * s)
            draw.text(((box[0] + box[2]) / 2, (box[1] + box[3]) / 2), "masqué", font=f,
                      fill=(120, 120, 120), anchor="mm")

    # 2. cadres + pastilles numérotées
    legend = []
    n = 0
    for mk in shot["marks"]:
        if mk.get("missing") or not mk.get("w"):
            continue
        n += 1
        x, y, w, h = mk["x"] * s, mk["y"] * s, mk["w"] * s, mk["h"] * s
        pad = 4
        draw.rounded_rectangle([x - pad, y - pad, x + w + pad, y + h + pad], radius=8,
                               outline=NAVY + (235,), width=max(2, int(1.6 * s)))
        # pastille
        r = int(11 * s)
        cx, cy = x - pad, y - pad
        draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=NAVY + (255,), outline=WHITE + (255,), width=2)
        if FONT_BOLD:
            f = ImageFont.truetype(FONT_BOLD, int(11 * s))
            draw.text((cx, cy + 1), str(n), font=f, fill=WHITE, anchor="mm")
        legend.append({"n": n, "label": mk["name"], "x": mk["x"], "y": mk["y"], "w": mk["w"], "h": mk["h"]})

    # 3. recadrage horizontal (les marges latérales de l'application sont vides)
    #    -> le texte de l'interface gagne ~35 % de taille à largeur de page égale
    x0 = int(img.width * 0.065)
    x1 = int(img.width * 0.935)
    img = img.crop((x0, 0, x1, img.height))

    # 3 bis. recadrage ciblé sur le contenu utile pour les vues où le sujet est
    #        une petite zone (le reste de l'écran étant vide)
    AUTO_CROP = {"16-dossier-complet"}
    if name in AUTO_CROP and shot["marks"]:
        valid = [m for m in shot["marks"] if not m.get("missing") and m.get("w")]
        if valid:
            mx0 = min(m["x"] for m in valid) * s
            my0 = min(m["y"] for m in valid) * s
            mx1 = max((m["x"] + m["w"]) for m in valid) * s
            my1 = max((m["y"] + m["h"]) for m in valid) * s
            m = 60 * s
            box = (max(0, int(mx0 - m) - x0), max(0, int(my0 - m)),
                   min(img.width, int(mx1 + m) - x0), min(img.height, int(my1 + m)))
            if box[2] - box[0] > 200 and box[3] - box[1] > 150:
                img = img.crop(box)

    # 4. redimensionnement pour le document (A4)
    target_w = 1600
    if img.width > target_w:
        img = img.resize((target_w, round(img.height * target_w / img.width)), Image.LANCZOS)
    out = ANN / f"{name}.jpg"
    img.save(out, "JPEG", quality=90, optimize=True, progressive=True)
    manifest.append({
        "name": name,
        "source": f"docs/captures/originals/{name}.png",
        "image": f"docs/captures/annotees/{name}.jpg",
        "width": img.width, "height": img.height,
        "legend": legend,
        "masks": len(shot["masks"]),
    })
    print(f"OK {name:28s} {img.width}x{img.height}  elements={len(legend)}  masques={len(shot['masks'])}")

(CAP / "annotations.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
print(f"\n{len(manifest)} images annotees dans {ANN}")
