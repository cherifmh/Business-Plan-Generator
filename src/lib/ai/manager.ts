import { AIError, normalizeAIError, type AIExecutionInfo, type AIProvider, type AIProviderId, type GenerationOptions, type ModelCapability } from "./types";
import { GroqProvider } from "./groq";
import { PuterProvider } from "./puter";
import { LocalProvider } from "./local";
import { GeminiProvider } from "./gemini";
import { clearCachedModels, getQualifiedModels } from "./modelRegistry";

export type AIPurpose = "section" | "audit" | "equipment";
const consents = new Set<string>();
export const hasAIConsent = (provider: AIProviderId, purpose: AIPurpose) => provider === "local" || consents.has(provider + "/" + purpose);
export function grantAIConsent(provider: AIProviderId, purpose: AIPurpose) { consents.add(provider + "/" + purpose); }
export function revokeAIConsent(provider: AIProviderId, purpose: AIPurpose) { consents.delete(provider + "/" + purpose); }

const FALLBACK_ORDER: readonly ("puter" | "groq" | "gemini")[] = ["puter", "groq", "gemini"];
const INTER_PROVIDER_RETRYABLE = new Set(["quota", "upstreamRate", "unavailable", "model", "timeout"]);

class AIManager {
    readonly providers = { local: new LocalProvider(), groq: new GroqProvider(), puter: new PuterProvider(), gemini: new GeminiProvider() };
    private activeProviderId: keyof typeof this.providers;
    private configurationVersion = 0;
    private allowFallback = localStorage.getItem("AI_ALLOW_FALLBACK") === "true";
    private lastExecution?: AIExecutionInfo;

    constructor() {
        const saved = localStorage.getItem("PREFERRED_AI_PROVIDER");
        this.activeProviderId = this.supports(saved) ? saved : "puter";
    }

    private supports(id: string | null): id is keyof typeof this.providers {
        return Boolean(id) && Object.prototype.hasOwnProperty.call(this.providers, id);
    }

    getActiveProvider(): AIProvider { return this.providers[this.activeProviderId]; }
    getProviderId() { return this.activeProviderId; }
    getConfigurationVersion() { return this.configurationVersion; }
    configurationChanged() { this.configurationVersion++; this.lastExecution = undefined; }
    getAllowFallback() { return this.allowFallback; }
    getLastExecution() { return this.lastExecution; }

    setAllowFallback(allowed: boolean) {
        if (this.allowFallback === allowed) return;
        this.allowFallback = allowed;
        localStorage.setItem("AI_ALLOW_FALLBACK", allowed ? "true" : "false");
    }

    getDraftModel() {
        if (this.lastExecution?.model) {
            return this.lastExecution.model;
        }
        switch (this.activeProviderId) {
            case "local": return "Xenova/LaMini-Flan-T5-783M";
            case "gemini": return this.providers.gemini.getDraftModel();
            case "groq": return this.providers.groq.getDraftModel();
            case "puter": return this.providers.puter.getDraftModel();
        }
    }

    async setProvider(id: AIProviderId) {
        if (!this.supports(id) || id === this.activeProviderId) return;
        const previous = this.getActiveProvider();
        this.activeProviderId = id;
        this.configurationChanged();
        localStorage.setItem("PREFERRED_AI_PROVIDER", id);
        await previous.release?.();
    }

    private permittedProvider(purpose: AIPurpose, expected: AIProviderId) {
        if (expected !== this.activeProviderId) throw new AIError("changed");
        if (!hasAIConsent(expected, purpose)) throw new AIError("consent");
        return this.getActiveProvider();
    }

    async init(progress?: (data: Record<string, unknown>) => void, purpose: AIPurpose = "audit", expected: AIProviderId = this.activeProviderId) {
        return this.permittedProvider(purpose, expected).init(progress);
    }

    private isAlternativeReady(id: "puter" | "groq" | "gemini"): boolean {
        if (id === "puter") return this.providers.puter.isSignedIn();
        return this.providers[id].isReady();
    }

    async generateSection(prompt: string, options: GenerationOptions & { purpose?: AIPurpose; provider?: AIProviderId } = {}) {
        const { purpose = "audit", provider = this.activeProviderId, ...generation } = options;
        const selected = this.permittedProvider(purpose, provider);
        try {
            const text = await selected.generate(prompt, generation);
            const usedModel = selected.getDraftModel?.() ?? this.getDraftModel();
            const intraFallback = selected.getFallbackUsed?.() ?? false;
            const truncated = selected.getWasTruncated?.() ?? false;
            this.lastExecution = { provider, model: usedModel, fallbackUsed: intraFallback, truncated };
            return text;
        } catch (error) {
            const primaryError = normalizeAIError(error, provider);
            if (!this.allowFallback || !INTER_PROVIDER_RETRYABLE.has(primaryError.code)) {
                throw primaryError;
            }
            for (const candidateId of FALLBACK_ORDER) {
                if (candidateId === provider || !this.isAlternativeReady(candidateId)) continue;
                try {
                    const candidate = this.providers[candidateId];
                    const text = await candidate.generate(prompt, generation);
                    this.lastExecution = {
                        provider: candidateId,
                        model: candidate.getDraftModel?.(),
                        fallbackUsed: true,
                        truncated: candidate.getWasTruncated?.() ?? false,
                        fromProvider: provider,
                        fromModel: selected.getDraftModel?.(),
                    };
                    return text;
                } catch {
                    // Continue to next configured fallback provider if eligible.
                }
            }
            throw primaryError;
        }
    }

    async refreshModels(providerId: AIProviderId): Promise<ModelCapability[]> {
        clearCachedModels(providerId);
        switch (providerId) {
            case "puter": return this.providers.puter.discoverModels(true);
            case "groq": return this.providers.groq.discoverModels(true);
            case "gemini": return this.providers.gemini.discoverModels(true);
            default: return [...getQualifiedModels(providerId)];
        }
    }

    async testConnection(expected: AIProviderId) {
        if (expected !== this.activeProviderId) throw new AIError("changed");
        const start = performance.now();
        try {
            const provider = this.getActiveProvider();
            const text = await provider.generate("Réponds uniquement par le mot OK.", { maxTokens: 1024, taskComplexity: "simple" });
            if (!text.trim()) throw new AIError("empty");
            if (!/^ok[.!]?$/iu.test(text.trim())) throw new AIError("format");
            const model = provider.getDraftModel?.() ?? this.getDraftModel();
            const fallbackUsed = provider.getFallbackUsed?.() ?? false;
            this.lastExecution = { provider: expected, model, fallbackUsed };
            return { model, duration: Math.round(performance.now() - start), fallbackUsed };
        } catch (error) {
            throw normalizeAIError(error, expected);
        }
    }

    async testDraftConnection(
        expected: AIProviderId,
        overrides: { groqKey?: string; groqModel?: string; geminiKey?: string; puterModel?: string },
    ) {
        const start = performance.now();
        let tempProvider: AIProvider;
        if (expected === "groq") {
            const p = new GroqProvider();
            p.setApiKey(overrides.groqKey ?? "");
            p.setModel(overrides.groqModel ?? "auto");
            tempProvider = p;
        } else if (expected === "gemini") {
            const p = new GeminiProvider();
            p.setApiKey(overrides.geminiKey ?? "");
            tempProvider = p;
        } else if (expected === "puter") {
            // Reuse active Puter instance to preserve signed-in session state, testing selected model.
            const puter = this.providers.puter;
            const prevModel = puter.getSelectedModel();
            if (overrides.puterModel && overrides.puterModel !== prevModel) {
                puter.setModel(overrides.puterModel);
            }
            try {
                const text = await puter.generate("Réponds uniquement par le mot OK.", { maxTokens: 1024, taskComplexity: "simple" });
                if (!text.trim()) throw new AIError("empty");
                if (!/^ok[.!]?$/iu.test(text.trim())) throw new AIError("format");
                return { model: puter.getDraftModel(), duration: Math.round(performance.now() - start), fallbackUsed: puter.getFallbackUsed() };
            } finally {
                if (overrides.puterModel && overrides.puterModel !== prevModel) {
                    puter.setModel(prevModel);
                }
            }
        } else {
            tempProvider = this.providers.local;
        }
        try {
            const text = await tempProvider.generate("Réponds uniquement par le mot OK.", { maxTokens: 1024, taskComplexity: "simple" });
            if (!text.trim()) throw new AIError("empty");
            if (!/^ok[.!]?$/iu.test(text.trim())) throw new AIError("format");
            return {
                model: tempProvider.getDraftModel?.(),
                duration: Math.round(performance.now() - start),
                fallbackUsed: tempProvider.getFallbackUsed?.() ?? false,
            };
        } catch (error) {
            throw normalizeAIError(error, expected);
        }
    }

    isReady() { return this.getActiveProvider().isReady(); }
}
export const aiManager = new AIManager();
