const { chromium } = require(process.env.BTS_PLAYWRIGHT_MODULE || "playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { PDFDocument } = require("pdf-lib");
const dir = process.env.BTS_QA_OUTPUT || ".tmp-bts-recette";
const origin = process.env.BTS_TEST_URL || "http://127.0.0.1:4186";
const readDraft = page => page.evaluate(() => {
  const record = JSON.parse(localStorage.getItem("bpg_draft_data"));
  return record?.data ?? record;
});

async function verifyFinancingAndMarket(browser) {
  const labels = {
    fr: ["Montant du crédit bancaire (DT)", "Durée du crédit (mois)", "Taux d’intérêt annuel (%)"],
    ar: ["مبلغ القرض البنكي (د.ت)", "مدة القرض (بالأشهر)", "نسبة الفائدة السنوية (%)"],
  };
  for (const [language, names] of Object.entries(labels)) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    await context.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    await context.addInitScript(lang => localStorage.setItem("bpg_interface_language", lang), language);
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    try {
      await page.goto(origin + "/app");
      await page.locator("#study-models article").last().getByRole("button").first().click();
      const go = async step => {
        const mobile = page.locator(".bpg-step-mobile select");
        if (await mobile.isVisible()) await mobile.selectOption(String(step));
        else await page.locator(".bpg-sidebar ol button").nth(step - 1).click();
      };
      const financing = page.locator("[data-financing-loan]");
      const [amount, duration, rate] = names.map(name => financing.getByRole("textbox", { name, exact: true }));
      const edit = async (field, value) => {
        await field.fill(value);
        await field.press("Tab");
      };
      const interest = page.locator('[data-comparison="schedule"] tbody tr').first().locator("td").nth(2);
      const repaymentYears = async () => {
        const principals = await page.locator('[data-comparison="schedule"] tbody td:nth-child(2)').allTextContents();
        return principals.filter(value => !/^0\b/u.test(value.trim())).length;
      };
      await go(6);
      for (const field of [amount, duration, rate]) {
        await field.waitFor({ state: "visible" });
        assert.equal(await field.inputValue(), "");
        assert.equal(await field.isEditable(), true);
      }
      await financing.screenshot({ path: dir + "/apres-" + language + "-credit.png" });
      await edit(duration, "24");
      await edit(rate, "0");
      await go(8);
      assert.equal(await interest.count(), 0);
      await go(6);
      await edit(amount, "0");
      assert.equal(await duration.inputValue(), "24");
      assert.equal(await rate.inputValue(), "0");
      await go(8);
      assert.equal(await interest.count(), 0);
      await go(6);
      await edit(amount, "48000");
      await go(8);
      assert.equal(await repaymentYears(), 2);
      assert.match(await interest.innerText(), /^0\b/u);
      await go(6);
      await edit(duration, "36");
      await go(8);
      assert.equal(await repaymentYears(), 3);
      assert.match(await interest.innerText(), /^0\b/u);
      await go(6);
      await edit(rate, "6");
      await go(8);
      assert.equal(await repaymentYears(), 3);
      assert.doesNotMatch(await interest.innerText(), /^0\b/u);
      await go(7);
      const market = page.locator("[data-market-workspace]");
      assert.equal(await market.getByRole("heading", { level: 3 }).count(), 3);
      assert.equal(await market.locator("textarea").count(), 12);
      assert.equal(await market.locator("textarea[aria-describedby]").count(), 12);
      await market.screenshot({ path: dir + "/apres-" + language + "-marche.png" });
      await page.setViewportSize({ width: 390, height: 844 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({ path: dir + "/apres-" + language + "-marche-mobile.png" });
      await go(6);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      for (const field of [amount, duration, rate]) assert.equal(await field.isVisible(), true);
      await financing.screenshot({ path: dir + "/apres-" + language + "-credit-mobile.png" });
      assert.equal(await duration.inputValue(), "36");
      assert.equal(await rate.inputValue(), "6");
      await page.waitForFunction(() => JSON.parse(localStorage.getItem("bpg_draft_data"))?.data?.loanInterestRate === 6);
      const saved = await readDraft(page);
      assert.deepEqual([saved.bankLoan, saved.loanDuration, saved.loanInterestRate], [48000, 36, 6]);
      assert.deepEqual(errors, []);
      console.log("Crédit et marché vérifiés à 1440 et 390 px · " + language);
    } finally {
      await context.close();
    }
  }
}

fs.mkdirSync(dir, {recursive:true});
(async () => {
  const browser = await chromium.launch({executablePath:process.env.BTS_CHROMIUM});
  try {
    if (process.env.BTS_WORKSPACE_ONLY) {
      await verifyFinancingAndMarket(browser);
      return;
    }
    const context = await browser.newContext({viewport:{width:1440,height:1000}});
    await context.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(origin + "/app");
    await page.getByRole("button",{name:"Créer une étude détaillée"}).waitFor();
    await page.screenshot({path:dir+"/accueil.png"});
    await page.locator(".bpg-choice").getByText("Explorer un exemple", {exact:true}).click();
    await page.getByRole("button",{name:/Crédit/}).first().click();
    await page.locator("#workingCapitalJustification").waitFor();
    assert.equal(await page.locator("[data-financing-credit]").count(), 0);
    await page.screenshot({path:dir+"/credit.png"});
    await page.getByRole("button",{name:/Conclusion/}).first().click();
    await page.getByRole("button",{name:"Relire les chiffres",exact:true}).waitFor();
    await page.getByRole("button",{name:"Analyse bancaire",exact:true}).click();
    const analysis = page.getByRole("dialog",{name:/Analyse bancaire/});
    await analysis.getByText(/Score de banquabilité/).first().waitFor();
    await analysis.getByRole("button",{name:"Enregistrer l’analyse"}).click();
    await analysis.getByRole("button",{name:"Analyse enregistrée"}).waitFor();
    const bankPdf = page.waitForEvent("download");
    await analysis.getByRole("button",{name:"Télécharger le rapport PDF"}).click();
    await (await bankPdf).saveAs(dir+"/analyse-bancaire.pdf");
    await page.keyboard.press("Escape");
    if (process.env.BTS_BANK_ONLY) {
      assert.deepEqual(errors,[]);
      console.log("Analyse bancaire : ouverture, score, sauvegarde et téléchargement PDF vérifiés.");
      return;
    }
    for (const [label,name] of [["PDF modifiable","atelier.pdf"],["PDF de présentation","presentation.pdf"],["Word","atelier.docx"],["JSON","atelier.json"]]) {
      console.log("Export demandé",label);
      const start = Date.now();
      const downloaded = page.waitForEvent("download",{timeout:45000});
      await page.getByRole("button",{name:label,exact:true}).click();
      await (await downloaded).saveAs(dir+"/"+name);
      console.log(label, fs.statSync(dir+"/"+name).size, "bytes", Date.now()-start, "ms");
    }
    assert.equal(await page.evaluate(()=>localStorage.getItem("bpg_draft_data")),null);
    await page.getByRole("button",{name:"Mon espace"}).click();
    await page.locator("input[type=file]").setInputFiles(dir+"/atelier.pdf");
    await page.getByRole("button",{name:"Ouvrir ce dossier"}).click();
    await page.getByRole("button",{name:/Crédit/}).first().click();
    assert.match(await page.locator("#loanPurpose").inputValue(), /48 000/);
    await page.locator("#loanPurpose").fill("Modification après ouverture du PDF");
    await page.locator(".bpg-sidebar ol button").nth(5).click();
    await page.locator("[data-financing-credit]").waitFor();
    const value = page.locator(".bpg-financing-grid").getByRole("textbox", {name:"Montant du crédit bancaire (DT)",exact:true});
    await value.click();
    await value.fill("61000");
    await value.press("Tab");
    await page.getByRole("button",{name:/Conclusion/}).first().click();
    const pending = page.waitForEvent("download");
    await page.getByRole("button",{name:"JSON",exact:true}).click();
    await (await pending).saveAs(dir+"/rouvert.json");
    const edited = JSON.parse(fs.readFileSync(dir+"/rouvert.json")).data;
    assert.match(JSON.parse(fs.readFileSync(dir+"/rouvert.json")).auditReport, /Score de banquabilité/);
    assert.equal(Object.hasOwn(edited, "loanAmount"), false);
    assert.equal(edited.bankLoan,61000);
    assert.match(edited.loanPurpose,/Modification/);
    await page.getByRole("button",{name:"Mon espace"}).click();
    await page.setViewportSize({width:390,height:844});
    await page.getByRole("button",{name:"Reprendre un plan d’affaires"}).waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
    await page.screenshot({path:dir+"/reprise-mobile.png"});
    await page.locator("input[type=file]").setInputFiles(dir+"/presentation.pdf");
    await page.getByText(/contient du texte/).waitFor();
    await page.screenshot({path:dir+"/import-pdf-mobile.png"});
    await page.getByRole("button",{name:"Annuler",exact:true}).click();
    assert.equal((await readDraft(page)).bankLoan,61000);
    await page.locator("input[type=file]").setInputFiles(dir+"/presentation.pdf");
    await page.getByText(/contient du texte/).waitFor();
    await page.getByRole("textbox",{name:"Titre du projet",exact:true}).fill("Atelier Atlas repris du PDF");
    await page.getByRole("textbox",{name:"Crédit bancaire (TND)",exact:true}).fill("62000");
    await page.getByRole("button",{name:"Confirmer le remplacement"}).click();
    await page.getByRole("button",{name:"Retour à l’accueil",exact:true}).first().click();
    await page.getByText("Atelier Atlas repris du PDF",{exact:true}).waitFor();
    assert.equal((await readDraft(page)).bankLoan,62000);
    const scan = await PDFDocument.create();
    scan.addPage();
    await page.locator("input[type=file]").setInputFiles({name:"scan.pdf",mimeType:"application/pdf",buffer:Buffer.from(await scan.save())});
    await page.getByText(/pages numérisées/).waitFor();
    await page.getByRole("button",{name:"Annuler",exact:true}).click();
    await page.locator("input[type=file]").setInputFiles(dir+"/rouvert.json");
    await page.getByRole("button",{name:"Confirmer le remplacement"}).click();
    await page.locator(".bpg-step-mobile select").selectOption("4");
    assert.match(await page.locator("#loanPurpose").inputValue(),/Modification/);
    await page.getByRole("button",{name:"Retour à l’accueil",exact:true}).first().click();
    const old = { projectTitle:"Ancien dossier", loanAmount:42000, bankLoan:45000, investmentTotal:75000, loanJustification:"Ancienne justification sauvegardée",
      "Durée du crédit": "2 ans", "Taux d’intérêt": "0 %", suppliers: "Deux devis reçus.",
      marketingStrategy: "Distribution : Retrait au showroom.\n\nPoint historique : contact à confirmer." };
    await page.locator("input[type=file]").setInputFiles({name:"historique.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(old))});
    const restoreDialog = page.getByRole("dialog");
    await restoreDialog.getByText("Ancien dossier", {exact:true}).waitFor();
    assert.equal(await restoreDialog.locator("select").count(), 0);
    assert.doesNotMatch(await restoreDialog.innerText(), /Quelle année|Quel montant/);
    await page.getByRole("button",{name:"Confirmer le remplacement"}).click();
    await page.setViewportSize({width:1440,height:1000});
    await page.locator(".bpg-sidebar ol button").nth(5).click();
    assert.equal(await page.getByRole("textbox", { name: "Durée du crédit (mois)", exact: true }).inputValue(), "24");
    assert.equal(await page.getByRole("textbox", { name: "Taux d’intérêt annuel (%)", exact: true }).inputValue(), "0");
    await page.locator(".bpg-sidebar ol button").nth(6).click();
    assert.equal(await page.locator("#purchasingBreakdown").inputValue(), "Deux devis reçus.");
    assert.equal(await page.locator("#marketingP3_place").inputValue(), "Retrait au showroom.");
    await page.getByText("Notes commerciales historiques à relire", { exact: true }).click();
    assert.equal(await page.getByText("Point historique : contact à confirmer.", { exact: true }).isVisible(), true);
    await page.getByRole("button",{name:/Conclusion/}).first().click();
    const oldJson = page.waitForEvent("download");
    await page.getByRole("button",{name:"JSON",exact:true}).click();
    await (await oldJson).saveAs(dir+"/historique-valide.json");
    const oldResult = JSON.parse(fs.readFileSync(dir+"/historique-valide.json")).data;
    assert.equal(oldResult.investmentTotal,75000);
    assert.equal(oldResult.loanJustification,old.loanJustification);
    assert.equal(oldResult.bankLoan,45000);
    assert.deepEqual(oldResult.importedLoanAmounts, {loanAmount:42000, bankLoan:45000});
    if (process.env.BTS_HISTORIC_PDF) {
      const source = process.env.BTS_HISTORIC_PDF;
      await page.getByRole("button",{name:"Mon espace"}).click();
      await page.locator("input[type=file]").setInputFiles(source);
      await page.getByText(/PDF avec données intégrées/).waitFor();
      await page.getByRole("button",{name:"Confirmer le remplacement"}).click();
      await page.getByRole("button",{name:/Conclusion/}).first().click();
      const historical = page.waitForEvent("download",{timeout:45000});
      await page.getByRole("button",{name:"PDF modifiable",exact:true}).click();
      await (await historical).saveAs(dir+"/historique-reexport.pdf");
      console.log("PDF historique (avant et après)", fs.statSync(source).size, fs.statSync(dir+"/historique-reexport.pdf").size, "bytes");
      await page.getByRole("button",{name:"Mon espace"}).click();
      await page.locator("input[type=file]").setInputFiles(dir+"/historique-reexport.pdf");
      await page.getByText(/PDF avec données intégrées/).waitFor();
      await page.getByRole("button",{name:"Annuler",exact:true}).click();
    }
    assert.deepEqual(errors,[]);
    console.log("Navigateur : première visite, exemple, 4 exports, reprise/modification PDF, mobile.");
  } catch (error) {
    const page = browser.contexts()[0]?.pages()[0];
    if (page) console.log(await page.locator("body").innerText().then(text => text.slice(-1800)));
    throw error;
  }
  finally { await browser.close(); }
})().catch(error => {console.error(error);process.exitCode=1});
