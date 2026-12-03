const assert = require("node:assert/strict");
const { test } = require("node:test");
const { buildSync } = require("esbuild");

const { outputFiles: [bundle] } = buildSync({
  stdin: {
    loader: "ts", resolveDir: process.cwd(),
    contents: 'export * from "./src/lib/ai/sectionDraft"; export * from "./src/lib/ai/sectionCatalogue";',
  },
  bundle: true, platform: "node", format: "cjs", write: false,
});
const compiled = { exports: {} };
new Function("module", "require", bundle.text)(compiled, require);
const { sectionCatalogue, prepareDraft, readDraft, makePrompt } = compiled.exports;
const proposal = (texte, faitsUtilises = ["brouillon"]) =>
  JSON.stringify({ statut: "proposition", texte, faitsUtilises, question: "" });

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
  workingCapitalJustification: {
    project: workingCapital, cite: ["fund", "stock", "receivables", "payables", "cycle"],
    good: "Stock : 8 000 TND. Créances clients : 6 000 TND. Dettes fournisseurs : 2 000 TND. Le besoin calculé et le fonds de roulement correspondent à 12 000 TND.",
    missing: { ...workingCapital, workingCapitalConfirmed: false }, conflict: "Le stock représente 6 000 TND et les créances clients 8 000 TND.",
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
  marketingP1_product: {
    project: { productsDescription: "Chaise empilable", hasProjectAdvantages: true, projectAdvantages: "Rangement compact" },
    cite: ["offer", "advantages"], good: "La chaise empilable réduit l’espace de rangement.",
    missing: { hasProjectAdvantages: false, projectAdvantages: "Brevets à déposer" }, conflict: "La chaise empilable a été certifiée par un laboratoire.",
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
  marketingP6_process: {
    project: { salesBreakdown: "Le règlement se fait au retrait", marketingP3_place: "Les commandes sont retirées à l’atelier" },
    cite: ["sales", "distribution"], good: "Le client récupère sa commande à l’atelier et règle au retrait.",
    missing: { products: [{ name: "Porte-manteau" }] }, conflict: "Les commandes sont systématiquement traitées dans les 24 heures.",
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
    cite: ["brouillon", "products", "channel"], good: "La commande directe d’un bureau donne lieu à un acompte de la moitié du montant.",
    missing: { turnover: 75000 }, conflict: "Les bureaux sont encaissés sous 30 jours.",
  },
  purchasingBreakdown: {
    project: { rawMaterials: [{ name: "Panneaux" }], suppliers: "Règlement à 30 jours chez le fournisseur de panneaux." },
    cite: ["materials", "suppliers"], good: "Les panneaux sont payés à 30 jours.",
    missing: { loanPurpose: "Achat initial" }, conflict: "Les panneaux sont réglés sous 60 jours.",
  },
  suppliers: {
    project: { rawMaterials: [{ name: "Bois" }], purchasingBreakdown: "Un contrat pour le bois est envisagé." },
    cite: ["materials", "purchases"], good: "Un contrat d’approvisionnement en bois est envisagé.",
    missing: { suppliers: "Cette rubrique doit être complétée" }, conflict: "Le contrat de fourniture de bois a été signé.",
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
  conclusion: {
    project: { projectDescription: "Fabrication de meubles", loanPurpose: "Acheter des machines", weaknesses: "Dépendance à la location" },
    cite: ["description", "purpose", "weaknesses"], good: "Le projet fabrique des meubles. Il prévoit d’acheter des machines et dépend de la location du local.",
    missing: { promoterName: "Identité fictive" }, conflict: "Le crédit destiné à l’atelier a été approuvé par la BTS.",
  },
  editorAdvice: {
    project: { weaknesses: "Un devis reste à obtenir pour le matériel" },
    cite: ["weaknesses"], good: "Le rédacteur recommande de vérifier le devis du matériel.",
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
  assert.equal(readDraft(proposal("Aucune garantie n’est confirmée. Un recrutement est envisagé."), request).statut, "proposition");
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

test("I01 : un zéro de crédit divergent reste un conflit avant l’envoi", () => {
  const { request, question } = prepareDraft("loanPurpose", "proposer", "", { ...credit, bankLoan: 0 });
  assert.equal(request, undefined);
  assert.match(question, /diffèrent/);
});
