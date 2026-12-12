const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { chromium } = require(process.env.BTS_PLAYWRIGHT_MODULE || "playwright");

let origin = process.env.BTS_TEST_URL;
const output = process.env.BTS_QA_OUTPUT || fs.mkdtempSync(path.join(os.tmpdir(), "bpg-fiscal-"));

async function download(page, label, file) {
  const [downloaded] = await Promise.all([
    page.waitForEvent("download", { timeout: 45000 }),
    page.getByRole("button", { name: label, exact: true }).click(),
  ]);
  await downloaded.saveAs(file);
  assert.ok(fs.statSync(file).size > 100);
}

async function openFile(page, file, button) {
  await page.locator('input[type="file"]').first().setInputFiles(file);
  await page.getByRole("dialog").getByRole("button", { name: button, exact: true }).click();
  await page.locator(".bpg-step-heading").waitFor();
}

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const server = origin ? undefined : await import("vite").then(({ createServer }) => createServer({
    server: { host: "127.0.0.1", port: 0, watch: { ignored: ["**/.tmp*/**", "**/.playwright-mcp/**"] } }, logLevel: "error",
  }));
  if (server) {
    await server.listen();
    origin = "http://127.0.0.1:" + server.httpServer.address().port;
  }
  const browser = await chromium.launch({ executablePath: process.env.BTS_CHROMIUM });
  try {
    for (const [model, language] of [
      ["bts_detailed", "fr"], ["bts_simplified", "ar"], ["bts_detailed", "ar"], ["bts_simplified", "fr"],
    ]) {
      const context = await browser.newContext({ viewport: { width: 1440, height: 950 } });
      await context.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
      const page = await context.newPage();
      page.setDefaultTimeout(20000);
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.goto(origin + "/app", { waitUntil: "domcontentloaded", timeout: 60000 });
      await page.locator(".bpg-header select").waitFor();
      const fixture = await page.evaluate(async ({ model, language }) => {
        const { createDemoProject } = await import("/src/data/demoData.ts");
        const { createProjectBackup } = await import("/src/data/projectModel.ts");
        return createProjectBackup({
          ...createDemoProject(language, model), studyModel: model, documentLanguage: language,
          legalStructure: "PP", referenceYear: 2026, projectionYears: 3, includeYearZero: false,
          manualProjections: { 0: { turnover: 50000 }, 1: { turnover: 75000 }, 2: { turnover: 110000 } },
          cnssTnsSmig: undefined, fiscal: { version: "TN-2026.1", category: "bic",
            regime: "optionnel", optionalElection: true, optionalRural: true, socialScheme: "tns",
            eligibility: { optional: "eligible" }, cnssEffectiveDate: "2026-01-01" },
        });
      }, { model, language });
      const fixturePath = path.join(output, model + "-" + language + "-fixture.json");
      fs.writeFileSync(fixturePath, JSON.stringify(fixture));
      await openFile(page, fixturePath, "Ouvrir ce dossier");
      await page.locator(".bpg-header select").selectOption(language);
      const openOperating = async () => {
        const mobile = page.locator(".bpg-step-mobile select");
        if (await mobile.isVisible()) await mobile.selectOption("8");
        else await page.locator(".bpg-sidebar li button").nth(model === "bts_simplified" ? 6 : 7).click();
        if (model === "bts_simplified") await page.locator(".bpg-profitability > details > summary").click();
        const details = page.getByText(language === "ar" ? "التقديرات الجبائية والاجتماعية" : "Projection fiscale et sociale", { exact: true });
        await details.click();
        const summary = page.locator("summary").filter({ hasText: /2026.*2[\s\u00a0\u202f]000/ });
        await summary.click();
        await page.getByText("2026-04-25", { exact: true }).waitFor();
        assert.match(await page.locator("details[open]").filter({ has: summary }).last().innerText(), /930[.,]347/);
        await page.locator("summary").filter({ hasText: /2028/ }).last().waitFor();
      };
      await openOperating();
      const rural = page.getByLabel(language === "ar" ? /منطقة ريفية أو قرية مؤهلة/u : /zone rurale ou village éligible/u);
      await rural.selectOption("no");
      await page.locator("summary").filter({ hasText: /2026.*4[\s\u00a0\u202f]000/ }).waitFor();
      await rural.selectOption("yes");
      await page.locator("summary").filter({ hasText: /2026.*2[\s\u00a0\u202f]000/ }).waitFor();
      await page.setViewportSize({ width: 390, height: 844 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      await page.locator("summary").filter({ hasText: /2026.*2[\s\u00a0\u202f]000/ }).scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(output, model + "-" + language + "-mobile.png") });
      await page.setViewportSize({ width: 1440, height: 950 });
      await page.locator(".bpg-sidebar li button").last().click();
      const [presentation, recoverable, word, json, banking] = ["presentation.pdf", "modifiable.pdf", "export.docx", "export.json", "banking.pdf"]
        .map(name => path.join(output, model + "-" + language + "-" + name));
      await download(page, language === "ar" ? /PDF.*للعرض/u : "PDF de présentation", presentation);
      await download(page, language === "ar" ? /PDF.*قابل/u : "PDF modifiable", recoverable);
      await download(page, "Word", word);
      await download(page, "JSON", json);
      const saved = JSON.parse(fs.readFileSync(json, "utf8"));
      assert.deepEqual(saved.data.fiscal, fixture.data.fiscal);
      await page.getByRole("button", { name: language === "ar" ? "التحليل البنكي" : "Analyse bancaire", exact: true }).click();
      await download(page, language === "ar" ? "تنزيل التقرير بصيغة PDF" : "Télécharger le rapport PDF", banking);
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: /Mon espace|فضائي/ }).first().click();
      await openFile(page, recoverable, language === "ar" ? "تأكيد الاستبدال" : "Confirmer le remplacement");
      await openOperating();
      assert.deepEqual(errors, []);
      await context.close();
      console.log(model + " · " + language + " · fiscalité, mobile, PDF, Word, JSON, analyse bancaire et réimportation vérifiés");
    }
  } finally {
    await browser.close();
    await server?.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
