import type { FiscalInputs, FiscalRegime, FiscalYearInputs } from "@/types/businessPlan";
import { CNSS_CLASS_COEFFICIENTS, CNSS_RATE, CNSS_SCHEDULES, CSS_RULES, DEFAULT_CNSS_GROWTH, FISCAL_LIMITS as rules, FISCAL_VERSION, IRPP_SCHEDULES } from "@/data/tunisianFiscalRules";

export const roundMillime = (value: number) => Math.round((value + Number.EPSILON) * 1000) / 1000;
const amount = (value?: number) => typeof value === "number" && Number.isFinite(value) ? value : 0;
const positive = (value?: number) => Math.max(0, amount(value));

export function progressiveIRPP(income: number, year = 2025): number {
  const schedule = [...IRPP_SCHEDULES].reverse().find(entry => year >= entry.from);
  if (!schedule) return 0;
  let previous = 0;
  let tax = 0;
  for (const [limit, rate] of schedule.brackets) {
    tax += Math.max(0, Math.min(income, limit) - previous) * rate;
    if (income <= limit) break;
    previous = limit;
  }
  return tax;
}

export function cnssQuarters(year: number, fiscal: FiscalInputs, classNumber = 1, smigOverride?: number) {
  const index = Math.min(10, Math.max(1, Math.trunc(amount(classNumber)) || 1)) - 1;
  const growth = fiscal.cnssGrowthPercent ?? DEFAULT_CNSS_GROWTH;
  const last = CNSS_SCHEDULES[CNSS_SCHEDULES.length - 1];
  const effective = /^([12]\d{3})-(0[1-9]|1[0-2])-\d\d$/.exec(fiscal.cnssEffectiveDate ?? "");
  return [1, 2, 3, 4].map(quarter => {
    const scheduleYear = year - (quarter === 1 ? 1 : 0);
    const known = CNSS_SCHEDULES.find(entry => entry.year === scheduleYear);
    const active = !effective || year > Number(effective[1])
      || (year === Number(effective[1]) && quarter >= Math.ceil(Number(effective[2]) / 3));
    const projected = scheduleYear > last.year;
    const override = positive(smigOverride) > 0;
    const value = override ? amount(smigOverride) * CNSS_CLASS_COEFFICIENTS[index] * CNSS_RATE * 3
      : known ? known.amounts[index] / 1000
      : projected ? last.amounts[index] / 1000 * (1 + growth / 100) ** (scheduleYear - last.year) : undefined;
    const status = override ? "BUSINESS_CONVENTION" : known?.status
      ?? (projected ? "PROJECTION_ASSUMPTION" : "REQUIRES_VALIDATION");
    return { quarter, scheduleYear, status, amount: active && value === undefined ? undefined : active ? roundMillime(value!) : 0 };
  });
}

export type FiscalTransitionReason = "autoLimit" | "autoExpiry" | "flatLimit" | "ineligible" | "voluntary";
type Eligibility = "eligible" | "ineligible" | "unknown";

export function fiscalEligibility(fiscal: FiscalInputs, regime: FiscalRegime, annual: FiscalYearInputs = {}): Eligibility {
  const facts = { ...fiscal.eligibility, ...annual.eligibility };
  if (regime === "auto") return fiscal.category === "bnc" && facts.autoBncException !== true ? "ineligible" : facts.auto ?? "unknown";
  if (regime !== "forfaitaire" && regime !== "optionnel") return "eligible";
  if (fiscal.category === "bnc" || facts.imports || facts.wholesale || facts.brokerage || facts.taxAuditReal) return "ineligible";
  if (fiscal.category !== "bic") return "unknown";
  if (regime === "forfaitaire") {
    if (facts.ordinaryExcludedActivity || facts.realVat || facts.multipleEstablishments || facts.otherBicReal
        || facts.commissions || facts.alcoholProduction || facts.transportExcluded) return "ineligible";
    return facts.ordinary ?? "unknown";
  }
  if (facts.ordinaryExcludedActivity && facts.optionalReadmittedActivity !== true) return "ineligible";
  return facts.optional ?? "unknown";
}

export function initialFiscalRegime(fiscal: FiscalInputs, legal: string): FiscalRegime | undefined {
  if (["SUARL", "SARL", "SA"].includes(legal)) return "is";
  if (legal !== "PP" && legal !== "AUTO_ENTREPRENEUR") return undefined;
  const auto = fiscal.regime === "auto" || (!fiscal.regime && legal === "AUTO_ENTREPRENEUR");
  if (auto && (fiscal.category !== "bnc" || fiscal.eligibility?.autoBncException)) return "auto";
  if (fiscal.category === "bnc") return fiscal.regime === "bnc_assiette" ? "bnc_assiette" : "bnc_reel";
  if (fiscal.regime === "forfaitaire" || fiscal.regime === "optionnel") return fiscal.regime;
  return "reel";
}

export function resolveFiscalYear(
  fiscal: FiscalInputs, legal: string, year: number, firstYear: number,
  turnover?: number, previous?: FiscalRegime,
) {
  const annual = fiscal.annual?.[year] ?? {};
  const requested = initialFiscalRegime(fiscal, legal);
  const inherited = previous ?? requested;
  let regime = inherited;
  let reason: FiscalTransitionReason | undefined;
  const issues: FiscalIssue[] = [];
  const registrationYear = fiscal.autoRegistrationDate ? Number(fiscal.autoRegistrationDate.slice(0, 4)) : fiscal.autoStartYear;
  const statuteAge = year - (registrationYear ?? firstYear) + 1;
  const eligible = (candidate: FiscalRegime) => fiscalEligibility(fiscal, candidate, annual);
  const sales = turnover === undefined ? undefined : roundMillime(turnover);
  const hasSales = sales !== undefined;
  if (!hasSales) issues.push("unknownTurnover");
  if (!requested || (fiscal.regime && fiscal.regime !== requested)) issues.push("incompatibleRegime");
  if (requested && requested !== "is" && !fiscal.category) issues.push("unknownCategory");
  if (regime === "auto") {
    if (!registrationYear || statuteAge < 1) issues.push("unknownAutoStart");
    if (eligible("auto") === "unknown") issues.push("unknownEligibility");
    if (statuteAge > rules.autoYears || eligible("auto") === "ineligible" || (hasSales && sales > rules.auto)) {
      reason = statuteAge > rules.autoYears ? "autoExpiry" : eligible("auto") === "ineligible" ? "ineligible" : "autoLimit";
      if (eligible("forfaitaire") === "unknown") issues.push("unknownEligibility");
      regime = fiscal.category === "bnc" ? "bnc_reel"
        : hasSales && sales <= rules.flat && eligible("forfaitaire") === "eligible" ? "forfaitaire" : "reel";
    }
  }
  if ((regime === "forfaitaire" || regime === "optionnel") && hasSales && sales > rules.flat) {
    regime = "reel";
    reason = "flatLimit";
  }
  if (regime === "forfaitaire" || regime === "optionnel") {
    if (eligible(regime) !== "eligible" || (regime === "optionnel" && (year < rules.optionalStart || (!previous && !fiscal.optionalElection)))) {
      if (eligible(regime) === "unknown") issues.push("unknownEligibility");
      regime = "reel";
      reason = "ineligible";
    }
  }
  const choice = annual.election;
  if (choice && choice !== regime) {
    if ((choice === "reel" && (regime === "forfaitaire" || regime === "optionnel"))
        || (choice === "bnc_reel" && regime === "bnc_assiette")
        || (choice === "optionnel" && regime === "forfaitaire" && hasSales && year >= rules.optionalStart && eligible(choice) === "eligible")) {
      regime = choice;
      reason = "voluntary";
    } else issues.push("incompatibleElection");
  }
  return {
    year, annual, regime, statuteAge, issues,
    transition: reason && inherited && regime && inherited !== regime
      ? { from: inherited, to: regime, reason, scenarioEffectiveYear: year, legalEffectiveDate: annual.legalEffectiveDate }
      : undefined,
  };
}

export type FiscalIssue = "unknownTurnover" | "unknownCategory" | "incompatibleRegime" | "unknownAutoStart"
  | "unknownEligibility" | "incompatibleElection" | "unknownRural" | "optionalMargin" | "unknownOtherIncome"
  | "unknownFamily" | "unknownReceipts" | "estimatedReceipts" | "unknownBncMinimum" | "unknownDeclaration"
  | "estimatedCss" | "unknownCss" | "unknownCompanyRate" | "unknownSocial" | "unknownSchedule" | "unknownStart"
  | "unknownMinimumBase" | "unknownOptionalPaymentYear";

export function fiscalSocial(fiscal: FiscalInputs, state: ReturnType<typeof resolveFiscalYear>, classNumber?: number, smigOverride?: number) {
  const issues: FiscalIssue[] = [];
  if (state.regime === "auto") {
    const value = state.annual.autoSocial ?? fiscal.autoSocial;
    if (value !== undefined) return { amount: positive(value), issues, quarters: [] };
    const exemption = autoExemptionEnd(fiscal);
    if (exemption && state.statuteAge >= 1) {
      if (state.year < exemption.year || (state.year === exemption.year && exemption.quarter === 4)) {
        return { amount: 0, issues, quarters: [] };
      }
      const autoClass = fiscal.autoSocialClass ?? (fiscal.autoSocialProfile === "standard" ? 1 : undefined);
      if (autoClass !== undefined && (fiscal.autoSocialProfile === "standard" || fiscal.autoSocialProfile === "journalismDigital")) {
        const quarters = cnssQuarters(state.year, { ...fiscal, cnssEffectiveDate: fiscal.autoRegistrationDate }, autoClass)
          .map(item => state.year === exemption.year && item.quarter <= exemption.quarter ? { ...item, amount: 0 } : item);
        if (quarters.some(item => item.amount === undefined)) issues.push("unknownSchedule");
        return { amount: roundMillime(quarters.reduce((total, item) => total + (item.amount ?? 0), 0)), issues, quarters };
      }
    }
    issues.push("unknownSocial");
    return { amount: 0, issues, quarters: [] };
  }
  if (fiscal.socialScheme !== "tns") {
    const value = fiscal.socialScheme === "other" ? state.annual.otherSocial : undefined;
    if (!fiscal.socialScheme || (fiscal.socialScheme === "other" && value === undefined)) issues.push("unknownSocial");
    return { amount: positive(value), issues, quarters: [] };
  }
  if (!fiscal.cnssEffectiveDate) issues.push("unknownStart");
  const quarters = cnssQuarters(state.year, fiscal, classNumber, smigOverride);
  if (quarters.some(item => item.amount === undefined)) issues.push("unknownSchedule");
  return { amount: roundMillime(quarters.reduce((total, item) => total + (item.amount ?? 0), 0)), issues, quarters };
}

function autoExemptionEnd(fiscal: FiscalInputs) {
  if (!fiscal.autoRegistrationDate) return undefined;
  const [year, month] = fiscal.autoRegistrationDate.split("-").map(Number);
  if (year < 2024) return { year, quarter: 4 };
  return { year: year + 1, quarter: year === 2024 ? 4 : Math.ceil(month / 3) };
}

export function familyDeduction(fiscal: FiscalInputs, globalIncome: number): number {
  let deduction: number = fiscal.familyHead ? rules.familyHead : 0;
  if (fiscal.familyHead) {
    for (const [rank, child] of (fiscal.children ?? []).entries()) {
      if (child === "disability") deduction += rules.disability;
      else if (rank < 4 && child === "student") deduction += rules.student;
      else if (rank < 4 && child === "ordinary") deduction += rules.child;
    }
  }
  for (const eligibleAmount of (fiscal.parents ?? []).slice(0, 2)) {
    deduction += Math.min(positive(eligibleAmount), rules.parents, positive(globalIncome) * rules.parentRate);
  }
  return roundMillime(deduction);
}

export function calculateFiscalYear(
  fiscal: FiscalInputs, state: ReturnType<typeof resolveFiscalYear>, turnover: number | undefined,
  accountingProfit: number, social: ReturnType<typeof fiscalSocial>, companyRate?: number,
) {
  const { annual, regime, year, statuteAge, transition } = state;
  const issues = [...state.issues, ...social.issues];
  const filingYear = Math.max(year, annual.filingYear ?? year + 1);
  const exceptionalCss = filingYear >= CSS_RULES.exceptionalStart && filingYear <= CSS_RULES.exceptionalEnd;
  let tax = 0;
  let minimum: number | undefined;
  let grossTax: number | undefined;
  let mathematicalTax: number | undefined;
  let fiscalProfit: number | undefined;
  let grossIncome: number | undefined;
  let deductions: number | undefined;
  let taxableIncome: number | undefined;
  let liquidatedIncome: number | undefined;
  let css = 0;
  let legalFlatTax: number | undefined;
  let autoLegalQuarterlyTax: number | undefined;
  const autoExemption = regime === "auto" ? autoExemptionEnd(fiscal) : undefined;
  let payments: { date: string; amount: number }[] = [];
  const sales = positive(turnover);
  if (regime === "auto") {
    tax = statuteAge <= 1 ? 0 : rules.autoTax;
    if (autoExemption && fiscal.ordinaryTerritory !== undefined) {
      const quarters = year < autoExemption.year ? 0 : year === autoExemption.year ? 4 - autoExemption.quarter : 4;
      autoLegalQuarterlyTax = (fiscal.ordinaryTerritory ? rules.autoTax : 100) * quarters / 4;
    }
  }
  if (regime === "forfaitaire" && turnover !== undefined) {
    tax = rules.flatBase + rules.flatRate * Math.max(0, sales - rules.flatFirstBand);
    if (sales > rules.flatFirstBand) legalFlatTax = roundMillime(sales * rules.flatRate);
    else if (fiscal.ordinaryTerritory !== undefined) legalFlatTax = rules.flatBase * (fiscal.ordinaryTerritory ? 1 : 0.5);
  }
  if (regime === "optionnel" && turnover !== undefined) {
    tax = roundMillime((sales <= rules.optionalFirstBand ? rules.optionalLow : rules.optionalHigh)
      * (fiscal.optionalRural ? rules.optionalRuralFactor : 1));
    if (fiscal.optionalRural === undefined) issues.push("unknownRural");
    if (sales > 0 && accountingProfit > sales * 0.25) issues.push("optionalMargin");
    if (!annual.optionalPaymentYear) issues.push("unknownOptionalPaymentYear");
    const paymentYear = Math.max(year, annual.optionalPaymentYear ?? year);
    payments = ["04-25", "10-25"].map(day => ({ date: `${paymentYear}-${day}`, amount: tax / 2 }));
  }
  if (regime === "is" || regime === "reel" || regime === "bnc_reel" || regime === "bnc_assiette") {
    if (filingYear > CSS_RULES.exceptionalEnd) issues.push("estimatedCss");
    const receipts = annual.receiptsTtc ?? (turnover === undefined ? undefined
      : fiscal.vatMode === "exempt" || fiscal.vatMode === "ttc" ? turnover
      : fiscal.vatMode === "ht" && fiscal.vatRate !== undefined ? turnover * (1 + fiscal.vatRate / 100) : undefined);
    const defaultMinimumBase = regime.startsWith("bnc") ? receipts : turnover;
    const minimumBase = annual.minimumBase ?? defaultMinimumBase;
    if (minimumBase === undefined) issues.push("unknownMinimumBase");
    minimum = Math.max(regime === "is" ? rules.companyMinimum : rules.personalMinimum,
      positive(minimumBase) * rules.minimumRate);
    if (regime === "bnc_assiette") {
      if (receipts === undefined) issues.push("unknownReceipts");
      else {
        fiscalProfit = roundMillime(positive(receipts) * rules.bncBase);
        if (annual.receiptsTtc === undefined) issues.push("estimatedReceipts");
      }
      if (!fiscal.declarationYear && fiscal.bncPublicComparable !== false) issues.push("unknownDeclaration");
      if (fiscal.bncPublicComparable !== false && (!fiscal.declarationYear || year >= fiscal.declarationYear + rules.bncMinimumAfterDeclaration)) {
        if (annual.bncMinimum === undefined) issues.push("unknownBncMinimum");
        else minimum = Math.max(minimum, positive(annual.bncMinimum));
      }
    } else {
      fiscalProfit = roundMillime(accountingProfit + amount(annual.fiscalAdjustment) - positive(annual.priorDeficit));
    }
    if (regime === "is") {
      const rate = annual.companyRate ?? companyRate ?? 20;
      if (annual.companyRate === undefined && fiscal.companyRateConfirmed !== true) issues.push("unknownCompanyRate");
      liquidatedIncome = Math.floor(positive(fiscalProfit));
      grossTax = liquidatedIncome * rate / 100;
      const floors = filingYear >= CSS_RULES.exceptionalStart ? CSS_RULES.companyMinimum : CSS_RULES.historicalCompanyMinimum;
      const floor = floors[rate as keyof typeof floors];
      if (floor === undefined) issues.push("unknownCss");
      else if (filingYear >= CSS_RULES.firstYear) {
        const cssRate = exceptionalCss
          ? (rate >= 35 ? CSS_RULES.highCompanyExceptionalRate : CSS_RULES.companyExceptionalRate) : CSS_RULES.normalRate;
        css = Math.max(floor, liquidatedIncome * cssRate);
      }
    } else {
      if ((annual.otherIncome ?? fiscal.otherIncome) === undefined) issues.push("unknownOtherIncome");
      if (fiscal.familyHead === undefined || (fiscal.familyHead && fiscal.children === undefined)) issues.push("unknownFamily");
      if (fiscalProfit !== undefined) {
        grossIncome = fiscalProfit + amount(annual.otherIncome ?? fiscal.otherIncome);
        deductions = familyDeduction(fiscal, grossIncome) + positive(annual.otherDeductions ?? fiscal.otherDeductions);
        taxableIncome = roundMillime(positive(grossIncome - deductions));
        liquidatedIncome = Math.ceil(taxableIncome);
        mathematicalTax = roundMillime(progressiveIRPP(taxableIncome, year));
        grossTax = progressiveIRPP(liquidatedIncome, year);
        if (year < IRPP_SCHEDULES[0].from) issues.push("unknownSchedule");
        if (filingYear >= CSS_RULES.firstYear) {
          css = liquidatedIncome * (exceptionalCss ? CSS_RULES.personalExceptionalRate : CSS_RULES.normalRate);
        }
      }
    }
    tax = Math.max(minimum, grossTax ?? 0);
  }
  return {
    version: FISCAL_VERSION, year, filingYear, regime, transition, statuteAge,
    turnover, accountingProfit, fiscalProfit, grossIncome, deductions, taxableIncome, liquidatedIncome, mathematicalTax,
    grossTax: grossTax === undefined ? undefined : roundMillime(grossTax),
    minimum: minimum === undefined ? undefined : roundMillime(minimum),
    tax: roundMillime(tax), css: roundMillime(css), legalFlatTax, autoLegalQuarterlyTax, payments, social,
    issues: [...new Set(issues)],
  };
}

export type FiscalResult = ReturnType<typeof calculateFiscalYear>;

const blockingFiscalIssues = new Set<FiscalIssue>([
  "unknownTurnover", "unknownCategory", "incompatibleRegime", "unknownEligibility", "incompatibleElection",
  "unknownReceipts", "unknownBncMinimum", "unknownCompanyRate", "unknownCss", "unknownSocial", "unknownSchedule",
]);
export const fiscalIncomplete = (result?: FiscalResult) =>
  result?.issues.some(issue => blockingFiscalIssues.has(issue)) ?? false;
