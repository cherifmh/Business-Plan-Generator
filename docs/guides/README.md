# Guides utilisateurs français et arabe

Les guides documentent Business Plan Generator dans l’édition du 12 décembre 2026 (format de sauvegarde 2.0.0). Le site et l’impression utilisent les mêmes sources.

| Emplacement | Contenu |
| --- | --- |
| `src/guides/fr.txt`, `src/guides/ar.txt` | Chapitres éditables en UTF-8. |
| `src/pages/Guide.tsx`, `src/pages/guide.css` | Composition commune, navigation, recherche, légendes et styles d’impression. |
| `src/data/demoData.ts` | Données fictives d’Atelier Atlas et d’Atelier Mosaïque. |
| `docs/guides/cas-pratique.md` | Hypothèses annotées et calculs vérifiés pour les exemples. |
| `public/guides/captures/` | Captures annotées réellement prises dans Chrome sur l’application locale. |
| `public/guides/examples/` | Exports PDF de présentation de l’étude succincte, produits dans l’application. |
| `public/guides/` | Les deux PDF statiques à télécharger. |
| `docs/guides/chrome.cjs` | Prises de vue, impression A4 et recette web locale. |
| `public/fonts/LICENSE-DejaVu.txt` | Licence de la police DejaVu Sans incorporée aux deux guides. |

## Régénérer les PDF

Depuis la racine du dépôt, avec les dépendances du projet installées, un Chrome local et Playwright accessible à Node. Dans Codex, `BTS_PLAYWRIGHT_MODULE` peut pointer vers le dossier `playwright` du runtime fourni. `BTS_CHROMIUM` peut pointer vers `chrome.exe`. Ces deux variables sont facultatives si le module Playwright et son Chromium sont déjà installés.

```powershell
# Premier terminal
npm.cmd run dev -- --host 127.0.0.1 --port 4197

# Second terminal
node docs/guides/chrome.cjs pdf
```

Si des profils Chrome temporaires dans le dépôt bloquent la surveillance Vite sous Windows, démarrer le serveur avec une configuration de surveillance limitée à la session.

```powershell
node --input-type=module -e "import {createServer} from 'vite'; await (await createServer({server:{host:'127.0.0.1',port:4197,strictPort:true,watch:{ignored:['**/.tmp-*/**','**/docs/**','**/public/guides/**']}}})).listen()"
```

`BTS_TEST_URL` permet d’utiliser une autre origine locale. La commande `node docs/guides/chrome.cjs captures` remplace les captures et les deux exemples exportés. La commande `node docs/guides/chrome.cjs captures-updated` actualise uniquement les captures des rubriques Crédit, Investissement et Marché. Si le site tournait avec une surveillance de fichiers désactivée pour les ressources du guide, redémarrer le serveur après l’ajout de nouvelles images. Les captures et la recette ouvrent directement `/app`, tandis que l’impression ouvre `/guide`. Les opérations utilisent des contextes Chrome isolés et bloquent les requêtes externes.

`node docs/guides/chrome.cjs captures-ai` actualise les deux captures de l’assistance rédactionnelle.
`node docs/guides/chrome.cjs captures-market` actualise les deux captures de l’analyse du marché.

## Mettre à jour un chapitre

1. Retrouver le même identifiant de chapitre dans les deux sources. Conserver cet identifiant pour préserver les liens vers le chapitre.
2. Modifier chaque langue. Le format utilise `# id | titre` pour un chapitre, `@ titre` pour une sous-section, `> libellé | texte` pour un encadré, des listes ordinaires et `| cellule | cellule` pour les lignes d’un tableau. La première ligne du tableau définit les en-têtes.
3. Comparer les libellés avec les écrans français et arabes, vérifier les exemples financiers avec les conventions du dossier, puis relire les deux éditions côte à côte.
4. Pour une capture, mettre à jour le sélecteur et les repères dans `capture()`, recapturer depuis des exemples fictifs, puis ajuster les légendes dans `Guide.tsx`.
5. Mettre à jour la date d’édition et la révision documentée dans `Guide.tsx`, puis régénérer les PDF. Contrôler chaque page affichée, le texte sélectionnable, les signets, les liens de sommaire et les tableaux RTL.
6. Construire avec `npm.cmd run build`. Démarrer la prévisualisation sur une origine locale et lancer `node docs/guides/chrome.cjs verify` avec `BTS_TEST_URL` pointant vers cette origine. Vérifier les deux PDF statiques dans `dist/guides/`.

Toute modification fonctionnelle significative doit faire l'objet d'une vérification de son impact sur le guide utilisateur. Mettre à jour les sections concernées dans les deux langues lorsque nécessaire.

Toute modification significative de l’interface entraîne une vérification des captures concernées.
