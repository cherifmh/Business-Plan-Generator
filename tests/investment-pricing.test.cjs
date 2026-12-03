const { test } = require("node:test");
const assert = require("node:assert/strict");
const { buildSync } = require("esbuild");
const { PDFDocument } = require("pdf-lib");

const { outputFiles: [bundle] } = buildSync({
  stdin: { loader: "ts", resolveDir: process.cwd(), contents: [
    "data/demoData", "data/projectModel", "utils/projectImport", "utils/pdfAttachments",
    "utils/financialCalculations", "utils/bankingAnalysis", "utils/projectReview",
  ].map(module => 'export * from "./src/' + module + '";').join("\n") },
  bundle: true, platform: "node", format: "cjs", write: false, packages: "external",
});
const bundled = { exports: {} };
new Function("module", "require", bundle.text)(bundled, require);
const {
  demoData, changeEquipmentPriceMode, setEquipmentUnitPrice, setEquipmentTVARate,
  equipmentLineAmounts, equipmentInputsComplete, calculateInvestment, calculateFinancialPlan,
  calculateAmortization, calculateDetailedAmortization, calculateOperatingResults, generateBankingAnalysis,
  createProjectBackup, parseProjectPayload, prepareStructuredProject, resolveStructuredProject,
  embedJsonInPdf, extractJsonFromPdf, reviewProject,
} = bundled.exports;

const equipment = (mode, price, tvaRate, quantity = 1) =>
  setEquipmentUnitPrice({ name: "Machine", priceUnitHT: null, priceInputMode: mode, tvaRate, quantity, duration: 10 }, price);
const near = (actual, expected) => {
  assert.equal(typeof actual, "number");
  assert.ok(Math.abs(actual - expected) < 1e-9, `Montant attendu ${expected}, obtenu ${actual}`);
};
const restore = (text) => resolveStructuredProject(prepareStructuredProject(parseProjectPayload(text)), "", {});

test("lignes saisies en HTVA ou TTC aux taux de 0, 7, 13 et 19 %", () => {
  for (const [mode, price, rate, quantity, expectedHT, expectedTTC] of [
    ["TTC", 1190, 19, 1, 1000, 1190],
    ["HTVA", 1000, 19, 1, 1000, 1190],
    ["TTC", 1130, 13, 1, 1000, 1130],
    ["TTC", 1070, 7, 1, 1000, 1070],
    ["TTC", 1000, 0, 1, 1000, 1000],
    ["TTC", 1190, 19, 3, 3000, 3570],
    ["HTVA", 1000, 19, 3, 3000, 3570],
  ]) {
    const row = equipment(mode, price, rate, quantity);
    const amounts = equipmentLineAmounts(row);
    assert.equal(amounts.problem, null);
    assert.equal(amounts.inputPrice, price);
    near(amounts.unitHT, expectedHT / quantity);
    near(amounts.unitTTC, expectedTTC / quantity);
    near(amounts.totalHT, expectedHT);
    near(amounts.totalTTC, expectedTTC);
    near(amounts.totalTVA, expectedTTC - expectedHT);
    near(row.priceUnitHT, expectedHT / quantity);
  }
});

test("le total au millime utilise le prix interne et une conversion non terminante préserve le devis", () => {
  const original = equipment("TTC", 0.001, 19, 119);
  const amounts = equipmentLineAmounts(original);
  near(amounts.totalHT, 0.100);
  near(amounts.totalTTC, 0.119);
  near(amounts.totalTVA, 0.019);
  assert.equal(amounts.unitHT.toFixed(3), "0.001");
  let row = original;
  for (let i = 0; i < 50; i++) {
    row = changeEquipmentPriceMode(row, "HTVA");
    assert.equal(equipmentLineAmounts(row).inputPrice, amounts.unitHT);
    row = changeEquipmentPriceMode(row, "TTC");
    assert.equal(equipmentLineAmounts(row).inputPrice, 0.001);
  }
  assert.deepEqual(row, original);
  const fractionalQuantity = equipmentLineAmounts(equipment("HTVA", 9.875, 0, 1.5));
  near(fractionalQuantity.totalHT, 14.8125);
  near(fractionalQuantity.totalTTC, 14.8125);
});

test("la modification du taux fixe le prix du mode actif, y compris après un changement de mode", () => {
  const ht = equipment("HTVA", 1000, 19);
  const ttc = equipment("TTC", 1190, 19);
  for (const base of [ht, changeEquipmentPriceMode(ttc, "HTVA")]) {
    const amounts = equipmentLineAmounts(setEquipmentTVARate(base, 7));
    near(amounts.inputPrice, 1000);
    near(amounts.unitTTC, 1070);
  }
  for (const base of [ttc, changeEquipmentPriceMode(ht, "TTC")]) {
    const changed = setEquipmentTVARate(base, 25);
    const amounts = equipmentLineAmounts({ ...changed, quantity: 2 });
    assert.equal(changed.priceUnitTTC, 1190);
    assert.equal(amounts.inputPrice, 1190);
    near(amounts.unitHT, 952);
    near(amounts.totalHT, 1904);
    near(amounts.totalTTC, 2380);
    near(amounts.totalTVA, 476);
  }
});

test("prix nul, taux nul, valeurs absentes, invalides et débordements restent distincts", () => {
  const ht = equipment("HTVA", 0, 0);
  assert.equal(equipmentLineAmounts(ht).totalTTC, 0);
  assert.equal(equipmentInputsComplete([ht]), true);
  assert.equal(equipmentLineAmounts({ ...ht, priceUnitHT: null }).problem, "prix-absent");
  assert.equal(equipmentLineAmounts({ ...ht, priceUnitHT: -1 }).problem, "prix-invalide");
  assert.equal(equipmentLineAmounts({ ...ht, quantity: 0 }).problem, "quantite-invalide");
  assert.equal(equipmentLineAmounts({ ...ht, quantity: null }).problem, "quantite-invalide");
  assert.equal(equipmentLineAmounts(equipment("HTVA", Number.MAX_VALUE, 19, 2)).problem, "montant-invalide");

  const ttc = equipment("TTC", 1190, 19);
  for (const [rate, problem] of [[null, "tva-absente"], [-100, "tva-invalide"], [Infinity, "tva-invalide"]]) {
    const row = setEquipmentTVARate(ttc, rate);
    const amounts = equipmentLineAmounts(row);
    assert.equal(amounts.problem, problem);
    assert.equal(amounts.unitHT, null);
    assert.equal(amounts.totalTVA, null);
    assert.equal(amounts.inputPrice, 1190);
    assert.equal(changeEquipmentPriceMode(row, "HTVA"), row);
    assert.equal(equipmentInputsComplete([ht, row]), false);
    assert.ok(Object.values(calculateInvestment([ht, row])).every(Number.isFinite));
    assert.equal(equipmentLineAmounts(setEquipmentTVARate(row, 19)).unitHT, 1000);
    const plan = { ...demoData, equipments: [row] };
    assert.match(generateBankingAnalysis(plan), /Décision : En attente de données/);
    assert.ok(reviewProject(plan).some(issue => issue.step === 6 && /taux de TVA/.test(issue.text)));
  }
});

test("financement TTC, amortissement HTVA et rentabilité sont identiques à économie constante", () => {
  const first = equipment("HTVA", 5000, 19, 2);
  const mixed = [first, equipment("TTC", 47600, 19)];
  const htva = [first, equipment("HTVA", 40000, 19)];
  assert.deepEqual(calculateInvestment(mixed), { totalHT: 50000, totalTVA: 9500, totalTTC: 59500 });
  near(calculateAmortization(mixed), 5000);
  near(calculateDetailedAmortization(mixed)[1].ht, 40000);
  near(calculateDetailedAmortization(mixed)[1].yearlyValues[0], 4000);
  for (const financialRulesVersion of ["1", "2"]) {
    const plan = { ...demoData, equipments: mixed, financialRulesVersion, includeYearZero: true };
    const equivalent = { ...plan, equipments: htva };
    assert.deepEqual(calculateFinancialPlan(plan), { uses: 75000, resources: 75000, gap: 0 });
    const results = calculateOperatingResults(plan);
    assert.equal(results.years[0].initialInvestment, -63000);
    near(results.years[1].amortization, 5000);
    assert.deepEqual(results, calculateOperatingResults(equivalent));
    const banking = generateBankingAnalysis(plan);
    assert.equal(banking, generateBankingAnalysis(equivalent));
    assert.match(banking, /Ratio Apport\/Investissement[\s\S]*20[.,]0/);
  }
  const existing = { name: "Équipement historique", purchasePrice: 5000, acquisitionYear: 2024, duration: 5 };
  near(calculateAmortization(mixed, 0, [existing], 2026), 6000);
  near(calculateAmortization(mixed, 3, [existing], 2026), 5000);
});

test("restauration historique, JSON et pièce jointe PDF conservent les références de prix", async () => {
  const historical = { name: "Historique", priceUnitHT: "1 000,125", quantity: 3, tvaRate: 0, duration: 10 };
  const draft = equipment("TTC", 20.031, null, null);
  const switched = changeEquipmentPriceMode(equipment("TTC", 1259.203, 19, 4), "HTVA");
  const original = { ...demoData, equipments: [historical, draft, switched] };
  const restored = restore(JSON.stringify(createProjectBackup(original))).data;
  assert.equal(restored.equipments[0].priceInputMode, undefined);
  assert.equal(restored.equipments[0].priceUnitHT, 1000.125);
  assert.equal(equipmentLineAmounts(restored.equipments[0]).totalTTC, 3000.375);
  assert.equal(restored.equipments[1].tvaRate, null);
  assert.equal(restored.equipments[1].quantity, null);
  assert.equal(restored.equipments[1].priceUnitTTC, 20.031);
  assert.equal(restored.equipments[2].priceInputMode, "HTVA");
  assert.equal(restored.equipments[2].priceUnitTTC, 1259.203);

  const edited = { ...restored, equipments: restored.equipments.map((row, index) => index === 2
    ? setEquipmentTVARate(changeEquipmentPriceMode(row, "TTC"), 7)
    : row) };
  const pdf = await PDFDocument.create();
  pdf.addPage();
  const editable = await embedJsonInPdf(await pdf.save(), createProjectBackup(edited));
  const reopened = restore(await extractJsonFromPdf(editable)).data;
  assert.deepEqual(reopened.equipments, edited.equipments);
  near(equipmentLineAmounts(reopened.equipments[2]).totalTTC, 5036.812);
  assert.equal(equipmentLineAmounts(reopened.equipments[2]).inputMode, "TTC");

  const invalid = restore(JSON.stringify({ projectTitle: "Historique", equipments: [
    { ...historical, tvaRate: undefined }, { ...historical, tvaRate: "inconnu" },
  ] })).data;
  assert.equal(invalid.equipments[0].tvaRate, null);
  assert.equal(invalid.equipments[1].tvaRate, null);
  assert.equal(invalid.importedNumberReview[0].value, "inconnu");
  assert.equal(invalid.importedNumberReview[0].field, "equipments[1].tvaRate");
});

test("les deux libellés d’avis importent dans le champ historique", () => {
  for (const source of ["Avis du rédacteur", "Avis du conseiller"]) {
    const opinion = "Avis favorable sous réserve de confirmer le devis — رأي مشروط.";
    const restored = restore(JSON.stringify({ projectTitle: "Atelier", [source]: opinion })).data;
    assert.equal(restored.editorAdvice, opinion);
  }
});
