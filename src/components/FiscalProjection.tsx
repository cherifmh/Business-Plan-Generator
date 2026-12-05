import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DEFAULT_CNSS_GROWTH, FISCAL_VERSION } from "@/data/tunisianFiscalRules";
import type { Language } from "@/i18n/language";
import { fiscalIssueLabels, fiscalLabels, fiscalRegimeLabels, fiscalText, fiscalTransitionLabels } from "@/i18n/fiscalMessages";
import type { BusinessPlanData, FiscalInputs, FiscalRegime, FiscalYearInputs, YearlyResults } from "@/types/businessPlan";
import { initialFiscalRegime } from "@/utils/tunisianFiscal";
import { compareFiscalRegimes } from "@/utils/financialCalculations";

type Text = readonly [string, string];
type Choice = readonly [string, Text];
const fieldClass = "flex flex-col gap-1 text-xs";
const selectClass = "h-9 rounded-md border bg-background px-2 text-sm";
const layout = "grid gap-3 sm:grid-cols-2";

function ChoiceField({ title, value, choices, change, language }: {
  title: Text; value?: string; choices: readonly Choice[]; change: (value: string) => void; language: Language;
}) {
  const t = (text: Text) => fiscalText(language, text);
  return <label className={fieldClass}>
    {t(title)}
    <select className={selectClass} value={value ?? ""} onChange={event => change(event.currentTarget.value)}>
      <option value="">{t(["À préciser", "يرجى التحديد"])}</option>
      {choices.map(([id, label]) => <option key={id} value={id}>{t(label)}</option>)}
    </select>
  </label>;
}

const yesNo = [["yes", ["Oui", "نعم"]], ["no", ["Non", "لا"]]] as const;
const eligibilityOptions = [["eligible", ["Éligible", "مؤهل"]], ["ineligible", ["Non éligible", "غير مؤهل"]]] as const;
const yesNoValue = (value?: boolean) => value === undefined ? undefined : value ? "yes" : "no";
const readYesNo = (value: string) => value === "" ? undefined : value === "yes";

function NumberField({ title, value, change, language, min = 0, max, step = 0.001 }: {
  title: Text; value?: number; change: (value?: number) => void; language: Language;
  min?: number; max?: number; step?: number;
}) {
  return <label className={fieldClass}>
    {fiscalText(language, title)}
    <Input key={value ?? "empty"} type="number" dir="ltr" min={min} max={max} step={step} defaultValue={value ?? ""}
      onBlur={event => {
        const next = event.currentTarget.valueAsNumber;
        if (event.currentTarget.value === "") change(undefined);
        else if (event.currentTarget.validity.valid && Number.isFinite(next)) change(next);
        else event.currentTarget.value = String(value ?? "");
      }} />
  </label>;
}

export function FiscalProjection({ data, years, legal, language, update, format }: {
  data: BusinessPlanData; years: YearlyResults[]; legal: string; language: Language;
  update: (value: FiscalInputs | undefined) => void; format: (value: number) => string;
}) {
  const t = (value: Text) => fiscalText(language, value);
  const [showComparison, setShowComparison] = useState(false);
  const fiscal = data.fiscal;
  if (!fiscal) return <div className="space-y-2 text-sm">
    <p>{t(["Référentiel fiscal historique. Une mise à jour des projections est disponible.", "المرجع الجبائي السابق. يتوفر تحديث للتقديرات."])}</p>
    <Button type="button" variant="outline" size="sm" onClick={() => update({ version: FISCAL_VERSION })}>
      {t(["Configurer le nouveau référentiel", "ضبط المرجع الجبائي الجديد"])}
    </Button>
  </div>;

  const set = <K extends keyof FiscalInputs>(key: K, value: FiscalInputs[K]) => update({ ...fiscal, [key]: value });
  const regime = initialFiscalRegime(fiscal, legal);
  const company = regime === "is";
  const bnc = fiscal.category === "bnc";
  const listedRegimes: FiscalRegime[] = company ? ["is"] : bnc
    ? ["bnc_reel", "bnc_assiette", ...(fiscal.eligibility?.autoBncException ? ["auto" as const] : [])]
    : ["auto", "reel", "forfaitaire", "optionnel"];
  const projection = years.flatMap(year => year.fiscal ? [year.fiscal] : []);
  const hasQuarterStatus = (status: string) => projection.some(row => row.social.quarters.some(quarter => quarter.status === status && !!quarter.amount));
  const amounts = (value?: number) => value === undefined ? "—" : format(value);
  const number = (key: "autoStartYear" | "autoSocial" | "autoSocialClass" | "cnssGrowthPercent" | "vatRate" | "declarationYear" | "otherIncome" | "otherDeductions",
    title: Text, min?: number, max?: number, step?: number) =>
    <NumberField title={title} value={fiscal[key]} change={value => set(key, value)} {...{ language, min, max, step }} />;
  const eligibility = (key: "auto" | "ordinary" | "optional", title: Text) =>
    <ChoiceField title={title} language={language} choices={eligibilityOptions} value={fiscal.eligibility?.[key]}
      change={value => set("eligibility", { ...fiscal.eligibility, [key]: value || undefined })} />;
  const boolean = (key: "optionalRural" | "ordinaryTerritory" | "familyHead" | "bncPublicComparable" | "companyRateConfirmed", title: Text) =>
    <ChoiceField title={title} language={language} choices={yesNo} value={yesNoValue(fiscal[key])}
      change={value => set(key, readYesNo(value))} />;

  return <div className="space-y-4">
    <p className="text-xs text-muted-foreground">{t(fiscalLabels.simulation)} <bdi>{fiscal.version}</bdi></p>
    <div className={layout}>
      {!company && <ChoiceField title={["Catégorie de revenus", "صنف المداخيل"]} language={language} value={fiscal.category}
        choices={[["bic", ["BIC · bénéfices industriels et commerciaux", "الأرباح الصناعية والتجارية"]], ["bnc", ["BNC · bénéfices non commerciaux", "أرباح المهن غير التجارية"]]]}
        change={value => update({ ...fiscal, category: (value || undefined) as FiscalInputs["category"], regime: undefined, optionalElection: undefined })} />}
      {regime && <ChoiceField title={fiscalLabels.regime} language={language} value={regime}
        choices={listedRegimes.map(id => [id, fiscalRegimeLabels[id]])}
        change={value => update({ ...fiscal, regime: (value || undefined) as FiscalRegime | undefined, optionalElection: value === "optionnel" })} />}
      <ChoiceField title={["Affiliation sociale du promoteur hors statut auto-entrepreneur", "انخراط الباعث الاجتماعي خارج صفة المبادر الذاتي"]}
        language={language} value={fiscal.socialScheme}
        choices={[["tns", ["Travailleur non salarié · barème CNSS", "عامل غير أجير · جدول اشتراكات الضمان الاجتماعي"]], ["none", ["Aucune cotisation au titre du projet", "لا اشتراك بعنوان المشروع"]], ["other", ["Autre régime · montant annuel à renseigner", "نظام آخر · أدخل المبلغ السنوي"]]]}
        change={value => set("socialScheme", (value || undefined) as FiscalInputs["socialScheme"])} />
      <ChoiceField title={["TVA des recettes", "الأداء على القيمة المضافة للمقابيض"]} language={language} value={fiscal.vatMode}
        choices={[["exempt", ["Sans TVA", "دون أداء"]], ["ht", ["Chiffre d’affaires HT · taux unique", "رقم المعاملات دون الأداء · نسبة موحدة"]]]}
        change={value => set("vatMode", (value || undefined) as FiscalInputs["vatMode"])} />
      {fiscal.vatMode === "ht" && number("vatRate", ["Taux de TVA (%)", "نسبة الأداء (%)"], 0, 100)}
      {fiscal.socialScheme === "tns" && <>
        <label className={fieldClass}>{t(["Date d’assujettissement CNSS", "تاريخ الخضوع للضمان الاجتماعي"])}
          <Input type="date" dir="ltr" value={fiscal.cnssEffectiveDate ?? ""} onChange={event => set("cnssEffectiveDate", event.currentTarget.value || undefined)} />
        </label>
        {number("cnssGrowthPercent", ["Revalorisation CNSS à partir du T2 2029 (%) · 5 par défaut", "الزيادة من الثلاثي الثاني 2029 (%) · 5 افتراضيًا"], 0, 100)}
      </>}
      {!company && !bnc && <>
        {eligibility("ordinary", ["Éligibilité vérifiée au forfaitaire ordinaire", "الأهلية المثبتة للنظام التقديري العادي"])}
        {eligibility("optional", ["Éligibilité vérifiée au forfaitaire optionnel", "الأهلية المثبتة للنظام التقديري الاختياري"])}
        {boolean("ordinaryTerritory", ["Forfait ordinaire · zone communale avant 2015", "النظام التقديري العادي · داخل الحدود البلدية قبل 2015"])}
        {boolean("optionalRural", ["Forfait optionnel · zone rurale ou village éligible", "النظام التقديري الاختياري · منطقة ريفية أو قرية مؤهلة"])}
      </>}
      {regime === "auto" && <>
        {eligibility("auto", ["Éligibilité vérifiée au statut", "الأهلية المثبتة لصفة المبادر الذاتي"])}
        <label className={fieldClass}>{t(["Date d’inscription au statut", "تاريخ التسجيل كمبادر ذاتي"])}
          <Input type="date" dir="ltr" value={fiscal.autoRegistrationDate ?? ""} onChange={event => set("autoRegistrationDate", event.currentTarget.value || undefined)} />
        </label>
        {!fiscal.autoRegistrationDate && number("autoStartYear", ["Année d’inscription si la date est inconnue", "سنة التسجيل إذا تعذر تحديد التاريخ"], 1900, 2200, 1)}
        <ChoiceField title={["Profil social de l’auto-entrepreneur", "النظام الاجتماعي للمبادر الذاتي"]}
          value={fiscal.autoSocialProfile} language={language}
          choices={[["standard", ["Cotisation de référence · classe 1 par défaut", "الاشتراك المرجعي · الصنف 1 افتراضيًا"]],
            ["journalismDigital", ["Journaliste ou créativité digitale · classe de l’activité", "صحفي أو إبداع رقمي · الصنف الموافق للنشاط"]],
            ["artisanSpecial", ["Artisanat relevant d’un dispositif particulier · cotisation vérifiée", "نشاط حرفي خاضع لنظام خاص · الاشتراك المثبت"]]]}
          change={value => set("autoSocialProfile", (value || undefined) as FiscalInputs["autoSocialProfile"])} />
        {(fiscal.autoSocialProfile === "standard" || fiscal.autoSocialProfile === "journalismDigital") &&
          number("autoSocialClass", ["Classe de la composante sociale du statut", "صنف المكوّن الاجتماعي للصفة"], 1, 10, 1)}
        {number("autoSocial", ["Composante sociale annuelle saisie (DT)", "المكون الاجتماعي السنوي المدخل (د.ت)"])}
      </>}
      {bnc && <>
        {number("declarationYear", ["Année de la déclaration d’existence", "سنة التصريح بالوجود"], 1900, 2200, 1)}
        {boolean("bncPublicComparable", ["Activité comparable dans le secteur public", "نشاط مماثل في القطاع العمومي"])}
        <ChoiceField title={["Exception auto-entrepreneur BNC vérifiée · journaliste ou créativité digitale éligible", "استثناء مؤكد للمبادر الذاتي · صحفي أو إبداع رقمي مؤهل"]}
          value={yesNoValue(fiscal.eligibility?.autoBncException)} choices={yesNo} language={language}
          change={value => set("eligibility", { ...fiscal.eligibility, autoBncException: readYesNo(value) })} />
      </>}
      {company && boolean("companyRateConfirmed", ["Taux d’IS validé pour le secteur et l’exercice", "تم التحقق من نسبة الضريبة حسب القطاع والسنة"])}
    </div>
    {!company && <details className="space-y-3 rounded-md border p-3 text-sm">
      <summary className="cursor-pointer">{t(["Revenus et déductions personnelles", "المداخيل والطروحات الشخصية"])}</summary>
      <div className={layout}>
        {boolean("familyHead", ["Qualité fiscale de chef de famille confirmée", "صفة رئيس العائلة مثبتة جبائيًا"])}
        {number("otherIncome", ["Autres revenus imposables du promoteur (DT)", "المداخيل الأخرى الخاضعة للضريبة للباعث (د.ت)"], -1_000_000_000)}
        {number("otherDeductions", ["Autres déductions autorisées (DT)", "الطروحات الأخرى المسموح بها (د.ت)"])}
        {[0, 1].map(index => <NumberField key={index} title={[`Parent ${index + 1} · montant éligible vérifié (DT)`, `الوالد ${index + 1} · المبلغ المؤهل المثبت (د.ت)`]}
          language={language} value={fiscal.parents?.[index]} change={value => {
            const parents = [...(fiscal.parents ?? [])];
            parents[index] = value ?? 0;
            if (parents[0] === undefined) parents[0] = 0;
            set("parents", parents);
          }} />)}
      </div>
      {fiscal.familyHead && <div className="space-y-2">
        <p>{t(["Enfants fiscalement à charge, par rang", "الأبناء في الكفالة الجبائية حسب الترتيب"])}</p>
        {(fiscal.children ?? []).map((child, index) => <ChoiceField key={index}
          title={[`Enfant ${index + 1}`, `الابن ${index + 1}`]} value={child} language={language}
          choices={[["ordinary", ["Déduction ordinaire", "الطرح العادي"]], ["student", ["Études supérieures sans bourse, moins de 25 ans", "تعليم عالٍ دون منحة وأقل من 25 سنة"]], ["disability", ["Handicap éligible", "إعاقة تخوّل الطرح"]], ["ineligible", ["À exclure du calcul", "خارج الاحتساب"]]]}
          change={value => set("children", fiscal.children?.map((entry, rank) => rank === index ? (value || "ineligible") as typeof entry : entry))} />)}
        <Button type="button" variant="outline" size="sm" onClick={() => set("children", [...(fiscal.children ?? []), "ineligible"])}>
          {t(["Ajouter un enfant", "إضافة ابن"])}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => set("children", [])}>
          {t(["Aucun enfant à déclarer", "لا أبناء للتصريح"])}
        </Button>
      </div>}
    </details>}
    {!company && !bnc && <details className="space-y-2 rounded-md border p-3 text-sm">
      <summary className="cursor-pointer">{t(["Conditions et exclusions des forfaits BIC", "شروط وموانع الأنظمة التقديرية للأرباح الصناعية والتجارية"])}</summary>
      <p>{t(["Vérifiez l’activité et l’implantation selon l’article 44 bis et le décret 2022-802. L’article 91 réadmet certaines activités, dont les cafés hors salons de thé et buvettes, la réparation et l’électricité automobiles, l’électricité, la vente de viandes rouges et certaines ventes de pâtisseries et glaces.", "تحقق من النشاط ومكانه طبقًا للفصل 44 ثانيًا والأمر عدد 802 لسنة 2022. أعاد الفصل 91 قبول بعض الأنشطة ومنها المقاهي باستثناء قاعات الشاي والمشارب وصيانة وكهرباء السيارات والكهرباء وبيع اللحوم الحمراء وبعض محلات المرطبات والمثلجات."])}</p>
      <div className={layout}>
        {([
          ["imports", ["Importation", "توريد"]], ["wholesale", ["Commerce de gros", "تجارة الجملة"]],
          ["brokerage", ["Courtage", "وساطة"]], ["taxAuditReal", ["Déclassement au réel après contrôle", "إلحاق بالنظام الحقيقي إثر مراجعة جبائية"]],
          ["ordinaryExcludedActivity", ["Activité exclue du forfait ordinaire", "نشاط مستثنى من النظام التقديري العادي"]],
          ["optionalReadmittedActivity", ["Activité expressément réadmise par l’article 91", "نشاط أعاد الفصل 91 قبوله صراحة"]],
          ["realVat", ["TVA au réel", "الأداء على القيمة المضافة بالنظام الحقيقي"]],
          ["multipleEstablishments", ["Plusieurs établissements", "أكثر من مؤسسة"]],
          ["otherBicReal", ["Autre activité BIC au réel", "نشاط صناعي أو تجاري آخر بالنظام الحقيقي"]],
          ["commissions", ["Commissions exclues par l’article 44 bis", "عمولات مستثناة بموجب الفصل 44 ثانيًا"]],
          ["alcoholProduction", ["Fabrication de produits à base d’alcool", "صنع منتجات كحولية"]],
          ["transportExcluded", ["Parc de transport exclu par l’article 44 bis", "أسطول نقل مستثنى بموجب الفصل 44 ثانيًا"]],
        ] as const).map(([key, title]) => <ChoiceField key={key} {...{ title, language }} choices={yesNo}
          value={yesNoValue(fiscal.eligibility?.[key])}
          change={value => set("eligibility", { ...fiscal.eligibility, [key]: readYesNo(value) })} />)}
      </div>
      <p>{t(["L’option se renouvelle. La protection de six ans comporte des exceptions, notamment l’enrichissement injustifié et les activités exclues. Le caractère libératoire se vérifie dans la limite légale de 25 % de bénéfices forfaitaires sur le CA spontanément déclaré. Le télépaiement est possible.", "يتجدد الاختيار. للحماية لمدة ست سنوات استثناءات منها الزيادة غير المبررة في الثروة والأنشطة المستثناة. تراعى حدود الصبغة التحررية في حدود 25% من الأرباح التقديرية من رقم المعاملات المصرح به تلقائيًا. الدفع عن بعد ممكن."])}</p>
    </details>}
    <details className="space-y-3 rounded-md border p-3 text-sm">
      <summary className="cursor-pointer">{t(fiscalLabels.projection)}</summary>
      {hasQuarterStatus("USER_PROVIDED_REFERENCE") && <p>{t(fiscalLabels.cnssUserReference)}</p>}
      {hasQuarterStatus("PROJECTION_ASSUMPTION") && <p>{t(fiscalLabels.cnssProjection).replace("{rate}", String(fiscal.cnssGrowthPercent ?? DEFAULT_CNSS_GROWTH))}</p>}
      {projection.map((row, index) => {
        const annual = fiscal.annual?.[row.year] ?? {};
        const patch = <K extends keyof FiscalYearInputs>(key: K, value: FiscalYearInputs[K]) =>
          set("annual", { ...fiscal.annual, [row.year]: { ...annual, [key]: value } });
        const start = index === 0 ? regime : projection[index - 1].regime;
        const elections: FiscalRegime[] = start === "forfaitaire" ? ["reel", "optionnel"]
          : start === "optionnel" ? ["reel"] : start === "bnc_assiette" ? ["bnc_reel"] : [];
        return <details className="space-y-3 rounded-md border p-3" key={row.year}>
          <summary className="cursor-pointer"><bdi>{row.year}</bdi> · {row.regime ? t(fiscalRegimeLabels[row.regime]) : "—"} · <bdi>{amounts(row.tax)}</bdi></summary>
          <dl className={layout}>
            {([
              [fiscalLabels.turnover, row.turnover], [fiscalLabels.accounting, row.accountingProfit], [fiscalLabels.fiscalProfit, row.fiscalProfit],
              [fiscalLabels.taxable, row.taxableIncome], [fiscalLabels.gross, row.grossTax], [fiscalLabels.minimum, row.minimum],
              [fiscalLabels.css, row.css], [fiscalLabels.social, row.social.amount],
              [["Forfait selon l’article 44 ter", "الضريبة التقديرية حسب الفصل 44 ثالثًا"], row.legalFlatTax],
              [["Composante fiscale légale du statut", "المكون الجبائي القانوني للصفة"], row.autoLegalQuarterlyTax],
              [["Forfait optionnel payé sur l’exercice", "الضريبة التقديرية الاختيارية المدفوعة خلال السنة"], years[index]?.optionalTaxPaid || undefined],
              [["Solde du forfait optionnel", "رصيد الضريبة التقديرية الاختيارية"], years[index]?.optionalTaxBalance || undefined],
            ] as [Text, number | undefined][]).filter(([, value]) => value !== undefined).map(([label, value]) =>
              <div key={label[0]}><dt className="text-xs text-muted-foreground">{t(label)}</dt><dd><bdi>{amounts(value)}</bdi></dd></div>)}
          </dl>
          {row.transition && <p>{t(fiscalLabels.transition)} · {t(fiscalRegimeLabels[row.transition.from])} → {t(fiscalRegimeLabels[row.transition.to])} · {t(fiscalTransitionLabels[row.transition.reason])}</p>}
          {row.transition && <label className={fieldClass}>{t(["Date d’effet légale confirmée", "تاريخ السريان القانوني المؤكد"])}
            <Input type="date" dir="ltr" value={annual.legalEffectiveDate ?? ""} onChange={event => patch("legalEffectiveDate", event.currentTarget.value || undefined)} />
          </label>}
          {row.social.quarters.length > 0 && <p>{t(["Cotisations par trimestre", "الاشتراكات حسب الثلاثي"])} · {row.social.quarters.map(quarter => <bdi className="mx-1" key={quarter.quarter}>{amounts(quarter.amount)}</bdi>)}</p>}
          {row.payments.map(payment => <p key={payment.date}><bdi>{payment.date}</bdi> · <bdi>{amounts(payment.amount)}</bdi></p>)}
          {row.issues.length > 0 && <ul className="list-disc ps-4 text-xs text-muted-foreground">
            {row.issues.map(issue => <li key={issue}>{t(fiscalIssueLabels[issue])}</li>)}
          </ul>}
          <div className={layout}>
            {([["auto", "auto"], ["forfaitaire", "ordinary"], ["optionnel", "optional"]] as const)
              .filter(([candidate, key]) => start === candidate || annual.eligibility?.[key] !== undefined)
              .map(([candidate, key]) => <ChoiceField key={key}
                title={[`Éligibilité annuelle · ${fiscalRegimeLabels[candidate][0]}`, `الأهلية خلال السنة · ${fiscalRegimeLabels[candidate][1]}`]}
                value={annual.eligibility?.[key]} choices={eligibilityOptions} language={language}
                change={value => patch("eligibility", { ...annual.eligibility, [key]: value || undefined })} />)}
            {(elections.length > 0 || annual.election) && <ChoiceField title={["Option volontaire à partir de cet exercice", "اختيار طوعي ابتداءً من هذه السنة"]}
              value={annual.election} choices={elections.map(id => [id, fiscalRegimeLabels[id]])} language={language}
              change={value => patch("election", (value || undefined) as FiscalYearInputs["election"])} />}
            {([
              ["filingYear", ["Année d’échéance de la déclaration CSS", "سنة حلول أجل التصريح بالمساهمة"], row.year, 2200, 1],
              ...(row.regime === "optionnel" ? [["optionalPaymentYear", ["Année du paiement du forfait optionnel", "سنة دفع الضريبة التقديرية الاختيارية"], row.year, 2200, 1]] : []),
              ...(bnc ? [["receiptsTtc", ["Recettes brutes TTC encaissées (DT)", "المقابيض الخام باعتبار الأداء (د.ت)"]], ["bncMinimum", ["Minimum spécifique vérifié (DT)", "الحد الأدنى الخصوصي المثبت (د.ت)"]]] : []),
              ["minimumBase", ["Assiette fiscale confirmée du minimum (DT)", "قاعدة الحد الأدنى المثبتة (د.ت)"]],
              ["fiscalAdjustment", ["Ajustement net du résultat fiscal (DT)", "التعديل الصافي للنتيجة الجبائية (د.ت)"], -1_000_000_000],
              ["priorDeficit", ["Déficit antérieur imputable vérifié (DT)", "العجز السابق القابل للطرح والمثبت (د.ت)"]],
              ...(company ? [["companyRate", ["Taux d’IS propre à l’exercice (%)", "نسبة الضريبة الخاصة بالسنة (%)"], 0, 100]] : []),
              ...(row.regime === "auto" ? [["autoSocial", ["Cotisation auto-entrepreneur de l’exercice (DT)", "اشتراك المبادر الذاتي للسنة (د.ت)"]]] : []),
              ...(fiscal.socialScheme === "other" ? [["otherSocial", ["Autre cotisation personnelle de l’exercice (DT)", "اشتراك شخصي آخر للسنة (د.ت)"]]] : []),
            ] as [keyof FiscalYearInputs, Text, number?, number?, number?][]).map(([key, title, min, max, step]) =>
              <NumberField key={key} title={title} value={annual[key] as number | undefined} change={value => patch(key, value)} {...{ language, min, max, step }} />)}
          </div>
        </details>;
      })}
    </details>
    {legal === "PP" && data.projectNature === "creation" && !data.historicalProject && !!fiscal.category &&
      <details className="space-y-3 rounded-md border p-3 text-sm" onToggle={event => setShowComparison(event.currentTarget.open)}>
        <summary className="cursor-pointer">{t(["Comparer les régimes admissibles · premier exercice", "مقارنة الأنظمة المؤهلة · السنة الأولى"])}</summary>
        {showComparison && <div className={layout}>{compareFiscalRegimes(data).map(({ regime, first, fiscal: result }) => <div key={regime} className="space-y-1 rounded-md bg-muted p-3">
          <h4 className="font-medium">{t(fiscalRegimeLabels[regime])}</h4>
          {([
            [fiscalLabels.accounting, first.preTaxIncome], [fiscalLabels.fiscalProfit, result.fiscalProfit], [fiscalLabels.tax, result.tax],
            [fiscalLabels.minimum, result.minimum], [fiscalLabels.css, result.css], [fiscalLabels.social, result.social.amount],
            [["Total impôt, CSS et cotisation", "مجموع الضريبة والمساهمة والاشتراك"], result.tax + result.css + result.social.amount],
            [["Résultat net", "النتيجة الصافية"], first.netResult], [["Flux net", "التدفق الصافي"], first.netCashFlow],
          ] as [Text, number | undefined][]).filter(([, amount]) => amount !== undefined).map(([title, value]) =>
            <div className="flex flex-wrap justify-between gap-1 text-xs" key={title[0]}><span>{t(title)}</span><bdi>{amounts(value)}</bdi></div>)}
        </div>)}</div>}
        <p className="text-xs">{t(["Vérifiez l’éligibilité, la TVA, les obligations comptables, les droits sociaux et l’irréversibilité avant de choisir.", "تحقق من الأهلية والأداء على القيمة المضافة والمحاسبة والحقوق الاجتماعية ونهائية الانتقال قبل الاختيار."])}</p>
      </details>}
  </div>;
}
