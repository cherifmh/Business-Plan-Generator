const assert = require("node:assert/strict");
const fs = require("node:fs");
const { test } = require("node:test");
const { buildSync } = require("esbuild");
const { jsPDF } = require("jspdf");

const { outputFiles: [bundle] } = buildSync({
  stdin: { loader: "ts", resolveDir: process.cwd(), contents: [
    'export * from "./src/utils/documentData";',
    'export * from "./src/utils/documentUnicode";',
    'export * from "./src/utils/bankingAnalysis";',
    'export * from "./src/utils/projectReview";',
    'export * from "./src/utils/financialCalculations";',
    'export * from "./src/data/demoData";',
  ].join("\n") },
  define: { "import.meta.env.BASE_URL": '"/"' },
  bundle: true, platform: "node", format: "cjs", write: false,
});
const compiled = { exports: {} };
new Function("module", "require", bundle.text)(compiled, require);
const {
  demoData, calculateOperatingResults, manualCostReconciliation,
  documentChargeTables, documentEquipmentTable, documentOperatingTables, documentAnnualTables, splitDocumentYearTable, setupUnicodePdf,
  creditDocumentFields, promoterDocumentFields, generateBankingAnalysis,
} = compiled.exports;
const display = text => text.replace(/\u00a0/g, " ");

test("Les charges proportionnelles sont publiées même sans lignes et séparent base, correction et retenu", () => {
  const data = {
    ...demoData, financialRulesVersion: "2", rawMaterials: [], rawMaterialsCostMode: "percentage",
    rawMaterialsCostPercentage: 25, personnel: [], personnelCostMode: "percentage", personnelCostPercentage: 15,
    manualProjections: { 0: { turnover: 120000, personnelCost: 19000 }, 1: { turnover: 0, materialsCost: 0 } },
  };
  const results = calculateOperatingResults(data);
  const [materials, personnel] = documentChargeTables(data, results.years, manualCostReconciliation(data, results));
  assert.deepEqual(materials.body[0].map(display), ["An 1", "120 000.000", "25.000", "30 000.000", "—", "30 000.000"]);
  assert.deepEqual(personnel.body[0].map(display), ["An 1", "120 000.000", "15.000", "18 000.000", "1 000.000", "19 000.000"]);
  assert.deepEqual(materials.body[1], ["An 2", "0.000", "25.000", "0.000", "0.000", "0.000"]);
});

test("Les éditions reprennent la base de CA historique et écartent les lignes inactives", () => {
  const data = {
    ...demoData, financialRulesVersion: "1", rawMaterialsCostMode: "percentage", rawMaterialsCostPercentage: 25,
    rawMaterials: [{ name: "Inactive", costUnit: 1, quantityAnnual: 1 }], manualProjections: { 0: { turnover: 120000 } },
  };
  const result = calculateOperatingResults(data);
  const [materials] = documentChargeTables(data, result.years, []);
  assert.equal(result.years[0].turnover, 120000);
  assert.deepEqual(materials.body[0].map(display), ["An 1", "121 000.000", "25.000", "30 250.000", "—", "30 250.000"]);
  assert.doesNotMatch(JSON.stringify(materials), /Inactive/);
});

test("Les tableaux partagent les valeurs HTVA, TVA et TTC et répètent les désignations sur dix ans", () => {
  const data = {
    ...demoData, projectionYears: 10, includeYearZero: true,
    equipments: [{name: "آلة خياطة", quantity: 3, tvaRate: 19, priceUnitHT: 1000, priceUnitTTC: 1190, priceInputMode: "TTC"}],
  };
  assert.deepEqual(documentEquipmentTable(data).body[0].map(display), [
    "آلة خياطة", "1 000.000", "3", "19 %", "570.000", "3 570.000",
  ]);
  const tables = documentOperatingTables(data, calculateOperatingResults(data));
  assert.deepEqual(tables.flatMap(table => table.head.slice(1)), Array.from({length: 11}, (_, index) => "An " + index));
  assert.deepEqual(tables[0].body.map(row => row[0]), tables[1].body.map(row => row[0]));
});

test("L’arabe du PDF incorpore une police et conserve le texte logique par ActualText", async () => {
  const former = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async url => {
    assert.equal(url, "/fonts/DejaVuSans.ttf");
    requests++;
    return new Response(fs.readFileSync("public/fonts/DejaVuSans.ttf"));
  };
  try {
    const latin = new jsPDF({ putOnlyUsedFonts: true });
    await setupUnicodePdf(latin, jsPDF, "Atelier de menuiserie");
    assert.equal(requests, 0);
    const mixed = new jsPDF({ putOnlyUsedFonts: true });
    const text = "Matériel : آلة خياطة — 2 500,000 TND";
    await setupUnicodePdf(mixed, jsPDF, text);
    mixed.text(text, 18, 24);
    const bytes = mixed.output();
    const textHex = [...text].map(letter => letter.charCodeAt(0).toString(16).padStart(4, "0")).join("");
    assert.match(bytes, /\/FontFile2\s+\d+ 0 R/);
    assert.ok(bytes.includes("/ActualText <FEFF" + textHex + ">"));
    assert.equal(requests, 1);
  } finally {
    globalThis.fetch = former;
  }
});

test("Les dix exercices des tableaux annuels conservent les montants et les totaux après découpage", () => {
  const data = { ...demoData, projectionYears: 10 };
  const results = calculateOperatingResults(data);
  const original = documentAnnualTables(data, results.years).external;
  const sections = splitDocumentYearTable(original);
  assert.deepEqual(sections.map(table => table.head.length), [6, 6]);
  assert.deepEqual(sections.flatMap(table => table.head.slice(1)), original.head.slice(1));
  assert.deepEqual(sections.flatMap(table => table.total.slice(1)), original.total.slice(1));
  assert.ok(sections.every(table => table.body[0][0] === original.body[0][0]));
});

test("Les éditions arabes traduisent les champs structurés et conservent les données libres et les montants", () => {
  const french = {
    ...demoData, projectionYears: 10, includeYearZero: true, promoterEducationLevel: "universitaire",
    projectTitle: "Atelier أطلس", promoterName: "Salma بن صالح", loanPurpose: "Machine de découpe",
    equipments: [{ name: "Machine آلة", quantity: 3, tvaRate: 19, priceUnitHT: 1000, priceInputMode: "HT" }],
  };
  const arabic = { ...french, documentLanguage: "ar" };
  const results = calculateOperatingResults(french);
  assert.deepEqual(calculateOperatingResults(arabic), results);
  assert.deepEqual(promoterDocumentFields(arabic)[0], ["الاسم واللقب", french.promoterName]);
  assert.ok(promoterDocumentFields(arabic).some(([, value]) => value === "جامعي"));
  assert.equal(creditDocumentFields(arabic, "ar")[3][1], french.loanPurpose);
  assert.match(creditDocumentFields(arabic, "ar")[0][1], /د\.ت$/);
  const annualFr = splitDocumentYearTable(documentAnnualTables(french, results.years).external);
  const annualAr = splitDocumentYearTable(documentAnnualTables(arabic, results.years).external, "ar");
  assert.deepEqual(annualAr.map(table => table.total.slice(1)), annualFr.map(table => table.total.slice(1)));
  assert.deepEqual(annualAr.flatMap(table => table.head.slice(1)), annualFr.flatMap(table =>
    table.head.slice(1).map(header => header.replace("An ", "السنة "))));
  assert.deepEqual(documentEquipmentTable(arabic).body, documentEquipmentTable(french).body);
});

test("Les rapports bancaires bilingues éditent les mêmes montants et ratios", () => {
  const french = generateBankingAnalysis(demoData, "fr");
  const arabic = generateBankingAnalysis({ ...demoData, documentLanguage: "ar" });
  const amounts = report => [...report.matchAll(/-?\d+(?:[\u00a0\u202f]\d{3})*,\d{3}(?=[\u00a0\u202f ](?:DT|TND|د\.ت))/gu)]
    .map(match => match[0]).sort();
  assert.ok(amounts(french).length > 10);
  assert.deepEqual(amounts(arabic), amounts(french));
  assert.match(arabic, /تحليل النسب المالية/);
  assert.match(arabic, /درجة قابلية التمويل/);
  assert.doesNotMatch(arabic, /Risque|Non calculable|Apport|En attente de données/);
});
