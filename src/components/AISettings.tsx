import { useLanguage, useMessages } from "@/i18n/languageContext";
import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Settings, Check, ExternalLink, Zap, Laptop, Server, Box, Eye, EyeOff } from "lucide-react";
import { aiManager } from "@/lib/ai/manager";
import { toast } from "sonner";
import { AIProviderId } from "@/lib/ai/types";
import { GROQ_CHAT_MODELS } from "@/lib/ai/groq";
import { PuterConnection } from "./PuterConnection";
import { aiErrorText, aiText } from "@/i18n/aiMessages";

/** « auto » + le catalogue Groq — source unique partagée avec le provider Groq. */
const GROQ_MODEL_IDS: string[] = ["auto", ...GROQ_CHAT_MODELS.map((m) => m.id)];

export function AISettings() {
  const localized = useMessages();
    const { language } = useLanguage();
    const [provider, setProvider] = useState<AIProviderId>('local');
    const [isOpen, setIsOpen] = useState(false);
    const [checking, setChecking] = useState(false);
    const [testResult, setTestResult] = useState<{ provider: AIProviderId; message: string; failed?: boolean }>();

    // API Keys state
    const [groqKey, setGroqKey] = useState("");
    const [geminiKey, setGeminiKey] = useState("");

    // Key visibility state
    const [showGroqKey, setShowGroqKey] = useState(false);
    const [showGeminiKey, setShowGeminiKey] = useState(false);

    // Model selection state
    const [groqModel, setGroqModel] = useState("auto");

    // Environment keys check
    const hasGroqEnv = !!import.meta.env.VITE_GROQ_API_KEY;
    const hasGeminiEnv = !!import.meta.env.VITE_GEMINI_API_KEY;

    useEffect(() => {
                if (isOpen) {
                    setProvider(aiManager.getProviderId());
                    setGroqKey(localStorage.getItem("GROQ_API_KEY") || "");
                    setGeminiKey(localStorage.getItem("GEMINI_API_KEY") || "");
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
        // Save keys
        if (groqKey.trim()) localStorage.setItem("GROQ_API_KEY", groqKey.trim());
        else localStorage.removeItem("GROQ_API_KEY");
        if (geminiKey.trim()) localStorage.setItem("GEMINI_API_KEY", geminiKey.trim());
        else localStorage.removeItem("GEMINI_API_KEY");

        // Save models
        localStorage.setItem("GROQ_MODEL", groqModel);

        // Update provider instances
        const providers = aiManager.providers;

        if (providers.groq) {
            const groqProv = providers.groq as unknown as { setApiKey?: (k: string) => void, setModel?: (m: string) => void };
            if (!hasGroqEnv && typeof groqProv.setApiKey === 'function') groqProv.setApiKey(groqKey.trim());
            if (typeof groqProv.setModel === 'function') groqProv.setModel(groqModel);
        }

        if (providers.gemini) {
            const geminiProv = providers.gemini as unknown as { setApiKey?: (k: string) => void };
            if (!hasGeminiEnv && typeof geminiProv.setApiKey === 'function') geminiProv.setApiKey(geminiKey.trim());
        }

        aiManager.configurationChanged();
        setTestResult(undefined);
        await aiManager.setProvider(provider);

        toast.success(localized("aiSettings_configuration_aneti_mise_a_jour"));
        setIsOpen(false);
    };

    const matchesSavedConfiguration = provider === aiManager.getProviderId() &&
        (provider !== "groq" || (hasGroqEnv || groqKey.trim() === (localStorage.getItem("GROQ_API_KEY") || "")) &&
            groqModel === (GROQ_MODEL_IDS.includes(localStorage.getItem("GROQ_MODEL")) ? localStorage.getItem("GROQ_MODEL") : "auto")) &&
        (provider !== "gemini" || hasGeminiEnv || geminiKey.trim() === (localStorage.getItem("GEMINI_API_KEY") || ""));

    async function testConnection() {
        if (checking || !matchesSavedConfiguration) return;
        setChecking(true);
        setTestResult(undefined);
        try {
            const { model, duration } = await aiManager.testConnection(provider);
            setTestResult({ provider, message: [aiText(language, "tested"), model, (duration / 1000).toLocaleString(language) + " s"].filter(Boolean).join(" · ") });
        } catch (error) {
            setTestResult({ provider, message: aiErrorText(language, error, provider), failed: true });
        } finally {
            setChecking(false);
        }
    }

    return (
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogTrigger asChild>
                <Button variant="outline" size="sm" className="gap-2">
                    <Settings className="h-4 w-4" />
                    {localized("aiSettings_mode_expert")}
                </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[600px] overflow-y-auto max-h-[80vh]">
                <DialogHeader>
                    <DialogTitle>{localized("aiSettings_configuration_expert_aneti")}</DialogTitle>
                    <DialogDescription>
                        {localized("aiSettings_choisissez_et_configurez_le_moteur_d_intellige")}
                    </DialogDescription>
                </DialogHeader>

                <div className="grid gap-6 py-4">
                    <RadioGroup value={provider} onValueChange={(v) => setProvider(v as AIProviderId)} className="grid gap-4">

                        {/* Option 1: Groq */}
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
                                                <Label className="text-xs">{localized("aiSettings_modele")}</Label>
                                                <select
                                                    value={groqModel}
                                                    onChange={(e) => setGroqModel(e.target.value)}
                                                    className="w-full text-xs rounded border border-input bg-background px-3 py-1"
                                                >
                                                    <option value="auto">{localized("aiSettings_automatique_meilleur_modele_disponible_recomma")}</option>
                                                    {GROQ_CHAT_MODELS.map((m) => (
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
                                                {hasGroqEnv ? (
                                                    <div className="p-2 bg-muted rounded border text-xs flex items-center gap-2 text-green-600 dark:text-green-400"><Check className="h-3 w-3" /> {localized("aiSettings_configuree_via_env")}</div>
                                                ) : (
                                                    <div className="relative">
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
                                                )}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* Option 2: Gemini */}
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
                                                {hasGeminiEnv ? (
                                                    <div className="p-2 bg-muted rounded border text-xs flex items-center gap-2 text-green-600 dark:text-green-400"><Check className="h-3 w-3" /> {localized("aiSettings_configuree_via_env")}</div>
                                                ) : (
                                                    <div className="relative">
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
                                                )}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* Option 3: Puter.js */}
                        <div className={`flex items-start space-x-3 space-y-0 p-3 rounded-md border ${provider === 'puter' ? 'border-primary bg-primary/5' : 'border-border'}`}>
                            <RadioGroupItem value="puter" id="puter" className="mt-1" />
                            <div className="grid gap-1.5">
                                <Label htmlFor="puter" className="font-semibold flex items-center gap-2">
                                    <Laptop className="h-4 w-4 text-purple-500 dark:text-purple-400" />
                                    {localized("aiSettings_standard_puter_js")}
                                </Label>
                                <p className="text-sm text-muted-foreground">
                                    {aiText(language, "puterDescription")}
                                </p>
                                {provider === "puter" && <PuterConnection />}
                            </div>
                        </div>

                        {/* Option 5: Local */}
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
                </div>
                <div className="space-y-2 border-t pt-3 text-start text-sm" dir={language === "ar" ? "rtl" : "ltr"} data-ai-connection-test>
                    <p>{aiText(language, matchesSavedConfiguration ? "testHelp" : "saveFirst")}</p>
                    <Button type="button" variant="outline" onClick={testConnection}
                        disabled={checking || !matchesSavedConfiguration} aria-busy={checking}>
                        {aiText(language, checking ? "testing" : "test")}
                    </Button>
                    {matchesSavedConfiguration && testResult?.provider === provider && <p role={testResult.failed ? "alert" : "status"}>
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
