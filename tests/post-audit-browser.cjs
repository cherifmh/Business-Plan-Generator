const { chromium } = require(process.env.BTS_PLAYWRIGHT_MODULE || "playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const origin = process.env.BTS_TEST_URL || "http://127.0.0.1:4194";
const output = process.env.BTS_QA_OUTPUT || ".tmp-audit-post/recette";
const seed = JSON.parse(fs.readFileSync(output + "/atelier.json"));
const timeout = { timeout: 15000 };
const active = page => page.evaluate(() => JSON.parse(localStorage.getItem("bpg_draft_data")));
const edit = async (page, id, text) => {
  const field = page.locator(id);
  await field.fill(text);
  await field.press("Tab");
};

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.BTS_CHROMIUM });
  try {
    const context = await browser.newContext();
    await context.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const home = await context.newPage();
    await home.goto(origin + "/app");
    await home.evaluate(data => {
      localStorage.setItem("bpg_draft_data", JSON.stringify({ data, auditReport: "Rapport d’origine", step: 4, exportedAt: new Date().toISOString() }));
    }, seed.data);
    await context.addInitScript(() => sessionStorage.setItem("bpg_show_form", "true"));
    const first = await context.newPage();
    const second = await context.newPage();
    for (const page of [first, second]) {
      await page.goto(origin + "/app");
      await page.locator("#loanPurpose").waitFor(timeout);
    }
    await edit(first, "#loanPurpose", "Modification du premier onglet");
    await first.waitForFunction(() => JSON.parse(localStorage.getItem("bpg_draft_data")).data.loanPurpose.startsWith("Modification du premier"));
    await edit(second, "#workingCapitalJustification", "Fonds documenté dans le second onglet");
    await second.getByRole("status").filter({ hasText: /Copie séparée/ }).waitFor(timeout);
    await edit(second, "#loanPurpose", "Modification du même champ par le second onglet");
    await second.getByRole("status").filter({ hasText: /Copie séparée/ }).waitFor(timeout);
    assert.equal((await active(first)).data.loanPurpose, "Modification du premier onglet");
    assert.equal((await active(first)).auditReport, "Rapport d’origine");
    await second.getByRole("button", { name: "Retour à l’accueil", exact: true }).first().click();
    await second.getByRole("button", { name: /Vérifier la copie/ }).first().click();
    const review = second.getByRole("dialog");
    await review.getByRole("button", { name: "Confirmer le remplacement" }).click();
    await second.getByRole("button", { name: /Crédit/ }).first().click();
    assert.equal(await second.locator("#loanPurpose").inputValue(), "Modification du même champ par le second onglet");
    assert.equal(await second.locator("#workingCapitalJustification").inputValue(), "Fonds documenté dans le second onglet");
    await second.waitForFunction(() => {
      const record = JSON.parse(localStorage.getItem("bpg_draft_data"));
      return record.step === 4 && record.data.loanPurpose.startsWith("Modification du même champ");
    });
    assert.equal((await active(first)).auditReport, "Rapport d’origine");
    await second.reload();
    await second.locator("#loanPurpose").waitFor(timeout);
    assert.equal(await second.locator("#loanPurpose").inputValue(), "Modification du même champ par le second onglet");
    await second.evaluate(() => {
      const baseSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key.startsWith("bpg_draft_data") || key.startsWith("bpg_draft_recovery:")) throw new DOMException("Stockage plein", "QuotaExceededError");
        return baseSetItem.call(this, key, value);
      };
    });
    await edit(second, "#loanPurpose", "Texte en mémoire après saturation");
    await second.getByRole("status").filter({ hasText: /Sauvegarde locale indisponible/ }).waitFor(timeout);
    const backup = second.waitForEvent("download");
    await second.getByRole("button", { name: "Sauvegarder en JSON" }).click();
    const localBackup = JSON.parse(fs.readFileSync(await (await backup).path()));
    assert.equal(localBackup.data.loanPurpose, "Texte en mémoire après saturation");
    assert.equal(localBackup.auditReport, "Rapport d’origine");
    const closing = [await context.newPage(), await context.newPage()];
    await Promise.all(closing.map(async (page, index) => {
      await page.goto(origin + "/app");
      await page.locator("#loanPurpose").waitFor(timeout);
      await edit(page, "#loanPurpose", "Saisie avant fermeture " + index);
      await page.evaluate(() => dispatchEvent(new PageTransitionEvent("pagehide")));
      await page.close();
    }));
    const persisted = await home.evaluate(() => Object.keys(localStorage)
      .filter(key => key === "bpg_draft_data" || key.startsWith("bpg_draft_recovery:"))
      .map(key => JSON.parse(localStorage.getItem(key)).data.loanPurpose));
    assert.ok(persisted.includes("Saisie avant fermeture 0"));
    assert.ok(persisted.includes("Saisie avant fermeture 1"));
    console.log("D02 : deux onglets, deux champs et même champ, copie récupérée et rapport associé, rechargement.");

    const plan = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await plan.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const page = await plan.newPage();
    await page.goto(origin + "/app");
    await page.locator(".bpg-choice").getByText("Explorer un exemple", { exact: true }).click();
    const step = page.locator(".bpg-step-mobile select");
    await step.selectOption("1");
    const translation = page.locator("summary[aria-label^='Traduction arabe']").first();
    await translation.tap();
    assert.equal(await translation.evaluate(el => el.parentElement.open), true);
    await translation.press("Escape");
    assert.equal(await translation.evaluate(el => el.parentElement.open), false);
    await translation.press("Enter");
    assert.equal(await translation.evaluate(el => el.parentElement.open), true);
    for (const width of [360, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await step.selectOption("8");
      const sales = page.getByRole("table", { name: "Ventes prévisionnelles" });
      assert.ok(await sales.evaluate(el => el.getBoundingClientRect().width < 390));
      assert.equal(await sales.locator("td[data-label]").first().evaluate(el => getComputedStyle(el).display), "grid");
      await page.getByText(/Total Chiffre d'Affaires \(Année 1\)/).first().waitFor(timeout);
      await step.selectOption("6");
      await page.getByText("TOTAL RESSOURCES :", { exact: true }).waitFor(timeout);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    }
    console.log("U01 : aide arabe tactile, Entrée, Échap, fiches ventes et totaux de financement à 360 et 390 px.");

    const finance = await context.newPage();
    await finance.goto(origin + "/app");
    await finance.getByRole("button", { name: "Retour à l’accueil", exact: true }).first().click();
    const short = { ...seed, data: { ...seed.data, personnelCostMode: "detailed", loanDuration: 24, cruiseYearMode: "manual", cruiseYear: 3,
      discountRate: 0, includeYearZero: true, manualProjections: { 0: { turnover: 75000 } } }, auditReport: null };
    await finance.locator("input[type=file]").setInputFiles({ buffer: Buffer.from(JSON.stringify(short)), mimeType: "application/json", name: "credit-court.json" });
    await finance.getByRole("button", { name: "Confirmer le remplacement" }).click();
    await finance.getByRole("button", { name: /Rentabilité/ }).first().click();
    await finance.setViewportSize({ width: 360, height: 844 });
    const personnel = finance.getByRole("table", { name: "Personnel prévisionnel" });
    await personnel.waitFor(timeout);
    assert.ok(await personnel.evaluate(el => el.getBoundingClientRect().width < 360));
    assert.equal(await personnel.locator("td[data-label]").first().evaluate(el => getComputedStyle(el).display), "grid");
    await finance.screenshot({ path: output + "/personnel-mobile.png" });
    await finance.setViewportSize({ width: 1440, height: 1000 });
    await finance.getByRole("button", { name: /Conclusion/ }).first().click();
    await finance.getByRole("button", { name: "Analyse bancaire", exact: true }).click();
    const report = finance.getByRole("dialog");
    await report.getByText(/Couverture An 1 : 0.13/).first().waitFor(timeout);
    await report.getByRole("button", { name: /Enregistrer l’analyse|Remplacer le rapport enregistré/ }).click();
    await report.getByRole("button", { name: "Analyse enregistrée", exact: true }).waitFor(timeout);
    await finance.keyboard.press("Escape");
    await finance.locator(".bpg-sidebar ol button").nth(5).click();
    const duration = finance.getByRole("textbox", { name: "Durée du crédit (mois)", exact: true });
    await duration.fill("36");
    await duration.press("Tab");
    await finance.getByRole("button", { name: /Conclusion/ }).first().click();
    await finance.getByRole("button", { name: "Analyse bancaire", exact: true }).click();
    await report.getByRole("button", { name: "Rapport enregistré", exact: true }).click();
    await report.getByText(/Version enregistrée le/).waitFor(timeout);
    const bankDownload = finance.waitForEvent("download");
    await report.getByRole("button", { name: "Télécharger le rapport PDF", exact: true }).click();
    await (await bankDownload).saveAs(output + "/credit-court-banque.pdf");
    await finance.keyboard.press("Escape");
    await finance.locator(".bpg-sidebar ol button").nth(5).click();
    await duration.fill("24");
    await duration.press("Tab");
    await finance.getByRole("button", { name: /Conclusion/ }).first().click();
    for (const [button, name] of [["PDF de présentation", "credit-court-plan.pdf"], ["Word", "credit-court-plan.docx"]]) {
      const pending = finance.waitForEvent("download", { timeout: 45000 });
      await finance.getByRole("button", { name: button, exact: true }).click();
      await (await pending).saveAs(output + "/" + name);
    }
    console.log("B01/E01/E03 : échéancier court, rapport enregistré et daté, PDF bancaire, PDF de présentation et Word.");
    await finance.getByRole("button", { name: "Retour à l’accueil", exact: true }).first().click();
    const negative = { ...short, data: { ...short.data, rawMaterialsCostMode: "percentage", rawMaterialsCostPercentage: 110,
      manualProjections: { 0: { personnelCost: 11000, amortization: 3000 } } } };
    await finance.locator("input[type=file]").setInputFiles({ buffer: Buffer.from(JSON.stringify(negative)), mimeType: "application/json", name: "marge-negative.json" });
    await finance.getByRole("button", { name: "Confirmer le remplacement" }).click();
    await finance.getByRole("button", { name: /Rentabilité/ }).first().click();
    await finance.getByText(/Seuil inatteignable selon les hypothèses/).waitFor(timeout);
    await finance.getByText("TRI non calculable", { exact: true }).waitFor(timeout);
    await finance.getByRole("button", { name: /Conclusion/ }).first().click();
    for (const [button, name] of [["PDF de présentation", "marge-negative.pdf"], ["Word", "marge-negative.docx"]]) {
      const pending = finance.waitForEvent("download", { timeout: 45000 });
      await finance.getByRole("button", { name: button, exact: true }).click();
      await (await pending).saveAs(output + "/" + name);
    }
    console.log("E02/E03 : marge négative, seuil inatteignable, TRI non calculable et éditions avec ajustements.");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
