import { useEffect, useRef, useState } from "react";
import { initialData } from "@/data/initialData";
import type { BusinessPlanData } from "@/types/businessPlan";

import { prepareStructuredProject } from "@/utils/projectImport";

export function readProjectDraft() {
  try {
    const raw = localStorage.getItem("bpg_draft_data");
    const audit = localStorage.getItem("bpg_draft_audit") || null;
    if (!raw) return { data: initialData, audit: null };
    const parsed = JSON.parse(raw);
    const project = parsed?.data ?? parsed;
    if (!project || typeof project !== "object" || Array.isArray(project)) throw new Error();
    const review = prepareStructuredProject({
      data: project, auditReport: parsed.auditReport ?? audit, version: parsed.version || "", exportedAt: parsed.exportedAt || "",
    });
    if (!review.report.supplied.length) throw new Error();
    if (review.creditConflict || review.report.annualSalaries.length) {
      const envelope = { data: project, auditReport: review.auditReport, version: parsed.version, exportedAt: parsed.exportedAt };
      return { data: initialData, audit: null, pending: new File([JSON.stringify(envelope)], "Brouillon historique.json", { type: "application/json" }) };
    }
    return { data: review.data, audit: review.auditReport };
  } catch {
    return { data: initialData, audit: null, damaged: true };
  }
}

type SaveState = "pending" | "saved" | "error" | "paused";

export function useProjectAutosave(data: BusinessPlanData, audit: string | null, paused: boolean) {
  const [status, setStatus] = useState<SaveState>("pending");
  const pending = useRef<{ data: BusinessPlanData; audit: string | null }>();
  const mounted = useRef(true);
  const flush = useRef(() => {
    const snapshot = pending.current;
    if (!snapshot) return;
    try {
      localStorage.setItem("bpg_draft_data", JSON.stringify(snapshot.data));
      if (snapshot.audit) localStorage.setItem("bpg_draft_audit", snapshot.audit);
      else localStorage.removeItem("bpg_draft_audit");
      localStorage.setItem("bpg_draft_saved_at", new Date().toISOString());
      pending.current = undefined;
      if (mounted.current) setStatus("saved");
    } catch {
      if (mounted.current) setStatus("error");
    }
  });
  useEffect(() => {
    mounted.current = true;
    const save = () => flush.current();
    const whenHidden = () => { if (document.hidden) save(); };
    window.addEventListener("pagehide", save);
    document.addEventListener("visibilitychange", whenHidden);
    return () => {
      mounted.current = false;
      window.removeEventListener("pagehide", save);
      document.removeEventListener("visibilitychange", whenHidden);
      save();
    };
  }, []);
  useEffect(() => {
    if (paused) {
      pending.current = undefined;
      setStatus("paused");
      return;
    }
    pending.current = { data, audit };
    setStatus("pending");
    const timer = setTimeout(() => flush.current(), 240);
    return () => clearTimeout(timer);
  }, [data, audit, paused]);
  return status;
}
