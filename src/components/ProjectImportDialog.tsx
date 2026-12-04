import { simplifiedTranslator } from "@/i18n/simplifiedMessages";
import type { StudyModel } from "@/types/businessPlan";
import { useFixedText, useLanguage, useMessages } from "@/i18n/languageContext";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { emptyStudy } from "@/data/initialData";
import { createProjectBackup } from "@/data/projectModel";
import { decodeJsonText, extractJsonFromPdf, isPdfBytes, parseProjectPayload } from "@/utils/pdfAttachments";
import { detectPdfStudyModel, findPdfCandidates, parsePdfAmount, pdfFields, readPdfPages, type PdfCandidates, type PdfEntry, type PdfPage } from "@/utils/pdfRecovery";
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
  const localized = useMessages();
  const fixedText = useFixedText();
  const { language } = useLanguage();
  const s = simplifiedTranslator(language);
  const [pdfModel, setPdfModel] = useState<StudyModel | "">("");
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
    setReview(undefined); setError(""); setUrl(""); setCredit(""); setSalaries({}); setUseFileYear(false); setPdfModel("");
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
      setPdfModel(detectPdfStudyModel(pages) ?? "");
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
      if (!pdfModel) return;
      const data = emptyStudy(pdfModel);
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
      catch { toast.warning(localized("projectImportDialog_espace_local_indisponible_pour_le_pdf_conserve")); }
      Object.assign(data, { pdfRecoverySource: source, financialRulesVersion: "1", historicalProject: true });
      onConfirm({ data, auditReport: null });
    } catch (e) { setError(e instanceof Error ? e.message : localized("projectImportDialog_impossible_de_confirmer_la_reprise")); }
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
        <DialogTitle>{localized("projectImportDialog_verifier_le_dossier_a_charger")}</DialogTitle>
        <DialogDescription className="break-all">{file.name}</DialogDescription>
      </DialogHeader>
      {!review && !error && <p role="status" className="text-sm">{localized("projectImportDialog_lecture_du_document_sur_cet_appareil")}</p>}
      {review?.kind === "structured" && <>
        <div className="rounded-md bg-muted p-3 text-sm">
          <strong>{review.project.data.projectTitle || localized("projectImportDialog_projet_sans_titre")}</strong>
          <p>{s(review.project.data.studyModel === "bts_simplified" ? "short" : "detailed")}</p>
          <p>{review.pdf ? localized("projectImportDialog_pdf_avec_donnees_integrees") : localized("projectImportDialog_sauvegarde_json")} {localized("projectImportDialog_version")} {review.version}</p>
          <p>{review.project.report.supplied.length} {localized("projectImportDialog_champs_reconnus")}{review.project.report.renamed.length ? " · " + review.project.report.renamed.length + " anciens libellés convertis" : ""}.</p>
        </div>
        {structured.creditConflict && <label className="space-y-1 text-sm font-medium">{localized("projectImportDialog_quel_montant_de_credit_faut_il_retenir")}
          <select className={selectClass} value={credit} onChange={(e) => setCredit(e.target.value as typeof credit)}>
            <option value="">{localized("projectImportDialog_choisir_un_montant")}</option>
            <option value="loanAmount">{localized("projectImportDialog_demande_de_credit")} {currency.format(structured.data.loanAmount)} TND</option>
            <option value="bankLoan">{localized("projectImportDialog_plan_de_financement")} {currency.format(structured.data.bankLoan)} TND</option>
          </select>
        </label>}
        {structured.report.annualSalaries.map(({ row, amount, hasMonthly }) => <label key={row} className="space-y-1 text-sm font-medium">
          {localized("projectImportDialog_salaire_annuel_de")} {structured.data.personnel[row].position || "la ligne " + (row + 1)} · {currency.format(amount)} TND
          <select className={selectClass} value={salaries[row] || ""} onChange={(e) => setSalaries({ ...salaries, [row]: e.target.value as SalaryChoice })}>
            <option value="">{localized("projectImportDialog_preciser_la_base_de_calcul")}</option>
            <option value="individual">{localized("projectImportDialog_montant_annuel_par_personne")}</option><option value="team">{localized("projectImportDialog_montant_annuel_pour_tout_l_effectif_du_poste")}</option>
            {hasMonthly && <option value="monthly">{localized("projectImportDialog_garder_le_salaire_mensuel_egalement_present_da")}</option>}
            <option value="defer">{localized("projectImportDialog_saisir_le_salaire_mensuel_plus_tard_0_provisoi")}</option>
          </select>
        </label>)}
        {structured.savedYear && !structured.report.supplied.includes("referenceYear") && <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={useFileYear} onChange={(e) => setUseFileYear(e.target.checked)} />
          {localized("projectImportDialog_utiliser")} {structured.savedYear}{localized("projectImportDialog_annee_de_l_export_comme_annee_de_reference_des")}
        </label>}
        {warnings.length > 0 && <details className="text-sm"><summary className="cursor-pointer font-medium">{warnings.length} {localized("projectImportDialog_ajustements_a_verifier")}</summary><ul className="mt-2 list-disc pl-5">{warnings.map((warning, i) => <li key={i}>{fixedText(warning)}</li>)}</ul></details>}
        {structured.data.importedNumberReview?.some(issue => !issue.reviewed) && <p role="status" className="text-sm">
          {localized("projectImportDialog_certains_montants_historiques_restent_a_qualif")}
        </p>}
        {structured.report.unchecked.length > 0 && <details className="text-sm"><summary className="cursor-pointer font-medium">{localized("projectImportDialog_champs_supplementaires_conserves")}{structured.report.unchecked.length})</summary><p className="break-all">{structured.report.unchecked.join(" · ")}</p></details>}
      </>}
      {review?.kind === "pdf" && <>
        <p className="text-sm">{review.warning || (review.pages.some((p) => p.lines.length)
          ? "Ce PDF contient du texte. Vérifiez les propositions et complétez les champs utiles. Chaque valeur reprise reste modifiable."
          : "Ce PDF contient des pages numérisées. Consultez l’original et recopiez les informations à reprendre.")}</p>
        <label className="space-y-1 text-sm font-medium">{s("chooseImportModel")}
          <select className={selectClass} value={pdfModel} onChange={event => {
            const value = event.target.value;
            setPdfModel(value === "bts_simplified" || value === "bts_detailed" ? value : "");
          }}>
            <option value="">—</option>
            <option value="bts_detailed">{s("detailed")}</option>
            <option value="bts_simplified">{s("short")}</option>
          </select>
        </label>
        <a href={url} target="_blank" rel="noreferrer" className="text-sm font-medium text-primary underline">{localized("projectImportDialog_ouvrir_le_pdf_d_origine_dans_un_autre_onglet")}</a>
        {pdfFields.filter((f) => entries[f.key]).map((f) => {
          const entry = entries[f.key];
          const matches = review.candidates[f.key] || [];
          const InputControl = f.kind === "paragraph" ? Textarea : Input;
          return <div key={f.key} className="grid grid-cols-[1fr_5rem] gap-2">
            <label className="space-y-1 text-sm font-medium">{fixedText(f.label)}{f.kind === "amount" && localized("projectImportDialog_tnd")}
              <InputControl value={entry.value} onChange={(e) => setEntry(f.key, { value: e.target.value })} />
            </label>
            <label className="space-y-1 text-sm">{localized("projectImportDialog_page")}
              <Input type="number" min="1" max={review.pages.length || undefined} value={entry.page ?? ""} onChange={(e) => setEntry(f.key, { page: e.target.value ? Number(e.target.value) : undefined })} />
            </label>
            {matches.length > 0 && <div className="col-span-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              {new Set(matches.map((m) => m.value)).size > 1 && <span>{localized("projectImportDialog_plusieurs_valeurs_a_verifier")}</span>}
              {matches.map((m, i) => <span key={i}>
                <a className="underline" target="_blank" rel="noreferrer" href={url + "#page=" + m.page}>{localized("projectImportDialog_page")} {m.page}</a>
                {matches.length > 1 && <button type="button" onClick={() => setEntry(f.key, m)} className="ml-1 underline">{localized("projectImportDialog_reprendre")} {m.value.slice(0, 42)} »</button>}
              </span>)}
            </div>}
          </div>;
        })}
        <label className="space-y-1 text-sm font-medium">{localized("projectImportDialog_ajouter_un_champ_a_reprendre")}
          <select value="" className={selectClass} onChange={(e) => e.target.value && setEntry(e.target.value, { value: "" })}>
            <option value="">{localized("projectImportDialog_choisir_un_champ")}</option>
            {pdfFields.filter((f) => !entries[f.key]).map((f) => <option key={f.key} value={f.key}>{fixedText(f.label)}</option>)}
          </select>
        </label>
        <p className="text-xs text-muted-foreground">{localized("projectImportDialog_le_formulaire_appliquera_ses_valeurs_initiales")}</p>
      </>}
      {replacing && review && <div className="rounded-md border p-3 text-sm">{localized("projectImportDialog_la_confirmation_remplacera_le_brouillon_actif")}
        <button type="button" className="block font-medium text-primary underline" onClick={downloadDraft}>{localized("projectImportDialog_telecharger_le_brouillon_actuel")}</button>
      </div>}
      {error && <p role="alert" className="text-sm text-destructive">{language === "ar" ? localized("projectImportDialog_fichier_illisible") : error}</p>}
      <DialogFooter><Button variant="outline" disabled={saving} onClick={onClose}>{localized("projectImportDialog_annuler")}</Button>
        {review && <Button disabled={saving || Boolean(unresolved) || (review.kind === "pdf" && !pdfModel)} onClick={confirm}>{saving ? localized("projectImportDialog_ouverture") : replacing ? localized("projectImportDialog_confirmer_le_remplacement") : localized("projectImportDialog_ouvrir_ce_dossier")}</Button>}
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
