import type { BusinessPlanData, StudyModel } from "@/types/businessPlan";

export const PROJECT_FILE_VERSION = "2.0.0";
export const EXPORT_SCHEMA_VERSION = 2;
export const FINANCIAL_RULES_VERSION = "2";
export const PROMPT_CATALOGUE_VERSION = "5";
export const MODEL_REFERENCE = "BTS – crédit supérieur à 30 000 TND";
export const SIMPLIFIED_MODEL_REFERENCE = "BTS – coût du projet inférieur à 30 000 TND";
export const BTS_THRESHOLD = 30_000;

export function studyModel(value: unknown): StudyModel {
  return value === "bts_simplified" ? value : "bts_detailed";
}

export function isSimplified(data: Pick<BusinessPlanData, "studyModel">) {
  return data.studyModel === "bts_simplified";
}

export function detailedCreditOutsideModel(credit: number) {
  return credit <= BTS_THRESHOLD;
}

export function simplifiedThresholdWarnings(cost: number, requestedLoan: number) {
  const knownCost = Number.isFinite(cost) && cost > 0;
  const knownCredit = Number.isFinite(requestedLoan) && requestedLoan > 0;
  return {
    costOutside: knownCost && cost >= BTS_THRESHOLD,
    atThreshold: cost === BTS_THRESHOLD || requestedLoan === BTS_THRESHOLD,
    differentSides: knownCost && knownCredit &&
      ((cost < BTS_THRESHOLD && requestedLoan > BTS_THRESHOLD) ||
        (requestedLoan < BTS_THRESHOLD && cost > BTS_THRESHOLD)),
  };
}

// Durant la première livraison, conservez l’enveloppe v1 des lecteurs historiques.
const writeVersion2 = import.meta.env?.VITE_BTS_BACKUP_FORMAT !== "legacy";

export function createProjectBackup(data: BusinessPlanData, auditReport?: string | null) {
  const project = { ...data, studyModel: studyModel(data.studyModel) };
  delete project.chartImages;
  const common = { exportedAt: new Date().toISOString(), data: project, auditReport: auditReport ?? null };
  if (!writeVersion2) return { version: "1.0.0", ...common };
  return {
    ...common,
    version: PROJECT_FILE_VERSION,
    schemaVersion: EXPORT_SCHEMA_VERSION,
    financialRulesVersion: project.financialRulesVersion ?? "1",
    modelReference: isSimplified(project) ? SIMPLIFIED_MODEL_REFERENCE : MODEL_REFERENCE,
    promptCatalogueVersion: PROMPT_CATALOGUE_VERSION,
  };
}
