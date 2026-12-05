export const FISCAL_VERSION = "TN-2026.1";
export const DEFAULT_CNSS_GROWTH = 5;
export const CNSS_RATE = 0.1471;
export const CNSS_CLASS_COEFFICIENTS = [1, 1.5, 2, 3, 4, 6, 9, 12, 15, 18] as const;

// Montants trimestriels en millimes. Chaque ligne entre en vigueur au T2.
export const CNSS_SCHEDULES = [
  { year: 2025, status: "OFFICIAL_VERIFIED", amounts: [224180, 336271, 448361, 672541, 896722, 1345082, 2017624, 2690165, 3362706, 4035247] },
  { year: 2026, status: "OFFICIAL_VERIFIED", amounts: [235389, 353084, 470779, 706168, 941558, 1412337, 2118505, 2824673, 3530841, 4237010] },
  { year: 2027, status: "USER_PROVIDED_REFERENCE", amounts: [247128, 370692, 494256, 741384, 988512, 1482768, 2224152, 2965536, 3706920, 4448304] },
  { year: 2028, status: "USER_PROVIDED_REFERENCE", amounts: [259484, 389227, 518969, 778453, 1037938, 1556906, 2335360, 3113813, 3892266, 4670719] },
] as const;

export const IRPP_SCHEDULES = [
  { from: 2017, brackets: [[5000, 0], [20000, 0.26], [30000, 0.28], [50000, 0.32], [Infinity, 0.35]] },
  { from: 2025, brackets: [[5000, 0], [10000, 0.15], [20000, 0.25], [30000, 0.30], [40000, 0.33], [50000, 0.36], [70000, 0.38], [Infinity, 0.40]] },
] as const;

export const FISCAL_LIMITS = {
  auto: 75_000, autoYears: 7, autoTax: 200,
  flat: 100_000, flatFirstBand: 10_000, flatBase: 400, flatRate: 0.03,
  optionalStart: 2026, optionalFirstBand: 50_000, optionalLow: 4_000,
  optionalHigh: 5_000, optionalRuralFactor: 0.5,
  bncBase: 0.8, bncMinimumAfterDeclaration: 4,
  personalMinimum: 300, companyMinimum: 500, minimumRate: 0.002,
  familyHead: 300, child: 100, student: 1_000, disability: 2_000,
  parents: 450, parentRate: 0.05,
} as const;

export const CSS_RULES = {
  firstYear: 2018,
  exceptionalStart: 2023,
  exceptionalEnd: 2026,
  normalRate: 0.01,
  personalExceptionalRate: 0.005,
  companyExceptionalRate: 0.03,
  highCompanyExceptionalRate: 0.04,
  historicalCompanyMinimum: { 10: 100, 15: 200, 20: 200, 25: 200, 35: 300, 40: 300 },
  companyMinimum: { 10: 200, 15: 400, 20: 400, 25: 400, 35: 500, 40: 500 },
} as const;
