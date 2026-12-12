const { chromium } = require(process.env.BTS_PLAYWRIGHT_MODULE || "playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const origin = process.env.BTS_TEST_URL || "http://127.0.0.1:4186";
const output = process.env.BTS_QA_OUTPUT || ".tmp-bts-succinct";
const chrome = process.env.BTS_CHROMIUM;
const widths = [320, 360, 390, 768, 1440];
const copy = {
  fr: { demo: "Explorer un exemple succinct", create: "Créer une étude succincte" },
  ar: { demo: "استكشاف مثال لدراسة مختصرة", create: "إعداد دراسة مختصرة" },
};

async function go(page, id) {
  const mobile = page.locator(".bpg-step-mobile select");
  if (await mobile.isVisible()) await mobile.selectOption(String(id));
  else await page.locator(".bpg-sidebar li button").nth(id >= 8 && await page.locator(".bpg-sidebar li").count() === 9 ? id - 2 : id - 1).click();
}

async function capture(page, name) {
  await page.screenshot({ path: path.join(output, name + ".png"), animations: "disabled", fullPage: name.startsWith("accueil") });
}

async function verifyWidth(page, width) {
  await page.evaluate(() => document.fonts.ready);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Débordement à " + width);
}

async function download(page, button, name) {
  const [file] = await Promise.all([page.waitForEvent("download"), button.click()]);
  const target = path.join(output, name);
  await file.saveAs(target);
  assert.ok(fs.statSync(target).size > 100);
  return target;
}

async function openFile(page, file, replaces) {
  await page.locator('input[type="file"]').first().setInputFiles(file);
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: replaces ? "Confirmer le remplacement" : "Ouvrir ce dossier", exact: true }).click();
  await page.locator(".bpg-step-heading").waitFor();
}

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ executablePath: chrome });
  try {
    for (const language of ["fr", "ar"]) {
      const context = await browser.newContext({ viewport: { width: 1440, height: 980 } });
      await context.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
      const page = await context.newPage();
      page.setDefaultTimeout(15000);
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.goto(origin + "/app", { waitUntil: "domcontentloaded", timeout: 60000 });
      await page.locator(".bpg-header select").selectOption(language);
      assert.equal(await page.locator("html").getAttribute("dir"), language === "ar" ? "rtl" : "ltr");
      for (const width of widths) {
        await page.setViewportSize({ width, height: 980 });
        await verifyWidth(page, width);
        if (width === 390 || width === 1440) await capture(page, "accueil-" + language + "-" + width);
      }

      await page.getByRole("button", { name: copy[language].demo, exact: true }).click();
      await page.locator(".bpg-step-heading").waitFor();
      assert.equal(await page.locator(".bpg-sidebar li").count(), 9);
      const documentLanguage = page.locator(".bpg-editor-card select").filter({ has: page.locator('option[value="ar"]') }).first();
      for (const draftLanguage of [language, language === "fr" ? "ar" : "fr", language]) {
        await documentLanguage.selectOption(draftLanguage);
        await go(page, 8);
        const headline = page.locator(".bpg-step-heading");
        assert.match(await headline.textContent(), /Tableau d’exploitation|جدول الاستغلال/u);
        const table = page.locator(".bpg-profitability table").first();
        assert.match(await table.textContent(), /36\s*000\.000/u);
        assert.match(await table.textContent(), /15\s*832\.000/u);
        await go(page, 10);
      }
      for (const width of widths) {
        await page.setViewportSize({ width, height: 980 });
        for (const id of [1, 4, 5, 6, 8, 10]) {
          await go(page, id);
          await verifyWidth(page, width);
          if (id === 4) {
            assert.equal(await page.locator("#workingCapitalJustification").count(), 1);
            assert.equal(await page.locator("[data-financing-credit]").count(), 0);
          }
          if (id === 6) assert.equal(await page.locator("[data-financing-credit] input:visible").count(), 3);
          if ((width === 390 || width === 1440) && [1, 6, 8, 10].includes(id)) {
            await capture(page, "succinct-" + language + "-" + width + "-" + id);
          }
        }
      }
      const exportGroup = page.locator(".bpg-editor-card").getByRole("button", { name: /PDF|Word|JSON/u });
      const backups = {};
      for (const [query, suffix] of [[/PDF.*modifiable|PDF.*قابل/u, "modifiable.pdf"],
        [/PDF.*présentation|PDF.*للعرض/u, "presentation.pdf"], [/^Word$/, "docx"], [/^JSON$/, "json"]]) {
        console.log(language + " · téléchargement " + suffix);
        const target = await download(page, exportGroup.filter({ hasText: query }).first(), language + (suffix.includes(".") ? "-" : ".") + suffix);
        backups[suffix] = target;
      }
      const saved = JSON.parse(fs.readFileSync(backups.json));
      assert.equal(saved.data.studyModel, "bts_simplified");
      assert.equal(saved.data.documentLanguage, language);
      assert.equal(saved.data.equipments[0].priceUnitTTC, 4760);
      assert.equal(saved.data.simplified.annual.otherIncome, 0);
      assert.equal(await page.evaluate(() => localStorage.getItem("bpg_draft_data")), null);

      await page.locator(".bpg-back").click();
      if (language === "fr") {
        await openFile(page, backups["modifiable.pdf"], false);
        await page.locator("#promoterName").fill("Promotrice fictive reprise");
        await page.waitForFunction(() => JSON.parse(localStorage.getItem("bpg_draft_data") || "null")?.data.promoterName === "Promotrice fictive reprise");
        await page.locator(".bpg-back").click();
        await page.getByRole("button", { name: copy.fr.create, exact: true }).click();
        await page.getByRole("button", { name: "Garder mon brouillon" }).click();
        await page.getByRole("button", { name: "Reprendre un plan d’affaires" }).click();
        await page.locator("#promoterName").waitFor();
        assert.equal(await page.locator("#promoterName").inputValue(), "Promotrice fictive reprise");
        await page.locator(".bpg-back").click();
        await openFile(page, backups.json, true);
        assert.equal(await page.locator("#promoterName").inputValue(), saved.data.promoterName);
        await page.locator(".bpg-back").click();
        await page.locator('input[type="file"]').first().setInputFiles(backups["presentation.pdf"]);
        const importDialog = page.getByRole("dialog");
        const model = importDialog.getByLabel(/Confirmez le modèle/);
        assert.equal(await model.inputValue(), "bts_simplified");
        await importDialog.getByRole("button", { name: "Annuler", exact: true }).click();
      }
      if (await page.locator(".bpg-back").isVisible()) await page.locator(".bpg-back").click();
      await page.locator(".bpg-choice").nth(1).click();
      await page.locator(".bpg-step-heading").waitFor();
      assert.equal(await page.locator(".bpg-sidebar li").count(), 10);
      for (const draftLanguage of ["fr", "ar"]) {
        await documentLanguage.selectOption(draftLanguage);
        assert.equal(await page.locator("html").getAttribute("lang"), language);
        assert.equal(await documentLanguage.inputValue(), draftLanguage);
        await go(page, 8);
        assert.match(await page.locator(".bpg-step-heading").textContent(), /Rentabilité|المردودية|الربحية/u);
        await go(page, 10);
      }
      for (const width of widths) {
        await page.setViewportSize({ width, height: 980 });
        for (const id of [1, 6, 8, 10]) {
          await go(page, id);
          await verifyWidth(page, width);
          if (id === 4) {
            assert.equal(await page.locator("#workingCapitalJustification").count(), 1);
            assert.equal(await page.locator("[data-financing-credit]").count(), 0);
          }
          if (id === 6) assert.equal(await page.locator("[data-financing-credit] input:visible").count(), 3);
        }
      }
      await page.locator(".bpg-back").click();
      await page.getByRole("button", { name: copy[language].create, exact: true }).click();
      if (language === "fr") await page.getByRole("button", { name: "Remplacer et créer", exact: true }).click();
      await page.locator("#promoterName").fill("Brouillon fictif de recette");
      await page.waitForFunction(() => {
        const record = JSON.parse(localStorage.getItem("bpg_draft_data") || "null");
        return record?.data.studyModel === "bts_simplified" && record.data.promoterName === "Brouillon fictif de recette";
      });
      await page.locator(".bpg-back").click();
      await page.locator(".bpg-cover-draft").waitFor();
      await page.getByRole("button", { name: language === "ar" ? "استئناف إعداد مخطط الأعمال" : "Reprendre un plan d’affaires" }).click();
      assert.equal(await page.locator("#promoterName").inputValue(), "Brouillon fictif de recette");
      assert.deepEqual(errors, []);
      await context.close();
      console.log(language + " : accueil, étapes, tailles, langues, sorties et sauvegardes vérifiés");
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
