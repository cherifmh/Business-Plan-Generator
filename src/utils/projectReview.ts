import { detailedCreditOutsideModel, isSimplified } from "@/data/projectModel";
import { documentTranslator } from "@/i18n/documentMessages";
import type { Language } from "@/i18n/language";
import type { BusinessPlanData } from "@/types/businessPlan";
import { calculateFinancialPlan, equipmentInputsComplete } from "./financialCalculations";

export const tnd = (value: number) => new Intl.NumberFormat("fr-TN", {
  maximumFractionDigits: 3,
}).format(value).replace(/[\u202f\u00a0]/g, " ") + " TND";

function localizedTnd(value: number, language: Language) {
  return language === "fr" ? tnd(value) : tnd(value).replace(/ TND$/u, documentTranslator(language)("currency"));
}

export function workingCapitalEstimate(data: BusinessPlanData) {
  const { workingCapitalStock: stock, workingCapitalReceivables: clients, workingCapitalPayables: suppliers } = data;
  if (stock == null || clients == null || suppliers == null) return undefined;
  return stock + clients - suppliers;
}

export function reviewProject(data: BusinessPlanData) {
  const plan = calculateFinancialPlan(data);
  const loan = data.bankLoan ?? 0;
  const simplified = isSimplified(data);
  const estimate = workingCapitalEstimate(data);
  const issues: { step: number; text: string }[] = [];
  const add = (step: number, text: string) => issues.push({ step, text });
  if (!data.promoterName.trim()) add(1, "Renseigner le nom du promoteur.");
  if (!data.projectTitle.trim() || !data.projectDescription.trim()) add(3, "Préciser le titre et l’activité du projet.");
  if (!simplified && detailedCreditOutsideModel(loan)) add(4, "Vérifier le montant du crédit pour le modèle BTS supérieur à 30 000 TND.");
  if (loan > 0 && !(data.loanDuration > 0)) add(6, "Renseigner une durée de crédit positive.");
  if (loan > 0 && data.loanInterestRate === undefined) add(6, "Renseigner le taux annuel du crédit.");
  if ((data.loanForEquipment ?? 0) + (data.loanForWorkingCapital ?? 0) > loan + 0.0005) add(4, "Le total des affectations dépasse le crédit demandé.");
  if ((data.loanForWorkingCapital ?? 0) > data.workingCapital + 0.0005) add(4, "La part du crédit affectée au fonds dépasse le montant retenu.");
  if ((loan > 0) && !data.loanPurpose.trim()) add(4, "Décrire l’utilisation du crédit.");
  if ((loan > 0) && !data.creditRationale?.trim()) add(4, "Valider le motif du recours au crédit pour la rubrique 4.");
  if (!data.workingCapitalConfirmed) add(4, data.workingCapital
    ? "Confirmer le montant de fonds de roulement proposé."
    : "Renseigner le fonds de roulement ou confirmer un montant nul.");
  if (data.workingCapital > 0 && !data.workingCapitalJustification?.trim()) add(4, "Expliquer le besoin en fonds de roulement.");
  if (data.workingCapitalConfirmed && estimate != null && Math.abs(estimate - data.workingCapital) >= 0.001) add(4, "Expliquer l’écart entre le besoin estimé et le fonds retenu.");
  if (data.importedNumberReview?.some(issue => !issue.reviewed)) add(10, "Qualifier les montants historiques à vérifier.");
  if (!data.riskBtsAnswered || !data.riskBankAnswered || !data.guaranteesAnswered) add(5, "Confirmer les déclarations de crédits en cours et de garanties.");
  if (!equipmentInputsComplete(data.equipments || [])) add(6, "Compléter le prix, la quantité et le taux de TVA des investissements signalés.");
  else if (!plan.uses || Math.abs(plan.gap) >= 0.001) add(6, "Équilibrer les besoins et les ressources du plan de financement.");
  if (!simplified && !data.marketStudy.trim()) add(7, "Renseigner l’étude de marché.");
  if (!data.products.length && (simplified ? data.manualProjections?.[0]?.turnover === undefined : !data.manualProjections?.[0]?.turnover)) add(8, "Documenter l’hypothèse de ventes de la première année.");
  if (!data.conclusion.trim()) add(10, "Rédiger la conclusion du dossier.");
  return issues;
}

export function creditDocumentFields(data: BusinessPlanData, language: Language = "fr"): [string, string][] {
  const t = documentTranslator(language);
  const currency = (value: number) => localizedTnd(value, language);
  return [
    [t("amountRequested"), data.bankLoan === undefined ? t("toComplete") : currency(data.bankLoan)],
    ...((data.bankLoan ?? 0) > 0 ? [
      [t("loanDuration"), data.loanDuration === undefined ? t("toComplete") : data.loanDuration + t("months")],
      [t("annualRate"), data.loanInterestRate === undefined ? t("toComplete") : data.loanInterestRate + " %"],
    ] as [string, string][] : []),
    [t("loanPurpose"), data.loanPurpose || t("toComplete")],
    ...(data.loanForEquipment == null ? [] : [[t("loanForEquipment"), currency(data.loanForEquipment)] as [string, string]]),
    ...(data.loanForWorkingCapital == null ? [] : [[t("loanForWorkingCapital"), currency(data.loanForWorkingCapital)] as [string, string]]),
    [t("creditRationale"), data.creditRationale?.trim() || t("creditRationaleReview")],
  ];
}

export function workingCapitalDisplay(data: BusinessPlanData, format: (amount: number) => string, language: Language = "fr") {
  const t = documentTranslator(language);
  if (data.workingCapitalConfirmed) return format(data.workingCapital);
  return data.workingCapital ? format(data.workingCapital) + t("confirmationSuffix") : t("toEnter");
}

export function workingCapitalDocumentFields(data: BusinessPlanData, language: Language = "fr"): [string, string][] {
  const t = documentTranslator(language);
  const currency = (value: number) => localizedTnd(value, language);
  const rows: [string, string][] = [
    [data.workingCapitalConfirmed ? t("workingCapitalRetained") : t("workingCapitalReview"), workingCapitalDisplay(data, currency, language)],
    [t("workingCapitalRationale"), data.workingCapitalJustification || t("toComplete")],
  ];
  for (const [label, amount] of [
    [t("stock"), data.workingCapitalStock], [t("receivables"), data.workingCapitalReceivables],
    [t("payables"), data.workingCapitalPayables],
  ] as const) {
    if (amount != null) rows.push([label, currency(amount)]);
  }
  return rows;
}
