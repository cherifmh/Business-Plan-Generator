# Suivi de la mise à jour BTS

Base de comparaison `main` · `a22871d`. Livraison locale sur `codex/bts-local`. Références : Plan-action-plateforme-BTS.pdf du 27 novembre 2026, catalogue JSON associé et directive de reprise. Les zones destinées à la banque et le seuil produit strictement supérieur à 30 000 TND s’appliquent au modèle détaillé. Un dossier historique peut être ouvert quel que soit son montant.

| Exigence | Résultat |
|---|---|
| BTS-01 · p. 1, 5, 6, 14 · fichiers historiques | Reprise versionnée, avertissements et rapprochement explicite. Tests d’aller-retour JSON et PDF structuré. Inventaire local agrégé : 33 PDF avec JSON, 11 PDF texte. Le dossier fictif historique avec JSON a été réexporté puis rouvert dans Chrome. |
| BTS-02 · p. 2, 3, 5 · accueil et mobile | Accueil différencié et exemple isolé vérifiés dans Chrome (1440 et 390 px). Prévisualisation locale et annulation sans écrasement du brouillon. |
| BTS-03 · p. 4, 6, 7 · crédit, calculs et éditions | Cas Atelier Atlas vérifié : 75 000 TND de besoins, 15 000 TND d’apport, 60 000 TND de crédit. Affectations de 48 000 TND aux équipements et 12 000 TND au fonds. PDF et Word contrôlés sur les rubriques 4, 6 et la zone d’avis. Calculs versionnés, données historiques préservées. |
| BTS-04 · p. 7–13 · rédaction assistée | 24 consignes et 72 scénarios simulés. Contrôles chiffrés, négations/réserves, consentement et comparaison avant application. Validation des réponses réelles en pilote. |
| BTS-05 · p. 14 · performance et confidentialité | Atelier Atlas : PDF modifiable 140 866 octets, PDF de présentation environ 141 ko, Word environ 209 ko et JSON 8 080. Premier PDF 4,7 s sur Chrome et build de production. Ancien fichier fictif identifiable : 15 673 340 → 149 032 octets au réexport, puis réouverture. |
| BTS-06 · p. 14 · pilote et publication | Protocole disponible ci-dessous. Aucun résultat du pilote ni autorisation de généralisation. |

Le modèle de référence place l’objet et la justification générale du crédit en rubrique 4, la description du fonds de roulement en rubrique 6, et l’avis du chef d’agence à la fin. [Modèle officiel BTS](https://www.bts.com.tn/public/documents/20260907141323_UP_Espace_Client/20260907141628_UP_Modele-detude-de-projet-superieur-a-30-mille-dinars.pdf)

## Contrôles locaux

- 104 tests réussis, dont 72 cas de rédaction assistée simulée. TypeScript et lint passent. Le lint complet indique trois avertissements de rechargement à chaud, sans erreur.
- Build de production vérifié avec un dossier temporaire isolé. Avertissements de build sur Browserslist, ONNX et certains lots différés de plus de 500 ko.
- Chrome, profil isolé : saisie, 4 téléchargements, reprise d’un PDF modifiable, réédition d’un montant et d’un texte, réouverture JSON, import mobile, dossier historique au seul total d’investissement et PDF sans couche texte.
- Intervention de Sol et revue ciblée d’Astra High. Pas de mesure fiable du quota restant. Prochaine étape : pilote métier et comparaison sur un même téléphone, sous conduite du responsable produit. Sol Medium pour intégrer les retours du pilote, High si un écart affecte les calculs ou la compatibilité.

## Portes de livraison

| Porte | Statut |
|---|---|
| A · Implémentation | Périmètre local implémenté avec les limites ci-dessous. |
| B · Recette technique | Contrôles locaux et revue réalisés. Comparaison sur téléphone, validation des autres variantes historiques disponibles et essai réel des fournisseurs à compléter. |
| C · Validation métier et pilote | En attente de participants et du conseiller métier. |
| D · Publication | Sous décision du responsable produit. |

## Pilote BTS-06

- Recruter cinq participants, dont au moins deux sur téléphone. Préparer un brouillon local Atelier Atlas et des copies de test (JSON historique, PDF modifiable et PDF de présentation). Utiliser uniquement des données fictives dans un environnement privé.
- Donner la même consigne à tous : « Reprenez votre dossier, modifiez l’objet du crédit et la justification du fonds de roulement, puis vérifiez les deux textes dans le document à remettre. » Laisser chacun choisir sa méthode, sans indiquer le bouton ou l’étape.
- Pour chaque personne, noter l’appareil, le chemin choisi, la reprise réussie, la validation de chacun des deux textes, le temps, les erreurs et les demandes d’aide. Atteinte de l’objectif si au moins quatre personnes sur cinq réussissent l’ensemble sans aide, et si au moins deux ont participé sur téléphone. Consigner à part les corrections faites aux propositions IA.
- Faire relire les rubriques 4 et 6, le cadre réservé à la banque et les hypothèses de projection par le conseiller métier avant décision. Le pilote n’a pas encore eu lieu.

## Déploiement progressif et retour arrière

1. Conserver la révision de production et un jeu de dossiers fictifs. En préproduction privée, tester les lecteurs avec `VITE_BTS_BACKUP_FORMAT=legacy` et `VITE_BTS_WRITING_ASSISTANT=off`. Le format legacy garde l’enveloppe v1 et conserve les données présentes.
2. Activer ensuite l’écriture v2 (retirer l’option legacy). Dans les deux sens, vérifier la réouverture et la modification d’un JSON et d’un PDF avec données intégrées. Archiver les originaux avant le pilote.
3. Activer les nouvelles consignes dans l’environnement du pilote (retirer l’option off), puis décider de la généralisation sur les résultats techniques et métier. L’autorisation du responsable produit précède toute publication.
4. Si incident, remettre d’abord `VITE_BTS_WRITING_ASSISTANT=off`. Si le problème concerne l’écriture, revenir à `VITE_BTS_BACKUP_FORMAT=legacy` avec les nouveaux lecteurs. Si nécessaire, restaurer l’artefact précédent. Préserver les brouillons et les fichiers créés entre les deux versions, et réimporter dans une version compatible. Éviter la suppression du stockage navigateur.

## Commandes locales

- `npm.cmd run dev -- --host 127.0.0.1 --port 4186`
- `npm.cmd test`, `npm.cmd run typecheck`, `npm.cmd run lint` et `npm.cmd run build`.
- Sous Windows, si esbuild échoue sur un fichier temporaire bloqué, créer un dossier local ignoré `.tmp-bts-esbuild` et lui affecter `TEMP` et `TMP` pour cette session PowerShell avant de relancer le build.
- Recette Chrome facultative : `node tests/browser-recipe.cjs` avec Playwright installé ou `BTS_PLAYWRIGHT_MODULE` pointant vers un module disponible, et `BTS_CHROMIUM` pour utiliser un Chrome installé. `BTS_TEST_URL` est facultatif (127.0.0.1:4186 par défaut). Le script emploie un profil isolé sans appels externes et stocke les fichiers fictifs dans `.tmp-bts-recette`.

## Revue et limites

- Revue indépendante GPT-6.2 Astra High effectuée. Correctifs intégrés sur salaire annuel hérité, total d’investissement historique, état vide/zéro des fonds et des affectations, condition de remise, horizon de projection, négations/réserves, coordonnées de tiers et revenus de proches, et téléchargement PDF de la relecture.
- Les PDF simples restituent les champs que l’utilisateur confirme depuis les pages repérées. Les scans nécessitent une reprise manuelle depuis l’original. Les formats historiques réels hors échantillons disponibles restent à tester.
- Les contrôles simulés des consignes utilisent des textes fictifs. Les réponses de fournisseurs en ligne, les permutations sémantiques complexes et la compréhension effective de la derja restent à éprouver en pilote. Aucun appel IA payant. Le cache en mémoire dépend de l’identifiant du modèle effectivement exposé par le fournisseur.
- Les mesures sur cet ordinateur ne remplacent pas la comparaison sur un même téléphone. La mesure du réexport historique compare le même dossier, sur un document dont la présentation et la pagination évoluent. Le quota d’abonnement restant est inconnu.

## Correction de suivi · analyse bancaire

L’analyse bancaire historique est rétablie à l’étape 10 à côté de la relecture financière. Elle conserve l’analyse du modèle économique, les ratios, le score indicatif, les recommandations et l’export PDF. La couverture de dette utilise l’annuité réelle de croisière. Le commentaire IA est séparé et facultatif, avec présentation des données et du destinataire avant envoi. Les rapports enregistrés dans les anciens fichiers restent consultables et téléchargeables.
