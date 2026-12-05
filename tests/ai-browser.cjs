const assert = require("node:assert/strict");
const { chromium } = require(process.env.BTS_PLAYWRIGHT_MODULE || "playwright");
const { buildSync } = require("esbuild");

const { outputFiles: [bundle] } = buildSync({
  stdin: { loader: "ts", resolveDir: process.cwd(), contents: 'export * from "./src/data/demoData";' },
  bundle: true, platform: "node", format: "cjs", write: false, define: { "import.meta.env": "{}" },
});
const fixture = { exports: {} };
new Function("module", "require", bundle.text)(fixture, require);

const origin = process.env.BTS_TEST_URL || "http://127.0.0.1:4305";
const copy = {
  fr: {
    settings: "Mode Expert", load: "Charger Puter.js", signIn: "Se connecter à Puter", test: "Tester la connexion",
    tested: "Réponse textuelle reçue", propose: "Proposer un texte", send: /(?:Autoriser|Confirmer) et envoyer/,
    use: "Utiliser ce texte", keep: "Garder mon texte", quota: /crédits insuffisants/, check: "Vérifier la correction",
    conclusion: "Notre projet répond aux besoins des artisans de la région.\n\nNous suivrons les commandes et la qualité de notre travail.",
    advice: "Le projet s’appuie sur une offre adaptée à la demande locale.\n\nLes hypothèses commerciales doivent être vérifiées.\n\nLe financement paraît justifié, sous réserve de confirmer la demande.",
  },
  ar: {
    settings: "وضع الخبير", load: "تحميل Puter.js", signIn: "تسجيل الدخول إلى Puter", test: "اختبار الاتصال",
    tested: "تم تلقّي ردّ نصي", propose: "اقتراح نص", send: /(?:السماح والإرسال|تأكيد وإرسال)/,
    use: "استخدام هذا النص", keep: "الاحتفاظ بنصّي", quota: /عدم كفاية الرصيد/, check: "التحقّق من التصحيح",
    conclusion: "نحرص في ورشتنا على تقديم أثاث ملائم لحاجات الحرفاء.\n\nونلتزم بمتابعة الأعمال وتحسين جودة الخدمة.",
    advice: "يتلاءم نشاط الورشة مع خبرة الباعثة.\n\nتحتاج فرضيات المبيعات إلى التثبت.\n\nيوصى بالتمويل شريطة تأكيد الطلب ومراجعة الفرضيات.",
  },
};

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.BTS_CHROMIUM });
  try {
    for (const [language, labels] of Object.entries(copy)) {
      const context = await browser.newContext({ viewport: { width: language === "ar" ? 390 : 1440, height: 900 } });
      await context.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
      await context.addInitScript(({ language, data }) => {
        localStorage.setItem("bpg_interface_language", language);
        localStorage.setItem("PREFERRED_AI_PROVIDER", "puter");
        if (!localStorage.getItem("bpg_draft_data")) {
          localStorage.setItem("bpg_draft_data", JSON.stringify({ data, version: "2.0.0", step: 10 }));
          localStorage.setItem("bpg_draft_step", "10");
        }
        sessionStorage.setItem("bpg_show_form", "true");
      }, { language, data: fixture.exports.createDemoProject(language) });
      await context.route("https://js.puter.com/v2/", route => route.fulfill({
        contentType: "text/javascript",
        body: `let signedIn = false; window.aiCalls = []; window.puter = {
          auth: { isSignedIn: () => signedIn, signIn: async () => { signedIn = true; } },
          ai: { chat: async (prompt, options) => {
            window.aiCalls.push({ prompt, model: options.model, fallback: options.fallback });
            if (window.aiQuota) throw { error: { code: 'insufficient_funds' } };
            const texte = prompt.includes('conseiller indépendant') ? ${JSON.stringify(labels.advice)} : ${JSON.stringify(labels.conclusion)};
            const content = prompt === 'Réponds uniquement par le mot OK.' ? 'OK' : window.aiInvalid ? texte + ' 98761 TND' : texte;
            return { message: { content }, model: options.model };
          } }
        };`,
      }));
      const page = await context.newPage();
      await page.goto(origin);
      const dialog = page.getByRole("dialog");
      await page.getByRole("button", { name: labels.settings, exact: true }).click();
      await dialog.getByRole("button", { name: labels.load, exact: true }).click();
      await dialog.getByRole("button", { name: labels.signIn, exact: true }).click();
      const calls = () => page.evaluate(() => window.aiCalls);
      assert.equal((await calls()).length, 0);
      await dialog.getByRole("button", { name: labels.test, exact: true }).click();
      await dialog.getByText(labels.tested, { exact: false }).waitFor();
      assert.equal((await calls())[0].prompt, "Réponds uniquement par le mot OK.");
      assert.match((await calls())[0].model, /:free$/);
      assert.equal((await calls())[0].fallback, false);
      await page.keyboard.press("Escape");

      for (const champ of ["conclusion", "editorAdvice"]) {
        const textarea = page.locator("#" + champ);
        const propose = textarea.locator("..").getByRole("button", { name: labels.propose, exact: true });
        const before = await textarea.inputValue();
        const expected = champ === "conclusion" ? labels.conclusion : labels.advice;
        const count = (await calls()).length;
        await propose.click();
        assert.equal((await calls()).length, count);
        if (champ === "conclusion") {
          await page.evaluate(() => { window.aiQuota = true; });
          await dialog.getByRole("button", { name: labels.send }).click();
          await dialog.getByRole("alert").filter({ hasText: labels.quota }).waitFor();
          assert.equal((await calls()).length, count + 1);
          assert.equal(await textarea.inputValue(), before);
          await page.evaluate(() => { window.aiQuota = false; });
        }
        if (champ === "editorAdvice") {
          await page.evaluate(() => { window.aiInvalid = true; });
          await dialog.getByRole("button", { name: labels.send }).click();
          const correction = dialog.locator("#editorAdvice-rejected");
          await correction.waitFor();
          assert.equal(await textarea.inputValue(), before);
          const rejectedCalls = (await calls()).length;
          await correction.fill(expected);
          await dialog.getByRole("button", { name: labels.check, exact: true }).click();
          await dialog.getByRole("checkbox").check();
          await dialog.getByRole("button", { name: labels.use, exact: true }).click();
          assert.equal((await calls()).length, rejectedCalls);
          assert.equal(await textarea.inputValue(), expected);
          await page.waitForFunction(expected => JSON.parse(localStorage.getItem("bpg_draft_data")).data.editorAdvice === expected, expected);
          continue;
        }
        await dialog.getByRole("button", { name: labels.send }).click();
        await dialog.getByRole("checkbox").waitFor({ timeout: 8000 }).catch(async error => {
          const alert = await dialog.getByRole("alert").allTextContents();
          throw new Error(`${language}/${champ}: ${alert.join(" · ") || error.message}`);
        });
        assert.equal(await dialog.getByRole("button", { name: labels.use, exact: true }).isEnabled(), false);
        const acceptedCalls = (await calls()).length;
        await dialog.getByRole("button", { name: labels.keep, exact: true }).click();
        await propose.click();
        await dialog.getByRole("checkbox").check();
        await dialog.getByRole("button", { name: labels.use, exact: true }).click();
        assert.equal((await calls()).length, acceptedCalls);
        assert.equal(await textarea.inputValue(), expected);
        await page.waitForFunction(({ champ, expected }) => JSON.parse(localStorage.getItem("bpg_draft_data")).data[champ] === expected, { champ, expected });
      }
      await page.reload();
      assert.equal(await page.locator("#editorAdvice").inputValue(), labels.advice);
      await context.close();
      console.log(`Puter simulé · ${language} · connexion, quota, consentement, cache, avis, conclusion et sauvegarde`);
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
