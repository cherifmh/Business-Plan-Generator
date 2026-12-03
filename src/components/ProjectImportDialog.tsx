import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { initialData } from "@/data/initialData";
import { createProjectBackup } from "@/data/projectModel";
import { decodeJsonText, extractJsonFromPdf, isPdfBytes, parseProjectPayload } from "@/utils/pdfAttachments";
import { findPdfCandidates, parsePdfAmount, pdfFields, readPdfPages, type PdfCandidates, type PdfEntry, type PdfPage } from "@/utils/pdfRecovery";
import { prepareStructuredProject, resolveStructuredProject, type ImportedProject, type PreparedProject, type SalaryChoice } from "@/utils/projectImport";
import { savePdfSource, type PdfSource } from "@/utils/pdfSource";
import { toast } from "sonner";

type Review =
  | { kind: "structured"; project: PreparedProject; version: string; pdf: boolean }
  | { kind: "pdf"; pages: PdfPage[]; candidates: PdfCandidates; warning?: string };

const baseFields = ["projectTitle", "promoterName", "loanAmount", "workingCapital"];
const currency = new Intl.NumberFormat("fr-TN", { maximumFractionDigits: 3 });
const selectClass = "block w-full rounded-md border bg-background px-3 py-2 text-sm";

export default function ProjectImportDialog({ file, onClose, onConfirm, currentProject }: {
  file: File;
  onClose: () => void;
  onConfirm: (project: ImportedProject) => void;
  currentProject?: ImportedProject;
}) {
  const [review, setReview] = useState<Review>();
  const [error, setError] = useState("");
  const [url, setUrl] = useState("");
  const [entries, setEntries] = useState<Record<string, PdfEntry>>({});
  const [credit, setCredit] = useState<"loanAmount" | "bankLoan" | "">("");
  const [salaries, setSalaries] = useState<Record<number, SalaryChoice>>({});
  const [useFileYear, setUseFileYear] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedDraft] = useState(() => {
    if (currentProject) return null;
    try { return localStorage.getItem("bpg_draft_data"); } catch { return null; }
  });
  const replacing = Boolean(currentProject || savedDraft);

  useEffect(() => {
    const controller = new AbortController();
    let objectUrl = "";
    setReview(undefined); setError(""); setUrl(""); setCredit(""); setSalaries({}); setUseFileYear(false);
    const read = async () => {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      const pdf = isPdfBytes(bytes);
      let warning = "";
      if (pdf && !controller.signal.aborted) {
        objectUrl = URL.createObjectURL(new Blob([file], { type: "application/pdf" }));
        setUrl(objectUrl);
      }
      const text = pdf ? await extractJsonFromPdf(bytes) : decodeJsonText(buffer);
      if (text || !pdf) {
        try {
          const parsed = parseProjectPayload(text || "");
          const project = prepareStructuredProject(parsed);
          if (!controller.signal.aborted) setReview({ kind: "structured", project, version: parsed.version, pdf });
          return;
        } catch (e) {
          if (!pdf) throw e;
          warning = "Les données jointes sont illisibles. La reprise s’appuie sur les pages du PDF.";
        }
      }
      let pages: PdfPage[] = [];
      try { pages = await readPdfPages(bytes, controller.signal); }
      catch {
        warning = "La lecture automatique des pages a échoué. Consultez le document original pour la saisie.";
      }
      if (controller.signal.aborted) return;
      const candidates = findPdfCandidates(pages);
      const values: Record<string, PdfEntry> = Object.fromEntries(baseFields.map((key) => [key, { value: "" }]));
      for (const [key, found] of Object.entries(candidates)) {
        values[key] = new Set(found.map((entry) => entry.value)).size === 1 ? found[0] : { value: "" };
      }
      setEntries(values);
      setReview({ kind: "pdf", pages, candidates, warning });
    };
    read().catch((e) => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Fichier illisible."); });
    return () => { controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [file]);

  const downloadDraft = () => {
    let content = savedDraft;
    if (currentProject) content = JSON.stringify(createProjectBackup(currentProject.data, currentProject.auditReport), null, 2);
    else if (savedDraft) {
      try {
        const data = JSON.parse(savedDraft);
        if (!data.data) content = JSON.stringify(createProjectBackup(data, localStorage.getItem("bpg_draft_audit")), null, 2);
      } catch { /* Conserve les octets du brouillon non lisible. */ }
    }
    if (!content) return;
    const href = URL.createObjectURL(new Blob([content], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = href; link.download = "Brouillon_avant_reprise.json"; link.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  };

  const confirm = async () => {
    if (!review || saving) return;
    setError(""); setSaving(true);
    try {
      if (review.kind === "structured") {
        const year = useFileYear ? Number(review.project.savedYear) : undefined;
        onConfirm(resolveStructuredProject(review.project, credit, salaries, year));
        return;
      }
      const data = { ...initialData };
      const source: PdfSource = { filename: file.name, fields: {} };
      for (const field of pdfFields) {
        const entry = entries[field.key];
        if (!entry?.value.trim()) continue;
        const value = field.kind === "amount" ? parsePdfAmount(entry.value) : entry.value.trim();
        if (value === undefined) throw new Error("Montant à vérifier pour « " + field.label + " » (ex. 42 500,250).");
        if (entry.page !== undefined && (!Number.isInteger(entry.page) || entry.page < 1 || (review.pages.length && entry.page > review.pages.length))) {
          throw new Error("Page source invalide pour « " + field.label + " ».");
        }
        Object.assign(data, { [field.key]: value });
        if (field.key === "loanAmount") data.bankLoan = Number(value);
        const edited = !review.candidates[field.key]?.some((match) => match.page === entry.page && match.value === entry.value);
        source.fields[field.key] = { page: entry.page, edited };
      }
      if (!Object.keys(source.fields).length) throw new Error("Renseignez au moins un champ à reprendre.");
      try { source.localId = await savePdfSource(file); }
      catch { toast.warning("Espace local indisponible pour le PDF. Conservez votre fichier original pour le consulter."); }
      Object.assign(data, { pdfRecoverySource: source, financialRulesVersion: "1", historicalProject: true });
      onConfirm({ data, auditReport: null });
    } catch (e) { setError(e instanceof Error ? e.message : "Impossible de confirmer la reprise."); }
    finally { setSaving(false); }
  };

  const setEntry = (key: string, change: Partial<PdfEntry>) => {
    setEntries((old) => ({ ...old, [key]: { ...old[key], ...change } }));
  };
  const structured = review?.kind === "structured" ? review.project : undefined;
  const unresolved = structured && ((structured.creditConflict && !credit) || structured.report.annualSalaries.some((salary) => !salaries[salary.row]));
  const warnings = structured ? [...structured.report.defaults, ...structured.report.reclassified, ...structured.report.ambiguous] : [];

  return <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
    <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
      <DialogHeader>
        <DialogTitle>Vérifier le dossier à charger</DialogTitle>
        <DialogDescription className="break-all">{file.name}</DialogDescription>
      </DialogHeader>
      {!review && !error && <p role="status" className="text-sm">Lecture du document sur cet appareil…</p>}
      {review?.kind === "structured" && <>
        <div className="rounded-md bg-muted p-3 text-sm">
          <strong>{review.project.data.projectTitle || "Projet sans titre"}</strong>
          <p>{review.pdf ? "PDF avec données intégrées" : "Sauvegarde JSON"} · Version {review.version}</p>
          <p>{review.project.report.supplied.length} champs reconnus{review.project.report.renamed.length ? " · " + review.project.report.renamed.length + " anciens libellés convertis" : ""}.</p>
        </div>
        {structured.creditConflict && <label className="space-y-1 text-sm font-medium">Quel montant de crédit faut-il retenir ?
          <select className={selectClass} value={credit} onChange={(e) => setCredit(e.target.value as typeof credit)}>
            <option value="">Choisir un montant</option>
            <option value="loanAmount">Demande de crédit · {currency.format(structured.data.loanAmount)} TND</option>
            <option value="bankLoan">Plan de financement · {currency.format(structured.data.bankLoan)} TND</option>
          </select>
        </label>}
        {structured.report.annualSalaries.map(({ row, amount, hasMonthly }) => <label key={row} className="space-y-1 text-sm font-medium">
          Salaire annuel de {structured.data.personnel[row].position || "la ligne " + (row + 1)} · {currency.format(amount)} TND
          <select className={selectClass} value={salaries[row] || ""} onChange={(e) => setSalaries({ ...salaries, [row]: e.target.value as SalaryChoice })}>
            <option value="">Préciser la base de calcul</option>
            <option value="individual">Montant annuel par personne</option><option value="team">Montant annuel pour tout l’effectif du poste</option>
            {hasMonthly && <option value="monthly">Garder le salaire mensuel également présent dans le fichier</option>}
            <option value="defer">Saisir le salaire mensuel plus tard (0 provisoire)</option>
          </select>
        </label>)}
        {structured.savedYear && !structured.report.supplied.includes("referenceYear") && <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={useFileYear} onChange={(e) => setUseFileYear(e.target.checked)} />
          Utiliser {structured.savedYear}, année de l’export, comme année de référence des projections
        </label>}
        {warnings.length > 0 && <details className="text-sm"><summary className="cursor-pointer font-medium">{warnings.length} ajustements à vérifier</summary><ul className="mt-2 list-disc pl-5">{warnings.map((warning, i) => <li key={i}>{warning}</li>)}</ul></details>}
        {structured.data.importedNumberReview?.some(issue => !issue.reviewed) && <p role="status" className="text-sm">
          Certains montants historiques restent à qualifier. La rubrique Conclusion et relecture conserve les valeurs d’origine et permet de confirmer leur vérification.
        </p>}
        {structured.report.unchecked.length > 0 && <details className="text-sm"><summary className="cursor-pointer font-medium">Champs supplémentaires conservés ({structured.report.unchecked.length})</summary><p className="break-all">{structured.report.unchecked.join(" · ")}</p></details>}
      </>}
      {review?.kind === "pdf" && <>
        <p className="text-sm">{review.warning || (review.pages.some((p) => p.lines.length)
          ? "Ce PDF contient du texte. Vérifiez les propositions et complétez les champs utiles. Chaque valeur reprise reste modifiable."
          : "Ce PDF contient des pages numérisées. Consultez l’original et recopiez les informations à reprendre.")}</p>
        <a href={url} target="_blank" rel="noreferrer" className="text-sm font-medium text-primary underline">Ouvrir le PDF d’origine dans un autre onglet</a>
        {pdfFields.filter((f) => entries[f.key]).map((f) => {
          const entry = entries[f.key];
          const matches = review.candidates[f.key] || [];
          const InputControl = f.kind === "paragraph" ? Textarea : Input;
          return <div key={f.key} className="grid grid-cols-[1fr_5rem] gap-2">
            <label className="space-y-1 text-sm font-medium">{f.label}{f.kind === "amount" && " (TND)"}
              <InputControl value={entry.value} onChange={(e) => setEntry(f.key, { value: e.target.value })} />
            </label>
            <label className="space-y-1 text-sm">Page
              <Input type="number" min="1" max={review.pages.length || undefined} value={entry.page ?? ""} onChange={(e) => setEntry(f.key, { page: e.target.value ? Number(e.target.value) : undefined })} />
            </label>
            {matches.length > 0 && <div className="col-span-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              {new Set(matches.map((m) => m.value)).size > 1 && <span>Plusieurs valeurs à vérifier</span>}
              {matches.map((m, i) => <span key={i}>
                <a className="underline" target="_blank" rel="noreferrer" href={url + "#page=" + m.page}>Page {m.page}</a>
                {matches.length > 1 && <button type="button" onClick={() => setEntry(f.key, m)} className="ml-1 underline">Reprendre « {m.value.slice(0, 42)} »</button>}
              </span>)}
            </div>}
          </div>;
        })}
        <label className="space-y-1 text-sm font-medium">Ajouter un champ à reprendre
          <select value="" className={selectClass} onChange={(e) => e.target.value && setEntry(e.target.value, { value: "" })}>
            <option value="">Choisir un champ</option>
            {pdfFields.filter((f) => !entries[f.key]).map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
          </select>
        </label>
        <p className="text-xs text-muted-foreground">Le formulaire appliquera ses valeurs initiales aux rubriques absentes. Vérifiez les hypothèses financières avant l’export.</p>
      </>}
      {replacing && review && <div className="rounded-md border p-3 text-sm">La confirmation remplacera le brouillon actif sur cet appareil.
        <button type="button" className="block font-medium text-primary underline" onClick={downloadDraft}>Télécharger le brouillon actuel</button>
      </div>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <DialogFooter><Button variant="outline" disabled={saving} onClick={onClose}>Annuler</Button>
        {review && <Button disabled={saving || Boolean(unresolved)} onClick={confirm}>{saving ? "Ouverture…" : replacing ? "Confirmer le remplacement" : "Ouvrir ce dossier"}</Button>}
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
