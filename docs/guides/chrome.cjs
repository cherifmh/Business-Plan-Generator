const { chromium } = require(process.env.BTS_PLAYWRIGHT_MODULE || "playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { PDFDocument } = require("pdf-lib");

const origin = process.env.BTS_TEST_URL || "http://127.0.0.1:4197";
const root = path.resolve(__dirname, "../..");
const output = path.join(root, "public/guides");
const mode = process.argv[2];
const pdfName = language => `Business-Plan-Generator-Guide-Utilisateur-${language.toUpperCase()}.pdf`;
const labels = {
  fr: { short: "Explorer un exemple succinct", bank: "Analyse bancaire", pdf: "PDF de présentation", name: "Mohamed Habib CHERIF" },
  ar: { short: "استكشاف مثال لدراسة مختصرة", bank: "التحليل البنكي", pdf: "PDF للعرض", name: "محمد الحبيب الشريف" },
};

async function step(page, id) {
  const buttons = page.locator(".bpg-sidebar ol button");
  await buttons.first().waitFor();
  const count = await buttons.count();
  await buttons.nth(id - (count === 9 && id > 7 ? 2 : 1)).click();
}

async function shot(page, language, file, selection, marks = [], maxHeight, annotate = true) {
  await selection.scrollIntoViewIfNeeded();
  const targets = annotate ? [selection, ...marks] : [];
  for (const [index, element] of targets.entries()) {
    await element.evaluate((target, number) => {
      const mark = document.createElement("span");
      mark.dataset.guideMark = "";
      mark.textContent = String(number);
      mark.style.cssText = "position:absolute;inset-block-start:3px;inset-inline-end:4px;z-index:10;width:23px;height:23px;display:grid;place-items:center;background:#125951;color:white;border:2px solid white;box-shadow:0 0 0 1px #125951;border-radius:50%;font:bold 13px sans-serif;pointer-events:none";
      target.dataset.guidePosition = target.style.position;
      target.dataset.guideOutline = target.style.outline;
      target.style.position = "relative";
      target.style.outline = "2px solid #125951";
      target.style.outlineOffset = "-2px";
      target.prepend(mark);
    }, index + 1);
  }
  const style = await selection.evaluate((target, height) => {
    const original = target.getAttribute("style");
    if (height) Object.assign(target.style, { maxHeight: height + "px", overflow: "hidden" });
    return original;
  }, maxHeight);
  try {
    await selection.screenshot({ path: path.join(output, "captures", `${language}-${file}.jpg`), quality: 91, animations: "disabled" });
  } finally {
    if (style !== null) await selection.evaluate((target, original) => target.setAttribute("style", original), style);
    await page.locator("[data-guide-mark]").evaluateAll(items => items.forEach(mark => {
      const target = mark.parentElement;
      target.style.position = target.dataset.guidePosition;
      target.style.outline = target.dataset.guideOutline;
      target.style.removeProperty("outline-offset");
      delete target.dataset.guidePosition;
      delete target.dataset.guideOutline;
      mark.remove();
    }));
  }
}

async function captureUpdated(page, language) {
  await page.locator(".bpg-choice").nth(1).click();
  await step(page, 4);
  const fields = page.locator("[data-working-capital-rationale]");
  const hypotheses = fields.locator(".bpg-credit-detail summary").first();
  await shot(page, language, "credit", fields, [hypotheses]);
  await step(page, 6);
  await shot(page, language, "financing", page.locator("[data-financing-loan]"), [], undefined, false);
  await captureMarket(page, language);
}

async function captureMarket(page, language) {
  await step(page, 7);
  const field = page.locator("#marketStudy");
  await field.fill("");
  const block = field.locator("..");
  const propose = block.getByRole("button", { name: language === "ar" ? "اقتراح نص" : "Proposer un texte", exact: true });
  await propose.waitFor();
  await shot(page, language, "market", block, [propose.locator("..")]);
}

async function captureAI(page, language) {
  await page.locator(".bpg-choice").nth(1).click();
  await page.getByRole("button", { name: language === "ar" ? "وضع الخبير" : "Mode Expert", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("label[for=puter]").click();
  await shot(page, language, "ai", dialog.locator("[data-puter-settings]"), [], undefined, false);
}

async function capture(page, language) {
  const copy = labels[language];
  await fs.mkdir(path.join(output, "captures"), { recursive: true });
  await fs.mkdir(path.join(output, "examples"), { recursive: true });
  const short = page.getByRole("button", { name: copy.short, exact: true });
  await shot(page, language, "home", page.locator("#study-models"), [short]);
  await page.locator(".bpg-choice").nth(1).click();
  await step(page, 2);
  const diploma = await page.locator("input").evaluateAll(inputs => inputs.findIndex(input => /Brevet en menuiserie|شهادة في النجارة/.test(input.value)));
  assert.ok(diploma >= 0);
  await shot(page, language, "qualifications", page.locator("input").nth(diploma).locator("../.."));
  await step(page, 4);
  const fields = page.locator("[data-working-capital-rationale]");
  await shot(page, language, "credit", fields, [fields.locator(".bpg-credit-detail summary").first()]);
  await step(page, 10);
  await page.getByRole("button", { name: copy.bank, exact: true }).click();
  const bank = page.getByRole("dialog");
  await bank.waitFor();
  await shot(page, language, "bank", bank, [], 310);
  await page.keyboard.press("Escape");
  const pdf = page.getByRole("button", { name: copy.pdf, exact: true });
  await shot(page, language, "exports", pdf.locator("../.."));
  await page.locator(".bpg-brand").click();
  await short.click();
  await step(page, 6);
  const table = page.locator("table").filter({ has: page.locator("#equipment-0-price") });
  await shot(page, language, "investment", table.locator(".."), [page.locator("#equipment-0-price").locator("..").first()]);
  await step(page, 8);
  await shot(page, language, "operating", page.locator(".bpg-profitability table").first().locator(".."), [], 245);
  await step(page, 10);
  const pending = page.waitForEvent("download", { timeout: 60000 });
  await pdf.click();
  await (await pending).saveAs(path.join(output, "examples", `${language}-mosaique.pdf`));
  await page.setViewportSize({ width: 390, height: 844 });
  await shot(page, language, "mobile", page.locator(".bpg-step-mobile"));
}

async function print(page, language) {
  await page.goto(origin + "/guide?print=1");
  const document = page.locator(".guide-edition");
  await document.waitFor();
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(Array.from(document.querySelectorAll(".guide img"), image => image.decode()));
    document.title = document.querySelector(".guide h1").textContent;
  });
  assert.equal(await document.locator(".guide-chapter").count(), 21);
  const font = "font-family:Arial,sans-serif;font-size:8px;color:#355450";
  const bytes = await page.pdf({
    preferCSSPageSize: true, printBackground: true,
    outline: true, tagged: true, displayHeaderFooter: true,
    headerTemplate: `<div style="${font};margin-inline:15mm;width:100%;border-bottom:1px solid #b4c6c2">Business Plan Generator</div>`,
    footerTemplate: `<div style="${font};width:100%;text-align:center"><span class="pageNumber"></span> / <span class="totalPages"></span></div>`,
  });
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  pdf.setAuthor(labels[language].name);
  pdf.setLanguage(language);
  await fs.writeFile(path.join(output, pdfName(language)), await pdf.save());
}

async function verify(page, language) {
  const response = await page.goto(origin + "/guide");
  assert.equal(response.status(), 200, "Accès direct à /guide");
  const guide = page.locator(".guide");
  await guide.waitFor();
  assert.equal(await guide.getAttribute("dir"), language === "ar" ? "rtl" : "ltr");
  await guide.locator("img").evaluateAll(images => Promise.all(images.map(image => image.decode())));
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Débordement ${language} ${width}`);
  }
  const toc = guide.locator(".guide-toc-wide");
  const link = toc.locator('a[href="#investissement"]');
  await link.focus();
  await page.keyboard.press("Enter");
  await page.waitForURL(/#investissement$/);
  assert.equal(await page.evaluate(() => document.activeElement.id), "investissement");
  await guide.locator("input[type=search]").fill(language === "ar" ? "فسيفساء" : "Mosaïque");
  assert.ok(await guide.locator(".guide-chapter").count() < 21);
  assert.ok(await guide.locator(".guide-chapter").count() > 1);
  for (const lang of ["fr", "ar"]) {
    const [file] = await Promise.all([page.waitForEvent("download"), guide.locator(`a[download][lang=${lang}]`).click()]);
    assert.equal(file.suggestedFilename(), pdfName(lang));
    const buffer = await fs.readFile(await file.path());
    assert.equal(buffer.subarray(0, 5).toString(), "%PDF-");
    assert.deepEqual(buffer, await fs.readFile(path.join(output, pdfName(lang))));
  }
  await guide.locator("input[type=search]").clear();
  const example = await guide.locator('a[href*="/guides/examples/"]').getAttribute("href");
  const exampleResponse = await page.request.get(origin + example);
  assert.equal((await exampleResponse.body()).subarray(0, 5).toString(), "%PDF-");
  await page.locator('.bpg-header a[href="/a-propos"]').click();
  await page.locator(".bpg-about").waitFor();
  assert.ok((await page.locator(".bpg-about").innerText()).includes(labels[language].name));
  assert.ok((await page.locator(".bpg-footer").innerText()).includes(labels[language].name));
  assert.doesNotMatch(await page.locator(".bpg-about").innerText(), /مستشار رئيسي/);
  await page.locator('.bpg-footer a[href="/guide"]').click();
  await guide.waitFor();
  const languageSelect = page.locator(".bpg-header select");
  await languageSelect.selectOption(language === "ar" ? "fr" : "ar");
  assert.equal(await guide.getAttribute("dir"), language === "ar" ? "ltr" : "rtl");
  await languageSelect.selectOption(language);
  await page.locator(".bpg-brand").click();
  await page.locator("#study-models article").last().getByRole("button").click();
  await step(page, 4);
  const draft = await page.locator("#loanPurpose").inputValue();
  await page.locator("#loanPurpose").fill(draft + " — 2026");
  await page.waitForFunction(() => localStorage.getItem("bpg_draft_data")?.includes(" — 2026"));
  await page.locator('.bpg-editor a[href="/guide#espace"]').click();
  await guide.waitFor();
  await guide.locator('.guide-actions a[href="/app"]').click();
  assert.equal(await page.locator("#loanPurpose").inputValue(), draft + " — 2026");
}

(async () => {
  if (!["captures", "captures-updated", "captures-market", "captures-ai", "pdf", "verify"].includes(mode)) throw new Error("Commande attendue : captures, captures-updated, captures-market, captures-ai, pdf ou verify.");
  const browser = await chromium.launch({ executablePath: process.env.BTS_CHROMIUM });
  try {
    for (const language of ["fr", "ar"]) {
      const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 });
      await context.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
      await context.addInitScript(lang => localStorage.setItem("bpg_interface_language", lang), language);
      const page = await context.newPage();
      page.setDefaultTimeout(12000);
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.goto(origin + "/app");
      if (mode === "captures-updated") await captureUpdated(page, language);
      if (mode === "captures-market") {
        await page.locator(".bpg-choice").nth(1).click();
        await captureMarket(page, language);
      }
      if (mode === "captures-ai") await captureAI(page, language);
      if (mode === "captures") await capture(page, language);
      if (mode === "pdf") await print(page, language);
      if (mode === "verify") await verify(page, language);
      assert.deepEqual(errors, []);
      console.log(`${mode} · ${language}`);
      await context.close();
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
