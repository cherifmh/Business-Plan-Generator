import { documentTranslator, type DocumentTranslator } from "@/i18n/documentMessages";
import { projectLanguage, type Language } from "@/i18n/language";
import type { BusinessPlanData, OperatingResults } from "@/types/businessPlan";
import { DEFAULT_CNSS_GROWTH } from "@/data/tunisianFiscalRules";
import { fiscalIssueLabels, fiscalLabels, fiscalRegimeLabels, fiscalText, fiscalTransitionLabels } from "@/i18n/fiscalMessages";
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

export const formatAmount = (value: number | undefined, language: Language = "fr"): string => {
  const t = documentTranslator(language);
  if (value === undefined || !Number.isFinite(value)) return t("notCalculable");
  const sign = value < 0 ? "-" : "";
  const [integerPart, decimalPart] = Math.abs(value).toFixed(3).split(".");
  return sign + integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0") + "." + decimalPart;
};

export const formatCurrency = (value: number | undefined, language: Language = "fr"): string => {
  const t = documentTranslator(language);
  return value === undefined || !Number.isFinite(value) ? t("notCalculable") : formatAmount(value, language) + t("currency");
};

export interface DocumentChargeTable {
  title: string;
  note?: string;
  head: string[];
  body: string[][];
  total?: string[];
  numericColumns?: number[];
  highlightedRows?: number[];
}

export function documentChargeTables(
  data: BusinessPlanData,
  years: OperatingResults["years"],
  adjustments: ReturnType<typeof manualCostReconciliation>,
): DocumentChargeTable[] {
  const language = projectLanguage(data.documentLanguage);
  const t = documentTranslator(language);
  const amount = (value: number | undefined) => formatAmount(value, language);
  const titles = {
    materials: t("materialsHeading"),
    personnel: t("personnelHeading"),
  };
  const tables: DocumentChargeTable[] = [];
  const yearHeaders = [t("description"), ...years.map((_, index) => t("yearPrefix") + (index + 1))];
  const proportional = (
    title: string,
    field: "materialsCost" | "personnelCost",
    label: string,
    rate: number,
  ): DocumentChargeTable => ({
    title,
    note: field === "personnelCost"
      ? t("personnelBasis")
      : t("materialBasis"),
    head: [t("financialYear"), t("referenceTurnover"), t("pctRate"), t("basis"), t("adjustment"), t("retained")],
    body: years.map((year, index) => {
      const adjustment = adjustments.find(row => row.year === index + 1 && row.label === label);
      const retained = year[field];
      return [t("yearPrefix") + (index + 1), amount(year.chargeTurnoverBasis), amount(rate),
        amount(adjustment?.baseline ?? retained), adjustment ? amount(adjustment.difference) : "—",
        amount(retained)];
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
        body: materials.map(item => [item.name || t("materialUnnamed"),
          ...years.map((_, index) => amount(rawMaterialLineCost(item, expensesGrowthFactor(data, index))))]),
        total: [t("retainedCharges"), ...years.map(year => amount(year.materialsCost))],
      });
    }
  }

  if (data.personnelCostMode === "percentage" && data.personnelCostPercentage != null) {
    tables.push(proportional(titles.personnel, "personnelCost", "Charges de personnel", data.personnelCostPercentage));
  } else {
    const personnel = (data.personnel ?? []).filter(item => item.position?.trim() || Number(item.salaryBrut) !== 0 && Number.isFinite(item.salaryBrut));
    const activeYears = years.map((year, index) => !isPersonnelCostLineIgnored(data, index + 1, year.fiscal));
    if (personnel.length || years.some(year => year.personnelCost) || adjustments.some(row => row.label === "Charges de personnel")) {
      tables.push({
        title: titles.personnel,
        note: activeYears.includes(false) ? t("salaryDashes") : undefined,
        head: yearHeaders,
        body: activeYears.includes(true) ? personnel.map(item => [item.position || t("positionUnnamed"),
          ...years.map((_, index) => {
            const cost = activeYears[index] ? personnelLineCost(item, index + 1, expensesGrowthFactor(data, index), data) : null;
            return cost === null ? "—" : amount(cost);
          })]) : [],
        total: [t("retainedCharges"), ...years.map(year => amount(year.personnelCost))],
      });
    }
  }
  return tables;
}

export function promoterDocumentFields(data: BusinessPlanData): [string, string | undefined][] {
  const t = documentTranslator(projectLanguage(data.documentLanguage));
  const choices: Record<string, Parameters<DocumentTranslator>[0]> = {
    universitaire: "university", formation_professionnelle: "vocational",
    secondaire: "secondary", primaire: "primary", autres: "otherEducation",
    celibataire: "single", marie: "married", veuf: "widowed", divorce: "divorced",
    accompli: "served", non_accompli: "notServed", non_obligatoire: "exemptService",
    propriete: "ownerHousing", location: "rentedHousing", famille: "familyHousing",
  };
  const choice = (value: string) => Object.prototype.hasOwnProperty.call(choices, value) ? t(choices[value]) : value;
  return [
    [t("name"), data.promoterName],
    [t("birth"), [data.promoterBirthDate, data.promoterBirthPlace].filter(Boolean).join(t("birthLink"))],
    [t("cin"), data.promoterCin],
    [t("cinDate"), data.promoterCinDate],
    [t("address"), data.promoterAddress],
    [t("phone"), data.promoterPhone],
    [t("email"), data.promoterEmail],
    [t("education"), choice(data.promoterEducationLevel)],
    [t("mainDegree"), data.promoterDiploma],
    [t("maritalStatus"), choice(data.promoterMaritalStatus)],
    [t("militaryService"), choice(data.promoterMilitaryService)],
    [t("housing"), choice(data.promoterHousingStatus)],
  ];
}

export function documentEquipmentTable(data: BusinessPlanData): DocumentChargeTable {
  const language = projectLanguage(data.documentLanguage);
  const t = documentTranslator(language);
  const amount = (value: number | undefined) => formatAmount(value, language);
  return {
    title: t("equipmentHeading"),
    head: [t("description"), t("unitPrice"), t("quantity"), t("vatRate"), t("vatTotal"), t("grossTotal")],
    body: (data.equipments ?? []).map(item => {
      const amounts = equipmentLineAmounts(item);
      const rate = item.tvaRate;
      return [
        item.name || t("equipmentUnnamed"),
        amount(amounts.unitHT ?? undefined),
        item.quantity != null && Number.isFinite(item.quantity) && item.quantity > 0 ? String(item.quantity) : t("toComplete"),
        rate != null && Number.isFinite(rate) && rate >= 0 ? rate + " %" : t("toComplete"),
        amount(amounts.totalTVA ?? undefined),
        amount(amounts.totalTTC ?? undefined),
      ];
    }),
  };
}

export function documentOperatingTables(data: BusinessPlanData, results: OperatingResults): DocumentChargeTable[] {
  const language = projectLanguage(data.documentLanguage);
  const t = documentTranslator(language);
  const amount = (value: number | undefined) => formatAmount(value, language);
  const title = t("operatingHeading");
  const rows: [string, (year: OperatingResults["years"][number]) => string][] = [
    [t("turnover"), year => amount(year.turnover)],
    [t("rawPurchases"), year => "(" + amount(year.materialsCost) + ")"],
    [t("personnel"), year => "(" + amount(year.personnelCost) + ")"],
    [t("external"), year => "(" + amount(year.servicesExterieursTotal) + ")"],
    [t("otherExternal"), year => "(" + amount(year.autresServicesExterieursTotal) + ")"],
    [t("amortization"), year => "(" + amount(year.amortization) + ")"],
    [t("financial"), year => "(" + amount(year.financialCharges) + ")"],
    [t("totalCharges"), year => "(" + amount(year.totalExpenses) + ")"],
    [t("preTax"), year => amount(year.preTaxIncome)],
    [t("taxes"), year => "(" + amount(year.totalTaxes) + ")"],
    [t("net"), year => amount(year.netResult)],
    [t("workingCapitalChange"), year => amount(year.variationBFR)],
    [t("initialInvestment"), year => amount(year.initialInvestment)],
    [t("cashNet"), year => amount(year.netCashFlow)],
    [t("discountRate"), () => (data.discountRate ?? 12) + " %"],
    [t("discountedFlow"), year => amount(year.discountedCashFlow)],
    [t("discountedCumulative"), year => amount(year.cumulativeDiscountedCashFlow)],
    [t("caf"), year => amount(year.cashFlow)],
  ];
  // Leave room for full millime values and repeat the same designations at the next group.
  const groupSize = Math.max(1, Math.ceil(results.years.length / Math.ceil(results.years.length / 6)));
  const tables: DocumentChargeTable[] = [];
  for (let start = 0; start < results.years.length; start += groupSize) {
    const years = results.years.slice(start, start + groupSize);
    tables.push({
      title: start ? t("operatingContinued") : title,
      head: [t("description"), ...years.map((_, index) => t("yearPrefix") + (start + index + (data.includeYearZero ? 0 : 1)))],
      body: rows.map(([label, get]) => [label, ...years.map(get)]),
    });
  }
  return tables;
}


export function documentAmortizationTables(results: OperatingResults, yearCount: number, language: Language = "fr"): DocumentChargeTable[] {
  const t = documentTranslator(language);
  const amount = (value: number | undefined) => formatAmount(value, language);
  if (!results.detailedAmortization.length) return [];
  const tables: DocumentChargeTable[] = [];
  const groupSize = Math.ceil(yearCount / Math.ceil(yearCount / 4));
  for (let start = 0; start < yearCount; start += groupSize) {
    const count = Math.min(groupSize, yearCount - start);
    tables.push({
      title: start ? t("amortizationContinued") : t("amortizationHeading"),
      head: [t("investment"), t("category"), t("rate"), t("value"), ...Array.from({ length: count }, (_, index) => t("yearPrefix") + (start + index + 1))],
      body: results.detailedAmortization.map(item => [
        item.name, getAmortizationCategory(item.categoryId)?.id ?? t("custom"), formatRate(item.rate),
        amount(item.ht), ...item.yearlyValues.slice(start, start + count).map(amount),
      ]),
    });
  }
  return tables;
}

export function documentAnnualTables(data: BusinessPlanData, years: OperatingResults["years"]) {
  const language = projectLanguage(data.documentLanguage);
  const t = documentTranslator(language);
  const amount = (value: number | undefined) => formatAmount(value, language);
  const period = years.map((_, index) => t("yearPrefix") + (index + 1));
  const turnover: DocumentChargeTable = {
    title: t("turnoverHeading"),
    head: [t("description"), ...period],
    body: [[t("turnover"), ...years.map(year => amount(year.turnover))]],
  };
  const labels: Record<string, string> = {
    rent: t("rent"), utilities: t("utilities"), maintenance: t("maintenance"), insurance: t("insurance"),
    fuel: t("fuel"), telecom: t("telecom"), advertising: t("ads"), bankFees: t("bankFees"), other: t("miscellaneous"),
  };
  const external: DocumentChargeTable = {
    title: t("externalHeading"),
    head: [t("charge"), ...period],
    body: Object.entries(data.externalCharges ?? {}).map(([key, chargeAmount]) => [
      labels[key] ?? key,
      ...years.map((_, index) => amount(chargeAmount * expensesGrowthFactor(data, index))),
    ]),
    total: [t("externalTotal"), ...years.map(year => amount(year.externalChargesTotal))],
  };
  const tax: DocumentChargeTable = {
    title: t("taxHeading"),
    head: [t("description"), ...period],
    body: [
      [t("tcl"), ...years.map(year => amount(year.tcl))],
      [years.some(year => year.fiscal) ? fiscalText(language, fiscalLabels.tax) : t("corporateTax"),
        ...years.map(year => amount(year.corporateTax))],
      ...(years.some(year => year.fiscal) ? [[fiscalText(language, fiscalLabels.css), ...years.map(year => amount(year.fiscal?.css))]] : []),
    ],
    total: [t("taxTotal"), ...years.map(year => amount(year.totalTaxes))],
  };
  return { turnover, external, tax };
}

export function documentFiscalTables(data: BusinessPlanData, years: OperatingResults["years"]): DocumentChargeTable[] {
  const rows = years.flatMap(year => year.fiscal ? [{ ...year.fiscal, paid: year.optionalTaxPaid, balance: year.optionalTaxBalance }] : []);
  if (!rows.length) return [];
  const language = projectLanguage(data.documentLanguage);
  const t = (value: readonly [string, string]) => fiscalText(language, value);
  const amount = (value?: number) => value === undefined ? "—" : formatAmount(value, language);
  const note = [t(fiscalLabels.simulation), rows[0].version];
  if (rows.some(row => row.social.quarters.some(quarter => quarter.status === "USER_PROVIDED_REFERENCE" && quarter.amount))) {
    note.push(t(fiscalLabels.cnssUserReference));
  }
  if (rows.some(row => row.social.quarters.some(quarter => quarter.status === "PROJECTION_ASSUMPTION" && quarter.amount))) {
    note.push(t(fiscalLabels.cnssProjection).replace("{rate}", String(data.fiscal?.cnssGrowthPercent ?? DEFAULT_CNSS_GROWTH)));
  }
  const issues = [...new Set(rows.flatMap(row => row.issues))];
  const tables: DocumentChargeTable[] = [{
    title: t(fiscalLabels.projection),
    note: [...note, ...issues.map(issue => t(fiscalIssueLabels[issue]))].join(" "),
    head: [t(fiscalLabels.year), t(fiscalLabels.regime), t(fiscalLabels.tax), t(fiscalLabels.css), t(fiscalLabels.social)],
    numericColumns: [0, 2, 3, 4],
    body: rows.map(row => [String(row.year), row.regime ? t(fiscalRegimeLabels[row.regime]) : "—",
      amount(row.tax), amount(row.css), amount(row.social.amount)]),
  }];
  const events = rows.filter(row => row.transition || row.payments.length || row.balance);
  if (events.length) tables.push({
    title: t(["Transitions et paiements du forfait optionnel", "الانتقالات ودفعات النظام التقديري الاختياري"]),
    head: [t(fiscalLabels.year), t(fiscalLabels.transition), t(["Échéances", "الآجال"]), t(["Versé", "المدفوع"]), t(["Solde", "الرصيد"])],
    numericColumns: [0, 3, 4],
    body: events.map(row => [
      String(row.year),
      row.transition ? [t(fiscalTransitionLabels[row.transition.reason]), row.transition.legalEffectiveDate].filter(Boolean).join(" · ") : "—",
      row.payments.map(payment => payment.date + " · " + amount(payment.amount)).join("\n") || "—",
      amount(row.paid), amount(row.balance),
    ]),
  });
  return tables;
}

export function splitDocumentYearTable(table: DocumentChargeTable, language: Language = "fr"): DocumentChargeTable[] {
  const t = documentTranslator(language);
  const periods = table.head.slice(1);
  if (periods.length <= 7 || !periods.every(period => /^(?:An|السنة) \d+$/u.test(period))) return [table];
  const groupSize = Math.ceil(periods.length / Math.ceil(periods.length / 7));
  const blocks: DocumentChargeTable[] = [];
  for (let start = 0; start < periods.length; start += groupSize) {
    const select = (row: string[]) => [row[0], ...row.slice(start + 1, start + 1 + groupSize)];
    blocks.push({
      title: start ? table.title.replace(/^\d+\.\d+\s+/u, "") + t("continued") : table.title,
      note: start ? undefined : table.note,
      head: select(table.head),
      body: table.body.map(select),
      total: table.total ? select(table.total) : undefined,
    });
  }
  return blocks;
}
