const puppeteer = require(process.env.BPG_PUPPETEER_MODULE || "puppeteer");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const current = process.env.BTS_TEST_URL || "http://127.0.0.1:4186";
const baseline = process.env.BTS_BASELINE_URL;
const output = process.env.BTS_QA_OUTPUT || ".tmp-audit-post/responsive";
const widths = [320, 360, 390, 430, 768, 1024, 1440];
const screenshots = new Set([360, 390, 768, 1440]);
const sectionTitles = [
  "Promoteur", "Qualifications", "Projet", "Crédit", "Centrale des risques",
  "Investissement", "Marché et exploitation", "Rentabilité et croisière",
  "Analyse FFOM", "Conclusion et relecture",
];
const financeTable = ".bpg-profitability table";
const operatingTable = "table";

async function clickText(page, selector, name) {
  await page.evaluate((selector, name) => {
    const button = [...document.querySelectorAll(selector)].find(node => node.getAttribute("aria-label") === name || node.textContent.trim().startsWith(name));
    if (!button) throw new Error("Commande introuvable : " + name);
    button.click();
  }, selector, name);
}

async function gotoStep(page, step, width) {
  if (width <= 780) {
    await page.select(".bpg-step-mobile select", String(step));
  } else {
    await page.click(".bpg-sidebar li:nth-child(" + step + ") button");
  }
  await page.waitForFunction(title => document.querySelector(".bpg-step-heading")?.textContent === title,
    {}, sectionTitles[step - 1]);
}

async function render(page) {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

function widthsAtRoot() {
  const html = document.documentElement;
  const body = document.body;
  const clipped = [...document.querySelectorAll("main *, .bpg-page *")].filter(el => {
    if (!(el instanceof HTMLElement) || el.closest("svg,[data-sonner-toaster]") ||
      !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    const rect = el.getBoundingClientRect();
    if (rect.right <= window.innerWidth + 1 && rect.left >= -1) return false;
    for (let parent = el.parentElement; parent && parent !== body; parent = parent.parentElement) {
      const style = getComputedStyle(parent);
      if (["auto", "scroll", "hidden", "clip"].includes(style.overflowX)) return false;
    }
    return rect.width > 1;
  }).slice(0, 12).map(el => ({
    type: el.tagName, classes: el.className, left: Math.round(el.getBoundingClientRect().left),
    right: Math.round(el.getBoundingClientRect().right), label: el.textContent.trim().slice(0, 55),
  }));
  return { viewport: html.clientWidth, root: html.scrollWidth, body: body.scrollWidth, clipped };
}

function contrast(foreground, background) {
  const luminance = color => color.match(/\d+(?:\.\d+)?/g).slice(0, 3)
    .map(value => Number(value) / 255)
    .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
    .reduce((total, value, index) => total + value * [0.2126, 0.7152, 0.0722][index], 0);
  const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

async function checkMobileInteractions(page, step) {
  if (step === 1) {
    const help = "summary[aria-label^='Traduction arabe']";
    const summary = await page.waitForSelector(help);
    await summary.tap();
    assert.equal(await summary.evaluate(el => el.parentElement.open), true);
    await page.focus(help);
    await page.keyboard.press("Escape");
    assert.equal(await summary.evaluate(el => el.parentElement.open), false);

    const previous = await page.waitForSelector(".bpg-form-navigation button:disabled");
    assert.equal(await previous.evaluate(el => getComputedStyle(el).borderStyle), "dashed");
    const palettes = await page.evaluate(() => {
      const next = document.querySelector(".bpg-form-navigation > button:last-child");
      const styles = () => {
        const computed = getComputedStyle(next);
        return [computed.color, computed.backgroundColor];
      };
      const light = styles();
      document.documentElement.classList.add("dark");
      const dark = styles();
      document.documentElement.classList.remove("dark");
      return { light, dark };
    });
    for (const pair of Object.values(palettes)) assert.ok(contrast(...pair) >= 4.5, pair.join(" sur "));
  }
  if (step === 6) {
    const rows = "table[aria-label='Équipements à acquérir'] tbody tr";
    const count = (await page.$$(rows)).length;
    await page.evaluate(() => {
      [...document.querySelectorAll("button")].find(button => button.textContent.includes("Ajouter Équipement")).focus();
    });
    await page.keyboard.press("Enter");
    await page.waitForFunction((selector, count) => document.querySelectorAll(selector).length === count + 1, {}, rows, count);
    const last = rows + ":last-child";
    const name = last + " input[placeholder='Machine X']";
    await page.tap(name);
    await page.keyboard.type("Machine fictive");
    assert.equal(await page.$eval(name, input => input.value), "Machine fictive");
    await page.tap(last + " button[aria-label='Supprimer cet équipement']");
    await page.waitForFunction((selector, count) => document.querySelectorAll(selector).length === count, {}, rows, count);
  }
  if (step === 8) {
    const region = "[aria-label='Exploitation prévisionnelle par exercice']";
    await page.focus(region);
    await page.keyboard.press("ArrowRight");
    await page.waitForFunction(selector => document.querySelector(selector).scrollLeft > 0, {}, region);
    await page.$eval(region, el => { el.scrollLeft = 0; });

    const chart = await page.waitForSelector(".bpg-profitability .recharts-surface");
    await chart.evaluate(el => el.scrollIntoView({ block: "center" }));
    const bounds = await chart.boundingBox();
    await page.touchscreen.tap(bounds.x + bounds.width / 2, bounds.y + bounds.height * 0.55);
    await page.waitForFunction(() => [...document.querySelectorAll(".recharts-tooltip-wrapper")]
      .some(tooltip => getComputedStyle(tooltip).visibility === "visible"));
  }
}

async function scan(browser, url, phase) {
  const result = {};
  let reference;
  for (const width of widths) {
    const page = await browser.newPage();
    const mobile = width <= 430;
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.setViewport({ width, height: mobile ? 844 : 950, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 1 });
    await page.setRequestInterception(true);
    page.on("request", request => {
      const sameOrigin = request.url().startsWith(url + "/");
      const inline = /^(blob|data):/.test(request.url());
      void (sameOrigin || inline ? request.continue() : request.abort());
    });
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".bpg-choices");
    await page.addStyleTag({ content: "html { scroll-behavior: auto !important; }" });
    const record = { home: await page.evaluate(widthsAtRoot), steps: {} };
    await clickText(page, ".bpg-choice", "Explorer un exemple");
    await page.waitForSelector(".bpg-step-heading");
    for (let step = 1; step <= 10; step++) {
      await gotoStep(page, step, width);
      await render(page);
      record.steps[step] = await page.evaluate(widthsAtRoot);
      if (step !== 8) {
        if (phase === "apres" && width === 390) await checkMobileInteractions(page, step);
        continue;
      }

      const operating = await page.evaluateHandle(selector => [...document.querySelectorAll(selector)]
        .find(table => table.tHead?.textContent.includes("Désignation (en TND)") &&
          table.tBodies[0]?.textContent.includes("CUMUL CASH FLOW ACTUALISÉ")), operatingTable);
      const table = operating.asElement();
      assert.ok(table, phase + "/" + width + " tableau prévisionnel");
      const financialValues = await page.evaluate(table => ({
        headings: [...table.tHead.rows[0].cells].map(cell => cell.textContent.trim()),
        rows: [...table.tBodies[0].rows].map(row => [...row.cells].map(cell =>
          cell.querySelector("input") ? cell.querySelector("input").value : cell.textContent.trim())),
      }), table);
      reference ||= financialValues;
      assert.deepEqual(financialValues, reference, phase + "/" + width + " valeurs du tableau");
      record.financial = await page.evaluate((table, selector) => {
        const scroll = table.parentElement;
        const first = table.tHead.rows[0].cells[0];
        const x = first.getBoundingClientRect().left;
        const originalScroll = scroll.scrollLeft;
        scroll.scrollLeft = Math.min(300, scroll.scrollWidth - scroll.clientWidth);
        const pinned = Math.abs(first.getBoundingClientRect().left - x) < 2;
        const last = table.tHead.rows[0].cells[table.tHead.rows[0].cells.length - 1];
        scroll.scrollLeft = scroll.scrollWidth;
        const lastVisible = last.getBoundingClientRect().right <= scroll.getBoundingClientRect().right + 2;
        scroll.scrollLeft = originalScroll;
        const y = first.getBoundingClientRect().top;
        scroll.scrollTop = 100;
        const headerPinned = Math.abs(first.getBoundingClientRect().top - y) < 2 && scroll.scrollTop > 0;
        scroll.scrollTop = 0;
        const context = document.createElement("canvas").getContext("2d");
        const clippedAmounts = [...table.querySelectorAll("input")].filter(input => {
          const style = getComputedStyle(input);
          context.font = style.font;
          const room = input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
          return context.measureText(input.value).width > room + 1;
        }).map(input => input.value);
        return {
          scroll: scroll.scrollWidth, visible: scroll.clientWidth, pinned, headerPinned, lastVisible, clippedAmounts,
          region: scroll.getAttribute("role"), tables: document.querySelectorAll(selector).length,
          charts: [...document.querySelectorAll(".recharts-responsive-container")].map(chart => ({
            width: Math.round(chart.getBoundingClientRect().width), drawn: Boolean(chart.querySelector("svg")),
          })).filter(chart => chart.width > 0),
        };
      }, table, financeTable);
      if (screenshots.has(width)) {
        await page.evaluate(table => {
          (table.closest("[class*='border-2']") || table).scrollIntoView({ block: "start" });
          window.scrollBy(0, -10);
        }, table);
        await render(page);
        await page.screenshot({ path: path.join(output, phase + "-rentabilite-" + width + ".png") });
      }
      if (phase === "apres") {
        assert.ok(record.financial.charts.length >= 4 && record.financial.charts.every(chart => chart.drawn));
        assert.equal(record.financial.region, "region");
        assert.equal(record.financial.pinned, true);
        assert.equal(record.financial.headerPinned, true);
        assert.equal(record.financial.lastVisible, true);
        assert.deepEqual(record.financial.clippedAmounts, []);
        if (width === 390) await checkMobileInteractions(page, step);
      }
    }

    await clickText(page, "button", "Analyse bancaire");
    const dialog = await page.waitForSelector("[role=dialog]");
    await page.evaluate(dialog => Promise.allSettled(dialog.getAnimations().map(animation => animation.finished)), dialog);
    await render(page);
    record.dialog = await page.evaluate(dialog => {
      const rect = dialog.getBoundingClientRect();
      return { left: Math.round(rect.left), right: Math.round(rect.right), scroll: dialog.scrollWidth, visible: dialog.clientWidth };
    }, dialog);
    await page.keyboard.press("Escape");
    await page.waitForSelector("[role=dialog]", { hidden: true });

    assert.deepEqual(errors, []);
    result[width] = record;
    await page.close();
    fs.writeFileSync(path.join(output, phase + ".json"), JSON.stringify(result, null, 2));
  }
  if (phase === "apres") {
    const issues = [];
    for (const [width, record] of Object.entries(result)) {
      for (const [step, sizes] of Object.entries({ home: record.home, ...record.steps })) {
        if (sizes.root !== sizes.viewport || sizes.body !== sizes.viewport || sizes.clipped.length) {
          issues.push({ width, step, ...sizes });
        }
      }
      if (record.dialog.left < 0 || record.dialog.right > Number(width) ||
        record.dialog.scroll > record.dialog.visible + 1) issues.push({ width, dialog: record.dialog });
    }
    assert.deepEqual(issues, [], "Débordements détectés");
  }
  return reference;
}

async function run() {
  fs.mkdirSync(output, { recursive: true });
  const browser = await puppeteer.launch({
    executablePath: process.env.BTS_CHROMIUM,
    headless: true,
    args: ["--disable-background-networking"],
  });
  try {
    const before = baseline && await scan(browser, baseline, "avant");
    const after = await scan(browser, new URL("/app", current).href, "apres");
    if (before) assert.deepEqual(after, before, "Valeurs du tableau d’exploitation avant/après");
    console.log("Chrome, 10 rubriques et 7 largeurs. Tableaux, valeurs, graphiques, navigation et fenêtre bancaire vérifiés.");
  } finally {
    await browser.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
