import { useLanguage, useMessages } from "@/i18n/languageContext";
import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Settings, ExternalLink, Zap, Laptop, Server, Eye, EyeOff, RefreshCw, Trash2 } from "lucide-react";
import { aiManager } from "@/lib/ai/manager";
import { toast } from "sonner";
import type { AIProviderId, ModelCapability } from "@/lib/ai/types";
import { GROQ_CHAT_MODELS } from "@/lib/ai/groq";
import { PuterConnection } from "./PuterConnection";
import { PUTER_AUTO_MODEL, PUTER_FREE_MODELS } from "@/lib/ai/puter";
import { aiErrorText, aiText } from "@/i18n/aiMessages";
import { MODEL_REGISTRY_VERIFIED_DATE, getQualifiedModels } from "@/lib/ai/modelRegistry";

/** « auto » + le catalogue Groq — source unique partagée avec le provider Groq. */
const GROQ_MODEL_IDS: string[] = ["auto", ...GROQ_CHAT_MODELS.map((m) => m.id)];

export function AISettings() {
  const localized = useMessages();
  const { language } = useLanguage();
  const [provider, setProvider] = useState<AIProviderId>('puter');
  const [isOpen, setIsOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [testResult, setTestResult] = useState<{ provider: AIProviderId; message: string; failed?: boolean }>();
  const [discoveredModels, setDiscoveredModels] = useState<Partial<Record<AIProviderId, ModelCapability[]>>>({});
  const [lastVerified, setLastVerified] = useState<string>(MODEL_REGISTRY_VERIFIED_DATE);

  // API Keys state
  const [groqKey, setGroqKey] = useState("");
  const [geminiKey, setGeminiKey] = useState("");
  const [allowFallback, setAllowFallback] = useState(false);

  // Key visibility state
  const [showGroqKey, setShowGroqKey] = useState(false);
  const [showGeminiKey, setShowGeminiKey] = useState(false);

  // Model selection state
  const [groqModel, setGroqModel] = useState("auto");
  const [puterModel, setPuterModel] = useState(() => aiManager.providers.puter.getSelectedModel());

  useEffect(() => {
    if (isOpen) {
      setProvider(aiManager.getProviderId());
      setGroqKey(localStorage.getItem("GROQ_API_KEY") || "");
      setGeminiKey(localStorage.getItem("GEMINI_API_KEY") || "");
      setPuterModel(aiManager.providers.puter.getSelectedModel());
      setAllowFallback(aiManager.getAllowFallback());
      setTestResult(undefined);
      const savedModel = localStorage.getItem("GROQ_MODEL") || "auto";
      if (GROQ_MODEL_IDS.includes(savedModel)) {
        setGroqModel(savedModel);
      } else {
        setGroqModel("auto");
        localStorage.setItem("GROQ_MODEL", "auto");
      }
    }
  }, [isOpen]);

  const handleSave = async () => {
    const providers = aiManager.providers;
    providers.groq.setApiKey(groqKey);
    providers.groq.setModel(groqModel);
    providers.gemini.setApiKey(geminiKey);
    providers.puter.setModel(puterModel);
    aiManager.setAllowFallback(allowFallback);

    aiManager.configurationChanged();
    setTestResult(undefined);
    await aiManager.setProvider(provider);

    toast.success(localized("aiSettings_configuration_aneti_mise_a_jour"));
    setIsOpen(false);
  };

  async function refreshModelsFor(target: AIProviderId) {
    if (refreshing) return;
    setRefreshing(true);
    try {
      let models: ModelCapability[] = [];
      if (target === "groq") {
        const previousKey = localStorage.getItem("GROQ_API_KEY") || "";
        if (groqKey.trim() !== previousKey) aiManager.providers.groq.setApiKey(groqKey);
        models = await aiManager.refreshModels("groq");
        if (groqKey.trim() !== previousKey) aiManager.providers.groq.setApiKey(previousKey);
      } else if (target === "gemini") {
        const previousKey = localStorage.getItem("GEMINI_API_KEY") || "";
        if (geminiKey.trim() !== previousKey) aiManager.providers.gemini.setApiKey(geminiKey);
        models = await aiManager.refreshModels("gemini");
        if (geminiKey.trim() !== previousKey) aiManager.providers.gemini.setApiKey(previousKey);
      } else {
        models = await aiManager.refreshModels(target);
      }
      setDiscoveredModels(prev => ({ ...prev, [target]: models }));
      setLastVerified(new Date().toISOString().slice(0, 10));
      toast.success(aiText(language, "modelsUpdated", models.length));
    } catch (error) {
      toast.error(aiErrorText(language, error, target));
    } finally {
      setRefreshing(false);
    }
  }

  async function testConnection() {
    if (checking) return;
    setChecking(true);
    setTestResult(undefined);
    try {
      const { model, duration, fallbackUsed } = await aiManager.testDraftConnection(provider, {
        groqKey,
        groqModel,
        geminiKey,
        puterModel,
      });
      const parts = [
        aiText(language, "tested"),
        model,
        fallbackUsed ? aiText(language, "fallbackNotice") : undefined,
        (duration / 1000).toLocaleString(language) + " s",
      ].filter(Boolean);
      setTestResult({ provider, message: parts.join(" · ") });
    } catch (error) {
      setTestResult({ provider, message: aiErrorText(language, error, provider), failed: true });
    } finally {
      setChecking(false);
    }
  }

  const puterOptions = discoveredModels.puter?.length
    ? [{ id: PUTER_AUTO_MODEL, label: aiText(language, "puterAuto") }, ...discoveredModels.puter.map(m => ({ id: m.id, label: m.label }))]
    : PUTER_FREE_MODELS.map(m => ({ id: m.id, label: m.id === PUTER_AUTO_MODEL ? aiText(language, "puterAuto") : m.label }));
  const groqOptions = discoveredModels.groq?.length ? discoveredModels.groq : getQualifiedModels("groq");
  const geminiOptions = discoveredModels.gemini?.length ? discoveredModels.gemini : getQualifiedModels("gemini");

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2">
          <Settings className="h-4 w-4" />
          {localized("aiSettings_mode_expert")}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[600px] overflow-y-auto max-h-[85vh]">
        <DialogHeader>
          <DialogTitle>{localized("aiSettings_configuration_expert_aneti")}</DialogTitle>
          <DialogDescription>
            {localized("aiSettings_choisissez_et_configurez_le_moteur_d_intellige")}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-3">
          <RadioGroup value={provider} onValueChange={(v) => { setProvider(v as AIProviderId); setTestResult(undefined); }} className="grid gap-4">

            {/* Option 1: Puter.js */}
            <div className={`flex items-start space-x-3 space-y-0 p-3 rounded-md border ${provider === 'puter' ? 'border-primary bg-primary/5' : 'border-border'}`}>
              <RadioGroupItem value="puter" id="puter" className="mt-1" />
              <div className="flex-1 grid gap-1.5">
                <Label htmlFor="puter" className="font-semibold flex items-center gap-2">
                  <Laptop className="h-4 w-4 text-purple-500 dark:text-purple-400" />
                  {localized("aiSettings_standard_puter_js")}
                </Label>
                <p className="text-sm text-muted-foreground">
                  {aiText(language, "puterDescription")}
                </p>
                {provider === "puter" && <div className="grid gap-2 mt-1" data-puter-settings>
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="puter-model" className="text-xs">{aiText(language, "puterModel")}</Label>
                    <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs gap-1"
                      onClick={() => void refreshModelsFor("puter")} disabled={refreshing}>
                      <RefreshCw className={`h-3 w-3 ${refreshing ? "animate-spin" : ""}`} />
                      {aiText(language, refreshing ? "refreshingModels" : "refreshModels")}
                    </Button>
                  </div>
                  <select id="puter-model" value={puterModel} onChange={event => setPuterModel(event.target.value)}
                    className="w-full rounded border border-input bg-background px-3 py-1 text-sm">
                    {puterOptions.map(model => <option key={model.id} value={model.id}>{model.label}</option>)}
                  </select>
                  <PuterConnection />
                </div>}
              </div>
            </div>

            {/* Option 2: Groq */}
            <div className={`p-3 rounded-md border ${provider === 'groq' ? 'border-primary bg-primary/5' : 'border-border'}`}>
              <div className="flex items-start space-x-3">
                <RadioGroupItem value="groq" id="groq" className="mt-1" />
                <div className="flex-1 grid gap-1.5">
                  <Label htmlFor="groq" className="font-semibold flex items-center gap-2">
                    <Zap className="h-4 w-4 text-amber-500 dark:text-amber-400" />
                    {localized("aiSettings_groq_par_defaut")}
                  </Label>
                  <p className="text-sm text-muted-foreground">
                    {aiText(language, "groqDescription")}
                  </p>
                  {provider === 'groq' && (
                    <div className="mt-2 space-y-3">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <Label className="text-xs">{localized("aiSettings_modele")}</Label>
                          <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs gap-1"
                            onClick={() => void refreshModelsFor("groq")} disabled={refreshing || !groqKey.trim()}>
                            <RefreshCw className={`h-3 w-3 ${refreshing ? "animate-spin" : ""}`} />
                            {aiText(language, refreshing ? "refreshingModels" : "refreshModels")}
                          </Button>
                        </div>
                        <select
                          value={groqModel}
                          onChange={(e) => setGroqModel(e.target.value)}
                          className="w-full text-xs rounded border border-input bg-background px-3 py-1"
                        >
                          <option value="auto">{localized("aiSettings_automatique_meilleur_modele_disponible_recomma")}</option>
                          {groqOptions.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <Label htmlFor="groqKey" className="text-xs">{localized("aiSettings_cle_api_groq")}</Label>
                          <a
                            href="https://console.groq.com/keys"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs text-primary flex items-center gap-1 hover:underline font-medium"
                          >
                            <ExternalLink className="h-3 w-3" />
                            {localized("aiSettings_obtenir_une_cle")}
                          </a>
                        </div>
                        <div className="flex gap-1.5">
                          <div className="relative flex-1">
                            <Input
                              id="groqKey"
                              type={showGroqKey ? "text" : "password"}
                              value={groqKey}
                              onChange={e => setGroqKey(e.target.value)}
                              placeholder={localized("aiSettings_gsk")}
                              className="h-8 text-xs pr-8"
                            />
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="absolute right-0 top-0 h-8 w-8 text-muted-foreground"
                              onClick={() => setShowGroqKey(!showGroqKey)}
                            >
                              {showGroqKey ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                            </Button>
                          </div>
                          {groqKey && (
                            <Button type="button" variant="outline" size="icon" className="h-8 w-8 shrink-0"
                              title={aiText(language, "clearKey")} aria-label={aiText(language, "clearKey")}
                              onClick={() => setGroqKey("")}>
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Option 3: Gemini */}
            <div className={`p-3 rounded-md border ${provider === 'gemini' ? 'border-primary bg-primary/5' : 'border-border'}`}>
              <div className="flex items-start space-x-3">
                <RadioGroupItem value="gemini" id="gemini" className="mt-1" />
                <div className="flex-1 grid gap-1.5">
                  <Label htmlFor="gemini" className="font-semibold flex items-center gap-2">
                    <ExternalLink className="h-4 w-4 text-blue-500 dark:text-blue-400" />
                    {localized("aiSettings_google_gemini")}
                  </Label>
                  <p className="text-sm text-muted-foreground">
                    {aiText(language, "geminiDescription")}
                  </p>
                  {provider === 'gemini' && (
                    <div className="mt-2 space-y-3">
                      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                        <span>{geminiOptions.map(m => m.label).join(" · ")}</span>
                        <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs gap-1 shrink-0"
                          onClick={() => void refreshModelsFor("gemini")} disabled={refreshing || !geminiKey.trim()}>
                          <RefreshCw className={`h-3 w-3 ${refreshing ? "animate-spin" : ""}`} />
                          {aiText(language, refreshing ? "refreshingModels" : "refreshModels")}
                        </Button>
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <Label htmlFor="geminiKey" className="text-xs">{localized("aiSettings_cle_api_gemini")}</Label>
                          <a
                            href="https://aistudio.google.com/api-keys"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs text-primary flex items-center gap-1 hover:underline font-medium"
                          >
                            <ExternalLink className="h-3 w-3" />
                            {localized("aiSettings_obtenir_une_cle")}
                          </a>
                        </div>
                        <div className="flex gap-1.5">
                          <div className="relative flex-1">
                            <Input
                              id="geminiKey"
                              type={showGeminiKey ? "text" : "password"}
                              value={geminiKey}
                              onChange={e => setGeminiKey(e.target.value)}
                              placeholder={localized("aiSettings_aizasy")}
                              className="h-8 text-xs pr-8"
                            />
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="absolute right-0 top-0 h-8 w-8 text-muted-foreground"
                              onClick={() => setShowGeminiKey(!showGeminiKey)}
                            >
                              {showGeminiKey ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                            </Button>
                          </div>
                          {geminiKey && (
                            <Button type="button" variant="outline" size="icon" className="h-8 w-8 shrink-0"
                              title={aiText(language, "clearKey")} aria-label={aiText(language, "clearKey")}
                              onClick={() => setGeminiKey("")}>
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Option 4: Local */}
            <div className={`flex items-start space-x-3 space-y-0 p-3 rounded-md border ${provider === 'local' ? 'border-primary bg-primary/5' : 'border-border'}`}>
              <RadioGroupItem value="local" id="local" className="mt-1" />
              <div className="grid gap-1.5">
                <Label htmlFor="local" className="font-semibold flex items-center gap-2">
                  <Server className="h-4 w-4 text-gray-500 dark:text-gray-400" />
                  {localized("aiSettings_serveur_interne_local_bientot")}
                </Label>
                <p className="text-sm text-muted-foreground">
                  {localized("aiSettings_execution_sur_votre_machine_non_disponible_pou")}
                </p>
              </div>
            </div>

          </RadioGroup>

          <label className="flex items-start gap-2 rounded-md border p-3 text-xs leading-relaxed">
            <input type="checkbox" className="mt-0.5" checked={allowFallback} onChange={event => setAllowFallback(event.target.checked)} />
            <span>
              <strong className="block font-medium">{aiText(language, "allowFallback")}</strong>
              <span className="text-muted-foreground">{aiText(language, "allowFallbackHelp")}</span>
            </span>
          </label>
        </div>

        <div className="space-y-2 border-t pt-3 text-start text-sm" dir={language === "ar" ? "rtl" : "ltr"} data-ai-connection-test>
          <p className="text-xs text-muted-foreground">{aiText(language, "testHelp")} · {aiText(language, "lastVerified", lastVerified)}</p>
          <Button type="button" variant="outline" onClick={testConnection}
            disabled={checking} aria-busy={checking}>
            {aiText(language, checking ? "testing" : "test")}
          </Button>
          {testResult?.provider === provider && <p role={testResult.failed ? "alert" : "status"} className={testResult.failed ? "text-destructive" : "text-emerald-700 dark:text-emerald-400"}>
            {testResult.message}
          </p>}
        </div>
        <div className="flex justify-end pt-2">
          <Button onClick={handleSave} disabled={checking}>{localized("aiSettings_enregistrer_la_configuration")}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
