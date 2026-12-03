
import { ChangeEvent, lazy, Suspense, useState, useEffect, useRef } from "react";
import { reviewProject, tnd } from "@/utils/projectReview";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { useIsMobile } from "@/hooks/use-mobile";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { projectSteps as STEPS, readProjectStep, saveProjectStep } from "@/data/projectSteps";
import { CreditWorkspace } from "./CreditWorkspace";
import { BusinessPlanData, ExportFormat, DiplomaItem, ExperienceItem, EquipmentItem, ExistingEquipmentItem, PersonnelItem, RawMaterialItem, ProductItem, ExternalCharges, YearlyResults } from "@/types/businessPlan";
import { demoData } from "@/data/demoData";
import { initialData } from "@/data/initialData";
import { ArrowLeft, ArrowRight, Download, ShieldCheck, Loader2, Plus, Trash2, Save, FolderOpen, CircleHelp, Sparkles, Wand2, X } from "lucide-react";
import { SectionGenerator } from "./SectionGenerator";
import { MonetaryInput } from "./ui/monetary-input";
import { AISettings } from "./AISettings";
import { AuditDialog } from "./AuditDialog";
import { BankingAnalysisDialog } from "./BankingAnalysisDialog";
import { AmortizationCategorySelect } from "./AmortizationCategorySelect";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { calculateInvestment, calculateFinancialPlan, calculateOperatingResults, checkEconomicRatios, calculateCNSS_TNS, getDefaultSMIGForYear, existingEquipmentAnnualAmortization } from "@/utils/financialCalculations";
import { breakEvenText, changeEquipmentPriceMode, equipmentInputsComplete, equipmentLineAmounts, loanInputsComplete, setEquipmentTVARate, setEquipmentUnitPrice } from "@/utils/financialCalculations";
import {
  AMORTIZATION_DECREE,
  durationFromRate,
  effectiveAmortizationDuration,
  effectiveAmortizationRate,
  getAmortizationCategory,
  rateFromDuration,
} from "@/data/amortizationCategories";
import { aiManager, grantAIConsent, revokeAIConsent } from "@/lib/ai/manager";
import { classifyEquipment, classifyEquipmentLocally } from "@/lib/ai/equipmentClassifier";
import { createProjectBackup } from "@/data/projectModel";
import { readProjectDraft, useProjectAutosave } from "@/hooks/useProjectDraft";
import { readDraftRecord } from "@/data/projectDraftStorage";
import type { ImportedProject } from "@/utils/projectImport";
import type { PdfSource } from "@/utils/pdfSource";
import { PdfSourceLink } from "./PdfSourceLink";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, LineChart, Line, AreaChart, Area } from 'recharts';
import { toast } from "sonner";
import { ExpandableTableInput } from "./ui/expandable-table-input";
import { useTheme } from "@/hooks/useTheme";

const chargeLabels: Record<string, string> = {
  rent: "Loyer",
  utilities: "Dépenses d'énergie (Élec, Eau, Gaz)",
  maintenance: "Entretien et réparation",
  insurance: "Primes d'assurances",
  telecom: "Télécom & Internet",
  advertising: "Publicité & Marketing",
  bankFees: "Services Bancaires",
  other: "Autres Charges"
};

/** Ligne d'équipement éditée : nouveau projet ou équipement existant. */
type EquipmentKind = "new" | "existing";

const equipmentInputMessages = {
  "prix-absent": "Renseignez le prix unitaire.",
  "prix-invalide": "Le prix unitaire doit être positif ou nul.",
  "tva-absente": "Renseignez le taux de TVA. Saisissez 0 uniquement si le taux est nul.",
  "tva-invalide": "Le taux de TVA doit être positif ou nul.",
  "quantite-invalide": "Renseignez une quantité strictement positive.",
  "montant-invalide": "Le montant dépasse la capacité de calcul. Vérifiez le prix, le taux ou la quantité.",
};



const ProjectImportDialog = lazy(() => import("./ProjectImportDialog"));

interface BusinessPlanFormProps {
  onExport: (data: BusinessPlanData, format: ExportFormat, auditReport?: string | null) => void | Promise<void>;
  isExporting: ExportFormat | null;
  initialValues?: BusinessPlanData;
  initialAuditReport?: string | null;
  isDemoMode?: boolean;
  onExitDemoMode?: () => void;
  /**
   * Sortie DOUCE du mode demo apres un import. Contrairement a
   * `onExitDemoMode` (remontage complet + formulaire vide), ce rappel ne doit
   * ni remonter le formulaire ni toucher au brouillon : sinon les donnees
   * tout juste importees seraient perdues.
   */
  onImportExitDemo?: () => void;
}

const normalizeLegalStructureUI = (value?: string) => {
  const normalized = (value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[-_]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (normalized === "pp" || normalized.includes("personne physique")) return "PP";
  if (normalized === "auto entrepreneur" || normalized === "autoentrepreneur") return "AUTO_ENTREPRENEUR";
  if (normalized === "suarl") return "SUARL";
  if (normalized === "sarl") return "SARL";
  if (normalized === "sa") return "SA";
  return normalized.toUpperCase();
};

function RatioTooltipLabel({
  label,
  signification,
  formule,
  className = "",
  align = "left"
}: {
  label: string;
  signification: string;
  formule?: string;
  className?: string;
  align?: "left" | "right";
}) {
  return (
    <span className={`inline-flex items-center gap-1 ${className}`}>
      <span>{label}</span>
      <Popover>
        <PopoverTrigger asChild>
          <button type="button" aria-label={`Aide pour ${label}`}
            className="grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground">
            <CircleHelp className="size-4" />
          </button>
        </PopoverTrigger>
        <PopoverContent side="top" align={align === "right" ? "end" : "start"} collisionPadding={8}
          className="w-80 max-w-[calc(100vw-1rem)] space-y-1 text-sm">
          <p><strong>Signification</strong> {signification}</p>
          {formule && <p><strong>Formule</strong> {formule}</p>}
        </PopoverContent>
      </Popover>
    </span>
  );
}

export function BusinessPlanForm({ onExport, isExporting, initialValues, initialAuditReport, isDemoMode = false, onExitDemoMode, onImportExitDemo }: BusinessPlanFormProps) {
  const [currentStep, setCurrentStep] = useState(() => {
    if (initialValues) return 1;
    if (!isDemoMode) {
      try { return readDraftRecord(localStorage)?.step ?? readProjectStep(); } catch { /* Ancien brouillon illisible. */ }
    }
    return readProjectStep(isDemoMode);
  });

  useEffect(() => {
    saveProjectStep(currentStep, isDemoMode);
  }, [currentStep, isDemoMode]);
  const [openedDraft] = useState(() => initialValues || isDemoMode ? undefined : readProjectDraft());
  const [data, setData] = useState<BusinessPlanData>(initialValues ?? (isDemoMode ? demoData : openedDraft?.data ?? initialData));
  const [auditReport, setAuditReport] = useState<string | null>(initialAuditReport ?? openedDraft?.audit ?? null);
  const [importFile, setImportFile] = useState<File | null>(openedDraft?.pending ?? null);
  const [draftBlocked, setDraftBlocked] = useState(Boolean(openedDraft?.pending || openedDraft?.damaged));
  const [capturingFor, setCapturingFor] = useState<ExportFormat | null>(null);

  const [isDemoActive, setIsDemoActive] = useState(isDemoMode);
  const [detectingCategories, setDetectingCategories] = useState<Record<string, boolean>>({});
  const [isBulkDetecting, setIsBulkDetecting] = useState(false);
  // Nombre d'équipements sans catégorie de décret après l'import d'une sauvegarde (JSON/PDF)
  const [importAmortHintCount, setImportAmortHintCount] = useState(0);
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  const { theme } = useTheme();
  const isMobile = useIsMobile();
  const isDarkTheme = theme === "dark";
  // Theme-aware colors for on-screen charts (the off-screen export charts stay light for PDF)
  const chartGridColor = isDarkTheme ? "#334155" : "#E2E8F0";
  const chartTickColor = isDarkTheme ? "#94A3B8" : "#64748b";
  const chartTooltipStyle = isDarkTheme
    ? { background: "hsl(217 32% 17%)", border: "1px solid hsl(215 19% 34%)", borderRadius: "12px", boxShadow: "0 10px 25px rgba(0,0,0,0.4)", padding: "12px" }
    : { borderRadius: "12px", border: "none", boxShadow: "0 10px 25px rgba(0,0,0,0.1)", padding: "12px" };

  // Sync isDemoActive with prop changes (e.g. when parent resets)
  useEffect(() => {
    setIsDemoActive(isDemoMode);
    if (initialValues) {
      setData(initialValues);
    }
  }, [isDemoMode, initialValues]);

  const saveStatus = useProjectAutosave(data, auditReport, currentStep, isDemoActive || draftBlocked, Boolean(initialValues));

  // Clear all narrative/text fields, keeping structured data (numbers, selects, etc.)
  const handleStartMyProject = () => {
    setData(prev => ({
      ...prev,
      // Clear narrative text fields
      projectDescription: "",
      qualifications: "",
      experience: "",
      loanPurpose: "",
      loanJustification: "",
      creditRationale: "",
      workingCapitalJustification: "",
      guaranteesDetails: "",
      investmentBreakdown: "",
      marketStudy: "",
      marketingStrategy: "",
      manufacturingProcess: "",
      productsDescription: "",
      targetAudience: "",
      locationDescription: "",
      salesBreakdown: "",
      purchasingBreakdown: "",
      suppliers: "",
      profitabilityAnalysis: "",
      strengths: "",
      weaknesses: "",
      opportunities: "",
      threats: "",
      conclusion: "",
      editorAdvice: "",
      missionStatement: "",
      executiveSummary: "",
      projectAdvantages: "",
      projectAuthorizations: "",
      btsCreditDetails: "",
      bankCreditDetails: "",
      // Clear personal info
      promoterName: "",
      promoterBirthDate: "",
      promoterBirthPlace: "",
      promoterCin: "",
      promoterCinDate: "",
      promoterAddress: "",
      promoterPhone: "",
      promoterEmail: "",
      promoterFatherFunction: "",
      promoterMotherFunction: "",
      promoterSpouseFunction: "",
      promoterOtherResources: "",
      promoterOtherCharges: "",
      promoterGuarantee: "",
      // Clear project identity
      projectTitle: "",
      projectLocation: "",
      companyName: "",
    }));
    setIsDemoActive(false);
    onExitDemoMode?.();
    setCurrentStep(1);
    toast.success("Champs narratifs effacés. Vous pouvez maintenant saisir vos propres données !");
  };

  const handleExportClick = async (format: ExportFormat) => {
    if (capturingFor || isExporting) return;
    if (format === "pdf-share" || format === "docx") {
      if (!equipmentInputsComplete(data.equipments || [])) {
        toast.error("Complétez les investissements avant de préparer le dossier à remettre.");
        setCurrentStep(6);
        return;
      }
      if (data.importedNumberReview?.some(issue => !issue.reviewed)) {
        toast.error("Vérifiez les montants historiques signalés dans la relecture avant de préparer le dossier à remettre.");
        document.getElementById("imported-number-review")?.focus();
        return;
      }
      if (data.loanAmount <= 30000 && !data.historicalProject) {
        toast.error("Ce modèle de présentation concerne les crédits supérieurs à 30 000 TND. Vous pouvez conserver le dossier en JSON ou en PDF modifiable.");
        return;
      }
      if (!data.creditRationale?.trim()) {
        toast.error("Confirmez le motif du recours au crédit dans cette rubrique avant de préparer le dossier à remettre.");
        document.getElementById("creditRationale")?.focus();
        return;
      }
    }
    setCapturingFor(format);
    try {
      const images: NonNullable<BusinessPlanData["chartImages"]> = {};
      if (format !== "json") {
        try {
          const { default: capture } = await import("html2canvas");
          await document.fonts.ready;
          await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
          for (const [key, id] of [
            ["breakEven", "breakeven"], ["breakEvenEvolution", "evolution"],
            ["profitability", "profitability"], ["cashFlow", "cashflow"],
          ] as const) {
            const node = chartContainerRef.current?.querySelector<HTMLElement>("#chart-" + id);
            if (!node) throw new Error("Graphique indisponible");
            images[key] = (await capture(node, { scale: 1.4, backgroundColor: "#ffffff" })).toDataURL("image/png");
          }
        } catch {
          toast.warning("Certains graphiques sont indisponibles. Les tableaux chiffrés figurent dans le document.");
        }
      }
      await onExport({ ...data, chartImages: images }, format, auditReport);
    } catch {
      toast.error("L’export a échoué. Le bouton Enregistrer le projet permet de conserver une copie JSON.");
    } finally {
      setCapturingFor(null);
    }
  };

  const updateField = <K extends keyof BusinessPlanData>(
    field: K,
    value: BusinessPlanData[K]
  ) => {
    setData(prev => {
      if ((field === "loanAmount" || field === "bankLoan") && typeof value === "number") {
        return { ...prev, bankLoan: value, loanAmount: value };
      }
      if (field === "workingCapital") return { ...prev, [field]: value, workingCapitalConfirmed: false };
      if (field === "cruiseYear") return { ...prev, [field]: value, cruiseYearMode: "manual" };
      return { ...prev, [field]: value };
    });
  };

  const toggleCustomerType = (value: "B2C" | "B2B" | "B2G") => {
    const current = data.customerType || [];
    const next = current.includes(value)
      ? current.filter(v => v !== value)
      : [...current, value];
    updateField("customerType", next);
  };

  const updateYearlyProjection = (displayIndex: number, field: keyof YearlyResults, value: number) => {
    // Quand l'Année 0 est activée, le tableau affiche Year 0 à i=0, Year 1 à i=1, etc.
    // → yearOffset réel = displayIndex - 1 (Year 1 = yearOffset 0, Year 0 = yearOffset -1)
    // La clé -1 est stockée dans manualProjections[-1] et appliquée sur l'objet yearZero
    // dans financialCalculations.ts.
    const yearOffset = data.includeYearZero ? displayIndex - 1 : displayIndex;

    const currentManual = data.manualProjections || {};
    const yearManual = currentManual[yearOffset] || {};

    const updatedManual = {
      ...currentManual,
      [yearOffset]: {
        ...yearManual,
        [field]: value
      }
    };
    updateField('manualProjections', updatedManual);
  };

  const dismissWarning = (id: string) => {
    const dismissed = data.dismissedWarnings || [];
    if (!dismissed.includes(id)) {
      updateField('dismissedWarnings', [...dismissed, id]);
    }
  };

  const exportProject = () => {
    const now = new Date();
    const datePart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const safeProjectName = (data.projectTitle || "SansNom").replace(/[^\w-]+/g, "_");
    const payload = createProjectBackup(data, auditReport);

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = `Projet_${safeProjectName}_${datePart}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(objectUrl);
  };

  const importProject = () => {
    importInputRef.current?.click();
  };

  const applyImportedProject = (project: ImportedProject) => {
    const normalized = project.data;
    setData(normalized);
    setAuditReport(project.auditReport);
    setCurrentStep(1);
    const uncategorized = [...normalized.equipments, ...(normalized.existingEquipments || [])]
      .filter((item) => item.name?.trim() && !item.categoryId).length;
    setImportAmortHintCount(uncategorized);
    setImportFile(null);
    setDraftBlocked(false);
    setIsDemoActive(false);
    onImportExitDemo?.();
    toast.success("Dossier chargé. Vous pouvez le modifier.");
  };

  const handleImportFile = (event: ChangeEvent<HTMLInputElement>) => {
    setImportFile(event.target.files?.[0] ?? null);
    event.target.value = "";
  };

  useEffect(() => {
    if (data.legalStructure === 'Auto entrepreneur' && data.personnelCostMode === 'percentage') {
      updateField('personnelCostMode', 'detailed');
    }
  }, [data.legalStructure, data.personnelCostMode]);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [currentStep]);

  const renderSection = (
    field: keyof BusinessPlanData,
    label: string,
    placeholder: string,
    description?: string,
    context?: string
  ) => (
    <SectionGenerator
      id={field}
      label={label}
      value={data[field] as string}
      onChange={(val) => updateField(field, val)}
      placeholder={placeholder}
      description={description}
      context={context}
      businessPlanData={data}
      isDemoMode={isDemoActive}
    />
  );

  // List Helpers
  const equipmentRowKey = (kind: EquipmentKind, index: number) => `${kind}-${index}`;

  const patchEquipmentRow = (
    kind: EquipmentKind,
    index: number,
    patch: Partial<EquipmentItem & ExistingEquipmentItem>
  ) => {
    if (kind === "new") {
      const n = [...(data.equipments || [])];
      if (!n[index]) return;
      n[index] = { ...n[index], ...patch };
      updateField("equipments", n);
    } else {
      const n = [...(data.existingEquipments || [])];
      if (!n[index]) return;
      n[index] = { ...n[index], ...patch };
      updateField("existingEquipments", n);
    }
  };

  /** Applique une catégorie du décret (taux + durée), ou repasse en personnalisé. */
  const applyEquipmentCategory = (
    kind: EquipmentKind,
    index: number,
    categoryId: string | undefined
  ) => {
    const category = getAmortizationCategory(categoryId);
    patchEquipmentRow(
      kind,
      index,
      category
        ? {
            categoryId: category.id,
            amortizationRate: category.rate,
            duration: durationFromRate(category.rate),
            amortizationSource: "manual",
          }
        : {
            categoryId: undefined,
            amortizationRate: undefined,
            amortizationSource: "manual",
          }
    );
  };

  const setEquipmentRate = (kind: EquipmentKind, index: number, rate: number) => {
    const safeRate = Number.isFinite(rate) ? Math.max(0, rate) : 0;
    patchEquipmentRow(kind, index, {
      amortizationRate: safeRate,
      duration: safeRate > 0 ? durationFromRate(safeRate) : 0,
      amortizationSource: "manual",
    });
  };

  const setEquipmentDuration = (
    kind: EquipmentKind,
    index: number,
    duration: number
  ) => {
    const safeDuration = Number.isFinite(duration) ? Math.max(0, duration) : 0;
    patchEquipmentRow(kind, index, {
      duration: safeDuration,
      amortizationRate: rateFromDuration(safeDuration),
      amortizationSource: "manual",
    });
  };

  /** Lance la classification (IA si disponible, sinon heuristique locale). */
  const runCategoryDetection = async (
    kind: EquipmentKind,
    index: number,
    name: string
  ): Promise<boolean> => {
    const key = equipmentRowKey(kind, index);
    const rows: Array<EquipmentItem | ExistingEquipmentItem> =
      kind === "new" ? data.equipments || [] : data.existingEquipments || [];
    const current = rows[index];
    // Une catégorie choisie ou corrigée par l'utilisateur n'est jamais écrasée ;
    // une catégorie proposée automatiquement peut être recalculée si le libellé
    // change.
    const currentIsAuto =
      current?.amortizationSource === "ai" || current?.amortizationSource === "heuristic";
    if (!current || !name.trim() || (current.categoryId && !currentIsAuto)) return false;

    setDetectingCategories((prev) => ({ ...prev, [key]: true }));
    try {
      const provider = aiManager.getProviderId();
      const local = classifyEquipmentLocally(name);
      let result = local;
      if (!local) {
        const online = provider !== "local";
        const permitted = !online || window.confirm(
          `Envoyer la désignation « ${name} » à ${aiManager.getActiveProvider().name} pour proposer une catégorie ?`
        );
        if (!permitted) return false;
        grantAIConsent(provider, "equipment");
        try { result = await classifyEquipment(name); }
        finally { revokeAIConsent(provider, "equipment"); }
      }
      if (!result) return false;
      const category = getAmortizationCategory(result.categoryId);
      if (!category || !window.confirm(
        `Appliquer à « ${name} » la catégorie « ${category.label} » au taux annuel de ${category.rate} % ?`
      )) return false;

      setData((prev) => {
        if (kind === "new") {
          const list = [...(prev.equipments || [])];
          const row = list[index];
          // Le libellé a pu changer pendant la requête : on ne classe que si
          // la ligne correspond toujours au nom analysé.
          const rowIsAuto =
            row?.amortizationSource === "ai" || row?.amortizationSource === "heuristic";
          if (!row || row.name.trim() !== name.trim() || (row.categoryId && !rowIsAuto)) return prev;
          list[index] = {
            ...row,
            categoryId: category.id,
            amortizationRate: category.rate,
            duration: durationFromRate(category.rate),
            amortizationSource: result.source,
          };
          return { ...prev, equipments: list };
        }

        const list = [...(prev.existingEquipments || [])];
        const row = list[index];
        const rowIsAuto =
          row?.amortizationSource === "ai" || row?.amortizationSource === "heuristic";
        if (!row || row.name.trim() !== name.trim() || (row.categoryId && !rowIsAuto)) return prev;
        list[index] = {
          ...row,
          categoryId: category.id,
          amortizationRate: category.rate,
          duration: durationFromRate(category.rate),
          amortizationSource: result.source,
        };
        return { ...prev, existingEquipments: list };
      });
      return true;
    } catch (error) {
      console.warn("[Classification équipement] Échec :", error);
      return false;
    } finally {
      setDetectingCategories((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  /**
   * Détection automatique en masse des catégories du décret (taux + durée)
   * pour tous les équipements éligibles d'une table (ou des deux).
   * Éligibilité : libellé renseigné ET (aucune catégorie OU catégorie déjà
   * proposée automatiquement). Une catégorie choisie/importée manuellement
   * n'est jamais écrasée.
   */
  const detectAllEquipmentCategories = async (kind?: EquipmentKind) => {
    const targets: Array<{ kind: EquipmentKind; index: number; name: string }> = [];
    if (!kind || kind === "new") {
      (data.equipments || []).forEach((item, index) => {
        const isAuto =
          item.amortizationSource === "ai" || item.amortizationSource === "heuristic";
        if (item.name?.trim() && (!item.categoryId || isAuto)) {
          targets.push({ kind: "new", index, name: item.name });
        }
      });
    }
    if (!kind || kind === "existing") {
      (data.existingEquipments || []).forEach((item, index) => {
        const isAuto =
          item.amortizationSource === "ai" || item.amortizationSource === "heuristic";
        if (item.name?.trim() && (!item.categoryId || isAuto)) {
          targets.push({ kind: "existing", index, name: item.name });
        }
      });
    }

    if (targets.length === 0) {
      toast.info("Aucun équipement à classer : toutes les lignes ont déjà une catégorie.");
      return;
    }

    setIsBulkDetecting(true);
    let detected = 0;
    try {
      for (const target of targets) {
        const ok = await runCategoryDetection(target.kind, target.index, target.name);
        if (ok) detected += 1;
      }
      toast.success(
        `${detected}/${targets.length} catégorie(s) validée(s) selon le Décret 2008-492.`
      );
    } finally {
      setIsBulkDetecting(false);
      setImportAmortHintCount(0);
    }
  };

  /** Petit badge indiquant qu'une catégorie a été proposée automatiquement. */
  const renderCategoryBadge = (
    item: EquipmentItem | ExistingEquipmentItem,
    kind: EquipmentKind,
    index: number
  ) => {
    if (detectingCategories[equipmentRowKey(kind, index)]) {
      return (
        <span title="Détection de la catégorie en cours…">
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-primary" />
        </span>
      );
    }
    if (item.amortizationSource !== "ai" && item.amortizationSource !== "heuristic") {
      return null;
    }
    return (
      <span
        title={
          item.amortizationSource === "ai"
            ? "Catégorie proposée par l'IA — modifiable dans la liste"
            : "Catégorie proposée automatiquement — modifiable dans la liste"
        }
      >
        <Sparkles
          className={`h-3.5 w-3.5 shrink-0 ${
            item.amortizationSource === "ai" ? "text-violet-500" : "text-muted-foreground"
          }`}
        />
      </span>
    );
  };

  const addExistingEquipment = () => setData(prev => ({
    ...prev,
    existingEquipments: [
      ...(prev.existingEquipments || []),
      { name: "", purchasePrice: 0, acquisitionYear: new Date().getFullYear() - 1, duration: 5 }
    ]
  }));
  const updateExistingEquipment = (index: number, f: keyof ExistingEquipmentItem, v: string | number) => {
    const n = [...(data.existingEquipments || [])];
    n[index] = { ...n[index], [f]: v };
    updateField('existingEquipments', n);
  };
  const removeExistingEquipment = (index: number) => {
    const n = [...(data.existingEquipments || [])];
    n.splice(index, 1);
    updateField('existingEquipments', n);
  };

  const addEquipment = () => setData(prev => ({ ...prev, equipments: [...(prev.equipments || []), { name: "", priceUnitHT: null, quantity: 1, tvaRate: 19, duration: 5 }] }));
  const updateEquipment = (index: number, update: (item: EquipmentItem) => EquipmentItem) =>
    setData(prev => ({ ...prev, equipments: (prev.equipments || []).map((item, i) => i === index ? update(item) : item) }));
  const removeEquipment = (index: number) =>
    setData(prev => ({ ...prev, equipments: (prev.equipments || []).filter((_, i) => i !== index) }));

  const addScientificDiploma = () => setData(prev => ({ ...prev, scientificDiplomas: [...prev.scientificDiplomas, { diplomaName: "", institution: "", yearObtained: "" }] }));
  const removeScientificDiploma = (index: number) => setData(prev => ({ ...prev, scientificDiplomas: prev.scientificDiplomas.filter((_, i) => i !== index) }));
  const updateScientificDiploma = (index: number, f: string, v: string) => { const n = [...data.scientificDiplomas]; n[index] = { ...n[index], [f]: v }; updateField('scientificDiplomas', n); };

  const addProfessionalDiploma = () => setData(prev => ({ ...prev, professionalDiplomas: [...prev.professionalDiplomas, { diplomaName: "", institution: "", yearObtained: "" }] }));
  const removeProfessionalDiploma = (index: number) => setData(prev => ({ ...prev, professionalDiplomas: prev.professionalDiplomas.filter((_, i) => i !== index) }));
  const updateProfessionalDiploma = (index: number, f: string, v: string) => { const n = [...data.professionalDiplomas]; n[index] = { ...n[index], [f]: v }; updateField('professionalDiplomas', n); };

  const toggleTraining = (t: string) => { const c = data.trainings || []; updateField('trainings', c.includes(t) ? c.filter(x => x !== t) : [...c, t]); };
  const addOtherTraining = () => setData(prev => ({ ...prev, otherTrainings: [...(prev.otherTrainings || []), ""] })); // Fixed array
  const removeOtherTraining = (index: number) => setData(prev => ({ ...prev, otherTrainings: (prev.otherTrainings || []).filter((_, i) => i !== index) }));
  const updateOtherTraining = (index: number, v: string) => { const n = [...(data.otherTrainings || [])]; n[index] = v; updateField('otherTrainings', n); };

  const addExperienceItem = () => setData(prev => ({ ...prev, experienceItems: [...prev.experienceItems, { position: "", institution: "", duration: "" }] }));
  const removeExperienceItem = (index: number) => setData(prev => ({ ...prev, experienceItems: prev.experienceItems.filter((_, i) => i !== index) }));
  const updateExperienceItem = (index: number, f: string, v: string) => { const n = [...data.experienceItems]; n[index] = { ...n[index], [f]: v }; updateField('experienceItems', n); };

  // Section 8 helpers
  const addRawMaterial = () => setData(prev => ({ ...prev, rawMaterials: [...(prev.rawMaterials || []), { name: "", costUnit: 0, quantityAnnual: 0 }] }));
  const updateRawMaterial = (index: number, f: keyof RawMaterialItem, v: string | number) => { const n = [...(data.rawMaterials || [])]; n[index] = { ...n[index], [f]: v }; updateField('rawMaterials', n); };
  const removeRawMaterial = (index: number) => { const n = [...(data.rawMaterials || [])]; n.splice(index, 1); updateField('rawMaterials', n); };

  const addPersonnel = () =>
    setData(prev => ({
      ...prev,
      personnel: [
        ...(prev.personnel || []),
        { position: "", salaryBrut: 0, count: 1, monthsWorked: 12, startYear: prev.legalStructure === 'Auto entrepreneur' ? 8 : 1 }
      ]
    }));
  const updatePersonnel = (index: number, f: keyof PersonnelItem, v: string | number) => {
    const n = [...(data.personnel || [])];
    const nextValue = f === 'startYear'
      ? (data.legalStructure === 'Auto entrepreneur' ? Math.max(8, Number(v)) : Number(v))
      : v;
    n[index] = { ...n[index], [f]: nextValue };
    updateField('personnel', n);
  };
  const removePersonnel = (index: number) => { const n = [...(data.personnel || [])]; n.splice(index, 1); updateField('personnel', n); };

  const addProduct = () => setData(prev => ({ ...prev, products: [...(prev.products || []), { name: "", priceUnit: 0, quantityAnnual: 0 }] }));
  const updateProduct = (index: number, f: keyof ProductItem, v: string | number) => { const n = [...(data.products || [])]; n[index] = { ...n[index], [f]: v }; updateField('products', n); };
  const removeProduct = (index: number) => { const n = [...(data.products || [])]; n.splice(index, 1); updateField('products', n); };

  const nextStep = () => {
    if (currentStep < STEPS.length) {
      setCurrentStep(currentStep + 1);
    }
  };
  const prevStep = () => { if (currentStep > 1) setCurrentStep(currentStep - 1); };

  const handleStepClick = (stepId: number) => {
    setCurrentStep(stepId);
  };

  const renderStep = () => {
    const formatCurrency = (n: number | null) => n !== null && Number.isFinite(n)
      ? new Intl.NumberFormat('fr-TN', { style: 'currency', currency: 'TND' }).format(n)
      : "Non calculable";
    switch (currentStep) {
      case 1: // Promoter
        return (
          <div className="space-y-6">
            <h3 className="font-semibold text-lg border-b pb-2">Informations Personnelles</h3>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="promoterName">Nom Prénom / Raison Sociale</Label>
                <Input id="promoterName" value={data.promoterName} onChange={(e) => updateField("promoterName", e.target.value)} />
              </div>
              <div className="space-y-2 grid grid-cols-2 gap-2">
                <div><Label>Date de naissance</Label><Input type="date" value={data.promoterBirthDate} onChange={(e) => updateField("promoterBirthDate", e.target.value)} /></div>
                <div><Label>Lieu de naissance</Label><Input value={data.promoterBirthPlace} onChange={(e) => updateField("promoterBirthPlace", e.target.value)} /></div>
              </div>
              <div className="space-y-2 grid grid-cols-2 gap-2">
                <div><Label>N° CIN</Label><Input value={data.promoterCin} onChange={(e) => updateField("promoterCin", e.target.value)} /></div>
                <div><Label>Date de livraison</Label><Input type="date" value={data.promoterCinDate} onChange={(e) => updateField("promoterCinDate", e.target.value)} /></div>
              </div>
              <div className="space-y-2"><Label>Adresse Personnelle</Label><Input value={data.promoterAddress} onChange={(e) => updateField("promoterAddress", e.target.value)} /></div>
              <div className="space-y-2"><Label>Téléphone</Label><Input value={data.promoterPhone} onChange={(e) => updateField("promoterPhone", e.target.value)} /></div>
              <div className="space-y-2"><Label>Email</Label><Input type="email" value={data.promoterEmail || ""} onChange={(e) => updateField("promoterEmail", e.target.value)} /></div>
            </div>

            <h3 className="font-semibold text-lg border-b pb-2 pt-4">Situation & Instruction</h3>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label>Niveau d'instruction</Label>
                <Select value={data.promoterEducationLevel} onValueChange={(v) => updateField("promoterEducationLevel", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="universitaire">Universitaire</SelectItem>
                    <SelectItem value="formation_professionnelle">Formation Professionnelle</SelectItem>
                    <SelectItem value="secondaire">Secondaire</SelectItem>
                    <SelectItem value="primaire">Primaire</SelectItem>
                    <SelectItem value="autres">Autres</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2 grid grid-cols-2 gap-2">
                <div><Label>Diplôme</Label><Input value={data.promoterDiploma} onChange={(e) => updateField("promoterDiploma", e.target.value)} /></div>
                <div><Label>Année</Label><Input value={data.promoterDiplomaYear} onChange={(e) => updateField("promoterDiplomaYear", e.target.value)} /></div>
              </div>
              <div className="space-y-2">
                <Label>Situation Familiale</Label>
                <Select value={data.promoterMaritalStatus} onValueChange={(v) => updateField("promoterMaritalStatus", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="celibataire">Célibataire</SelectItem><SelectItem value="marie">Marié(e)</SelectItem><SelectItem value="veuf">Veuf(ve)</SelectItem><SelectItem value="divorce">Divorcé(e)</SelectItem></SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Service Militaire</Label>
                <Select value={data.promoterMilitaryService} onValueChange={(v) => updateField("promoterMilitaryService", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="accompli">Accompli</SelectItem><SelectItem value="non_accompli">Non Accompli</SelectItem><SelectItem value="non_obligatoire">Non Obligatoire</SelectItem></SelectContent>
                </Select>
              </div>
            </div>

            <h3 className="font-semibold text-lg border-b pb-2 pt-4">Informations Financières</h3>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label>Logement</Label>
                <Select value={data.promoterHousingStatus} onValueChange={(v) => updateField("promoterHousingStatus", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="propriete">Propriété</SelectItem><SelectItem value="location">Location</SelectItem><SelectItem value="famille">Famille</SelectItem></SelectContent>
                </Select>
              </div>
            </div>
          </div>
        );

      case 2: // Qualifications
        return (
          <div className="space-y-6">
            <div className="space-y-4 border p-4 rounded-md">
              <div className="flex items-center space-x-2">
                <Switch checked={data.hasScientificQualifications} onCheckedChange={(c) => updateField("hasScientificQualifications", c)} />
                <Label className="font-semibold text-base">Qualifications Scientifiques</Label>
              </div>
              {data.hasScientificQualifications && (
                <div className="space-y-3">
                  {data.scientificDiplomas.map((diploma, index) => (
                    <div key={index} className="flex gap-2 items-end">
                      <div className="grid grid-cols-3 gap-2 flex-1">
                        <div><Label className="text-xs">Diplôme</Label><Input value={diploma.diplomaName} onChange={(e) => updateScientificDiploma(index, 'diplomaName', e.target.value)} /></div>
                        <div><Label className="text-xs">Organisme</Label><Input value={diploma.institution} onChange={(e) => updateScientificDiploma(index, 'institution', e.target.value)} /></div>
                        <div><Label className="text-xs">Année</Label><Input value={diploma.yearObtained} onChange={(e) => updateScientificDiploma(index, 'yearObtained', e.target.value)} /></div>
                      </div>
                      <Button aria-label="Supprimer ce diplôme" variant="dangerGhost" size="icon" onClick={() => removeScientificDiploma(index)}><Trash2 className="h-4 w-4" /></Button>
                    </div>
                  ))}
                  <Button variant="outline" size="sm" onClick={addScientificDiploma}><Plus className="h-4 w-4 mr-2" /> Ajouter</Button>
                </div>
              )}
            </div>

            <div className="space-y-4 border p-4 rounded-md">
              <div className="flex items-center space-x-2">
                <Switch checked={data.hasProfessionalQualifications} onCheckedChange={(c) => updateField("hasProfessionalQualifications", c)} />
                <Label className="font-semibold text-base">Qualifications Professionnelles</Label>
              </div>
              {data.hasProfessionalQualifications && (
                <div className="space-y-3">
                  {data.professionalDiplomas.map((diploma, index) => (
                    <div key={index} className="flex gap-2 items-end">
                      <div className="grid grid-cols-3 gap-2 flex-1">
                        <div><Label className="text-xs">Diplôme</Label><Input value={diploma.diplomaName} onChange={(e) => updateProfessionalDiploma(index, 'diplomaName', e.target.value)} /></div>
                        <div><Label className="text-xs">Organisme</Label><Input value={diploma.institution} onChange={(e) => updateProfessionalDiploma(index, 'institution', e.target.value)} /></div>
                        <div><Label className="text-xs">Année</Label><Input value={diploma.yearObtained} onChange={(e) => updateProfessionalDiploma(index, 'yearObtained', e.target.value)} /></div>
                      </div>
                      <Button aria-label="Supprimer ce diplôme" variant="dangerGhost" size="icon" onClick={() => removeProfessionalDiploma(index)}><Trash2 className="h-4 w-4" /></Button>
                    </div>
                  ))}
                  <Button variant="outline" size="sm" onClick={addProfessionalDiploma}><Plus className="h-4 w-4 mr-2" /> Ajouter</Button>
                </div>
              )}
            </div>

            <div className="space-y-4 border p-4 rounded-md">
              <Label className="font-semibold text-base">Formations Complémentaires</Label>
              <div className="flex flex-wrap gap-4">
                {["CEFE", "CREE", "GERME", "MORAINE"].map((t) => (
                  <div key={t} className="flex items-center space-x-2"><Checkbox checked={data.trainings?.includes(t)} onCheckedChange={() => toggleTraining(t)} /><Label>{t}</Label></div>
                ))}
                <div className="w-full pt-2">
                  <Label className="text-sm font-medium mb-2 block">Autres :</Label>
                  <div className="space-y-2">
                    {(data.otherTrainings || []).map((other, index) => (
                      <div key={index} className="flex gap-2 items-center">
                        <Input value={other} onChange={(e) => updateOtherTraining(index, e.target.value)} className="max-w-md" />
                        <Button aria-label="Supprimer cette formation" variant="dangerGhost" size="icon" onClick={() => removeOtherTraining(index)}><Trash2 className="h-4 w-4" /></Button>
                      </div>
                    ))}
                    <Button variant="outline" size="sm" onClick={addOtherTraining}><Plus className="h-4 w-4 mr-2" /> Ajouter Autre</Button>
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-4 border p-4 rounded-md">
              <div className="flex items-center space-x-2">
                <Switch checked={data.hasExperience} onCheckedChange={(c) => updateField("hasExperience", c)} />
                <Label className="font-semibold text-base">Expérience Professionnelle {data.hasExperience ? "" : "(Non)"}</Label>
              </div>
              {data.hasExperience && (
                <div className="space-y-4">
                  <div className="w-1/3"><Label>Années d'expérience</Label><Input type="number" value={data.experienceYears} onChange={(e) => updateField('experienceYears', Number(e.target.value))} /></div>
                  <div className="space-y-3">
                    {data.experienceItems.map((item, index) => (
                      <div key={index} className="flex gap-2 items-end p-2 bg-secondary/10 rounded-md">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 flex-1">
                          <div><Label className="text-xs">Poste</Label><Input value={item.position} onChange={(e) => updateExperienceItem(index, 'position', e.target.value)} /></div>
                          <div><Label className="text-xs">Organisme</Label><Input value={item.institution} onChange={(e) => updateExperienceItem(index, 'institution', e.target.value)} /></div>
                          <div className="flex gap-2">
                            <div className="flex-1"><Label className="text-xs">Durée</Label><Input value={item.duration} onChange={(e) => updateExperienceItem(index, 'duration', e.target.value)} /></div>
                            <div className="flex-1"><Label className="text-xs">Année</Label><Input value={item.startDate} onChange={(e) => updateExperienceItem(index, 'startDate', e.target.value)} /></div>
                          </div>
                        </div>
                        <Button aria-label="Supprimer cette expérience" variant="dangerGhost" size="icon" onClick={() => removeExperienceItem(index)}><Trash2 className="h-4 w-4" /></Button>
                      </div>
                    ))}
                    <Button variant="outline" size="sm" onClick={addExperienceItem}><Plus className="h-4 w-4 mr-2" /> Ajouter Expérience</Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        );

      case 3: // Projet
        return (
          <div className="space-y-6">
            <h3 className="font-semibold text-lg border-b pb-2">Activité & Projet</h3>
            <div className="space-y-4">
              <div className="space-y-2"><Label>Titre du Projet</Label><Input value={data.projectTitle} onChange={(e) => updateField("projectTitle", e.target.value)} /></div>
              {renderSection("projectDescription", "Description de l'Activité", "En quoi consiste votre projet ?")}
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label>Secteur du projet (obligatoire)</Label>
                <Select value={data.projectSector || ""} onValueChange={(v) => updateField("projectSector", v as BusinessPlanData["projectSector"])}>
                  <SelectTrigger><SelectValue placeholder="Choisir..." /></SelectTrigger>
                  <SelectContent>
                    {["Commerce", "Industrie", "Services", "Agriculture", "Artisanat", "Freelance", "Startup"].map(v => (
                      <SelectItem key={v} value={v}>{v}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Type d’activité (obligatoire)</Label>
                <Select value={data.activityType || ""} onValueChange={(v) => updateField("activityType", v as BusinessPlanData["activityType"])}>
                  <SelectTrigger><SelectValue placeholder="Choisir..." /></SelectTrigger>
                  <SelectContent>
                    {["Vente de produits", "Prestation de service", "Activité digitale", "Production"].map(v => (
                      <SelectItem key={v} value={v}>{v}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Modèle de revenus (obligatoire)</Label>
                <Select value={data.revenueModel || ""} onValueChange={(v) => updateField("revenueModel", v as BusinessPlanData["revenueModel"])}>
                  <SelectTrigger><SelectValue placeholder="Choisir..." /></SelectTrigger>
                  <SelectContent>
                    {["Vente ponctuelle", "Abonnement", "Commission", "Mixte"].map(v => (
                      <SelectItem key={v} value={v}>{v}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Canal de vente (obligatoire)</Label>
                <Select value={data.salesChannel || ""} onValueChange={(v) => updateField("salesChannel", v as BusinessPlanData["salesChannel"])}>
                  <SelectTrigger><SelectValue placeholder="Choisir..." /></SelectTrigger>
                  <SelectContent>
                    {["Physique", "En ligne", "Hybride"].map(v => (
                      <SelectItem key={v} value={v}>{v}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Type de client (obligatoire)</Label>
                <div className="grid grid-cols-3 gap-2">
                  {(["B2C", "B2B", "B2G"] as const).map(v => (
                    <label key={v} className="flex items-center gap-2 border rounded px-3 py-2 text-sm">
                      <Checkbox
                        checked={(data.customerType || []).includes(v)}
                        onCheckedChange={() => toggleCustomerType(v)}
                      />
                      <span>{v}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>

            {(!data.projectSector || !data.activityType || !data.revenueModel || !data.salesChannel || !(data.customerType && data.customerType.length > 0)) && (
              <div className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded px-3 py-2 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30">
                Les champs secteur / activité / revenus / canal / client sont requis pour une analyse déterministe complète.
              </div>
            )}
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2"><Label>Nature</Label><Select value={data.projectNature} onValueChange={(v) => updateField("projectNature", v)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="creation">Création</SelectItem><SelectItem value="extension">Extension</SelectItem></SelectContent></Select></div>
              <div className="space-y-2"><Label>Forme Juridique</Label><Select value={data.legalStructure} onValueChange={(v) => updateField("legalStructure", v)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="PP">PP</SelectItem><SelectItem value="SUARL">SUARL</SelectItem><SelectItem value="SARL">SARL</SelectItem><SelectItem value="SA">SA</SelectItem><SelectItem value="Auto entrepreneur">Auto entrepreneur</SelectItem></SelectContent></Select></div>
              <div className="space-y-2"><Label>Lieu</Label><Input value={data.projectLocation} onChange={(e) => updateField("projectLocation", e.target.value)} /></div>
              <div className="space-y-2"><Label>Superficie (m²)</Label><MonetaryInput value={data.projectAreaSize} onChange={(v) => updateField("projectAreaSize", v)} monetary={false} /></div>
              <div className="space-y-2"><Label>Coût Investissement Global</Label><MonetaryInput value={data.investmentCost} onChange={(v) => updateField("investmentCost", v)} /></div>
            </div>
            <div className="space-y-4 p-4 border rounded-md">
              <div className="flex items-center space-x-2 mb-2"><Switch checked={data.hasProjectAdvantages} onCheckedChange={(c) => updateField("hasProjectAdvantages", c)} /><Label>Avantages Code Investissement {data.hasProjectAdvantages ? "(Oui)" : "(Non)"}</Label></div>
              {data.hasProjectAdvantages && (<div className="space-y-2"><Label>Si Oui, lesquels :</Label><Textarea value={data.projectAdvantages || ""} onChange={(e) => updateField("projectAdvantages", e.target.value)} /></div>)}
            </div>
            <div className="space-y-4 p-4 border rounded-md">
              <div className="flex items-center space-x-2 mb-2"><Switch checked={data.hasProjectAuthorizations} onCheckedChange={(c) => updateField("hasProjectAuthorizations", c)} /><Label>Autorisations / Cahier des charges {data.hasProjectAuthorizations ? "(Oui)" : "(Non)"}</Label></div>
              {data.hasProjectAuthorizations && (<div className="space-y-2"><Label>Si Oui, nature :</Label><Textarea value={data.projectAuthorizations || ""} onChange={(e) => updateField("projectAuthorizations", e.target.value)} /></div>)}
            </div>
            <div className="space-y-4 p-4 border rounded-md">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2"><Label>Mode d'exploitation</Label><Select value={data.projectExploitationMode} onValueChange={(v) => updateField("projectExploitationMode", v)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="propriete">Propriété</SelectItem><SelectItem value="location">Location</SelectItem></SelectContent></Select></div>
                {data.projectExploitationMode === 'location' && (<div className="space-y-2"><Label>Loyer Mensuel</Label><MonetaryInput value={data.projectRentCost} onChange={(v) => updateField("projectRentCost", v)} /></div>)}
              </div>
            </div>
          </div>
        );

      case 4: // Credit
        return (
          <CreditWorkspace data={data} updateField={updateField}
            purpose={renderSection("loanPurpose", "Objet du crédit", "Indiquez les dépenses que le prêt doit financer.", "Quelles dépenses seront financées par ce prêt ?")}
            justification={renderSection("workingCapitalJustification", "Justification du fonds de roulement", "Décrivez les achats à avancer et les délais de paiement.", "Pourquoi votre activité a-t-elle besoin de ce fonds au démarrage ?")}
          />
        );

      case 5:
        return <div className="space-y-4">
          {([
            ["Crédit BTS en cours", "hasBtsCredit", "riskBtsAnswered", "btsCreditDetails"],
            ["Autre crédit bancaire en cours", "hasBankCredit", "riskBankAnswered", "bankCreditDetails"],
            ["Garanties réelles prévues", "hasGuarantees", "guaranteesAnswered", "guaranteesDetails"],
          ] as const).map(([label, key, answered, details]) => <div key={key} className="space-y-3 rounded-lg border p-4">
            <label className="block font-medium" htmlFor={key}>{label}</label>
            <select id={key} className="h-10 rounded border bg-background px-3" value={data[key] ? "oui" : data[answered] ? "non" : ""}
              onChange={event => { const answer = event.target.value; setData(prev => ({ ...prev, [answered]: answer !== "", [key]: answer === "oui" })); }}>
              <option value="">À confirmer</option><option value="oui">Oui</option><option value="non">Non</option>
            </select>
            {data[key] && <label className="block text-sm">Précisions<Textarea className="mt-1" value={data[details] || ""} onChange={event => updateField(details, event.target.value)} /></label>}
          </div>)}
        </div>;

      case 6: { // Investissement (New Logic)
        const financialPlan = calculateFinancialPlan(data);
        const investmentResults = calculateInvestment(data.equipments || []);
        const investmentComplete = equipmentInputsComplete(data.equipments || []);
        const currentYear = data.referenceYear ?? new Date().getFullYear();

        return (
          <div className="space-y-8">

            {/* ── Bandeau après import d'une sauvegarde : détection des taux ── */}
            {importAmortHintCount > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                <span>
                  💾 <strong>{importAmortHintCount}</strong> équipement(s) importé(s) sans catégorie
                  d'amortissement. Vérifiez les catégories proposées avant d’appliquer les taux du Décret 2008-492.
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-amber-400 text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:text-amber-200 dark:hover:bg-amber-900/40"
                    onClick={() => void detectAllEquipmentCategories()}
                    disabled={isBulkDetecting}
                  >
                    {isBulkDetecting ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <Wand2 className="mr-2 h-4 w-4" />
                    )}
                    Détecter les taux
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8 text-amber-800 dark:text-amber-300"
                    onClick={() => setImportAmortHintCount(0)}
                    title="Masquer ce message"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}

            {/* ── Équipements existants (extension uniquement) ── */}
            {data.projectNature === 'extension' && (
              <Card className="border-amber-200 bg-amber-50/40 dark:bg-amber-950/20 dark:border-amber-800">
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <CardTitle className="text-base flex items-center gap-2 text-amber-800 dark:text-amber-300">
                        <span>🏭</span> Équipements Existants
                      </CardTitle>
                      <CardDescription className="text-amber-700 dark:text-amber-400 text-xs">
                        Équipements déjà en possession de l'entreprise. Leur amortissement résiduel sera automatiquement intégré dans les calculs de rentabilité.
                      </CardDescription>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void detectAllEquipmentCategories('existing')}
                      disabled={isBulkDetecting}
                      title="Détecter automatiquement la catégorie et le taux de chaque équipement existant"
                    >
                      {isBulkDetecting ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <Wand2 className="mr-2 h-4 w-4" />
                      )}
                      Détecter les taux
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="min-w-0">
                    <Table role="table" aria-label="Équipements existants" className="bpg-mobile-lines w-full min-w-[1100px] text-xs">
                      <TableHeader>
                        <TableRow className="bg-amber-100/60 dark:bg-amber-900/40">
                          <TableHead className="w-[220px]">Désignation</TableHead>
                          <TableHead className="w-[260px]">Catégorie (Décret 2008-492)</TableHead>
                          <TableHead className="w-[90px]">Taux (%)</TableHead>
                          <TableHead className="w-[100px]">Durée amort. (ans)</TableHead>
                          <TableHead>Prix d'achat HT</TableHead>
                          <TableHead>Année d'acquisition</TableHead>
                          <TableHead className="text-amber-700 dark:text-amber-400">Années restantes / Annuité</TableHead>
                          <TableHead></TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {(data.existingEquipments || []).length === 0 && (
                          <TableRow>
                            <TableCell colSpan={8} className="text-center text-muted-foreground italic py-4">
                              Aucun équipement existant. Cliquez sur « Ajouter » pour en saisir.
                            </TableCell>
                          </TableRow>
                        )}
                        {(data.existingEquipments || []).map((item, index) => {
                          const yearsElapsed = currentYear - item.acquisitionYear;
                          const duration = effectiveAmortizationDuration(item);
                          const rate = effectiveAmortizationRate(item);
                          const category = getAmortizationCategory(item.categoryId);
                          const remainingYears = Math.max(0, duration - yearsElapsed);
                          const annualAmort = existingEquipmentAnnualAmortization(item);
                          const isFullyAmortized = remainingYears === 0;
                          const rateExceedsDecree = !!category && rate > category.rate + 0.005;
                          return (
                            <TableRow key={index} className={`${isFullyAmortized ? 'opacity-50' : ''} hover:bg-muted/50 dark:hover:bg-muted/800/40 transition-colors duration-150`}>
                              <TableCell data-label="Désignation">
                                <Input
                                  value={item.name}
                                  onChange={(e) => updateExistingEquipment(index, 'name', e.target.value)}
                                  placeholder="Ex: Machine de production"
                                />
                              </TableCell>
                              <TableCell data-label="Catégorie">
                                <div className="flex items-center gap-1">
                                  <AmortizationCategorySelect
                                    value={item.categoryId}
                                    onChange={(categoryId) => applyEquipmentCategory('existing', index, categoryId)}
                                    className="h-8 w-[230px] text-xs"
                                  />
                                  {renderCategoryBadge(item, 'existing', index)}
                                </div>
                              </TableCell>
                              <TableCell data-label="Taux (%)">
                                <div className="flex flex-col items-end gap-0.5">
                                  <MonetaryInput
                                    value={Number(rate.toFixed(2))}
                                    onChange={(v) => setEquipmentRate('existing', index, v)}
                                    decimals={2}
                                    className="h-8 w-20"
                                  />
                                  {rateExceedsDecree && (
                                    <span
                                      className="text-[9px] font-medium text-destructive"
                                      title={`Taux maximum du décret pour la catégorie ${category.id} : ${category.rate} %`}
                                    >
                                      max {category.rate} %
                                    </span>
                                  )}
                                </div>
                              </TableCell>
                              <TableCell data-label="Durée (ans)">
                                <MonetaryInput
                                  value={Number(duration.toFixed(2))}
                                  onChange={(v) => setEquipmentDuration('existing', index, v)}
                                  decimals={2}
                                  className="h-8 w-20"
                                />
                              </TableCell>
                              <TableCell data-label="Prix HT (TND)">
                                <MonetaryInput
                                  value={item.purchasePrice}
                                   className="w-[150px]"
                                  onChange={(v) => updateExistingEquipment(index, 'purchasePrice', v)}
                                />
                              </TableCell>
                              <TableCell data-label="Année d’acquisition">
                                <MonetaryInput
                                  value={item.acquisitionYear}
                                  onChange={(v) => updateExistingEquipment(index, 'acquisitionYear', v)}
                                  monetary={false}
                                  className="w-20"
                                />
                              </TableCell>
                              <TableCell data-label="Durée restante / annuité">
                                {isFullyAmortized ? (
                                  <span className="text-xs text-muted-foreground italic">Amorti</span>
                                ) : (
                                  <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                                    {remainingYears.toLocaleString('fr-TN', { maximumFractionDigits: 2 })} an{remainingYears > 1 ? 's' : ''} · {formatCurrency(annualAmort)}/an
                                  </span>
                                )}
                              </TableCell>
                              <TableCell>
                                <Button aria-label="Supprimer cet équipement existant" variant="dangerGhost" size="icon" onClick={() => removeExistingEquipment(index)}>
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                  <Button onClick={addExistingEquipment} size="sm" variant="outline">
                    <Plus className="mr-2 h-4 w-4" /> Ajouter Équipement Existant
                  </Button>
                  {(data.existingEquipments || []).some(e => Math.max(0, effectiveAmortizationDuration(e) - (currentYear - e.acquisitionYear)) > 0) && (
                    <div className="text-xs text-amber-700 dark:text-amber-400 bg-amber-100/60 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-800 rounded px-3 py-2">
                      ℹ️ Les dotations aux amortissements de ces équipements sont automatiquement incluses dans le tableau de rentabilité (étape 8), calculées sur les années d'amortissement restantes.
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle>Détails des Équipements & Investissements</CardTitle>
                    <CardDescription className="text-xs">
                      Catégorie détectée automatiquement dès la saisie du libellé, puis modifiable à tout moment.
                      Taux maximums linéaires — {AMORTIZATION_DECREE}.
                    </CardDescription>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void detectAllEquipmentCategories('new')}
                    disabled={isBulkDetecting}
                    title="Détecter automatiquement la catégorie et le taux de chaque équipement (IA si configurée, sinon classifieur local)"
                  >
                    {isBulkDetecting ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <Wand2 className="mr-2 h-4 w-4" />
                    )}
                    Détecter les taux
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="min-w-0">
                  <Table role="table" aria-label="Équipements à acquérir" scrollLabel="Détail des équipements à acquérir"
                    className="bpg-mobile-lines w-full min-w-[990px] text-xs [&_td]:px-2 [&_th]:px-2">
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-[170px]">Désignation</TableHead>
                        <TableHead className="w-[220px]">Catégorie (Décret 2008-492)</TableHead>
                        <TableHead className="w-[80px]">Taux (%)</TableHead>
                        <TableHead className="w-[80px]">Durée (ans)</TableHead>
                        <TableHead>Prix unitaire saisi</TableHead>
                        <TableHead>Qté</TableHead>
                        <TableHead>TVA (%)</TableHead>
                        <TableHead>Montants calculés</TableHead>
                        <TableHead></TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.equipments?.map((item, index) => {
                        const rate = effectiveAmortizationRate(item);
                        const duration = effectiveAmortizationDuration(item);
                        const category = getAmortizationCategory(item.categoryId);
                        const rateExceedsDecree = !!category && rate > category.rate + 0.005;
                        const amounts = equipmentLineAmounts(item);
                        const inputLabel = `Prix unitaire ${amounts.inputMode} (TND)`;
                        const validationId = `equipment-${index}-validation`;
                        return (
                          <TableRow key={index} className="hover:bg-muted/50 dark:hover:bg-muted/800/40 transition-colors duration-150">
                            <TableCell data-label="Désignation">
                              <Input
                                value={item.name}
                                aria-label={`Désignation, équipement ${index + 1}`}
                                onChange={(e) => {
                                  const name = e.target.value;
                                  updateEquipment(index, current => ({ ...current, name }));
                                }}
                                placeholder="Machine X"
                              />
                            </TableCell>
                            <TableCell data-label="Catégorie">
                              <div className="flex items-center gap-1">
                                <AmortizationCategorySelect
                                  value={item.categoryId}
                                  onChange={(categoryId) => applyEquipmentCategory('new', index, categoryId)}
                                  className="h-8 w-[188px] text-xs"
                                />
                                {renderCategoryBadge(item, 'new', index)}
                              </div>
                            </TableCell>
                            <TableCell data-label="Taux (%)">
                              <div className="flex flex-col items-end gap-0.5">
                                <MonetaryInput
                                  value={Number(rate.toFixed(2))}
                                  onChange={(v) => setEquipmentRate('new', index, v)}
                                  decimals={2}
                                  className="h-8 w-16"
                                />
                                {rateExceedsDecree && (
                                  <span
                                    className="text-[9px] font-medium text-destructive"
                                    title={`Taux maximum du décret pour la catégorie ${category.id} : ${category.rate} %`}
                                  >
                                    max {category.rate} %
                                  </span>
                                )}
                              </div>
                            </TableCell>
                            <TableCell data-label="Durée (ans)">
                              <MonetaryInput
                                value={Number(duration.toFixed(2))}
                                onChange={(v) => setEquipmentDuration('new', index, v)}
                                decimals={2}
                                className="h-8 w-16"
                              />
                            </TableCell>
                            <TableCell data-label="Prix unitaire saisi">
                              <div className="grid gap-1">
                                <Select value={amounts.inputMode}
                                  onValueChange={(mode) => updateEquipment(index, current => changeEquipmentPriceMode(current, mode === "TTC" ? "TTC" : "HTVA"))}>
                                  <SelectTrigger aria-label={`Mode de saisie du prix, équipement ${index + 1}`} className="h-9 min-w-0">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="HTVA" disabled={!amounts.canChangeMode && amounts.inputMode !== "HTVA"}>HTVA</SelectItem>
                                    <SelectItem value="TTC" disabled={!amounts.canChangeMode && amounts.inputMode !== "TTC"}>TTC</SelectItem>
                                  </SelectContent>
                                </Select>
                                <Label htmlFor={`equipment-${index}-price`} className="text-xs">{inputLabel}</Label>
                                <MonetaryInput allowEmpty id={`equipment-${index}-price`} value={amounts.inputPrice}
                                  onChange={(v) => updateEquipment(index, current => setEquipmentUnitPrice(current, v))}
                                  aria-invalid={amounts.problem === "prix-invalide"}
                                  aria-describedby={amounts.problem ? validationId : undefined}
                                  className="w-32" />
                              </div>
                            </TableCell>
                            <TableCell data-label="Quantité">
                              <MonetaryInput allowEmpty value={item.quantity} aria-label={`Quantité, équipement ${index + 1}`}
                                onChange={(v) => updateEquipment(index, current => ({ ...current, quantity: v }))}
                                aria-invalid={amounts.problem === "quantite-invalide"}
                                aria-describedby={amounts.problem ? validationId : undefined}
                                monetary={false} decimals={3} className="w-16" />
                            </TableCell>
                            <TableCell data-label="TVA (%)">
                              <MonetaryInput allowEmpty value={item.tvaRate} aria-label={`Taux de TVA (%), équipement ${index + 1}`}
                                onChange={(v) => updateEquipment(index, current => setEquipmentTVARate(current, v))}
                                aria-invalid={amounts.problem === "tva-invalide"}
                                aria-describedby={amounts.problem ? validationId : undefined}
                                monetary={false} decimals={3} className="w-16" />
                            </TableCell>
                            <TableCell data-label="Montants calculés" className="max-[540px]:!grid-cols-1">
                              <div className="min-w-0">
                                <dl className="grid gap-x-2 gap-y-0.5 text-xs tabular-nums max-[540px]:grid-cols-2 max-[540px]:text-left" aria-live="polite">
                                  {([
                                    ["Unité HTVA", amounts.unitHT],
                                    ["Unité TTC", amounts.unitTTC],
                                    ["Total HTVA", amounts.totalHT],
                                    ["Total TVA", amounts.totalTVA],
                                    ["Total TTC", amounts.totalTTC],
                                  ] as const).map(([label, amount]) => (
                                    <div key={label} className="flex flex-wrap items-baseline gap-x-2">
                                      <dt className="text-muted-foreground">{label}</dt>
                                      <dd className="font-medium">{amount == null ? "—" : formatCurrency(amount)}</dd>
                                    </div>
                                  ))}
                                </dl>
                                {amounts.problem && <p id={validationId} className="mt-1 text-left text-xs text-destructive" role="status">{equipmentInputMessages[amounts.problem]}</p>}
                              </div>
                            </TableCell>
                            <TableCell><Button aria-label="Supprimer cet équipement" variant="dangerGhost" size="icon" onClick={() => removeEquipment(index)}><Trash2 className="h-4 w-4" /></Button></TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
                <Button onClick={addEquipment} size="sm" variant="outline"><Plus className="mr-2 h-4 w-4" /> Ajouter Équipement</Button>
                <p className="text-[11px] text-muted-foreground italic">
                  Taux et durée sont liés : durée = 100 / taux. Un taux inférieur au maximum du décret est autorisé (durée plus longue) ;
                  un taux supérieur est signalé comme non conforme.
                </p>
                <div className="flex flex-wrap justify-end gap-x-4 gap-y-2 mt-4 font-bold text-sm bg-muted p-4 rounded">
                  {investmentComplete ? <>
                    <div>Total HTVA {formatCurrency(investmentResults.totalHT)}</div>
                    <div>Total TVA {formatCurrency(investmentResults.totalTVA)}</div>
                    <div>Total TTC {formatCurrency(investmentResults.totalTTC)}</div>
                  </> : <p>Complétez les lignes signalées pour calculer les totaux.</p>}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle>Plan de Financement</CardTitle></CardHeader>
              <CardContent className="space-y-6">
                <div className="bpg-financing-grid grid md:grid-cols-2 gap-8">
                  <div className="space-y-4">
                    <h4 className="font-semibold text-primary border-b pb-2">EMPLOIS (Besoins)</h4>
                    <div className="flex justify-between items-center text-sm"><span>Investissements TTC :</span><span className="font-medium">{formatCurrency(investmentComplete ? investmentResults.totalTTC : null)}</span></div>
                    <div className="space-y-2 border p-3 rounded bg-muted/20"><Label>Frais d'établissement</Label><MonetaryInput value={data.startupCosts} onChange={(v) => updateField('startupCosts', v)} /></div>
                    <div className="space-y-2 border p-3 rounded bg-muted/20"><Label>Aménagements</Label><MonetaryInput value={data.amenagements ?? 0} onChange={(v) => updateField('amenagements', v)} /></div>
                    <div className="space-y-2 border p-3 rounded bg-muted/20"><Label>Fonds de Roulement</Label><MonetaryInput value={data.workingCapital} onChange={(v) => updateField('workingCapital', v)} />
                      {!data.workingCapitalConfirmed && <p className="text-sm text-muted-foreground">Montant à confirmer dans la rubrique Crédit.</p>}
                    </div>
                    <div className="flex justify-between items-center font-bold pt-2 border-t text-lg"><span>TOTAL EMPLOIS :</span><span>{formatCurrency(investmentComplete ? financialPlan.uses : null)}</span></div>
                  </div>
                  <div className="space-y-4">
                    <h4 className="font-semibold text-primary border-b pb-2">RESSOURCES (Financement)</h4>
                    <div className="space-y-2"><Label>Apport Personnel</Label><MonetaryInput value={data.personalContribution} onChange={(v) => updateField('personalContribution', v)} /></div>
                    <div className="space-y-2"><Label>Subventions</Label><MonetaryInput value={data.grantAmount} onChange={(v) => updateField('grantAmount', v)} /></div>
                    <div className="space-y-2"><Label>Dotation</Label><MonetaryInput value={data.dotation} onChange={(v) => updateField('dotation', v)} /></div>
                    <div className="space-y-2"><Label>Crédit Bancaire</Label><MonetaryInput value={data.bankLoan} onChange={(v) => updateField('bankLoan', v)} /></div>
                    <div className="space-y-2"><Label>Autres Financements</Label><MonetaryInput value={data.otherFunding} onChange={(v) => updateField('otherFunding', v)} /></div>
                    <div className="flex justify-between items-center font-bold pt-2 border-t text-lg"><span>TOTAL RESSOURCES :</span><span>{formatCurrency(financialPlan.resources)}</span></div>
                  </div>
                </div>
                <div className={`p-4 rounded-md text-center font-bold text-lg ${investmentComplete && Math.abs(financialPlan.gap) < 1 ? 'bg-green-500/15 text-green-800 dark:bg-green-500/20 dark:text-green-200' : 'bg-red-500/15 text-red-800 dark:bg-red-500/20 dark:text-red-200'}`}>
                  {!investmentComplete ? "Plan de financement à compléter." : Math.abs(financialPlan.gap) < 1 ? "✅ Plan équilibré." : `⚠️ Écart : ${formatCurrency(financialPlan.gap)}`}
                </div>
              </CardContent>
            </Card>
          </div>
        );
      }

      case 7: // Market & Operations
        return (
          <div className="space-y-6">
            <h3 className="font-semibold text-lg border-b pb-2">Étude de Marché & Organisation</h3>
            {renderSection("productsDescription", "Description des produits/services", "Quels sont vos produits ou services ?")}
            {renderSection("manufacturingProcess", "Description du procédé de fabrication", "Comment fabriquez-vous vos produits ?")}
            {renderSection("targetAudience", "Clientèle cible", "Qui sont vos clients ?")}
            {renderSection("marketStudy", "Marché et Concurrence", "Analysez votre marché, la demande, la concurrence et votre positionnement différenciant.")}
            {/* ── 7P Marketing Mix Card ────────────────────────────── */}
            <div className="border border-primary/30 rounded-lg overflow-hidden shadow-sm">
              <div className="bg-primary/90 px-4 py-3">
                <span className="text-white font-bold text-sm tracking-wide">
                  📊 STRATÉGIE MARKETING — Les 7P du Marketing Mix
                </span>
              </div>
              <div className="divide-y divide-border">
                {renderSection("marketingP1_product",         "P1 — Produit",         "Caractéristiques, qualité, gamme, différenciation, marque, packaging de votre offre.")}
                {renderSection("marketingP2_price",           "P2 — Prix",            "Politique tarifaire, positionnement prix, remises, conditions de paiement.")}
                {renderSection("marketingP3_place",           "P3 — Distribution",    "Canaux de vente, zone de chalandise, logistique, accessibilité du point de vente.")}
                {renderSection("marketingP4_promotion",       "P4 — Communication",   "Actions publicitaires, réseaux sociaux, bouche-à-oreille, partenariats, prospection.")}
                {renderSection("marketingP5_people",          "P5 — Personnel",       "Compétences clés de l'équipe, formation, relation client, culture de service.")}
                {renderSection("marketingP6_process",         "P6 — Processus",       "Parcours client, procédures de vente, livraison, SAV, gestion des réclamations.")}
                {renderSection("marketingP7_physicalEvidence", "P7 — Preuve Physique","Aménagement du local, signalétique, supports visuels, site web, image de marque.")}
              </div>
            </div>
            {renderSection("locationDescription", "Emplacement", "Pourquoi cet emplacement ?")}

            {renderSection("salesBreakdown", "Ventilation des ventes et mode paiement", "Comment vendez-vous et quels sont les délais de paiement ?")}
            {renderSection("purchasingBreakdown", "Ventilation des achats et mode de règlement", "Comment achetez-vous et quels sont vos délais de règlement ?")}
            {renderSection("suppliers", "Fournisseurs d'équipement et de matière première", "Qui sont vos principaux fournisseurs ?")}
          </div>
        );

      case 8: { // Rentabilité
        const results = calculateOperatingResults(data);
        // L'année 0 est une année de pré-exploitation (projet d'extension) :
        // elle reste dans le tableau d'exploitation prévisionnel mais ne doit
        // pas ajouter de colonne aux tableaux de détail (CA, matières,
        // personnel, charges, amortissements).
        const operatingYears = data.includeYearZero ? results.years.slice(1) : results.years;
        const y1 = operatingYears[0] ?? results.years[0];
        const warnings = checkEconomicRatios(results, data.dismissedWarnings);
        const legalStructureUI = normalizeLegalStructureUI(data.legalStructure);
        const applyTns = legalStructureUI === "PP" || legalStructureUI === "AUTO_ENTREPRENEUR";
        const tnsQuarterly = applyTns ? calculateCNSS_TNS(data.cnssTnsClass, data.cnssTnsSmig, data.cnssTnsNbMois) : 0;
        const tnsMonthly = Number((tnsQuarterly / (data.cnssTnsNbMois || 3)).toFixed(3));

        return (
          <div className="bpg-profitability space-y-8 w-full">
            {!equipmentInputsComplete(data.equipments || []) && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm">
                <p>Prévisions provisoires. Complétez les investissements pour finaliser les calculs.</p>
                <Button variant="outline" size="sm" onClick={() => setCurrentStep(6)}>Voir les investissements</Button>
              </div>
            )}
            <details className="rounded-lg border p-3 text-sm">
              <summary className="cursor-pointer font-medium">Hypothèses de calcul · version {data.financialRulesVersion || "1"}</summary>
              <label className="mt-3 block">Année de référence des projections
                <Input type="number" min="1900" max="2200" className="mt-1 w-28" defaultValue={data.referenceYear ?? new Date().getFullYear()}
                  onBlur={e => { const year = Number(e.target.value); if (Number.isInteger(year) && year >= 1900 && year <= 2200) updateField("referenceYear", year); }} />
              </label>
              <p className="my-2">La version 2 place l’investissement au démarrage, exclut les flux historiques de la rentabilité du nouveau projet et recalcule les charges en pourcentage après correction des ventes.</p>
              <p>VAN avec l’autre méthode · {tnd(calculateOperatingResults({ ...data, financialRulesVersion: data.financialRulesVersion === "2" ? "1" : "2" }).summary.van)}</p>
              <Button type="button" size="sm" variant="outline" className="mt-2" onClick={() => updateField("financialRulesVersion", data.financialRulesVersion === "2" ? "1" : "2")}>
                Utiliser la version {data.financialRulesVersion === "2" ? "historique (1)" : "2"}</Button>
            </details>
            <div className="grid md:grid-cols-3 gap-4 bg-primary/5 p-4 rounded-lg border border-primary/20">
              <div className="space-y-1">
                <Label className="text-xs font-bold text-primary">Taux de Croissance Annuel CA (%)</Label>
                <MonetaryInput className="h-8" value={data.turnoverGrowthRate} onChange={(v) => updateField('turnoverGrowthRate', v)} monetary={false} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold text-primary">Taux d'évolution des Charges (%)</Label>
                <MonetaryInput className="h-8" value={data.expensesGrowthRate} onChange={(v) => updateField('expensesGrowthRate', v)} monetary={false} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold text-primary">Taux d'Actualisation (%)</Label>
                <MonetaryInput className="h-8" value={data.discountRate} onChange={(v) => updateField('discountRate', v)} monetary={false} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold text-primary">Taux d'Intérêt Crédit (%)</Label>
                <MonetaryInput className="h-8" value={data.loanInterestRate} onChange={(v) => updateField('loanInterestRate', v)} monetary={false} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold text-primary">Durée Projection (Ans)</Label>
                <MonetaryInput className="h-8" value={data.projectionYears} onChange={(v) => updateField('projectionYears', v)} monetary={false} min={3} max={10} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold text-primary">Année de Croisière ({data.cruiseYearMode !== 'auto' ? 'Manuel' : 'Auto'})</Label>
                <MonetaryInput
                  className={`h-8 border-primary/40 ${data.cruiseYearMode !== 'auto' ? 'bg-primary/5' : ''}`}
                  value={results.summary.cruiseYear}
                  onChange={(v) => {
                    updateField('cruiseYear', v);
                  }}
                  monetary={false}
                  min={1}
                  max={data.projectionYears}
                />
                {data.cruiseYearMode !== "auto" && <button type="button" className="text-xs underline" onClick={() => updateField("cruiseYearMode", "auto")}>Recalculer automatiquement</button>}
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold text-primary">Inclure Année 0 (Année précédant le crédit)</Label>
                <div className="flex items-center space-x-2 h-8">
                  <Switch checked={data.includeYearZero || false} onCheckedChange={(c) => updateField('includeYearZero', c)} />
                  <span className="text-sm">{data.includeYearZero ? "Oui" : "Non"}</span>
                </div>
                <p className="text-[10px] text-muted-foreground">
                  Projet d'extension : l'année 0 correspond à l'exercice précédant l'obtention du crédit.
                  Elle est disponible uniquement dans le tableau d'exploitation prévisionnel.
                </p>
              </div>
            </div>

            {/* 1. Chiffre d'Affaires */}
            <Card>
              <CardHeader><CardTitle>1. Chiffre d'Affaires Prévisionnel ({data.projectionYears} Ans)</CardTitle></CardHeader>
              <CardContent className="space-y-4">
                <div className="w-full overflow-x-auto rounded-lg border">
                  <Table className="bpg-mobile-lines w-full min-w-[900px] text-xs" role="table" aria-label="Ventes prévisionnelles">
                    <TableHeader>
                      <TableRow className="bg-muted/50">
                        <TableHead className="w-[250px] sticky left-0 bg-background z-10 border-r">Désignation Produit/Service</TableHead>
                        <TableHead className="w-[100px]">Prix Vente</TableHead>
                        <TableHead className="w-[100px]">Qté Ann. Y1</TableHead>
                        {operatingYears.map((_, i) => (
                          <TableHead key={i} className="text-right whitespace-nowrap px-4 border-r last:border-r-0">An {i + 1}</TableHead>
                        ))}
                        <TableHead className="w-[50px]"></TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.products?.map((item, index) => (
                        <TableRow key={index}>
                          <TableCell data-label="Produit ou service" className="sticky left-0 bg-background z-10 border-r"><ExpandableTableInput value={item.name} onChange={(v) => updateProduct(index, 'name', v)} placeholder="Produit X" /></TableCell>
                          <TableCell data-label="Prix unitaire"><ExpandableTableInput type="monetary" value={item.priceUnit} onChange={(v) => updateProduct(index, 'priceUnit', v)} /></TableCell>
                          <TableCell data-label="Quantité en An 1"><ExpandableTableInput type="number" value={item.quantityAnnual} onChange={(v) => updateProduct(index, 'quantityAnnual', v)} /></TableCell>
                          {operatingYears.map((y, i) => {
                            const growth = Math.pow(1 + (data.turnoverGrowthRate || 0) / 100, i);
                            return <TableCell key={i} data-label={`Ventes An ${i + 1}`} className="text-right text-xs font-medium border-r last:border-r-0">{formatCurrency(item.priceUnit * item.quantityAnnual * growth)}</TableCell>
                          })}
                          <TableCell><Button aria-label="Supprimer cette vente" variant="dangerGhost" size="icon" onClick={() => removeProduct(index)}><Trash2 className="h-4 w-4" /></Button></TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <Button onClick={addProduct} size="sm" variant="outline"><Plus className="mr-2 h-4 w-4" /> Ajouter Produit</Button>
                <div className="flex justify-end mt-4 font-bold text-lg bg-primary/10 p-4 rounded text-primary">
                  Total Chiffre d'Affaires (Année 1) : {formatCurrency(y1.turnover)}
                </div>
              </CardContent>
            </Card>

            {/* 8.1 Matières Premières */}
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <CardTitle>2. Achats de Matières Premières & Consommations</CardTitle>
                  <div className="flex flex-wrap items-center gap-2">
                    <Label className="text-xs">Mode Calcul:</Label>
                    <div className="flex items-center gap-1 border p-1 rounded">
                      <span className={`text-xs ${data.rawMaterialsCostMode !== 'percentage' ? 'font-bold' : 'text-muted-foreground'}`}>Détaillé</span>
                      <Switch
                        checked={data.rawMaterialsCostMode === 'percentage'}
                        onCheckedChange={(c) => updateField('rawMaterialsCostMode', c ? 'percentage' : 'detailed')}
                      />
                      <span className={`text-xs ${data.rawMaterialsCostMode === 'percentage' ? 'font-bold' : 'text-muted-foreground'}`}>% CA</span>
                    </div>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {data.rawMaterialsCostMode === 'percentage' ? (
                  <div className="p-4 bg-muted/30 rounded-lg border flex flex-wrap items-center gap-3">
                    <Label>Pourcentage du Chiffre d'Affaires (%):</Label>
                    <Input
                      type="number"
                      className="w-24 font-bold"
                      value={data.rawMaterialsCostPercentage || 0}
                      onChange={(e) => updateField('rawMaterialsCostPercentage', Number(e.target.value))}
                    />
                    <span className="text-sm text-muted-foreground">
                      Coût estimé Année 1: {formatCurrency(y1.turnover * ((data.rawMaterialsCostPercentage || 0) / 100))}
                    </span>
                  </div>
                ) : (
                  <>
                    <div className="min-w-0">
                      <Table role="table" aria-label="Matières premières" className="bpg-mobile-lines w-full min-w-[900px] text-xs">
                        <TableHeader>
                          <TableRow className="bg-muted/50">
                            <TableHead className="w-[250px] sticky left-0 bg-background z-10 border-r">Désignation</TableHead>
                            <TableHead className="w-[100px]">Coût Unit.</TableHead>
                            <TableHead className="w-[100px]">Qté Ann. Y1</TableHead>
                            {operatingYears.map((_, i) => (
                              <TableHead key={i} className="text-right whitespace-nowrap px-4 border-r last:border-r-0">An {i + 1}</TableHead>
                            ))}
                            <TableHead className="w-[50px]"></TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {data.rawMaterials?.map((item, index) => (
                            <TableRow key={index}>
                              <TableCell data-label="Désignation" className="sticky left-0 bg-background z-10 border-r"><ExpandableTableInput value={item.name} onChange={(v) => updateRawMaterial(index, 'name', v)} placeholder="Matière X" /></TableCell>
                              <TableCell data-label="Coût unitaire (TND)"><ExpandableTableInput type="monetary" value={item.costUnit} onChange={(v) => updateRawMaterial(index, 'costUnit', v)} /></TableCell>
                              <TableCell data-label="Quantité An 1"><ExpandableTableInput type="number" value={item.quantityAnnual} onChange={(v) => updateRawMaterial(index, 'quantityAnnual', v)} /></TableCell>
                              {operatingYears.map((y, i) => {
                                const growth = Math.pow(1 + (data.expensesGrowthRate || 0) / 100, i);
                                return <TableCell key={i} data-label={`Matières An ${i + 1}`} className="text-right text-xs font-medium border-r last:border-r-0">{formatCurrency(item.costUnit * item.quantityAnnual * growth)}</TableCell>
                              })}
                              <TableCell><Button aria-label="Supprimer cette matière" variant="dangerGhost" size="icon" onClick={() => removeRawMaterial(index)}><Trash2 className="h-4 w-4" /></Button></TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                    <Button onClick={addRawMaterial} size="sm" variant="outline"><Plus className="mr-2 h-4 w-4" /> Ajouter Matière</Button>
                  </>
                )}
              </CardContent>
            </Card>

            {/* 8.2 Personnel */}
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle>3. Charges de Personnel</CardTitle>
                  <div className="flex flex-wrap items-center gap-2">
                    <Label className="text-xs">Mode Calcul:</Label>
                    <div className="flex items-center gap-1 border p-1 rounded">
                      <span className={`text-xs ${data.personnelCostMode !== 'percentage' ? 'font-bold' : 'text-muted-foreground'}`}>Détaillé</span>
                      <Switch
                        checked={data.personnelCostMode === 'percentage'}
                        disabled={data.legalStructure === 'Auto entrepreneur'}
                        onCheckedChange={(c) => updateField('personnelCostMode', c ? 'percentage' : 'detailed')}
                      />
                      <span className={`text-xs ${data.personnelCostMode === 'percentage' ? 'font-bold' : 'text-muted-foreground'}`}>% CA</span>
                    </div>
                  </div>
                </div>
                {data.legalStructure === 'Auto entrepreneur' && (
                  <div className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded px-3 py-2 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30">
                    Forme juridique Auto entrepreneur : aucun personnel salarié autorisé de l'année 1 à l'année 7 (hors propriétaire).
                  </div>
                )}
              </CardHeader>
              <CardContent className="space-y-4">
                {data.personnelCostMode === 'percentage' ? (
                  <div className="space-y-4">
                    <div className="p-4 bg-muted/30 rounded-lg border flex flex-wrap items-center gap-3">
                      <Label>Pourcentage du Chiffre d'Affaires (%):</Label>
                      <Input
                        type="number"
                        className="w-24 font-bold"
                        value={data.personnelCostPercentage || 0}
                        onChange={(e) => updateField('personnelCostPercentage', Number(e.target.value))}
                      />
                      <span className="text-sm text-muted-foreground">
                        Coût estimé Année 1: {formatCurrency(y1.turnover * ((data.personnelCostPercentage || 0) / 100))}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-4 mb-4 bg-muted/30 p-3 rounded opacity-50 pointer-events-none">
                      <div className="space-y-1">
                        <Label className="text-[10px] uppercase font-bold">CNSS Employeur (%)</Label>
                        <Input type="number" className="h-8" value={data.socialChargesRate} readOnly />
                      </div>
                      {/* Rates visual only in percentage mode */}
                    </div>
                    <div className={`grid md:grid-cols-4 gap-4 mb-4 border p-3 rounded ${applyTns ? "bg-blue-50/70 border-blue-200 dark:bg-blue-500/10 dark:border-blue-500/30" : "bg-muted/30 border-muted"}`}>
                      <div className="space-y-1">
                        <RatioTooltipLabel label="Classe CNSS TNS" signification="La classe 1 correspond au régime de base (1 SMIG) et la classe 10 aux revenus les plus élevés (18 SMIG)." className="text-xs font-semibold" />
                        <Select disabled={!applyTns} value={String(data.cnssTnsClass || 1)} onValueChange={(v) => updateField('cnssTnsClass', Number(v))}>
                          <SelectTrigger className="h-8"><SelectValue placeholder="Classe" /></SelectTrigger>
                          <SelectContent>
                            {Array.from({ length: 10 }, (_, idx) => idx + 1).map(c => (
                              <SelectItem key={c} value={String(c)}>Classe {c}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {!applyTns && (
                          <p className="text-[10px] text-muted-foreground">
                            CNSS TNS applicable uniquement pour PP et Auto-entrepreneur.
                          </p>
                        )}
                      </div>
                      <div className="space-y-1">
                        <RatioTooltipLabel label="SMIG de Référence" signification="Valeur auto: 2026=554.793 | 2027=582.400 | 2028+=611.520. Modifiable pour forcer une valeur sur toutes les années." className="text-xs font-semibold" />
                        <MonetaryInput
                          className="h-8"
                          value={data.cnssTnsSmig ?? getDefaultSMIGForYear(data.referenceYear ?? new Date().getFullYear())}
                          onChange={(v) => updateField('cnssTnsSmig', v)}
                          disabled={!applyTns}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[10px] uppercase font-bold">Cotisation Mensuelle Estimée</Label>
                        <Input type="text" className="h-8 font-semibold" readOnly value={`${tnsMonthly.toFixed(3)} TND`} />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[10px] uppercase font-bold">Cotisation Trimestrielle (à payer)</Label>
                        <Input type="text" className="h-8 font-semibold" readOnly value={`${tnsQuarterly.toFixed(3)} TND`} />
                      </div>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-3 gap-4 mb-4 bg-muted/30 p-3 rounded">
                      <div className="space-y-1">
                        <Label className="text-[10px] uppercase font-bold">CNSS Employeur (%)</Label>
                        <MonetaryInput className="h-8" value={data.socialChargesRate} onChange={(v) => updateField('socialChargesRate', v)} monetary={false} />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[10px] uppercase font-bold">TFP (%)</Label>
                        <MonetaryInput className="h-8" value={data.tfpRate} onChange={(v) => updateField('tfpRate', v)} monetary={false} />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[10px] uppercase font-bold">FOPROLOS (%)</Label>
                        <MonetaryInput className="h-8" value={data.foprolosRate} onChange={(v) => updateField('foprolosRate', v)} monetary={false} />
                      </div>
                    </div>
                    <div className={`grid md:grid-cols-4 gap-4 mb-4 border p-3 rounded ${applyTns ? "bg-blue-50/70 border-blue-200 dark:bg-blue-500/10 dark:border-blue-500/30" : "bg-muted/30 border-muted"}`}>
                      <div className="space-y-1">
                        <RatioTooltipLabel label="Classe CNSS TNS" signification="La classe 1 correspond au régime de base (1 SMIG) et la classe 10 aux revenus les plus élevés (18 SMIG)." className="text-xs font-semibold" />
                        <Select disabled={!applyTns} value={String(data.cnssTnsClass || 1)} onValueChange={(v) => updateField('cnssTnsClass', Number(v))}>
                          <SelectTrigger className="h-8"><SelectValue placeholder="Classe" /></SelectTrigger>
                          <SelectContent>
                            {Array.from({ length: 10 }, (_, idx) => idx + 1).map(c => (
                              <SelectItem key={c} value={String(c)}>Classe {c}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {!applyTns && (
                          <p className="text-[10px] text-muted-foreground">
                            CNSS TNS applicable uniquement pour PP et Auto-entrepreneur.
                          </p>
                        )}
                      </div>
                      <div className="space-y-1">
                        <RatioTooltipLabel label="SMIG de Référence" signification="Valeur auto: 2026=554.793 | 2027=582.400 | 2028+=611.520. Modifiable pour forcer une valeur sur toutes les années." className="text-xs font-semibold" />
                        <Input
                          type="number"
                          step="0.001"
                          className="h-8"
                          value={data.cnssTnsSmig ?? getDefaultSMIGForYear(data.referenceYear ?? new Date().getFullYear())}
                          onChange={(e) => updateField('cnssTnsSmig', Number(e.target.value))}
                          disabled={!applyTns}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[10px] uppercase font-bold">Cotisation Mensuelle Estimée</Label>
                        <Input type="text" className="h-8 font-semibold" readOnly value={`${tnsMonthly.toFixed(3)} TND`} />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[10px] uppercase font-bold">Cotisation Trimestrielle (à payer)</Label>
                        <Input type="text" className="h-8 font-semibold" readOnly value={`${tnsQuarterly.toFixed(3)} TND`} />
                      </div>
                    </div>
                    <div className="w-full overflow-x-auto rounded-lg border">
                      <Table className="bpg-mobile-lines w-full min-w-[1050px] text-xs" role="table" aria-label="Personnel prévisionnel">
                        <TableHeader>
                          <TableRow className="bg-muted/50">
                            <TableHead className="min-w-[200px] sticky left-0 bg-background z-10 border-r">Poste</TableHead>
                            <TableHead className="w-[120px]">Sal. Brut (Mensuel)</TableHead>
                            <TableHead className="w-[80px]">Début (An)</TableHead>
                            {operatingYears.map((_, i) => (
                              <TableHead key={i} className="text-center whitespace-nowrap px-2 border-r last:border-r-0">
                                <div className="text-xs font-bold">An {i + 1}</div>
                                <div className="text-[10px] text-muted-foreground font-normal">Nb | Coût (Annuel + Charges)</div>
                              </TableHead>
                            ))}
                            <TableHead className="w-[50px]"></TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {data.personnel?.map((p, index) => {
                            const updateYearlyCount = (year: number, count: number) => {
                              const newPersonnel = [...(data.personnel || [])];
                              const yearlyData = newPersonnel[index].yearlyData || [];
                              const existingIndex = yearlyData.findIndex(yd => yd.year === year);

                              if (existingIndex >= 0) {
                                yearlyData[existingIndex] = { ...yearlyData[existingIndex], count };
                              } else {
                                yearlyData.push({ year, count });
                              }

                              newPersonnel[index] = { ...newPersonnel[index], yearlyData };
                              updateField('personnel', newPersonnel);
                            };

                            const getYearlyCount = (year: number) => {
                              const yearData = p.yearlyData?.find(yd => yd.year === year);
                              return yearData?.count ?? p.count;
                            };

                            const getYearlySalary = (year: number) => {
                              const yearData = p.yearlyData?.find(yd => yd.year === year);
                              return yearData?.salaryBrut ?? p.salaryBrut;
                            };

                            return (
                              <TableRow key={index}>
                                <TableCell data-label="Poste" className="sticky left-0 bg-background z-10 border-r">
                                  <div className="flex items-center gap-2">
                                    <div className="flex-1 min-w-[120px]">
                                      <ExpandableTableInput
                                        value={p.position}
                                        onChange={(v) => updatePersonnel(index, 'position', v)}
                                        placeholder="Poste"
                                      />
                                    </div>
                                    {p.count > 1 && (
                                      <span className="text-xs font-semibold text-muted-foreground whitespace-nowrap">x {p.count}</span>
                                    )}
                                  </div>
                                </TableCell>
                                <TableCell data-label="Salaire brut mensuel">
                                  <ExpandableTableInput
                                    type="number"
                                    value={p.salaryBrut}
                                    onChange={(v) => updatePersonnel(index, 'salaryBrut', v)}
                                    placeholder="Salaire"
                                  />
                                </TableCell>
                                <TableCell data-label="Année de début"><ExpandableTableInput type="number" value={p.startYear || (data.legalStructure === 'Auto entrepreneur' ? 8 : 1)} min={data.legalStructure === 'Auto entrepreneur' ? 8 : 1} max={data.projectionYears} onChange={(v) => updatePersonnel(index, 'startYear', v)} /></TableCell>
                                {operatingYears.map((y, i) => {
                                  const currentYear = i + 1;
                                  const startYear = data.legalStructure === 'Auto entrepreneur'
                                    ? Math.max(p.startYear || 1, 8)
                                    : (p.startYear || 1);

                                  if (currentYear < startYear) {
                                    return (
                                      <TableCell key={i} data-label={`Effectif et coût An ${i + 1}`} className="text-center text-xs border-r last:border-r-0">
                                        <div className="text-muted-foreground">-</div>
                                      </TableCell>
                                    );
                                  }

                                  const count = getYearlyCount(currentYear);
                                  const salary = getYearlySalary(currentYear);
                                  const growthFactorCharges = Math.pow(1 + (data.expensesGrowthRate || 0) / 100, i);
                                  const baseBrut = salary * count * (p.monthsWorked || 12);
                                  const totalWithCharges = baseBrut * growthFactorCharges * (1 + (data.socialChargesRate + data.tfpRate + data.foprolosRate) / 100);

                                  return (
                                    <TableCell key={i} data-label={`Effectif et coût An ${i + 1}`} className="border-r last:border-r-0 p-1">
                                      <div className="flex flex-col gap-1">
                                        <Input
                                          className="h-7 text-xs text-center"
                                          type="number"
                                          min={0}
                                          value={count}
                                          onChange={(e) => updateYearlyCount(currentYear, Number(e.target.value))}
                                        />
                                        <div className="text-[10px] text-center font-medium text-primary">{formatCurrency(totalWithCharges)}</div>
                                      </div>
                                    </TableCell>
                                  );
                                })}
                                <TableCell><Button aria-label="Supprimer ce poste" variant="dangerGhost" size="icon" onClick={() => removePersonnel(index)}><Trash2 className="h-4 w-4" /></Button></TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>
                    <Button onClick={addPersonnel} size="sm" variant="outline"><Plus className="mr-2 h-4 w-4" /> Ajouter Personnel</Button>
                  </>
                )}

                <div className="mt-4 rounded bg-muted p-3 grid sm:grid-cols-2 gap-x-8 gap-y-2">
                  <div className="flex justify-between text-sm"><span>Salaires Bruts :</span><span className="font-medium">{formatCurrency(y1.totalGrossSalary)}</span></div>
                  <div className="flex justify-between text-sm text-muted-foreground"><span>CNSS ({data.socialChargesRate}%) :</span><span>{formatCurrency(y1.cnss)}</span></div>
                  {applyTns && (
                    <div className="flex justify-between text-sm text-muted-foreground"><span>CNSS TNS (Classe {data.cnssTnsClass || 1}) :</span><span>{formatCurrency(tnsQuarterly * (12 / (data.cnssTnsNbMois || 3)))}</span></div>
                  )}
                  <div className="flex justify-between text-sm text-muted-foreground"><span>TFP ({data.tfpRate}%) :</span><span>{formatCurrency(y1.tfp)}</span></div>
                  <div className="flex justify-between text-sm text-muted-foreground"><span>FOPROLOS ({data.foprolosRate}%) :</span><span>{formatCurrency(y1.foprolos)}</span></div>
                  <div className="flex justify-between font-bold border-t mt-2 pt-2 sm:col-span-2"><span>COÛT TOTAL PERSONNEL ANNUEL :</span><span>{formatCurrency(y1.personnelCost)}</span></div>
                </div>
              </CardContent>
            </Card>

            {/* 8.3 & 8.4 & 8.5 Autres Charges & Fiscalité */}
            <div className="grid md:grid-cols-2 gap-8">
              <Card>
                <CardHeader><CardTitle>4. Charges Extérieures (Projections)</CardTitle></CardHeader>
                <CardContent>
                  <div className="min-w-0">
                    <Table scrollLabel="Charges extérieures par exercice, en TND" comparison="annual" className="text-sm">
                      <TableHeader>
                        <TableRow className="">
                          <TableHead className=" border-r">Services & Autres</TableHead>
                          <TableHead className="w-[100px]">Base Annuelle Y1</TableHead>
                          {operatingYears.map((_, i) => (
                            <TableHead key={i} className="text-right whitespace-nowrap px-2 border-r last:border-r-0 text-xs">An {i + 1}</TableHead>
                          ))}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {(Object.keys(chargeLabels) as Array<keyof typeof data.externalCharges>).map((key) => (
                          <TableRow key={key}>
                            <TableCell className=" border-r font-medium text-xs">{chargeLabels[key]}</TableCell>
                            <TableCell>
                              <MonetaryInput
                                value={data.externalCharges[key]}
                                onChange={(v) => {
                                  const newCharges: ExternalCharges = { ...data.externalCharges, [key]: v };
                                  updateField('externalCharges', newCharges);
                                }}
                                className="h-10 w-full text-sm"
                              />
                            </TableCell>
                            {operatingYears.map((y, i) => {
                              const growth = Math.pow(1 + (data.expensesGrowthRate || 0) / 100, i);
                              return <TableCell key={i} className="text-right text-xs border-r last:border-r-0">{formatCurrency(data.externalCharges[key] * growth)}</TableCell>
                            })}
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader><CardTitle>5. Fiscalité & Taxes</CardTitle></CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <Label className="text-xs font-bold">Régime Fiscal</Label>
                      <Select value={data.taxRegime} onValueChange={(v: 'forfaitaire' | 'reel') => updateField('taxRegime', v)}>
                        <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="forfaitaire">Régime Forfaitaire</SelectItem>
                          <SelectItem value="reel">Régime Réel</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <div className="flex justify-between text-sm"><span>Amortissements Annuels :</span><span className="font-medium">{formatCurrency(y1.amortization)}</span></div>
                      <p className="text-[10px] text-muted-foreground italic">(Liés à la section Investissement)</p>
                    </div>
                    <div className="space-y-2">
                      <div className="flex justify-between text-sm"><span>Charges Financières :</span><span className="font-medium">{formatCurrency(y1.financialCharges)}</span></div>
                      <p className="text-[10px] text-muted-foreground italic">(Estimées / crédit BTS)</p>
                    </div>
                    <hr />
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1">
                        <Label className="text-[10px] uppercase font-bold">TCL (%)</Label>
                        <MonetaryInput className="h-8" value={data.tclRate} onChange={(v) => updateField('tclRate', v)} monetary={false} />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[10px] uppercase font-bold">Timbres & Enreg.</Label>
                        <MonetaryInput className="h-8" value={data.stampsAndRegistration} onChange={(v) => updateField('stampsAndRegistration', v)} />
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label className="text-xs">Taxes Fixes (Taxes circulation, etc.)</Label>
                      <MonetaryInput value={data.fixedTaxes} onChange={(v) => updateField('fixedTaxes', v)} />
                    </div>
                    {data.legalStructure !== 'PP' && (
                      <div className="space-y-2">
                        <Label className="text-xs">Taux d'Impôt / Résultat (%)</Label>
                        <MonetaryInput value={data.taxRate} onChange={(v) => updateField('taxRate', v)} monetary={false} />
                      </div>
                    )}
                    <div className="mt-2 p-3 bg-primary/5 rounded border border-primary/10">
                      <div className="flex justify-between text-xs font-semibold"><span>Total Fiscalité :</span><span>{formatCurrency(y1.totalTaxes - y1.corporateTax)}</span></div>
                      <p className="text-[9px] text-muted-foreground italic">(Hous impôt sur les sociétés)</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
            <Card>
              <CardHeader>
                <CardTitle>6. Tableau d'Amortissements Détaillé</CardTitle>
                <CardDescription className="text-xs">
                  Amortissement linéaire — taux maximums du {AMORTIZATION_DECREE}.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="min-w-0">
                  <Table scrollLabel="Amortissements par exercice, en TND" comparison="annual" className="text-sm">
                    <TableHeader>
                      <TableRow className="">
                        <TableHead className=" border-r">Équipement</TableHead>
                        <TableHead className="text-right w-[140px]">Valeur HT</TableHead>
                        {operatingYears.map((_, i) => (
                          <TableHead key={i} className="text-right whitespace-nowrap px-4 border-r last:border-r-0">Amort. An {i + 1}</TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {results.detailedAmortization.map((item, i) => {
                        return (
                          <TableRow key={i}>
                            <TableCell className="font-medium text-xs border-r">{item.name}</TableCell>
                            <TableCell className="text-right text-xs">{formatCurrency(item.ht)}</TableCell>
                            {item.yearlyValues.map((val, idx) => (
                              <TableCell key={idx} className="text-right text-xs text-primary font-medium border-r last:border-r-0">{formatCurrency(val)}</TableCell>
                            ))}
                          </TableRow>
                        );
                      })}
                      <TableRow className=" font-bold">
                        <TableCell className=" border-r">TOTAL</TableCell>
                        <TableCell className="text-right text-xs">{formatCurrency(results.detailedAmortization.reduce((sum, i) => sum + i.ht, 0))}</TableCell>
                        {operatingYears.map((y, idx) => (
                          <TableCell key={idx} className="text-right text-xs text-primary border-r last:border-r-0">{formatCurrency(y.amortization)}</TableCell>
                        ))}
                      </TableRow>
                    </TableBody>
                  </Table>
                </div>
                <p className="text-[11px] text-muted-foreground italic mt-2">
                  Tableau de consultation : les catégories, taux et durées se définissent à l'étape 6 (Investissement).
                  Le détail des taux figure également dans les livrables exportés (PDF / DOCX).
                </p>
              </CardContent>
            </Card>


            {/* TABLEAU DES CHARGES FINANCIÈRES */}
            <Card>
              <CardHeader><CardTitle>7. Tableau des Charges Financières (Crédit)</CardTitle></CardHeader>
              <CardContent>
                <div className="min-w-0">
                  <Table scrollLabel="Échéancier du crédit, en TND" comparison="schedule" className="text-sm">
                    <TableHeader>
                      <TableRow className="">
                        <TableHead>Année</TableHead>
                        <TableHead className="text-right">Amort. Principal</TableHead>
                        <TableHead className="text-right">Intérêts</TableHead>
                        <TableHead className="text-right">Paiements de l’année</TableHead>
                        <TableHead className="text-right">Capital Restant</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {results.loanRepayment.map((row, i) => (
                        <TableRow key={i}>
                          <TableCell className="font-medium text-xs">An {row.year}</TableCell>
                          <TableCell className="text-right text-xs">{formatCurrency(row.principal)}</TableCell>
                          <TableCell className="text-right text-xs text-orange-600 font-bold">{formatCurrency(row.interest)}</TableCell>
                          <TableCell className="text-right text-xs">{formatCurrency(row.total)}</TableCell>
                          <TableCell className="text-right text-xs">{formatCurrency(row.remainingBalance)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>

            {/* TABLEAU D'EXPLOITATION PRÉVISIONNEL */}
            <Card className="border-2 border-primary">
              <CardHeader className="bg-primary/5">
                <div className="flex flex-col gap-2">
                  <CardTitle className="text-center text-primary uppercase">TABLEAU D'EXPLOITATION PRÉVISIONNEL {data.includeYearZero ? '(AVEC ANNÉE 0)' : ''}</CardTitle>
                  {warnings.length > 0 && (
                    <div className="space-y-2">
                      {warnings.map(w => (
                        <div key={w.id} className="flex items-center justify-between p-3 rounded bg-yellow-100 text-yellow-800 text-sm border border-yellow-200 shadow-sm dark:bg-yellow-500/10 dark:text-yellow-300 dark:border-yellow-500/30">
                          <div className="flex items-center gap-2">
                            <span className="text-xl">⚠️</span>
                            <span>{w.message}</span>
                          </div>
                          <Button size="sm" variant="ghost" className="text-xs" onClick={() => dismissWarning(w.id)}>Ignorer</Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </CardHeader>
              <CardContent className="pt-6">
                <p className="mb-2 text-xs text-muted-foreground xl:hidden">Faites défiler le tableau pour comparer les exercices.</p>
                <div className="min-w-0">
                  <Table scrollLabel="Exploitation prévisionnelle par exercice" comparison="annual" className="bpg-operating-table text-sm">
                    <TableHeader>
                      <TableRow className="">
                        <TableHead className="font-bold border-r">Désignation (en TND)</TableHead>
                        {results.years.map((_, i) => (
                          <TableHead key={i} className="text-right font-bold whitespace-nowrap px-4 border-r last:border-r-0">
                            {data.includeYearZero ? (i === 0 ? "Année 0" : `Année ${i}`) : `Année ${i + 1}`}
                          </TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      <TableRow className="font-bold text-primary">
                        <TableCell className=" border-r">CHIFFRE D'AFFAIRES (Ventes)</TableCell>
                        {results.years.map((y, i) => <TableCell key={i} className="text-right border-r last:border-r-0 p-0">
                          <MonetaryInput
                            className="h-full w-full border-0 bg-transparent text-right font-bold focus:ring-0"
                            aria-label={`Chiffre d’affaires · An ${data.includeYearZero ? i : i + 1} (TND)`}
                            value={y.turnover}
                            onChange={(v) => updateYearlyProjection(i, 'turnover', v)}
                          />
                        </TableCell>)}
                      </TableRow>
                      <TableRow>
                        <TableCell className=" border-r">Achats Matières Premières</TableCell>
                        {results.years.map((y, i) => <TableCell key={i} className="text-right border-r last:border-r-0 p-0">
                          <div className="flex items-center justify-end px-2 h-full text-muted-foreground">
                            ( <MonetaryInput
                              className="h-full w-full max-w-[100px] border-0 bg-transparent text-right text-foreground p-0 focus:ring-0"
                              aria-label={`Matières premières · An ${data.includeYearZero ? i : i + 1} (TND)`}
                            value={y.materialsCost}
                              onChange={(v) => updateYearlyProjection(i, 'materialsCost', v)}
                            /> )
                          </div>
                        </TableCell>)}
                      </TableRow>
                      <TableRow>
                        <TableCell className=" border-r">Charges de Personnel (Salaires + Charges Sociales)</TableCell>
                        {results.years.map((y, i) => <TableCell key={i} className="text-right border-r last:border-r-0 p-0">
                          <div className="flex items-center justify-end px-2 h-full text-muted-foreground">
                            ( <MonetaryInput
                              className="h-full w-full max-w-[100px] border-0 bg-transparent text-right text-foreground p-0 focus:ring-0"
                              aria-label={`Charges de personnel · An ${data.includeYearZero ? i : i + 1} (TND)`}
                            value={y.personnelCost}
                              onChange={(v) => updateYearlyProjection(i, 'personnelCost', v)}
                            /> )
                          </div>
                        </TableCell>)}
                      </TableRow>
                      <TableRow>
                        <TableCell className=" border-r">Services Extérieurs</TableCell>
                        {results.years.map((y, i) => <TableCell key={i} className="text-right border-r last:border-r-0 p-0">
                          <div className="flex items-center justify-end px-2 h-full text-muted-foreground">
                            ( <MonetaryInput
                              className="h-full w-full max-w-[100px] border-0 bg-transparent text-right text-foreground p-0 focus:ring-0"
                              aria-label={`Services extérieurs · An ${data.includeYearZero ? i : i + 1} (TND)`}
                            value={y.servicesExterieursTotal}
                              onChange={(v) => updateYearlyProjection(i, 'servicesExterieursTotal', v)}
                            /> )
                          </div>
                        </TableCell>)}
                      </TableRow>
                      <TableRow>
                        <TableCell className=" border-r">Autres Services Extérieurs</TableCell>
                        {results.years.map((y, i) => <TableCell key={i} className="text-right border-r last:border-r-0 p-0">
                          <div className="flex items-center justify-end px-2 h-full text-muted-foreground">
                            ( <MonetaryInput
                              className="h-full w-full max-w-[100px] border-0 bg-transparent text-right text-foreground p-0 focus:ring-0"
                              aria-label={`Autres services extérieurs · An ${data.includeYearZero ? i : i + 1} (TND)`}
                            value={y.autresServicesExterieursTotal}
                              onChange={(v) => updateYearlyProjection(i, 'autresServicesExterieursTotal', v)}
                            /> )
                          </div>
                        </TableCell>)}
                      </TableRow>
                      <TableRow>
                        <TableCell className=" border-r">Charges Financières</TableCell>
                        {results.years.map((y, i) => <TableCell key={i} className="text-right border-r last:border-r-0 p-0">
                          <div className="flex items-center justify-end px-2 h-full text-muted-foreground">
                            ( <MonetaryInput
                              className="h-full w-full max-w-[100px] border-0 bg-transparent text-right text-foreground p-0 focus:ring-0"
                              aria-label={`Charges financières · An ${data.includeYearZero ? i : i + 1} (TND)`}
                            value={y.financialCharges}
                              onChange={(v) => updateYearlyProjection(i, 'financialCharges', v)}
                            /> )
                          </div>
                        </TableCell>)}
                      </TableRow>
                      <TableRow>
                        <TableCell className=" border-r">Amortissements</TableCell>
                        {results.years.map((y, i) => <TableCell key={i} className="text-right border-r last:border-r-0 p-0">
                          <div className="flex items-center justify-end px-2 h-full text-muted-foreground">
                            ( <MonetaryInput
                              className="h-full w-full max-w-[100px] border-0 bg-transparent text-right text-foreground p-0 focus:ring-0"
                              aria-label={`Amortissements · An ${data.includeYearZero ? i : i + 1} (TND)`}
                            value={y.amortization}
                              onChange={(v) => updateYearlyProjection(i, 'amortization', v)}
                            /> )
                          </div>
                        </TableCell>)}
                      </TableRow>


                      <TableRow className="font-semibold bg-red-500/10 dark:bg-red-500/15">
                        <TableCell className=" bg-red-500/10 dark:bg-red-500/15 border-r">TOTAL DES CHARGES</TableCell>
                        {results.years.map((y, i) => <TableCell key={i} className="text-right border-r last:border-r-0 text-red-700 dark:text-red-300">({formatCurrency(y.totalExpenses)})</TableCell>)}
                      </TableRow>
                      <TableRow className="font-semibold border-t">
                        <TableCell className=" border-r">RÉSULTAT AVANT IMPÔT</TableCell>
                        {results.years.map((y, i) => <TableCell key={i} className="text-right border-r last:border-r-0">{formatCurrency(y.preTaxIncome)}</TableCell>)}
                      </TableRow>
                      <TableRow className="text-muted-foreground text-xs italic">
                        <TableCell className=" border-r">Impôt sur le bénéfice</TableCell>
                        {results.years.map((y, i) => <TableCell key={i} className="text-right border-r last:border-r-0">({formatCurrency(y.totalTaxes)})</TableCell>)}
                      </TableRow>
                      <TableRow className="h-4"></TableRow>
                      <TableRow className="border-t">
                        <TableCell className="italic text-muted-foreground border-r">RÉSULTAT NET (Bénéfice)</TableCell>
                        {results.years.map((y, i) => (
                          <TableCell key={i} className={`text-right text-base font-bold border-r last:border-r-0 ${y.netResult > 0 ? 'text-green-700 dark:text-green-400' : 'text-red-700 dark:text-red-400'}`}>
                            {formatCurrency(y.netResult)}
                          </TableCell>
                        ))}
                      </TableRow>
                      <TableRow>
                        <TableCell className=" border-r">Variation du BFR</TableCell>
                        {results.years.map((y, i) => <TableCell key={i} className="text-right border-r last:border-r-0">{formatCurrency(y.variationBFR)}</TableCell>)}
                      </TableRow>
                      <TableRow>
                        <TableCell className=" border-r">Investissement Initial (Flux)</TableCell>
                        {results.years.map((y, i) => <TableCell key={i} className="text-right border-r last:border-r-0">{formatCurrency(y.initialInvestment)}</TableCell>)}
                      </TableRow>
                      <TableRow>
                        <TableCell className="font-bold border-r">CASH FLOW NET</TableCell>
                        {results.years.map((y, i) => <TableCell key={i} className="text-right font-bold border-r last:border-r-0">{formatCurrency(y.netCashFlow)}</TableCell>)}
                      </TableRow>
                      <TableRow>
                        <TableCell className=" border-r">Capacité d'Autofinancement (CAF)</TableCell>
                        {results.years.map((y, i) => <TableCell key={i} className="text-right border-r last:border-r-0">{formatCurrency(y.cashFlow)}</TableCell>)}
                      </TableRow>
                      <TableRow>
                        <TableCell className=" border-r">Taux d'actualisation</TableCell>
                        {results.years.map((y, i) => <TableCell key={i} className="text-right border-r last:border-r-0">{data.discountRate ?? 12}%</TableCell>)}
                      </TableRow>
                      <TableRow className="font-bold">
                        <TableCell className="text-green-700 dark:text-green-300 underline decoration-double border-r">CASH FLOW ACTUALISÉ</TableCell>
                        {results.years.map((y, i) => <TableCell key={i} className="text-right text-green-700 dark:text-green-300 border-r last:border-r-0">{formatCurrency(y.discountedCashFlow)}</TableCell>)}
                      </TableRow>
                      <TableRow className="font-bold">
                        <TableCell className="text-green-800 dark:text-green-200 border-r">CUMUL CASH FLOW ACTUALISÉ</TableCell>
                        {results.years.map((y, i) => <TableCell key={i} className="text-right text-green-800 dark:text-green-200 border-r last:border-r-0">{formatCurrency(y.cumulativeDiscountedCashFlow)}</TableCell>)}
                      </TableRow>
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>

            {/* TABLEAU D'EXPLOITATION DE L'ANNÉE DE CROISIÈRE */}
            <Card className="border-2 border-green-600 bg-green-500/10 dark:bg-green-500/15">
              <CardHeader className="bg-green-600/10 dark:bg-green-500/10">
                <CardTitle className="text-center text-green-700 dark:text-green-300 uppercase flex items-center justify-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-green-600 dark:text-green-400" />
                  Tableau d'Exploitation de l'Année de Croisière (An {results.summary.cruiseYear})
                </CardTitle>
                <CardDescription className="text-center text-green-600/80 dark:text-green-400/80 italic">
                  Année de stabilité représentative du fonctionnement normal de l'activité
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-6">
                <div className="min-w-0">
                  <Table scrollLabel="Résultats de l’année de croisière, en TND" className="w-full">
                    <TableHeader>
                      <TableRow className="bg-muted/50">
                        <TableHead className="font-bold">Désignation (en TND)</TableHead>
                        <TableHead className="text-right font-bold">Année de Croisière ({results.summary.cruiseYear})</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      <TableRow className="font-bold text-green-700 dark:text-green-300">
                        <TableCell>CHIFFRE D'AFFAIRES (Ventes)</TableCell>
                        <TableCell className="text-right">{formatCurrency(results.summary.cruiseYearData.turnover)}</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell>Achats Matières Premières</TableCell>
                        <TableCell className="text-right">({formatCurrency(results.summary.cruiseYearData.materialsCost)})</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell>Charges de Personnel</TableCell>
                        <TableCell className="text-right">({formatCurrency(results.summary.cruiseYearData.personnelCost)})</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell>Services Extérieurs</TableCell>
                        <TableCell className="text-right">({formatCurrency(results.summary.cruiseYearData.servicesExterieursTotal)})</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell>Autres Services Extérieurs</TableCell>
                        <TableCell className="text-right">({formatCurrency(results.summary.cruiseYearData.autresServicesExterieursTotal)})</TableCell>
                      </TableRow>
                      {results.summary.cruiseYearData.financialCharges > 0 && (
                        <TableRow>
                          <TableCell>Charges Financières</TableCell>
                          <TableCell className="text-right">({formatCurrency(results.summary.cruiseYearData.financialCharges)})</TableCell>
                        </TableRow>
                      )}
                      <TableRow>
                        <TableCell>Amortissements</TableCell>
                        <TableCell className="text-right">({formatCurrency(results.summary.cruiseYearData.amortization)})</TableCell>
                      </TableRow>
                      <TableRow className="font-semibold border-t border-green-200 dark:border-green-500/30">
                        <TableCell>RÉSULTAT AVANT IMPÔT</TableCell>
                        <TableCell className="text-right">{formatCurrency(results.summary.cruiseYearData.preTaxIncome)}</TableCell>
                      </TableRow>
                      <TableRow className="text-muted-foreground text-xs italic">
                        <TableCell>Fiscalité & Impôts</TableCell>
                        <TableCell className="text-right">({formatCurrency(results.summary.cruiseYearData.totalTaxes)})</TableCell>
                      </TableRow>
                      <TableRow className="bg-green-500/15 dark:bg-green-500/20">
                        <TableCell className="text-lg font-bold text-green-800 dark:text-green-200 underline decoration-double">RÉSULTAT NET (BÉNÉFICE)</TableCell>
                        <TableCell className={`text-right text-lg font-bold ${results.summary.cruiseYearData.netResult > 0 ? 'text-green-800 dark:text-green-200' : 'text-red-700 dark:text-red-400'}`}>
                          {formatCurrency(results.summary.cruiseYearData.netResult)}
                        </TableCell>
                      </TableRow>
                      <TableRow className="italic text-muted-foreground bg-green-500/10 dark:bg-green-500/15">
                        <TableCell>Capacité d'Autofinancement (CAF)</TableCell>
                        <TableCell className="text-right font-medium">{formatCurrency(results.summary.cruiseYearData.cashFlow)}</TableCell>
                      </TableRow>
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
            {/* INDICATEURS DE PERFORMANCE GLOBALE */}
            <div className="grid md:grid-cols-2 gap-6">
              <Card className="border-primary/20">
                <CardHeader className="bg-primary/5 pb-3">
                  <CardTitle className="text-sm">Analyse des Coûts (Année Croisière)</CardTitle>
                </CardHeader>
                <CardContent className="pt-4 space-y-3">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Frais Fixes :</span>
                    <span className="font-semibold">{formatCurrency(results.summary.fixedCostsCruise)}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Frais Variables :</span>
                    <span className="font-semibold">{formatCurrency(results.summary.variableCostsCruise)}</span>
                  </div>
                  <div className="flex justify-between text-sm border-t pt-2">
                    <RatioTooltipLabel
                      label="Marge sur Coût Variable :"
                      signification="Ce qui reste des ventes après déduction des charges directement liées à l'activité."
                      formule="(CA − Charges Variables) / CA"
                      className="font-bold text-primary"
                    />
                    <span className="font-bold text-primary">{formatCurrency(results.summary.contributionMarginCruise)}</span>
                  </div>
                  <div className="mt-4 p-3 bg-blue-50 dark:bg-blue-500/10 rounded-lg border border-blue-100 dark:border-blue-500/30 italic text-[11px] text-blue-800 dark:text-blue-200">
                    <RatioTooltipLabel
                      label={`Point Mort (An ${results.summary.cruiseYear}) :`}
                      signification="Niveau d'activité minimum pour couvrir l'intégralité des charges (résultat = 0)."
                      formule="Charges Fixes / Taux de Marge sur Coût Variable"
                      className="font-bold text-blue-900 dark:text-blue-200 not-italic"
                    />{" "}
                    {breakEvenText(results.summary, formatCurrency)}
                    <p className="mt-1">Niveau de ventes minimum en période de croisière pour couvrir toutes les charges.</p>
                  </div>
                </CardContent>
              </Card>

              <Card className="border-primary/20">
                <CardHeader className="bg-primary/5 pb-3">
                  <CardTitle className="text-sm">Indicateurs de Rentabilité Globale</CardTitle>
                </CardHeader>
                <CardContent className="pt-4 space-y-4">
                  <div className="flex justify-between items-center">
                    <div>
                      <RatioTooltipLabel
                        label="VAN (Valeur Actuelle Nette)"
                        signification="Mesure la création de valeur de l'investissement après actualisation des flux. Elle doit être > 0."
                        formule="VAN = Σ [CFt / (1 + i)^t] − I0"
                        className="text-xs text-muted-foreground"
                      />
                      <p className={`text-lg font-bold ${results.summary.van > 0 ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                        {loanInputsComplete(data) ? formatCurrency(results.summary.van) : "Échéancier à vérifier"}
                      </p>
                    </div>
                    <div className="text-right">
                      <RatioTooltipLabel
                        label="TRI"
                        signification="Taux pour lequel la VAN est nulle. Il représente la rentabilité intrinsèque du projet."
                        formule="0 = Σ [CFt / (1 + TRI)^t] − I0"
                        className="text-xs text-muted-foreground justify-end"
                        align="right"
                      />
                      <p className={`text-lg font-bold ${results.summary.roi > 0 ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                        {!loanInputsComplete(data) ? "Échéancier à vérifier" : Number.isFinite(results.summary.roi) ? results.summary.roi.toFixed(2) + "%" : "TRI non calculable"}
                      </p>
                    </div>
                  </div>

                  <div className="p-3 bg-green-50 dark:bg-green-500/10 rounded-lg border border-green-100 dark:border-green-500/30">
                    <RatioTooltipLabel
                      label="Délai de Récupération du Capital"
                      signification="Temps nécessaire pour que les flux de trésorerie cumulés remboursent l'investissement initial."
                      formule="Investissement / Flux Moyens Annuels"
                      className="text-xs font-bold text-green-800 dark:text-green-300 uppercase"
                    />
                    <p className="text-lg font-black text-green-900 dark:text-green-200 mt-1">
                      {results.summary.payback
                        ? `${results.summary.payback.years} Ans et ${results.summary.payback.months} Mois`
                        : (results.summary.totalInvestment > 0 ? "Non récupéré (Déficitaire)" : "0 Ans et 0 Mois")}
                      {results.summary.payback && results.summary.payback.years >= data.projectionYears && (
                        <span className="ml-2 text-[10px] font-normal bg-green-200 dark:bg-green-500/20 text-green-800 dark:text-green-200 px-1.5 py-0.5 rounded uppercase font-sans">Est.</span>
                      )}
                    </p>
                    <p className="text-[10px] text-green-700 dark:text-green-400 italic mt-1">Temps nécessaire pour que les cash-flows remboursent l'investissement initial.</p>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* GRAPHIQUES DU SEUIL DE RENTABILITÉ */}
            <div className="grid md:grid-cols-2 gap-8 mt-10">
              <Card className="p-4 border-blue-100 dark:border-blue-500/30 shadow-md">
                <CardHeader className="p-0 pb-6 border-b mb-6">
                  <CardTitle className="text-base font-bold text-blue-800 dark:text-blue-300 uppercase tracking-wider text-center">Analyse du Seuil de Rentabilité (Point Mort - Croisière)</CardTitle>
                </CardHeader>
                <div className="h-[400px] w-full mt-4">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart accessibilityLayer data={results.cvpData} margin={{ top: 10, right: isMobile ? 12 : 30, left: isMobile ? 0 : 20, bottom: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={chartGridColor} />
                      <XAxis dataKey="percentage" fontSize={12} unit="%" stroke={chartTickColor} tick={{ fill: chartTickColor }} label={{ value: 'Niveau d\'Activité (%)', position: 'insideBottom', offset: -10, fontSize: 10, fill: chartTickColor }} />
                      <YAxis width={isMobile ? 43 : 60} fontSize={12} stroke={chartTickColor} tick={{ fill: chartTickColor }} tickFormatter={(val) => `${(val / 1000).toFixed(0)}k`} />
                      <Tooltip trigger={isMobile ? "click" : "hover"} formatter={(value: number) => formatCurrency(value)} contentStyle={chartTooltipStyle} />
                      <Legend verticalAlign="top" wrapperStyle={{ color: chartTickColor, fontSize: 12 }} />
                      <Area type="monotone" dataKey="revenue" name="Chiffre d'Affaires" stroke="#3B82F6" fill="#3B82F6" fillOpacity={0.1} strokeWidth={2} />
                      <Area type="monotone" dataKey="totalCosts" name="Coûts Totaux (Fixes + Var)" stroke="#EF4444" fill="#EF4444" fillOpacity={0.1} strokeWidth={2} />
                      <Line type="monotone" dataKey="fixedCosts" name="Frais Fixes" stroke="#94A3B8" strokeDasharray="5 5" dot={false} strokeWidth={2} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
                <p className="text-[10px] text-muted-foreground italic text-center mt-4">Le point mort est atteint là où la courbe bleue (CA) croise la courbe rouge (Coûts).</p>
              </Card>

              <Card className="p-4 border-orange-100 dark:border-orange-500/30 shadow-md">
                <CardHeader className="p-0 pb-6 border-b mb-6">
                  <CardTitle className="text-base font-bold text-orange-800 dark:text-orange-300 uppercase tracking-wider text-center">Évolution du Point Mort ({data.projectionYears} Ans)</CardTitle>
                </CardHeader>
                <div className="h-[400px] w-full mt-4">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart accessibilityLayer data={results.breakEvenEvolution} margin={{ top: 10, right: isMobile ? 12 : 30, left: isMobile ? 0 : 20, bottom: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={chartGridColor} />
                      <XAxis dataKey="year" tickFormatter={(val) => `An ${val}`} fontSize={12} stroke={chartTickColor} tick={{ fill: chartTickColor }} />
                      <YAxis width={isMobile ? 43 : 60} fontSize={12} stroke={chartTickColor} tick={{ fill: chartTickColor }} tickFormatter={(val) => `${(val / 1000).toFixed(0)}k`} />
                      <Tooltip trigger={isMobile ? "click" : "hover"} formatter={(value: number) => formatCurrency(value)} contentStyle={chartTooltipStyle} />
                      <Legend verticalAlign="top" wrapperStyle={{ color: chartTickColor, fontSize: 12 }} />
                      <Line type="monotone" dataKey="turnover" name="Chiffre d'Affaires" stroke="#10B981" strokeWidth={3} dot={{ r: 6 }} activeDot={{ r: 8 }} />
                      <Line type="monotone" dataKey="breakEvenPoint" name="CA Critique (Point Mort)" stroke="#F59E0B" strokeWidth={3} strokeDasharray="8 4" dot={{ r: 6 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <p className="text-[10px] text-muted-foreground italic text-center mt-4">Plus l'écart est grand entre le CA (vert) et le CA Critique (orange), plus le projet est sécurisé.</p>
              </Card>
            </div>

            {/* GRAPHIQUES DE RENTABILITÉ */}
            <div className="flex flex-col gap-8 mt-10">
              <Card className="p-4 border-primary/20 shadow-md">
                <CardHeader className="p-0 pb-6 border-b mb-6">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <CardTitle className="text-base font-bold text-primary uppercase tracking-wider">Évolution de la Rentabilité (CA vs Résultat Net)</CardTitle>
                    <div className="flex flex-wrap gap-3 text-xs font-semibold">
                      <div className="flex items-center gap-1.5"><div className="w-3 h-3 rounded-full bg-[#0A192F] dark:bg-primary"></div> CA</div>
                      <div className="flex items-center gap-1.5"><div className="w-3 h-3 rounded-full bg-[#3D6246] dark:bg-secondary"></div> Résultat Net</div>
                    </div>
                  </div>
                </CardHeader>
                <div className="h-[450px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart accessibilityLayer data={operatingYears.map((y, i) => ({ name: `An ${i + 1}`, CA: y.turnover, Net: y.netResult }))} margin={{ top: 20, right: isMobile ? 12 : 30, left: isMobile ? 0 : 20, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={chartGridColor} />
                      <XAxis dataKey="name" fontSize={12} axisLine={false} tickLine={false} dy={10} fontStyle="bold" tick={{ fill: chartTickColor }} />
                      <YAxis width={isMobile ? 43 : 60} fontSize={12} axisLine={false} tickLine={false} tick={{ fill: chartTickColor }} tickFormatter={(val) => `${(val / 1000).toFixed(0)}k`} />
                      <Tooltip
                        trigger={isMobile ? "click" : "hover"}
                        contentStyle={chartTooltipStyle}
                        itemStyle={{ fontWeight: 'bold' }}
                        formatter={(value: number) => [formatCurrency(value), ""]}
                        cursor={{ fill: 'rgba(10, 25, 47, 0.03)' }}
                      />
                      <Bar dataKey="CA" name="Chiffre d'Affaires" fill="#0A192F" radius={[6, 6, 0, 0]} barSize={40} />
                      <Bar dataKey="Net" name="Résultat Net" fill="#3D6246" radius={[6, 6, 0, 0]} barSize={40} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>

              <Card className="p-4 border-primary/20 shadow-md">
                <CardHeader className="p-0 pb-6 border-b mb-6">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <CardTitle className="text-base font-bold text-primary uppercase tracking-wider">Courbe de Récupération & Cash Flow Cumulé</CardTitle>
                    <div className="flex flex-wrap gap-3 text-xs font-semibold">
                      <div className="flex items-center gap-1.5"><div className="w-4 h-4 rounded bg-[#3D6246]/10 border border-[#3D6246]"></div> Flux Cumulés</div>
                      <div className="flex items-center gap-1.5"><div className="w-8 h-0 border-t-2 border-dashed border-[#D9A05B]"></div> Investissement</div>
                    </div>
                  </div>
                </CardHeader>
                <div className="h-[450px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart accessibilityLayer data={results.cumulativeCFSeries.map(s => ({ ...s, name: `An ${s.year}`, investment: results.summary.totalInvestment }))} margin={{ top: 20, right: isMobile ? 12 : 30, left: isMobile ? 0 : 20, bottom: 5 }}>
                      <defs>
                        <linearGradient id="colorCF" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#3D6246" stopOpacity={0.4} />
                          <stop offset="95%" stopColor="#3D6246" stopOpacity={0.05} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={chartGridColor} />
                      <XAxis dataKey="name" fontSize={12} axisLine={false} tickLine={false} dy={10} fontStyle="bold" tick={{ fill: chartTickColor }} />
                      <YAxis width={isMobile ? 43 : 60} fontSize={12} axisLine={false} tickLine={false} tick={{ fill: chartTickColor }} tickFormatter={(val) => `${(val / 1000).toFixed(0)}k`} />
                      <Tooltip
                        trigger={isMobile ? "click" : "hover"}
                        contentStyle={chartTooltipStyle}
                        formatter={(value: number) => [formatCurrency(value), ""]}
                      />
                      <Line type="monotone" dataKey="investment" name="Investissement Initial" stroke="#D9A05B" strokeWidth={3} strokeDasharray="8 8" dot={false} />
                      <Area type="monotone" dataKey="cumulative" name="Cash Flow Cumulé" stroke="#3D6246" fillOpacity={1} fill="url(#colorCF)" strokeWidth={4} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </div>

            <div className="pt-4 text-center">
              <p className="text-xs text-muted-foreground italic">Note: Les projections sont calculées automatiquement sur {data.projectionYears} ans selon les taux de croissance saisis.</p>
            </div>
          </div >
        );
      }

      case 9: // FFOM
        return (
          <div className="space-y-6">
            <div className="grid gap-4 md:grid-cols-2">
              {renderSection("strengths", "Forces", "Points forts")}
              {renderSection("weaknesses", "Faiblesses", "Points faibles")}
              {renderSection("opportunities", "Opportunités", "Marché")}
              {renderSection("threats", "Menaces", "Concurrence")}
            </div>
          </div>
        );

      case 10: // Conclusion
        return (
          <div className="space-y-6">
            {renderSection("creditRationale", "Motif du recours au crédit", "Pourquoi votre projet a-t-il besoin de ce prêt ?", "Confirmez ici le motif général qui figurera dans la rubrique Crédit du dossier bancaire.")}
            {renderSection("conclusion", "Conclusion Générale", "Synthèse globale du projet...", "Une synthèse professionnelle des points clés du projet.")}
            {renderSection("editorAdvice", "Avis du conseiller", "Recommandations et avis technique...", "L’avis critique et les recommandations stratégiques du conseiller.")}

            {data.importedNumberReview?.length > 0 && <section id="imported-number-review" tabIndex={-1} className="space-y-2 rounded-lg border p-4">
              <h3 className="font-semibold">Montants historiques à vérifier</h3>
              <p className="text-sm">Vérifiez la valeur dans son document d’origine. Corrigez le champ dans le formulaire, puis confirmez votre vérification. La valeur d’origine reste dans la sauvegarde.</p>
              {data.importedNumberReview.map((issue, index) => <label key={index} className="flex items-start gap-2 break-all text-sm">
                <input type="checkbox" checked={Boolean(issue.reviewed)} onChange={event => updateField("importedNumberReview",
                  data.importedNumberReview.map((entry, row) => row === index ? { ...entry, reviewed: event.target.checked } : entry))} />
                <span>{issue.source} · {issue.field} · {issue.reason} · {JSON.stringify(issue.value)}</span>
              </label>)}
            </section>}
            <div className="rounded-lg border p-4"><h3 className="font-semibold">Avant la remise à la banque</h3>
              {reviewProject(data).length ? <ul className="mt-2 space-y-1 text-sm">{reviewProject(data).map(issue =>
                <li key={issue.text}><button className="text-left underline underline-offset-2" type="button" onClick={() => setCurrentStep(issue.step)}>Étape {issue.step} · {issue.text}</button></li>
              )}</ul> : <p className="mt-2 text-sm">Les contrôles de saisie sont satisfaits. Relisez le dossier et les pièces justificatives.</p>}
            </div>

            {/* Relecture financière */}
            <div className="mt-6 rounded-xl border bg-[var(--bpg-action-tint)] p-4 sm:p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h4 className="font-semibold text-foreground">Analyse bancaire et relecture</h4>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Rapprochez les besoins, les ressources et les annuités avant la remise du dossier.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <BankingAnalysisDialog data={data} savedReport={auditReport} onSave={setAuditReport} />
                  <AuditDialog businessPlanData={data} />
                </div>
              </div>
            </div>

            <div className="pt-8 flex flex-col items-center justify-center gap-4 border-t mt-8">
              <h3 className="text-lg font-bold">Exporter le dossier</h3>
              <p className="max-w-xl text-center text-sm text-muted-foreground">Le PDF modifiable et le JSON incluent les données de saisie et la relecture enregistrée. Pour partager uniquement le dossier visible, choisissez le PDF de présentation.</p>
              <div className="flex flex-wrap justify-center gap-2">
                {([["pdf", "PDF modifiable"], ["pdf-share", "PDF de présentation"], ["docx", "Word"], ["json", "JSON"]] as const).map(([format, label]) =>
                  <Button key={format} type="button" variant={format === "pdf" ? "default" : "outline"} onClick={() => void handleExportClick(format)}
                    disabled={isExporting !== null || capturingFor !== null} aria-busy={capturingFor === format || isExporting === format} className="gap-2">
                    {capturingFor === format || isExporting === format ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}{label}
                  </Button>)}
              </div>
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  const importDialog = importFile && <Suspense fallback={<p role="status">Ouverture de l’aperçu…</p>}>
    <ProjectImportDialog key={importFile.name + importFile.lastModified} file={importFile} onClose={() => setImportFile(null)}
      currentProject={isDemoActive || draftBlocked ? undefined : { data, auditReport }} onConfirm={applyImportedProject} />
  </Suspense>;
  if (draftBlocked) return <Card className="mx-auto max-w-lg"><CardHeader>
    <CardTitle>Vérifier le brouillon historique</CardTitle>
    <CardDescription>Votre brouillon est conservé sur cet appareil. Vérifiez les données avant de poursuivre la saisie.</CardDescription>
  </CardHeader><CardContent>
    {openedDraft?.pending ? <Button onClick={() => setImportFile(openedDraft.pending)}>Vérifier le brouillon</Button>
      : <label>Charger une sauvegarde du dossier <input type="file" accept=".json,.pdf" onChange={handleImportFile} /></label>}
    {importDialog}
  </CardContent></Card>;

  return (
    <div className="bpg-workspace">
      {importDialog}
      <nav className="bpg-sidebar" aria-label="Étapes du dossier">
        <p className="bpg-eyebrow">Mon dossier</p>
        <p className="bpg-nav-title">{data.projectTitle || "Dossier sans titre"}</p>
        <ol>{STEPS.map(step => <li key={step.id}>
          <button type="button" aria-current={currentStep === step.id ? "step" : undefined} onClick={() => handleStepClick(step.id)}>
            <span>{step.id}</span>{step.title}
          </button>
        </li>)}</ol>
        <label className="bpg-step-mobile">Rubrique
          <select value={currentStep} onChange={event => handleStepClick(Number(event.target.value))}>
            {STEPS.map(step => <option key={step.id} value={step.id}>{step.id}. {step.title}</option>)}
          </select>
        </label>
      </nav>
      <Card className="bpg-editor-card">
        <CardHeader>
          <CardDescription className="bpg-step-caption">Étape {currentStep} sur {STEPS.length}</CardDescription>
          <h1 className="bpg-step-heading">{STEPS[currentStep - 1].title}</h1>
          <PdfSourceLink source={(data as BusinessPlanData & { pdfRecoverySource?: PdfSource }).pdfRecoverySource} />
        </CardHeader>
        <CardContent>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-2 text-xs text-muted-foreground bg-secondary/50 p-2 rounded w-fit">
                <ShieldCheck className="h-3 w-3 text-green-600" />
                <span role="status">{isDemoActive ? "Démonstration" : saveStatus === "saved" ? "Brouillon enregistré sur cet appareil" :
                  saveStatus === "error" ? "Sauvegarde locale indisponible · téléchargez le JSON" :
                  saveStatus === "conflict" ? "Copie séparée enregistrée · retrouvez-la à l’accueil ou téléchargez le JSON" :
                  saveStatus === "paused" ? "Aucune modification à enregistrer" : "Enregistrement…"}</span>
              </div>
              <Button type="button" variant="outline" size="sm" className="gap-2" onClick={exportProject}>
                <Save className="h-4 w-4" />
                Sauvegarder en JSON
              </Button>
              <Button type="button" variant="outline" size="sm" className="gap-2" onClick={importProject}>
                <FolderOpen className="h-4 w-4" />
                Ouvrir un PDF ou un JSON
              </Button>
              {/* Le format est reconnu au contenu (signature PDF), pas a l'extension. */}
              <input
                ref={importInputRef}
                type="file"
                accept=".json,.pdf,application/json,application/pdf"
                className="hidden"
                onChange={handleImportFile}
              />
            </div>
            <AISettings />
          </div>
          {/* Demo Mode Warning Banner */}
          {isDemoActive && (
            <div className="mb-4 flex flex-col sm:flex-row items-start sm:items-center gap-3 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-700 px-4 py-3">
              <div className="flex items-start gap-2 flex-1">
                <div>
                  <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">Dossier de démonstration</p>
                  <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">
                    Vous explorez <strong>Atelier Atlas</strong> avec des données fictives. Vos essais dans cet exemple sont temporaires.
                  </p>
                </div>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={onExitDemoMode}>
                Quitter l’exemple
              </Button>
            </div>
          )}
          {renderStep()}
          <div className="bpg-form-navigation mt-8 grid grid-cols-2 items-center gap-3 border-t pt-5 md:grid-cols-3">
            <Button type="button" variant="outline" className="justify-self-start" onClick={prevStep} disabled={currentStep === 1}>
              <ArrowLeft /> Précédent
            </Button>
            <nav aria-label="Accès direct aux étapes" className="hidden min-w-0 flex-wrap justify-center md:flex">
              {STEPS.map(step => (
                <button key={step.id} type="button" aria-label={step.title} title={step.title}
                  aria-current={currentStep === step.id ? "step" : undefined}
                  className="bpg-step-shortcut grid min-h-6 min-w-5 place-items-center rounded"
                  onClick={() => handleStepClick(step.id)}><span aria-hidden="true" /></button>
              ))}
            </nav>
            {currentStep < STEPS.length ? (
              <Button type="button" className="justify-self-end" onClick={nextStep}>
                Suivant <ArrowRight />
              </Button>
            ) : (
              <span className="justify-self-end text-right text-sm text-muted-foreground">Dernière étape</span>
            )}
          </div>
        </CardContent>
      </Card>


      {/* Hidden Charts for Export Capture */}
      {
        capturingFor !== null && capturingFor !== "json" && (
          <div
            ref={chartContainerRef}
            style={{ position: 'absolute', top: '-9999px', left: '-9999px', width: '800px', background: 'white', padding: '20px' }}
          >
            {(() => {
              const results = calculateOperatingResults(data);

              return (
                <>
                  <div id="chart-breakeven" className="w-[800px] h-[400px] bg-white p-4">
                    <h3 className="text-center font-bold mb-2">Seuil de Rentabilité</h3>
                    <ResponsiveContainer width="100%" height={336}>
                      <AreaChart data={results.cvpData} margin={{ top: 10, right: 30, left: 20, bottom: 20 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                        <XAxis dataKey="percentage" fontSize={12} unit="%" />
                        <YAxis fontSize={12} />
                        <Legend />
                        <Area isAnimationActive={false} type="monotone" dataKey="revenue" name="Chiffre d'Affaires" stroke="#3B82F6" fill="#3B82F6" fillOpacity={0.1} strokeWidth={2} />
                        <Area isAnimationActive={false} type="monotone" dataKey="totalCosts" name="Coûts Totaux" stroke="#EF4444" fill="#EF4444" fillOpacity={0.1} strokeWidth={2} />
                        <Line isAnimationActive={false} type="monotone" dataKey="fixedCosts" name="Frais Fixes" stroke="#94A3B8" strokeDasharray="5 5" dot={false} strokeWidth={2} />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>

                  <div id="chart-evolution" className="w-[800px] h-[400px] bg-white p-4">
                    <h3 className="text-center font-bold mb-2">Évolution du Point Mort</h3>
                    <ResponsiveContainer width="100%" height={336}>
                      <LineChart data={results.breakEvenEvolution} margin={{ top: 10, right: 30, left: 20, bottom: 20 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                        <XAxis dataKey="year" />
                        <YAxis />
                        <Legend />
                        <Line isAnimationActive={false} type="monotone" dataKey="turnover" name="Chiffre d'Affaires" stroke="#10B981" strokeWidth={3} dot={{ r: 6 }} />
                        <Line isAnimationActive={false} type="monotone" dataKey="breakEvenPoint" name="Point Mort" stroke="#F59E0B" strokeWidth={3} strokeDasharray="8 4" dot={{ r: 6 }} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>

                  <div id="chart-profitability" className="w-[800px] h-[400px] bg-white p-4">
                    <h3 className="text-center font-bold mb-2">Rentabilité</h3>
                    <ResponsiveContainer width="100%" height={336}>
                      <BarChart data={data.includeYearZero ? results.years.slice(1).map((y, i) => ({ name: `An ${i + 1}`, CA: y.turnover, Net: y.netResult })) : results.years.map((y, i) => ({ name: `An ${i + 1}`, CA: y.turnover, Net: y.netResult }))} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                        <XAxis dataKey="name" />
                        <YAxis />
                        <Legend />
                        <Bar isAnimationActive={false} dataKey="CA" name="Chiffre d'Affaires" fill="#3B82F6" barSize={40} />
                        <Bar isAnimationActive={false} dataKey="Net" name="Résultat Net" fill="#10B981" barSize={40} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  <div id="chart-cashflow" className="w-[800px] h-[400px] bg-white p-4">
                    <h3 className="text-center font-bold mb-2">Cash Flow Cumulé</h3>
                    <ResponsiveContainer width="100%" height={336}>
                      <AreaChart data={results.cumulativeCFSeries.map(s => ({ ...s, name: `An ${s.year}`, investment: results.summary.totalInvestment }))} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                        <XAxis dataKey="name" />
                        <YAxis />
                        <Legend />
                        <Line isAnimationActive={false} type="monotone" dataKey="investment" name="Investissement" stroke="#EF4444" strokeWidth={3} strokeDasharray="8 8" dot={false} />
                        <Area isAnimationActive={false} type="monotone" dataKey="cumulative" name="Cash Flow Cumulé" stroke="#059669" fillOpacity={0.3} strokeWidth={4} />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </>
              );
            })()}
          </div>
        )
      }
    </div>
  );
}
