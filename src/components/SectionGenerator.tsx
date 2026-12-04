import { PROMPT_CATALOGUE_VERSION } from "@/data/projectModel";
import { useEffect, useRef, useState } from "react";
import { Check, Loader2, PenLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { BusinessPlanData } from "@/types/businessPlan";
import { aiManager, grantAIConsent, hasAIConsent } from "@/lib/ai/manager";
import { draftSettings, isSection, makePrompt, prepareDraft, readDraft, sectionUsesDraftNotes, type DraftRequest, type DraftResult, type Intent } from "@/lib/ai/sectionDraft";
import { useFixedText, useLanguage, useMessages } from "@/i18n/languageContext";
import type { Language } from "@/i18n/language";
import type { AcceptedTranslation } from "@/i18n/projectText";

interface SectionGeneratorProps {
  id: string; label: string; value: string; onChange: (value: string) => void;
  placeholder: string; description?: string; context?: string; disabled?: boolean;
  businessPlanData?: BusinessPlanData; isDemoMode?: boolean;
  onAcceptTranslation?: (translation: AcceptedTranslation) => void;
}

interface Review {
  request: DraftRequest;
  original: string;
  start: number;
  end: number;
  provider: ReturnType<typeof aiManager.getProviderId>;
  result?: DraftResult;
  model?: string;
}

const proposals = new Map<string, DraftResult>();
const runningRequests = new Map<string, Promise<{ model?: string; result: DraftResult }>>();
const writingEnabled = import.meta.env.VITE_BTS_WRITING_ASSISTANT !== "off";

function proposalKey(item: Review, model: string | undefined) {
  return JSON.stringify([item.provider, model, PROMPT_CATALOGUE_VERSION, draftSettings(item.request), item.request]);
}

async function generateProposal(item: Review, key: string) {
  try {
    const { prompt, systemInstruction } = makePrompt(item.request);
    const raw = await aiManager.generateSection(prompt, {
      provider: item.provider, purpose: "section", ...draftSettings(item.request), systemInstruction,
    });
    const result = readDraft(raw, item.request);
    const model = aiManager.getProviderId() === item.provider ? aiManager.getDraftModel() : undefined;
    if (model) {
      if (proposals.size >= 24) proposals.delete(proposals.keys().next().value);
      proposals.set(proposalKey(item, model), result);
    }
    return { model, result };
  } finally {
    runningRequests.delete(key);
  }
}

export function SectionGenerator({ id, label, value = "", onChange, placeholder, description, disabled, businessPlanData, onAcceptTranslation }: SectionGeneratorProps) {
  const localized = useMessages();
  const { language } = useLanguage();
  const fixedText = useFixedText();
  const field = useRef<HTMLTextAreaElement>(null);
  const serial = useRef(0);
  const [review, setReview] = useState<Review>();
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [checkedFacts, setCheckedFacts] = useState(false);
  const requiresWholeText = id === "conclusion" || id === "editorAdvice";

  useEffect(() => () => { serial.current++; }, []);

  function close() {
    serial.current++;
    setReview(undefined);
    setPending(false);
    setError("");
    setCheckedFacts(false);
  }

  function begin(mode: Intent, target?: Language) {
    if (!isSection(id)) return;
    const selected = mode === "reformuler" && !requiresWholeText && field.current && field.current.selectionEnd > field.current.selectionStart;
    const start = selected ? field.current.selectionStart : 0;
    const end = selected ? field.current.selectionEnd : value.length;
    const { request, question } = prepareDraft(id, mode, value.slice(start, end), businessPlanData || {}, target, language);
    setNotice(question || "");
    setError("");
    if (request) {
      const item = { request, start, end, original: value, provider: aiManager.getProviderId() };
      const model = aiManager.getDraftModel();
      const result = model ? proposals.get(proposalKey(item, model)) : undefined;
      setCheckedFacts(false);
      if (result && result.statut !== "proposition") {
        setNotice(result.question);
        return;
      }
      setReview({ ...item, model, result });
    }
  }

  function isCurrent(item: Review) {
    if (disabled || id !== item.request.champ || value !== item.original || aiManager.getProviderId() !== item.provider) return false;
    const target = item.request.mode === "traduire" ? item.request.langue : undefined;
    const { request } = prepareDraft(item.request.champ, item.request.mode, value.slice(item.start, item.end), businessPlanData || {}, target, item.request.langueQuestion);
    if (item.result && item.model !== aiManager.getDraftModel()) return false;
    return JSON.stringify(request) === JSON.stringify(item.request);
  }

  async function generate() {
    if (!review || pending) return;
    if (!isCurrent(review)) { setError(localized("sectionGenerator_les_donnees_ont_change_fermez_cette_fenetre_et")); return; }
    const item = review;
    const task = ++serial.current;
    setPending(true);
    setError("");
    try {
      grantAIConsent(item.provider, "section");
      let currentModel = aiManager.getDraftModel();
      let key = proposalKey(item, currentModel);
      let cached = currentModel && proposals.get(key);
      let generation = runningRequests.get(key);
      if (!cached && !generation) {
        await aiManager.init(undefined, "section", item.provider);
        if (task !== serial.current) return;
        currentModel = aiManager.getDraftModel();
        key = proposalKey(item, currentModel);
        cached = currentModel && proposals.get(key);
        generation = runningRequests.get(key);
        if (!cached && !generation) {
          generation = generateProposal(item, key);
          runningRequests.set(key, generation);
        }
      }
      const { model, result } = cached ? { model: currentModel, result: cached } : await generation;
      if (task !== serial.current) return;
      if (result.statut !== "proposition") { setNotice(result.question); close(); return; }
      setReview({ ...item, model, result });
    } catch (e) {
      if (task === serial.current) setError(language === "ar" ? localized("unavailableWriting")
        : e instanceof Error ? e.message : localized("sectionGenerator_le_service_de_redaction_est_indisponible"));
    } finally { if (task === serial.current) setPending(false); }
  }

  function accept() {
    if (!review?.result || review.result.pointsAVerifier?.length && !checkedFacts) return;
    if (!isCurrent(review)) { setError(localized("sectionGenerator_le_dossier_a_change_relancez_la_demande_pour_c")); return; }
    const { original, start, end, result } = review;
    if (review.request.mode === "traduire" && onAcceptTranslation) {
      onAcceptTranslation({ source: original, text: result.texte, language: review.request.langue });
    } else {
      onChange(original.slice(0, start) + result.texte + original.slice(end));
    }
    setNotice(result.question);
    close();
    field.current?.focus();
  }

  const providerName = review && aiManager.providers[review.provider].name;
  const hasDraftNotes = isSection(id) && sectionUsesDraftNotes(id) && Boolean(value.trim());
  const translationHistory = businessPlanData?.acceptedTranslations?.[id] ?? [];
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      {description && <p id={id + "-help"} className="text-sm text-muted-foreground">{description}</p>}
      <Textarea ref={field} id={id} value={value} disabled={disabled}
        placeholder={placeholder} aria-describedby={description ? id + "-help" : undefined}
        onChange={event => { onChange(event.target.value); setNotice(""); }} className="min-h-[96px]" />
      {writingEnabled && isSection(id) && <div className="flex flex-wrap items-center gap-2">
        {value.trim() && <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => begin("reformuler")}>
          <PenLine className="mr-2 h-4 w-4" />{hasDraftNotes ? localized("sectionGenerator_reformuler_mes_notes") : localized("sectionGenerator_reformuler_mon_texte")}
        </Button>}
        {!hasDraftNotes && <Button type="button" variant={value.trim() ? "ghost" : "outline"} size="sm" disabled={disabled} onClick={() => begin("proposer")}>
          {localized("sectionGenerator_proposer_un_texte")}
        </Button>}
        {value.trim() && onAcceptTranslation && <>
          <Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={() => begin("traduire", "fr")}>{localized("translateFrench")}</Button>
          <Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={() => begin("traduire", "ar")}>{localized("translateArabic")}</Button>
        </>}
      </div>}
      {translationHistory.length > 0 && <details className="text-sm">
        <summary>{localized("translationHistory")}</summary>
        {translationHistory.map((entry, index) => <div key={index} className="my-2 space-y-1 rounded-md border p-3">
          {entry.text !== value && <p>{localized("staleTranslation")}</p>}
          <p className="font-semibold">{localized("originalText")}</p>
          <p dir="auto" className="whitespace-pre-wrap break-words">{entry.source}</p>
          <p className="font-semibold">{localized("acceptedTranslation")}</p>
          <p dir="auto" className="whitespace-pre-wrap break-words">{entry.text}</p>
          {entry.source !== value && <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => onChange(entry.source)}>
            {localized("restoreOriginal")}
          </Button>}
        </div>)}
      </details>}
      {value.length > 14000 && <p className="text-sm text-muted-foreground">{requiresWholeText
        ? localized("sectionGenerator_reduisez_le_brouillon_pour_reformuler_cette_ru")
        : localized("sectionGenerator_selectionnez_un_passage_dans_le_champ_pour_le")}</p>}
      {notice && <div role="status" className="rounded-md border-s-2 border-primary bg-muted/50 p-3 text-sm"><strong>{localized("sectionGenerator_a_preciser")}</strong><p dir="auto">{notice}</p></div>}

      {review && <Dialog open onOpenChange={open => { if (!open) close(); }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{review.result ? localized("sectionGenerator_comparer_les_textes") : localized("sectionGenerator_verifier_les_elements_de_redaction")}</DialogTitle>
            <DialogDescription>{review.result ? label : review.provider === "local"
              ? localized("sectionGenerator_le_modele_sera_telecharge_au_premier_usage_pui")
              : localized("writingConsent", { provider: providerName })}</DialogDescription>
          </DialogHeader>
          {review.result ? <>
            <div className="grid gap-4 sm:grid-cols-2">
              <section className="min-w-0 rounded-md border p-3"><h3 className="mb-2 text-sm font-semibold">{localized("sectionGenerator_votre_texte")}{review.start || review.end < value.length ? localized("sectionGenerator_selectionne") : ""}</h3>
                <p dir="auto" className="whitespace-pre-wrap break-words text-sm">{review.original.slice(review.start, review.end) || localized("sectionGenerator_champ_vide")}</p></section>
              <section className="min-w-0 rounded-md border border-primary/30 bg-primary/5 p-3"><h3 className="mb-2 text-sm font-semibold">{localized("sectionGenerator_proposition")}</h3>
                <p dir="auto" className="whitespace-pre-wrap break-words text-sm">{review.result.texte}</p></section>
            </div>
            <p className="text-xs text-muted-foreground">{localized("sectionGenerator_sources_citees")} {review.request.faits.filter(f => review.result.faitsUtilises.includes(f.id)).map(f => fixedText(f.source)).join(language === "ar" ? "، " : ", ")}</p>
            {review.result.pointsAVerifier?.length > 0 && <div className="space-y-2 rounded-md border border-primary/30 p-3 text-sm">
              <p className="font-semibold">{localized("sectionGenerator_validation_renforcee")}</p>
              {language === "ar" ? <p>{localized("reviewWriting")}</p>
                : <ul className="list-disc space-y-1 ps-5">{review.result.pointsAVerifier.map(point => <li key={point}>{point}</li>)}</ul>}
              <label className="flex items-start gap-2">
                <input type="checkbox" className="mt-1" checked={checkedFacts} onChange={event => setCheckedFacts(event.target.checked)} />
                <span>{localized("sectionGenerator_j_ai_compare_la_proposition_avec_les_faits_du")}</span>
              </label>
            </div>}
            {review.result.question && <p className="rounded-md bg-muted p-3 text-sm"><strong>{localized("sectionGenerator_question_hors_dossier")}</strong><br />{review.result.question}</p>}
          </> : <>
            <dl className="max-h-[42vh] space-y-3 overflow-y-auto rounded-md border p-3 text-sm">
              {review.request.faits.map(f => <div key={f.id}><dt className="font-medium">{f.id === "brouillon" ? localized("originalText") : fixedText(f.source)}</dt><dd dir="auto" className="whitespace-pre-wrap break-words text-muted-foreground">{f.valeur}</dd></div>)}
            </dl>
            <p className="text-xs text-muted-foreground">{review.request.mode === "proposer" ? localized("sectionGenerator_la_proposition_s_appuiera_sur_ces_elements")
              : review.request.mode === "traduire" ? localized("translationConsent") : localized("sectionGenerator_la_reformulation_portera_sur_le_brouillon_affi")} {localized("sectionGenerator_retirez_les_informations_confidentielles_de_vo")}</p>
          </>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={close}>{review.result ? localized("sectionGenerator_garder_mon_texte") : localized("sectionGenerator_fermer")}</Button>
            {review.result ? <Button type="button" onClick={accept} disabled={Boolean(review.result.pointsAVerifier?.length && !checkedFacts)}><Check className="mr-2 h-4 w-4" />{localized("sectionGenerator_utiliser_ce_texte")}</Button> :
              <Button type="button" onClick={generate} disabled={pending} aria-busy={pending}>
                {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {pending ? localized("sectionGenerator_redaction_en_cours") : review.provider === "local" ? localized("sectionGenerator_lancer_la_redaction_locale") :
                  hasAIConsent(review.provider, "section") ? localized("sectionGenerator_confirmer_et_envoyer") : localized("sectionGenerator_autoriser_et_envoyer")}
              </Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>}
    </div>
  );
}
