const test = require("node:test");
const assert = require("node:assert/strict");
const { buildSync } = require("esbuild");

const bundle = buildSync({
  stdin: { resolveDir: process.cwd(), loader: "ts", contents:
    ["utils/projectImport", "utils/pdfAttachments", "data/projectDraftStorage", "utils/projectReview", "data/demoData"]
      .map(name => 'export * from "./src/' + name + '";').join("\n") },
  bundle: true, platform: "node", format: "cjs", write: false, packages: "external",
});
const bundled = { exports: {} };
new Function("module", "require", bundle.outputFiles[0].text)(bundled, require);
const api = bundled.exports;
const prepare = data => api.prepareStructuredProject(api.parseProjectPayload(JSON.stringify(data)));

test("D01 : fourchette et notation ambiguë conservées, aucun montant concaténé", () => {
  for (const loanAmount of ["42 500 à 45 000", "à préciser", "1.234,567", "-23 TND"]) {
    const prepared = prepare({ projectTitle: "Atelier fictif", loanAmount, bankLoan: 45555 });
    assert.equal(prepared.data.bankLoan, 45555);
    assert.equal(prepared.data.importedLoanAmounts, undefined);
    assert.equal(prepared.data.importedNumberReview[0].value, loanAmount);
    assert.equal(prepared.data.importedNumberReview[0].source, "loanAmount");
    assert.deepEqual(prepare({ version: "2.0.0", data: prepared.data }).data.importedNumberReview,
      prepared.data.importedNumberReview);
  }
});
test("D01 : valeurs déterminées, zéro distinct de l’absence et conflits réels", () => {
  for (const [amount, expected] of [["42 500,125 TND", 42500.125], ["125 millimes", 0.125], ["0", 0]]) {
    const { data, report } = prepare({ projectTitle: "Atelier fictif", loanAmount: amount });
    assert.equal(data.bankLoan, expected);
    assert.equal(report.supplied.includes("loanAmount"), true);
    assert.equal(report.numericIssues.length, 0);
  }
  assert.equal(prepare({ projectTitle: "Atelier fictif", loanAmount: null }).report.supplied.includes("loanAmount"), false);
  assert.deepEqual(prepare({ projectTitle: "Atelier fictif", loanAmount: 0, bankLoan: 42500 }).data.importedLoanAmounts, { loanAmount: 0, bankLoan: 42500 });
  const nested = prepare({ projectTitle: "Atelier fictif", equipments: [{ name: "Machine", priceUnitHT: "10 à 15" }] });
  assert.equal(nested.data.importedNumberReview[0].field, "equipments[0].priceUnitHT");
  const projections = prepare({ projectTitle: "Atelier fictif", manualProjections: { 0: { turnover: "42 500 à 45 000", materialsCost: "125,450" } } });
  assert.deepEqual(projections.data.manualProjections, { 0: { materialsCost: 125.45 } });
  assert.equal(projections.data.importedNumberReview[0].field, "manualProjections.0.turnover");
  const malformed = prepare({ projectTitle: "Atelier fictif", importedNumberReview: {} });
  assert.deepEqual(malformed.data.importedNumberReview[0].value, {});
  assert.ok(api.reviewProject(malformed.data).some(issue => /montants historiques/.test(issue.text)));
});
test("D03 : valeur brute BFR, fonds proposé et zéro confirmé", () => {
  const ambiguous = prepare({ projectTitle: "Atelier fictif", bfr: 17500 });
  assert.equal(ambiguous.data.workingCapitalConfirmed, false);
  assert.equal(ambiguous.data.importedNumberReview[0].value, 17500);
  assert.equal(ambiguous.data.workingCapital, 0);
  const legacy = prepare({ projectTitle: "Atelier fictif", workingCapital: 17500 });
  assert.match(api.workingCapitalDisplay(legacy.data, api.tnd), /à confirmer/);
  const unconfirmed = { ...api.demoData, workingCapitalConfirmed: false };
  assert.ok(api.reviewProject(unconfirmed).some(issue => /Confirmer le montant/.test(issue.text)));
  assert.equal(api.workingCapitalDisplay({ ...unconfirmed, workingCapital: 0, workingCapitalConfirmed: true }, api.tnd), "0 TND");
});
test("D02 : concurrence et fermeture préservent dossier, rapport et dernière étape dans des copies distinctes", () => {
  const map = new Map();
  const storage = {
    get length() { return map.size; }, key: i => [...map.keys()][i] ?? null,
    getItem: key => map.get(key) ?? null, setItem: (key,value) => map.set(key,value), removeItem: key => map.delete(key),
  };
  const original = JSON.stringify(api.demoData);
  storage.setItem(api.draftKey, original);
  storage.setItem("bpg_draft_audit", "Ancien rapport");
  assert.equal(api.readDraftRecord(storage).auditReport, "Ancien rapport");
  const make = (revision, step) => ({ revision, step, exportedAt: "2026-12-03T11:00:00.000Z",
    data: { ...api.demoData, loanPurpose: revision }, auditReport: "Rapport " + revision });
  assert.equal(api.saveDraftSnapshot(storage, original, make("premier", 4), "a").saved, true);
  assert.equal(api.saveDraftSnapshot(storage, original, make("second", 10), "b").saved, false);
  assert.equal(api.saveDraftSnapshot(storage, original, make("fermeture", 6), "c", true).saved, false);
  assert.equal(api.readDraftRecord(storage).auditReport, "Rapport premier");
  assert.equal(api.readDraftRecord(storage).step, 4);
  assert.deepEqual(api.getDraftRecoveries(storage).map(copy => JSON.parse(copy.raw).auditReport),
    ["Rapport second", "Rapport fermeture"]);
  storage.setItem = () => { throw new DOMException("Quota test", "QuotaExceededError"); };
  assert.throws(() => api.saveDraftSnapshot(storage, storage.getItem(api.draftKey), make("quota", 8), "a"), /Quota/);
  assert.equal(api.readDraftRecord(storage).data.loanPurpose, "premier");
});

test("Reprise : source unique, montant nul, durée absente et année issue de la sauvegarde", () => {
  const historic = { projectTitle: "Tissage", loanAmount: 25000, bankLoan: 0, loanInterestRate: 0 };
  const restored = prepare({ version: "2.0.0", exportedAt: "2022-06-03T00:00:00Z", data: historic }).data;
  assert.equal(restored.bankLoan, 0);
  assert.equal(restored.loanInterestRate, 0);
  assert.equal(restored.loanDuration, undefined);
  assert.equal(restored.referenceYear, 2022);
  assert.deepEqual(restored.importedLoanAmounts, { loanAmount: 25000, bankLoan: 0 });
  assert.equal(prepare({ ...historic, bankLoan: null }).data.bankLoan, 25000);
  assert.equal(prepare({ projectTitle: "Tissage" }).data.bankLoan, undefined);
  const saved = prepare({ version: "2.0.0", exportedAt: "2026-10-01T00:00:00Z", data: restored }).data;
  assert.deepEqual(saved, restored);
});

test("Reprise : fusion du produit et du processus sans doublon et sans perte", () => {
  const restored = prepare({ projectTitle: "Tissage", productsDescription: "Tissu tissé.",
    marketingP1_product: " Tissu tissé. ", manufacturingProcess: "Commande en atelier.",
    marketingP6_process: "Retrait au magasin." }).data;
  assert.equal(restored.productsDescription, "Tissu tissé.");
  assert.equal(restored.manufacturingProcess, "Commande en atelier.\n\nRetrait au magasin.");
  assert.deepEqual(restored.importedMarketReview, ["manufacturingProcess"]);
  assert.equal(Object.hasOwn(restored, "marketingP6_process"), false);
  assert.deepEqual(prepare({ version: "2.0.0", data: restored }).data, restored);
});
