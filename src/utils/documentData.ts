import type { BusinessPlanData, OperatingResults } from "@/types/businessPlan";
import { formatRate, getAmortizationCategory } from "@/data/amortizationCategories";
import {
  equipmentLineAmounts,
  expensesGrowthFactor,
  isPersonnelCostLineIgnored,
  isRawMaterialsLineIgnored,
  manualCostReconciliation,
  personnelLineCost,
  rawMaterialLineCost,
} from "./financialCalculations";

export const documentPalette = {
  ink: "202E29",
  primary: "185545",
  muted: "50645A",
  tint: "EAF1E8",
  line: "D6DED4",
};

export const formatAmount = (value: number | undefined): string => {
  if (value === undefined || !Number.isFinite(value)) return "Non calculable";
  const sign = value < 0 ? "-" : "";
  const [integerPart, decimalPart] = Math.abs(value).toFixed(3).split(".");
  return sign + integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0") + "." + decimalPart;
};

export const formatCurrency = (value: number | undefined): string =>
  value === undefined || !Number.isFinite(value) ? "Non calculable" : formatAmount(value) + " TND";

export interface DocumentChargeTable {
  title: string;
  note?: string;
  head: string[];
  body: string[][];
  total?: string[];
}

export function documentChargeTables(
  data: BusinessPlanData,
  years: OperatingResults["years"],
  adjustments: ReturnType<typeof manualCostReconciliation>,
): DocumentChargeTable[] {
  const titles = {
    materials: "8.2 Achats de matières premières et consommations (TND)",
    personnel: "8.3 Charges de personnel et cotisations (TND)",
  };
  const tables: DocumentChargeTable[] = [];
  const yearHeaders = ["Désignation", ...years.map((_, index) => "An " + (index + 1))];
  const proportional = (
    title: string,
    field: "materialsCost" | "personnelCost",
    label: string,
    rate: number,
  ): DocumentChargeTable => ({
    title,
    note: field === "personnelCost"
      ? "Budget global de charges de personnel établi en proportion du chiffre d’affaires prévisionnel."
      : "Budget des matières et consommations établi en proportion du chiffre d’affaires prévisionnel.",
    head: ["Exercice", "CA de référence (TND)", "Taux (%)", "Base (TND)", "Ajustement (TND)", "Retenu (TND)"],
    body: years.map((year, index) => {
      const adjustment = adjustments.find(row => row.year === index + 1 && row.label === label);
      const retained = year[field];
      return ["An " + (index + 1), formatAmount(year.chargeTurnoverBasis), formatAmount(rate),
        formatAmount(adjustment?.baseline ?? retained), adjustment ? formatAmount(adjustment.difference) : "—",
        formatAmount(retained)];
    }),
  });
  if (isRawMaterialsLineIgnored(data)) {
    tables.push(proportional(titles.materials, "materialsCost", "Achats de matières", data.rawMaterialsCostPercentage));
  } else {
    const materials = (data.rawMaterials ?? []).filter(item => item.name?.trim() || item.costUnit || item.quantityAnnual);
    if (materials.length || years.some(year => year.materialsCost) || adjustments.some(row => row.label === "Achats de matières")) {
      tables.push({
        title: titles.materials,
        head: yearHeaders,
        body: materials.map(item => [item.name || "Matière sans désignation",
          ...years.map((_, index) => formatAmount(rawMaterialLineCost(item, expensesGrowthFactor(data, index))))]),
        total: ["Charges retenues", ...years.map(year => formatAmount(year.materialsCost))],
      });
    }
  }

  if (data.personnelCostMode === "percentage" && data.personnelCostPercentage != null) {
    tables.push(proportional(titles.personnel, "personnelCost", "Charges de personnel", data.personnelCostPercentage));
  } else {
    const personnel = (data.personnel ?? []).filter(item => item.position?.trim() || Number(item.salaryBrut) !== 0 && Number.isFinite(item.salaryBrut));
    const activeYears = years.map((_, index) => !isPersonnelCostLineIgnored(data, index + 1));
    if (personnel.length || years.some(year => year.personnelCost) || adjustments.some(row => row.label === "Charges de personnel")) {
      tables.push({
        title: titles.personnel,
        note: activeYears.includes(false) ? "Les tirets signalent les exercices ou postes sans charge salariale détaillée applicable." : undefined,
        head: yearHeaders,
        body: activeYears.includes(true) ? personnel.map(item => [item.position || "Poste sans désignation",
          ...years.map((_, index) => {
            const cost = activeYears[index] ? personnelLineCost(item, index + 1, expensesGrowthFactor(data, index), data) : null;
            return cost === null ? "—" : formatAmount(cost);
          })]) : [],
        total: ["Charges retenues", ...years.map(year => formatAmount(year.personnelCost))],
      });
    }
  }
  return tables;
}

export function promoterDocumentFields(data: BusinessPlanData): [string, string | undefined][] {
  return [
    ["Nom et prénom", data.promoterName],
    ["Date et lieu de naissance", [data.promoterBirthDate, data.promoterBirthPlace].filter(Boolean).join(" à ")],
    ["Numéro CIN", data.promoterCin],
    ["Délivrée le", data.promoterCinDate],
    ["Adresse", data.promoterAddress],
    ["Téléphone", data.promoterPhone],
    ["Email", data.promoterEmail],
    ["Niveau d’instruction", data.promoterEducationLevel],
    ["Diplôme principal", data.promoterDiploma],
    ["Situation familiale", data.promoterMaritalStatus],
    ["Service militaire", data.promoterMilitaryService],
    ["Logement", data.promoterHousingStatus],
  ];
}

export function documentEquipmentTable(data: BusinessPlanData): DocumentChargeTable {
  return {
    title: "6.1 Nouveaux équipements (TND)",
    head: ["Désignation", "Prix unit. HTVA", "Qté", "Taux TVA", "TVA totale", "Total TTC"],
    body: (data.equipments ?? []).map(item => {
      const amounts = equipmentLineAmounts(item);
      const rate = item.tvaRate;
      return [
        item.name || "Équipement sans désignation",
        formatAmount(amounts.unitHT ?? undefined),
        item.quantity != null && Number.isFinite(item.quantity) && item.quantity > 0 ? String(item.quantity) : "À compléter",
        rate != null && Number.isFinite(rate) && rate >= 0 ? rate + " %" : "À compléter",
        formatAmount(amounts.totalTVA ?? undefined),
        formatAmount(amounts.totalTTC ?? undefined),
      ];
    }),
  };
}

export function documentOperatingTables(data: BusinessPlanData, results: OperatingResults): DocumentChargeTable[] {
  const title = "8.8 Tableau d’exploitation prévisionnel (TND)";
  const rows: [string, (year: OperatingResults["years"][number]) => string][] = [
    ["Chiffre d’affaires", year => formatAmount(year.turnover)],
    ["Achats de matières premières", year => "(" + formatAmount(year.materialsCost) + ")"],
    ["Charges de personnel", year => "(" + formatAmount(year.personnelCost) + ")"],
    ["Services extérieurs", year => "(" + formatAmount(year.servicesExterieursTotal) + ")"],
    ["Autres services extérieurs", year => "(" + formatAmount(year.autresServicesExterieursTotal) + ")"],
    ["Amortissements", year => "(" + formatAmount(year.amortization) + ")"],
    ["Charges financières", year => "(" + formatAmount(year.financialCharges) + ")"],
    ["Total des charges", year => "(" + formatAmount(year.totalExpenses) + ")"],
    ["Résultat avant impôt", year => formatAmount(year.preTaxIncome)],
    ["Impôts et fiscalité", year => "(" + formatAmount(year.totalTaxes) + ")"],
    ["Résultat net", year => formatAmount(year.netResult)],
    ["Variation du BFR", year => formatAmount(year.variationBFR)],
    ["Investissement initial (flux)", year => formatAmount(year.initialInvestment)],
    ["Flux net de trésorerie", year => formatAmount(year.netCashFlow)],
    ["Taux d’actualisation", () => (data.discountRate ?? 12) + " %"],
    ["Flux actualisé", year => formatAmount(year.discountedCashFlow)],
    ["Cumul des flux actualisés", year => formatAmount(year.cumulativeDiscountedCashFlow)],
    ["Capacité d’autofinancement (CAF)", year => formatAmount(year.cashFlow)],
  ];
  // Leave room for full millime values and repeat the same designations at the next group.
  const groupSize = Math.max(1, Math.ceil(results.years.length / Math.ceil(results.years.length / 6)));
  const tables: DocumentChargeTable[] = [];
  for (let start = 0; start < results.years.length; start += groupSize) {
    const years = results.years.slice(start, start + groupSize);
    tables.push({
      title: start ? "Tableau d’exploitation prévisionnel, suite (TND)" : title,
      head: ["Désignation", ...years.map((_, index) => "An " + (start + index + (data.includeYearZero ? 0 : 1)))],
      body: rows.map(([label, get]) => [label, ...years.map(get)]),
    });
  }
  return tables;
}


export function documentAmortizationTables(results: OperatingResults, yearCount: number): DocumentChargeTable[] {
  if (!results.detailedAmortization.length) return [];
  const tables: DocumentChargeTable[] = [];
  const groupSize = Math.ceil(yearCount / Math.ceil(yearCount / 4));
  for (let start = 0; start < yearCount; start += groupSize) {
    const count = Math.min(groupSize, yearCount - start);
    tables.push({
      title: start ? "Amortissements, suite (TND)" : "8.6 Tableau détaillé des amortissements (TND)",
      head: ["Investissement", "Catégorie", "Taux", "Valeur", ...Array.from({ length: count }, (_, index) => "An " + (start + index + 1))],
      body: results.detailedAmortization.map(item => [
        item.name, getAmortizationCategory(item.categoryId)?.id ?? "Personnalisé", formatRate(item.rate),
        formatAmount(item.ht), ...item.yearlyValues.slice(start, start + count).map(formatAmount),
      ]),
    });
  }
  return tables;
}
