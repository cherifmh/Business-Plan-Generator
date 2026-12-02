import type { AIProvider, AIProviderId, GenerationOptions } from "./types";
import { GroqProvider } from "./groq";
import { PuterProvider } from "./puter";
import { LocalProvider } from "./local";
import { GeminiProvider } from "./gemini";

export type AIPurpose = "section" | "audit" | "equipment";
const consents = new Set<string>();
export const hasAIConsent = (provider: AIProviderId, purpose: AIPurpose) => provider === "local" || consents.has(provider + "/" + purpose);
export function grantAIConsent(provider: AIProviderId, purpose: AIPurpose) { consents.add(provider + "/" + purpose); }
export function revokeAIConsent(provider: AIProviderId, purpose: AIPurpose) { consents.delete(provider + "/" + purpose); }

class AIManager {
    readonly providers = { local: new LocalProvider(), groq: new GroqProvider(), puter: new PuterProvider(), gemini: new GeminiProvider() };
    private activeProviderId: keyof typeof this.providers;

    constructor() {
        const saved = localStorage.getItem("PREFERRED_AI_PROVIDER");
        this.activeProviderId = this.supports(saved) ? saved : this.providers.groq.isReady() ? "groq" : "puter";
    }

    private supports(id: string): id is keyof typeof this.providers {
        return Object.prototype.hasOwnProperty.call(this.providers, id);
    }

    getActiveProvider(): AIProvider { return this.providers[this.activeProviderId]; }
    getProviderId() { return this.activeProviderId; }

    getDraftModel() {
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
        localStorage.setItem("PREFERRED_AI_PROVIDER", id);
        await previous.release?.();
    }

    private permittedProvider(purpose: AIPurpose, expected: AIProviderId) {
        if (expected !== this.activeProviderId) throw new Error("Le service sélectionné a changé. Vérifiez la destination puis réessayez.");
        if (!hasAIConsent(expected, purpose)) throw new Error("Autorisez d’abord cet usage du service dans la plateforme.");
        return this.getActiveProvider();
    }

    async init(progress?: (data: Record<string, unknown>) => void, purpose: AIPurpose = "audit", expected: AIProviderId = this.activeProviderId) {
        return this.permittedProvider(purpose, expected).init(progress);
    }

    async generateSection(prompt: string, options: GenerationOptions & { purpose?: AIPurpose; provider?: AIProviderId } = {}) {
        const { purpose = "audit", provider = this.activeProviderId, ...generation } = options;
        return this.permittedProvider(purpose, provider).generate(prompt, generation);
    }

    isReady() { return this.getActiveProvider().isReady(); }
}
export const aiManager = new AIManager();
