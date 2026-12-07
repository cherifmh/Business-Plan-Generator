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

test("La réponse tronquée avec contenu vide n'entraîne pas de relance automatique ; un JSON encadré reste lisible", async () => {
  const { request } = prepareDraft("projectDescription", "reformuler", "L’atelier fabrique du mobilier.", {});
  let calls = 0;
  await assert.rejects(requestDraft(request, async () => {
    calls++;
    throw new AIError("truncated");
  }), error => error.code === "truncated");
  assert.equal(calls, 1);

  const texte = "L’atelier est spécialisé dans la fabrication de mobilier.";
  const result = await requestDraft(request, async () => `\uFEFF<think>Format.</think>\n\`\`\`json\n${proposal(texte)}\n\`\`\``);
  assert.equal(result.texte, texte);
});

test("Un JSON corrompu sans texte reste rejeté, mais un texte exploitable dans un JSON tronqué est récupéré", async () => {
  const { request } = prepareDraft("projectDescription", "reformuler", "L’atelier fabrique du mobilier.", {});
  const budget = [];
  await assert.rejects(requestDraft(request, async (_prompt, options) => {
    budget.push(options.maxTokens);
    return '{"statut":"proposition","texte":"';
  }), error => error.code === "format");
  assert.deepEqual(budget, [1024]);

  const recovered = await requestDraft(request, async () => '{"statut":"proposition","texte":"L’atelier produit du mobilier sur mesure.');
  assert.equal(recovered.statut, "proposition");
  assert.equal(recovered.texte, "L’atelier produit du mobilier sur mesure.");
});

test("Le texte libre est accepté en un appel sans rejet bloquant", async () => {
  const { request } = prepareDraft("projectDescription", "proposer", "", { projectLocation: "Sfax", products: [{ name: "Mobilier" }] });
  let calls = 0;
  const result = await requestDraft(request, async () => {
    calls++;
    return "Une proposition en texte libre.";
  });
  assert.equal(result.texte, "Une proposition en texte libre.");
  assert.equal(calls, 1);

  const withExtraNumber = readDraft("L’atelier produit 400 meubles à Sfax.", request);
  assert.equal(withExtraNumber.statut, "proposition");
  assert.ok(withExtraNumber.pointsAVerifier.some(point => /diffèrent des données/.test(point)));
});

test("Critères d'acceptation : paragraphes libres, nombres en conclusion, nombres en lettres, arabe et troncature exploitable", async () => {
  // 1. Texte pertinent ne respectant pas le nombre de paragraphes ni la règle sans liste
  const { request: conclReq } = prepareDraft("conclusion", "proposer", "", { projectDescription: "Atelier de menuiserie" });
  const oneParagraph = readDraft("Nous fabriquons du mobilier à Sfax.\n- Qualité\n- Proximité", conclReq);
  assert.equal(oneParagraph.statut, "proposition");
  assert.match(oneParagraph.texte, /Sfax/);

  // 2. Conclusion contenant des chiffres -> affichée avec avertissement non bloquant
  const conclWithNumbers = readDraft("Nous visons 50 artisans avec un apport de 15 000 TND.", conclReq);
  assert.equal(conclWithNumbers.statut, "proposition");
  assert.ok(conclWithNumbers.pointsAVerifier.some(point => /chiffres ou ratios/.test(point)));

  // 3. Réponse contenant des expressions numériques en lettres -> affichée sans blocage
  const { request: marketReq } = prepareDraft("marketStudy", "reformuler", "Des artisans utilisent des pièces locales.", {});
  const inWords = readDraft("Quinze artisans utilisent trois types de pièces locales pour mille clients.", marketReq);
  assert.equal(inWords.statut, "proposition");
  assert.match(inWords.texte, /Quinze artisans/);

  // 4. Réponse en arabe avec chiffres arabes orientaux ou occidentaux -> affichée sans blocage
  const { request: purchReq } = prepareDraft("purchasingBreakdown", "reformuler", "تكلفة المواد ١٬٢٥٠٫١٢٥ دينار.", {}, "ar", "ar");
  const arWestern = readDraft("تبلغ تكلفة المواد 1 250,125 دينار.", purchReq);
  assert.equal(arWestern.statut, "proposition");
  assert.ok(arWestern.pointsAVerifier.some(point => /Rapprochez les chiffres/.test(point)));
  const arEastern = readDraft("تبلغ تكلفة المواد ١٬٢٥٠٫١٢٥ دينار.", purchReq);
  assert.equal(arEastern.statut, "proposition");
  assert.ok(arEastern.pointsAVerifier.some(point => /Rapprochez les chiffres/.test(point)));

  // 5. Réponse légèrement tronquée mais exploitable -> affichée avec avertissement discret non bloquant
  const truncated = await requestDraft(
    marketReq,
    async () => "La demande locale reste orientée vers le sur-mesure et nécessite des devis",
    () => true,
  );
  assert.equal(truncated.statut, "proposition");
  assert.equal(truncated.truncated, true);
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

const credit = {
  loanAmount: 60000, bankLoan: 60000, loanForEquipment: 48000, loanForWorkingCapital: 12000,
  creditRationale: "Le crédit complète l’apport de 15 000 TND.",
};
const workingCapital = {
  workingCapital: 12000, workingCapitalConfirmed: true, workingCapitalStock: 8000,
  workingCapitalReceivables: 6000, workingCapitalPayables: 2000,
};

const fixtures = {
  projectDescription: {
    project: { projectTitle: "Atelier fictif", projectLocation: "La Manouba", products: [{ name: "Mobilier sur mesure" }] },
    cite: ["place", "products"], good: "L’atelier fabrique du mobilier sur mesure à La Manouba.",
    missing: { promoterName: "Exemple fictif" },
  },
  loanPurpose: {
    project: credit, cite: ["loan", "equipmentAllocation", "fundAllocation", "reason"],
    good: "Crédit demandé : 60 000 TND. Équipements : 48 000 TND et fonds de roulement : 12 000 TND. L’apport de 15 000 TND couvre le solde des machines.",
    missing: { loanAmount: 60000 },
  },
  creditRationale: {
    project: { ...credit, loanDuration: 84, loanInterestRate: 8, loanPurpose: "Acheter des machines" },
    cite: ["loan", "term", "rate", "purpose"],
    good: "Le crédit de 60 000 TND sur 84 mois à 8 % permet d’acheter des machines.",
    missing: { bankLoan: 0 },
  },
  workingCapitalJustification: {
    project: workingCapital, cite: ["fund", "stock", "receivables", "payables", "cycle"],
    good: "Stock : 8 000 TND. Créances clients : 6 000 TND. Dettes fournisseurs : 2 000 TND. Le besoin calculé et le fonds de roulement correspondent à 12 000 TND.",
    missing: {},
  },
  productsDescription: {
    project: { products: [{ name: "Porte-carte en cuir" }], customerType: ["B2C"] },
    cite: ["products"], good: "L’offre comprend un porte-carte en cuir.",
    missing: { projectTitle: "Maroquinerie" },
  },
  manufacturingProcess: {
    project: { rawMaterials: [{ name: "tissu" }], equipments: [{ name: "machine à coudre" }] },
    cite: ["materials", "equipment"], good: "Le tissu est assemblé à la machine à coudre.",
    missing: { rawMaterials: [{ name: "" }], equipments: [{ name: "" }] },
  },
  targetAudience: {
    project: { projectLocation: "Sfax", customerType: ["B2B"], productsDescription: "Pièces de rechange pour ateliers" },
    cite: ["audience", "place", "offer"], good: "Les pièces de rechange visent des ateliers de Sfax.",
    missing: { projectDescription: "Vente de fournitures" },
  },
  marketStudy: {
    project: { projectLocation: "Ariana", targetAudience: "Artisans" }, note: "Un entretien du 3 juin mentionne une demande de pièces.",
    cite: ["brouillon"], good: "La demande de pièces a été évoquée lors d’un entretien du 3 juin.",
    missing: { targetAudience: "Artisans", projectLocation: "Ariana" },
  },
  marketingP2_price: {
    project: { products: [{ name: "Crochet", priceUnit: 12.125 }, { name: "Poignée", priceUnit: 4 }] },
    cite: ["prices"], good: "Le crochet coûte 12,125 TND par unité, la poignée 4 TND/unité.",
    missing: { products: [{ name: "Crochet", priceUnit: 0 }] },
  },
  marketingP3_place: {
    project: { salesChannel: "Commande et retrait à l’atelier", projectLocation: "Nabeul" },
    cite: ["channel", "place"], good: "Les clients commandent et retirent leur achat à l’atelier de Nabeul.",
    missing: { projectTitle: "Atelier", promoterAddress: "Adresse privée" },
  },
  marketingP4_promotion: {
    project: { targetAudience: "Commerçants de proximité" }, note: "Une démonstration aux commerçants est envisagée en septembre.",
    cite: ["target", "brouillon"], good: "Une démonstration destinée aux commerçants de proximité est envisagée pour septembre.",
    missing: { targetAudience: "Commerçants de proximité" },
  },
  marketingP5_people: {
    project: { personnel: [{ position: "Technicien de maintenance" }] },
    cite: ["roles"], good: "Le poste prévu concerne la maintenance.",
    missing: { personnel: [{ position: "" }] },
  },
  marketingP7_physicalEvidence: {
    project: { locationDescription: "Un espace d’exposition est prévu", projectExploitationMode: "location" },
    cite: ["location"], good: "Un espace d’exposition est prévu pour présenter l’offre.",
    missing: { projectLocation: "Quartier fictif" },
  },
  locationDescription: {
    project: { projectLocation: "Bizerte", projectAreaSize: 85, projectExploitationMode: "location", projectRentCost: 450 },
    cite: ["place", "area", "rent"], good: "Le local de 85 m² à Bizerte est loué à 450 TND/mois.",
    missing: { promoterAddress: "Adresse privée" },
  },
  salesBreakdown: {
    project: { products: [{ name: "Bureau" }], salesChannel: "Commande directe" }, note: "Les clients règlent la moitié par acompte.",
    cite: ["brouillon"], good: "Les clients règlent la moitié par acompte.",
    missing: { turnover: 75000 },
  },
  purchasingBreakdown: {
    project: { rawMaterials: [{ name: "Panneaux" }] }, note: "Règlement à 30 jours chez le fournisseur de panneaux.",
    cite: ["materials", "brouillon"], good: "Les panneaux sont payés à 30 jours.",
    missing: { loanPurpose: "Achat initial" },
  },
  strengths: {
    project: { hasProjectAdvantages: true, projectAdvantages: "Emballage réutilisable" },
    cite: ["advantages"], good: "L’emballage réutilisable facilite le retour des contenants.",
    missing: { hasProjectAdvantages: false, projectAdvantages: "À confirmer" },
  },
  weaknesses: {
    project: { manufacturingProcess: "La découpe dépend d’une seule machine." },
    cite: ["process"], good: "Le projet dépend d’une seule machine pour la découpe.",
    missing: { opportunities: "Demande saisonnière" },
  },
  opportunities: {
    project: { marketStudy: "Débouché envisagé auprès des coopératives", targetAudience: "Coopératives" },
    cite: ["study", "target"], good: "Le projet pourrait trouver un débouché auprès des coopératives.",
    missing: { productsDescription: "Fabrication de contenants" },
  },
  threats: {
    project: { purchasingBreakdown: "Certains achats sont importés" }, note: "Les délais douaniers constituent une hypothèse de risque.",
    cite: ["purchases", "brouillon"], good: "Une hypothèse de risque concerne les délais douaniers pour les achats importés.",
    missing: { strengths: "Atelier disponible" },
  },
  premisesNeeds: {
    project: { studyModel: "bts_simplified", simplified: { premisesNeeds: "Un éclairage de travail au-dessus des postes" } },
    cite: ["neededPremises"], good: "Un éclairage de travail est prévu au-dessus des postes.",
    missing: {},
  },
  extensionDescription: {
    project: { studyModel: "bts_simplified", simplified: { extensionDescription: "Ajout d’un poste de couture à l’activité existante" } },
    cite: ["extensionPlans"], good: "L’extension prévoit un poste de couture supplémentaire.",
    missing: {},
  },
  conclusion: {
    project: { projectDescription: "Fabrication de meubles", loanAmount: 60000, bankLoan: 60000, loanPurpose: "Acheter des machines", weaknesses: "Dépendance à la location" },
    cite: ["description", "purpose", "weaknesses"], good: "Nous lançons notre activité de fabrication de meubles avec l’appui du financement sollicité pour équiper notre atelier.\n\nNous tenons compte de notre dépendance au local loué dans la préparation du démarrage.",
    missing: { promoterName: "Identité fictive" },
  },
  editorAdvice: {
    project: { weaknesses: "Un devis reste à obtenir pour le matériel" },
    cite: ["weaknesses", "incompleteProjection"], good: "Le matériel envisagé reste à documenter par un devis.\n\nLa visibilité sur l’investissement et les prévisions demeure insuffisante.\n\nEn l’état, l’avis sur la faisabilité est réservé.",
    missing: { promoterPhone: "00000000" },
  },
};

assert.deepEqual(Object.keys(fixtures).sort(), Object.keys(sectionCatalogue).sort());

for (const [field, scenario] of Object.entries(fixtures)) {
  const fullRequest = () => prepareDraft(field, "proposer", scenario.note || "", scenario.project).request ??
    prepareDraft(field, "reformuler", scenario.note || "", scenario.project).request;
  test(field + " : les faits du dossier préparent la requête et la réponse est affichée", () => {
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
}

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
const requestFor = (field, project = atelier) => prepareDraft(field, "proposer", "", project).request;
const finance = (request, id) => request.faits.find(fact => fact.id === id)?.valeur;

test("Avis : avertissements non bloquants sur chiffres divergents ou mention bancaire", () => {
  const request = requestFor("editorAdvice");
  assert.equal(finance(request, "fundingGap"), "Montage initial · 0 TND");
  const reply = readDraft("La rentabilité paraît encourageante avec 99 999 TND. La banque a approuvé le financement.", request);
  assert.equal(reply.statut, "proposition");
  assert.ok(reply.pointsAVerifier.some(point => /chiffres proposés/.test(point)));
  assert.ok(reply.pointsAVerifier.some(point => /décision bancaire/.test(point)));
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
  assert.ok(draftSettings({ ...advice, langue: "ar" }).maxTokens > draftSettings(advice).maxTokens);
});

test("Gemini : une enveloppe sans références ou une question directe reste lisible", () => {
  const { request } = prepareDraft("projectDescription", "proposer", "", { projectLocation: "Sfax", products: [{ name: "Mobilier" }] });
  const texte = "L’atelier fabrique du mobilier à Sfax.";
  for (const raw of [texte, JSON.stringify({ texte }), proposal(texte, ["projet"])]) {
    const result = readDraft(raw, request);
    assert.equal(result.texte, texte);
    assert.equal("faitsUtilises" in result, false);
  }
  assert.equal(readDraft("Quel matériau est utilisé ?", request).statut, "a_completer");
  assert.deepEqual(readDraft(JSON.stringify({ statut: "conflit", texte: "", question: "Quel matériau est utilisé ?" }), request), {
    statut: "a_completer", texte: "", question: "Quel matériau est utilisé ?",
  });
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
