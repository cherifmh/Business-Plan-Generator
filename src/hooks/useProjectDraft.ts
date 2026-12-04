import { useEffect, useRef, useState } from "react";
import { initialData } from "@/data/initialData";
import type { BusinessPlanData } from "@/types/businessPlan";

import { prepareStructuredProject } from "@/utils/projectImport";
import { draftKey, readDraftRecord, saveDraftSnapshot, type DraftSnapshot } from "@/data/projectDraftStorage";

export function readProjectDraft() {
  try {
    const record = readDraftRecord(localStorage);
    if (!record) return { data: initialData, audit: null };
    const project = record.data;
    if (!project || typeof project !== "object" || Array.isArray(project)) throw new Error();
    const review = prepareStructuredProject({
      data: project, auditReport: record.auditReport, version: record.version, exportedAt: record.exportedAt,
    });
    if (!review.report.supplied.length) throw new Error();
    if (review.creditConflict || review.report.annualSalaries.length) {
      const envelope = { ...record, auditReport: review.auditReport };
      return { data: initialData, audit: null, pending: new File([JSON.stringify(envelope)], "Brouillon historique.json", { type: "application/json" }) };
    }
    return { data: review.data, audit: review.auditReport };
  } catch {
    return { data: initialData, audit: null, damaged: true };
  }
}

type SaveState = "pending" | "saved" | "error" | "paused" | "conflict";

export function useProjectAutosave(data: BusinessPlanData, audit: string | null, step: number, paused: boolean, saveOnOpen: boolean, expectedDraft?: string | null) {
  const [status, setStatus] = useState<SaveState>("pending");
  const [editor] = useState(() => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`);
  const [opened] = useState(() => {
    if (expectedDraft !== undefined) return expectedDraft;
    try { return localStorage.getItem(draftKey); } catch { return null; }
  });
  const base = useRef(opened);
  const previous = useRef(saveOnOpen ? undefined : { data, audit, step });
  const pending = useRef<DraftSnapshot>();
  const mounted = useRef(true);
  const flush = useRef((recoverOnly = false) => {
    const snapshot = pending.current;
    if (!snapshot) return true;
    try {
      const result = saveDraftSnapshot(localStorage, base.current, snapshot, editor, recoverOnly);
      base.current = result.nextBase;
      if (result.saved || !recoverOnly) pending.current = undefined;
      if (mounted.current) setStatus(result.saved ? "saved" : "conflict");
      window.dispatchEvent(new Event("bpg-draft-changed"));
      return true;
    } catch {
      if (mounted.current) setStatus("error");
      return false;
    }
  });
  useEffect(() => {
    mounted.current = true;
    const save = flush.current;
    const cleanupSave = () => save(true);
    const whenHidden = () => { if (document.hidden) cleanupSave(); };
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (cleanupSave()) return;
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("pagehide", cleanupSave);
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("visibilitychange", whenHidden);
    return () => {
      mounted.current = false;
      window.removeEventListener("pagehide", cleanupSave);
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("visibilitychange", whenHidden);
      cleanupSave();
      if (pending.current && navigator.locks) {
        void navigator.locks.request(draftKey, () => save()).catch(() => undefined);
      }
    };
  }, []);
  useEffect(() => {
    if (paused) {
      pending.current = undefined;
      setStatus("paused");
      return;
    }
    if (previous.current?.data === data && previous.current.audit === audit && previous.current.step === step) {
      if (!pending.current) setStatus(base.current ? "saved" : "paused");
      return;
    }
    previous.current = { data, audit, step };
    pending.current = { data, auditReport: audit, step, exportedAt: new Date().toISOString(), revision: editor };
    setStatus("pending");
    const timer = setTimeout(() => {
      if (!navigator.locks) {
        flush.current(true);
        return;
      }
      void navigator.locks.request(draftKey, () => flush.current()).catch(() => flush.current(true));
    }, 240);
    return () => clearTimeout(timer);
  }, [data, audit, step, paused, editor]);
  return status;
}
