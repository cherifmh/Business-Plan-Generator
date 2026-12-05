import { FiscalProjection } from "./FiscalProjection";
import { fiscalText } from "@/i18n/fiscalMessages";
import { createTranslator } from "@/i18n/messages";
import { amortizationDecreeLabel, amortizationLabel } from "@/i18n/amortization";

import { ChangeEvent, lazy, Suspense, useState, useEffect, useRef } from "react";
import { reviewProject, tnd } from "@/utils/projectReview";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { useIsMobile } from "@/hooks/use-mobile";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { stepsForModel, readProjectStep, saveProjectStep } from "@/data/projectSteps";
import { CreditWorkspace } from "./CreditWorkspace";
import { OptionalAmount } from "@/components/ui/optional-amount";
import { BusinessPlanData, ExportFormat, DiplomaItem, ExperienceItem, EquipmentItem, ExistingEquipmentItem, PersonnelItem, RawMaterialItem, ProductItem, ExternalCharges, YearlyResults } from "@/types/businessPlan";
import { createDemoProject } from "@/data/demoData";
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
  durationFromRate,
  effectiveAmortizationDuration,
  effectiveAmortizationRate,
  getAmortizationCategory,
  rateFromDuration,
} from "@/data/amortizationCategories";
import { aiManager, grantAIConsent, revokeAIConsent } from "@/lib/ai/manager";
import { classifyEquipment, classifyEquipmentLocally } from "@/lib/ai/equipmentClassifier";
import { createProjectBackup, detailedCreditOutsideModel, isSimplified, studyModel } from "@/data/projectModel";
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
import { useFixedText, useLanguage, useMessages } from "@/i18n/languageContext";
import { hasValidSimplifiedConclusion } from "@/lib/ai/sectionDraft";
import { simplifiedTranslator } from "@/i18n/simplifiedMessages";
import { OperatingAssumptions, OptionalStudyAmount, SimplifiedInvestmentTables, SimplifiedOperatingFields, SimplifiedRisks, StudyThreshold } from "./SimplifiedStudyFields";
import { projectLanguage } from "@/i18n/language";
import { likelyDifferentLanguage } from "@/i18n/projectText";
import { sectionCatalogue } from "@/lib/ai/sectionCatalogue";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";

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

const exportTextFields = {
  loanJustification: "legacyLoanRationale",
  marketingStrategy: "legacyMarketing",
  projectAdvantages: "advantages",
  projectAuthorizations: "authorizations",
  btsCreditDetails: "btsCreditDetails",
  bankCreditDetails: "bankCreditDetails",
  guaranteesDetails: "guaranteeDetails",
} as const;

const ProjectImportDialog = lazy(() => import("./ProjectImportDialog"));

interface BusinessPlanFormProps {
  onExport: (data: BusinessPlanData, format: ExportFormat, auditReport?: string | null) => void | Promise<void>;
  isExporting: ExportFormat | null;
  initialValues?: BusinessPlanData;
  initialAuditReport?: string | null;
  expectedDraft?: string | null;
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
  const localized = useMessages();
  return (
    <span className={`inline-flex items-center gap-1 ${className}`}>
      <span>{label}</span>
      <Popover>
        <PopoverTrigger asChild>
          <button type="button" aria-label={localized("businessPlanForm_aide_pour_v1", { v1: label })}
            className="grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground">
            <CircleHelp className="size-4" />
          </button>
        </PopoverTrigger>
        <PopoverContent side="top" align={align === "right" ? "end" : "start"} collisionPadding={8}
          className="w-80 max-w-[calc(100vw-1rem)] space-y-1 text-sm">
          <p><strong>{localized("businessPlanForm_signification")}</strong> {signification}</p>
          {formule && <p><strong>{localized("businessPlanForm_formule")}</strong> {formule}</p>}
        </PopoverContent>
      </Popover>
    </span>
  );
}

function readDemoModel() {
  try { return studyModel(sessionStorage.getItem("bpg_demo_model")); } catch { return "bts_detailed"; }
}

export function BusinessPlanForm({ onExport, isExporting, initialValues, initialAuditReport, expectedDraft, isDemoMode = false, onExitDemoMode, onImportExitDemo }: BusinessPlanFormProps) {
  const localized = useMessages();
  const { language } = useLanguage();
  const fixedText = useFixedText();
  const [currentStep, setCurrentStep] = useState(() => {
    if (initialValues && !isDemoMode) return 1;
    if (!isDemoMode) {
      try { return readDraftRecord(localStorage)?.step ?? readProjectStep(); } catch { /* Ancien brouillon illisible. */ }
    }
    return readProjectStep(isDemoMode);
  });

  useEffect(() => {
    saveProjectStep(currentStep, isDemoMode);
  }, [currentStep, isDemoMode]);
  const [openedDraft] = useState(() => initialValues || isDemoMode ? undefined : readProjectDraft());
  const [data, setData] = useState<BusinessPlanData>(initialValues ?? (isDemoMode ? createDemoProject(language, readDemoModel()) : openedDraft?.data ?? initialData));
  const simplified = isSimplified(data);
  const s = simplifiedTranslator(language);
  const steps = stepsForModel(data.studyModel);
  const stepIndex = Math.max(0, steps.findIndex(step => step.id === currentStep));
  const stepName = (step: (typeof steps)[number]) => step.message ? s(step.message) : fixedText(step.title);
  const stepNumber = (id: number) => Math.max(0, steps.findIndex(step => step.id === id)) + 1;
  const [auditReport, setAuditReport] = useState<string | null>(initialAuditReport ?? openedDraft?.audit ?? null);
  const [importFile, setImportFile] = useState<File | null>(openedDraft?.pending ?? null);
  const [draftBlocked, setDraftBlocked] = useState(Boolean(openedDraft?.pending || openedDraft?.damaged));
  const [capturingFor, setCapturingFor] = useState<ExportFormat | null>(null);
  const [mixedExport, setMixedExport] = useState<ExportFormat | null>(null);
  const documentLanguage = projectLanguage(data.documentLanguage);
  const documentMessage = createTranslator(documentLanguage);
  const mixedSections = mixedExport ? mixedLanguageSections() : [];

  function mixedLanguageSections() {
    return [
      ...(Object.keys(sectionCatalogue) as Array<keyof typeof sectionCatalogue>)
        .map(field => ({ field, label: fixedText(sectionCatalogue[field].label) })),
      ...(Object.keys(exportTextFields) as Array<keyof typeof exportTextFields>)
        .map(field => ({ field, label: localized(exportTextFields[field]) })),
    ].filter(({ field }) => {
      const nested = field === "premisesNeeds" || field === "extensionDescription";
      return likelyDifferentLanguage((nested ? data.simplified?.[field] : data[field]) ?? "", documentLanguage);
    });
  }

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

  const saveStatus = useProjectAutosave(data, auditReport, currentStep, isDemoActive || draftBlocked, Boolean(initialValues), expectedDraft);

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
    toast.success(localized("businessPlanForm_champs_narratifs_effaces_vous_pouvez_maintenan"));
  };

  const handleExportClick = async (format: ExportFormat, keepMixedText = false) => {
    if (capturingFor || isExporting) return;
    if (format === "pdf-share" || format === "docx") {
      if (simplified && !hasValidSimplifiedConclusion(data.conclusion, documentLanguage)) {
        toast.error(s("conclusionReview"));
        setCurrentStep(10);
        document.getElementById("conclusion")?.focus();
        return;
      }
      if (!equipmentInputsComplete(data.equipments || [])) {
        toast.error(localized("businessPlanForm_completez_les_investissements_avant_de_prepare"));
        setCurrentStep(6);
        return;
      }
      if (data.importedNumberReview?.some(issue => !issue.reviewed)) {
        toast.error(localized("businessPlanForm_verifiez_les_montants_historiques_signales_dan"));
        document.getElementById("imported-number-review")?.focus();
        return;
      }
      if (!simplified && detailedCreditOutsideModel(data.bankLoan ?? 0) && !data.historicalProject) {
        toast.error(localized("businessPlanForm_ce_modele_de_presentation_concerne_les_credits"));
        return;
      }
      if ((data.bankLoan ?? 0) > 0 && !data.creditRationale?.trim()) {
        toast.error(localized("businessPlanForm_confirmez_le_motif_du_recours_au_credit_dans_c"));
        setCurrentStep(4);
        return;
      }
    }
    if (format !== "json" && !keepMixedText && mixedLanguageSections().length) {
      setMixedExport(format);
      return;
    }
    setCapturingFor(format);
    try {
      const images: NonNullable<BusinessPlanData["chartImages"]> = {};
      if (!simplified && format !== "json") {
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
          toast.warning(localized("businessPlanForm_certains_graphiques_sont_indisponibles_les_tab"));
        }
      }
      await onExport({ ...data, chartImages: images }, format, auditReport);
    } catch {
      toast.error(localized("businessPlanForm_l_export_a_echoue_le_bouton_enregistrer_le_pro"));
    } finally {
      setCapturingFor(null);
    }
  };

  const updateField = <K extends keyof BusinessPlanData>(
    field: K,
    value: BusinessPlanData[K]
  ) => {
    setData(prev => {
      if (field === "workingCapital") return { ...prev, [field]: value, workingCapitalConfirmed: false };
      if (field === "cruiseYear") return { ...prev, [field]: value, cruiseYearMode: "manual" };
      return { ...prev, [field]: value };
    });
  };

  const updateSimplified = <K extends keyof NonNullable<BusinessPlanData["simplified"]>>(
    field: K, value: NonNullable<BusinessPlanData["simplified"]>[K],
  ) => setData(prev => ({ ...prev, simplified: { ...prev.simplified, [field]: value } }));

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
    toast.success(localized("businessPlanForm_dossier_charge_vous_pouvez_le_modifier"));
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
    field: keyof BusinessPlanData | "premisesNeeds" | "extensionDescription",
    label: string,
    placeholder: string,
    description?: string,
    context?: string
  ) => {
    const nested = field === "premisesNeeds" || field === "extensionDescription";
    const change = (val: string) => nested ? updateSimplified(field, val) : updateField(field, val);
    return <SectionGenerator
      id={field}
      label={label}
      value={(nested ? data.simplified?.[field] ?? "" : data[field]) as string}
      onChange={change}
      placeholder={placeholder}
      description={description}
      context={context}
      businessPlanData={data}
      isDemoMode={isDemoActive}
      onAcceptTranslation={translation => setData(previous => ({
        ...previous,
        ...(nested ? { simplified: { ...previous.simplified, [field]: translation.text } } : { [field]: translation.text }),
        acceptedTranslations: {
          ...previous.acceptedTranslations,
          [field]: [...(previous.acceptedTranslations?.[field] ?? []), translation],
        },
      }))}
    />;
  };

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
          localized("equipmentSend", { name, provider: aiManager.getActiveProvider().name })
        );
        if (!permitted) return false;
        grantAIConsent(provider, "equipment");
        try { result = await classifyEquipment(name); }
        finally { revokeAIConsent(provider, "equipment"); }
      }
      if (!result) return false;
      const category = getAmortizationCategory(result.categoryId);
      if (!category || !window.confirm(
        localized("equipmentApply", { name, category: amortizationLabel(category, language), rate: category.rate })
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
      toast.info(localized("businessPlanForm_aucun_equipement_a_classer_toutes_les_lignes_o"));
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
        localized("businessPlanForm_v1_v2_categorie_s_validee_s_selon_le_decret_20", { v1: detected, v2: targets.length })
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
        <span title={localized("businessPlanForm_detection_de_la_categorie_en_cours")}>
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
            ? localized("businessPlanForm_categorie_proposee_par_l_ia_modifiable_dans_la")
            : localized("businessPlanForm_categorie_proposee_automatiquement_modifiable")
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
    const next = steps[stepIndex + 1];
    if (next) setCurrentStep(next.id);
  };
  const prevStep = () => { if (stepIndex > 0) setCurrentStep(steps[stepIndex - 1].id); };

  const handleStepClick = (stepId: number) => {
    setCurrentStep(stepId);
  };

  const renderStep = () => {
    const currency = new Intl.NumberFormat("fr-TN", { style: "currency", currency: "TND" });
    const formatCurrency = (amount: number | null) => {
      if (amount === null || !Number.isFinite(amount)) return localized("notCalculable");
      const text = currency.format(amount);
      return language === "ar" ? text.replace(/DT$/u, "د.ت") : text;
    };
    switch (steps[stepIndex].id) {
      case 1: // Promoter
        return (
          <div className="space-y-6">
            <h3 className="font-semibold text-lg border-b pb-2">{localized("businessPlanForm_informations_personnelles")}</h3>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="promoterName">{localized("businessPlanForm_nom_prenom_raison_sociale")}</Label>
                <Input id="promoterName" value={data.promoterName} onChange={(e) => updateField("promoterName", e.target.value)} />
              </div>
              <div className="space-y-2 grid grid-cols-2 gap-2">
                <div><Label>{localized("businessPlanForm_date_de_naissance")}</Label><Input type="date" value={data.promoterBirthDate} onChange={(e) => updateField("promoterBirthDate", e.target.value)} /></div>
                <div><Label>{localized("businessPlanForm_lieu_de_naissance")}</Label><Input value={data.promoterBirthPlace} onChange={(e) => updateField("promoterBirthPlace", e.target.value)} /></div>
              </div>
              <div className="space-y-2 grid grid-cols-2 gap-2">
                <div><Label>{localized("businessPlanForm_n_cin")}</Label><Input value={data.promoterCin} onChange={(e) => updateField("promoterCin", e.target.value)} /></div>
                <div><Label>{localized("businessPlanForm_date_de_livraison")}</Label><Input type="date" value={data.promoterCinDate} onChange={(e) => updateField("promoterCinDate", e.target.value)} /></div>
              </div>
              {simplified && <label className="grid gap-1 text-sm">{s("nationalIdentifier")}
                <Input value={data.simplified?.nationalIdentifier ?? ""} onChange={event => updateSimplified("nationalIdentifier", event.target.value)} />
              </label>}
              <div className="space-y-2"><Label>{localized("businessPlanForm_adresse_personnelle")}</Label><Input value={data.promoterAddress} onChange={(e) => updateField("promoterAddress", e.target.value)} /></div>
              <div className="space-y-2"><Label>{localized("businessPlanForm_telephone")}</Label><Input value={data.promoterPhone} onChange={(e) => updateField("promoterPhone", e.target.value)} /></div>
              <div className="space-y-2"><Label>{localized("businessPlanForm_email")}</Label><Input type="email" value={data.promoterEmail || ""} onChange={(e) => updateField("promoterEmail", e.target.value)} /></div>
            </div>

            <h3 className="font-semibold text-lg border-b pb-2 pt-4">{localized("businessPlanForm_situation_instruction")}</h3>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label>{localized("businessPlanForm_niveau_d_instruction")}</Label>
                <Select value={data.promoterEducationLevel} onValueChange={(v) => updateField("promoterEducationLevel", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="universitaire">{localized("businessPlanForm_universitaire")}</SelectItem>
                    <SelectItem value="formation_professionnelle">{localized("businessPlanForm_formation_professionnelle")}</SelectItem>
                    <SelectItem value="secondaire">{localized("businessPlanForm_secondaire")}</SelectItem>
                    <SelectItem value="primaire">{localized("businessPlanForm_primaire")}</SelectItem>
                    <SelectItem value="autres">{localized("businessPlanForm_autres")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2 grid grid-cols-2 gap-2">
                <div><Label>{localized("businessPlanForm_diplome")}</Label><Input value={data.promoterDiploma} onChange={(e) => updateField("promoterDiploma", e.target.value)} /></div>
                <div><Label>{localized("businessPlanForm_annee")}</Label><Input value={data.promoterDiplomaYear} onChange={(e) => updateField("promoterDiplomaYear", e.target.value)} /></div>
              </div>
              <div className="space-y-2">
                <Label>{localized("businessPlanForm_situation_familiale")}</Label>
                <Select value={data.promoterMaritalStatus} onValueChange={(v) => updateField("promoterMaritalStatus", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="celibataire">{localized("businessPlanForm_celibataire")}</SelectItem><SelectItem value="marie">{localized("businessPlanForm_marie_e")}</SelectItem><SelectItem value="veuf">{localized("businessPlanForm_veuf_ve")}</SelectItem><SelectItem value="divorce">{localized("businessPlanForm_divorce_e")}</SelectItem></SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>{localized("businessPlanForm_service_militaire")}</Label>
                <Select value={data.promoterMilitaryService} onValueChange={(v) => updateField("promoterMilitaryService", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="accompli">{localized("businessPlanForm_accompli")}</SelectItem><SelectItem value="non_accompli">{localized("businessPlanForm_non_accompli")}</SelectItem><SelectItem value="non_obligatoire">{localized("businessPlanForm_non_obligatoire")}</SelectItem></SelectContent>
                </Select>
              </div>
            </div>

            <h3 className="font-semibold text-lg border-b pb-2 pt-4">{localized("businessPlanForm_informations_financieres")}</h3>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label>{localized("businessPlanForm_logement")}</Label>
                <Select value={data.promoterHousingStatus} onValueChange={(v) => updateField("promoterHousingStatus", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="propriete">{localized("businessPlanForm_propriete")}</SelectItem><SelectItem value="location">{localized("businessPlanForm_location")}</SelectItem><SelectItem value="famille">{localized("businessPlanForm_famille")}</SelectItem></SelectContent>
                </Select>
              </div>
              {simplified && <>
                {([
                  ...(data.promoterMaritalStatus === "celibataire" ? [["fatherOccupation", "promoterFatherFunction"], ["motherOccupation", "promoterMotherFunction"]] as const : []),
                  ...(data.promoterMaritalStatus === "marie" ? [["spouseOccupation", "promoterSpouseFunction"]] as const : []),
                  ["additionalResources", "promoterOtherResources"], ["personalCharges", "promoterOtherCharges"], ["guarantees", "promoterGuarantee"],
                ] as const).map(([label, key]) => <label key={key} className="grid gap-1 text-sm">{s(label)}
                  <Input value={data[key] ?? ""} onChange={event => updateField(key, event.target.value)} />
                </label>)}
                {([
                  ...(data.promoterMaritalStatus === "celibataire" ? [["fatherIncome", "promoterFatherIncome"], ["motherIncome", "promoterMotherIncome"]] as const : []),
                  ...(data.promoterMaritalStatus === "marie" ? [["spouseIncome", "promoterSpouseIncome"]] as const : []),
                  ...(data.promoterHousingStatus === "location" ? [["housingRent", "promoterRentAmount"]] as const : []),
                  ["additionalIncome", "promoterOtherResourcesAmount"], ["personalAmount", "promoterOtherChargesAmount"],
                ] as const).map(([label, key]) => <OptionalStudyAmount key={key} label={s(label)} value={data[key]} min={0}
                  update={value => updateField(key, value)} />)}
              </>}
            </div>
          </div>
        );

      case 2: // Qualifications
        return (
          <div className="space-y-6">
            <div className="space-y-4 border p-4 rounded-md">
              <div className="flex items-center gap-2">
                <Switch checked={data.hasScientificQualifications} onCheckedChange={(c) => updateField("hasScientificQualifications", c)} />
                <Label className="font-semibold text-base">{localized("businessPlanForm_qualifications_scientifiques")}</Label>
              </div>
              {data.hasScientificQualifications && (
                <div className="space-y-3">
                  {data.scientificDiplomas.map((diploma, index) => (
                    <div key={index} className="flex gap-2 items-end">
                      <div className="grid grid-cols-3 gap-2 flex-1">
                        <div><Label className="text-xs">{localized("businessPlanForm_diplome")}</Label><Input value={diploma.diplomaName} onChange={(e) => updateScientificDiploma(index, 'diplomaName', e.target.value)} /></div>
                        <div><Label className="text-xs">{localized("businessPlanForm_organisme")}</Label><Input value={diploma.institution} onChange={(e) => updateScientificDiploma(index, 'institution', e.target.value)} /></div>
                        <div><Label className="text-xs">{localized("businessPlanForm_annee")}</Label><Input value={diploma.yearObtained} onChange={(e) => updateScientificDiploma(index, 'yearObtained', e.target.value)} /></div>
                      </div>
                      <Button aria-label={localized("businessPlanForm_supprimer_ce_diplome")} variant="dangerGhost" size="icon" onClick={() => removeScientificDiploma(index)}><Trash2 className="h-4 w-4" /></Button>
                    </div>
                  ))}
                  <Button variant="outline" size="sm" onClick={addScientificDiploma}><Plus className="h-4 w-4 mr-2" /> {localized("businessPlanForm_ajouter")}</Button>
                </div>
              )}
            </div>

            <div className="space-y-4 border p-4 rounded-md">
              <div className="flex items-center gap-2">
                <Switch checked={data.hasProfessionalQualifications} onCheckedChange={(c) => updateField("hasProfessionalQualifications", c)} />
                <Label className="font-semibold text-base">{localized("businessPlanForm_qualifications_professionnelles")}</Label>
              </div>
              {data.hasProfessionalQualifications && (
                <div className="space-y-3">
                  {data.professionalDiplomas.map((diploma, index) => (
                    <div key={index} className="flex gap-2 items-end">
                      <div className="grid grid-cols-3 gap-2 flex-1">
                        <div><Label className="text-xs">{localized("businessPlanForm_diplome")}</Label><Input value={diploma.diplomaName} onChange={(e) => updateProfessionalDiploma(index, 'diplomaName', e.target.value)} /></div>
                        <div><Label className="text-xs">{localized("businessPlanForm_organisme")}</Label><Input value={diploma.institution} onChange={(e) => updateProfessionalDiploma(index, 'institution', e.target.value)} /></div>
                        <div><Label className="text-xs">{localized("businessPlanForm_annee")}</Label><Input value={diploma.yearObtained} onChange={(e) => updateProfessionalDiploma(index, 'yearObtained', e.target.value)} /></div>
                      </div>
                      <Button aria-label={localized("businessPlanForm_supprimer_ce_diplome")} variant="dangerGhost" size="icon" onClick={() => removeProfessionalDiploma(index)}><Trash2 className="h-4 w-4" /></Button>
                    </div>
                  ))}
                  <Button variant="outline" size="sm" onClick={addProfessionalDiploma}><Plus className="h-4 w-4 mr-2" /> {localized("businessPlanForm_ajouter")}</Button>
                </div>
              )}
            </div>

            <div className="space-y-4 border p-4 rounded-md">
              <Label className="font-semibold text-base">{localized("businessPlanForm_formations_complementaires")}</Label>
              <div className="flex flex-wrap gap-4">
                {["CEFE", "CREE", "GERME", "MORAINE"].map((t) => (
                  <div key={t} className="flex items-center gap-2"><Checkbox checked={data.trainings?.includes(t)} onCheckedChange={() => toggleTraining(t)} /><Label>{fixedText(t)}</Label></div>
                ))}
                <div className="w-full pt-2">
                  <Label className="text-sm font-medium mb-2 block">{localized("businessPlanForm_autres_2")}</Label>
                  <div className="space-y-2">
                    {(data.otherTrainings || []).map((other, index) => (
                      <div key={index} className="flex gap-2 items-center">
                        <Input value={other} onChange={(e) => updateOtherTraining(index, e.target.value)} className="max-w-md" />
                        <Button aria-label={localized("businessPlanForm_supprimer_cette_formation")} variant="dangerGhost" size="icon" onClick={() => removeOtherTraining(index)}><Trash2 className="h-4 w-4" /></Button>
                      </div>
                    ))}
                    <Button variant="outline" size="sm" onClick={addOtherTraining}><Plus className="h-4 w-4 mr-2" /> {localized("businessPlanForm_ajouter_autre")}</Button>
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-4 border p-4 rounded-md">
              <div className="flex items-center gap-2">
                <Switch checked={data.hasExperience} onCheckedChange={(c) => updateField("hasExperience", c)} />
                <Label className="font-semibold text-base">{localized("businessPlanForm_experience_professionnelle")} {data.hasExperience ? "" : localized("businessPlanForm_non")}</Label>
              </div>
              {data.hasExperience && (
                <div className="space-y-4">
                  <div className="w-1/3"><Label>{localized("businessPlanForm_annees_d_experience")}</Label><Input type="number" value={data.experienceYears} onChange={(e) => updateField('experienceYears', Number(e.target.value))} /></div>
                  <div className="space-y-3">
                    {data.experienceItems.map((item, index) => (
                      <div key={index} className="flex gap-2 items-end p-2 bg-secondary/10 rounded-md">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 flex-1">
                          <div><Label className="text-xs">{localized("businessPlanForm_poste")}</Label><Input value={item.position} onChange={(e) => updateExperienceItem(index, 'position', e.target.value)} /></div>
                          <div><Label className="text-xs">{localized("businessPlanForm_organisme")}</Label><Input value={item.institution} onChange={(e) => updateExperienceItem(index, 'institution', e.target.value)} /></div>
                          <div className="flex gap-2">
                            <div className="flex-1"><Label className="text-xs">{localized("businessPlanForm_duree")}</Label><Input value={item.duration} onChange={(e) => updateExperienceItem(index, 'duration', e.target.value)} /></div>
                            <div className="flex-1"><Label className="text-xs">{localized("businessPlanForm_annee")}</Label><Input value={item.startDate} onChange={(e) => updateExperienceItem(index, 'startDate', e.target.value)} /></div>
                          </div>
                        </div>
                        <Button aria-label={localized("businessPlanForm_supprimer_cette_experience")} variant="dangerGhost" size="icon" onClick={() => removeExperienceItem(index)}><Trash2 className="h-4 w-4" /></Button>
                      </div>
                    ))}
                    <Button variant="outline" size="sm" onClick={addExperienceItem}><Plus className="h-4 w-4 mr-2" /> {localized("businessPlanForm_ajouter_experience")}</Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        );

      case 3: // Projet
        return (
          <div className="space-y-6">
            <h3 className="font-semibold text-lg border-b pb-2">{localized("businessPlanForm_activite_projet")}</h3>
            <div className="space-y-4">
              <div className="space-y-2"><Label>{localized("businessPlanForm_titre_du_projet")}</Label><Input value={data.projectTitle} onChange={(e) => updateField("projectTitle", e.target.value)} /></div>
              {renderSection("projectDescription", localized("businessPlanForm_description_de_l_activite"), localized("businessPlanForm_en_quoi_consiste_votre_projet"))}
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label>{localized("businessPlanForm_secteur_du_projet_obligatoire")}</Label>
                <Select value={data.projectSector || ""} onValueChange={(v) => updateField("projectSector", v as BusinessPlanData["projectSector"])}>
                  <SelectTrigger><SelectValue placeholder={localized("businessPlanForm_choisir")} /></SelectTrigger>
                  <SelectContent>
                    {["Commerce", "Industrie", "Services", "Agriculture", "Artisanat", "Freelance", "Startup"].map(v => (
                      <SelectItem key={v} value={v}>{fixedText(v)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>{localized("businessPlanForm_type_d_activite_obligatoire")}</Label>
                <Select value={data.activityType || ""} onValueChange={(v) => updateField("activityType", v as BusinessPlanData["activityType"])}>
                  <SelectTrigger><SelectValue placeholder={localized("businessPlanForm_choisir")} /></SelectTrigger>
                  <SelectContent>
                    {["Vente de produits", "Prestation de service", "Activité digitale", "Production"].map(v => (
                      <SelectItem key={v} value={v}>{fixedText(v)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>{localized("businessPlanForm_modele_de_revenus_obligatoire")}</Label>
                <Select value={data.revenueModel || ""} onValueChange={(v) => updateField("revenueModel", v as BusinessPlanData["revenueModel"])}>
                  <SelectTrigger><SelectValue placeholder={localized("businessPlanForm_choisir")} /></SelectTrigger>
                  <SelectContent>
                    {["Vente ponctuelle", "Abonnement", "Commission", "Mixte"].map(v => (
                      <SelectItem key={v} value={v}>{fixedText(v)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>{localized("businessPlanForm_canal_de_vente_obligatoire")}</Label>
                <Select value={data.salesChannel || ""} onValueChange={(v) => updateField("salesChannel", v as BusinessPlanData["salesChannel"])}>
                  <SelectTrigger><SelectValue placeholder={localized("businessPlanForm_choisir")} /></SelectTrigger>
                  <SelectContent>
                    {["Physique", "En ligne", "Hybride"].map(v => (
                      <SelectItem key={v} value={v}>{fixedText(v)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>{localized("businessPlanForm_type_de_client_obligatoire")}</Label>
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
                {localized("businessPlanForm_les_champs_secteur_activite_revenus_canal_clie")}
              </div>
            )}
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2"><Label>{localized("businessPlanForm_nature")}</Label><Select value={data.projectNature} onValueChange={(v) => updateField("projectNature", v)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="creation">{localized("businessPlanForm_creation")}</SelectItem><SelectItem value="extension">{localized("businessPlanForm_extension")}</SelectItem></SelectContent></Select></div>
              <div className="space-y-2"><Label>{localized("businessPlanForm_forme_juridique")}</Label><Select value={data.legalStructure} onValueChange={(v) => updateField("legalStructure", v)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="PP">PP</SelectItem><SelectItem value="SUARL">SUARL</SelectItem><SelectItem value="SARL">SARL</SelectItem><SelectItem value="SA">SA</SelectItem><SelectItem value="Auto entrepreneur">{localized("businessPlanForm_auto_entrepreneur")}</SelectItem></SelectContent></Select></div>
              <div className="space-y-2"><Label>{localized("businessPlanForm_lieu")}</Label><Input value={data.projectLocation} onChange={(e) => updateField("projectLocation", e.target.value)} /></div>
              <div className="space-y-2"><Label>{localized("businessPlanForm_superficie_m")}</Label><MonetaryInput value={data.projectAreaSize} onChange={(v) => updateField("projectAreaSize", v)} monetary={false} /></div>
              <div className="space-y-2"><Label>{localized("businessPlanForm_cout_investissement_global")}</Label><MonetaryInput value={data.investmentCost} onChange={(v) => updateField("investmentCost", v)} /></div>
            </div>
            <div className="space-y-4 p-4 border rounded-md">
              <div className="flex items-center gap-2 mb-2">{simplified ? <label className="grid gap-1 text-sm">{localized("businessPlanForm_avantages_code_investissement")}
                <select className="h-9 w-fit rounded border bg-background px-2" value={data.hasProjectAdvantages ? "yes" : data.simplified?.advantagesAnswered ? "no" : ""}
                  onChange={event => { updateField("hasProjectAdvantages", event.target.value === "yes"); updateSimplified("advantagesAnswered", event.target.value !== ""); }}>
                  <option value="">—</option><option value="yes">{localized("businessPlanForm_oui")}</option><option value="no">{localized("businessPlanForm_non")}</option>
                </select>
              </label> : <><Switch checked={data.hasProjectAdvantages} onCheckedChange={(c) => updateField("hasProjectAdvantages", c)} />
                <Label>{localized("businessPlanForm_avantages_code_investissement")} {data.hasProjectAdvantages ? localized("businessPlanForm_oui") : localized("businessPlanForm_non")}</Label></>}</div>
              {data.hasProjectAdvantages && (<div className="space-y-2"><Label>{localized("businessPlanForm_si_oui_lesquels")}</Label><Textarea value={data.projectAdvantages || ""} onChange={(e) => updateField("projectAdvantages", e.target.value)} /></div>)}
            </div>
            <div className="space-y-4 p-4 border rounded-md">
              <div className="flex items-center gap-2 mb-2">{simplified ? <label className="grid gap-1 text-sm">{localized("businessPlanForm_autorisations_cahier_des_charges")}
                <select className="h-9 w-fit rounded border bg-background px-2" value={data.hasProjectAuthorizations ? "yes" : data.simplified?.authorizationsAnswered ? "no" : ""}
                  onChange={event => { updateField("hasProjectAuthorizations", event.target.value === "yes"); updateSimplified("authorizationsAnswered", event.target.value !== ""); }}>
                  <option value="">—</option><option value="yes">{localized("businessPlanForm_oui")}</option><option value="no">{localized("businessPlanForm_non")}</option>
                </select>
              </label> : <><Switch checked={data.hasProjectAuthorizations} onCheckedChange={(c) => updateField("hasProjectAuthorizations", c)} />
                <Label>{localized("businessPlanForm_autorisations_cahier_des_charges")} {data.hasProjectAuthorizations ? localized("businessPlanForm_oui") : localized("businessPlanForm_non")}</Label></>}</div>
              {data.hasProjectAuthorizations && (<div className="space-y-2"><Label>{localized("businessPlanForm_si_oui_nature")}</Label><Textarea value={data.projectAuthorizations || ""} onChange={(e) => updateField("projectAuthorizations", e.target.value)} /></div>)}
            </div>
            <div className="space-y-4 p-4 border rounded-md">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2"><Label>{localized("businessPlanForm_mode_d_exploitation")}</Label><Select value={data.projectExploitationMode} onValueChange={(v) => updateField("projectExploitationMode", v)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="propriete">{localized("businessPlanForm_propriete")}</SelectItem><SelectItem value="location">{localized("businessPlanForm_location")}</SelectItem></SelectContent></Select></div>
                {data.projectExploitationMode === 'location' && (<div className="space-y-2"><Label>{localized("businessPlanForm_loyer_mensuel")}</Label><MonetaryInput value={data.projectRentCost} onChange={(v) => updateField("projectRentCost", v)} /></div>)}
              </div>
            </div>
          </div>
        );

      case 4: // Credit
        return (
          <CreditWorkspace data={data} updateField={updateField}
            purpose={renderSection("loanPurpose", localized("businessPlanForm_objet_du_credit"), localized("businessPlanForm_indiquez_les_depenses_que_le_pret_doit_finance"), localized("businessPlanForm_quelles_depenses_seront_financees_par_ce_pret"))}
            justification={renderSection("creditRationale", localized("businessPlanForm_justification_du_credit"), localized("businessPlanForm_pourquoi_votre_projet_a_t_il_besoin_de_ce_pret"))}
            workingCapitalJustification={renderSection("workingCapitalJustification", localized("businessPlanForm_justification_du_fonds_de_roulement"), localized("businessPlanForm_decrivez_les_achats_a_avancer_et_les_delais_de"), localized("businessPlanForm_pourquoi_votre_activite_a_t_elle_besoin_de_ce"))}
          />
        );

      case 5:
        return <div className="space-y-4">
          {([
            ["Crédit BTS en cours", "hasBtsCredit", "riskBtsAnswered", "btsCreditDetails"],
            ["Autre crédit bancaire en cours", "hasBankCredit", "riskBankAnswered", "bankCreditDetails"],
            ["Garanties réelles prévues", "hasGuarantees", "guaranteesAnswered", "guaranteesDetails"],
          ] as const).map(([label, key, answered, details]) => <div key={key} className="space-y-3 rounded-lg border p-4">
            <label className="block font-medium" htmlFor={key}>{fixedText(label)}</label>
            <select id={key} className="h-10 rounded border bg-background px-3" value={data[key] ? "oui" : data[answered] ? "non" : ""}
              onChange={event => { const answer = event.target.value; setData(prev => ({ ...prev, [answered]: answer !== "", [key]: answer === "oui" })); }}>
              <option value="">{localized("businessPlanForm_a_confirmer")}</option><option value="oui">{localized("businessPlanForm_oui_2")}</option><option value="non">{localized("businessPlanForm_non_2")}</option>
            </select>
            {data[key] && <label className="block text-sm">{localized("businessPlanForm_precisions")}<Textarea className="mt-1" value={data[details] || ""} onChange={event => updateField(details, event.target.value)} /></label>}
          </div>)}
          {simplified && <SimplifiedRisks data={data} update={value => updateSimplified("riskEvidence", value)} />}
        </div>;

      case 6: { // Investissement (New Logic)
        const financialPlan = calculateFinancialPlan(data);
        const investmentResults = calculateInvestment(data.equipments || []);
        const investmentComplete = equipmentInputsComplete(data.equipments || []);
        const currentYear = data.referenceYear ?? new Date().getFullYear();

        return (
          <div className="space-y-8">

            {simplified && <SimplifiedInvestmentTables data={data} />}

            {/* ── Bandeau après import d'une sauvegarde : détection des taux ── */}
            {importAmortHintCount > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                <span>
                  💾 <strong>{importAmortHintCount}</strong> {localized("businessPlanForm_equipement_s_importe_s_sans_categorie_d_amorti")}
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
                    {localized("businessPlanForm_detecter_les_taux")}
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8 text-amber-800 dark:text-amber-300"
                    onClick={() => setImportAmortHintCount(0)}
                    title={localized("businessPlanForm_masquer_ce_message")}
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
                        <span>🏭</span> {localized("businessPlanForm_equipements_existants")}
                      </CardTitle>
                      <CardDescription className="text-amber-700 dark:text-amber-400 text-xs">
                        {localized("businessPlanForm_equipements_deja_en_possession_de_l_entreprise")}
                      </CardDescription>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void detectAllEquipmentCategories('existing')}
                      disabled={isBulkDetecting}
                      title={localized("businessPlanForm_detecter_automatiquement_la_categorie_et_le_ta")}
                    >
                      {isBulkDetecting ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <Wand2 className="mr-2 h-4 w-4" />
                      )}
                      {localized("businessPlanForm_detecter_les_taux")}
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="min-w-0">
                    <Table role="table" aria-label={localized("businessPlanForm_equipements_existants_2")} className="bpg-mobile-lines w-full min-w-[1100px] text-xs">
                      <TableHeader>
                        <TableRow className="bg-amber-100/60 dark:bg-amber-900/40">
                          <TableHead className="w-[220px]">{localized("businessPlanForm_designation")}</TableHead>
                          <TableHead className="w-[260px]">{localized("businessPlanForm_categorie_decret_2008_492")}</TableHead>
                          <TableHead className="w-[90px]">{localized("businessPlanForm_taux")}</TableHead>
                          <TableHead className="w-[100px]">{localized("businessPlanForm_duree_amort_ans")}</TableHead>
                          <TableHead>{localized("businessPlanForm_prix_d_achat_ht")}</TableHead>
                          <TableHead>{localized("businessPlanForm_annee_d_acquisition")}</TableHead>
                          <TableHead className="text-amber-700 dark:text-amber-400">{localized("businessPlanForm_annees_restantes_annuite")}</TableHead>
                          <TableHead></TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {(data.existingEquipments || []).length === 0 && (
                          <TableRow>
                            <TableCell colSpan={8} className="text-center text-muted-foreground italic py-4">
                              {localized("businessPlanForm_aucun_equipement_existant_cliquez_sur_ajouter")}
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
                              <TableCell data-label={localized("businessPlanForm_designation")}>
                                <Input
                                  value={item.name}
                                  onChange={(e) => updateExistingEquipment(index, 'name', e.target.value)}
                                  placeholder={localized("businessPlanForm_ex_machine_de_production")}
                                />
                              </TableCell>
                              <TableCell data-label={localized("businessPlanForm_categorie")}>
                                <div className="flex items-center gap-1">
                                  <AmortizationCategorySelect
                                    value={item.categoryId}
                                    onChange={(categoryId) => applyEquipmentCategory('existing', index, categoryId)}
                                    className="h-8 w-[230px] text-xs"
                                  />
                                  {renderCategoryBadge(item, 'existing', index)}
                                </div>
                              </TableCell>
                              <TableCell data-label={localized("businessPlanForm_taux")}>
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
                                      title={localized("businessPlanForm_taux_maximum_du_decret_pour_la_categorie_v1_v2", { v1: category.id, v2: category.rate })}
                                    >
                                      {localized("businessPlanForm_max")} {category.rate} %
                                    </span>
                                  )}
                                </div>
                              </TableCell>
                              <TableCell data-label={localized("businessPlanForm_duree_ans")}>
                                <MonetaryInput
                                  value={Number(duration.toFixed(2))}
                                  onChange={(v) => setEquipmentDuration('existing', index, v)}
                                  decimals={2}
                                  className="h-8 w-20"
                                />
                              </TableCell>
                              <TableCell data-label={localized("businessPlanForm_prix_ht_tnd")}>
                                <MonetaryInput
                                  value={item.purchasePrice}
                                   className="w-[150px]"
                                  onChange={(v) => updateExistingEquipment(index, 'purchasePrice', v)}
                                />
                              </TableCell>
                              <TableCell data-label={localized("businessPlanForm_annee_d_acquisition_2")}>
                                <MonetaryInput
                                  value={item.acquisitionYear}
                                  onChange={(v) => updateExistingEquipment(index, 'acquisitionYear', v)}
                                  monetary={false}
                                  className="w-20"
                                />
                              </TableCell>
                              <TableCell data-label={localized("businessPlanForm_duree_restante_annuite")}>
                                {isFullyAmortized ? (
                                  <span className="text-xs text-muted-foreground italic">{localized("businessPlanForm_amorti")}</span>
                                ) : (
                                  <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                                    {remainingYears.toLocaleString('fr-TN', { maximumFractionDigits: 2 })} {language === "ar" ? (remainingYears >= 3 && remainingYears <= 10 ? "سنوات" : "سنة") : remainingYears > 1 ? "ans" : "an"} · {formatCurrency(annualAmort)}{localized("businessPlanForm_an_2")}
                                  </span>
                                )}
                              </TableCell>
                              <TableCell>
                                <Button aria-label={localized("businessPlanForm_supprimer_cet_equipement_existant")} variant="dangerGhost" size="icon" onClick={() => removeExistingEquipment(index)}>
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
                    <Plus className="mr-2 h-4 w-4" /> {localized("businessPlanForm_ajouter_equipement_existant")}
                  </Button>
                  {(data.existingEquipments || []).some(e => Math.max(0, effectiveAmortizationDuration(e) - (currentYear - e.acquisitionYear)) > 0) && (
                    <div className="text-xs text-amber-700 dark:text-amber-400 bg-amber-100/60 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-800 rounded px-3 py-2">
                      {localized("businessPlanForm_les_dotations_aux_amortissements_de_ces_equipe")}
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle>{localized("businessPlanForm_details_des_equipements_investissements")}</CardTitle>
                    <CardDescription className="text-xs">
                      {localized("businessPlanForm_categorie_detectee_automatiquement_des_la_sais")} {amortizationDecreeLabel(language)}.
                    </CardDescription>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void detectAllEquipmentCategories('new')}
                    disabled={isBulkDetecting}
                    title={localized("businessPlanForm_detecter_automatiquement_la_categorie_et_le_ta_2")}
                  >
                    {isBulkDetecting ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <Wand2 className="mr-2 h-4 w-4" />
                    )}
                    {localized("businessPlanForm_detecter_les_taux")}
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="min-w-0">
                  <Table role="table" aria-label={localized("businessPlanForm_equipements_a_acquerir")} scrollLabel={localized("equipmentScroll")}
                    className="bpg-mobile-lines w-full min-w-[990px] text-xs [&_td]:px-2 [&_th]:px-2">
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-[170px]">{localized("businessPlanForm_designation")}</TableHead>
                        <TableHead className="w-[220px]">{localized("businessPlanForm_categorie_decret_2008_492")}</TableHead>
                        <TableHead className="w-[80px]">{localized("businessPlanForm_taux")}</TableHead>
                        <TableHead className="w-[80px]">{localized("businessPlanForm_duree_ans")}</TableHead>
                        <TableHead>{localized("businessPlanForm_prix_unitaire_saisi")}</TableHead>
                        <TableHead>{localized("businessPlanForm_qte")}</TableHead>
                        <TableHead>{localized("businessPlanForm_tva")}</TableHead>
                        <TableHead>{localized("businessPlanForm_montants_calcules")}</TableHead>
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
                        const inputLabel = localized("equipmentUnitPrice", { mode: amounts.inputMode });
                        const validationId = `equipment-${index}-validation`;
                        return (
                          <TableRow key={index} className="hover:bg-muted/50 dark:hover:bg-muted/800/40 transition-colors duration-150">
                            <TableCell data-label={localized("businessPlanForm_designation")}>
                              <Input
                                value={item.name}
                                aria-label={localized("businessPlanForm_designation_equipement_v1", { v1: index + 1 })}
                                onChange={(e) => {
                                  const name = e.target.value;
                                  updateEquipment(index, current => ({ ...current, name }));
                                }}
                                placeholder={localized("businessPlanForm_machine_x")}
                              />
                              {simplified && <select className="mt-2 w-full rounded-md border bg-background p-2 text-xs" aria-label={s("category")}
                                value={item.simplifiedCategory ?? ""} onChange={event => {
                                  const value = event.target.value;
                                  updateEquipment(index, old => ({ ...old, simplifiedCategory: value === "equipment" || value === "transport" ? value : undefined }));
                                }}>
                                <option value="">{s("uncategorized")}</option>
                                <option value="equipment">{s("equipment")}</option>
                                <option value="transport">{s("transport")}</option>
                              </select>}
                            </TableCell>
                            <TableCell data-label={localized("businessPlanForm_categorie")}>
                              <div className="flex items-center gap-1">
                                <AmortizationCategorySelect
                                  value={item.categoryId}
                                  onChange={(categoryId) => applyEquipmentCategory('new', index, categoryId)}
                                  className="h-8 w-[188px] text-xs"
                                />
                                {renderCategoryBadge(item, 'new', index)}
                              </div>
                            </TableCell>
                            <TableCell data-label={localized("businessPlanForm_taux")}>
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
                                    title={localized("businessPlanForm_taux_maximum_du_decret_pour_la_categorie_v1_v2", { v1: category.id, v2: category.rate })}
                                  >
                                    {localized("businessPlanForm_max")} {category.rate} %
                                  </span>
                                )}
                              </div>
                            </TableCell>
                            <TableCell data-label={localized("businessPlanForm_duree_ans")}>
                              <MonetaryInput
                                value={Number(duration.toFixed(2))}
                                onChange={(v) => setEquipmentDuration('new', index, v)}
                                decimals={2}
                                className="h-8 w-16"
                              />
                            </TableCell>
                            <TableCell data-label={localized("businessPlanForm_prix_unitaire_saisi")}>
                              <div className="grid gap-1">
                                <Select value={amounts.inputMode}
                                  onValueChange={(mode) => updateEquipment(index, current => changeEquipmentPriceMode(current, mode === "TTC" ? "TTC" : "HTVA"))}>
                                  <SelectTrigger aria-label={localized("businessPlanForm_mode_de_saisie_du_prix_equipement_v1", { v1: index + 1 })} className="h-9 min-w-0">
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
                            <TableCell data-label={localized("businessPlanForm_quantite")}>
                              <MonetaryInput allowEmpty value={item.quantity} aria-label={localized("businessPlanForm_quantite_equipement_v1", { v1: index + 1 })}
                                onChange={(v) => updateEquipment(index, current => ({ ...current, quantity: v }))}
                                aria-invalid={amounts.problem === "quantite-invalide"}
                                aria-describedby={amounts.problem ? validationId : undefined}
                                monetary={false} decimals={3} className="w-16" />
                            </TableCell>
                            <TableCell data-label={localized("businessPlanForm_tva")}>
                              <MonetaryInput allowEmpty value={item.tvaRate} aria-label={localized("businessPlanForm_taux_de_tva_equipement_v1", { v1: index + 1 })}
                                onChange={(v) => updateEquipment(index, current => setEquipmentTVARate(current, v))}
                                aria-invalid={amounts.problem === "tva-invalide"}
                                aria-describedby={amounts.problem ? validationId : undefined}
                                monetary={false} decimals={3} className="w-16" />
                            </TableCell>
                            <TableCell data-label={localized("businessPlanForm_montants_calcules")} className="max-[540px]:!grid-cols-1">
                              <div className="min-w-0">
                                <dl className="grid gap-x-2 gap-y-0.5 text-xs tabular-nums max-[540px]:grid-cols-2 max-[540px]:text-start" aria-live="polite">
                                  {([
                                    ["Unité HTVA", amounts.unitHT],
                                    ["Unité TTC", amounts.unitTTC],
                                    ["Total HTVA", amounts.totalHT],
                                    ["Total TVA", amounts.totalTVA],
                                    ["Total TTC", amounts.totalTTC],
                                  ] as const).map(([label, amount]) => (
                                    <div key={label} className="flex flex-wrap items-baseline gap-x-2">
                                      <dt className="text-muted-foreground">{fixedText(label)}</dt>
                                      <dd className="font-medium">{amount == null ? "—" : formatCurrency(amount)}</dd>
                                    </div>
                                  ))}
                                </dl>
                                {amounts.problem && <p id={validationId} className="mt-1 text-start text-xs text-destructive" role="status">{fixedText(equipmentInputMessages[amounts.problem])}</p>}
                              </div>
                            </TableCell>
                            <TableCell><Button aria-label={localized("businessPlanForm_supprimer_cet_equipement")} variant="dangerGhost" size="icon" onClick={() => removeEquipment(index)}><Trash2 className="h-4 w-4" /></Button></TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
                <Button onClick={addEquipment} size="sm" variant="outline"><Plus className="mr-2 h-4 w-4" /> {localized("businessPlanForm_ajouter_equipement")}</Button>
                <p className="text-[11px] text-muted-foreground italic">
                  {localized("businessPlanForm_taux_et_duree_sont_lies_duree_100_taux_un_taux")}
                </p>
                <div className="flex flex-wrap justify-end gap-x-4 gap-y-2 mt-4 font-bold text-sm bg-muted p-4 rounded">
                  {investmentComplete ? <>
                    <div>{localized("businessPlanForm_total_htva")} {formatCurrency(investmentResults.totalHT)}</div>
                    <div>{localized("businessPlanForm_total_tva")} {formatCurrency(investmentResults.totalTVA)}</div>
                    <div>{localized("businessPlanForm_total_ttc")} {formatCurrency(investmentResults.totalTTC)}</div>
                  </> : <p>{localized("businessPlanForm_completez_les_lignes_signalees_pour_calculer_l")}</p>}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle>{localized("businessPlanForm_plan_de_financement")}</CardTitle></CardHeader>
              <CardContent className="space-y-6">
                <div className="bpg-financing-grid grid md:grid-cols-2 gap-8">
                  <div className="space-y-4">
                    <h4 className="font-semibold text-primary border-b pb-2">{localized("businessPlanForm_emplois_besoins")}</h4>
                    <div className="flex justify-between items-center text-sm"><span>{localized("businessPlanForm_investissements_ttc")}</span><span className="font-medium">{formatCurrency(investmentComplete ? investmentResults.totalTTC : null)}</span></div>
                    {simplified && <OptionalStudyAmount label={s("fad")} value={data.simplified?.fad} min={0} update={value => updateSimplified("fad", value)} />}
                    <div className="space-y-2 border p-3 rounded bg-muted/20"><Label>{localized("businessPlanForm_frais_d_etablissement")}</Label><MonetaryInput value={data.startupCosts} onChange={(v) => updateField('startupCosts', v)} /></div>
                    <div className="space-y-2 border p-3 rounded bg-muted/20"><Label>{localized("businessPlanForm_amenagements")}</Label><MonetaryInput value={data.amenagements ?? 0} onChange={(v) => updateField('amenagements', v)} /></div>
                    <div className="space-y-2 border p-3 rounded bg-muted/20"><Label>{localized("businessPlanForm_fonds_de_roulement")}</Label><MonetaryInput value={data.workingCapital} onChange={(v) => updateField('workingCapital', v)} />
                      {!data.workingCapitalConfirmed && <p className="text-sm text-muted-foreground">{localized("businessPlanForm_montant_a_confirmer_dans_la_rubrique_credit")}</p>}
                    </div>
                    <div className="flex justify-between items-center font-bold pt-2 border-t text-lg"><span>{localized("businessPlanForm_total_emplois")}</span><span>{formatCurrency(investmentComplete ? financialPlan.uses : null)}</span></div>
                  </div>
                  <div className="space-y-4">
                    <h4 className="font-semibold text-primary border-b pb-2">{localized("businessPlanForm_ressources_financement")}</h4>
                    <div className="space-y-2"><Label>{localized("businessPlanForm_apport_personnel")}</Label><MonetaryInput value={data.personalContribution} onChange={(v) => updateField('personalContribution', v)} /></div>
                    <div className="space-y-2"><Label>{localized("businessPlanForm_subventions")}</Label><MonetaryInput value={data.grantAmount} onChange={(v) => updateField('grantAmount', v)} /></div>
                    <div className="space-y-2"><Label>{localized("businessPlanForm_dotation")}</Label><MonetaryInput value={data.dotation} onChange={(v) => updateField('dotation', v)} /></div>
                    <div className="space-y-2" data-financing-loan>
                      <OptionalAmount label={localized("businessPlanForm_credit_bancaire")} value={data.bankLoan} onChange={value => updateField("bankLoan", value)} />
                      {data.bankLoan === undefined && <p className="text-sm text-muted-foreground">{localized("businessPlanForm_credit_a_renseigner")}</p>}
                      {(data.bankLoan ?? 0) > 0 && <div className="space-y-2" data-financing-credit>
                        <div className="grid sm:grid-cols-2 gap-3">
                          <OptionalAmount label={localized("creditWorkspace_duree_mois")} value={data.loanDuration} decimals={0} onChange={value => updateField("loanDuration", value)} />
                          <OptionalAmount label={localized("creditWorkspace_taux_annuel")} value={data.loanInterestRate} onChange={value => updateField("loanInterestRate", value)} />
                        </div>
                        {(!(data.loanDuration > 0) || data.loanInterestRate === undefined) &&
                          <p className="text-sm text-muted-foreground">{localized("businessPlanForm_conditions_credit_requises")}</p>}
                        {!simplified && detailedCreditOutsideModel(data.bankLoan) && <p className="text-sm">{localized("creditWorkspace_le_modele_detaille_utilise_ici_concerne_les_de")}</p>}
                        <details>
                          <summary className="cursor-pointer">{localized("creditWorkspace_affectation_du_credit_si_connue")}</summary>
                          <div className="grid sm:grid-cols-2 gap-3 mt-2">
                            <OptionalAmount label={localized("creditWorkspace_part_pour_les_equipements_tnd")} value={data.loanForEquipment} onChange={value => updateField("loanForEquipment", value)} />
                            <OptionalAmount label={localized("creditWorkspace_part_pour_le_fonds_de_roulement_tnd")} value={data.loanForWorkingCapital} onChange={value => updateField("loanForWorkingCapital", value)} />
                          </div>
                          <p className="mt-2 text-sm">{localized("creditWorkspace_ces_parts_decrivent_l_utilisation_du_pret_elle")}</p>
                        </details>
                      </div>}
                    </div>
                    {data.importedLoanAmounts && <p role="status" className="text-sm">
                      {localized("businessPlanForm_montants_credit_historiques", {
                        v1: formatCurrency(data.importedLoanAmounts.bankLoan),
                        v2: formatCurrency(data.importedLoanAmounts.loanAmount),
                      })}
                    </p>}
                    <div className="space-y-2"><Label>{localized("businessPlanForm_autres_financements")}</Label><MonetaryInput value={data.otherFunding} onChange={(v) => updateField('otherFunding', v)} /></div>
                    <div className="flex justify-between items-center font-bold pt-2 border-t text-lg"><span>{localized("businessPlanForm_total_ressources")}</span><span>{formatCurrency(financialPlan.resources)}</span></div>
                  </div>
                </div>
                <div className={`p-4 rounded-md text-center font-bold text-lg ${investmentComplete && Math.abs(financialPlan.gap) < 1 ? 'bg-green-500/15 text-green-800 dark:bg-green-500/20 dark:text-green-200' : 'bg-red-500/15 text-red-800 dark:bg-red-500/20 dark:text-red-200'}`}>
                  {!investmentComplete ? localized("businessPlanForm_plan_de_financement_a_completer") : Math.abs(financialPlan.gap) < 1 ? localized("businessPlanForm_plan_equilibre") : localized("businessPlanForm_ecart_v1", { v1: formatCurrency(financialPlan.gap) })}
                </div>
              </CardContent>
            </Card>
            {simplified && <>
              {renderSection("premisesNeeds", s("premisesNeeds"), s("premisesNeeds"))}
              {data.projectNature === "extension" && renderSection("extensionDescription", s("extensionDescription"), s("extensionDescription"))}
            </>}
          </div>
        );
      }

      case 7: // Market & Operations
        return (
          <div className="space-y-6">
            <h3 className="font-semibold text-lg border-b pb-2">{localized("businessPlanForm_etude_de_marche_organisation")}</h3>
            {renderSection("targetAudience", localized("businessPlanForm_clientele_cible"), localized("businessPlanForm_qui_sont_vos_clients"))}
            {renderSection("marketStudy", localized("businessPlanForm_marche_et_concurrence"), localized("businessPlanForm_analysez_votre_marche_la_demande_la_concurrenc"))}
            {!!data.importedMarketReview?.length && <p className="text-sm" role="status">{localized("businessPlanForm_relire_textes_historiques")}</p>}
            <div className="border border-primary/30 rounded-lg overflow-hidden shadow-sm">
              <div className="bg-primary/90 px-4 py-3">
                <span className="text-white font-bold text-sm tracking-wide">
                  {localized("businessPlanForm_strategie_marketing_les_7p_du_marketing_mix")}
                </span>
              </div>
              <div className="divide-y divide-border">
                {renderSection("productsDescription",         localized("businessPlanForm_p1_produit"),         localized("businessPlanForm_caracteristiques_qualite_gamme_differenciation"))}
                {renderSection("marketingP2_price",           localized("businessPlanForm_p2_prix"),            localized("businessPlanForm_politique_tarifaire_positionnement_prix_remise"))}
                {renderSection("marketingP3_place",           localized("businessPlanForm_p3_distribution"),    localized("businessPlanForm_canaux_de_vente_zone_de_chalandise_logistique"))}
                {renderSection("marketingP4_promotion",       localized("businessPlanForm_p4_communication"),   localized("businessPlanForm_actions_publicitaires_reseaux_sociaux_bouche_a"))}
                {renderSection("marketingP5_people",          localized("businessPlanForm_p5_personnel"),       localized("businessPlanForm_competences_cles_de_l_equipe_formation_relatio"))}
                {renderSection("manufacturingProcess",         localized("businessPlanForm_p6_processus"),       localized("businessPlanForm_parcours_client_procedures_de_vente_livraison"))}
                {renderSection("marketingP7_physicalEvidence", localized("businessPlanForm_p7_preuve_physique"),localized("businessPlanForm_amenagement_du_local_signaletique_supports_vis"))}
              </div>
            </div>
            {data.marketingStrategy?.trim() && <details className="rounded-md border p-3">
              <summary className="cursor-pointer">{localized("businessPlanForm_strategie_commerciale_historique")}</summary>
              <p className="mt-2 whitespace-pre-wrap">{data.marketingStrategy}</p>
            </details>}
            {renderSection("locationDescription", localized("businessPlanForm_emplacement"), localized("businessPlanForm_pourquoi_cet_emplacement"))}

            {renderSection("salesBreakdown", localized("businessPlanForm_ventilation_des_ventes_et_mode_paiement"), localized("businessPlanForm_comment_vendez_vous_et_quels_sont_les_delais_d"))}
            {renderSection("purchasingBreakdown", localized("businessPlanForm_ventilation_des_achats_et_mode_de_reglement"), localized("businessPlanForm_comment_achetez_vous_et_quels_sont_vos_delais"))}
            {renderSection("suppliers", localized("businessPlanForm_fournisseurs_d_equipement_et_de_matiere_premie"), localized("businessPlanForm_qui_sont_vos_principaux_fournisseurs"))}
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
        const applyTns = data.fiscal ? data.fiscal.socialScheme === "tns"
          : legalStructureUI === "PP" || legalStructureUI === "AUTO_ENTREPRENEUR";
        const tnsQuarterly = applyTns && !data.fiscal ? calculateCNSS_TNS(data.cnssTnsClass, data.cnssTnsSmig, data.cnssTnsNbMois) : 0;
        const tnsAnnual = y1.fiscal?.social.amount ?? tnsQuarterly * (12 / (data.cnssTnsNbMois || 3));
        const tnsMonthly = tnsAnnual / 12;
        const cnssEmployer = y1.fiscal ? y1.cnss - y1.fiscal.social.amount : y1.cnss;
        const t = (text: readonly [string, string]) => fiscalText(language, text);
        const publishedQuarters = y1.fiscal?.social.quarters.map(quarter => quarter.amount?.toFixed(3) ?? "—");


        return (
          <div className="bpg-profitability space-y-8 w-full">
            {simplified && <SimplifiedOperatingFields data={data} results={results} update={value => updateSimplified("annual", value)} />}
            <OperatingAssumptions simplified={simplified}>
            {!equipmentInputsComplete(data.equipments || []) && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm">
                <p>{localized("businessPlanForm_previsions_provisoires_completez_les_investiss")}</p>
                <Button variant="outline" size="sm" onClick={() => setCurrentStep(6)}>{localized("businessPlanForm_voir_les_investissements")}</Button>
              </div>
            )}
            <details className="rounded-lg border p-3 text-sm">
              <summary className="cursor-pointer font-medium">{localized("businessPlanForm_hypotheses_de_calcul_version")} {data.financialRulesVersion || "1"}</summary>
              <label className="mt-3 block">{localized("businessPlanForm_annee_de_reference_des_projections")}
                <Input type="number" min="1900" max="2200" className="mt-1 w-28" defaultValue={data.referenceYear ?? new Date().getFullYear()}
                  onBlur={e => { const year = Number(e.target.value); if (Number.isInteger(year) && year >= 1900 && year <= 2200) updateField("referenceYear", year); }} />
              </label>
              <p className="my-2">{localized("businessPlanForm_la_version_2_place_l_investissement_au_demarra")}</p>
              <p>{localized("businessPlanForm_van_avec_l_autre_methode")} {tnd(calculateOperatingResults({ ...data, financialRulesVersion: data.financialRulesVersion === "2" ? "1" : "2" }).summary.van)}</p>
              <Button type="button" size="sm" variant="outline" className="mt-2" onClick={() => updateField("financialRulesVersion", data.financialRulesVersion === "2" ? "1" : "2")}>
                {localized("businessPlanForm_utiliser_la_version")} {data.financialRulesVersion === "2" ? localized("businessPlanForm_historique_1") : "2"}</Button>
            </details>
            <div className="grid md:grid-cols-3 gap-4 bg-primary/5 p-4 rounded-lg border border-primary/20">
              <div className="space-y-1">
                <Label className="text-xs font-bold text-primary">{localized("businessPlanForm_taux_de_croissance_annuel_ca")}</Label>
                <MonetaryInput className="h-8" value={data.turnoverGrowthRate} onChange={(v) => updateField('turnoverGrowthRate', v)} monetary={false} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold text-primary">{localized("businessPlanForm_taux_d_evolution_des_charges")}</Label>
                <MonetaryInput className="h-8" value={data.expensesGrowthRate} onChange={(v) => updateField('expensesGrowthRate', v)} monetary={false} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold text-primary">{localized("businessPlanForm_taux_d_actualisation")}</Label>
                <MonetaryInput className="h-8" value={data.discountRate} onChange={(v) => updateField('discountRate', v)} monetary={false} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold text-primary">{localized("businessPlanForm_duree_projection_ans")}</Label>
                <MonetaryInput className="h-8" value={data.projectionYears} onChange={(v) => updateField('projectionYears', v)} monetary={false} min={3} max={10} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold text-primary">{localized("businessPlanForm_annee_de_croisiere")}{data.cruiseYearMode !== 'auto' ? localized("businessPlanForm_manuel") : localized("businessPlanForm_auto")})</Label>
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
                {data.cruiseYearMode !== "auto" && <button type="button" className="text-xs underline" onClick={() => updateField("cruiseYearMode", "auto")}>{localized("businessPlanForm_recalculer_automatiquement")}</button>}
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold text-primary">{localized("businessPlanForm_inclure_annee_0_annee_precedant_le_credit")}</Label>
                <div className="flex items-center gap-2 h-8">
                  <Switch checked={data.includeYearZero || false} onCheckedChange={(c) => updateField('includeYearZero', c)} />
                  <span className="text-sm">{data.includeYearZero ? localized("businessPlanForm_oui_2") : localized("businessPlanForm_non_2")}</span>
                </div>
                <p className="text-[10px] text-muted-foreground">
                  {localized("businessPlanForm_projet_d_extension_l_annee_0_correspond_a_l_ex")}
                </p>
              </div>
            </div>

            {/* 1. Chiffre d'Affaires */}
            <Card>
              <CardHeader><CardTitle>{localized("businessPlanForm_1_chiffre_d_affaires_previsionnel")}{data.projectionYears} {localized("businessPlanForm_ans")}</CardTitle></CardHeader>
              <CardContent className="space-y-4">
                <div className="w-full overflow-x-auto rounded-lg border">
                  <Table className="bpg-mobile-lines w-full min-w-[900px] text-xs" role="table" aria-label={localized("businessPlanForm_ventes_previsionnelles")}>
                    <TableHeader>
                      <TableRow className="bg-muted/50">
                        <TableHead className="w-[250px] sticky start-0 bg-background z-10 border-e">{localized("businessPlanForm_designation_produit_service")}</TableHead>
                        <TableHead className="w-[100px]">{localized("businessPlanForm_prix_vente")}</TableHead>
                        <TableHead className="w-[100px]">{localized("businessPlanForm_qte_ann_y1")}</TableHead>
                        {operatingYears.map((_, i) => (
                          <TableHead key={i} className="text-right whitespace-nowrap px-4 border-r last:border-r-0">{localized("businessPlanForm_an_3")} {i + 1}</TableHead>
                        ))}
                        <TableHead className="w-[50px]"></TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.products?.map((item, index) => (
                        <TableRow key={index}>
                          <TableCell data-label={localized("businessPlanForm_produit_ou_service")} className="sticky start-0 bg-background z-10 border-e"><ExpandableTableInput value={item.name} onChange={(v) => updateProduct(index, 'name', v)} placeholder={localized("businessPlanForm_produit_x")} /></TableCell>
                          <TableCell data-label={localized("businessPlanForm_prix_unitaire")}><ExpandableTableInput type="monetary" value={item.priceUnit} onChange={(v) => updateProduct(index, 'priceUnit', v)} /></TableCell>
                          <TableCell data-label={localized("businessPlanForm_quantite_en_an_1")}><ExpandableTableInput type="number" value={item.quantityAnnual} onChange={(v) => updateProduct(index, 'quantityAnnual', v)} /></TableCell>
                          {operatingYears.map((y, i) => {
                            const growth = Math.pow(1 + (data.turnoverGrowthRate || 0) / 100, i);
                            return <TableCell key={i} data-label={localized("businessPlanForm_ventes_an_v1", { v1: i + 1 })} className="text-right text-xs font-medium border-r last:border-r-0">{formatCurrency(item.priceUnit * item.quantityAnnual * growth)}</TableCell>
                          })}
                          <TableCell><Button aria-label={localized("businessPlanForm_supprimer_cette_vente")} variant="dangerGhost" size="icon" onClick={() => removeProduct(index)}><Trash2 className="h-4 w-4" /></Button></TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <Button onClick={addProduct} size="sm" variant="outline"><Plus className="mr-2 h-4 w-4" /> {localized("businessPlanForm_ajouter_produit")}</Button>
                <div className="flex justify-end mt-4 font-bold text-lg bg-primary/10 p-4 rounded text-primary">
                  {localized("businessPlanForm_total_chiffre_d_affaires_annee_1")} {formatCurrency(y1.turnover)}
                </div>
              </CardContent>
            </Card>

            {/* 8.1 Matières Premières */}
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <CardTitle>{localized("businessPlanForm_2_achats_de_matieres_premieres_consommations")}</CardTitle>
                  <div className="flex flex-wrap items-center gap-2">
                    <Label className="text-xs">{localized("businessPlanForm_mode_calcul")}</Label>
                    <div className="flex items-center gap-1 border p-1 rounded">
                      <span className={`text-xs ${data.rawMaterialsCostMode !== 'percentage' ? 'font-bold' : 'text-muted-foreground'}`}>{localized("businessPlanForm_detaille")}</span>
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
                    <Label>{localized("businessPlanForm_pourcentage_du_chiffre_d_affaires")}</Label>
                    <Input
                      type="number"
                      className="w-24 font-bold"
                      value={data.rawMaterialsCostPercentage || 0}
                      onChange={(e) => updateField('rawMaterialsCostPercentage', Number(e.target.value))}
                    />
                    <span className="text-sm text-muted-foreground">
                      {localized("businessPlanForm_cout_estime_annee_1")} {formatCurrency(y1.turnover * ((data.rawMaterialsCostPercentage || 0) / 100))}
                    </span>
                  </div>
                ) : (
                  <>
                    <div className="min-w-0">
                      <Table role="table" aria-label={localized("businessPlanForm_matieres_premieres")} className="bpg-mobile-lines w-full min-w-[900px] text-xs">
                        <TableHeader>
                          <TableRow className="bg-muted/50">
                            <TableHead className="w-[250px] sticky start-0 bg-background z-10 border-e">{localized("businessPlanForm_designation")}</TableHead>
                            <TableHead className="w-[100px]">{localized("businessPlanForm_cout_unit")}</TableHead>
                            <TableHead className="w-[100px]">{localized("businessPlanForm_qte_ann_y1")}</TableHead>
                            {operatingYears.map((_, i) => (
                              <TableHead key={i} className="text-right whitespace-nowrap px-4 border-r last:border-r-0">{localized("businessPlanForm_an_3")} {i + 1}</TableHead>
                            ))}
                            <TableHead className="w-[50px]"></TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {data.rawMaterials?.map((item, index) => (
                            <TableRow key={index}>
                              <TableCell data-label={localized("businessPlanForm_designation")} className="sticky start-0 bg-background z-10 border-e"><ExpandableTableInput value={item.name} onChange={(v) => updateRawMaterial(index, 'name', v)} placeholder={localized("businessPlanForm_matiere_x")} /></TableCell>
                              <TableCell data-label={localized("businessPlanForm_cout_unitaire_tnd")}><ExpandableTableInput type="monetary" value={item.costUnit} onChange={(v) => updateRawMaterial(index, 'costUnit', v)} /></TableCell>
                              <TableCell data-label={localized("businessPlanForm_quantite_an_1")}><ExpandableTableInput type="number" value={item.quantityAnnual} onChange={(v) => updateRawMaterial(index, 'quantityAnnual', v)} /></TableCell>
                              {operatingYears.map((y, i) => {
                                const growth = Math.pow(1 + (data.expensesGrowthRate || 0) / 100, i);
                                return <TableCell key={i} data-label={localized("businessPlanForm_matieres_an_v1", { v1: i + 1 })} className="text-right text-xs font-medium border-r last:border-r-0">{formatCurrency(item.costUnit * item.quantityAnnual * growth)}</TableCell>
                              })}
                              <TableCell><Button aria-label={localized("businessPlanForm_supprimer_cette_matiere")} variant="dangerGhost" size="icon" onClick={() => removeRawMaterial(index)}><Trash2 className="h-4 w-4" /></Button></TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                    <Button onClick={addRawMaterial} size="sm" variant="outline"><Plus className="mr-2 h-4 w-4" /> {localized("businessPlanForm_ajouter_matiere")}</Button>
                  </>
                )}
              </CardContent>
            </Card>

            {/* 8.2 Personnel */}
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle>{localized("businessPlanForm_3_charges_de_personnel")}</CardTitle>
                  <div className="flex flex-wrap items-center gap-2">
                    <Label className="text-xs">{localized("businessPlanForm_mode_calcul")}</Label>
                    <div className="flex items-center gap-1 border p-1 rounded">
                      <span className={`text-xs ${data.personnelCostMode !== 'percentage' ? 'font-bold' : 'text-muted-foreground'}`}>{localized("businessPlanForm_detaille")}</span>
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
                    {localized("businessPlanForm_forme_juridique_auto_entrepreneur_aucun_person")}
                  </div>
                )}
              </CardHeader>
              <CardContent className="space-y-4">
                {data.personnelCostMode === 'percentage' ? (
                  <div className="space-y-4">
                    <div className="p-4 bg-muted/30 rounded-lg border flex flex-wrap items-center gap-3">
                      <Label>{localized("businessPlanForm_pourcentage_du_chiffre_d_affaires")}</Label>
                      <Input
                        type="number"
                        className="w-24 font-bold"
                        value={data.personnelCostPercentage || 0}
                        onChange={(e) => updateField('personnelCostPercentage', Number(e.target.value))}
                      />
                      <span className="text-sm text-muted-foreground">
                        {localized("businessPlanForm_cout_estime_annee_1")} {formatCurrency(y1.turnover * ((data.personnelCostPercentage || 0) / 100))}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-4 mb-4 bg-muted/30 p-3 rounded opacity-50 pointer-events-none">
                      <div className="space-y-1">
                        <Label className="text-[10px] uppercase font-bold">{localized("businessPlanForm_cnss_employeur")}</Label>
                        <Input type="number" className="h-8" value={data.socialChargesRate} readOnly />
                      </div>
                      {/* Rates visual only in percentage mode */}
                    </div>
                    <div className={`grid md:grid-cols-4 gap-4 mb-4 border p-3 rounded ${applyTns ? "bg-blue-50/70 border-blue-200 dark:bg-blue-500/10 dark:border-blue-500/30" : "bg-muted/30 border-muted"}`}>
                      <div className="space-y-1">
                        <RatioTooltipLabel label={localized("businessPlanForm_classe_cnss_tns")} signification={localized("businessPlanForm_la_classe_1_correspond_au_regime_de_base_1_smi")} className="text-xs font-semibold" />
                        <Select disabled={!applyTns} value={String(data.cnssTnsClass || 1)} onValueChange={(v) => updateField('cnssTnsClass', Number(v))}>
                          <SelectTrigger className="h-8"><SelectValue placeholder={localized("businessPlanForm_classe")} /></SelectTrigger>
                          <SelectContent>
                            {Array.from({ length: 10 }, (_, idx) => idx + 1).map(c => (
                              <SelectItem key={c} value={String(c)}>{localized("businessPlanForm_classe")} {c}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {!applyTns && (
                          <p className="text-[10px] text-muted-foreground">
                            {data.fiscal ? t(["Sélectionnez une affiliation TNS dans Fiscalité.", "اختر انخراط العامل غير الأجير ضمن الجباية."]) : localized("businessPlanForm_cnss_tns_applicable_uniquement_pour_pp_et_auto")}
                          </p>
                        )}
                      </div>
                      {data.fiscal ? <div className="space-y-1">
                        <Label className="text-xs">{t(["Assiette mensuelle dérogatoire (DT)", "قاعدة شهرية استثنائية (د.ت)"])}</Label>
                        <Input type="number" min="0" step="0.001" dir="ltr" disabled={!applyTns}
                          value={data.cnssTnsSmig ?? ""} onChange={event => updateField("cnssTnsSmig", event.currentTarget.valueAsNumber > 0 ? event.currentTarget.valueAsNumber : undefined)} />
                      </div> : <div className="space-y-1">
                        <RatioTooltipLabel label={localized("businessPlanForm_smig_de_reference")} signification={localized("businessPlanForm_valeur_auto_2026_554_793_2027_582_400_2028_611")} className="text-xs font-semibold" />
                        <MonetaryInput
                          className="h-8"
                          value={data.cnssTnsSmig ?? getDefaultSMIGForYear(data.referenceYear ?? new Date().getFullYear())}
                          onChange={(v) => updateField('cnssTnsSmig', v)}
                          disabled={!applyTns}
                        />
                      </div>}
                      <div className="space-y-1">
                        <Label className="text-[10px] uppercase font-bold">{data.fiscal ? t(["Moyenne mensuelle", "المعدل الشهري"]) : localized("businessPlanForm_cotisation_mensuelle_estimee")}</Label>
                        <Input type="text" className="h-8 font-semibold" readOnly value={`${tnsMonthly.toFixed(3)} TND`} />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[10px] uppercase font-bold">{data.fiscal ? t(["Cotisations T1 à T4 (DT)", "اشتراكات الثلاثيات 1 إلى 4 (د.ت)"]) : localized("businessPlanForm_cotisation_trimestrielle_a_payer")}</Label>
                        {data.fiscal ? <p dir="ltr" className="text-xs">{publishedQuarters?.join(" / ") || "—"}</p>
                          : <Input type="text" className="h-8 font-semibold" readOnly value={`${tnsQuarterly.toFixed(3)} TND`} />}
                      </div>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-3 gap-4 mb-4 bg-muted/30 p-3 rounded">
                      <div className="space-y-1">
                        <Label className="text-[10px] uppercase font-bold">{localized("businessPlanForm_cnss_employeur")}</Label>
                        <MonetaryInput className="h-8" value={data.socialChargesRate} onChange={(v) => updateField('socialChargesRate', v)} monetary={false} />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[10px] uppercase font-bold">{localized("businessPlanForm_tfp")}</Label>
                        <MonetaryInput className="h-8" value={data.tfpRate} onChange={(v) => updateField('tfpRate', v)} monetary={false} />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[10px] uppercase font-bold">{localized("businessPlanForm_foprolos")}</Label>
                        <MonetaryInput className="h-8" value={data.foprolosRate} onChange={(v) => updateField('foprolosRate', v)} monetary={false} />
                      </div>
                    </div>
                    <div className={`grid md:grid-cols-4 gap-4 mb-4 border p-3 rounded ${applyTns ? "bg-blue-50/70 border-blue-200 dark:bg-blue-500/10 dark:border-blue-500/30" : "bg-muted/30 border-muted"}`}>
                      <div className="space-y-1">
                        <RatioTooltipLabel label={localized("businessPlanForm_classe_cnss_tns")} signification={localized("businessPlanForm_la_classe_1_correspond_au_regime_de_base_1_smi")} className="text-xs font-semibold" />
                        <Select disabled={!applyTns} value={String(data.cnssTnsClass || 1)} onValueChange={(v) => updateField('cnssTnsClass', Number(v))}>
                          <SelectTrigger className="h-8"><SelectValue placeholder={localized("businessPlanForm_classe")} /></SelectTrigger>
                          <SelectContent>
                            {Array.from({ length: 10 }, (_, idx) => idx + 1).map(c => (
                              <SelectItem key={c} value={String(c)}>{localized("businessPlanForm_classe")} {c}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {!applyTns && (
                          <p className="text-[10px] text-muted-foreground">
                            {data.fiscal ? t(["Sélectionnez une affiliation TNS dans Fiscalité.", "اختر انخراط العامل غير الأجير ضمن الجباية."]) : localized("businessPlanForm_cnss_tns_applicable_uniquement_pour_pp_et_auto")}
                          </p>
                        )}
                      </div>
                      {data.fiscal ? <div className="space-y-1">
                        <Label className="text-xs">{t(["Assiette mensuelle dérogatoire (DT)", "قاعدة شهرية استثنائية (د.ت)"])}</Label>
                        <Input type="number" min="0" step="0.001" dir="ltr" disabled={!applyTns}
                          value={data.cnssTnsSmig ?? ""} onChange={event => updateField("cnssTnsSmig", event.currentTarget.valueAsNumber > 0 ? event.currentTarget.valueAsNumber : undefined)} />
                      </div> : <div className="space-y-1">
                        <RatioTooltipLabel label={localized("businessPlanForm_smig_de_reference")} signification={localized("businessPlanForm_valeur_auto_2026_554_793_2027_582_400_2028_611")} className="text-xs font-semibold" />
                        <Input
                          type="number"
                          step="0.001"
                          className="h-8"
                          value={data.cnssTnsSmig ?? getDefaultSMIGForYear(data.referenceYear ?? new Date().getFullYear())}
                          onChange={(e) => updateField('cnssTnsSmig', Number(e.target.value))}
                          disabled={!applyTns}
                        />
                      </div>}
                      <div className="space-y-1">
                        <Label className="text-[10px] uppercase font-bold">{data.fiscal ? t(["Moyenne mensuelle", "المعدل الشهري"]) : localized("businessPlanForm_cotisation_mensuelle_estimee")}</Label>
                        <Input type="text" className="h-8 font-semibold" readOnly value={`${tnsMonthly.toFixed(3)} TND`} />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[10px] uppercase font-bold">{data.fiscal ? t(["Cotisations T1 à T4 (DT)", "اشتراكات الثلاثيات 1 إلى 4 (د.ت)"]) : localized("businessPlanForm_cotisation_trimestrielle_a_payer")}</Label>
                        {data.fiscal ? <p dir="ltr" className="text-xs">{publishedQuarters?.join(" / ") || "—"}</p>
                          : <Input type="text" className="h-8 font-semibold" readOnly value={`${tnsQuarterly.toFixed(3)} TND`} />}
                      </div>
                    </div>
                    <div className="w-full overflow-x-auto rounded-lg border">
                      <Table className="bpg-mobile-lines w-full min-w-[1050px] text-xs" role="table" aria-label={localized("businessPlanForm_personnel_previsionnel")}>
                        <TableHeader>
                          <TableRow className="bg-muted/50">
                            <TableHead className="min-w-[200px] sticky start-0 bg-background z-10 border-e">{localized("businessPlanForm_poste")}</TableHead>
                            <TableHead className="w-[120px]">{localized("businessPlanForm_sal_brut_mensuel")}</TableHead>
                            <TableHead className="w-[80px]">{localized("businessPlanForm_debut_an")}</TableHead>
                            {operatingYears.map((_, i) => (
                              <TableHead key={i} className="text-center whitespace-nowrap px-2 border-r last:border-r-0">
                                <div className="text-xs font-bold">{localized("businessPlanForm_an_3")} {i + 1}</div>
                                <div className="text-[10px] text-muted-foreground font-normal">{localized("businessPlanForm_nb_cout_annuel_charges")}</div>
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
                                <TableCell data-label={localized("businessPlanForm_poste")} className="sticky start-0 bg-background z-10 border-e">
                                  <div className="flex items-center gap-2">
                                    <div className="flex-1 min-w-[120px]">
                                      <ExpandableTableInput
                                        value={p.position}
                                        onChange={(v) => updatePersonnel(index, 'position', v)}
                                        placeholder={localized("businessPlanForm_poste")}
                                      />
                                    </div>
                                    {p.count > 1 && (
                                      <span className="text-xs font-semibold text-muted-foreground whitespace-nowrap">{localized("businessPlanForm_x")} {p.count}</span>
                                    )}
                                  </div>
                                </TableCell>
                                <TableCell data-label={localized("businessPlanForm_salaire_brut_mensuel")}>
                                  <ExpandableTableInput
                                    type="number"
                                    value={p.salaryBrut}
                                    onChange={(v) => updatePersonnel(index, 'salaryBrut', v)}
                                    placeholder={localized("businessPlanForm_salaire")}
                                  />
                                </TableCell>
                                <TableCell data-label={localized("businessPlanForm_annee_de_debut")}><ExpandableTableInput type="number" value={p.startYear || (data.legalStructure === 'Auto entrepreneur' ? 8 : 1)} min={data.legalStructure === 'Auto entrepreneur' ? 8 : 1} max={data.projectionYears} onChange={(v) => updatePersonnel(index, 'startYear', v)} /></TableCell>
                                {operatingYears.map((y, i) => {
                                  const currentYear = i + 1;
                                  const startYear = data.legalStructure === 'Auto entrepreneur'
                                    ? Math.max(p.startYear || 1, 8)
                                    : (p.startYear || 1);

                                  if (currentYear < startYear) {
                                    return (
                                      <TableCell key={i} data-label={localized("businessPlanForm_effectif_et_cout_an_v1", { v1: i + 1 })} className="text-center text-xs border-r last:border-r-0">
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
                                    <TableCell key={i} data-label={localized("businessPlanForm_effectif_et_cout_an_v1", { v1: i + 1 })} className="border-r last:border-r-0 p-1">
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
                                <TableCell><Button aria-label={localized("businessPlanForm_supprimer_ce_poste")} variant="dangerGhost" size="icon" onClick={() => removePersonnel(index)}><Trash2 className="h-4 w-4" /></Button></TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>
                    <Button onClick={addPersonnel} size="sm" variant="outline"><Plus className="mr-2 h-4 w-4" /> {localized("businessPlanForm_ajouter_personnel")}</Button>
                  </>
                )}

                <div className="mt-4 rounded bg-muted p-3 grid sm:grid-cols-2 gap-x-8 gap-y-2">
                  <div className="flex justify-between text-sm"><span>{localized("businessPlanForm_salaires_bruts")}</span><span className="font-medium">{formatCurrency(y1.totalGrossSalary)}</span></div>
                  <div className="flex justify-between text-sm text-muted-foreground"><span>{localized("businessPlanForm_cnss")}{data.socialChargesRate}%) :</span><span>{formatCurrency(cnssEmployer)}</span></div>
                  {(data.fiscal ? tnsAnnual > 0 : applyTns) && (
                    <div className="flex justify-between text-sm text-muted-foreground"><span>{data.fiscal ? t(["Cotisation personnelle", "الاشتراك الاجتماعي الشخصي"]) : localized("businessPlanForm_cnss_tns_classe") + " " + (data.cnssTnsClass || 1) + ")"}</span><span>{formatCurrency(tnsAnnual)}</span></div>
                  )}
                  <div className="flex justify-between text-sm text-muted-foreground"><span>{localized("businessPlanForm_tfp_2")}{data.tfpRate}%) :</span><span>{formatCurrency(y1.tfp)}</span></div>
                  <div className="flex justify-between text-sm text-muted-foreground"><span>{localized("businessPlanForm_foprolos_2")}{data.foprolosRate}%) :</span><span>{formatCurrency(y1.foprolos)}</span></div>
                  <div className="flex justify-between font-bold border-t mt-2 pt-2 sm:col-span-2"><span>{localized("businessPlanForm_cout_total_personnel_annuel")}</span><span>{formatCurrency(y1.personnelCost)}</span></div>
                </div>
              </CardContent>
            </Card>

            {/* 8.3 & 8.4 & 8.5 Autres Charges & Fiscalité */}
            <div className="grid md:grid-cols-2 gap-8">
              <Card>
                <CardHeader><CardTitle>{localized("businessPlanForm_4_charges_exterieures_projections")}</CardTitle></CardHeader>
                <CardContent>
                  <div className="min-w-0">
                    <Table scrollLabel={localized("externalChargesScroll")} comparison="annual" className="text-sm">
                      <TableHeader>
                        <TableRow className="">
                          <TableHead className=" border-r">{localized("businessPlanForm_services_autres")}</TableHead>
                          <TableHead className="w-[100px]">{localized("businessPlanForm_base_annuelle_y1")}</TableHead>
                          {operatingYears.map((_, i) => (
                            <TableHead key={i} className="text-right whitespace-nowrap px-2 border-r last:border-r-0 text-xs">{localized("businessPlanForm_an_3")} {i + 1}</TableHead>
                          ))}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {(Object.keys(chargeLabels) as Array<keyof typeof data.externalCharges>).map((key) => (
                          <TableRow key={key}>
                            <TableCell className=" border-r font-medium text-xs">{fixedText(chargeLabels[key])}</TableCell>
                            <TableCell>
                              {simplified ? <MonetaryInput allowEmpty
                                value={data.externalCharges[key] || (data.simplified?.externalEntered?.includes(key) ? 0 : null)}
                                onChange={value => setData(previous => {
                                  const entered = previous.simplified?.externalEntered ?? [];
                                  return { ...previous, externalCharges: { ...previous.externalCharges, [key]: value ?? 0 },
                                    simplified: { ...previous.simplified, externalEntered: value === null
                                      ? entered.filter(field => field !== key) : [...new Set([...entered, key])] } };
                                })} className="h-10 w-full text-sm"
                              /> : <MonetaryInput
                                value={data.externalCharges[key]}
                                onChange={(v) => {
                                  const newCharges: ExternalCharges = { ...data.externalCharges, [key]: v };
                                  updateField('externalCharges', newCharges);
                                }}
                                className="h-10 w-full text-sm"
                              />}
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
                <CardHeader><CardTitle>{localized("businessPlanForm_5_fiscalite_taxes")}</CardTitle></CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-4">
                    <FiscalProjection data={data} years={operatingYears} legal={legalStructureUI} language={language}
                      update={value => updateField("fiscal", value)} format={formatCurrency} />
                    {data.fiscal && (auditReport || data.editorAdvice) && <p className="text-xs text-muted-foreground">
                      {t(["Relisez les montants figurant dans l’avis du conseiller et les analyses déjà enregistrées après toute modification fiscale.", "راجع المبالغ في رأي المستشار والتحاليل المحفوظة بعد كل تعديل جبائي."])}
                    </p>}
                    {!data.fiscal && <div className="space-y-2">
                      <Label className="text-xs font-bold">{localized("businessPlanForm_regime_fiscal")}</Label>
                      <Select value={data.taxRegime} onValueChange={(v: 'forfaitaire' | 'reel') => updateField('taxRegime', v)}>
                        <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="forfaitaire">{localized("businessPlanForm_regime_forfaitaire")}</SelectItem>
                          <SelectItem value="reel">{localized("businessPlanForm_regime_reel")}</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>}
                    <div className="space-y-2">
                      <div className="flex justify-between text-sm"><span>{localized("businessPlanForm_amortissements_annuels")}</span><span className="font-medium">{formatCurrency(y1.amortization)}</span></div>
                      <p className="text-[10px] text-muted-foreground italic">{localized("businessPlanForm_lies_a_la_section_investissement")}</p>
                    </div>
                    <div className="space-y-2">
                      <div className="flex justify-between text-sm"><span>{localized("businessPlanForm_charges_financieres")}</span><span className="font-medium">{formatCurrency(y1.financialCharges)}</span></div>
                      <p className="text-[10px] text-muted-foreground italic">{localized("businessPlanForm_estimees_credit_bts")}</p>
                    </div>
                    <hr />
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1">
                        <Label className="text-[10px] uppercase font-bold">{localized("businessPlanForm_tcl")}</Label>
                        <MonetaryInput className="h-8" value={data.tclRate} onChange={(v) => updateField('tclRate', v)} monetary={false} />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[10px] uppercase font-bold">{localized("businessPlanForm_timbres_enreg")}</Label>
                        <MonetaryInput className="h-8" value={data.stampsAndRegistration} onChange={(v) => updateField('stampsAndRegistration', v)} />
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label className="text-xs">{localized("businessPlanForm_taxes_fixes_taxes_circulation_etc")}</Label>
                      <MonetaryInput value={data.fixedTaxes} onChange={(v) => updateField('fixedTaxes', v)} />
                    </div>
                    {(data.fiscal ? y1.fiscal?.regime === 'is' : data.legalStructure !== 'PP') && (
                      <div className="space-y-2">
                        <Label className="text-xs">{localized("businessPlanForm_taux_d_impot_resultat")}</Label>
                        <MonetaryInput value={data.taxRate} onChange={(v) => updateField('taxRate', v)} monetary={false} />
                      </div>
                    )}
                    <div className="mt-2 p-3 bg-primary/5 rounded border border-primary/10">
                      <div className="flex justify-between text-xs font-semibold"><span>{localized("businessPlanForm_total_fiscalite")}</span><span>{formatCurrency(y1.totalTaxes - y1.corporateTax - (y1.fiscal?.css ?? 0))}</span></div>
                      <p className="text-[9px] text-muted-foreground italic">{localized("businessPlanForm_hous_impot_sur_les_societes")}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
            <Card>
              <CardHeader>
                <CardTitle>{localized("businessPlanForm_6_tableau_d_amortissements_detaille")}</CardTitle>
                <CardDescription className="text-xs">
                  {localized("businessPlanForm_amortissement_lineaire_taux_maximums_du")} {amortizationDecreeLabel(language)}.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="min-w-0">
                  <Table scrollLabel={localized("amortizationScroll")} comparison="annual" className="text-sm">
                    <TableHeader>
                      <TableRow className="">
                        <TableHead className=" border-r">{localized("businessPlanForm_equipement")}</TableHead>
                        <TableHead className="text-right w-[140px]">{localized("businessPlanForm_valeur_ht")}</TableHead>
                        {operatingYears.map((_, i) => (
                          <TableHead key={i} className="text-right whitespace-nowrap px-4 border-r last:border-r-0">{localized("businessPlanForm_amort_an")} {i + 1}</TableHead>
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
                        <TableCell className=" border-r">{localized("grandTotal")}</TableCell>
                        <TableCell className="text-right text-xs">{formatCurrency(results.detailedAmortization.reduce((sum, i) => sum + i.ht, 0))}</TableCell>
                        {operatingYears.map((y, idx) => (
                          <TableCell key={idx} className="text-right text-xs text-primary border-r last:border-r-0">{formatCurrency(y.amortization)}</TableCell>
                        ))}
                      </TableRow>
                    </TableBody>
                  </Table>
                </div>
                <p className="text-[11px] text-muted-foreground italic mt-2">
                  {localized("businessPlanForm_tableau_de_consultation_les_categories_taux_et")}
                </p>
              </CardContent>
            </Card>


            {/* TABLEAU DES CHARGES FINANCIÈRES */}
            {results.loanRepayment.length > 0 && <Card>
              <CardHeader><CardTitle>{localized("businessPlanForm_7_tableau_des_charges_financieres_credit")}</CardTitle></CardHeader>
              <CardContent>
                <div className="min-w-0">
                  <Table scrollLabel={localized("loanScheduleScroll")} comparison="schedule" className="text-sm">
                    <TableHeader>
                      <TableRow className="">
                        <TableHead>{localized("businessPlanForm_annee")}</TableHead>
                        <TableHead className="text-right">{localized("businessPlanForm_amort_principal")}</TableHead>
                        <TableHead className="text-right">{localized("businessPlanForm_interets")}</TableHead>
                        <TableHead className="text-right">{localized("businessPlanForm_paiements_de_l_annee")}</TableHead>
                        <TableHead className="text-right">{localized("businessPlanForm_capital_restant")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {results.loanRepayment.map((row, i) => (
                        <TableRow key={i}>
                          <TableCell className="font-medium text-xs">{localized("businessPlanForm_an_3")} {row.year}</TableCell>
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
            </Card>}

            {/* TABLEAU D'EXPLOITATION PRÉVISIONNEL */}
            <Card className="border-2 border-primary">
              <CardHeader className="bg-primary/5">
                <div className="flex flex-col gap-2">
                  <CardTitle className="text-center text-primary uppercase">{localized("businessPlanForm_tableau_d_exploitation_previsionnel")} {data.includeYearZero ? localized("businessPlanForm_avec_annee_0") : ''}</CardTitle>
                  {warnings.length > 0 && (
                    <div className="space-y-2">
                      {warnings.map(w => (
                        <div key={w.id} className="flex items-center justify-between p-3 rounded bg-yellow-100 text-yellow-800 text-sm border border-yellow-200 shadow-sm dark:bg-yellow-500/10 dark:text-yellow-300 dark:border-yellow-500/30">
                          <div className="flex items-center gap-2">
                            <span className="text-xl">⚠️</span>
                            <span>{w.message}</span>
                          </div>
                          <Button size="sm" variant="ghost" className="text-xs" onClick={() => dismissWarning(w.id)}>{localized("businessPlanForm_ignorer")}</Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </CardHeader>
              <CardContent className="pt-6">
                <p className="mb-2 text-xs text-muted-foreground xl:hidden">{localized("businessPlanForm_faites_defiler_le_tableau_pour_comparer_les_ex")}</p>
                <div className="min-w-0">
                  <Table scrollLabel={localized("operatingScroll")} comparison="annual" className="bpg-operating-table text-sm">
                    <TableHeader>
                      <TableRow className="">
                        <TableHead className="font-bold border-r">{localized("businessPlanForm_designation_en_tnd")}</TableHead>
                        {results.years.map((_, i) => (
                          <TableHead key={i} className="text-right font-bold whitespace-nowrap px-4 border-r last:border-r-0">
                            {data.includeYearZero ? (localized("businessPlanForm_annee_v1", { v1: i })) : localized("businessPlanForm_annee_v1", { v1: i + 1 })}
                          </TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      <TableRow className="font-bold text-primary">
                        <TableCell className=" border-r">{localized("businessPlanForm_chiffre_d_affaires_ventes")}</TableCell>
                        {results.years.map((y, i) => <TableCell key={i} className="text-right border-r last:border-r-0 p-0">
                          <MonetaryInput
                            className="h-full w-full border-0 bg-transparent text-right font-bold focus:ring-0"
                            aria-label={localized("businessPlanForm_chiffre_d_affaires_an_v1_tnd", { v1: data.includeYearZero ? i : i + 1 })}
                            value={y.turnover}
                            onChange={(v) => updateYearlyProjection(i, 'turnover', v)}
                          />
                        </TableCell>)}
                      </TableRow>
                      <TableRow>
                        <TableCell className=" border-r">{localized("businessPlanForm_achats_matieres_premieres")}</TableCell>
                        {results.years.map((y, i) => <TableCell key={i} className="text-right border-r last:border-r-0 p-0">
                          <div className="flex items-center justify-end px-2 h-full text-muted-foreground">
                            ( <MonetaryInput
                              className="h-full w-full max-w-[100px] border-0 bg-transparent text-right text-foreground p-0 focus:ring-0"
                              aria-label={localized("businessPlanForm_matieres_premieres_an_v1_tnd", { v1: data.includeYearZero ? i : i + 1 })}
                            value={y.materialsCost}
                              onChange={(v) => updateYearlyProjection(i, 'materialsCost', v)}
                            /> )
                          </div>
                        </TableCell>)}
                      </TableRow>
                      <TableRow>
                        <TableCell className=" border-r">{localized("businessPlanForm_charges_de_personnel_salaires_charges_sociales")}</TableCell>
                        {results.years.map((y, i) => <TableCell key={i} className="text-right border-r last:border-r-0 p-0">
                          <div className="flex items-center justify-end px-2 h-full text-muted-foreground">
                            ( <MonetaryInput
                              className="h-full w-full max-w-[100px] border-0 bg-transparent text-right text-foreground p-0 focus:ring-0"
                              aria-label={localized("businessPlanForm_charges_de_personnel_an_v1_tnd", { v1: data.includeYearZero ? i : i + 1 })}
                            value={y.personnelCost}
                              onChange={(v) => updateYearlyProjection(i, 'personnelCost', v)}
                            /> )
                          </div>
                        </TableCell>)}
                      </TableRow>
                      <TableRow>
                        <TableCell className=" border-r">{localized("businessPlanForm_services_exterieurs")}</TableCell>
                        {results.years.map((y, i) => <TableCell key={i} className="text-right border-r last:border-r-0 p-0">
                          <div className="flex items-center justify-end px-2 h-full text-muted-foreground">
                            ( <MonetaryInput
                              className="h-full w-full max-w-[100px] border-0 bg-transparent text-right text-foreground p-0 focus:ring-0"
                              aria-label={localized("businessPlanForm_services_exterieurs_an_v1_tnd", { v1: data.includeYearZero ? i : i + 1 })}
                            value={y.servicesExterieursTotal}
                              onChange={(v) => updateYearlyProjection(i, 'servicesExterieursTotal', v)}
                            /> )
                          </div>
                        </TableCell>)}
                      </TableRow>
                      <TableRow>
                        <TableCell className=" border-r">{localized("businessPlanForm_autres_services_exterieurs")}</TableCell>
                        {results.years.map((y, i) => <TableCell key={i} className="text-right border-r last:border-r-0 p-0">
                          <div className="flex items-center justify-end px-2 h-full text-muted-foreground">
                            ( <MonetaryInput
                              className="h-full w-full max-w-[100px] border-0 bg-transparent text-right text-foreground p-0 focus:ring-0"
                              aria-label={localized("businessPlanForm_autres_services_exterieurs_an_v1_tnd", { v1: data.includeYearZero ? i : i + 1 })}
                            value={y.autresServicesExterieursTotal}
                              onChange={(v) => updateYearlyProjection(i, 'autresServicesExterieursTotal', v)}
                            /> )
                          </div>
                        </TableCell>)}
                      </TableRow>
                      <TableRow>
                        <TableCell className=" border-r">{localized("businessPlanForm_charges_financieres_2")}</TableCell>
                        {results.years.map((y, i) => <TableCell key={i} className="text-right border-r last:border-r-0 p-0">
                          <div className="flex items-center justify-end px-2 h-full text-muted-foreground">
                            ( <MonetaryInput
                              className="h-full w-full max-w-[100px] border-0 bg-transparent text-right text-foreground p-0 focus:ring-0"
                              aria-label={localized("businessPlanForm_charges_financieres_an_v1_tnd", { v1: data.includeYearZero ? i : i + 1 })}
                            value={y.financialCharges}
                              onChange={(v) => updateYearlyProjection(i, 'financialCharges', v)}
                            /> )
                          </div>
                        </TableCell>)}
                      </TableRow>
                      <TableRow>
                        <TableCell className=" border-r">{localized("businessPlanForm_amortissements")}</TableCell>
                        {results.years.map((y, i) => <TableCell key={i} className="text-right border-r last:border-r-0 p-0">
                          <div className="flex items-center justify-end px-2 h-full text-muted-foreground">
                            ( <MonetaryInput
                              className="h-full w-full max-w-[100px] border-0 bg-transparent text-right text-foreground p-0 focus:ring-0"
                              aria-label={localized("businessPlanForm_amortissements_an_v1_tnd", { v1: data.includeYearZero ? i : i + 1 })}
                            value={y.amortization}
                              onChange={(v) => updateYearlyProjection(i, 'amortization', v)}
                            /> )
                          </div>
                        </TableCell>)}
                      </TableRow>


                      <TableRow className="font-semibold bg-red-500/10 dark:bg-red-500/15">
                        <TableCell className=" bg-red-500/10 dark:bg-red-500/15 border-r">{localized("expensesTotal")}</TableCell>
                        {results.years.map((y, i) => <TableCell key={i} className="text-right border-r last:border-r-0 text-red-700 dark:text-red-300">({formatCurrency(y.totalExpenses)})</TableCell>)}
                      </TableRow>
                      <TableRow className="font-semibold border-t">
                        <TableCell className=" border-r">{localized("businessPlanForm_resultat_avant_impot")}</TableCell>
                        {results.years.map((y, i) => <TableCell key={i} className="text-right border-r last:border-r-0">{formatCurrency(y.preTaxIncome)}</TableCell>)}
                      </TableRow>
                      <TableRow className="text-muted-foreground text-xs italic">
                        <TableCell className=" border-r">{localized("businessPlanForm_impot_sur_le_benefice")}</TableCell>
                        {results.years.map((y, i) => <TableCell key={i} className="text-right border-r last:border-r-0">({formatCurrency(y.totalTaxes)})</TableCell>)}
                      </TableRow>
                      <TableRow className="h-4"></TableRow>
                      <TableRow className="border-t">
                        <TableCell className="italic text-muted-foreground border-r">{localized("businessPlanForm_resultat_net_benefice")}</TableCell>
                        {results.years.map((y, i) => (
                          <TableCell key={i} className={`text-right text-base font-bold border-r last:border-r-0 ${y.netResult > 0 ? 'text-green-700 dark:text-green-400' : 'text-red-700 dark:text-red-400'}`}>
                            {formatCurrency(y.netResult)}
                          </TableCell>
                        ))}
                      </TableRow>
                      <TableRow>
                        <TableCell className=" border-r">{localized("businessPlanForm_variation_du_bfr")}</TableCell>
                        {results.years.map((y, i) => <TableCell key={i} className="text-right border-r last:border-r-0">{formatCurrency(y.variationBFR)}</TableCell>)}
                      </TableRow>
                      <TableRow>
                        <TableCell className=" border-r">{localized("businessPlanForm_investissement_initial_flux")}</TableCell>
                        {results.years.map((y, i) => <TableCell key={i} className="text-right border-r last:border-r-0">{formatCurrency(y.initialInvestment)}</TableCell>)}
                      </TableRow>
                      <TableRow>
                        <TableCell className="font-bold border-r">{localized("netCashFlow")}</TableCell>
                        {results.years.map((y, i) => <TableCell key={i} className="text-right font-bold border-r last:border-r-0">{formatCurrency(y.netCashFlow)}</TableCell>)}
                      </TableRow>
                      <TableRow>
                        <TableCell className=" border-r">{localized("businessPlanForm_capacite_d_autofinancement_caf")}</TableCell>
                        {results.years.map((y, i) => <TableCell key={i} className="text-right border-r last:border-r-0">{formatCurrency(y.cashFlow)}</TableCell>)}
                      </TableRow>
                      <TableRow>
                        <TableCell className=" border-r">{localized("businessPlanForm_taux_d_actualisation_2")}</TableCell>
                        {results.years.map((y, i) => <TableCell key={i} className="text-right border-r last:border-r-0">{data.discountRate ?? 12}%</TableCell>)}
                      </TableRow>
                      <TableRow className="font-bold">
                        <TableCell className="text-green-700 dark:text-green-300 underline decoration-double border-r">{localized("businessPlanForm_cash_flow_actualise")}</TableCell>
                        {results.years.map((y, i) => <TableCell key={i} className="text-right text-green-700 dark:text-green-300 border-r last:border-r-0">{formatCurrency(y.discountedCashFlow)}</TableCell>)}
                      </TableRow>
                      <TableRow className="font-bold">
                        <TableCell className="text-green-800 dark:text-green-200 border-r">{localized("businessPlanForm_cumul_cash_flow_actualise")}</TableCell>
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
                  {localized("businessPlanForm_tableau_d_exploitation_de_l_annee_de_croisiere")} {results.summary.cruiseYear})
                </CardTitle>
                <CardDescription className="text-center text-green-600/80 dark:text-green-400/80 italic">
                  {localized("businessPlanForm_annee_de_stabilite_representative_du_fonctionn")}
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-6">
                <div className="min-w-0">
                  <Table scrollLabel={localized("cruiseScroll")} className="w-full">
                    <TableHeader>
                      <TableRow className="bg-muted/50">
                        <TableHead className="font-bold">{localized("businessPlanForm_designation_en_tnd")}</TableHead>
                        <TableHead className="text-right font-bold">{localized("businessPlanForm_annee_de_croisiere")}{results.summary.cruiseYear})</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      <TableRow className="font-bold text-green-700 dark:text-green-300">
                        <TableCell>{localized("businessPlanForm_chiffre_d_affaires_ventes")}</TableCell>
                        <TableCell className="text-right">{formatCurrency(results.summary.cruiseYearData.turnover)}</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell>{localized("businessPlanForm_achats_matieres_premieres")}</TableCell>
                        <TableCell className="text-right">({formatCurrency(results.summary.cruiseYearData.materialsCost)})</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell>{localized("businessPlanForm_charges_de_personnel")}</TableCell>
                        <TableCell className="text-right">({formatCurrency(results.summary.cruiseYearData.personnelCost)})</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell>{localized("businessPlanForm_services_exterieurs")}</TableCell>
                        <TableCell className="text-right">({formatCurrency(results.summary.cruiseYearData.servicesExterieursTotal)})</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell>{localized("businessPlanForm_autres_services_exterieurs")}</TableCell>
                        <TableCell className="text-right">({formatCurrency(results.summary.cruiseYearData.autresServicesExterieursTotal)})</TableCell>
                      </TableRow>
                      {results.summary.cruiseYearData.financialCharges > 0 && (
                        <TableRow>
                          <TableCell>{localized("businessPlanForm_charges_financieres_2")}</TableCell>
                          <TableCell className="text-right">({formatCurrency(results.summary.cruiseYearData.financialCharges)})</TableCell>
                        </TableRow>
                      )}
                      <TableRow>
                        <TableCell>{localized("businessPlanForm_amortissements")}</TableCell>
                        <TableCell className="text-right">({formatCurrency(results.summary.cruiseYearData.amortization)})</TableCell>
                      </TableRow>
                      <TableRow className="font-semibold border-t border-green-200 dark:border-green-500/30">
                        <TableCell>{localized("businessPlanForm_resultat_avant_impot")}</TableCell>
                        <TableCell className="text-right">{formatCurrency(results.summary.cruiseYearData.preTaxIncome)}</TableCell>
                      </TableRow>
                      <TableRow className="text-muted-foreground text-xs italic">
                        <TableCell>{localized("businessPlanForm_fiscalite_impots")}</TableCell>
                        <TableCell className="text-right">({formatCurrency(results.summary.cruiseYearData.totalTaxes)})</TableCell>
                      </TableRow>
                      <TableRow className="bg-green-500/15 dark:bg-green-500/20">
                        <TableCell className="text-lg font-bold text-green-800 dark:text-green-200 underline decoration-double">{localized("businessPlanForm_resultat_net_benefice_2")}</TableCell>
                        <TableCell className={`text-right text-lg font-bold ${results.summary.cruiseYearData.netResult > 0 ? 'text-green-800 dark:text-green-200' : 'text-red-700 dark:text-red-400'}`}>
                          {formatCurrency(results.summary.cruiseYearData.netResult)}
                        </TableCell>
                      </TableRow>
                      <TableRow className="italic text-muted-foreground bg-green-500/10 dark:bg-green-500/15">
                        <TableCell>{localized("businessPlanForm_capacite_d_autofinancement_caf")}</TableCell>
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
                  <CardTitle className="text-sm">{localized("businessPlanForm_analyse_des_couts_annee_croisiere")}</CardTitle>
                </CardHeader>
                <CardContent className="pt-4 space-y-3">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">{localized("businessPlanForm_frais_fixes")}</span>
                    <span className="font-semibold">{formatCurrency(results.summary.fixedCostsCruise)}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">{localized("businessPlanForm_frais_variables")}</span>
                    <span className="font-semibold">{formatCurrency(results.summary.variableCostsCruise)}</span>
                  </div>
                  <div className="flex justify-between text-sm border-t pt-2">
                    <RatioTooltipLabel
                      label={localized("businessPlanForm_marge_sur_cout_variable")}
                      signification={localized("businessPlanForm_ce_qui_reste_des_ventes_apres_deduction_des_ch")}
                      formule={localized("businessPlanForm_ca_charges_variables_ca")}
                      className="font-bold text-primary"
                    />
                    <span className="font-bold text-primary">{formatCurrency(results.summary.contributionMarginCruise)}</span>
                  </div>
                  <div className="mt-4 p-3 bg-blue-50 dark:bg-blue-500/10 rounded-lg border border-blue-100 dark:border-blue-500/30 italic text-[11px] text-blue-800 dark:text-blue-200">
                    <RatioTooltipLabel
                      label={localized("businessPlanForm_point_mort_an_v1", { v1: results.summary.cruiseYear })}
                      signification={localized("businessPlanForm_niveau_d_activite_minimum_pour_couvrir_l_integ")}
                      formule={localized("businessPlanForm_charges_fixes_taux_de_marge_sur_cout_variable")}
                      className="font-bold text-blue-900 dark:text-blue-200 not-italic"
                    />{" "}
                    {fixedText(breakEvenText(results.summary, formatCurrency))}
                    <p className="mt-1">{localized("businessPlanForm_niveau_de_ventes_minimum_en_periode_de_croisie")}</p>
                  </div>
                </CardContent>
              </Card>

              <Card className="border-primary/20">
                <CardHeader className="bg-primary/5 pb-3">
                  <CardTitle className="text-sm">{localized("businessPlanForm_indicateurs_de_rentabilite_globale")}</CardTitle>
                </CardHeader>
                <CardContent className="pt-4 space-y-4">
                  <div className="flex justify-between items-center">
                    <div>
                      <RatioTooltipLabel
                        label={localized("businessPlanForm_van_valeur_actuelle_nette")}
                        signification={localized("businessPlanForm_mesure_la_creation_de_valeur_de_l_investisseme")}
                        formule={localized("businessPlanForm_van_cft_1_i_t_i0")}
                        className="text-xs text-muted-foreground"
                      />
                      <p className={`text-lg font-bold ${results.summary.van > 0 ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                        {loanInputsComplete(data) ? formatCurrency(results.summary.van) : localized("businessPlanForm_echeancier_a_verifier")}
                      </p>
                    </div>
                    <div className="text-right">
                      <RatioTooltipLabel
                        label="TRI"
                        signification={localized("businessPlanForm_taux_pour_lequel_la_van_est_nulle_il_represent")}
                        formule={localized("businessPlanForm_0_cft_1_tri_t_i0")}
                        className="text-xs text-muted-foreground justify-end"
                        align="right"
                      />
                      <p className={`text-lg font-bold ${results.summary.roi > 0 ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                        {!loanInputsComplete(data) ? localized("businessPlanForm_echeancier_a_verifier") : Number.isFinite(results.summary.roi) ? results.summary.roi.toFixed(2) + "%" : localized("businessPlanForm_tri_non_calculable")}
                      </p>
                    </div>
                  </div>

                  <div className="p-3 bg-green-50 dark:bg-green-500/10 rounded-lg border border-green-100 dark:border-green-500/30">
                    <RatioTooltipLabel
                      label={localized("businessPlanForm_delai_de_recuperation_du_capital")}
                      signification={localized("businessPlanForm_temps_necessaire_pour_que_les_flux_de_tresorer")}
                      formule={localized("businessPlanForm_investissement_flux_moyens_annuels")}
                      className="text-xs font-bold text-green-800 dark:text-green-300 uppercase"
                    />
                    <p className="text-lg font-black text-green-900 dark:text-green-200 mt-1">
                      {results.summary.payback
                        ? localized("businessPlanForm_v1_ans_et_v2_mois", { v1: results.summary.payback.years, v2: results.summary.payback.months })
                        : (results.summary.totalInvestment > 0 ? localized("repaymentUnavailable") : localized("businessPlanForm_v1_ans_et_v2_mois", { v1: 0, v2: 0 }))}
                      {results.summary.payback && results.summary.payback.years >= data.projectionYears && (
                        <span className="ml-2 text-[10px] font-normal bg-green-200 dark:bg-green-500/20 text-green-800 dark:text-green-200 px-1.5 py-0.5 rounded uppercase font-sans">{localized("businessPlanForm_est")}</span>
                      )}
                    </p>
                    <p className="text-[10px] text-green-700 dark:text-green-400 italic mt-1">{localized("businessPlanForm_temps_necessaire_pour_que_les_cash_flows_rembo")}</p>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* GRAPHIQUES DU SEUIL DE RENTABILITÉ */}
            <div className="grid md:grid-cols-2 gap-8 mt-10">
              <Card className="p-4 border-blue-100 dark:border-blue-500/30 shadow-md">
                <CardHeader className="p-0 pb-6 border-b mb-6">
                  <CardTitle className="text-base font-bold text-blue-800 dark:text-blue-300 uppercase tracking-wider text-center">{localized("businessPlanForm_analyse_du_seuil_de_rentabilite_point_mort_cro")}</CardTitle>
                </CardHeader>
                <div className="h-[400px] w-full mt-4">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart accessibilityLayer data={results.cvpData} margin={{ top: 10, right: isMobile ? 12 : 30, left: isMobile ? 0 : 20, bottom: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={chartGridColor} />
                      <XAxis dataKey="percentage" fontSize={12} unit="%" stroke={chartTickColor} tick={{ fill: chartTickColor }} label={{ value: localized("activityLevel"), position: 'insideBottom', offset: -10, fontSize: 10, fill: chartTickColor }} />
                      <YAxis width={isMobile ? 43 : 60} fontSize={12} stroke={chartTickColor} tick={{ fill: chartTickColor }} tickFormatter={(val) => `${(val / 1000).toFixed(0)}k`} />
                      <Tooltip trigger={isMobile ? "click" : "hover"} formatter={(value: number) => formatCurrency(value)} contentStyle={chartTooltipStyle} />
                      <Legend verticalAlign="top" wrapperStyle={{ color: chartTickColor, fontSize: 12 }} />
                      <Area type="monotone" dataKey="revenue" name={localized("businessPlanForm_chiffre_d_affaires")} stroke="#3B82F6" fill="#3B82F6" fillOpacity={0.1} strokeWidth={2} />
                      <Area type="monotone" dataKey="totalCosts" name={localized("businessPlanForm_couts_totaux_fixes_var")} stroke="#EF4444" fill="#EF4444" fillOpacity={0.1} strokeWidth={2} />
                      <Line type="monotone" dataKey="fixedCosts" name={localized("businessPlanForm_frais_fixes_2")} stroke="#94A3B8" strokeDasharray="5 5" dot={false} strokeWidth={2} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
                <p className="text-[10px] text-muted-foreground italic text-center mt-4">{localized("businessPlanForm_le_point_mort_est_atteint_la_ou_la_courbe_bleu")}</p>
              </Card>

              <Card className="p-4 border-orange-100 dark:border-orange-500/30 shadow-md">
                <CardHeader className="p-0 pb-6 border-b mb-6">
                  <CardTitle className="text-base font-bold text-orange-800 dark:text-orange-300 uppercase tracking-wider text-center">{localized("businessPlanForm_evolution_du_point_mort")}{data.projectionYears} {localized("businessPlanForm_ans")}</CardTitle>
                </CardHeader>
                <div className="h-[400px] w-full mt-4">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart accessibilityLayer data={results.breakEvenEvolution} margin={{ top: 10, right: isMobile ? 12 : 30, left: isMobile ? 0 : 20, bottom: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={chartGridColor} />
                      <XAxis dataKey="year" tickFormatter={(val) => `An ${val}`} fontSize={12} stroke={chartTickColor} tick={{ fill: chartTickColor }} />
                      <YAxis width={isMobile ? 43 : 60} fontSize={12} stroke={chartTickColor} tick={{ fill: chartTickColor }} tickFormatter={(val) => `${(val / 1000).toFixed(0)}k`} />
                      <Tooltip trigger={isMobile ? "click" : "hover"} formatter={(value: number) => formatCurrency(value)} contentStyle={chartTooltipStyle} />
                      <Legend verticalAlign="top" wrapperStyle={{ color: chartTickColor, fontSize: 12 }} />
                      <Line type="monotone" dataKey="turnover" name={localized("businessPlanForm_chiffre_d_affaires")} stroke="#10B981" strokeWidth={3} dot={{ r: 6 }} activeDot={{ r: 8 }} />
                      <Line type="monotone" dataKey="breakEvenPoint" name={localized("businessPlanForm_ca_critique_point_mort")} stroke="#F59E0B" strokeWidth={3} strokeDasharray="8 4" dot={{ r: 6 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <p className="text-[10px] text-muted-foreground italic text-center mt-4">{localized("businessPlanForm_plus_l_ecart_est_grand_entre_le_ca_vert_et_le")}</p>
              </Card>
            </div>

            {/* GRAPHIQUES DE RENTABILITÉ */}
            <div className="flex flex-col gap-8 mt-10">
              <Card className="p-4 border-primary/20 shadow-md">
                <CardHeader className="p-0 pb-6 border-b mb-6">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <CardTitle className="text-base font-bold text-primary uppercase tracking-wider">{localized("businessPlanForm_evolution_de_la_rentabilite_ca_vs_resultat_net")}</CardTitle>
                    <div className="flex flex-wrap gap-3 text-xs font-semibold">
                      <div className="flex items-center gap-1.5"><div className="w-3 h-3 rounded-full bg-[#0A192F] dark:bg-primary"></div> CA</div>
                      <div className="flex items-center gap-1.5"><div className="w-3 h-3 rounded-full bg-[#3D6246] dark:bg-secondary"></div> {localized("businessPlanForm_resultat_net")}</div>
                    </div>
                  </div>
                </CardHeader>
                <div className="h-[450px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart accessibilityLayer data={operatingYears.map((y, i) => ({ name: localized("businessPlanForm_an_v1", { v1: i + 1 }), CA: y.turnover, Net: y.netResult }))} margin={{ top: 20, right: isMobile ? 12 : 30, left: isMobile ? 0 : 20, bottom: 5 }}>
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
                      <Bar dataKey="CA" name={localized("businessPlanForm_chiffre_d_affaires")} fill="#0A192F" radius={[6, 6, 0, 0]} barSize={40} />
                      <Bar dataKey="Net" name={localized("businessPlanForm_resultat_net")} fill="#3D6246" radius={[6, 6, 0, 0]} barSize={40} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>

              <Card className="p-4 border-primary/20 shadow-md">
                <CardHeader className="p-0 pb-6 border-b mb-6">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <CardTitle className="text-base font-bold text-primary uppercase tracking-wider">{localized("businessPlanForm_courbe_de_recuperation_cash_flow_cumule")}</CardTitle>
                    <div className="flex flex-wrap gap-3 text-xs font-semibold">
                      <div className="flex items-center gap-1.5"><div className="w-4 h-4 rounded bg-[#3D6246]/10 border border-[#3D6246]"></div> {localized("businessPlanForm_flux_cumules")}</div>
                      <div className="flex items-center gap-1.5"><div className="w-8 h-0 border-t-2 border-dashed border-[#D9A05B]"></div> {localized("businessPlanForm_investissement")}</div>
                    </div>
                  </div>
                </CardHeader>
                <div className="h-[450px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart accessibilityLayer data={results.cumulativeCFSeries.map(s => ({ ...s, name: localized("businessPlanForm_an_v1", { v1: s.year }), investment: results.summary.totalInvestment }))} margin={{ top: 20, right: isMobile ? 12 : 30, left: isMobile ? 0 : 20, bottom: 5 }}>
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
                      <Line type="monotone" dataKey="investment" name={localized("businessPlanForm_investissement_initial")} stroke="#D9A05B" strokeWidth={3} strokeDasharray="8 8" dot={false} />
                      <Area type="monotone" dataKey="cumulative" name={localized("businessPlanForm_cash_flow_cumule")} stroke="#3D6246" fillOpacity={1} fill="url(#colorCF)" strokeWidth={4} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </div>

            <div className="pt-4 text-center">
              <p className="text-xs text-muted-foreground italic">{localized("businessPlanForm_note_les_projections_sont_calculees_automatiqu")} {data.projectionYears} {localized("businessPlanForm_ans_selon_les_taux_de_croissance_saisis")}</p>
            </div>
            </OperatingAssumptions>
          </div >
        );
      }

      case 9: // FFOM
        return (
          <div className="space-y-6">
            {simplified && <label className="grid gap-1 text-sm">{s("commercial")}<Textarea value={data.marketStudy}
              placeholder={s("commercialHelp")} onChange={event => updateField("marketStudy", event.target.value)} /></label>}
            <div className="grid gap-4 md:grid-cols-2">
              {renderSection("strengths", localized("businessPlanForm_forces"), localized("businessPlanForm_points_forts"))}
              {renderSection("weaknesses", localized("businessPlanForm_faiblesses"), localized("businessPlanForm_points_faibles"))}
              {renderSection("opportunities", localized("businessPlanForm_opportunites"), localized("businessPlanForm_marche"))}
              {renderSection("threats", localized("businessPlanForm_menaces"), localized("businessPlanForm_concurrence"))}
            </div>
          </div>
        );

      case 10: // Conclusion
        return (
          <div className="space-y-6">
            {renderSection("conclusion", localized("businessPlanForm_conclusion_generale"), localized("businessPlanForm_synthese_globale_du_projet"), localized("businessPlanForm_une_synthese_professionnelle_des_points_cles_d"))}
            {renderSection("editorAdvice", localized("businessPlanForm_avis_du_conseiller"), localized("businessPlanForm_recommandations_et_avis_technique"), localized("businessPlanForm_l_avis_critique_et_les_recommandations_strateg"))}

            {data.importedNumberReview?.length > 0 && <section id="imported-number-review" tabIndex={-1} className="space-y-2 rounded-lg border p-4">
              <h3 className="font-semibold">{localized("businessPlanForm_montants_historiques_a_verifier")}</h3>
              <p className="text-sm">{localized("businessPlanForm_verifiez_la_valeur_dans_son_document_d_origine")}</p>
              {data.importedNumberReview.map((issue, index) => <label key={index} className="flex items-start gap-2 break-all text-sm">
                <input type="checkbox" checked={Boolean(issue.reviewed)} onChange={event => updateField("importedNumberReview",
                  data.importedNumberReview.map((entry, row) => row === index ? { ...entry, reviewed: event.target.checked } : entry))} />
                <span>{issue.source} · {issue.field} · {issue.reason} · {JSON.stringify(issue.value)}</span>
              </label>)}
            </section>}
            <div className="rounded-lg border p-4"><h3 className="font-semibold">{localized("businessPlanForm_avant_la_remise_a_la_banque")}</h3>
              {reviewProject(data).length ? <ul className="mt-2 space-y-1 text-sm">{reviewProject(data).map(issue =>
                <li key={issue.text}><button className="text-start underline underline-offset-2" type="button" onClick={() => setCurrentStep(issue.step)}>{localized("businessPlanForm_etape")} {stepNumber(issue.step)} · {fixedText(issue.text)}</button></li>
              )}</ul> : <p className="mt-2 text-sm">{localized("businessPlanForm_les_controles_de_saisie_sont_satisfaits_relise")}</p>}
            </div>

            {/* Relecture financière */}
            <div className="mt-6 rounded-xl border bg-[var(--bpg-action-tint)] p-4 sm:p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h4 className="font-semibold text-foreground">{localized("businessPlanForm_analyse_bancaire_et_relecture")}</h4>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {localized("businessPlanForm_rapprochez_les_besoins_les_ressources_et_les_a")}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <BankingAnalysisDialog data={data} savedReport={auditReport} onSave={setAuditReport} />
                  <AuditDialog businessPlanData={data} />
                </div>
              </div>
            </div>

            <div className="pt-8 flex flex-col items-center justify-center gap-4 border-t mt-8">
              <h3 className="text-lg font-bold">{localized("businessPlanForm_exporter_le_dossier")}</h3>
              <p className="max-w-xl text-center text-sm text-muted-foreground">{localized("businessPlanForm_le_pdf_modifiable_et_le_json_incluent_les_donn")}</p>
              <div className="flex flex-wrap justify-center gap-2">
                {([["pdf", "PDF modifiable"], ["pdf-share", "PDF de présentation"], ["docx", "Word"], ["json", "JSON"]] as const).map(([format, label]) =>
                  <Button key={format} type="button" variant={format === "pdf" ? "default" : "outline"} onClick={() => void handleExportClick(format)}
                    disabled={isExporting !== null || capturingFor !== null} aria-busy={capturingFor === format || isExporting === format} className="gap-2">
                    {capturingFor === format || isExporting === format ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}{fixedText(label)}
                  </Button>)}
              </div>
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  const importDialog = importFile && <Suspense fallback={<p role="status">{localized("businessPlanForm_ouverture_de_l_apercu")}</p>}>
    <ProjectImportDialog key={importFile.name + importFile.lastModified} file={importFile} onClose={() => setImportFile(null)}
      currentProject={isDemoActive || draftBlocked ? undefined : { data, auditReport }} onConfirm={applyImportedProject} />
  </Suspense>;
  if (draftBlocked) return <Card className="mx-auto max-w-lg"><CardHeader>
    <CardTitle>{localized("businessPlanForm_verifier_le_brouillon_historique")}</CardTitle>
    <CardDescription>{localized("businessPlanForm_votre_brouillon_est_conserve_sur_cet_appareil")}</CardDescription>
  </CardHeader><CardContent>
    {openedDraft?.pending ? <Button onClick={() => setImportFile(openedDraft.pending)}>{localized("businessPlanForm_verifier_le_brouillon")}</Button>
      : <label>{localized("businessPlanForm_charger_une_sauvegarde_du_dossier")} <input type="file" accept=".json,.pdf" onChange={handleImportFile} /></label>}
    {importDialog}
  </CardContent></Card>;

  return (
    <div className="bpg-workspace">
      {importDialog}
      <Dialog open={mixedExport !== null} onOpenChange={open => { if (!open) setMixedExport(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{localized("mixedExportTitle")}</DialogTitle>
            <DialogDescription>{localized("mixedExportDescription")}</DialogDescription>
          </DialogHeader>
          <ul className="list-disc ps-5">{mixedSections.map(({ field, label }) => <li key={field}>{label}</li>)}</ul>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMixedExport(null)}>{localized("mixedExportBack")}</Button>
            <Button onClick={() => {
              if (!mixedExport) return;
              setMixedExport(null);
              void handleExportClick(mixedExport, true);
            }}>{localized("mixedExportConfirm")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <nav className="bpg-sidebar" aria-label={localized("businessPlanForm_etapes_du_dossier")}>
        <p className="bpg-eyebrow">{localized("businessPlanForm_mon_dossier")}</p>
        <p className="bpg-nav-title">{data.projectTitle || localized("businessPlanForm_dossier_sans_titre")}</p>
        <ol>{steps.map(step => <li key={step.id}>
          <button type="button" aria-current={currentStep === step.id ? "step" : undefined} onClick={() => handleStepClick(step.id)}>
            <span>{stepNumber(step.id)}</span>{stepName(step)}
          </button>
        </li>)}</ol>
        <label className="bpg-step-mobile">{localized("businessPlanForm_rubrique")}
          <select value={currentStep} onChange={event => handleStepClick(Number(event.target.value))}>
            {steps.map(step => <option key={step.id} value={step.id}>{stepNumber(step.id)}. {stepName(step)}</option>)}
          </select>
        </label>
      </nav>
      <Card className="bpg-editor-card">
        <CardHeader>
          <CardDescription className="bpg-step-caption">{localized("businessPlanForm_etape")} {stepIndex + 1} {localized("businessPlanForm_sur")} {steps.length}</CardDescription>
          <h1 className="bpg-step-heading">{stepName(steps[stepIndex])}</h1>
          <PdfSourceLink source={(data as BusinessPlanData & { pdfRecoverySource?: PdfSource }).pdfRecoverySource} />
        </CardHeader>
        <CardContent>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-2 text-xs text-muted-foreground bg-secondary/50 p-2 rounded w-fit">
                <ShieldCheck className="h-3 w-3 text-green-600" />
                <span role="status">{isDemoActive ? localized("businessPlanForm_demonstration") : saveStatus === "saved" ? localized("businessPlanForm_brouillon_enregistre_sur_cet_appareil") :
                  saveStatus === "error" ? localized("businessPlanForm_sauvegarde_locale_indisponible_telechargez_le") :
                  saveStatus === "conflict" ? localized("businessPlanForm_copie_separee_enregistree_retrouvez_la_a_l_acc") :
                  saveStatus === "paused" ? localized("businessPlanForm_aucune_modification_a_enregistrer") : localized("businessPlanForm_enregistrement")}</span>
              </div>
              <Button type="button" variant="outline" size="sm" className="gap-2" onClick={exportProject}>
                <Save className="h-4 w-4" />
                {localized("businessPlanForm_sauvegarder_en_json")}
              </Button>
              <Button type="button" variant="outline" size="sm" className="gap-2" onClick={importProject}>
                <FolderOpen className="h-4 w-4" />
                {localized("features_ouvrir_un_pdf_ou_un_json")}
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
            <label className="bpg-language-field">
              <span>{localized("documentLanguage")}</span>
              <select value={documentLanguage} onChange={event => updateField("documentLanguage", projectLanguage(event.target.value))}>
                <option value="fr" lang="fr">{localized("header_francais")}</option>
                <option value="ar" lang="ar">العربية</option>
              </select>
            </label>
            <AISettings />
          </div>
          {/* Demo Mode Warning Banner */}
          {isDemoActive && (
            <div className="mb-4 flex flex-col sm:flex-row items-start sm:items-center gap-3 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-700 px-4 py-3">
              <div className="flex items-start gap-2 flex-1">
                <div>
                  <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">{localized("businessPlanForm_dossier_de_demonstration")}</p>
                  <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">
                    {localized("businessPlanForm_vous_explorez")} <strong dir="auto">{simplified ? data.projectTitle : localized("businessPlanForm_atelier_atlas")}</strong> {localized("businessPlanForm_avec_des_donnees_fictives_vos_essais_dans_cet")}
                  </p>
                </div>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={onExitDemoMode}>
                {localized("businessPlanForm_quitter_l_exemple")}
              </Button>
            </div>
          )}
          <StudyThreshold data={data} />
          {renderStep()}
          <div className="bpg-form-navigation mt-8 grid grid-cols-2 items-center gap-3 border-t pt-5 md:grid-cols-3">
            <Button type="button" variant="outline" className="justify-self-start" onClick={prevStep} disabled={currentStep === 1}>
              <ArrowLeft data-directional="" /> {localized("businessPlanForm_precedent")}
            </Button>
            <nav aria-label={localized("businessPlanForm_acces_direct_aux_etapes")} className="hidden min-w-0 flex-wrap justify-center md:flex">
              {steps.map(step => (
                <button key={step.id} type="button" aria-label={stepName(step)} title={stepName(step)}
                  aria-current={currentStep === step.id ? "step" : undefined}
                  className="bpg-step-shortcut grid min-h-6 min-w-5 place-items-center rounded"
                  onClick={() => handleStepClick(step.id)}><span aria-hidden="true" /></button>
              ))}
            </nav>
            {stepIndex < steps.length - 1 ? (
              <Button type="button" className="justify-self-end" onClick={nextStep}>
                {localized("businessPlanForm_suivant")} <ArrowRight data-directional="" />
              </Button>
            ) : (
              <span className="justify-self-end text-right text-sm text-muted-foreground">{localized("businessPlanForm_derniere_etape")}</span>
            )}
          </div>
        </CardContent>
      </Card>


      {/* Hidden Charts for Export Capture */}
      {
        !simplified && capturingFor !== null && capturingFor !== "json" && (
          <div
            ref={chartContainerRef}
            lang={documentLanguage}
            dir="ltr"
            aria-hidden="true"
            style={{ position: 'absolute', top: '-9999px', left: '-9999px', width: '800px', background: 'white', padding: '20px' }}
          >
            {(() => {
              const results = calculateOperatingResults(data);

              return (
                <>
                  <div id="chart-breakeven" className="w-[800px] h-[400px] bg-white p-4">
                    <h3 className="text-center font-bold mb-2">{documentMessage("businessPlanForm_seuil_de_rentabilite")}</h3>
                    <ResponsiveContainer width="100%" height={336}>
                      <AreaChart data={results.cvpData} margin={{ top: 10, right: 30, left: 20, bottom: 20 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                        <XAxis dataKey="percentage" fontSize={12} unit="%" />
                        <YAxis fontSize={12} />
                        <Legend />
                        <Area isAnimationActive={false} type="monotone" dataKey="revenue" name={documentMessage("businessPlanForm_chiffre_d_affaires")} stroke="#3B82F6" fill="#3B82F6" fillOpacity={0.1} strokeWidth={2} />
                        <Area isAnimationActive={false} type="monotone" dataKey="totalCosts" name={documentMessage("businessPlanForm_couts_totaux")} stroke="#EF4444" fill="#EF4444" fillOpacity={0.1} strokeWidth={2} />
                        <Line isAnimationActive={false} type="monotone" dataKey="fixedCosts" name={documentMessage("businessPlanForm_frais_fixes_2")} stroke="#94A3B8" strokeDasharray="5 5" dot={false} strokeWidth={2} />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>

                  <div id="chart-evolution" className="w-[800px] h-[400px] bg-white p-4">
                    <h3 className="text-center font-bold mb-2">{documentMessage("businessPlanForm_evolution_du_point_mort_2")}</h3>
                    <ResponsiveContainer width="100%" height={336}>
                      <LineChart data={results.breakEvenEvolution} margin={{ top: 10, right: 30, left: 20, bottom: 20 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                        <XAxis dataKey="year" tickFormatter={year => documentMessage("businessPlanForm_an_v1", { v1: String(year).replace(/^An\s+/u, "") })} />
                        <YAxis />
                        <Legend />
                        <Line isAnimationActive={false} type="monotone" dataKey="turnover" name={documentMessage("businessPlanForm_chiffre_d_affaires")} stroke="#10B981" strokeWidth={3} dot={{ r: 6 }} />
                        <Line isAnimationActive={false} type="monotone" dataKey="breakEvenPoint" name={documentMessage("businessPlanForm_point_mort")} stroke="#F59E0B" strokeWidth={3} strokeDasharray="8 4" dot={{ r: 6 }} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>

                  <div id="chart-profitability" className="w-[800px] h-[400px] bg-white p-4">
                    <h3 className="text-center font-bold mb-2">{documentMessage("businessPlanForm_rentabilite")}</h3>
                    <ResponsiveContainer width="100%" height={336}>
                      <BarChart data={data.includeYearZero ? results.years.slice(1).map((y, i) => ({ name: documentMessage("businessPlanForm_an_v1", { v1: i + 1 }), CA: y.turnover, Net: y.netResult })) : results.years.map((y, i) => ({ name: documentMessage("businessPlanForm_an_v1", { v1: i + 1 }), CA: y.turnover, Net: y.netResult }))} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                        <XAxis dataKey="name" />
                        <YAxis />
                        <Legend />
                        <Bar isAnimationActive={false} dataKey="CA" name={documentMessage("businessPlanForm_chiffre_d_affaires")} fill="#3B82F6" barSize={40} />
                        <Bar isAnimationActive={false} dataKey="Net" name={documentMessage("businessPlanForm_resultat_net")} fill="#10B981" barSize={40} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  <div id="chart-cashflow" className="w-[800px] h-[400px] bg-white p-4">
                    <h3 className="text-center font-bold mb-2">{documentMessage("businessPlanForm_cash_flow_cumule")}</h3>
                    <ResponsiveContainer width="100%" height={336}>
                      <AreaChart data={results.cumulativeCFSeries.map(s => ({ ...s, name: documentMessage("businessPlanForm_an_v1", { v1: s.year }), investment: results.summary.totalInvestment }))} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                        <XAxis dataKey="name" />
                        <YAxis />
                        <Legend />
                        <Line isAnimationActive={false} type="monotone" dataKey="investment" name={documentMessage("businessPlanForm_investissement")} stroke="#EF4444" strokeWidth={3} strokeDasharray="8 8" dot={false} />
                        <Area isAnimationActive={false} type="monotone" dataKey="cumulative" name={documentMessage("businessPlanForm_cash_flow_cumule")} stroke="#059669" fillOpacity={0.3} strokeWidth={4} />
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
