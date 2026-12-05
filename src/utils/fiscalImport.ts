import { z } from "zod";
import type { FiscalInputs } from "@/types/businessPlan";
import { FISCAL_VERSION } from "@/data/tunisianFiscalRules";

const year = z.number().int().min(1900).max(2200);
const nonnegative = z.number().finite().nonnegative();
const rate = nonnegative.max(100);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
});
const decision = z.enum(["eligible", "ineligible"]);
const eligibility = z.object({
  auto: decision.optional(), ordinary: decision.optional(), optional: decision.optional(),
  autoBncException: z.boolean().optional(),
  imports: z.boolean().optional(), wholesale: z.boolean().optional(), brokerage: z.boolean().optional(),
  taxAuditReal: z.boolean().optional(), ordinaryExcludedActivity: z.boolean().optional(),
  optionalReadmittedActivity: z.boolean().optional(), realVat: z.boolean().optional(),
  multipleEstablishments: z.boolean().optional(), otherBicReal: z.boolean().optional(),
  commissions: z.boolean().optional(), alcoholProduction: z.boolean().optional(), transportExcluded: z.boolean().optional(),
});
const annual = z.object({
  election: z.enum(["reel", "optionnel", "bnc_reel"]).optional(), eligibility: eligibility.optional(),
  legalEffectiveDate: date.optional(), filingYear: year.optional(), optionalPaymentYear: year.optional(),
  receiptsTtc: nonnegative.optional(), minimumBase: nonnegative.optional(), bncMinimum: nonnegative.optional(),
  fiscalAdjustment: z.number().finite().optional(), priorDeficit: nonnegative.optional(),
  otherIncome: z.number().finite().optional(), otherDeductions: nonnegative.optional(),
  autoSocial: nonnegative.optional(), otherSocial: nonnegative.optional(), companyRate: rate.optional(),
});
const schema = z.object({
  version: z.literal(FISCAL_VERSION),
  category: z.enum(["bic", "bnc"]).optional(),
  regime: z.enum(["auto", "forfaitaire", "optionnel", "reel", "bnc_assiette", "bnc_reel", "is"]).optional(),
  eligibility: eligibility.optional(), optionalElection: z.boolean().optional(), optionalRural: z.boolean().optional(),
  ordinaryTerritory: z.boolean().optional(), autoStartYear: year.optional(), autoSocial: nonnegative.optional(),
  autoRegistrationDate: date.optional(),
  autoSocialProfile: z.enum(["standard", "journalismDigital", "artisanSpecial"]).optional(),
  autoSocialClass: z.number().int().min(1).max(10).optional(),
  socialScheme: z.enum(["tns", "none", "other"]).optional(), cnssEffectiveDate: date.optional(), cnssGrowthPercent: rate.optional(),
  vatMode: z.enum(["ht", "ttc", "exempt"]).optional(), vatRate: rate.optional(),
  familyHead: z.boolean().optional(), children: z.array(z.enum(["ordinary", "student", "disability", "ineligible"])).max(100).optional(),
  parents: z.array(nonnegative).max(2).optional(), otherIncome: z.number().finite().optional(), otherDeductions: nonnegative.optional(),
  companyRateConfirmed: z.boolean().optional(), declarationYear: year.optional(), bncPublicComparable: z.boolean().optional(),
  annual: z.record(z.string().regex(/^(19\d\d|20\d\d|21\d\d|2200)$/), annual).optional(),
});

export function readFiscalInputs(value: unknown): FiscalInputs | undefined {
  const parsed = schema.safeParse(value);
  return parsed.success ? { ...parsed.data, version: FISCAL_VERSION } : undefined;
}
