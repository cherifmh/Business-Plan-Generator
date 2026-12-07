const assert = require("node:assert/strict");
const { test } = require("node:test");
const { buildSync } = require("esbuild");
const { PDFDocument } = require("pdf-lib");

const modules = [
  "data/demoData", "data/initialData", "data/projectModel", "data/projectSteps", "utils/financialCalculations",
  "utils/simplifiedStudy", "utils/simplifiedDocument", "utils/pdfAttachments", "utils/projectImport", "utils/pdfRecovery",
  "lib/ai/sectionDraft",
];
const { outputFiles: [bundle] } = buildSync({
  stdin: { loader: "ts", resolveDir: process.cwd(), contents: modules.map(name => `export * from "./src/${name}";`).join("\n") },
  bundle: true, platform: "node", format: "cjs", write: false, packages: "external",
  define: { "import.meta.env": "{}" },
});
const bundled = { exports: {} };
new Function("module", "require", bundle.text)(bundled, require);
const {
  calculateOperatingResults, createDemoProject, createProjectBackup, detailedCreditOutsideModel,
  detectPdfStudyModel, embedJsonInPdf, emptyStudy, extractJsonFromPdf, hasValidSimplifiedConclusion, makePrompt, parseProjectPayload,
  prepareDraft, prepareStructuredProject, readDraft, resolveStructuredProject, simplifiedDocument,
  simplifiedInvestments, simplifiedOperatingAccount, simplifiedThresholdWarnings, stepsForModel,
} = bundled.exports;
const model = "bts_simplified";
const restore = input => resolveStructuredProject(prepareStructuredProject(parseProjectPayload(input)), {});
const rows = data => Object.fromEntries(simplifiedOperatingAccount(data).filter(row => row.label !== "unallocated").map(row => [row.label, row]));
const round = value => Math.round(value * 1000) / 1000;

test("Seuil au millime sur le coût et le crédit, indépendamment", () => {
  for (const [cost, outside] of [[29999.999, false], [30000, true], [30000.001, true]]) {
    assert.equal(simplifiedThresholdWarnings(cost, 0).costOutside, outside);
    assert.equal(detailedCreditOutsideModel(cost), cost !== 30000.001);
  }
  assert.equal(simplifiedThresholdWarnings(29999.999, 30000.001).differentSides, true);
  assert.equal(simplifiedThresholdWarnings(30000.001, 29999.999).differentSides, true);
  assert.equal(simplifiedThresholdWarnings(30000.001, 30000).differentSides, false);
  assert.equal(stepsForModel(model).length, 9);
  assert.equal(stepsForModel(undefined).length, 10);
});

test("Atelier Mosaïque : rapprochement indépendant produits, charges, trésorerie et moyennes", () => {
  const project = createDemoProject("fr", model);
  const account = rows(project);
  const sales = 1200 * 30;
  const annualMaterials = sales * 0.2;
  const amortization = 2 * 4000 / 5;
  const profitBeforeTax = sales - annualMaterials - 1200 - 6000 - 120 - amortization;
  const taxes = profitBeforeTax * 0.2 + sales * 0.002;
  const net = profitBeforeTax - taxes;
  for (const [key, annual] of Object.entries({
    turnover: 36000, otherIncome: 0, totalIncome: sales, consumables: 8520, external: 6000,
    depreciation: 1600, taxes, totalCosts: 20168, result: net, staff: 0, loanInterest: 0,
  })) {
    assert.equal(round(account[key].annual), round(annual), key);
    assert.equal(round(account[key].monthly), round(annual / 12), key);
  }
  assert.equal(account.materials.annual, undefined);
  assert.equal(account.netSalaries.annual, undefined);
  assert.equal(account.fuel.annual, 0);
  assert.equal(account.insurance.annual, undefined);
  const schedule = calculateOperatingResults(project);
  assert.equal(round(schedule.years[0].cashFlow), 17432);
  assert.equal(round(schedule.loanRepayment[0].principal), 3000);
  assert.equal(round(schedule.loanRepayment[0].interest), 0);
  const arabic = createDemoProject("ar", model);
  assert.deepEqual(rows(arabic), account);
});

test("Extension, année de pré-exploitation, personnel actif trois mois et dette sur un mois", () => {
  const project = {
    ...emptyStudy(model), legalStructure: "SUARL", projectNature: "extension", includeYearZero: true,
    bankLoan: 100, loanAmount: 100, loanDuration: 1, loanInterestRate: 12,
    products: [{ name: "Service", priceUnit: 100, quantityAnnual: 2 }],
    personnel: [{ position: "Renfort", count: 1, monthsWorked: 3, salaryBrut: 200 }],
    socialChargesRate: 10, tfpRate: 2, foprolosRate: 1,
    rawMaterials: [{ name: "Tissu", quantityAnnual: 2, costUnit: 30 }],
    simplified: { annual: { otherIncome: -10, vehicleTax: 15, businessTax: 0 } },
    tclRate: 0, fixedTaxes: 0,
  };
  const account = rows(project);
  assert.equal(account.turnover.annual, 200);
  assert.equal(account.otherIncome.annual, -10);
  assert.equal(account.materials.annual, 60);
  assert.equal(account.staff.annual, 600 + 60 + 12 + 6);
  assert.equal(account.staff.monthly, 56.5);
  assert.equal(account.employeeSocial.annual, undefined);
  assert.equal(round(account.loanInterest.annual), 1);
  assert.equal(account.vehicleTax.annual, 15);
  assert.equal(account.businessTax.annual, 0);
  assert.equal(account.result.annual, 190 - 60 - 678 - 1 - 515);
  assert.equal(calculateOperatingResults(project).years[2].otherIncome, undefined);
  const invalid = rows({ ...project, loanDuration: 0 });
  assert.equal(invalid.loanInterest.annual, undefined);
  assert.equal(invalid.result.annual, undefined);
  assert.equal(rows(emptyStudy(model)).turnover.annual, undefined);
});

test("Classement explicite TTC et HTVA, ressources et postes ambigus sans double compte", () => {
  const demo = createDemoProject("fr", model);
  const project = { ...demo, startupCosts: 50, dotation: 300, grantAmount: 200, otherFunding: 100,
    simplified: { ...demo.simplified, fad: 20 },
    equipments: [...demo.equipments,
      { name: "Transport", priceUnitHT: 100, quantity: 2, tvaRate: 10, duration: 5, simplifiedCategory: "transport" },
      { name: "Ambigu", priceUnitHT: 60, quantity: 1, tvaRate: 0, duration: 5 }],
  };
  const { uses, funding } = simplifiedInvestments(project);
  const amount = (rows, key) => rows.find(row => row.label === key).annual;
  assert.equal(amount(uses, "equipment"), 9520);
  assert.equal(amount(uses, "transport"), 220);
  assert.equal(amount(uses, "uncategorized"), 60);
  assert.equal(amount(uses, "uses"), 15350);
  assert.equal(amount(funding, "selfFunding"), 9500);
  assert.equal(amount(funding, "resources"), 15600);
  assert.equal(amount(funding, "gap"), 250);
});

test("Conservation FR/AR et ancienne interprétation par JSON et PDF avec sauvegarde intégrée", async () => {
  const data = createDemoProject("ar", model);
  data.simplified = { ...data.simplified, nationalIdentifier: "0001234", riskEvidence: {
    nationalRecovery: { rate: 0, source: "bank", period: "2025" }, regionalRecovery: { source: "unavailable" },
  } };
  const payload = createProjectBackup(data, "Rapport fictif");
  const pdf = await PDFDocument.create();
  pdf.addPage();
  const attached = await embedJsonInPdf(await pdf.save(), payload);
  for (const restored of [restore(await extractJsonFromPdf(attached)), restore(JSON.stringify(payload))]) {
    assert.deepEqual(restored.data.simplified, data.simplified);
    assert.equal(restored.data.studyModel, model);
    assert.equal(restored.data.documentLanguage, "ar");
    assert.equal(restored.data.equipments[0].priceUnitTTC, 4760);
    assert.equal(restored.data.equipments[0].simplifiedCategory, "equipment");
    assert.equal(restored.auditReport, "Rapport fictif");
    assert.equal(restored.data.promoterFatherIncome, undefined);
    const document = simplifiedDocument(restored.data);
    assert.equal(document.sections.length, 9);
    assert.match(document.sections.find(section => section.key === "risk").fields[2][1], /0\.000 %/u);
    assert.equal(document.sections.at(-1).fields.filter(([, value]) => /^_+$/u.test(value)).length, 2);
  }
  const historic = restore(JSON.stringify({ projectTitle: "Historique", loanAmount: 12000, editorAdvice: "Avis historique" }));
  assert.equal(historic.data.studyModel, "bts_detailed");
  assert.equal(historic.data.editorAdvice, "Avis historique");
  assert.equal(historic.data.financialRulesVersion, "1");
});

test("PDF simple : identification par l’intitulé et confirmation en cas d’incertitude", () => {
  const check = text => detectPdfStudyModel([{ page: 1, lines: [text] }]);
  assert.equal(check("MODÈLE D’ÉTUDE D’UN PROJET DE MOINS DE 30 MDT"), model);
  assert.equal(check("دراسة مختصرة"), model);
  assert.equal(check("BTS – crédit supérieur à 30 000 TND"), "bts_detailed");
  assert.equal(check("Crédit demandé : 19000 TND"), undefined);
  assert.equal(check("Étude succincte, modèle BTS supérieur à 30 000"), undefined);
});

test("Rédaction succincte ciblée, conclusions FR/AR et données bancaires réservées exclues", () => {
  for (const language of ["fr", "ar"]) {
    const data = createDemoProject(language, model);
    data.simplified.riskEvidence = { nationalRecovery: { source: "bank", rate: 49.987, reference: "réservé" } };
    const advice = prepareDraft("editorAdvice", "proposer", "", data).request;
    assert.equal(advice.modele, model);
    assert.equal(advice.langue, language);
    assert.equal(advice.faits.some(fact => ["npv", "irr", "breakEven"].includes(fact.id)), false);
    assert.doesNotMatch(makePrompt(advice).prompt, /49[.,]987|réservé"/u);
    assert.match(advice.faits.find(fact => fact.id === "monthlyNetResult").valeur, /1 319,333 TND$/u);
    assert.equal(hasValidSimplifiedConclusion(data.conclusion, language), true);
    assert.equal(hasValidSimplifiedConclusion(data.conclusion + " 150 TND", language), false);
    const { request } = prepareDraft("conclusion", "proposer", "", data);
    const toReply = texte => JSON.stringify({ statut: "proposition", texte, faitsUtilises: ["description"], question: "" });
    assert.equal(readDraft(toReply(data.conclusion), request).texte, data.conclusion);
    const withDigits = readDraft(toReply(data.conclusion + " 150 TND"), request);
    assert.equal(withDigits.statut, "proposition");
    assert.equal(withDigits.texte, data.conclusion + " 150 TND");
    assert.ok(withDigits.pointsAVerifier.some(point => /chiffres ou ratios/.test(point)));
  }
});
