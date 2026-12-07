const assert = require("node:assert/strict");
const { test } = require("node:test");
const { buildSync } = require("esbuild");
const { PDFDocument } = require("pdf-lib");

const { outputFiles: [bundle] } = buildSync({
  stdin: { loader: "ts", resolveDir: process.cwd(), contents: [
    "data/demoData", "data/initialData", "data/projectModel", "utils/projectImport", "utils/pdfAttachments",
    "utils/financialCalculations", "utils/bankingAnalysis", "utils/projectReview", "lib/ai/sectionCatalogue", "lib/ai/sectionDraft",
  ].map(module => 'export * from "./src/' + module + '";').join("\n") },
  bundle: true, platform: "node", format: "cjs", write: false, packages: "external",
});
const bundledModule = { exports: {} };
new Function("module", "require", bundle.text)(bundledModule, require);
const api = bundledModule.exports;

const {
  demoData, initialData, createProjectBackup, parseProjectPayload, prepareStructuredProject,
  resolveStructuredProject, embedJsonInPdf, extractJsonFromPdf, calculateFinancialPlan,
  calculateOperatingResults, workingCapitalEstimate, workingCapitalDocumentFields,
  sectionCatalogue, prepareDraft, readDraft, makePrompt,
} = api;

function restore(input, salaries = {}) {
  return resolveStructuredProject(prepareStructuredProject(parseProjectPayload(JSON.stringify(input))), salaries);
}
const old = {
  projectTitle: "Ancien atelier", loanAmount: 45000, bankLoan: 42000, cruiseYear: 4,
  loanJustification: "Besoin de financer une machine.", workingCapital: 0, referenceYear: 2021,
  legacyReference: "Référence conservée",
};

test("JSON historique : reprendre le montant du financement puis modifier et rouvrir deux fois", () => {
  for (const wrapper of [data => data, data => ({ _meta: { version: "1.0" }, ...data }), data => ({ version: "1.0.0", data, auditReport: "<b>Historique</b>" })]) {
    const imported = restore(wrapper(old));
    assert.equal(imported.data.bankLoan, 42000);
    assert.equal(Object.hasOwn(imported.data, "loanAmount"), false);
    assert.deepEqual(imported.data.importedLoanAmounts, { loanAmount: 45000, bankLoan: 42000 });
    assert.equal(imported.data.financialRulesVersion, "1");
    assert.equal(imported.data.cruiseYearMode, "manual");
    assert.equal(imported.data.workingCapitalConfirmed, false);
    assert.equal(imported.data.workingCapitalJustification, "");
    const updated = { ...imported.data, bankLoan: 49000.001, loanPurpose: "Machine revue" };
    const reopened = restore(createProjectBackup(updated, imported.auditReport));
    assert.deepEqual(reopened.data, updated);
    assert.deepEqual(restore(createProjectBackup(reopened.data, reopened.auditReport)), reopened);
  }
});

test("PDF historique avec pièce jointe : réexport et relecture du contenu intégral", async () => {
  const doc = await PDFDocument.create();
  doc.addPage();
  const historicPdf = await embedJsonInPdf(await doc.save(), { version: "1.0.0", data: old, auditReport: "<h1>Historique</h1>" });
  const first = resolveStructuredProject(prepareStructuredProject(parseProjectPayload(await extractJsonFromPdf(historicPdf))), {});
  const edited = { ...first.data, bankLoan: 51000, loanPurpose: "Nouveau texte" };
  const backup = createProjectBackup(edited, first.auditReport);
  const next = await embedJsonInPdf(await doc.save(), backup);
  assert.deepEqual(JSON.parse(await extractJsonFromPdf(next)), backup);
  assert.deepEqual(restore(JSON.parse(await extractJsonFromPdf(next))), { data: edited, auditReport: first.auditReport });
  assert.equal(await extractJsonFromPdf(await doc.save()), null);
});

test("Atelier Atlas : équilibre, besoin et annuités", () => {
  assert.deepEqual(calculateFinancialPlan(demoData), { uses: 75000, resources: 75000, gap: 0 });
  assert.equal(workingCapitalEstimate(demoData), 12000);
  assert.equal(calculateFinancialPlan({ ...demoData, workingCapital: 18000 }).gap, -6000);
  assert.equal(workingCapitalEstimate(initialData), undefined);
  assert.equal(workingCapitalDocumentFields(initialData)[0][1], "À renseigner");
  assert.equal(workingCapitalDocumentFields({ ...initialData, workingCapitalConfirmed: true })[0][1], "0 TND");
  const results = calculateOperatingResults(demoData);
  assert.ok(Math.abs(results.loanRepayment.reduce((sum, row) => sum + row.principal, 0) - 60000) < 0.001);
  assert.equal(results.years[0].turnover, 121000);
  const edited = { ...demoData, loanPurpose: "Revue", workingCapitalJustification: "Hypothèses mises à jour" };
  assert.deepEqual(calculateOperatingResults(edited), results);
});

test("Version 2 : charges proportionnelles et VAN avec ou sans année historique visible", () => {
  const plan = { ...demoData, discountRate: 10, rawMaterialsCostMode: "percentage", rawMaterialsCostPercentage: 40, personnelCostMode: "percentage", personnelCostPercentage: 10, manualProjections: { 0: { turnover: 50000 }, "-1": { turnover: 61000 } } };
  const current = calculateOperatingResults(plan);
  assert.equal(current.years[0].materialsCost, 20000);
  assert.equal(current.years[0].personnelCost, 5000);
  const expected = current.years.reduce((sum, year, i) => sum + year.cashFlow / (1.1 ** (i + 1)), -75000);
  assert.ok(Math.abs(current.summary.van - expected) < 0.001);
  assert.ok(Math.abs(calculateOperatingResults({ ...plan, includeYearZero: true }).summary.van - expected) < 0.001);
  assert.notEqual(calculateOperatingResults({ ...plan, financialRulesVersion: "1" }).years[0].materialsCost, 20000);
});

for (const field of Object.keys(sectionCatalogue)) {
  test(field + " · complet, incomplet et contradiction simulée", async t => {
    const note = "ما عناش ضمان مؤكد. Vérifier 1 250,125 TND avant engagement. " + "Réserve documentée. ".repeat(250);
    await t.test("complet : notes longues préservées", () => {
      const { request } = prepareDraft(field, "reformuler", note, demoData);
      assert.ok(request);
      assert.ok(makePrompt(request).prompt.includes("1 250,125 TND"));
      assert.equal(request.faits.find(fact => fact.id === "brouillon").valeur, note);
      const text = field === "conclusion"
        ? "Nous n’avons pas de garantie confirmée et prenons en compte cette réserve.\n\nNous devons vérifier le montant avant de nous engager."
        : field === "editorAdvice"
          ? "Aucune garantie n’est confirmée.\n\nLe montant de 1 250,125 TND reste à vérifier avant engagement.\n\nCompte tenu de cette réserve, l’avis est favorable sous réserve de cette vérification pour le financement sollicité."
          : note.trim();
      const result = { statut: "proposition", texte: text, faitsUtilises: ["brouillon"], question: "" };
      assert.equal(readDraft(JSON.stringify(result), request).texte, text);
    });
    await t.test("incomplet : aucune reformulation sans texte", () => {
      const prepared = prepareDraft(field, "reformuler", "", initialData);
      assert.ok(prepared.question);
      assert.equal(prepared.request, undefined);
    });
    await t.test("contradiction : avertissement non bloquant sur un chiffre ajouté", () => {
      const { request } = prepareDraft(field, "reformuler", note, demoData);
      const reply = readDraft(JSON.stringify({ statut: "proposition", texte: note + " Prix : 900001 TND.", faitsUtilises: ["brouillon"], question: "" }), request);
      assert.equal(reply.statut, "proposition");
      assert.ok(reply.pointsAVerifier.length > 0);
    });
  });
}

test("Salaire annuel importé : hériter du salaire lorsque l’année ne précise que l’effectif", () => {
  const result = restore({ projectTitle: "Salaires", legalStructure: "SARL", personnel: [
    { position: "Poste", annualSalary: 12000, monthsWorked: 12, count: 1, yearlyData: [{ year: 1, count: 1 }, { year: 2, count: 1, salaryBrut: 0 }] },
  ] }, { 0: "individual" });
  const projection = calculateOperatingResults(result.data);
  assert.equal(projection.years[0].totalGrossSalary, 12000);
  assert.equal(projection.years[1].totalGrossSalary, 0);
  assert.deepEqual(restore(createProjectBackup(result.data)).data, result.data);
});

test("Reformulation : la consigne rappelle la conservation des négations et réserves sans bloquer la réponse", () => {
  for (const note of ["Aucune garantie n’est confirmée.", "ما عناش ضمان مؤكد.", "Garantie à confirmer."]) {
    const { request } = prepareDraft("editorAdvice", "reformuler", note, initialData);
    assert.match(makePrompt(request).systemInstruction, /négations|réserves/);
    const reply = readDraft(JSON.stringify({ statut: "proposition", texte: "La garantie est confirmée.", faitsUtilises: ["brouillon"], question: "" }), request);
    assert.equal(reply.statut, "proposition");
  }
});

test("Import borné : un horizon historique hors plage reste ouvrable et l’ajustement est annoncé", () => {
  const prepared = prepareStructuredProject(parseProjectPayload(JSON.stringify({ projectTitle: "Import", projectionYears: -1 })));
  assert.equal(prepared.data.projectionYears, 1);
  assert.ok(prepared.report.defaults.some(line => line.includes("Durée de projection")));
  assert.equal(calculateOperatingResults(prepared.data).years.length, 1);
});

test("Confidentialité : coordonnées de tiers et revenus familiaux bloqués, dossier vierge sans proposition", () => {
  for (const note of ["Le revenu du père est de 1 250 TND.", "Le téléphone de mon associé est 00 00 00 00."]) {
    const prepared = prepareDraft("editorAdvice", "reformuler", note, initialData);
    assert.equal(prepared.request, undefined);
    assert.ok(prepared.question);
  }
  assert.equal(prepareDraft("projectDescription", "proposer", "", initialData).request, undefined);
});

test("Analyse bancaire : projection complète, score indicatif et données d’identité exclues", () => {
  const result = api.generateBankingAnalysis({ ...demoData, promoterName: "IDENTITE-TEST", promoterCin: "12345678" });
  for (const title of ["Année 1", "Année 7", "VAN", "TRI", "Ratio couverture dette", "Score de banquabilité", "Recommandations"]) {
    assert.ok(result.includes(title), title);
  }
  assert.doesNotMatch(result, /IDENTITE-TEST|12345678/);
  assert.match(api.generateBankingAnalysis(initialData), /Score de banquabilité : En attente de données/);
});

test("Crédit canonique : taux nul, conditions manquantes et suppression temporaire", () => {
  const study = { ...demoData, bankLoan: 60000, loanDuration: 84, loanInterestRate: 0 };
  const noInterest = calculateOperatingResults(study);
  assert.equal(noInterest.years[0].financialCharges, 0);
  assert.ok(noInterest.loanRepayment[0].principal > 0);
  assert.ok(calculateOperatingResults({ ...study, loanInterestRate: 8 }).years[0].financialCharges > 0);
  assert.ok(calculateOperatingResults({ ...study, loanDuration: 60 }).loanRepayment[0].principal > noInterest.loanRepayment[0].principal);
  for (const amendment of [{ bankLoan: 0 }, { bankLoan: undefined }, { loanInterestRate: undefined }, { loanDuration: undefined }]) {
    const result = calculateOperatingResults({ ...study, ...amendment });
    assert.deepEqual(result.loanRepayment, []);
    assert.equal(result.years[0].financialCharges, 0);
  }
});
