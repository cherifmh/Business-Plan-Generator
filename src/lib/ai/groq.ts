import {
    GROQ_EXCLUDED_MODELS,
    GROQ_QUALIFIED_MODELS,
    clearCachedModels,
    getCachedModels,
    isNonTextGroqModel,
    setCachedModels,
    sortModelsForTask,
} from "./modelRegistry";
import {
    AIError,
    DraftFormatError,
    generationSignal,
    normalizeAIError,
    parseRetryAfterMs,
    type AIProvider,
    type GenerationOptions,
    type ModelCapability,
    type TaskComplexity,
} from "./types";

export const GROQ_CHAT_MODELS = GROQ_QUALIFIED_MODELS.map(model => ({
    id: model.id,
    label: model.label,
}));

const base = "https://api.groq.com/openai/v1";
const CATALOG_TTL_MS = 600000;
const MAX_ATTEMPTS = 3;

function pause(ms: number, signal: AbortSignal) {
    if (ms <= 0) return Promise.resolve();
    return new Promise<void>((resolve, reject) => {
        if (signal.aborted) { reject(signal.reason); return; }
        const timer = setTimeout(() => {
            signal.removeEventListener("abort", onAbort);
            resolve();
        }, ms);
        const onAbort = () => {
            clearTimeout(timer);
            reject(signal.reason);
        };
        signal.addEventListener("abort", onAbort, { once: true });
    });
}

export class GroqProvider implements AIProvider {
    id = "groq" as const;
    name = "Groq (Expert Rapide)";
    private apiKey = localStorage.getItem("GROQ_API_KEY") || "";
    private lastModel?: string;
    private fallbackUsed = false;
    private wasTruncated = false;
    private selectedModel = localStorage.getItem("GROQ_MODEL") || "auto";

    constructor() {
        if (this.selectedModel !== "auto"
            && (GROQ_EXCLUDED_MODELS.has(this.selectedModel) || !GROQ_QUALIFIED_MODELS.some(model => model.id === this.selectedModel))) {
            this.selectedModel = "auto";
        }
    }

    isReady() { return Boolean(this.apiKey); }
    getDraftModel() { return this.lastModel; }
    getFallbackUsed() { return this.fallbackUsed; }
    getWasTruncated() { return this.wasTruncated; }
    getSelectedModel() { return this.selectedModel; }

    setApiKey(key: string) {
        const trimmed = key.trim();
        if (trimmed === this.apiKey) return;
        this.apiKey = trimmed;
        clearCachedModels(this.id);
        this.lastModel = undefined;
        this.fallbackUsed = false;
        if (this.apiKey) localStorage.setItem("GROQ_API_KEY", this.apiKey);
        else localStorage.removeItem("GROQ_API_KEY");
    }

    clearApiKey() {
        this.setApiKey("");
    }

    setModel(model: string) {
        const next = model === "auto" || GROQ_QUALIFIED_MODELS.some(entry => entry.id === model) ? model : "auto";
        if (this.selectedModel === next) return;
        this.selectedModel = next;
        this.lastModel = undefined;
        this.fallbackUsed = false;
        localStorage.setItem("GROQ_MODEL", next);
    }

    async init() {
        if (!this.apiKey) throw new AIError("key");
    }

    async discoverModels(forceRefresh = false, signal?: AbortSignal): Promise<ModelCapability[]> {
        await this.init();
        const key = this.apiKey;
        if (!forceRefresh) {
            const cached = getCachedModels(this.id, key);
            if (cached) return cached.models;
        } else {
            clearCachedModels(this.id);
        }
        const effectiveSignal = signal ?? generationSignal();
        const response = await fetch(base + "/models", {
            headers: { Authorization: "Bearer " + key },
            signal: effectiveSignal,
        });
        if (!response.ok) {
            const data = await response.json().catch(() => ({}));
            throw normalizeAIError({ status: response.status, error: data.error }, this.id);
        }
        const data = await response.json() as { data?: Array<{ id: string; active?: boolean }> };
        const availableIds = new Set(
            (data.data ?? [])
                .filter(item => item.active !== false && !isNonTextGroqModel(item.id) && !GROQ_EXCLUDED_MODELS.has(item.id))
                .map(item => item.id),
        );
        const qualified = GROQ_QUALIFIED_MODELS
            .filter(entry => availableIds.has(entry.id))
            .map(entry => ({ ...entry, available: true, lastVerifiedAt: new Date().toISOString().slice(0, 10) }));
        setCachedModels(this.id, key, qualified, CATALOG_TTL_MS);
        return qualified;
    }

    private buildPayload(spec: ModelCapability, prompt: string, options: GenerationOptions, complexity: TaskComplexity) {
        const isQwen = spec.id.startsWith("qwen/");
        const messages = isQwen
            ? [{ role: "user", content: [options.systemInstruction, prompt].filter(Boolean).join("\n\n") }]
            : [
                ...(options.systemInstruction ? [{ role: "system", content: options.systemInstruction }] : []),
                { role: "user", content: prompt },
            ];
        const body: Record<string, unknown> = {
            model: spec.id,
            messages,
            temperature: options.temperature ?? 0.3,
            max_completion_tokens: Math.min(options.maxTokens ?? 1024, spec.maxOutputTokens),
        };
        if (options.responseFormat === "json" && spec.supportsJson) {
            body.response_format = { type: "json_object" };
        }
        if (spec.reasoning?.param === "reasoning_effort") {
            const effort = complexity === "complex"
                ? (spec.reasoning.complexLevel ?? spec.reasoning.defaultLevel)
                : (spec.reasoning.simpleLevel ?? spec.reasoning.defaultLevel);
            if (effort) body.reasoning_effort = effort;
            if (spec.reasoning.supportsIncludeReasoningFalse) body.include_reasoning = false;
            if (spec.reasoning.supportsHiddenFormat) body.reasoning_format = "hidden";
        }
        return body;
    }

    private async selectCandidates(
        key: string,
        selected: string,
        options: GenerationOptions,
        signal: AbortSignal,
        forceRefresh = false,
    ): Promise<ModelCapability[]> {
        const complexity: TaskComplexity = options.taskComplexity ?? (options.responseFormat === "json" ? "structured" : "simple");
        if (selected !== "auto") {
            const explicit = GROQ_QUALIFIED_MODELS.find(entry => entry.id === selected);
            if (!explicit) throw new AIError("model");
            let others: ModelCapability[] = [];
            try {
                const catalog = await this.discoverModels(forceRefresh, signal);
                others = sortModelsForTask(catalog, complexity, options.responseFormat === "json").filter(m => m.id !== selected);
            } catch (error) {
                const issue = normalizeAIError(error, this.id);
                if (issue.code === "key" || issue.code === "account" || issue.code === "cancel") throw issue;
            }
            return [explicit, ...others].slice(0, MAX_ATTEMPTS);
        }
        const catalog = await this.discoverModels(forceRefresh, signal);
        if (key !== this.apiKey) throw new AIError("changed");
        const ordered = sortModelsForTask(catalog, complexity, options.responseFormat === "json");
        if (!ordered.length) throw new AIError("model");
        return ordered.slice(0, MAX_ATTEMPTS);
    }

    async generate(prompt: string, options: GenerationOptions = {}) {
        await this.init();
        const key = this.apiKey;
        const selected = this.selectedModel;
        const signal = generationSignal(options.signal);
        const complexity: TaskComplexity = options.taskComplexity ?? (options.responseFormat === "json" ? "structured" : "simple");

        try {
            let refreshed = false;
            let candidates = await this.selectCandidates(key, selected, options, signal, false);
            let attempt = 0;

            for (let index = 0; index < candidates.length && attempt < MAX_ATTEMPTS; index++) {
                attempt++;
                const spec = candidates[index];
                if (key !== this.apiKey || selected !== this.selectedModel) throw new AIError("changed");
                const response = await fetch(base + "/chat/completions", {
                    method: "POST",
                    headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
                    signal,
                    body: JSON.stringify(this.buildPayload(spec, prompt, options, complexity)),
                });
                const data = await response.json().catch(() => ({}));
                if (!response.ok) {
                    if (response.status === 400 && data.error?.code === "json_validate_failed") throw new DraftFormatError();
                    const retryAfterMs = parseRetryAfterMs(response.headers?.get?.("retry-after"));
                    const issue = normalizeAIError({ status: response.status, error: data.error, retryAfterMs }, this.id);
                    if (issue.code === "key" || issue.code === "account" || issue.code === "parameters" || issue.code === "plan") {
                        throw issue;
                    }
                    if (issue.code === "model" && !refreshed) {
                        refreshed = true;
                        candidates = await this.selectCandidates(key, selected, options, signal, true);
                        index = -1;
                        continue;
                    }
                    const canRetry = (issue.code === "quota" || issue.code === "upstreamRate" || issue.code === "model"
                    || issue.code === "unavailable" || issue.code === "empty" || issue.code === "truncated")
                    && index < candidates.length - 1 && attempt < MAX_ATTEMPTS;
                    if (!canRetry) throw issue;
                    if (issue.code === "quota" && retryAfterMs && retryAfterMs <= 2500) {
                        await pause(retryAfterMs, signal);
                    } else if (issue.code === "unavailable") {
                        await pause(Math.min(1200, 350 * attempt), signal);
                    }
                    continue;
                }
                const choice = data.choices?.[0];
                const truncated = choice?.finish_reason === "length";
                if (choice?.finish_reason === "content_filter" || choice?.message?.refusal) throw new AIError("refusal");
                const content = choice?.message?.content;
                if (typeof content !== "string" || !content.trim()) throw new AIError(truncated ? "truncated" : "empty");
                if (key === this.apiKey && selected === this.selectedModel) {
                    this.lastModel = data.model || spec.id;
                    this.fallbackUsed = index > 0;
                    this.wasTruncated = truncated;
                }
                return content;
            }
            throw new AIError("model");
        } catch (error) {
            throw normalizeAIError(signal.aborted ? signal.reason : error, this.id);
        }
    }
}
