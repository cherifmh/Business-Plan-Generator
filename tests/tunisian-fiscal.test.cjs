const test = require("node:test");
const assert = require("node:assert/strict");
const { buildSync } = require("esbuild");
const result = buildSync({
  stdin: { resolveDir: process.cwd(), loader: "ts", contents:
    ["utils/tunisianFiscal", "utils/financialCalculations", "utils/projectImport", "utils/documentData",
      "utils/simplifiedDocument", "utils/bankingAnalysis", "data/projectModel", "data/initialData", "data/demoData"]
      .map(name => 'export * from "./src/' + name + '";').join("\n") },
  bundle: true, platform: "node", format: "cjs", write: false, packages: "external",
  define: { "import.meta.env": "{}" },
});
const bundled = { exports: {} };
new Function("module", "require", result.outputFiles[0].text)(bundled, require);
const { calculateOperatingResults, cnssQuarters, progressiveIRPP, familyDeduction,
  emptyStudy, createProjectBackup, prepareStructuredProject, demoData, documentFiscalTables,
  documentAnnualTables, simplifiedDocument, generateBankingAnalysis, compareFiscalRegimes } = bundled.exports;

const common = {
  version: "TN-2026.1", category: "bic", socialScheme: "none", otherIncome: 0, familyHead: false,
  eligibility: { auto: "eligible", ordinary: "eligible", optional: "eligible" },
};

function project(sales, fiscal = {}, fields = {}) {
  const overrides = Object.fromEntries(sales.map((turnover, index) => [index, turnover === undefined ? {} : { turnover }]));
  return {
    ...emptyStudy("bts_detailed"), referenceYear: 2026, includeYearZero: false, products: [],
    projectionYears: sales.length, manualProjections: overrides, legalStructure: "PP", tclRate: 0,
    fiscal: { ...common, ...fiscal }, cnssTnsSmig: undefined, ...fields,
  };
}
const years = (...args) => calculateOperatingResults(project(...args)).years;
const regimes = rows => rows.map(row => row.fiscal.regime);
const taxes = rows => rows.map(row => row.corporateTax);

test("CNSS · dix classes, barèmes de transition et totaux annuels indépendants", () => {
  const totals = {
    2026: [930347, 1395523, 1860698, 2791045, 3721396, 5582093, 8373139, 11164184, 13955229, 16746277],
    2027: [976773, 1465160, 1953547, 2930320, 3907094, 5860641, 8790961, 11721281, 14651601, 17581922],
    2028: [1025580, 1538373, 2051163, 3076743, 4102326, 6153486, 9230232, 12306975, 15383718, 18460461],
  };
  for (const [year, expected] of Object.entries(totals)) {
    for (let index = 0; index < expected.length; index++) {
      const quarters = cnssQuarters(+year, common, index + 1);
      assert.deepEqual(quarters.map(x => x.scheduleYear), [+year - 1, +year, +year, +year]);
      assert.equal(quarters.reduce((sum, row) => sum + Math.round(row.amount * 1000), 0), expected[index]);
    }
  }
  assert.equal(cnssQuarters(2026, common)[0].status, "OFFICIAL_VERIFIED");
  assert.equal(cnssQuarters(2028, common)[3].status, "USER_PROVIDED_REFERENCE");
});

test("CNSS · début d’assujettissement, arrondi au millime et projection paramétrable", () => {
  const rows = cnssQuarters(2026, { ...common, cnssEffectiveDate: "2026-06-30" });
  assert.deepEqual(rows.map(row => row.amount), [0, 235.389, 235.389, 235.389]);
  assert.deepEqual(cnssQuarters(2026, { ...common, cnssEffectiveDate: "2026-07-01" }).map(row => row.amount), [0, 0, 235.389, 235.389]);
  assert.deepEqual(cnssQuarters(2029, common).map(row => row.amount), [259.484, 272.458, 272.458, 272.458]);
  assert.equal(cnssQuarters(2030, common)[1].amount, 286.081);
  assert.equal(cnssQuarters(2031, common)[1].amount, 300.385);
  assert.equal(cnssQuarters(2031, { ...common, cnssGrowthPercent: 0 })[1].amount, 259.484);
  assert.equal(cnssQuarters(2031, common)[1].status, "PROJECTION_ASSUMPTION");
  const [row] = years([30000], { socialScheme: "tns", cnssEffectiveDate: "2029-01-01" }, { referenceYear: 2029 });
  assert.equal(row.fiscal.social.amount, 1076.858);
  assert.equal(row.personnelCost, 1076.858);
});

test("IRPP · valeurs de référence, continuité par tranche et liquidation au dinar supérieur", () => {
  const examples = [[0, 0], [5000, 0], [10000, 750], [15000, 2000], [20000, 3250],
    [25000, 4750], [30000, 6250], [40000, 9550], [50000, 13150], [60000, 16950], [70000, 20750], [100000, 32750]];
  for (const [income, expected] of examples) assert.equal(progressiveIRPP(income), expected);
  for (const [limit, value, before, after] of [[5000, 0, 0, .15], [10000, 750, .15, .25], [20000, 3250, .25, .30],
    [30000, 6250, .30, .33], [40000, 9550, .33, .36], [50000, 13150, .36, .38], [70000, 20750, .38, .40]]) {
    assert.ok(Math.abs(progressiveIRPP(limit - .001) - (value - before * .001)) < 1e-8);
    assert.ok(Math.abs(progressiveIRPP(limit + .001) - (value + after * .001)) < 1e-8);
    for (const [offset, expected] of [[-.001, value], [0, value], [.001, value + after]]) {
      const [row] = years([limit + offset]);
      assert.equal(row.fiscal.grossTax, expected);
      assert.equal(row.fiscal.mathematicalTax, value);
    }
  }
  assert.equal(progressiveIRPP(20000, 2024), 3900);
});

test("IRPP réel · plancher et minimum proportionnel sur CA fiscal, y compris en déficit", () => {
  for (const [income, sales, expected] of [[-10000, 50000, 300], [0, 0, 300], [3000, 40000, 300],
    [5000, 100000, 300], [6000, 80000, 300], [10000, 80000, 750], [0, 200000, 400], [25000, 150000, 4750]]) {
    const [row] = years([sales], { regime: "reel" }, { externalCharges: { rent: sales - income } });
    assert.equal(row.fiscal.tax, expected);
  }
});

test("Déductions familiales · critères distincts, substitution et plafonds", () => {
  assert.equal(familyDeduction({ ...common, familyHead: true, children: ["ordinary", "ordinary"] }, 35000), 500);
  assert.equal(familyDeduction({ ...common, familyHead: true, children: ["ordinary", "student", "ordinary", "ordinary", "ordinary", "disability"], parents: [900, 400] }, 5000), 4100);
  const [row] = years([20000], { socialScheme: "tns", cnssEffectiveDate: "2026-01-01", otherIncome: 0 });
  assert.equal(row.fiscal.fiscalProfit, 19069.653);
  assert.equal(row.fiscal.taxableIncome, 19069.653);
});

test("Forfait ordinaire · formule cumulative et montant légal séparé", () => {
  const values = [0, 5000, 9000, 10000, 11000, 12000, 15000, 20000, 30000, 40000, 50000, 60000, 75000, 80000, 90000, 100000];
  const expected = [400, 400, 400, 400, 430, 460, 550, 700, 1000, 1300, 1600, 1900, 2350, 2500, 2800, 3100];
  for (let index = 0; index < values.length; index++) {
    const [row] = years([values[index]], { regime: "forfaitaire", ordinaryTerritory: false });
    assert.equal(row.fiscal.tax, expected[index]);
    if (values[index] <= 10000) assert.equal(row.fiscal.legalFlatTax, 200);
  }
  assert.deepEqual(taxes(years([9999.999, 10000, 10000.001], { regime: "forfaitaire" })), [400, 400, 400]);
  assert.equal(years([50000], { regime: "forfaitaire" })[0].fiscal.legalFlatTax, 1500);
});

test("Cas A à D · seuils stricts, déclassement direct, expiration et absence de retour", () => {
  const a = years([30000, 50000, 75000, 80000, 90000, 110000, 70000, 50000],
    { regime: "auto", autoStartYear: 2026, autoSocial: 0 });
  assert.deepEqual(regimes(a), ["auto", "auto", "auto", "forfaitaire", "forfaitaire", "reel", "reel", "reel"]);
  assert.deepEqual(taxes(a), [0, 200, 200, 2500, 2800, 36750, 20750, 13150]);
  assert.deepEqual(a.filter(row => row.fiscal.transition).map(row => row.fiscal.transition.scenarioEffectiveYear), [2029, 2031]);
  assert.deepEqual(regimes(years([40000, 120000, 65000, 40000], { regime: "auto" })), ["auto", "reel", "reel", "reel"]);
  assert.deepEqual(regimes(years([74999.999, 75000, 75000.001], { regime: "auto" })), ["auto", "auto", "forfaitaire"]);
  assert.deepEqual(taxes(years([...Array(8).fill(40000), 20000], { regime: "auto" })), [0, 200, 200, 200, 200, 200, 200, 1300, 700]);
  const d = years([60000, 99999.999, 100000, 100000.001, 80000, 40000], { regime: "forfaitaire" });
  assert.deepEqual(regimes(d), ["forfaitaire", "forfaitaire", "forfaitaire", "reel", "reel", "reel"]);
  assert.deepEqual(taxes(d).slice(0, 3), [1900, 3100, 3100]);
  assert.equal(years([30000], { regime: "auto", autoStartYear: 2019 })[0].corporateTax, 1000);
  assert.equal(years([40000, 80000], { regime: "auto", eligibility: { ordinary: "ineligible" } })[1].fiscal.regime, "reel");
});

test("Cas E · forfait optionnel, zone rurale, calendriers et renouvellement", () => {
  const config = { regime: "optionnel", optionalElection: true };
  const series = [30000, 49999.999, 50000, 50000.001, 50001, 100000, 100000.001, 40000];
  assert.deepEqual(taxes(years(series, { ...config, optionalRural: false })), [4000, 4000, 4000, 5000, 5000, 5000, 32750.4, 9550]);
  assert.deepEqual(taxes(years(series, { ...config, optionalRural: true })).slice(0, 6), [2000, 2000, 2000, 2500, 2500, 2500]);
  assert.deepEqual(regimes(years(Array(8).fill(40000), config)), Array(8).fill("optionnel"));
  const [row, following] = years([30000, 40000], { ...config, annual: { 2026: { optionalPaymentYear: 2027 } }, optionalRural: true });
  assert.deepEqual(row.fiscal.payments, [{ date: "2027-04-25", amount: 1000 }, { date: "2027-10-25", amount: 1000 }]);
  assert.equal(row.optionalTaxBalance, 2000);
  assert.equal(row.netCashFlow - row.cashFlow, 2000);
  assert.equal(following.optionalTaxPaid, 4000);
  assert.equal(following.optionalTaxBalance, 0);
  assert.equal(following.netCashFlow - following.cashFlow, -2000);
  assert.equal(years([0], config)[0].corporateTax, 4000);
  assert.equal(years([40000], { regime: "optionnel" })[0].fiscal.regime, "reel");
});

test("Transitions volontaires · option explicite puis réel, sans régression", () => {
  const series = [60000, 55000, 40000, 35000, 10000];
  const optional = years(series, { regime: "forfaitaire", annual: {
    2027: { election: "optionnel" }, 2029: { election: "reel" }, 2030: { election: "optionnel" },
  } });
  assert.deepEqual(regimes(optional), ["forfaitaire", "optionnel", "optionnel", "reel", "reel"]);
  assert.equal(optional[4].fiscal.issues.includes("incompatibleElection"), true);
  assert.deepEqual(regimes(years(series, { regime: "forfaitaire", annual: { 2027: { election: "reel" } } })),
    ["forfaitaire", "reel", "reel", "reel", "reel"]);
  const reclassified = years([40000, 40000, 40000], { regime: "optionnel", optionalElection: true,
    annual: { 2027: { eligibility: { wholesale: true } } } });
  assert.deepEqual(regimes(reclassified), ["optionnel", "reel", "reel"]);
});

test("Auto-entrepreneur · immatriculation, exonération légale et radiation projetée séparément", () => {
  const [first, second, third] = years([30000, 40000, 85000], {
    regime: "auto", autoRegistrationDate: "2026-05-10", ordinaryTerritory: false,
    annual: { 2028: { legalEffectiveDate: "2029-01-01" } },
  });
  assert.deepEqual([first.corporateTax, second.corporateTax], [0, 200]);
  assert.deepEqual([first.fiscal.autoLegalQuarterlyTax, second.fiscal.autoLegalQuarterlyTax], [0, 50]);
  assert.equal(first.fiscal.issues.includes("unknownSocial"), false);
  assert.equal(second.fiscal.issues.includes("unknownSocial"), true);
  assert.equal(third.fiscal.transition.legalEffectiveDate, "2029-01-01");
  assert.equal(third.fiscal.transition.scenarioEffectiveYear, 2028);
  const exception = years([30000, 80000], { regime: "auto", category: "bnc",
    eligibility: { auto: "eligible", autoBncException: true } });
  assert.deepEqual(regimes(exception), ["auto", "bnc_reel"]);
  const [, contributory] = years([30000, 40000], { regime: "auto", autoRegistrationDate: "2026-05-10", autoSocialProfile: "standard" });
  assert.equal(contributory.fiscal.social.amount, 494.256);
  assert.equal(contributory.cnss, 494.256);
  assert.deepEqual(contributory.fiscal.social.quarters.map(row => row.amount), [0, 0, 247.128, 247.128]);
});

test("Comparaison · un seul moteur, options éligibles et données initiales intactes", () => {
  const bnc = project([50000], { category: "bnc", regime: "bnc_reel", vatMode: "ht", vatRate: 19 });
  assert.deepEqual(compareFiscalRegimes(bnc).map(row => [row.regime, row.fiscal.tax]), [["bnc_reel", 13150], ["bnc_assiette", 12286]]);
  assert.equal(bnc.fiscal.regime, "bnc_reel");
  const bic = project([50000], { eligibility: { ordinary: "eligible", optional: "eligible", realVat: true } });
  assert.deepEqual(compareFiscalRegimes(bic).map(row => row.regime), ["reel", "optionnel"]);
  assert.deepEqual(compareFiscalRegimes({ ...bic, historicalProject: true }), []);
});

test("Cas F et G · BNC, vrais coûts, assiette TTC, minimum spécifique et irréversibilité", () => {
  const profile = { category: "bnc", regime: "bnc_assiette", familyHead: true, children: ["ordinary", "ordinary"],
    vatMode: "ht", vatRate: 19, bncPublicComparable: false, annual: { 2026: { filingYear: 2026 } } };
  const [flat] = years([50000], profile, { externalCharges: { rent: 15000 } });
  const [real] = years([50000], { ...profile, regime: "bnc_reel" }, { externalCharges: { rent: 15000 } });
  assert.deepEqual([flat.preTaxIncome, real.preTaxIncome], [35000, 35000]);
  assert.deepEqual([flat.fiscal.fiscalProfit, real.fiscal.fiscalProfit], [47600, 35000]);
  assert.deepEqual([flat.fiscal.taxableIncome, real.fiscal.taxableIncome], [47100, 34500]);
  assert.deepEqual([flat.corporateTax, real.corporateTax], [12106, 7735]);
  assert.deepEqual([flat.fiscal.css, real.fiscal.css], [235.5, 172.5]);
  assert.equal(real.netResult - flat.netResult, 4434);
  const [mixed] = years([50000], { ...profile, vatMode: undefined, annual: { 2026: { receiptsTtc: 54700 } } });
  assert.equal(mixed.fiscal.fiscalProfit, 43760);
  const fees = [30000, 60000, 100000, 150000, 80000];
  const series = years(fees, { ...profile, vatMode: "exempt" });
  assert.deepEqual(regimes(series), Array(5).fill("bnc_assiette"));
  assert.deepEqual(series.map(row => row.fiscal.fiscalProfit), [24000, 48000, 80000, 120000, 64000]);
  assert.deepEqual(regimes(years(fees, { ...profile, annual: { 2029: { election: "bnc_reel" } } })),
    ["bnc_assiette", "bnc_assiette", "bnc_assiette", "bnc_reel", "bnc_reel"]);
  const minimum = years([1000, 1000], { ...profile, declarationYear: 2023, bncPublicComparable: true,
    annual: { 2026: { bncMinimum: 900 }, 2027: { bncMinimum: 900 } } });
  assert.deepEqual(taxes(minimum), [300, 900]);
  const missing = years([1000], { ...profile, declarationYear: 2022, bncPublicComparable: true })[0];
  assert.ok(missing.fiscal.issues.includes("unknownBncMinimum"));
});

test("Cas H · société, taux explicite et CSS séparée", () => {
  for (const [profit, sales, expected] of [[-5000, 80000, 500], [0, 0, 500], [1000, 50000, 500], [2000, 100000, 500],
    [10000, 100000, 2000], [0, 300000, 600], [50000, 400000, 10000]]) {
    const [row] = years([sales], { companyRateConfirmed: true }, { legalStructure: "SUARL", taxRate: 20,
      externalCharges: { rent: sales - profit } });
    assert.equal(row.fiscal.tax, expected);
  }
  const series = years([20000, 50000, 80000, 120000, 40000], { regime: "auto" }, { legalStructure: "SUARL" });
  assert.deepEqual(regimes(series), Array(5).fill("is"));
  assert.equal(series[0].fiscal.css, 400);
  assert.equal(years([50000], { annual: { 2026: { filingYear: 2026 } } }, { legalStructure: "SUARL" })[0].fiscal.css, 1500);
  assert.equal(years([10000.999], {}, { legalStructure: "SUARL" })[0].fiscal.tax, 2000);
});

test("CSS · date de déclaration, première tranche professionnelle et impôts financiers réconciliés", () => {
  const [temporary, normal] = years([3000, 3000], { annual: { 2026: { filingYear: 2026 } } });
  assert.equal(temporary.fiscal.css, 15);
  assert.equal(normal.fiscal.css, 30);
  assert.equal(temporary.totalTaxes, 315);
  assert.equal(temporary.netResult, 2685);
  assert.equal(temporary.cashFlow, 2685);
  assert.equal(normal.netResult, 2670);
  assert.equal(temporary.fiscal.filingYear, 2026);
  assert.equal(normal.fiscal.filingYear, 2028);
});

test("Cas I · incompatibilités, exclusions, informations absentes et valeurs nulles explicites", () => {
  for (const regime of ["forfaitaire", "optionnel"]) {
    assert.equal(years([45000], { regime, category: "bnc" })[0].fiscal.regime, "bnc_reel");
  }
  for (const field of ["imports", "wholesale", "brokerage", "taxAuditReal"]) {
    const [row] = years([40000], { regime: "optionnel", optionalElection: true,
      eligibility: { optional: "eligible", [field]: true } });
    assert.equal(row.fiscal.regime, "reel");
  }
  const [readmitted] = years([30000], { regime: "optionnel", optionalElection: true,
    eligibility: { optional: "eligible", ordinaryExcludedActivity: true, optionalReadmittedActivity: true } });
  assert.equal(readmitted.corporateTax, 4000);
  assert.ok(readmitted.fiscal.issues.includes("unknownRural"));
  const [unknown, explicit] = years([undefined, 0], { regime: "forfaitaire" });
  assert.ok(unknown.fiscal.issues.includes("unknownTurnover"));
  assert.equal(explicit.fiscal.issues.includes("unknownTurnover"), false);
  assert.equal(unknown.corporateTax, 0);
  assert.equal(explicit.corporateTax, 400);
  const [bnc] = years([50000], { category: "bnc", regime: "bnc_assiette", otherIncome: undefined, familyHead: undefined });
  for (const issue of ["unknownReceipts", "unknownFamily", "unknownBncMinimum", "estimatedCss"]) assert.ok(bnc.fiscal.issues.includes(issue));
  assert.ok(Number.isFinite(bnc.netResult));
});

test("Sauvegarde et exports · migration explicite, même fiscalité en FR/AR et dans les deux modèles", () => {
  const data = project([50000, 75000], { regime: "optionnel", optionalElection: true, optionalRural: true, cnssGrowthPercent: 0 });
  const legacy = prepareStructuredProject(createProjectBackup(demoData));
  assert.equal(legacy.data.fiscal, undefined);
  assert.equal(calculateOperatingResults(legacy.data).years[0].netResult, calculateOperatingResults(demoData).years[0].netResult);
  const restored = prepareStructuredProject(JSON.parse(JSON.stringify(createProjectBackup(data))));
  assert.deepEqual(restored.data.fiscal, data.fiscal);
  assert.equal(restored.data.cnssTnsSmig, undefined);
  const malformed = { ...data, fiscal: { ...data.fiscal, annual: { 2026: { filingYear: "2026" } } } };
  assert.equal(prepareStructuredProject(createProjectBackup(malformed)).data.fiscal, undefined);
  const results = calculateOperatingResults(data);
  assert.deepEqual(results, calculateOperatingResults({ ...data, documentLanguage: "ar" }));
  const detailed = documentFiscalTables(data, results.years);
  const arabic = documentFiscalTables({ ...data, documentLanguage: "ar" }, results.years);
  assert.deepEqual(detailed[0].body.map(row => row.slice(2)), arabic[0].body.map(row => row.slice(2)));
  assert.ok(documentAnnualTables(data, results.years).tax.body.some(row => row.includes("2\u00a0000.000")));
  const succinct = simplifiedDocument({ ...data, studyModel: "bts_simplified" });
  assert.deepEqual(succinct.sections.find(section => section.key === "operating").tables.slice(1), detailed);
  const banking = generateBankingAnalysis({ ...data, equipments: demoData.equipments });
  assert.match(banking, /BIC · forfaitaire optionnel/);
  assert.match(banking, /Impôt dû 2[\s\u00a0]000/);
  assert.match(generateBankingAnalysis({ ...data, equipments: demoData.equipments }, "ar"), /الضريبة المستوجبة 2000,000/u);
});
