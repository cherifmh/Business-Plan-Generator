# BPG · Visibilité organique V1

## Point de départ

- Le domaine Vercel servait le commit `88a0f4cb473b8cdbf1eb25eedc7dac0c9771d83d` sur `main`. Ce commit est sauvegardé sur `backup`. Le tag GitHub `backup-production-2026-12-12` conserve l’ancienne sauvegarde `aae7364`.
- L’accueil, `/guide` et `/a-propos` servaient la même coquille React. Le sitemap renvoyait HTTP 404. Une route inconnue renvoyait déjà HTTP 404.
- Chrome mobile simulé, cache froid, trois passages sur le domaine Vercel, CPU ×4 et réseau 1,6 Mbit/s à 50 ms. Médianes avant travaux de 3,66 s pour le LCP, 0 pour le CLS et environ 362 kB transférés pour le JavaScript. Cet essai en laboratoire ne mesure pas l’INP.

## Architecture et changements

- `seo/content.mjs` et `seo/render.mjs` produisent 25 pages indexables dont l’accueil bilingue, un sitemap et un fichier robots. Les pages couvrent les fonctionnalités, la méthode, le contexte tunisien, le dossier BTS, les prévisions financières, le guide, la FAQ, l’auteur, la confidentialité, un simulateur de crédit et un exemple fictif.
- Les métadonnées, les canoniques et le hreflang proviennent des routes éditoriales. Le sitemap omet `lastmod` jusqu’à la mise en place de dates de révision suivies. La valeur par défaut de `SEO_SITE_URL` conserve le domaine Vercel actuel.
- `seo/vite-public.mjs`, `vite.config.ts` et `vercel.json` servent les documents statiques et les erreurs HTTP 404. Vercel ajoute `X-Robots-Tag: noindex` aux prévisualisations. Le build ajoute aussi la directive aux pages publiques quand `VERCEL_ENV=preview`.
- `app.html` charge l’espace de travail à `/app`. Les liens historiques `/guide`, `/a-propos` et `/#study-models` fonctionnent sur le même domaine. Le stockage, les moteurs métier, les fournisseurs et les exports restent en place.
- Les visuels de partage 1200 × 630 reprennent l’icône BPG dans les deux langues. La vitrine sert une feuille de style, un script léger pour le thème et des images locales. L’espace de travail et Puter se chargent à son ouverture.
- Le simulateur de crédit utilise `calculateLoanRepayment` et affiche un échéancier annuel côté navigateur. La page Atelier Mosaïque reprend le cas fictif existant et ouvre sa démo isolée. Les données du simulateur restent dans la page.
- Les guides web et les PDF FR/AR sont actualisés. Les captures de l’espace de travail représentent la même interface.

## Recette et reprise

- La recette locale valide le build, les deux configurations TypeScript, 237 tests Node et les 25 pages publiques dans Chrome, avec navigation bilingue, simulateur, brouillon fictif protégé, guide FR/AR et exports du parcours succinct dans les deux langues. La connexion et la rédaction Puter ont été testées avec un fournisseur simulé. Le lint avec exclusion des répertoires locaux `.tmp-*` ne relève que trois avertissements Fast Refresh existants.
- Le rôle d’architecture et de revue a été confié à GPT-6.3 Astra. GPT-6.1 Terra a contribué au contenu et à la maintenance des guides, sous coordination du modèle principal de la session.
- Le commit de référence validé sur Vercel au début de la recette figure dans le point de départ. Pour identifier la révision locale V1, utiliser `git log -1 --format=%H -- seo/render.mjs`. Comparer ce commit au déploiement de production GitHub et les URL servies à la liste du sitemap.
- À mesurer après publication avec le même profil Chrome que le point de départ. Les données de terrain, notamment l’INP, nécessitent un volume de visites suffisant.

## Activation par le propriétaire

1. Créer une propriété URL dans Search Console pour `https://business-plan-generator-nine.vercel.app/`. Ajouter le jeton de la balise HTML à `SEO_GOOGLE_VERIFICATION` dans les variables de build Vercel. Pour Bing Webmaster Tools, utiliser l’import de propriété vérifiée ou renseigner le jeton HTML via `SEO_BING_VERIFICATION`.
2. Redéployer puis vérifier les balises sur l’accueil. Valider chaque propriété et soumettre `https://business-plan-generator-nine.vercel.app/sitemap.xml`. [Validation dans Search Console](https://support.google.com/webmasters/answer/9008080)
3. Pour mesurer les visites publiques, activer Vercel Web Analytics sur le projet, puis définir `SEO_ANALYTICS=true` en production et redéployer. La page de confidentialité présente les deux choix. Le script s’active après consentement sur la vitrine uniquement. Les événements métier personnalisés sont reportés, car la formule gratuite Vercel ne les inclut pas. [Démarrage avec Web Analytics](https://vercel.com/docs/analytics/quickstart)

Les autres simulateurs, les autres exemples sectoriels et le préremplissage d’un dossier depuis la simulation sont reportés.
