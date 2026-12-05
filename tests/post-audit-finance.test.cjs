const test = require("node:test");
const assert = require("node:assert/strict");
const { buildSync } = require("esbuild");
const result = buildSync({
  stdin: { resolveDir: process.cwd(), loader: "ts", contents:
    ["utils/financialCalculations", "utils/bankingAnalysis", "data/demoData", "data/initialData"]
      .map(name => 'export * from "./src/' + name + '";').join("\n") },
  bundle: true, platform: "node", format: "cjs", write: false, packages: "external",
});
const bundled = { exports: {} };
new Function("module", "require", result.outputFiles[0].text)(bundled, require);
const { calculateOperatingResults, generateBankingAnalysis, demoData, initialData, breakEvenText,
  historicalFlowNote, manualCostReconciliation, operatingCostStructure } = bundled.exports;

test("B01 : un crédit court reste analysé avant la croisière, avec le minimum réel", () => {
  const report = generateBankingAnalysis({ ...demoData, loanDuration: 24, cruiseYearMode: "manual", cruiseYear: 3,
    manualProjections: { 0: { turnover: 75000 } } });
  assert.match(report, /Couverture An 1 : 0\.138/);
  assert.match(report, /Couverture An 2 : 1\.424/);
  assert.match(report, /Crédit remboursé avant la croisière/);
  assert.doesNotMatch(report, /Décision : ACCEPTER/);
});
test("B01 : échéancier invalide, horizon tronqué et dossier vide suspendent l’appréciation", () => {
  for (const dossier of [{ ...demoData, loanDuration: 0 }, { ...demoData, projectionYears: 1 }, initialData]) {
    const report = generateBankingAnalysis(dossier);
    assert.match(report, /Score de banquabilité : En attente de données/);
    assert.doesNotMatch(report, /Décision motivée : (?:REFUSER|ACCEPTER|CONDITIONNER)/);
    if (dossier.loanDuration === 0 && dossier.bankLoan > 0) {
      assert.match(report, /Ratio : VAN\n\*\*Valeur :\*\* Échéancier à vérifier/);
      assert.match(report, /Ratio : TRI\n\*\*Valeur :\*\* Échéancier à vérifier/);
    }
  }
  assert.match(generateBankingAnalysis({ ...demoData, loanAmount: 0, bankLoan: 0 }), /Aucun crédit déclaré/);
  const late = generateBankingAnalysis({ ...demoData, manualProjections: { 6: { turnover: 80000 } } });
  assert.match(late, /Couverture minimale An 7 : -2\.6/);
});
test("B02 : la masse salariale proportionnelle et le service de la dette suivent le moteur", () => {
  const loan = { ...demoData, rawMaterialsCostMode: "percentage", rawMaterialsCostPercentage: 15,
    personnelCostMode: "percentage", personnelCostPercentage: 55 };
  const current = calculateOperatingResults(loan);
  const year = current.years[0];
  assert.equal(operatingCostStructure(loan, year).variable, 0.7 * 121000);
  assert.match(generateBankingAnalysis(loan), /Charges variables \(moyenne période\) : 70\.0%/);
  const scenario = { ...loan, rawMaterialsCostPercentage: 40, personnelCostPercentage: 25,
    externalCharges: { ...loan.externalCharges, rent: 39000 } };
  const report = generateBankingAnalysis(scenario);
  assert.match(report, /23[\s\u202f]498,938/);
  assert.doesNotMatch(report, /67[\s\u202f]139,823|31[\s\u202f]061,438/);
});
test("E01 : échéance mensuelle et paiements annuels, dont la période partielle", () => {
  const full = calculateOperatingResults({ ...demoData, discountRate: 0 });
  assert.ok(Math.abs(full.loanRepayment[0].total - 11952.852) < 0.001);
  assert.ok(Math.abs(full.summary.van - 331239.281) < 0.001);
  const partial = calculateOperatingResults({ ...demoData, loanDuration: 13 });
  assert.ok(Math.abs(partial.loanRepayment[0].total / 12 - partial.loanRepayment[1].total) < 0.001);
});

test("Le financement saisi alimente les charges, la trésorerie et l’analyse bancaire", () => {
  const base = { ...demoData, bankLoan: 60000, loanDuration: 36, loanInterestRate: 0 };
  for (const bankLoan of [undefined, 0]) {
    const empty = calculateOperatingResults({ ...base, bankLoan, loanInterestRate: 6 });
    assert.equal(empty.loanRepayment.length, 0);
    assert.equal(empty.years[0].financialCharges, 0);
  }
  const zero = calculateOperatingResults(base);
  const withInterest = { ...base, loanInterestRate: 6 };
  const active = calculateOperatingResults(withInterest);
  assert.equal(zero.loanRepayment[0].interest, 0);
  assert.ok(Math.abs(active.loanRepayment.reduce((sum, row) => sum + row.principal, 0) - base.bankLoan) < 0.01);
  assert.equal(active.years[0].financialCharges, active.loanRepayment[0].interest);
  assert.ok(active.years[0].netResult < zero.years[0].netResult);
  assert.ok(active.years[0].netCashFlow < zero.years[0].netCashFlow);
  const report = generateBankingAnalysis(withInterest);
  assert.match(report, /Couverture An 1/);
  assert.notEqual(report, generateBankingAnalysis(base));
  assert.notEqual(report, generateBankingAnalysis({ ...withInterest, loanDuration: 48 }));
});
test("E02 : seuil nul ou négatif inatteignable et TRI non calculable sans fausse cible", () => {
  for (const rawMaterialsCostPercentage of [100, 110]) {
    const input = { ...demoData, rawMaterialsCostMode: "percentage", rawMaterialsCostPercentage };
    const results = calculateOperatingResults(input);
    assert.equal(results.summary.breakEvenPoint, null);
    assert.ok(results.breakEvenEvolution.every(year => year.breakEvenPoint === null));
    assert.equal(breakEvenText(results.summary, String), "Seuil inatteignable selon les hypothèses");
    assert.doesNotMatch(generateBankingAnalysis(input), /Infinity|NaN|undefined|Réduisez les charges fixes An1 de/);
  }
  const noSales = calculateOperatingResults({ ...demoData, products: [] });
  assert.equal(noSales.cvpData.length, 0);
  assert.equal(breakEvenText(noSales.summary, String), "Chiffre d’affaires à renseigner");
});
test("E03 : rapprocher base, ajustement et valeur retenue sans modifier les conventions", () => {
  const input = { ...demoData, includeYearZero: true,
    manualProjections: { 0: { materialsCost: 22000, personnelCost: 11000, amortization: 3000 } } };
  const result = calculateOperatingResults(input);
  const rows = manualCostReconciliation(input, result);
  assert.deepEqual(rows.map(row => row.retained), [22000, 11000, 3000]);
  assert.deepEqual(rows.map(row => Math.round(row.baseline * 1000) / 1000), [39600, 15849.24, 5000]);
  assert.ok(rows.every(row => row.baseline + row.difference === row.retained));
  assert.match(historicalFlowNote(input), /sans cette CAF/);
  assert.match(historicalFlowNote({ ...input, financialRulesVersion: "1" }), /comprend la CAF/);
});
