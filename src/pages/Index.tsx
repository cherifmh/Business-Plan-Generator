import { FISCAL_VERSION } from "@/data/tunisianFiscalRules";
import { emptyStudy } from "@/data/initialData";
import { createDemoProject } from "@/data/demoData";
import { useFixedText, useLanguage, useMessages } from "@/i18n/languageContext";
import { createProjectBackup, studyModel } from "@/data/projectModel";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useOutlet } from "react-router-dom";
import { ArrowLeft, CircleHelp, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Header } from "@/components/Header";
import { Hero, type DraftOverview } from "@/components/Hero";
import { Features } from "@/components/Features";
import { SiteFooter } from "@/components/SiteFooter";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { readProjectStep, saveProjectStep } from "@/data/projectSteps";
import { draftKey, getDraftRecoveries, readDraftRecord } from "@/data/projectDraftStorage";
import { simplifiedTranslator } from "@/i18n/simplifiedMessages";
import type { BusinessPlanData, ExportFormat, StudyModel } from "@/types/businessPlan";
import { calculateFinancialPlan } from "@/utils/financialCalculations";
import "./workspace.css";

const BusinessPlanForm = lazy(() => import("@/components/BusinessPlanForm").then(module => ({ default: module.BusinessPlanForm })));
const ProjectImportDialog = lazy(() => import("@/components/ProjectImportDialog"));
type Panel = "help" | "privacy" | "new" | "recovery";
type ImportedProject = { data: BusinessPlanData; auditReport: string | null };

function readDraft(): DraftOverview | null {
  try {
    const raw = localStorage.getItem(draftKey);
    if (!raw) return null;
    try {
      const record = readDraftRecord(localStorage);
      const data = record.data;
      if (!data || Array.isArray(data) || typeof data !== "object") throw new Error("Format du brouillon");
      const step = record.step ?? readProjectStep();
      const savedAt = new Date(record.exportedAt);
      const title = typeof data.projectTitle === "string" ? data.projectTitle : "";
      const cost = data.investmentCost || calculateFinancialPlan(data).uses;
      return { title, step, cost, model: studyModel(data.studyModel), loan: data.bankLoan,
        savedAt: Number.isNaN(savedAt.getTime()) ? undefined : savedAt.toISOString() };
    } catch {
      return { title: "", step: 1, damaged: true };
    }
  } catch {
    return null;
  }
}

function sessionFlag(name: string) {
  try { return sessionStorage.getItem(name) === "true"; } catch { return false; }
}

function Loading() {
  const localized = useMessages();
  return <div className="bpg-loading" role="status"><Loader2 className="animate-spin" size={20} /> {localized("index_chargement")}</div>;
}

const panelTitles: Record<Panel, string> = {
  help: "Reprendre un ancien dossier", privacy: "Confidentialité des données",
  new: "Créer un nouveau dossier ?", recovery: "Récupérer le brouillon local",
};

export default function Index() {
  const localized = useMessages();
  const { language } = useLanguage();
  const fixedText = useFixedText();
  const s = simplifiedTranslator(language);
  const navigate = useNavigate();
  const [pendingCreation, setPendingCreation] = useState<{ model: StudyModel; draft: string }>();
  const [creationBase, setCreationBase] = useState<string | null>();
  const { pathname, search, hash } = useLocation();
  const [publicExample] = useState(() => pathname === "/app" && hash === "#demo-mosaique");
  const [showForm, setShowForm] = useState(() => publicExample || (hash !== "#study-models" && sessionFlag("bpg_show_form") && !readDraft()?.damaged));
  const outlet = useOutlet(showForm);
  const hasSubpage = pathname === "/guide" || pathname === "/a-propos";
  const main = useRef<HTMLElement>(null);
  const previousPath = useRef(pathname);
  const [demo, setDemo] = useState(() => publicExample || sessionFlag("bpg_demo_mode"));
  const [imported, setImported] = useState<ImportedProject | undefined>(() => publicExample
    ? { data: createDemoProject(language, "bts_simplified"), auditReport: null } : undefined);
  const [draft, setDraft] = useState(readDraft);
  const [recoveries, setRecoveries] = useState(() => getDraftRecoveries(localStorage));
  const [panel, setPanel] = useState<Panel | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [exporting, setExporting] = useState<ExportFormat | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const pageTitle = localized(pathname === "/guide" ? "navGuide" : hasSubpage ? "aboutTitle" : "homePageTitle");

  useEffect(() => { document.title = pageTitle; }, [pageTitle]);

  useEffect(() => {
    if (!publicExample) return;
    try { sessionStorage.setItem("bpg_demo_model", "bts_simplified"); } catch { /* Préférence de session facultative. */ }
  }, [publicExample]);

  useEffect(() => {
    if (pathname === "/app" && hash === "#study-models" && !hasSubpage && !showForm) {
      const models = document.getElementById("study-models");
      models?.scrollIntoView();
      models?.focus({ preventScroll: true });
    }
  }, [pathname, hash, hasSubpage, showForm]);

  useEffect(() => {
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;
    main.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [pathname]);

  useEffect(() => {
    try {
      sessionStorage.setItem("bpg_show_form", String(showForm));
      sessionStorage.setItem("bpg_demo_mode", String(demo));
    } catch { /* Les préférences de session sont facultatives. */ }
  }, [showForm, demo]);

  useEffect(() => {
    if (showForm) return;
    const refresh = () => { setDraft(readDraft()); setRecoveries(getDraftRecoveries(localStorage)); };
    refresh();
    window.addEventListener("storage", refresh);
    window.addEventListener("bpg-draft-changed", refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("bpg-draft-changed", refresh);
    };
  }, [showForm]);

  const home = () => {
    if (hasSubpage) {
      navigate("/app");
      return;
    }
    setShowForm(false);
    setDemo(false);
    setImported(undefined);
    setDraft(readDraft());
    setRecoveries(getDraftRecoveries(localStorage));
    if (hash === "#study-models" || hash === "#demo-mosaique") navigate({ pathname, search }, { replace: true });
    window.scrollTo(0, 0);
  };

  const openForm = (mode: "resume" | "new" | "demo" | "import", project?: ImportedProject, model: StudyModel = "bts_detailed", draftBase?: string | null) => {
    if (hasSubpage) navigate("/app");
    else if (hash === "#study-models" || hash === "#demo-mosaique") navigate({ pathname, search }, { replace: true });
    if (mode !== "resume") saveProjectStep(1, mode === "demo");
    setPanel(null);
    setFile(null);
    setCreationBase(draftBase);
    if (mode === "demo") {
      try { sessionStorage.setItem("bpg_demo_model", model); } catch { /* Préférence de session facultative. */ }
    }
    setImported(project ?? (mode === "new" || mode === "demo" ? {
      data: mode === "demo" ? createDemoProject(language, model) : {
        ...emptyStudy(model), documentLanguage: language, fiscal: { version: FISCAL_VERSION }, cnssTnsSmig: undefined,
      },
      auditReport: null,
    } : undefined));
    setDemo(mode === "demo");
    setFormKey(key => key + 1);
    setShowForm(true);
    window.scrollTo(0, 0);
  };

  const startNew = (model: StudyModel) => {
    let current: string | null = null;
    try { current = localStorage.getItem(draftKey); }
    catch { /* L’éditeur signalera une éventuelle impossibilité de sauvegarder. */ }
    if (current === null) {
      openForm("new", undefined, model, null);
      return;
    }
    setPendingCreation({ model, draft: current });
    setPanel("new");
  };

  const replaceDraft = () => {
    if (pendingCreation) openForm("new", undefined, pendingCreation.model, pendingCreation.draft);
  };

  const keepRawDraft = () => {
    try {
      const raw = localStorage.getItem(draftKey);
      if (!raw) return;
      let backup = raw;
      try {
        const data = JSON.parse(raw);
        if (!data.data) backup = JSON.stringify(createProjectBackup(data, localStorage.getItem("bpg_draft_audit")), null, 2);
      } catch { /* Un fichier illisible reste récupérable à l’identique. */ }
      const url = URL.createObjectURL(new Blob([backup], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "brouillon-a-recuperer.json";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { toast.error(localized("index_la_copie_du_brouillon_est_indisponible")); }
  };

  const openFile = () => { setPanel(null); input.current?.click(); };
  const handleExport = async (data: BusinessPlanData, format: ExportFormat, auditReport?: string | null) => {
    const formatName = { pdf: "PDF modifiable", "pdf-share": "PDF de présentation", docx: "Word", json: "JSON" }[format];
    setExporting(format);
    try {
      const { exportBusinessPlan } = await import("@/utils/exportDocument");
      await exportBusinessPlan(data, format, auditReport);
      toast.success(localized("index_dossier_exporte_en_v1", { v1: fixedText(formatName) }));
    } catch {
      toast.error(format === "pdf" ? localized("index_la_creation_du_pdf_modifiable_a_echoue_utilise") : localized("index_l_export_en_v1_a_echoue_votre_dossier_reste_ou", { v1: formatName }));
    } finally { setExporting(null); }
  };

  return <div className="bpg-page">
    <a className="bpg-skip" href="#bpg-main">{localized("index_aller_au_contenu")}</a>
    <Header onHomeClick={home} home={!hasSubpage && !showForm} onHelp={() => setPanel("help")} />
    <input hidden type="file" ref={input} accept=".json,.pdf,application/json,application/pdf" aria-label={localized("index_choisir_un_dossier_pdf_ou_json")} onChange={event => {
      setFile(event.target.files?.[0] ?? null);
      event.target.value = "";
    }} />
    <main id="bpg-main" ref={main} tabIndex={-1}>
    {outlet}
    {showForm ? <div className="bpg-editor" hidden={hasSubpage}>
      <button type="button" className="bpg-back" onClick={home}><ArrowLeft data-directional="" size={16} /> {localized("index_retour_a_l_accueil")}</button>
      <Link className="bpg-guide-context-link ms-3" to="/guide#espace"><CircleHelp size={16} aria-hidden="true" />{localized("navGuide")}</Link>
      <Suspense fallback={<Loading />}>
        <BusinessPlanForm key={formKey} onExport={handleExport} isExporting={exporting} initialValues={imported?.data}
          initialAuditReport={imported?.auditReport} expectedDraft={creationBase} isDemoMode={demo} onExitDemoMode={home}
          onImportExitDemo={() => { setDemo(false); setImported(undefined); }} />
      </Suspense>
    </div> : !hasSubpage && <div className="bpg-home">
      <Hero draft={draft} onResume={() => draft?.damaged ? setPanel("recovery") : openForm("resume")} />
      <section id="study-models" tabIndex={-1} className="bpg-choices" aria-labelledby="study-models-title">
        <h2 id="study-models-title">{s("choose")}</h2>
        <div className="bpg-choice-grid">
          {(["bts_simplified", "bts_detailed"] as const).map(model => {
            const short = model === "bts_simplified";
            return <article key={model} className="grid content-start gap-3 rounded-xl border bg-card p-5">
              <h3 className="text-lg font-semibold">{s(short ? "shortTitle" : "detailedTitle")}</h3>
              <p className="text-sm text-muted-foreground">{s(short ? "shortHint" : "detailedHint")}</p>
              <Button variant="outline" onClick={() => startNew(model)} className="w-fit min-h-11">{s(short ? "createShort" : "createDetailed")}</Button>
              {short && <Button variant="link" className="w-fit px-0" onClick={() => openForm("demo", undefined, model)}>{s("demoShort")}</Button>}
            </article>;
          })}
        </div>
      </section>
      <Features onOpen={openFile} onDemo={() => openForm("demo")} onGuide={() => navigate("/guide")} />
      {recoveries.length > 0 && <section className="my-5 rounded-lg border p-4">
        <h2 className="font-semibold">{localized("index_versions_de_brouillon_a_recuperer")}</h2>
        <p className="text-sm">{localized("index_ces_copies_ont_ete_mises_de_cote_lors_d_une_fe")}</p>
        {recoveries.map(({ raw, savedAt, id }, index) => <Button key={id} variant="outline" className="m-1" onClick={() =>
          setFile(new File([raw], `Copie de brouillon ${index + 1}.json`, { type: "application/json" }))
        }>{localized("index_verifier_la_copie")} {index + 1} · {new Date(savedAt).toLocaleString(language === "ar" ? "ar-TN-u-nu-latn" : "fr-TN")}</Button>)}
      </section>}
    </div>}
    </main>
    <SiteFooter onPrivacy={() => setPanel("privacy")} onHelp={() => setPanel("help")} />
    {file && <Suspense fallback={<Loading />}><ProjectImportDialog file={file} onClose={() => setFile(null)} onConfirm={project => openForm("import", project)} /></Suspense>}
    <Dialog open={panel !== null} onOpenChange={open => { if (!open) setPanel(null); }}>
      <DialogContent className="max-w-lg max-h-[85dvh] overflow-auto">
        <DialogHeader><DialogTitle>{panel && panelTitles[panel]}</DialogTitle>
          <DialogDescription>{panel === "new" ? localized("index_un_brouillon_est_deja_enregistre_sur_cet_appar") : panel === "privacy" ? localized("index_ou_se_trouvent_les_donnees_de_votre_dossier") : panel === "recovery" ? localized("index_le_navigateur_ne_peut_pas_lire_le_contenu_de_c") : panel === "help" ? localized("index_choisissez_le_fichier_que_vous_aviez_conserve") : localized("index_du_projet_au_dossier_de_financement_bts")}</DialogDescription>
        </DialogHeader>
        <div className="bpg-guide-content">
          {panel === "help" && <><p>{localized("index_un_fichier_json_de_la_plateforme_permet_de_ret")}</p><p>{localized("index_apres_la_lecture_du_fichier_verifiez_l_apercu")}</p><p lang="ar" dir="rtl">{localized("index_pdf_json")}</p><Button onClick={openFile}>{localized("index_choisir_un_pdf_ou_un_json")}</Button></>}
          {panel === "privacy" && <><p>{localized("index_le_brouillon_est_enregistre_dans_le_stockage_d")}</p><p>{localized("index_la_generation_locale_traite_le_texte_sur_l_app")}</p></>}
          {panel === "new" && <><p>{localized("index_le_nouveau_dossier_remplacera_le_brouillon_loc")}</p><Button variant="outline" onClick={keepRawDraft}>{localized("index_telecharger_une_copie_json")}</Button></>}
          {panel === "recovery" && <><p>{localized("index_telechargez_une_copie_du_contenu_enregistre_pu")}</p><Button variant="outline" onClick={keepRawDraft}>{localized("index_telecharger_le_brouillon_brut")}</Button><Button onClick={openFile}>{localized("index_ouvrir_un_autre_fichier")}</Button></>}
        </div>
        {panel === "new" && <DialogFooter><Button variant="outline" onClick={() => setPanel(null)}>{localized("index_garder_mon_brouillon")}</Button><Button onClick={replaceDraft}>{localized("index_remplacer_et_creer")}</Button></DialogFooter>}
      </DialogContent>
    </Dialog>
  </div>;
}
