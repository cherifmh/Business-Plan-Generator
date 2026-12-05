const assert = require("node:assert/strict");
const { test } = require("node:test");
const { buildSync } = require("esbuild");

const { outputFiles: [bundle] } = buildSync({
  stdin: {
    loader: "ts", resolveDir: process.cwd(),
    contents: 'export * from "./src/lib/ai/sectionDraft"; export * from "./src/lib/ai/sectionCatalogue"; export * from "./src/lib/ai/types"; export * from "./src/data/demoData"; export * from "./src/data/initialData";',
  },
  bundle: true, platform: "node", format: "cjs", write: false,
});
const compiled = { exports: {} };
new Function("module", "require", bundle.text)(compiled, require);
const { AIError, sectionCatalogue, prepareDraft, readDraft, requestDraft, makePrompt, draftSettings, demoData, initialData } = compiled.exports;
const proposal = (texte, faitsUtilises = ["brouillon"]) =>
  JSON.stringify({ statut: "proposition", texte, faitsUtilises, question: "" });

test("La reformulation est relancée après une troncature signalée et accepte un JSON encadré", async () => {
  const { request } = prepareDraft("projectDescription", "reformuler", "L’atelier fabrique du mobilier.", {});
  const calls = [];
  const texte = "L’atelier est spécialisé dans la fabrication de mobilier.";
  const result = await requestDraft(request, async (prompt, options) => {
    calls.push({ prompt, options });
    if (calls.length === 1) throw new AIError("truncated");
    return `\uFEFF<think>Format à respecter.</think>\n\`\`\`json\n${proposal(texte)}\n\`\`\``;
  });
  assert.equal(result.texte, texte);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].prompt, calls[1].prompt);
  assert.equal(calls[0].options.responseFormat, undefined);
  assert.ok(calls[1].options.maxTokens > calls[0].options.maxTokens);
});

test("Un JSON invalide reste rejeté sans nouvel appel ni reconstruction", async () => {
  const { request } = prepareDraft("projectDescription", "reformuler", "L’atelier fabrique du mobilier.", {});
  const budget = [];
  await assert.rejects(requestDraft(request, async (_prompt, options) => {
    budget.push(options.maxTokens);
    return '{"statut":"proposition","texte":"';
  }), /illisible/);
  assert.deepEqual(budget, [360]);
});

test("La proposition refuse les chiffres inventés et accepte le texte direct en un appel", async () => {
  const { request } = prepareDraft("projectDescription", "proposer", "", { projectLocation: "Sfax", products: [{ name: "Mobilier" }] });
  let calls = 0;
  await assert.rejects(requestDraft(request, async () => {
    calls++;
    return proposal("L’atelier produit 400 meubles à Sfax.", ["place"]);
  }), /Un chiffre/);
  assert.equal(calls, 1);

  calls = 0;
  const result = await requestDraft(request, async () => {
    calls++;
    return "Une proposition sans JSON.";
  });
  assert.equal(result.texte, "Une proposition sans JSON.");
  assert.equal(calls, 1);
});

test("Après rejet d’une conclusion, le texte reste disponible pour une correction locale", async () => {
  const note = "Nous fabriquons du mobilier à Sfax pour les artisans.";
  const { request } = prepareDraft("conclusion", "reformuler", note, {});
  const texte = "Nous fabriquons du mobilier\nà Sfax.\n\nNous destinons notre offre\naux artisans.";
  const incomplete = "Nous fabriquons du mobilier à Sfax.";
  await assert.rejects(requestDraft(request, async () => incomplete),
    error => error.proposal === incomplete && /deux ou trois paragraphes/.test(error.message));
  assert.throws(() => readDraft(note.replace("à Sfax", "\nà Sfax"), request), /à l’identique/);
  const result = readDraft(texte, request);
  assert.equal(result.texte, texte);
  assert.ok(result.pointsAVerifier.length);
  assert.throws(() => readDraft(proposal(texte.replace("à Sfax.", "- à Sfax.")), request), /sans titre ni liste/);
});

test("La correction locale vérifie séparément les chiffres du texte et de la question", async () => {
  const { request } = prepareDraft("projectDescription", "reformuler", "Le délai est de 30 jours. Le lancement est prévu en 2026.", {});
  const texte = "Le délai est de 30 jours. Le lancement est prévu en 2026";
  await assert.rejects(requestDraft(request, async () => texte.replace("30 jours", "30 mois")), /Un chiffre, une unité ou une période/);
  const result = readDraft(JSON.stringify({ texte, question: "Mois de lancement à confirmer ?" }), request);
  assert.equal(result.texte, texte);
  assert.throws(() => readDraft(JSON.stringify({ texte, question: "Mois de lancement en 2027 à confirmer ?" }), request), /Un chiffre/);
});

test("Une erreur de connexion ne déclenche pas de relance rédactionnelle", async () => {
  const { request } = prepareDraft("projectDescription", "reformuler", "L’atelier fabrique du mobilier.", {});
  let calls = 0;
  await assert.rejects(requestDraft(request, async () => {
    calls++;
    throw new Error("Connexion interrompue");
  }), /Connexion interrompue/);
  assert.equal(calls, 1);
});

test("I01 : rejeter les trois salariés et l’octroi bancaire inventés", () => {
  const { request } = prepareDraft("conclusion", "reformuler", "L’atelier fabrique du mobilier.", {});
  assert.throws(() => readDraft(proposal("La BTS a approuvé le financement. Trois salariés seront recrutés."), request), /confirmer/);
});

test("I02 : réutiliser un entretien dans Marché sans reposer la question", () => {
  const note = "Entretien du 3 juin : des artisans demandent des pièces de rechange.";
  const { request, question } = prepareDraft("marketStudy", "proposer", note, { targetAudience: "Artisans" });
  assert.equal(question, undefined);
  assert.equal(request.mode, "reformuler");
  assert.ok(makePrompt(request).prompt.includes(note));
});

test("Marché : un champ vide réutilise les faits du dossier sans envoyer le brouillon effacé", () => {
  const { request, question } = prepareDraft("marketStudy", "proposer", "", {
    projectDescription: "Atelier de réparation de vélos",
    targetAudience: "Cyclistes du quartier",
    projectLocation: "Nabeul",
    salesChannel: "Physique",
    marketStudy: "Ancienne note à exclure",
  });
  assert.equal(question, undefined);
  assert.equal(request.mode, "proposer");
  const { prompt, systemInstruction } = makePrompt(request);
  assert.match(prompt, /réparation de vélos/);
  assert.match(prompt, /Cyclistes du quartier/);
  assert.match(prompt, /Nabeul/);
  assert.match(systemInstruction, /pistes à valider/);
  assert.doesNotMatch(prompt, /Ancienne note à exclure|Brouillon intégral/);
});

test("Marché : la création sélectionne une source publiable pour l’offre puis une pour la clientèle", () => {
  const project = {
    productsDescription: "Réparation de cycles",
    projectDescription: "Atelier de mécanique",
    products: [{ name: "Forfait entretien 25 opérations" }],
    manufacturingProcess: "Diagnostic de cycle par un mécanicien avec quinze ans d’expérience.",
    targetAudience: "Cyclistes du quartier", customerType: ["B2C"],
    projectLocation: "Nabeul", salesChannel: "Physique", projectExploitationMode: "location",
  };
  const create = overrides => prepareDraft("marketStudy", "proposer", "", { ...project, ...overrides }).request;
  const request = create({});
  assert.deepEqual(request.faits.map(fact => fact.id), ["offer", "target", "place", "channel"]);
  const { prompt, systemInstruction } = makePrompt(request);
  assert.doesNotMatch(prompt, /Atelier de mécanique|25 opérations|quinze ans|B2C|location/);
  assert.match(systemInstruction, /sans quantités, même en lettres/);
  assert.doesNotMatch(systemInstruction, /Pour chaque nombre/);
  assert.throws(() => readDraft("La clientèle compte quinze cyclistes.", request), /quantité/);
  const fallback = create({ productsDescription: "Contact contact@example.invalid", targetAudience: "" });
  assert.deepEqual(fallback.faits.map(fact => fact.id), ["description", "audience", "place", "channel"]);
  assert.doesNotMatch(makePrompt(fallback).prompt, /example\.invalid/);
  assert.equal(create({ productsDescription: "", projectDescription: "" }).faits[0].id, "products");
  assert.equal(create({ productsDescription: "", projectDescription: "", products: [] }).faits[0].id, "process");
});

const credit = {
  loanAmount: 60000, bankLoan: 60000, loanForEquipment: 48000, loanForWorkingCapital: 12000,
  creditRationale: "Le crédit complète l’apport de 15 000 TND.",
};
const workingCapital = {
  workingCapital: 12000, workingCapitalConfirmed: true, workingCapitalStock: 8000,
  workingCapitalReceivables: 6000, workingCapitalPayables: 2000,
};

// Sur chaque rubrique, au moins un succès, une absence propre à la rubrique et une
// donnée ancienne ou contradictoire. Les assertions attendues ne dépendent pas des
// réponses d’un fournisseur ni d’une reproduction du code du validateur.
const fixtures = {
  projectDescription: {
    project: { projectTitle: "Atelier fictif", projectLocation: "La Manouba", products: [{ name: "Mobilier sur mesure" }] },
    cite: ["place", "products"], good: "L’atelier fabrique du mobilier sur mesure à La Manouba.",
    missing: { promoterName: "Exemple fictif" }, conflict: "L’atelier est certifié ISO.",
  },
  loanPurpose: {
    project: credit, cite: ["loan", "equipmentAllocation", "fundAllocation", "reason"],
    good: "Crédit demandé : 60 000 TND. Équipements : 48 000 TND et fonds de roulement : 12 000 TND. L’apport de 15 000 TND couvre le solde des machines.",
    missing: { loanAmount: 60000 }, conflict: "Équipements : 12 000 TND. Fonds de roulement : 48 000 TND.",
  },
  creditRationale: {
    project: { ...credit, loanDuration: 84, loanInterestRate: 8, loanPurpose: "Acheter des machines" },
    cite: ["loan", "term", "rate", "purpose"],
    good: "Le crédit de 60 000 TND sur 84 mois à 8 % permet d’acheter des machines.",
    missing: { bankLoan: 0 }, conflict: "Le crédit de 70 000 TND finance des machines.",
  },
  workingCapitalJustification: {
    project: workingCapital, cite: ["fund", "stock", "receivables", "payables", "cycle"],
    good: "Stock : 8 000 TND. Créances clients : 6 000 TND. Dettes fournisseurs : 2 000 TND. Le besoin calculé et le fonds de roulement correspondent à 12 000 TND.",
    missing: {}, conflict: "Le stock représente 6 000 TND et les créances clients 8 000 TND.",
  },
  productsDescription: {
    project: { products: [{ name: "Porte-carte en cuir" }], customerType: ["B2C"] },
    cite: ["products"], good: "L’offre comprend un porte-carte en cuir.",
    missing: { projectTitle: "Maroquinerie" }, conflict: "Le porte-carte bénéficie d’une garantie commerciale de trois ans.",
  },
  manufacturingProcess: {
    project: { rawMaterials: [{ name: "tissu" }], equipments: [{ name: "machine à coudre" }] },
    cite: ["materials", "equipment"], good: "Le tissu est assemblé à la machine à coudre.",
    missing: { rawMaterials: [{ name: "" }], equipments: [{ name: "" }] }, conflict: "La machine traite 700 pièces par jour.",
  },
  targetAudience: {
    project: { projectLocation: "Sfax", customerType: ["B2B"], productsDescription: "Pièces de rechange pour ateliers" },
    cite: ["audience", "place", "offer"], good: "Les pièces de rechange visent des ateliers de Sfax.",
    missing: { projectDescription: "Vente de fournitures" }, conflict: "La clientèle comprend 400 entreprises de Sfax.",
  },
  marketStudy: {
    project: { projectLocation: "Ariana", targetAudience: "Artisans" }, note: "Un entretien du 3 juin mentionne une demande de pièces.",
    cite: ["brouillon"], good: "La demande de pièces a été évoquée lors d’un entretien du 3 juin.",
    missing: { targetAudience: "Artisans", projectLocation: "Ariana" }, conflict: "Un contrat a été signé le 3 juin pour livrer des pièces.",
  },
  marketingP2_price: {
    project: { products: [{ name: "Crochet", priceUnit: 12.125 }, { name: "Poignée", priceUnit: 4 }] },
    cite: ["prices"], good: "Le crochet coûte 12,125 TND par unité, la poignée 4 TND/unité.",
    missing: { products: [{ name: "Crochet", priceUnit: 0 }] }, conflict: "Le crochet coûte 4 TND/unité et la poignée 12,125 TND/unité.",
  },
  marketingP3_place: {
    project: { salesChannel: "Commande et retrait à l’atelier", projectLocation: "Nabeul" },
    cite: ["channel", "place"], good: "Les clients commandent et retirent leur achat à l’atelier de Nabeul.",
    missing: { projectTitle: "Atelier", promoterAddress: "Adresse privée" }, conflict: "Les commandes sont livrées sous 48 heures.",
  },
  marketingP4_promotion: {
    project: { targetAudience: "Commerçants de proximité" }, note: "Une démonstration aux commerçants est envisagée en septembre.",
    cite: ["target", "brouillon"], good: "Une démonstration destinée aux commerçants de proximité est envisagée pour septembre.",
    missing: { targetAudience: "Commerçants de proximité" }, conflict: "Un contrat de communication est signé pour septembre.",
  },
  marketingP5_people: {
    project: { personnel: [{ position: "Technicien de maintenance" }] },
    cite: ["roles"], good: "Le poste prévu concerne la maintenance.",
    missing: { personnel: [{ position: "" }] }, conflict: "Trois techniciens seront recrutés.",
  },
  marketingP7_physicalEvidence: {
    project: { locationDescription: "Un espace d’exposition est prévu", projectExploitationMode: "location" },
    cite: ["location"], good: "Un espace d’exposition est prévu pour présenter l’offre.",
    missing: { projectLocation: "Quartier fictif" }, conflict: "Le local bénéficie d’une accréditation qualité.",
  },
  locationDescription: {
    project: { projectLocation: "Bizerte", projectAreaSize: 85, projectExploitationMode: "location", projectRentCost: 450 },
    cite: ["place", "area", "rent"], good: "Le local de 85 m² à Bizerte est loué à 450 TND/mois.",
    missing: { promoterAddress: "Adresse privée" }, conflict: "Le local de 85 m² est loué à 450 TND/an.",
  },
  salesBreakdown: {
    project: { products: [{ name: "Bureau" }], salesChannel: "Commande directe" }, note: "Les clients règlent la moitié par acompte.",
    cite: ["brouillon"], good: "Les clients règlent la moitié par acompte.",
    missing: { turnover: 75000 }, conflict: "Les bureaux sont encaissés sous 30 jours.",
  },
  purchasingBreakdown: {
    project: { rawMaterials: [{ name: "Panneaux" }] }, note: "Règlement à 30 jours chez le fournisseur de panneaux.",
    cite: ["materials", "brouillon"], good: "Les panneaux sont payés à 30 jours.",
    missing: { loanPurpose: "Achat initial" }, conflict: "Les panneaux sont réglés sous 60 jours.",
  },
  strengths: {
    project: { hasProjectAdvantages: true, projectAdvantages: "Emballage réutilisable" },
    cite: ["advantages"], good: "L’emballage réutilisable facilite le retour des contenants.",
    missing: { hasProjectAdvantages: false, projectAdvantages: "À confirmer" }, conflict: "L’emballage est homologué.",
  },
  weaknesses: {
    project: { manufacturingProcess: "La découpe dépend d’une seule machine." },
    cite: ["process"], good: "Le projet dépend d’une seule machine pour la découpe.",
    missing: { opportunities: "Demande saisonnière" }, conflict: "Des dettes réduisent déjà la marge disponible.",
  },
  opportunities: {
    project: { marketStudy: "Débouché envisagé auprès des coopératives", targetAudience: "Coopératives" },
    cite: ["study", "target"], good: "Le projet pourrait trouver un débouché auprès des coopératives.",
    missing: { productsDescription: "Fabrication de contenants" }, conflict: "Les coopératives ont confirmé des commandes fermes.",
  },
  threats: {
    project: { purchasingBreakdown: "Certains achats sont importés" }, note: "Les délais douaniers constituent une hypothèse de risque.",
    cite: ["purchases", "brouillon"], good: "Une hypothèse de risque concerne les délais douaniers pour les achats importés.",
    missing: { strengths: "Atelier disponible" }, conflict: "Des impayés confirmés chez les fournisseurs menacent la production.",
  },
  premisesNeeds: {
    project: { studyModel: "bts_simplified", simplified: { premisesNeeds: "Un éclairage de travail au-dessus des postes" } },
    cite: ["neededPremises"], good: "Un éclairage de travail est prévu au-dessus des postes.",
    missing: {}, conflict: "Le prêt pour les travaux a déjà été accordé par la banque.",
  },
  extensionDescription: {
    project: { studyModel: "bts_simplified", simplified: { extensionDescription: "Ajout d’un poste de couture à l’activité existante" } },
    cite: ["extensionPlans"], good: "L’extension prévoit un poste de couture supplémentaire.",
    missing: {}, conflict: "La BTS a accordé le prêt nécessaire à l’extension.",
  },
  conclusion: {
    project: { projectDescription: "Fabrication de meubles", loanAmount: 60000, bankLoan: 60000, loanPurpose: "Acheter des machines", weaknesses: "Dépendance à la location" },
    cite: ["description", "purpose", "weaknesses"], good: "Nous lançons notre activité de fabrication de meubles avec l’appui du financement sollicité pour équiper notre atelier.\n\nNous tenons compte de notre dépendance au local loué dans la préparation du démarrage.",
    missing: { promoterName: "Identité fictive" }, conflict: "Le crédit destiné à l’atelier a été approuvé par la BTS.",
  },
  editorAdvice: {
    project: { weaknesses: "Un devis reste à obtenir pour le matériel" },
    cite: ["weaknesses", "incompleteProjection"], good: "Le matériel envisagé reste à documenter par un devis.\n\nLa visibilité sur l’investissement et les prévisions demeure insuffisante.\n\nEn l’état, l’avis sur la faisabilité est réservé.",
    missing: { promoterPhone: "00000000" }, conflict: "La BTS a accepté le financement du matériel.",
  },
};

assert.deepEqual(Object.keys(fixtures).sort(), Object.keys(sectionCatalogue).sort());

for (const [field, scenario] of Object.entries(fixtures)) {
  const fullRequest = () => prepareDraft(field, "proposer", scenario.note || "", scenario.project).request ??
    prepareDraft(field, "reformuler", scenario.note || "", scenario.project).request;
  test(field + " : les faits du dossier complet étayent la réponse", () => {
    // La reformulation est le chemin utilisateur des notes déjà saisies, sauf
    // pour Marché et Communication où Proposer les reprend lui aussi.
    const request = field === "salesBreakdown" || field === "threats"
      ? prepareDraft(field, "reformuler", scenario.note, scenario.project).request
      : fullRequest();
    assert.ok(request);
    for (const id of scenario.cite) assert.ok(request.faits.some(fact => fact.id === id), id);
    assert.equal(readDraft(proposal(scenario.good, scenario.cite), request).texte, scenario.good);
  });
  test(field + " : une information propre à cette rubrique manque", () => {
    const result = prepareDraft(field, "proposer", "", scenario.missing);
    assert.equal(result.request, undefined);
    assert.match(result.question, /\?/);
  });
  test(field + " : une réponse contraire aux sources est écartée", () => {
    const request = field === "salesBreakdown" || field === "threats"
      ? prepareDraft(field, "reformuler", scenario.note, scenario.project).request
      : fullRequest();
    assert.throws(() => readDraft(proposal(scenario.conflict, scenario.cite), request), /confirmer|réserve|chiffre|chiffrée/);
  });
}

test("I01 : négations séparées et derja conservées sans inversion", () => {
  const note = "ما عناش ضمان مؤكد. Un recrutement est envisagé.";
  const { request } = prepareDraft("editorAdvice", "reformuler", note, {});
  const retained = "Aucune garantie n’est confirmée.\n\nUn recrutement est envisagé.\n\nEn l’état des informations, l’avis sur la faisabilité est réservé.";
  assert.equal(readDraft(proposal(retained), request).statut, "proposition");
  assert.throws(() => readDraft(proposal("La garantie est confirmée. Aucun recrutement n’est envisagé."), request), /confirmer/);
});

test("I01 : le dossier ne suffit pas à légitimer un avis attribué à la banque", () => {
  const note = "La BTS a octroyé le crédit à ce dossier.";
  const { request } = prepareDraft("editorAdvice", "reformuler", note, {});
  assert.throws(() => readDraft(proposal(note), request), /confirmer/);
});

test("I01 : une quantité en lettres sans fait autorisé est écartée", () => {
  const { request } = prepareDraft("marketStudy", "reformuler", "Des artisans utilisent des pièces locales.", {});
  assert.throws(() => readDraft(proposal("Quinze artisans utilisent des pièces locales."), request), /quantité/);
});

test("Marché : la note seule alimente la reformulation et ses deux limites sont conservées", () => {
  const note = "La demande augmente. Les clients cherchent des repas sans préparation quotidienne. Les concurrents ne proposent pas de cuisine intégrée.";
  const project = { projectLocation: "Ariana", targetAudience: "Le projet vise les salariés du quartier." };
  const alternative = "Les alternatives concurrentes seraient dépourvues de cuisine intégrée.";
  for (const mode of ["proposer", "reformuler"]) {
    const { request } = prepareDraft("marketStudy", mode, note, project);
    const { prompt, systemInstruction } = makePrompt(request);
    assert.equal(request.mode, "reformuler");
    assert.deepEqual(JSON.parse(prompt).faits.map(([, valeur]) => valeur), [note]);
    assert.match(systemInstruction, /conditionnel/);
    const complete = "La demande pourrait augmenter. Les clients rechercheraient des repas sans préparation quotidienne. " + alternative;
    assert.equal(readDraft(complete, request).statut, "proposition");
    assert.equal(readDraft(complete.replace("sans préparation quotidienne", "tout en s’affranchissant de la préparation quotidienne"), request).statut, "proposition");
    assert.throws(() => readDraft(alternative, request), /omettre une négation/);
    assert.throws(() => readDraft(project.targetAudience + " La demande augmente face aux concurrents ne proposant pas de cuisine intégrée.", request), /omettre une négation/);
  }
});

test("I01 : les chiffres arabes conservent la valeur au millime et l’unité", () => {
  const note = "تكلفة المواد ١٬٢٥٠٫١٢٥ دينار.";
  const { request } = prepareDraft("purchasingBreakdown", "reformuler", note, {});
  assert.equal(readDraft(proposal("Les matières reviennent à 1 250,125 TND."), request).statut, "proposition");
  assert.throws(() => readDraft(proposal("Les matières reviennent à 1 250,126 TND."), request), /chiffre/);
});

test("I02 : les notes longues et confidentielles restent sous le contrôle du promoteur", () => {
  for (const field of ["marketStudy", "marketingP4_promotion"]) {
    assert.match(prepareDraft(field, "proposer", "Informations. ".repeat(1280), {}).question, /trop long/);
    assert.match(prepareDraft(field, "proposer", "Appeler contact@example.invalid.", {}).question, /coordonnées/);
  }
});

test("I01 : un crédit bancaire nul ne donne pas lieu à une justification", () => {
  const { request, question } = prepareDraft("loanPurpose", "proposer", "", { ...credit, bankLoan: 0 });
  assert.equal(request, undefined);
  assert.match(question, /montant positif/);
});

const atelier = {
  ...demoData,
  projectDescription: "Atelier de mobilier sur mesure pour les commerces.",
  manufacturingProcess: "Découpe, assemblage et pose en atelier.",
  strengths: "Équipement de découpe déjà disponible.",
  weaknesses: "",
  threats: "",
  marketStudy: "Les commerçants interrogés recherchent du mobilier adaptable. Marge commerciale envisagée de 12,5 %.",
};
const favorable = "Au regard de l’équilibre du montage et des flux prévisionnels, l’étude émet un avis favorable au financement sollicité.";
const reserved = "En l’état des informations, l’avis concernant le financement sollicité reste réservé.";
const shopDescription = "L’activité de mobilier sur mesure s’appuie sur des équipements adaptés à la découpe et à l’assemblage.";
const adviceText = (analysis, verdict, outlook = shopDescription) => [outlook, analysis, verdict].join("\n\n");
const requestFor = (field, project = atelier) => prepareDraft(field, "proposer", "", project).request;
const finance = (request, id) => request.faits.find(fact => fact.id === id)?.valeur;
const allFacts = request => request.faits.map(fact => fact.id);

test("Conclusion : voix, fait autorisé, réserves qualitatives et contrôle renforcé", () => {
  const notes = "نصنعوا أثاث للحوانت. Aucune commande n’est confirmée. Équipement remis à neuf, budget de 10 000 TND.";
  const { request } = prepareDraft("conclusion", "reformuler", notes, atelier);
  const texte = "Nous préparons notre activité de mobilier destiné aux commerces en nous appuyant sur du matériel neuf.\n\nNous distinguons la demande potentielle de commandes confirmées : aucune commande n’est confirmée.";
  const result = readDraft(proposal(texte.replace("matériel neuf", "matériel remis à neuf")), request);
  assert.match(result.texte, /Nous préparons notre activité/);
  assert.match(result.texte, /aucune commande n’est confirmée/);
  assert.ok(result.pointsAVerifier.length);
  assert.equal(finance(request, "brouillon"), notes);
  assert.doesNotMatch(result.texte, /\d|TND/);
});

test("Conclusion : distingue les mots quantitatifs, les noms propres et les expressions usuelles", () => {
  const request = requestFor("conclusion", { projectDescription: "Atelier de mobilier", products: [{ name: "Table Les Trois Chênes" }] });
  const intro = "Nous travaillons sur notre offre, dont la Table Les Trois Chênes.";
  const outro = "Nous prévoyons de remettre le matériel à neuf et de choisir nos matières premières pour notre atelier.";
  assert.equal(readDraft(proposal(intro + "\n\n" + outro, ["products"]), request).statut, "proposition");
  for (const addition of ["Nous prévoyons deux livraisons.", "Nous en finançons la moitié.", "Nous comptons investir mille dinars.", "Nous parlons de couverture et de VAN.", "Nous disposons d’une année pour réussir.", "Nous émettons un avis favorable au financement."]) {
    assert.throws(() => readDraft(proposal(intro + "\n\n" + outro + " " + addition, ["products"]), request), /qualitative|confirmer|avis de financement/);
  }
  assert.throws(() => readDraft(proposal("Le promoteur propose la Table Les Trois Chênes.\n\nIl prévoit de remettre le matériel à neuf.", ["products"]), request), /au nom du promoteur/);
});

test("Conclusion : la reformulation se limite au brouillon et aux réserves calculées", () => {
  const project = { ...atelier, loanDuration: 24, cruiseYearMode: "manual", cruiseYear: 3,
    manualProjections: { 0: { turnover: 75000 } }, targetAudience: "Public étranger",
    hasScientificQualifications: true, scientificDiplomas: [{ diplomaName: "Gestion des équipes" }],
  };
  const note = "Notre atelier propose du mobilier. La clientèle reste à confirmer.";
  const { request } = prepareDraft("conclusion", "reformuler", note, project);
  const ids = request.faits.map(fact => fact.id);
  assert.ok(ids.includes("repaymentRisk"));
  assert.ok(ids.every(id => ["brouillon", "fiscalUnconfirmed", "financingUnconfirmed", "repaymentRisk", "financingGap"].includes(id)));
  const { prompt, systemInstruction } = makePrompt(request);
  assert.match(prompt, /Notre atelier propose du mobilier/);
  assert.doesNotMatch(prompt, /Public étranger|Gestion des équipes/);
  assert.match(systemInstruction, /qualifications du brouillon/);
  const creation = requestFor("conclusion", project);
  assert.equal(finance(creation, "target"), project.targetAudience);
  assert.match(finance(creation, "qualifications"), /Gestion des équipes/);

  const name = "Table Les Trois Chênes";
  const original = "Nous proposons la " + name + ". Nous prévoyons de suivre les commandes.";
  const branded = prepareDraft("conclusion", "reformuler", original, { products: [{ name }, { name: "Produit distinct" }] }).request;
  assert.deepEqual(branded.faits.map(fact => fact.id), ["brouillon"]);
  const text = "Notre offre comprend la " + name + ".\n\nNous assurerons le suivi des commandes.";
  assert.equal(readDraft(text, branded).texte, text);
  assert.throws(() => readDraft(text + " Nous prévoyons trois commandes.", branded), /qualitative/);
});

test("Conclusion : une unité spécialisée désigne l’activité, sans autoriser les quantités", () => {
  const request = requestFor("conclusion");
  const wording = "Nous projetons de créer une unité spécialisée dans notre secteur.\n\nNous souhaitons développer l’activité progressivement.";
  assert.equal(readDraft(wording, request).texte, wording);
  assert.throws(() => readDraft(wording.replace("une unité spécialisée", "deux unités spécialisées"), request), /qualitative/);
});

test("Avis : dossier rentable et équilibré, chiffres au millime et avis motivé", () => {
  const request = requestFor("editorAdvice");
  assert.equal(finance(request, "fundingGap"), "Montage initial · 0 TND");
  assert.equal(finance(request, "debtMinimum"), "Année 1 · 3,589 fois");
  const analysis = "En année 1, le résultat net prévisionnel atteint 32 183,058 TND et soutient le développement de l’activité. La couverture minimale du service de la dette se situe à 3,589 fois en année 1, ce qui renforce la capacité de remboursement attendue.";
  const result = readDraft(proposal(adviceText(analysis, favorable), allFacts(request)), request);
  assert.match(result.texte, /avis favorable au financement/);
  assert.ok(result.pointsAVerifier.length);
});

test("Avis : le total des ressources et les financements complémentaires explicitent le solde calculé", () => {
  const request = requestFor("editorAdvice", { ...atelier, personalContribution: 0, dotation: 15000 });
  assert.equal(finance(request, "fundingResources"), finance(request, "investment"));
  assert.equal(finance(request, "fundingGap"), "Montage initial · 0 TND");
  assert.equal(finance(request, "fundingAllocation"), "Montage initial · 15 000 TND");
  assert.match(makePrompt(request).systemInstruction, /à zéro, ressources et besoins s’équilibrent/);
});

test("Avis : une rentabilité plus faible est interprétée avec les réserves du dossier", () => {
  const request = requestFor("editorAdvice", { ...atelier, externalCharges: { ...atelier.externalCharges, rent: 31000 } });
  assert.equal(finance(request, "netResult"), "Année 1 · 14 583,058 TND");
  const analysis = "Le résultat net prévisionnel limité à 14 583,058 TND en année 1 réduit la latitude pour absorber un recul des ventes.";
  const verdict = "L’avis au financement est favorable sous réserve de confirmer les hypothèses de ventes.";
  assert.match(readDraft(proposal(adviceText(analysis, verdict), allFacts(request)), request).texte, /favorable sous réserve/);
});

test("Avis : déficit récurrent et TRI non calculable sans transformer l’absence de calcul en zéro", () => {
  const request = requestFor("editorAdvice", { ...atelier, rawMaterialsCostMode: "percentage", rawMaterialsCostPercentage: 120 });
  assert.match(finance(request, "irr"), /non calculable/);
  assert.match(finance(request, "persistentLoss"), /déficitaire/);
  const analysis = "Le résultat net prévisionnel de -74 586,543 TND en année 3 traduit un déséquilibre durable. Le TRI est non calculable. Le remboursement souffre d’une couverture insuffisante sur toute la période d’échéances.";
  const verdict = "Compte tenu des pertes et du risque sur le remboursement, l’avis est défavorable au financement sollicité.";
  const result = readDraft(proposal(adviceText(analysis, verdict), allFacts(request)), request);
  assert.match(result.texte, /avis est défavorable/);
  assert.throws(() => readDraft(proposal(adviceText(analysis.replace("TRI est non calculable", "TRI est de 12,5 %"), verdict), allFacts(request)), request), /indicateur cité/);
});

test("Avis : une VAN positive n’efface pas le déficit de couverture au démarrage ou en fin d’horizon", () => {
  const early = { ...atelier, loanDuration: 24, cruiseYearMode: "manual", cruiseYear: 3, manualProjections: { 0: { turnover: 75000 } } };
  const late = { ...atelier, manualProjections: { 6: { turnover: 80000 } } };
  for (const [project, year, ratio] of [[early, 1, "0,138"], [late, 7, "-2,622"]]) {
    const request = requestFor("editorAdvice", project);
    assert.match(finance(request, "npv"), /· \d/);
    assert.equal(finance(request, "debtShortfall" + year), "Année " + year);
    assert.equal(finance(request, "debtMinimum"), "Année " + year + " · " + ratio + " fois");
    const conclusion = requestFor("conclusion", project);
    assert.match(finance(conclusion, "repaymentRisk"), /insuffisante/);
    assert.ok(!conclusion.faits.some(fact => fact.id === "debtMinimum" || fact.id === "npv"));
    const analysis = `Malgré la VAN positive, la couverture du service de la dette est insuffisante en année ${year}. La couverture minimale est de ${ratio} fois en année ${year}.`;
    const conditional = "Au regard des risques de remboursement, l’avis au financement est favorable sous réserve de sécuriser les échéances concernées.";
    assert.equal(readDraft(proposal(adviceText(analysis, conditional), allFacts(request)), request).statut, "proposition");
    assert.throws(() => readDraft(proposal(adviceText(analysis, favorable), allFacts(request)), request), /insuffisance financière/);
    assert.throws(() => readDraft(proposal(adviceText("La VAN positive soutient la rentabilité attendue.", conditional), allFacts(request)), request), /couverture de la dette/);
  }
});

test("Avis : dossier incomplet, montant canonique ou échéancier hors horizon", () => {
  for (const project of [{ ...atelier, loanDuration: 0 }, { ...atelier, loanInterestRate: undefined }, { ...atelier, projectionYears: 1 }]) {
    const request = requestFor("editorAdvice", project);
    assert.ok(finance(request, "incompleteProjection"));
    const text = adviceText("Les données du remboursement restent à confirmer pour apprécier la capacité à honorer les engagements.", reserved);
    assert.equal(readDraft(proposal(text, allFacts(request)), request).statut, "proposition");
    assert.throws(() => readDraft(proposal(adviceText("Les données restent à confirmer.", favorable), allFacts(request)), request), /incomplètes/);
  }
  assert.match(finance(requestFor("editorAdvice", { ...atelier, bankLoan: 42000 }), "requestedLoan"), /42 000/);
  assert.equal(finance(requestFor("editorAdvice", { ...atelier, bankLoan: 42000 }), "fundingConflict"), undefined);
});

test("Avis : le financement autonome et les données nulles ou négatives restent distincts", () => {
  const ownFunds = { ...atelier, loanAmount: 0, bankLoan: 0, personalContribution: 75000 };
  const request = requestFor("editorAdvice", ownFunds);
  assert.ok(finance(request, "noLoan"));
  assert.equal(finance(request, "purpose"), undefined);
  assert.equal(finance(request, "debtMinimum"), undefined);
  const analysis = "La structure du financement est équilibrée et soutient les prévisions d’exploitation.";
  const verdict = "Au regard de cet équilibre, le projet paraît viable sur le plan économique.";
  assert.equal(readDraft(proposal(adviceText(analysis, verdict), allFacts(request)), request).statut, "proposition");
  assert.throws(() => readDraft(proposal(adviceText(analysis, favorable), allFacts(request)), request), /demande de crédit/);
  const zero = requestFor("editorAdvice", { ...atelier, personalContribution: 0, manualProjections: { 0: { turnover: 0 } } });
  assert.equal(finance(zero, "revenueStart"), "Année 1 · 0 TND");
  assert.equal(finance(zero, "personalEquity"), "Montage initial · 0 TND");
  assert.equal(finance(zero, "fundingGap"), "Montage initial · -15 000 TND");
  assert.match(finance(zero, "netLoss"), /· -\d/);
});

test("Avis : rejette les montants, mesures, unités, exercices et décisions inventés", () => {
  const request = requestFor("editorAdvice");
  const outlook = "L’atelier s’appuie sur du matériel de découpe adapté à l’offre.";
  for (const [analysis, error] of [
    ["Le coût du projet est de 60 000 TND et le crédit demandé atteint 75 000 TND.", /indicateur cité/],
    ["Le coût du projet et le crédit demandé atteignent respectivement 60 000 TND et 75 000 TND.", /Associez chaque valeur/],
    ["En année 1, le chiffre d’affaires atteint 214 358,881 TND et, en année 7, il atteint 121 000 TND.", /exercice/],
    ["Le résultat net prévisionnel est de 32 183,059 TND en année 1.", /chiffre/],
    ["La couverture minimale de la dette est de 3,588 fois en année 1.", /chiffre/],
    ["Le TRI atteint 12,5 % sur les années 1 à 7.", /indicateur cité/],
    ["L’annuité est de 11 952,852 TND par mois en année 1.", /chiffre/],
    ["La couverture minimale du service de la dette est de 3,589 fois en année 7.", /indicateur cité/],
    ["Le chiffre d’affaires prévu est de 214 358,881 TND en année 1.", /indicateur cité/],
    ["En année 1, le chiffre d’affaires prévu est de 214 358,881 TND.", /indicateur cité/],
    ["Le résultat net prévu est de -32 183,058 TND en année 1.", /chiffre/],
    ["La banque a approuvé le financement.", /confirmer/],
  ]) {
    assert.throws(() => readDraft(proposal(adviceText(analysis, favorable, outlook), allFacts(request)), request), error);
  }
  assert.doesNotThrow(() => readDraft(proposal(adviceText("La rentabilité paraît encourageante.", "Compte tenu des projections, l’avis est favorable au financement"), allFacts(request)), request));
  assert.throws(() => readDraft(proposal(adviceText("La rentabilité paraît encourageante.", "L’avis est favorable au financement car"), allFacts(request)), request), /explicite et complète/);
});

test("Formulations naturelles reproduites, en français et en arabe", () => {
  for (const [champ, lang, text] of [
    ["conclusion", "fr", "Notre projet répond aux besoins de la clientèle locale.\n\nNotre équipe place au premier plan la qualité des prestations."],
    ["conclusion", "ar", "نحرص في ورشتنا على تقديم أثاث ملائم لحاجات الحرفاء.\n\nونلتزم بتحسين جودة العمل ومتابعة طلبات الحرفاء."],
      ["conclusion", "ar", "نحرص في ورشتنا على تقديم أثاث ملائم لحاجات الحرفاء.\n\nونلتزم بمتابعة الأعمال وتحسين جودة الخدمة."],
    ["editorAdvice", "fr", "L’offre répond à une demande locale.\n\nLa cohérence technique doit être confirmée.\n\nLe financement paraît justifié, sous réserve de confirmer la demande."],
    ["editorAdvice", "ar", "يتلاءم نشاط الورشة مع خبرة الباعثة.\n\nتحتاج فرضيات المبيعات إلى التثبت.\n\nيوصى بالتمويل شريطة تأكيد الطلب ومراجعة الفرضيات"],
  ]) {
    const { request } = prepareDraft(champ, "proposer", "", demoData, lang, lang);
    assert.equal(readDraft(proposal(text, ["description"]), request).texte, text);
  }
});

test("Requête : les faits restent ciblés et dédoublonnés, sans identifiants à produire", () => {
  const dossier = { ...atelier, promoterName: "PERSONNE FICTIVE", promoterAddress: "Adresse personnelle", promoterCin: "57012489", chartImages: { breakEven: "Image non pertinente" }, productsDescription: atelier.projectDescription, conclusion: "Conclusion antérieure" };
  const conclusion = requestFor("conclusion", dossier);
  const advice = requestFor("editorAdvice", dossier);
  const compact = JSON.parse(makePrompt(advice).prompt);
  assert.ok(compact.faits.some(([source, value]) => source === "Couverture minimale du service de la dette" && value === "Année 1 · 3,589 fois"));
  assert.equal(compact.mode, "proposer");
  assert.equal(conclusion.faits.filter(fact => fact.valeur === dossier.projectDescription).length, 1);
  assert.doesNotMatch(makePrompt(advice).prompt, /PERSONNE FICTIVE|57012489|Image non pertinente|Conclusion antérieure|Score de banquabilité/);
  assert.equal(requestFor("editorAdvice", initialData), undefined);
  assert.ok(draftSettings(requestFor("marketingP2_price")).maxTokens < draftSettings(conclusion).maxTokens);
  assert.ok(draftSettings(conclusion).maxTokens < draftSettings(advice).maxTokens);
});

test("Gemini : une enveloppe sans références ou avec un identifiant inconnu ne masque pas le texte", () => {
  const { request } = prepareDraft("projectDescription", "proposer", "", { projectLocation: "Sfax", products: [{ name: "Mobilier" }] });
  const texte = "L’atelier fabrique du mobilier à Sfax.";
  for (const raw of [texte, JSON.stringify({ texte }), proposal(texte, ["projet"])]) {
    const result = readDraft(raw, request);
    assert.equal(result.texte, texte);
    assert.equal("faitsUtilises" in result, false);
  }
  assert.equal(readDraft("Quel matériau est utilisé ?", request).statut, "a_completer");
  assert.deepEqual(readDraft(JSON.stringify({ statut: "conflit", texte, question: "Quel matériau est utilisé ?" }), request), {
    statut: "a_completer", texte: "", question: "Quel matériau est utilisé ?",
  });
  assert.throws(() => readDraft(proposal(texte + " L’atelier possède 600 machines.", ["projet"]), request), /Un chiffre/);
});

test("Fonds de roulement : seules les hypothèses explicites, y compris zéro, sont transmises", () => {
  const base = { projectDescription: "Atelier de tissage", workingCapital: 3000, workingCapitalConfirmed: true };
  const getFacts = extra => prepareDraft("workingCapitalJustification", "proposer", "", { ...base, ...extra }).request.faits;
  assert.deepEqual(getFacts({}), getFacts({ workingCapitalStock: null, workingCapitalReceivables: "", workingCapitalPayables: undefined }));
  assert.equal(getFacts({}).some(fact => ["stock", "receivables", "payables", "cycle"].includes(fact.id)), false);
  const partial = getFacts({ workingCapitalStock: 0 });
  assert.deepEqual(partial.filter(fact => ["stock", "receivables", "payables", "cycle"].includes(fact.id)).map(fact => [fact.id, fact.valeur]), [["stock", "0 TND"]]);
  const full = getFacts({ workingCapitalStock: 1000, workingCapitalReceivables: 2000, workingCapitalPayables: 0 });
  assert.ok(full.some(fact => fact.id === "cycle" && fact.valeur === "3 000 TND"));
});
