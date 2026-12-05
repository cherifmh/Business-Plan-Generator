import { operatingInputs, riskEntries } from "./simplifiedStudy";
import { readFiscalInputs } from "./fiscalImport";
import type { BusinessPlanData, EquipmentItem } from "@/types/businessPlan";
import { syncEquipmentLegacyPrice } from "./financialCalculations";
import { legacyMarketFields, marketNarrativeFields, mergeMarketText, type MarketNarrativeField } from "./marketNarratives";
import { normalizeDecimalDigits } from "@/i18n/language";
import {
  durationFromRate,
  getAmortizationCategory,
  rateFromDuration,
} from "@/data/amortizationCategories";

/**
 * Normalisation des données de projet lors d'un import.
 *
 * PRINCIPES (application destined a des dossiers bancaires)
 * --------------------------------------------------------
 * 1. FIDELITE : aucune valeur presente dans le fichier n'est modifiee. On
 *    change uniquement la representations d'un meme nombre (« 80 000,50 »
 *    -> 80000.5), ce que fait deja le champ monetary de l'application.
 * 2. AUCUN CALCUL INDEPENDANT : l'import ne calcule ni CA, ni charges, ni
 *    amortissements. Ces valeurs sortent du seul moteur de l'application
 *    (financialCalculations). Le normaliseur ne fait que remettre les donnees
 *    dans la forme que ce moteur attend, afin qu'il ne produise pas NaN.
 * 3. AUCUNE INVENTION SILENCIEUSE : lorsqu'un champ manque dans le fichier, on
 *    applique les valeurs par défaut du formulaire (par exemple 12 mois
 *    travaillés) et on signale cette substitution. Un prix ou un taux de TVA
 *    absent sur un équipement doit rester à renseigner.
 * 4. TRANSPARENCE : tout ce qui est renomme, complete, reclasse ou conserve
 *    tel quel est返回 dans `SanitizeReport`, affiche a l'utilisateur.
 *
 * Les fichiers enregistres par d'anciennes versions de l'application peuvent
 * presenter des cles de champs differentes (`designation` au lieu de `name`,
 * `etude de marche` au lieu de `marketStudy`), des nombres stockes en chaines,
 * des tableaux d'objets vides, ou `externalCharges` sous forme de tableau.
 */

/* ─────────────────────────── Utilitaires de base ─────────────────────────── */

/** Minuscules, sans accents ni separateurs : « Quantité Annuelle » -> « quantiteannuelle ». */
function normalizeKey(key: string): string {
  return key
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

const safeKey = (key: string) => !["__proto__", "constructor", "prototype"].includes(key);
const hasOwn = (object: object, key: string) => Object.prototype.hasOwnProperty.call(object, key);
const marketTextFields = new Set<string>([...marketNarrativeFields, ...Object.keys(legacyMarketFields), "marketingStrategy"]);

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function parseHistoricalNumber(value: unknown): number | undefined {
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (typeof value !== "string") return undefined;
  const match = /^([+\-−]?(?:\d{1,3}(?:[ \u00a0\u202f\u2007]\d{3})+|\d+)(?:[.,]\d+)?)(?:\s*(TND|DT|dinars?|millimes?|%))?$/i.exec(value.trim());
  if (!match) return undefined;
  const number = Number(match[1].replace(/[ \u00a0\u202f\u2007]/g, "").replace(",", ".").replace("−", "-"));
  if (!Number.isFinite(number)) return undefined;
  return /^millimes?$/i.test(match[2] ?? "") ? number / 1000 : number;
}

function readHistoricalLoanTerm(field: string, value: unknown) {
  if (typeof value !== "string") return parseHistoricalNumber(value);
  const text = normalizeDecimalDigits(value).trim();
  if (field === "loanInterestRate") {
    const rate = text.replace(/\s*[%٪]$/, "");
    return /\d$/.test(rate) ? parseHistoricalNumber(rate) : undefined;
  }
  const duration = /^(.+?)\s*(mois|ans?|années?|شهر(?:اً|ا)?|سنة|سنوات)$/iu.exec(text);
  if (!duration) return /\d$/.test(text) ? parseHistoricalNumber(text) : undefined;
  if (!/\d$/.test(duration[1])) return undefined;
  const count = parseHistoricalNumber(duration[1]);
  if (count === undefined) return undefined;
  return /^(?:mois|شهر)/iu.test(duration[2]) ? count : count * 12;
}

function toNumber(value: unknown, fallback: number, report?: SanitizeReport, field = "", source = field): number {
  const parsed = parseHistoricalNumber(value);
  if (parsed !== undefined) return parsed;
  if (value !== undefined && value !== null) {
    const reason = typeof value === "string" && /\d.*\D.*\d/.test(value) ? "ambigu" : "invalide";
    report?.numericIssues.push({ field, source, value, reason });
  }
  return fallback;
}

/** Convertit en texte ; les nombres deviennent « 12000 ». */
function toText(value: unknown, fallback: string): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return fallback;
}

/** Convertit en booleen : accepte « true », « oui », 1, « 0 ». */
function toBoolean(value: unknown, fallback: boolean): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  if (typeof value === "string") {
    const v = value.trim().toLowerCase();
    if (["true", "1", "oui", "yes", "vrai", "on"].includes(v)) return true;
    if (["false", "0", "non", "no", "faux", "off", ""].includes(v)) return false;
  }
  return fallback;
}

/** Premiere cle presente dans un objet legacy. */
function pick(source: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) {
    const value = source[key];
    if (value !== undefined && value !== null && value !== "") return value;
  }
  return undefined;
}

/* ───────────────── Alias des champs de premier niveau ────────────────────
   Redigees en clair puis normalisees au chargement. C'est ce table qui
   permet aux anciens fichiers — dont les champs texte avaient souvent des
   noms francais — de retrouver leur champ canonique.                        */

const FIELD_ALIASES: Record<string, string> = {
  // ── Promoteur : identite ──
  "nom du promoteur": "promoterName",
  "nom promoteur": "promoterName",
  prenomnom: "promoterName",
  promoteur: "promoterName",
  owner: "promoterName",
  "date de naissance": "promoterBirthDate",
  naissance: "promoterBirthDate",
  "lieu de naissance": "promoterBirthPlace",
  "cin": "promoterCin",
  "numero cin": "promoterCin",
  "carte identite": "promoterCin",
  "date de delivrance": "promoterCinDate",
  delivrancecin: "promoterCinDate",
  "niveau instruction": "promoterEducationLevel",
  "niveau d instruction": "promoterEducationLevel",
  instruction: "promoterEducationLevel",
  diplome: "promoterDiploma",
  "diplome principal": "promoterDiploma",
  "annee diplome": "promoterDiplomaYear",
  "annee d obtention": "promoterDiplomaYear",
  "situation familiale": "promoterMaritalStatus",
  "situation matrimoniale": "promoterMaritalStatus",
  "etat civil": "promoterMaritalStatus",
  "service militaire": "promoterMilitaryService",
  "statut militaire": "promoterMilitaryService",
  adresse: "promoterAddress",
  "adresse promoteur": "promoterAddress",
  residence: "promoterAddress",
  telephone: "promoterPhone",
  tel: "promoterPhone",
  phone: "promoterPhone",
  email: "promoterEmail",
  mail: "promoterEmail",
  courriel: "promoterEmail",
  logement: "promoterHousingStatus",
  "statut logement": "promoterHousingStatus",
  "fonction conjoint": "promoterSpouseFunction",
  "profession conjoint": "promoterSpouseFunction",
  "profession": "promoterSpouseFunction",
  fonction: "promoterSpouseFunction",
  "revenu conjoint": "promoterSpouseIncome",
  "salaire conjoint": "promoterSpouseIncome",
  age: "promoterAge",
  "age promoteur": "promoterAge",
  // ── Promoteur : qualifications et ressources ──
  qualification: "qualifications",
  diplomes: "qualifications",
  competences: "qualifications",
  "experience professionnelle": "experience",
  parcours: "experience",
  "annees experience": "experienceYears",
  "duree experience": "experienceYears",
  "fonction pere": "promoterFatherFunction",
  "profession pere": "promoterFatherFunction",
  "activite pere": "promoterFatherFunction",
  "revenu pere": "promoterFatherIncome",
  "salaire pere": "promoterFatherIncome",
  "fonction mere": "promoterMotherFunction",
  "profession mere": "promoterMotherFunction",
  "activite mere": "promoterMotherFunction",
  "revenu mere": "promoterMotherIncome",
  "salaire mere": "promoterMotherIncome",
  "autres ressources": "promoterOtherResources",
  "montant autres ressources": "promoterOtherResourcesAmount",
  "montant loyer": "promoterRentAmount",
  "autres charges": "promoterOtherCharges",
  "montant autres charges": "promoterOtherChargesAmount",
  garantie: "promoterGuarantee",
  garanties: "promoterGuarantee",
  // ── Projet ──
  titre: "projectTitle",
  "titre du projet": "projectTitle",
  "nom du projet": "projectTitle",
  "nom projet": "projectTitle",
  projet: "projectTitle",
  projectname: "projectTitle",
  description: "projectDescription",
  "description du projet": "projectDescription",
  "description activite": "projectDescription",
  "description de l activite": "projectDescription",
  localisation: "projectLocation",
  lieu: "projectLocation",
  "lieu implantation": "projectLocation",
  emplacement: "projectLocation",
  ville: "projectLocation",
  "adresse projet": "projectLocation",
  "forme juridique": "legalStructure",
  "structure juridique": "legalStructure",
  forme: "legalStructure",
  "statut juridique": "legalStructure",
  secteur: "projectSector",
  "secteur activite": "projectSector",
  "secteur d activite": "projectSector",
  "secteur economique": "projectSector",
  "type activite": "activityType",
  "nature activite": "activityType",
  "modele revenu": "revenueModel",
  "modele de revenus": "revenueModel",
  "source revenu": "revenueModel",
  "canal vente": "salesChannel",
  "canal de vente": "salesChannel",
  "canal distribution": "salesChannel",
  "canal de distribution": "salesChannel",
  nature: "projectNature",
  "nature projet": "projectNature",
  "nature du projet": "projectNature",
  "type projet": "projectNature",
  superficie: "projectAreaSize",
  "superficie local": "projectAreaSize",
  "superficie implantation": "projectAreaSize",
  avantages: "projectAdvantages",
  "avantages projet": "projectAdvantages",
  autorisation: "projectAuthorizations",
  "autorisations": "projectAuthorizations",
  "autorisations administratives": "projectAuthorizations",
  "mode exploitation": "projectExploitationMode",
  "mode d exploitation": "projectExploitationMode",
  exploitation: "projectExploitationMode",
  "a avantages": "hasProjectAdvantages",
  "possede avantages": "hasProjectAdvantages",
  "a autorisations": "hasProjectAuthorizations",
  "possede autorisations": "hasProjectAuthorizations",
  "nom entreprise": "companyName",
  "raison sociale": "companyName",
  "nom societe": "companyName",
  entreprise: "companyName",
  societe: "companyName",
  industrie: "industry",
  mission: "missionStatement",
  "mission entreprise": "missionStatement",
  "date creation": "foundingDate",
  "date de creation": "foundingDate",
  "date fondation": "foundingDate",
  // ── Financement ──
  "montant credit": "loanAmount",
  "montant du credit": "loanAmount",
  "montant emprunt": "loanAmount",
  emprunt: "loanAmount",
  pret: "loanAmount",
  "duree credit": "loanDuration",
  "duree du credit": "loanDuration",
  "duree emprunt": "loanDuration",
  duree: "loanDuration",
  "taux interet": "loanInterestRate",
  "taux d interet": "loanInterestRate",
  "objet credit": "loanPurpose",
  "objet du credit": "loanPurpose",
  "objet de financement": "loanPurpose",
  destinationcredit: "loanPurpose",
  "justification credit": "loanJustification",
  justification: "loanJustification",
  "justification du credit": "loanJustification",
  "justification du fonds de roulement": "workingCapitalJustification",
  "justification du fond de roulement": "workingCapitalJustification",
  "a credit bts": "hasBtsCredit",
  "bts": "hasBtsCredit",
  "details bts": "btsCreditDetails",
  "details credit bts": "btsCreditDetails",
  "a credit bancaire": "hasBankCredit",
  "details banque": "bankCreditDetails",
  "details credit bancaire": "bankCreditDetails",
  "a garanties": "hasGuarantees",
  "details garanties": "guaranteesDetails",
  "frais etablissement": "startupCosts",
  "frais de creation": "startupCosts",
  "frais demarrage": "startupCosts",
  "fonds de roulement": "workingCapital",
  bfr: "workingCapital",
  "besoin fonds roulement": "workingCapital",
  "apport personnel": "personalContribution",
  apport: "personalContribution",
  subvention: "grantAmount",
  subventions: "grantAmount",
  "montant subvention": "grantAmount",
  "montant dotation": "dotation",
  "credit bancaire": "bankLoan",
  "credit btbct": "bankLoan",
  "autres financements": "otherFunding",
  "financement externe": "externalFunding",
  "cout investissement": "investmentCost",
  "montant investissement": "investmentCost",
  investissement: "investmentCost",
  "total investissement": "investmentTotal",
  "total investissements": "investmentTotal",
  amenagement: "amenagements",
  travaux: "amenagements",
  "travaux amenagements": "amenagements",
  "cout loyer": "projectRentCost",
  loyer: "projectRentCost",
  "montant loyer projet": "projectRentCost",
  "repartition investissement": "investmentBreakdown",
  "detail investissement": "investmentBreakdown",
  "structuration financement": "investmentBreakdown",
  // ── Fiscalite et ratios ──
  "charges sociales": "socialChargesRate",
  "taux charges sociales": "socialChargesRate",
  "taux cotisations": "socialChargesRate",
  "classe tns": "cnssTnsClass",
  "classe cnss": "cnssTnsClass",
  smig: "cnssTnsSmig",
  "smig tns": "cnssTnsSmig",
  "salaire minimum": "cnssTnsSmig",
  "nombre mois tns": "cnssTnsNbMois",
  "mois cnss": "cnssTnsNbMois",
  "regime fiscal": "taxRegime",
  fiscalite: "taxRegime",
  regime: "taxRegime",
  "taxes fixes": "fixedTaxes",
  "taux impot": "taxRate",
  "taux de l impot": "taxRate",
  "taux fiscal": "taxRate",
  "taux tfp": "tfpRate",
  tfp: "tfpRate",
  "taux foprolos": "foprolosRate",
  foprolos: "foprolosRate",
  "taux tcl": "tclRate",
  tcl: "tclRate",
  "droits enregistrement": "stampsAndRegistration",
  "timbre et enregistrement": "stampsAndRegistration",
  enregistrement: "stampsAndRegistration",
  "taux croissance ca": "turnoverGrowthRate",
  "croissance ca": "turnoverGrowthRate",
  "taux croissance": "turnoverGrowthRate",
  "taux croissance charges": "expensesGrowthRate",
  "croissance charges": "expensesGrowthRate",
  "taux actualisation": "discountRate",
  "taux actualise": "discountRate",
  "taux de comptage": "discountRate",
  "nombre annees": "projectionYears",
  "nb annees": "projectionYears",
  "duree projection": "projectionYears",
  "horizon projection": "projectionYears",
  "annee croisiere": "cruiseYear",
  "annee de reference": "cruiseYear",
  "annee cle": "cruiseYear",
  "inclure annee 0": "includeYearZero",
  "avec annee 0": "includeYearZero",
  "ca annee 1": "turnoverYear1",
  "ca annee 2": "turnoverYear2",
  "ca annee 3": "turnoverYear3",
  "chiffre affaires annee 1": "turnoverYear1",
  "resultat annee 1": "netProfitYear1",
  "resultat net annee 1": "netProfitYear1",
  "resultat annee 2": "netProfitYear2",
  "resultat annee 3": "netProfitYear3",
  "financement necessaire": "fundingRequired",
  "besoin financement": "fundingRequired",
  "resume executif": "executiveSummary",
  synthese: "executiveSummary",
  resume: "executiveSummary",
  // ── Marche, 7P et exploitation ──
  "etude de marche": "marketStudy",
  "etude marche": "marketStudy",
  "analyse marche": "marketStudy",
  "marche et concurrence": "marketStudy",
  "strategie marketing": "marketingStrategy",
  "strategie commerciale": "marketingStrategy",
  "plan marketing": "marketingStrategy",
  strategie: "marketingStrategy",
  "procede fabrication": "manufacturingProcess",
  "processus fabrication": "manufacturingProcess",
  "mode operatoire": "manufacturingProcess",
  "description produits": "productsDescription",
  "description des produits": "productsDescription",
  "description services": "productsDescription",
  "description des produits et services": "productsDescription",
  "clientele cible": "targetAudience",
  clientele: "targetAudience",
  clients: "targetAudience",
  cible: "targetAudience",
  "public cible": "targetAudience",
  "justification emplacement": "locationDescription",
  "justification du choix de l emplacement": "locationDescription",
  "description emplacement": "locationDescription",
  "ventilation ventes": "salesBreakdown",
  "ventilation des ventes": "salesBreakdown",
  "repartition ventes": "salesBreakdown",
  "detail ventes": "salesBreakdown",
  "ventilation achats": "purchasingBreakdown",
  "ventilation des achats": "purchasingBreakdown",
  "repartition achats": "purchasingBreakdown",
  "detail achats": "purchasingBreakdown",
  fournisseurs: "suppliers",
  "principaux fournisseurs": "suppliers",
  "fournisseurs identifies": "suppliers",
  // ── Rentabilite, FFOM, conclusion ──
  "analyse rentabilite": "profitabilityAnalysis",
  "etude rentabilite": "profitabilityAnalysis",
  rentabilite: "profitabilityAnalysis",
  forces: "strengths",
  force: "strengths",
  faiblesses: "weaknesses",
  faiblesse: "weaknesses",
  opportunites: "opportunities",
  opportunite: "opportunities",
  menaces: "threats",
  menace: "threats",
  "avis du redacteur": "editorAdvice",
  "avis du conseiller": "editorAdvice",
  "avis redacteur": "editorAdvice",
  "commentaire redacteur": "editorAdvice",
  recommandation: "editorAdvice",
  conseils: "editorAdvice",
  "conseils redacteur": "editorAdvice",
  // ── 7P marketing mix ──
  produit: "marketingP1_product",
  "produit p1": "marketingP1_product",
  "p1 produit": "marketingP1_product",
  "politique tarifaire": "marketingP2_price",
  prix: "marketingP2_price",
  "prix p2": "marketingP2_price",
  "p2 prix": "marketingP2_price",
  distribution: "marketingP3_place",
  "canal p3": "marketingP3_place",
  "p3 distribution": "marketingP3_place",
  "lieu de distribution": "marketingP3_place",
  communication: "marketingP4_promotion",
  "p4 communication": "marketingP4_promotion",
  promotion: "marketingP4_promotion",
  "ressources humaines marketing": "marketingP5_people",
  "p5 personnel": "marketingP5_people",
  "personnel marketing": "marketingP5_people",
  "parcours client": "marketingP6_process",
  "p6 processus": "marketingP6_process",
  "preuve physique": "marketingP7_physicalEvidence",
  "p7 preuve physique": "marketingP7_physicalEvidence",
  preuves: "marketingP7_physicalEvidence",
  // ── Listes et collections ──
  "a qualifications scientifiques": "hasScientificQualifications",
  "possede qualifications scientifiques": "hasScientificQualifications",
  "a qualifications professionnelles": "hasProfessionalQualifications",
  "possede qualifications professionnelles": "hasProfessionalQualifications",
  "a experience": "hasExperience",
  "possede experience": "hasExperience",
  "diplomes scientifiques": "scientificDiplomas",
  "diplomes professionnels": "professionalDiplomas",
  certifications: "professionalDiplomas",
  formations: "trainings",
  "types formation": "trainings",
  "autres formations": "otherTrainings",
  experiences: "experienceItems",
  "experiences professionnelles": "experienceItems",
  postes: "experienceItems",
  "type clients": "customerType",
  "types clients": "customerType",
  "segment clients": "customerType",
  equipements: "equipments",
  "equipements nouveaux": "equipments",
  "materiel": "equipments",
  "biens equipements": "equipments",
  "equipements existants": "existingEquipments",
  "materiel existant": "existingEquipments",
  "equipements actuels": "existingEquipments",
  "materiel deja acquis": "existingEquipments",
  "matieres premieres": "rawMaterials",
  matieres: "rawMaterials",
  consommation: "rawMaterials",
  employes: "personnel",
  salaries: "personnel",
  produits: "products",
  services: "products",
  "produits et services": "products",
  "alertes ignorees": "dismissedWarnings",
  "avertissements ignores": "dismissedWarnings",
  "charges exterieures": "externalCharges",
  "charges externes": "externalCharges",
  "services exterieurs": "externalCharges",
  "projections manuelles": "manualProjections",
  "projection manuelle": "manualProjections",
  "mode cout matieres": "rawMaterialsCostMode",
  "cout matieres mode": "rawMaterialsCostMode",
  "pourcentage matieres": "rawMaterialsCostPercentage",
  "taux matieres": "rawMaterialsCostPercentage",
  "mode cout personnel": "personnelCostMode",
  "cout personnel mode": "personnelCostMode",
  "pourcentage personnel": "personnelCostPercentage",
  "taux personnel": "personnelCostPercentage",
  graphiques: "chartImages",
};

/** Index normalise des alias de premier niveau. */
const FIELD_ALIAS_INDEX = new Map<string, string>();
for (const [alias, field] of Object.entries(FIELD_ALIASES)) {
  const key = normalizeKey(alias);
  // Premiere occurrence gagne : les alias sont rediges dans l'ordre de
  // priorite, ce qui evite qu'un alias generique ecrase un alias precis.
  if (!FIELD_ALIAS_INDEX.has(key)) FIELD_ALIAS_INDEX.set(key, field);
}

/* ───────────────── Gabarits et alias des structures répétées ─────────────────
   Les gabarits reprennent EXACTEMENT les valeurs que l'application applique
   quand l'utilisateur ajoute une ligne (voir `addEquipment`, `addPersonnel`…
   dans BusinessPlanForm). Toute valeur presente dans le fichier est conservee ;
   seule une valeur absente recoit ce defaut, et la substitution est signalee.  */

interface ItemSpec {
  /** Valeurs par defaut d'un element (= valeurs d'une ligne neuve). */
  template: Record<string, string | number | null>;
  /** Alias normalises -> nom de champ canonique. */
  aliases: Record<string, string>;
}

const ITEM_SPECS: Record<string, ItemSpec> = {
  equipments: {
    template: {
      name: "",
      priceUnitHT: null,
      priceUnitTTC: null,
      priceInputMode: "",
      quantity: 1,
      tvaRate: null,
      duration: 5,
      categoryId: "",
      amortizationRate: 0,
      amortizationSource: "",
    },
    aliases: {
      designation: "name", libelle: "name", nom: "name", produit: "name", equipement: "name",
      "prix unitaire": "priceUnitHT", prixunitaire: "priceUnitHT", coutunitaire: "priceUnitHT",
      cout: "priceUnitHT", prix: "priceUnitHT", prixht: "priceUnitHT", purchaseprice: "priceUnitHT",
      "prix unitaire ttc": "priceUnitTTC", prixttc: "priceUnitTTC",
      "mode de saisie du prix": "priceInputMode",
      quantite: "quantity", qte: "quantity", nombre: "quantity", nb: "quantity",
      tva: "tvaRate", "taux tva": "tvaRate", tauxdetva: "tvaRate",
      duree: "duration", "duree amortissement": "duration", "duree utilisation": "duration",
      amortissement: "duration",
      categorie: "categoryId", category: "categoryId", "categorie amortissement": "categoryId",
      "categorie equipement": "categoryId", categoryid: "categoryId",
      "taux amortissement": "amortizationRate", "taux d amortissement": "amortizationRate",
      tauxamortissement: "amortizationRate", amortizationrate: "amortizationRate",
      source: "amortizationSource", originesource: "amortizationSource",
    },
  },
  existingEquipments: {
    template: {
      name: "",
      purchasePrice: 0,
      acquisitionYear: 0,
      duration: 5,
      categoryId: "",
      amortizationRate: 0,
      amortizationSource: "",
    },
    aliases: {
      designation: "name", libelle: "name", nom: "name", equipement: "name",
      "prix achat": "purchasePrice", prix: "purchasePrice", cout: "purchasePrice",
      purchaseprice: "purchasePrice", "cout acquisition": "purchasePrice",
      "annee acquisition": "acquisitionYear", annee: "acquisitionYear", year: "acquisitionYear",
      duree: "duration", "duree amortissement": "duration",
      categorie: "categoryId", category: "categoryId", "categorie amortissement": "categoryId",
      "taux amortissement": "amortizationRate", "taux d amortissement": "amortizationRate",
      source: "amortizationSource",
    },
  },
  rawMaterials: {
    template: { name: "", costUnit: 0, quantityAnnual: 0 },
    aliases: {
      designation: "name", libelle: "name", nom: "name", matiere: "name", produit: "name",
      coutunitaire: "costUnit", "cout unitaire": "costUnit", prixunitaire: "costUnit",
      prix: "costUnit", cout: "costUnit",
      "quantite annuelle": "quantityAnnual", quantiteannuelle: "quantityAnnual",
      quantite: "quantityAnnual", qte: "quantityAnnual", "consommation annuelle": "quantityAnnual",
    },
  },
  personnel: {
    template: { position: "", salaryBrut: 0, count: 1, monthsWorked: 12, startYear: 1 },
    aliases: {
      poste: "position", intitule: "position", fonction: "position", emploi: "position", role: "position",
      salaire: "salaryBrut", salairebrut: "salaryBrut", remuneration: "salaryBrut",
      brut: "salaryBrut",
      effectif: "count", nombre: "count", nb: "count", quantite: "count", unite: "count",
      mois: "monthsWorked", nbremois: "monthsWorked", moistravailles: "monthsWorked",
      monthsworked: "monthsWorked", "duree travail": "monthsWorked",
      "annee debut": "startYear", debut: "startYear", startyear: "startYear", annee: "startYear",
    },
  },
  products: {
    template: { name: "", priceUnit: 0, quantityAnnual: 0 },
    aliases: {
      designation: "name", libelle: "name", nom: "name", produit: "name", service: "name",
      prixunitaire: "priceUnit", "prix unitaire": "priceUnit", prix: "priceUnit", tarif: "priceUnit",
      "quantite annuelle": "quantityAnnual", quantiteannuelle: "quantityAnnual",
      quantite: "quantityAnnual", qte: "quantityAnnual",
    },
  },
  scientificDiplomas: {
    template: { diplomaName: "", institution: "", yearObtained: "" },
    aliases: {
      diplome: "diplomaName", intitule: "diplomaName", nom: "diplomaName", titre: "diplomaName",
      etablissement: "institution", institution: "institution", ecole: "institution", universite: "institution",
      "annee obtenue": "yearObtained", annee: "yearObtained", year: "yearObtained",
      "annee obtention": "yearObtained", datediplome: "yearObtained",
    },
  },
  professionalDiplomas: {
    template: { diplomaName: "", institution: "", yearObtained: "" },
    aliases: {
      diplome: "diplomaName", intitule: "diplomaName", nom: "diplomaName", titre: "diplomaName",
      certification: "diplomaName", etablissement: "institution", institution: "institution",
      ecole: "institution", organisme: "institution",
      "annee obtenue": "yearObtained", annee: "yearObtained", year: "yearObtained",
    },
  },
  experienceItems: {
    // startDate / endDate sont optionnels dans ExperienceItem mais doivent
    // figurer au gabarit : un alias pointant vers un champ absent du gabarit
    // n'aurait aucun type de reference pour la conversion.
    template: { position: "", institution: "", duration: "", startDate: "", endDate: "" },
    aliases: {
      poste: "position", intitule: "position", fonction: "position", emploi: "position", role: "position",
      entreprise: "institution", organisme: "institution", etablissement: "institution", societe: "institution",
      duree: "duration", anciennete: "duration", periode: "duration",
      "date debut": "startDate", debut: "startDate", "date fin": "endDate", fin: "endDate",
    },
  },
};

/**
 * Index normalise des alias multi-mots des structures répétées.
 * `normalizeKey` supprime espaces et accents : sans cet index, un alias comme
 * « prix achat » ou « duree amortissement » ne matcherait jamais sa clé
 * canonique et les sauvegardes anciennes perdraient ces valeurs.
 */
const ITEM_ALIAS_INDEXES: Record<string, Map<string, string>> = {};
const EQUIPMENT_NUMERIC_FIELDS = new Set(["priceUnitHT", "priceUnitTTC", "quantity", "tvaRate"]);
for (const [field, spec] of Object.entries(ITEM_SPECS)) {
  const map = new Map<string, string>();
  for (const [alias, canonical] of Object.entries(spec.aliases)) {
    const key = normalizeKey(alias);
    if (key && !map.has(key)) map.set(key, canonical);
  }
  ITEM_ALIAS_INDEXES[field] = map;
}

/* ───────────────────────────── Charges extérieures ───────────────────────────── */

const EXTERNAL_CHARGE_KEYS = [
  "rent", "utilities", "maintenance", "insurance", "fuel",
  "telecom", "advertising", "bankFees", "other",
] as const;

type ExternalChargeKey = (typeof EXTERNAL_CHARGE_KEYS)[number];

/** Alias normalises -> clé canonique des charges extérieures. */
const CHARGE_ALIASES: Record<string, ExternalChargeKey> = {
  loyer: "rent", location: "rent", "loyer annuel": "rent", rent: "rent", rentamount: "rent",
  electricite: "utilities", eau: "utilities", energie: "utilities", utilities: "utilities",
  fluides: "utilities", "eau electricite": "utilities", "electricite eau": "utilities",
  entretien: "maintenance", reparation: "maintenance", maintenance: "maintenance", repair: "maintenance",
  assurance: "insurance", insurance: "insurance",
  carburant: "fuel", essence: "fuel", gasoil: "fuel", fuel: "fuel", transport: "fuel", deplacement: "fuel",
  telecom: "telecom", telephone: "telecom", internet: "telecom", phone: "telecom",
  publicite: "advertising", marketing: "advertising", advertising: "advertising", promotion: "advertising",
  fraisbancaires: "bankFees", fraisbanque: "bankFees", "frais de banque": "bankFees",
  bankfees: "bankFees", commission: "bankFees",
  autre: "other", autres: "other", autrescharges: "other", other: "other", divers: "other",
};

/** Retrouve la charge externe correspondant à un libellé (ancien format tableau). */
function matchChargeByLabel(label: string): ExternalChargeKey | null {
  const normalized = normalizeKey(label);
  if (!normalized) return null;
  if (CHARGE_ALIASES[normalized]) return CHARGE_ALIASES[normalized];
  // Correspondance partielle : « assurance voiture » -> insurance.
  let best: { key: ExternalChargeKey; length: number } | null = null;
  for (const [alias, key] of Object.entries(CHARGE_ALIASES)) {
    if (normalized.includes(alias) && (!best || alias.length > best.length)) {
      best = { key, length: alias.length };
    }
  }
  return best ? best.key : null;
}

const CHARGE_LABEL_KEYS = ["nom", "libelle", "label", "name", "poste", "type", "intitule", "categorie"];
const CHARGE_AMOUNT_KEYS = ["montant", "amount", "value", "cout", "montantannuel", "total", "prix", "somme"];

/**
 * Normalise les charges extérieures, quel que soit le format historique :
 * objet `{ rent, utilities… }`, objet français `{ loyer, electricité… }`
 * ou tableau d'objets `{ nom, montant }`.
 *
 * Les postes non reconnus ne sont PAS discarded : leur montant est cumulé dans
 * `other` pour que le total des charges reste juste, et chaque ligne est
 * signalée dans le rapport afin que le promoteur puisse la reclasser.
 */
export function sanitizeExternalCharges(
  value: unknown,
  fallback: Record<string, number>,
  report?: SanitizeReport
): Record<string, number> {
  const out: Record<string, number> = { ...fallback };

  if (Array.isArray(value)) {
    for (const [row, item] of value.entries()) {
      if (!isPlainObject(item)) continue;
      const label = toText(pick(item, CHARGE_LABEL_KEYS), "");
      const amount = toNumber(pick(item, CHARGE_AMOUNT_KEYS), 0, report,
        `externalCharges.${matchChargeByLabel(label) ?? "other"}`, `externalCharges[${row}]`);
      if (!label && amount === 0) continue;
      const key = matchChargeByLabel(label);
      if (key) out[key] = (out[key] ?? 0) + amount;
      else {
        out.other = (out.other ?? 0) + amount;
        report?.reclassified.push(`« ${label} » (${amount}) -> Autres charges`);
      }
    }
    return out;
  }

  if (isPlainObject(value)) {
    const index = new Map<string, ExternalChargeKey>();
    for (const [alias, key] of Object.entries(CHARGE_ALIASES)) {
      if (!index.has(alias)) index.set(alias, key);
    }
    for (const key of EXTERNAL_CHARGE_KEYS) index.set(normalizeKey(key), key);

    for (const [key, raw] of Object.entries(value)) {
      const canonical = index.get(normalizeKey(key));
      if (!canonical) {
        const amount = toNumber(raw, 0, report, "externalCharges.other", `externalCharges.${key}`);
        out.other = (out.other ?? 0) + amount;
        report?.reclassified.push(`« ${key} » (${amount}) -> Autres charges`);
        continue;
      }
      out[canonical] = (out[canonical] ?? 0) + toNumber(raw, 0, report, `externalCharges.${canonical}`, `externalCharges.${key}`);
    }
  }
  return out;
}

/* ─────────────────────────── Sanitize générique ─────────────────────────── */

/** Journal des transformations appliquees lors d'un import. */
export interface SanitizeReport {
  mergedMarketFields: MarketNarrativeField[];
  numericIssues: NonNullable<BusinessPlanData["importedNumberReview"]>;
  annualSalaries: { row: number; amount: number; hasMonthly: boolean }[];
  supplied: string[];
  /**
   * Nombre de champs REELLEMENT remplis a partir du fichier (texte non vide,
   * nombre non nul, collection non vide). C'est ce chiffre que l'utilisateur
   * doit voir : annoncer « 0 champ restaures » alors que le formulaire est
   * plein fait croire a un echec de chargement.
   */
  loaded: number;
  /** Champs repris dans l'etat, avec les cles legacy renommees (« titre » -> projectTitle). */
  renamed: string[];
  /**
   * Valeurs ABSENTES du fichier et completees avec la valeur par defaut de
   * l'application (uniquement dans les lignes d'equipements, de personnel…,
   * car ces defauts changent les chiffres finances).
   */
  defaults: string[];
  /** Postes de charges externes non identifies, cumules dans « Autres charges ». */
  reclassified: string[];
  /** Plusieurs cles du fichier designaient le meme champ : une seule a ete retenue. */
  ambiguous: string[];
  /** Champs conserves tels quels : declares dans BusinessPlanData, hors gabarit. */
  unchecked: string[];
  /**
   * Sous-ensemble de `unchecked` : cles conservees telles quelles qui portent un
   * TEXTE non vide. Elles meritent un avertissement visible car, n'etant pas
   * affichees par l'application, un dossier bancaire ne doit pas les laisser
   * passer sans que le promoteur le sache.
   */
  uncheckedTexts: string[];
}

const createReport = (): SanitizeReport => ({
  mergedMarketFields: [],
  numericIssues: [],
  annualSalaries: [],
  supplied: [],
  loaded: 0,
  renamed: [],
  defaults: [],
  reclassified: [],
  ambiguous: [],
  unchecked: [],
  uncheckedTexts: [],
});

/** Une valeur porte-t-elle reellement une information ? */
const isFilledValue = (value: unknown): boolean => {
  if (typeof value === "string") return value.trim().length > 0;
  if (typeof value === "number") return value !== 0;
  if (typeof value === "boolean") return value === true;
  if (Array.isArray(value)) return value.length > 0;
  if (isPlainObject(value)) return Object.keys(value).length > 0;
  return false;
};

/**
 * Nombre de champs charges, affiche a l'utilisateur. Ne compte que les
 * champs porteurs de donnees : une chaine vide ou un 0 par defaut ne doivent
 * pas gonfler le compteur, et un compteur a zero doit signifier « rien n'a ete
 * trouve », pas « le compteur est mal calcule ».
 */
export const countReportFields = (report: SanitizeReport): number =>
  report.loaded + report.unchecked.length;

/** Normalise un tableau d'objets répétés selon son gabarit. */
function sanitizeItems(field: string, value: unknown, report: SanitizeReport): unknown[] {
  if (!Array.isArray(value)) return [];
  const spec = ITEM_SPECS[field];
  if (!spec) {
    // Tableaux de simples chaînes (trainings, otherTrainings, dismissedWarnings).
    return value
      .map((item) =>
        isPlainObject(item) ? toText(pick(item, ["value", "name", "label", "nom", "libelle"]), "") : toText(item, "")
      )
      .filter((item) => item.length > 0);
  }

  // Index normalise des cles canoniques : indispensable pour reconnaitre
  // « priceUnitHT » dans un fichier ecrit en camelCase, en snake_case ou
  // avec des separateurs.
  const index = new Map<string, string>();
  for (const key of Object.keys(spec.template)) index.set(normalizeKey(key), key);

  return value.filter(isPlainObject).map((item, row) => {
    const source = item as Record<string, unknown>;
    const clean: Record<string, unknown> = { ...spec.template };
    const provided = new Set<string>();

    for (const [key, raw] of Object.entries(source)) {
      if (field === "equipments" && key === "simplifiedCategory") {
        if (raw === "equipment" || raw === "transport") clean[key] = raw;
        continue;
      }
      const normalized = normalizeKey(key);
      const canonical = index.get(normalized) ?? ITEM_ALIAS_INDEXES[field]?.get(normalized);
      // Un alias ne peut viser qu'un champ du gabarit : sans type de reference,
      // la conversion serait impossible.
      if (!safeKey(key)) continue;
      if (field === "equipments" && canonical && EQUIPMENT_NUMERIC_FIELDS.has(canonical)) {
        const path = `equipments[${row}].${canonical}`;
        const missing = raw == null || (typeof raw === "string" && !raw.trim());
        const parsed = missing ? NaN : toNumber(raw, NaN, report, path, `equipments[${row}].${key}`);
        clean[canonical] = Number.isFinite(parsed) ? parsed : null;
        provided.add(canonical);
        continue;
      }
      if (raw === undefined || raw === null) continue;
      if (field === "personnel" && ["salaireannuel", "salairebrutannuel", "annualsalary"].includes(normalized)) {
        const amount = toNumber(raw, NaN, report, `personnel[${row}].salaryBrut`, `personnel[${row}].${key}`);
        clean.legacyAnnualSalary = raw;
        if (Number.isFinite(amount) && amount > 0) {
          report.annualSalaries.push({ row, amount, hasMonthly: false });
        } else {
          report.ambiguous.push(`Personnel, ligne ${row + 1} : salaire annuel historique à vérifier.`);
        }
        continue;
      }
      if (!canonical || !hasOwn(spec.template, canonical)) {
        clean[key] = raw;
        if (key !== "yearlyData") report.unchecked.push(`${field}[${row}].${key}`);
        continue;
      }
      const fallback = spec.template[canonical];
      clean[canonical] =
        typeof fallback === "number"
          ? toNumber(raw, fallback, report, `${field}[${row}].${canonical}`, `${field}[${row}].${key}`)
          : toText(raw, String(fallback));
      provided.add(canonical);
    }

    if (field === "equipments") {
      if (!provided.has("priceUnitTTC")) delete clean.priceUnitTTC;
      const mode = normalizeKey(String(clean.priceInputMode ?? ""));
      if (mode === "ttc") clean.priceInputMode = "TTC";
      else if (mode === "htva" || mode === "ht") clean.priceInputMode = "HTVA";
      else if (provided.has("priceUnitTTC")) clean.priceInputMode = "TTC";
      else delete clean.priceInputMode;
    }

    // Catégorie du barème éventuellement fournie par le fichier. Calculée avant
    // le rapport de valeurs par défaut pour ne pas annoncer une durée de 5 ans
    // qui sera ensuite remplacée par la durée légale de la catégorie.
    const categoryFromFile = getAmortizationCategory(String(clean.categoryId ?? ""));
    const rateFromFile =
      Number(clean.amortizationRate) > 0 ? Number(clean.amortizationRate) : 0;

    // Un champ non fourni recoit la valeur d'une ligne neuve. Seuls les
    // defauts NUMERIQUES sont signales : ce sont les seuls qui entrent dans
    // les calculs de l'application. Les libelles vides restent inertes.
    for (const [key, fallbackValue] of Object.entries(spec.template)) {
      if (provided.has(key) || typeof fallbackValue !== "number") continue;
      // `amortizationRate = 0` signifie « non renseigné » : la durée importée
      // reste la source de calcul, inutile de signaler une substitution.
      if (key === "amortizationRate") continue;
      // La durée sera déduite du taux (catégorie ou taux explicite), signalée
      // plus bas avec la valeur réellement appliquée.
      if (key === "duration" && !provided.has("duration") && (categoryFromFile || rateFromFile > 0)) {
        continue;
      }
      report.defaults.push(`${field}[${row}].${key} = ${JSON.stringify(fallbackValue)}`);
    }

    // Le personnel exige des annees de projection coherentes, sinon la masse
    // salariale vaut NaN. On ne reconstruit que si le fichier en provide.
    if (field === "personnel") {
      const annual = report.annualSalaries.find((salary) => salary.row === row);
      if (annual) annual.hasMonthly = provided.has("salaryBrut");
      const yearly = source.yearlyData;
      clean.yearlyData = Array.isArray(yearly)
        ? yearly.filter(isPlainObject).map((y) => ({
            ...y,
            year: toNumber(y.year, 1, report, `personnel[${row}].yearlyData.year`),
            count: toNumber(y.count, Number(clean.count), report, `personnel[${row}].yearlyData.count`),
            ...(y.salaryBrut == null ? {} : { salaryBrut: toNumber(y.salaryBrut, Number(clean.salaryBrut), report, `personnel[${row}].yearlyData.salaryBrut`) }),
          }))
        : [];
    }

    // Barème d'amortissement : une catégorie connue doit produire une durée
    // exploitable. Si le fichier ne fournit pas la durée, on la déduit du taux
    // du décret ; si la durée est fournie, elle reste prioritaire (fidélité au
    // fichier importé).
    if (field === "equipments" || field === "existingEquipments") {
      const category = categoryFromFile;
      if (category) {
        clean.categoryId = category.id;
        if (!provided.has("duration") || Number(clean.duration) <= 0) {
          const derivedDuration = durationFromRate(category.rate);
          clean.duration = derivedDuration;
          clean.amortizationRate = category.rate;
          report.defaults.push(
            `${field}[${row}].duration = ${JSON.stringify(derivedDuration)} (déduit de ${category.id} — ${category.rate} %)`
          );
        } else {
          // La durée importée reste prioritaire : on aligne le taux pour que
          // l'affichage, la durée et la dotation restent cohérents.
          const alignedRate = rateFromDuration(Number(clean.duration));
          if (
            provided.has("amortizationRate") &&
            Math.abs(alignedRate - Number(clean.amortizationRate)) > 0.01
          ) {
            report.defaults.push(
              `${field}[${row}].amortizationRate = ${JSON.stringify(alignedRate)} (aligné sur la durée ${Number(clean.duration)} ans)`
            );
          }
          clean.amortizationRate = alignedRate;
        }
      } else {
        delete clean.categoryId;
        // Taux explicite sans durée : on déduit la durée pour rester cohérent
        // avec la règle durée = 100 / taux.
        if (rateFromFile > 0 && !provided.has("duration")) {
          const derivedDuration = durationFromRate(rateFromFile);
          clean.duration = derivedDuration;
          report.defaults.push(
            `${field}[${row}].duration = ${JSON.stringify(derivedDuration)} (déduit du taux ${rateFromFile} %)`
          );
        }
        if (!provided.has("amortizationRate")) delete clean.amortizationRate;
      }
      if (
        clean.amortizationSource !== "ai" &&
        clean.amortizationSource !== "heuristic" &&
        clean.amortizationSource !== "manual"
      ) {
        delete clean.amortizationSource;
      }
    }

    return field === "equipments" ? syncEquipmentLegacyPrice(clean as unknown as EquipmentItem) : clean;
  });
}

/**
 * Conserve un dictionnaire libre (`manualProjections`, `chartImages`) en ne
 * gardant que les valeurs exploitables.
 */
function sanitizeFreeForm(value: unknown, depth = 0): Record<string, unknown> {
  if (!isPlainObject(value) || depth > 3) return {};
  const out: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (!safeKey(key)) continue;
    if (entry === null || entry === undefined) continue;
    if (typeof entry === "number") {
      if (Number.isFinite(entry)) out[key] = entry;
    } else if (typeof entry === "string" || typeof entry === "boolean") {
      out[key] = entry;
    } else if (Array.isArray(entry)) {
      out[key] = entry.filter((item) => item !== null && item !== undefined);
    } else if (isPlainObject(entry)) {
      out[key] = sanitizeFreeForm(entry, depth + 1);
    }
  }
  return out;
}

const projectionAmounts = ["turnover", "materialsCost", "personnelCost", "servicesExterieursTotal", "autresServicesExterieursTotal", "amortization", "financialCharges"];

function sanitizeManualProjections(value: unknown, report: SanitizeReport) {
  const projections = sanitizeFreeForm(value);
  for (const [year, inputs] of Object.entries(projections)) {
    if (!isPlainObject(inputs)) continue;
    for (const key of projectionAmounts) {
      if (!hasOwn(inputs, key)) continue;
      const parsed = toNumber(inputs[key], NaN, report, `manualProjections.${year}.${key}`);
      if (Number.isFinite(parsed)) inputs[key] = parsed;
      else delete inputs[key];
    }
  }
  return projections;
}

/** Normalise un champ selon le type de sa valeur par défaut. */
function coerceValue(key: string, value: unknown, fallback: unknown, report: SanitizeReport, source = key, path = key): unknown {
  if (value === undefined || value === null) return fallback;

  if (typeof fallback === "number") return toNumber(value, fallback, report, path, source);
  if (typeof fallback === "string") return toText(value, fallback);
  if (typeof fallback === "boolean") return toBoolean(value, fallback);

  if (Array.isArray(fallback)) {
    if (key in ITEM_SPECS) return sanitizeItems(key, value, report);
    if (!Array.isArray(value)) return fallback;
    // Liste de chaines (customerType, dismissedWarnings, trainings...). Le
    // tableau par defaut n'est PAS une liste blanche : filtrer dessus
    // supprimerait des choix valides (customerType vaut ["B2C"] par defaut,
    // un projet enregistre peut parfaitement contenir "B2B").
    return value
      .filter((item) => item !== null && item !== undefined)
      .map((item) => toText(item, ""))
      .filter((item) => item.length > 0);
  }

  if (isPlainObject(fallback)) {
    if (key === "manualProjections") return sanitizeManualProjections(value, report);
    if (key === "externalCharges") {
      // Le gabarit est type `Record<string, unknown>` en general (certains
      // dictionnaires sont libres), mais externalCharges est numerique par
      // construction : la conversion est donc sur, et signalee comme telle.
      return sanitizeExternalCharges(value, fallback as Record<string, number>, report);
    }
    // Dictionnaire libre : le gabarit est vide, aucun type de reference.
    if (Object.keys(fallback).length === 0) return sanitizeFreeForm(value);
    const out: Record<string, unknown> = { ...fallback };
    if (isPlainObject(value)) {
      const index = new Map<string, string>();
      for (const inner of Object.keys(fallback)) index.set(normalizeKey(inner), inner);
      for (const [innerKey, innerValue] of Object.entries(value)) {
        const canonical = index.get(normalizeKey(innerKey));
        if (!safeKey(innerKey)) continue;
        if (!canonical) {
          out[innerKey] = innerValue;
          report.unchecked.push(`${key}.${innerKey}`);
          continue;
        }
        out[canonical] = coerceValue(canonical, innerValue, fallback[canonical], report, `${source}.${innerKey}`, `${path}.${canonical}`);
      }
    }
    return out;
  }

  return value;
}

/**
 * Normalise un objet de projet importe vers le schema `BusinessPlanData`.
 *
 * @param raw    objet lu dans le fichier (JSON ou piece jointe du PDF)
 * @param schema valeurs par defaut servant de reference de types
 */
function sanitizeSimplified(value: unknown, report: SanitizeReport): BusinessPlanData["simplified"] {
  if (!isPlainObject(value)) return undefined;
  const result: NonNullable<BusinessPlanData["simplified"]> = {};
  const amount = (raw: unknown, path: string) => raw == null
    ? undefined : toNumber(raw, NaN, report, path, path);
  for (const key of ["nationalIdentifier", "premisesNeeds", "extensionDescription"] as const) {
    if (typeof value[key] === "string") result[key] = value[key];
  }
  for (const key of ["advantagesAnswered", "authorizationsAnswered"] as const) {
    if (typeof value[key] === "boolean") result[key] = value[key];
  }
  const entered = value.externalEntered;
  if (Array.isArray(entered)) result.externalEntered = [...new Set(entered.filter(key => EXTERNAL_CHARGE_KEYS.some(field => field === key)))];
  const fad = amount(value.fad, "simplified.fad");
  if (fad !== undefined && Number.isFinite(fad) && fad >= 0) result.fad = fad;
  if (isPlainObject(value.annual)) {
    result.annual = {};
    for (const key of operatingInputs) {
      const parsed = amount(value.annual[key], "simplified.annual." + key);
      if (parsed !== undefined && Number.isFinite(parsed)) result.annual[key] = parsed;
    }
  }
  if (isPlainObject(value.riskEvidence)) {
    result.riskEvidence = {};
    for (const key of riskEntries) {
      const item = value.riskEvidence[key];
      if (!isPlainObject(item)) continue;
      const source = item.source;
      if (source !== "declared" && source !== "confirmed" && source !== "bank" && source !== "unavailable") continue;
      const rate = amount(item.rate, "simplified.riskEvidence." + key + ".rate");
      result.riskEvidence[key] = {
        source,
        ...(typeof item.period === "string" ? { period: item.period } : {}),
        ...(typeof item.reference === "string" ? { reference: item.reference } : {}),
        ...(rate !== undefined && Number.isFinite(rate) && rate >= 0 && rate <= 100 ? { rate } : {}),
      };
    }
  }
  return result;
}

export function sanitizeProjectData(
  raw: unknown,
  schema: BusinessPlanData
): { data: BusinessPlanData; report: SanitizeReport } {
  const report = createReport();
  if (!isPlainObject(raw)) {
    return { data: { ...schema }, report };
  }

  const optionalAmounts = ["workingCapitalStock", "workingCapitalReceivables", "workingCapitalPayables", "loanForEquipment", "loanForWorkingCapital"];
  const optionalAmountSet = new Set(optionalAmounts);
  const template: Record<string, unknown> = { ...Object.fromEntries(optionalAmounts.map(key => [key, 0])),
    loanAmount: 0, bankLoan: 0, loanDuration: 0, loanInterestRate: 0, marketingP1_product: "", marketingP6_process: "", suppliers: "", ...schema };

  // Index normalise des cles du schema, pour reconnaitre aussi bien
  // « personnelCostMode » que « personnel_cost_mode ».
  const schemaIndex = new Map<string, string>();
  for (const field of Object.keys(template)) schemaIndex.set(normalizeKey(field), field);

  const data: Record<string, unknown> = { ...schema };
  if (raw.studyModel === "bts_simplified") {
    for (const key of ["promoterFatherIncome", "promoterMotherIncome", "promoterSpouseIncome",
      "promoterOtherResourcesAmount", "promoterRentAmount", "promoterOtherChargesAmount", "projectRentCost"]) delete data[key];
  }
  /** Cle canonique -> cle du fichier qui l'a alimentee. */
  const origin = new Map<string, string>();

  for (const [key, value] of Object.entries(raw)) {
    if (!safeKey(key) || value === undefined || value === null) continue;
    if (key === "studyModel") {
      if (value === "bts_simplified" || value === "bts_detailed") data[key] = value;
      else report.ambiguous.push("Identifiant de modèle inconnu. Vérifier le parcours proposé.");
      continue;
    }
    if (key === "simplified") {
      const cleaned = sanitizeSimplified(value, report);
      if (cleaned) data[key] = cleaned;
      continue;
    }
    if (key === "fiscal") {
      const cleaned = readFiscalInputs(value);
      if (cleaned) {
        data.fiscal = cleaned;
        origin.set(key, key);
        report.loaded++;
      } else {
        data.fiscal = undefined;
        report.ambiguous.push("Configuration fiscale invalide ou version inconnue. Référentiel historique retenu. Vérifier les données fiscales du fichier source.");
      }
      continue;
    }
    if (raw.studyModel === "bts_simplified" && [
      "promoterFatherIncome", "promoterMotherIncome", "promoterSpouseIncome",
      "promoterOtherResourcesAmount", "promoterRentAmount", "promoterOtherChargesAmount",
    ].includes(key)) {
      const parsed = toNumber(value, NaN, report, key, key);
      if (Number.isFinite(parsed)) data[key] = parsed;
      continue;
    }
    if (key === "importedNumberReview") {
      if (Array.isArray(value)) {
        data[key] = value.filter(item => isPlainObject(item) && typeof item.field === "string"
          && typeof item.source === "string" && hasOwn(item, "value")
          && ["invalide", "ambigu", "BFR à qualifier"].includes(String(item.reason)))
          .map(item => ({ source: item.source, field: item.field, value: item.value, reason: item.reason, ...(item.reviewed === true ? { reviewed: true } : {}) }));
        if (data[key] instanceof Array && data[key].length !== value.length) {
          report.numericIssues.push({ field: key, source: key, value, reason: "invalide" });
        }
      } else report.numericIssues.push({ field: key, source: key, value, reason: "invalide" });
      continue;
    }

    // Resolution du nom canonique : cle exacte -> variante du schema -> alias.
    const canonical =
      hasOwn(template, key) ? key : schemaIndex.get(normalizeKey(key)) ?? FIELD_ALIAS_INDEX.get(normalizeKey(key));

    if (normalizeKey(key) === "bfr" || normalizeKey(key) === "besoinfondsroulement") {
      report.numericIssues.push({ source: key, field: "workingCapital", value, reason: "BFR à qualifier" });
      continue;
    }
    if (canonical === undefined || !hasOwn(template, canonical)) {
      // Champ declare dans `BusinessPlanData` mais absent du gabarit : on le
      // conserve plutot que de le perdre, et on le signale.
      data[key] = value;
      report.unchecked.push(key);
      // Un texte non vide ici ne sera affiche nulle part dans l'application :
      // il doit donc etre signale, pas conserve en silence.
      if (typeof value === "string" && value.trim().length > 0) report.uncheckedTexts.push(key);
      continue;
    }

    if (canonical !== key) report.renamed.push(`${key} -> ${canonical}`);
    // Plusieurs cles du fichier peuvent designer le meme champ (« description »
    // et « descriptionDuProjet »). On retient la plus specifique et on le
    // signale : sur un dossier bancaire, l'utilisateur doit pouvoir verifier
    // quel texte a ete retenu.
    const previous = origin.get(canonical);
    const loanTerm = canonical === "loanDuration" || canonical === "loanInterestRate";
    if (previous !== undefined) {
      const keepNew = key === canonical || (previous !== canonical && normalizeKey(key).length > normalizeKey(previous).length);
      if (typeof value === "string" && typeof data[canonical] === "string" &&
        marketTextFields.has(canonical)) {
        const earlier = data[canonical];
        const merged = keepNew ? mergeMarketText(value, earlier) : mergeMarketText(earlier, value);
        data[canonical] = merged;
        if (keepNew) origin.set(canonical, key);
        const field = legacyMarketFields[canonical as keyof typeof legacyMarketFields] ?? canonical as MarketNarrativeField;
        if (merged !== earlier && merged !== value && marketNarrativeFields.includes(field)) {
          report.mergedMarketFields.push(field);
        }
        continue;
      }
      if (loanTerm) {
        const next = readHistoricalLoanTerm(canonical, value);
        if (next !== data[canonical]) {
          const source = keepNew && next !== undefined ? previous : key;
          report.numericIssues.push({ field: canonical, source, value: raw[source], reason: "ambigu" });
        }
      }
      report.ambiguous.push(
        keepNew
          ? `${canonical} : « ${key} » retenu a la place de « ${previous} »`
          : `${canonical} : « ${key} » ignore (« ${previous} » deja retenu)`
      );
      if (!keepNew) continue;
    }
    if (typeof template[canonical] === "number") {
      const amount = loanTerm ? readHistoricalLoanTerm(canonical, value) : parseHistoricalNumber(value);
      if (amount === undefined ||
        (amount < 0 && (optionalAmountSet.has(canonical) || ["loanAmount", "bankLoan", "workingCapital", "loanDuration", "loanInterestRate"].includes(canonical))) ||
        (canonical === "loanDuration" && !Number.isInteger(amount))) {
        if (amount === undefined && !loanTerm) toNumber(value, NaN, report, canonical, key);
        else report.numericIssues.push({ field: canonical, source: key, value, reason: "invalide" });
        continue;
      }
    }
    origin.set(canonical, key);
    if (loanTerm) {
      data[canonical] = readHistoricalLoanTerm(canonical, value);
    } else if (optionalAmountSet.has(canonical)) {
      const amount = toNumber(value, NaN);
      if (!Number.isFinite(amount) || amount < 0) {
        report.unchecked.push(key);
        continue;
      }
      data[canonical] = amount;
    } else {
      data[canonical] = coerceValue(canonical, value, template[canonical], report, key);
    }
    if (isFilledValue(data[canonical])) report.loaded++;
  }

  report.supplied = [...origin.keys()];
  if (data.fiscal && !origin.has("cnssTnsSmig")) delete data.cnssTnsSmig;
  if (report.numericIssues.length) {
    const earlier = Array.isArray(data.importedNumberReview) ? data.importedNumberReview : [];
    data.importedNumberReview = [...earlier, ...report.numericIssues];
  }
  return { data: data as unknown as BusinessPlanData, report };
}

export function isKnownProjectKey(key: string, schema: BusinessPlanData): boolean {
  if (!safeKey(key)) return false;
  const normalized = normalizeKey(key);
  return normalized === "fiscal" || FIELD_ALIAS_INDEX.has(normalized) || Object.keys(schema).some((field) => normalizeKey(field) === normalized);
}
