import type { BusinessPlanData } from "@/types/businessPlan";

export const PROJECT_FILE_VERSION = "2.0.0";
export const EXPORT_SCHEMA_VERSION = 2;
export const FINANCIAL_RULES_VERSION = "2";
export const PROMPT_CATALOGUE_VERSION = "4";
export const MODEL_REFERENCE = "BTS – crédit supérieur à 30 000 TND";

// Durant la première livraison, conservez l’enveloppe v1 des lecteurs historiques.
const writeVersion2 = import.meta.env?.VITE_BTS_BACKUP_FORMAT !== "legacy";

export function createProjectBackup(data: BusinessPlanData, auditReport?: string | null) {
  const project = { ...data };
  delete project.chartImages;
  const common = { exportedAt: new Date().toISOString(), data: project, auditReport: auditReport ?? null };
  if (!writeVersion2) return { version: "1.0.0", ...common };
  return {
    ...common,
    version: PROJECT_FILE_VERSION,
    schemaVersion: EXPORT_SCHEMA_VERSION,
    financialRulesVersion: project.financialRulesVersion ?? "1",
    modelReference: MODEL_REFERENCE,
    promptCatalogueVersion: PROMPT_CATALOGUE_VERSION,
  };
}
