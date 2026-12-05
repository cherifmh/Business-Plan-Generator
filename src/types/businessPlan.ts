import type { FiscalResult } from "@/utils/tunisianFiscal";
import type { MarketNarrativeField } from "@/utils/marketNarratives";
export interface DiplomaItem {
  diplomaName: string;
  institution: string;
  yearObtained: string;
}

export interface TrainingItem {
  trainingType: string; // CEFE, CREE, GERME, MORAINE, Autre
  otherDescription?: string;
  year?: string;
}

export interface ExperienceItem {
  position: string;
  institution: string; // Entreprise ou organisme d'accueil
  duration: string; // Nombre d'années ou période
  startDate?: string;
  endDate?: string;
}

export interface BusinessPlanData {
  studyModel?: StudyModel;
  simplified?: SimplifiedStudy;
  documentLanguage?: import("@/i18n/language").Language;
  acceptedTranslations?: Record<string, import("@/i18n/projectText").AcceptedTranslation[]>;
  // 1. Informations du Promoteur
  promoterName: string;
  promoterBirthDate: string;
  promoterBirthPlace: string;
  promoterCin: string;
  promoterCinDate: string;

  promoterEducationLevel: string;
  promoterDiploma: string; // Keep for mapping primary diploma if needed
  promoterDiplomaYear: string;

  promoterMaritalStatus: string;
  promoterMilitaryService: string;

  promoterAddress: string;
  promoterEmail?: string;
  promoterPhone: string;

  // Informations Famille
  promoterFatherFunction?: string;
  promoterFatherIncome?: number;
  promoterMotherFunction?: string;
  promoterMotherIncome?: number;
  promoterSpouseFunction?: string;
  promoterSpouseIncome?: number;

  // Situation Financière Personnelle
  promoterOtherResources?: string;
  promoterOtherResourcesAmount?: number;

  promoterHousingStatus: string;
  promoterRentAmount?: number;

  promoterOtherCharges?: string;
  promoterOtherChargesAmount?: number;

  promoterGuarantee?: string;

  promoterAge: number;

  // 2. Qualification et experience professionnelle - RESTUCTURED

  // Toggle flags
  hasScientificQualifications: boolean;
  hasProfessionalQualifications: boolean;
  hasExperience: boolean;

  // Dynamic Lists
  scientificDiplomas: DiplomaItem[];
  professionalDiplomas: DiplomaItem[];
  trainings: string[]; // List of selected trainings: CEFE, CREE, etc.
  otherTrainings: string[]; // List of other specific trainings

  experienceYears: number;
  experienceItems: ExperienceItem[];

  // Legacy string summaries (can be auto-generated from arrays for AI context)
  qualifications: string;
  experience: string;

  // 3. Le projet
  projectTitle: string;
  projectDescription: string;
  projectLocation: string; // Lieu d'implantation
  legalStructure: string;

  // Profil d'activité (structuré - déterministe)
  projectSector?: "Commerce" | "Industrie" | "Services" | "Agriculture" | "Artisanat" | "Freelance" | "Startup";
  activityType?: "Vente de produits" | "Prestation de service" | "Activité digitale" | "Production";
  revenueModel?: "Vente ponctuelle" | "Abonnement" | "Commission" | "Mixte";
  salesChannel?: "Physique" | "En ligne" | "Hybride";
  customerType?: Array<"B2C" | "B2B" | "B2G">;

  projectNature: string; // creation, extension
  projectAreaSize: number; // Superficie du local (m²)
  investmentCost: number; // Coût d'investissement global

  hasProjectAdvantages: boolean; // Avantages spécifiques ou globaux
  projectAdvantages?: string; // Si oui, lesquels

  hasProjectAuthorizations: boolean; // Autorisation d'exercice etc.
  projectAuthorizations?: string; // Si oui, nature

  projectExploitationMode: string; // propriete, location
  projectRentCost?: number; // Si location, coût mensuel

  // 4. Le crédit
  loanDuration?: number;
  loanInterestRate?: number; // Taux d'intérêt annuel (ex: 10%)
  loanPurpose: string; // Objet du crédit
  loanJustification: string; // Justification de crédit

  creditRationale?: string;
  loanForEquipment?: number;
  loanForWorkingCapital?: number;
  workingCapitalJustification?: string;
  workingCapitalStock?: number;
  workingCapitalReceivables?: number;
  workingCapitalPayables?: number;
  workingCapitalConfirmed?: boolean;
  importedLoanAmounts?: { loanAmount: number; bankLoan: number };
  importedMarketReview?: MarketNarrativeField[];
  importedNumberReview?: { source: string; field: string; value: unknown; reason: "invalide" | "ambigu" | "BFR à qualifier"; reviewed?: boolean }[];
  riskBtsAnswered?: boolean;
  riskBankAnswered?: boolean;
  guaranteesAnswered?: boolean;
  cruiseYearMode?: 'auto' | 'manual';
  financialRulesVersion?: '1' | '2';
  referenceYear?: number;
  historicalProject?: boolean;

  // 5. Centrale Risque
  // riskCentralStatus: string; // Removed legacy field

  hasBtsCredit: boolean; // Crédit au niveau de la BTS
  btsCreditDetails?: string; // Si oui, détails

  hasBankCredit: boolean; // Crédit au niveau du système bancaire
  bankCreditDetails?: string; // Si oui, détails

  hasGuarantees: boolean; // Garanties réelles prévues
  guaranteesDetails?: string; // Si oui, détails

  // 6. Investissement et Financement (NEW STRUCT)
  equipments: EquipmentItem[];
  existingEquipments?: ExistingEquipmentItem[]; // Équipements existants (projet extension)
  startupCosts: number; // Frais d'établissement
  amenagements?: number; // Aménagements et travaux
  workingCapital: number; // Fonds de roulement (BFR)

  // Resources
  personalContribution: number;
  grantAmount: number; // Subventions
  dotation: number; // Dotation
  bankLoan?: number; // Crédits bancaires
  otherFunding: number; // Autres financements

  investmentTotal: number; // Computed
  externalFunding: number; // Computed
  investmentBreakdown: string; // Legacy

  // 7. Etude de marché
  marketStudy: string;
  marketingStrategy: string; // Legacy — kept for backward compat / PDF fallback

  // 7P Marketing Mix (structured)
  marketingP2_price?: string;            // 2. Prix (politique tarifaire, positionnement)
  marketingP3_place?: string;            // 3. Distribution (canaux, emplacement, couverture)
  marketingP4_promotion?: string;        // 4. Communication (pub, réseaux, bouche-à-oreille)
  marketingP5_people?: string;           // 5. Personnel (compétences, relation client)
  marketingP7_physicalEvidence?: string; // 7. Preuve Physique (espace, supports, image)
  manufacturingProcess: string;
  productsDescription: string;
  targetAudience: string;
  locationDescription: string;
  salesBreakdown: string;
  purchasingBreakdown: string;
  suppliers?: string; // Ancienne saisie importée dans purchasingBreakdown.

  // 8. Rentabilité (NEW STRUCT)
  // 8.1 Matières premières
  rawMaterials: RawMaterialItem[];
  rawMaterialsCostMode?: 'detailed' | 'percentage';
  rawMaterialsCostPercentage?: number;

  // 8.2 Personnel
  personnel: PersonnelItem[];
  personnelCostMode?: 'detailed' | 'percentage';
  personnelCostPercentage?: number;
  socialChargesRate: number; // Taux charges sociales (ex: 19%)
  cnssTnsClass?: number; // Classe CNSS TNS (1..10)
  cnssTnsSmig?: number; // SMIG de référence
  cnssTnsNbMois?: number; // Nombre de mois par échéance (trimestre=3)

  // Overrides & UI State
  manualProjections?: Record<number, Partial<YearlyResults>>;
  dismissedWarnings?: string[];

  // 8.7 Produits (Revenue)
  products: ProductItem[];

  // 8.3 Charges Extérieures
  externalCharges: ExternalCharges;

  // 8.5 Fiscalité
  taxRegime: 'forfaitaire' | 'reel'; // Forfaitaire or Réel
  fiscal?: FiscalInputs;
  fixedTaxes: number; // Taxes fixes
  taxRate: number; // Taux impôt sur les bénéfices (ex: 20%)
  tfpRate: number; // TFP (1% industry, 2% others)
  foprolosRate: number; // FOPROLOS (1%)
  tclRate: number; // TCL
  stampsAndRegistration: number; // Droits de timbre et enregistrement

  // 8.9 Prévisions
  turnoverGrowthRate: number; // Taux croissance CA
  expensesGrowthRate: number; // Taux évolution charges
  discountRate: number; // Taux d'actualisation (ex: 12%)
  projectionYears: number; // Nombre d'années de projection (ex: 7)
  includeYearZero: boolean; // Include Year 0 column
  cruiseYear: number; // Année de croisière (ex: 3)

  // 8.7 & 8.8 Operating Results (Computed)
  turnoverYear1: number;
  turnoverYear2: number;
  turnoverYear3: number;
  netProfitYear1: number;
  netProfitYear2: number;
  netProfitYear3: number;
  profitabilityAnalysis: string;

  // 9. Analyse FFOM
  strengths: string;
  weaknesses: string;
  opportunities: string;
  threats: string;

  // 10. Conclusion generale
  conclusion: string;
  editorAdvice: string;

  // Legacy/Helper fields
  companyName?: string;
  industry?: string;
  foundingDate?: string;
  missionStatement?: string;
  executiveSummary?: string;
  fundingRequired?: number;
  year1Revenue?: number;

  // Captured Images for Export
  chartImages?: {
    breakEven?: string;
    breakEvenEvolution?: string;
    profitability?: string;
    cashFlow?: string;
  };
}

export type ExportFormat = 'pdf' | 'pdf-share' | 'docx' | 'json';

export type StudyModel = "bts_detailed" | "bts_simplified";
export type RiskSource = "declared" | "confirmed" | "bank" | "unavailable";
export type RiskMetric = "nationalRecovery" | "regionalRecovery" | "agencyConcentration" | "nationalConcentration";
export type SimplifiedOperatingInput = "otherIncome" | "maintenanceSupplies" | "officeSupplies" | "smallTools" | "businessTax" | "vehicleTax";
export interface RiskEvidence {
  source: RiskSource;
  period?: string;
  reference?: string;
}
export interface SimplifiedStudy {
  nationalIdentifier?: string;
  advantagesAnswered?: boolean;
  authorizationsAnswered?: boolean;
  premisesNeeds?: string;
  extensionDescription?: string;
  fad?: number;
  riskEvidence?: Partial<Record<RiskMetric | "btsStatus" | "bankStatus", RiskEvidence & { rate?: number }>>;
  annual?: Partial<Record<SimplifiedOperatingInput, number>>;
  externalEntered?: Array<keyof ExternalCharges>;
}

export interface FormStep {
  id: number;
  title: string;
  description: string;
  icon: string;
}

export type EquipmentPriceMode = "HTVA" | "TTC";

// Financial Simulator Interfaces
export interface EquipmentItem {
  simplifiedCategory?: "equipment" | "transport";
  name: string;
  /** Prix HTVA historique, aussi conservé pour les anciens lecteurs. */
  priceUnitHT: number | null;
  /** Présent lorsque le prix de référence a été saisi en TTC. */
  priceUnitTTC?: number | null;
  /** Nature du prix actuellement éditable. Les anciens dossiers sont en HTVA. */
  priceInputMode?: EquipmentPriceMode;
  quantity: number | null;
  tvaRate: number | null;
  duration: number;
  /** Catégorie du barème — Décret n° 2008-492 du 25 février 2008. */
  categoryId?: string;
  /** Taux maximum d'amortissement linéaire de la catégorie, en %. */
  amortizationRate?: number;
  /** Origine de la catégorie (IA, heuristique locale ou choix utilisateur). */
  amortizationSource?: "ai" | "heuristic" | "manual";
}

// Existing equipment for extension projects
export interface ExistingEquipmentItem {
  name: string;              // Désignation de l'équipement
  purchasePrice: number;     // Prix d'achat HT
  acquisitionYear: number;   // Année d'acquisition
  duration: number;          // Durée d'amortissement totale (définie par l'utilisateur)
  /** Catégorie du barème — Décret n° 2008-492 du 25 février 2008. */
  categoryId?: string;
  /** Taux maximum d'amortissement linéaire de la catégorie, en %. */
  amortizationRate?: number;
  /** Origine de la catégorie (IA, heuristique locale ou choix utilisateur). */
  amortizationSource?: "ai" | "heuristic" | "manual";
}

export interface RawMaterialItem {
  name: string;
  costUnit: number;
  quantityAnnual: number;
}

export interface PersonnelItem {
  position: string;
  salaryBrut: number; // Base salary for Year 1
  count: number; // Base count for Year 1
  monthsWorked: number;
  startYear?: number;
  yearlyData?: { year: number; count: number; salaryBrut?: number }[];
}

export interface ExternalCharges {
  rent: number;
  utilities: number;
  maintenance: number;
  insurance: number;
  fuel: number;
  telecom: number;
  advertising: number;
  bankFees: number;
  other: number;
}

export interface ProductItem {
  name: string;
  priceUnit: number;
  quantityAnnual: number;
}

export interface AmortizationRow {
  name: string;
  ht: number;
  duration: number;
  yearlyValues: number[];
  isExisting?: boolean;    // true = équipement existant (extension)
  remainingYears?: number; // années d'amortissement restantes (existants)
  categoryId?: string;     // catégorie du Décret n° 2008-492
  categoryLabel?: string;
  rate?: number;           // taux d'amortissement linéaire appliqué (%)
  sourceIndex?: number;    // index dans equipments / existingEquipments
}

export interface LoanRepaymentRow {
  year: number;
  principal: number;
  interest: number;
  total: number;
  remainingBalance: number;
}

export interface OperatingResults {
  years: YearlyResults[];
  detailedAmortization: AmortizationRow[];
  loanRepayment: LoanRepaymentRow[];
  summary: {
    van: number;
    payback: { years: number, months: number } | null;
    roi: number;
    breakEvenPoint: number | null;
    totalInvestment: number;
    fixedCostsCruise: number;
    variableCostsCruise: number;
    contributionMarginCruise: number;
    cruiseYear: number;
    cruiseYearData: YearlyResults;
  };
  cumulativeCFSeries: Array<{ year: number, cumulative: number }>;
  breakEvenEvolution: Array<{ year: number, turnover: number, breakEvenPoint: number | null }>;
  cvpData: Array<{ percentage: number, revenue: number, fixedCosts: number, totalCosts: number }>;
}

export interface InvestmentResults {
  totalHT: number;
  totalTVA: number;
  totalTTC: number;
}

export interface YearlyResults {
  fiscal?: FiscalResult;
  optionalTaxPaid?: number;
  optionalTaxBalance?: number;
  taxCashAdjustment?: number;
  turnover: number;
  otherIncome?: number;
  chargeTurnoverBasis?: number;
  materialsCost: number;
  personnelCost: number;
  totalGrossSalary: number;
  cnss: number;
  tfp: number;
  foprolos: number;
  tcl: number;
  servicesExterieursTotal: number;
  autresServicesExterieursTotal: number;
  externalChargesTotal: number;
  amortization: number;
  financialCharges: number;
  totalExpenses: number;
  preTaxIncome: number;
  corporateTax: number;
  totalTaxes: number;
  netResult: number;
  cashFlow: number;
  variationBFR: number;
  initialInvestment: number;
  netCashFlow: number;
  discountCoefficient: number;
  discountedCashFlow: number;
  cumulativeDiscountedCashFlow: number;
}

export type FiscalRegime = "auto" | "forfaitaire" | "optionnel" | "reel" | "bnc_assiette" | "bnc_reel" | "is";
export type FiscalEligibilityFacts = {
  auto?: "eligible" | "ineligible";
  autoBncException?: boolean;
  ordinary?: "eligible" | "ineligible";
  optional?: "eligible" | "ineligible";
  imports?: boolean;
  wholesale?: boolean;
  brokerage?: boolean;
  taxAuditReal?: boolean;
  ordinaryExcludedActivity?: boolean;
  optionalReadmittedActivity?: boolean;
  realVat?: boolean;
  multipleEstablishments?: boolean;
  otherBicReal?: boolean;
  commissions?: boolean;
  alcoholProduction?: boolean;
  transportExcluded?: boolean;
};

export interface FiscalYearInputs {
  election?: "reel" | "optionnel" | "bnc_reel";
  eligibility?: FiscalEligibilityFacts;
  legalEffectiveDate?: string;
  filingYear?: number;
  optionalPaymentYear?: number;
  receiptsTtc?: number;
  minimumBase?: number;
  bncMinimum?: number;
  fiscalAdjustment?: number;
  priorDeficit?: number;
  otherIncome?: number;
  otherDeductions?: number;
  autoSocial?: number;
  otherSocial?: number;
  companyRate?: number;
}

export interface FiscalInputs {
  version: "TN-2026.1";
  category?: "bic" | "bnc";
  regime?: FiscalRegime;
  eligibility?: FiscalEligibilityFacts;
  optionalElection?: boolean;
  optionalRural?: boolean;
  ordinaryTerritory?: boolean;
  autoStartYear?: number;
  autoRegistrationDate?: string;
  autoSocial?: number;
  autoSocialProfile?: "standard" | "journalismDigital" | "artisanSpecial";
  autoSocialClass?: number;
  socialScheme?: "tns" | "none" | "other";
  cnssEffectiveDate?: string;
  cnssGrowthPercent?: number;
  vatMode?: "ht" | "ttc" | "exempt";
  vatRate?: number;
  familyHead?: boolean;
  children?: ("ordinary" | "student" | "disability" | "ineligible")[];
  parents?: number[];
  otherIncome?: number;
  otherDeductions?: number;
  companyRateConfirmed?: boolean;
  declarationYear?: number;
  bncPublicComparable?: boolean;
  annual?: Record<number, FiscalYearInputs>;
}
