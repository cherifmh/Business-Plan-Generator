import type { AIProviderId, ModelCapability, TaskComplexity } from "./types";

export const MODEL_REGISTRY_VERIFIED_DATE = "2026-12-07";

// Qualified Groq models (dec 2026). Legacy/excluded models are intentionally absent.
export const GROQ_EXCLUDED_MODELS = new Set([
    "llama-3.1-8b-instant",
    "llama-3.3-70b-versatile",
    "qwen/qwen3-32b",
    "qwen/qwen3.6-27b",
    "groq/compound",
    "groq/compound-mini",
]);

export const GROQ_QUALIFIED_MODELS: readonly ModelCapability[] = [
    {
        id: "openai/gpt-oss-120b",
        provider: "groq",
        label: "GPT-OSS 120B",
        status: "stable",
        freeTierEligible: true,
        supportsText: true,
        supportsJson: true,
        reasoning: {
            param: "reasoning_effort",
            supportedLevels: ["low", "medium", "high"],
            defaultLevel: "medium",
            simpleLevel: "low",
            complexLevel: "low",
            supportsIncludeReasoningFalse: true,
        },
        priority: { complex: 1, structured: 1, simple: 2 },
        maxOutputTokens: 8192,
        lastVerifiedAt: MODEL_REGISTRY_VERIFIED_DATE,
    },
    {
        id: "openai/gpt-oss-20b",
        provider: "groq",
        label: "GPT-OSS 20B",
        status: "stable",
        freeTierEligible: true,
        supportsText: true,
        supportsJson: true,
        reasoning: {
            param: "reasoning_effort",
            supportedLevels: ["low", "medium", "high"],
            defaultLevel: "medium",
            simpleLevel: "low",
            complexLevel: "low",
            supportsIncludeReasoningFalse: true,
        },
        priority: { simple: 1, complex: 2, structured: 2 },
        maxOutputTokens: 8192,
        lastVerifiedAt: MODEL_REGISTRY_VERIFIED_DATE,
    },
    {
        id: "qwen/qwen3.8-27b",
        provider: "groq",
        label: "Qwen 3.8 27B (Expérimental)",
        status: "experimental",
        freeTierEligible: true,
        supportsText: true,
        supportsJson: true,
        reasoning: {
            param: "reasoning_effort",
            supportedLevels: ["none", "low", "medium", "high"],
            defaultLevel: "none",
            simpleLevel: "none",
            complexLevel: "none",
            disableValue: "none",
            supportsHiddenFormat: true,
        },
        priority: { simple: 3, complex: 3, structured: 3 },
        maxOutputTokens: 8192,
        lastVerifiedAt: MODEL_REGISTRY_VERIFIED_DATE,
    },
];

// Qualified Gemini models (dec 2026). Paid-only (carbon/neon) and retired models (1.5/2.0/2.5-flash/2.5-pro) excluded.
export const GEMINI_EXCLUDED_MODELS = new Set([
    "gemini-4-carbon",
    "gemini-4-neon",
    "gemini-1.5-flash",
    "gemini-1.5-flash-latest",
    "gemini-1.5-pro",
    "gemini-2.0-flash",
    "gemini-2.0-flash-lite",
    "gemini-2.5-flash",
    "gemini-2.5-pro",
]);

export const GEMINI_QUALIFIED_MODELS: readonly ModelCapability[] = [
    {
        id: "gemini-4-hydrogen",
        provider: "gemini",
        label: "Gemini 4 Hydrogen",
        status: "stable",
        freeTierEligible: true,
        supportsText: true,
        supportsJson: true,
        reasoning: {
            param: "thinkingLevel",
            supportedLevels: ["LOW", "MEDIUM", "HIGH", "XHIGH"],
            defaultLevel: "HIGH",
            simpleLevel: "LOW",
            complexLevel: "LOW",
        },
        priority: { complex: 1, structured: 1, simple: 2 },
        maxOutputTokens: 8192,
        lastVerifiedAt: MODEL_REGISTRY_VERIFIED_DATE,
    },
    {
        id: "gemini-3.8-flash",
        provider: "gemini",
        label: "Gemini 3.8 Flash",
        status: "stable",
        freeTierEligible: true,
        supportsText: true,
        supportsJson: true,
        reasoning: {
            param: "thinkingLevel",
            supportedLevels: ["LOW", "MEDIUM", "HIGH"],
            defaultLevel: "MEDIUM",
            simpleLevel: "LOW",
            complexLevel: "LOW",
        },
        priority: { complex: 2, structured: 2, simple: 3 },
        maxOutputTokens: 8192,
        lastVerifiedAt: MODEL_REGISTRY_VERIFIED_DATE,
    },
    {
        id: "gemini-3.5-flash-lite",
        provider: "gemini",
        label: "Gemini 3.5 Flash-Lite",
        status: "stable",
        freeTierEligible: true,
        supportsText: true,
        supportsJson: true,
        reasoning: {
            param: "thinkingLevel",
            supportedLevels: ["MINIMAL", "LOW", "MEDIUM", "HIGH"],
            defaultLevel: "MINIMAL",
            simpleLevel: "MINIMAL",
            complexLevel: "LOW",
        },
        priority: { simple: 1, complex: 3, structured: 3 },
        maxOutputTokens: 8192,
        lastVerifiedAt: MODEL_REGISTRY_VERIFIED_DATE,
    },
    {
        id: "gemini-3.1-flash-lite",
        provider: "gemini",
        label: "Gemini 3.1 Flash-Lite (Repli)",
        status: "experimental",
        freeTierEligible: true,
        supportsText: true,
        supportsJson: true,
        reasoning: {
            param: "thinkingLevel",
            supportedLevels: ["MINIMAL", "LOW", "MEDIUM", "HIGH"],
            defaultLevel: "MINIMAL",
            simpleLevel: "MINIMAL",
            complexLevel: "LOW",
        },
        priority: { simple: 4, complex: 4, structured: 4 },
        maxOutputTokens: 8192,
        lastVerifiedAt: MODEL_REGISTRY_VERIFIED_DATE,
    },
    {
        id: "gemini-2.5-flash-lite",
        provider: "gemini",
        label: "Gemini 2.5 Flash-Lite (Historique)",
        status: "legacy",
        freeTierEligible: true,
        supportsText: true,
        supportsJson: true,
        reasoning: {
            param: "thinkingBudget",
            disableValue: 0,
        },
        priority: { simple: 5, complex: 5, structured: 5 },
        maxOutputTokens: 8192,
        lastVerifiedAt: MODEL_REGISTRY_VERIFIED_DATE,
    },
];

export const PUTER_ADVICE_MODEL = "openrouter:meta/muse-ember-1.1:free";

// Qualified free zero-cost Puter models verified against Puter's live catalog (dec 2026).
// Prioritize fast Instruct models first to avoid excessive reasoning token consumption before output.
export const PUTER_QUALIFIED_MODELS: readonly ModelCapability[] = [
    {
        id: "openrouter:google/gemma-4-26b-a4b-it:free",
        provider: "puter",
        upstreamProvider: "openrouter",
        label: "Gemma 4 26B · OpenRouter (Gratuit)",
        status: "stable",
        freeTierEligible: true,
        supportsText: true,
        supportsJson: true,
        priority: { simple: 1, complex: 2, structured: 2 },
        maxOutputTokens: 8192,
        lastVerifiedAt: MODEL_REGISTRY_VERIFIED_DATE,
    },
    {
        id: "openrouter:google/gemma-4-31b-it:free",
        provider: "puter",
        upstreamProvider: "openrouter",
        label: "Gemma 4 31B · OpenRouter (Gratuit)",
        status: "stable",
        freeTierEligible: true,
        supportsText: true,
        supportsJson: true,
        priority: { simple: 2, complex: 1, structured: 1 },
        maxOutputTokens: 8192,
        lastVerifiedAt: MODEL_REGISTRY_VERIFIED_DATE,
    },
    {
        id: "openrouter:nvidia/nemotron-3.5-lightning:free",
        provider: "puter",
        upstreamProvider: "openrouter",
        label: "Nemotron 3.5 Lightning · OpenRouter (Gratuit)",
        status: "experimental",
        freeTierEligible: true,
        supportsText: true,
        supportsJson: true,
        priority: { simple: 3, complex: 4, structured: 4 },
        maxOutputTokens: 8192,
        lastVerifiedAt: MODEL_REGISTRY_VERIFIED_DATE,
    },
    {
        id: "openrouter:openrouter/free",
        provider: "puter",
        upstreamProvider: "openrouter",
        label: "OpenRouter Free Router (Gratuit)",
        status: "stable",
        freeTierEligible: true,
        supportsText: true,
        supportsJson: true,
        priority: { simple: 0, complex: 0, structured: 3 },
        maxOutputTokens: 8192,
        lastVerifiedAt: MODEL_REGISTRY_VERIFIED_DATE,
    },
    {
        id: "infron:z-ai/glm-5.3:free",
        provider: "puter",
        upstreamProvider: "infron",
        label: "GLM 5.3 · Infron (Gratuit)",
        status: "stable",
        freeTierEligible: true,
        supportsText: true,
        supportsJson: true,
        priority: { simple: 5, complex: 5, structured: 5 },
        maxOutputTokens: 8192,
        lastVerifiedAt: MODEL_REGISTRY_VERIFIED_DATE,
    },
    {
        id: "infron:moonshotai/kimi-k3.1-pro:free",
        provider: "puter",
        upstreamProvider: "infron",
        label: "Kimi K3.1 Pro · Infron (Gratuit)",
        status: "stable",
        freeTierEligible: true,
        supportsText: true,
        supportsJson: true,
        priority: { simple: 6, complex: 6, structured: 6 },
        maxOutputTokens: 8192,
        lastVerifiedAt: MODEL_REGISTRY_VERIFIED_DATE,
    },
    {
        id: PUTER_ADVICE_MODEL,
        provider: "puter",
        upstreamProvider: "openrouter",
        label: "Muse Ember 1.1 · OpenRouter (Gratuit)",
        status: "experimental",
        freeTierEligible: true,
        supportsText: true,
        supportsJson: false,
        priority: { simple: 10, complex: 10, structured: 10 },
        maxOutputTokens: 8192,
        lastVerifiedAt: "2026-12-10",
    },
];

export const LOCAL_MODEL_CAPABILITY: ModelCapability = {
    id: "Xenova/LaMini-Flan-T5-783M",
    provider: "local",
    label: "LaMini-Flan-T5 783M (Local)",
    status: "legacy",
    freeTierEligible: true,
    supportsText: true,
    supportsJson: false,
    priority: { simple: 1, complex: 1, structured: 1 },
    maxOutputTokens: 512,
    lastVerifiedAt: MODEL_REGISTRY_VERIFIED_DATE,
};

interface DiscoveryEntry {
    cacheKey: string;
    expires: number;
    verifiedAt: string;
    models: ModelCapability[];
}

const discoveryCache = new Map<string, DiscoveryEntry>();

export function getQualifiedModels(provider: AIProviderId): readonly ModelCapability[] {
    switch (provider) {
        case "groq": return GROQ_QUALIFIED_MODELS;
        case "gemini": return GEMINI_QUALIFIED_MODELS;
        case "puter": return PUTER_QUALIFIED_MODELS;
        case "local": return [LOCAL_MODEL_CAPABILITY];
        default: return [];
    }
}

export function getCachedModels(provider: AIProviderId, cacheKey: string): DiscoveryEntry | undefined {
    const entry = discoveryCache.get(`${provider}:${cacheKey}`);
    if (!entry || entry.expires < Date.now()) return undefined;
    return entry;
}

export function setCachedModels(provider: AIProviderId, cacheKey: string, models: ModelCapability[], ttlMs: number): DiscoveryEntry {
    const entry: DiscoveryEntry = {
        cacheKey,
        expires: Date.now() + ttlMs,
        verifiedAt: new Date().toISOString(),
        models,
    };
    discoveryCache.set(`${provider}:${cacheKey}`, entry);
    return entry;
}

export function clearCachedModels(provider?: AIProviderId) {
    if (!provider) {
        discoveryCache.clear();
        return;
    }
    for (const key of discoveryCache.keys()) {
        if (key.startsWith(`${provider}:`)) discoveryCache.delete(key);
    }
}

export function sortModelsForTask(
    models: readonly ModelCapability[],
    complexity: TaskComplexity = "simple",
    requireJson = false,
): ModelCapability[] {
    return [...models]
        .filter(model => model.supportsText && (!requireJson || model.supportsJson) && model.available !== false)
        .sort((a, b) => {
            // Stable models before experimental, experimental before legacy, then task priority.
            const statusRank = (status: ModelCapability["status"]) => status === "stable" ? 0 : status === "experimental" ? 1 : 2;
            const statusDiff = statusRank(a.status) - statusRank(b.status);
            if (statusDiff !== 0) return statusDiff;
            return a.priority[complexity] - b.priority[complexity];
        });
}

export function isNonTextGroqModel(modelId: string): boolean {
    return /whisper|tts|orpheus|guard|safeguard|moderation|speech|audio/i.test(modelId);
}
