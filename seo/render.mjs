import { House } from "lucide-react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { pages } from "./content.mjs";

const siteName = "Business Plan Generator";
const author = { fr: "Mohamed Habib CHERIF", ar: "محمد الحبيب الشريف" };
const languages = {
  fr: {
    dir: "ltr", locale: "fr-TN", name: "Français", nav: "Navigation principale",
    skip: "Aller au contenu", home: "Accueil", workspace: "Ouvrir mon espace",
    create: "Créer un nouveau plan d’affaires", resources: "Explorer les ressources",
    theme: "Thème sombre", authored: "Conçu par", more: "À lire aussi",
    milestones: ["Fonctionnalités", "Créer un plan", "Dossier BTS", "Guide"],
  },
  ar: {
    dir: "rtl", locale: "ar-TN", name: "العربية", nav: "التنقّل الرئيسي",
    skip: "انتقل إلى المحتوى", home: "الرئيسية", workspace: "افتح مساحة عملي",
    create: "أنشئ مخطط أعمال جديدًا", resources: "تصفّح الموارد",
    theme: "المظهر الداكن", authored: "من تصميم", more: "اقرأ أيضًا",
    milestones: ["الخصائص", "إعداد المخطط", "ملف التمويل", "الدليل"],
  },
};

const escape = (value) => String(value).replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[char]);
const pathFor = (page, lang) => `/${lang}${page[lang].slug ? "/" + page[lang].slug : ""}`;
const otherLanguage = (lang) => lang === "fr" ? "ar" : "fr";
const home = pages.find(({ id }) => id === "home");
const homeIcon = renderToStaticMarkup(createElement(House, { size: 19, "aria-hidden": true }));
const about = pages.find(({ id }) => id === "about");
const getPage = (id) => pages.find((page) => page.id === id);
const logo = '<img src="/brand/app-icon.svg" width="40" height="40" alt="" /> <bdi lang="en">Business Plan Generator</bdi>';
const allowedNavigation = ["features", "create", "bts", "guide"];
const meta = (name, value, key = "name") => `<meta ${key}="${name}" content="${escape(value)}">`;

function alternatives(page) {
  return {
    "fr-TN": pathFor(page, "fr"),
    "ar-TN": pathFor(page, "ar"),
    "x-default": page === home ? "/" : pathFor(page, "fr"),
  };
}

function header(page, lang) {
  const t = languages[lang];
  const other = otherLanguage(lang);
  return `<a class="skip" href="#main">${t.skip}</a>
  <header class="top"><div class="wrap top-inner">
    <a class="brand" href="/${lang}">${logo}</a>
    <nav aria-label="${t.nav}">${allowedNavigation.map((id, index) => {
      const item = getPage(id);
      return `<a href="${pathFor(item, lang)}"${item === page ? ' aria-current="page"' : ""}>${t.milestones[index]}</a>`;
    }).join("")}</nav>
    <div class="tools"><a class="language" href="${pathFor(page, other)}" hreflang="${languages[other].locale}" lang="${other}" dir="${languages[other].dir}">${languages[other].name}</a>
    <button class="theme" type="button" data-theme aria-pressed="false" hidden>${t.theme}</button></div>
  </div></header>`;
}

function cards(items, lang, showDescriptions) {
  return `<ul class="cards">${items.map((item) => `<li>
    <a href="${pathFor(item, lang)}">${escape(item[lang].h1)}</a>
    ${showDescriptions ? `<p>${escape(item[lang].description)}</p>` : ""}
  </li>`).join("")}</ul>`;
}

function sections(page, lang) {
  return page[lang].sections.map(({ heading, paragraphs, links }) => `<section>
    <h2>${escape(heading)}</h2>
    ${paragraphs.map((p) => `<p>${escape(p)}</p>`).join("")}
    ${links ? `<ul>${links.map(([label, url]) => `<li><a href="${escape(url)}">${escape(label)}</a></li>`).join("")}</ul>` : ""}
  </section>`).join("\n");
}

function creditForm(lang) {
  const fr = lang === "fr";
  return `<section class="wrap calculator" data-credit>
    <h2>${fr ? "Simuler le remboursement" : "حساب أقساط السداد"}</h2>
    <noscript><p>${fr ? "Activez JavaScript pour calculer l’échéancier sur cet appareil." : "فعّل JavaScript لحساب جدول السداد على هذا الجهاز."}</p></noscript>
    <form>
      <fieldset disabled>
        <label>${fr ? "Montant (DT)" : "المبلغ (د.ت)"}<input name="amount" dir="ltr" inputmode="decimal" type="number" step="0.001" min="1" max="10000000" value="6000" required></label>
        <label>${fr ? "Durée (mois)" : "المدة (بالأشهر)"}<input name="months" dir="ltr" inputmode="numeric" type="number" min="1" max="360" value="24" required></label>
        <label>${fr ? "Taux annuel nominal (%)" : "نسبة الفائدة السنوية الاسمية (%)"}<input name="rate" dir="ltr" inputmode="decimal" type="number" step="0.01" min="0" max="100" value="0" required></label>
        <button class="primary" type="submit">${fr ? "Calculer" : "احسب"}</button>
      </fieldset>
    </form>
    <p role="status" data-credit-status></p>
    <div class="table-scroll" data-credit-results hidden>
      <table>
        <caption>${fr ? "Échéancier annuel en dinars tunisiens" : "جدول السداد السنوي بالدينار التونسي"}</caption>
        <thead><tr>${(fr ? ["Année", "Capital", "Intérêts", "Total versé", "Capital restant"] : ["السنة", "أصل الدين", "الفوائد", "إجمالي المدفوع", "الرصيد المتبقّي"]).map((label) => `<th scope="col">${label}</th>`).join("")}</tr></thead>
        <tbody></tbody>
      </table>
    </div>
  </section>`;
}

function localizedBody(page, lang) {
  const t = languages[lang];
  const content = page[lang];
  const related = page === home ? pages.slice(1) :
    (page.id === "finance" ? ["credit", "example", "create"] : ["create", "bts", "finance", "guide"]).filter((id) => id !== page.id).map(getPage);
  const actions = `<div class="actions"><a class="primary" href="/app?lang=${lang}#study-models">${t.create}</a><a class="secondary" href="/app?lang=${lang}">${t.workspace}</a></div>`;
  return `${header(page, lang)}
  <main id="main">
    <div class="intro"><div class="wrap intro-inner">
      ${page === home ? "" : `<a class="home-link" href="/${lang}">${homeIcon}${t.home}</a>`}
      <h1>${escape(content.h1)}</h1>
      <p class="lead">${escape(content.description)}</p>
      ${actions}
    </div></div>
    <article class="wrap copy">${sections(page, lang)}</article>
    ${page.id === "credit" ? creditForm(lang) : ""}
    <section class="wrap resources"><h2>${page === home ? t.resources : t.more}</h2>${cards(related, lang, page === home)}</section>
  </main>
  <footer class="wrap footer">
    <a href="${pathFor(about, lang)}">${t.authored} <bdi>${author[lang]}</bdi></a>
    <a href="${pathFor(getPage("privacy"), lang)}">${escape(getPage("privacy")[lang].h1)}</a>
  </footer>`;
}

function structuredData(page, lang, url) {
  const t = languages[lang];
  const content = page[lang];
  const website = url("/#website");
  const person = url("/#auteur");
  const path = pathFor(page, lang);
  const graph = [];
  if (page === home) {
    graph.push({ "@type": "WebSite", "@id": website, name: siteName, url: url("/"), inLanguage: ["fr-TN", "ar-TN"], creator: { "@id": person } });
    graph.push({ "@type": "WebApplication", name: siteName, url: url("/app"), applicationCategory: "BusinessApplication", operatingSystem: "Web", inLanguage: ["fr-TN", "ar-TN"], creator: { "@id": person } });
  } else {
    graph.push({
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: t.home, item: url(pathFor(home, lang)) },
        { "@type": "ListItem", position: 2, name: content.h1, item: url(path) },
      ],
    });
  }
  if (page.id === "about") graph.push({
    "@type": "Person", "@id": person, name: author[lang], alternateName: author[otherLanguage(lang)],
    jobTitle: lang === "fr" ? "Conseiller principal en entrepreneuriat" : "مستشار أول",
    url: url(path),
  });
  if (["create", "tunisia", "bts", "finance", "guide", "example"].includes(page.id)) graph.push({
    "@type": "Article", headline: content.h1, description: content.description, inLanguage: t.locale,
    mainEntityOfPage: url(path), isPartOf: { "@id": website },
    author: { "@type": "Person", "@id": person, name: author[lang], url: url(pathFor(about, lang)) },
  });
  if (page.id === "faq") graph.push({
    "@type": "FAQPage", url: url(path), inLanguage: t.locale,
    mainEntity: content.sections.map(({ heading, paragraphs }) => ({
      "@type": "Question", name: heading, acceptedAnswer: { "@type": "Answer", text: paragraphs.join("\n\n") },
    })),
  });
  return { "@context": "https://schema.org", "@graph": graph };
}

const root = {
  title: "Business Plan Generator | Tunisie · تونس",
  description: "De l’idée de projet à la décision d’investissement. من فكرة المشروع إلى قرار الاستثمار",
  h1: siteName,
};

function rootBody() {
  return `<header class="top"><div class="wrap top-inner"><a class="brand" href="/">${logo}</a>
    <button class="theme" type="button" data-theme aria-pressed="false" hidden>Thème sombre</button>
  </div></header><main id="main" class="intro"><div class="wrap intro-inner">
    <h1>${root.h1}</h1>
    <p class="lead" lang="fr">De l’idée de projet à la décision d’investissement.</p>
    <p class="lead" lang="ar" dir="rtl">من فكرة المشروع إلى قرار الاستثمار</p>
    <div class="actions">
      <a class="primary" href="/app#study-models">Créer un nouveau plan d’affaires <span lang="ar" dir="rtl">· أنشئ مخطط أعمال جديدًا</span></a>
      <a class="secondary" href="/fr" lang="fr" hreflang="fr-TN">Découvrir BPG en français</a>
      <a class="secondary" href="/ar" lang="ar" dir="rtl" hreflang="ar-TN">اكتشف المنصّة بالعربية</a>
    </div>
    <a class="back" href="/app">Ouvrir mon espace <span lang="ar" dir="rtl">· افتح مساحة عملي</span></a>
  </div></main>
  <footer class="wrap footer"><a href="/fr/confidentialite" lang="fr">Confidentialité</a><a href="/ar/privacy" lang="ar" dir="rtl">الخصوصية</a></footer>`;
}

function document({ page, lang, origin, env, creditScript, notFound = false }) {
  const t = languages[lang];
  const url = (path) => new URL(path, origin).href;
  const path = page ? pathFor(page, lang) : "/";
  const content = notFound ? { title: "Page introuvable | Business Plan Generator" } : page?.[lang] ?? root;
  const body = notFound ? `<main class="wrap copy"><h1>Page introuvable</h1><p lang="ar" dir="rtl">الصفحة غير موجودة</p><a href="/">Business Plan Generator</a></main>` :
    page ? localizedBody(page, lang) : rootBody();
  const image = url(`/brand/social-${lang}.png`);
  const description = content.description;
  const index = !notFound && env.VERCEL_ENV !== "preview";
  const indexMetadata = notFound ? "" : `
    ${meta("description", description)}
    <link rel="canonical" href="${escape(url(path))}">
    ${Object.entries(alternatives(page ?? home)).map(([locale, target]) => `<link rel="alternate" hreflang="${locale}" href="${escape(url(target))}">`).join("\n    ")}
    ${meta("og:title", content.title, "property")}
    ${meta("og:description", description, "property")}
    ${meta("og:url", url(path), "property")}
    ${meta("og:site_name", siteName, "property")}
    ${meta("og:type", "website", "property")}
    ${meta("og:locale", t.locale.replace("-", "_"), "property")}
    ${meta("og:locale:alternate", languages[otherLanguage(lang)].locale.replace("-", "_"), "property")}
    ${meta("og:image", image, "property")}
    ${meta("og:image:width", 1200, "property")}
    ${meta("og:image:height", 630, "property")}
    ${meta("og:image:alt", siteName, "property")}
    ${meta("twitter:card", "summary_large_image")}
    ${meta("twitter:title", content.title)}
    ${meta("twitter:description", description)}
    ${meta("twitter:image", image)}
    ${meta("twitter:image:alt", siteName)}
    ${!page && env.SEO_GOOGLE_VERIFICATION ? meta("google-site-verification", env.SEO_GOOGLE_VERIFICATION) : ""}
    ${!page && env.SEO_BING_VERIFICATION ? meta("msvalidate.01", env.SEO_BING_VERIFICATION) : ""}
    <script type="application/ld+json">${JSON.stringify(structuredData(page ?? home, lang, url)).replace(/</g, "\\u003c")}</script>`;

  const analytics = page?.id === "privacy" && env.SEO_ANALYTICS === "true" && env.VERCEL_ENV === "production"
    ? `<section class="wrap copy" hidden data-analytics>
      <h2>${lang === "fr" ? "Statistiques de visite" : "إحصاءات الزيارة"}</h2>
      <p>${lang === "fr" ? "Vous pouvez autoriser le comptage des consultations des pages publiques. Le réglage prend effet dans ce navigateur." : "يمكنك السماح بإحصاء زيارات الصفحات العامة. يسري هذا الاختيار في هذا المتصفح."}</p>
      <button class="theme" type="button" data-consent="yes">${lang === "fr" ? "Autoriser" : "السماح"}</button>
      <button class="theme" type="button" data-consent="no">${lang === "fr" ? "Refuser" : "الرفض"}</button>
    </section>` : "";
  const analyticsEnabled = !notFound && env.SEO_ANALYTICS === "true" && env.VERCEL_ENV === "production";
  return `<!doctype html>
<html lang="${t.locale}" dir="${t.dir}"${analyticsEnabled ? ' data-public-analytics="true"' : ""}>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="referrer" content="no-referrer">
  <title>${escape(content.title)}</title>
  ${meta("robots", index ? "index, follow" : "noindex, follow")}
  ${indexMetadata}
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/brand/public.css">
  ${notFound ? "" : '<script src="/brand/public.js" defer></script>'}
  ${page?.id === "credit" ? `<script type="module" src="${escape(creditScript)}"></script>` : ""}
</head>
<body>${body}${analytics}</body>
</html>\n`;
}

export function publicFiles(env = {}, creditScript = "/seo/credit.ts") {
  const origin = new URL(env.SEO_SITE_URL || "https://business-plan-generator-nine.vercel.app").origin;
  const url = (path) => escape(new URL(path, origin).href);
  const files = new Map([
    ["index.html", document({ lang: "fr", origin, env })],
    ["404.html", document({ lang: "fr", origin, env, notFound: true })],
  ]);
  const crawlPages = ['<url><loc>' + url("/") + '</loc>' + sitemapAlternates(home) + "</url>"];
  function sitemapAlternates(page) {
    return Object.entries(alternatives(page)).map(([locale, target]) =>
      `<xhtml:link rel="alternate" hreflang="${locale}" href="${url(target)}" />`).join("");
  }
  for (const page of pages) {
    for (const lang of Object.keys(languages)) {
      const path = pathFor(page, lang);
      files.set(path.slice(1) + ".html", document({ page, lang, origin, env, creditScript }));
      crawlPages.push(`<url><loc>${url(path)}</loc>${sitemapAlternates(page)}</url>`);
    }
  }
  files.set("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${crawlPages.join("\n")}\n</urlset>\n`);
  files.set("robots.txt", `User-agent: *\nAllow: /\n\nUser-agent: GPTBot\nDisallow: /\n\nUser-agent: Google-Extended\nDisallow: /\n\nUser-agent: ClaudeBot\nDisallow: /\n\nSitemap: ${url("/sitemap.xml")}\n`);
  return files;
}
