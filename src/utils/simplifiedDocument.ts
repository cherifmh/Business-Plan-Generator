import { documentTranslator } from "@/i18n/documentMessages";
import { projectLanguage } from "@/i18n/language";
import { simplifiedTranslator, type SimplifiedMessage } from "@/i18n/simplifiedMessages";
import type { BusinessPlanData } from "@/types/businessPlan";
import { documentFiscalTables, formatAmount, formatCurrency, promoterDocumentFields, type DocumentChargeTable } from "./documentData";
import { calculateFinancialPlan, calculateOperatingResults } from "./financialCalculations";
import { creditDocumentFields, workingCapitalDocumentFields } from "./projectReview";
import { riskEntries, simplifiedInvestments, simplifiedOperatingAccount } from "./simplifiedStudy";

type Field = [label: string, value?: string];
type Section = { key: SimplifiedMessage; fields?: Field[]; tables?: DocumentChargeTable[]; after?: Field[] };

export function simplifiedDocument(data: BusinessPlanData) {
  const language = projectLanguage(data.documentLanguage);
  const s = simplifiedTranslator(language);
  const t = documentTranslator(language);
  const amount = (value?: number) => value === undefined ? "—" : formatAmount(value, language);
  const currency = (value?: number) => value === undefined ? undefined : formatCurrency(value, language);
  const investment = simplifiedInvestments(data);
  const source = data.simplified?.riskEvidence;
  const evidence = (key: typeof riskEntries[number]) => {
    const item = source?.[key];
    if (!item) return "";
    if (item.source === "unavailable") return s(item.source);
    return [item.source === "bank" && item.rate !== undefined ? amount(item.rate) + " %" : "",
      s(item.source), item.period, item.reference].filter(Boolean).join(" · ");
  };
  const risk = (answer: boolean | undefined, hasLoan: boolean, details?: string) => {
    if (hasLoan) return [t("yes"), details].filter(Boolean).join(" · ");
    return answer ? t("no") : t("toConfirm");
  };
  const fundingRows = investment.funding;
  const count = Math.max(investment.uses.length, fundingRows.length);
  const investmentBody = Array.from({ length: count }, (_, index) => {
    const use = investment.uses[index];
    const resource = fundingRows[index];
    return [use ? s(use.label) : "", use ? amount(use.annual) : "", resource ? s(resource.label) : "", resource ? amount(resource.annual) : ""];
  });
  const row = (key: SimplifiedMessage, value?: string): Field => [s(key), value];
  const results = calculateOperatingResults(data);
  const operating = simplifiedOperatingAccount(data, results);
  const degreeColumns = [t("degree"), t("institution"), t("yearColumn")];
  const sections: Section[] = [
    { key: "promoter", fields: [
      ...promoterDocumentFields(data),
      row("nationalIdentifier", data.simplified?.nationalIdentifier),
      row("degreeYear", data.promoterDiplomaYear),
      ...(data.promoterMaritalStatus === "celibataire" ? [
        row("fatherOccupation", data.promoterFatherFunction), row("fatherIncome", currency(data.promoterFatherIncome)),
        row("motherOccupation", data.promoterMotherFunction), row("motherIncome", currency(data.promoterMotherIncome)),
      ] : []),
      ...(data.promoterMaritalStatus === "marie" ? [
        row("spouseOccupation", data.promoterSpouseFunction), row("spouseIncome", currency(data.promoterSpouseIncome)),
      ] : []),
      ...(data.promoterHousingStatus === "location" ? [row("housingRent", currency(data.promoterRentAmount))] : []),
      row("additionalResources", data.promoterOtherResources),
      row("additionalIncome", currency(data.promoterOtherResourcesAmount)),
      row("personalCharges", data.promoterOtherCharges),
      row("personalAmount", currency(data.promoterOtherChargesAmount)),
      row("guarantees", data.hasGuarantees ? data.guaranteesDetails || data.promoterGuarantee || t("yes")
        : data.guaranteesAnswered ? t("no") : data.promoterGuarantee),
    ] },
    { key: "qualifications",
      fields: [[t("training"), [...data.trainings, ...data.otherTrainings].join(", ")],
        row("experienceYears", data.hasExperience ? String(data.experienceYears) : undefined)],
      tables: [
        { title: s("scientificDegrees"), head: degreeColumns, numericColumns: [2],
          body: data.scientificDiplomas.map(d => [d.diplomaName, d.institution, d.yearObtained]) },
        { title: s("professionalDegrees"), head: degreeColumns, numericColumns: [2],
          body: data.professionalDiplomas.map(d => [d.diplomaName, d.institution, d.yearObtained]) },
        { title: t("experienceDetailed"), head: [t("position"), t("employer"), t("duration"), t("period")],
          body: data.experienceItems.map(e => [e.position, e.institution, e.duration, [e.startDate, e.endDate].filter(Boolean).join(" – ")]) },
      ].filter(table => table.body.length),
    },
    { key: "project", fields: [
      [t("activityPdf"), data.projectDescription],
      [t("projectNature"), data.projectNature === "extension" ? t("extension") : data.projectNature === "creation" ? t("creation") : data.projectNature],
      [t("location"), data.projectLocation], [t("floorArea"), data.projectAreaSize ? data.projectAreaSize + t("squareMeters") : undefined],
      row("uses", currency(data.investmentCost || calculateFinancialPlan(data).uses)),
      [t("projectBenefits"), data.hasProjectAdvantages ? data.projectAdvantages || t("yes") : data.simplified?.advantagesAnswered ? t("no") : undefined],
      [t("authorizations"), data.hasProjectAuthorizations ? data.projectAuthorizations || t("yes") : data.simplified?.authorizationsAnswered ? t("no") : undefined],
      row("premisesMode", data.projectExploitationMode === "location" ? t("rentedHousing") : data.projectExploitationMode === "propriete" ? t("ownerHousing") : undefined),
      ...(data.projectExploitationMode === "location" ? [row("premisesRent", currency(data.projectRentCost))] : []),
    ] },
    { key: "loan", fields: creditDocumentFields(data, language).map(([label, value]) =>
      [label === t("creditRationale") ? s("creditRationale") : label, value]) },
    { key: "risk", fields: [
      row("btsStatus", [risk(data.riskBtsAnswered, data.hasBtsCredit, data.btsCreditDetails), evidence("btsStatus")].filter(Boolean).join(" · ")),
      row("bankStatus", [risk(data.riskBankAnswered, data.hasBankCredit, data.bankCreditDetails), evidence("bankStatus")].filter(Boolean).join(" · ")),
      ...riskEntries.slice(2).map(key => row(key, evidence(key))),
    ] },
    { key: "investment", tables: [{ title: "", head: [s("investment"), s("amount"), s("funding"), s("amount")], body: investmentBody,
      numericColumns: [1, 3] }],
      after: [...workingCapitalDocumentFields(data, language), row("premisesNeeds", data.simplified?.premisesNeeds),
        ...(data.projectNature === "extension" ? [row("extensionDescription", data.simplified?.extensionDescription)] : [])] },
    { key: "operating", tables: [{ title: "", head: [s("line"), s("monthly"), s("annual")],
      note: s("periodNote") + " " + s("amountsNote"),
      body: operating.map(entry => [s(entry.label), amount(entry.monthly), amount(entry.annual)]),
      numericColumns: [1, 2], highlightedRows: operating.flatMap((entry, index) => entry.total ? [index] : []) },
      ...documentFiscalTables(data, results.years)] },
    { key: "swot", tables: [
      { title: "", head: [t("strengthsInternal"), t("weaknessesInternal")], body: [[data.strengths || "—", data.weaknesses || "—"]], numericColumns: [] },
      { title: "", head: [t("opportunitiesExternal"), t("threatsExternal")], body: [[data.opportunities || "—", data.threats || "—"]], numericColumns: [] },
    ], after: [
      ...(data.marketStudy ? [row("commercial", data.marketStudy)] : []),
      ...(data.marketingStrategy?.trim() && data.marketingStrategy.trim() !== data.marketStudy?.trim()
        ? [[t("commercialStrategy"), data.marketingStrategy] as [string, string]] : []),
    ] },
    { key: "conclusion", fields: [
      [t("conclusion"), data.conclusion], [t("advice"), data.editorAdvice],
      [s("bankEvaluator"), "________________________"], [s("bankBranch"), "________________________"],
    ] },
  ];
  return { title: s("short"), sections: sections.map((section, index) => ({ ...section, heading: `${index + 1}. ${s(section.key)}` })) };
}
