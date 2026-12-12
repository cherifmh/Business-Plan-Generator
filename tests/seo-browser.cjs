const assert = require("node:assert/strict");
const { chromium } = require(process.env.BTS_PLAYWRIGHT_MODULE || "playwright");
const origin = process.env.BTS_TEST_URL || "http://127.0.0.1:4186";

async function verifyPublicSite(browser) {
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const sitemap = await context.request.get(origin + "/sitemap.xml");
    assert.equal(sitemap.status(), 200);
    assert.match(sitemap.headers()["content-type"], /xml/);
    const xml = await sitemap.text();
    const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
    assert.equal(urls.length, 25);
    assert.equal(new Set(urls).size, urls.length);
    const routes = new Set(urls.map((url) => new URL(url).pathname));
    assert.ok(routes.has("/") && routes.has("/fr") && routes.has("/ar"));
    const titles = new Set();
    const alternateLinks = new Map();
    const page = await context.newPage();
    assert.equal((await page.goto(origin + "/sitemap.xml")).status(), 200);
    assert.equal(await page.locator("parsererror").count(), 0);
    for (const canonical of urls) {
      const route = new URL(canonical).pathname;
      assert.equal((await page.goto(origin + route)).status(), 200, route);
      assert.equal(await page.locator("h1").count(), 1, route);
      assert.ok(await page.locator("h1").innerText());
      assert.equal(await page.locator('link[rel="canonical"]').getAttribute("href"), canonical);
      assert.match(await page.locator('meta[name="robots"]').getAttribute("content"), /^index/);
      assert.equal(await page.locator('meta[property="og:url"]').getAttribute("content"), canonical);
      assert.match(await page.locator('meta[name="description"]').getAttribute("content"), /\S/);
      assert.match(await page.locator('meta[property="og:image"]').getAttribute("content"), /\/brand\/social-(ar|fr)\.png$/);
      const lang = route.startsWith("/ar") ? "ar-TN" : "fr-TN";
      assert.equal(await page.locator("html").getAttribute("lang"), lang);
      assert.equal(await page.locator("html").getAttribute("dir"), lang === "ar-TN" ? "rtl" : "ltr");
      assert.equal(await page.locator('link[hreflang="fr-TN"],link[hreflang="ar-TN"],link[hreflang="x-default"]').count(), 3);
      const links = await page.locator("link[hreflang]").evaluateAll((nodes) => nodes.map((node) => node.href));
      assert.ok(links.every((url) => routes.has(new URL(url).pathname)));
      alternateLinks.set(canonical, new Set(links));
      assert.ok(JSON.parse(await page.locator('script[type="application/ld+json"]').textContent())["@graph"].length);
      assert.equal(await page.locator('script[src*="puter"],script[src*="/assets/app-"]').count(), 0);
      titles.add(await page.title());
    }
    assert.equal(titles.size, urls.length);
    for (const [canonical, targets] of alternateLinks) {
      for (const target of targets) assert.ok(alternateLinks.get(target)?.has(canonical), canonical + " ↔ " + target);
    }
    const robots = await context.request.get(origin + "/robots.txt");
    assert.match(await robots.text(), /Sitemap: https?:\/\/.+\/sitemap\.xml/);
    assert.equal((await context.request.get(origin + "/route-seo-inconnue")).status(), 404);
    for (const route of ["/guide", "/a-propos", "/app"]) {
      const response = await context.request.get(origin + route);
      assert.equal(response.status(), 200, route);
      assert.match(response.headers()["x-robots-tag"], /noindex/);
    }
    for (const lang of ["fr", "ar"]) {
      const image = await context.request.get(origin + "/brand/social-" + lang + ".png");
      const bytes = await image.body();
      assert.equal(image.status(), 200);
      assert.equal(bytes.readUInt32BE(16), 1200);
      assert.equal(bytes.readUInt32BE(20), 630);
    }
  } finally {
    await context.close();
  }
}

async function verifyNavigation(browser) {
  const context = await browser.newContext();
  try {
    await context.route("https://js.puter.com/**", (route) => route.fulfill({ body: "", contentType: "text/javascript" }));
    const page = await context.newPage();
    for (const lang of ["fr", "ar"]) {
      await page.goto(origin + "/" + lang);
      for (const width of [390, 768, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), lang + " " + width);
      }
      const toggle = page.locator("button[data-theme]");
      const previous = (await toggle.getAttribute("aria-pressed")) === "true";
      await toggle.click();
      assert.equal(await toggle.getAttribute("aria-pressed"), String(!previous));
      await page.locator(".language").click();
      assert.equal(new URL(page.url()).pathname, lang === "ar" ? "/fr" : "/ar");
    }
    await page.goto(origin + "/ar");
    await page.locator('.primary[href*="#study-models"]').click();
    await page.locator("#study-models").waitFor();
    await page.waitForFunction(() => document.documentElement.lang === "ar" && document.activeElement?.id === "study-models");
    await page.locator("header select").selectOption("fr");
    await page.reload();
    await page.waitForFunction(() => document.documentElement.lang === "fr");
    await page.goto(origin + "/#study-models");
    await page.waitForURL("**/app#study-models");
    await page.locator("#study-models").waitFor();
    for (const route of ["/fr/simulateur-credit", "/ar/loan-calculator"]) {
      await page.goto(origin + route);
      await page.locator('[data-credit] button').click();
      assert.equal(await page.locator("[data-credit-results] tbody tr").count(), 2);
      assert.match(await page.locator("[data-credit-results] tbody tr:last-child td:last-child").innerText(), /^0[,.]000$/);
      await page.locator('[name="rate"]').fill("12");
      await page.locator('[name="months"]').fill("13");
      await page.locator('[data-credit] button').click();
      assert.equal(await page.locator("[data-credit-results] tbody tr").count(), 2);
      assert.match(await page.locator("[data-credit-results] tbody tr:last-child td:last-child").innerText(), /^0[,.]000$/);
      assert.equal(page.url(), origin + route);
    }
    await page.goto(origin + "/fr/exemple-atelier-mosaique");
    const savedDraft = JSON.stringify({ data: { projectTitle: "Brouillon fictif de recette", studyModel: "bts_detailed" } });
    await page.evaluate((draft) => {
      localStorage.setItem("bpg_draft_data", draft);
      sessionStorage.setItem("bpg_demo_step", "7");
    }, savedDraft);
    await page.locator('a[href$="#demo-mosaique"]').click();
    await page.locator(".bpg-step-heading").waitFor();
    await page.waitForFunction(() => sessionStorage.getItem("bpg_demo_step") === "1");
    assert.equal(await page.evaluate(() => localStorage.getItem("bpg_draft_data")), savedDraft);
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.BTS_CHROMIUM, headless: true });
  try {
    await verifyPublicSite(browser);
    await verifyNavigation(browser);
    console.log("SEO FR/AR · 25 pages avant JavaScript, sitemap, 404, partage, simulateur et exemple vérifiés.");
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
