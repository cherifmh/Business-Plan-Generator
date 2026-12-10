import { isSimplified } from "@/data/projectModel";
import { initialData } from "@/data/initialData";
import type { BusinessPlanData } from "@/types/businessPlan";
import { DEBT_COVERAGE_THRESHOLD, summarizeDebtCoverage } from "@/utils/bankingAnalysis";
import { calculateFinancialPlan, calculateOperatingResults } from "@/utils/financialCalculations";
import { simplifiedOperatingAccount } from "@/utils/simplifiedStudy";
import { fiscalIncomplete } from "@/utils/tunisianFiscal";

export interface Fact { id: string; source: string; valeur: string }

export const format = (value: number) => value.toLocaleString("fr-FR", { maximumFractionDigits: 3 }).replace(/\u202f|\u00a0/g, " ");
export const money = (value: number) => format(value) + " TND";
const notComputable = "non calculable";

export function financeFacts(project: Partial<BusinessPlanData>, qualitative: boolean): Fact[] {
  const data = { ...initialData, ...project };
  const simplified = isSimplified(data);
  const finance = calculateFinancialPlan(data);
  const salesEntered = project.products?.some(product => product.priceUnit > 0 && product.quantityAnnual > 0)
    || Object.entries(project.manualProjections ?? {}).some(([index, row]) => Number(index) >= 0 && row?.turnover !== undefined);
  const loanDeclared = (data.bankLoan ?? 0) > 0;
  if (!salesEntered && !finance.uses && !finance.resources && !loanDeclared && !data.importedNumberReview?.some(issue => !issue.reviewed)) return [];

  const results = calculateOperatingResults(data);
  const { summary } = results;
  const years = results.years.slice(data.includeYearZero ? 1 : 0);
  const debt = summarizeDebtCoverage(data, results);
  const debtShortfalls = debt.debtYears.filter(period => period.coverage < DEBT_COVERAGE_THRESHOLD);
  const incompleteFiscalProjection = years.some(year => fiscalIncomplete(year.fiscal));
  const complete = salesEntered && years[0]?.turnover > 0 && finance.uses > 0 && debt.scheduleComplete
    && !debt.coverageIncomplete && (simplified || Number.isFinite(summary.van))
    && !incompleteFiscalProjection && !data.importedNumberReview?.some(issue => !issue.reviewed);
  const facts: Fact[] = [];
  const add = (id: string, source: string, valeur: string) => facts.push({ id, source, valeur });
  if (incompleteFiscalProjection) {
    add("fiscalUnconfirmed", "Hypothèses fiscales et sociales", "Des éléments fiscaux ou sociaux requis restent à confirmer.");
  }
  if (qualitative) {
    if (loanDeclared && (!debt.scheduleComplete || debt.coverageIncomplete)) {
      add("financingUnconfirmed", "Condition de financement", "Les conditions ou l’échéancier de remboursement restent à confirmer.");
    }
    if (debtShortfalls.length) {
      add("repaymentRisk", "Risque prévisionnel", "La couverture de la dette est insuffisante à certaines échéances selon la grille indicative interne.");
    }
    if (finance.uses > 0 && Math.abs(finance.gap) >= 0.001) {
      add("financingGap", "Cohérence du montage", "Un écart reste à résoudre entre besoins et ressources.");
    }
    return facts;
  }

  const amount = (id: string, source: string, value: number, period: string) =>
    add(id, source, period + " · " + (Number.isFinite(value) ? money(value) : notComputable));
  if (finance.uses > 0) {
    amount("investment", "Coût total du projet", finance.uses, "Montage initial");
    amount("fundingResources", "Total des ressources du plan de financement", finance.resources, "Montage initial");
    amount("personalEquity", "Apport personnel", data.personalContribution, "Montage initial");
    amount("fundingGap", "Écart du plan de financement (ressources moins besoins)", finance.gap, "Montage initial");
    if (data.dotation) amount("fundingAllocation", "Dotation déclarée au plan de financement", data.dotation, "Montage initial");
    if (data.grantAmount) amount("fundingGrant", "Subvention déclarée au plan de financement", data.grantAmount, "Montage initial");
    if (data.otherFunding) amount("fundingOther", "Autres financements déclarés au plan de financement", data.otherFunding, "Montage initial");
  }
  if (loanDeclared) {
    amount("requestedLoan", "Crédit bancaire du plan de financement", data.bankLoan, "Montage initial");
    if (Number.isFinite(project.loanDuration) && project.loanDuration > 0) {
      add("loanDuration", "Durée déclarée du crédit", format(project.loanDuration) + " mois");
    }
    if (Number.isFinite(project.loanInterestRate) && project.loanInterestRate >= 0) {
      add("loanInterestRate", "Taux annuel déclaré du crédit", format(project.loanInterestRate) + " %");
    }
  } else if (data.bankLoan === 0) {
    add("noLoan", "Crédit demandé", "Aucun crédit déclaré.");
  }
  if (!complete) {
    add("incompleteProjection", "Validité du dossier", "Données essentielles manquantes ou à confirmer. Avis réservé.");
  }
  if (salesEntered) {
    amount("revenueStart", "Chiffre d’affaires prévisionnel", years[0].turnover, "Année 1");
    if (!simplified && years.length > 1) amount("revenueEnd", "Chiffre d’affaires prévisionnel", years[years.length - 1].turnover, "Année " + years.length);
    if (simplified) {
      const account = simplifiedOperatingAccount(data, results);
      const result = account.find(row => row.label === "result");
      const costs = account.find(row => row.label === "totalCosts");
      if (result?.annual !== undefined) amount("netResult", "Résultat net prévisionnel", result.annual, "Année 1");
      if (result?.monthly !== undefined) amount("monthlyNetResult", "Résultat net prévisionnel, moyenne mensuelle", result.monthly, "Moyenne mensuelle de l’année 1");
      if (costs?.annual !== undefined) amount("operatingCosts", "Total des charges prévisionnelles", costs.annual, "Année 1");
    } else {
      amount("netResult", "Résultat net prévisionnel", summary.cruiseYearData.netResult, "Année " + summary.cruiseYear);
    }
    const firstLoss = years.findIndex(year => year.netResult < 0) + 1;
    if (years.every(year => year.netResult < 0)) {
      add("persistentLoss", "Risque prévisionnel", "Résultat net déficitaire sur tout l’horizon.");
    }
    if (firstLoss && firstLoss !== (simplified ? 1 : summary.cruiseYear)) {
      amount("netLoss", "Résultat net prévisionnel déficitaire", years[firstLoss - 1].netResult, "Année " + firstLoss);
    }
    amount("cashFlow", "Capacité d’autofinancement prévisionnelle (CAF)", years[0].cashFlow, "Année 1");
    if (!simplified) amount("breakEven", "Seuil de rentabilité prévisionnel", summary.breakEvenPoint ?? NaN, "Année " + summary.cruiseYear);
  }
  if (!simplified && finance.uses > 0 && salesEntered) {
    const horizon = years.length === 1 ? "Année 1" : "Années 1 à " + years.length;
    const valueAtStake = debt.scheduleComplete && Number.isFinite(summary.van);
    amount("npv", "VAN prévisionnelle", valueAtStake ? summary.van : NaN, horizon);
    const irr = debt.scheduleComplete && Number.isFinite(summary.roi) ? format(summary.roi) + " %" : notComputable;
    add("irr", "TRI prévisionnel", horizon + " · " + irr);
  }
  if (!loanDeclared) return facts;
  if (!debt.minimum) {
    add("debtUnknown", "Couverture prévisionnelle du service de la dette", notComputable + " · Échéancier à vérifier.");
    return facts;
  }
  const debtPeriod = (period: typeof debt.minimum) => "Année " + period.year;
  const coverage = (period: typeof debt.minimum) => format(period.coverage) + " fois";
  add("debtConvention", "Couverture du service de la dette", "CAF + intérêts, rapportés au service annuel. Référence indicative de la grille interne uniquement.");
  add("debtPeriods", "Exercices prévisionnels avec échéances dans l’horizon",
    debt.debtYears.map(debtPeriod).join(", "));
  add("debtMinimum", "Couverture minimale du service de la dette", debtPeriod(debt.minimum) + " · " + coverage(debt.minimum));
  amount("debtService", "Service annuel de la dette (annuité, capital et intérêts)", debt.minimum.service, debtPeriod(debt.minimum));
  for (const period of debtShortfalls) {
    add("debtShortfall" + period.year, "Couverture insuffisante selon la grille interne", debtPeriod(period)
      + (period === debt.minimum ? "" : " · " + coverage(period)));
  }
  return facts;
}
