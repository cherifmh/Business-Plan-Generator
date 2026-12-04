"""Chapitres 3 à 7 du guide."""
from datetime import date

from docx.shared import Cm, Pt

from build_doc import (APP, GOLD, GREY, NAVY, VERSION, bullets, callout, chapeau, figure,
                       h1, h2, p, steps, table)


def label(doc, text):
    par = p(doc, "", space_after=2)
    r = par.add_run(text.upper())
    r.bold = True
    r.font.size = Pt(8.5)
    r.font.color.rgb = NAVY
    par.paragraph_format.space_before = Pt(6)
    par.paragraph_format.keep_with_next = True   # jamais d'intitulé orphelin en bas de page


def feature(doc, title, objectif, prerequis, etapes, image=None, caption=None,
            resultat=None, vigilance=None):
    h2(doc, title)
    label(doc, "Objectif")
    p(doc, objectif)
    label(doc, "Prérequis")
    p(doc, prerequis)
    label(doc, "Procédure détaillée")
    steps(doc, etapes)
    if image:
        figure(doc, image, caption)
    if resultat:
        label(doc, "Résultat attendu")
        p(doc, resultat)
    if vigilance:
        label(doc, "Points de vigilance")
        p(doc, vigilance)


# ══════════════════════════════ CHAPITRE 3 ══════════════════════════════
def ch3(doc):
    h1(doc, "3.  Accès et prise en main")
    chapeau(doc, "Aucune installation, aucune inscription : l'application s'ouvre dans le navigateur. "
                 "Ce chapitre décrit les premiers gestes, du premier écran au premier dossier enregistré.")

    h2(doc, "3.1  Accéder à l'application")
    steps(doc, [
        "Ouvrez votre navigateur (Chrome, Edge, Firefox ou Safari).",
        "Saisissez dans la barre d'adresse l'URL de l'application fournie par votre administrateur.",
        "Attendez le chargement de la page d'accueil (figure 1).",
    ])
    callout(doc, "info", "Aucun compte à créer",
            "L'application ne gère ni inscription, ni connexion, ni mot de passe. Elle ne demande aucune "
            "information de compte : vous êtes immédiatement opérationnel.")

    h2(doc, "3.2  Démarrer un dossier vierge")
    steps(doc, [
        "Sur la page d'accueil, cliquez sur « Commencer maintenant » (ou « Commencer » dans le menu).",
        "L'espace de travail s'ouvre sur l'étape 1 « Promoteur » (figure 4).",
        "Renseignez les champs de l'étape en cours (chapitre 4).",
        "Cliquez sur « Suivant » pour passer à l'étape suivante.",
    ])
    p(doc, "Le bandeau de progression en haut de l'écran indique en permanence l'étape courante et le "
           "nombre d'étapes restantes.")
    callout(doc, "attention", "« Commencer » repart de zéro",
            "Le bouton « Commencer » prépare un dossier vierge et efface le brouillon automatiquement "
            "conservé dans le navigateur. Si vous avez un dossier en cours, enregistrez-le d'abord avec "
            "« Enregistrer le Projet » (voir 3.5).")

    h2(doc, "3.3  Découvrir l'application avec le mode démonstration")
    steps(doc, [
        "Sur la page d'accueil, cliquez sur « Voir un exemple ».",
        "Le formulaire s'ouvre rempli avec un dossier complet de démonstration.",
        "Un bandeau orange « Mode Démonstration actif » apparaît au-dessus de chaque fiche (figure 4).",
        "Parcourez librement les dix étapes pour observer les tableaux et les graphiques attendus.",
    ])
    p(doc, "Le dossier de démonstration s'appelle DigiTech Solutions. Les données affichées sont "
           "fictives : aucune information réelle n'est exposée.")
    callout(doc, "conseil", "Le meilleur point de départ",
            "Le mode démonstration est la façon la plus rapide de comprendre ce que l'on attend de vous "
            "à chaque étape. Faites-en le tour une fois avant de saisir votre propre projet.")

    h2(doc, "3.4  Quitter le mode démonstration")
    steps(doc, [
        "Dans le bandeau orange, cliquez sur « Quitter la démo et tout effacer ».",
        "L'application revient à un dossier vierge, prêt pour vos propres données.",
    ])
    callout(doc, "attention", "Cette action efface aussi un dossier importé",
            "Le bandeau le précise : quitter la démonstration efface également les données que vous "
            "venez d'importer. N'utilisez jamais ce bouton après avoir chargé un dossier réel — "
            "enregistrez-le d'abord.")

    h2(doc, "3.5  Sauvegarde automatique et enregistrement manuel")
    p(doc, "L'application sauvegarde automatiquement votre saisie dans le navigateur, au fil de la "
           "frappe. Vous pouvez donc fermer l'onglet et revenir plus tard : le dossier est restauré.")
    p(doc, "Cette sauvegarde reste toutefois locale à ce navigateur et à cet ordinateur. Pour conserver "
           "ou transférer un dossier, utilisez le bouton « Enregistrer le Projet » de la barre d'outils : "
           "il télécharge un fichier de projet que vous pourrez recharger ensuite.")
    table(doc,
          ["Moyen", "Où sont les données", "À utiliser quand"],
          [["Sauvegarde automatique", "Dans le navigateur, sur cet ordinateur", "Pendant la saisie, pour ne rien perdre par inadvertance."],
           ["« Enregistrer le Projet »", "Dans un fichier téléchargé, chez vous", "Pour archiver, transmettre ou changer d'ordinateur."],
           ["« Export PDF / DOCX »", "Dans un document final", "Pour déposer un dossier ou l'imprimer."]],
          [4.2, 5.4, 7.0])
    callout(doc, "attention", "Le mode démonstration n'est pas sauvegardé",
            "Tant que le bandeau « Mode Démonstration actif » est affiché, la sauvegarde automatique est "
            "désactivée : vous travaillez sur l'exemple, pas sur votre dossier.")

    h2(doc, "3.6  Reprendre un dossier existant")
    steps(doc, [
        "Cliquez sur « Charger un Projet (JSON / PDF) » dans la barre d'outils.",
        "Dans la fenêtre de votre système, sélectionnez le fichier de projet (.json) ou un PDF produit par l'application.",
        "Validez : le dossier est rechargé et l'application affiche un message récapitulatif de l'import.",
    ])
    p(doc, "Les formats acceptés sont le fichier de projet (.json) et le PDF exporté par l'application. "
           "L'import signale les champs renommés, les champs ambigus et les valeurs par défaut appliquées, "
           "afin que vous puissiez vérifier les données reprises.")
    callout(doc, "info", "Un PDF d'une autre origine ne peut pas être importé",
            "Seuls les PDF générés par l'application contiennent les données du dossier. Pour tout autre "
            "PDF, l'application affiche : « Ce PDF ne contient aucune donnée embarquée "
            "(plan-viable-data.json). » Utilisez alors le fichier .json.")

    h2(doc, "3.7  Compte, connexion et mot de passe")
    table(doc,
          ["Opération", "Disponible ?", "Explication"],
          [["Créer un compte", "Non", "L'application fonctionne sans compte utilisateur."],
           ["Se connecter", "Non", "Aucun écran de connexion n'existe."],
           ["Se déconnecter", "Non", "Il suffit de fermer l'onglet."],
           ["Mot de passe oublié", "Non", "Aucun mot de passe n'est utilisé."],
           ["Modifier son profil", "Non", "Il n'y a pas de profil : les informations du promoteur se saisissent dans le dossier (étape 1)."]],
          [4.6, 3.0, 9.0])


# ══════════════════════════════ CHAPITRE 4 ══════════════════════════════
def ch4(doc):
    h1(doc, "4.  Utilisation détaillée des fonctionnalités")
    chapeau(doc, "Ce chapitre détaille chaque fonctionnalité selon la même structure : objectif, "
                 "prérequis, procédure, illustration, résultat attendu et points de vigilance.")

    feature(doc, "4.1  Étape 1 — Promoteur",
            "Identifier la personne qui porte le projet et situer sa situation personnelle, familiale et "
            "financière. C'est la première page attendue dans tout dossier de financement.",
            "Un dossier doit être ouvert (voir 3.2).",
            ["Vérifiez le titre de la fiche : « Promoteur », puis « Étape 1 sur 10 ».",
             "Dans le bloc « Informations Personnelles », renseignez le nom et prénom, la date et le lieu de naissance, "
             "le numéro de carte d'identité nationale et sa date de délivrance, l'adresse personnelle, le téléphone et l'adresse électronique.",
             "Dans le bloc « Situation & Instruction », choisissez le niveau d'instruction, indiquez le diplôme et son année, "
             "puis la situation familiale et le service militaire.",
             "Dans le bloc « Informations Financières », complétez la situation financière du promoteur.",
             "Cliquez sur « Suivant » pour enregistrer l'étape et passer à la suivante."],
            "05-etape1-promoteur",
            "L'étape 1, avec ses trois blocs. Les identifiants personnels ont été masqués sur cette illustration.",
            "Le sélecteur d'étapes coche l'étape 1 et place l'étape 2 en cours. Les informations sont "
            "reprises dans le dossier exporté, à la section « Informations générales ».",
            "L'intitulé du nom, le numéro de CIN et le téléphone identifient le dossier : vérifiez-les avant "
            "d'exporter. Ces coordonnées personnelles ne sont jamais transmises au service d'assistance IA, "
            "qui ne reçoit que le contenu rédactionnel du projet.")

    feature(doc, "4.2  Étape 2 — Qualifications",
            "Recenser les diplômes et les certifications du promoteur. Un dossier mieux documenté inspire "
            "davantage confiance au financeur.",
            "L'étape 1 doit être renseignée.",
            ["Ouvrez l'étape 2 « Qualifications » depuis le sélecteur.",
             "Le bloc « Qualifications Scientifiques » est actif par défaut ; l'interrupteur situé à gauche du titre permet de l'activer ou de le désactiver.",
             "Pour chaque diplôme, renseignez le diplôme, l'organisme et l'année.",
             "Cliquez sur « + Ajouter » pour créer une ligne supplémentaire.",
             "Répétez l'opération dans le bloc « Qualifications Professionnelles » pour les certifications.",
             "Cliquez sur l'icône de corbeille en fin de ligne pour supprimer une entrée erronée."],
            "06-etape2-qualifications",
            "L'étape 2 : deux blocs activables, une ligne par diplôme ou certification.",
            "Les lignes ajoutées apparaissent dans le dossier exporté, sous forme de tableau "
            "(diplôme, établissement, année).",
            "Un bloc désactivé par l'interrupteur ne figure pas dans l'export. L'année doit être saisie sur "
            "quatre chiffres pour être reconnue.")

    feature(doc, "4.3  Étape 3 — Projet",
            "Présenter le projet : son intitulé, sa localisation, sa description et ses avantages. "
            "L'intitulé sert aussi de titre au document exporté.",
            "Les étapes 1 et 2 doivent être renseignées.",
            ["Ouvrez l'étape 3 « Projet ».",
             "Renseignez l'intitulé du projet : c'est le titre qui apparaîtra sur la couverture du dossier exporté.",
             "Indiquez la localisation, puis complétez la description du projet et ses avantages.",
             "Dans le bloc « Activité & Projet », rédigez la « Description de l'Activité », ou utilisez "
             "« Améliorer avec IA » pour obtenir une proposition (voir 4.11).",
             "Cliquez sur « Suivant »."],
            "07-etape3-projet",
            "L'étape 3 : identification du projet et description de l'activité.",
            "Le projet est identifié dans tout le dossier et dans le nom des fichiers exportés.",
            "Sans intitulé de projet, l'export est refusé avec le message « Veuillez renseigner le titre du "
            "projet ». Renseignez-le avant toute tentative d'export.")

    feature(doc, "4.4  Étape 4 — Crédit",
            "Décrire le crédit sollicité et son objet. Ces montants alimentent ensuite le tableau des "
            "échéances et les charges financières du dossier.",
            "Le projet (étape 3) doit être décrit.",
            ["Ouvrez l'étape 4 « Crédit ».",
             "Dans le bloc « Détails du Crédit Sollicité », renseignez le montant, la durée et les conditions du crédit demandé.",
             "Rédigez l'« Objet du Crédit », puis la « Justification de Crédit » (ou utilisez l'assistance IA).",
             "Cliquez sur « Suivant »."],
            "08-etape4-credit",
            "L'étape 4 : caractéristiques du crédit et justification de la demande.",
            "Le crédit est repris dans le plan de financement, dans le tableau des charges financières et "
            "dans le calcul des indicateurs de rentabilité (étape 8).",
            "Un taux ou une durée erronés faussent les charges financières et le résultat net. Vérifiez ces "
            "valeurs avec votre conseiller bancaire avant d'exporter.")

    feature(doc, "4.5  Étape 5 — Centrale Risque",
            "Déclarer la situation du promoteur au regard des crédits en cours et des incidents de "
            "remboursement. Les banques consultent la centrale des risques de la Banque Centrale de Tunisie.",
            "Les étapes précédentes doivent être renseignées.",
            ["Ouvrez l'étape 5 « Centrale Risque ».",
             "Dans le bloc « Centrale des Risques (BCT) », répondez aux questions posées sur les crédits en cours.",
             "Complétez les précisions demandées lorsqu'elles s'appliquent.",
             "Cliquez sur « Suivant »."],
            "09-etape5-centrale-risque",
            "L'étape 5 : déclaration relative à la centrale des risques.",
            "La déclaration est enregistrée dans le dossier et prise en compte par l'audit (voir 4.12).",
            "Une déclaration inexacte peut entraîner un refus de financement. En cas de doute sur un crédit "
            "en cours, renseignez-vous auprès de votre banque avant de saisir.")

    feature(doc, "4.6  Étape 6 — Investissement",
            "Lister les équipements et les besoins de démarrage, puis construire le plan de financement. "
            "C'est la pièce maîtresse du montage financier.",
            "Le projet et le crédit doivent être décrits (étapes 3 et 4).",
            ["Ouvrez l'étape 6 « Investissement ».",
             "Dans le bloc « Détails des Équipements & Investissements », renseignez pour chaque ligne la désignation, le prix hors taxes, la quantité et le taux de TVA.",
             "Cliquez sur « Ajouter Équipement » pour créer une ligne, sur la corbeille pour en supprimer une.",
             "Descendez au bloc « Plan de Financement » : la colonne « EMPLOIS (Besoins) » reprend vos investissements, "
             "et la colonne « RESSOURCES (Financement) » attend l'apport personnel, les subventions et le crédit.",
             "Ajustez les ressources jusqu'à ce que l'écart affiché soit nul.",
             "Cliquez sur « Suivant »."],
            "10-etape6-investissement",
            "L'étape 6 : tableau des équipements et plan de financement équilibré.",
            "Le total des emplois égale le total des ressources. Les indicateurs de l'étape 8 s'appuient sur "
            "ces montants.",
            "Tant que le plan n'est pas équilibré, l'application affiche : « Votre plan de financement n'est "
            "pas équilibré. Veuillez ajuster les ressources pour couvrir exactement les besoins (Écart = 0). » "
            "Le taux de TVA appliqué par défaut est de 19 % ; ajustez-le si votre activité relève d'un autre taux.")

    feature(doc, "4.7  Étape 7 — Marché & Exploitation",
            "Documenter le marché, la concurrence et l'organisation de l'activité : produits, clientèle, "
            "marketing, fournisseurs. C'est la partie rédactionnelle la plus dense du dossier.",
            "Les étapes 1 à 6 doivent être renseignées : l'assistance IA utilise ces informations pour rester cohérente.",
            ["Ouvrez l'étape 7 « Marché & Exploitation ».",
             "Complétez les blocs de description : produits et services, procédé de fabrication, clientèle cible, marché et concurrence.",
             "Renseignez les sept blocs du marketing (« P1 — Produit » à « P7 — Preuve Physique »).",
             "Complétez l'emplacement, la ventilation des ventes, la ventilation des achats et les fournisseurs.",
             "Pour chaque bloc, vous pouvez cliquer sur « Améliorer avec IA » afin d'obtenir une proposition de rédaction.",
             "Cliquez sur « Suivant »."],
            "11-etape7-marche",
            "L'étape 7 : quatorze blocs rédactionnels couvrant l'étude de marché et l'exploitation.",
            "Les textes sont repris dans le dossier exporté, à la section « Étude de marché et stratégie ».",
            "Ces blocs sont libres : plus ils sont précis, plus l'audit et les textes proposés par l'IA seront "
            "pertinents. Aucun de ces blocs ne génère de calcul financier — les chiffres se saisissent à l'étape 8.")

    feature(doc, "4.8  Étape 8 — Rentabilité & Croisière",
            "Calculer les projections financières sur sept ans et les indicateurs de rentabilité : chiffre "
            "d'affaires, charges, amortissements, crédit, résultats, seuil de rentabilité, VAN, TRI et délai de récupération.",
            "Les investissements (étape 6) et les données de production (étape 7) doivent être renseignés.",
            ["Ouvrez l'étape 8 « Rentabilité & Croisière ».",
             "Dans le bandeau de paramètres, vérifiez le taux de croissance annuel du chiffre d'affaires, le taux d'évolution des charges, "
             "le taux d'actualisation, le taux d'intérêt du crédit, la durée de projection et l'année de croisière.",
             "Parcourez les sept tableaux numérotés (chiffre d'affaires, matières premières, personnel, charges extérieures, fiscalité, "
             "amortissements, charges financières) et corrigez les valeurs calculées si nécessaire.",
             "Lisez le « TABLEAU D'EXPLOITATION PRÉVISIONNEL » et le tableau de l'année de croisière.",
             "Consultez les indicateurs de rentabilité et faites défiler jusqu'aux quatre graphiques."],
            "15-etape8-graphiques",
            "Les graphiques de l'étape 8 : seuil de rentabilité, évolution du point mort, rentabilité et récupération du capital.",
            "Les tableaux et les graphiques se recalculent à chaque modification. Le point mort, la VAN, le TRI "
            "et le délai de récupération sont recalculés dans la fiche « Indicateurs de Rentabilité Globale ».",
            "L'interrupteur « Inclure Année 0 » ne concerne que les projets d'extension d'une activité déjà "
            "existante : laissez-le sur « Non » pour une création d'entreprise. L'année de croisière conditionne "
            "l'affichage des indicateurs : vérifiez qu'elle correspond à une année réellement stabilisée.")

    feature(doc, "4.9  Étape 9 — Analyse FFOM",
            "Synthétiser les forces, faiblesses, opportunités et menaces du projet. Cette analyse est "
            "attendue dans tout business plan et alimente l'audit final.",
            "Les étapes 3 à 8 doivent être renseignées.",
            ["Ouvrez l'étape 9 « Analyse FFOM ».",
             "Renseignez les quatre blocs : « Forces », « Faiblesses », « Opportunités » et « Menaces ».",
             "Utilisez « Améliorer avec IA » pour obtenir une proposition sur chaque bloc.",
             "Cliquez sur « Suivant »."],
            "13-etape9-ffom",
            "L'étape 9 : les quatre blocs de l'analyse FFOM.",
            "Les quatre listes apparaissent dans le dossier exporté, sous forme de tableau à quatre cases.",
            "Une analyse honnête est plus convaincante qu'une liste de qualités : les financeurs attendent "
            "aussi des faiblesses et des menaces identifiées.")

    feature(doc, "4.10  Étape 10 — Conclusion",
            "Rédiger la synthèse du dossier et l'avis du rédacteur, puis accéder à l'audit et aux exports.",
            "Les neuf étapes précédentes doivent être renseignées.",
            ["Ouvrez l'étape 10 « Conclusion ».",
             "Rédigez la « Conclusion Générale » et l'« Avis du Rédacteur », ou utilisez « Améliorer avec IA ».",
             "Faites défiler la fiche pour atteindre le bloc « Audit & Conseils Experts » et le bloc « Dossier Complet »."],
            "14-etape10-conclusion",
            "L'étape 10 : conclusion, avis du rédacteur, audit et exports.",
            "La conclusion apparaît en fin du dossier exporté, suivie de l'avis du rédacteur.",
            "La conclusion est la dernière section lue par le financeur : reprenez-y les chiffres clés du "
            "dossier (chiffre d'affaires de l'année de croisière, point mort, délai de récupération).")

    feature(doc, "4.11  Améliorer un texte avec l'assistance IA",
            "Obtenir une proposition de rédaction professionnelle à partir des informations déjà saisies. "
            "L'assistance ne remplace pas votre saisie : elle propose, vous validez.",
            "Un moteur d'intelligence artificielle doit être configuré (voir 4.15) et l'appareil doit être connecté à Internet.",
            ["Repérez le bloc rédactionnel à améliorer, par exemple « Conclusion Générale » à l'étape 10.",
             "Cliquez sur « Améliorer avec IA » sous le champ concerné.",
             "Patientez pendant la génération : le bouton indique l'attente.",
             "Lisez la proposition affichée, puis adoptez-la ou écartez-la.",
             "Adoptez la proposition pour remplacer le texte, ou conservez votre version."],
            "14-etape10-conclusion",
            "Le bloc rédactionnel et son bouton « Améliorer avec IA ».",
            "L'application confirme l'opération (« Proposition générée ! », puis « Proposition adoptée ! ») et "
            "le texte est inséré dans le champ.",
            "L'IA ne reçoit ni votre numéro de CIN, ni votre téléphone, ni votre adresse. Relisez toujours la "
            "proposition : elle peut contenir des chiffres ou des éléments à corriger. Si un message d'erreur "
            "apparaît, reportez-vous au chapitre 5.")

    feature(doc, "4.12  Audit & conseils experts",
            "Obtenir un diagnostic du dossier : viabilité, zones de risque et score de banquabilité. "
            "Utile pour corriger le dossier avant de le déposer.",
            "Les étapes 1 à 10 doivent être renseignées, et un moteur d'IA configuré.",
            ["Placez-vous à l'étape 10 « Conclusion ».",
             "Faites défiler jusqu'au bloc « Audit & Conseils Experts ».",
             "Cliquez sur « Évaluation du Business Plan ».",
             "Patientez : la fenêtre affiche « Analyse en cours... » pendant la génération.",
             "Lisez le rapport : appréciation, points forts, zones de risque et recommandations.",
             "Refermez la fenêtre ; le rapport reste disponible pour l'export PDF du dossier."],
            "18-audit",
            "La fenêtre d'audit pendant l'analyse. Le rapport complet s'affiche une fois l'analyse terminée "
            "(un moteur d'IA configuré est nécessaire).",
            "Un rapport structuré s'affiche dans la fenêtre. Il est repris dans le dossier exporté en PDF.",
            "L'audit dépend du moteur d'IA : sans configuration valide, il ne peut pas aboutir. Un rapport de "
            "repli interne est utilisé si la génération échoue, mais il est plus sommaire.")

    feature(doc, "4.13  Exporter le dossier (PDF / DOCX)",
            "Produire le document final, prêt à être imprimé ou déposé. C'est l'aboutissement du travail.",
            "Un intitulé de projet doit être renseigné (étape 3) et les données vérifiées.",
            ["Placez-vous à l'étape 10 « Conclusion ».",
             "Faites défiler jusqu'au bloc « Dossier Complet ».",
             "Cliquez sur « Export PDF » ou sur « Export DOCX ».",
             "Patientez quelques secondes si l'export PDF est choisi : l'application capture les graphiques avant de produire le document.",
             "Le fichier est téléchargé automatiquement dans le dossier de téléchargements de votre navigateur."],
            "16-dossier-complet",
            "Le bloc « Dossier Complet » : accès à l'audit et aux deux formats d'export.",
            "Un message confirme l'export (« Plan d'affaires exporté en PDF avec succès ! ») et un fichier "
            "nommé d'après l'intitulé du projet est téléchargé.",
            "Le PDF est le format à privilégier pour un dépôt : il conserve la mise en page et inclut les "
            "graphiques. Le DOCX reste modifiable dans un traitement de texte. Si l'export échoue, "
            "l'application affiche « Erreur lors de l'export du document » ; réessayez en fermant les autres "
            "onglets volumineux.")

    feature(doc, "4.14  Enregistrer et recharger un dossier",
            "Conserver une copie de son travail hors du navigateur, et la reprendre plus tard ou sur un "
            "autre ordinateur.",
            "Un dossier doit être ouvert.",
            ["Cliquez sur « Enregistrer le Projet » dans la barre d'outils.",
             "Le navigateur télécharge un fichier de projet (.json) : conservez-le dans un dossier sûr.",
             "Pour reprendre le travail, cliquez sur « Charger un Projet (JSON / PDF) » et sélectionnez ce fichier.",
             "Lisez le message récapitulatif de l'import, puis vérifiez les étapes clés du dossier."],
            "04-formulaire-outils",
            "La barre d'outils du dossier : enregistrement, chargement, réglages du moteur d'IA.",
            "Le fichier est téléchargé, puis rechargé avec les mêmes données. Les écarts éventuels sont "
            "signalés dans le message d'import.",
            "Un fichier de projet contient l'intégralité de votre dossier : conservez-le avec la même "
            "attention qu'un document papier. Ne le stockez pas dans un espace partagé sans en maîtriser l'accès.")

    feature(doc, "4.15  Choisir le moteur d'IA (Mode Expert)",
            "Indiquer à l'application quel service d'intelligence artificielle utiliser pour la rédaction et "
            "l'audit. Ce réglage est facultatif : la saisie et les calculs fonctionnent sans lui.",
            "Disposer, si nécessaire, d'une clé d'API gratuite fournie par le service choisi.",
            ["Cliquez sur « Mode Expert » dans la barre d'outils.",
             "Choisissez un moteur parmi les options proposées : « Groq (Par défaut) », « Google Gemini » ou « Standard (Puter.js) ».",
             "Si vous choisissez Groq ou Gemini, collez votre clé d'API dans le champ prévu, ou utilisez le lien « Obtenir une clé ».",
             "Pour Groq, choisissez le modèle dans la liste, ou laissez « Automatique » pour que l'application sélectionne le meilleur modèle disponible.",
             "Cliquez sur « Enregistrer la configuration »."],
            "17-mode-expert",
            "La fenêtre « Configuration Expert ANETI » : choix du moteur, clé d'API et modèle.",
            "Un message confirme l'enregistrement (« Configuration ANETI mise à jour ») et le moteur choisi "
            "est utilisé pour les générations suivantes.",
            "La clé est enregistrée dans votre navigateur : ne la saisissez pas sur un ordinateur partagé. "
            "L'option « Serveur Interne (Local) » est affichée comme non disponible et ne doit pas être "
            "sélectionnée. Les quotas gratuits sont propres à chaque modèle : si vous atteignez une limite, "
            "changez de modèle.")


# ══════════════════════════════ CHAPITRE 5 ══════════════════════════════
def ch5(doc):
    h1(doc, "5.  Gestion des erreurs et résolution des problèmes")
    chapeau(doc, "Les messages ci-dessous sont ceux que l'application affiche réellement. Pour chacun, "
                 "la cause probable et la marche à suivre sont indiquées.")

    h2(doc, "5.1  Messages liés à la saisie et au financement")
    table(doc,
          ["Message affiché", "Cause probable", "Solution"],
          [["« Veuillez renseigner le titre du projet »",
            "Une exportation a été demandée alors que l'intitulé du projet est vide.",
            "Ouvrez l'étape 3 « Projet », renseignez l'intitulé, puis relancez l'export."],
           ["« Votre plan de financement n'est pas équilibré. Veuillez ajuster les ressources pour couvrir exactement les besoins (Écart = 0). »",
            "Le total des ressources diffère du total des emplois.",
            "À l'étape 6, ajustez l'apport, la subvention ou le crédit jusqu'à obtenir un écart nul."]],
          [6.2, 4.8, 5.6])

    h2(doc, "5.2  Messages liés à l'assistance IA")
    table(doc,
          ["Message affiché", "Cause probable", "Solution"],
          [["« Clé API manquante. Ouvrez les paramètres IA pour la configurer. »",
            "Aucun moteur n'est configuré ou la clé est vide.",
            "Ouvrez « Mode Expert » et renseignez une clé, ou choisissez un autre moteur."],
           ["« Clé API Groq invalide ou révoquée. Corrigez-la dans « Mode Expert » (https://console.groq.com/keys). »",
            "La clé est erronée, expirée ou a été révoquée.",
            "Créez une nouvelle clé sur la console du fournisseur et collez-la dans « Mode Expert »."],
           ["« Quota gratuit atteint pour « … ». Les limites sont propres à chaque modèle : attendez une minute ou choisissez un autre modèle dans « Mode Expert ». »",
            "Le nombre de requêtes ou de jetons autorisé par modèle est épuisé.",
            "Patientez une minute, ou sélectionnez un autre modèle dans « Mode Expert »."],
           ["« Aucun modèle de génération de texte n'est disponible avec cette clé Groq. »",
            "La clé ne donne accès à aucun modèle compatible avec la rédaction.",
            "Vérifiez que la clé est active sur la console du fournisseur, ou changez de moteur."],
           ["« Impossible de charger le modèle IA localement. »",
            "L'option « Serveur Interne (Local) » a été sélectionnée.",
            "Choisissez Groq, Gemini ou Puter.js dans « Mode Expert » : le mode local n'est pas disponible."],
           ["« Erreur de génération IA: … » ou « Aucun texte généré »",
            "Coupure réseau, quota atteint ou réponse vide du service.",
            "Vérifiez la connexion, réessayez, puis changez de modèle si le problème persiste."]],
          [6.4, 4.4, 5.8])

    h2(doc, "5.3  Messages liés aux exports et aux imports")
    table(doc,
          ["Message affiché", "Cause probable", "Solution"],
          [["« Erreur lors de l'export du document »",
            "L'export a été interrompu (mémoire insuffisante, onglet fermé, graphiques non capturés).",
            "Fermez les onglets inutiles, attendez la fin du chargement, puis relancez l'export."],
           ["« Ce PDF ne contient aucune donnée embarquée (plan-viable-data.json). »",
            "Le fichier PDF ne provient pas de l'application.",
            "Importez plutôt le fichier de projet (.json) enregistré avec « Enregistrer le Projet »."]],
          [6.4, 4.6, 5.6])

    h2(doc, "5.4  Que faire si le problème persiste")
    steps(doc, [
        "Rechargez la page du navigateur (touche F5) et vérifiez si vos données sont toujours présentes.",
        "Enregistrez le dossier avec « Enregistrer le Projet » afin de sécuriser votre saisie.",
        "Testez à nouveau l'opération dans un nouvel onglet, ou dans un autre navigateur récent.",
        "Si le blocage concerne l'assistance IA, changez de moteur dans « Mode Expert ».",
        "Si le blocage persiste, transmettez à votre administrateur le message exact affiché, l'étape concernée et le navigateur utilisé.",
    ])
    callout(doc, "attention", "Ne videz pas les données du navigateur",
            "Effacer les données du navigateur supprime la sauvegarde automatique du dossier en cours. "
            "Enregistrez toujours le fichier de projet avant toute opération de nettoyage.")


# ══════════════════════════════ CHAPITRE 6 ══════════════════════════════
def ch6(doc):
    h1(doc, "6.  Conseils pratiques et bonnes pratiques")
    chapeau(doc, "Quelques règles simples, tirées du fonctionnement réel de l'application, pour éviter "
                 "les erreurs les plus fréquentes.")

    h2(doc, "6.1  Renseigner les champs correctement")
    bullets(doc, [
        ("Respectez les unités", "les montants sont en dinars tunisiens (DT), les taux en pourcentage."),
        ("Saisissez des nombres, pas de texte", "dans les champs de montant, n'écrivez ni « environ », ni « 5 000 DT »."),
        ("Soignez l'intitulé du projet", "il devient le titre du document exporté et le nom du fichier."),
        ("Vérifiez avant de valider", "utilisez « Précédent » pour revenir sur une étape sans rien perdre."),
    ])

    h2(doc, "6.2  Réussir son plan de financement")
    bullets(doc, [
        "Renseignez d'abord les investissements (étape 6), puis les ressources : l'écart se calcule automatiquement.",
        "Un plan équilibré est la condition d'un dossier crédible : l'écart doit être nul.",
        "Vérifiez le taux de TVA de chaque équipement : 19 % est appliqué par défaut.",
        "Contrôlez le taux et la durée du crédit (étape 4) : ils pèsent sur les charges financières et sur le résultat net.",
    ])

    h2(doc, "6.3  Travailler avec l'assistance IA")
    bullets(doc, [
        "Remplissez les étapes 1 à 7 avant de solliciter l'IA : ses propositions s'appuient sur vos données.",
        "Considérez chaque proposition comme un brouillon : relisez, corrigez et adaptez au contexte local.",
        "N'utilisez l'assistance que sur les blocs rédactionnels : les chiffres se saisissent à la main.",
        "Si un modèle est lent ou saturé, changez-en dans « Mode Expert » plutôt que de réessayer en boucle.",
    ])

    h2(doc, "6.4  Protéger et conserver ses données")
    bullets(doc, [
        "Enregistrez le projet (.json) dès qu'une étape importante est terminée.",
        "Conservez ce fichier dans un dossier personnel, et non dans un espace partagé sans contrôle d'accès.",
        "N'utilisez pas l'assistance IA sur un ordinateur partagé si vous avez enregistré une clé d'API : elle reste dans le navigateur.",
        "Exportez le dossier en PDF dès qu'il est abouti : c'est la version à archiver et à transmettre.",
        "Avant de vider les données du navigateur, exportez le PDF et enregistrez le fichier de projet.",
    ])

    h2(doc, "6.5  Gagner du temps")
    bullets(doc, [
        "Commencez par le mode démonstration pour comprendre la structure attendue.",
        "Remplissez les dix étapes dans l'ordre : chaque étape alimente la suivante.",
        "Servez-vous du sélecteur d'étapes pour revenir directement à la section à corriger.",
        "Lancez l'audit avant l'export : il signale les incohérences les plus visibles.",
    ])


# ══════════════════════════════ CHAPITRE 7 ══════════════════════════════
def ch7(doc):
    h1(doc, "7.  Glossaire et assistance")
    chapeau(doc, "Les termes métier employés dans l'application, leur signification, puis les modalités "
                 "d'assistance.")

    h2(doc, "7.1  Glossaire des termes métier")
    table(doc,
          ["Terme", "Définition"],
          [["Année de croisière", "Année de référence où l'activité est considérée comme stabilisée ; elle sert de base aux indicateurs de rentabilité."],
           ["Audit du dossier", "Analyse automatique de la viabilité et des risques du projet, accompagnée d'un score de banquabilité."],
           ["Business plan", "Plan d'affaires : document qui présente le projet, son marché, sa stratégie et ses prévisions financières."],
           ["Charges extérieures", "Dépenses de fonctionnement autres que les achats et les salaires : loyer, énergie, assurance, publicité, frais bancaires."],
           ["Chiffre d'affaires prévisionnel", "Total des ventes estimées sur une période, calculé à partir des prix et des quantités."],
           ["Délai de récupération", "Temps nécessaire pour que les flux générés remboursent l'investissement initial."],
           ["Écart de financement", "Différence entre le total des ressources et le total des emplois ; il doit être nul."],
           ["FFOM", "Forces, Faiblesses, Opportunités, Menaces : matrice d'analyse stratégique (équivalent de SWOT)."],
           ["Plan de financement", "Tableau qui met en regard les besoins (emplois) et les ressources mobilisées."],
           ["Point mort", "Niveau de chiffre d'affaires à partir duquel l'activité couvre ses charges fixes."],
           ["TVA", "Taxe sur la valeur ajoutée, appliquée aux équipements et aux ventes selon le taux de l'activité."],
           ["VAN", "Valeur actuelle nette : gain actualisé attendu du projet, investissement déduit."],
           ["TRI", "Taux de rentabilité interne : taux d'actualisation pour lequel la VAN est nulle."]],
          [4.4, 11.8], font=8.5)

    h2(doc, "7.2  Sigles et acronymes")
    table(doc,
          ["Sigle", "Signification"],
          [["ANETI", "Agence Nationale pour l'Emploi et le Travail Indépendant."],
           ["BCT", "Banque Centrale de Tunisie ; sa centrale des risques recense les crédits accordés."],
           ["BFR", "Besoin en fonds de roulement : trésorerie nécessaire pour financer l'activité courante."],
           ["BTS", "Banque Tunisienne de Solidarité, qui accorde des crédits aux petits projets."],
           ["CAF", "Capacité d'autofinancement : marge dégagée par l'activité après paiement des charges."],
           ["CNSS", "Caisse Nationale de Sécurité Sociale."],
           ["FOPROLOS", "Fonds de promotion des logements pour les salariés, cotisation assise sur les salaires."],
           ["IRPP", "Impôt sur le revenu des personnes physiques."],
           ["IS", "Impôt sur les sociétés."],
           ["SA / SARL / SUARL", "Formes juridiques de société : société anonyme, société à responsabilité limitée, société unipersonnelle à responsabilité limitée."],
           ["SMIG", "Salaire minimum interprofessionnel garanti."],
           ["TCL", "Taxe sur les établissements à caractère industriel, commercial ou professionnel, dite taxe de collectivités locales."],
           ["TFP", "Taxe de formation professionnelle, assise sur la masse salariale."],
           ["TNS", "Travailleur non salarié, régime de cotisation propre aux indépendants."]],
          [3.2, 13.0], font=8.5)

    h2(doc, "7.3  Assistance")
    p(doc, "L'application ne publie pas de service d'assistance intégré : aucun numéro de téléphone, "
           "aucune adresse électronique de support n'est affiché dans l'interface.")
    bullets(doc, [
        ("Votre interlocuteur habituel", "adressez-vous à la personne ou au service qui vous a communiqué l'adresse de l'application."),
        ("Éléments à fournir", "l'étape concernée, le message exact affiché et le navigateur utilisé."),
        ("Avant d'appeler", "enregistrez le fichier de projet et exportez le PDF : votre travail sera ainsi conservé."),
    ])
    callout(doc, "info", "Ce guide",
            f"Guide utilisateur {APP}, version {VERSION}, établi le {date.today().strftime('%d/%m/%Y')}. "
            "Les captures d'écran proviennent de l'application en fonctionnement ; les données affichées "
            "sont celles du dossier de démonstration et les identifiants personnels y ont été masqués.")
