# Guide utilisateur — Business Plan Generator

Les guides bilingues consultables depuis le site et leurs instructions de maintenance sont documentés dans [guides/README.md](guides/README.md). Les éléments ci-dessous décrivent la chaîne de production du précédent guide français.

Dossier de documentation de l'application. Le guide final est en **PDF** (document à diffuser) et en **DOCX** (version modifiable).

## Livrables

| Fichier | Rôle |
|---|---|
| `GUIDE_UTILISATEUR_Business_Plan_Generator.pdf` | Guide final, 34 pages, prêt à diffuser |
| `GUIDE_UTILISATEUR_Business_Plan_Generator.docx` | Version modifiable (Word / LibreOffice) |
| `captures/originals/` | Captures d'écran brutes, pleine résolution (3200 px de large) |
| `captures/annotees/` | Captures annotées, recadrées, telles qu'utilisées dans le document |
| `captures/annotations.json` | Positions des repères numérotés et ordre des légendes |
| `tools/` | Chaîne de production (captures, annotations, composition, conversion) |
| `sources/pagecounts.json`, `sources/pagination.json` | Mesures de pagination utilisées pour le sommaire |

## Chaîne de production

1. **Captures** — `tools/cdp.mjs` pilote Chrome par le protocole DevTools (aucune dépendance) ; `tools/shoot.mjs` exécute le plan de prises de vue et relève les coordonnées des éléments annotés. À exécuter **hors du dossier du projet** (ou depuis `node_modules/`), sinon le serveur Vite surveille les fichiers temporaires d'ESM et s'arrête.
2. **Annotation** — `tools/annotate.py` dessine les cadres et pastilles numérotées, masque les identifiants personnels, recadre et exporte les images en JPEG.
3. **Composition** — `tools/build_doc.py` (mise en page et contenu des chapitres 1-2) et `tools/content2.py` (chapitres 3-7) ; `tools/build_main.py parts` produit un fichier par chapitre.
4. **Mesure de pagination** — conversion de chaque partie en PDF via le LibreOffice embarqué, puis lecture du nombre de pages (`sources/pagecounts.json`).
5. **Assemblage** — `tools/build_main.py final` compose le document complet avec les numéros de page réels du sommaire.
6. **Conversion** — DOCX → PDF via LibreOffice. Le nombre de pages du PDF final doit égaler le total attendu : c'est ce contrôle qui garantit l'exactitude du sommaire.

## Regénérer le guide

```powershell
$py = "<python du runtime>"
& $py docs/tools/annotate.py
& $py docs/tools/build_main.py parts
# (mesurer chaque partie, écrire sources/pagecounts.json)
& $py docs/tools/build_main.py final
# (convertir le DOCX en PDF)
```

## Notes de production

- Les captures proviennent du **mode démonstration** de l'application ; les identifiants personnels (CIN, téléphone, e-mail, adresse) y sont masqués.
- L'audit illustré (figure 19) montre la fenêtre **pendant** l'analyse : le rapport complet nécessite un moteur d'IA configuré.
- Le mode « Serveur Interne (Local) » est documenté comme non disponible, conformément à ce qu'affiche l'application.
- Le sommaire donne la page exacte de chaque chapitre ; les sections sont listées sans numéro de page afin de ne jamais afficher une pagination approximative.
