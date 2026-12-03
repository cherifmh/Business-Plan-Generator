import type { BusinessPlanData } from "@/types/businessPlan";

export const draftKey = "bpg_draft_data";
const recoveryPrefix = "bpg_draft_recovery:";

export type DraftSnapshot = {
  data: BusinessPlanData;
  auditReport: string | null;
  exportedAt: string;
  step: number;
  revision: string;
};

export function readDraftRecord(storage: Storage) {
  const raw = storage.getItem(draftKey);
  const parsed = raw ? JSON.parse(raw) : null;
  if (!parsed) return null;
  return {
    data: (parsed.data ?? parsed) as BusinessPlanData,
    auditReport: parsed.data && "auditReport" in parsed ? parsed.auditReport as string | null : storage.getItem("bpg_draft_audit"),
    exportedAt: parsed.exportedAt || storage.getItem("bpg_draft_saved_at") || "",
    step: parsed.step as number | undefined,
    version: parsed.version || "",
  };
}

export function saveDraftSnapshot(storage: Storage, base: string | null, snapshot: DraftSnapshot, editor: string, recoverOnly = false) {
  const raw = JSON.stringify(snapshot);
  const key = recoveryPrefix + editor;
  if (recoverOnly || storage.getItem(draftKey) !== base) {
    storage.setItem(key, raw);
    return { saved: false, nextBase: base };
  }
  storage.setItem(draftKey, raw);
  storage.removeItem(key);
  return { saved: true, nextBase: raw };
}

export function getDraftRecoveries(storage: Storage) {
  const copies: { raw: string; savedAt: string; id: string }[] = [];
  try {
    for (let index = 0; index < storage.length; index++) {
      const key = storage.key(index);
      if (!key?.startsWith(recoveryPrefix)) continue;
      const raw = storage.getItem(key);
      if (!raw) continue;
      const savedAt = JSON.parse(raw).exportedAt;
      copies.push({ raw, savedAt, id: key });
    }
  } catch { /* Le stockage local peut être indisponible. */ }
  return copies.sort((left, right) => right.savedAt.localeCompare(left.savedAt));
}
