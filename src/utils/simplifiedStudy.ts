import type { BusinessPlanData, ExternalCharges, OperatingResults, RiskMetric, SimplifiedOperatingInput } from "@/types/businessPlan";
import type { SimplifiedMessage } from "@/i18n/simplifiedMessages";
import {
  calculateFinancialPlan, calculateOperatingResults, equipmentInputsComplete, equipmentLineAmounts,
  isRawMaterialsLineIgnored, loanInputsComplete,
} from "./financialCalculations";

export const operatingInputs = [
  "otherIncome", "maintenanceSupplies", "officeSupplies", "smallTools", "businessTax", "vehicleTax",
] as const satisfies readonly SimplifiedOperatingInput[];

export const riskMetrics = [
  "nationalRecovery", "regionalRecovery", "agencyConcentration", "nationalConcentration",
] as const satisfies readonly RiskMetric[];

export const riskEntries = ["btsStatus", "bankStatus", ...riskMetrics] as const;

type AmountRow = { label: SimplifiedMessage; annual?: number; total?: boolean };

export function simplifiedInvestments(data: BusinessPlanData) {
  const plan = calculateFinancialPlan(data);
  const complete = equipmentInputsComplete(data.equipments);
  const equipment = (category: "equipment" | "transport" | undefined) => {
    const items = data.equipments.filter(item => {
      const assigned = item.simplifiedCategory;
      return (assigned === "equipment" || assigned === "transport" ? assigned : undefined) === category;
    });
    if (!items.length || !equipmentInputsComplete(items)) return undefined;
    return items.reduce((sum, item) => sum + (equipmentLineAmounts(item).totalTTC ?? 0), 0);
  };
  const uses: AmountRow[] = [
    { label: "amendment", annual: data.amenagements },
    { label: "equipment", annual: equipment("equipment") },
    { label: "transport", annual: equipment("transport") },
    { label: "fad", annual: data.simplified?.fad },
    { label: "bfr", annual: data.workingCapitalConfirmed || data.workingCapital !== 0 ? data.workingCapital : undefined },
    ...(data.startupCosts ? [{ label: "setup", annual: data.startupCosts } as const] : []),
    ...(data.equipments.some(item => item.simplifiedCategory !== "equipment" && item.simplifiedCategory !== "transport")
      ? [{ label: "uncategorized", annual: equipment(undefined) } as const] : []),
    { label: "uses", annual: complete ? plan.uses : undefined, total: true },
  ];
  const funding: AmountRow[] = [
    { label: "selfFunding", annual: data.personalContribution + data.dotation + data.grantAmount, total: true },
    { label: "equity", annual: data.personalContribution },
    { label: "allocation", annual: data.dotation },
    { label: "grant", annual: data.grantAmount },
    { label: "mediumLoan", annual: data.bankLoan },
    ...(data.otherFunding ? [{ label: "otherFunding", annual: data.otherFunding } as const] : []),
    { label: "resources", annual: plan.resources, total: true },
    { label: "gap", annual: complete ? plan.gap : undefined },
  ];
  return { uses, funding };
}

export function simplifiedOperatingAccount(data: BusinessPlanData, results: OperatingResults = calculateOperatingResults(data)) {
  const year = results.years[data.includeYearZero ? 1 : 0];
  const declared = data.simplified?.annual;
  const overrides = data.manualProjections?.[0];
  const salesEntered = data.products.some(item => item.name.trim() || item.priceUnit !== 0 || item.quantityAnnual !== 0)
    || overrides?.turnover !== undefined;
  const knownIncome = salesEntered || declared?.otherIncome !== undefined;
  const materialsVentilated = !isRawMaterialsLineIgnored(data) && overrides?.materialsCost === undefined;
  const externalVentilated = overrides?.servicesExterieursTotal === undefined;
  const { rent, utilities, maintenance, insurance, fuel, telecom, advertising, bankFees, other } = data.externalCharges;
  const externalGiven = (key: keyof ExternalCharges) => data.externalCharges[key] !== 0 || data.simplified?.externalEntered?.includes(key);
  const detail = (key: keyof ExternalCharges) => externalVentilated && externalGiven(key) ? data.externalCharges[key] : undefined;
  const financingKnown = loanInputsComplete(data);
  const interest = financingKnown ? results.loanRepayment[0]?.interest ?? 0 : undefined;
  const financialVentilated = interest !== undefined && overrides?.financialCharges === undefined;
  const totalIncome = year.turnover + (year.otherIncome ?? 0);
  const taxes = year.totalTaxes;
  // Utilities and fuel are already included in services extérieurs by the shared engine.
  const movedToConsumables = externalVentilated ? utilities + fuel : 0;
  const supplies = (declared?.maintenanceSupplies ?? 0) + (declared?.officeSupplies ?? 0) + (declared?.smallTools ?? 0);
  const identifiableExternal = externalVentilated ? rent + maintenance + insurance : 0;
  const miscKnown = overrides?.autresServicesExterieursTotal === undefined;
  const miscTotal = telecom + advertising + bankFees + other;
  const miscellaneous = miscKnown && (["telecom", "advertising", "bankFees", "other"] as const).some(externalGiven) ? miscTotal : undefined;
  const externalTotal = year.externalChargesTotal - movedToConsumables;
  const unallocatedExternal = externalTotal - identifiableExternal - (miscKnown ? miscTotal : 0);
  const totalCosts = year.totalExpenses + taxes;
  const rows: AmountRow[] = [
    { label: "turnover", annual: salesEntered ? year.turnover : undefined },
    { label: "otherIncome", annual: year.otherIncome },
    { label: "totalIncome", annual: knownIncome ? totalIncome : undefined, total: true },
    { label: "consumables", annual: year.materialsCost + movedToConsumables + supplies, total: true },
    { label: "materials", annual: materialsVentilated && data.rawMaterials.length > 0 ? year.materialsCost : undefined },
    { label: "utilities", annual: detail("utilities") },
    { label: "fuel", annual: detail("fuel") },
    { label: "maintenanceSupplies", annual: declared?.maintenanceSupplies },
    { label: "officeSupplies", annual: declared?.officeSupplies },
    { label: "smallTools", annual: declared?.smallTools },
    ...(!materialsVentilated ? [{ label: "unallocated", annual: year.materialsCost } as const] : []),
    { label: "external", annual: externalTotal, total: true },
    { label: "rent", annual: detail("rent") },
    { label: "maintenance", annual: detail("maintenance") },
    { label: "insurance", annual: detail("insurance") },
    { label: "miscellaneous", annual: miscellaneous },
    ...(!externalVentilated || !miscKnown ? [{ label: "unallocated", annual: unallocatedExternal } as const] : []),
    { label: "taxes", annual: taxes, total: true },
    { label: "businessTax", annual: declared?.businessTax },
    { label: "vehicleTax", annual: declared?.vehicleTax },
    { label: "otherTaxes", annual: taxes - (declared?.businessTax ?? 0) - (declared?.vehicleTax ?? 0) },
    { label: "staff", annual: year.personnelCost, total: true },
    { label: "netSalaries" },
    { label: "employeeSocial" },
    { label: "otherStaff" },
    ...(year.personnelCost !== 0 ? [{ label: "unallocated", annual: year.personnelCost } as const] : []),
    { label: "depreciation", annual: equipmentInputsComplete(data.equipments) ? year.amortization : undefined },
    { label: "financial", annual: financingKnown || overrides?.financialCharges !== undefined ? year.financialCharges : undefined, total: true },
    { label: "loanInterest", annual: financialVentilated ? interest : undefined },
    ...(overrides?.financialCharges !== undefined ? [{ label: "unallocated", annual: year.financialCharges } as const] : []),
    { label: "totalCosts", annual: financingKnown && equipmentInputsComplete(data.equipments) ? totalCosts : undefined, total: true },
    { label: "result", annual: knownIncome && financingKnown && equipmentInputsComplete(data.equipments) ? year.netResult : undefined, total: true },
  ];
  return rows.map(row => ({ ...row, monthly: row.annual === undefined ? undefined : row.annual / 12 }));
}
