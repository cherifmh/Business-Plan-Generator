import type { BusinessPlanData } from "@/types/businessPlan";
import { studyModel } from "@/data/projectModel";
import { initialData } from "@/data/initialData";
import { sanitizeProjectData } from "./projectDataSanitizer";
import type { SavedProjectFile } from "./pdfAttachments";
import { readAcceptedTranslations } from "@/i18n/projectText";
import { sectionCatalogue } from "@/lib/ai/sectionCatalogue";

const translatedFields = new Set(Object.keys(sectionCatalogue));

export interface ImportedProject {
  data: BusinessPlanData;
  auditReport: string | null;
}

export function prepareStructuredProject(payload: SavedProjectFile) {
  const { data, report } = sanitizeProjectData(payload.data, initialData);
  if (payload.data.documentLanguage === "ar" || payload.data.documentLanguage === "fr") {
    data.documentLanguage = payload.data.documentLanguage;
  }
  data.studyModel = studyModel(data.studyModel);
  const translations = readAcceptedTranslations(payload.data.acceptedTranslations, translatedFields);
  if (Object.keys(translations).length) data.acceptedTranslations = translations;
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
  const hasLoan = supplied.has("loanAmount");
  const hasBank = supplied.has("bankLoan");
  const creditConflict = hasLoan && hasBank && data.loanAmount !== data.bankLoan;
  if (!creditConflict) {
    const amount = hasBank ? data.bankLoan : data.loanAmount;
    data.loanAmount = amount;
    data.bankLoan = amount;
  }
  const savedYear = /^([12]\d{3})-/.exec(payload.exportedAt)?.[1];
  return { data, report, creditConflict, savedYear, auditReport: payload.auditReport };
}

export type PreparedProject = ReturnType<typeof prepareStructuredProject>;
export type SalaryChoice = "monthly" | "individual" | "team" | "defer";

export function resolveStructuredProject(
  review: PreparedProject,
  credit: "loanAmount" | "bankLoan" | "",
  salaries: Record<number, SalaryChoice>,
  referenceYear?: number,
): ImportedProject {
  const data = { ...review.data };
  if (review.creditConflict) {
    if (!credit) throw new Error("Choisissez le montant du crédit à utiliser.");
    Object.assign(data, { importedLoanAmounts: { loanAmount: data.loanAmount, bankLoan: data.bankLoan } });
    data.bankLoan = data.loanAmount = data[credit];
  }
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
  if (referenceYear) Object.assign(data, { referenceYear });
  return { data, auditReport: review.auditReport };
}
