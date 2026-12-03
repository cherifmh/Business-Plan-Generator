import type { BusinessPlanData } from "@/types/businessPlan";
import { calculateFinancialPlan, equipmentInputsComplete } from "./financialCalculations";

export const tnd = (value: number) => new Intl.NumberFormat("fr-TN", {
  maximumFractionDigits: 3,
}).format(value).replace(/[\u202f\u00a0]/g, " ") + " TND";

export function workingCapitalEstimate(data: BusinessPlanData) {
  const { workingCapitalStock: stock, workingCapitalReceivables: clients, workingCapitalPayables: suppliers } = data;
  if (stock == null || clients == null || suppliers == null) return undefined;
  return stock + clients - suppliers;
}

export function reviewProject(data: BusinessPlanData) {
  const plan = calculateFinancialPlan(data);
  const loan = data.bankLoan || data.loanAmount;
  const estimate = workingCapitalEstimate(data);
  const issues: { step: number; text: string }[] = [];
  const add = (step: number, text: string) => issues.push({ step, text });
  if (!data.promoterName.trim()) add(1, "Renseigner le nom du promoteur.");
  if (!data.projectTitle.trim() || !data.projectDescription.trim()) add(3, "Préciser le titre et l’activité du projet.");
  if (loan <= 30000) add(4, "Vérifier le montant du crédit pour le modèle BTS supérieur à 30 000 TND.");
  if (loan > 0 && data.loanDuration <= 0) add(4, "Renseigner une durée de crédit positive.");
  if (data.bankLoan !== data.loanAmount) add(4, "Rapprocher le montant demandé et le crédit du plan de financement.");
  if ((data.loanForEquipment ?? 0) + (data.loanForWorkingCapital ?? 0) > loan + 0.0005) add(4, "Le total des affectations dépasse le crédit demandé.");
  if ((data.loanForWorkingCapital ?? 0) > data.workingCapital + 0.0005) add(4, "La part du crédit affectée au fonds dépasse le montant retenu.");
  if (!data.loanPurpose.trim()) add(4, "Décrire l’utilisation du crédit.");
  if (!data.creditRationale?.trim()) add(10, "Valider le motif du recours au crédit pour la rubrique 4.");
  if (!data.workingCapitalConfirmed) add(4, data.workingCapital
    ? "Confirmer le montant de fonds de roulement proposé."
    : "Renseigner le fonds de roulement ou confirmer un montant nul.");
  if (data.workingCapital > 0 && !data.workingCapitalJustification?.trim()) add(4, "Expliquer le besoin en fonds de roulement.");
  if (data.workingCapitalConfirmed && estimate != null && Math.abs(estimate - data.workingCapital) >= 0.001) add(4, "Expliquer l’écart entre le besoin estimé et le fonds retenu.");
  if (data.importedNumberReview?.some(issue => !issue.reviewed)) add(10, "Qualifier les montants historiques à vérifier.");
  if (!data.riskBtsAnswered || !data.riskBankAnswered || !data.guaranteesAnswered) add(5, "Confirmer les déclarations de crédits en cours et de garanties.");
  if (!equipmentInputsComplete(data.equipments || [])) add(6, "Compléter le prix, la quantité et le taux de TVA des investissements signalés.");
  else if (!plan.uses || Math.abs(plan.gap) >= 0.001) add(6, "Équilibrer les besoins et les ressources du plan de financement.");
  if (!data.marketStudy.trim()) add(7, "Renseigner l’étude de marché.");
  if (!data.products.length && !data.manualProjections?.[0]?.turnover) add(8, "Documenter l’hypothèse de ventes de la première année.");
  if (!data.conclusion.trim()) add(10, "Rédiger la conclusion du dossier.");
  return issues;
}

export function creditDocumentFields(data: BusinessPlanData): [string, string][] {
  return [
    ["Montant du crédit sollicité", tnd(data.loanAmount)],
    ["Durée du crédit", data.loanDuration + " mois"],
    ["Taux annuel retenu", data.loanInterestRate + " %"],
    ["Objet du crédit", data.loanPurpose || "À compléter"],
    ...(data.loanForEquipment == null ? [] : [["Part du crédit pour les équipements", tnd(data.loanForEquipment)] as [string, string]]),
    ...(data.loanForWorkingCapital == null ? [] : [["Part du crédit pour le fonds de roulement", tnd(data.loanForWorkingCapital)] as [string, string]]),
    ["Justification du crédit", data.creditRationale?.trim() || "Motif à confirmer en relecture"],
  ];
}

export function workingCapitalDisplay(data: BusinessPlanData, format: (amount: number) => string) {
  if (data.workingCapitalConfirmed) return format(data.workingCapital);
  return data.workingCapital ? format(data.workingCapital) + " · à confirmer" : "À renseigner";
}

export function workingCapitalDocumentFields(data: BusinessPlanData): [string, string][] {
  const rows: [string, string][] = [
    [data.workingCapitalConfirmed ? "Fonds de roulement retenu" : "Fonds de roulement à confirmer", workingCapitalDisplay(data, tnd)],
    ["Justification du fonds de roulement", data.workingCapitalJustification || "À compléter"],
  ];
  for (const [label, amount] of [
    ["Stock", data.workingCapitalStock], ["Créances clients", data.workingCapitalReceivables],
    ["Dettes fournisseurs", data.workingCapitalPayables],
  ] as const) {
    if (amount != null) rows.push([label, tnd(amount)]);
  }
  return rows;
}
