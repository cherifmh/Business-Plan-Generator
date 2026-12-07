const assert = require("node:assert/strict");
const { test } = require("node:test");
const { buildSync } = require("esbuild");

const bundle = buildSync({
  stdin: {
    contents: [
      "./src/i18n/interfaceMessages", "./src/i18n/messages", "./src/i18n/language",
      "./src/i18n/projectText", "./src/lib/ai/sectionDraft", "./src/data/demoData",
      "./src/data/projectModel", "./src/utils/projectImport", "./src/utils/financialCalculations",
    ].map(path => `export * from "${path}"`).join(";"),
    resolveDir: process.cwd(),
    loader: "ts",
  },
  bundle: true, write: false, platform: "node", format: "cjs", logLevel: "silent",
}).outputFiles[0];
const compiled = { exports: {} };
new Function("module", "require", bundle.text)(compiled, require);
const {
  interfaceMessages, createTranslator, languageDirection, projectLanguage, normalizeDecimalDigits,
  prepareDraft, makePrompt, readDraft, demoData, createDemoProject, createProjectBackup, prepareStructuredProject,
  calculateInvestment, calculateFinancialPlan, calculateOperatingResults,
} = compiled.exports;

test("dictionnaire bilingue : clés, textes et paramètres", () => {
  const parameters = text => [...text.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort();
  for (const [key, [french, arabic]] of Object.entries(interfaceMessages)) {
    assert.ok(french.trim() && arabic.trim(), key);
    assert.deepEqual(parameters(french), parameters(arabic), key);
  }
  assert.equal(createTranslator("ar")("equipmentUnitPrice", { mode: "TTC" }), "سعر الوحدة TTC (د.ت)");
  assert.equal(languageDirection("ar"), "rtl");
  assert.equal(normalizeDecimalDigits("−١٢٫٣٤۵"), "−12.345");
});

test("préférences indépendantes, anciens JSON et résultats financiers identiques", () => {
  const original = "سوق محلية وبيع مباشر";
  const text = "Marché local et vente directe";
  const acceptedTranslations = { projectDescription: [{ source: original, text, language: "fr" }] };
  const legacy = prepareStructuredProject({ version: "1.0.0", exportedAt: "", auditReport: null, data: demoData });
  assert.equal(projectLanguage(legacy.data.documentLanguage), "fr");
  const calculations = data => [calculateInvestment(data.equipments), calculateFinancialPlan(data), calculateOperatingResults(data)];
  for (const interfaceLanguage of ["fr", "ar"]) {
    for (const documentLanguage of ["fr", "ar"]) {
      const dossier = { ...demoData, documentLanguage, acceptedTranslations, projectDescription: text };
      const request = prepareDraft("projectDescription", "reformuler", text, dossier, undefined, interfaceLanguage).request;
      assert.equal(request.langue, documentLanguage);
      assert.equal(request.langueQuestion, interfaceLanguage);
      const saved = JSON.parse(JSON.stringify(createProjectBackup(dossier)));
      const restored = prepareStructuredProject(saved).data;
      assert.equal(restored.documentLanguage, documentLanguage);
      assert.deepEqual(restored.acceptedTranslations, acceptedTranslations);
      assert.deepEqual(calculations(restored), calculations(legacy.data));
    }
  }
});

test("démonstration arabe : même investissement, même financement et mêmes résultats annuels", () => {
  const french = createDemoProject("fr");
  const arabic = createDemoProject("ar");
  assert.notEqual(french.projectDescription, arabic.projectDescription);
  assert.deepEqual(calculateInvestment(french.equipments), calculateInvestment(arabic.equipments));
  assert.deepEqual(calculateFinancialPlan(french), calculateFinancialPlan(arabic));
  assert.deepEqual(calculateOperatingResults(french).years, calculateOperatingResults(arabic).years);
});

function reply(texte, faitsUtilises) {
  return JSON.stringify({ statut: "proposition", texte, faitsUtilises, question: "" });
}

test("conclusion arabe à la voix du promoteur, nombres orientaux et nombres en toutes lettres", () => {
  const req = prepareDraft("conclusion", "reformuler", "Nous souhaitons développer un atelier de fabrication.", { documentLanguage: "ar" }).request;
  assert.match(makePrompt(req).systemInstruction, /أول|المتكلم الجمع/);
  const arabic = "نسعى إلى تطوير ورشة إنتاج تستجيب لاحتياجات الحرفاء.\n\nنعمل على تنظيم نشاطنا وتحسين جودة الخدمة.";
  assert.equal(readDraft(reply(arabic, ["brouillon"]), req).texte, arabic);
  // Nombres en lettres et chiffres orientaux sont affichés sans blocage, avec avertissement uniquement pour les chiffres.
  const inWords = readDraft(reply(arabic + " نخطط لإضافة ثلاثة خطوط إنتاج.", ["brouillon"]), req);
  assert.equal(inWords.statut, "proposition");
  const withDigits = readDraft(reply(arabic + " نخطط لإضافة ٣ خطوط إنتاج.", ["brouillon"]), req);
  assert.equal(withDigits.statut, "proposition");
  assert.ok(withDigits.pointsAVerifier.some(point => /chiffres ou ratios/.test(point)));
});

test("traduction explicite : source conservée et restitution tolérante en arabe", () => {
  const original = "Atelier Atlas prévoit un coût de 1 250,125 TND.";
  const req = prepareDraft("projectDescription", "traduire", original, demoData, "ar", "fr").request;
  assert.deepEqual(req.faits.map(fact => fact.valeur), [original]);
  const translated = "تتوقع ورشة Atelier Atlas كلفة قدرها ١٢٥٠٫١٢٥ د.ت.";
  const result = readDraft(reply(translated, ["brouillon"]), req);
  assert.equal(result.texte, translated);
  assert.ok(result.pointsAVerifier.length > 0);
});

test("avis du conseiller arabe : affichage tolérant avec avertissement sur les chiffres", () => {
  const request = {
    champ: "editorAdvice", mode: "proposer", langue: "ar",
    faits: [
      { id: "requestedLoan", source: "Crédit demandé", valeur: "Crédit · 48000 TND" },
      { id: "revenueStart", source: "Ventes", valeur: "An 1 · 90000 TND" },
    ],
  };
  const arabic = "يقوم تقييم المشروع على الفرضيات التجارية المتاحة. رقم المعاملات في السنة ١ يبلغ ٩٠٠٠٠ دينار.\n\nتبقى هذه النتائج تقديرية ورهينة تنفيذ الفرضيات.\n\nيمكن إبداء رأي إيجابي بخصوص التمويل المطلوب، شريطة التثبت من الفرضيات التجارية.";
  const cited = ["requestedLoan", "revenueStart"];
  assert.equal(readDraft(reply(arabic, cited), request).texte, arabic);
  assert.equal(readDraft(reply(arabic.replace("دينار.", "د.ت."), cited), request).statut, "proposition");
  const changed = readDraft(reply(arabic.replace("٩٠٠٠٠", "٤٩٠٠٠"), cited), request);
  assert.equal(changed.statut, "proposition");
  assert.ok(changed.pointsAVerifier.some(point => /chiffres proposés/.test(point)));
});
