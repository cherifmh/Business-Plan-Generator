import type { BusinessPlanData } from "@/types/businessPlan";
import { studyModel } from "@/data/projectModel";
import { initialData } from "@/data/initialData";
import { sanitizeProjectData } from "./projectDataSanitizer";
import type { SavedProjectFile } from "./pdfAttachments";
import { readAcceptedTranslations } from "@/i18n/projectText";
import { sectionCatalogue } from "@/lib/ai/sectionCatalogue";
import { legacyMarketFields, marketNarrativeFields, mergeMarketText, readLegacyStrategy, type MarketNarrativeField } from "./marketNarratives";

const translatedFields = new Set([...Object.keys(sectionCatalogue), ...Object.keys(legacyMarketFields), "marketingStrategy"]);

export interface ImportedProject {
  data: BusinessPlanData;
  auditReport: string | null;
}

export function prepareStructuredProject(payload: SavedProjectFile) {
  const { data: sanitized, report } = sanitizeProjectData(payload.data, initialData);
  const { loanAmount, marketingP1_product, marketingP6_process, suppliers, ...data } = sanitized as BusinessPlanData & {
    loanAmount?: number;
    marketingP1_product?: string;
    marketingP6_process?: string;
  };
  if (payload.data.documentLanguage === "ar" || payload.data.documentLanguage === "fr") {
    data.documentLanguage = payload.data.documentLanguage;
  }
  data.studyModel = studyModel(data.studyModel);
  const translations = readAcceptedTranslations(payload.data.acceptedTranslations, translatedFields);
  for (const [legacy, field] of Object.entries(legacyMarketFields)) {
    if (!translations[legacy]) continue;
    const history = translations[field] ?? [];
    translations[field] = [...new Map([...history, ...translations[legacy]].map(entry =>
      [JSON.stringify([entry.language, entry.source, entry.text]), entry])).values()];
    delete translations[legacy];
  }
  if (Object.keys(translations).length) data.acceptedTranslations = translations;
  else delete data.acceptedTranslations;
  const supplied = new Set(report.supplied);
  const historic = data as BusinessPlanData & {
    financialRulesVersion?: string; cruiseYearMode?: string; referenceYear?: number;
  };
  const has = (key: string) => Object.prototype.hasOwnProperty.call(payload.data, key);
  if (!has("financialRulesVersion")) historic.financialRulesVersion = "1";
  if (!has("historicalProject")) data.historicalProject = historic.financialRulesVersion === "1";
  if (!has("cruiseYearMode")) historic.cruiseYearMode = supplied.has("cruiseYear") ? "manual" : "auto";
  for (const [flag, value] of Object.entries({
    workingCapitalConfirmed: false,
    riskBtsAnswered: data.hasBtsCredit === true,
    riskBankAnswered: data.hasBankCredit === true,
    guaranteesAnswered: data.hasGuarantees === true,
  })) {
    if (!supplied.has(flag)) Object.assign(data, { [flag]: value });
  }
  if (!supplied.has("workingCapital")) data.workingCapitalConfirmed = false;
  if (!Number.isInteger(data.projectionYears) || data.projectionYears < 1 || data.projectionYears > 10) {
    const restoredHorizon = Math.round(Math.min(10, Math.max(1, data.projectionYears || initialData.projectionYears)));
    report.defaults.push(`Durée de projection : ${data.projectionYears} remplacée par ${restoredHorizon} ans (plage de calcul : 1 à 10 ans).`);
    data.projectionYears = restoredHorizon;
  }
  const oldLoan = supplied.has("loanAmount") ? loanAmount : undefined;
  if (!supplied.has("bankLoan")) {
    const invalidBankLoan = data.importedNumberReview?.some(issue => issue.field === "bankLoan");
    if (!invalidBankLoan) data.bankLoan = oldLoan;
    else if (oldLoan !== undefined) {
      data.importedNumberReview = [...data.importedNumberReview, { field: "loanAmount", source: "loanAmount", value: oldLoan, reason: "ambigu" }];
    }
  }
  if (data.importedLoanAmounts && (!Number.isFinite(data.importedLoanAmounts.loanAmount)
    || !Number.isFinite(data.importedLoanAmounts.bankLoan))) delete data.importedLoanAmounts;
  if (oldLoan !== undefined && data.bankLoan !== undefined && oldLoan !== data.bankLoan) {
    data.importedLoanAmounts = { loanAmount: oldLoan, bankLoan: data.bankLoan };
  }
  const mergedFields = new Set<MarketNarrativeField>(
    Array.isArray(data.importedMarketReview) ? data.importedMarketReview.filter(key => marketNarrativeFields.includes(key)) : [],
  );
  for (const field of report.mergedMarketFields) mergedFields.add(field);
  const addMarketText = (field: MarketNarrativeField, value?: string) => {
    const previous = data[field];
    const merged = mergeMarketText(previous, value);
    if (previous?.trim() && merged !== previous) mergedFields.add(field);
    data[field] = merged;
  };
  for (const [field, legacy] of [
    ["productsDescription", marketingP1_product], ["manufacturingProcess", marketingP6_process], ["purchasingBreakdown", suppliers],
  ] as const) {
    addMarketText(field, legacy);
  }
  if (data.studyModel !== "bts_simplified" && data.marketingStrategy?.trim()) {
    const activeText = new Set(marketNarrativeFields.map(field => data[field].trim().normalize("NFC")));
    data.marketingStrategy = activeText.has(data.marketingStrategy.trim().normalize("NFC"))
      ? "" : readLegacyStrategy(data.marketingStrategy, addMarketText);
  }
  if (mergedFields.size) data.importedMarketReview = [...mergedFields];
  else delete data.importedMarketReview;
  const savedYear = /^([12]\d{3})-/.exec(payload.exportedAt)?.[1];
  if (!supplied.has("referenceYear") && savedYear) data.referenceYear = Number(savedYear);
  return { data, report, auditReport: payload.auditReport };
}

export type PreparedProject = ReturnType<typeof prepareStructuredProject>;
export type SalaryChoice = "monthly" | "individual" | "team" | "defer";

export function resolveStructuredProject(
  review: PreparedProject,
  salaries: Record<number, SalaryChoice>,
): ImportedProject {
  const data = { ...review.data };
  if (review.report.annualSalaries.length) {
    data.personnel = [...data.personnel];
    for (const salary of review.report.annualSalaries) {
      const choice = salaries[salary.row];
      const row = data.personnel[salary.row];
      if (!choice) throw new Error("Précisez la base de chaque salaire historique.");
      if (choice === "defer") {
        data.personnel[salary.row] = { ...row, salaryBrut: 0 };
        continue;
      }
      if (choice === "monthly" && salary.hasMonthly) continue;
      const divisor = row.monthsWorked * (choice === "team" ? row.count : 1);
      if (!(divisor > 0)) throw new Error("Le nombre de mois ou l’effectif est nul. Choisissez une saisie mensuelle dans le formulaire.");
      data.personnel[salary.row] = { ...row, salaryBrut: salary.amount / divisor };
    }
  }
  return { data, auditReport: review.auditReport };
}
