const { chromium } = require(process.env.BTS_PLAYWRIGHT_MODULE || "playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const origin = process.env.BTS_TEST_URL || "http://127.0.0.1:4186";
const output = process.env.BTS_QA_OUTPUT || ".tmp-home-recette";
const widths = [320, 390, 768, 1024, 1440];
const storageKey = "bpg_draft_data";
const labels = {
  fr: { create: "Créer un nouveau plan d’affaires", resume: "Reprendre un plan d’affaires", about: "À propos" },
  ar: { create: "إعداد مخطط أعمال جديد", resume: "استئناف إعداد مخطط الأعمال", about: "حول المنصة" },
};

const draft = page => page.evaluate(key => localStorage.getItem(key), storageKey);
const snapshot = (page, name, fullPage = false) => page.screenshot({
  path: path.join(output, name + ".png"), animations: "disabled", fullPage,
});

async function verifyLayout(page, width) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
  const brand = page.locator(".bpg-brand-mark");
  assert.ok(await brand.evaluate(image => image.complete && image.naturalWidth > 0));
  const bounds = await brand.boundingBox();
  assert.ok(bounds.width >= 32 && bounds.x >= 0 && bounds.x + bounds.width <= width);
}

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.BTS_CHROMIUM });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    await context.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(origin + "/app");

    const nav = page.getByRole("navigation");
    const footer = page.getByRole("contentinfo");
    const create = page.getByRole("link", { name: labels.fr.create });
    await create.waitFor();
    assert.equal(await page.getByRole("button", { name: labels.fr.resume }).count(), 0);
    await snapshot(page, "apres-accueil-1440");
    await page.keyboard.press("Tab");
    assert.equal(await page.locator(":focus").getAttribute("href"), "#bpg-main");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    assert.equal(await page.locator(":focus").textContent(), labels.fr.create);
    assert.equal(await create.evaluate(element => getComputedStyle(element).outlineStyle), "solid");
    await page.keyboard.press("Enter");
    assert.equal(await page.locator(":focus").getAttribute("id"), "study-models");
    await page.keyboard.press("Tab");
    assert.match(await page.locator(":focus").textContent(), /Créer une étude succincte/);
    await page.keyboard.press("Enter");
    const promoter = page.locator("#promoterName");
    await promoter.fill("Promotrice fictive");
    await page.waitForFunction(key => JSON.parse(localStorage.getItem(key))?.data.promoterName === "Promotrice fictive", storageKey);
    assert.equal(JSON.parse(await draft(page)).data.studyModel, "bts_simplified");
    assert.equal(await page.getByRole("dialog").count(), 0);

    await nav.getByRole("link", { name: labels.fr.about }).click();
    await page.getByRole("heading", { name: "À propos de Business Plan Generator" }).waitFor();
    assert.equal(await page.locator(":focus").getAttribute("id"), "bpg-main");
    assert.equal(await promoter.isVisible(), false);
    await page.getByRole("link", { name: "Retour au dossier" }).click();
    assert.equal(await promoter.inputValue(), "Promotrice fictive");
    await page.locator(".bpg-sidebar li button").nth(2).click();
    await page.getByRole("heading", { level: 1, name: "Le projet", exact: true }).waitFor();
    await page.locator("label").filter({ hasText: /^Titre du projet$/i }).locator("xpath=following::input[1]").fill("Atelier Atlas");
    await page.waitForFunction(key => JSON.parse(localStorage.getItem(key))?.data.projectTitle === "Atelier Atlas", storageKey);
    await page.getByRole("button", { name: "Retour à l’accueil" }).click();
    const saved = await draft(page);
    const resume = page.getByRole("button", { name: labels.fr.resume });
    await resume.waitFor();
    await page.locator(".bpg-cover-draft").getByText("Atelier Atlas").waitFor();
    await page.locator(".bpg-cover-draft").getByText(/Dernière sauvegarde/).waitFor();
    await page.locator(".bpg-cover-draft").getByText(/Étape 3 sur 9/).waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    await snapshot(page, "apres-brouillon-390", true);

    await create.click();
    await page.getByRole("button", { name: "Créer une étude détaillée" }).click();
    const dialog = page.getByRole("dialog");
    const [backup] = await Promise.all([
      page.waitForEvent("download"), dialog.getByRole("button", { name: "Télécharger une copie JSON" }).click(),
    ]);
    await backup.saveAs(path.join(output, "brouillon.json"));
    assert.equal(JSON.parse(fs.readFileSync(path.join(output, "brouillon.json"))).data.projectTitle, "Atelier Atlas");
    await dialog.getByRole("button", { name: "Garder mon brouillon" }).click();
    assert.equal(await draft(page), saved);
    await resume.click();
    await page.getByRole("heading", { level: 1, name: "Le projet", exact: true }).waitFor();
    await page.getByRole("button", { name: "Retour à l’accueil" }).click();

    const importAction = page.getByRole("button", { name: /Importer un dossier PDF ou JSON/ });
    const [picker] = await Promise.all([page.waitForEvent("filechooser"), importAction.click()]);
    await picker.setFiles(path.join(output, "brouillon.json"));
    await dialog.getByRole("button", { name: "Annuler" }).click();
    assert.equal(JSON.parse(await draft(page)).data.projectTitle, "Atelier Atlas");
    await page.getByRole("region", { name: /Autres façons/ }).getByRole("button", { name: /Explorer un exemple/ }).click();
    await page.locator(".bpg-step-heading").waitFor();
    assert.equal(JSON.parse(await draft(page)).data.projectTitle, "Atelier Atlas");
    await page.getByRole("button", { name: "Retour à l’accueil" }).click();
    await page.getByRole("region", { name: /Autres façons/ }).getByRole("button", { name: /Guide utilisateur/ }).click();
    await page.getByRole("heading", { name: "Guide utilisateur de Business Plan Generator" }).waitFor();
    await page.getByRole("link", { name: "Retour à l’accueil" }).click();
    await footer.getByRole("button", { name: "Confidentialité des données" }).click();
    await dialog.getByRole("heading", { name: "Confidentialité des données" }).waitFor();
    await page.keyboard.press("Escape");

    for (const [language, text] of Object.entries(labels)) {
      await nav.getByRole("combobox").selectOption(language);
      assert.equal(await page.locator("html").getAttribute("dir"), language === "fr" ? "ltr" : "rtl");
      for (const width of widths) {
        await page.setViewportSize({ width, height: width <= 390 ? 844 : 1000 });
        await page.getByRole("link", { name: text.create }).waitFor();
        await page.getByRole("button", { name: text.resume }).waitFor();
        await verifyLayout(page, width);
        await (width === 390 ? footer : nav).getByRole("link", { name: text.about }).click();
        assert.equal(await nav.getByRole("link", { name: text.about }).getAttribute("aria-current"), "page");
        assert.equal(await page.locator(".bpg-about-capabilities li").count(), 4);
        await page.locator(".bpg-about h3").getByText(language === "fr" ? "Mohamed Habib CHERIF" : "محمد الحبيب الشريف").waitFor();
        await verifyLayout(page, width);
        if (language === "fr" && width === 1440) await snapshot(page, "apres-a-propos-1440", true);
        if (language === "ar" && width === 390) {
          await nav.getByRole("button", { name: /الداكن/ }).click();
          await page.waitForFunction(() => document.documentElement.classList.contains("dark"));
          await snapshot(page, "apres-a-propos-ar-sombre-390", true);
        }
        await page.locator(".bpg-about").getByRole("link").click();
        assert.equal(JSON.parse(await draft(page)).data.projectTitle, "Atelier Atlas");
      }
    }

    await page.goto(origin + "/a-propos");
    await page.getByRole("heading", { level: 1, name: /حول منصة/ }).waitFor();
    for (const icon of await page.locator('link[rel="icon"]').evaluateAll(links => links.map(link => link.href))) {
      const response = await context.request.get(icon);
      assert.equal(response.status(), 200);
      assert.match(response.headers()["content-type"], /^image\//);
    }
    assert.equal(await page.locator('meta[name="author"]').getAttribute("content"), "Mohamed Habib CHERIF");

    await nav.getByRole("combobox").selectOption("fr");
    await page.locator(".bpg-about").getByRole("link").click();
    await create.click();
    await page.getByRole("button", { name: "Créer une étude détaillée" }).click();
    const otherTab = await context.newPage();
    await otherTab.goto(origin + "/app");
    await otherTab.evaluate(key => {
      const saved = JSON.parse(localStorage.getItem(key));
      saved.data.projectTitle = "Modification dans un autre onglet";
      localStorage.setItem(key, JSON.stringify(saved));
    }, storageKey);
    await dialog.getByRole("button", { name: "Remplacer et créer" }).click();
    await promoter.waitFor();
    await page.waitForFunction(() => Object.keys(localStorage).some(key => {
      if (!key.startsWith("bpg_draft_recovery:")) return false;
      const { data } = JSON.parse(localStorage.getItem(key));
      return data.studyModel === "bts_detailed" && data.projectTitle === "";
    }));
    assert.equal(JSON.parse(await draft(page)).data.projectTitle, "Modification dans un autre onglet");
    await otherTab.close();
    assert.deepEqual(errors, []);
    console.log("Accueil et À propos · clavier, création, reprise, protection, import, exemple, 5 largeurs FR/AR et icônes vérifiés.");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
