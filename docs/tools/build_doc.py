"""Fabrique du guide utilisateur (DOCX). Deux modes :
   parts  -> un fichier par chapitre (sert à mesurer la pagination réelle)
   final  -> document complet avec sommaire paginé exact
"""
import json
import sys
from datetime import date
from pathlib import Path

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK, WD_TAB_ALIGNMENT, WD_TAB_LEADER
from docx.shared import Cm, Pt, RGBColor

from docx_kit import (DARK, GOLD, GOLD_HEX, GREY, LIGHT_HEX, NAVY, NAVY_HEX, WHITE,
                      add_field, cell_borders, cell_margins, header_footer, keep_with_next,
                      no_borders, para_border, setup_styles, shade)

ROOT = Path(__file__).resolve().parents[2]
CAP = ROOT / "docs" / "captures"
PARTS = ROOT / "docs" / "sources" / "parts"
OUT_DOCX = ROOT / "docs" / "GUIDE_UTILISATEUR_Business_Plan_Generator.docx"

APP = "Business Plan Generator"
VERSION = "1.0"
DATE = date.today().strftime("%d/%m/%Y")
ANN = {s["name"]: s for s in json.loads((CAP / "annotations.json").read_text(encoding="utf-8"))}

CHAPTERS = [
    ("ch1", "1", "Présentation générale"),
    ("ch2", "2", "Découverte de l'interface"),
    ("ch3", "3", "Accès et prise en main"),
    ("ch4", "4", "Utilisation détaillée des fonctionnalités"),
    ("ch5", "5", "Gestion des erreurs et résolution des problèmes"),
    ("ch6", "6", "Conseils pratiques et bonnes pratiques"),
    ("ch7", "7", "Glossaire et assistance"),
]
SECTIONS = {
    "ch1": [("1.1", "À quoi sert l'application ?"), ("1.2", "À qui s'adresse ce guide"),
            ("1.3", "Les services proposés"), ("1.4", "Prérequis techniques"),
            ("1.5", "Ce que l'application ne fait pas")],
    "ch2": [("2.1", "La page d'accueil"), ("2.2", "Les sections de présentation"),
            ("2.3", "L'espace de travail du dossier"), ("2.4", "Naviguer entre les étapes"),
            ("2.5", "Le thème clair et le thème sombre")],
    "ch3": [("3.1", "Accéder à l'application"), ("3.2", "Démarrer un dossier vierge"),
            ("3.3", "Découvrir l'application avec le mode démonstration"),
            ("3.4", "Quitter le mode démonstration"),
            ("3.5", "Sauvegarde automatique et enregistrement manuel"),
            ("3.6", "Reprendre un dossier existant"), ("3.7", "Compte, connexion et mot de passe")],
    "ch4": [("4.1", "Étape 1 — Promoteur"), ("4.2", "Étape 2 — Qualifications"),
            ("4.3", "Étape 3 — Projet"), ("4.4", "Étape 4 — Crédit"),
            ("4.5", "Étape 5 — Centrale Risque"), ("4.6", "Étape 6 — Investissement"),
            ("4.7", "Étape 7 — Marché & Exploitation"),
            ("4.8", "Étape 8 — Rentabilité & Croisière"),
            ("4.9", "Étape 9 — Analyse FFOM"), ("4.10", "Étape 10 — Conclusion"),
            ("4.11", "Améliorer un texte avec l'assistance IA"),
            ("4.12", "Audit & conseils experts"), ("4.13", "Exporter le dossier (PDF / DOCX)"),
            ("4.14", "Enregistrer et recharger un dossier"),
            ("4.15", "Choisir le moteur d'IA (Mode Expert)")],
    "ch5": [("5.1", "Messages liés à la saisie et au financement"),
            ("5.2", "Messages liés à l'assistance IA"), ("5.3", "Messages liés aux exports"),
            ("5.4", "Que faire si le problème persiste")],
    "ch6": [("6.1", "Renseigner les champs correctement"), ("6.2", "Réussir son plan de financement"),
            ("6.3", "Travailler avec l'assistance IA"), ("6.4", "Protéger et conserver ses données"),
            ("6.5", "Gagner du temps")],
    "ch7": [("7.1", "Glossaire des termes métier"), ("7.2", "Sigles et acronymes"),
            ("7.3", "Assistance")],
}


# ─────────────────────── briques de contenu ───────────────────────
def h1(doc, text, new_page=True):
    p = doc.add_heading(text, level=1)
    if new_page and PAGED:
        p.paragraph_format.page_break_before = True
    para_border(p, GOLD_HEX, size=12, space=6)
    return p


def h2(doc, text):
    return doc.add_heading(text, level=2)


def h3(doc, text):
    return doc.add_heading(text, level=3)


def p(doc, text, style=None, italic=False, size=None, space_after=None):
    par = doc.add_paragraph(style=style)
    run = par.add_run(text)
    if italic:
        run.italic = True
    if size:
        run.font.size = Pt(size)
    if space_after is not None:
        par.paragraph_format.space_after = Pt(space_after)
    return par


def rich(doc, chunks):
    """Paragraphe composé de fragments (texte, gras, couleur)."""
    par = doc.add_paragraph()
    for chunk in chunks:
        if isinstance(chunk, str):
            par.add_run(chunk)
        else:
            txt, bold = chunk[0], chunk[1]
            run = par.add_run(txt)
            run.bold = bold
    return par


def bullets(doc, items):
    for it in items:
        par = doc.add_paragraph(style="List Bullet")
        par.paragraph_format.space_after = Pt(2)
        if isinstance(it, tuple):
            r = par.add_run(it[0])
            r.bold = True
            par.add_run(" — " + it[1])
        else:
            par.add_run(it)


def steps(doc, items):
    for i, txt in enumerate(items, 1):
        par = doc.add_paragraph()
        par.paragraph_format.left_indent = Cm(1.0)
        par.paragraph_format.first_line_indent = Cm(-1.0)
        par.paragraph_format.space_after = Pt(3)
        num = par.add_run(f"Étape {i}")
        num.bold = True
        num.font.color.rgb = NAVY
        sep = par.add_run("  " + txt)
        sep.font.color.rgb = DARK


def callout(doc, kind, title, text):
    fills = {"conseil": ("FFF8E7", GOLD_HEX), "attention": ("FDF1F1", "B3261E"), "info": ("EDF3F9", NAVY_HEX)}
    fill, accent = fills.get(kind, fills["info"])
    t = doc.add_table(rows=1, cols=1)
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    t.autofit = False
    cell = t.rows[0].cells[0]
    cell.width = Cm(16.6)
    shade(cell, fill)
    cell_margins(cell, 110, 110, 170, 170)
    cell_borders(cell, accent, size=4, sides=("left",))
    cell_borders(cell, fill, size=4, sides=("top", "bottom", "right"))
    par = cell.paragraphs[0]
    par.paragraph_format.space_after = Pt(1)
    r = par.add_run(title.upper())
    r.bold = True
    r.font.size = Pt(8.5)
    r.font.color.rgb = RGBColor.from_string(accent)
    par2 = cell.add_paragraph()
    par2.paragraph_format.space_after = Pt(0)
    r2 = par2.add_run(text)
    r2.font.size = Pt(9.5)
    doc.add_paragraph().paragraph_format.space_after = Pt(2)
    return t


def table(doc, headers, rows, widths, font=9, header_fill=NAVY_HEX):
    t = doc.add_table(rows=1, cols=len(headers))
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    t.autofit = False
    hdr = t.rows[0]
    for i, htxt in enumerate(headers):
        cell = hdr.cells[i]
        cell.width = Cm(widths[i])
        shade(cell, header_fill)
        cell_margins(cell, 70, 70, 110, 110)
        cell_borders(cell, header_fill)
        par = cell.paragraphs[0]
        par.paragraph_format.space_after = Pt(0)
        r = par.add_run(htxt)
        r.bold = True
        r.font.size = Pt(font)
        r.font.color.rgb = WHITE
    for ri, row in enumerate(rows):
        cells = t.add_row().cells
        for i, val in enumerate(row):
            cell = cells[i]
            cell.width = Cm(widths[i])
            cell_margins(cell, 70, 70, 110, 110)
            cell_borders(cell, "D6DBE0")
            if ri % 2 == 1:
                shade(cell, LIGHT_HEX)
            par = cell.paragraphs[0]
            par.paragraph_format.space_after = Pt(0)
            r = par.add_run(str(val))
            r.font.size = Pt(font)
    doc.add_paragraph().paragraph_format.space_after = Pt(2)
    return t


FIG = {"n": 0}
PAGED = True   # False en mode « parties » : chaque partie est un document autonome


def figure(doc, name, caption):
    FIG["n"] += 1
    img = CAP / "annotees" / f"{name}.jpg"
    doc.add_picture(str(img), width=Cm(16.4))
    doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
    doc.paragraphs[-1].paragraph_format.space_after = Pt(2)
    doc.paragraphs[-1].paragraph_format.keep_with_next = True

    cap = doc.add_paragraph(style="Legende")
    cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = cap.add_run(f"Figure {FIG['n']} — {caption}")
    r.italic = True

    entry = ANN.get(name)
    if entry and entry.get("legend"):
        leg = doc.add_paragraph(style="Legende")
        leg.paragraph_format.space_after = Pt(10)
        leg.add_run("Repères : ").bold = True
        for i, item in enumerate(entry["legend"]):
            rr = leg.add_run(str(item["n"]))
            rr.bold = True
            rr.font.color.rgb = NAVY
            leg.add_run(" " + item["label"] + ("   " if i < len(entry["legend"]) - 1 else ""))


def chapeau(doc, text):
    par = doc.add_paragraph(style="Chapô")
    par.add_run(text)
    return par


# ─────────────────────── page de couverture ───────────────────────
def cover(doc):
    band = doc.add_table(rows=1, cols=1)
    band.alignment = WD_TABLE_ALIGNMENT.CENTER
    no_borders(band)
    cell = band.rows[0].cells[0]
    cell.width = Cm(16.6)
    shade(cell, NAVY_HEX)
    cell_margins(cell, 700, 700, 400, 400)
    par = cell.paragraphs[0]
    par.paragraph_format.space_after = Pt(0)
    r = par.add_run("GUIDE\nUTILISATEUR")
    r.bold = True
    r.font.size = Pt(34)
    r.font.color.rgb = WHITE
    p2 = cell.add_paragraph()
    p2.paragraph_format.space_before = Pt(10)
    r2 = p2.add_run("Prise en main pas à pas")
    r2.font.size = Pt(13)
    r2.font.color.rgb = RGBColor(0xC8, 0x95, 0x2B)

    doc.add_paragraph().paragraph_format.space_after = Pt(10)

    logo = ROOT / "docs" / "sources" / "logo-white.png"
    if not logo.exists():
        logo = ROOT / "public" / "favicon.png"
    if logo.exists():
        doc.add_picture(str(logo), width=Cm(3.2))
        doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
        doc.paragraphs[-1].paragraph_format.space_after = Pt(6)

    t = doc.add_paragraph()
    t.alignment = WD_ALIGN_PARAGRAPH.CENTER
    t.paragraph_format.space_after = Pt(2)
    r = t.add_run(APP)
    r.bold = True
    r.font.size = Pt(26)
    r.font.color.rgb = NAVY

    st = doc.add_paragraph()
    st.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = st.add_run("Générateur de plan d'affaires pour la création\net l'extension d'entreprise en Tunisie")
    r.font.size = Pt(12)
    r.font.color.rgb = GREY
    para_border(st, GOLD_HEX, size=8, space=8)

    d = doc.add_paragraph()
    d.alignment = WD_ALIGN_PARAGRAPH.CENTER
    d.paragraph_format.space_before = Pt(14)
    r = d.add_run(
        "Ce manuel accompagne les porteurs de projet dans la rédaction d'un business plan complet : "
        "saisie guidée en 10 étapes, calculs financiers automatiques, assistance à la rédaction et "
        "export d'un document prêt à présenter à un financeur."
    )
    r.font.size = Pt(10.5)
    r.font.color.rgb = DARK

    info = doc.add_table(rows=4, cols=2)
    info.alignment = WD_TABLE_ALIGNMENT.CENTER
    info.autofit = False
    rows = (("Version du guide", VERSION), ("Date de réalisation", DATE),
            ("Public visé", "Utilisateurs finaux, sans compétence technique"),
            ("Plateforme", "Application web — navigateur de bureau"))
    for i, (k, v) in enumerate(rows):
        c0, c1 = info.rows[i].cells
        c0.width = Cm(5.0)
        c1.width = Cm(11.6)
        shade(c0, "EEF1F4")
        for c, txt, bold in ((c0, k, True), (c1, v, False)):
            cell_margins(c, 80, 80, 130, 130)
            cell_borders(c, "D6DBE0")
            par = c.paragraphs[0]
            par.paragraph_format.space_after = Pt(0)
            r = par.add_run(txt)
            r.bold = bold
            r.font.size = Pt(9.5)

    note = doc.add_paragraph()
    note.alignment = WD_ALIGN_PARAGRAPH.CENTER
    note.paragraph_format.space_before = Pt(26)
    r = note.add_run("Documentation utilisateur — document non contractuel\n"
                     "Les captures d'écran proviennent de l'application en fonctionnement ; "
                     "les identifiants personnels y ont été masqués.")
    r.font.size = Pt(8)
    r.font.color.rgb = GREY
    r.italic = True


# ─────────────────────── sommaire ───────────────────────
def toc(doc, pages):
    head = doc.add_heading("Sommaire", level=1)
    if PAGED:
        head.paragraph_format.page_break_before = True
    para_border(head, GOLD_HEX, size=12, space=6)
    p(doc, "Le sommaire présente les sept chapitres du guide et leurs sections. "
           "Les numéros de page renvoient aux pages du présent document.", style="Chapô")

    for key, num, title in CHAPTERS:
        par = doc.add_paragraph()
        par.paragraph_format.space_before = Pt(9)
        par.paragraph_format.space_after = Pt(3)
        par.paragraph_format.tab_stops.add_tab_stop(Cm(16.4), WD_TAB_ALIGNMENT.RIGHT, WD_TAB_LEADER.DOTS)
        r = par.add_run(f"{num}.  {title}")
        r.bold = True
        r.font.size = Pt(11)
        r.font.color.rgb = NAVY
        page = pages.get(key) if pages else None
        rp = par.add_run("\t" + (str(page) if page else "—"))
        rp.bold = True
        rp.font.size = Pt(11)
        rp.font.color.rgb = NAVY
        for snum, stitle in SECTIONS[key]:
            sp = doc.add_paragraph()
            sp.paragraph_format.left_indent = Cm(0.9)
            sp.paragraph_format.space_after = Pt(1)
            sr = sp.add_run(f"{snum}  {stitle}")
            sr.font.size = Pt(9.5)
            sr.font.color.rgb = GREY

    doc.add_paragraph().paragraph_format.space_after = Pt(4)
    callout(doc, "info", "Comment lire ce guide",
            "Les chapitres 1 et 2 présentent l'outil et son interface : lisez-les une fois. Le chapitre 3 "
            "explique comment démarrer. Le chapitre 4 détaille chaque fonctionnalité, étape par étape : "
            "c'est le chapitre à garder ouvert pendant la saisie. Les chapitres 5 à 7 servent de référence "
            "en cas de difficulté.")


# ─────────────────────── chapitre 1 ───────────────────────
def ch1(doc):
    h1(doc, "1.  Présentation générale")
    chapeau(doc, "Cette application transforme un projet d'entreprise en un dossier structuré, "
                 "chiffré et présentable, sans tableur ni logiciel de bureautique.")

    h2(doc, "1.1  À quoi sert l'application ?")
    p(doc, "Business Plan Generator est une application web qui guide la rédaction complète d'un plan "
           "d'affaires : présentation du promoteur, qualifications, description du projet, montage "
           "financier, étude de marché, projections sur sept ans, analyse des forces et faiblesses, "
           "puis export du dossier final.")
    p(doc, "Elle joue trois rôles à la fois : un formulaire guidé qui ne laisse rien oublier, un moteur "
           "de calcul qui établit les tableaux financiers automatiquement, et un assistant de rédaction "
           "qui propose des textes professionnels à partir des informations saisies.")

    h2(doc, "1.2  À qui s'adresse ce guide")
    bullets(doc, [
        ("Porteur de projet", "vous préparez un dossier de création d'entreprise ou d'extension d'activité."),
        ("Demandeur de financement", "vous devez fournir un business plan à une banque ou à un organisme d'appui."),
        ("Accompagnateur ou conseiller", "vous aidez un entrepreneur à structurer son dossier."),
        ("Étudiant ou formateur", "vous utilisez le mode démonstration pour comprendre la structure d'un business plan."),
    ])

    h2(doc, "1.3  Les services proposés")
    table(doc,
          ["Service", "Ce qu'il apporte"],
          [["Saisie guidée en 10 étapes", "Un parcours ordonné, du promoteur à la conclusion, avec les champs attendus par les financeurs."],
           ["Calculs financiers automatiques", "Chiffre d'affaires, charges, amortissements, échéances de crédit, résultats, point mort."],
           ["Assistance à la rédaction", "Des propositions de textes professionnels, que vous relisez et adaptez librement."],
           ["Audit du dossier", "Un diagnostic de viabilité, les zones de risque et un score de banquabilité."],
           ["Mode démonstration", "Un dossier exemple complet pour découvrir l'outil sans rien saisir."],
           ["Export PDF et DOCX", "Un document prêt à être imprimé ou transmis, avec graphiques et tableaux."],
           ["Sauvegarde et reprise", "Un fichier de projet réenregistrable, et une sauvegarde automatique dans le navigateur."]],
          [4.6, 12.0])

    h2(doc, "1.4  Prérequis techniques")
    table(doc,
          ["Élément", "Nécessaire ?", "Précision"],
          [["Navigateur récent", "Oui", "Chrome, Edge, Firefox ou Safari, à jour. L'application n'est pas prévue pour les versions anciennes."],
           ["Connexion Internet", "Recommandée", "Nécessaire pour l'assistance IA. La saisie et les calculs fonctionnent sans connexion."],
           ["Compte utilisateur", "Non", "L'application ne demande ni inscription ni mot de passe."],
           ["Clé d'IA (facultatif)", "Selon l'usage", "Une clé gratuite peut être ajoutée dans le Mode Expert, ou aucun réglage n'est nécessaire."],
           ["Écran large", "Recommandé", "Les tableaux financiers et le formulaire sont plus confortables sur un écran d'ordinateur que sur un téléphone."]],
          [3.6, 3.0, 10.0])

    h2(doc, "1.5  Ce que l'application ne fait pas")
    callout(doc, "attention", "À lire avant de commencer",
            "L'application n'enregistre aucune donnée sur un serveur : votre dossier reste dans votre "
            "navigateur. Si vous videz les données du navigateur ou changez d'ordinateur, le brouillon "
            "est perdu — pensez à « Enregistrer le Projet » pour conserver un fichier. Les calculs et les "
            "textes proposés doivent toujours être relus et validés par un professionnel avant dépôt d'un "
            "dossier de financement.")


# ─────────────────────── chapitre 2 ───────────────────────
def ch2(doc):
    h1(doc, "2.  Découverte de l'interface")
    chapeau(doc, "L'application se compose de deux espaces : la page d'accueil, qui présente le produit, "
                 "et l'espace de travail, où se remplit le dossier.")

    h2(doc, "2.1  La page d'accueil")
    p(doc, "La page d'accueil est le point de départ. Elle présente en une page la promesse de l'outil et "
           "propose deux entrées : créer un dossier, ou parcourir un exemple.")
    figure(doc, "01-accueil-hero", "Page d'accueil : la promesse, les deux boutons d'entrée et les chiffres clés.")
    table(doc,
          ["Repère", "Zone de l'écran", "Rôle"],
          [["1", "Bouton « Commencer »", "Crée un dossier vierge (menu supérieur)."],
           ["2", "Bouton « Commencer maintenant »", "Même action, depuis le corps de la page."],
           ["3", "Bouton « Voir un exemple »", "Ouvre un dossier de démonstration déjà rempli."],
           ["4", "Titre principal", "Rappel de la promesse : un plan d'affaires en minutes."],
           ["5", "Indicateurs (5 min, PDF/DOCX, 100 %)", "Repères de lecture, sans action."]],
          [1.7, 5.4, 9.5], font=9)

    h2(doc, "2.2  Les sections de présentation")
    p(doc, "En faisant défiler la page d'accueil, vous croisez la liste des fonctionnalités, puis le "
           "processus en trois étapes, enfin un appel à l'action final. Ces sections expliquent ce que "
           "fait l'outil ; elles ne demandent aucune saisie.")
    figure(doc, "02-accueil-fonctionnalites", "Section « Tout ce dont vous avez besoin » : les six fonctionnalités.")
    figure(doc, "03-accueil-processus", "Section « Comment ça marche ? » : saisie, optimisation par l'IA, export.")

    h2(doc, "2.3  L'espace de travail du dossier")
    p(doc, "Une fois un dossier ouvert, l'écran se réorganise autour de trois zones : le sélecteur "
           "d'étapes en haut, la barre d'outils du dossier, puis la fiche de l'étape en cours.")
    figure(doc, "04-formulaire-outils", "L'espace de travail : sélecteur d'étapes, barre d'outils, bandeau de démonstration et première fiche.")
    table(doc,
          ["Repère", "Élément", "À quoi il sert"],
          [["1", "Bandes 1 à 10", "Accès direct à n'importe quelle étape du formulaire (voir 2.4)."],
           ["2", "« Enregistrer le Projet »", "Télécharge un fichier de projet pour la conserver ou la transférer."],
           ["3", "« Charger un Projet (JSON / PDF) »", "Recharge un dossier enregistré, ou reprend les données d'un PDF exporté par l'application."],
           ["4", "« Mode Expert »", "Ouvre les réglages du moteur d'intelligence artificielle (chapitre 4.15)."],
           ["5", "Bandeau « Mode Démonstration actif »", "Rappelle que vous consultez un exemple ; il contient le bouton de sortie."]],
          [1.7, 5.6, 9.3], font=9)
    callout(doc, "info", "Le badge « Expert ANETI Activé »",
            "Il rappelle que le formulaire suit la trame attendue par les organismes d'appui et les banques. "
            "Il ne s'agit pas d'un réglage à activer.")

    h2(doc, "2.4  Naviguer entre les étapes")
    p(doc, "Le dossier se remplit en dix étapes ordonnées : ")
    bullets(doc, [f"Étape {n} — {t}" for n, t in enumerate(
        ["Promoteur", "Qualifications", "Projet", "Crédit", "Centrale Risque", "Investissement",
         "Marché & Exploitation", "Rentabilité & Croisière", "Analyse FFOM", "Conclusion"], start=1)])
    p(doc, "Trois méthodes équivalentes permettent de passer d'une étape à l'autre : cliquer sur un "
           "numéro du sélecteur, utiliser les boutons « Précédent » et « Suivant » en bas de fiche, ou "
           "revenir plus tard sur une étape déjà remplie pour la corriger.")
    callout(doc, "conseil", "Ordre conseillé",
            "Remplissez les étapes dans l'ordre. Les tableaux financiers de l'étape 8 s'appuient sur les "
            "investissements (étape 6) et sur les produits et charges (étapes 7 et 8) : les compléter dans "
            "l'ordre évite de corriger deux fois.")

    h2(doc, "2.5  Le thème clair et le thème sombre")
    p(doc, "L'icône en haut à droite bascule l'interface entre thème clair et thème sombre. Ce réglage "
           "est purement visuel : il ne modifie aucune donnée.")
    figure(doc, "19-mode-sombre", "Thème sombre : la même page d'accueil avec un contraste inversé.")
    callout(doc, "conseil", "À retenir",
            "Le sélecteur d'étapes et la barre d'outils sont visibles à chaque étape : vous pouvez donc "
            "enregistrer, recharger ou configurer le moteur d'IA à tout moment, sans perdre votre saisie.")
