# Cas pratique fictif

Les commandes « Explorer un exemple » et « Explorer un exemple succinct » ouvrent respectivement Atelier Atlas et Atelier Mosaïque. Les versions française et arabe utilisent les mêmes hypothèses numériques. La source des exemples est `src/data/demoData.ts`.

| Donnée | Atelier Atlas | Atelier Mosaïque |
| --- | ---: | ---: |
| Activité et lieu | Menuiserie sur mesure à La Manouba | Retouche de vêtements à Nabeul |
| Investissement et fonds de départ | 75 000 DT | 15 000 DT |
| Apport propre | 15 000 DT | 9 000 DT |
| Crédit demandé | 60 000 DT | 6 000 DT |
| Fonds de roulement retenu | 12 000 DT | 3 000 DT |
| Ventes du premier exercice | 110 × 1 100 = 121 000 DT | 1 200 × 30 = 36 000 DT |
| Matières | 110 × 360 = 39 600 DT | 36 000 × 20 % = 7 200 DT |
| Amortissement des équipements | 50 000 ÷ 10 = 5 000 DT | 2 × 4 000 ÷ 5 = 1 600 DT |
| Résultat net du premier exercice | 32 183,058 DT | 15 832 DT |
| Capacité avant ajustement des flux | 37 183,058 DT | 17 432 DT |

## Rapprochement indépendant

- Atlas. 50 000 × 1,19 + 3 500 + 12 000 = 75 000 DT. Le fonds est égal à 8 000 + 6 000 − 2 000 = 12 000 DT. Le coût employeur de 15 849,24 DT résulte de 13 200 DT bruts et des paramètres du dossier de démonstration. Les autres charges annuelles totalisent 14 300 DT. Pour le prêt fictif sur 84 mois, l’annuité calculée à partir des paiements mensuels est de 11 952,852 DT. Les intérêts du premier exercice atteignent 5 719,438 DT. En déduisant ces intérêts, les matières, le personnel, les charges externes et 5 000 DT d’amortissements, le résultat avant impôts est de 40 531,322 DT. Les impôts du scénario totalisent 8 348,264 DT. Le moteur affiche un résultat arrondi de 32 183,058 DT.
- Mosaïque. 2 × 4 760 + 2 480 + 3 000 = 15 000 DT. Pour le premier exercice, 36 000 − 7 200 − 1 200 − 6 000 − 120 − 1 600 = 19 880 DT avant impôts. Le scénario prévoit des impôts de 4 048 DT, d’où un résultat de 15 832 DT. L’ajout des 1 600 DT d’amortissement donne 17 432 DT. Les remboursements de capital de 250 DT par mois, soit 3 000 DT sur douze mois, appartiennent à l’échéancier et au suivi de trésorerie.

Les taux et conditions ci-dessus appartiennent aux simulations de l’application. Ils doivent être remplacés par les données applicables à un projet réel.

## Variantes à examiner

1. Mosaïque, réduisez l’apport de 1 000 DT. Le total des ressources baisse à 14 000 DT et la comparaison du financement montre un manque de 1 000 DT.
2. Atlas, examinez une hausse du coût des matières jusqu’à absorber les ventes. La marge se contracte et le seuil peut devenir non calculable. Revenez ensuite aux hypothèses de référence.
3. Atlas, essayez de ramener la durée du crédit à 24 mois. Le rapport identifie la couverture la plus faible sur les années avec échéances. Comparez ce résultat avec la lecture du résultat annuel.
4. Pour une simulation mensuelle indépendante, si les clients versent 1 000 DT dans un mois et que les paiements exigibles totalisent 1 500 DT, l’activité consomme 500 DT de trésorerie ce mois-là. Comparez cette estimation au solde disponible et vérifiez le calendrier avec le conseiller.
5. Laissez une condition de crédit inconnue sans la remplacer par zéro. La relecture permet d’identifier la donnée manquante et le rapport peut suspendre son appréciation.

Les PDF de présentation réels de Mosaïque sont disponibles dans `public/guides/examples/`. Le JSON ou le PDF modifiable du dossier fictif peut être généré en ouvrant sa démonstration, puis la dernière rubrique.
