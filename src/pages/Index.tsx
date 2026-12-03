import { initialData } from "@/data/initialData";
import { createProjectBackup } from "@/data/projectModel";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { ArrowLeft, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Header } from "@/components/Header";
import { Hero, type DraftOverview } from "@/components/Hero";
import { Features } from "@/components/Features";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { readProjectStep, saveProjectStep } from "@/data/projectSteps";
import { draftKey, getDraftRecoveries, readDraftRecord } from "@/data/projectDraftStorage";
import type { BusinessPlanData, ExportFormat } from "@/types/businessPlan";
import { calculateFinancialPlan } from "@/utils/financialCalculations";
import "./workspace.css";

const BusinessPlanForm = lazy(() => import("@/components/BusinessPlanForm").then(module => ({ default: module.BusinessPlanForm })));
const ProjectImportDialog = lazy(() => import("@/components/ProjectImportDialog"));
type Panel = "guide" | "help" | "privacy" | "new" | "recovery";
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
      const title = typeof data.projectTitle === "string" && data.projectTitle.trim() ? data.projectTitle : "Dossier sans titre";
      const cost = data.investmentCost || calculateFinancialPlan(data).uses;
      return { title, step, cost, loan: data.loanAmount || data.bankLoan,
        savedAt: Number.isNaN(savedAt.getTime()) ? undefined : savedAt.toLocaleDateString("fr-TN", { day: "numeric", month: "short", year: "numeric" }) };
    } catch {
      return { title: "Brouillon à récupérer", step: 1, damaged: true };
    }
  } catch {
    return null;
  }
}

function sessionFlag(name: string) {
  try { return sessionStorage.getItem(name) === "true"; } catch { return false; }
}

function Loading() {
  return <div className="bpg-loading" role="status"><Loader2 className="animate-spin" size={20} /> Chargement…</div>;
}

const panelTitles: Record<Panel, string> = {
  guide: "Guide pratique", help: "Reprendre un ancien dossier", privacy: "Confidentialité des données",
  new: "Créer un nouveau dossier ?", recovery: "Récupérer le brouillon local",
};

export default function Index() {
  const [showForm, setShowForm] = useState(() => sessionFlag("bpg_show_form") && !readDraft()?.damaged);
  const [demo, setDemo] = useState(() => sessionFlag("bpg_demo_mode"));
  const [imported, setImported] = useState<ImportedProject>();
  const [draft, setDraft] = useState(readDraft);
  const [recoveries, setRecoveries] = useState(() => getDraftRecoveries(localStorage));
  const [panel, setPanel] = useState<Panel | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [exporting, setExporting] = useState<ExportFormat | null>(null);
  const input = useRef<HTMLInputElement>(null);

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
    setShowForm(false);
    setDemo(false);
    setImported(undefined);
    setDraft(readDraft());
    setRecoveries(getDraftRecoveries(localStorage));
    window.scrollTo(0, 0);
  };

  const openForm = (mode: "resume" | "new" | "demo" | "import", project?: ImportedProject) => {
    if (mode !== "resume") saveProjectStep(1, mode === "demo");
    setPanel(null);
    setFile(null);
    setImported(project);
    setDemo(mode === "demo");
    setFormKey(key => key + 1);
    setShowForm(true);
    window.scrollTo(0, 0);
  };

  const startNew = () => {
    if (readDraft()) setPanel("new");
    else openForm("new");
  };

  const replaceDraft = () => openForm("new", { data: initialData, auditReport: null });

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
    } catch { toast.error("La copie du brouillon est indisponible."); }
  };

  const openFile = () => { setPanel(null); input.current?.click(); };
  const handleExport = async (data: BusinessPlanData, format: ExportFormat, auditReport?: string | null) => {
    const formatName = { pdf: "PDF modifiable", "pdf-share": "PDF de présentation", docx: "Word", json: "JSON" }[format];
    setExporting(format);
    try {
      const { exportBusinessPlan } = await import("@/utils/exportDocument");
      await exportBusinessPlan(data, format, auditReport);
      toast.success(`Dossier exporté en ${formatName}.`);
    } catch {
      toast.error(format === "pdf" ? "La création du PDF modifiable a échoué. Utilisez le bouton JSON pour conserver toutes vos données." : `L’export en ${formatName} a échoué. Votre dossier reste ouvert.`);
    } finally { setExporting(null); }
  };

  return <div className="bpg-page">
    <a className="bpg-skip" href="#bpg-main">Aller au contenu</a>
    <Header onHomeClick={home} home={!showForm} onGuide={() => setPanel("guide")} onHelp={() => setPanel("help")} />
    <input hidden type="file" ref={input} accept=".json,.pdf,application/json,application/pdf" aria-label="Choisir un dossier PDF ou JSON" onChange={event => {
      setFile(event.target.files?.[0] ?? null);
      event.target.value = "";
    }} />
    {showForm ? <main id="bpg-main" className="bpg-editor">
      <button type="button" className="bpg-back" onClick={home}><ArrowLeft size={16} /> Retour à l’accueil</button>
      <Suspense fallback={<Loading />}>
        <BusinessPlanForm key={formKey} onExport={handleExport} isExporting={exporting} initialValues={imported?.data}
          initialAuditReport={imported?.auditReport} isDemoMode={demo} onExitDemoMode={home}
          onImportExitDemo={() => { setDemo(false); setImported(undefined); }} />
      </Suspense>
    </main> : <main id="bpg-main" className="bpg-home">
      <Hero draft={draft} onStart={() => draft?.damaged ? setPanel("recovery") : draft ? openForm("resume") : startNew()} />
      <Features hasDraft={Boolean(draft)} onOpen={openFile} onCreate={startNew} onDemo={() => openForm("demo")}
        onPrivacy={() => setPanel("privacy")} onHelp={() => setPanel("help")} />
      {recoveries.length > 0 && <section className="my-5 rounded-lg border p-4">
        <h2 className="font-semibold">Versions de brouillon à récupérer</h2>
        <p className="text-sm">Ces copies ont été mises de côté lors d’une fermeture rapide ou d’une modification concurrente. Vérifiez la copie avant de remplacer le brouillon actif.</p>
        {recoveries.map(({ raw, savedAt, id }, index) => <Button key={id} variant="outline" className="m-1" onClick={() =>
          setFile(new File([raw], `Copie de brouillon ${index + 1}.json`, { type: "application/json" }))
        }>Vérifier la copie {index + 1} · {new Date(savedAt).toLocaleString("fr-TN")}</Button>)}
      </section>}
    </main>}
    {file && <Suspense fallback={<Loading />}><ProjectImportDialog file={file} onClose={() => setFile(null)} onConfirm={project => openForm("import", project)} /></Suspense>}
    <Dialog open={panel !== null} onOpenChange={open => { if (!open) setPanel(null); }}>
      <DialogContent className="max-w-lg max-h-[85dvh] overflow-auto">
        <DialogHeader><DialogTitle>{panel && panelTitles[panel]}</DialogTitle>
          <DialogDescription>{panel === "new" ? "Un brouillon est déjà enregistré sur cet appareil." : panel === "privacy" ? "Où se trouvent les données de votre dossier ?" : panel === "recovery" ? "Le navigateur ne peut pas lire le contenu de ce brouillon." : panel === "help" ? "Choisissez le fichier que vous aviez conservé lors de l’export." : "Du projet au dossier de financement BTS."}</DialogDescription>
        </DialogHeader>
        <div className="bpg-guide-content">
          {panel === "guide" && <><ol><li><strong>Décrivez le projet et votre parcours.</strong> Les dix rubriques sont accessibles dans l’ordre qui vous convient.</li><li><strong>Renseignez les hypothèses.</strong> Détaillez l’objet du crédit, le fonds de roulement, les investissements, les ventes et les charges.</li><li><strong>Relisez et exportez.</strong> Vérifiez les montants et les textes proposés avant de télécharger le dossier. Conservez une copie JSON pour vos prochaines modifications.</li></ol>{!showForm && <Button variant="outline" onClick={() => openForm("demo")}>Explorer un exemple</Button>}</>}
          {panel === "help" && <><p>Un fichier JSON de la plateforme permet de retrouver les champs du projet. Un PDF peut aussi contenir les données du dossier en pièce jointe.</p><p>Après la lecture du fichier, vérifiez l’aperçu et confirmez le chargement. Pour un PDF ancien sans données intégrées, l’écran de reprise indique les éléments récupérables.</p><p lang="ar" dir="rtl">لاستئناف ملف سابق، اختر ملف PDF أو JSON، ثم راجع المعلومات المسترجعة قبل تأكيد فتح الملف.</p><Button onClick={openFile}>Choisir un PDF ou un JSON</Button></>}
          {panel === "privacy" && <><p>Le brouillon est enregistré dans le stockage de ce navigateur. Exportez une copie JSON avant de changer d’appareil ou d’effacer les données du navigateur.</p><p>La génération locale traite le texte sur l’appareil. Si vous choisissez un fournisseur d’IA en ligne, les informations nécessaires à la rédaction sont transmises à ce fournisseur.</p></>}
          {panel === "new" && <><p>Le nouveau dossier remplacera le brouillon local. Téléchargez une copie pour pouvoir y revenir.</p><Button variant="outline" onClick={keepRawDraft}>Télécharger une copie JSON</Button></>}
          {panel === "recovery" && <><p>Téléchargez une copie du contenu enregistré, puis ouvrez un fichier PDF ou JSON de votre projet.</p><Button variant="outline" onClick={keepRawDraft}>Télécharger le brouillon brut</Button><Button onClick={openFile}>Ouvrir un autre fichier</Button></>}
        </div>
        {panel === "new" && <DialogFooter><Button variant="outline" onClick={() => setPanel(null)}>Garder mon brouillon</Button><Button onClick={replaceDraft}>Remplacer et créer</Button></DialogFooter>}
      </DialogContent>
    </Dialog>
  </div>;
}
