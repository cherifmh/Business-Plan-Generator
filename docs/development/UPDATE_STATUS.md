# Suivi de la mise à jour BTS

## Avis du conseiller avec Puter · 10 décembre 2026

**Diagnostic sur Atelier Atlas fictif.** Au commit `5ef082a`, le routeur gratuit a atteint le délai global de 60,0 s en français sans laisser de temps au modèle de secours. En arabe, il a répondu en 34,9 s avec un ratio de couverture inexact. L’essai direct de Nemotron a épuisé ses 4 096 jetons sans produire de texte visible. Muse Ember a répondu dans les deux langues avec un effort de raisonnement bas. L’option de désactivation du raisonnement a donné un HTTP 400 pour Muse Ember.

**Correction.** La création de l’avis en mode automatique essaie en priorité `openrouter:meta/muse-ember-1.1:free`. La première tentative peut prendre jusqu’à 30 s, ce qui réserve du temps au routeur gratuit de secours dans le délai global de 60 s. Une annulation par l’utilisateur interrompt immédiatement la génération. L’avis reçoit désormais la durée et le taux d’intérêt déclarés du crédit et invite à distinguer la couverture prévisionnelle du suivi de la trésorerie.

| Recette réelle dans Chrome, depuis le champ vide | Avant | Après, deux essais par langue |
| --- | --- | --- |
| Français | Délai dépassé à 60,0 s | 15,2 s et 12,5 s, avis inséré |
| Arabe | Texte reçu en 34,9 s, ratio de couverture inexact | 16,1 s et 12,0 s, avis inséré |

Les quatre essais finaux ont abouti en un appel, avec HTTP 200 et fin normale chez Muse Ember. Après consentement et relecture, le bouton d’utilisation a inséré la proposition dans le dossier. Les textes reprennent la durée de 84 mois et le taux de 10 % d’Atlas et dépassent la longueur indicative de 180 à 280 mots (338 à 386 mots constatés). Le modèle de secours après expiration du délai a été vérifié par simulation.

**Contrôles.** 237 tests, TypeScript, recette simulée Chrome en français et en arabe et build minifié réussis. Lint avec trois avertissements existants en excluant les dossiers temporaires locaux. Le build Windows a utilisé le transfert esbuild en mémoire. Les actions utilisateur restent celles qui figurent déjà dans les guides français et arabe.

## Performance de Puter · 10 décembre 2026

Base `aae7364`, branche de travail `fix/puter-performance`. L’ancienne intégration dans `0f5c5f6` faisait un seul appel SDK sans modèle explicite. La documentation actuelle indique un modèle par défaut payant, donc cette variante exacte a été écartée des essais. La session authentifiée du profil Chrome de recette a été réutilisée. Le pilotage de Firefox sous Windows était indisponible.

**Cause mesurée.** Le routage automatique BPG a attendu 26,943 s sur Gemma 26B et 25,887 s sur Gemma 31B avant un troisième appel de 3,859 s au routeur gratuit. Les deux premières tentatives ont donné des réponses HTTP 429 répétées. La dernière a répondu HTTP 200 avec un arrêt `length` et aucun texte exploitable. Le même appel direct au routeur, sans repli SDK, a aussi reproduit la troncature. Le prompt et le traitement local ont pris au plus quelques millisecondes. Le coût initial de découverte n’a pas été isolé sur cette session. Le délai global de 60 secondes n’a pas été atteint dans cette mesure.

| Même reformulation fictive | Avant | Après |
| --- | --- | --- |
| Automatique | 56,689 s, 3 appels SDK, aucun texte | 3,677 s, 1 appel SDK, question de clarification reçue |
| Sélection manuelle du routeur gratuit | 53,739 s, 3 appels SDK, échec `upstreamRate` | 6,586 s, 1 appel SDK, sortie vide tronquée |
| Appel direct au routeur sans repli BPG | 3,634 à 3,937 s, sortie vide tronquée | Avec raisonnement bas, 3,685 s pour une question de clarification |

**Correction.** Puter démarre avec les modèles gratuits qualifiés du registre, sans attendre un catalogue réseau. L’actualisation manuelle du catalogue ne propose que des variantes prises en charge. Le mode Automatique essaie au maximum deux modèles. Une sélection manuelle épingle une seule variante. Les appels désactivent le repli natif. Le routeur gratuit OpenRouter devient prioritaire pour les tâches rédactionnelles. Il reçoit un effort bas pour les tâches simples et aucun effort demandé pour la création de conclusion. Le raisonnement par défaut est conservé pour les autres tâches complexes. Les réponses partielles restent affichables avec un avertissement. Le délai, les prompts métier, les adaptations Groq et Gemini et le moteur financier sont conservés.

**Recette Chrome sur Atelier Atlas fictif.** Connexion en 0,847 s en automatique et 0,518 s en sélection manuelle. Marché en 4,7 s en reformulation et 13,0 s depuis le champ vide. Conclusion affichée en 9,4 s en français et en 8,8 s en arabe, en un appel par langue. Le contrôle rédactionnel reste nécessaire, notamment pour la durée d’expérience reprise dans les conclusions. L’avis du conseiller a été affiché en 20,7 s sur un essai. Les répétitions ont alterné troncature vide du routeur et HTTP 429 du modèle de secours. Un essai de désactivation du raisonnement pour l’avis n’a pas donné de résultat exploitable. La fermeture du dialogue annule réellement la requête Chrome et conserve le champ. Le modèle final du routeur n’était pas indiqué dans ces réponses. L’essai direct de conclusion réussi avec raisonnement désactivé rapporte 725 jetons en entrée, 283 en sortie et un coût déclaré nul.

**Contrôles.** 236 tests et TypeScript réussis. Lint sans les dossiers temporaires locaux, avec trois avertissements existants. Le lint sans filtre rencontre des erreurs dans d’anciens fichiers temporaires ignorés par Git. Recette simulée Chrome FR/AR pour quota, troncature, consentement, cache et sauvegarde. Build de production minifié réussi avec le transfert esbuild en mémoire après un verrou Windows sur les fichiers temporaires. Les guides FR/AR, les deux captures et les deux PDF de 24 pages sont mis à jour. Téléchargements et correspondance des PDF du build vérifiés.

**Répartition.** Luna Low a comparé l’historique. Terra Medium a vérifié l’accès Firefox. Astra High a évalué le repli imbriqué, la troncature et les options de raisonnement. Le coordinateur a réalisé les mesures Chrome, les modifications et les vérifications.

## Recette interactive de l’assistance IA · 5 décembre 2026

**Préparation.** L’application tourne sur `http://127.0.0.1:4317/` à partir de `codex/ai-restoration-v3` (`1fa31a6`). `main`, `origin/main` et la référence distante `refs/heads/main` pointent sur `7888018`. Les fichiers locaux préexistants ont été préservés. Vite surveille les sources en excluant les dossiers temporaires qui contiennent d’anciens profils de navigateur verrouillés. Chrome utilise un profil de recette isolé et Playwright confirme la présence de la commande « Importer un dossier PDF ou JSON ». L’observation réseau relève les hôtes, méthodes, statuts et types de réponse. Les secrets et le contenu du dossier restent hors du registre.

**Import.** Après le téléversement via l’application, le dossier détaillé ouvert contient l’étude de marché, la conclusion générale et l’avis du conseiller. La présentation du projet, l’offre et la clientèle visée sont également renseignées. Une sauvegarde JSON de référence, téléchargée depuis l’interface et vérifiée au format de reprise, est conservée dans un dossier temporaire hors du dépôt. Une copie anonymisée distincte est prête à importer. Le moteur fournit les mêmes 15 faits financiers pour l’avis dans les deux fichiers.

**Puter.** SDK chargé (HTTP 200) et connexion confirmée dans l’interface après authentification. Deux tests textuels réels distincts depuis le mode Expert, avec `infron:qwen/qwen3.8-27b:free` puis `openrouter:google/gemma-4-26b-a4b-it:free`, ont chacun produit six réponses HTTP 429 et le code `upstream_rate_limited`. Puter signale une limitation du fournisseur amont. Aucun compte n’a été déclaré à court de crédits. Les tests utilisaient la consigne fictive de connexion. Les scénarios rédactionnels Puter sont différés.

**Groq et Gemini.** Clés configurées par l’utilisateur dans le mode Expert. Tests textuels réels réussis dans Chrome avec `qwen/qwen3.8-27b` chez Groq et `gemini-3.1-flash-lite` chez Gemini, HTTP 200 dans les deux cas. La copie anonymisée a été réimportée via la confirmation de remplacement de l’application après sauvegarde du dossier initial.

**Marché, reformulation Groq.** HTTP 200 et premier texte bloqué par le contrôle des négations. Il exprimait une limite concurrentielle par « dépourvu de », omettait un besoin client et qualifiait une affirmation d’observation vérifiable sans source. Après reconnaissance de cette tournure, le deuxième texte omettait encore le besoin. Sur contre-expertise Astra High, la note intégrale devient le seul fait transmis pour la reformulation. Le troisième texte préserve les deux idées et le chiffre source, a été accepté et persiste après rechargement. Il conserve des affirmations présentes dans le PDF, dont le caractère documenté reste à vérifier.

**Marché, création Groq.** Le champ réellement vide déclenchait une demande de brouillon avant toute requête. La création utilise désormais les éléments pertinents du dossier. Le premier résultat reprenait trop d’éléments hors marché et le deuxième réintroduisait une quantité en lettres, bloquée par le validateur. Astra High a limité le contexte à l’offre, la clientèle, le lieu et le canal lorsque disponibles. L’essai suivant a généré en un appel HTTP 200 un texte propre au projet, avec demande et concurrence présentées comme hypothèses. Acceptation et sauvegarde réelles après rechargement. Les deux guides en ligne et les deux PDF de 24 pages ont été régénérés avec les captures FR et AR correspondantes. Les deux téléchargements ont été vérifiés.

**Conclusion Groq.** La première reformulation reproduisait le texte à l’identique. L’essai suivant ajoutait des éléments non étayés. Avec Astra High, la requête de reformulation est recentrée sur le brouillon et les réserves financières qualitatives, et l’interface écarte les copies identiques. La proposition finalement acceptée conserve les perspectives et conditions du texte de référence. La création intégrale a révélé un faux rejet de « une unité spécialisée » prise pour une quantité. Après correction, une conclusion qualitative à la première personne du pluriel a été acceptée et sauvegardée après rechargement. Elle comporte 228 mots, au-dessus de la longueur indicative.

**Marché, reformulation Gemini.** HTTP 200 avec `gemini-3.1-flash-lite`. Le premier résultat exprimait bien l’avantage client avec « s’affranchissant de », que le contrôle lexical n’identifiait pas. Le même scénario a réussi après ajout de cette tournure au contrôle, avec conservation des idées et du chiffre original. Les affirmations de marché du texte source restent à vérifier.

| Scénario | Puter.js | Groq | Gemini |
| --- | --- | --- | --- |
| Connexion réelle | Bloqué par une limitation amont confirmée (Qwen/Infron et Gemma/OpenRouter) | Réussi réellement | Réussi réellement |
| Étude de marché — reformulation | Non testé | Réussi réellement après correction | Non testé |
| Étude de marché — création sans texte | Non testé | Réussi réellement après correction | Non testé |
| Conclusion — reformulation | Non testé | Non testé | Non testé |
| Conclusion — création sans texte | Non testé | Non testé | Non testé |
| Avis du conseiller — reformulation | Non testé | Non testé | Non testé |
| Avis du conseiller — création sans texte | Non testé | Non testé | Non testé |
| Acceptation et sauvegarde | Non testé | Non testé | Non testé |

## Restauration de l’assistance IA · 5 décembre 2026

Base vérifiée sur `main` et `origin/main` à `78880180bb5ab77057dc4b60bb662a9b37e8b215`. Le travail est isolé sur `codex/ai-restoration-v3`. La référence historique `0f5c5f6` utilise un appel Puter avec une seule chaîne et accepte directement le texte. Ce comportement a été reproduit localement avec un SDK simulé.

**Diagnostic.** Sur le même jeu de trois réponses fictives, la version de départ accepte une réponse sur trois et effectue de un à deux appels par proposition. Le jeu couvre un texte direct, une réponse structurée valide et une réponse structurée aux références incomplètes ou inconnues. Les erreurs externes signalées en production ne disposent pas d’une trace authentifiée permettant de déterminer leur cause exacte. En simulation, Puter classait les rejets HTTP 402 et 429 dans la même catégorie, Groq classait un rejet HTTP 400 de paramètre comme inconnu et la validation stricte pouvait rejeter un texte Gemini exploitable à cause des références internes.

**Correction.** Les rubriques de rédaction reçoivent du texte direct en un appel normal. Les réponses structurées historiques restent lisibles et une demande de clarification ou un conflit suspend l’insertion. Les tâches structurées, dont le classement des équipements, conservent leur contrat propre. Le budget augmente une fois si le fournisseur confirme une troncature. Les autres échecs sont expliqués sans relance automatique. Puter expose deux modèles gratuits repérés au catalogue, Qwen chez Infron et Gemma chez OpenRouter, avec sélection et connexion explicites. Les messages distinguent crédit insuffisant, limite temporaire, accès et panne. Les paramètres Groq tiennent compte du modèle et Gemini utilise le texte pour la rédaction. Les clés Groq et Gemini se saisissent dans le navigateur. Les variables publiques de build qui pouvaient les embarquer ont été retirées.

**Contrôles.** Les valeurs sont vérifiées contre les données préparées par l’application. Les propositions financières restent soumises à une relecture. Le texte initial est conservé jusqu’à acceptation. Une proposition bloquée peut être corrigée et validée localement. La première expertise Astra a confirmé l’intérêt du texte direct et d’une validation locale. La seconde a reproduit trois cas qui ont été corrigés et intégrés aux tests. Deux traitaient des inversions de montants entre indicateurs ou années, et le troisième un ancien message de conflit qui contenait également une proposition. La contre-expertise après recette authentifiée reste à faire.

**Mesures.** Les trois réponses simulées sont désormais exploitables dès le premier appel. Pour Atlas détaillé, les consignes passent de 3 012 à 2 608 caractères pour la conclusion FR, de 4 759 à 4 104 pour l’avis FR, de 3 041 à 2 637 pour la conclusion AR et de 4 788 à 4 133 pour l’avis AR. Les plafonds restent de 620 et 920 tokens en français et de 775 et 1 150 en arabe. Aucune consommation fournisseur n’a été mesurée.

**Vérifications et guides.** Les 269 tests, TypeScript, le lint ciblé et le build passent. Chaque adaptateur simulé a traité une rubrique ordinaire, une conclusion et un avis dans chacune des deux langues, en un appel par cas. Chrome a vérifié l’assistance simulée, la correction locale, le consentement et la réouverture en français et en arabe, ainsi que les exports et la fiscalité des deux modèles d’étude. La rubrique Assistance IA, sa capture dans les deux langues et les deux PDF de 24 pages ont été actualisés. Les 21 entrées de sommaire de chaque guide et les téléchargements depuis la prévisualisation locale ont été contrôlés.

**Publication suspendue.** Le catalogue public et la fenêtre de connexion Puter ont répondu. L’ouverture de session Puter et la saisie des clés gratuites Groq et Gemini restent nécessaires pour la recette réelle. Le commit de production vérifié demeure `78880180bb5ab77057dc4b60bb662a9b37e8b215`. Cette restauration attend les générations authentifiées sur dossiers fictifs et la contre-expertise finale avant publication.

## Assistance rédactionnelle · 5 décembre 2026

Base de travail et version de production vérifiées après `git fetch` sur `0c9609784e43ad4d807b1dff9f6ddc649e0d8605`. Les fichiers de travail antérieurs sont conservés.

**Diagnostic.** Le SDK Puter et le catalogue se chargent sur localhost et Vercel. Deux essais textuels sur la variante gratuite, sans session, n’ont pas abouti dans la fenêtre d’observation. L’intégration précédente déléguait la connexion à l’appel de rédaction après chargement asynchrone, sans distinguer les rejets structurés des erreurs JavaScript. Sur dossiers fictifs, le moteur rejetait une conclusion en « Notre projet », des formes arabes de la première personne, « الأعمال » interprété comme un effectif, et un avis professionnel conditionnel formulé en « financement justifié sous réserve ».

**Correctifs.** L’action de connexion Puter est explicite et indépendante de l’envoi. Le modèle catalogue `infron:qwen/qwen3.8-27b:free` est nommé et le traitement distingue texte, blocs, refus et troncature. Le test de connexion envoie une consigne minimale et n’accorde aucun consentement au dossier. Les erreurs sont classées et traduites sans afficher la réponse technique brute. Groq et Gemini utilisent leur catalogue et le mode JSON. La génération est limitée à un appel fournisseur et au plus une correction rédactionnelle. Seule une troncature signalée augmente le budget de relance. Le cache tient compte de la configuration et ne conserve que les propositions validées. Fermer la fenêtre annule l’attente et, si aucun autre lecteur n’est présent, la requête compatible.

**Deux rubriques.** Les variantes de voix, formulations conditionnelles et signes de ponctuation légitimes sont acceptés. Les unités, périodes, chiffres, réserves, accords bancaires inventés et risques financiers documentés restent contrôlés. Une demande de crédit absente demeure distincte d’une absence de crédit confirmée. Les calculs financiers et fiscaux restent ceux de la plateforme.

**Mesures sur les démonstrations.** Sur Atlas en détaillé, le contexte et les instructions passent de 3 071 à 3 012 caractères pour la conclusion FR et de 5 040 à 4 759 pour l’avis FR. En arabe, 3 060 → 3 041 et 5 069 → 4 788. Plafonds détaillés FR de 620 et 920 tokens. En arabe, marge de 25 % sur les deux rubriques, soit 775 et 1 150. Ces valeurs sont des plafonds locaux, sans mesure de facturation fournisseur.

**Vérifications locales.** 268 tests, TypeScript, lint ciblé et build réussis. Chrome a vérifié Puter simulé en français et en arabe, le consentement, le quota, le cache et l’acceptation suivie d’une réouverture. La recette des deux modèles vérifie la fiscalité, l’analyse bancaire, les exports et la reprise. Les deux guides de 24 pages ont été régénérés avec captures, contrôlés en aperçu et téléchargés depuis le build local. Le lint intégral rencontre toujours l’erreur du fichier temporaire local `.tmp-audit-post/i18n-patch.cjs`.

**Recette réelle en attente.** La fenêtre de connexion Puter s’ouvre réellement et son annulation est traitée par l’éditeur. Aucune session authentifiée ni clé Groq ou Gemini n’est configurée dans la recette isolée. Le fournisseur local a échoué en production au chargement Hugging Face sous la politique CSP existante. La publication a été demandée après communication de ces résultats. La génération Puter authentifiée reste à confirmer avec un compte et un quota gratuits.

## Conditions du crédit et marché · 5 décembre 2026

Base vérifiée après `git fetch` sur `main` et `origin/main` à `07f832149930a12adc206a8ae5a69d7b4046c3b1`, sans écart. Les fichiers locaux non suivis ont été conservés.

**Crédit.** L’affichage de la durée et du taux dépendait d’un montant positif. Les champs canoniques `bankLoan`, `loanDuration` et `loanInterestRate` sont regroupés dans le plan de financement et toujours éditables. Le nouveau dossier distingue montant absent, montant nul et taux nul. Le moteur et les deux modèles utilisent les mêmes conventions d’échéancier, de charges et de couverture.

| Zone | Avant | Après |
| --- | --- | --- |
| Analyse du marché | Clientèle, demande et concurrence | Deux zones. D’un côté les constats, la concurrence et le créneau, de l’autre les acheteurs prioritaires et leurs critères. |
| Stratégie commerciale | Sept axes. Prix qualitatif et prix par unité se recoupaient dans la consigne. Distribution, processus et ventes sollicitaient tous des éléments de parcours. | Sept axes avec des missions distinctes. Le prix unitaire, les produits, le canal de vente, le personnel et les équipements déjà saisis servent de contexte. Les actions commerciales, la réalisation et l’encaissement ont des aides propres. |
| Organisation de l’exploitation | Emplacement, ventes et paiements, achats et règlements, fournisseurs. | Trois zones. Contraintes techniques, encaissements, et approvisionnement avec fournisseurs et conditions de règlement dans `purchasingBreakdown`. |
| Total détaillé | 13 zones et 13 consignes actives | 12 zones et 12 consignes. La consigne Fournisseurs rejoint celle de l’approvisionnement. Le succinct conserve ses observations commerciales dans la FFOM. |

**Sauvegardes.** Les montants divergents restent visibles. Les durées historiques sont reprises en mois et les taux explicites à zéro sont conservés. Les conditions incohérentes restent à vérifier. Les anciens champs Produit, Processus et Fournisseurs rejoignent leurs champs actifs. Les passages de stratégie clairement identifiés sont reportés dans l’axe correspondant. Les autres sont consultables sous « Notes commerciales historiques à relire ». La fusion écarte les doublons, conserve les variantes à relire et préserve les traductions. Deux réimportations successives sont testées.

**Validation.** 260 tests passent, dont calculs, migrations, sauvegardes, réponses IA simulées et exports. Chrome a contrôlé les deux langues, les deux modèles, la dette à taux nul, la modification du crédit, les exports PDF de présentation, PDF réimportable, Word, JSON et l’analyse bancaire. Vérification ciblée à 390 et 1 440 px. TypeScript et build de production réussis. Le lint des sources, scripts concernés et tests a trois avertissements existants. Le lint intégral rencontre l’erreur de syntaxe initiale dans le fichier local `.tmp-audit-post/i18n-patch.cjs`.

**Guides.** Le guide en ligne et les deux PDF de 24 pages documentent la saisie, les 7P et la reprise. Les captures de financement et de marché ont été refaites en français et en arabe. Le sommaire de chaque PDF dispose de 21 liens sur sa page, avec texte sélectionnable et rendu RTL contrôlé. Les téléchargements de la prévisualisation de production correspondent aux fichiers du dépôt.

**Accès direct en production.** La première recette Vercel a confirmé les deux sections et les PDF, puis relevé une réponse 404 à l’ouverture directe de `/guide`. La règle existante pour `/a-propos` a été étendue à cette seule route. La recette du guide contrôle aussi le statut HTTP avant de vérifier la page et les téléchargements.

## Simplification du financement et de la reprise · 5 décembre 2026

Branche locale `main`, HEAD de départ `e4229bd`. Les fichiers documentaires non suivis présents au départ ont été conservés.

| Ancienne donnée | Source active | Reprise et contrôle |
| --- | --- | --- |
| Demande de crédit et crédit bancaire | `bankLoan` dans le plan de financement | Le plan de financement est prioritaire, y compris à zéro. En l’absence du poste bancaire, la demande historique est reprise. Les écarts sont archivés et affichés sous le crédit à vérifier. |
| Durée et taux dans Crédit, taux également dans les prévisions | `loanDuration` en mois et `loanInterestRate` en pourcentage, avec le crédit bancaire | Les unités sont conservées. Un taux à 0 % est valide. Une condition manquante laisse l’échéancier indisponible. |
| Année à sélectionner dans la confirmation | `referenceYear` | L’année du dossier est prioritaire, puis la date de sauvegarde si elle est exploitable. |
| Montant, justification et hypothèses du fonds de roulement | Montant au financement, justification et hypothèses facultatives dans Crédit | Les textes et valeurs sont conservés. L’estimation n’est retenue que par action de l’utilisateur. Les appels IA sont manuels et reçoivent les seules hypothèses disponibles, y compris zéro. |
| Produit / description de l’offre, processus / procédé | `productsDescription`, `manufacturingProcess`, intégrés aux 7P | Deux saisies supprimées dans le détaillé. Les doublons textuels sont écartés. Les textes distincts sont réunis et signalés pour relecture, avec conservation des historiques de traduction. Prix, distribution, communication, personnel, preuves tangibles, clientèle, concurrence, implantation et règlements restent disponibles. |

Les sept dimensions commerciales restent adossées aux mêmes informations métier.

| Dimension | Saisie dans Marché et exploitation | Données réutilisées ou complémentaires |
| --- | --- | --- |
| Produit | `productsDescription` | Intègre l’ancien P1. La présentation, les noms des offres et les avantages du projet servent de contexte. |
| Prix | `marketingP2_price` | Politique tarifaire et remises. Les prix unitaires chiffrés sont repris des prévisions. |
| Distribution | `marketingP3_place` | Circuits et livraison. Le canal général du projet et l’implantation restent disponibles. |
| Communication | `marketingP4_promotion` | Actions et public visé. L’ancienne stratégie générale est conservée pour lecture. |
| Personnel | `marketingP5_people` | Relation client et qualité du service, avec les postes existants comme contexte. |
| Processus | `manufacturingProcess` | Intègre l’ancien P6. Les modalités d’encaissement et de règlement restent dans les rubriques dédiées. |
| Preuves tangibles | `marketingP7_physicalEvidence` | Preuves de qualité, présentation et signalétique. Le descriptif du local et les investissements restent distincts. |

- **Contrôles financiers.** À données équivalentes, comparaison avec HEAD des prévisions, plans de financement et couvertures de dette sur deux scénarios. Le détaillé avec 60 000 DT conserve 5 719,438 DT d’intérêts en année 1. Le scénario succinct avec 6 000 DT à 0 % conserve 0 DT d’intérêts. Les calculs fiscaux et sociaux sont inchangés.
- **Compatibilité et tests.** 259 tests réussis, vérification TypeScript et build de production réussis. Recettes Chrome du détaillé et du succinct en français et en arabe, fichiers Word, PDF de présentation et réimportable, JSON, analyse bancaire, récupération PDF et reprise d’un dossier divergent. Les fournisseurs IA n’ont pas été appelés.
- **Documentation.** Les chapitres Crédit et centrale des risques, Investissements et financement, Marché et Reprise utilisent les mêmes sources bilingues en ligne et dans les deux PDF. Les captures du fonds de roulement, du crédit bancaire et des 7P ont été refaites dans les deux langues. Deux PDF A4 balisés de 24 pages ont été rendus et inspectés, avec 22 destinations internes valides dans chacun. Les téléchargements locaux correspondent aux fichiers régénérés. `AGENTS.md` rappelle la procédure de maintenance incrémentale.
- **Relecture.** Les écarts historiques sont à relire dans Investissement et les textes réunis dans Marché. Une ancienne valeur bancaire nulle sans indicateur de provenance reste visible en cas de divergence, afin que l’utilisateur puisse vérifier son caractère intentionnel.
- **Lint.** Les sources, les tests et le script du guide passent avec trois avertissements React existants. Le lint intégral renvoie l’erreur de syntaxe déjà enregistrée pour le fichier temporaire non suivi `.tmp-audit-post/i18n-patch.cjs`.

## Référentiel fiscal tunisien TN-2026.1 · 5 décembre 2026

Branche locale `main`, HEAD de départ `9c9f22320d1e1a08b6d9c1f5654696b241f43461`. Les onze chemins documentaires non suivis signalés au départ et leurs contenus ont été préservés. Aucun commit local.

1. **Diagnostic et sources.** Le barème IRPP 2025 et le forfait ordinaire cumulatif étaient déjà présents. Les classes CNSS 4 à 9, l’assiette SMIG et l’uniformité des quatre trimestres s’écartaient du référentiel demandé. Les minimums étaient uniquement fixes. Il manquait le forfait optionnel, les deux variantes BNC, la CSS et l’état fiscal hérité entre exercices.
2. **Calculs et transitions.** Barèmes et paramètres dans `src/data/tunisianFiscalRules.ts`. Assujettissement, IRPP, IS, CSS, cotisations, minima et transitions dans `src/utils/tunisianFiscal.ts`. Les sorties sont persistantes durant une simulation et recalculées à chaque changement d’hypothèses.
3. **Intégration.** Les deux parcours consomment les mêmes résultats annuels. Les échéances du forfait optionnel alimentent le flux net, la VAN, le TRI, le délai de récupération et la couverture de la dette. Le résultat net et la CAF restent rattachés à l’exercice de la charge. Le rapprochement distingue charge, versements et solde. La moyenne mensuelle du succinct reste définie comme montant annuel divisé par douze. Pas de trésorerie mensuelle à dates réelles dans cette version.
4. **Saisie et reprise.** Le référentiel s’active sur les nouvelles études. Les dossiers sans `fiscal.version` gardent leur calcul historique. L’action de configuration permet d’actualiser une simulation existante, avec saisie de sa catégorie et conservation des montants et réglages existants. Une assiette CNSS saisie dans un ancien dossier doit être confirmée ou effacée pour revenir au barème. Le JSON et le PDF réimportable conservent les données sources. Une fiche fiscale invalide à l’import déclenche un message de révision. Les calculs annuels dérivés se reconstruisent, les avis enregistrés restent disponibles pour relecture.
5. **Contrôles.** 246 tests avant modification, 262 après. TypeScript et build de production réussis. Le lint sans filtre trouve une erreur de syntaxe dans le script local préexistant et non suivi `.tmp-audit-post/i18n-patch.cjs`. Le lint avec les dossiers temporaires exclus réussit avec trois avertissements React préexistants. Les deux modèles ont passé la recette Chrome en français et en arabe à 390 et 1 440 px, avec génération PDF de présentation, PDF réimportable, DOCX, JSON et rapport bancaire. Extraction des valeurs de référence dans douze PDF et quatre DOCX. Voir le [rapport fiscal](FISCAL_TN_2026.md). Les guides dans l’application ont reçu une mise à jour ciblée. Les PDF historiques des guides restent associés à leurs démonstrations.

**Reprise.** Confirmer les cas réglementaires listés dans le rapport. Renseigner la date effective, l’assiette et les exceptions avec les pièces du dossier, puis figer les hypothèses de prévision avant une mise en service. Aucun déploiement.

## Guides utilisateurs français et arabe · 4 décembre 2026

Branche locale `main`, révision de référence `8e166651db8dc041978ada03a2a0390ae23854ad`. Les fichiers de travail documentaires préexistants ont été conservés.

- **Exploration.** Deux parcours, étude succincte en neuf rubriques et détaillée en dix. Démonstrations Atlas et Mosaïque, navigation bilingue, devis HTVA/TTC, analyse bancaire et reprise identifiés dans la révision en cours. Les deux exemples réutilisent les données fictives de `src/data/demoData.ts`.
- **Rédaction et intégration.** Vingt chapitres et une annexe dans chaque langue. Les sources et ordres de chapitre sont dans `src/guides/`. Les fiches sur les résultats et les sorties utilisent les conventions observées dans les calculs et éditions. La route `/guide` affiche le sommaire, la recherche, les deux téléchargements et le lien de retour. La route est imbriquée sous l’espace existant afin de garder l’éditeur monté. Les crédits et le texte « À propos » sont centralisés dans `interfaceMessages.ts`.
- **Captures et maintenance.** Les images et exemples exportés sont dans `public/guides/`. Voir [la procédure de production](../guides/README.md) et [les calculs des cas fictifs](../guides/cas-pratique.md).
- **Livraison.** Vingt chapitres et l’annexe rédigés en français et en arabe. Huit captures annotées par langue, deux exemples PDF de présentation et deux manuels A4 s’appuient sur les démonstrations locales. Le PDF français compte 24 pages et 868 418 octets. Le PDF arabe compte 24 pages et 871 932 octets. Les deux sont sous `public/guides/`.
- **Contrôles PDF.** Inspection des 48 pages rendues avec Poppler, vérification à taille de lecture de l’impression RTL et des tableaux, couche texte, auteur localisé et 21 cibles internes dans chaque sommaire. Les montants groupés ont été isolés pour conserver l’ordre de lecture gauche à droite au sein des paragraphes arabes. Certaines extractions de texte arabe peuvent réordonner des segments mixtes selon le lecteur.
- **Contrôles logiciels.** 246 tests réussis, TypeScript et build valides, lint sans erreur avec les trois avertissements React préexistants. Chrome a réussi les recettes du détaillé, du succinct et de l’accueil. La recette du guide couvre 320, 390, 768 et 1 440 px dans les deux langues, le clavier, la recherche locale, les téléchargements comparés octet par octet, le changement de langue et la conservation du brouillon. Le build affiche les avertissements habituels de Browserslist, ONNX et de taille de certains lots.
- **Fichiers principaux.** `src/pages/Guide.tsx`, `guide.css`, `src/guides/` et `public/guides/` pour l’édition. Route, navigation et crédits dans `src/App.tsx`, `src/pages/Index.tsx`, `About.tsx`, `workspace.css`, `src/components/{Features,Header,SiteFooter}.tsx` et le dictionnaire `interfaceMessages.ts`. Procédures locales dans `docs/guides/`, contrôle d’accès ajusté dans `tests/home-browser.cjs`.
- **A · Réalisation technique.** Implémentation et recette locale. Le moteur, les conventions financières et les formats de sauvegarde restent ceux de la révision de référence.
- **B · Documentation et langue.** Contrôles techniques et relecture interne réalisés. Faire confirmer la terminologie arabe des postes financiers sensibles déjà signalés dans le suivi BTS.
- **C · Pédagogie et métier.** Faire suivre à un nouveau promoteur les chapitres sur l’investissement, la reprise et la remise. Faire relire par le conseiller les résultats et la correspondance des postes ambigus de l’étude succincte. Les fournisseurs IA réels et les PDF historiques hors échantillons n’ont pas été testés dans ce chantier.
- **D · Publication.** Travail local. Autorisation de diffusion à obtenir séparément.
- **Reprise.** Commencer par le pilote et la relecture des termes métiers, puis corriger les chapitres concernés dans les deux langues. Configuration suggérée, Sol Medium pour l’édition et Sol High pour les conventions financières. Aucun sous-agent lancé, aucun commit créé.

## Intégration de l’étude succincte · 4 décembre 2026

Branche locale `codex/bts-succinct`, base `2ce9103`, implémentation `445cb3a`. Les six chemins documentaires préexistants restent dans l’espace de travail. Le formulaire joint comporte neuf rubriques utiles reproduites par un seul formulaire React, un registre de parcours, le moteur financier et les lecteurs existants. Les formats structurés écrivent `studyModel`. L’absence de cet identifiant conserve le parcours historique détaillé. Les PDF sans données intégrées utilisent le titre pour proposer un parcours avec confirmation à l’écran.

| Rubrique du formulaire | Données et source | Validation ou calcul | Sorties et libellés |
| --- | --- | --- | --- |
| 1 · Promoteur · p. 1 | Identité, CIN, coordonnées, formation, situation et garanties partagées. Identifiant national facultatif, occupation du logement, revenus familiaux et autres charges déclarés. | Revenus des parents pour le célibat, du conjoint pour le mariage, loyer pour la location. Coordonnées et identifiants hors contexte IA. | Champs FR/AR et montants au millime. |
| 2 · Qualification et expérience · p. 1 | Diplômes scientifiques et professionnels, organismes, années, formations et stages du formulaire commun. | Données saisies par le promoteur. | Deux tableaux de diplômes, formations et expériences. |
| 3 · Projet · p. 2 | Activité, création/extension, implantation, superficie, investissement, avantages, autorisations et modalités d’occupation. | Données déclaratives, réponses inconnues aux avantages et autorisations gardées ouvertes. | Présentation FR/AR et loyer mensuel déclaré. |
| 4 · Crédit · p. 2 | Objet `loanPurpose`, justification `creditRationale`, conditions et montants du financement. | Rapprochement du crédit sollicité et de `bankLoan`. Reprise de `loanJustification` sans réaffectation. | Objet et justification séparés de la description du fonds de roulement. |
| 5 · Centrale des risques · p. 2 | Déclarations BTS et système bancaire, provenance, période et quatre taux ou comparaisons à renseigner selon les informations communiquées par la banque. | Taux de 0 à 100. Valeur absente distincte de zéro. Champs réservés exclus du contexte IA. | Situation et provenance éditées dans les deux langues. |
| 6 · Investissement et financement · p. 3 | Lignes HTVA/TTC, aménagement, transport classé explicitement, F. A. D. saisi isolément, fonds de roulement, apport, dotation, subvention, dette et autres ressources. | TTC du moteur pour le financement, amortissement selon les règles déjà implémentées. Sous-total des ressources et total réconciliés. | Deux listes de montants mises en regard. Descriptions du fonds, de l’aménagement et de l’extension. |
| 7 · Exploitation · p. 4 | Résultats annuels calculés, compléments du premier exercice et distinction des catégories connues. | Adaptateur du premier exercice, moyenne mensuelle sur douze mois, intérêts du moteur sans capital, charges sans double comptage. | Même compte à l’écran, en PDF et en Word, avec distinction de l’absence et du zéro saisi. |
| 8 · FFOM · p. 5 | Forces, faiblesses, opportunités, menaces et observations commerciales facultatives. | Suggestions bornées aux faits déclarés du dossier. | FFOM en quatre blocs dans les deux langues. |
| 9 · Conclusion et avis · p. 5 | Conclusion du promoteur et `editorAdvice` repris du parcours commun. | Voix du promoteur et quantités contrôlées dans les propositions IA. Avis du conseiller à accepter explicitement. | Les deux cadres pour le personnel bancaire sont vierges. |

- **Décisions validées.** Le coût du projet sert de repère au parcours succinct et le crédit demandé au parcours détaillé. Le choix reste manuel avec avertissement à 30 000 DT ou si les montants se situent de part et d’autre. Les contraintes existantes de l’édition détaillée restent actives. La colonne mensuelle est une moyenne du premier exercice, avec la périodicité réelle des échéances et du personnel dans les hypothèses.
- **Correspondances en attente.** La grille BTS annoncée par le responsable produit doit confirmer les traitements du F. A. D., des charges et salaires nets, des cotisations salariales, des charges financières et des sous-totaux de financement. Les postes d’équipement ambigus figurent en attente de classement. L’adaptateur affiche les coûts employeur globaux quand la ventilation salariale n’est pas disponible. Le loyer du local est une donnée contractuelle, la charge locative annuelle reste celle saisie dans l’exploitation.
- **Cas indépendant Atelier Mosaïque.** Besoins et ressources de 15 000 DT. Ventes et produits de 36 000 DT, charges de 20 168 DT, résultat de 15 832 DT et CAF de 17 432 DT sur le premier exercice. Moyennes respectives de 3 000,000 DT, 1 680,667 DT et 1 319,333 DT pour produits, charges et résultat. Capital remboursé de 3 000 DT sur le premier exercice, intérêts de 0 DT dans le cas fictif.
- **Fichiers principaux.** `projectModel.ts` et `projectSteps.ts` pour les parcours et le seuil. `BusinessPlanForm.tsx` et `SimplifiedStudyFields.tsx` pour la saisie. `financialCalculations.ts` et `simplifiedStudy.ts` pour le moteur et la restitution. `simplifiedDocument.ts` et `exportDocument.ts` pour la structure partagée PDF/Word. `projectDataSanitizer.ts`, `projectImport.ts` et `pdfRecovery.ts` pour la reprise.
- **Contrôles du code.** 246 tests réussis, TypeScript et build réussis. Lint des sources réussi avec trois avertissements préexistants de rechargement à chaud. Le lint exclut les sorties temporaires `.tmp-*/**` de la recette et du build. Le build signale Browserslist, ONNX et la taille de certains lots différés. Le compte de référence est calculé indépendamment dans `tests/simplified.test.cjs`.
- **Recette navigateur.** Chrome a passé `tests/simplified-browser.cjs` en français et en arabe sur le build de production. Contrôle des quatre combinaisons interface/document dans chaque modèle et des largeurs 320, 360, 390, 768 et 1 440 px. Création, autosauvegarde, protection du brouillon, reprise, sorties bilingues et import JSON, PDF modifiable et PDF de présentation vérifiés sur dossiers fictifs. `tests/browser-recipe.cjs` a passé le scénario détaillé avec analyse bancaire, quatre sorties, reprise d’un PDF simple, dossier historique et lecture d’un scan.
- **Éditions vérifiées.** Cinq pages par langue pour chaque présentation PDF et chaque Word d’Atelier Mosaïque. Relecture des pages PDF avec Poppler et des pages DOCX dans Word sur Windows. Les montants RTL, les tableaux, les textes de conclusion et d’avis et les deux cadres bancaires vierges ont été inspectés. L’archive de recette, ignorée par Git, est dans `.tmp-bts-succinct/BTS-succinct-recette.zip`.
- **Consignes IA mesurées localement.** Sur les mêmes données fictives, la demande d’avis retient 19 faits et 3 168 caractères en succinct, contre 21 faits et 3 445 caractères en détaillé. Le plafond de réponse proposé passe de 920 à 650 tokens hors traduction. Les mesures portent sur le texte de la requête et sa configuration. La consommation d’un fournisseur et celle de l’abonnement restent non mesurées.
- **Reprise.** Relire la grille BTS et la terminologie arabe avec le conseiller, puis appliquer les écarts à `simplifiedStudy.ts` et relancer `tests/simplified.test.cjs` et la recette Chrome. Configuration de reprise suggérée, Sol High pour les correspondances financières puis Sol Medium pour les corrections d’interface.

| Porte | État du parcours succinct |
| --- | --- |
| A · Implémentation | Parcours local implémenté, avec correspondances provisoires listées ci-dessus. |
| B · Recette technique | Vérifications automatiques et visuelles passées sur le périmètre échantillonné. Validation définitive conditionnée par la grille BTS et la recette de ses écarts éventuels. |
| C · Métier, langue et utilisateurs | Grille, terminologie arabe et pilote du conseiller en attente. Les essais de rédaction sont simulés. |
| D · Publication | Autorisation de publication en attente. Travail sur une branche locale. |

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

## Correction post-audit du 3 décembre 2026

Branche `codex/bts-local`. Base `96b2d9c`. État initial identique à l’audit, avec six chemins documentaires non suivis déjà présents. Correction IA dans `80116f0`. Dernier commit de code `5b5f596` pour les lots données, banque, éditions et mobile, avec leurs tests. Le commit de remise qui porte le présent registre suit ces deux commits.

| Constat | Priorité | Avant et cause | Correctif et preuve |
| --- | --- | --- | --- |
| D01 | P0 | La conversion de secours concaténait les chiffres d’une fourchette ou remplaçait une entrée illisible par un nombre par défaut. | Parseur strict, valeur et libellé d’origine conservés dans la sauvegarde, vérification individuelle avant les éditions de remise. Tests sur unité, millimes, zéro, absence, négatif, conflit, équipements et projections. Le conseiller doit qualifier les formats inhabituels. |
| D02 | P0 | Deux onglets écrivaient chacun leur copie complète sans vérifier la base. Dossier et rapport étaient écrits séparément. | Verrou de stockage par origine, contrôle de la base et écriture groupée du dossier, du rapport, de la date et de l’étape. Les révisions concurrentes ou écrites à la fermeture peuvent être ouvertes depuis l’accueil. Sans Web Locks, sauvegarde dans une copie séparée. Contrôles sur concurrence, reprise et stockage plein. |
| D03 | P1 | Un ancien BFR positif activait la confirmation. Les documents présentaient un fonds positif décoché comme retenu. | Le libellé ambigu reste à qualifier selon la décision produit. Le montant saisi reste modifiable, son état est affiché et le zéro explicite est préservé. Contrôle relecture, édition et contexte IA. |
| B01 | P1 | L’analyse utilisait la seule année de croisière. Une dette courte mal couverte était présentée comme absente. | Calcul sur chaque année avec échéance, minimum et année associée, état distinct à la croisière et conclusion suspendue si les données ne suffisent pas. Atlas sur 24 mois affiche 0,138 puis 1,424. Les rapports restent consultables, datés quand la date est connue, et téléchargeables. Le seuil indicatif existant reste soumis à la validation du conseiller. |
| B02 | P1 | L’analyse et le seuil ventilaient différemment le personnel proportionnel. Deux réductions incompatibles étaient proposées. | Source commune avec le moteur. Contrôles sur la part variable de 70 %, le cas de 23 498,938 TND à réduire, les surcharges et la marge négative. La recette métier doit confirmer l’usage de la grille. |
| E01 | P1 | Les éditions appelaient Mensualité le paiement d’une année et affichaient 12 % pour un taux de 0 %. | Libellé Paiements de l’année, y compris période partielle, et repli à 12 % réservé à une donnée absente. Recalcul sur 84 et 13 mois. |
| E02 | P1 | Le graphique affichait un seuil artificiel à zéro. Les éditions laissaient passer des valeurs non finies. | Valeurs non calculables explicites, graphiques sans point mort artificiel, TRI et VAN conditionnés à l’échéancier. Contrôles de marge nulle, négative, sans CA et TRI indéfini. |
| E03 | P2 | Les bases des tableaux et les montants retenus divergeaient après surcharge. Le flux historique de l’année 0 était peu explicite. | Rapprochement base, ajustement, montant retenu et légende du flux historique dans les deux éditions. Tests sur 22 000, 11 000 et 3 000 TND et sur les conventions v1/v2. |
| I01 | P1 | La citation d’un champ suffisait à afficher un octroi ou un recrutement inventé. | Contrôles ciblés des affirmations sensibles, des modalités et de l’association des chiffres. Essais simulés sur les 24 rubriques. La qualité sémantique réelle reste à éprouver par fournisseur et en derja. |
| I02 | P2 | Marché et Promotion demandaient une information déjà disponible dans les notes. | Reformulation directe du texte saisi, consentement et comparaison conservés. Chrome avec fournisseur simulé a vérifié l’annulation, l’acceptation et le rejet d’un octroi inventé. |
| U01 | P2 | Aides arabes réservées au survol et tableaux de vente et personnel trop larges. | Commandes natives accessibles au toucher et au clavier, lignes repliées en fiches avec les mêmes cellules qu’en bureau. Le financement maintient ses emplois, ressources et totaux sur une colonne étroite. |

Fichiers de reprise et de validation. D01/D03 dans `projectDataSanitizer.ts`, `projectImport.ts`, `pdfRecovery.ts`, `ProjectImportDialog.tsx`, `projectReview.ts`, `CreditWorkspace.tsx`. D02 dans `projectDraftStorage.ts`, `useProjectDraft.ts`, `Index.tsx`. B01/B02 dans `financialCalculations.ts`, `bankingAnalysis.ts` et `BankingAnalysisDialog.tsx`. E01–E03 passent par le moteur, `exportDocument.ts` et `BusinessPlanForm.tsx`. I01/I02 dans `sectionDraft.ts` et `SectionGenerator.tsx`. U01 dans `BusinessPlanForm.tsx`, `ui/label.tsx` et `workspace.css`.

Contre-audit Sol High en lecture seule après le premier correctif. Trois cas ont été reproduits puis traités. Les projections manuelles historiques contenaient encore des chaînes, les métadonnées d’import mal formées pouvaient interrompre la relecture et le rapport bancaire présentait une VAN gonflée malgré une décision suspendue. Les nouvelles assertions couvrent ces trois cas. L’agent principal de la session était GPT-6.2 Sol. Les sous-agents de correction IA et de contre-audit ont utilisé Sol High, l’un après l’autre. L’effort du principal et la vitesse de session ne sont pas attestés par les outils.

## Protocole du pilote

Préparer trois dossiers fictifs, un JSON historique avec divergence de montants, un PDF simple avec valeurs repérées et un Atlas avec une édition concurrente à récupérer. Fournir à chaque personne le document source et une fiche de tâches. Recruter cinq participants au minimum et attribuer le parcours téléphone à au moins deux. Leur demander de retrouver leur dossier, de distinguer l’objet du crédit et le fonds de roulement, puis de valider les deux textes sans aide. Le critère est atteint si au moins quatre des cinq personnes y parviennent. Compter les demandes d’aide séparément et relever chaque abandon ou ressaisie.

Faire comparer une valeur PDF avec sa page source, récupérer un brouillon concurrent, lire une ligne de ventes et de personnel et les totaux du financement, ouvrir une aide arabe au toucher ou au clavier, accepter ou écarter une réponse IA, retrouver l’analyse bancaire et télécharger les sorties. Pour les mesures, chronométrer le chargement initial et le premier export sur le même téléphone avec les mêmes données. Consigner le téléphone, sa version de navigateur, les durées et la taille de sortie. La fiche d’observation contient un identifiant fictif, le support, la réussite de chaque tâche, les interventions, les erreurs, les corrections apportées au texte et les mesures.

Avant le pilote, le conseiller relit la traduction et les formulations en derja, rapproche les valeurs des PDF simples et valide la grille indicative bancaire. Le responsable produit contrôle la configuration de confidentialité destinée au déploiement et autorise séparément tout essai de fournisseur réel. Aucun participant réel n’a été simulé.

## Bilan de recette avant et après

Les onze constats du mandat ont reçu un correctif local. Le suivi ci-dessus indique la preuve et, le cas échéant, le contrôle humain à poursuivre. Le verdict initial était défavorable à la publication. La copie corrigée peut servir à la validation métier sur dossiers d’essai.

| Contrôle | Audit initial | Recette après correction |
| --- | --- | --- |
| Tests Node | 105 réussis | 195 réussis. Quatre tests de données, six tests financiers et 80 tests IA ajoutés. Les 72 situations IA par rubrique sont complétées par huit contrôles transversaux. |
| Construction | TypeScript, ESLint et Vite valides | TypeScript valide. ESLint conserve ses trois avertissements existants. Les builds Vite normal et legacy réussissent, avec avertissements de taille déjà présents. |
| Dossiers | 57 cycles structurés et 11 PDF simples. Une conversion ambiguë altérait un montant. | 57 dossiers v1.0.0 modifiés, réexportés puis rouverts deux fois après normalisation, sans divergence de données. Les 68 fichiers sources ont conservé leur empreinte. Les 11 PDF simples proposent 218 champs reliés à une page, à collationner manuellement. |
| Stockage et migration | Écrasement silencieux sur deux onglets. | Copie concurrente récupérée dans Chrome, même sur le même champ, et rapport associé conservé au rechargement. En simulant un stockage plein, l’export de secours contient le dernier texte. Ancien lecteur testé sur le JSON et le PDF v2 d’Atlas. Le build legacy garde l’édition, la sauvegarde et l’export JSON avec la rédaction désactivée. |
| Banque et éditions | Échéance risquée absente de la conclusion, annuité intitulée Mensualité, taux nul mal affiché. | Rapports écran, enregistré et PDF vérifiés sur Atlas à 24 mois. Le rapport signale l’insuffisance An 1 et indique « CONDITIONNER ». Le PDF de présentation et le Word ont le libellé annuel, le taux de 0 % et la légende de l’année 0. Sur une marge négative, les mêmes éditions affichent un seuil inatteignable, un TRI non calculable et le rapprochement des ajustements. |
| Exports | Quatre formats et PDF Atlas de 142 919 octets. | Quatre formats téléchargés dans Chrome. PDF modifiable de 143 042 octets, sous 1 Mo. Les temps sont locaux et ne sont pas utilisés pour annoncer un gain sur téléphone. |
| Assistance et mobile | Acceptation manuelle, mais défaut sémantique reproduit et plusieurs notes redemandées. | Réponses fictives vérifiées dans Chrome et tests ciblés. Revue visuelle Terra Medium et recette à 360/390 px. Contrôle tactile et clavier sur l’aide arabe, fiches de vente et de personnel et totaux du financement. Le pilote devra observer notamment si plusieurs notifications d’export masquent des actions en bas d’écran. |

## Évaluation pondérée provisoire

| Dimension | Poids | Initiale /20 | Après /20 | Preuve et limite |
| --- | ---: | ---: | ---: | --- |
| Exactitude métier et financière | 25 % | 11,5 | 16 | Dette courte, durée nulle, coût variable, taux nul et indicateurs impossibles contrôlés. L’usage de la grille reste à valider avec le conseiller. |
| Rétrocompatibilité et intégrité | 20 % | 12 | 17 | Corpus relu, stockage concurrent protégé et reprise vérifiée. Les formats non disponibles restent hors couverture. |
| Conformité fonctionnelle | 15 % | 14 | 16,5 | Les cinq lots sont présents dans l’application. Le parcours assisté à cinq personnes reste à établir. |
| Architecture et maintenabilité | 10 % | 12,5 | 14 | Coûts partagés avec le seuil, représentation groupée du brouillon, rapprochement mutualisé. Le formulaire central reste volumineux. |
| Assurance qualité et tests | 10 % | 13 | 17 | Nouveaux scénarios sémantiques distincts, vérifications de stockage, calculs, typage, builds et Chrome. Recette physique et fournisseurs réels restent à mener. |
| Rédaction assistée | 8 % | 12 | 15 | Faux octroi, modalités, associations numériques et notes existantes couverts en simulation. Paraphrases complexes et dérives des fournisseurs restent à observer. |
| Sécurité et confidentialité | 5 % | 13 | 13 | Consentement vérifié sur données fictives. La configuration destinée à la production reste à contrôler. |
| UI/UX et accessibilité | 5 % | 14 | 16 | Aides tactiles et clavier, tableaux mobiles et accueil de reprise vérifiés. Résultats provisoires avant le pilote. |
| Performances | 2 % | 16 | 16 | PDF toujours inférieur à 1 Mo. Mesure comparable sur le même téléphone encore à faire. |

Somme pondérée de 15,945/20, soit **15,95/20** et **79,7/100** après arrondi. Cette évaluation concerne les comportements vérifiés dans la copie locale.

## Livraison et réversibilité

- **A · Implémentation réalisée.** Onze corrections disponibles sur `codex/bts-local`.
- **B · Vérifications techniques exécutées.** Les tests et preuves ci-dessus couvrent les défauts ciblés. Le visa final reste soumis aux contrôles métier prévus par la directive.
- **C · Validation métier et pilote à mener.** Le produit a choisi la confirmation dossier par dossier pour la notation numérique et le BFR historiques. Restent la revue de la grille bancaire, la collation des PDF simples, les essais qualitatifs IA, le téléphone physique et le pilote.
- **D · Décision de publication en attente du responsable produit.** La remise concerne la branche locale.

Commandes de vérification. `npm.cmd test`, `npm.cmd run typecheck`, `npm.cmd run lint`, `npm.cmd run build -- --outDir .tmp-audit-post/corrected`. Pour legacy, définir `VITE_BTS_WRITING_ASSISTANT=off` et `VITE_BTS_BACKUP_FORMAT=legacy` avant un build dans un autre répertoire ignoré. Les scénarios Chrome `tests/browser-recipe.cjs` puis `tests/post-audit-browser.cjs` exécutent les trajets et enregistrent leurs sorties dans `BTS_QA_OUTPUT`. Paramètres Chrome, Playwright et URL locale documentés plus haut. Consulter `.tmp-audit-post/final-*.log`, `correction-corpus.json`, `correction-pdf-simples.json`, `correction-checks.json` et `ia-browser.json` pour les preuves.

Retour arrière local. Télécharger d’abord le brouillon actif, les copies concurrentes à conserver et les rapports enregistrés au format JSON. Tester la référence `96b2d9c` dans une copie ou un worktree distinct, avec un profil de navigateur séparé. S’il faut annuler les commits sur la branche de développement, préférer des commits de réversion après sauvegarde. L’option legacy permet aussi de conserver les lecteurs actuels tout en produisant des sauvegardes avec l’enveloppe 1.0.0 et la rédaction désactivée.

Point de reprise. Les cinq lots sont remis. La prochaine étape est une recette accompagnée sur téléphone physique, avec le protocole ci-dessus et un retour du conseiller sur la grille appliquée. En cas d’écart, reprendre le scénario ciblé avec Sol High avant de corriger. Les durées d’export relevées en boucle locale et les réponses du fournisseur simulé servent de repères pour reproduire les essais.

## Optimisation responsive, thème et rédaction assistée

Référence locale `905df9d` sur `codex/bts-local`. Les guides et captures non suivis étaient déjà présents. Les fiches des ventes et du personnel, les aides arabes et la sauvegarde protégée restent les bases de l’intervention.

`BusinessPlanForm.tsx`, `workspace.css` et les composants partagés `table`, `button`, `dialog`, `alert-dialog` et `monetary-input` portent les adaptations. Rentabilité conserve les colonnes et les champs d’origine. Le tableau d’exploitation défile dans sa région, avec les années et les intitulés épinglés. Les charges, amortissements et échéances épinglent leurs intitulés. Investissement et matières réutilisent les fiches mobiles. La palette vert, papier et ocre s’applique aussi aux boutons des fenêtres rendues hors du formulaire.

La référence de la recette post-audit a fourni les captures initiales. Les premiers builds ont rencontré un verrou du répertoire temporaire Windows. Le repli en mémoire d’esbuild a permis de produire le build de recette final.

### Rédaction et mesure

Le catalogue passe à la version 3. Le socle commun regroupe les contraintes de fidélité, de confidentialité, de format et de validation. La requête compacte les faits par identifiant. Le cache tient compte du fournisseur, du modèle, des paramètres et de la version du catalogue. Les deux rubriques prioritaires se reformulent au niveau du texte entier. La personne qui remplit le dossier confirme la comparaison avec les faits avant intégration.

Les consignes finales figurent dans `sectionCatalogue.ts`, la sélection et les vérifications dans `sectionDraft.ts` et `sectionFinance.ts`. Le versionnement passe par `projectModel.ts`, la confirmation et la mise en cache par `SectionGenerator.tsx`. La couverture partagée est définie dans `bankingAnalysis.ts`. Les cas simulés sont couverts par `post-audit-ai.test.cjs` et `bts.test.cjs`.

La conclusion reprend les éléments qualitatifs et la voix du promoteur. L’avis reçoit les données financières calculées et contextualisées, dont les exercices avec échéance et leur couverture minimale. La logique de couverture est partagée avec le rapport bancaire. Sur cinq dossiers fictifs, ce rapport est identique à celui de référence. Les cas adverses couvrent les chiffres, unités, exercices et accords inventés, la réponse tronquée et les avis incohérents avec les risques détectés.

L’essai utilise les mêmes notes et le même dossier Atlas pour chaque mesure. En reformulation, les instructions cumulées des 24 rubriques passent de 50 833 à 28 531 caractères, le contexte de 12 412 à 12 536 et le total de 63 245 à 41 067, soit −35,1 %. Pour les 22 rubriques courantes, le total passe de 57 240 à 33 384. En mode Proposer, la conclusion passe de 2 878 à 2 701 caractères et l’avis de 2 831 à 4 506. Le contexte supplémentaire de l’avis documente les indicateurs et la couverture de dette. La métrologie par rubrique et les estimations approximatives sont enregistrées dans `.tmp-audit-post/responsive/volumes-ia.json`. Les plafonds de sortie sont des paramètres. L’usage fournisseur, la fidélité sémantique et la qualité rédactionnelle réelle restent à observer.

### Recette et reprise

La recette Chrome couvre les dix rubriques et l’accueil à 320, 360, 390, 430, 768, 1024 et 1440 px sur Atlas. Zéro débordement global sur le parcours et mêmes valeurs d’exploitation qu’avant, au millime. Les montants restent lisibles, les exercices et intitulés sont épinglés, et la dernière colonne demeure accessible. À 390 px, l’aide arabe, la navigation clavier du tableau, l’info-bulle tactile du graphique et la saisie d’un équipement ont été vérifiées. Les captures avant/après 360, 390, 768 et 1440 px et les relevés JSON se trouvent dans `.tmp-audit-post/responsive/`. La simulation du fournisseur a vérifié la prévisualisation, le consentement, l’état d’attente, la confirmation renforcée, le cache et le rejet d’un nombre écrit en lettres.

Sur le build final, Chrome a téléchargé le rapport bancaire, le PDF modifiable, le PDF de présentation, le Word et le JSON. Le JSON inclut le rapport enregistré. Les rapports de test montrent 205 réussites sans échec ni test ignoré. Le typage, ESLint et le build ont abouti. Les rapports d’exécution sont dans `.tmp-audit-post/responsive/`.

Commandes locales. `npm.cmd test` (205 réussis), `npm.cmd run typecheck` et `npm.cmd run lint` (trois avertissements préexistants). Construire avec `npm.cmd run build -- --outDir .tmp-audit-post/responsive-production-final`. En cas de verrou esbuild sur Windows, utiliser pour cette commande uniquement des variables `TEMP` et `TMP` pointant vers un chemin local inexistant pour activer le repli en mémoire d’esbuild. Pour rejouer la recette, lancer `node tests/responsive-browser.cjs` avec Puppeteer accessible via `BPG_PUPPETEER_MODULE`, Chrome via `BTS_CHROMIUM`, `BTS_TEST_URL` pour l’application et facultativement `BTS_BASELINE_URL` pour la référence. Le navigateur intercepte les demandes hors de l’origine locale. Les anciennes recettes Playwright demandent leur module local.

Orchestration. Un sous-agent `gpt-6.2-sol` niveau High a implémenté la rédaction et les contrôles financiers ciblés. La recette, l’intégration et le thème ont été traités par l’orchestrateur. Le pilote déjà prévu permettra au conseiller de relire les formulations et de vérifier le parcours sur téléphone physique. L’intervention est remise dans la branche locale `codex/bts-local`.

## Chantier documentaire, arabe et investissements

Référence locale `codex/bts-local` à `905df9d`, avec les modifications de l’intervention responsive et IA dans le répertoire de travail. Les exports de référence du dossier fictif Atlas reproduisent les glyphes corrompus avec Helvetica et les lignes de personnel inactives en mode proportionnel.

Le lot investissement ajoute le mode de saisie par ligne et une référence TTC optionnelle. Le montant HTVA historique reste le champ de compatibilité. La conversion garde la précision interne et l’arrondi reste réservé à l’affichage. Le moteur expose également le CA de référence des charges proportionnelles, avant les surcharges de CA appliquées tardivement par la convention v1.

Les générateurs utilisent désormais des tableaux communs pour l’investissement, les charges et l’exploitation. Les éditions distinguent la base, l’ajustement et le montant retenu. Le rendu PDF compose et réordonne l’arabe ligne par ligne, embarque les glyphes utilisés de DejaVu Sans et conserve le texte logique dans ActualText. Word encode les segments arabes comme texte complexe et conserve les paragraphes éditables. Le libellé « Avis du conseiller » réutilise l’identifiant historique.

La recette suivante porte sur les fichiers avant/après, le dossier long, les imports locaux et les cinq largeurs d’Investissement. Les preuves sont préparées sous `.tmp-documentaire/`. Le sous-agent `gpt-6.2-sol` High traite la conversion et sa recette métier. Aucune décision de convention financière n’est en attente.

### Recette finale et remise documentaire

Les conversions ont été vérifiées indépendamment pour 0, 7, 13 et 19 %, avec prix au millime, quantités multiples et conversions non terminantes. Le choix HTVA/TTC conserve le montant économique, l’amortissement HTVA et le financement TTC à données équivalentes. À dix exercices, les tableaux sont répartis en groupes lisibles avec répétition des désignations et en-têtes.

Dans Atlas, le CA de référence de 120 000 TND produit 30 000 TND de matières et 18 000 TND de personnel. L’ajustement manuel de 1 000 TND porte le personnel retenu à 19 000 TND. Les désignations des lignes inactives sont absentes des tableaux proportionnels. La revue Terra a détecté les libellés et chiffres coupés dans Word et une coupure du libellé bilingue dans le PDF. Les rendus finaux ont été vérifiés après regroupement et maintien du montant avec son unité. La recette PDF bancaire a aussi vérifié les flèches et signes de comparaison dans les quatre pages.

Mesures sur le même dossier fictif. PDF de présentation de 11 à 9 pages, Word natif de 13 à 8 pages. PDF modifiable de 28 382 à 89 628 octets, Word de 15 529 à 20 417 octets. L’export PDF modifiable réémis depuis Chrome avec graphiques atteint 204 350 octets. La durée observée en Chrome est de 11,2 s pour cette exécution en concurrence avec d’autres contrôles. Les mesures unitaires locales ne sont pas un benchmark de performance. Les rendus sont dans `.tmp-documentaire/edition-remise/` et `.tmp-documentaire/edition-longue-remise/`. Fichiers remis dans `.tmp-documentaire/livraison/`.

Chrome a vérifié Investissement à 320, 360, 390, 768 et 1440 px au toucher émulé et au clavier. À 768 px, le défilement reste dans le tableau. La recette de réouverture du build final a modifié le TTC de 1 190 à 1 428,001 TND, réimporté le JSON, puis réexporté le PDF modifiable avec les sept champs Unicode et les modes de charges d’origine. La régression responsive complète couvre dix rubriques et sept largeurs. La recette de rendu Word utilise Microsoft Word sous Windows. Le comportement des autres lecteurs Word et les interactions sur téléphone physique restent à vérifier.

La suite Node compte 217 réussites et zéro échec ou test ignoré. Le typage et le build réussissent. ESLint signale trois avertissements préexistants. Lancer `npm.cmd test`, `npm.cmd run typecheck`, `npm.cmd run lint -- --ignore-pattern "**/.tmp-*/**"` pour écarter les fichiers générés, et `npm.cmd run build`. La reprise du comparatif est possible avec les preuves locales. Aucun arbitrage ouvert.

Trois commits locaux isolent les fichiers qui ne faisaient pas partie des modifications préexistantes. `3190fb6` couvre la référence des prix, `a3b3464` les moteurs documentaires et `3c5898c` la répartition des exercices. L’intégration du formulaire, des contrôles bancaires, du libellé IA et ce suivi sont dans le répertoire de travail car ces fichiers portaient déjà des changements. Les configurations attestées sont Sol High pour l’investissement et Terra Medium pour la revue documentaire.

### Couverture et graphiques rétablis

Le commit `fa88551` rétablit une page de garde dédiée dans le PDF de présentation, le PDF modifiable et Word. Les légendes entrent dans la zone de capture. Les graphiques conservent leurs proportions et utilisent une image opaque dans le PDF, ce qui corrige l’affichage déformé observé dans Poppler.

Les fichiers Atlas, le dossier à dix exercices et le comparatif de `.tmp-documentaire/livraison/` ont été régénérés. Le contrôle des fichiers confirme quatre graphiques dans chacun des PDF et Word. Le PDF Atlas modifiable pèse 256 259 octets. Le PDF de présentation compte 12 pages et le Word rendu natif 11. Les pages de garde et les graphiques d’Atlas ont été relus dans les rendus finaux. Les preuves sont dans `Verification_couverture_graphiques.json`. Tests Node 217/217, typage et build de production réussis, ESLint avec trois avertissements préexistants.

## Internationalisation français-arabe

Branche `codex/bts-local`, référence initiale `4b35097`. Les fichiers de guides et les captures préexistants hors suivi restent hors du chantier.

### Interface, navigation et formats de dossier

Les préférences d’interface et de rédaction sont indépendantes. `src/i18n` regroupe les couples de libellés, le glossaire métier, les catégories d’amortissement et le contexte React. Le document HTML suit la direction de l’interface. Les champs libres suivent leur contenu. Les champs monétaires normalisent les chiffres orientaux lors de la saisie et gardent la valeur canonique. Les paramètres de calcul et les codes de listes restent identiques. Les historiques JSON sans préférence s’ouvrent en français pour la rédaction. Le lecteur partagé restaure les préférences du dossier et l’historique des traductions dans les reprises structurées, y compris celles des PDF modifiables.

Les dix rubriques et l’accueil ont été contrôlés dans Chrome aux largeurs 320, 360, 390, 768 et 1440 px, soit 110 combinaisons écran et langue sans débordement horizontal global au premier passage complet. Le même parcours a conservé un texte mixte lors des quatre combinaisons de langue et après rechargement. Captures et relevés locaux dans `.tmp-audit-post/i18n-proof/`.

### Rédaction et traduction des textes

Le catalogue commun passe à la version 4. La requête conserve la langue de rédaction ainsi que celle de la question complémentaire. La mise en cache tient compte de ces paramètres. Le choix de traduire passe par le consentement et la comparaison avec le texte source, qui est conservé après acceptation. La sauvegarde inclut le texte accepté et indique les versions qui diffèrent du champ courant. Avant export, les rubriques à vérifier sont signalées par détection d’écriture dominante. Les contrôles prennent en charge les chiffres orientaux et renforcent la distinction entre conclusion du promoteur et avis du conseiller. Les essais reproductibles utilisent des réponses simulées.

La terminologie « contribution personnelle », « fonds de roulement » et « besoin en fonds de roulement » conserve trois notions distinctes. Les libellés fiscaux arabes retenus suivent l’usage du ministère tunisien des Finances. Le formulaire de crédit sur l’honneur de la BTS utilise « رأس المال المتداول ». Le libellé « سنة الاستقرار » pour l’année de croisière reste à valider avec le conseiller.

Sources terminologiques.
- [Ministère des Finances tunisien, terminologie de l’assiette de la TVA](https://www.finances.gov.tn/ar/node/884)
- [BTS Bank, formulaire de crédit sur l’honneur](https://www.bts.com.tn/credit-h)

### Exemples rédactionnels sur le dossier fictif Atlas

**Conclusion générale · français.** Nous souhaitons développer un atelier qui fabrique du mobilier sur mesure pour les particuliers et les commerces de proximité. Notre expérience de la menuiserie et notre préparation de l’atelier soutiennent la mise en œuvre du projet.

Nous utiliserons le financement sollicité pour équiper l’atelier et couvrir les besoins du démarrage. Nous vérifierons nos hypothèses commerciales à partir des devis et des commandes, puis ajusterons l’organisation de l’atelier à la demande observée.

**الخاتمة العامة · العربية.** نسعى إلى تطوير ورشة تصنع الأثاث حسب الطلب للأفراد والمحلات التجارية في المنطقة. وتدعم خبرتنا في النجارة واستعدادنا لتجهيز الورشة تنفيذ مشروعنا.

سنخصص التمويل المطلوب لتجهيز الورشة وتغطية احتياجات الانطلاق. وسنتحقق من فرضياتنا التجارية اعتماداً على عروض الأسعار والطلبيات، ثم نكيّف تنظيم الورشة مع الطلب الفعلي.

**Avis du conseiller · français.** Le projet de menuiserie sur mesure s’appuie sur l’expérience de la promotrice et sur une offre ciblée. La prévision de chiffre d’affaires de 121 000 TND en année 1 dépend de la confirmation des commandes prises en compte.

Les besoins et les ressources s’équilibrent à 75 000 TND. En année 1, la capacité d’autofinancement prévisionnelle de 37 183,058 TND doit être appréciée au regard de l’annuité de 11 952,852 TND et du calendrier d’encaissement des ventes.

Un avis favorable sous réserves peut être formulé sur le financement demandé de 60 000 TND, sous réserve de confirmer les devis, le carnet de commandes et les délais de règlement.

**رأي المستشار · العربية.** يستند مشروع النجارة حسب الطلب إلى خبرة الباعثة وعرض موجّه للحرفاء المحليين. ويتوقف بلوغ رقم المعاملات المتوقع وقدره 121 000 د.ت في السنة 1 على تأكيد الطلبيات المعتمدة في التوقعات.

تتوازن احتياجات التمويل وموارده عند 75 000 د.ت. وتُقدّر القدرة على التمويل الذاتي في السنة 1 بـ37 183,058 د.ت، وتُقيّم بالنظر إلى القسط السنوي البالغ 11 952,852 د.ت وآجال استخلاص المبيعات.

يمكن إبداء رأي إيجابي بخصوص التمويل المطلوب وقدره 60 000 د.ت، شريطة التأكد من عروض الأسعار والطلبيات وآجال السداد والاستخلاص.

Ces exemples ont été rédigés localement à partir du dossier fictif et des résultats du moteur. La recette IA utilise des simulations déterministes.

### Mesures locales

Le catalogue d’interface compte 832 couples de libellés et 31673 octets gzip en source. La police DejaVu Sans existante fait 756 072 octets et reste chargée pour les éditions Unicode concernées. Les 24 requêtes de reformulation comparées à partir des mêmes notes contiennent 12 704 caractères de contexte par langue. Les consignes totalisent 30 072 caractères en français et 31 767 en arabe. Ces métriques portent sur les caractères. Le décompte de jetons fournisseur varie selon le modèle. Données détaillées dans `.tmp-audit-post/i18n-proof/metrics.json`.

### Éditions documentaires et clôture technique

Le socle de rédaction et de sauvegarde est au commit `332db11`. Les générateurs `exportDocument.ts`, `documentData.ts`, `documentPdf.ts` et `documentWord.ts` partagent leur préparation bilingue. Le rapport bancaire suit la langue du dossier à l’export et conserve la langue des rapports enregistrés. La police Unicode et les retours bidirectionnels sont partagés entre les éditions concernées.

Le lot local `.tmp-documentaire/i18n-references/Exemples_Atelier_Atlas_fr_ar.zip` contient neuf éditions, dont un PDF à contenu mixte. Les PDF monolingues ont 12 pages en français et 13 en arabe. Les deux Word rendus dans Microsoft Word ont 11 pages. Les deux rapports bancaires ont 3 pages. Les Word contiennent 122 valeurs identiques au millime et les plans de référence contiennent quatre graphiques. Dans chaque langue, le PDF de présentation et le PDF modifiable ont le même rendu. La pièce jointe du modifiable restitue le dossier et sa préférence.

En Chrome, un montant saisi sous la forme « ١٢٣٤٥٫٦٧٨ » a été enregistré à 12 345,678 dans les deux champs du crédit. La fenêtre de consentement de traduction, l’avertissement avant l’export d’un contenu mixte et l’ouverture RTL de l’analyse bancaire ont été vérifiés. Les captures sont dans `.tmp-audit-post/i18n-proof/` et le détail des interactions dans `interaction.json`.

Les tests automatisés incluent l’égalité des valeurs sur les quatre configurations linguistiques, la restauration structurée, l’interpolation des dictionnaires, la conclusion et l’avis bilingues simulés, les mots et chiffres arabes correspondant à des quantités, et le rejet d’une traduction qui altère un montant. Les PDF simples historiques continuent d’utiliser la reprise existante. Les fournisseurs IA réels, les autres lecteurs Word et le téléphone physique restent hors de la recette exécutée.

Reprise recommandée avec Sol High pour les retours métier. Soumettre au conseiller le terme « سنة الاستقرار » pour l’année de croisière et le registre documentaire arabe. Les simulations et les rendus servent de base à cette validation métier. La remise est locale.

Vérifications de livraison. 225 tests Node réussis, TypeScript validé et ESLint sans erreur avec trois avertissements Fast Refresh préexistants. Le build normal et le build legacy sans rédaction assistée ont abouti. La mesure Chrome sur vingt changements d’interface donne 33,35 ms de médiane jusqu’à deux trames après le changement, sur ce poste. L’archive de référence pèse environ 1,61 Mo.

## Accueil, présentation et identité visuelle · 4 décembre 2026

### Diagnostic

Base locale `32beca2`, branche `codex/bts-succinct`. Aucun `AGENTS.md` applicable trouvé. Les guides et leurs fichiers hors suivi préexistaient. L’accueil donnait la priorité à la reprise en présence d’un brouillon. Le choix des modèles et la confirmation de remplacement sont réutilisables. L’interface français-arabe et le thème clair/sombre sont déjà intégrés. Aucun manifeste PWA ni écran de chargement avec logo n’a été trouvé. L’ancien favicon et l’attribution HTML à l’ANETI sont à actualiser.

### Identité visuelle

Le feuillet et le tracé ascendant ont été retenus pour réunir structure du dossier et progression. Le dessin reprend le vert, l’ivoire et l’ocre des surfaces et accents existants. Les SVG comprennent le logo horizontal, le symbole clair/sombre, la version monochrome, l’icône et le favicon simplifié.

### Accueil et protection des brouillons

La création utilise le bouton principal et mène au choix du modèle BTS. La reprise apparaît en contour en présence d’un brouillon. Son panneau indique le projet, la date de sauvegarde et l’étape lorsqu’elles sont disponibles. L’import PDF et JSON, les exemples, le guide, la récupération et le dialogue de remplacement réutilisent les parcours existants.

### Présentation, navigation et langues

La route /a-propos partage la navigation et le pied de page. Le formulaire reste monté pendant la consultation pour conserver l’état du dossier. Le texte validé et sa traduction arabe utilisent le catalogue existant. Le pied de page et les métadonnées attribuent la conception à Mohamed Habib CHERIF. Les liens, actions et textes utilisent les styles clair/sombre et la direction logique de l’interface.

La création transmet à l’autosauvegarde le contenu du brouillon observé lors du choix du modèle. Si un autre onglet change ce contenu avant la sauvegarde, le mécanisme existant enregistre le nouveau travail comme copie de récupération. Le dialogue garde son téléchargement JSON et son action de conservation. La représentation des sauvegardes reste identique.

Les modifications principales sont dans src/pages/Index.tsx, src/components/Hero.tsx et src/components/Features.tsx pour l’accueil, src/pages/About.tsx, src/components/Header.tsx et src/components/SiteFooter.tsx pour la présentation et la navigation, et src/i18n/interfaceMessages.ts et src/pages/workspace.css pour le rendu bilingue. La protection s’appuie sur src/components/BusinessPlanForm.tsx et src/hooks/useProjectDraft.ts. Les sources vectorielles sont sous public/brand, les favicons à la racine de public et les métadonnées dans index.html. La configuration locale de routage prévoit l’ouverture directe de /a-propos.

### Recette navigateur et captures

Chrome a vérifié l’accueil, la navigation et À propos à 320, 390, 768, 1 024 et 1 440 px en français et en arabe RTL. Le scénario couvre le clavier, le focus, le chargement des favicons, la création sans brouillon, la reprise à l’étape enregistrée, le téléchargement JSON avant remplacement, la concurrence entre deux onglets, l’ouverture du sélecteur PDF/JSON, l’exemple, le guide et la confidentialité. Le formulaire a conservé la saisie au retour d’À propos. Les parcours BTS détaillé et succinct ont exercé les réimports PDF et JSON et les exports PDF, Word et JSON. Les mesures de contraste du bouton principal, du texte d’accueil et du lien de navigation vont de 5,66 à 9,13 sur les fonds testés.

Les sept vues sont dans docs/captures/identite. Le comparatif mobile réutilise le brouillon fictif Atelier Atlas. La planche graphique montre le logo et le symbole sur les deux fonds, les formes monochromes et le favicon à 16 et 32 pixels. La recette mobile a été effectuée dans Chrome avec émulation.

### Vérifications du code

246 tests Node réussis. TypeScript validé. ESLint sans erreur avec les trois avertissements Fast Refresh déjà présents. Le build de production a réussi avec les avertissements Vite existants sur Browserslist, ONNX et la taille des lots. Recette ciblée avec tests/home-browser.cjs et régressions avec tests/simplified-browser.cjs et tests/browser-recipe.cjs. Remise locale sur la branche codex/bts-succinct.
