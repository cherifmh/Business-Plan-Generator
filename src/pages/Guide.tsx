import { useEffect, useState } from "react";
import { ArrowLeft, Download } from "lucide-react";
import { Link, useLocation, useOutletContext } from "react-router-dom";
import { useLanguage, useMessages } from "@/i18n/languageContext";
import fr from "@/guides/fr.txt?raw";
import ar from "@/guides/ar.txt?raw";
import "./guide.css";

const base = import.meta.env.BASE_URL;
const version = "2.0.0";
const edition = "2026-12-07";
const copy = {
  fr: {
    title: "Guide utilisateur de Business Plan Generator",
    subtitle: "De l’idée de projet à un plan d’affaires complet",
    introduction: "Créez votre dossier, justifiez vos hypothèses, relisez les résultats et préparez vos livrables.",
    contents: "Sommaire", search: "Rechercher dans le guide", empty: "Aucun chapitre ne correspond à la recherche.",
    download: "Télécharger le guide PDF en français", revision: "Version documentée", figure: "Figure",
    date: "Édition du 7 décembre 2026 · Restauration et fiabilisation des agents IA",
    readingTitle: "Travailler avec ce manuel",
    reading: "Gardez le guide ouvert pendant la saisie. Commencez par préparer les pièces, puis ouvrez une démonstration pour repérer les commandes. Expliquez les hypothèses de votre propre dossier avant de commenter les résultats.",
    journey: ["Préparer les pièces", "Construire le dossier", "Relire les chiffres", "Sauvegarder et exporter"],
    workshop: "Deux dossiers fictifs servent de fil conducteur. Atelier Atlas illustre le parcours détaillé. Atelier Mosaïque illustre l’étude succincte. Les montants sont exprimés en dinars tunisiens.",
    qualifications: ["Conseiller principal en accompagnement entrepreneurial.", "Formateur certifié SIYB par l'Organisation internationale du Travail (OIT).", "Titulaire d'un master en Business Intelligence."],
  },
  ar: {
    title: "دليل مستخدم منصة إعداد مخطط الأعمال",
    subtitle: "من فكرة المشروع إلى إعداد مخطط أعمال متكامل",
    introduction: "أعدّ ملف مشروعك وبرّر الفرضيات وراجع النتائج وجهّز الوثائق النهائية.",
    contents: "الفهرس", search: "ابحث في الدليل", empty: "لا يوجد فصل يطابق البحث.",
    download: "تحميل دليل المستخدم باللغة العربية", revision: "النسخة الموثّقة", figure: "الشكل",
    date: "إصدار 7 ديسمبر 2026 · استعادة وتحسين موثوقية الذكاء الاصطناعي",
    readingTitle: "كيفية الاستفادة من الدليل",
    reading: "أبقِ الدليل مفتوحاً أثناء الإدخال. جهّز المؤيدات ثم افتح مثالاً للتعرّف إلى الأزرار. فسّر فرضيات مشروعك قبل التعليق على النتائج.",
    journey: ["تجهيز المؤيدات", "إعداد الملف", "مراجعة الأرقام", "الحفظ والتصدير"],
    workshop: "يرافقك مثالان افتراضيان. توضح ورشة أطلس الدراسة التفصيلية وتوضح ورشة فسيفساء الدراسة المختصرة. جميع المبالغ بالدينار التونسي.",
    qualifications: ["مستشار أول في مرافقة الباعثين.", "مكوّن معتمد في برنامج SIYB لدى منظمة العمل الدولية.", "متحصل على شهادة الماجستير في ذكاء الأعمال (Business Intelligence)."],
  },
};

const chapters = Object.fromEntries(Object.entries({ fr, ar }).map(([lang, source]) => [
  lang, source.trim().split(/^# /m).filter(Boolean).map(section => {
    const [heading, ...lines] = section.trim().split(/\r?\n/);
    const [id, title] = heading.split(" | ");
    return { id, title, lines, searchable: section };
  }),
]));

const figures = {
  accueil: { file: "home", fr: "① Choix des modèles. ② Accès à l’exemple succinct.", ar: "① اختيار النموذج. ② فتح مثال الدراسة المختصرة." },
  espace: { file: "mobile", fr: "① Liste des rubriques sur smartphone.", ar: "① قائمة الأقسام على الهاتف." },
  qualifications: { file: "qualifications", fr: "① Informations sur les diplômes professionnels.", ar: "① بيانات الشهادات المهنية." },
  credit: { file: "credit", fr: "① Justification du fonds de roulement. ② Hypothèses facultatives.", ar: "① تبرير رأس المال المتداول. ② الفرضيات الاختيارية." },
  financement: { file: "financing", fr: "Montant, durée et taux dans le plan de financement.", ar: "المبلغ والمدّة ونسبة الفائدة في مخطط التمويل." },
  investissement: { file: "investment", fr: "① Ligne d’équipement de l’exemple succinct. ② Prix unitaire saisi en TTC.", ar: "① سطر التجهيز في المثال المختصر. ② سعر الوحدة المدخل شاملاً للأداءات." },
  marche: { file: "market", fr: "① Champ d’analyse du marché. ② Proposition de texte à partir du dossier.", ar: "① خانة تحليل السوق. ② اقتراح نص انطلاقًا من الملف." },
  bancaire: { file: "bank", fr: "① Résumé de l’analyse bancaire d’Atlas.", ar: "① ملخص التحليل البنكي لورشة أطلس." },
  ia: { file: "ai", fr: "Sélection automatique des modèles gratuits et connexion Puter en un clic.", ar: "الاختيار التلقائي للنماذج المجانية وتسجيل الدخول إلى Puter بنقرة واحدة." },
  exports: { file: "exports", fr: "① Commandes de téléchargement dans la dernière rubrique.", ar: "① خيارات التنزيل في القسم الأخير." },
  glossaire: { file: "operating", fr: "① Début du tableau du premier exercice dans le modèle succinct.", ar: "① بداية جدول السنة الأولى في الدراسة المختصرة." },
} as const;

function guidePdf(language: "fr" | "ar") {
  return `${base}guides/Business-Plan-Generator-Guide-Utilisateur-${language.toUpperCase()}.pdf`;
}

function searchKey(value: string) {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[إأآٱ]/g, "ا").replace(/ى/g, "ي");
}

function readableAmounts(value: string) {
  const amounts = /([−-]?\d+(?: \d{3})*(?:[.,]\d+)?(?: ?%)?(?: [÷×+=−] [−-]?\d+(?: \d{3})*(?:[.,]\d+)?)*)/g;
  return value.split(amounts).map((part, index) => index % 2 === 0 ? part
    : <bdi dir="ltr" key={index} className="guide-amount">{part}</bdi>);
}

function ChapterBody({ lines }: { lines: string[] }) {
  const groups: { type: string; lines: string[] }[] = [];
  for (const line of lines.filter(Boolean)) {
    const type = line.startsWith("- ") ? "ul" : /^\d+\. /.test(line) ? "ol" : line.startsWith("@ ") ? "h3" : line.startsWith("> ") ? "aside" : line.startsWith("| ") ? "table" : "p";
    const last = groups.at(-1);
    if (last?.type === type && (type === "ul" || type === "ol" || type === "table")) last.lines.push(line);
    else groups.push({ type, lines: [line] });
  }
  return groups.map(({ type, lines: entries }, index) => {
    const line = entries[0];
    if (type === "h3") return <h3 key={index}>{line.slice(2)}</h3>;
    if (type === "aside") {
      const [label, body] = line.slice(2).split(" | ");
      return <aside key={index} className="guide-note"><strong>{label}</strong><p>{readableAmounts(body)}</p></aside>;
    }
    if (type === "ul" || type === "ol") {
      const List = type;
      return <List key={index}>{entries.map(entry => <li key={entry}>{readableAmounts(entry.replace(/^(?:- |\d+\. )/, ""))}</li>)}</List>;
    }
    if (type === "table") {
      const [header, ...rows] = entries.map(entry => entry.slice(2).split(" | "));
      return <table key={index}>
        <thead><tr>{header.map(cell => <th scope="col" key={cell}>{cell}</th>)}</tr></thead>
        <tbody>{rows.map(([label, ...cells]) => <tr key={label}>
          <th scope="row">{label}</th>{cells.map((cell, column) => <td key={column}>{cell}</td>)}
        </tr>)}</tbody>
      </table>;
    }
    return <p key={index}>{readableAmounts(line)}</p>;
  });
}

export default function Guide() {
  const localized = useMessages();
  const { language } = useLanguage();
  const { search, hash } = useLocation();
  const openProject = useOutletContext<boolean>();
  const [query, setQuery] = useState("");
  const print = new URLSearchParams(search).get("print") === "1";
  const t = copy[language];
  const sections = chapters[language];
  const terms = searchKey(query).trim().split(/\s+/);
  const visible = sections.filter(chapter => print || terms.every(term => searchKey(chapter.searchable).includes(term)));

  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash, language]);

  const contents = <ol>{visible.map(chapter => <li key={chapter.id}>
    <a href={`#${chapter.id}`} onClick={() => document.getElementById(chapter.id)?.focus({ preventScroll: true })}>{chapter.title}</a>
  </li>)}</ol>;

  return <article className={`guide ${print ? "guide-edition" : ""}`} dir={language === "ar" ? "rtl" : "ltr"}>
    <header className="guide-cover">
      <img src={`${base}brand/app-icon.svg`} alt="" width="64" height="64" />
      <h1>{t.title}</h1>
      <p className="guide-subtitle">{t.subtitle}</p>
      <p>{t.introduction}</p>
      <p className="guide-version"><time dateTime={edition}>{t.date}</time> · {t.revision} <bdi>{version}</bdi></p>
      {print ? <p className="guide-cover-credit">{localized("footerCredit")} <bdi>{localized("creatorName")}</bdi></p> : <div className="guide-actions">
        {(["fr", "ar"] as const).map(lang => <a key={lang} lang={lang} dir={lang === "ar" ? "rtl" : "ltr"} href={guidePdf(lang)} download>
          <Download size={17} aria-hidden="true" />{copy[lang].download}
        </a>)}
        <Link to="/"><ArrowLeft size={17} data-directional="" aria-hidden="true" />{localized(openProject ? "aboutBackToProject" : "index_retour_a_l_accueil")}</Link>
      </div>}
    </header>
    {print && <section className="guide-presentation">
      <h2>{t.readingTitle}</h2>
      <p>{t.reading}</p>
      <ol>{t.journey.map((action, index) => <li key={action}><a href={`#${["preparer", "accueil", "resultats", "sauvegarde"][index]}`}>{action}</a></li>)}</ol>
      <p>{t.workshop}</p>
      <div className="guide-credits">
        <strong>{localized("creatorName")}</strong>
        <p>{localized("aboutCreatorRole")}.</p>
        {t.qualifications.map(qualification => <p key={qualification}>{qualification}</p>)}
      </div>
    </section>}
    <div className="guide-layout">
      <nav className="guide-toc" aria-label={t.contents}>
        {print ? <><h2>{t.contents}</h2>{contents}</> : <>
          <label htmlFor="guide-search">{t.search}</label>
          <input id="guide-search" type="search" value={query} onChange={event => setQuery(event.target.value)} />
          <div className="guide-toc-wide"><h2>{t.contents}</h2>{contents}</div>
          <details className="guide-toc-narrow"><summary>{t.contents}</summary>{contents}</details>
        </>}
      </nav>
      <div className="guide-reading">
        {visible.length === 0 && <p role="status">{t.empty}</p>}
        {visible.map(chapter => {
          const number = sections.indexOf(chapter) + 1;
          const figureKeys = chapter.id === "credit" ? ["credit", "financement"] : [chapter.id];
          return <section className="guide-chapter" id={chapter.id} key={chapter.id} tabIndex={-1}>
            <h2>{number}. {chapter.title}</h2>
            <ChapterBody lines={chapter.lines} />
            {figureKeys.map(key => {
              const figure = figures[key as keyof typeof figures];
              const figureNumber = Object.keys(figures).indexOf(key) + 1;
              return figure && <figure key={key}>
                <img src={`${base}guides/captures/${language}-${figure.file}.jpg`} alt={figure[language]} />
                <figcaption>{t.figure} {figureNumber} · {figure[language]}</figcaption>
              </figure>;
            })}
            {!print && chapter.id === "exports" && <p><a href={`${base}guides/examples/${language}-mosaique.pdf`}>
              {language === "ar" ? "مثال وثيقة عرض مصدّرة لورشة فسيفساء (PDF)" : "Exemple exporté de présentation d’Atelier Mosaïque (PDF)"}
            </a></p>}
          </section>;
        })}
      </div>
    </div>
    {print && <p className="guide-end">{localized("footerCredit")} {localized("creatorName")}</p>}
  </article>;
}
